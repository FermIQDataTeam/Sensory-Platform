import { useEffect, useRef, useState } from 'react';
import { Mail, Send } from 'lucide-react';
import { useInvitePanelist, usePanelists } from '../lib/hooks';
import { MAX_INVITATIONS_PER_BATCH, previewInvitations, sendInvitationBatch, type InvitationResult } from '../lib/panelist-invitations';
import { Alert, AlertDescription } from './ui/alert';
import { Button } from './ui/button';
import { Textarea } from './ui/textarea';
import { Label } from './ui/label';

export function PanelistInviteForm({ compact = false }: { compact?: boolean }) {
  const invitePanelist = useInvitePanelist();
  const directory = usePanelists();
  const [input, setInput] = useState('');
  const [review, setReview] = useState<string[] | null>(null);
  const [results, setResults] = useState<InvitationResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const running = useRef(false);
  const stop = useRef(false);
  useEffect(() => () => { stop.current = true; }, []);
  const preview = previewInvitations(input, (directory.data ?? []).map(panelist => panelist.email));
  const canReview = !busy && !directory.isPending && !directory.isError && preview.valid.length > 0 && !preview.invalid.length && !preview.tooMany;

  const send = async () => {
    if (!review || running.current) return;
    running.current = true; stop.current = false;
    setBusy(true); setResults([]); setError('');
    try {
      await sendInvitationBatch(review, email => invitePanelist.mutateAsync({
        email, redirectTo: `${window.location.origin}/panelist/profile`,
      }), result => setResults(current => [...current, result]), () => stop.current);
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to send invitations.'); }
    finally { running.current = false; setBusy(false); setReview(null); }
  };

  return (
    <section className={compact ? 'space-y-3' : 'space-y-4 rounded-lg border border-slate-200 bg-white p-4'} aria-label="Invite panelists">
      <div className="flex items-start gap-3">
        <Mail className="mt-1 size-5 shrink-0 text-slate-600" aria-hidden />
        <div><h3 className="text-sm font-bold text-slate-950">Invite panelists</h3><p className="mt-1 text-sm text-slate-600">Invite one person or a whole panel. Each person completes their own account, consent, safety, research, and delivery details before study matching.</p></div>
      </div>
      <form onSubmit={event => { event.preventDefault(); if (canReview) { setReview(preview.valid); setResults([]); setError(''); } }} className="space-y-3">
        <Label htmlFor="panelist-invite-emails">Email addresses</Label>
        <Textarea id="panelist-invite-emails" value={input} disabled={busy || Boolean(review)} onChange={event => { setInput(event.target.value); setResults([]); }} placeholder={'alex@example.com\nsam@example.com'} rows={4} maxLength={20000} aria-describedby="panelist-invite-help" />
        <p id="panelist-invite-help" className="text-xs text-slate-600">Paste up to {MAX_INVITATIONS_PER_BATCH} new addresses, separated by lines, commas, or semicolons. Existing accounts and duplicates are skipped.</p>
        {directory.isPending && <p role="status" className="text-sm text-slate-600">Checking existing panelists…</p>}
        {directory.isError && <Alert variant="destructive"><AlertDescription>Could not check existing panelists. <Button type="button" variant="link" onClick={() => void directory.refetch()}>Retry directory</Button></AlertDescription></Alert>}
        {preview.invalid.length > 0 && <p role="alert" className="text-sm text-rose-700">Fix these addresses: {preview.invalid.join(', ')}</p>}
        {preview.tooMany && <p role="alert" className="text-sm text-rose-700">Split this list into batches of {MAX_INVITATIONS_PER_BATCH} new addresses or fewer.</p>}
        {preview.duplicates.length > 0 && <p className="text-sm text-slate-600">Duplicates skipped: {Array.from(new Set(preview.duplicates)).join(', ')}</p>}
        {preview.registered.length > 0 && <p className="text-sm text-slate-600">Already registered: {preview.registered.join(', ')}. Use their directory entry below for follow-up.</p>}
        {!review && <Button type="submit" disabled={!canReview}>Review {preview.valid.length || ''} invitation{preview.valid.length === 1 ? '' : 's'}</Button>}
      </form>
      {review && <div className="space-y-3 rounded-md border border-slate-200 bg-slate-50 p-3">
        <p className="text-sm font-semibold">Send account invitations to these {review.length} recipient{review.length === 1 ? '' : 's'}?</p>
        <ul className="max-h-48 overflow-auto text-sm">{review.map(email => <li key={email} className="break-all">{email}</li>)}</ul>
        <p className="text-xs text-slate-600">This invites them to your panel. Study assignment is a separate step after eligibility checks.</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={busy} onClick={() => void send()}><Send className="size-4" aria-hidden />{busy ? `Sending (${results.length}/${review.length})…` : `Send ${review.length} invitation${review.length === 1 ? '' : 's'}`}</Button>
          <Button type="button" variant="outline" onClick={() => { if (busy) stop.current = true; else setReview(null); }}>{busy ? 'Stop remaining invitations' : 'Edit list'}</Button>
        </div>
      </div>}
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      {results.length > 0 && <div className="space-y-2">
        <p role="status" className="text-sm font-semibold">{results.filter(result => result.state === 'accepted').length} accepted for sending · {results.filter(result => result.state === 'failed').length} failed · {results.filter(result => result.state === 'not_sent').length} not sent</p>
        <ul className="max-h-64 overflow-auto divide-y divide-slate-100 text-sm">{results.map(result => <li key={result.email} className="py-2"><strong className="break-all">{result.email}</strong><p className={result.state === 'accepted' ? 'text-emerald-800' : 'text-amber-800'}>{result.message}</p></li>)}</ul>
        {!busy && <p className="text-xs text-slate-600">Check setup progress in the directory below. For a failed request, check whether the account was created before trying again.</p>}
      </div>}
    </section>
  );
}
