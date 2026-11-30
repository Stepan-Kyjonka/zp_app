<script lang="ts">
  /** Schránka nápadů: rychlé uložení, přiřazení ke kapitole, z nápadu úkol. */
  import { chapterOptions } from '../groves';
  import { chapterTargets } from '../thesis';
  import { plural } from '../time';
  import type { Idea, IdeaSource } from '../types';
  import { addIdea, allIdeas, deleteIdea, IDEA_MAX, ideaToMission, setIdeaDone, SOURCE_LABEL, updateIdea } from './store';

  const chapters = $derived(chapterOptions($chapterTargets ?? []));
  const ideas = $derived($allIdeas ?? []);
  const open = $derived(ideas.filter((i) => !i.done));
  const closed = $derived(ideas.filter((i) => i.done));

  let text = $state('');
  let source = $state<IdeaSource>('gemini');
  let chapterKey = $state('');
  let filter = $state('');
  let msg = $state('');

  const shown = $derived(filter ? open.filter((i) => (filter === '-' ? !i.chapterKey : i.chapterKey === filter)) : open);
  const countFor = (key: string) => open.filter((i) => (key === '-' ? !i.chapterKey : i.chapterKey === key)).length;
  const chapterName = (key?: string) => chapters.find((c) => c.key === key)?.name ?? 'Bez kapitoly';
  const when = (ms: number) => new Date(ms).toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric' });

  async function save(e: SubmitEvent) {
    e.preventDefault();
    try {
      await addIdea(text, source, chapterKey);
      msg = `Uloženo${chapterKey ? ` k části ${chapterName(chapterKey)}` : ''}.`;
      text = '';
    } catch (x) {
      msg = x instanceof Error ? x.message : 'Nepodařilo se uložit.';
    }
  }

  async function toTask(i: Idea) {
    await ideaToMission(i.id!);
    msg = 'Z nápadu je malý úkol (+20 XP po splnění). Najdeš ho v Úkolech.';
  }

  async function remove(i: Idea) {
    if (confirm('Smazat nápad?')) await deleteIdea(i.id!);
  }

  function onKey(e: KeyboardEvent) {
    // Ctrl+Enter uloží
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) (e.currentTarget as HTMLTextAreaElement).form?.requestSubmit();
  }
</script>

