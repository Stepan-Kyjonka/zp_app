<script lang="ts">
  /**
   * Pixelový les jako pozadí horní části appky.
   * Kreslí ~6 snímků za sekundu, na pozadí a při omezení animací se zastaví.
   */
  import { onMount, untrack } from 'svelte';
  import { currentPhase, currentSeason, motionOn } from '../settings.svelte';
  import { drawScene, type GroveState, type SceneResult, type SceneState } from './scene';

  interface Props {
    groves: GroveState[];
    progress: number;
    extras?: SceneState['extras'];
  }
  let { groves, progress, extras = {} }: Props = $props();

  let canvas: HTMLCanvasElement;
  let result = $state<SceneResult>({ labels: [], groundPct: 80, ground: '#4a7a3c' });
  let tick = 0;
  let W = 0;
  let H = 0;

  function resize() {
    const r = canvas.getBoundingClientRect();
    // celočíselné měřítko = ostré pixely (mobil 2×, desktop 3×)
    const scale = r.width < 640 ? 2 : 3;
    W = Math.max(100, Math.round(r.width / scale));
    H = Math.max(60, Math.round(r.height / scale));
    canvas.width = W;
    canvas.height = H;
    render();
  }

  function render() {
    const ctx = canvas?.getContext('2d');
    if (!ctx || !W) return;
    const r = drawScene(ctx, W, H, {
      phase: currentPhase(),
      season: currentSeason(),
      groves,
      progress,
      tick,
      motion: motionOn(),
      extras,
    });
    document.documentElement.style.setProperty('--ground', r.ground);
    // Popisky měnit jen při skutečné změně (ne každý snímek animace)
    const prev = untrack(() => result);
    if (r.groundPct !== prev.groundPct || JSON.stringify(r.labels) !== JSON.stringify(prev.labels)) result = r;
  }

  // Překreslit při změně dat nebo nastavení
  $effect(() => {
    void [groves, progress, extras, currentPhase(), currentSeason(), motionOn()];
    untrack(render);
  });

  onMount(() => {
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    let raf = 0;
    let last = 0;
    const loop = (t: number) => {
      if (motionOn() && !document.hidden && t - last > 170) {
        last = t;
        tick++;
        render();
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  });
</script>

<div class="forest" aria-hidden="true">
  <canvas bind:this={canvas}></canvas>
  <div class="labels" style:top="{result.groundPct}%">
    {#each result.labels as l (l.name)}
      <span style:left="{l.x}%">{l.name}</span>
    {/each}
    <span class="world" style:left="50%">Yggdrasil · {Math.round(progress * 100)} %</span>
  </div>
</div>

<style>
  .forest {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: var(--forest-h);
    z-index: -1;
  }
  canvas {
    width: 100%;
    height: 100%;
    display: block;
    image-rendering: pixelated;
  }
  /* Plynulý přechod lesa do barvy země pod ním */
  .forest::after {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 24px;
    background: linear-gradient(transparent, var(--ground));
  }
  .labels {
    position: absolute;
    left: 0;
    right: 0;
  }
  .labels span {
    position: absolute;
    transform: translateX(-50%);
    font-size: 0.7rem;
    font-weight: 600;
    color: #fff;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.7);
    white-space: nowrap;
  }
  /* Popisek světového stromu o řádek níž, ať se nepere s háji */
  .labels .world {
    top: 1.4em;
    font-family: var(--font-pixel);
  }
</style>
