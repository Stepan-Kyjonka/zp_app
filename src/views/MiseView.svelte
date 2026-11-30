<script lang="ts">
  /** Mise: milníky harmonogramu a úkoly s XP. */
  import { chapterOptions } from '../lib/groves';
  import { MILESTONE_XP, rhythm, SIZE_LABEL, sortOpen, TASK_IDEAS, TASK_XP } from '../lib/missions/logic';
  import MissionRow from '../lib/missions/MissionRow.svelte';
  import Challenges from '../lib/challenges/Challenges.svelte';
  import IdeasCard from '../lib/ideas/IdeasCard.svelte';
  import { addMission, allMissions } from '../lib/missions/store';
  import { clock } from '../lib/settings.svelte';
  import { chapterTargets } from '../lib/thesis';
  import { plural } from '../lib/time';
  import type { MissionSize } from '../lib/types';


  const missions = $derived($allMissions ?? []);
  const chapters = $derived(chapterOptions($chapterTargets ?? []));
  const milestones = $derived(
    [...missions.filter((m) => m.size === 'milnik')].sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9')),
  );
  const openTasks = $derived(sortOpen(missions.filter((m) => m.size !== 'milnik' && !m.done)));
  const doneTasks = $derived(
    missions.filter((m) => m.size !== 'milnik' && m.done).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0)),
  );
  const r = $derived(rhythm(missions, clock.now));
  const doneMs = $derived(milestones.filter((m) => m.done).length);

  let title = $state('');
  let size = $state<MissionSize>('maly');
  let chapterKey = $state('');
  let due = $state('');
  let msg = $state('');
  let input: HTMLInputElement | undefined = $state();

  async function add(e: SubmitEvent) {
    e.preventDefault();
    try {
      if (size === 'milnik' && !due) throw new Error('Milník potřebuje termín.');
      await addMission({ title, size, chapterKey, due });
      msg = size === 'milnik' ? `Milník „${title.trim()}“ přidán do harmonogramu.` : `Přidáno: „${title.trim()}“.`;
      title = '';
      due = '';
      if (size === 'milnik') size = 'maly';
      input?.focus();
    } catch (x) {
      msg = x instanceof Error ? x.message : 'Nepodařilo se přidat.';
    }
  }

  function idea(i: (typeof TASK_IDEAS)[number]) {
    title = i.title;
    size = i.size;
    input?.focus();
  }

  function addMilestone() {
    size = 'milnik';
    input?.focus();
    input?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  const SIZES: { id: MissionSize; xp: number }[] = [
    ...Object.entries(TASK_XP).map(([id, xp]) => ({ id: id as MissionSize, xp })),
    { id: 'milnik', xp: MILESTONE_XP.onTime },
  ];

  const ICON = { skluz: '◷', 'v-planu': '✓', predstih: '▲' } as const;
</script>

<div class="grid">
  <article class="glass c-day" aria-labelledby="ch-den">
    <Challenges scope="den" />
  </article>
  <article class="glass c-week" aria-labelledby="ch-tyden">
    <Challenges scope="tyden" />
  </article>

  <article class="glass c-plan" aria-labelledby="pl-title">
    <div class="top">
      <div class="label" id="pl-title">Harmonogram · {doneMs} z {milestones.length} milníků</div>
      <span class="rhythm {r.state}" title="Rytmus oproti harmonogramu">{ICON[r.state]} {r.text}</span>
    </div>
    <ul class="list">
      {#each milestones as m (m.id)}
        <MissionRow {m} now={clock.now} {chapters} onmsg={(t) => (msg = t)} />
      {/each}
    </ul>
    <div class="foot">
      <span class="small muted">Milník včas {MILESTONE_XP.onTime} XP, po termínu {MILESTONE_XP.late} XP. Termíny si uprav tužkou.</span>
      <button class="btn ghost small-btn" onclick={addMilestone}>+ Milník</button>
    </div>
  </article>

  <article class="glass c-tasks" aria-labelledby="ta-title">
    <div class="label" id="ta-title">Úkoly · {openTasks.length} {plural(openTasks.length, 'otevřený', 'otevřené', 'otevřených')}</div>
    <form class="add" onsubmit={add}>
      <input bind:this={input} bind:value={title} maxlength="200" placeholder="Co je potřeba udělat?" aria-label="Nový úkol" />
      <div class="seg sizes" role="group" aria-label="Velikost úkolu">
        {#each SIZES as s (s.id)}
          <button type="button" aria-pressed={size === s.id} onclick={() => (size = s.id)}>{SIZE_LABEL[s.id]} <span class="muted">{s.xp}</span></button>
        {/each}
      </div>
      <div class="arow">
        <select bind:value={chapterKey} aria-label="Kapitola">
          <option value="">Bez kapitoly</option>
          {#each chapters as c (c.key)}<option value={c.key}>{c.name}</option>{/each}
        </select>
        <input type="date" bind:value={due} aria-label={size === 'milnik' ? 'Termín milníku' : 'Termín (nepovinný)'} required={size === 'milnik'} />
        <button class="btn" type="submit" disabled={!title.trim()}>Přidat</button>
      </div>
    </form>
    <div class="ideas" aria-label="Nápady na úkoly">
      {#each TASK_IDEAS as i (i.title)}
        <button class="chip" type="button" onclick={() => idea(i)}>{i.title}</button>
      {/each}
    </div>
    {#if msg}<p class="msg small" role="status">{msg}</p>{/if}

    {#if openTasks.length}
      <ul class="list">
        {#each openTasks as m (m.id)}
          <MissionRow {m} now={clock.now} {chapters} onmsg={(t) => (msg = t)} />
        {/each}
      </ul>
    {:else}
      <p class="small muted">Žádný otevřený úkol. Přidej si třeba opravu, která tě dlouho tíží: i ta je plnohodnotná mise.</p>
    {/if}

    {#if doneTasks.length}
      <details>
        <summary class="small">Hotové ({doneTasks.length})</summary>
        <ul class="list">
          {#each doneTasks as m (m.id)}
            <MissionRow {m} now={clock.now} {chapters} onmsg={(t) => (msg = t)} />
          {/each}
        </ul>
      </details>
    {/if}
  </article>

  <article class="glass c-ideas" aria-labelledby="i-title">
    <IdeasCard />
  </article>
</div>

<style>
  .grid {
    display: grid;
    gap: 14px;
    grid-template-columns: repeat(12, 1fr);
    align-items: start;
  }
  .grid > article { min-width: 0; }
  .c-plan { grid-column: span 5; }
  .c-tasks { grid-column: span 7; }
  .c-day, .c-week { grid-column: span 6; }
  .c-ideas { grid-column: span 12; }
  @media (max-width: 900px) {
    .c-plan, .c-tasks, .c-day, .c-week { grid-column: span 12; }
  }
  .top { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
  .rhythm {
    font-size: 0.8rem;
    font-weight: 600;
    padding: 4px 10px;
    border-radius: 999px;
    border: 1px solid var(--glass-border);
    background: rgba(255, 255, 255, 0.3);
  }
  :global(:root[data-mode='dark']) .rhythm { background: rgba(255, 255, 255, 0.06); }
  .rhythm.v-planu, .rhythm.predstih { color: var(--cat-psani); }
  .rhythm.skluz { color: var(--ink-1); border-color: var(--st-warn); }
  .list { padding: 0; margin: 6px 0 0; }
  .foot { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-top: 10px; flex-wrap: wrap; }
  .small-btn { padding: 7px 12px; font-size: 0.85rem; }
  .add { display: grid; gap: 8px; margin-top: 8px; }
  .add > input { width: 100%; }
  .sizes { background: rgba(255, 255, 255, 0.25); justify-self: start; }
  :global(:root[data-mode='dark']) .sizes { background: rgba(255, 255, 255, 0.05); }
  .sizes button[aria-pressed='true'] .muted { color: inherit; opacity: 0.7; }
  .arow { display: flex; flex-wrap: wrap; gap: 8px; }
  .arow select { flex: 1; min-width: 140px; }
  .ideas { display: flex; flex-wrap: wrap; gap: 6px; margin: 10px 0 4px; }
  .ideas .chip { font-size: 0.76rem; }
  .msg {
    margin: 8px 0 0;
    padding: 7px 10px;
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.3);
  }
  :global(:root[data-mode='dark']) .msg { background: rgba(255, 255, 255, 0.06); }
  details { margin-top: 10px; }
  summary { cursor: pointer; color: var(--ink-2); font-weight: 500; }
</style>
