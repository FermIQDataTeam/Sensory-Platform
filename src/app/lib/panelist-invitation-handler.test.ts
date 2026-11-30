import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createInvitationHandler, type InvitationDependencies } from '../../../supabase/functions/invite-panelist/handler';

const site = 'https://sensory-platform.vercel.app';
const admin = { id: 'admin', org_id: 'org-a', role: 'admin', status: 'active' };
const panelist = { id: 'panelist', org_id: 'org-a', role: 'panelist', status: 'active', profile_completed_at: null };
const deps: InvitationDependencies = {
  headers: () => ({ 'Access-Control-Allow-Origin': site }),
  caller: vi.fn(), isDemo: vi.fn(), recipient: vi.fn(), authUser: vi.fn(), invite: vi.fn(), remind: vi.fn(),
};
const handler = createInvitationHandler(deps);
const request = (body: unknown = {}, token = 'Bearer admin-token', origin = site) => handler(new Request(`${site}/invite`, {
  method: 'POST', headers: { authorization: token, origin, 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
}));
const input = { email: 'panelist@example.com', redirectTo: `${site}/panelist/profile` };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(deps.caller).mockResolvedValue(admin);
  vi.mocked(deps.isDemo).mockResolvedValue(false);
  vi.mocked(deps.recipient).mockResolvedValue(null);
  vi.mocked(deps.authUser).mockResolvedValue({ email: input.email });
});

describe('invitation authorization and delivery', () => {
  it.each([null, { ...admin, role: 'panelist' }, { ...admin, status: 'archived' }, { ...admin, org_id: null }])('rejects unauthorized caller %j', async caller => {
    vi.mocked(deps.caller).mockResolvedValue(caller);
    expect((await request(input)).status).toBe(403);
    expect(deps.invite).not.toHaveBeenCalled(); expect(deps.recipient).not.toHaveBeenCalled();
  });
  it('blocks demo workspace emails before any recipient lookup', async () => {
    vi.mocked(deps.isDemo).mockResolvedValue(true);
    expect((await request(input)).status).toBe(403);
    expect(deps.recipient).not.toHaveBeenCalled();
  });
  it('requires authentication', async () => { expect((await request(input, '')).status).toBe(401); });
  it.each([null, [], { ...input, email: 123 }, { ...input, email: 'bad' }, { ...input, action: {} }, { ...input, action: 'delete' }])('rejects malformed requests %j', async body => {
    expect((await request(body)).status).toBe(400); expect(deps.invite).not.toHaveBeenCalled();
  });
  it('rejects arbitrary redirect hosts even when they match an untrusted Origin', async () => {
    expect((await request({ ...input, redirectTo: 'https://evil.example/profile' }, undefined, 'https://evil.example')).status).toBe(400);
    expect(deps.invite).not.toHaveBeenCalled();
  });
  it('normalizes email and confines invitations to profile setup', async () => {
    const response = await request({ ...input, email: ' PANELIST@EXAMPLE.COM ', redirectTo: `${site}/other?secret=value#ignored` });
    expect(response.status).toBe(200);
    expect(deps.invite).toHaveBeenCalledWith(input.email, input.redirectTo, 'org-a', 'admin');
    expect(await response.json()).toEqual({ invited: true, accepted: true, email: input.email, action: 'invite' });
  });
  it('does not silently resend an existing account when retrying a new invite', async () => {
    vi.mocked(deps.recipient).mockResolvedValue(panelist);
    expect((await request(input)).status).toBe(409); expect(deps.invite).not.toHaveBeenCalled();
  });
  it.each([{ ...panelist, org_id: 'org-b' }, { ...panelist, role: 'admin' }, { ...panelist, status: 'archived' }, null])('does not follow up with an unauthorized recipient %j', async recipient => {
    vi.mocked(deps.recipient).mockResolvedValue(recipient);
    expect((await request({ ...input, action: 'resend' })).status).toBe(404);
    expect(deps.authUser).not.toHaveBeenCalled(); expect(deps.remind).not.toHaveBeenCalled();
  });
  it('blocks initial invitation of an account from another organization', async () => {
    vi.mocked(deps.recipient).mockResolvedValue({ ...panelist, org_id: 'org-b' });
    expect((await request(input)).status).toBe(409); expect(deps.invite).not.toHaveBeenCalled();
  });
  it('resends an invitation for an unconfirmed same-workspace account', async () => {
    vi.mocked(deps.recipient).mockResolvedValue(panelist);
    expect((await request({ ...input, action: 'resend' })).status).toBe(200);
    expect(deps.invite).toHaveBeenCalledOnce(); expect(deps.remind).not.toHaveBeenCalled();
  });
  it('uses an existing-account sign-in email after confirmation instead of an invalid second invite', async () => {
    vi.mocked(deps.recipient).mockResolvedValue(panelist);
    vi.mocked(deps.authUser).mockResolvedValue({ email: input.email, email_confirmed_at: '2026-01-01T00:00:00Z' });
    expect((await request({ ...input, action: 'resend' })).status).toBe(200);
    expect(deps.remind).toHaveBeenCalledWith(input.email, input.redirectTo); expect(deps.invite).not.toHaveBeenCalled();
  });
  it('sends profile reminders for an existing confirmed panelist without changing their account', async () => {
    vi.mocked(deps.recipient).mockResolvedValue({ ...panelist, profile_completed_at: '2026-01-01' });
    vi.mocked(deps.authUser).mockResolvedValue({ email: input.email, email_confirmed_at: '2026-01-01' });
    expect((await request({ ...input, action: 'remind' })).status).toBe(200);
    expect(deps.remind).toHaveBeenCalledWith(input.email, input.redirectTo);
    expect(deps.invite).not.toHaveBeenCalled();
  });
  it('does not use a stale profile email to send an authentication link', async () => {
    vi.mocked(deps.recipient).mockResolvedValue(panelist);
    vi.mocked(deps.authUser).mockResolvedValue({ email: 'changed@example.com' });
    expect((await request({ ...input, action: 'resend' })).status).toBe(409);
    expect(deps.invite).not.toHaveBeenCalled(); expect(deps.remind).not.toHaveBeenCalled();
  });
  it('handles a setup completed since the admin last loaded the page', async () => {
    vi.mocked(deps.recipient).mockResolvedValue({ ...panelist, profile_completed_at: '2026-01-01' });
    expect((await request({ ...input, action: 'resend' })).status).toBe(409);
    expect(deps.authUser).not.toHaveBeenCalled();
  });
  it.each(['confirmation_sent_at', 'recovery_sent_at'])('enforces an email cooldown using %s in the auth record', async timestamp => {
    vi.mocked(deps.recipient).mockResolvedValue(panelist);
    vi.mocked(deps.authUser).mockResolvedValue({ email: input.email, [timestamp]: new Date().toISOString() });
    expect((await request({ ...input, action: 'resend' })).status).toBe(429);
    expect(deps.invite).not.toHaveBeenCalled();
  });
  it('fails closed on a recipient database failure and hides internal details', async () => {
    vi.mocked(deps.recipient).mockRejectedValue(new Error('private database details'));
    const response = await request(input);
    expect(response.status).toBe(502); expect(await response.text()).not.toContain('private database');
    expect(deps.invite).not.toHaveBeenCalled();
  });
  it('reports provider rate limiting as failure, never as accepted', async () => {
    vi.mocked(deps.invite).mockRejectedValue({ status: 429 });
    const response = await request(input);
    expect(response.status).toBe(429); expect(await response.json()).not.toHaveProperty('accepted');
  });
});
