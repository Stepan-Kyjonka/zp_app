<script lang="ts">
  import { liveQuery } from 'dexie';
  import { db } from './lib/db';
  import Forest from './lib/forest/Forest.svelte';
  import type { GroveState } from './lib/forest/scene';
  import Logo from './lib/ui/Logo.svelte';
  import { levelFor } from './lib/levels';
  import { ROUTES, router } from './lib/router.svelte';
  import { applyUi, clock, ui } from './lib/settings.svelte';
  import { fmt } from './lib/time';
  import { cappedPages, groveRows, toGroveStates } from './lib/groves';
  import { DEFAULT_CHARS_PER_PAGE } from './lib/pages';
  import { calibration, chapterTargets, DEFAULT_SCOPE, latestSnapshot, scope } from './lib/thesis';
  import LesView from './views/LesView.svelte';
  import NastaveniView from './views/NastaveniView.svelte';
  import Placeholder from './views/Placeholder.svelte';
  import DropZone from './lib/ui/DropZone.svelte';
  import { restoreWatch } from './lib/watch.svelte';
  import { onMount } from 'svelte';
  import SezeniView from './views/SezeniView.svelte';
  import FocusMode from './lib/session/FocusMode.svelte';
  import { kindLabel, openFocus, timer } from './lib/session/timer.svelte';
  import { clockText, remainingMs } from './lib/session/timer';
  import { shortName } from './lib/groves';
  import MiseView from './views/MiseView.svelte';
  import { allMissions, ensureDefaultMissions, isSubmitted } from './lib/missions/store';

  onMount(() => {
    void restoreWatch();
    void ensureDefaultMissions();
  });

  // Klávesa F = režim soustředění (mimo psaní do políček)
  function onKey(e: KeyboardEvent) {
    if (e.key !== 'f' && e.key !== 'F') return;
    if (e.ctrlKey || e.metaKey || e.altKey || timer.focusMode) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    openFocus();
  }
  const focusChapter = $derived.by(() => {
    const c = ($chapterTargets ?? []).find((x) => x.key === timer.s.chapterKey);
    return c ? shortName(c.key, c.title) : '';
  });

  // Promítnout režim (světlý/tmavý, úsporný) při každé změně nastavení nebo času
  $effect(() => {
    void [ui.phase, ui.season, ui.lite, ui.motion, ui.sound, clock.now];
    applyUi();
  });

  const xpTotal = liveQuery(async () => (await db.xp.toArray()).reduce((s, e) => s + e.amount, 0));
  /** Prázdné háje podle šablony OPF, dokud není načtená diplomka */
  const DEFAULT_GROVES: GroveState[] = ['Úvod', 'Kap. 1', 'Kap. 2', 'Kap. 3', 'Kap. 4', 'Závěr'].map((name, i) => ({
    key: String(i),
    name,
    fill: 0,
    kinds: ['smrk'],
  }));
  // Háje lesa podle poslední verze diplomky
  const rows = $derived(groveRows($latestSnapshot, $chapterTargets ?? [], $calibration ?? { charsPerPage: DEFAULT_CHARS_PER_PAGE }));
  const groves = $derived<GroveState[]>(rows.length ? toGroveStates(rows) : DEFAULT_GROVES);
  const sc = $derived($scope ?? DEFAULT_SCOPE);
  const forestProgress = $derived(
    Math.min(1, cappedPages(rows) / sc.target),
  );

  let lvl = $derived(levelFor($xpTotal ?? 0, isSubmitted($allMissions ?? [])));
</script>

<svelte:window onkeydown={onKey} />

