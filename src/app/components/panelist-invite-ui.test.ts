import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PanelistInfo } from '../lib/database';

const mocks = vi.hoisted(() => ({ directory: { data: [] as PanelistInfo[], isPending: false, isError: false, refetch: vi.fn() }, send: vi.fn() }));
vi.mock('../lib/hooks', () => ({
  usePanelists: () => mocks.directory,
  useInvitePanelist: () => ({ mutateAsync: mocks.send, isPending: false }),
}));
import { PanelistInviteForm } from './panelist-invite-form';
import { PanelistFollowUp } from './panelist-follow-up';

beforeEach(() => {
  mocks.directory.isPending = false; mocks.directory.isError = false; mocks.directory.data = [];
  mocks.send.mockReset();
});

describe('invitation UI availability', () => {
  it('shows directory loading instead of inviting against an unknown account list', () => {
    mocks.directory.isPending = true;
    const html = renderToStaticMarkup(createElement(PanelistInviteForm));
    expect(html).toContain('Checking existing panelists');
    expect(html).toMatch(/type="submit" disabled/);
    expect(mocks.send).not.toHaveBeenCalled();
  });
  it('shows a retry action when duplicate checking cannot load', () => {
    mocks.directory.isError = true;
    const html = renderToStaticMarkup(createElement(PanelistInviteForm));
    expect(html).toContain('Could not check existing panelists');
    expect(html).toContain('Retry directory');
    expect(html).toMatch(/type="submit" disabled/);
  });
  const pending = { id: 'p', email: 'p@example.com', status: 'active', profileCompletedAt: null } as PanelistInfo;
  it('offers a setup resend for an active incomplete account', () => {
    expect(renderToStaticMarkup(createElement(PanelistFollowUp, { panelist: pending }))).toContain('Resend setup link');
    expect(mocks.send).not.toHaveBeenCalled();
  });
  it('offers a profile reminder after account setup when eligibility is missing', () => {
    expect(renderToStaticMarkup(createElement(PanelistFollowUp, { panelist: { ...pending, profileCompletedAt: '2026-01-01' } }))).toContain('Send profile reminder');
  });
  it.each([
    { ...pending, status: 'archived' as const },
    { ...pending, email: null },
    { ...pending, profileCompletedAt: '2026-01-01', eligibilityCompletedAt: '2026-01-01', declarationExpiresAt: '2099-01-01' },
  ])('hides follow-up for inactive, unreachable, or ready accounts', panelist => {
    expect(renderToStaticMarkup(createElement(PanelistFollowUp, { panelist }))).toBe('');
    expect(mocks.send).not.toHaveBeenCalled();
  });
});
