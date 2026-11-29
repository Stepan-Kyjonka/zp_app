<script lang="ts">
  /**
   * Režim soustředění: celá obrazovka, jen čas a strom, který během bloku roste.
   * Esc nebo klik ukončí režim (blok běží dál), mezerník pozastaví.
   */
  import { onMount } from 'svelte';
  import { WORK_KINDS } from '../types';
  import GrowingTree from './GrowingTree.svelte';
  import * as T from './timer';
  import { closeFocus, kindLabel, timer, togglePause } from './timer.svelte';

  let { chapterName = '' }: { chapterName?: string } = $props();
  let box: HTMLDivElement | undefined = $state();

  const s = $derived(timer.s);
  const paused = $derived(s.pausedAt !== undefined);
  const tree = $derived(WORK_KINDS.find((k) => k.id === s.kind)!.tree);
  const stage = $derived(T.treeStage(s, timer.now));
  const line = $derived(
    s.phase === 'break' ? 'Pauza · strom vyrostl' : `${kindLabel(s.kind)}${chapterName ? ' · ' + chapterName : ''}${paused ? ' · pozastaveno' : ''}`,
  );

  // Po konci pauzy se režim sám zavře
  $effect(() => {
    if (s.phase === 'idle') close();
  });

  function close() {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    closeFocus();
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === ' ' || e.code === 'Space') {
      e.preventDefault();
      togglePause();
    }
  }

  onMount(() => {
    box?.focus();
    // Celá obrazovka jen jako bonus – když ji prohlížeč nedovolí, stačí překryv
    void document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
    const onFs = () => {
      if (!document.fullscreenElement) closeFocus();
    };
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  });
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  class="focus"
  bind:this={box}
  role="dialog"
  aria-modal="true"
  aria-label="Režim soustředění"
  tabindex="-1"
  onclick={close}
  onkeydown={onKey}
>
  <GrowingTree kind={tree} {stage} size={240} ground="#24402a" label="Strom ve fázi {stage} z 8" />
  <div class="text">
    <div class="t" class:dim={paused}>{T.clockText(T.remainingMs(s, timer.now))}</div>
    <div class="s">{line}</div>
    <div class="h">Esc nebo klik ukončí režim (blok běží dál) · mezerník {paused ? 'rozběhne' : 'pozastaví'}</div>
  </div>
</div>

<style>
  .focus {
    position: fixed;
    inset: 0;
    z-index: 100;
    background: radial-gradient(120% 90% at 50% 110%, #1a2c20 0%, #0d1511 60%);
    color: #eef3ec;
    display: flex;
    gap: 40px;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    padding: 24px;
    cursor: pointer;
    outline: none;
  }
  .t {
    font-size: clamp(4rem, 14vw, 7.5rem);
    font-weight: 600;
    letter-spacing: -0.03em;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }
  .t.dim { opacity: 0.5; }
  .s { color: #c3cfc4; font-size: 1.05rem; margin-top: 10px; }
  .h { color: #7f8f83; font-size: 0.82rem; margin-top: 18px; }
  @media (max-width: 640px) {
    .focus { flex-direction: column; gap: 20px; text-align: center; }
  }
</style>
