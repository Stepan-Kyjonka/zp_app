<script lang="ts">
  /** Jedna mise: splnit / vrátit, termín, XP, úprava a smazání. */
  import { chime } from '../session/sound';
  import { ui } from '../settings.svelte';
  import { fmtDate } from '../time';
  import type { Mission, MissionSize } from '../types';
  import { daysLeft, dueText, missionXp, onTime, parseDay, SIZE_LABEL, TASK_XP } from './logic';
  import { deleteMission, setDone, updateMission } from './store';

  interface Props {
    m: Mission;
    now: Date;
    chapters: { key: string; name: string; title: string }[];
    onmsg?: (text: string) => void;
  }
  let { m, now, chapters, onmsg }: Props = $props();

  let editing = $state(false);
  let title = $state('');
  let due = $state('');
  let size = $state<MissionSize>('maly');
  let chapterKey = $state('');
  let err = $state('');

  const days = $derived(daysLeft(m, now));
  const late = $derived(!m.done && days !== undefined && days < 0);
  const soon = $derived(!m.done && days !== undefined && days >= 0 && days <= 3);
  const chapter = $derived(chapters.find((c) => c.key === m.chapterKey)?.name);
  const xpNow = $derived(m.size === 'milnik' ? missionXp(m, now.getTime()) : TASK_XP[m.size]);

  async function toggle() {
    if (m.id === undefined) return;
    if (!m.done && m.tag === 'odevzdani' && !confirm('Opravdu odevzdáno? Tím se odemkne Yggdrasil.')) return;
    const xp = await setDone(m.id, !m.done);
    if (xp) {
      if (ui.sound && m.size === 'milnik') chime('milestone');
      onmsg?.(m.size === 'milnik' ? `Milník „${m.title}“ splněn: +${xp} XP.` : `Hotovo: „${m.title}“, +${xp} XP.`);
    } else {
      onmsg?.(`„${m.title}“ vráceno mezi otevřené, XP odebráno.`);
    }
  }

  function startEdit() {
    title = m.title;
    due = m.due ?? '';
    size = m.size;
    chapterKey = m.chapterKey ?? '';
    err = '';
    editing = true;
  }

  async function save(e: SubmitEvent) {
    e.preventDefault();
    if (m.id === undefined) return;
    try {
      await updateMission(m.id, { title, due, size, chapterKey, note: m.note });
      editing = false;
    } catch (x) {
      err = x instanceof Error ? x.message : 'Nepodařilo se uložit.';
    }
  }

  async function remove() {
    if (m.id === undefined) return;
    const extra = m.done ? ' Odebere se i XP, které dala.' : '';
    if (!confirm(`Smazat „${m.title}“?${extra}`)) return;
    await deleteMission(m.id);
  }
</script>

<li class="row" class:done={m.done} class:milestone={m.size === 'milnik'}>
  {#if editing}
    <form class="edit" onsubmit={save}>
      <input aria-label="Název" bind:value={title} maxlength="200" />
      <div class="erow">
        <input type="date" aria-label="Termín" bind:value={due} />
        {#if m.size !== 'milnik'}
          <select aria-label="Velikost" bind:value={size}>
            {#each Object.entries(TASK_XP) as [k, xp] (k)}<option value={k}>{SIZE_LABEL[k as MissionSize]} · {xp} XP</option>{/each}
          </select>
        {/if}
        <select aria-label="Kapitola" bind:value={chapterKey}>
          <option value="">Bez kapitoly</option>
          {#each chapters as c (c.key)}<option value={c.key}>{c.name}</option>{/each}
        </select>
      </div>
      <div class="erow">
        <button class="btn small-btn" type="submit">Uložit</button>
        <button class="btn ghost small-btn" type="button" onclick={() => (editing = false)}>Zrušit</button>
        <button class="btn ghost small-btn danger" type="button" onclick={remove}>Smazat</button>
      </div>
      {#if err}<p class="small" role="alert">{err}</p>{/if}
    </form>
  {:else}
    <button class="check" aria-pressed={m.done} aria-label={m.done ? `Vrátit „${m.title}“ mezi otevřené` : `Splnit „${m.title}“`} onclick={toggle}>
      {#if m.done}✓{/if}
    </button>
    <div class="body">
      <div class="title">{m.title}</div>
      <div class="meta small">
        {#if m.done}
          <span>splněno {fmtDate.format(new Date(m.doneAt ?? 0))}{m.size === 'milnik' && !onTime(m) ? ' (po termínu)' : ''}</span>
        {:else if m.due}
          <span class:late class:soon>{late ? '◷ ' : ''}{fmtDate.format(parseDay(m.due))} · {dueText(days)}</span>
        {/if}
        {#if m.note}<span class="muted">{m.note}</span>{/if}
        {#if chapter}<span class="muted">{chapter}</span>{/if}
        {#if m.size !== 'milnik'}<span class="muted">{SIZE_LABEL[m.size]}</span>{/if}
      </div>
    </div>
    <span class="xp" title={m.size === 'milnik' ? 'Včas 250 XP, po termínu 100 XP' : ''}>
      {m.done ? '+' + missionXp(m) : xpNow} XP
    </span>
    <button class="edit-btn" aria-label="Upravit „{m.title}“" onclick={startEdit}>✎</button>
  {/if}
</li>

<style>
  .row {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 9px 0;
    border-bottom: 1px solid var(--grid);
    list-style: none;
  }
  .check {
    flex: none;
    width: 22px;
    height: 22px;
    margin-top: 1px;
    border-radius: 50%;
    border: 2px solid var(--ink-3);
    background: transparent;
    cursor: pointer;
    display: grid;
    place-items: center;
    font-size: 0.8rem;
    font-weight: 700;
    line-height: 1;
    padding: 0;
  }
  .milestone .check {
    border-radius: 6px;
    transform: rotate(45deg) scale(0.86);
  }
  .check[aria-pressed='true'] {
    background: var(--moss-500);
    border-color: var(--moss-500);
    color: #fff;
  }
  .milestone .check[aria-pressed='true'] { font-size: 0; }
  .check:hover { border-color: var(--moss-500); }
  .body { flex: 1; min-width: 0; }
  .title { font-weight: 500; overflow-wrap: anywhere; }
  .milestone .title { font-weight: 600; }
  .done .title { color: var(--ink-3); text-decoration: line-through; text-decoration-color: var(--ink-3); }
  .meta { display: flex; flex-wrap: wrap; gap: 2px 10px; color: var(--ink-2); }
  .late { color: var(--ink-1); font-weight: 600; }
  .soon { font-weight: 600; }
  .xp {
    flex: none;
    font-size: 0.78rem;
    font-weight: 600;
    color: var(--ink-2);
    font-variant-numeric: tabular-nums;
    padding-top: 2px;
  }
  .done .xp { color: var(--cat-psani); }
  .edit-btn {
    flex: none;
    background: none;
    border: 0;
    cursor: pointer;
    color: var(--ink-3);
    padding: 0 4px;
    border-radius: 6px;
    font-size: 0.95rem;
  }
  .edit-btn:hover { color: var(--ink-1); }
  .edit { display: grid; gap: 8px; width: 100%; }
  .erow { display: flex; flex-wrap: wrap; gap: 8px; }
  .erow select { min-width: 0; }
  .small-btn { padding: 7px 12px; font-size: 0.85rem; }
  .danger { margin-left: auto; }
</style>
