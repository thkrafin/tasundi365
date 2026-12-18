<script lang="ts">
  import { Footprints, Dumbbell, Scale, LocateFixed, Pause, Play, Trophy } from 'lucide-svelte'
  import {
    bmi,
    distance,
    lastWeek,
    local,
    prefs,
    runs,
    weights,
    workouts,
    refresh,
  } from './fitness'
  import { clock, dateKey, format, total } from './model'
  import { onMount } from 'svelte'
  import { health } from './reboot'
  const config = local('training', {
    auto: false,
    outline: false,
    voice: false,
    interval: 0,
    goal: 0,
    stride: 75,
    target: 0,
  })
  const plans = local(
    'circuits',
    [] as { title: string; reps: number; sets: number; done: number; day: string }[],
  )
  let exercise = 'Plank',
    sets = 3,
    reps = 10,
    screenLock = false
  $: day = $health[date] || { sleep: 0, water: 0, steps: 0, waist: 0 }
  function record(key: keyof typeof day, n: number) {
    $health[date] = { ...day, [key]: Math.max(0, Number(n) || 0) }
  }
  onMount(() => {
    function sync(e: Event) {
      record('steps', Number((e as CustomEvent).detail))
    }
    window.addEventListener('reboot-steps', sync)
    return () => window.removeEventListener('reboot-steps', sync)
  })
  function box(path: number[][]) {
    const xs = path.map((p) => p[0]),
      ys = path.map((p) => p[1])
    return `${Math.min(...xs) - 8} ${Math.min(...ys) - 8} ${Math.max(...xs) - Math.min(...xs) + 16} ${Math.max(...ys) - Math.min(...ys) + 16}`
  }
  $: trend = Object.keys($weights)
    .sort()
    .slice(-20)
    .map((d, i) => [i * 14, -$weights[d].kg * 4])
  export let now: number
  export let date: string
  export let navigate: (index: number, key?: string) => void
  export let notify: (text: string) => void
  let tab = 0
  const timer = local('exerciseTimer', { start: 0, base: 0 })
  $: elapsed = $timer.base + ($timer.start ? Math.max(0, now - $timer.start) : 0)
  let manual: number | undefined
  function log(minutes: number) {
    $workouts[date] = Math.min(1440, ($workouts[date] || 0) + minutes)
    notify(
      $workouts[date] >= $prefs.minutes
        ? 'Exercise ring closed!'
        : `${$workouts[date]} minutes today`,
    )
  }
  let imperial = false,
    cm: number,
    kg: number,
    feet: number,
    inches = 0,
    pounds: number
  $: height = imperial ? (feet * 12 + inches) * 2.54 : cm
  $: weight = imperial ? pounds * 0.45359237 : kg
  $: result =
    imperial && (!Number.isInteger(feet) || feet < 1 || !(inches >= 0 && inches < 12))
      ? undefined
      : bmi(height, weight)
  $: meters = Math.round($runs.meters || 0)
  $: time = $runs.elapsed || 0
  $: days = lastWeek(date)
  $: distances = days.map((day) => distance($runs.history, day))
  $: peak = Math.max(...distances, 1)
  const pace = (ms: number, m: number) => (m >= 10 && ms > 0 ? clock((ms * 1000) / m) : '—')
  function action(name: string) {
    if (name === 'start')
      window.TasundiDevice?.runPrefs($config.auto, $config.outline, $config.voice)
    window.TasundiDevice?.runAction(name, $runs.assisted ?? $prefs.assisted)
    setTimeout(refresh, 250)
  }
</script>

