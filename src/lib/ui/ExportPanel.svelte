<script lang="ts">
  /** Kontext pro Clauda (Markdown) a záloha / obnova všech dat (JSON). */
  import { aiLogs } from '../ai/store';
  import { backupFileName, BACKUP_MAX_BYTES, downloadText, exportBackup, parseBackup, restoreBackup, summarize } from '../backup';
  import { buildContext } from '../context';
  import { db, kvSet } from '../db';
  import { overview } from '../overview.svelte';
  import { clock } from '../settings.svelte';
  import { DEFAULT_SCOPE, latestSnapshot, scope } from '../thesis';

  import { backupAge, LAST_BACKUP, storage } from '../storage.svelte';
  import { importedHistories, importHistory, parseHistory, removeHistory, summarizeHistory, type HistoryRecord } from '../history';
  import { durationText } from '../session/timer';
  import { allIdeas } from '../ideas/store';

  const md = $derived.by(() => {
    const snap = $latestSnapshot;
    return buildContext({
      now: clock.now,
      rows: overview.rows,
      sections: snap?.stats.sections,
      body: snap?.stats.body,
      references: snap?.stats.references,
      docTakenAt: snap?.takenAt,
      progress: overview.progress,
      scope: $scope ?? DEFAULT_SCOPE,
      forecast: overview.forecast,
      missions: overview.missions,
      sessions: overview.sessions,
      aiLogs: $aiLogs ?? [],
      deadline: overview.deadline,
      level: overview.level.level.name,
      xp: overview.xp,
      roots: overview.roots,
      ideas: $allIdeas ?? [],
    });
  });

  let ctxMsg = $state('');
  let area = $state<HTMLTextAreaElement>();
  let showCtx = $state(false);

  async function copyCtx() {
    try {
      await navigator.clipboard.writeText(md);
      ctxMsg = 'Zkopírováno. Vlož to do znalostí nebo instrukcí Claude projektu.';
    } catch {
      showCtx = true;
      queueMicrotask(() => area?.select());
      ctxMsg = 'Schránka není dostupná, text je označený níže: zkopíruj ho Ctrl+C.';
    }
  }

  function downloadCtx() {
    downloadText(backupFileName(clock.now, 'diplomka-kontext', 'md'), md, 'text/markdown;charset=utf-8');
    ctxMsg = 'Soubor .md je stažený. Nahraj ho do souborů Claude projektu (starší verzi smaž).';
  }

  // ===== Záloha =====
  let bMsg = $state('');
  let busy = $state(false);

  async function backup() {
    busy = true;
    try {
      let ui: Record<string, unknown> | undefined;
      try {
        ui = JSON.parse(localStorage.getItem('ygg.ui') ?? 'null') ?? undefined;
      } catch {
        ui = undefined;
      }
      const b = await exportBackup(db, ui);
      downloadText(backupFileName(), JSON.stringify(b), 'application/json');
      await kvSet(LAST_BACKUP, Date.now());
      const s = summarize(b);
      bMsg = `Záloha stažená: ${s.sessions} sezení, ${s.missions} misí, ${s.aiLogs} záznamů AI, ${s.snapshots} verzí dokumentu.`;
    } catch (e) {
      bMsg = e instanceof Error ? e.message : 'Zálohu se nepodařilo vytvořit.';
    } finally {
      busy = false;
    }
  }

  async function restore(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    busy = true;
    try {
      if (file.size > BACKUP_MAX_BYTES) throw new Error('Soubor je na zálohu Yggdrasilu příliš velký.');
      const b = parseBackup(await file.text());
      const s = summarize(b);
      const when = new Date(s.exportedAt).toLocaleString('cs-CZ');
      const ok = confirm(
        `Obnovit zálohu z ${when}?\n\n${s.sessions} sezení, ${s.missions} misí, ${s.aiLogs} záznamů AI, ${s.snapshots} verzí dokumentu, ${s.xp} XP.\n\nVšechna současná data v appce se nahradí. Jestli si nejsi jistý, stáhni si nejdřív zálohu současného stavu.`,
      );
      if (!ok) {
        bMsg = 'Obnova zrušena, nic se nezměnilo.';
        return;
      }
      await restoreBackup(b);
      if (b.ui) localStorage.setItem('ygg.ui', JSON.stringify(b.ui));
      bMsg = 'Obnoveno. Appka se načte znovu.';
      setTimeout(() => location.reload(), 600);
    } catch (err) {
      bMsg = err instanceof Error ? err.message : 'Zálohu se nepodařilo obnovit.';
    } finally {
      busy = false;
    }
  }

  // ===== Historie (práce před Yggdrasilem) =====
  let hMsg = $state('');
  async function addHistory(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    busy = true;
    try {
      const h = parseHistory(await file.text());
      const s = summarizeHistory(h);
      const d = (ms: number) => new Date(ms).toLocaleDateString('cs-CZ');
      const ok = confirm(
        `Přidat historii ${d(s.from)}–${d(s.to)}?

${s.sessions} sezení (${durationText(s.minutes)}), ${s.ai} záznamů AI.
${h.note ?? ''}

Nic se nesmaže a import jde později vrátit.`,
      );
      if (!ok) {
        hMsg = 'Import zrušen, nic se nezměnilo.';
        return;
      }
      const rec = await importHistory(h);
      hMsg = `Přidáno: ${rec.sessionIds.length} sezení (${durationText(rec.minutes)}) a ${rec.aiIds.length} záznamů AI. Les roste!`;
    } catch (err) {
      hMsg = err instanceof Error ? err.message : 'Historii se nepodařilo přidat.';
    } finally {
      busy = false;
    }
  }
  async function undoHistory(r: HistoryRecord) {
    if (!confirm(`Vrátit import historie? Smaže se ${r.sessionIds.length} sezení a ${r.aiIds.length} záznamů AI z tohoto importu i jejich XP. Ostatní data zůstanou.`)) return;
    await removeHistory(r.id);
    hMsg = 'Import historie vrácen.';
  }

  const daysSince = $derived(backupAge(storage.lastBackup, clock.now));
  const mb = (b?: number) => (b === undefined ? '?' : (b / 1_048_576).toLocaleString('cs-CZ', { maximumFractionDigits: 1 }));
