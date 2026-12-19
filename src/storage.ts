import { invoke } from '@tauri-apps/api/core'
import { alarms, type State } from './model'

declare global {
  interface Window {
    TasundiDevice?: {
      awake: (on: boolean) => void
      media: (type: string) => void
      ocr: (image: string) => void
      protect: (on: boolean) => void
      biometric: () => void
      saveFile: (name: string, mime: string, data: string) => void
      vibrate: () => void
      widget: (text: string) => void
      reminders: (text: string) => void
      shortcut: () => string
      readSteps: () => void
      runPrefs: (auto: boolean, outline: boolean, voice: boolean) => void
      restoreRuns: (data: string) => void
      runState: () => string
      runAction: (action: string, assisted: boolean) => void
      schedule: (data: string, ask: boolean) => void
      exportJson: (data: string) => void
      importJson: () => void
      alertNow: () => void
    }
    testDatabase?: (request: unknown) => Promise<unknown>
  }
}
export async function database<T = unknown>(request: unknown): Promise<T> {
  if (import.meta.env.DEV && window.testDatabase) return (await window.testDatabase(request)) as T
  return invoke<T>('database', { request })
}
export function syncAlerts(state: State, ask = false) {
  window.TasundiDevice?.schedule(JSON.stringify(alarms(state)), ask)
}
export function exportFile(raw: string) {
  if (window.TasundiDevice) {
    window.TasundiDevice.exportJson(raw)
    return
  }
  const a = document.createElement('a')
  a.download = 'Tasundi365.json'
  a.href = URL.createObjectURL(new Blob([raw], { type: 'application/json' }))
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}
