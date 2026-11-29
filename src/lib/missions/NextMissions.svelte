<script lang="ts">
  /** Shrnutí na domovské obrazovce: rytmus, další milník, nejbližší úkoly. */
  import { clock } from '../settings.svelte';
  import { fmtDate } from '../time';
  import { daysLeft, dueText, parseDay, rhythm, sortOpen } from './logic';
  import { allMissions } from './store';

  const missions = $derived($allMissions ?? []);
  const r = $derived(rhythm(missions, clock.now));
  const next = $derived(sortOpen(missions.filter((m) => m.size === 'milnik' && !m.done))[0]);
  const tasks = $derived(sortOpen(missions.filter((m) => m.size !== 'milnik' && !m.done)).slice(0, 3));
  const ICON = { skluz: '◷', 'v-planu': '✓', predstih: '▲' } as const;
</script>

<div class="top">
  <div class="label" id="n-title">Mise</div>
  <span class="small rh {r.state}">{ICON[r.state]} {r.text}</span>
</div>
{#if next}
  <div class="next">
    <span class="dia" aria-hidden="true"></span>
    <div>
      <div class="t">{next.title}</div>
      {#if next.due}<div class="small muted">{fmtDate.format(parseDay(next.due))} · {dueText(daysLeft(next, clock.now))}</div>{/if}
    </div>
  </div>
{:else}
  <p class="small muted">Všechny milníky jsou splněné.</p>
{/if}
{#if tasks.length}
  <ul class="small">
    {#each tasks as t (t.id)}<li>{t.title}{#if t.due}<span class="muted"> · {dueText(daysLeft(t, clock.now))}</span>{/if}</li>{/each}
  </ul>
{/if}
<a class="small more" href="#/mise">Všechny mise →</a>

<style>
  .top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  .rh { font-weight: 600; }
  .rh.v-planu, .rh.predstih { color: var(--cat-psani); }
  .next { display: flex; gap: 10px; align-items: flex-start; margin: 10px 0 6px; }
  .dia { width: 12px; height: 12px; margin-top: 6px; border: 2px solid var(--ink-2); transform: rotate(45deg); flex: none; border-radius: 2px; }
  .t { font-weight: 600; font-size: 1.05rem; }
  ul { margin: 8px 0; padding-left: 18px; color: var(--ink-2); }
  .more { color: var(--ink-2); font-weight: 500; }
</style>
