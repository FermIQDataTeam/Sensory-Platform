// Runtime-independent handler: all email effects are injected and tested offline.
export interface InviteProfile {
  id: string;
  org_id: string | null;
  role: string;
  status: string;
  profile_completed_at?: string | null;
}
export interface InvitationDependencies {
  headers(origin: string | null): Record<string, string>;
  caller(token: string): Promise<InviteProfile | null>;
  isDemo(orgId: string): Promise<boolean>;
  recipient(email: string): Promise<InviteProfile | null>;
  authUser(id: string): Promise<{ email?: string; email_confirmed_at?: string | null; confirmation_sent_at?: string | null; recovery_sent_at?: string | null } | null>;
  invite(email: string, redirectTo: string, orgId: string, callerId: string): Promise<void>;
  remind(email: string, redirectTo: string): Promise<void>;
}
export function createInvitationHandler(deps: InvitationDependencies) {
  return async (req: Request): Promise<Response> => {
    const origin = req.headers.get('origin');
    const headers = deps.headers(origin);
    const json = (body: Record<string, unknown>, status = 200) => new Response(JSON.stringify(body), {
      status, headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
    if (req.method === 'OPTIONS') return new Response('ok', { headers });
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
    const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return json({ error: 'Missing authorization header' }, 401);
    try {
      const caller = await deps.caller(token);
      if (!caller || caller.role !== 'admin' || caller.status !== 'active' || !caller.org_id) {
        return json({ error: 'Only active administrators can invite panelists.' }, 403);
      }
      if (await deps.isDemo(caller.org_id)) return json({ error: 'Email invitations are disabled in the public demo workspace.' }, 403);
      let body: Record<string, unknown>;
      try {
        const input: unknown = await req.json();
        if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error();
        body = input as Record<string, unknown>;
      } catch { return json({ error: 'Invalid request body' }, 400); }
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const action = body.action ?? 'invite';
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'Enter a valid email address.' }, 400);
      if (typeof action !== 'string' || !['invite', 'resend', 'remind'].includes(action)) return json({ error: 'Invalid invitation action.' }, 400);
      let redirectTo: string;
      try {
        if (typeof body.redirectTo !== 'string') throw new Error();
        const url = new URL(body.redirectTo);
        // Do not send authentication links to arbitrary request-supplied hosts.
        if (url.origin !== headers['Access-Control-Allow-Origin'] || (origin && url.origin !== origin)
          || url.username || url.password) throw new Error();
        url.pathname = '/panelist/profile'; url.search = ''; url.hash = '';
        redirectTo = url.toString();
      } catch { return json({ error: 'Use an approved site URL for panelist setup.' }, 400); }
      // Check across tenants: Auth can resend an unconfirmed existing account.
      const recipient = await deps.recipient(email);
      if (action === 'invite') {
        if (recipient) return json({ error: recipient.org_id === caller.org_id && recipient.role === 'panelist'
          ? 'This account already exists. Use the panelist directory to resend a setup link or reminder.'
          : 'This email already has an account. Ask the panelist to contact the study team.' }, 409);
        await deps.invite(email, redirectTo, caller.org_id, caller.id);
      } else {
        if (!recipient || recipient.org_id !== caller.org_id || recipient.role !== 'panelist' || recipient.status !== 'active') {
          return json({ error: 'No active panelist with this email was found in your workspace.' }, 404);
        }
        if (action === 'resend' && recipient.profile_completed_at) return json({ error: 'Setup is already complete. Refresh the directory before sending a reminder.' }, 409);
        const user = await deps.authUser(recipient.id);
        if (!user || user.email?.toLowerCase() !== email) return json({ error: 'The account email has changed. Refresh the directory or contact support.' }, 409);
        const lastSent = Math.max(...[user.confirmation_sent_at, user.recovery_sent_at].map(value => value ? Date.parse(value) || 0 : 0));
        if (lastSent && Date.now() - lastSent < 60_000) {
          return json({ error: 'An email was requested recently. Wait at least a minute before trying again.' }, 429);
        }
        if (!user.email_confirmed_at) await deps.invite(email, redirectTo, caller.org_id, caller.id);
        else await deps.remind(email, redirectTo);
      }
      // Acceptance by Auth is not proof of inbox delivery or completed onboarding.
      return json({ invited: true, email, action, accepted: true });
    } catch (error) {
      const status = typeof error === 'object' && error !== null && 'status' in error ? Number(error.status) : 0;
      return json({ error: status === 429
        ? 'The email service is rate limiting requests. Wait before retrying the remaining addresses.'
        : 'Unable to request this email. Refresh the directory before retrying; the account may already have been created.' }, status === 429 ? 429 : 502);
    }
  };
}
