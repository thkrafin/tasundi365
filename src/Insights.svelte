<script lang="ts">
  import { Trophy } from 'lucide-svelte'
  import { lastWeek, runs, workouts } from './fitness'
  import { average, score, percent, shift, total, format, type State } from './model'
  export let date: string
  export let state: State
  export let longest: number
  $: days = lastWeek(date)
  $: trend = days.map((d) => score(state, d))
  $: previous = average(days.map((d) => score(state, shift(d, -7))))
  $: change = Math.round((average(trend) - previous) * 100)
  $: best = $runs.history.reduce((m, r) => Math.max(m, r.meters), 0)
  $: badges = [
    { name: 'Perfect day', won: longest >= 1 },
    { name: '7-day streak', won: longest >= 7 },
    { name: 'First km', won: best >= 1000 },
    { name: '5K run', won: best >= 5000 },
    { name: '100 min trained', won: total(Object.values($workouts)) >= 100 },
  ]
</script>

<h3>Last 7 days · {percent(average(trend))}</h3>
<small>{change > 0 ? '+' : ''}{change} percentage points vs previous 7 days</small>
{#each days as d, i}
  <div class="trend">
    {format(d, { weekday: 'short' })}
    <div class="bar"><i class="good" style:width={`${100 * trend[i]}%`}></i></div>
    {percent(trend[i])}
  </div>
{/each}
<p>
  Longest run · {(best / 1000).toFixed(2)} km<br />Workout time · {total(
    days.map((d) => $workouts[d] || 0),
  )} min this week
</p>
<h3>Badges · {badges.filter((b) => b.won).length}/{badges.length}</h3>
<div class="badges">
  {#each badges as b}
    <span class:won={b.won}><Trophy size={16} />{b.name} {b.won ? '✓' : '· Locked'}</span>
  {/each}
</div>

<style>
  .trend {
    display: grid;
    grid-template-columns: 36px 1fr 52px;
    align-items: center;
    gap: 8px;
    font-size: 13px;
    margin: 9px 0;
  }
  .badges {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  span {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 9px;
    background: var(--bg);
    font-size: 12px;
    border-radius: 18px;
  }
  .won {
    background: var(--lime);
    color: #173222;
    font-weight: 700;
  }
</style>
