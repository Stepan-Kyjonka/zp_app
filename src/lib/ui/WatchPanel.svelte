<script lang="ts">
  /** Stav sledování souboru + ovládání. */
  import { onMount } from 'svelte';
  import { checkNow, grantAccess, pickFile, stopWatching, watch } from '../watch.svelte';
  import ConnectThesis from './ConnectThesis.svelte';

  // Tikání po 10 s kvůli textu „zkontrolováno před…“
  let now = $state(Date.now());
  onMount(() => {
    const t = setInterval(() => (now = Date.now()), 10_000);
    return () => clearInterval(t);
  });

  const ago = $derived.by(() => {
    if (!watch.lastCheck) return '';
    const s = Math.max(0, Math.round((now - watch.lastCheck) / 1000));
    return s < 15 ? 'právě teď' : s < 90 ? `před ${s} s` : `před ${Math.round(s / 60)} min`;
  });
</script>

{#if !watch.supported}
  <p class="small muted">
    Tento prohlížeč neumí soubor sledovat sám. Po uložení ve Wordu ho sem přetáhni nebo vyber znovu. Automatické
    sledování funguje v Chrome a Edge.
  </p>
  <ConnectThesis label="Vybrat .docx" ghost />
{:else if watch.permission === 'granted'}
  <p class="status">
    <span class="dot" aria-hidden="true"></span>
    Sleduji <b>{watch.fileName}</b>
    <span class="small muted">· {watch.checking ? 'kontroluji…' : `zkontrolováno ${ago}`}</span>
  </p>
  <p class="small muted">Po uložení ve Wordu se změny načtou samy (při návratu do okna nebo do 30 s).</p>
  <div class="row">
    <button class="btn ghost" onclick={() => checkNow()}>Zkontrolovat teď</button>
    <button class="btn ghost" onclick={() => stopWatching()}>Přestat sledovat</button>
  </div>
{:else if watch.permission === 'prompt'}
  <p class="small">Prohlížeč po restartu potřebuje znovu povolit čtení souboru <b>{watch.fileName}</b>.</p>
  <button class="btn" onclick={() => grantAccess()}>Povolit čtení souboru</button>
{:else}
  <p class="small muted">Vyber soubor jednou a appka si změny po každém uložení ve Wordu načte sama.</p>
  <div class="row">
    <button class="btn" onclick={() => pickFile()}>Sledovat soubor diplomky</button>
    <ConnectThesis label="Jen jednou načíst" ghost />
  </div>
{/if}
{#if watch.error}<p class="small err" role="alert">{watch.error}</p>{/if}

<style>
  .status {
    margin: 4px 0;
  }
  .dot {
    display: inline-block;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--st-good);
    margin-right: 4px;
    box-shadow: 0 0 0 3px rgba(12, 163, 12, 0.2);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 8px;
    align-items: flex-start;
  }
  p {
    margin: 6px 0;
  }
  .err {
    color: var(--st-critical);
    font-weight: 600;
  }
</style>
