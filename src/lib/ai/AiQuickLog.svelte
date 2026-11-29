<script lang="ts">
  /**
   * Rychlý záznam AI: nástroj a štítky jsou předvyplněné z minula,
   * klepnutí na intenzitu záznam rovnou uloží (+5 XP).
   */
  import { onMount } from 'svelte';
  import type { AiIntensity, AiTag, AiTool } from '../types';
  import { levelFor } from './estimate';
  import { addAiLog, lastChoice, markNoAi } from './store';

  let {
    sessionId,
    title = 'Použil jsi u toho AI?',
    showNone = true,
    onsaved,
  }: { sessionId?: number; title?: string; showNone?: boolean; onsaved?: (r: 'ai' | 'zadne') => void } = $props();

  const TOOLS: { id: AiTool; label: string }[] = [
    { id: 'claude', label: 'Claude' },
    { id: 'gemini', label: 'Gemini' },
  ];
  const TAGS: { id: AiTag; label: string; hint: string }[] = [
    { id: 'napady', label: 'Nápady', hint: 'inspirace, osnova, pohled navíc' },
    { id: 'zdroje', label: 'Zdroje', hint: 'rešerše, Elicit, SciSpace, Consensus' },
    { id: 'korektura', label: 'Korektura', hint: 'pravopis, styl, citace' },
    { id: 'text', label: 'Text', hint: 'převzatý nebo parafrázovaný výstup' },
  ];
  const LEVEL_TEXT = { 1: 'úroveň 1 (jazyková korektura)', 2: 'úroveň 2 (podpora obsahu)', 3: 'úroveň 3 (převzetí výstupu)' };

  let tool = $state<AiTool>('claude');
  let tags = $state<AiTag[]>([]);
  let busy = $state(false);
  let msg = $state('');
  const level = $derived(levelFor(tags));

  onMount(async () => {
    const last = await lastChoice();
    if (last) {
      tool = last.tool === 'gemini' ? 'gemini' : 'claude';
      tags = last.tags.filter((t) => TAGS.some((x) => x.id === t));
    }
  });

  function toggle(t: AiTag) {
    tags = tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t];
  }

  async function save(intensity: AiIntensity) {
    if (busy) return;
    busy = true;
    try {
      await addAiLog({ tool, intensity, tags: [...tags], sessionId });
      msg = `Zapsáno: ${tool === 'claude' ? 'Claude' : 'Gemini'}, ${intensity === 'trochu' ? 'trochu' : 'hodně'}, ${LEVEL_TEXT[level]}. +5 XP za poctivost.`;
      onsaved?.('ai');
    } catch (e) {
      msg = e instanceof Error ? e.message : 'Nepodařilo se uložit.';
    } finally {
      busy = false;
    }
  }

  async function none() {
    if (sessionId === undefined) return;
    await markNoAi(sessionId);
    onsaved?.('zadne');
  }
</script>

<div class="ql">
  <div class="label">{title}</div>
  <div class="chips" role="group" aria-label="Nástroj">
    {#each TOOLS as t (t.id)}
      <button class="chip" aria-pressed={tool === t.id} onclick={() => (tool = t.id)}>{t.label}</button>
    {/each}
  </div>
  <div class="chips" role="group" aria-label="K čemu (můžeš vybrat víc)">
    {#each TAGS as t (t.id)}
      <button class="chip" aria-pressed={tags.includes(t.id)} title={t.hint} onclick={() => toggle(t.id)}>{t.label}</button>
    {/each}
  </div>
  <p class="small muted lvl">
    Podle MPR 4/2026 to bude <b>{LEVEL_TEXT[level]}</b>.
    {#if tags.includes('text')}Platí i pro parafrázi výstupu AI.{:else}Kdybys výstup AI parafrázoval, je to úroveň 3.{/if}
  </p>
  <div class="actions" role="group" aria-label="Kolik AI">
    {#if showNone && sessionId !== undefined}
      <button class="btn ghost" disabled={busy} onclick={none}>Bez AI</button>
    {/if}
    <button class="btn" disabled={busy} onclick={() => save('trochu')}>Trochu</button>
    <button class="btn" disabled={busy} onclick={() => save('hodne')}>Hodně</button>
  </div>
  {#if msg}<p class="small" role="status">{msg}</p>{/if}
</div>

<style>
  .chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0; }
  .lvl { margin: 4px 0 10px; }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; }
</style>