<Forest {groves} progress={forestProgress} />
<DropZone />
{#if timer.focusMode}<FocusMode chapterName={focusChapter} />{/if}

<div class="shell">
  <header>
    <a class="brand" href="#/les" aria-label="Yggdrasil – domů">
      <Logo size={28} />
      <span class="pixel">Yggdrasil</span>
    </a>
    <nav class="glass nav-top" aria-label="Hlavní navigace">
      <div class="seg">
        {#each ROUTES as r (r.id)}
          <a href="#/{r.id}" class="navlink" aria-current={router.route === r.id ? 'page' : undefined}>{r.label}</a>
        {/each}
      </div>
    </nav>
    {#if timer.s.phase !== 'idle' && router.route !== 'sezeni'}
      <a class="glass pill" href="#/sezeni" aria-label="Běžící časovač">
        <span class="pdot" class:brk={timer.s.phase === 'break'} class:paused={timer.s.pausedAt !== undefined}></span>
        <b>{clockText(remainingMs(timer.s, timer.now))}</b>
        <span class="small muted">{timer.s.phase === 'break' ? 'Pauza' : kindLabel(timer.s.kind)}</span>
      </a>
    {/if}
    <div class="glass level" title="Další úroveň: {lvl.next?.name ?? '—'}">
      <span class="pixel">{lvl.level.name}</span>
      <span class="small muted">{fmt.format($xpTotal ?? 0)} XP</span>
    </div>
  </header>

  <main class:home={router.route === 'les'}>
    {#if router.route === 'les'}
      <LesView />
    {:else if router.route === 'mise'}
      <MiseView />
    {:else if router.route === 'sezeni'}
      <SezeniView />
    {:else if router.route === 'nastaveni'}
      <NastaveniView />
    {:else}
      <Placeholder route={router.route} />
    {/if}
  </main>
</div>

<nav class="glass nav-bottom" aria-label="Hlavní navigace (mobil)">
  {#each ROUTES as r (r.id)}
    <a href="#/{r.id}" aria-current={router.route === r.id ? 'page' : undefined}>{r.label}</a>
  {/each}
</nav>

<style>
  .shell {
    max-width: 1180px;
    margin: 0 auto;
    padding: 14px 18px 96px;
    position: relative;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 8px;
    color: #fff;
    text-decoration: none;
    font-size: 1.4rem;
    text-shadow: 0 1px 3px rgba(0, 0, 0, 0.45);
  }
  .nav-top {
    padding: 3px;
    border-radius: 999px;
  }
  .navlink {
    font-size: 0.85rem;
    font-weight: 500;
    color: var(--ink-2);
    text-decoration: none;
    padding: 7px 12px;
    border-radius: 999px;
  }
  .navlink[aria-current='page'] {
    background: var(--ink-1);
    color: var(--surface);
  }
  .level {
    padding: 6px 14px;
    border-radius: 999px;
    display: flex;
    gap: 8px;
    align-items: baseline;
  }
  .pill {
    padding: 6px 14px;
    border-radius: 999px;
    display: flex;
    gap: 8px;
    align-items: center;
    color: var(--ink-1);
    text-decoration: none;
    font-variant-numeric: tabular-nums;
    margin-left: auto;
  }
  .pdot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--st-good);
  }
  .pdot.brk { background: var(--cat-korektura); }
  .pdot.paused { background: var(--st-warn); }
  main {
    margin-top: 18px;
  }
  /* Na domovské obrazovce nechat les volně viditelný */
  main.home {
    margin-top: calc(var(--forest-h) - 100px);
  }
  .nav-bottom {
    display: none;
  }
  @media (max-width: 760px) {
    .nav-top {
      display: none;
    }
    .nav-bottom {
      display: flex;
      position: fixed;
      left: 10px;
      right: 10px;
      bottom: 10px;
      z-index: 10;
      padding: 6px;
      border-radius: 18px;
      justify-content: space-between;
    }
    .nav-bottom a {
      flex: 1;
      text-align: center;
      font-size: 0.72rem;
      font-weight: 600;
      color: var(--ink-2);
      text-decoration: none;
      padding: 8px 2px;
      border-radius: 12px;
    }
    .nav-bottom a[aria-current='page'] {
      background: var(--ink-1);
      color: var(--surface);
    }
  }
</style>
