<script lang="ts">
  import { Play, Pause, RotateCcw, Settings2 } from 'lucide-svelte'
  import { left, clock, type Timer } from './model'
  export let value: Timer
  export let now: number
  export let study = false
  export let label: string
  export let change: (action: 'toggle' | 'reset' | 'configure', duration?: number) => void
  let open = false
  $: max = study ? 1440 : 20
  $: running = value.deadline > 0
  $: action = running ? 'Pause' : value.remaining ? 'Resume' : 'Start'
</script>

<div class="timerbar">
  <button
    class="plain duration"
    aria-label="{label} duration"
    on:click={() => (open = !open)}
    aria-expanded={open}
  >
    <Settings2 size={15} />{value.minutes}m
  </button>
  <strong class="digits">{clock(left(value, now))}</strong>
  <button class="tint play" aria-label="{action} {label}" on:click={() => change('toggle')}>
    {#if running}<Pause size={14} />{:else}<Play size={14} />{/if}{action}
  </button>
  <button class="plain icon" aria-label="Reset {label}" on:click={() => change('reset')}>
    <RotateCcw size={16} />
  </button>
</div>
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
  </div>
{/if}
