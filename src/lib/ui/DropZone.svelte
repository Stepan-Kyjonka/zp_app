<script lang="ts">
  /** Přetažení .docx kamkoli do okna (záloha pro prohlížeče bez sledování souboru). */
  import { ingestFile } from '../thesis';

  let active = $state(false);
  let depth = 0;
  let message = $state('');

  const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes('Files');

  function enter(e: DragEvent) {
    if (!hasFiles(e)) return;
    depth++;
    active = true;
  }
  function leave() {
    depth = Math.max(0, depth - 1);
    if (!depth) active = false;
  }
  function over(e: DragEvent) {
    if (hasFiles(e)) e.preventDefault();
  }
  async function drop(e: DragEvent) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth = 0;
    active = false;
    const file = [...(e.dataTransfer?.files ?? [])].find((f) => /\.docx$/i.test(f.name));
    if (!file) {
      message = 'Tohle není dokument Wordu (.docx).';
    } else {
      try {
        const r = await ingestFile(file);
        message = r.changed ? `Načteno: ${file.name}` : 'Beze změny od posledního načtení.';
      } catch (err) {
        message = err instanceof Error ? err.message : String(err);
      }
    }
    setTimeout(() => (message = ''), 4000);
  }
</script>

<svelte:window ondragenter={enter} ondragleave={leave} ondragover={over} ondrop={drop} />

{#if active}
  <div class="overlay" aria-hidden="true">
    <div class="glass box"><span class="pixel">Pusť diplomku sem</span><br /><span class="small muted">.docx – uloží se jen čísla</span></div>
  </div>
{/if}
{#if message}
  <div class="toast glass" role="status">{message}</div>
{/if}

<style>
  .overlay {
    position: fixed;
    inset: 0;
    z-index: 50;
    display: grid;
    place-items: center;
    background: rgba(10, 25, 15, 0.35);
    pointer-events: none;
  }
  .box {
    padding: 28px 36px;
    text-align: center;
    font-size: 1.3rem;
    border: 2px dashed var(--glass-border);
  }
  .toast {
    position: fixed;
    left: 50%;
    bottom: 90px;
    transform: translateX(-50%);
    z-index: 40;
    padding: 10px 16px;
    font-size: 0.9rem;
  }
</style>
