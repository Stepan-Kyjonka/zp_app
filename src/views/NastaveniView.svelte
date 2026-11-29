<script lang="ts">
  import { ui } from '../lib/settings.svelte';
  import { PHASE_LABEL, SEASON_LABEL, type Phase, type Season } from '../lib/time';

  const phases: (Phase | 'auto')[] = ['auto', 'rano', 'den', 'soumrak', 'noc'];
  const seasons: (Season | 'auto')[] = ['auto', 'jaro', 'leto', 'podzim', 'zima'];
</script>

<section class="glass">
  <h1>Nastavení</h1>

  <h2>Vzhled</h2>
  <div class="row">
    <span class="label" id="ph">Denní doba</span>
    <div class="seg" role="group" aria-labelledby="ph">
      {#each phases as p (p)}
        <button aria-pressed={ui.phase === p} onclick={() => (ui.phase = p)}>{p === 'auto' ? 'Auto' : PHASE_LABEL[p]}</button>
      {/each}
    </div>
  </div>
  <div class="row">
    <span class="label" id="se">Roční období</span>
    <div class="seg" role="group" aria-labelledby="se">
      {#each seasons as s (s)}
        <button aria-pressed={ui.season === s} onclick={() => (ui.season = s)}>{s === 'auto' ? 'Auto' : SEASON_LABEL[s]}</button>
      {/each}
    </div>
  </div>
  <label class="row toggle">
    <input type="checkbox" bind:checked={ui.motion} />
    <span>Animace lesa <span class="muted small">(vypnou se i podle nastavení systému)</span></span>
  </label>
  <label class="row toggle">
    <input type="checkbox" bind:checked={ui.lite} />
    <span>Úsporný vzhled <span class="muted small">(bez rozostření skla, pro slabší zařízení)</span></span>
  </label>
  <label class="row toggle">
    <input type="checkbox" bind:checked={ui.sound} />
    <span>Zvuky</span>
  </label>
</section>

<style>
  h1 {
    margin-bottom: 8px;
  }
  h2 {
    font-size: 1rem;
    margin: 16px 0 8px;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    padding: 8px 0;
    border-bottom: 1px solid var(--grid);
  }
  .row .label {
    min-width: 120px;
  }
  .toggle {
    cursor: pointer;
    flex-wrap: nowrap;
  }
  .toggle input {
    width: 18px;
    height: 18px;
    accent-color: var(--moss-500);
  }
</style>
