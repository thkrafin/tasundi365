import { local } from './fitness'
export const options = local('reboot', {
  pro: false,
  haptics: true,
  shield: true,
  bio: false,
  theme: 'Automatic',
  left: false,
  big: false,
  quiet: false,
  mascot: true,
  low: false,
})
export const health = local<
  Record<string, { water: number; sleep: number; waist: number; steps: number }>
>('health', {})
export const routine = local(
  'routine',
  [] as { id: string; name: string; days: number[]; done: string[]; at: string; paused: boolean }[],
)
export const rest = local('restDays', {} as Record<string, string>)
export const focus = local('focus', {
  subject: '',
  breaks: false,
  rest: false,
  until: 0,
  notes: '',
})
export const topics = local<Record<string, Record<string, number>>>('topics', {})
export const companion = local('companion', { color: 'Forest', chests: [] as string[] })
