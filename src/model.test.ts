import { describe, it, expect } from 'vitest'
import {
  analytics,
  changeTimer,
  entries,
  fraction,
  left,
  limits,
  makeLog,
  month,
  monthShift,
  percent,
  pinchIndex,
  score,
  shift,
  versioned,
  week,
  year,
  type State,
  type Template,
} from './model'
const make = (kind: Template['kind'], target: number): Template => ({
  id: kind,
  kind,
  title: kind,
  target,
  position: 0,
  start: '2024-01-01',
  stop: null,
})
const initial = (): State => ({
  version: 1,
  theme: 'light',
  templates: [make('prayer', 5), make('push', 50), make('squat', 60), make('study', 7200)],
  days: {},
})
describe('local calendar', () => {
  it('centers across December, month-end and leap boundaries', () => {
    expect(week('2025-01-01')).toEqual([
      '2024-12-29',
      '2024-12-30',
      '2024-12-31',
      '2025-01-01',
      '2025-01-02',
      '2025-01-03',
      '2025-01-04',
    ])
    expect(shift('2024-02-28', 1)).toBe('2024-02-29')
    expect(monthShift('2024-02-29', 12)).toBe('2025-02-28')
    expect(monthShift('2024-03-31', -1)).toBe('2024-02-29')
    expect(month('2025-02-03')).toHaveLength(28)
    expect(year('2000-01-01').flat()).toHaveLength(366)
    expect(year('2100-01-01').flat()).toHaveLength(365)
  })
  it('saturates navigation at daily and yearly with a dead band', () => {
    expect([0, 1, 2, 3].map((i) => pinchIndex(i, 0.5))).toEqual([1, 2, 3, 3])
    expect([0, 1, 2, 3].map((i) => pinchIndex(i, 2))).toEqual([0, 0, 1, 2])
    expect(pinchIndex(2, 1.08)).toBe(2)
  })
})
describe('health and focus', () => {
  it('counts actual repetitions without double credit or rounding 99.99% up', () => {
    const state = initial(),
      logs = entries(state, '2025-01-03')
    logs[0].values = [1, 1, 0, 1, 0]
    expect(fraction(logs[0])).toBe(0.6)
    logs[1].values = [20, 20, 20, 0, 0]
    expect(fraction(logs[1])).toBe(1)
    for (const [count, expected] of [
      [30, '50%'],
      [40, '66.7%'],
      [60, '100%'],
    ] as const) {
      logs[2].values = [count, 0, 0]
      expect(percent(fraction(logs[2]))).toBe(expected)
    }
    expect(percent(0.99999)).toBe('99.9%')
    state.days['2025-01-03'] = { logs, notes: '' }
    expect(score(state, '2025-01-03')).toBe(0.65)
  })
  it('persists independent deadlines and resumes without marking reps', () => {
    const l = makeLog(make('push', 50))
    changeTimer(l, 0, 'configure', 1, 0)
    expect(l.timers[0].minutes).toBe(1)
    changeTimer(l, 1, 'configure', 1, 50)
    expect(l.timers[1].minutes).toBe(20)
    changeTimer(l, 0, 'toggle', 1000)
    changeTimer(l, 1, 'toggle', 1100)
    changeTimer(l, 0, 'toggle', 16005)
    expect(left(l.timers[0], 90000)).toBe(44995)
    const restored = JSON.parse(JSON.stringify(l))
    changeTimer(restored, 0, 'toggle', 90000)
    expect(left(restored.timers[0], 134994)).toBe(1)
    changeTimer(restored, 0, 'finish', 200000)
    expect(fraction(restored)).toBe(0)
    expect(left(restored.timers[1], 200000)).toBe(1001100)
  })
  it('credits paused study only once and reconciles expired sessions', () => {
    const l = makeLog(make('study', 7200))
    changeTimer(l, 0, 'toggle', 1000)
    changeTimer(l, 0, 'toggle', 61000)
    expect(l.actual).toBe(60)
    changeTimer(l, 0, 'toggle', 65000)
    changeTimer(l, 0, 'finish', 2000000)
    changeTimer(l, 0, 'finish', 2001000)
    expect(l.actual).toBe(1500)
    changeTimer(l, 0, 'toggle', 3000000)
    changeTimer(l, 0, 'finish', 5000000)
    expect(l.actual).toBe(3000)
  })
})
describe('history', () => {
  it('maintains dated versions, checks later full dates and preserves overrides', () => {
    const s = initial()
    s.templates = versioned(s.templates, 'study', '2026-01-01', { title: 'Reading' })
    expect(entries(s, '2025-12-31')[3].title).toBe('study')
    expect(entries(s, '2026-01-01')[3].title).toBe('Reading')
    s.days['2026-02-01'] = {
      logs: Array.from({ length: 20 }, (_, i) =>
        makeLog({ ...make('check', 1), id: String(i) }, true),
      ),
      notes: '',
    }
    limits(s)
    s.templates.push(make('number', 5))
    expect(() => limits(s)).toThrow('24')
  })
  it('computes capped completion, streaks and consistency without future bias', () => {
    const s = initial()
    s.templates = [make('number', 2)]
    for (const k of ['2024-01-01', '2024-01-02', '2024-01-04'])
      s.days[k] = { logs: [{ ...makeLog(s.templates[0]), actual: 3 }], notes: '' }
    const a = analytics(s, '2024-01-03', '2024-01-03')
    expect([a.current, a.longest, a.yearly]).toEqual([2, 2, 2 / 3])
    expect(a.consistency[0]).toMatchObject({ days: 3, done: 2 })
  })
})
