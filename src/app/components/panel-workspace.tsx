import { useState } from 'react';
import {
  Bell,
  ChartNoAxesColumn,
  CircleCheck,
  Clock3,
  ClipboardList,
  ListChecks,
  RefreshCw,
  UserCheck,
  Users,
} from 'lucide-react';
import type { Product, QuestionnaireResponse } from '../data/survey-domain';
import type { PanelistInfo } from '../lib/database';
import { panelistReadiness } from '../lib/panelist-profile';
import { summarizeProgress } from '../lib/tasting-workflow';
import { designOf } from '../lib/serving-order';
import { PanelistDirectory } from './panelist-directory';
import { PanelistInviteForm } from './panelist-invite-form';
import { PanelistPerformancePanel } from './panelist-performance';
import { Button } from './ui/button';
import { Progress } from './ui/progress';

interface Props {
  products: Product[];
  panelists: PanelistInfo[];
  responses: QuestionnaireResponse[];
  configure: (productId: string, additions?: string[]) => void;
  configureSet: (products: Product[], additions: string[]) => void;
  refresh: () => void;
  fetching: boolean;
  updated: number;
  loading: boolean;
  failed: boolean;
  initialStudy?: string;
  applications?: React.ReactNode;
}
const tabs = [
  ['Panelists', Users],
  ['Launch checklist', ListChecks],
  ['Progress', ChartNoAxesColumn],
] as const;
const cards = [
  ['Needs attention', Clock3, 'bg-amber-50 text-amber-800'],
  ['Ready to match', UserCheck, 'bg-blue-50 text-blue-800'],
  ['Outstanding', ClipboardList, 'bg-slate-100 text-slate-700'],
  ['Completed', CircleCheck, 'bg-emerald-50 text-emerald-800'],
] as const;
export function PanelWorkspace({
  products,
  panelists,
  responses,
  configure,
  configureSet,
  refresh,
  fetching,
  updated,
  loading,
  failed,
  applications,
  initialStudy = '',
}: Props) {
  const [tab, setTab] = useState(initialStudy ? 2 : 0);
  const [group, setGroup] = useState(-1);
  const [inviting, setInviting] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const [study, setStudy] = useState(initialStudy);
  const [selected, setSelected] = useState<string[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  const [assigning, setAssigning] = useState(false);
  const active = products.filter((p) => p.status === 'active');
  const options = products.filter((p) => p.status === 'active' || p.status === 'completed');
  const focused = options.find((p) => p.id === study);
  const tasks = focused ? [focused] : active;
  const drafts = products.filter((p) => p.status === 'draft');
  const progress = summarizeProgress(tasks, responses);
  const status = (person: PanelistInfo) => {
    const p = progress.people.get(person.id);
    if (p) return p.done === p.total ? 3 : 2;
    return panelistReadiness(person) === 'ready' ? 1 : 0;
  };
  const counts = [0, 0, 0, 0];
  for (const p of panelists) counts[status(p)]++;
  const visible = panelists.filter((p) => group < 0 || status(p) === group);
  const selectedPeople = visible.filter((p) => p.status === 'active' && selected.includes(p.id));
  const assignment = chosen.flatMap((id) => drafts.filter((p) => p.id === id));
  const done = progress.counts[2],
    total = progress.people.size;
  const percent = total ? Math.round((done / total) * 100) : 0;
  function resetSelection() {
    setSelected([]);
    setChosen([]);
    setAssigning(false);
  }
  function selectTab(n: number) {
    setTab(n);
    setNotifications(false);
    setInviting(false);
    setGroup(-1);
    resetSelection();
  }
  function showGroup(n: number) {
    selectTab(0);
    setGroup(n);
  }
  if (loading)
    return (
      <div className="h-52 animate-pulse rounded-2xl bg-slate-100 p-6" role="status">
        Loading your panel…
      </div>
    );
  if (failed)
    return (
      <div role="alert" className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
        <p>Could not verify the roster and response totals.</p>
        <Button onClick={refresh} disabled={fetching}>
          Retry
        </Button>
      </div>
    );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-widest text-slate-600">Study workspace</p>
          <h1 className="text-xl font-bold tracking-tight [overflow-wrap:anywhere]">
            {tab === 1 ? 'Study launch' : (focused?.name ?? 'Active studies')}
          </h1>
        </div>
        <Button
          variant="outline"
          aria-expanded={notifications}
          aria-label="Panel notifications"
          onClick={() => setNotifications(!notifications)}
        >
          <Bell />
          {drafts.length + counts[0]}
        </Button>
      </div>
      {notifications && (
        <div className="space-y-2 rounded-2xl border bg-white p-4">
          <h3 className="font-bold">Notifications</h3>
          <div className="flex flex-wrap gap-2">
            {!!counts[0] && (
              <Button variant="outline" onClick={() => showGroup(0)}>
                {counts[0]} need attention
              </Button>
            )}
            {!!drafts.length && (
              <Button variant="outline" onClick={() => selectTab(1)}>
                {drafts.length} draft studies
              </Button>
            )}
            {!counts[0] && !drafts.length && (
              <span className="text-sm">No outstanding profile or draft notices.</span>
            )}
          </div>
        </div>
      )}
      <nav className="flex flex-wrap gap-x-4 border-b border-slate-200" aria-label="Panel workspace">
        {tabs.map(([name, Icon], i) => (
          <button
            key={name}
            aria-pressed={i === tab}
            onClick={() => selectTab(i)}
            className="flex min-h-11 items-center gap-2 border-b-2 border-transparent text-sm font-semibold text-slate-600 aria-pressed:border-slate-950 aria-pressed:text-slate-950"
          >
            <Icon className="hidden size-4 sm:block" />
            {name}
          </button>
        ))}
      </nav>
      {tab !== 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <select
            className="min-h-11 max-w-full rounded-lg border border-slate-200 bg-white px-3 text-base sm:text-sm"
            aria-label="Study for assignment progress"
            value={focused?.id ?? ''}
            onChange={(event) => {
              setStudy(event.target.value);
              selectTab(tab);
            }}
          >
            <option value="">All active studies</option>
            {options.map((p) => (
              <option value={p.id} key={p.id}>
                {p.name} · {p.status === 'completed' ? 'closed' : p.status}
              </option>
            ))}
          </select>
          <Button variant="outline" size="sm" onClick={refresh} disabled={fetching}>
            <RefreshCw className={fetching ? 'animate-spin' : ''} />
            {fetching ? 'Updating…' : 'Refresh'}
          </Button>
        </div>
      )}
      {tab === 0 && (
        <>
          {applications}
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            {cards.map(([name, Icon, color], i) => (
              <button
                key={name}
                onClick={() => showGroup(group === i ? -1 : i)}
                aria-pressed={group === i}
                className="flex min-w-0 flex-col justify-between gap-2 rounded-xl bg-white p-3 text-left hover:bg-emerald-50 aria-pressed:bg-emerald-50 aria-pressed:ring-1 aria-pressed:ring-emerald-700 sm:p-4"
              >
                <span className="text-sm font-semibold">{name}</span>
                <span className="flex w-full items-center justify-between text-3xl font-bold tabular-nums">
                  {counts[i]}
                  <span className={'rounded-xl p-2 ' + color}>
                    <Icon className="size-5" />
                  </span>
                </span>
              </button>
            ))}
          </div>
          <p className="text-sm text-slate-600">
            Outstanding means at least one assigned tasting is unfinished.
          </p>
          {group >= 0 && (
            <Button size="sm" variant="outline" onClick={() => showGroup(-1)}>
              Show all panelists
            </Button>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold">Panelists · {visible.length}</h2>
            <Button
              variant={selectedPeople.length || inviting ? 'outline' : 'default'}
              aria-expanded={inviting}
              onClick={() => {
                resetSelection();
                setInviting(!inviting);
              }}
            >
              {inviting ? 'Close invitations' : 'Invite panelists'}
            </Button>
          </div>
          <div hidden={!inviting}>
            <PanelistInviteForm />
          </div>
          {selectedPeople.length > 0 && (
            <div className="selection-bar space-y-3 rounded-xl bg-slate-100 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <strong>{selectedPeople.length} active panelists selected</strong>
                <Button variant="ghost" onClick={resetSelection}>
                  Clear
                </Button>
                <Button variant={assigning ? 'outline' : 'default'} onClick={() => setAssigning(!assigning)}>
                  Assign samples
                </Button>
              </div>
              {assigning && (
                <div className="space-y-2">
                  <p className="text-sm">
                    Choose a draft, or select multiple unassigned single samples in serving-column order.
                    Review the eligible recipients before saving or launching.
                  </p>
                  {!drafts.length && (
                    <p className="text-sm text-amber-900">
                      Create a draft study first. For an active study, use its existing setup.
                    </p>
                  )}
                  {drafts.map((p) => {
                    const canGroup = (item: Product) =>
                      !item.isMultiSample &&
                      !item.isCalibration &&
                      !designOf(item) &&
                      !item.assignedPanelistIds?.length;
                    const locked =
                      assignment.length > 0 &&
                      !chosen.includes(p.id) &&
                      (!canGroup(p) || !canGroup(assignment[0]) || p.projectId !== assignment[0].projectId);
                    return (
                      <label
                        key={p.id}
                        className="flex min-h-11 items-center gap-2 text-sm has-disabled:opacity-50"
                      >
                        <input
                          type="checkbox"
                          disabled={locked}
                          checked={chosen.includes(p.id)}
                          onChange={(e) =>
                            setChosen(
                              e.target.checked ? [...chosen, p.id] : chosen.filter((id) => id !== p.id),
                            )
                          }
                        />
                        {p.name}
                      </label>
                    );
                  })}
                  <Button
                    disabled={!assignment.length}
                    onClick={() => {
                      const ids = selectedPeople.map((p) => p.id);
                      if (assignment.length === 1) configure(assignment[0].id, ids);
                      else configureSet(assignment, ids);
                    }}
                  >
                    Review eligibility
                  </Button>
                </div>
              )}
            </div>
          )}
          {panelists.length ? (
            <PanelistDirectory
              key={group + '-' + study}
              panelists={visible}
              progress={progress.people}
              selected={selected}
              onSelect={(ids) => {
                setSelected(ids);
                if (ids.length) setInviting(false);
                if (!ids.length) {
                  setAssigning(false);
                  setChosen([]);
                }
              }}
            />
          ) : (
            <div className="rounded-xl border bg-white p-6 text-center">
              No panelists yet. Invite your first panelist above.
            </div>
          )}
          <details className="rounded-xl bg-white p-4">
            <summary className="cursor-pointer font-semibold">Panel performance and training</summary>
            <PanelistPerformancePanel />
          </details>
        </>
      )}
      {tab === 1 && (
        <section className="space-y-3 rounded-2xl bg-white p-4">
          <h3 className="text-lg font-bold">Launch checklist</h3>
          {!drafts.length && (
            <p className="text-sm text-slate-600">No drafts awaiting launch. Create a study from Studies.</p>
          )}
          {drafts.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 border-t py-3">
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <strong>{p.name}</strong>
                <p className="text-sm text-slate-600">
                  {p.isMultiSample ? 'Triangle test' : 'Single sample'} · {p.assignedPanelistIds?.length ?? 0}{' '}
                  assigned
                </p>
              </div>
              <Button variant="outline" onClick={() => configure(p.id)}>
                Check readiness
              </Button>
            </div>
          ))}
        </section>
      )}
      {tab === 2 && (
        <section className="space-y-5 rounded-2xl bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-bold">Panel completion</h3>
            <span className="text-sm text-emerald-800">
              Updated {new Date(updated).toLocaleTimeString()} · refreshes every 30s
            </span>
          </div>
          {!total ? (
            <p>No panelists assigned to this selection.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2" role="status">
                <strong className="text-3xl">{percent}%</strong>
                {done} of {total} finished all assigned tasks
              </div>
              <Progress value={percent} />
              <p className="text-sm text-slate-600">
                {progress.counts[0]} awaiting first submission · {progress.counts[1]} partially complete
              </p>
            </>
          )}
          <h3 className="font-semibold">Submitted questionnaires</h3>
          {progress.tasks.map((row) => (
            <div key={row.task.id} className="space-y-2">
              <div className="flex flex-wrap justify-between gap-2 text-sm">
                <span className="[overflow-wrap:anywhere]">{row.task.name}</span>
                <strong>
                  {row.done} / {row.total}
                </strong>
              </div>
              <Progress value={row.total ? (100 * row.done) / row.total : 0} />
            </div>
          ))}
          <p className="text-sm text-slate-600">
            Counts each assigned panelist once per study, including triangle tests and repeat runs. Drafts
            remain private.
          </p>
        </section>
      )}
    </div>
  );
}
