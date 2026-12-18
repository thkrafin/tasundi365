<script lang="ts">
  import {
    ArrowUp,
    ArrowDown,
    Copy,
    Plus,
    Trash2,
    MoreHorizontal,
    ChevronDown,
    Check,
    Dumbbell,
    BookOpen,
    Moon,
    Timer as Stopwatch,
    Hash,
  } from 'lucide-svelte'
  import Timer from './Timer.svelte'
  import { options, focus, topics } from './reboot'
  import Routines from './Routines.svelte'
  import {
    actual,
    active,
    changeTimer,
    emptyDay,
    entries,
    fraction,
    int,
    makeLog,
    minutes,
    percent,
    split,
    total,
    uid,
    versioned,
    clock,
    type Day,
    type State,
    type Log,
    type Kind,
    type Template,
  } from './model'
  export let state: State
  export let date: string
  export let now: number
  export let update: (key: string, day: Day, ask?: boolean) => void
  export let templates: (list: Template[]) => boolean
  export let notify: (msg: string) => void
  export let quick: (action: string) => void
  let selected: Record<string, number> = {}
  let undo: Log | undefined
  let undoEnd = 0
  let dragging = -1
  let formOpen = false,
    form: HTMLInputElement
  export function openForm() {
    formOpen = true
    requestAnimationFrame(() => {
      form?.scrollIntoView({ block: 'center' })
      form?.focus()
    })
  }
  export function focusStudy() {
    const study = logs.find((l) => l.kind === 'study')
    if (!study) {
      notify('No study task for this date.')
      return
    }
    folded[study.id] = false
    requestAnimationFrame(() =>
      document.querySelector('[data-kind=study]')?.scrollIntoView({ block: 'start' }),
    )
  }
  export function showTimer(id: string, index: number) {
    folded[id] = false
    selected[id] = index
    requestAnimationFrame(() =>
      Array.from(document.querySelectorAll<HTMLElement>('.habit'))
        .find((el) => el.dataset.id === id)
        ?.scrollIntoView({ block: 'start' }),
    )
  }
  function gestures(node: HTMLElement, l: Log) {
    let x = 0,
      y = 0,
      t = 0
    function down(e: PointerEvent) {
      t = 0
      if ((e.target as Element).closest('button,input,label,select,.clockcard')) return
      x = e.clientX
      y = e.clientY
      t = performance.now()
    }
    function up(e: PointerEvent) {
      if (!t) return
      const held = performance.now() - t
      t = 0
      if (Math.abs(y - e.clientY) > 35) return
      if (e.clientX - x > 85) complete(l)
      else if (x - e.clientX > 85 || held > 600) menu = l.id
    }
    node.addEventListener('pointerdown', down)
    node.addEventListener('pointerup', up)
    return {
      update(next: Log) {
        l = next
      },
      destroy() {
        node.removeEventListener('pointerdown', down)
        node.removeEventListener('pointerup', up)
      },
    }
  }
  function complete(l: Log) {
    if (fraction(l) === 1) return
    write({
      ...l,
      actual: l.values.length ? 0 : l.target,
      values: l.values.map((v, i) => Math.max(v, l.goals[i] || 1)),
    })
  }
  let menu = '',
    title = '',
    kind: Kind = 'check',
    repeat = false,
    goal = 1
  let folded: Record<string, boolean> = {}
  let units: 'minutes' | 'hours' = 'minutes'
  $: logs = entries(state, date)
  $: recurring = state.templates.filter((t) => active(t, date))
  const day = () => state.days[date] ?? emptyDay()
  function write(l: Log, ask = false) {
    const d = day()
    const old = logs.find((x) => x.id === l.id)
    if (
      old &&
      actual(old) !== actual(l) &&
      !old.timers.some((t) => t.deadline) &&
      !l.timers.some((t) => t.deadline)
    ) {
      undo = old
      undoEnd = Date.now() + 4500
      if ($options.haptics) window.TasundiDevice?.vibrate()
    }
    update(date, { ...d, logs: [...d.logs.filter((x) => x.id !== l.id), l] }, ask)
  }
  function setValue(l: Log, i: number, v: number) {
    const next = structuredClone(l)
    next.values[i] = int(v)
    write(next)
  }
  function setGoal(l: Log, i: number, v: number) {
    const next = structuredClone(l)
    next.goals[i] = int(v, 1)
    next.target = total(next.goals)
    write(next)
  }
  function target(l: Log, v: number) {
    const value = int(v, Math.max(l.goals.length, 1), 100000000)
    write({ ...l, target: value, goals: l.goals.length ? split(value, l.goals.length) : [] })
  }
  function timing(l: Log, i: number, action: 'toggle' | 'reset' | 'configure', duration?: number) {
    const next = structuredClone(l)
    changeTimer(next, i, action, Date.now(), duration)
    if (l.kind === 'study' && next.actual > l.actual) {
      const topic = $focus.subject.trim() || 'Study'
      const log = $topics[date] || {}
      $topics[date] = { ...log, [topic]: (Number(log[topic]) || 0) + next.actual - l.actual }
    }
    write(next, action === 'toggle' && !!next.timers[i].deadline)
  }
  function move(index: number, delta: number) {
    const ordered = [...logs],
      other = index + delta
    if (other < 0 || other >= ordered.length) return
    ;[ordered[index], ordered[other]] = [ordered[other], ordered[index]]
    update(date, {
      ...day(),
      logs: [
        ...day().logs.filter((l) => l.hidden),
        ...ordered.map((l, position) => ({ ...l, position })),
      ],
    })
  }
  function remove(l: Log) {
    if (!confirm('Remove this habit from this date? Other days are not affected.')) return
    write({
      ...l,
      hidden: true,
      timers: l.timers.map((t) => ({ ...t, deadline: 0, remaining: null, credited: 0 })),
    })
    menu = ''
  }
  function duplicate(l: Log) {
    if (logs.length >= 24) {
      notify('Daily limit: 24 habits.')
      return
    }
    const copy = makeLog(
      { ...l, title: (l.title + ' copy').slice(0, 180), id: uid(), position: logs.length },
      true,
    )
    copy.goals = [...l.goals]
    write(copy)
    menu = ''
  }
  function add() {
    if (!title.trim()) return
    if (logs.length >= 24) {
      notify('Daily limit: 24 habits.')
      return
    }
    const h = {
      id: uid(),
      title: title.trim(),
      kind,
      target: kind === 'check' ? 1 : int(goal, 1),
      position: Math.max(-1, ...logs.map((l) => l.position)) + 1,
    }
    if (repeat) {
      if (!templates([...state.templates, { ...h, start: date, stop: null }])) return
    } else write(makeLog(h, true))
    title = ''
    goal = 1
    formOpen = false
    notify('Task added')
  }
  function parse() {
    const match = title.match(
      /^(.+?)\s+(\d+)\s*(min(?:utes?)?|km|m|pages|reps|times)?\s*(every day|daily)?$/i,
    )
    if (!match) {
      notify('Try “Read 10 pages daily”')
      return
    }
    const unit = match[3]?.toLowerCase()
    kind = unit?.startsWith('min') ? 'duration' : 'number'
    goal = Number(match[2]) * (unit === 'km' ? 1000 : 1)
    title = match[1] + (unit && kind === 'number' ? ` (${unit === 'km' ? 'm' : unit})` : '')
    repeat = !!match[4]
  }
  function revise(t: Template, patch: Partial<Pick<Template, 'title' | 'target'>> | null) {
    if (!patch && !confirm('Stop repeating from this date? Existing logged dates will be kept.'))
      return
    templates(versioned(state.templates, t.id, date, patch))
  }
