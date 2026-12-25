export type Step = { title: string; prompt: string }
type Question = { section: string; label: string; options: string[] }
export type Order = Record<number, string[]>
export type Packet = {
  version: string
  steps: Step[]
  questions: Question[]
  guidance: string[]
  closing: string[]
  tastes: string[]
  smells: string[]
  orders: Record<string, Order>
  keys: Record<number, Record<string, string>>
}
export type Answers = Record<string, string[]>
export type Assignment = { userId: string; cheese: string }
export type Session = {
  step: number
  status: 'open' | 'waiting' | 'complete' | 'stopped' | 'erased'
  draft: Answers
  submissions: { answers: Answers; at: string; by: string }[]
  releases: { at: string; by: string; productIds: string[] }[]
  review?: { outcome: string; notes: string; at: string; by: string }
}
export type Field = Question & { id: string; multiple?: boolean; optional?: boolean; specify?: boolean }
export type Task = Step & { fields: Field[]; codes: string[] }
export type ParticipantView = {
  code: string
  revision: number
  step: number
  status: Session['status']
  draft: Answers
  task?: Task
  guidance: string[]
  closing: string[]
  version: string
  next?: string
}
export type ResearchView = {
  packet?: Packet
  roster: Record<string, Assignment>
  revision: number
  session?: Session
  code?: string
}
export const outcomes = ['Selected', 'Reserve', 'Not selected', 'Needs follow-up']
export const decline = 'Declined'

export class ScreeningError extends Error {}
export function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new ScreeningError(message)
}
const validText = (v: unknown) => typeof v === 'string' && v.trim().length > 0 && v.length <= 2000
function strings(v: unknown, length: number) {
  return Array.isArray(v) && v.length === length && v.every(validText) && new Set(v).size === length
}
export function validatePacket(p: Packet) {
  const bad = 'Use the complete screening JSON from the two forms and corrected workbook.'
  check(
    p &&
      validText(p.version) &&
      Array.isArray(p.steps) &&
      p.steps.length === 7 &&
      p.steps.every((s) => validText(s?.title) && validText(s?.prompt)) &&
      strings(p.guidance, 9) &&
      strings(p.closing, 2) &&
      strings(p.tastes, 8) &&
      strings(p.smells, 15) &&
      ![...p.tastes, ...p.smells].includes(decline),
    bad,
  )
  const sizes = [0, 4, 6, 11, 7, 6, 3, 2, 0, 2, 6, 4, 2, 8, 0, 2, 5, 5, 3, 0, 0]
  check(
    Array.isArray(p.questions) &&
      p.questions.length === sizes.length &&
      p.questions.every((q, i) => validText(q?.section) && validText(q.label) && strings(q.options, sizes[i])),
    bad,
  )
  check(p.keys && p.orders && Object.keys(p.orders).length === 36, bad)
  for (const [i, count] of [
    [2, 7],
    [3, 4],
    [4, 4],
    [5, 9],
  ]) {
    const codes = Object.keys(p.keys[i] ?? {})
    const labels = Object.values(p.keys[i] ?? {})
    check(strings(labels, count) && codes.every((c) => /^\d{3}$/.test(c)), bad)
    if (i === 2)
      check(
        labels.every((l) => p.tastes.includes(l) && l !== 'Not sure'),
        bad,
      )
    if (i === 3 || i === 4) check(labels.sort().join('') === '1234', bad)
    for (const [id, order] of Object.entries(p.orders)) {
      check(
        /^Cheese(00[1-9]|0[12]\d|03[0-6])$/.test(id) &&
          strings(order?.[i], count) &&
          order[i].every((c) => codes.includes(c)),
        'Check serving order for ' + id,
      )
    }
  }
}

export function taskFor(p: Packet, code: string, cheese: string, step: number): Task {
  const { title, prompt } = p.steps[step]
  const codes = step === 6 ? [cheese] : (p.orders[code][step] ?? [])
  let fields: Field[]
  if (step === 0) {
    fields = p.questions.map(({ label, section, options }, i) => ({
      id: String(i + 1),
      label,
      section,
      options,
      multiple: [14, 17].includes(i + 1),
      optional: i + 1 === 14,
      specify: [4, 17, 18].includes(i + 1),
    }))
  } else if (step === 1) {
    fields = Array.from({ length: 12 }, (_, i) => ({
      id: String(i + 1),
      label: 'Plate ' + (i + 1),
      section: '',
      options: [],
      optional: true,
    }))
  } else if (step === 6) {
    fields = ['Appearance', 'Smell', 'Taste', 'Mouthfeel and aftertaste'].map((label) => ({
      id: label,
      label,
      section: '',
      options: [],
    }))
  } else {
    const choices = step === 2 ? p.tastes : step === 5 ? p.smells : ['1', '2', '3', '4']
    fields = codes.map((id, i) => ({
      id,
      label: i + 1 + '. Sample ' + id,
      section: '',
      options: [...choices, decline],
    }))
  }
  return { title, prompt, fields, codes }
}

