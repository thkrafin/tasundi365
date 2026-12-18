<script lang="ts">
  import {
    dateFrom,
    shift,
    uid,
    entries,
    makeLog,
    fraction,
    emptyDay,
    type State,
    type Day,
  } from './model'
  import { routine, rest } from './reboot'
  export let date: string
  export let state: State
  export let update: (key: string, day: Day) => void
  export let notify: (s: string) => void
  let name = '',
    at = '',
    days = [0, 1, 2, 3, 4, 5, 6]
  $: weekday = dateFrom(date).getDay()
  $: previous = entries(state, shift(date, -1)).filter(
    (l) => l.single && !entries(state, date).some((t) => t.title === l.title),
  )
  function carry(open: boolean) {
    const day = state.days[date] || emptyDay()
    const logs = entries(state, date)
    const add = previous
      .filter((l) => !open || fraction(l) < 1)
      .slice(0, 24 - logs.length)
      .map((l, i) => makeLog({ ...l, id: uid(), position: logs.length + i }, true))
    if (!add.length) return notify('No tasks to carry forward.')
    update(date, { ...day, logs: [...day.logs, ...add] })
    notify(`${add.length} added`)
  }
</script>

{#if !$rest[date]}
  {#each $routine as item, i}
    {#if !item.paused && item.days.includes(weekday)}
      <label class="row panel">
        <input
          type="checkbox"
          checked={item.done.includes(date)}
          on:change={(e) =>
            ($routine[i].done = e.currentTarget.checked
              ? [...item.done, date]
              : item.done.filter((d) => d !== date))}
        /><b class="grow">{item.name}</b><small>{item.at}</small>
      </label>
    {/if}
  {/each}
{/if}
<details class="panel">
  <summary>Routines & reminders</summary>
  <label>
    Day mode<select
      value={$rest[date] || ''}
      on:change={(e) => ($rest[date] = e.currentTarget.value)}
    >
      <option value="">Normal</option><option>Rest</option><option>Vacation</option><option>
        Sick day
      </option>
    </select>
  </label>
  <small>Rest days silence routines. Existing habit scores stay as recorded.</small>
  {#if previous.length}<div class="row">
      <button on:click={() => carry(false)}>Repeat yesterday</button><button
        on:click={() => carry(true)}
      >
        Carry unfinished
      </button>
    </div>{/if}
  {#each $routine as item, i}
    <div class="row">
      <b class="grow">{item.name}</b><button on:click={() => ($routine[i].paused = !item.paused)}>
        {item.paused ? 'Resume' : 'Pause'}
      </button>
      <button
        on:click={() => {
          if (confirm('Remove this routine?')) $routine = $routine.filter((v) => v.id !== item.id)
        }}
      >
        ×
      </button>
    </div>
  {/each}
  <form
    on:submit|preventDefault={() => {
      $routine = [...$routine, { id: uid(), name: name.trim(), at, days, paused: false, done: [] }]
      name = ''
      at = ''
      notify('Routine added')
    }}
  >
    <input placeholder="Routine name" maxlength="100" bind:value={name} />
    <div class="days">
      {#each ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as d, i}
        <button
          type="button"
          aria-label={d}
          aria-pressed={days.includes(i)}
          class:active={days.includes(i)}
          on:click={() => (days = days.includes(i) ? days.filter((x) => x !== i) : [...days, i])}
        >
          {d.charAt(0)}
        </button>
      {/each}
    </div>
    <label>Optional reminder<input type="time" bind:value={at} /></label>
    <button class="primary" disabled={!name.trim() || !days.length}>Add routine</button>
  </form>
</details>

<style>
  .days {
    display: flex;
    gap: 4px;
  }
  .days button {
    padding: 0;
    flex: 1;
  }
  .row {
    margin: 10px 0;
  }
  b {
    overflow-wrap: anywhere;
  }
</style>
