<script lang="ts">
  import { onMount, onDestroy, tick } from 'svelte'
  import {
    Camera,
    Mic,
    Image,
    PenLine,
    Star,
    Trash2,
    Lock,
    Plus,
    Search,
    ScanLine,
    ArrowLeft,
  } from 'lucide-svelte'
  import { uid, format, entries, actual, fraction, minutes, type State } from './model'
  import { runs, distance, workouts } from './fitness'
  import { journal, saveEntry, checkPin, setPin, locked, removePin, type Entry } from './vault'
  import { options } from './reboot'
  import Paper from './Paper.svelte'
  import DOMPurify from 'dompurify'
  export let date: string
  export let state: State
  export let action: string
  export let notify: (s: string) => void
  let list: Entry[] = [],
    entry: Entry | undefined,
    query = '',
    filter = '',
    favorites = false,
    trash = false
  let ready = false,
    pin = '',
    hasPin = false,
    privacy = false,
    recording = false,
    scan = '',
    scanning = false,
    drawing = false,
    ocr = false
  let body: HTMLDivElement,
    pad: HTMLCanvasElement,
    input: HTMLInputElement,
    ink = false,
    saveState = '',
    revision = 0
  let lockTimer: number,
    initial = true,
    active = true
  let more = false,
    formatting = false,
    attachments = false
  const clean = (s: string) =>
    DOMPurify.sanitize(s, {
      ALLOWED_TAGS: [
        'p',
        'br',
        'div',
        'li',
        'ol',
        'ul',
        'strong',
        'b',
        'i',
        'em',
        'u',
        'h2',
        'blockquote',
      ],
      ALLOWED_ATTR: [],
    })
  function text(html: string) {
    const el = document.createElement('div')
    el.innerHTML = clean(html)
    return el.innerText || el.textContent || ''
  }
  $: shown = list.filter(
    (e) =>
      e.trash === trash &&
      (!favorites || e.star) &&
      (!filter || e.day === filter) &&
      (!query ||
        [e.title, e.tags, text(e.body), e.day]
          .join(' ')
          .toLowerCase()
          .includes(query.toLowerCase())),
  )
  async function unlock(bio = false) {
    if (!bio && !(await checkPin(pin))) {
      notify('Incorrect diary PIN')
      return
    }
    pin = ''
    try {
      list = await journal()
    } catch {
      notify('Unable to open encrypted diary.')
      return
    }
    if (!active) return
    ready = true
    if (initial && action && action !== 'diary') {
      initial = false
      await create(action)
    }
  }
  function closeVault() {
    ready = false
    entry = undefined
    list = []
    privacy = false
    scan = ''
    drawing = false
    pin = ''
    initial = false
  }
  function visibility() {
    clearTimeout(lockTimer)
    if (document.hidden && hasPin) lockTimer = window.setTimeout(closeVault, 60000)
  }
  function receive(e: Event) {
    if (!entry) return
    const data = (e as CustomEvent<string>).detail
    if (scanning && data.startsWith('data:image')) scan = data
    else attach(data)
  }
  function recorded(e: Event) {
    recording = (e as CustomEvent<string>).detail === 'on'
    document.documentElement.classList.toggle('recording', recording)
  }
  function recognized(e: Event) {
    ocr = false
    const s = (e as CustomEvent<string>).detail
    if (!s) {
      notify('No printed Latin text found.')
      return
    }
    if (entry) append(s)
  }
  function biometric() {
    if ($options.bio && hasPin) void unlock(true)
  }
  onMount(() => {
    window.TasundiDevice?.protect($options.shield)
    window.addEventListener('reboot-media', receive)
    window.addEventListener('reboot-record', recorded)
    window.addEventListener('reboot-text', recognized)
    window.addEventListener('reboot-unlocked', biometric)
    document.addEventListener('visibilitychange', visibility)
    void locked().then((v) => {
      hasPin = v
      if (!v) void unlock()
    })
  })
  onDestroy(() => {
    active = false
    clearTimeout(lockTimer)
    if (recording) window.TasundiDevice?.media('stop')
    document.documentElement.classList.remove('recording')
    window.TasundiDevice?.protect(false)
    window.removeEventListener('reboot-media', receive)
    window.removeEventListener('reboot-record', recorded)
    window.removeEventListener('reboot-text', recognized)
    window.removeEventListener('reboot-unlocked', biometric)
    document.removeEventListener('visibilitychange', visibility)
  })
  async function edit(e: Entry) {
    more = false
    formatting = false
    attachments = false
    entry = e
    saveState = ''
    await tick()
    body.innerHTML = clean(e.body)
    window.scrollTo(0, 0)
  }
  async function create(mode = 'write') {
    const e: Entry = {
      id: uid(),
      day: date,
      title: '',
      mood: '',
      tags: '',
      star: false,
      trash: false,
      body: '',
      files: [],
      time: Date.now(),
    }
    await edit(e)
    if (mode === 'note') append(state.days[date]?.notes || '')
    else if (mode === 'draw') draw()
    else if (['scan', 'gallery', 'voice', 'photo'].includes(mode)) capture(mode)
    else body.focus()
  }
  function save() {
    if (!entry) return
    entry.body = clean(body.innerHTML)
    entry.time = Date.now()
    list = [entry, ...list.filter((x) => x.id !== entry?.id)]
    const rev = ++revision
    saveState = 'Saving…'
    void saveEntry(entry, entry.id)
      .then(() => {
        if (revision === rev) saveState = 'Saved'
      })
      .catch(() => {
        saveState = 'Save failed'
        notify('Storage error. Keep the entry open.')
      })
  }
  function append(s: string) {
    const p = document.createElement('p')
    p.innerText = s
    body.append(p)
    save()
  }
  function summary() {
    const day = entry!.day,
      logs = entries(state, day)
    append(
      `${logs.filter((l) => fraction(l) === 1).length}/${logs.length} habits · ${distance($runs.history, day)} m run · ${$workouts[day] || 0} min workout\n` +
        logs
          .filter((l) => actual(l) > 0)
          .map((l) => `${l.title}: ${l.kind === 'study' ? minutes(actual(l)) + ' min' : actual(l)}`)
          .join('\n') +
        '\nHow did today feel?',
    )
  }
  function capture(mode: string) {
    attachments = false
    scanning = mode === 'scan' || mode === 'gallery'
    if (window.TasundiDevice) window.TasundiDevice.media(mode)
    else input.click()
  }
  function attach(data: string) {
    scan = ''
    drawing = false
    if (entry && data) {
      if (entry.files.includes(data)) {
        notify('Already attached.')
        return
      }
      entry.files = [...entry.files, data]
      save()
    }
  }
  function move(i: number, n: number) {
    if (!entry) return
    const files = entry.files.slice(),
      [v] = files.splice(i, 1)
    if (n) files.splice(i + n, 0, v)
    entry.files = files
    save()
  }
  async function draw() {
    drawing = true
    await tick()
    const c = pad.getContext('2d')!
    c.fillStyle = '#fff'
    c.fillRect(0, 0, pad.width, pad.height)
    c.lineWidth = 4
    c.lineCap = 'round'
  }
  function stroke(e: PointerEvent, start = false) {
    if (!ink && !start) return
    const c = pad.getContext('2d')!,
      r = pad.getBoundingClientRect()
    const x = ((e.clientX - r.left) * pad.width) / r.width,
      y = ((e.clientY - r.top) * pad.height) / r.height
    if (start) {
      pad.setPointerCapture(e.pointerId)
      ink = true
      c.beginPath()
      c.moveTo(x, y)
    } else {
      c.lineTo(x, y)
      c.stroke()
    }
  }
  async function pdf(e: Entry) {
    const { jsPDF } = await import('jspdf')
    const doc = new jsPDF({ compress: true })
    const prose = [e.title, e.day, e.mood, e.tags, text(e.body)].filter(Boolean).join('\n')
    const sheet = document.createElement('canvas')
    sheet.width = 1100
    sheet.height = 1540
    const c = sheet.getContext('2d')!
    function clear() {
      c.fillStyle = 'white'
      c.fillRect(0, 0, 1100, 1540)
      c.fillStyle = '#112a21'
      c.font = '30px sans-serif'
    }
    function add() {
      doc.addImage(sheet.toDataURL('image/jpeg', 0.9), 'JPEG', 5, 5, 200, 280)
    }
    clear()
    let y = 70,
      line = ''
    for (const ch of prose + '\n') {
      if (ch === '\n' || c.measureText(line + ch).width > 995) {
        if (y > 1490) {
          add()
          doc.addPage()
          clear()
          y = 70
        }
        c.fillText(line, 50, y)
        y += 46
        line = ''
      }
      if (ch !== '\n') line += ch
    }
    add()
    for (const file of e.files.filter((f) => f.startsWith('data:image'))) {
      const img = doc.getImageProperties(file),
        s = Math.min(200 / img.width, 287 / img.height)
      doc.addPage()
      doc.addImage(file, img.fileType, (210 - img.width * s) / 2, 5, img.width * s, img.height * s)
    }
    window.TasundiDevice?.saveFile(
      `Diary-${e.day}.pdf`,
      'application/pdf',
      doc.output('datauristring'),
    )
  }
