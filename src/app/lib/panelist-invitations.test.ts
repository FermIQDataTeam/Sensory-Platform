import { describe, expect, it, vi } from 'vitest';
import { previewInvitations, sendInvitationBatch } from './panelist-invitations';

describe('bulk invitation review', () => {
  it('normalizes pasted addresses, skips existing accounts and deduplicates without silently sending malformed input', () => {
    const preview = previewInvitations(' A@Example.com; a@example.com\nb@example.com, old@example.com\nbroken', ['OLD@example.com']);
    expect(preview).toEqual({ valid: ['a@example.com', 'b@example.com'], invalid: ['broken'], duplicates: ['a@example.com'], registered: ['old@example.com'], tooMany: false });
  });
  it('bounds the number of new recipients without counting existing accounts against the limit', () => {
    const emails = Array.from({ length: 51 }, (_, n) => `user${n}@example.com`);
    expect(previewInvitations(emails.join('\n'), []).tooMany).toBe(true);
    expect(previewInvitations(emails.join('\n'), [emails[0]]).tooMany).toBe(false);
  });
  it('keeps successes and failures separate and never automatically retries a failed send', async () => {
    const send = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('Connection lost')).mockResolvedValueOnce(undefined);
    const onResult = vi.fn();
    await sendInvitationBatch(['a', 'b', 'c'], send, onResult);
    expect(send.mock.calls).toEqual([['a'], ['b'], ['c']]);
    expect(onResult.mock.calls.map(([result]) => result.state)).toEqual(['accepted', 'failed', 'accepted']);
  });
  it('stops after rate limiting and marks all remaining recipients unsent', async () => {
    const send = vi.fn().mockRejectedValue(new Error('Email service rate limiting requests'));
    const onResult = vi.fn();
    await sendInvitationBatch(['a', 'b', 'c'], send, onResult);
    expect(send).toHaveBeenCalledTimes(1);
    expect(onResult.mock.calls.map(([result]) => result.state)).toEqual(['failed', 'not_sent', 'not_sent']);
  });
  it('allows stopping between recipients without undoing accepted requests', async () => {
    let stop = false;
    const send = vi.fn(async () => { stop = true; });
    const onResult = vi.fn();
    await sendInvitationBatch(['a', 'b'], send, onResult, () => stop);
    expect(send).toHaveBeenCalledTimes(1);
    expect(onResult.mock.calls.map(([result]) => result.state)).toEqual(['accepted', 'not_sent']);
  });
});
