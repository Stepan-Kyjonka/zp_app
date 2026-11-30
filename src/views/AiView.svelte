<script lang="ts">
  /** AI: rychlý záznam, odhad stopy s rozpětím, srovnání z přírody, úrovně MPR a zdroje čísel. */
  import { liveQuery } from 'dexie';
  import { db } from '../lib/db';
  import AiQuickLog from '../lib/ai/AiQuickLog.svelte';
  import DeclarationCard from '../lib/ai/DeclarationCard.svelte';
  import { aiState, saveAiOverrides } from '../lib/ai/config.svelte';
  import { compare, estimateLog, logTokens, subscriptionFor, sumEstimates, type GridChoice, type ToolId } from '../lib/ai/estimate';
  import { minutesText, num, qty, span } from '../lib/ai/format';
  import { addAiLog, aiLogs, deleteAiLog } from '../lib/ai/store';
  import { clock } from '../lib/settings.svelte';
  import { durationText } from '../lib/session/timer';
  import { dayKey } from '../lib/time';
  import type { AiLog, AiTag, AiTool, Session } from '../lib/types';

  type Period = 'den' | 'tyden' | 'vse';
  let period = $state<Period>('tyden');

  const cfg = $derived(aiState.cfg);
  const grid = $derived<GridChoice>(aiState.overrides.grid ?? 'provider');
  const logs = $derived($aiLogs ?? []);
  const allSessions = liveQuery(() => db.sessions.toArray());
  const sessions = $derived($allSessions ?? []);

  const DAY = 86_400_000;
  const from = $derived.by(() => {
    const now = clock.now.getTime();
    if (period === 'den') return new Date(clock.now).setHours(0, 0, 0, 0);
    if (period === 'tyden') return now - 7 * DAY;
    return 0;
  });
  const inPeriod = $derived(logs.filter((l) => l.at >= from));
  const est = (l: AiLog) => estimateLog(l, cfg, grid, aiState.overrides.customGPerKwh);
  const total = $derived(sumEstimates(inPeriod.map(est)));
  const cmp = $derived(compare(total.wh.mid, total.gCo2.mid, total.mlWater.mid, cfg));

  const periodDays = $derived.by(() => {
    if (period === 'den') return 1;
    if (period === 'tyden') return 7;
    const first = logs.length ? logs[logs.length - 1].at : clock.now.getTime();
    return Math.max(1, Math.ceil((clock.now.getTime() - first) / DAY));
  });
  const subTools: ToolId[] = ['claude', 'gemini'];
  const subCzk = $derived(subscriptionFor(periodDays, subTools, cfg));

  // Úrovně MPR a Vlastní stopa (podíl času bez záznamu úrovně 3)
  const levels = $derived([1, 2, 3].map((lv) => logs.filter((l) => l.level === lv).length));
  const l3Sessions = $derived(new Set(logs.filter((l) => l.level === 3 && l.sessionId !== undefined).map((l) => l.sessionId)));
  // Záznam úrovně 3 bez sezení (zapsaný ze stránky AI) se počítá ke všem sezením toho dne
  const l3Days = $derived(new Set(logs.filter((l) => l.level === 3 && l.sessionId === undefined).map((l) => dayKey(new Date(l.at)))));
  const isL3 = (s: Session) => l3Sessions.has(s.id) || l3Days.has(dayKey(new Date(s.endedAt ?? s.startedAt)));
  const totalMin = $derived(sessions.reduce((a, s) => a + s.focusMinutes, 0));
  const ownMin = $derived(sessions.filter((s) => !isL3(s)).reduce((a, s) => a + s.focusMinutes, 0));
  const ownPct = $derived(totalMin ? Math.round((ownMin / totalMin) * 100) : 100);

  // K záznamu z této stránky se připojí poslední dnešní sezení (pokud je)
  const todaySession = $derived.by(() => {
    const start = new Date(clock.now).setHours(0, 0, 0, 0);
    const last = [...sessions].sort((a, b) => b.startedAt - a.startedAt)[0];
    return last && (last.endedAt ?? last.startedAt) >= start ? last.id : undefined;
  });

  async function setGrid(g: GridChoice) {
    await saveAiOverrides({ ...aiState.overrides, grid: g });
  }

  // ===== Přesné tokeny =====
  let xTool = $state<AiTool>('claude');
  let xIn = $state<number | undefined>();
  let xCached = $state<number | undefined>();
  let xOut = $state<number | undefined>();
  let xTags = $state<AiTag[]>([]);
  let xMsg = $state('');
  async function saveExact(e: SubmitEvent) {
    e.preventDefault();
    if (!xIn && !xOut) {
      xMsg = 'Zadej aspoň vstupní nebo výstupní tokeny.';
      return;
    }
    try {
      await addAiLog({
        tool: xTool,
        intensity: (xOut ?? 0) > 20_000 ? 'hodne' : 'trochu',
        tags: xTags,
        sessionId: todaySession,
        tokensIn: xIn ?? 0,
        tokensCached: xCached,
        tokensOut: xOut ?? 0,
      });
      xMsg = 'Uloženo s přesnými tokeny. +5 XP.';
      xIn = xCached = xOut = undefined;
    } catch (err) {
      xMsg = err instanceof Error ? err.message : 'Nepodařilo se uložit.';
    }
  }

  async function remove(l: AiLog) {
    if (l.id === undefined) return;
    if (!confirm('Smazat záznam AI? Odebere se i jeho XP.')) return;
    await deleteAiLog(l.id);
  }

  const TOOL_LABEL: Record<string, string> = { claude: 'Claude', gemini: 'Gemini' };
  const TAG_LABEL: Record<AiTag, string> = { napady: 'nápady', zdroje: 'zdroje', korektura: 'korektura', text: 'text' };
  const PERIOD_LABEL: Record<Period, string> = { den: 'Dnes', tyden: '7 dní', vse: 'Celá práce' };
  const GRID_LABEL: Record<Exclude<GridChoice, 'custom'>, string> = { provider: 'Mix datacenter', cz: 'ČR', eu: 'EU' };
  const fmtWhen = (ms: number) =>
    new Date(ms).toLocaleString('cs-CZ', { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
  const spoons = (n: number) => (n < 1.5 ? 'polévková lžíce' : n < 4.5 ? 'polévkové lžíce' : 'polévkových lžic');
  const sources = $derived(Object.entries(cfg.sources));
</script>

<div class="grid">
  <article class="glass c-log" aria-labelledby="q-title">
    <h1 id="q-title">AI</h1>
    <AiQuickLog sessionId={todaySession} title={todaySession ? 'Rychlý záznam k dnešnímu sezení' : 'Rychlý záznam'} showNone={false} />
    <details class="exact">
      <summary class="small">Znáš přesné tokeny? (volitelné)</summary>
      <form onsubmit={saveExact}>
        <div class="xrow">
          <label><span class="label">Nástroj</span>
            <select bind:value={xTool}><option value="claude">Claude</option><option value="gemini">Gemini</option></select>
          </label>
          <label><span class="label">Vstup</span><input type="number" min="0" bind:value={xIn} placeholder="tokeny" /></label>
          <label><span class="label">Z cache</span><input type="number" min="0" bind:value={xCached} placeholder="0" /></label>
          <label><span class="label">Výstup</span><input type="number" min="0" bind:value={xOut} placeholder="tokeny" /></label>
        </div>
        <div class="xtags" role="group" aria-label="Štítky">
          {#each Object.entries(TAG_LABEL) as [id, label] (id)}
            <label class="small"><input type="checkbox" value={id} bind:group={xTags} /> {label}</label>
          {/each}
          <button class="btn ghost small-btn" type="submit" disabled={!xIn && !xOut}>Uložit</button>
        </div>
        {#if xMsg}<p class="small" role="status">{xMsg}</p>{/if}
      </form>
    </details>
  </article>

  <article class="glass c-own" aria-labelledby="o-title">
    <div class="label" id="o-title">Vlastní stopa</div>
    <div class="hero">{ownPct} %</div>
    <div class="meter" aria-hidden="true"><i style:width="{ownPct}%"></i></div>
    <p class="small muted">
      Podíl odpracovaného času bez záznamu úrovně 3 ({durationText(ownMin)} z {durationText(totalMin)}). Záznam bez sezení se počítá k celému dni. Není to hodnocení, jen přehled pro deklaraci AI.
    </p>
    <ul class="lv small">
      <li><b>{levels[0]}×</b> úroveň 1 <span class="muted">korektura</span></li>
      <li><b>{levels[1]}×</b> úroveň 2 <span class="muted">podpora obsahu</span></li>
      <li><b>{levels[2]}×</b> úroveň 3 <span class="muted">převzetí výstupu</span></li>
    </ul>
  </article>

  <article class="glass c-sum" aria-labelledby="s-title">
    <div class="top">
      <div class="label" id="s-title">Odhad stopy</div>
      <div class="ctrls">
        <div class="seg" role="group" aria-label="Období">
          {#each Object.entries(PERIOD_LABEL) as [id, label] (id)}
            <button aria-pressed={period === id} onclick={() => (period = id as Period)}>{label}</button>
          {/each}
        </div>
        <div class="seg" role="group" aria-label="Elektřina pro CO₂">
          {#each Object.entries(GRID_LABEL) as [id, label] (id)}
            <button aria-pressed={grid === id} onclick={() => setGrid(id as GridChoice)}>{label}</button>
          {/each}
        </div>
      </div>
    </div>

    {#if inPeriod.length}
      <p class="small muted">
        {inPeriod.length} {inPeriod.length === 1 ? 'záznam' : inPeriod.length < 5 ? 'záznamy' : 'záznamů'}. Velké číslo je střední odhad, pod ním rozpětí.
        {grid === 'custom' ? `Elektřina: vlastní hodnota ${aiState.overrides.customGPerKwh} g/kWh.` : ''}
      </p>
      <div class="kpis">
        <div class="kpi">
          <div class="label">Tokeny</div>
          <div class="v">{qty(total.tokens.mid, 'tok')}</div>
          <div class="r small muted">{span(total.tokens, 'tok')}</div>
        </div>
        <div class="kpi">
          <div class="label">Cena přes API</div>
          <div class="v">{num(total.czk.mid)} Kč</div>
          <div class="r small muted">{span(total.czk, 'Kč')} · předplatné za stejné období {num(subCzk)} Kč</div>
        </div>
        <div class="kpi">
          <div class="label">Energie</div>
          <div class="v">{qty(total.wh.mid, 'Wh')}</div>
          <div class="r small muted">{span(total.wh, 'Wh')}</div>
        </div>
        <div class="kpi">
          <div class="label">CO₂e</div>
          <div class="v">{qty(total.gCo2.mid, 'g')}</div>
          <div class="r small muted">{span(total.gCo2, 'g')}</div>
        </div>
        <div class="kpi">
          <div class="label">Voda</div>
          <div class="v">{qty(total.mlWater.mid, 'ml')}</div>
          <div class="r small muted">{span(total.mlWater, 'ml')}</div>
        </div>
      </div>

      <h2 class="h2">V přírodě a doma <span class="muted small">(ze středního odhadu)</span></h2>
      <ul class="nature">
        <li><span class="ico" aria-hidden="true"></span><span>Vzrostlý strom by tento CO₂ pohlcoval <b>{minutesText(cmp.treeMinutes)}</b>.</span></li>
        <li><span class="ico" aria-hidden="true"></span><span>Energie na <b>{num(cmp.kettles)}</b> {cmp.kettles >= 2 && cmp.kettles < 5 ? 'varné konvice' : 'varných konvic'} (1 l vody).</span></li>
        <li><span class="ico" aria-hidden="true"></span><span>Jako <b>{cmp.carKm >= 1 ? `${num(cmp.carKm)} km` : `${num(cmp.carKm * 1000)} m`}</b> novým autem.</span></li>
        <li><span class="ico" aria-hidden="true"></span><span><b>{num(cmp.phones)}×</b> nabitý telefon.</span></li>
        <li><span class="ico" aria-hidden="true"></span><span>LED žárovka by svítila <b>{minutesText(cmp.ledMinutes)}</b>.</span></li>
        <li><span class="ico" aria-hidden="true"></span><span>Voda na chlazení:
            {#if cmp.glasses >= 1}<b>{num(cmp.glasses)}</b> {cmp.glasses >= 2 && cmp.glasses < 5 ? 'sklenice' : 'sklenic'} (250 ml).
            {:else}<b>{num(total.mlWater.mid / 15)}</b> {spoons(total.mlWater.mid / 15)} (15 ml).{/if}</span></li>
      </ul>
    {:else}
      <p class="small muted">Za tohle období zatím žádný záznam AI. Odhad se objeví po prvním klepnutí.</p>
    {/if}
  </article>

  <article class="glass c-decl" aria-labelledby="d-title">
    <DeclarationCard {logs} />
  </article>

  <article class="glass c-list" aria-labelledby="l-title">
    <div class="label" id="l-title">Záznamy</div>
    {#if logs.length}
      <table>
        <thead>
          <tr><th scope="col">Kdy</th><th scope="col">Nástroj</th><th scope="col">K čemu</th><th scope="col">Úr.</th><th scope="col">Odhad</th><th scope="col"><span class="sr-only">Akce</span></th></tr>
        </thead>
        <tbody>
          {#each logs.slice(0, 40) as l (l.id)}
            {@const e = est(l)}
            {@const t = logTokens(l, cfg)}
            <tr>
              <td class="num">{fmtWhen(l.at)}</td>
              <td>{TOOL_LABEL[l.tool] ?? l.tool} · {t.exact ? 'přesně' : l.intensity === 'trochu' ? 'trochu' : 'hodně'}</td>
              <td>{l.tags.map((x) => TAG_LABEL[x]).join(', ') || '–'}</td>
              <td class="num">{l.level}</td>
              <td class="num">{qty(e.tokens.mid, 'tok')} tok. · {qty(e.wh.mid, 'Wh')} · {num(e.czk.mid)} Kč</td>
              <td><button class="del" onclick={() => remove(l)} aria-label="Smazat záznam">×</button></td>
            </tr>
          {/each}
        </tbody>
      </table>
    {:else}
      <p class="small muted">Každý záznam dá +5 XP, i úroveň 3. Poctivost se počítá.</p>
    {/if}
  </article>

  <article class="glass c-src" aria-labelledby="z-title">
    <div class="label" id="z-title">Odkud čísla</div>
    <p class="small">{cfg.note}</p>
    <details>
      <summary class="small">Jak se počítá odhad</summary>
      <ul class="small notes">
        <li>{cfg.tools.claude.presetNote}</li>
        <li>{cfg.tools.gemini.presetNote}</li>
        <li>{cfg.tagFactors.note}</li>
        <li>{cfg.tokenRange.note}</li>
        {#each cfg.energyWhPer1kTokens.derivation as d (d)}<li>{d}</li>{/each}
        <li>{cfg.water.note}</li>
        <li>{cfg.grids.google.note}</li>
        <li>{cfg.compare.treeNote} {cfg.compare.kettleNote} {cfg.compare.carNote} {cfg.compare.phoneNote}</li>
      </ul>
    </details>
    <details>
      <summary class="small">Zdroje ({sources.length}) · aktualizováno {new Date(cfg.updated).toLocaleDateString('cs-CZ')}</summary>
      <ul class="small notes">
        {#each sources as [id, s] (id)}
          <li><a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a> <span class="muted">({s.date})</span></li>
        {/each}
      </ul>
    </details>
    <p class="small muted">Ceny, kurz a elektřinu upravíš v <a href="#/nastaveni">Nastavení</a>.</p>
  </article>
</div>

<style>
  .grid { display: grid; gap: 14px; grid-template-columns: repeat(12, 1fr); }
  .grid > article { min-width: 0; }
  .c-log { grid-column: span 7; }
  .c-own { grid-column: span 5; }
  .c-sum, .c-list, .c-decl { grid-column: span 12; }
  .c-src { grid-column: span 12; }
  @media (max-width: 900px) {
    .c-log, .c-own { grid-column: span 12; }
  }
  h1 { margin: 0 0 6px; }
  .hero { font-size: 2.6rem; font-weight: 600; letter-spacing: -0.02em; line-height: 1.1; margin: 4px 0 10px; }
  .lv { list-style: none; padding: 0; margin: 10px 0 0; display: grid; gap: 4px; }
  .top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; }
  .ctrls { display: flex; flex-wrap: wrap; gap: 8px; }
  .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(135px, 1fr)); gap: 10px; margin-top: 6px; }
  .kpi { padding: 10px 12px; border-radius: 14px; background: rgba(255, 255, 255, 0.28); }
  :global(:root[data-mode='dark']) .kpi { background: rgba(255, 255, 255, 0.05); }
  .kpi .v { font-size: 1.6rem; font-weight: 600; letter-spacing: -0.01em; font-variant-numeric: tabular-nums; margin: 2px 0; }
  .kpi .r { font-variant-numeric: tabular-nums; }
  .h2 { font-size: 0.95rem; font-weight: 600; margin: 18px 0 6px; }
  .nature { list-style: none; padding: 0; margin: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 6px 16px; font-size: 0.9rem; }
  .nature li { display: flex; gap: 8px; align-items: baseline; }
  .ico { width: 6px; height: 6px; flex: none; background: var(--cat-psani); transform: translateY(-2px); }
  .exact { margin-top: 12px; }
  .exact summary, details summary { cursor: pointer; }
  .xrow { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 8px; }
  .xrow label { display: grid; gap: 4px; }
  .xrow input { width: 110px; }
  .xtags { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; margin-top: 8px; }
  .small-btn { padding: 8px 12px; font-size: 0.85rem; }
  .notes { margin: 8px 0; padding-left: 18px; display: grid; gap: 4px; }
  table { width: 100%; border-collapse: collapse; font-size: 0.85rem; margin-top: 6px; }
  th { text-align: left; font-weight: 500; color: var(--ink-3); font-size: 0.76rem; padding: 4px 6px; border-bottom: 1px solid var(--grid); }
  td { padding: 6px; border-bottom: 1px solid var(--grid); vertical-align: top; }
  td.num { font-variant-numeric: tabular-nums; white-space: nowrap; }
  .del { background: none; border: 0; cursor: pointer; color: var(--ink-3); font-size: 1.1rem; line-height: 1; padding: 2px 6px; border-radius: 6px; }
  .del:hover { color: var(--ink-1); background: rgba(0, 0, 0, 0.06); }
  @media (max-width: 560px) {
    th:nth-child(3), td:nth-child(3), th:nth-child(4), td:nth-child(4) { display: none; }
    td.num { white-space: normal; }
    table { font-size: 0.8rem; }
  }
</style>
