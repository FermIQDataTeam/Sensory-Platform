import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../../contexts/auth-context'
import { supabase } from '../../lib/supabase'
import { edgeFunctionErrorMessage } from '../../lib/db/shared'
import { Button } from '../ui/button'
import {
  decline,
  validateAnswers,
  type Action,
  type Answers,
  type Task,
} from '../../../../supabase/functions/panel-screening/domain'

export const card =
  'space-y-4 rounded-xl border border-slate-200 bg-white p-5 text-sm leading-6 text-slate-800 shadow-sm'
export const control = 'mt-1 block w-full rounded-md border border-slate-300 bg-white p-2 text-base text-slate-950'
export type Send = (input: Action) => Promise<boolean>

async function invoke<T>(input: Action) {
  const { data, error } = await supabase.functions.invoke('panel-screening', { body: input })
  if (error) throw new Error(await edgeFunctionErrorMessage(error, 'Screening is unavailable.'))
  return data as T
}

export function useScreening<T extends { revision: number } | null>(code?: string) {
  const { user } = useAuth()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ code?: string; text: string }>()
  const query = useQuery({
    queryKey: ['screening', user?.id, user?.role, code],
    queryFn: () => invoke<T>({ action: 'read', code }),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const send: Send = async (input) => {
    if (busy) return false
    setBusy(true)
    setNotice(undefined)
    try {
      await invoke({ code, revision: query.data?.revision, ...input })
      const updated = await query.refetch()
      setNotice({ code, text: updated.error ? 'Saved. Refresh to see the new record.' : 'Saved' })
      return true
    } catch (error) {
      setNotice({ code, text: error instanceof Error ? error.message : 'Unable to save.' })
      return false
    } finally {
      setBusy(false)
    }
  }
  const message = (
    <div aria-live="polite" className="text-sm font-medium">
      {busy ? 'Saving…' : (query.error?.message ?? (notice?.code === code ? notice?.text : ''))}
    </div>
  )
  return { ...query, data: query.error ? undefined : query.data, busy, send, message }
}

export function ActivityForm({
  task,
  step,
  draft,
  send,
  busy,
}: {
  task: Task
  step: number
  draft: Answers
  send: Send
  busy: boolean
}) {
  const [answers, setAnswers] = useState(draft)
  const [error, setError] = useState('')
  const [dirty, setDirty] = useState(false)
  function update(id: string, values: string[]) {
    const next = { ...answers, [id]: values }
    if (!values.some((v) => v.startsWith('Other'))) delete next[id + '-other']
    setAnswers(next)
    setDirty(true)
    setError('')
  }
  async function submit(final: boolean) {
    try {
      validateAnswers(task, step, answers, final)
      if (final && !window.confirm('Submit this activity? Your responses will be locked.')) return
      if (await send({ action: final ? 'submit' : 'save', answers })) setDirty(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Check your responses.')
    }
  }
  const skipped = answers.sample?.[0] === decline
  return (
    <div className={card}>
      <h2 className="text-xl font-semibold">{task.title}</h2>
      <p>{task.prompt}</p>
      {step === 1 && <p className="font-medium">Transcribe the paper answers. Leave unseen plates blank.</p>}
      {task.codes.length > 0 && (
        <p className="rounded-lg bg-teal-50 p-3 font-semibold text-teal-950">
          {step === 6 ? 'Cheese code' : 'Serving order'} · {task.codes.join(' → ')}
        </p>
      )}
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        {step === 6 && (
          <label>
            <input
              type="checkbox"
              checked={skipped}
              onChange={(e) => {
                setAnswers(e.target.checked ? { sample: [decline] } : {})
                setDirty(true)
                setError('')
              }}
            />{' '}
            Decline this sample and clear its answers
          </label>
        )}
        {!skipped &&
          task.fields.map((f, i) => {
            const selected = answers[f.id] ?? []
            return (
              <div key={f.id}>
                {f.section && task.fields[i - 1]?.section !== f.section && (
                  <h3 className="mb-3 border-t border-slate-200 pt-4 text-base font-bold text-teal-800">
                    {f.section}
                  </h3>
                )}
                <fieldset className="min-w-0 space-y-1">
                  <legend className="font-semibold">
                    {step === 0 && f.id + '. '}
                    {f.label}
                    {f.optional && step === 0 && ' (optional)'}
                  </legend>
                  {f.multiple ? (
                    f.options.map((option) => (
                      <label className="flex items-start gap-2 py-1" key={option}>
                        <input
                          className="mt-1.5"
                          type="checkbox"
                          checked={selected.includes(option)}
                          onChange={(e) =>
                            update(
                              f.id,
                              e.target.checked
                                ? option === 'None'
                                  ? [option]
                                  : [...selected.filter((v) => v !== 'None'), option]
                                : selected.filter((v) => v !== option),
                            )
                          }
                        />
                        {option}
                      </label>
                    ))
                  ) : f.options.length ? (
                    <select
                      className={control}
                      aria-label={f.label}
                      value={selected[0] ?? ''}
                      onChange={(e) => update(f.id, e.target.value ? [e.target.value] : [])}
                    >
                      <option value="">Choose an answer</option>
                      {f.options.map((o) => (
                        <option key={o}>{o}</option>
                      ))}
                    </select>
                  ) : step === 6 || (step === 0 && ['9', '15'].includes(f.id)) ? (
                    <textarea
                      className={control}
                      aria-label={f.label}
                      maxLength={2000}
                      value={selected[0] ?? ''}
                      onChange={(e) => update(f.id, [e.target.value])}
                    />
                  ) : (
                    <input
                      className={control}
                      aria-label={f.label}
                      maxLength={2000}
                      value={selected[0] ?? ''}
                      type={f.id === '20' ? 'email' : f.id === '21' ? 'tel' : 'text'}
                      onChange={(e) => update(f.id, [e.target.value])}
                    />
                  )}
                  {f.specify && selected.some((v) => v.startsWith('Other')) && (
                    <label className="block">
                      Please specify
                      <input
                        className={control}
                        maxLength={500}
                        value={answers[f.id + '-other']?.[0] ?? ''}
                        onChange={(e) => update(f.id + '-other', [e.target.value])}
                      />
                    </label>
                  )}
                </fieldset>
              </div>
            )
          })}
        {error && (
          <p role="alert" className="text-rose-700">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" disabled={!dirty} onClick={() => submit(false)}>
            Save draft
          </Button>
          <Button onClick={() => submit(true)}>Submit activity</Button>
          {dirty && <span>Unsaved changes</span>}
        </div>
      </fieldset>
    </div>
  )
}
