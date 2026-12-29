import { useState } from 'react';
import { useAuth } from '../contexts/auth-context';
import { usePanelistApplications, useReviewPanelistApplication } from '../lib/hooks';
import { Button } from './ui/button';

export function PanelistApplications() {
  const { user } = useAuth();
  const enabled = user?.role === 'admin' && user.orgSlug === 'nfi';
  const applications = usePanelistApplications(enabled);
  const review = useReviewPanelistApplication();
  const [copyStatus, setCopyStatus] = useState('');
  const signupUrl = new URL('/?signup=panelist', window.location.origin).href;
  const [message, setMessage] = useState('');

  const [selected, setSelected] = useState<string[]>([]);
  const [confirmation, setConfirmation] = useState('');
  const [processing, setProcessing] = useState(false);
  const pending = applications.data ?? [];
  const chosen = pending.filter((row) => selected.includes(row.id));
  const selection = JSON.stringify(chosen.map((row) => [row.id, row.email]));
  const busy = processing || review.isPending;

  if (!enabled) return null;

  function select(ids: string[]) {
    setConfirmation('');
    setSelected(ids);
  }

  async function approveSelected() {
    if (
      !user ||
      busy ||
      !chosen.length ||
      confirmation !== selection ||
      applications.isError ||
      applications.isFetching
    )
      return;
    setProcessing(true);
    setMessage('');
    const failed: string[] = [];
    for (const row of chosen) {
      try {
        await review.mutateAsync({ id: row.id, approve: true, actorId: user.id });
      } catch {
        failed.push(row.id);
      }
    }
    select(failed);
    setMessage(
      chosen.length -
        failed.length +
        ' approved. Approved applicants can now sign in and complete their profiles.' +
        (failed.length
          ? ' ' + failed.length + ' could not be approved. Refresh the list before retrying.'
          : ''),
    );
    setProcessing(false);
  }

  function decide(id: string, name: string, approve: boolean) {
    if (!user || busy) return;
    setConfirmation('');
    if (!approve && !window.confirm(`Decline and archive the application from ${name}?`)) return;
    setMessage('');
    review.mutate(
      { id, approve, actorId: user.id },
      {
        onSuccess: () =>
          setMessage(
            approve
              ? `${name} can now sign in and complete their profile. Let them know they’ve been approved.`
              : `Archived the application from ${name}.`,
          ),
      },
    );
  }

  return (
    <section
      className="mb-5 rounded-lg border border-slate-200 bg-white p-5"
      aria-label="Panelist applications"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold">
          Pending applications {applications.data && `(${applications.data.length})`}
        </h2>
        <Button
          variant="outline"
          size="sm"
          disabled={busy || applications.isFetching}
          onClick={() => void applications.refetch()}
        >
          Refresh
        </Button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <label htmlFor="panelist-signup-url" className="text-slate-600">
          Share this signup link
        </label>
        <input
          id="panelist-signup-url"
          readOnly
          value={signupUrl}
          className="min-w-0 flex-auto rounded-md border border-slate-200 bg-slate-50 px-3 py-2"
          onFocus={(event) => event.currentTarget.select()}
        />
        <Button type="button" variant="outline" className="min-h-11" onClick={async () => {
          try {
            await navigator.clipboard.writeText(signupUrl);
            setCopyStatus('Link copied');
          } catch {
            document.getElementById('panelist-signup-url')?.focus();
            setCopyStatus('Select and copy the link above.');
          }
        }}>Copy link</Button>
        <span role="status" className="text-sm text-slate-700">{copyStatus}</span>
      </div>
      {applications.isLoading && <p role="status">Checking for applications…</p>}
      {applications.isError && <p role="alert">Could not load applications. Try refreshing.</p>}
      {review.isError && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {review.error.message}
        </p>
      )}
      {message && (
        <p role="status" className="mt-2 text-sm text-emerald-800">
          {message}
        </p>
      )}
      {Boolean(applications.data?.length) && (
        <>
          <p className="mt-1 text-sm text-slate-600">
            Approval allows profile setup. Eligibility checks are still required before tasting. No automatic
            email is sent.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
              <input
                className="size-5"
                type="checkbox"
                checked={chosen.length === pending.length}
                disabled={busy}
                onChange={(event) => select(event.target.checked ? pending.map((row) => row.id) : [])}
              />
              Select all pending applications
            </label>
            {chosen.length > 0 && confirmation !== selection && (
              <Button disabled={busy || applications.isError} onClick={() => setConfirmation(selection)}>
                Approve selected ({chosen.length})
              </Button>
            )}
          </div>
          {chosen.length > 0 && confirmation === selection && (
            <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
              <p className="text-sm font-semibold">
                Allow these applicants to sign in and set up their profiles?
              </p>
              <ul className="break-all text-sm">
                {chosen.map((row) => (
                  <li key={row.id}>{row.email || row.name}</li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={busy || applications.isError || applications.isFetching}
                  onClick={() => void approveSelected()}
                >
                  Confirm approval
                </Button>
                <Button variant="outline" disabled={busy} onClick={() => setConfirmation('')}>
                  Cancel
                </Button>
              </div>
            </div>
          )}
          {processing && <p role="status">Approving accounts…</p>}
          <ul className="mt-3 divide-y divide-slate-100">
            {applications.data?.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <input
                  className="size-5"
                  type="checkbox"
                  aria-label={'Select application from ' + (row.email || row.name)}
                  checked={selected.includes(row.id)}
                  disabled={busy}
                  onChange={(event) =>
                    select(
                      event.target.checked ? [...selected, row.id] : selected.filter((id) => id !== row.id),
                    )
                  }
                />
                <div className="min-w-0 flex-1 basis-40 [overflow-wrap:anywhere] text-sm">
                  <strong>{row.name}</strong>
                  <p className="text-slate-600">{row.email}</p>
                  {row.created_at && (
                    <span className="text-xs text-slate-500">
                      Applied {new Date(row.created_at).toLocaleDateString()}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 max-sm:w-full">
                  <Button
                    variant="outline"
                    className="min-h-11 max-sm:flex-1"
                    disabled={busy || applications.isError}
                    onClick={() => decide(row.id, row.email || row.name || 'this applicant', false)}
                  >
                    Decline
                  </Button>
                  <Button
                    className="min-h-11 max-sm:flex-1"
                    disabled={busy || applications.isError}
                    onClick={() => decide(row.id, row.name || 'This applicant', true)}
                  >
                    Approve
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
