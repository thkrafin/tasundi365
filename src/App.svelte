<script lang="ts">
  import { onMount } from 'svelte'
  import {
    ChevronLeft,
    ChevronRight,
    CalendarDays,
    CalendarRange,
    NotebookPen,
    Grid3x3,
    Sun,
    Moon,
    Settings2,
    Download,
    Upload,
    RotateCcw,
    X,
    ChartNoAxesColumn,
    House,
    Footprints,
  } from 'lucide-svelte'
  import Editor from './Editor.svelte'
  import Dashboard from './Dashboard.svelte'
  import Fitness from './Fitness.svelte'
  import Insights from './Insights.svelte'
  import { prefs, refresh, runs } from './fitness'
  import crow from './white-crow.png'
  import {
    alarms,
    analytics,
    changeTimer,
    dateFrom,
    entries,
    format,
    fraction,
    limits,
    month,
    monthShift,
    percent,
    pinch,
    pinchIndex,
    score,
    shift,
    today,
    views,
    week,
    year,
    type Day,
    type State,
    type Template,
  } from './model'
  import { database, exportFile, syncAlerts } from './storage'
  let state: State = { version: 1, theme: 'light', templates: [], days: {} }
  let selected = today(),
    localDay = selected,
    view = -1,
    ready = false,
    now = Date.now(),
    message = '',
    error = '',
    busy = 0
  let preferences: HTMLDialogElement, stats: HTMLDialogElement, file: HTMLInputElement
  let queue = Promise.resolve(),
    sound: AudioContext | undefined
  let failed: unknown[] = [],
    noticeTimer: number
  const icons = [NotebookPen, CalendarRange, CalendarDays, Grid3x3]
  $: days = week(selected)
  $: months = year(selected)
  $: summary = analytics(state, selected, localDay)
  $: currentScore = score(state, selected)
  $: ordinal = months.flat().indexOf(selected) + 1
  $: pending = alarms(state)
  let adaptive = localStorage.getItem('365.adaptive') !== 'off'
  $: hour = new Date(now).getHours()
  $: dark = adaptive ? hour < 6 || hour >= 18 : state.theme === 'dark'
  $: document.documentElement.classList.toggle('dark', dark)
  $: document.documentElement.classList.toggle('still', !$prefs.motion)
  $: document
    .querySelector('meta[name=theme-color]')
    ?.setAttribute('content', dark ? '#000000' : '#f5f8f6')
  function notify(value: string) {
    message = value
    clearTimeout(noticeTimer)
    noticeTimer = window.setTimeout(() => (message = ''), 4500)
  }
  function save(request: unknown) {
    const payload = structuredClone(request)
    busy++
    queue = queue.then(async () => {
      try {
        if (failed.length) failed.push(payload)
        else await database(payload)
      } catch (e) {
        failed.push(payload)
        error = 'Not saved: ' + String(e)
      } finally {
        busy--
      }
    })
  }
  function retry() {
    const retrying = failed
    failed = []
    error = ''
    retrying.forEach(save)
  }
  function update(key: string, day: Day, ask = false) {
    const before = state.days[key]
    state.days[key] = day
    if (before?.logs === day.logs || (!before && !day.logs.length)) {
      save({ op: 'notes', date: key, notes: day.notes })
      return
    }
    save({ op: 'day', date: key, day })
    syncAlerts(state, ask)
    if (ask && !window.TasundiDevice) {
      try {
        sound ??= new AudioContext()
        void sound.resume()
      } catch {}
    }
  }
  function templates(list: Template[]) {
    try {
      limits({ ...state, templates: list })
    } catch (e) {
      notify(String(e))
      return false
    }
    state.templates = list
    save({ op: 'templates', templates: list })
    return true
  }
  function theme() {
    state.theme = dark ? 'light' : 'dark'
    adaptive = false
    localStorage.setItem('365.adaptive', 'off')
    save({ op: 'theme', theme: state.theme })
  }
  function navigate(index: number, key = selected) {
    if (index < 0) { key = today(); refresh() }
    if (key < '0002-01-01' || key > '9998-12-31') return
    view = index
    selected = key
    window.scrollTo(0, 0)
  }
  function swipe(node: HTMLElement) {
    let start: Touch | undefined
    function begin(e: TouchEvent) {
      start = e.touches.length === 1 && (view === -1 || view === 1) &&
        !(e.target as Element).closest('input,select,dialog,textarea') ? e.touches[0] : undefined
    }
    function end(e: TouchEvent) {
      const first = start
      start = undefined
      if (!first || e.touches.length || !e.changedTouches.length) return
      const dx = e.changedTouches[0].clientX - first.clientX
      const dy = e.changedTouches[0].clientY - first.clientY
      if (Math.abs(dx) < 60 || Math.abs(dx) < 1.6 * Math.abs(dy)) return
      if (view === -1 && dx < 0) navigate(1)
      else if (view === 1 && dx > 0) navigate(-1)
    }
    const cancel = () => { start = undefined }
    node.addEventListener('touchstart', begin, { passive: true })
    node.addEventListener('touchend', end, { passive: true })
    node.addEventListener('touchcancel', cancel)
    return { destroy() {
      node.removeEventListener('touchstart', begin)
      node.removeEventListener('touchend', end)
      node.removeEventListener('touchcancel', cancel)
    }}
  }
  function step(n: number) {
    navigate(
      view,
      view < 2
        ? shift(selected, n * (view ? 7 : 1))
        : monthShift(selected, n * (view === 3 ? 12 : 1)),
    )
  }
  function heat(k: string, p: number) {
    return (
      (k > localDay ? 'future ' : '') +
      (p === 1
        ? 'full'
        : p >= 0.75
          ? 'high'
          : p >= 0.5
            ? 'medium'
            : p > 0
              ? 'low'
              : state.days[k]
                ? 'recorded'
                : 'blank')
    )
  }
  function tick() {
    if (!ready) return
    now = Date.now()
    const day = today()
    if (day !== localDay) {
      if (selected === localDay) selected = day
      localDay = day
    }
    const expired = pending.filter((a) => a.deadline <= now)
    if (!expired.length) return
    for (const key of new Set(expired.map((a) => a.day))) {
      const d = structuredClone(state.days[key])
      for (const a of expired.filter((a) => a.day === key)) {
        const l = d.logs.find((l) => l.id === a.habit)
        if (l?.timers[a.index].deadline === a.deadline) changeTimer(l, a.index, 'finish', now)
      }
      update(key, d)
    }
    notify(expired.map((a) => a.title).join(', ') + ' · Timer finished')
    if (!document.hidden) {
      if (window.TasundiDevice) window.TasundiDevice.alertNow()
      else {
        navigator.vibrate?.([120, 70, 120])
        if (sound) {
          const o = sound.createOscillator()
          o.connect(sound.destination)
          o.start()
          o.stop(sound.currentTime + 0.3)
        }
      }
    }
  }
  async function boot() {
    try {
      state = await database<State>({ op: 'load' })
      ready = true
      error = ''
      pending = alarms(state)
      tick()
      syncAlerts(state)
    } catch (e) {
      error = 'Cannot open local database. ' + String(e)
    }
  }
  async function files(op: 'backup' | 'restore' | 'undo', data?: string) {
    try {
      await queue
      if (failed.length) throw Error('Retry pending saves first.')
      if (op === 'backup') {
        exportFile(await database<string>({ op }))
        return
      }
      const description =
        op === 'undo'
          ? 'Return to the snapshot before the last restore?'
          : `Replace all records with this backup (${(await database<{ days: number }>({ op: 'validate', data })).days} recorded dates)?`
      if (!confirm(description)) return
      state = await database<State>({ op, data })
      pending = alarms(state)
      tick()
      syncAlerts(state)
      preferences.close()
      notify('Local data restored.')
    } catch (e) {
      alert(String(e))
    }
  }
  onMount(() => {
    void boot()
    const timer = window.setInterval(tick, 300)
    const tracker = window.setInterval(()=>{if(!document.hidden && (view===-2 || $runs.live)) refresh()}, 1000)
    window.addEventListener('focus',refresh)
    const imported = (e: Event) => void files('restore', (e as CustomEvent<string>).detail)
    const info = (e: Event) => notify((e as CustomEvent<string>).detail)
    document.addEventListener('visibilitychange', tick)
    window.addEventListener('focus', tick)
    window.addEventListener('tasundi-import', imported)
    window.addEventListener('tasundi-info', info)
    return () => {
      clearInterval(timer)
      clearInterval(tracker)
      window.removeEventListener('focus',refresh)
      document.removeEventListener('visibilitychange', tick)
      window.removeEventListener('focus', tick)
      window.removeEventListener('tasundi-import', imported)
      window.removeEventListener('tasundi-info', info)
    }
  })
