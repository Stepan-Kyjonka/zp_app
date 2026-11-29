<script lang="ts">
  /** Pixelový strom ve fázi 1–8 (roste během bloku). */
  import { canopyColors, drawSprite } from '../forest/sprites';
  import { currentSeason } from '../settings.svelte';
  import type { TreeKind } from '../types';
  import { CANVAS, GROUND_Y, stageSprite } from './growth';

  let { kind, stage, size = 192, ground = '#1a2a20', label }: { kind: TreeKind; stage: number; size?: number; ground?: string; label: string } =
    $props();
  let canvas: HTMLCanvasElement | undefined = $state();

  $effect(() => {
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;
    const season = currentSeason();
    const rows = stageSprite(kind, stage);
    ctx.clearRect(0, 0, CANVAS, CANVAS);
    // Pahorek pod stromem (užší nahoře)
    ctx.fillStyle = ground;
    [16, 22, 26, 28].forEach((w, i) => ctx.fillRect((CANVAS - w) / 2, GROUND_Y + i, w, 1));
    const w = Math.max(...rows.map((r) => r.length));
    const x = Math.floor((CANVAS - w) / 2);
    drawSprite(ctx, rows, x, GROUND_Y - rows.length, canopyColors(kind, season), 0, season === 'zima');
  });
</script>

<div class="tree" role="img" aria-label={label}>
  <canvas bind:this={canvas} width={CANVAS} height={CANVAS} style:width="{size}px" style:height="{size}px" aria-hidden="true"></canvas>
</div>

<style>
  .tree {
    flex: none;
  }
  canvas {
    image-rendering: pixelated;
    display: block;
  }
</style>