<div class="label" id="i-title">Schránka nápadů · {open.length} {plural(open.length, 'otevřený', 'otevřené', 'otevřených')}</div>
<form class="add" onsubmit={save}>
  <textarea
    bind:value={text}
    rows="2"
    maxlength={IDEA_MAX}
    placeholder="Nápad z Gemini, od Clauda nebo vlastní. Stačí jádro, ať se neztratí."
    aria-label="Nový nápad"
    onkeydown={onKey}
  ></textarea>
  <div class="arow">
    <div class="seg src" role="group" aria-label="Odkud nápad je">
      {#each Object.entries(SOURCE_LABEL) as [id, label] (id)}
        <button type="button" aria-pressed={source === id} onclick={() => (source = id as IdeaSource)}>{label}</button>
      {/each}
    </div>
    <select bind:value={chapterKey} aria-label="Kapitola nápadu">
      <option value="">Bez kapitoly</option>
      {#each chapters as c (c.key)}<option value={c.key}>{c.name}</option>{/each}
    </select>
    <button class="btn" type="submit" disabled={!text.trim()}>Uložit</button>
  </div>
</form>
{#if msg}<p class="msg small" role="status">{msg}</p>{/if}

{#if open.length}
  <div class="filters" role="group" aria-label="Filtr podle kapitoly">
    <button class="chip" aria-pressed={filter === ''} onclick={() => (filter = '')}>Vše {open.length}</button>
    {#each chapters as c (c.key)}
      {#if countFor(c.key)}<button class="chip" aria-pressed={filter === c.key} onclick={() => (filter = c.key)}>{c.name} {countFor(c.key)}</button>{/if}
    {/each}
    {#if countFor('-')}<button class="chip" aria-pressed={filter === '-'} onclick={() => (filter = '-')}>Bez kapitoly {countFor('-')}</button>{/if}
  </div>
  <ul class="list">
    {#each shown as i (i.id)}
      <li>
        <p class="txt">{i.text}</p>
        <div class="meta small">
          <span class="muted">{SOURCE_LABEL[i.source]} · {when(i.at)}</span>
          <select
            class="mini"
            value={i.chapterKey ?? ''}
            aria-label="Kapitola nápadu"
            onchange={(e) => updateIdea(i.id!, { chapterKey: (e.currentTarget as HTMLSelectElement).value })}
          >
            <option value="">Bez kapitoly</option>
            {#each chapters as c (c.key)}<option value={c.key}>{c.name}</option>{/each}
          </select>
          <span class="acts">
            <button class="btn ghost xs" onclick={() => toTask(i)}>Udělat úkol</button>
            <button class="btn ghost xs" onclick={() => setIdeaDone(i.id!, true)} title="Použito v textu nebo zahozeno">Zpracováno</button>
            <button class="link" onclick={() => remove(i)} aria-label="Smazat nápad">smazat</button>
          </span>
        </div>
      </li>
    {/each}
  </ul>
{:else}
  <p class="small muted">Prázdno. Když ti Gemini nebo Claude nadhodí dobrou myšlenku, ulož ji sem a přiřaď ke kapitole.</p>
{/if}

{#if closed.length}
  <details>
    <summary class="small">Zpracované ({closed.length})</summary>
    <ul class="list">
      {#each closed as i (i.id)}
        <li class="done">
          <p class="txt">{i.text}</p>
          <div class="meta small">
            <span class="muted">{chapterName(i.chapterKey)} · {i.missionId ? 'z toho úkol' : 'zpracováno'}{i.doneAt ? ` ${when(i.doneAt)}` : ''}</span>
            <span class="acts">
              {#if !i.missionId}<button class="link" onclick={() => setIdeaDone(i.id!, false)}>vrátit</button>{/if}
              <button class="link" onclick={() => remove(i)} aria-label="Smazat nápad">smazat</button>
            </span>
          </div>
        </li>
      {/each}
    </ul>
  </details>
{/if}

<style>
  .add { display: grid; gap: 8px; margin-top: 8px; }
  textarea { width: 100%; resize: vertical; min-height: 56px; font: inherit; }
  .arow { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .arow select { flex: 1; min-width: 130px; }
  .src { background: rgba(255, 255, 255, 0.25); }
  :global(:root[data-mode='dark']) .src { background: rgba(255, 255, 255, 0.05); }
  .msg { margin: 8px 0 0; padding: 7px 10px; border-radius: 12px; background: rgba(255, 255, 255, 0.3); }
  :global(:root[data-mode='dark']) .msg { background: rgba(255, 255, 255, 0.06); }
  .filters { display: flex; flex-wrap: wrap; gap: 6px; margin: 12px 0 4px; }
  .filters .chip { font-size: 0.76rem; }
  .list { list-style: none; padding: 0; margin: 6px 0 0; display: grid; gap: 4px; }
  li { padding: 8px 0; border-bottom: 1px solid var(--grid); }
  li:last-child { border-bottom: 0; }
  .txt { margin: 0 0 4px; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 0.9rem; }
  li.done .txt { color: var(--ink-3); }
  .meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
  .acts { display: flex; gap: 6px; align-items: center; margin-left: auto; }
  .mini { padding: 3px 8px; font-size: 0.78rem; }
  .xs { padding: 4px 10px; font-size: 0.78rem; }
  .link { background: none; border: 0; padding: 2px; color: var(--ink-3); text-decoration: underline; cursor: pointer; font: inherit; font-size: 0.78rem; }
  details { margin-top: 10px; }
  summary { cursor: pointer; color: var(--ink-2); font-weight: 500; }
</style>
