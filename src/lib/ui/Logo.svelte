<script lang="ts">
  /** Pixelové logo – smrk ze spritu. */
  import { onMount } from 'svelte';
  import { SPRITES, drawSprite } from '../forest/sprites';

  let { size = 32 }: { size?: number } = $props();
  let c: HTMLCanvasElement;

  onMount(() => {
    const ctx = c.getContext('2d');
    if (ctx) drawSprite(ctx, SPRITES.smrk, 3, 2, { D: '#2f6b3a', L: '#6fb25a' });
  });
</script>

<canvas bind:this={c} width="16" height="16" style:width="{size}px" style:height="{size}px" aria-hidden="true"></canvas>

<style>
  canvas {
    image-rendering: pixelated;
    filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.35));
  }
</style>
