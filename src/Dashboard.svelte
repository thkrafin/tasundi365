<script lang="ts">
  import {
    Activity,
    ChevronRight,
    CircleCheck,
    Flame,
    Footprints,
    SlidersHorizontal,
    Timer,
    X,
    BookOpen,
    Moon,
    Dumbbell,
  } from 'lucide-svelte'
  import {
    actual,
    entries,
    format,
    fraction,
    minutes,
    percent,
    score,
    week,
    type State,
    type Day,
    emptyDay,
    changeTimer,
  } from './model'
  import { distance, runs, prefs, workouts } from './fitness'
  import { options } from './reboot'
  export let quick: (a: string) => void
  export let update: (key: string, d: Day, ask?: boolean) => void
  let lazy = false,
    skip = 0,
    easy = false,
    undo: Day | undefined
  $: todo = habits.filter((l) => fraction(l) < 1 && l.kind !== 'prayer')
  $: next = todo[skip % todo.length]
  function smallStep() {
    const l = structuredClone(next),
      day = state.days[date] || emptyDay()
    if (l.kind === 'study') {
      if (l.timers[0].deadline || l.timers[0].remaining) {
        quick('focus')
        return
      }
      changeTimer(l, 0, 'configure', Date.now(), easy ? 1 : 5)
      changeTimer(l, 0, 'toggle', Date.now())
    } else if (l.values.length) {
      const i = l.values.findIndex((v, i) => v < l.goals[i])
      l.values[i] = Math.min(l.goals[i], l.values[i] + (easy ? 1 : 5))
    } else l.actual = Math.min(l.target, l.actual + 1)
    undo = day
    update(
      date,
      { ...day, logs: [...day.logs.filter((v) => v.id !== l.id), l] },
      l.kind === 'study',
    )
    if (l.kind === 'study') quick('focus')
  }

  export let state: State
  export let date: string
  export let hour: number
  export let streak: number
  export let navigate: (index: number, key?: string) => void
  export let analytics: () => void
  let links: HTMLDialogElement
  let run = localStorage.getItem('365.runHabit') || ''
  let exercise = localStorage.getItem('365.exerciseHabit') || ''
  $: habits = entries(state, date)
  $: done = habits.filter((l) => fraction(l) === 1).length
  $: distanceLog = habits.find((l) => l.kind === 'number' && l.id === run)
  $: workout = habits.find((l) => l.kind === 'duration' && l.id === exercise)
  $: meters = distanceLog ? actual(distanceLog) : distance($runs.history, date)
  $: training = workout ? actual(workout) : $workouts[date] || 0
  $: rings = [
    score(state, date),
    Math.min(1, meters / (distanceLog?.target || $prefs.meters)),
    Math.min(1, training / (workout?.target || $prefs.minutes)),
  ]
  const colors = ['#a7fa72', '#ff925f', '#59d8ff']
  function save() {
    localStorage.setItem('365.runHabit', run)
    localStorage.setItem('365.exerciseHabit', exercise)
    links.close()
  }
</script>