<div class="scene fitness">
  <div class="row spread">
    <h2>Fitness</h2>
    <small>{format(date, { weekday: 'short', day: 'numeric', month: 'short' })}</small>
  </div>
  <div class="tabs">
    {#each ['Run', 'Workout', 'BMI'] as title, i}
      <button class:active={tab === i} aria-pressed={tab === i} on:click={() => (tab = i)}>
        <svelte:component this={[Footprints, Dumbbell, Scale][i]} size={16} />{title}
      </button>
    {/each}
  </div>
  {#if tab === 0}
    <section class="display">
      <span>
        <LocateFixed size={16} />{!$runs.gps
          ? 'Location off'
          : !$runs.live
            ? $runs.start
              ? 'Paused'
              : 'Ready'
            : $runs.accuracy
              ? `GPS ±${Math.ceil($runs.accuracy)} m`
              : 'Finding signal…'}
      </span>
      <strong>{meters.toLocaleString('en-US')} <em>m</em></strong>
      <div>{(meters / 1000).toFixed(3)} km</div>
      <div class="pair">
        <div>Time<b>{clock(time)}</b></div>
        <div>Pace / km<b>{pace(time, meters)}</b></div>
      </div>
      {#if $runs.live}
        <p>
          {$runs.still ? 'Auto-paused' : `${(($runs.speed || 0) * 3.6).toFixed(1)} km/h`} · {Math.max(
            0,
            ($config.goal || $prefs.meters) - meters,
          )} m left
        </p>
        {#if $config.interval > 0}<b>
            {Math.floor(time / ($config.interval * 60000)) % 2 ? 'Walk' : 'Run'} · {clock(
              $config.interval * 60000 - (time % ($config.interval * 60000)),
            )}
          </b>{/if}
      {/if}
    </section>
    {#if !$runs.start}
      <div class="row">
        {#each ['Offline GPS', 'Assisted'] as label, i}
          <button
            class="grow"
            class:active={$prefs.assisted === !!i}
            aria-pressed={$prefs.assisted === !!i}
            on:click={() => ($prefs.assisted = !!i)}
          >
            {label}
          </button>
        {/each}
      </div>
      <small>
        {$prefs.assisted
          ? 'Uses additional Android location sources when available. Accuracy varies.'
          : 'Works offline. Start outdoors with a clear view of the sky.'}
      </small>
    {:else}
      <small>
        {$runs.assisted ? 'Assisted' : 'Offline GPS'} · {$runs.live
          ? 'Tracking continues with the screen locked.'
          : 'Resume or save this session.'}
      </small>
    {/if}
    {#if $runs.message}<small role="status">{$runs.message}</small>{/if}
    {#if $runs.live && screenLock}
      <button on:click={() => (screenLock = false)}>Unlock controls</button>
    {:else if $runs.live}
      <button class="primary" on:click={() => action('pause')}><Pause size={18} />Pause run</button>
      <button class="plain" on:click={() => (screenLock = true)}>Lock controls</button>
    {:else if $runs.gps}
      <button class="primary" on:click={() => action('start')}>
        <Play size={18} />{$runs.start ? 'Resume run' : 'Start run'}
      </button>
    {/if}
    {#if !$runs.start}
      <details class="panel">
        <summary>Run options</summary>
        <label>Target distance (m)<input type="number" min="0" bind:value={$config.goal} /></label>
        <label>
          Run / walk intervals (min, 0 = off)<input
            type="number"
            min="0"
            bind:value={$config.interval}
          />
        </label>
        <label class="row">
          <input type="checkbox" bind:checked={$config.auto} /> Auto-pause when stationary
        </label>
        <label class="row">
          <input type="checkbox" bind:checked={$config.voice} /> Spoken kilometer splits
        </label>
        <label class="row">
          <input type="checkbox" bind:checked={$config.outline} /> Save route shape without coordinates
        </label>
      </details>
    {/if}
    {#if !$runs.gps}<button on:click={() => action('settings')}>Enable phone location</button>{/if}
    {#if !$runs.allowed}<button on:click={() => action('permissions')}>
        Precise location permission
      </button>{/if}
    {#if $runs.start && !$runs.live}
      <div class="row">
        <button class="active grow" on:click={() => action('save')}>Save run</button>
        <button
          class="danger"
          on:click={() => {
            if (confirm('Discard this run?')) action('discard')
          }}
        >
          Discard
        </button>
      </div>
    {/if}
    <section class="panel">
      <div class="row spread">
        <h3>Last 7 days</h3>
        <b>{(total(distances) / 1000).toFixed(2)} km</b>
      </div>
      <div class="chart">
        {#each days as day, i}
          <div>
            <small>{distances[i]}</small><i style:height={`${4 + (distances[i] / peak) * 65}px`}
            ></i>{format(day, { weekday: 'narrow' })}
          </div>
        {/each}
      </div>
      <small>Meters · Today {distances[6]} / {$prefs.meters} m</small>
    </section>
    <h3>Run history</h3>
    {#each [...$runs.history].reverse() as r}
      <details class="panel">
        <summary>
          <small>
            {format(dateKey(new Date(r.start)), {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            })}
          </small><b>{Math.round(r.meters)} m</b>{clock(r.elapsed)}<small>
            {pace(r.elapsed, r.meters)} / km
          </small>
        </summary>
        <p>{r.elapsed ? ((3600 * r.meters) / r.elapsed).toFixed(1) : 0} km/h average</p>
        {#if r.path?.length}<svg width="100%" height="150" viewBox={box(r.path)}>
            <polyline
              fill="none"
              stroke="var(--fill)"
              stroke-width="3"
              vector-effect="non-scaling-stroke"
              points={r.path.map((v) => v.join(',')).join(' ')}
            />
          </svg>{/if}
        {#each r.splits || [] as s, i}<p>
            Km {i + 1} · {clock(s - (r.splits?.[i - 1] || 0))}
          </p>{/each}
      </details>
    {:else}<small>Your saved runs will appear here.</small>{/each}
  {:else if tab === 1}
    <section class="display">
      <span><Dumbbell size={18} />Workout timer</span>
      <strong>{clock(elapsed)}</strong>
      <div>
        {#if ($workouts[date] || 0) >= $prefs.minutes}<Trophy size={16} />{/if} Today · {$workouts[
          date
        ] || 0} / {$prefs.minutes} min
      </div>
    </section>
    <button
      class="primary"
      on:click={() =>
        ($timer = $timer.start
          ? { base: elapsed, start: 0 }
          : { base: elapsed, start: Date.now() })}
    >
      {$timer.start ? 'Pause workout' : elapsed ? 'Resume workout' : 'Start workout'}
    </button>
    {#if !$timer.start && elapsed}
      <button
        disabled={elapsed < 60000}
        on:click={() => {
          log(Math.floor(elapsed / 60000))
          $timer = { start: 0, base: 0 }
        }}
      >
        Log {Math.floor(elapsed / 60000)} full minutes
      </button>
      <button
        on:click={() => {
          if (confirm('Reset workout timer?')) $timer = { start: 0, base: 0 }
        }}
      >
        Reset timer
      </button>
    {/if}
    <section class="panel">
      <h3>Quick log</h3>
      <div class="row">
        {#each [5, 15, 30] as n}<button class="grow" on:click={() => log(n)}>
            +{n} min
          </button>{/each}
      </div>
      <label>
        Today's total minutes<input
          type="number"
          placeholder={String($workouts[date] || 0)}
          bind:value={manual}
        />
      </label>
      <button
        class="wide"
        disabled={manual == null || !Number.isInteger(manual) || manual < 0 || manual > 1440}
        on:click={() => {
          $workouts[date] = Number(manual)
          manual = undefined
          notify('Workout updated')
        }}
      >
        Set total
      </button>
    </section>
    <button on:click={() => navigate(0, date)}>Push-ups & squats · Open daily sets</button>
    <details class="panel">
      <summary>My workout sets</summary>
      {#each $plans as plan, i}
        {@const count = plan.day === date ? plan.done : 0}
        <p>{plan.title} · {count}/{plan.sets} sets</p>
        <div class="row">
          <button
            class="grow tint"
            disabled={count >= plan.sets}
            on:click={() => {
              $plans[i] = { ...plan, day: date, done: count + 1 }
            }}
          >
            Complete {plan.reps} reps
          </button>
          <button
            on:click={() => {
              if (confirm('Remove exercise?')) $plans = $plans.filter((_, j) => i !== j)
            }}
          >
            ×
          </button>
        </div>
      {/each}
      <label>Exercise<input bind:value={exercise} /></label>
      <div class="row">
        <label>Sets<input type="number" min="1" bind:value={sets} /></label><label>
          Reps<input type="number" min="1" bind:value={reps} />
        </label>
      </div>
      <button
        disabled={!exercise.trim() || !(sets >= 1 && reps >= 1)}
        on:click={() => {
          $plans = [...$plans, { title: exercise, reps, sets, done: 0, day: date }]
        }}
      >
        Add exercise
      </button>
    </details>
  {:else}
    <section class="panel">
      <h3>Body mass index</h3>
      <div class="row">
        {#each ['Metric', 'Imperial'] as label, i}<button
            class="grow"
            class:active={imperial === !!i}
            on:click={() => (imperial = !!i)}
          >
            {label}
          </button>{/each}
      </div>
      {#if imperial}
        <div class="row">
          <label>Feet<input type="number" bind:value={feet} /></label><label>
            Inches<input type="number" step="any" bind:value={inches} />
          </label>
        </div>
        <label>Weight (lb)<input type="number" step="any" bind:value={pounds} /></label>
      {:else}
        <label>Height (cm)<input type="number" step="any" bind:value={cm} /></label>
        <label>Weight (kg)<input type="number" step="any" bind:value={kg} /></label>
      {/if}
      {#if result}
        <output style:border-color={result.color}><b>{result.value}</b>{result.label}</output>
        <button
          class="primary wide"
          on:click={() => {
            $weights[date] = { cm: height, kg: weight }
            notify('Saved for today')
          }}
        >
          Save today's weight
        </button>
      {:else}<p class="hint">Enter a valid height and weight for an instant result.</p>{/if}
      <small>Adult screening estimate · ages 20+</small>
    </section>
    <details class="panel">
      <summary>Daily health</summary>
      <div class="row spread">
        Water · {day.water} glasses<button on:click={() => record('water', day.water - 1)}>
          −
        </button><button on:click={() => record('water', day.water + 1)}>+</button>
      </div>
      {#each ['sleep', 'waist', 'steps'] as field, i}
        {@const key = field as keyof typeof day}
        <label>
          {['Sleep (hours)', 'Waist (cm)', 'Steps'][i]}<input
            type="number"
            min="0"
            value={day[key]}
            on:change={(e) => record(key, e.currentTarget.valueAsNumber)}
          />
        </label>
      {/each}
      <button on:click={() => window.TasundiDevice?.readSteps()}>Read step sensor</button>
      <small>Steps since today's first sensor reading, where supported.</small>
      <label>Stride (cm)<input type="number" min="1" bind:value={$config.stride} /></label>
      <p>Estimated walking distance · {((day.steps * $config.stride) / 100000).toFixed(2)} km</p>
      <label>Target weight (kg)<input type="number" min="0" bind:value={$config.target} /></label>
      {#if $weights[date] && $config.target > 0}<small>
          {Math.abs($weights[date].kg - $config.target).toFixed(1)} kg from target
        </small>{/if}
    </details>
    <h3>Weight history</h3>
    {#if trend.length > 1}<svg width="100%" height="90" viewBox={box(trend)}>
        <polyline
          fill="none"
          stroke="var(--fill)"
          stroke-width="3"
          vector-effect="non-scaling-stroke"
          points={trend.map((v) => v.join(',')).join(' ')}
        />
      </svg>{/if}
    {#each Object.keys($weights).sort().reverse() as k}
      <div class="row spread panel">
        <small>{k}</small><b>{$weights[k].kg.toFixed(1)} kg</b><small>
          BMI {bmi($weights[k].cm, $weights[k].kg)?.value}
        </small><button
          aria-label="Delete weight {k}"
          on:click={() => {
            if (confirm('Delete this measurement?')) {
              const copy = { ...$weights }
              delete copy[k]
              $weights = copy
            }
          }}
        >
          ×
        </button>
      </div>
    {:else}<small>Measurements are only saved when you choose.</small>{/each}
  {/if}
</div>

<style>
  .fitness {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    padding-top: 14px;
  }
  .tabs {
    display: grid;
    grid-template-columns: 1fr 1.35fr 1fr;
    background: var(--card);
    border-radius: 17px;
    padding: 4px;
  }
  .tabs button {
    border: 0;
    font-size: 13px;
    padding: 5px;
  }
  .display {
    text-align: center;
    border-radius: 26px;
    background: radial-gradient(ellipse at 100% 0%, var(--glow), transparent 72%), #092822;
    color: #fff;
    padding: 22px 12px;
    font-variant-numeric: tabular-nums;
  }
  .display span {
    display: flex;
    justify-content: center;
    gap: 6px;
    color: var(--lime);
    font-size: 14px;
  }
  .display strong {
    display: block;
    font-size: clamp(42px, 13vw, 72px);
    letter-spacing: -2px;
    overflow-wrap: anywhere;
  }
  em {
    font-size: 24px;
    color: var(--lime);
    font-style: normal;
  }
  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    margin-top: 17px;
    font-size: 13px;
    color: #c5ded6;
  }
  .pair b {
    display: block;
    font-size: 22px;
    color: white;
  }
  button {
    min-height: 46px;
  }
  button.primary {
    min-height: 54px;
    background: var(--lime);
    color: #163422;
    font-size: 17px;
  }
  .chart {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    align-items: end;
    text-align: center;
    font-size: 12px;
    margin: 14px 0;
  }
  .chart small {
    font-size: 10px;
  }
  i {
    display: block;
    margin: 5px auto;
    width: 45%;
    background: var(--coral);
    border-radius: 10px;
  }
  label {
    display: grid;
    gap: 5px;
    margin: 12px 0;
    font-size: 14px;
    min-width: 0;
  }
  input {
    width: 100%;
    min-width: 0;
    font-size: 18px;
  }
  output {
    display: flex;
    align-items: center;
    gap: 16px;
    background: var(--bg);
    padding: 10px;
    border-left: 6px solid;
    border-radius: 12px;
  }
  output b {
    font-size: 32px;
  }
</style>
