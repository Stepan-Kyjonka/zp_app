<script lang="ts">
  /** Sezení: časovač bloků 50/10, druh práce, kapitola, dnešní souhrn a historie. */
  import { chapterOptions } from '../lib/groves';
  import { SIZE_GENITIVE, SIZE_LABEL, treeSize } from '../lib/forest/plant';
  import { clock } from '../lib/settings.svelte';
  import GrowingTree from '../lib/session/GrowingTree.svelte';
  import { addManual, deleteSession, recentSessions, todaySummary } from '../lib/session/store';
  import * as T from '../lib/session/timer';
  import {
    chooseChapter,
    chooseKind,
    choosePreset,
    endSession,
    kindLabel,
    openFocus,
    skipBreak,
    startBlock,
    stopBlock,
    timer,
    togglePause,
  } from '../lib/session/timer.svelte';
  import { chapterTargets } from '../lib/thesis';
  import { plural } from '../lib/time';
  import { WORK_KINDS, type Session, type WorkKind } from '../lib/types';
  import AiQuickLog from '../lib/ai/AiQuickLog.svelte';
  import { askedFor } from '../lib/ai/store';

  const s = $derived(timer.s);
  const preset = $derived(T.PRESETS[s.preset]);
  const remaining = $derived(s.phase === 'idle' ? preset.focusMin * 60_000 : T.remainingMs(s, timer.now));
  const pct = $derived(Math.round(T.progress(s, timer.now) * 100));
  const paused = $derived(s.pausedAt !== undefined);
  const tree = $derived(WORK_KINDS.find((k) => k.id === s.kind)!.tree);
  const stage = $derived(T.treeStage(s, timer.now));
  const runningMin = $derived(s.phase === 'focus' ? Math.floor(T.elapsedMs(s, timer.now) / 60_000) : 0);

  const chapters = $derived(chapterOptions($chapterTargets ?? []));
  const chapterName = (key?: string) => chapters.find((x) => x.key === key)?.name ?? '';

  const sessions = $derived($recentSessions ?? []);
  const today = $derived(todaySummary(sessions, clock.now));
  const todayKinds = $derived.by(() => {
    const from = new Date(clock.now).setHours(0, 0, 0, 0);
    const km: Partial<Record<WorkKind, number>> = {};
    for (const x of sessions) if ((x.endedAt ?? x.startedAt) >= from) for (const [k, v] of Object.entries(x.kindMinutes ?? {})) km[k as WorkKind] = (km[k as WorkKind] ?? 0) + (v ?? 0);
    return WORK_KINDS.filter((k) => km[k.id]).map((k) => ({ ...k, minutes: km[k.id]! }));
  });
  const todayTotal = $derived(today.minutes + runningMin);

  // Strom aktuálního sezení (poslední dnešní) a kolik chybí do další velikosti
  const THRESH = [60, 180, 300];
  const sessionTreeInfo = $derived.by(() => {
    const last = sessions[0];
    const from = new Date(clock.now).setHours(0, 0, 0, 0);
    const base = last && (last.endedAt ?? last.startedAt) >= from ? last.focusMinutes : 0;
    const min = base + runningMin;
    if (!min) return null;
    const size = treeSize(min);
    const next = THRESH[size];
    return { label: SIZE_LABEL[size], nextLabel: next ? SIZE_GENITIVE[size + 1] : null, missing: next ? next - min : 0 };
  });

  // ===== AI k sezení (jedno klepnutí, nabídne se po bloku) =====
  const aiSession = $derived.by(() => {
    const last = sessions[0];
    const from = new Date(clock.now).setHours(0, 0, 0, 0);
    return last?.id !== undefined && (last.endedAt ?? last.startedAt) >= from ? last.id : undefined;
  });
  let aiAnswer = $state<{ id: number; value: 'ai' | 'zadne' | undefined } | null>(null);
  let aiMore = $state(false);
  $effect(() => {
    const id = aiSession;
    aiMore = false;
    if (id === undefined) {
      aiAnswer = null;
      return;
    }
    void askedFor(id).then((value) => {
      if (aiSession === id) aiAnswer = { id, value };
    });
  });
  const showAi = $derived(aiSession !== undefined && aiAnswer?.id === aiSession && s.phase !== 'focus');

  const statusText = $derived(
    s.phase === 'focus'
      ? paused
        ? 'Pozastaveno – pauza se nepočítá'
        : `Blok běží · ${kindLabel(s.kind)}${s.chapterKey ? ' · ' + chapterName(s.chapterKey) : ''}`
      : s.phase === 'break'
        ? 'Pauza. Protáhni se, napij se.'
        : 'Připraveno',
  );

  // ===== Ruční doplnění =====
  let mKind = $state<WorkKind>('psani');
  let mMinutes = $state<number | undefined>(undefined);
  let mEnd = $state(localInput(new Date()));
  let mMsg = $state('');

  function localInput(d: Date): string {
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  async function saveManual(e: SubmitEvent) {
    e.preventDefault();
    const endedAt = new Date(mEnd).getTime();
    if (!mMinutes || Number.isNaN(endedAt)) return;
    if (endedAt > Date.now() + 60_000) {
      mMsg = 'Konec nemůže být v budoucnu.';
      return;
    }
    try {
      await addManual({ kind: mKind, minutes: mMinutes, endedAt, chapterKey: s.chapterKey });
      mMsg = `Doplněno ${T.durationText(Math.round(mMinutes))} (${kindLabel(mKind)}), +${Math.round(mMinutes)} XP.`;
      mMinutes = undefined;
      mEnd = localInput(new Date());
    } catch (err) {
      mMsg = err instanceof Error ? err.message : 'Nepodařilo se uložit.';
    }
  }

  async function remove(x: Session) {
    if (x.id === undefined) return;
    const when = new Date(x.startedAt).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
    if (!confirm(`Smazat sezení z ${when} (${T.durationText(x.focusMinutes)})? Odebere se i jeho XP.`)) return;
    await deleteSession(x.id);
  }

  const fmtTime = (ms: number) => new Date(ms).toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' });
  const fmtDay = (ms: number) => {
    const d = new Date(ms);
    const t = new Date(clock.now);
    const y = new Date(clock.now.getTime() - 86_400_000);
    if (d.toDateString() === t.toDateString()) return 'Dnes';
    if (d.toDateString() === y.toDateString()) return 'Včera';
    return d.toLocaleDateString('cs-CZ', { weekday: 'short', day: 'numeric', month: 'numeric' });
  };
</script>

<div class="grid">
  <article class="glass c-timer" aria-labelledby="t-title">
    <div class="top">
      <div class="label" id="t-title">Časovač</div>
      <div class="seg glass-inset" role="group" aria-label="Délka bloku">
        {#each Object.values(T.PRESETS) as p (p.id)}
          <button aria-pressed={s.preset === p.id} disabled={s.phase === 'focus'} onclick={() => choosePreset(p.id)}>{p.id}</button>
        {/each}
      </div>
    </div>

    <div class="timer-row">
      <div class="timer-main">
        <div class="timer-big" class:dim={paused} aria-live="off">{T.clockText(remaining)}</div>
        <div class="status" role="status">{statusText}</div>
        <div class="meter" aria-hidden="true"><i style:width="{pct}%" class:brk={s.phase === 'break'}></i></div>
      </div>
      <GrowingTree kind={tree} {stage} size={112} ground="#3f6b3a" label="Strom ve fázi {stage} z 8" />
    </div>

    <div class="chips" role="group" aria-label="Druh práce">
      {#each WORK_KINDS as k (k.id)}
        <button class="chip" aria-pressed={s.kind === k.id} onclick={() => chooseKind(k.id)}>
          <span class="dot" style:background={k.color}></span>{k.label}
        </button>
      {/each}
    </div>

    <div class="chapter">
      <label class="label" for="chap">Kapitola</label>
      <select id="chap" value={s.chapterKey ?? ''} onchange={(e) => chooseChapter(e.currentTarget.value)}>
        <option value="">Bez kapitoly</option>
        {#each chapters as c (c.key)}<option value={c.key}>{c.name} · {c.title}</option>{/each}
      </select>
    </div>

    <div class="actions">
      {#if s.phase === 'idle'}
        <button class="btn" onclick={startBlock}>Začít blok · {preset.focusMin} min</button>
      {:else if s.phase === 'focus'}
        <button class="btn" onclick={togglePause}>{paused ? 'Pokračovat' : 'Pozastavit'}</button>
        <button class="btn ghost" onclick={openFocus}>Režim soustředění <kbd>F</kbd></button>
        <button class="btn ghost" onclick={stopBlock}>Ukončit blok</button>
      {:else}
        <button class="btn" onclick={startBlock}>Začít další blok</button>
        <button class="btn ghost" onclick={skipBreak}>Přeskočit pauzu</button>
      {/if}
    </div>

    {#if timer.lastBlock && s.phase !== 'focus'}
      <p class="done" role="status">
        {#if timer.lastBlock.completed}
          Blok hotový: {timer.lastBlock.minutes} min, <b>+{timer.lastBlock.minutes + timer.lastBlock.bonusXp} XP</b>.
        {:else}
          Zapsáno {timer.lastBlock.minutes} min, <b>+{timer.lastBlock.minutes} XP</b>. Bonus je za celý blok.
        {/if}
      </p>
    {/if}
    {#if timer.error}<p class="small warn" role="alert">⚠ {timer.error}</p>{/if}

    <p class="small muted hint">
      Minuta soustředění = 1 XP, celý blok +{preset.bonusXp} XP. Pauzy se nepočítají. Druh práce můžeš přepnout i během bloku.
    </p>
  </article>

  <article class="glass c-today" aria-labelledby="d-title">
    <div class="label" id="d-title">Dnes</div>
    <div class="hero">{T.durationText(todayTotal)}</div>
    <div class="small muted">
      {today.blocks} {plural(today.blocks, 'celý blok', 'celé bloky', 'celých bloků')} ·
      {today.sessions} {plural(today.sessions, 'sezení', 'sezení', 'sezení')}{runningMin ? ` · běží ${runningMin} min` : ''}
    </div>
    {#if todayKinds.length}
      <div class="stack" aria-hidden="true">
        {#each todayKinds as k (k.id)}<i style:flex-grow={k.minutes} style:background={k.color}></i>{/each}
      </div>
      <ul class="legend">
        {#each todayKinds as k (k.id)}
          <li><span class="dot" style:background={k.color}></span>{k.label} <b>{T.durationText(k.minutes)}</b></li>
        {/each}
      </ul>
    {:else}
      <p class="small muted">Zatím nic. První blok zasadí první strom.</p>
    {/if}
    {#if sessionTreeInfo}
      <p class="small tree-info">
        Sezení zatím zasadí: <b>{sessionTreeInfo.label}</b>
        {#if sessionTreeInfo.nextLabel}<span class="muted"> · do {sessionTreeInfo.nextLabel} chybí {T.durationText(sessionTreeInfo.missing)}</span>{/if}
      </p>
    {/if}
    {#if today.sessions && s.phase !== 'focus'}
      <button class="btn ghost small-btn" onclick={endSession} title="Další blok založí nové sezení (nový strom)">Ukončit sezení</button>
    {/if}
    {#if showAi && aiAnswer}
      <div class="ai-box">
        {#if aiAnswer.value === undefined || aiMore}
          <AiQuickLog
            sessionId={aiSession}
            title={aiMore ? 'Další nástroj k tomuto sezení' : 'Použil jsi v tomhle sezení AI?'}
            showNone={!aiMore}
            onsaved={(v) => {
              aiAnswer = { id: aiSession!, value: v };
              aiMore = false;
            }}
          />
        {:else}
          <p class="small ai-done">
            {aiAnswer.value === 'ai' ? 'AI k sezení zapsaná.' : 'Sezení bez AI.'}
            <button class="linkish" onclick={() => (aiMore = true)}>Zapsat {aiAnswer.value === 'ai' ? 'další nástroj' : 'přece jen AI'}</button>
            · <a href="#/ai">Odhad stopy</a>
          </p>
        {/if}
      </div>
    {/if}
  </article>

  <article class="glass c-history" aria-labelledby="h-title">
    <div class="label" id="h-title">Poslední sezení</div>
    {#if sessions.length}
      <table>
        <thead>
          <tr><th scope="col">Den</th><th scope="col">Čas</th><th scope="col">Délka</th><th scope="col">Bloky</th><th scope="col">Druh práce</th><th scope="col"><span class="sr-only">Akce</span></th></tr>
        </thead>
        <tbody>
          {#each sessions as x (x.id)}
            <tr>
              <td>{fmtDay(x.startedAt)}</td>
              <td class="num">{fmtTime(x.startedAt)}–{fmtTime(x.endedAt ?? x.startedAt)}</td>
              <td class="num">{T.durationText(x.focusMinutes)}</td>
              <td class="num">{x.manual ? 'ručně' : x.blocks}</td>
              <td>
                {#each WORK_KINDS.filter((k) => x.kindMinutes?.[k.id]) as k (k.id)}
                  <span class="kind"><span class="dot" style:background={k.color}></span>{k.label} {x.kindMinutes[k.id]} min</span>
                {/each}
                {#if x.chapterKey}<span class="muted"> · {chapterName(x.chapterKey)}</span>{/if}
              </td>
              <td><button class="del" onclick={() => remove(x)} aria-label="Smazat sezení">×</button></td>
            </tr>
          {/each}
        </tbody>
      </table>
    {:else}
      <p class="small muted">Tady se objeví každé sezení: kdy, jak dlouho a na čem.</p>
    {/if}
  </article>

  <article class="glass c-manual" aria-labelledby="m-title">
    <div class="label" id="m-title">Zapomněl jsi zapnout časovač?</div>
    <form onsubmit={saveManual}>
      <div class="chips" role="group" aria-label="Druh práce (ručně)">
        {#each WORK_KINDS as k (k.id)}
          <button type="button" class="chip" aria-pressed={mKind === k.id} onclick={() => (mKind = k.id)}>
            <span class="dot" style:background={k.color}></span>{k.label}
          </button>
        {/each}
      </div>
      <div class="mrow">
        <label><span class="label">Minut</span><input type="number" min="1" max="960" step="1" bind:value={mMinutes} placeholder="např. 45" /></label>
        <label><span class="label">Skončil jsem</span><input type="datetime-local" bind:value={mEnd} /></label>
        <button class="btn ghost" type="submit" disabled={!mMinutes}>Doplnit</button>
      </div>
      <p class="small muted">Ručně doplněný čas dostane 1 XP za minutu, bonus za blok ne.</p>
      {#if mMsg}<p class="small" role="status">{mMsg}</p>{/if}
    </form>
  </article>
</div>

<style>
  .grid {
    display: grid;
    gap: 14px;
    grid-template-columns: repeat(12, 1fr);
  }
  .grid > article { min-width: 0; }
  .c-timer { grid-column: span 7; }
  .c-today { grid-column: span 5; }
  .c-history { grid-column: span 7; }
  .c-manual { grid-column: span 5; }
  @media (max-width: 900px) {
    .c-timer, .c-today, .c-history, .c-manual { grid-column: span 12; }
  }
  .top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
  }
  .glass-inset {
    background: rgba(255, 255, 255, 0.25);
  }
  :global(:root[data-mode='dark']) .glass-inset { background: rgba(255, 255, 255, 0.05); }
  .seg button:disabled { opacity: 0.5; cursor: not-allowed; }
  .timer-row {
    display: flex;
    align-items: center;
    gap: 16px;
    margin: 6px 0 12px;
  }
  .timer-main { flex: 1; min-width: 0; }
  .timer-big {
    font-size: clamp(3rem, 9vw, 4.6rem);
    font-weight: 600;
    letter-spacing: -0.02em;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }
  .timer-big.dim { opacity: 0.55; }
  .status { font-size: 0.9rem; color: var(--ink-2); margin: 6px 0 10px; }
  .meter > i.brk { background: var(--cat-korektura); }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0; }
  .chapter { display: flex; align-items: center; gap: 10px; margin: 10px 0; }
  .chapter select { flex: 1; min-width: 0; }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
  kbd {
    font: 600 0.72rem var(--font-ui);
    border: 1px solid var(--glass-border);
    border-radius: 5px;
    padding: 1px 5px;
  }
  .done {
    margin: 12px 0 0;
    padding: 8px 10px;
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.3);
    font-size: 0.9rem;
  }
  :global(:root[data-mode='dark']) .done { background: rgba(255, 255, 255, 0.06); }
  .warn { font-weight: 500; }
  .hint { margin: 10px 0 0; }
  .hero { font-size: 2.6rem; font-weight: 600; letter-spacing: -0.02em; line-height: 1.1; margin: 4px 0; }
  .stack {
    display: flex;
    gap: 2px;
    height: 10px;
    margin: 14px 0 8px;
    border-radius: 999px;
    overflow: hidden;
  }
  .stack i { display: block; min-width: 4px; }
  .legend { list-style: none; padding: 0; margin: 0 0 12px; font-size: 0.86rem; display: grid; gap: 4px; }
  .legend li, .kind { display: inline-flex; align-items: center; gap: 6px; }
  .dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; flex: none; }
  .small-btn { padding: 8px 12px; font-size: 0.85rem; }
  .tree-info { margin: 0 0 12px; }
  .ai-box { margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--grid); }
  .ai-done { margin: 0; }
  .linkish { background: none; border: 0; padding: 0; color: inherit; text-decoration: underline; cursor: pointer; font: inherit; }
  table { width: 100%; border-collapse: collapse; font-size: 0.85rem; margin-top: 6px; }
  th { text-align: left; font-weight: 500; color: var(--ink-3); font-size: 0.76rem; padding: 4px 6px; border-bottom: 1px solid var(--grid); }
  td { padding: 6px; border-bottom: 1px solid var(--grid); vertical-align: top; }
  td.num { font-variant-numeric: tabular-nums; white-space: nowrap; }
  .kind { margin-right: 10px; white-space: nowrap; }
  .del {
    background: none;
    border: 0;
    cursor: pointer;
    color: var(--ink-3);
    font-size: 1.1rem;
    line-height: 1;
    padding: 2px 6px;
    border-radius: 6px;
  }
  .del:hover { color: var(--ink-1); background: rgba(0, 0, 0, 0.06); }
  .mrow { display: flex; flex-wrap: wrap; gap: 10px; align-items: flex-end; margin-top: 8px; }
  .mrow label { display: grid; gap: 4px; }
  .mrow input[type='number'] { width: 100px; }
  @media (max-width: 560px) {
    .timer-row :global(canvas) { width: 80px !important; height: 80px !important; }
    th:nth-child(4), td:nth-child(4) { display: none; }
    table { font-size: 0.8rem; }
    td { padding: 6px 3px; }
    .kind { white-space: normal; display: flex; margin-right: 0; }
  }
</style>
