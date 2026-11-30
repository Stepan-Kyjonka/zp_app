<script lang="ts">
  /** Jeden pixelový medailon odznaku (canvas 13 × 13, zvětšený bez rozmazání). */
  import type { Tier } from './logic';
  import { BADGE_PX, drawBadge } from './sprites';

  let { id, tier, earned, size = 52 }: { id: string; tier: Tier; earned: boolean; size?: number } = $props();
  let canvas: HTMLCanvasElement | undefined = $state();

  $effect(() => {
    const ctx = canvas?.getContext('2d');
    if (ctx) drawBadge(ctx, id, tier, earned);
  });
</script>

<canvas bind:this={canvas} width={BADGE_PX} height={BADGE_PX} style:width="{size}px" style:height="{size}px" class:off={!earned} aria-hidden="true"></canvas>

<style>
  canvas { image-rendering: pixelated; display: block; }
  canvas.off { opacity: 0.45; }
</style>