</script>

<div class="app">
  <header class="row spread">
    <div class="brand">
      <img class="mark" src={crow} alt="" />Tasundi <b>365</b>
    </div>
    <div class="row tools">
      <button class="today" on:click={() => navigate(1, today())}>Today</button>
      <button class="plain icon" aria-label="Toggle theme" on:click={theme}>
        {#if dark}<Sun size={19} />{:else}<Moon size={19} />{/if}
      </button>
      <button class="plain icon" aria-label="Settings" on:click={() => preferences.showModal()}>
        <Settings2 size={20} />
      </button>
    </div>
  </header>
  {#if error}<div class="problem" role="alert">
      {error}<button on:click={() => (ready ? retry() : boot())}>Retry</button>
    </div>{/if}
  {#if !ready}<p class="hint">Opening your calendar…</p>
  {:else}
    <main use:swipe use:pinch={(r) => { if (view >= 0) navigate(pinchIndex(view, r)) }}>
      {#if view === -2}
        <Fitness date={localDay} {now} {navigate} {notify} />
      {:else if view === -1}
        <Dashboard {state} date={localDay} {hour} streak={summary.current} {navigate} analytics={() => stats.showModal()} />
      {:else}
      <div class="toolbar row spread">
        <button class="plain icon" aria-label="Previous" on:click={() => step(-1)}>
          <ChevronLeft size={21} />
        </button>
        <label class="anchor">
          {view === 3
            ? selected.slice(0, 4)
            : format(selected, {
                day: view === 0 ? 'numeric' : undefined,
                month: 'long',
                year: 'numeric',
              })}
          <input
            type="date"
            min="0002-01-01"
            max="9998-12-31"
            aria-label="Go to date"
            value={selected}
            on:change={(e) => {
              if (e.currentTarget.value) navigate(1, e.currentTarget.value)
            }}
          />
        </label>
        <button class="plain icon" aria-label="Next" on:click={() => step(1)}>
          <ChevronRight size={21} />
        </button>
      </div>
      {#key view}
        <div class="scene">
          {#if view < 2}
            <button
              class="hero"
              on:click={() => stats.showModal()}
              aria-label="Progress and analytics"
            >
              <div>
                <small>DAY {ordinal} / {months.flat().length}</small><strong>
                  {percent(currentScore)}
                </strong>
              </div>
              <div class="hero-right">
                <span><ChartNoAxesColumn size={16} /> {percent(summary.weekly)} weekly</span><span>
                  {summary.current} day streak
                </span>
              </div>
            </button>
          {/if}
          {#if view === 1}
            <div class="week">
              {#each days as k, i (k)}
                {@const habits = entries(state, k)}
                {@const p = score(state, k)}
                <button
                  class="daycard"
                  class:selected={i === 3}
                  data-date={k}
                  aria-label="{k}: {percent(p)}"
                  on:click={() => navigate(i === 3 ? 0 : 1, k)}
                >
                  <span class="date">
                    <strong>{Number(k.slice(-2))}</strong><small>
                      {format(k, { month: 'short' })}
                    </small>
                  </span>
                  <span class="grow">
                    <span class="weekday">
                      {format(k, { weekday: 'long' })}{#if k === localDay}<em>Today</em>{/if}
                    </span>
                    <span class="dots" aria-label="Habit completion">
                      {#each habits as l}<i
                          class:done={fraction(l) === 1}
                          class:partial={fraction(l) > 0 && fraction(l) < 1}
                          title={l.title}
                        ></i>{/each}
                    </span>
                    <span class="bar">
                      <i class:good={p >= 0.5} style:width={`${p * 100}%`}></i>
                    </span>
                  </span>
                  <span class="week-score">
                    <strong>{percent(p)}</strong><small>
                      {habits.filter((l) => fraction(l) === 1).length}/{habits.length} done
                    </small>
                  </span>
                  {#if i === 3}<ChevronRight size={16} />{/if}
                </button>
              {/each}
            </div>
          {:else if view === 0}
            {#key selected}<Editor
                {state}
                date={selected}
                {now}
                {update}
                {templates}
                {notify}
              />{/key}
          {:else}
            <button class="summary row spread" on:click={() => stats.showModal()}>
              <span>{view === 2 ? 'Monthly' : 'Yearly'} progress</span><strong>
                {percent(view === 2 ? summary.monthly : summary.yearly)}
              </strong><ChartNoAxesColumn size={18} />
            </button>
            <div class:year={view === 3} class="calendar">
              {#each view === 3 ? months : [month(selected)] as dates}
                <section class="panel calendar-month">
                  {#if view === 3}<h3>{format(dates[0], { month: 'short' })}</h3>{/if}
                  <div class="grid">
                    {#if view === 2}{#each ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as label}<small>
                          {label}
                        </small>{/each}{/if}
                    {#each Array((dateFrom(dates[0]).getDay() + 6) % 7) as _}<span></span>{/each}
                    {#each dates as k}
                      {@const p = score(state, k)}
                      <button
                        class="cell {heat(k, p)}"
                        class:anchor-day={k === selected}
                        class:real-today={k === localDay}
                        data-date={k}
                        aria-label="{k}: {percent(p)}"
                        on:click={() => navigate(1, k)}
                      >
                        {Number(k.slice(-2))}{#if view === 2}<small>{percent(p)}</small>{/if}
                      </button>
                    {/each}
                  </div>
                </section>
              {/each}
            </div>
            <div class="legend">
              {#each ['blank', 'recorded', 'low', 'medium', 'high', 'full', 'future'] as c, i}<span>
                  <i class={c}></i>{['No log', '0%', '<50%', '50%', '75%', 'Done', 'Future'][i]}
                </span>{/each}
            </div>
            <p class="hint">Tap a date to center its week. Pinch to change views.</p>
          {/if}
        </div>
      {/key}
      {/if}
    </main>
    <nav>
      <button class:active={view === -1} aria-current={view === -1 ? 'page' : undefined} on:click={() => navigate(-1)}>
        <House size={19} />Home
      </button>
      {#each views as label, i}
        {#if i===1}
          <button class:active={view===-2} aria-current={view===-2?'page':undefined} on:click={()=>navigate(-2)}>
            <Footprints size={19}/>{$runs.live?'Live':'Run'}
          </button>
        {/if}
        <button
          class:active={i === view}
          aria-current={i === view ? 'page' : undefined}
          on:click={() => navigate(i)}
        >
          <svelte:component this={icons[i]} size={19} />{label}
        </button>
      {/each}
    </nav>
  {/if}
  {#if message}<div class="toast" role="status">{message}</div>{/if}
</div>
<dialog bind:this={preferences}>
  <div class="row spread">
    <h2>Settings</h2>
    <button class="plain icon" aria-label="Close settings" on:click={() => preferences.close()}>
      <X size={20} />
    </button>
  </div>
  <p class="hint">
    On this device · {busy ? 'Saving…' : failed.length ? 'Save failed' : 'SQLite'} · {Object.keys(
      state.days,
    ).length} recorded days
  </p>
  <button
    class="wide"
    on:click={() => {
      preferences.close()
      stats.showModal()
    }}
  >
    <ChartNoAxesColumn size={18} /> Progress & streaks
  </button>
  <button class="wide" class:active={adaptive} aria-pressed={adaptive} on:click={() => {
    adaptive = true
    localStorage.setItem('365.adaptive', 'on')
  }}>Adaptive Fusion · Mint 6 AM / Midnight 6 PM</button>
  <button class="wide" on:click={theme}>
    {dark ? 'Use light mode' : 'Use AMOLED dark mode'}
  </button>
  <h3>Personalize</h3>
  <label class="row spread">Greeting name<input maxlength="24" bind:value={$prefs.name} /></label>
  <label class="row spread">Animations<input type="checkbox" bind:checked={$prefs.motion}/></label>
  <label class="row spread">Daily run · m<input class="number" type="number" min="1" value={$prefs.meters} on:change={e=>$prefs.meters=Math.max(1,Math.round(e.currentTarget.valueAsNumber||3000))}/></label>
  <label class="row spread">Exercise · min<input class="number" type="number" min="1" value={$prefs.minutes} on:change={e=>$prefs.minutes=Math.max(1,Math.round(e.currentTarget.valueAsNumber||30))}/></label>
  <h3>Offline habit backup</h3>
  <p class="hint">Run history, fitness logs and personal settings stay on this device, outside the habit backup.</p>
  <button class="wide" on:click={() => files('backup')}><Download size={17} /> Export JSON</button>
  <button
    class="wide"
    on:click={() => (window.TasundiDevice ? window.TasundiDevice.importJson() : file.click())}
  >
    <Upload size={17} /> Restore a backup
  </button>
  <button class="wide" on:click={() => files('undo')}>
    <RotateCcw size={17} /> Undo last restore
  </button>
  <input
    hidden
    bind:this={file}
    type="file"
    accept="application/json,.json"
    on:change={async (e) => {
      const el = e.currentTarget
      const f = el.files?.[0]
      if (f) await files('restore', await f.text())
      el.value = ''
    }}
  />
  <p class="hint">
    Save a copy before uninstalling. Backup files include private notes. Timer alerts depend on
    Android notification and battery settings.
  </p>
</dialog>
<dialog bind:this={stats}>
  <div class="row spread">
    <h2>Progress</h2>
    <button class="plain icon" aria-label="Close analytics" on:click={() => stats.close()}>
      <X size={20} />
    </button>
  </div>
  <p class="hint">Through today · Future days excluded</p>
  <div class="metrics">
    {#each [['Week', percent(summary.weekly)], ['Month', percent(summary.monthly)], ['Year', percent(summary.yearly)], ['Current streak', summary.current + ' days'], ['Longest streak', summary.longest + ' days']] as m}
      <div><small>{m[0]}</small><strong>{m[1]}</strong></div>
    {/each}
  </div>
  <h3>Consistency · {selected.slice(0, 4)}</h3>
  {#each summary.consistency as h}
    <div class="row spread consistency">
      <span class="grow">{h.title}</span><small>{h.done}/{h.days}</small><strong>
        {percent(h.done / h.days)}
      </strong>
    </div>
  {/each}
  <Insights {state} date={localDay} longest={summary.longest}/>
  <p class="hint">
    Days at 100% count toward streaks. Today can still be in progress. Unrecorded days count as
    zero.
  </p>
</dialog>
