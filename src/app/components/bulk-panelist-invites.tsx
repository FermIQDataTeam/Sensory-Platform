import { useState } from 'react';
import { Send, Users } from 'lucide-react';
import { useInvitePanelist } from '../lib/hooks';
import { parseInvites } from '../lib/tasting-workflow';
import { Button } from './ui/button';

export function BulkPanelistInvites({ open, setOpen }: { open: boolean; setOpen: (open: boolean) => void }) {
  const invite = useInvitePanelist();
  const [text, setText] = useState('');
  const [review, setReview] = useState(false);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState('');
  const { emails, invalid } = parseInvites(text);
  const [failures, setFailures] = useState<string[]>([]);
  async function send() {
    if (!review || sending || invalid.length || !emails.length) return;
    setSending(true);
    setFailures([]);
    const failed: string[] = [];
    const errors: string[] = [];
    for (const [index, email] of emails.entries()) {
      setMessage('Sending invitation ' + (index + 1) + ' of ' + emails.length + '…');
      try {
        await invite.mutateAsync({ email, redirectTo: window.location.origin + '/panelist/profile' });
      } catch (err) {
        failed.push(email);
        errors.push(email + ' — ' + (err instanceof Error ? err.message : 'Invitation failed'));
      }
    }
    setText(failed.join('\n'));
    setFailures(errors);
    setMessage(
      emails.length -
        failed.length +
        ' of ' +
        emails.length +
        ' invitations sent.' +
        (failed.length ? ' Only failed addresses remain in the list.' : ''),
    );
    setReview(false);
    setSending(false);
  }
  return (
    <div className="mt-3 space-y-3">
      <Button
        type="button"
        variant="outline"
        disabled={sending}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Users />
        {open ? 'Close bulk invites' : 'Invite multiple panelists'}
      </Button>
      {open && (
        <div className="space-y-3 rounded-xl bg-slate-50 p-4">
          {review ? (
            <div>
              <strong>Review {emails.length} unique recipients</strong>
              <ul className="mt-2 space-y-1 break-all text-sm">
                {emails.map((email) => (
                  <li key={email}>{email}</li>
                ))}
              </ul>
              <p className="mt-2 text-sm">
                Each person will receive an individual account invitation. This does not assign samples.
              </p>
            </div>
          ) : (
            <label className="block text-sm font-semibold">
              Panelist emails
              <textarea
                value={text}
                rows={4}
                className="mt-2 block w-full rounded-lg border bg-white p-3 text-base font-normal"
                placeholder="Paste email addresses separated by commas or new lines"
                onChange={(e) => {
                  setText(e.target.value);
                  setFailures([]);
                  setMessage('');
                }}
              />
            </label>
          )}
          {!!invalid.length && (
            <p role="alert" className="break-all text-sm text-rose-800">
              Fix these addresses before sending — {invalid.join(', ')}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {review ? (
              <>
                <Button disabled={sending} onClick={() => void send()}>
                  <Send />
                  Send {emails.length} {emails.length === 1 ? 'invite' : 'invites'}
                </Button>
                <Button variant="outline" disabled={sending} onClick={() => setReview(false)}>
                  Edit list
                </Button>
              </>
            ) : (
              <Button disabled={!emails.length || !!invalid.length} onClick={() => setReview(true)}>
                Review recipients ({emails.length})
              </Button>
            )}
          </div>
          <p className="text-sm" role="status">
            {message}
          </p>
          {failures.length > 0 && (
            <ul role="alert" className="break-words text-sm text-rose-800">
              {failures.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
