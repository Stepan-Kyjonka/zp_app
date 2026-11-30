<script lang="ts">
  /**
   * Výzvy dne a týdne: appka nabídne 3, vybereš si 1–2.
   * Měřitelné se splní samy, ruční odškrtneš. Nesplněná výzva nic nebere.
   */
  import { liveQuery } from 'dexie';
  import { db } from '../db';
  import { LEVELS } from '../levels';
  import { overview } from '../overview.svelte';
  import { clock } from '../settings.svelte';
  import { fmt } from '../time';
  import { celebrate } from '../ui/toast.svelte';
  import { byId, CHALLENGE_XP, emptyState, PICK_MAX, progressOf, UNLOCK_LEVEL, type ChallengeScope, type ChallengeState, type PeriodMetrics } from './logic';
  import { periodMetrics, periodOf, pick, reroll, setManualDone, syncChallenges } from './store';

  let { scope }: { scope: ChallengeScope } = $props();

  const p = $derived(periodOf(scope, clock.now));
  let cs = $state<ChallengeState | undefined>();
  let metrics = $state<PeriodMetrics | undefined>();

  // Stav a měření období (mění se o půlnoci / v pondělí)
  $effect(() => {
    const per = p;
    const s1 = liveQuery(async () => ((await db.kv.get(`vyzvy:${per.key}`))?.value as ChallengeState | undefined) ?? emptyState(per.scope, per.key)).subscribe(
      (v) => (cs = v),
    );
    const s2 = liveQuery(() => periodMetrics(per)).subscribe((v) => (metrics = v));
    return () => {
      s1.unsubscribe();
      s2.unsubscribe();
    };
  });

  const locked = $derived(overview.levelIdx < UNLOCK_LEVEL[scope]);
  const unlockAt = $derived(LEVELS[UNLOCK_LEVEL[scope]]);
  const xp = $derived(CHALLENGE_XP[scope]);
  const picked = $derived(cs?.picked ?? []);
  const rows = $derived(
    (cs?.offered ?? []).map((id) => {
      const def = byId.get(id)!;
      return { def, picked: picked.includes(id), done: !!cs?.done[id], prog: progressOf(def, metrics) };
    }),
  );
  const doneCount = $derived(rows.filter((r) => r.done).length);
  const title = $derived(scope === 'den' ? 'Výzvy dne' : 'Výzvy týdne');

  async function choose(id: string) {
    await pick(p, id);
    // Výzva může být splněná už v okamžiku výběru (třeba 25 min psaní ráno)
    for (const c of await syncChallenges()) {
      celebrate({ title: 'Výzva splněna', detail: `${byId.get(c.id)?.title} · +${CHALLENGE_XP[c.scope]} XP` });
    }
  }

  async function manual(id: string, done: boolean) {
    const got = await setManualDone(p, id, done);
    if (got) celebrate({ title: 'Výzva splněna', detail: `${byId.get(id)?.title} · +${got} XP` });
  }
</script>

<div class="head">
  <div class="label" id="ch-{scope}">{title}{#if !locked && picked.length} · {doneCount} z {picked.length}{/if}</div>
  {#if !locked && cs && !picked.length}
    <button class="btn ghost xs" onclick={() => reroll(p)} title="Nabídnout jiné tři">Jiné</button>
  {/if}
</div>

{#if locked}
  <p class="small muted">
    {scope === 'den' ? 'Denní' : 'Týdenní'} výzvy odemkne úroveň {unlockAt.name} ({fmt.format(unlockAt.minXp)} XP).
    Chybí {fmt.format(Math.max(0, unlockAt.minXp - overview.xp))} XP.
  </p>
{:else if cs}
  {#if !picked.length}
    <p class="small muted">Vyber si 1–{PICK_MAX}. Za splnění +{xp} XP, nesplněná výzva nic nebere.</p>
  {/if}
  <ul class="list" aria-labelledby="ch-{scope}">
    {#each rows as r (r.def.id)}
      <li class:picked={r.picked} class:done={r.done} class:dim={!r.picked && picked.length >= PICK_MAX}>
        <div class="txt">
          <b>{r.def.title}</b>
          <span class="small muted">{r.def.hint}</span>
          {#if r.picked && r.prog && !r.done}
            <span class="prog small">
              <span class="meter" aria-hidden="true"><i style:width="{Math.min(100, (r.prog.value / r.prog.goal) * 100)}%"></i></span>
              {fmt.format(Math.min(r.prog.value, r.prog.goal))} / {fmt.format(r.prog.goal)} {r.prog.unit}
            </span>
          {/if}
        </div>
        <div class="act">
          {#if r.done}
            <span class="ok small">✓ +{xp} XP</span>
            {#if !r.def.measure}
              <button class="link small" onclick={() => manual(r.def.id, false)} aria-label="Vrátit splnění výzvy {r.def.title}">vrátit</button>
            {/if}
          {:else if r.picked}
            {#if !r.def.measure}
              <button class="btn xs" onclick={() => manual(r.def.id, true)}>Splněno</button>
            {:else}
              <span class="small muted">splní se sama</span>
            {/if}
            <button class="link small" onclick={() => pick(p, r.def.id)} aria-label="Zrušit výběr výzvy {r.def.title}">zrušit</button>
          {:else}
            <button class="btn ghost xs" onclick={() => choose(r.def.id)} disabled={picked.length >= PICK_MAX}>Vybrat</button>
          {/if}
        </div>
      </li>
    {/each}
  </ul>
{/if}

<style>
  .head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  .xs { padding: 5px 11px; font-size: 0.8rem; }
  .list { list-style: none; padding: 0; margin: 8px 0 0; display: grid; gap: 6px; }
  li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    border-radius: 12px;
    border: 1px solid transparent;
  }
  li.picked { border-color: var(--glass-border); background: rgba(255, 255, 255, 0.28); }
  :global(:root[data-mode='dark']) li.picked { background: rgba(255, 255, 255, 0.05); }
  li.done b { color: var(--cat-psani); }
  li.dim { opacity: 0.6; }
  .txt { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .txt b { font-weight: 600; font-size: 0.9rem; }
  .act { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
  .ok { color: var(--cat-psani); font-weight: 600; white-space: nowrap; }
  .prog { display: flex; align-items: center; gap: 8px; margin-top: 4px; color: var(--ink-2); font-variant-numeric: tabular-nums; }
  .prog .meter { width: 90px; height: 5px; }
  .link {
    background: none;
    border: 0;
    padding: 2px;
    color: var(--ink-3);
    text-decoration: underline;
    cursor: pointer;
    font: inherit;
    font-size: 0.78rem;
  }
  @media (max-width: 480px) {
    li { flex-direction: column; align-items: flex-start; }
  }
</style>
