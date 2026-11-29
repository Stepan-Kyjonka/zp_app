<script lang="ts">
  /** Úroveň, cesta k další, dnešní XP a XP podle zdroje. */
  import { startOfDay } from '../diff';
  import { LEVELS } from '../levels';
  import { overview } from '../overview.svelte';
  import { clock } from '../settings.svelte';
  import { fmt } from '../time';
  import { xpBySource, xpSince } from '../xp';

  const lvl = $derived(overview.level);
  const today = $derived(xpSince(overview.xpEvents, startOfDay(clock.now)));
  const missing = $derived(lvl.next ? lvl.next.minXp - overview.xp : 0);
  const sources = $derived(xpBySource(overview.xpEvents));
  const idx = $derived(LEVELS.findIndex((l) => l.name === lvl.level.name));
</script>

<div class="label" id="l-title">Úroveň</div>
<div class="name pixel">{lvl.level.name}</div>
<div class="small muted">{fmt.format(overview.xp)} XP · dnes +{fmt.format(today)}</div>
{#if lvl.next}
  <div class="meter" role="meter" aria-label="Cesta k úrovni {lvl.next.name}" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(lvl.toNext * 100)}>
    <i style:width="{lvl.toNext * 100}%"></i>
  </div>
  <p class="small">Do úrovně <b>{lvl.next.name}</b> chybí {fmt.format(missing)} XP. Odemkne: {lvl.next.unlocks}.</p>
{:else if !overview.submitted}
  <p class="small">Nejvyšší úroveň za XP. Yggdrasil se odemkne odevzdáním.</p>
{:else}
  <p class="small">Odevzdáno. Světový strom je tvůj.</p>
{/if}
<ol class="ladder" aria-label="Úrovně">
  {#each LEVELS as l, i (l.name)}<li class:on={i <= idx} title="{l.name} · {fmt.format(l.minXp)} XP">{l.name}</li>{/each}
  <li class:on={overview.submitted} title="Yggdrasil · odevzdání">Yggdrasil</li>
</ol>
{#if sources.length}
  <details>
    <summary class="small">Odkud XP je</summary>
    <ul class="small">
      {#each sources as s (s.source)}<li><span>{s.label}</span><b>{fmt.format(s.amount)}</b></li>{/each}
    </ul>
  </details>
{/if}

<style>
  .name { font-size: 1.6rem; line-height: 1.2; margin-top: 4px; }
  .meter { margin: 10px 0 6px; }
  p { margin: 6px 0; }
  .ladder { list-style: none; display: flex; flex-wrap: wrap; gap: 4px; padding: 0; margin: 8px 0 0; }
  .ladder li {
    font-size: 0.68rem;
    padding: 2px 7px;
    border-radius: 999px;
    border: 1px solid var(--glass-border);
    color: var(--ink-3);
  }
  .ladder li.on { background: var(--moss-500); color: #fff; border-color: transparent; }
  details { margin-top: 10px; }
  summary { cursor: pointer; color: var(--ink-2); font-weight: 500; }
  details ul { list-style: none; padding: 0; margin: 6px 0 0; display: grid; gap: 3px; }
  details li { display: flex; justify-content: space-between; gap: 8px; font-variant-numeric: tabular-nums; }
</style>
