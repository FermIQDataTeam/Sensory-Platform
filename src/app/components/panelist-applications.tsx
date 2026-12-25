import { useState } from 'react';
import { useAuth } from '../contexts/auth-context';
import { usePanelistApplications, useReviewPanelistApplication } from '../lib/hooks';
import { Button } from './ui/button';

export function PanelistApplications() {
  const { user } = useAuth();
  const enabled = user?.role === 'admin' && user.orgSlug === 'nfi';
  const applications = usePanelistApplications(enabled);
  const review = useReviewPanelistApplication();
  const [message, setMessage] = useState('');

  if (!enabled) return null;

  function decide(id: string, name: string, approve: boolean) {
    if (!user || review.isPending) return;
    if (!approve && !window.confirm(`Decline and archive the application from ${name}?`)) return;
    setMessage('');
    review.mutate({ id, approve, actorId: user.id }, {
      onSuccess: () => setMessage(approve
        ? `${name} can now sign in and complete their profile. Let them know they’ve been approved.`
        : `Archived the application from ${name}.`),
    });
  }

  return (
    <section className="mb-5 rounded-lg border border-slate-200 bg-white p-5" aria-label="Panelist applications">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold">Pending applications {applications.data && `(${applications.data.length})`}</h2>
        <Button variant="outline" size="sm" disabled={applications.isFetching} onClick={() => void applications.refetch()}>Refresh</Button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <label htmlFor="panelist-signup-url" className="text-slate-600">Share this signup link</label>
        <input id="panelist-signup-url" readOnly value={new URL('/?signup=panelist', window.location.origin).href}
          className="min-w-0 flex-auto rounded-md border border-slate-200 bg-slate-50 px-3 py-2"
          onFocus={event => event.currentTarget.select()} />
      </div>
      {applications.isLoading && <p role="status">Checking for applications…</p>}
      {applications.isError && <p role="alert">Could not load applications. Try refreshing.</p>}
      {review.isError && <p role="alert" className="mt-2 text-sm text-red-700">{review.error.message}</p>}
      {message && <p role="status" className="mt-2 text-sm text-emerald-800">{message}</p>}
      {Boolean(applications.data?.length) && (
        <>
          <p className="mt-1 text-sm text-slate-600">Approval allows profile setup. Eligibility checks are still required before tasting. No automatic email is sent.</p>
          <ul className="mt-3 divide-y divide-slate-100">
            {applications.data?.map(row => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 break-all text-sm">
                  <strong>{row.name}</strong>
                  <p className="text-slate-600">{row.email}</p>
                  {row.created_at && <span className="text-xs text-slate-500">Applied {new Date(row.created_at).toLocaleDateString()}</span>}
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" disabled={review.isPending} onClick={() => decide(row.id, row.email || row.name || 'this applicant', false)}>Decline</Button>
                  <Button disabled={review.isPending} onClick={() => decide(row.id, row.name || 'This applicant', true)}>Approve</Button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
