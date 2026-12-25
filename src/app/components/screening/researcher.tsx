import { useState } from 'react'
import { usePanelists, useProducts } from '../../lib/hooks'
import { Button } from '../ui/button'
import { ActivityForm, card, control, useScreening, type Send } from './shared'
import {
  decline,
  outcomes,
  taskFor,
  validatePacket,
  type Packet,
  type ResearchView,
  type Session,
} from '../../../../supabase/functions/panel-screening/domain'

function Install({ send, busy }: { send: Send; busy: boolean }) {
  const [packet, setPacket] = useState<Packet>()
  const [error, setError] = useState('')
  return (
    <section className={card}>
      <h2 className="text-lg font-semibold">Set up panel screening</h2>
      <p>
        Choose the private JSON prepared from the interview, activity booklet and corrected sample sequence. The
        protocol will be locked for this workspace. Keep the file with researchers only.
      </p>
      <label className="block">
        Screening file
        <input
          type="file"
          className={control}
          accept=".json"
          disabled={busy}
          onChange={async (e) => {
            const file = e.target.files?.[0]
            setPacket(undefined)
            setError('')
            if (!file) return
            try {
              const parsed = JSON.parse(await file.text())
              validatePacket(parsed)
              setPacket(parsed)
            } catch {
              setError('Check the screening file. It must include 21 questions and all 36 complete sequences.')
            }
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {packet && (
        <>
          <p>{packet.version} · 36 candidates · 7 taste cups · 4 salt and 4 bitter samples · 9 vials</p>
          <p>The corrected sequence has seven taste cups. Confirm this with the session lead before use.</p>
          <Button disabled={busy} onClick={() => send({ action: 'install', packet })}>
            Install for this workspace
          </Button>
        </>
      )}
    </section>
  )
}

function Release({ step, send, busy }: { step: number; send: Send; busy: boolean }) {
  const { data: products = [] } = useProducts(step >= 2)
  const [productIds, setProductIds] = useState<string[]>([])
  return (
    <>
      {step >= 2 && (
        <fieldset className="space-y-2 rounded-lg bg-amber-50 p-3">
          <legend className="font-semibold">Products for this activity</legend>
          <p>
            Choose verified product declarations covering every sample and accompaniment, including crackers. Check
            ingredients, cross-contact, interview responses and serving order together.
          </p>
          {!products.length && <p>Add products and verify their allergen declarations in Studies first.</p>}
          <div className="max-h-52 overflow-y-auto">
            {products.map((product) => (
              <label key={product.id} className="block py-1">
                <input
                  type="checkbox"
                  checked={productIds.includes(product.id)}
                  onChange={(e) =>
                    setProductIds(
                      e.target.checked
                        ? [...productIds, product.id]
                        : productIds.filter((id) => id !== product.id),
                    )
                  }
                />{' '}
                {product.name} · {product.id.slice(0, 8)}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <Button
        disabled={busy || (step >= 2 && !productIds.length)}
        onClick={() => {
          if (window.confirm('Have you confirmed suitability, serving order and readiness with this candidate?'))
            void send({ action: 'release', confirmed: true, productIds })
        }}
      >
        Start next activity
      </Button>
    </>
  )
}

function Responses({
  session,
  packet,
  code,
  cheese,
}: {
  session: Session
  packet: Packet
  code: string
  cheese: string
}) {
  return (
    <section className={card}>
      <h2 className="text-lg font-semibold">Submitted answers</h2>
      {!session.submissions.length && <p>Awaiting interview.</p>}
      {session.submissions.map(({ answers, at }, i) => {
        const task = taskFor(packet, code, cheese, i)
        const attempted = task.fields.filter((f) => answers[f.id]?.[0] !== decline)
        const matches = attempted.filter((f) => answers[f.id]?.[0] === packet.keys[i]?.[f.id]).length
        return (
          <details key={i} className="border-t border-slate-200 pt-3">
            <summary className="cursor-pointer font-semibold">
              {task.title}
              {[2, 3, 4].includes(i) &&
                ' · ' +
                  matches +
                  '/' +
                  attempted.length +
                  ' matched · ' +
                  (task.fields.length - attempted.length) +
                  ' declined'}
            </summary>
            <p className="text-xs text-slate-500">{new Date(at).toLocaleString()}</p>
            {answers.sample ? (
              <p>Sample declined</p>
            ) : (
              <dl className="divide-y divide-slate-100">
                {task.fields.map((f) => (
                  <div key={f.id} className="grid gap-2 py-2 sm:grid-cols-2">
                    <dt>{f.label}</dt>
                    <dd className="break-words font-medium">
                      {answers[f.id]?.join(', ') || '—'} {answers[f.id + '-other']?.[0]}
                      {packet.keys[i] && (
                        <span className="block text-xs text-teal-800">
                          {i === 5 ? 'Vial reference' : 'Key'} · {packet.keys[i][f.id]}
                        </span>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </details>
        )
      })}
      <p className="text-xs text-slate-600">
        Rank matches compare absolute positions. Review partial rankings, plate responses, vial descriptions and
        cheese notes manually.
      </p>
    </section>
  )
}

function Review({ session, send, busy }: { session: Session; send: Send; busy: boolean }) {
  const [outcome, setOutcome] = useState(session.review?.outcome ?? '')
  const [notes, setNotes] = useState(session.review?.notes ?? '')
  return (
    <section className={card}>
      <h2 className="text-lg font-semibold">Researcher decision</h2>
      <p>Review performance, availability and panel needs. Contact the candidate separately within five days.</p>
      <label className="block">
        Outcome
        <select className={control} value={outcome} onChange={(e) => setOutcome(e.target.value)}>
          <option value="">Choose an outcome</option>
          {outcomes.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      </label>
      <label className="block">
        Private notes
        <textarea className={control} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      <Button disabled={busy || !outcome} onClick={() => send({ action: 'review', outcome, notes })}>
        Save decision
      </Button>
      {session.review && (
        <p>
          Recorded · {session.review.outcome} · {new Date(session.review.at).toLocaleString()}
        </p>
      )}
    </section>
  )
}

export default function ResearcherScreening() {
  const [code, setCode] = useState('')
  const [userId, setUserId] = useState('')
  const [cheese, setCheese] = useState('')
  const { data: panelists = [], error } = usePanelists()
  const { data, send, message, busy, isLoading, refetch, isFetching } = useScreening<ResearchView>(
    code || undefined,
  )
  const { packet, roster = {}, session: s } = data ?? {}
  const assignment = roster[code]
  const assigned = Object.values(roster).map((a) => a.userId)
  const eligible = panelists.filter((p) => p.status === 'active' && !assigned.includes(p.id))
  const active = s?.status === 'open' || s?.status === 'waiting'
  const name = (id: string) => panelists.find((p) => p.id === id)?.name ?? 'Assigned'
  return (
    <main className="mx-auto max-w-5xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Panel screening</h1>
          <p className="text-sm text-slate-600">Researcher workspace · Private serving orders and responses</p>
        </div>
        <Button variant="outline" disabled={busy || isFetching} onClick={() => refetch()}>
          Refresh
        </Button>
      </header>
      {isLoading && <p>Loading screening…</p>}
      {error && <p role="alert">Unable to load panelists.</p>}
      {data && !packet && <Install send={send} busy={busy} />}
      {packet && (
        <div className="grid items-start gap-4 md:grid-cols-[17rem_minmax(0,1fr)]">
          <aside className={card}>
            <p className="text-xs font-medium">{packet.version}</p>
            <h2 className="text-lg font-semibold">{assigned.length} of 36 assigned</h2>
            <label className="block">
              Candidate code
              <select
                className={control}
                disabled={busy}
                value={code}
                onChange={(e) => {
                  setCode(e.target.value)
                  setUserId('')
                  setCheese('')
                }}
              >
                <option value="">Choose candidate</option>
                {Object.keys(packet.orders)
                  .sort()
                  .map((c) => (
                    <option key={c} value={c}>
                      {c} · {roster[c] ? name(roster[c].userId) : 'Available'}
                    </option>
                  ))}
              </select>
            </label>
            {assignment && (
              <p className="font-semibold">
                {name(assignment.userId)} · {assignment.cheese}
              </p>
            )}
            <p className="text-xs text-slate-600">
              Use the code printed on the candidate’s paperwork. Assignments appear in their task inbox.
            </p>
          </aside>
          <div key={code} className="min-w-0 space-y-4">
            {!code ? (
              <div className={card}>Choose a candidate to assign screening or review a session.</div>
            ) : (
              !assignment && (
                <section className={card}>
                  <h2 className="text-lg font-semibold">Assign {code}</h2>
                  <label className="block">
                    Active panelist
                    <select className={control} value={userId} onChange={(e) => setUserId(e.target.value)}>
                      <option value="">Choose panelist</option>
                      {eligible.map((p) => (
                        <option value={p.id} key={p.id}>
                          {p.name} · {p.panelistId ?? p.email}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    Activity 5 cheese code
                    <input
                      className={control}
                      value={cheese}
                      maxLength={3}
                      inputMode="numeric"
                      onChange={(e) => setCheese(e.target.value)}
                    />
                  </label>
                  <Button
                    disabled={busy || !userId || !/^\d{3}$/.test(cheese)}
                    onClick={() => {
                      if (window.confirm('Lock ' + code + ' to ' + name(userId) + ' with cheese ' + cheese + '?'))
                        void send({ action: 'assign', userId, cheese })
                    }}
                  >
                    Assign interview
                  </Button>
                </section>
              )
            )}
            {code && (
              <section className={card}>
                <h2 className="text-lg font-semibold">Serving order · {code}</h2>
                {[2, 3, 4, 5, 6].map((i) => (
                  <div key={i}>
                    <p className="text-slate-600">{packet.steps[i].title}</p>
                    <p className="font-mono font-bold">
                      {i === 6
                        ? assignment?.cheese || cheese || 'Choose cheese code'
                        : packet.orders[code][i].join(' → ')}
                    </p>
                  </div>
                ))}
                <details>
                  <summary className="cursor-pointer font-semibold">Researcher key</summary>
                  {[2, 3, 4, 5].map((i) => (
                    <p key={i} className="mt-2">
                      {packet.steps[i].title} ·{' '}
                      {packet.orders[code][i].map((c) => c + ' ' + packet.keys[i][c]).join(' · ')}
                    </p>
                  ))}
                </details>
              </section>
            )}
            {s && assignment && (
              <>
                <section className={card}>
                  <h2 className="text-lg font-semibold">
                    {s.step} of 7 submitted · {s.status}
                  </h2>
                  {active && <p>{packet.steps[s.step].title}</p>}
                  {s.status === 'waiting' && <Release key={s.step} step={s.step} busy={busy} send={send} />}
                  {active && (
                    <Button
                      variant="outline"
                      className={s.status === 'waiting' ? 'ml-2' : ''}
                      disabled={busy}
                      onClick={() => {
                        if (window.confirm('Stop this session and clear any unsent draft?'))
                          void send({ action: 'stop' })
                      }}
                    >
                      Stop session
                    </Button>
                  )}
                </section>
                {s.step === 1 && s.status === 'open' && (
                  <ActivityForm
                    key={data?.revision}
                    task={taskFor(packet, code, assignment.cheese, 1)}
                    step={1}
                    draft={s.draft}
                    busy={busy}
                    send={send}
                  />
                )}
                <Responses session={s} packet={packet} code={code} cheese={assignment.cheese} />
                {s.status === 'complete' && <Review key={data?.revision} session={s} send={send} busy={busy} />}
                {!active && s.status !== 'erased' && (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      if (
                        window.prompt(
                          'Permanently erase answers and notes? The assignment stays locked. Type the candidate code to confirm.',
                        ) === code
                      )
                        void send({ action: 'erase', confirmed: true })
                    }}
                  >
                    Erase screening answers
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      )}
      <div className="sticky bottom-3 ml-auto w-fit rounded-md bg-slate-900 px-3 text-white">{message}</div>
    </main>
  )
}
