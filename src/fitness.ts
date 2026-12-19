import { writable } from 'svelte/store'
import { dateKey, shift, total } from './model'

export type Run = {
  start: number
  meters: number
  elapsed: number
  assisted: boolean
  splits?: number[]
  path?: number[][]
}
type Snapshot = Partial<Run> & {
  history: Run[]
  live: boolean
  gps: boolean
  allowed: boolean
  message: string
  accuracy: number
  speed: number
  still: boolean
}
function read(): Snapshot {
  return JSON.parse(window.TasundiDevice?.runState?.() || '{"history":[]}')
}
export const runs = writable(read())
export function refresh() {
  runs.set(read())
}
export function local<T>(key: string, initial: T) {
  const stored = localStorage.getItem('365.' + key)
  const store = writable<T>(stored ? JSON.parse(stored) : initial)
  store.subscribe((v) => localStorage.setItem('365.' + key, JSON.stringify(v)))
  return store
}
export const prefs = local('fitness', {
  meters: 3000,
  minutes: 30,
  name: 'comorade',
  motion: true,
  assisted: false,
})
export const workouts = local<Record<string, number>>('workouts', {})
export const weights = local<Record<string, { kg: number; cm: number }>>('weights', {})
export function distance(history: Run[], day: string) {
  return Math.round(
    total(history.filter((r) => dateKey(new Date(r.start)) === day).map((r) => r.meters)),
  )
}
export const lastWeek = (day: string) => Array.from({ length: 7 }, (_, i) => shift(day, i - 6))
export function bmi(cm: number, kg: number) {
  if (!(cm >= 50 && cm <= 275 && kg >= 10 && kg <= 700)) return
  const value = kg / (cm / 100) ** 2
  return {
    value: value.toFixed(1),
    label:
      value < 18.5
        ? 'Underweight'
        : value < 25
          ? 'Healthy range'
          : value < 30
            ? 'Overweight'
            : 'Obesity',
    color:
      value < 18.5
        ? 'var(--sky)'
        : value < 25
          ? 'var(--fill)'
          : value < 30
            ? '#f3b744'
            : 'var(--coral)',
  }
}
