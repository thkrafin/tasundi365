<script lang="ts">
  import { Play, Pause, RotateCcw, Settings2, Maximize2, Minimize2 } from 'lucide-svelte'
  import { onDestroy } from 'svelte'
  import { focus } from './reboot'
  import { left, clock, type Timer } from './model'
  export let value: Timer
  export let now: number
  export let study = false
  export let label: string
  export let change: (action: 'toggle' | 'reset' | 'configure', duration?: number) => void
  let open = false
  let zen = false,
    audio: AudioContext | undefined,
    sound = 'Silent'
  function ambience(mode: string) {
    void audio?.close()
    audio = undefined
    sound = mode
    if (mode === 'Silent') return
    const ctx = (audio = new AudioContext())
    const source = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter()
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 5, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() - 0.5) * 0.15
    filter.frequency.value = mode === 'Rain' ? 3000 : 420
    source.buffer = buffer
    source.loop = true
    source.connect(filter).connect(ctx.destination)
    source.start()
  }
  onDestroy(() => {
    void audio?.close()
    if (zen) window.TasundiDevice?.awake(false)
  })
  $: max = study ? 1440 : 20
  $: running = value.deadline > 0
  $: action = running ? 'Pause' : value.remaining ? 'Resume' : 'Start'
  $: seconds = left(value, now)
  $: progress = 1 - seconds / (60000 * value.minutes)
  $: if (!running && sound !== 'Silent') ambience('Silent')
  function expand() {
    zen = !zen
    window.TasundiDevice?.awake(zen)
  }
</script>

<div class="clockcard" class:study class:zen class:running>
  <div class="row spread">
    <span class="status">
      {running
        ? '● In progress'
        : value.remaining === 0
          ? '✓ Finished'
          : value.remaining
            ? 'Paused'
            : study
              ? $focus.subject || 'Focus session'
              : 'Set timer'}
    </span>
    <button
      class="plain duration"
      aria-label="{label} duration"
      on:click={() => (open = !open)}
      aria-expanded={open}
    >
      <Settings2 size={15} />{value.minutes}m
    </button>
    <button
      class="plain icon"
      aria-label="{zen ? 'Exit' : 'Enter'} full screen {label}"
      on:click={expand}
    >
      {#if zen}<Minimize2 size={17} />{:else}<Maximize2 size={17} />{/if}
    </button>
  </div>
  <div class="clockface" style:--elapsed={`${progress * 360}deg`}>
    <strong role="timer">{clock(seconds)}</strong>
  </div>
  {#if running}<small>
      Ends at {new Date(value.deadline).toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
      })}
    </small>
  {:else if !value.remaining && study && !open}
    <div class="choices">
      {#each study ? [15, 25, 45, 60] : [1, 2, 5, 10] as n}
        <button aria-pressed={value.minutes === n} on:click={() => change('configure', n)}>
          {n}m
        </button>
      {/each}
    </div>
  {/if}
  <div class="row">
    <button
      class="grow play"
      aria-label="{action} {label}"
      on:click={() => {
        open = false
        $focus.until = 0
        change('toggle')
      }}
    >
      {#if running}<Pause size={19} />{:else}<Play size={19} />{/if}{action}{action === 'Start'
        ? study
          ? ' focus'
          : ' timer'
        : ''}
    </button>
    <button
      class="reset"
      disabled={!running && value.remaining === null}
      aria-label="Reset {label}"
      on:click={() => change('reset')}
    >
      <RotateCcw size={16} />
    </button>
  </div>
  {#if study && running}
    <div class="choices">
      {#each ['Silent', 'Rain', 'Wind'] as s}<button
          aria-pressed={s === sound}
          on:click={() => ambience(s)}
        >
          {s}
        </button>{/each}
    </div>
  {/if}
  {#if open}
    <div class="presets">
      <label>
        Minutes <input
          type="number"
          min="1"
          {max}
          disabled={running}
          value={value.minutes}
          on:change={(e) => change('configure', e.currentTarget.valueAsNumber)}
        />
      </label>
      {#each study ? [5, 10, 15, 25, 45, 60, 90] : [1, 2, 5, 7, 8, 10, 15, 20] as n}
        <button
          disabled={running}
          class:active={n === value.minutes}
          on:click={() => change('configure', n)}
        >
          {n}
        </button>
      {/each}
      {#if running}<small>Pause to change the duration.</small>{/if}
      {#if study}
        <input
          placeholder="Subject"
          disabled={running}
          maxlength="40"
          bind:value={$focus.subject}
        />
        <textarea rows="2" placeholder="Session notes" bind:value={$focus.notes}></textarea>
        <label>
          <input type="checkbox" bind:checked={$focus.breaks} />5-minute break after focus
        </label>
      {:else}
        <label>
          <input type="checkbox" bind:checked={$focus.rest} />60-second rest after each set
        </label>
      {/if}
    </div>
  {/if}
</div>

<style>
  .clockcard {
    --tone: #ffb28d;
    display: grid;
    gap: 10px;
    padding: 10px 14px 15px;
    border-radius: 22px;
    margin: 10px 0;
    color: #fff;
    background: radial-gradient(circle at 10% 0, #285247, transparent 75%), #102923;
    text-align: center;
  }
  .study {
    --tone: #80e1ff;
    background: radial-gradient(circle at 10% 0, #255163, transparent 70%), #101f30;
  }
  .status {
    color: var(--tone);
    font-weight: 700;
    margin-right: auto;
    font-size: 13px;
    overflow-wrap: anywhere;
  }
  .clockcard button {
    color: white;
    background: #ffffff14;
    border: 0;
    min-height: 42px;
    padding: 6px 10px;
  }
  .clockcard .plain {
    background: transparent;
  }
  .clockface {
    background: conic-gradient(var(--tone) var(--elapsed), #ffffff25 0);
    border-radius: 50%;
    width: 116px;
    aspect-ratio: 1;
    justify-self: center;
    padding: 6px;
  }
  .study .clockface,
  .zen .clockface {
    width: min(100%, 174px);
    padding: 9px;
  }
  .clockface strong {
    display: grid;
    place-items: center;
    background: #102923;
    height: 100%;
    border-radius: 50%;
    font-size: 26px;
    font-variant-numeric: tabular-nums;
    letter-spacing: -1.2px;
  }
  .study strong {
    background: #112739;
    font-size: 34px;
  }
  .choices {
    display: flex;
    gap: 5px;
  }
  .choices button {
    flex: 1;
    padding: 4px;
    font-size: 13px;
  }
  button[aria-pressed='true'] {
    background: var(--tone);
    color: #132329;
  }
  .clockcard .play {
    min-height: 50px;
    background: var(--lime);
    color: #14281e;
    font-size: 16px;
  }
  .running .play {
    background: var(--tone);
  }
  .reset {
    min-width: 48px;
  }
  .clockcard small,
  .presets label {
    color: #cde4dd;
  }
  .zen {
    position: fixed;
    inset: 0;
    z-index: 50;
    align-content: center;
    padding: 24px;
    margin: 0;
    border-radius: 0;
    overflow: auto;
  }
  .zen .clockface {
    width: min(88%, 300px);
  }
  .zen strong {
    font-size: clamp(32px, 11vw, 54px);
  }
</style>