</script>

<input
  hidden
  bind:this={input}
  type="file"
  accept="image/*"
  on:change={() => {
    const f = input.files?.[0]
    if (!f) return
    const r = new FileReader()
    r.onload = () => receive(new CustomEvent('media', { detail: r.result }))
    r.readAsDataURL(f)
    input.value = ''
  }}
/>
<div class="journal">
  {#if !ready}
    <section class="panel">
      <h2>Private diary</h2>
      <input type="password" inputmode="numeric" placeholder="Diary PIN" bind:value={pin} />
      <button class="wide primary" on:click={() => unlock()}>Unlock</button>
      {#if hasPin && $options.bio}<button
          class="wide"
          on:click={() => window.TasundiDevice?.biometric()}
        >
          Use fingerprint or face
        </button>{/if}
    </section>
  {:else if !entry}
    <div class="row spread">
      <h1>My diary</h1>
      <button aria-label="Diary privacy" on:click={() => (privacy = !privacy)}>
        <Lock size={17} />
      </button>
    </div>
    {#if privacy}<section class="panel">
        <h3>Privacy · Encrypted on device</h3>
        <label class="row">
          <input
            type="checkbox"
            bind:checked={$options.shield}
            on:change={(e) => window.TasundiDevice?.protect(e.currentTarget.checked)}
          />Prevent screenshots
        </label>
        {#if hasPin}
          <label class="row">
            <input type="checkbox" bind:checked={$options.bio} />Allow biometric unlock
          </label>
          <button on:click={closeVault}>Lock now</button>
          <button
            on:click={async () => {
              await removePin()
              hasPin = false
              $options.bio = false
            }}
          >
            Remove PIN
          </button>
        {:else}
          <input
            type="password"
            inputmode="numeric"
            placeholder="New PIN · 6 or more digits"
            bind:value={pin}
          />
          <button
            disabled={!/^\d{6,}$/.test(pin)}
            on:click={async () => {
              await setPin(pin)
              pin = ''
              hasPin = true
              notify('PIN saved')
            }}
          >
            Set PIN
          </button>
        {/if}
        <small>
          Locks when you leave Diary or after a minute in the background. Keep your PIN safe.
        </small>
      </section>{/if}
    <button class="primary wide" on:click={() => create()}><Plus size={19} />Write a memory</button>
    <div class="row">
      <input type="search" bind:value={query} placeholder="Search diary" /><button
        aria-label="Scan paper"
        on:click={() => create('scan')}
      >
        <ScanLine size={20} />
      </button>
    </div>
    <details>
      <summary>Filter & recently deleted</summary>
      <div class="row">
        <input type="date" aria-label="Filter diary date" bind:value={filter} /><button
          class:active={favorites}
          aria-label="Favorites"
          on:click={() => (favorites = !favorites)}
        >
          <Star size={17} />
        </button><button class:active={trash} aria-label="Trash" on:click={() => (trash = !trash)}>
          <Trash2 size={17} />
        </button>
      </div>
      {#if filter}<button on:click={() => (filter = '')}>All dates</button>{/if}
    </details>
    {#each shown as e}
      <section class="panel">
        <button class="memory" on:click={() => edit(e)}>
          <small>
            {e.star ? '★ ' : ''}{e.day} · {e.mood}
            {e.tags}
            {e.day.slice(5) === date.slice(5) && e.day !== date ? '· On this day' : ''}
          </small>
          <b>{e.title || text(e.body).slice(0, 60) || 'Journal entry'}</b>
          <small>
            {e.files.length ? `${e.files.length} attachments · ` : ''}{text(e.body).slice(0, 110)}
          </small>
        </button>
        {#if trash}<div class="row">
            <button
              on:click={async () => {
                e.trash = false
                await saveEntry(e, e.id)
                list = [...list]
              }}
            >
              Restore
            </button>
            <button
              class="danger"
              on:click={async () => {
                if (confirm('Delete permanently?')) {
                  await saveEntry(null, e.id)
                  list = list.filter((v) => v.id !== e.id)
                }
              }}
            >
              Delete forever
            </button>
          </div>{/if}
      </section>
    {:else}<p class="hint">
        {trash ? 'Trash is empty.' : 'Capture a thought, a photo or a handwritten page.'}
      </p>{/each}
  {:else}
    {@const current = entry}
    <div class="row spread">
      <button
        aria-label="Back to diary"
        disabled={recording || ocr || saveState === 'Save failed'}
        on:click={() => (entry = undefined)}
      >
        <ArrowLeft size={18} />
      </button>
      <small>
        {format(entry.day, { day: 'numeric', month: 'short', year: 'numeric' })} · {saveState}
      </small>
      <button
        aria-label="Entry options"
        disabled={recording}
        class:active={more}
        on:click={() => (more = !more)}
      >
        •••
      </button>
    </div>
    {#if more}
      <div class="row">
        <button
          class:active={entry.star}
          aria-label="Favorite entry"
          on:click={() => {
            current.star = !current.star
            save()
          }}
        >
          <Star size={17} />
        </button>
        <button on:click={() => pdf(current)}>PDF</button>
        <button
          aria-label="Move to trash"
          disabled={recording || ocr}
          on:click={() => {
            current.trash = true
            save()
            entry = undefined
          }}
        >
          <Trash2 size={17} />
        </button>
      </div>
      <input
        type="date"
        aria-label="Entry date"
        value={entry.day}
        on:change={(e) => {
          if (e.currentTarget.value) {
            current.day = e.currentTarget.value
            save()
          }
        }}
      />
      <div class="row">
        {#each ['😄', '🙂', '😐', '😔', '😤'] as mood}<button
            class="grow mood"
            class:active={entry.mood === mood}
            on:click={() => {
              current.mood = mood
              save()
            }}
          >
            {mood}
          </button>{/each}
      </div>
      <input
        placeholder="#tags or folder"
        value={entry.tags}
        on:input={(e) => {
          current.tags = e.currentTarget.value
          save()
        }}
      />
      <div class="row tools">
        <button on:click={summary}>Daily summary</button><button
          on:click={() => append('Grateful for…\nWhat I learned…\nTomorrow…')}
        >
          Reflection
        </button>
      </div>
    {/if}
    <section class="panel compose">
      <input
        placeholder="Title (optional)"
        value={entry.title}
        on:input={(e) => {
          current.title = e.currentTarget.value
          save()
        }}
      />
      {#if formatting}
        <div class="row tools">
          {#each [['B', 'bold'], ['I', 'italic'], ['H', 'formatBlock'], ['• List', 'insertUnorderedList'], ['☐', 'insertText']] as style}
            <button
              on:mousedown|preventDefault
              on:click={() => {
                body.focus()
                document.execCommand(style[1], false, style[0] === 'H' ? 'h2' : '☐ ')
                save()
              }}
            >
              {style[0]}
            </button>
          {/each}
        </div>
      {/if}
      <div
        bind:this={body}
        class="prose"
        role="textbox"
        aria-label="Journal text"
        tabindex="0"
        contenteditable="true"
        on:paste|preventDefault={(e) =>
          document.execCommand('insertText', false, e.clipboardData?.getData('text/plain') || '')}
        on:drop|preventDefault
        on:input={save}
      ></div>
      <div class="row spread">
        <button
          class="plain"
          aria-label="Format"
          on:mousedown|preventDefault
          on:click={() => (formatting = !formatting)}
        >
          Aa
        </button>
        {#if recording}<button class="danger" on:click={() => capture('stop')}>
            Stop recording
          </button>
        {:else}<button class="tint" on:click={() => (attachments = !attachments)}>
            <Plus size={16} />Attach
          </button>{/if}
      </div>
      {#if attachments}
        <div class="row tools">
          <button aria-label="Scan paper" on:click={() => capture('scan')}>
            <ScanLine size={19} />
          </button>
          <button aria-label="Photo" on:click={() => capture('photo')}><Camera size={19} /></button>
          <button aria-label="Import page" on:click={() => capture('gallery')}>
            <Image size={19} />
          </button>
          <button aria-label="Voice note" on:click={() => capture(recording ? 'stop' : 'voice')}>
            {#if recording}Stop{:else}<Mic size={19} />{/if}
          </button>
          <button aria-label="Draw" on:click={draw}><PenLine size={19} /></button>
        </div>
      {/if}
    </section>
    {#if drawing}
      <canvas
        bind:this={pad}
        width="900"
        height="900"
        on:pointerdown={(e) => stroke(e, true)}
        on:pointermove={(e) => stroke(e)}
        on:lostpointercapture={() => (ink = false)}
      ></canvas>
      <div class="row">
        <button on:click={() => (drawing = false)}>Cancel</button><button
          on:click={() => attach(pad.toDataURL('image/png'))}
        >
          Add drawing
        </button>
      </div>
    {/if}
    {#each entry.files as f, i}
      <section class="panel">
        {#if f.startsWith('data:image')}<img src={f} alt="Page {i + 1}" />
          <div class="row">
            <button
              disabled={ocr}
              on:click={() => {
                ocr = true
                window.TasundiDevice?.ocr(f)
              }}
            >
              {ocr ? 'Reading…' : 'Extract text'}
            </button><button
              on:click={() =>
                window.TasundiDevice?.saveFile(
                  `Page-${i + 1}.${f.includes('image/png') ? 'png' : 'jpg'}`,
                  f.split(';')[0].slice(5),
                  f,
                )}
            >
              Export
            </button>
          </div>
        {:else}<audio controls src={f}></audio>{/if}
        <div class="row">
          <button disabled={!i} on:click={() => move(i, -1)}>↑</button><button
            disabled={i === entry.files.length - 1}
            on:click={() => move(i, 1)}
          >
            ↓
          </button><button
            on:click={() => {
              if (confirm('Remove attachment?')) move(i, 0)
            }}
          >
            Remove
          </button>
        </div>
      </section>
    {/each}
    {#if scan}<Paper
        image={scan}
        finish={attach}
        retry={() => {
          scan = ''
          capture('scan')
        }}
      />{/if}
  {/if}
</div>

<style>
  .journal {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    margin: 16px 0;
  }
  .compose input:not([type='checkbox']) {
    font-size: 23px;
    font-weight: 700;
    padding: 5px 0;
    background: none;
    border: 0;
  }
  .compose .prose {
    min-height: 35vh;
    font-size: 17px;
  }
  h1 {
    font-size: 27px;
    margin: 0;
    letter-spacing: -1px;
  }
  button {
    min-height: 44px;
    padding: 8px;
    text-transform: capitalize;
  }
  .primary {
    min-height: 54px;
    font-size: 17px;
    margin: 0;
  }
  .memory {
    display: grid;
    background: none;
    border: none;
    padding: 0;
    justify-content: start;
    text-align: left;
    width: 100%;
    overflow-wrap: anywhere;
  }
  .prose {
    min-height: 180px;
    line-height: 1.65;
    padding: 14px 0;
    outline: none;
    overflow-wrap: anywhere;
    user-select: text;
    white-space: pre-wrap;
  }
  .prose:empty::before {
    content: "What's on your mind?";
    color: var(--muted);
  }
  .tools {
    flex-wrap: wrap;
    gap: 5px;
  }
  .tools button {
    flex: 1;
  }
  img,
  canvas,
  audio {
    width: 100%;
    border-radius: 12px;
  }
  canvas {
    touch-action: none;
  }
  .mood {
    font-size: 21px;
  }
  .mood.active {
    border: 2px solid var(--green);
  }
</style>