<div class="scene dashboard">
  <div class="row spread">
    <div>
      <h1>
        Good {hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}{$prefs.name.trim()
          ? ', ' + $prefs.name
          : ''}
      </h1>
      <small>{format(date, { weekday: 'long', month: 'long', day: 'numeric' })}</small>
    </div>
    <button class="streak" on:click={analytics} aria-label="View streak and analytics">
      <Flame size={17} />{streak}d
    </button>
  </div>
  <section class="rings">
    <button
      class="dial"
      on:click={analytics}
      aria-label="Habit progress {percent(rings[0])}. Open analytics"
    >
      <svg viewBox="0 0 160 160" aria-hidden="true">
        {#each rings as value, i}
          <circle cx="80" cy="80" r={71 - i * 15} stroke={colors[i]} opacity=".17" />
          {#if value > 0}
            <circle
              class="arc"
              cx="80"
              cy="80"
              r={71 - i * 15}
              pathLength="100"
              stroke={colors[i]}
              stroke-dasharray="{100 * value} 100"
              transform="rotate(-90 80 80)"
            />
          {/if}
        {/each}
      </svg>
      <strong>{Math.floor(rings[0] * 100)}%</strong>
    </button>
    <div class="metrics">
      <button on:click={() => navigate(0, date)}>
        <CircleCheck size={18} color={colors[0]} /><span>
          Habits<b>{done} / {habits.length}</b>
        </span>
      </button>
      <button on:click={() => navigate(distanceLog ? 0 : -2, date)}>
        <Footprints size={18} color={colors[1]} /><span>Running<b>{meters} m</b></span>
      </button>
      <button on:click={() => navigate(workout ? 0 : -2, date)}>
        <Timer size={18} color={colors[2]} /><span>Exercise<b>{training} min</b></span>
      </button>
    </div>
  </section>
  {#if $runs.start}<button class="primary launch" on:click={() => navigate(-2)}>
      Return to run
    </button>{/if}
  <div class="row spread">
    {#if $options.pro}<button class="plain" on:click={() => links.showModal()}>
        <SlidersHorizontal size={15} />Edit rings
      </button>{:else}<button class="plain" on:click={() => (lazy = !lazy)}>
        {lazy ? 'Show all' : 'Do one thing'}
      </button>{/if}
    <button class="plain" on:click={() => navigate(1, date)}>
      Calendar <ChevronRight size={16} />
    </button>
  </div>
  {#if lazy}
    <section class="panel">
      {#if next}
        <h2>{next.title}</h2>
        <button class="primary wide" on:click={smallStep}>
          {next.kind === 'study'
            ? next.timers[0].deadline || next.timers[0].remaining
              ? 'Open timer'
              : `Focus for ${easy ? 1 : 5} min`
            : next.values.length
              ? `Log ${Math.min(easy ? 1 : 5, next.goals[next.values.findIndex((v, i) => v < next.goals[i])] - next.values[next.values.findIndex((v, i) => v < next.goals[i])])} reps`
              : next.kind === 'check'
                ? 'Done'
                : '+1'}
        </button>
        <div class="row spread">
          <button class="plain" on:click={() => (easy = !easy)}>
            {easy ? 'Standard' : 'Easier'}
          </button><button class="plain" on:click={() => skip++}>Another</button>
        </div>
      {:else}<p>All small steps done.</p>{/if}
      {#if undo}<button
          on:click={() => {
            if (undo) update(date, undo)
            undo = undefined
          }}
        >
          Undo
        </button>{/if}
    </section>
  {:else}
    <div class="strip">
      {#each week(date) as k}
        <button class:today-chip={date === k} aria-label="Open {k}" on:click={() => navigate(0, k)}>
          <small>{format(k, { weekday: 'narrow' })}</small>
          <span style:--amount={`${score(state, k) * 360}deg`}><b>{Number(k.slice(-2))}</b></span>
        </button>
      {/each}
    </div>
    <div class="row spread">
      <h2>Today’s habits</h2>
      <button class="plain" on:click={() => navigate(0, date)}>
        Edit day <ChevronRight size={16} />
      </button>
    </div>
    {#each habits as habit}
      {@const time = habit.kind === 'study' || habit.kind === 'duration'}
      <button
        class="habit-preview"
        data-kind={habit.kind}
        on:click={() => {
          navigate(0, date)
          requestAnimationFrame(() => {
            const card = Array.from(document.querySelectorAll<HTMLElement>('.habit')).find(
              (el) => el.dataset.id === habit.id,
            )
            card?.querySelector<HTMLButtonElement>('.heading[aria-expanded=false]')?.click()
            requestAnimationFrame(() => card?.scrollIntoView({ block: 'start' }))
          })
        }}
      >
        <span class="badge">
          <svelte:component
            this={fraction(habit) === 1
              ? CircleCheck
              : habit.kind === 'study'
                ? BookOpen
                : habit.kind === 'prayer'
                  ? Moon
                  : habit.kind === 'push'
                    ? Dumbbell
                    : habit.kind === 'duration'
                      ? Timer
                      : Activity}
            size={19}
          />
        </span>
        <span class="grow">
          {habit.title}<span class="track"><i style:width={`${fraction(habit) * 100}%`}></i></span>
        </span>
        <small>
          {habit.kind === 'study' ? minutes(actual(habit)) : actual(habit)}/{habit.kind === 'study'
            ? minutes(habit.target)
            : habit.target}{time ? ' min' : ''}
        </small>
        <ChevronRight size={15} />
      </button>
    {:else}<button class="primary" on:click={() => navigate(0, date)}>
        Add your first habit
      </button>{/each}
  {/if}
</div>
<dialog bind:this={links}>
  <div class="row spread">
    <h2>Activity rings</h2>
    <button class="plain icon" aria-label="Close ring settings" on:click={() => links.close()}>
      <X size={18} />
    </button>
  </div>
  <p class="hint">
    By default, rings show saved runs and workout minutes. Link a daily habit to use its progress
    and goal instead.
  </p>
  <label>
    Running · number in meters<select bind:value={run}>
      <option value="">GPS runs</option>
      {#each habits.filter((l) => l.kind === 'number') as l}<option value={l.id}>
          {l.title}
        </option>{/each}
    </select>
  </label>
  <label>
    Exercise · duration in minutes<select bind:value={exercise}>
      <option value="">Workout log</option>
      {#each habits.filter((l) => l.kind === 'duration') as l}<option value={l.id}>
          {l.title}
        </option>{/each}
    </select>
  </label>
  <button class="primary wide" on:click={save}>Save links</button>
  <button class="wide" on:click={() => navigate(0, date)}>Manage daily habits</button>
</dialog>

<style>
  .dashboard {
    display: grid;
    gap: 9px;
    padding-top: 13px;
  }
  .launch {
    min-height: 48px;
  }
  h1 {
    overflow-wrap: anywhere;
  }
  h1 {
    font-size: clamp(18px, 5.2vw, 29px);
    letter-spacing: -0.6px;
    margin: 3px 0 5px;
  }
  h2 {
    font-size: 18px;
    letter-spacing: -0.5px;
  }
  .streak {
    background: var(--soft);
    color: var(--green);
    border: 0;
    border-radius: 22px;
  }
  .rings {
    display: grid;
    grid-template-columns: 55% 1fr;
    align-items: center;
    padding: 15px 12px;
    border-radius: 26px;
    background: radial-gradient(ellipse at 0 0, var(--glow), transparent 80%), #092822;
    color: white;
  }
  .rings button {
    background: none;
    border: 0;
    color: inherit;
    padding: 0;
  }
  .dial {
    position: relative;
    width: 100%;
    max-width: 214px;
    justify-self: center;
  }
  .dial svg {
    width: 100%;
    display: block;
    fill: none;
    stroke-width: 11;
    stroke-linecap: round;
  }
  .dial strong {
    position: absolute;
    font-size: clamp(17px, 5.5vw, 27px);
    letter-spacing: -1px;
  }
  .metrics {
    display: grid;
    grid-template-columns: 1fr;
    gap: 6px;
    margin-left: 14px;
  }
  .metrics button {
    justify-content: start;
    text-align: left;
    font-size: 12px;
    color: #c9e1da;
    gap: 8px;
  }
  .metrics b {
    display: block;
    color: #fff;
    font-size: 15px;
    margin-top: 2px;
  }
  .plain {
    font-size: 12px;
    color: var(--green);
  }
  .strip {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 2px;
  }
  .strip button {
    display: grid;
    gap: 5px;
    padding: 7px 0;
    border: 0;
    background: none;
  }
  .strip .today-chip {
    background: var(--soft);
    color: var(--green);
  }
  .strip span {
    display: grid;
    padding: 3px;
    background: conic-gradient(var(--fill) var(--amount), var(--line) 0);
    border-radius: 50%;
  }
  .strip b {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    background: var(--card);
    border-radius: 50%;
    font-size: 13px;
  }
  .habit-preview {
    --color: var(--fill);
    border-radius: 18px;
    text-align: left;
    gap: 10px;
    padding: 12px;
    overflow-wrap: anywhere;
  }
  [data-kind='prayer'] {
    --color: var(--iris);
  }
  [data-kind='push'] {
    --color: var(--coral);
  }
  [data-kind='squat'] {
    --color: #eaa32a;
  }
  [data-kind='study'] {
    --color: var(--sky);
  }
  .badge {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    background: color-mix(in srgb, var(--color) 20%, var(--card));
    border-radius: 12px;
  }
  .track,
  .track i {
    display: block;
    height: 5px;
    border-radius: 10px;
    background: var(--line);
  }
  .track {
    margin-top: 7px;
  }
  .track i {
    background: var(--color);
  }
  dialog label,
  dialog select {
    display: block;
    width: 100%;
    margin: 10px 0;
  }
  @media (prefers-reduced-motion: no-preference) {
    .arc {
      transition: stroke-dasharray 0.4s ease;
    }
  }
</style>
