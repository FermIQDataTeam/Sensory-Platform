import { useRef, useState } from 'react';
import type { PanelistInfo } from '../lib/database';
import { useInvitePanelist } from '../lib/hooks';
import { panelistReadiness } from '../lib/panelist-profile';
import { Button } from './ui/button';

export function PanelistFollowUp({ panelist }: { panelist: PanelistInfo }) {
  const mutation = useInvitePanelist();
  const [review, setReview] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const sending = useRef(false);
  const readiness = panelistReadiness(panelist);
  if (!panelist.email || readiness === 'inactive' || readiness === 'ready') return null;
  const action = !panelist.profileCompletedAt ? 'resend' : 'remind';
  const label = action === 'resend' ? 'Resend setup link' : 'Send profile reminder';
  const send = async () => {
    if (sending.current) return;
    sending.current = true; setMessage(''); setError('');
    try {
      await mutation.mutateAsync({ email: panelist.email!, action, redirectTo: `${window.location.origin}/panelist/profile` });
      setMessage('Email accepted for sending. Delivery is not confirmed. Allow a minute before sending again.');
      setReview(false);
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to request email.'); }
    finally { sending.current = false; }
  };
  return <div className="mt-3 space-y-2 text-sm">
    {!review ? <Button type="button" variant="outline" size="sm" onClick={() => { setReview(true); setMessage(''); setError(''); }}>{label}</Button> : <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
      <p className="mb-2">Send an account access email to <strong>{panelist.email}</strong> so they can {action === 'resend' ? 'finish setup' : 'review and update their profile'}?</p>
      <div className="flex gap-2"><Button type="button" size="sm" disabled={mutation.isPending} onClick={() => void send()}>{mutation.isPending ? 'Sending…' : 'Send email'}</Button><Button type="button" size="sm" variant="ghost" disabled={mutation.isPending} onClick={() => setReview(false)}>Cancel</Button></div>
    </div>}
    {message && <p role="status" className="text-emerald-800">{message}</p>}
    {error && <p role="alert" className="text-rose-700">{error}</p>}
  </div>;
}
