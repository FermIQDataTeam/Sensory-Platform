import { Link } from 'react-router'
import { Button } from '../ui/button'
import { ActivityForm, card, useScreening } from './shared'
import type { ParticipantView } from '../../../../supabase/functions/panel-screening/domain'

export function useScreeningInbox() {
  return useScreening<ParticipantView | null>()
}

export function ScreeningInbox({ data }: { data: ParticipantView | null | undefined }) {
  if (!data || data.status === 'erased') return null
  return (
    <section className={card}>
      <h2 className="text-lg font-semibold">Panel screening · {data.code}</h2>
      <p>
        {data.next ?? 'Screening complete'} · {data.status}
      </p>
      <Button asChild>
        <Link to="/panelist/screening">View screening</Link>
      </Button>
    </section>
  )
}

export default function ParticipantScreening() {
  const { data, message, busy, send, isLoading, refetch } = useScreening<ParticipantView | null>()
  const active = data && ['open', 'waiting'].includes(data.status)
  return (
    <main className="mx-auto max-w-2xl space-y-4">
      <Link className="text-sm underline" to="/panelist">
        Back to tasks
      </Link>
      <h1 className="text-2xl font-bold">Panel screening {data?.code}</h1>
      {isLoading && <p>Checking your assignment…</p>}
      {data === null && <p>No screening assigned.</p>}
      {data && (
        <>
          <p className="text-sm text-slate-600">
            {data.version} · {data.step} of 7 parts submitted
          </p>
          {active && data.step === 0 && (
            <div className={card}>
              <h2 className="font-semibold">How your responses are used</h2>
              <p>
                Researchers will review your contact details, background, availability, food preferences and
                activity responses for panel selection. They can see submitted answers. Saved drafts let you resume
                later.
              </p>
              <p>
                Read the study privacy notice provided by the researcher before starting. You can stop at any time.
                Contact the team below to withdraw your data.
              </p>
            </div>
          )}
          {active && data.step > 0 && (
            <details key={data.step} className={card} open={data.step === 1}>
              <summary className="cursor-pointer font-bold">Before you start · Instructions and safety</summary>
              <ul className="list-disc space-y-1 pl-5">
                {data.guidance.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </details>
          )}
          {active && data.step > 1 && (
            <p className="text-sm font-medium text-teal-900">
              You can decline any sample or stop at any time. Tell the researcher immediately if you feel unwell.
            </p>
          )}
          {data.task ? (
            <ActivityForm
              key={data.step}
              task={data.task}
              step={data.step}
              draft={data.draft}
              send={send}
              busy={busy}
            />
          ) : (
            active && (
              <div className={card}>
                <h2 className="text-lg font-bold">{data.next}</h2>
                <p>
                  {data.status === 'waiting'
                    ? 'Wait for the researcher to start this activity.'
                    : 'Put your device away. Use the paper sheet for the 12 plates and give it to the researcher.'}
                </p>
                <Button variant="outline" onClick={() => refetch()}>
                  Check for next activity
                </Button>
              </div>
            )
          )}
          {data.status === 'complete' && (
            <div className={card}>
              <h2 className="font-bold">Thank you for taking part.</h2>
              <p>{data.closing[0]}</p>
            </div>
          )}
          {!active && data.status !== 'complete' && <p>Screening has stopped.</p>}
          {active && (
            <Button
              disabled={busy}
              variant="outline"
              onClick={() => {
                if (
                  window.confirm(
                    'Stop screening? This clears your draft and ends the session. Previous submissions remain with the researcher.',
                  )
                )
                  void send({ action: 'stop' })
              }}
            >
              Stop screening
            </Button>
          )}
          {message}
          <p className="text-sm text-slate-600">{data.closing[1]}</p>
        </>
      )}
      {!data && message}
      {!data && !isLoading && (
        <Button variant="outline" onClick={() => refetch()}>
          Refresh
        </Button>
      )}
    </main>
  )
}
