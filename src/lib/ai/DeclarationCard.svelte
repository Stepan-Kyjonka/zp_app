<script lang="ts">
  /**
   * Podklad pro přílohu „Deklarace využití AI“: fakta ze záznamů, pracovní návrh
   * textu a připomínka povinností podle PD 3/2024 u úrovně 3.
   */
  import { backupFileName, downloadText } from '../backup';
  import { clock } from '../settings.svelte';
  import type { AiLog } from '../types';
  import { apaReferences, declarationFacts, declarationText, TOOL_NAME } from './declaration';

  let { logs }: { logs: AiLog[] } = $props();

  const f = $derived(declarationFacts(logs));
  const text = $derived(declarationText(f));
  const refs = $derived(apaReferences(f, clock.now.getFullYear()));
  const TAG: Record<string, string> = { napady: 'nápady', zdroje: 'zdroje', korektura: 'korektura', text: 'převzetí textu' };
  const when = (ms: number) => new Date(ms).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  let msg = $state('');
  let area = $state<HTMLTextAreaElement>();

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      msg = 'Zkopírováno. Vlož do přílohy a uprav podle doporučeného znění.';
    } catch {
      area?.select();
      msg = 'Schránka není dostupná, text je označený: zkopíruj ho Ctrl+C.';
    }
  }

  function download() {
    const full = [
      'DEKLARACE VYUŽITÍ AI – PODKLAD Z APPKY YGGDRASIL',
      `Vygenerováno ${clock.now.toLocaleDateString('cs-CZ')}. Pracovní návrh: porovnej s doporučeným zněním z čl. 4 odst. 3 MPR 4/2026.`,
      '',
      'NÁVRH TEXTU PŘÍLOHY',
      '',
      text,
      '',
      'ČÍSLA ZE ZÁZNAMŮ',
      `Záznamů celkem: ${f.count} (úroveň 1: ${f.levels[0]}, úroveň 2: ${f.levels[1]}, úroveň 3: ${f.levels[2]})`,
      ...f.tools.map((t) => `${TOOL_NAME[t.tool]}: ${t.count}×`),
      ...(f.level3.length ? ['', 'ZÁZNAMY ÚROVNĚ 3 (poznámka pod čarou: nástroj, účel, prompt)', ...f.level3.map((l) => `- ${when(l.at)}, ${TOOL_NAME[l.tool]}`)] : []),
      ...(refs.length ? ['', 'NÁVRH POLOŽEK DO SEZNAMU LITERATURY (APA 7, ověř podle úpravy SU OPF)', ...refs] : []),
      '',
    ].join('\n');
    downloadText(backupFileName(clock.now, 'yggdrasil-deklarace-ai', 'txt'), full, 'text/plain;charset=utf-8');
  }
</script>

<div class="label" id="d-title">Podklad k deklaraci AI</div>
{#if f.count}
  <p class="small muted">
    Skládá se z tvých záznamů. Je to pracovní návrh: porovnej ho s doporučeným zněním z čl. 4 odst. 3 MPR 4/2026 a uprav, než ho vložíš do přílohy.
  </p>
  <div class="cols">
    <div>
      <ul class="facts small">
        <li><span>Období</span><b>{f.from ? new Date(f.from).toLocaleDateString('cs-CZ') : '–'} – {f.to ? new Date(f.to).toLocaleDateString('cs-CZ') : '–'}</b></li>
        {#each f.tools as t (t.tool)}<li><span>{TOOL_NAME[t.tool]}</span><b>{t.count}×</b></li>{/each}
        {#each f.tags as t (t.tag)}<li><span class="muted">štítek {TAG[t.tag]}</span><b>{t.count}×</b></li>{/each}
        <li><span>Úrovně 1 / 2 / 3</span><b>{f.levels.join(' / ')}</b></li>
      </ul>
      {#if f.level3.length}
        <div class="l3 small">
          <b>Úroveň 3 ({f.level3.length}×):</b> podle PD 3/2024 patří ke každému místu poznámka pod čarou (nástroj, účel, prompt), nástroj do seznamu literatury a konverzaci je dobré archivovat.
          <ul>{#each f.level3 as l (l.id ?? l.at)}<li>{when(l.at)} · {TOOL_NAME[l.tool]}</li>{/each}</ul>
        </div>
      {/if}
      {#if refs.length}
        <p class="small muted">Návrh do literatury (APA 7, ověř podle úpravy SU OPF):</p>
        <ul class="refs small">{#each refs as r (r)}<li>{r}</li>{/each}</ul>
      {/if}
    </div>
    <div>
      <textarea bind:this={area} readonly rows="11" value={text} aria-label="Návrh textu deklarace"></textarea>
      <div class="acts">
        <button class="btn" onclick={copy}>Kopírovat text</button>
        <button class="btn ghost" onclick={download}>Stáhnout podklad (.txt)</button>
      </div>
      {#if msg}<p class="small" role="status">{msg}</p>{/if}
    </div>
  </div>
{:else}
  <p class="small muted">Podklad se složí z tvých záznamů AI. Zatím tu žádný není.</p>
{/if}

<style>
  .cols { display: grid; grid-template-columns: 2fr 3fr; gap: 16px; margin-top: 8px; }
  @media (max-width: 760px) { .cols { grid-template-columns: 1fr; } }
  .facts { list-style: none; padding: 0; margin: 0; display: grid; gap: 4px; }
  .facts li { display: flex; justify-content: space-between; gap: 10px; }
  .facts b { font-variant-numeric: tabular-nums; text-align: right; }
  .l3 { margin-top: 10px; padding: 8px 10px; border-radius: 12px; border: 1px solid var(--glass-border); background: rgba(255, 255, 255, 0.25); }
  :global(:root[data-mode='dark']) .l3 { background: rgba(255, 255, 255, 0.05); }
  .l3 ul { margin: 4px 0 0; padding-left: 18px; color: var(--ink-2); }
  .refs { margin: 4px 0 0; padding-left: 18px; overflow-wrap: anywhere; }
  textarea { width: 100%; resize: vertical; font: inherit; font-size: 0.88rem; line-height: 1.5; }
  .acts { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
</style>
