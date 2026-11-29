<script lang="ts">
  /** Kalibrace stran: jednou zadáš počet stran těla ve Wordu. */
  import { calibrate, type Calibration } from '../pages';
  import { saveCalibration } from '../thesis';
  import { fmt } from '../time';
  import type { DocStats } from '../types';

  let { body, current }: { body: DocStats['body']; current: Calibration } = $props();
  let pages = $state<number | undefined>(undefined);
  let msg = $state('');

  async function save(e: SubmitEvent) {
    e.preventDefault();
    const cal = pages ? calibrate(body, pages) : undefined;
    if (!cal) {
      msg = 'Tohle číslo nesedí k délce textu. Zkontroluj prosím počet stran od Úvodu po Závěr.';
      return;
    }
    await saveCalibration(cal);
    msg = `Uloženo: ${fmt.format(cal.charsPerPage)} znaků na stranu.`;
    pages = undefined;
  }
</script>

<form onsubmit={save}>
  <label for="cal-pages" class="label">
    Kolik stran má ve Wordu text od Úvodu po Závěr (včetně obrázků a tabulek)?
  </label>
  <div class="row">
    <input id="cal-pages" type="number" min="1" max="300" step="0.5" bind:value={pages} placeholder="např. 33" />
    <button class="btn ghost" type="submit" disabled={!pages}>Kalibrovat</button>
  </div>
  <p class="small muted">
    {#if current.calibratedAt}
      Kalibrováno na {fmt.format(current.pages ?? 0)} stran ({fmt.format(current.charsPerPage)} znaků/stranu).
    {:else}
      Zatím odhad {fmt.format(current.charsPerPage)} znaků na stranu. Strany těla zjistíš ve Wordu podle čísla stránky Úvodu a Závěru.
    {/if}
  </p>
  {#if msg}<p class="small" role="status">{msg}</p>{/if}
</form>

<style>
  .row {
    display: flex;
    gap: 8px;
    margin: 6px 0;
  }
  input {
    width: 120px;
  }
  p {
    margin: 4px 0 0;
  }
</style>
