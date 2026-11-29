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
  import LesView from './views/LesView.svelte';
  import NastaveniView from './views/NastaveniView.svelte';
  import Placeholder from './views/Placeholder.svelte';

  // Promítnout režim (světlý/tmavý, úsporný) při každé změně nastavení nebo času
  $effect(() => {
    void [ui.phase, ui.season, ui.lite, ui.motion, ui.sound, clock.now];
    applyUi();
  });

  const xpTotal = liveQuery(async () => (await db.xp.toArray()).reduce((s, e) => s + e.amount, 0));
  const chapters = liveQuery(() => db.chapters.toArray());

  /** Výchozí háje podle šablony OPF, dokud není načtená diplomka */
  const DEFAULT_GROVES: GroveState[] = [
    { key: 'uvod', name: 'Úvod', fill: 0, kinds: ['smrk', 'kaprad'] },
    { key: 'k1', name: 'Kap. 1', fill: 0, kinds: ['smrk', 'dub', 'briza'] },
    { key: 'k2', name: 'Kap. 2', fill: 0, kinds: ['dub', 'smrk'] },
    { key: 'k3', name: 'Kap. 3', fill: 0, kinds: ['jerab', 'smrk', 'briza'] },
    { key: 'k4', name: 'Kap. 4', fill: 0, kinds: ['dub', 'jerab'] },
    { key: 'zaver', name: 'Závěr', fill: 0, kinds: ['briza', 'kaprad'] },
  ];

  let groves = $derived<GroveState[]>(
    $chapters?.length
      ? $chapters.map((c, i) => ({ key: c.key, name: c.title, fill: 0, kinds: DEFAULT_GROVES[i % 6].kinds }))
      : DEFAULT_GROVES,
  );
  let lvl = $derived(levelFor($xpTotal ?? 0));
</script>

<Forest {groves} progress={0} />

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
    <div class="glass level" title="Další úroveň: {lvl.next?.name ?? '—'}">
      <span class="pixel">{lvl.level.name}</span>
      <span class="small muted">{fmt.format($xpTotal ?? 0)} XP</span>
    </div>
  </header>

  <main class:home={router.route === 'les'}>
    {#if router.route === 'les'}
      <LesView />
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
  main {
    margin-top: 18px;
  }
  /* Na domovské obrazovce nechat les volně viditelný */
  main.home {
    margin-top: calc(var(--forest-h) - 150px);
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
    main.home {
      margin-top: calc(var(--forest-h) - 120px);
    }
  }
</style>
