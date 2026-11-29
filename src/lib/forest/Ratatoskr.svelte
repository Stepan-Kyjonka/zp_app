<script lang="ts">
  /** Bublina Ratatoskra: zprávy, nová zvířata v lese a přehled obyvatel. */
  import { onMount, untrack } from 'svelte';
  import { startOfDay } from '../diff';
  import { overview } from '../overview.svelte';
  import { chime } from '../session/sound';
  import { clock, currentPhase, ui } from '../settings.svelte';
  import { messages, type Message } from './ratatoskr';
  import { backupAge, storage } from '../storage.svelte';
  import { drawSprite, SPRITES } from './sprites';

  const SEEN_KEY = 'ygg.animalsSeen';
  let canvas: HTMLCanvasElement | undefined = $state();
  let idx = $state(0);
  let fresh = $state<Message[]>([]);

  const todayMinutes = $derived(
    overview.sessions.filter((s) => (s.endedAt ?? s.startedAt) >= startOfDay(clock.now)).reduce((a, s) => a + s.focusMinutes, 0),
  );
  const list = $derived([
    ...fresh,
    ...messages({
      now: clock.now,
      phase: currentPhase(),
      hasDoc: overview.hasDoc,
      calibrated: overview.calibrated,
      rows: overview.rows,
      missions: overview.missions,
      forecast: overview.hasDoc ? overview.forecast : undefined,
      todayMinutes,
      totalMinutes: overview.roots.minutes,
      animals: overview.animals,
      hasData: storage.loaded && (overview.hasDoc || overview.sessions.length > 0),
      backupDays: backupAge(storage.lastBackup, clock.now),
      storageAtRisk: storage.persisted === false,
    }),
  ]);
  const msg = $derived(list[Math.min(idx, list.length - 1)]);
  const living = $derived(overview.animals.filter((a) => a.on).length);

  // Nové zvíře v lese → první zpráva (jednou)
  $effect(() => {
    if (!overview.ready) return;
    const on = overview.animals.filter((a) => a.on);
    const raw = localStorage.getItem(SEEN_KEY);
    const seen = new Set<string>(raw ? JSON.parse(raw) : []);
    const added = on.filter((a) => !seen.has(a.id));
    if (!added.length) return;
    localStorage.setItem(SEEN_KEY, JSON.stringify(on.map((a) => a.id)));
    // Při úplně prvním spuštění jen zapamatovat, neoslavovat
    if (raw === null) return;
    const prev = untrack(() => fresh);
    fresh = [...added.map((a) => ({ id: `new-${a.id}`, text: `Nově v lese: ${a.name}! (${a.how})` })), ...prev];
    idx = 0;
    if (untrack(() => ui.sound)) chime('milestone');
  });

  onMount(() => {
    const ctx = canvas?.getContext('2d');
    if (ctx) drawSprite(ctx, SPRITES.veverka, 0, 0, {});
  });

  const step = (d: number) => (idx = (idx + d + list.length) % list.length);
</script>

<div class="glass bubble" aria-labelledby="rt-title">
  <canvas bind:this={canvas} width="7" height="6" aria-hidden="true"></canvas>
  <div class="body">
    <div class="small"><b id="rt-title">Ratatoskr</b> <span class="muted">· {Math.min(idx, list.length - 1) + 1}/{list.length}</span></div>
    {#if msg}
      <p aria-live="polite">{msg.text}{#if msg.link}{' '}<a href={msg.link}>Přejít →</a>{/if}</p>
    {/if}
  </div>
  <div class="nav">
    <button aria-label="Předchozí zpráva" onclick={() => step(-1)}>‹</button>
    <button aria-label="Další zpráva" onclick={() => step(1)}>›</button>
  </div>
  <details class="who">
    <summary class="small">Obyvatelé lesa {living}/{overview.animals.length}</summary>
    <ul class="small">
      <li class="on"><span>Ratatoskr</span><span class="muted">od začátku</span></li>
      {#each overview.animals as a (a.id)}
        <li class:on={a.on}><span>{a.on ? '✓' : '○'} {a.name}</span><span class="muted">{a.how}</span></li>
      {/each}
    </ul>
  </details>
</div>

<style>
  .bubble {
    display: grid;
    grid-template-columns: auto 1fr auto;
    gap: 4px 12px;
    align-items: center;
    padding: 10px 14px;
    margin-bottom: 14px;
  }
  canvas {
    width: 42px;
    height: 36px;
    image-rendering: pixelated;
  }
  p { margin: 2px 0 0; font-size: 0.92rem; }
  a { color: var(--ink-1); font-weight: 600; }
  .nav { display: flex; gap: 4px; }
  .nav button {
    width: 30px;
    height: 30px;
    border-radius: 50%;
    border: 1px solid var(--glass-border);
    background: transparent;
    cursor: pointer;
    font-size: 1.1rem;
    line-height: 1;
    color: var(--ink-2);
  }
  .nav button:hover { color: var(--ink-1); background: rgba(255, 255, 255, 0.2); }
  .who { grid-column: 1 / -1; }
  summary { cursor: pointer; color: var(--ink-2); font-weight: 500; }
  .who ul { list-style: none; padding: 0; margin: 6px 0 2px; display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 3px 16px; }
  .who li { display: flex; justify-content: space-between; gap: 8px; color: var(--ink-3); }
  .who li.on { color: var(--ink-1); font-weight: 500; }
</style>
