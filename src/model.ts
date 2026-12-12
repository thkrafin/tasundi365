export type Kind = 'prayer' | 'push' | 'squat' | 'study' | 'check' | 'number' | 'duration'
export type Habit = { id: string; kind: Kind; title: string; target: number; position: number }
export type Template = Habit & { start: string; stop: string | null }
export type Timer = {
  minutes: number
  deadline: number
  remaining: number | null
  credited: number
}
export type Log = Habit & {
  single: boolean
  hidden: boolean
  actual: number
  values: number[]
  goals: number[]
  timers: Timer[]
  sessions: { seconds: number; finished: number }[]
}
export type Day = { notes: string; logs: Log[] }
export type State = {
  version: 1
  theme: 'light' | 'dark'
  templates: Template[]
  days: Record<string, Day>
}
export const views = ['Daily', 'Weekly', 'Monthly', 'Yearly'] as const
export const pad = (v: number) => String(v).padStart(2, '0')
export const dateKey = (d: Date) =>
  `${String(d.getFullYear()).padStart(4, '0')}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const dateFrom = (k: string) => new Date(k + 'T12:00:00')
export const today = () => dateKey(new Date())
export function shift(k: string, n: number) {
  const d = dateFrom(k)
  d.setDate(d.getDate() + n)
  return dateKey(d)
}
export function monthShift(k: string, n: number) {
  const d = dateFrom(k),
    day = d.getDate()
  d.setDate(1)
  d.setMonth(d.getMonth() + n)
  const last = new Date(d)
  last.setMonth(last.getMonth() + 1, 0)
  d.setDate(Math.min(day, last.getDate()))
  return dateKey(d)
}
export const format = (k: string, opts: Intl.DateTimeFormatOptions) =>
  dateFrom(k).toLocaleDateString('en-GB', opts)
export const week = (key: string) => Array.from({ length: 7 }, (_, i) => shift(key, i - 3))
export function month(key: string) {
  const first = key.slice(0, 7) + '-01',
    end = dateFrom(monthShift(first, 1))
  end.setDate(0)
  return Array.from({ length: end.getDate() }, (_, i) => first.slice(0, 8) + pad(i + 1))
}
export function year(key: string) {
  return Array.from({ length: 12 }, (_, i) => month(key.slice(0, 4) + '-' + pad(i + 1) + '-01'))
}
export const active = (t: Template, k: string) => t.start <= k && (!t.stop || k < t.stop)
export const uid = () =>
  crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
export const emptyDay = (): Day => ({ notes: '', logs: [] })
export const timer = (minutes: number): Timer => ({
  minutes,
  deadline: 0,
  remaining: null,
  credited: 0,
})
export const total = (values: number[]) => values.reduce((a, b) => a + b, 0)
export function split(target: number, n: number) {
  return Array.from({ length: n }, (_, i) => Math.floor(target / n) + (i < target % n ? 1 : 0))
}
export function makeLog(h: Habit, single = false): Log {
  const n = h.kind === 'squat' ? 3 : h.kind === 'push' || h.kind === 'prayer' ? 5 : 0
  return {
    id: h.id,
    kind: h.kind,
    title: h.title,
    target: h.target,
    position: h.position,
    single,
    hidden: false,
    actual: 0,
    values: Array(n).fill(0),
    goals: n && h.kind !== 'prayer' ? split(h.target, n) : [],
    timers:
      h.kind === 'push'
        ? Array.from({ length: 5 }, () => timer(5))
        : h.kind === 'study'
          ? [timer(25)]
          : [],
    sessions: [],
  }
}
export function entries(state: State, k: string): Log[] {
  const saved = state.days[k]?.logs ?? [],
    seen = new Set(saved.map((l) => l.id))
  return [
    ...saved.filter((l) => !l.hidden),
    ...state.templates.filter((t) => active(t, k) && !seen.has(t.id)).map((t) => makeLog(t)),
  ].sort((a, b) => a.position - b.position)
}
export const actual = (l: Log) => (l.values.length ? total(l.values) : l.actual)
export const fraction = (l: Log) => Math.min(1, actual(l) / l.target)
export const percent = (p: number) => `${p >= 1 ? 100 : Math.min(99.9, Math.round(p * 1000) / 10)}%`
export const average = (v: number[]) => (v.length ? total(v) / v.length : 0)
export const score = (s: State, k: string) => (s.days[k] ? average(entries(s, k).map(fraction)) : 0)
export const minutes = (seconds: number) => Math.round(seconds / 6) / 10
export const int = (v: number, min = 0, max = 1000000) =>
  Math.max(min, Math.min(max, Math.trunc(Number(v) || 0)))
export function limits(state: State) {
  const edges = new Map<string, number>()
  for (const t of state.templates) {
    edges.set(t.start, (edges.get(t.start) || 0) + 1)
    if (t.stop) edges.set(t.stop, (edges.get(t.stop) || 0) - 1)
  }
  let count = 0
  for (const date of [...edges.keys()].sort()) {
    count += edges.get(date)!
    if (count > 20) throw Error('Maximum 20 recurring habits including built-ins.')
  }
  for (const k of Object.keys(state.days))
    if (entries(state, k).length > 24) throw Error(`24-habit limit reached on ${k}.`)
}
export function versioned(
  templates: Template[],
  id: string,
  key: string,
  patch: Partial<Pick<Habit, 'title' | 'target'>> | null,
) {
  const next: Template[] = []
  for (const t of templates) {
    if (t.id !== id || !active(t, key)) {
      next.push(t)
      continue
    }
    if (t.start < key) next.push({ ...t, stop: key })
    if (patch) next.push({ ...t, ...patch, start: key })
  }
  return next
}
export const left = (t: Timer, now: number) =>
  t.deadline ? Math.max(0, t.deadline - now) : (t.remaining ?? t.minutes * 60000)
export function clock(ms: number) {
  const seconds = Math.ceil(ms / 1000)
  return `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`
}
export function changeTimer(
  l: Log,
  i: number,
  action: 'toggle' | 'reset' | 'finish' | 'configure',
  now: number,
  duration?: number,
) {
  const t = l.timers[i],
    remaining = left(t, now)
  if (action === 'configure') {
    if (!t.deadline) l.timers[i] = timer(int(duration!, 1, l.kind === 'push' ? 20 : 1440))
    return
  }
  if (action === 'toggle' && !t.deadline) {
    if (!remaining) t.credited = 0
    t.deadline = now + (remaining || t.minutes * 60000)
    t.remaining = null
    return
  }
  if (t.deadline && l.kind === 'study') {
    const elapsed = Math.floor((t.minutes * 60000 - remaining) / 1000)
    const added = Math.max(0, elapsed - t.credited)
    if (added) {
      l.actual += added
      l.sessions.push({ seconds: added, finished: Math.min(now, t.deadline) })
      t.credited = elapsed
    }
  }
  if (action === 'reset') l.timers[i] = timer(t.minutes)
  else {
    t.remaining = remaining
    t.deadline = 0
  }
}
export function alarms(state: State) {
  return Object.entries(state.days).flatMap(([day, d]) =>
    d.logs.flatMap((l) =>
      l.hidden
        ? []
        : l.timers.flatMap((t, i) =>
            t.deadline
              ? [
                  {
                    id: `${day}-${l.id}-${i}`,
                    day,
                    habit: l.id,
                    index: i,
                    deadline: t.deadline,
                    title: l.title + (l.kind === 'push' ? ` · Set ${i + 1}` : ''),
                  },
                ]
              : [],
          ),
    ),
  )
}
export function analytics(s: State, selected: string, now: string) {
  const keys = Object.keys(s.days)
      .filter((k) => k <= now)
      .sort(),
    complete = new Set(keys.filter((k) => score(s, k) >= 1))
  let longest = 0,
    run = 0,
    previous = '',
    current = 0
  for (const k of complete) {
    run = previous && shift(previous, 1) === k ? run + 1 : 1
    longest = Math.max(longest, run)
    previous = k
  }
  for (let k = complete.has(now) ? now : shift(now, -1); complete.has(k); k = shift(k, -1))
    current++
  const range = year(selected)
    .flat()
    .filter((k) => k <= now)
  const consistency = new Map<string, { title: string; done: number; days: number }>()
  for (const k of range)
    for (const l of entries(s, k)) {
      const row = consistency.get(l.id) ?? { title: l.title, done: 0, days: 0 }
      row.title = l.title
      row.days++
      if (fraction(l) === 1) row.done++
      consistency.set(l.id, row)
    }
  const mean = (dates: string[]) => average(dates.filter((k) => k <= now).map((k) => score(s, k)))
  return {
    current,
    longest,
    consistency: [...consistency.values()],
    weekly: mean(week(selected)),
    monthly: mean(month(selected)),
    yearly: mean(range),
  }
}
export function pinchIndex(view: number, ratio: number) {
  return int(view + (ratio < 0.78 ? 1 : ratio > 1.27 ? -1 : 0), 0, 3)
}
export function pinch(node: HTMLElement, change: (ratio: number) => void) {
  let start = 0,
    last = 0,
    locked = false
  const distance = (t: TouchList) =>
    Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)
  function begin(e: TouchEvent) {
    if (!locked && e.touches.length === 2) {
      start = last = distance(e.touches)
      e.preventDefault()
    }
  }
  function move(e: TouchEvent) {
    if (start && e.touches.length === 2) {
      last = distance(e.touches)
      e.preventDefault()
    }
  }
  function end(e: TouchEvent) {
    if (start && e.touches.length < 2) {
      locked = true
      change(last / start)
      start = 0
    }
    if (!e.touches.length) locked = false
  }
  function cancel() {
    start = 0
    locked = false
  }
  node.addEventListener('touchstart', begin, { passive: false })
  node.addEventListener('touchmove', move, { passive: false })
  node.addEventListener('touchend', end)
  node.addEventListener('touchcancel', cancel)
  return {
    destroy() {
      node.removeEventListener('touchstart', begin)
      node.removeEventListener('touchmove', move)
      node.removeEventListener('touchend', end)
      node.removeEventListener('touchcancel', cancel)
    },
  }
}
