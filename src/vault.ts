import { get, set, del, entries, setMany, createStore } from 'idb-keyval'
import { strFromU8 } from 'fflate'
export type Entry = {
  id: string
  day: string
  title: string
  body: string
  mood: string
  tags: string
  star: boolean
  trash: boolean
  files: string[]
  time: number
}
const store = createStore('tasundi-vault', 'journal')
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n))
const enc = new TextEncoder()
let deviceKey: Promise<CryptoKey> | undefined
function key() {
  return (deviceKey ??= (async () => {
    let value = await get<CryptoKey>('device-key')
    if (!value) {
      value = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
        'encrypt',
        'decrypt',
      ])
      await set('device-key', value)
    }
    return value
  })())
}
async function seal(data: string, k: CryptoKey) {
  const iv = random(12)
  const bytes = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, enc.encode(data))
  return { iv, bytes }
}
async function open(box: Awaited<ReturnType<typeof seal>>, k: CryptoKey) {
  return strFromU8(
    new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: box.iv }, k, box.bytes)),
  )
}
export async function derive(pin: string, salt: Uint8Array<ArrayBuffer>) {
  const input = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, [
    'deriveKey',
  ])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
    input,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}
export async function setPin(pin: string) {
  const salt = random(16)
  await set('pin', { salt, box: await seal('diary', await derive(pin, salt)) })
}
export async function checkPin(pin: string) {
  const p = await get('pin')
  if (!p) return true
  try {
    return (await open(p.box, await derive(pin, p.salt))) === 'diary'
  } catch {
    return false
  }
}
export const locked = () => get('pin').then(Boolean)
export const removePin = () => del('pin')
export async function snapshotDay(day: string, getData: () => Promise<string>) {
  if ((await get('snapshot-date')) === day) return
  const data = await getData()
  if (!Object.keys(JSON.parse(data).days || {}).length) return
  const box = await seal(data, await key())
  await setMany([
    ['snapshot', box],
    ['snapshot-date', day],
  ])
}
export async function readSnapshot() {
  const box = await get('snapshot')
  if (!box) throw Error('No daily snapshot yet.')
  return open(box, await key())
}
let queue = Promise.resolve()
export function saveEntry(entry: Entry | null, id: string) {
  const text = JSON.stringify(entry)
  const save = queue.then(async () => {
    if (entry) await set(id, await seal(text, await key()), store)
    else await del(id, store)
  })
  queue = save.catch(() => {})
  return save
}
export async function journal() {
  await queue
  const all: Entry[] = []
  for (const [, box] of await entries(store)) all.push(JSON.parse(await open(box, await key())))
  return all.sort((a, b) => b.time - a.time)
}
export async function merge(items: Entry[]) {
  const pairs: [string, unknown][] = []
  for (const e of items) {
    if (
      !e ||
      typeof e.id !== 'string' ||
      !Array.isArray(e.files) ||
      !e.files.every((s) => /^data:(image\/(jpeg|png)|audio\/mp4);base64,/.test(s)) ||
      ![e.body, e.title, e.tags, e.mood, e.day].every((v) => typeof v === 'string')
    )
      throw Error('Invalid journal')
    pairs.push([e.id, await seal(JSON.stringify(e), await key())])
  }
  await setMany(pairs, store)
}
const base64 = (b: Uint8Array) => {
  let s = ''
  for (let i = 0; i < b.length; i += 16384) s += String.fromCharCode(...b.subarray(i, i + 16384))
  return btoa(s)
}
const decode = (s: string) => new Uint8Array(Array.from(atob(s), (c) => c.charCodeAt(0)))
export async function pack(data: unknown, password: string) {
  const salt = random(16),
    box = await seal(JSON.stringify(data), await derive(password, salt))
  return JSON.stringify({
    reboot: 2,
    salt: base64(salt),
    iv: base64(box.iv),
    data: base64(new Uint8Array(box.bytes)),
  })
}
export async function unpack(raw: string, password: string) {
  const obj = JSON.parse(raw)
  return JSON.parse(
    await open(
      { iv: decode(obj.iv), bytes: decode(obj.data).buffer },
      await derive(password, decode(obj.salt)),
    ),
  )
}
