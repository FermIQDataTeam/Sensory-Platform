export const MAX_INVITATIONS_PER_BATCH = 50;
export type InvitationAction = 'invite' | 'resend' | 'remind';
export interface InvitationResult {
  email: string;
  state: 'accepted' | 'failed' | 'not_sent';
  message: string;
}

export function previewInvitations(input: string, existingEmails: Array<string | null>) {
  const seen = new Set<string>();
  const existing = new Set(existingEmails.filter((email): email is string => Boolean(email)).map(email => email.trim().toLowerCase()));
  const valid: string[] = [], invalid: string[] = [], duplicates: string[] = [], registered: string[] = [];
  for (const token of input.split(/[\s,;]+/).filter(Boolean)) {
    const email = token.toLowerCase();
    if (seen.has(email)) { duplicates.push(email); continue; }
    seen.add(email);
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) invalid.push(email);
    else if (existing.has(email)) registered.push(email);
    else valid.push(email);
  }
  return { valid, invalid, duplicates, registered, tooMany: valid.length > MAX_INVITATIONS_PER_BATCH };
}

// Sequential sends preserve per-address results and avoid a burst against Auth.
// Nothing retries automatically: a timeout may have occurred after email acceptance.
export async function sendInvitationBatch(
  emails: string[],
  send: (email: string) => Promise<void>,
  onResult: (result: InvitationResult) => void,
  shouldStop: () => boolean = () => false,
) {
  if (emails.length > MAX_INVITATIONS_PER_BATCH) throw new Error('Invite up to 50 new addresses at a time.');
  let rateLimited = false;
  for (const email of emails) {
    if (shouldStop() || rateLimited) {
      onResult({ email, state: 'not_sent', message: rateLimited ? 'Not sent: email service rate limit reached.' : 'Not sent: batch stopped.' });
      continue;
    }
    try {
      await send(email);
      onResult({ email, state: 'accepted', message: 'Invite email accepted for sending. Delivery is not confirmed.' });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to request this invitation.';
      rateLimited = /rate limit|wait at least a minute/i.test(message);
      onResult({ email, state: 'failed', message });
    }
  }
}