</script>

<div class="editor" class:simple={!$options.pro}>
  {#if undo && now < undoEnd}
    <button
      class="undo-log"
      on:click={() => {
        const l = undo
        if (l) {
          const current = logs.find((x) => x.id === l.id)
          if (current) write({ ...current, actual: l.actual, values: l.values })
        }
        undo = undefined
      }}
    >
      Undo · {undo.title}
    </button>
  {/if}
  {#each logs as l, index (l.id)}
    {@const p = fraction(l)}
    {@const study = l.kind === 'study'}
    {@const amount = study ? minutes(actual(l)) : actual(l)}
    {@const aim = study ? minutes(l.target) : l.target}
    <section
      class="panel habit"
      use:gestures={l}
      class:achieved={p === 1}
      data-kind={l.kind}
      data-id={l.id}
    >
      <div class="row">
        {#if l.kind === 'check'}
          <input
            type="checkbox"
            aria-label="Complete {l.title}"
            checked={l.actual >= 1}
            on:change={(e) => write({ ...l, actual: +e.currentTarget.checked })}
          />
        {/if}
        {#if $options.pro}
          <button
            aria-label="Drag {l.title}"
            class="plain"
            style="touch-action:none"
            on:pointerdown={(e) => {
              dragging = index
              e.currentTarget.setPointerCapture(e.pointerId)
            }}
            on:pointerup={(e) => {
              const id = document
                .elementFromPoint(e.clientX, e.clientY)
                ?.closest<HTMLElement>('.habit')?.dataset.id
              const dest = logs.findIndex((l) => l.id === id)
              if (dest >= 0 && dragging >= 0) move(dragging, dest - dragging)
              dragging = -1
            }}
          >
            ⠿
          </button>
        {/if}
        <button
          class="plain heading grow"
          aria-expanded={!(folded[l.id] ?? (!$options.pro && l.kind === 'squat'))}
          on:click={() => (folded[l.id] = !(folded[l.id] ?? (!$options.pro && l.kind === 'squat')))}
        >
          {#if l.kind !== 'check'}
            <span class="kind-icon">
              <svelte:component
                this={l.kind === 'study'
                  ? BookOpen
                  : l.kind === 'prayer'
                    ? Moon
                    : l.kind === 'duration'
                      ? Stopwatch
                      : l.kind === 'number'
                        ? Hash
                        : Dumbbell}
                size={17}
              />
            </span>
          {/if}
          <span>{l.title}</span><ChevronDown size={15} />
        </button>
        <span class="percent" class:good={p >= 0.5}>
          {#if p === 1}<Check size={14} />{/if}{percent(p)}
        </span>
        <button
          class="plain icon"
          aria-label="Settings for {l.title}"
          on:click={() => (menu = menu === l.id ? '' : l.id)}
        >
          <MoreHorizontal size={19} />
        </button>
      </div>
      {#if l.kind !== 'check'}<small>
          {amount} / {aim}
          {study || l.kind === 'duration'
            ? 'min'
            : l.kind === 'prayer'
              ? 'prayers'
              : l.goals.length
                ? 'reps'
                : ''}
        </small>{/if}
      <div class="bar"><i class:good={p >= 0.5} style:width={`${p * 100}%`}></i></div>
      {#if menu === l.id}
        <div class="edit-settings">
          <button class="tint" disabled={p === 1} on:click={() => complete(l)}>
            Complete goal
          </button>
          <label>
            Title for this day <input
              type="text"
              maxlength="180"
              value={l.title}
              on:change={(e) => write({ ...l, title: e.currentTarget.value.trim() || l.title })}
            />
          </label>
          {#if !['prayer', 'check'].includes(l.kind)}
            <label>
              Daily target {study || l.kind === 'duration' ? '(minutes)' : ''}
              <input
                type="number"
                min={l.goals.length || 1}
                value={aim}
                on:change={(e) => target(l, e.currentTarget.valueAsNumber * (study ? 60 : 1))}
              />
            </label>
          {/if}
          <div class="row spread">
            <button aria-label="Move up" disabled={!index} on:click={() => move(index, -1)}>
              <ArrowUp size={17} />
            </button>
            <button
              aria-label="Move down"
              disabled={index === logs.length - 1}
              on:click={() => move(index, 1)}
            >
              <ArrowDown size={17} />
            </button>
            <button aria-label="Duplicate for today" on:click={() => duplicate(l)}>
              <Copy size={17} />
            </button>
            <button class="danger" aria-label="Remove from this date" on:click={() => remove(l)}>
              <Trash2 size={17} />
            </button>
          </div>
        </div>
      {/if}
      {#if !(folded[l.id] ?? (!$options.pro && l.kind === 'squat'))}
        {#if l.kind === 'prayer'}
          <div class="prayers">
            {#each ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'] as name, i}
              <label class:checked={!!l.values[i]}>
                <input
                  type="checkbox"
                  checked={!!l.values[i]}
                  on:change={(e) => setValue(l, i, +e.currentTarget.checked)}
                />{name}
              </label>
            {/each}
          </div>
        {:else if l.kind === 'push' || l.kind === 'squat'}
          {@const current =
            selected[l.id] ??
            Math.max(
              0,
              l.values.findIndex((v, i) => v < l.goals[i]),
            )}
          {#if l.kind === 'push'}
            <div class="set-tabs">
              {#each l.values as v, i}
                <button
                  aria-label="Show set {i + 1}"
                  class:active={i === current}
                  on:click={() => (selected[l.id] = i)}
                >
                  {v >= l.goals[i] ? '✓' : l.timers[i].deadline ? '▶' : i + 1}
                </button>
              {/each}
            </div>
          {/if}
          {#each l.values as value, i}
            {@const name = l.kind === 'push' ? `Set ${i + 1}` : ['Morning', 'Noon', 'Afternoon'][i]}
            {@const ratio = Math.min(1, value / l.goals[i])}
            <div
              class="exercise"
              hidden={l.kind === 'push' && current !== i && !l.timers[i]?.deadline}
              class:finished={ratio === 1}
            >
              <div class="row">
                <input
                  type="checkbox"
                  aria-label="Complete {name}"
                  checked={ratio === 1}
                  on:change={(e) => setValue(l, i, e.currentTarget.checked ? l.goals[i] : 0)}
                />
                <strong class="grow">{name}</strong>
                {#if !$options.pro && menu !== l.id}
                  <button class="plain" aria-label="Edit {name}" on:click={() => (menu = l.id)}>
                    {value} / {l.goals[i]}
                  </button>
                {:else}
                  <input
                    class="number"
                    type="number"
                    min="0"
                    inputmode="numeric"
                    aria-label="{name} repetitions"
                    {value}
                    on:change={(e) => setValue(l, i, e.currentTarget.valueAsNumber)}
                  />
                  <span class="muted">/</span>
                  <input
                    class="number"
                    type="number"
                    min="1"
                    inputmode="numeric"
                    aria-label="{name} target"
                    value={l.goals[i]}
                    on:change={(e) => setGoal(l, i, e.currentTarget.valueAsNumber)}
                  />
                {/if}
              </div>
              <div class="reps">
                {#each $options.pro ? [-1, 1, 5, 10] : [-1, 1, 5] as delta}
                  <button
                    disabled={value === 0 && delta < 0}
                    aria-label="{name} {delta} reps"
                    on:click={() => setValue(l, i, value + delta)}
                  >
                    {delta > 0 ? '+' : ''}{delta}
                  </button>
                {/each}
                <small>
                  {Math.max(0, l.goals[i] - value) || '✓'}
                  {ratio === 1 ? 'Done' : 'left'}
                </small>
              </div>
              {#if l.kind === 'push'}
                <button
                  class="wide tint"
                  disabled={ratio === 1}
                  on:click={() => {
                    setValue(l, i, l.goals[i])
                    if ($focus.rest) $focus.until = Date.now() + 60000
                    const next = l.values.findIndex((v, j) => j !== i && v < l.goals[j])
                    selected[l.id] = next < 0 ? i : next
                  }}
                >
                  ✓ Complete {name}
                </button>
                <Timer
                  {now}
                  value={l.timers[i]}
                  label={name}
                  change={(a, m) => timing(l, i, a, m)}
                />
              {:else}
                <div class="bar">
                  <i class:good={ratio >= 0.5} style:width={`${ratio * 100}%`}></i>
                </div>
              {/if}
            </div>
          {/each}
        {:else if study}
          <Timer
            {now}
            value={l.timers[0]}
            label="study"
            study
            change={(a, m) => timing(l, 0, a, m)}
          />
          <details open={$options.pro}>
            <summary>Time logged</summary>
            <div class="row">
              <label class="grow">
                Time logged<input
                  type="number"
                  step="any"
                  min="0"
                  value={units === 'hours' ? +(l.actual / 3600).toFixed(3) : minutes(l.actual)}
                  on:change={(e) =>
                    write({
                      ...l,
                      actual: int(
                        Math.round(e.currentTarget.valueAsNumber * (units === 'hours' ? 3600 : 60)),
                        0,
                        1000000000,
                      ),
                    })}
                />
              </label>
              <label>
                Units<select bind:value={units}>
                  <option value="minutes">Minutes</option><option value="hours">Hours</option>
                </select>
              </label>
            </div>
            <small>
              {l.sessions.length} timed segments · {clock(
                total(l.sessions.map((s) => s.seconds)) * 1000,
              )} timed
            </small>
          </details>
        {:else if l.kind !== 'check'}
          <div class="reps">
            {#each [1, 5, 10] as n}<button
                on:click={() => write({ ...l, actual: int(l.actual + n) })}
              >
                +{n}
              </button>{/each}
          </div>
          <label>
            Completed {l.kind === 'duration' ? 'minutes' : 'amount'}<input
              type="number"
              min="0"
              value={l.actual}
              on:change={(e) => write({ ...l, actual: int(e.currentTarget.valueAsNumber) })}
            />
          </label>
        {/if}
      {/if}
    </section>
  {/each}
  <section class="panel">
    {#if !formOpen && !$options.pro}<button class="wide tint" on:click={openForm}>
        <Plus size={18} />Add task
      </button>
    {:else}
      <div class="row spread">
        <h3>Add a habit</h3>
        <small>{logs.length} / 24</small>
      </div>
      <form on:submit|preventDefault={add}>
        <input
          aria-label="New habit title"
          bind:this={form}
          placeholder="What do you want to track?"
          maxlength="180"
          required
          bind:value={title}
        />
        {#if /\d/.test(title)}<button type="button" class="tint" on:click={parse}>
            Recognize quantity & repeat
          </button>{/if}
        <div class="row">
          <select class="grow" aria-label="Habit type" bind:value={kind}>
            <option value="check">Checkbox</option><option value="number">Number</option><option
              value="duration"
            >
              Duration (min)
            </option>
          </select>
          {#if kind !== 'check'}<label>
              Target <input type="number" min="1" class="number" bind:value={goal} />
            </label>{/if}
        </div>
        <div class="row spread">
          <label class="row">
            <input type="checkbox" bind:checked={repeat} /> Repeat daily
          </label><button
            class="primary"
            disabled={logs.length >= 24 || (repeat && recurring.length >= 20)}
          >
            <Plus size={17} /> Add
          </button>
        </div>
      </form>
    {/if}
    <details>
      <summary>Recurring habits · {recurring.length} / 20</summary>
      <p class="hint">
        Changes apply from this date until the next scheduled revision. Saved daily overrides stay
        intact.
      </p>
      {#each recurring as t (t.id)}
        <div class="row recurring">
          <input
            class="grow"
            type="text"
            aria-label="Recurring title {t.title}"
            maxlength="180"
            value={t.title}
            on:change={(e) => revise(t, { title: e.currentTarget.value.trim() || t.title })}
          />
          {#if !['prayer', 'check'].includes(t.kind)}
            <input
              class="number"
              type="number"
              min={t.kind === 'push' ? 5 : t.kind === 'squat' ? 3 : 1}
              aria-label="Recurring target {t.title}"
              value={t.kind === 'study' ? minutes(t.target) : t.target}
              on:change={(e) =>
                revise(t, {
                  target:
                    int(
                      e.currentTarget.valueAsNumber,
                      t.kind === 'push' ? 5 : t.kind === 'squat' ? 3 : 1,
                    ) * (t.kind === 'study' ? 60 : 1),
                })}
            />
          {/if}
          <button
            class="plain icon danger"
            aria-label="Stop repeating {t.title}"
            on:click={() => revise(t, null)}
          >
            <Trash2 size={16} />
          </button>
        </div>
      {/each}
    </details>
  </section>
  <Routines {date} {state} {update} {notify} />
  <section class="panel">
    <h3>Daily notes</h3>
    <div class="row">
      <button class="grow" on:click={() => quick('scan')}>Scan paper</button><button
        class="grow"
        on:click={() => quick('note')}
      >
        Attach to diary
      </button>
    </div>
    <textarea
      rows="6"
      aria-label="Daily notes"
      placeholder="A few thoughts about your day…"
      value={state.days[date]?.notes ?? ''}
      on:input={(e) => update(date, { ...day(), notes: e.currentTarget.value })}></textarea>
    <small>Saved automatically for {date}</small>
  </section>
</div>