export function validateAnswers(task: Task, step: number, a: Answers, final: boolean) {
  check(a && typeof a === 'object' && !Array.isArray(a), 'Invalid answers')
  if (step === 6 && a.sample?.[0] === decline) {
    check(Object.keys(a).length === 1 && strings(a.sample, 1), 'Clear cheese responses to decline.')
    return
  }
  const allowed = new Set<string>()
  const ranks = new Set<string>()
  for (const f of task.fields) {
    allowed.add(f.id)
    const values = a[f.id] ?? []
    const error = 'Check ' + f.label
    check(
      Array.isArray(values) &&
        values.every((v) => typeof v === 'string' && v.length <= 2000) &&
        new Set(values).size === values.length &&
        (f.multiple || values.length <= 1),
      error,
    )
    if (final && !f.optional) check(values[0]?.trim(), error)
    if (f.options.length)
      check(
        values.every((v) => f.options.includes(v)),
        error,
      )
    if (values.includes('None')) check(values.length === 1, error)
    if (f.specify && values.some((v) => v.startsWith('Other'))) {
      const detail = f.id + '-other'
      allowed.add(detail)
      const extra = a[detail] ?? []
      check(
        Array.isArray(extra) &&
          extra.length <= 1 &&
          extra.every((v) => typeof v === 'string' && v.length <= 500) &&
          (!final || extra[0]?.trim()),
        'Please specify the other option for question ' + f.id,
      )
    }
    if (final && step === 0 && f.id === '20') check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values[0]), error)
    if (final && (step === 3 || step === 4) && values[0] !== decline) {
      check(!ranks.has(values[0]), 'Use each rank only once. Choose Declined for any skipped cup.')
      ranks.add(values[0])
    }
  }
  check(
    Object.keys(a).every((k) => allowed.has(k) && Array.isArray(a[k])),
    'Unexpected answer field',
  )
}

export function initialSession(): Session {
  return { step: 0, status: 'open', draft: {}, submissions: [], releases: [] }
}

export function participantView(
  p: Packet,
  code: string,
  cheese: string,
  s: Session,
  revision: number,
): ParticipantView {
  const open = s.status === 'open' && s.step !== 1
  return {
    code,
    revision,
    status: s.status,
    step: s.step,
    version: p.version,
    guidance: p.guidance,
    closing: p.closing,
    draft: open ? s.draft : {},
    next: p.steps[s.step]?.title,
    task: open ? taskFor(p, code, cheese, s.step) : undefined,
  }
}

export type Action = {
  action: string
  productIds?: string[]
  revision?: number
  answers?: Answers
  confirmed?: boolean
  outcome?: string
  notes?: string
  code?: string
  userId?: string
  cheese?: string
  packet?: Packet
}
export function advance(
  p: Packet,
  code: string,
  cheese: string,
  s: Session,
  input: Action,
  actor: { id: string; admin: boolean },
): Session {
  const event = { by: actor.id, at: new Date().toISOString() }
  const { action, answers, outcome, notes } = input
  const active = s.status === 'open' || s.status === 'waiting'
  if (action === 'stop' && active) return { ...s, status: 'stopped', draft: {} }
  if (actor.admin && action === 'erase' && input.confirmed === true && !active) {
    return { ...initialSession(), status: 'erased' }
  }
  if (actor.admin && action === 'review' && s.status === 'complete') {
    check(
      outcome && outcomes.includes(outcome) && typeof notes === 'string' && notes.length <= 2000,
      'Check review',
    )
    return { ...s, review: { outcome, notes, ...event } }
  }
  if (actor.admin && action === 'release' && s.status === 'waiting') {
    check(input.confirmed === true, 'Confirm readiness and sample suitability first.')
    return { ...s, status: 'open', releases: [...s.releases, { ...event, productIds: input.productIds ?? [] }] }
  }
  check(
    s.status === 'open' && actor.admin === (s.step === 1) && (action === 'save' || action === 'submit') && answers,
    'This activity is unavailable.',
  )
  const final = action === 'submit'
  validateAnswers(taskFor(p, code, cheese, s.step), s.step, answers, final)
  if (!final) return { ...s, draft: answers }
  return {
    ...s,
    draft: {},
    submissions: [...s.submissions, { answers, ...event }],
    step: s.step + 1,
    status: s.step + 1 === p.steps.length ? 'complete' : 'waiting',
  }
}
