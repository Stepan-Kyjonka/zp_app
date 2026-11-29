<script lang="ts">
  /** Tlačítko pro výběr .docx (záložní cesta pro všechny prohlížeče). */
  import { ingestFile } from '../thesis';

  let { label = 'Připojit diplomku (.docx)', ghost = false }: { label?: string; ghost?: boolean } = $props();
  let input: HTMLInputElement;
  let busy = $state(false);
  let error = $state('');
  let info = $state('');

  async function onPick() {
    const file = input.files?.[0];
    if (!file) return;
    busy = true;
    error = '';
    info = '';
    try {
      const r = await ingestFile(file);
      info = r.changed ? 'Načteno.' : 'Beze změny od posledního načtení.';
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
      input.value = '';
    }
  }
</script>

<input
  bind:this={input}
  type="file"
  accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  class="sr-only"
  onchange={onPick}
  tabindex="-1"
  aria-label="Vybrat dokument Wordu (.docx)"
/>
<button class="btn" class:ghost onclick={() => input.click()} disabled={busy}>
  {busy ? 'Čtu dokument…' : label}
</button>
{#if error}<p class="small err" role="alert">{error}</p>{/if}
{#if info}<p class="small muted" role="status">{info}</p>{/if}

<style>
  .err {
    color: var(--st-critical);
    font-weight: 600;
  }
  p {
    margin: 6px 0 0;
  }
</style>
