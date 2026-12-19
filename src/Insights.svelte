<script lang="ts">
  import { Trophy } from 'lucide-svelte'
  import { lastWeek, runs, workouts } from './fitness'
  import {
    average,
    score,
    percent,
    shift,
    total,
    format,
    entries,
    fraction,
    actual,
    month,
    minutes,
    type State,
  } from './model'
  import { distance } from './fitness'
  import { companion, topics } from './reboot'
  export let date: string
  export let state: State
  export let longest: number
  $: days = lastWeek(date)
  $: trend = days.map((d) => score(state, d))
  $: previous = average(days.map((d) => score(state, shift(d, -7))))
  $: change = Math.round((average(trend) - previous) * 100)
  $: best = $runs.history.reduce((m, r) => Math.max(m, r.meters), 0)
  $: completed = Object.keys(state.days)
    .filter((k) => k <= date)
    .flatMap((k) => entries(state, k).filter((l) => fraction(l) === 1))
  $: xp =
    completed.length * 10 +
    Math.floor(total($runs.history.map((r) => r.meters)) / 100) +
    total(Object.values($workouts))
  $: level = Math.min(100, Math.floor(xp / 100) + 1)
  $: feathers = Math.floor(xp / 25) + $companion.chests.length * 5
  $: subjects = days.reduce((totals, day) => {
    for (const [k, v] of Object.entries($topics[day] || {})) totals.set(k, (totals.get(k) || 0) + v)
    return totals
  }, new Map<string, number>())
  $: rank = [
    'Hatchling',
    'Explorer',
    'Builder',
    'Achiever',
    'Pathfinder',
    'Guardian',
    'Elite',
    'Master',
    'White Crow Legend',
  ][[5, 10, 20, 30, 40, 50, 75, 100].filter((n) => level >= n).length]
  $: dates = month(date).filter((k) => k <= date)
  $: logs = dates.flatMap((k) => entries(state, k))
  $: report = [
    format(date, { month: 'long', year: 'numeric' }),
    `${percent(average(dates.map((k) => score(state, k))))} daily average`,
    `${logs.filter((l) => fraction(l) === 1).length} completed habits`,
    `${minutes(total(logs.filter((l) => l.kind === 'study').map(actual)))} min focus`,
    `${total(logs.filter((l) => ['squat', 'push'].includes(l.kind)).map(actual))} repetitions`,
    `${(total(dates.map((k) => distance($runs.history, k))) / 1000).toFixed(2)} km running`,
    `Level ${level} · ${rank}`,
  ]
  function share() {
    const c = document.createElement('canvas')
    c.width = 960
    c.height = 1100
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#103529'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.fillStyle = '#d3fa73'
    ctx.font = 'bold 52px sans-serif'
    ctx.fillText('Tasundi 365', 70, 110)
    ctx.fillStyle = 'white'
    ctx.font = '42px sans-serif'
    report.forEach((s, i) => ctx.fillText(s, 70, 235 + 110 * i))
    window.TasundiDevice?.saveFile(`Recap-${date.slice(0, 7)}.png`, 'image/png', c.toDataURL())
  }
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
<details>
  <summary>Rewards & monthly recap</summary>
  <h3>{rank} · Level {level}</h3>
  <p>{xp} XP · {feathers} golden feathers</p>
  {#if $companion.chests.includes(date)}
    <small>Today’s chest · 5 feathers collected</small>
  {:else}
    <button
      class="wide"
      disabled={score(state, date) < 0.5}
      on:click={() => {
        $companion.chests = [...$companion.chests, date]
      }}
    >
      {score(state, date) < 0.5 ? 'Reach 50% to unlock today’s chest' : 'Open today’s chest'}
    </button>
  {/if}
  <label>
    Crow colors<select bind:value={$companion.color}>
      {#each ['Forest', 'Ocean', 'Plum', 'Gold'] as name, i}
        <option value={name} disabled={feathers < i * 15}>
          {name}
          {feathers < i * 15 ? `· ${i * 15} feathers` : ''}
        </option>
      {/each}
    </select>
  </label>
  <p>Weekly challenge · {trend.filter((n) => n >= 0.5).length}/7 days at 50% or more</p>
  {#if trend.some((n) => n > 0)}
    <p>
      Your strongest day this week was {format(days[trend.indexOf(Math.max(...trend))], {
        weekday: 'long',
      })}. {change < 0 ? 'Try one short session today.' : 'Keep the rhythm.'}
    </p>
  {/if}
  {#each report as line}<p>{line}</p>{/each}
  {#if subjects.size}
    <h3>Focus · last 7 days</h3>
    {#each [...subjects] as row}<p>{row[0]} · {minutes(row[1])} min</p>{/each}
  {/if}
  <button class="wide" on:click={share}>Save recap image</button>
</details>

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
