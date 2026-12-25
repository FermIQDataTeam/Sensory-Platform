import { describe, it, expect } from 'vitest'
import {
  advance,
  initialSession,
  participantView,
  taskFor,
  validateAnswers,
  validatePacket,
  type Answers,
  type Packet,
} from '../../../supabase/functions/panel-screening/domain'

const list = (n: number, prefix = '') => Array.from({ length: n }, (_, i) => prefix + (i + 1))
const panelist = { id: 'member', admin: false }
const researcher = { id: 'staff', admin: true }
const code = 'Cheese001'
const cheese = '090'
const makePacket = (): Packet => {
  const keys = { 2: list(7, 'taste'), 3: list(4), 4: list(4), 5: list(9, 'private') }
  const orders = { 2: list(7, '11'), 3: list(4, '22'), 4: list(4, '33'), 5: list(9, '44') }
  return {
    version: 'test',
    guidance: list(9),
    closing: list(2),
    tastes: list(8, 'taste'),
    smells: list(15, 'smell'),
    steps: list(7).map((title) => ({ title, prompt: 'sample prompt' })),
    questions: [0, 4, 6, 11, 7, 6, 3, 2, 0, 2, 6, 4, 2, 8, 0, 2, 5, 5, 3, 0, 0].map((n, i) => ({
      label: 'Question ' + (i + 1),
      section: 'A',
      options: i === 16 ? ['None', 'Other', 'A', 'B', 'C'] : list(n),
    })),
    keys: Object.fromEntries(
      Object.entries(orders).map(([i, codes]) => [
        i,
        Object.fromEntries(codes.map((c, j) => [c, keys[Number(i) as keyof typeof keys][j]])),
      ]),
    ),
    orders: Object.fromEntries(list(36).map((id) => ['Cheese' + id.padStart(3, '0'), structuredClone(orders)])),
  }
}
const p = makePacket()
const task = (i: number) => taskFor(p, code, cheese, i)
function answersFor(i: number): Answers {
  return Object.fromEntries(
    task(i)
      .fields.map((f, j) => [
        f.id,
        [
          i === 0 && j === 19
            ? 'test@example.com'
            : f.optional
              ? ''
              : (f.options[i === 3 || i === 4 ? j : 0] ?? 'text'),
        ],
      ])
      .filter(([k]) => i !== 0 || k !== '14'),
  )
}

describe('private panel screening', () => {
  it('requires 36 complete permutations with separate salt and bitter keys', () => {
    validatePacket(p)
    const broken = makePacket()
    broken.orders.Cheese036[4][2] = broken.orders.Cheese036[4][0]
    expect(() => validatePacket(broken)).toThrow()
    expect(() => validatePacket({ ...p, orders: {} })).toThrow()
    expect(() => validatePacket({ ...p, tastes: [] })).toThrow()
  })
  it('round trips drafts and locks every submitted activity until the researcher releases the next one', () => {
    let s = initialSession()
    s = advance(p, code, cheese, s, { action: 'save', answers: { 1: ['A'] } }, panelist)
    expect(participantView(p, code, cheese, s, 1).draft[1]).toEqual(['A'])
    for (let i = 0; i < 7; i++) {
      if (i) {
        expect(s.status).toBe('waiting')
        expect(participantView(p, code, cheese, s, i).task).toBeUndefined()
        expect(() => advance(p, code, cheese, s, { action: 'release', confirmed: true }, panelist)).toThrow()
        expect(() => advance(p, code, cheese, s, { action: 'release' }, researcher)).toThrow()
        s = advance(p, code, cheese, s, { action: 'release', confirmed: true }, researcher)
      }
      const view = participantView(p, code, cheese, s, i)
      expect(JSON.stringify(view)).not.toMatch(/private|Cheese002|submissions|keys|review/)
      expect(view.task).toEqual(i === 1 ? undefined : task(i))
      const submit = { action: 'submit', answers: answersFor(i) }
      expect(() => advance(p, code, cheese, s, submit, i === 1 ? panelist : researcher)).toThrow()
      s = advance(p, code, cheese, s, submit, i === 1 ? researcher : panelist)
    }
    expect(s.status).toBe('complete')
    expect(s.submissions).toHaveLength(7)
    const review = { action: 'review', outcome: 'Selected', notes: 'private' }
    expect(() => advance(p, code, cheese, s, review, panelist)).toThrow()
    s = advance(p, code, cheese, s, review, researcher)
    expect(s.review?.by).toBe('staff')
    expect(JSON.stringify(participantView(p, code, cheese, s, 15))).not.toContain('private')
    s = advance(p, code, cheese, s, { action: 'erase', confirmed: true }, researcher)
    expect(s.submissions).toEqual([])
    expect(s.review).toBeUndefined()
  })
  it('rejects unknown choices, contradictory answers, missing details and forged fields', () => {
    const invalid: Answers[] = [
      { 17: ['None', 'A'] },
      { 17: ['Other'] },
      { 20: ['bad'] },
      { 2: ['invalid'] },
      { staff: ['notes'] },
    ]
    for (const extra of invalid) {
      expect(() => validateAnswers(task(0), 0, { ...answersFor(0), ...extra }, true)).toThrow()
    }
    validateAnswers(task(0), 0, { ...answersFor(0), 17: ['Other'], '17-other': ['Training'] }, true)
    validateAnswers(task(1), 1, {}, true)
  })
  it('permits declined samples and repeated tastes, but rejects duplicate ranks', () => {
    validateAnswers(task(2), 2, answersFor(2), true)
    validateAnswers(task(6), 6, { sample: ['Declined'] }, true)
    const rank = answersFor(3)
    rank['221'] = ['2']
    expect(() => validateAnswers(task(3), 3, rank, true)).toThrow()
    rank['221'] = ['Declined']
    validateAnswers(task(3), 3, rank, true)
  })
  it('allows stopping during a wait and never reopens a stopped session', () => {
    const s = advance(p, code, cheese, { ...initialSession(), status: 'waiting' }, { action: 'stop' }, panelist)
    expect(s.status).toBe('stopped')
    expect(() => advance(p, code, cheese, s, { action: 'release', confirmed: true }, researcher)).toThrow()
  })
})