</script>

<h2>Kontext pro Clauda</h2>
<p class="small muted">
  Krátký souhrn stavu práce v Markdownu: postup, kapitoly, osnova, další kroky, termíny a AI. Text práce v něm není. Vlož ho do Claude projektu, ať Claude ví, kde jsi.
</p>
<div class="acts">
  <button class="btn small-btn" onclick={copyCtx}>Zkopírovat kontext</button>
  <button class="btn ghost small-btn" onclick={downloadCtx}>Stáhnout .md</button>
  <button class="btn ghost small-btn" aria-expanded={showCtx} onclick={() => (showCtx = !showCtx)}>{showCtx ? 'Skrýt náhled' : 'Náhled'}</button>
</div>
{#if ctxMsg}<p class="small" role="status">{ctxMsg}</p>{/if}
{#if showCtx}
  <textarea bind:this={area} readonly rows="16" aria-label="Kontext pro Clauda" value={md}></textarea>
{/if}

<h2>Záloha dat</h2>
<p class="small muted">
  Všechno je jen v tomhle prohlížeči. Záloha (JSON) obsahuje sezení, mise, záznamy AI, XP, čísla a osnovu z verzí dokumentu, ne text práce. Neukládej ji veřejně.
  {#if daysSince === undefined}
    Zálohu jsi ještě nedělal.
  {:else}
    Poslední záloha: {daysSince === 0 ? 'dnes' : daysSince === 1 ? 'včera' : `před ${daysSince} dny`}.
  {/if}
</p>
<div class="acts">
  <button class="btn small-btn" disabled={busy} onclick={backup}>Stáhnout zálohu</button>
  <label class="btn ghost small-btn file" class:disabled={busy}>
    Obnovit ze zálohy…
    <input type="file" accept=".json,application/json" disabled={busy} onchange={restore} />
  </label>
</div>
{#if bMsg}<p class="small" role="status">{bMsg}</p>{/if}
<p class="small muted">
  {#if storage.persisted === true}
    Úložiště je trvalé: prohlížeč data sám nesmaže. Zálohu stejně občas stáhni (přeinstalace, nový počítač).
  {:else if storage.persisted === false}
    Úložiště není trvalé: při nedostatku místa ho prohlížeč může smazat. Nainstaluj Yggdrasil jako appku (ikona Nainstalovat v adresním řádku), tím ho Chrome a Edge obvykle udělají trvalým, a zálohuj aspoň jednou týdně.
  {/if}
  {#if storage.usage !== undefined}Appka zabírá {mb(storage.usage)} MB.{/if}
</p>

<h2>Historie před Yggdrasilem</h2>
<p class="small muted">
  Práci z doby, než jsi appku začal používat, přidáš ze souboru historie (.json). Nic se nesmaže: přidají se sezení, záznamy AI a XP. Import jde kdykoli vrátit.
</p>
<div class="acts">
  <label class="btn ghost small-btn file" class:disabled={busy}>
    Přidat historii…
    <input type="file" accept=".json,application/json" disabled={busy} onchange={addHistory} />
  </label>
</div>
{#if hMsg}<p class="small" role="status">{hMsg}</p>{/if}
{#each $importedHistories ?? [] as r (r.id)}
  <p class="small hist">
    <span>Naimportováno {new Date(r.importedAt).toLocaleDateString('cs-CZ')}: {r.sessionIds.length} sezení, {durationText(r.minutes)}, {r.aiIds.length} záznamů AI</span>
    <button class="btn ghost small-btn" onclick={() => undoHistory(r)}>Vrátit import</button>
  </p>
{/each}

<style>
  .hist { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: space-between; }
  h2 { font-size: 1rem; margin: 16px 0 8px; }
  .acts { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0; }
  .small-btn { padding: 7px 12px; font-size: 0.85rem; }
  textarea {
    width: 100%;
    box-sizing: border-box;
    font: 0.8rem/1.45 ui-monospace, 'Cascadia Mono', Consolas, monospace;
    margin-top: 6px;
    resize: vertical;
  }
  .file { position: relative; cursor: pointer; display: inline-flex; align-items: center; }
  .file input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
  .file:focus-within { outline: 2px solid var(--ink-1); outline-offset: 2px; }
  .file.disabled { opacity: 0.5; pointer-events: none; }
</style>
