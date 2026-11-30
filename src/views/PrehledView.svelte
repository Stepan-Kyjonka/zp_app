<script lang="ts">
  /**
   * Týdenní přehled: hodiny po dnech a druzích práce, nejlepší den, přírůstek stran
   * po kapitolách, AI souhrn a nové stromy. Listuje se po týdnech (po–ne).
   */
  import { liveQuery, type Observable } from 'dexie';
  import { db } from '../lib/db';
  import { aiState } from '../lib/ai/config.svelte';
  import { compare as natureCompare, estimateLog, subscriptionFor, sumEstimates } from '../lib/ai/estimate';
  import { minutesText, num, qty, span } from '../lib/ai/format';
  import { aiLogs } from '../lib/ai/store';
  import { SIZE_LABEL } from '../lib/forest/plant';
  import { rhythm } from '../lib/missions/logic';
  import { overview } from '../lib/overview.svelte';
  import { DEFAULT_CHARS_PER_PAGE } from '../lib/pages';
  import { clock } from '../lib/settings.svelte';
  import { calibration, chapterTargets } from '../lib/thesis';
  import { fmt, plural } from '../lib/time';
  import { WORK_KINDS, type Snapshot, type WorkKind } from '../lib/types';
  import ForecastCard from '../lib/ui/ForecastCard.svelte';
  import BadgeCard from '../lib/badges/BadgeCard.svelte';
  import { addWeeks, axisMaxHours, hoursText, weeksTrend, weekStartOf, weekSummary, type DayRow } from '../lib/weekly';

  let offset = $state(0);
  const thisWeek = $derived(weekStartOf(clock.now));
  const start = $derived(addWeeks(thisWeek, offset));
  const end = $derived(addWeeks(start, 1));

  // Verze dokumentu pro zvolený týden: poslední před pondělím + všechny v týdnu
  let snaps = $state<Snapshot[]>([]);
  $effect(() => {
    const from = start.getTime();
    const to = end.getTime();
    const q: Observable<Snapshot[]> = liveQuery(async () => {
      const inWeek = await db.snapshots.where('takenAt').between(from, to, true, false).toArray();
      const before = await db.snapshots.where('takenAt').below(from).last();
      return before ? [before, ...inWeek] : inWeek;
    });
    const sub = q.subscribe((v) => (snaps = v ?? []));
    return () => sub.unsubscribe();
  });

  const cal = $derived($calibration ?? { charsPerPage: DEFAULT_CHARS_PER_PAGE });
  const targets = $derived($chapterTargets ?? []);
  const w = $derived(weekSummary({ start, sessions: overview.sessions, snapshots: snaps, xp: overview.xpEvents, targets, cal }));
  const prev = $derived(weekSummary({ start: addWeeks(start, -1), sessions: overview.sessions, snapshots: [], xp: [], targets, cal }));
  const isCurrent = $derived(offset === 0);
  // Nejstarší týden s daty (dál zpět listovat nemá smysl)
  const firstWeek = $derived.by(() => {
    const t = Math.min(...overview.sessions.map((s) => s.startedAt), ...overview.xpEvents.map((e) => e.at), clock.now.getTime());
    return weekStartOf(new Date(t));
  });
  const canBack = $derived(start.getTime() > firstWeek.getTime());

  const dShort = new Intl.DateTimeFormat('cs-CZ', { day: 'numeric', month: 'numeric' });
  const dLong = new Intl.DateTimeFormat('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric' });
  const dWeek = new Intl.DateTimeFormat('cs-CZ', { weekday: 'short' });
  const dWeekLong = new Intl.DateTimeFormat('cs-CZ', { weekday: 'long', day: 'numeric', month: 'numeric' });
  const rangeText = $derived(`${dShort.format(start)} – ${dLong.format(addWeeks(start, 1).getTime() - 86_400_000)}`);

  // ===== Graf: sloupce po dnech, segmenty po druzích práce =====
  const axis = $derived(axisMaxHours(Math.max(...w.days.map((d) => d.minutes))));
  const ticks = $derived(Array.from({ length: axis.max / axis.step + 1 }, (_, i) => i * axis.step));
  const usedKinds = $derived(WORK_KINDS.filter((k) => w.kinds.find((x) => x.kind === k.id)!.minutes > 0));
  const segs = (d: DayRow) => WORK_KINDS.filter((k) => d.byKind[k.id] > 0).map((k) => ({ ...k, minutes: d.byKind[k.id] }));
  const todayKey = $derived(isCurrent ? w.days.find((d) => d.date.toDateString() === clock.now.toDateString())?.key : undefined);
  const dayLabel = (d: DayRow) =>
    `${dWeekLong.format(d.date)}: ${d.minutes ? hoursText(d.minutes) : 'bez práce'}` +
    (d.minutes ? ` (${segs(d).map((s) => `${s.label.toLowerCase()} ${hoursText(s.minutes)}`).join(', ')})` : '');
  let hover = $state<number | null>(null);
  const hovered = $derived(hover === null ? undefined : w.days[hover]);

  const kindLabel = (k: WorkKind) => WORK_KINDS.find((x) => x.id === k)!.label;
  const pct = (m: number) => (w.minutes ? Math.round((m / w.minutes) * 100) : 0);
  const delta = $derived(w.minutes - prev.minutes);
  const signed = (n: number, digits = 1) => {
    const r = Math.round(Math.abs(n) * 10 ** digits) / 10 ** digits;
    return r === 0 ? '0' : (n > 0 ? '+' : '−') + fmt.format(r);
  };

  // ===== Trend: posledních 12 týdnů (končí tímto týdnem), klik = přepnout týden =====
  const TREND_WEEKS = 12;
  const trend = $derived(weeksTrend(overview.sessions, thisWeek, TREND_WEEKS));
  const tAxis = $derived(axisMaxHours(Math.max(...trend.map((t) => t.minutes))));
  const tTicks = $derived(Array.from({ length: tAxis.max / tAxis.step + 1 }, (_, i) => i * tAxis.step));
  const worked = $derived(trend.filter((t) => t.minutes > 0));
  const avgMin = $derived(worked.length ? worked.reduce((a, t) => a + t.minutes, 0) / worked.length : 0);
  let tHover = $state<number | null>(null);
  const tHovered = $derived(tHover === null ? undefined : trend[tHover]);
  const weekRange = (d: Date) => `${dShort.format(d)}–${dShort.format(addWeeks(d, 1).getTime() - 86_400_000)}`;
  const trendLabel = (t: (typeof trend)[number]) =>
    `Týden ${weekRange(t.start)}: ${t.minutes ? hoursText(t.minutes) : 'bez práce'}, ${t.workDays} ${plural(t.workDays, 'pracovní den', 'pracovní dny', 'pracovních dní')}`;
  const pickWeek = (i: number) => (offset = i - (TREND_WEEKS - 1));

  // ===== AI za týden =====
  const weekLogs = $derived(($aiLogs ?? []).filter((l) => l.at >= start.getTime() && l.at < end.getTime()));
  const grid = $derived(aiState.overrides.grid ?? 'provider');
  const ai = $derived(sumEstimates(weekLogs.map((l) => estimateLog(l, aiState.cfg, grid, aiState.overrides.customGPerKwh))));
  const aiCmp = $derived(natureCompare(ai.wh.mid, ai.gCo2.mid, ai.mlWater.mid, aiState.cfg));
  const subCzk = $derived(subscriptionFor(7, ['claude', 'gemini'], aiState.cfg));
  const l3 = $derived(weekLogs.filter((l) => l.level === 3).length);

  // ===== Les =====
  const treeCount = $derived(Object.values(w.trees).reduce((a, b) => a + b, 0));
  const treeParts = $derived(
    ([3, 2, 1, 0] as const).filter((s) => w.trees[s] > 0).map((s) => `${w.trees[s]}× ${SIZE_LABEL[s]}`),
  );
  const rh = $derived(rhythm(overview.missions, clock.now));
  const chapters = $derived(w.doc?.chapters ?? []);
  const maxDelta = $derived(Math.max(0.5, ...chapters.map((c) => Math.abs(c.delta))));
</script>

<div class="grid">
  <article class="glass c-head" aria-labelledby="h-title">
    <div class="top">
      <div>
        <h1 id="h-title">Přehled</h1>
        <p class="small muted">Týden {rangeText}{isCurrent ? ' · tento týden' : ''}</p>
      </div>
      <div class="nav" role="group" aria-label="Výběr týdne">
        <button class="btn ghost sm" onclick={() => offset--} disabled={!canBack} aria-label="Předchozí týden">‹</button>
        <button class="btn ghost sm" onclick={() => (offset = 0)} disabled={isCurrent}>Tento týden</button>
        <button class="btn ghost sm" onclick={() => offset++} disabled={isCurrent} aria-label="Další týden">›</button>
      </div>
    </div>
    <div class="tiles">
      <div>
        <div class="label">Odpracováno</div>
        <div class="v">{hoursText(w.minutes)}</div>
        <div class="d">{prev.minutes || w.minutes ? `${delta >= 0 ? '+' : '−'}${hoursText(Math.abs(delta))} proti minulému týdnu` : 'zatím bez sezení'}</div>
      </div>
      <div>
        <div class="label">Pracovní dny</div>
        <div class="v">{w.workDays} z 7</div>
        <div class="d">{w.sessions} {plural(w.sessions, 'sezení', 'sezení', 'sezení')} · {w.blocks} {plural(w.blocks, 'blok', 'bloky', 'bloků')}</div>
      </div>
      <div>
        <div class="label">Strany těla</div>
        <div class="v">{w.doc ? signed(w.doc.pagesDelta) : '–'}</div>
        <div class="d">{w.doc ? `${signed(w.doc.wordsDelta, 0)} slov · ${w.doc.revised} ${plural(w.doc.revised, 'upravený odstavec', 'upravené odstavce', 'upravených odstavců')}` : 'žádná uložená verze'}</div>
      </div>
      <div>
        <div class="label">XP</div>
        <div class="v">{fmt.format(w.xp)}</div>
        <div class="d">rytmus harmonogramu: {rh.text}</div>
      </div>
    </div>
  </article>

  <article class="glass c-chart" aria-labelledby="c-title">
    <div class="label" id="c-title">Hodiny po dnech</div>
    {#if usedKinds.length > 1}
      <ul class="legend small" aria-label="Druhy práce">
        {#each usedKinds as k (k.id)}<li><i style:background={k.color}></i>{k.label}</li>{/each}
      </ul>
    {/if}
    <div class="chart" role="group" aria-label="Odpracované hodiny po dnech týdne">
      <div class="yaxis" aria-hidden="true">
        {#each ticks as t (t)}<span style:bottom="{(t / axis.max) * 100}%">{t} h</span>{/each}
      </div>
      <div class="plot">
        {#each ticks as t (t)}<div class="gl" style:bottom="{(t / axis.max) * 100}%" aria-hidden="true"></div>{/each}
        {#each w.days as d, i (d.key)}
          <button
            class="col"
            class:today={d.key === todayKey}
            aria-label={dayLabel(d)}
            onpointerenter={() => (hover = i)}
            onpointerleave={() => (hover = null)}
            onfocus={() => (hover = i)}
            onblur={() => (hover = null)}
          >
            <span class="stack" style:height="{(d.minutes / 60 / axis.max) * 100}%">
              {#each segs(d) as s, j (s.id)}
                <i style:background={s.color} style:flex-grow={s.minutes} class:cap={j === segs(d).length - 1}></i>
              {/each}
              {#if w.bestDay?.key === d.key}<b class="val">{minutesText(d.minutes)}</b>{/if}
            </span>
            <span class="x">{dWeek.format(d.date)}<span class="dn">{` ${d.date.getDate()}.`}</span></span>
          </button>
        {/each}
        {#if hovered}
          <div class="tip glass" role="status" style:left="{((hover! + 0.5) / 7) * 100}%">
            <b>{hovered.minutes ? hoursText(hovered.minutes) : 'Bez práce'}</b>
            <span class="muted">{dWeekLong.format(hovered.date)}</span>
            {#each segs(hovered) as s (s.id)}
              <span class="trow"><i style:background={s.color}></i><b>{hoursText(s.minutes)}</b> {s.label.toLowerCase()}</span>
            {/each}
          </div>
        {/if}
      </div>
    </div>
    {#if w.bestDay}
      <p class="small">Nejlepší den: <b>{dWeekLong.format(w.bestDay.date)}</b>, {hoursText(w.bestDay.minutes)}.</p>
    {:else}
      <p class="small muted">V tomhle týdnu zatím žádné sezení. Spusť časovač v Sezení nebo doplň čas ručně.</p>
    {/if}
    <details class="table">
      <summary class="small">Tabulka</summary>
      <table class="small">
        <thead><tr><th scope="col">Den</th>{#each WORK_KINDS as k (k.id)}<th scope="col">{k.label}</th>{/each}<th scope="col">Celkem</th></tr></thead>
        <tbody>
          {#each w.days as d (d.key)}
            <tr>
              <th scope="row">{dWeek.format(d.date)} {dShort.format(d.date)}</th>
              {#each WORK_KINDS as k (k.id)}<td>{d.byKind[k.id] ? hoursText(d.byKind[k.id]) : '–'}</td>{/each}
              <td><b>{d.minutes ? hoursText(d.minutes) : '–'}</b></td>
            </tr>
          {/each}
        </tbody>
      </table>
    </details>
  </article>

  <article class="glass c-kinds" aria-labelledby="k-title">
    <div class="label" id="k-title">Druhy práce</div>
    {#if w.minutes}
      <div class="seg-bar" role="img" aria-label={w.kinds.filter((k) => k.minutes).map((k) => `${kindLabel(k.kind)} ${pct(k.minutes)} %`).join(', ')}>
        {#each w.kinds.filter((k) => k.minutes) as k (k.kind)}
          <i style:background={WORK_KINDS.find((x) => x.id === k.kind)!.color} style:flex-grow={k.minutes}></i>
        {/each}
      </div>
      <ul class="rows small">
        {#each w.kinds as k (k.kind)}
          <li class:zero={!k.minutes}>
            <span><i style:background={WORK_KINDS.find((x) => x.id === k.kind)!.color}></i>{kindLabel(k.kind)}</span>
            <b>{k.minutes ? hoursText(k.minutes) : '–'}</b>
            <span class="muted">{k.minutes ? `${pct(k.minutes)} %` : ''}</span>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="small muted">Rozpis se ukáže po prvním sezení v týdnu.</p>
    {/if}
  </article>

  <article class="glass c-trend" aria-labelledby="t-title">
    <div class="label" id="t-title">Hodiny po týdnech · posledních {TREND_WEEKS} týdnů</div>
    <div class="chart tchart" role="group" aria-label="Odpracované hodiny po týdnech, kliknutím zobrazíš týden">
      <div class="yaxis" aria-hidden="true">
        {#each tTicks as t (t)}<span style:bottom="{(t / tAxis.max) * 100}%">{t} h</span>{/each}
      </div>
      <div class="plot" style:grid-template-columns="repeat({TREND_WEEKS}, 1fr)">
        {#each tTicks as t (t)}<div class="gl" style:bottom="{(t / tAxis.max) * 100}%" aria-hidden="true"></div>{/each}
        {#if avgMin}
          <div class="avg" style:bottom="{(avgMin / 60 / tAxis.max) * 100}%" aria-hidden="true"><span>průměr {hoursText(avgMin)}</span></div>
        {/if}
        {#each trend as t, i (t.start.getTime())}
          <button
            class="col"
            class:sel={t.start.getTime() === start.getTime()}
            aria-label={trendLabel(t)}
            aria-pressed={t.start.getTime() === start.getTime()}
            onclick={() => pickWeek(i)}
            onpointerenter={() => (tHover = i)}
            onpointerleave={() => (tHover = null)}
            onfocus={() => (tHover = i)}
            onblur={() => (tHover = null)}
          >
            <span class="stack" style:height="{(t.minutes / 60 / tAxis.max) * 100}%">{#if t.minutes}<i class="cap"></i>{/if}</span>
            <span class="x">{i % 2 === (TREND_WEEKS - 1) % 2 ? dShort.format(t.start) : ''}</span>
          </button>
        {/each}
        {#if tHovered}
          <div class="tip glass" role="status" style:left="{((tHover! + 0.5) / TREND_WEEKS) * 100}%">
            <b>{tHovered.minutes ? hoursText(tHovered.minutes) : 'Bez práce'}</b>
            <span class="muted">týden {weekRange(tHovered.start)}</span>
            <span class="trow">{tHovered.workDays} {plural(tHovered.workDays, 'pracovní den', 'pracovní dny', 'pracovních dní')}</span>
          </div>
        {/if}
      </div>
    </div>
    <p class="small muted">Klikni na sloupec a přehled se přepne na ten týden. Vynechaný týden je jen mezera, nic se nebere.</p>
    <details class="table">
      <summary class="small">Tabulka</summary>
      <table class="small">
        <thead><tr><th scope="col">Týden</th><th scope="col">Hodiny</th><th scope="col">Pracovní dny</th></tr></thead>
        <tbody>
          {#each trend as t (t.start.getTime())}
            <tr><th scope="row">{weekRange(t.start)}</th><td>{t.minutes ? hoursText(t.minutes) : '–'}</td><td>{t.workDays}</td></tr>
          {/each}
        </tbody>
      </table>
    </details>
  </article>

  <article class="glass c-chapters" aria-labelledby="ch-title">
    <div class="label" id="ch-title">Kapitoly za týden</div>
    {#if chapters.length}
      <ul class="chs small">
        {#each chapters as c (c.key)}
          <li>
            <span>{c.name}</span>
            <span class="dbar" aria-hidden="true">
              <i class:neg={c.delta < 0} style:width="{(Math.abs(c.delta) / maxDelta) * 50}%"></i>
            </span>
            <b>{signed(c.delta)} str.</b>
            <span class="muted">{fmt.format(Math.round(c.after * 10) / 10)} celkem</span>
          </li>
        {/each}
      </ul>
      <p class="small muted">Počítá se od poslední verze před pondělím. Krácení kapitoly je taky práce, jen se ukáže jako minus.</p>
    {:else}
      <p class="small muted">V tomhle týdnu se dokument neuložil. Přírůstek po kapitolách se ukáže, až appka načte novou verzi z Wordu.</p>
    {/if}
  </article>

  <article class="glass c-ai" aria-labelledby="ai-title">
    <div class="label" id="ai-title">AI za týden</div>
    {#if weekLogs.length}
      <p class="small">{weekLogs.length} {plural(weekLogs.length, 'záznam', 'záznamy', 'záznamů')}{l3 ? `, z toho ${l3}× úroveň 3` : ', žádný na úrovni 3'}.</p>
      <ul class="facts small">
        <li><span>Tokeny</span><b>{qty(ai.tokens.mid, 'tok')}</b><span class="muted">{span(ai.tokens, 'tok')}</span></li>
        <li><span>Přes API</span><b>{num(ai.czk.mid)} Kč</b><span class="muted">předplatné za týden {num(subCzk)} Kč</span></li>
        <li><span>Energie</span><b>{qty(ai.wh.mid, 'Wh')}</b><span class="muted">{span(ai.wh, 'Wh')}</span></li>
        <li><span>CO₂e</span><b>{qty(ai.gCo2.mid, 'g')}</b><span class="muted">{span(ai.gCo2, 'g')}</span></li>
        <li><span>Voda</span><b>{qty(ai.mlWater.mid, 'ml')}</b><span class="muted">{span(ai.mlWater, 'ml')}</span></li>
      </ul>
      <p class="small muted">Vzrostlý strom by tenhle CO₂ pohlcoval asi {minutesText(aiCmp.treeMinutes)}. Odhad, podrobnosti a zdroje jsou v části <a href="#/ai">AI</a>.</p>
    {:else}
      <p class="small muted">Žádný záznam AI v tomhle týdnu. Zapisuje se jedním klepnutím na konci sezení.</p>
    {/if}
  </article>

  <article class="glass c-forest" aria-labelledby="fo-title">
    <div class="label" id="fo-title">V lese přibylo</div>
    {#if treeCount}
      <p class="big pixel">{treeCount} {plural(treeCount, 'strom', 'stromy', 'stromů')}</p>
      <p class="small muted">{treeParts.join(' · ')}</p>
      <p class="small">Týden s prací přidal světovému stromu letokruh. Celkem {overview.roots.rings} {plural(overview.roots.rings, 'letokruh', 'letokruhy', 'letokruhů')}.</p>
    {:else}
      <p class="small muted">Tenhle týden žádný nový strom. Vynechaný týden nic nebere, letokruh se jen nepřidá.</p>
    {/if}
  </article>

  <article class="glass c-forecast" aria-labelledby="f-title">
    <ForecastCard />
  </article>

  <article class="glass c-badges" aria-labelledby="b-title">
    <BadgeCard />
  </article>
</div>

<style>
  .grid { display: grid; gap: 14px; grid-template-columns: repeat(12, 1fr); }
  .grid > article { grid-column: span 12; min-width: 0; }
  .c-chart { grid-column: span 8 !important; }
  .c-kinds { grid-column: span 4 !important; }
  .c-chapters, .c-ai { grid-column: span 6 !important; }
  .tchart { height: 170px; }
  .tchart .stack { width: min(22px, 64%); }
  .tchart .stack i { flex-grow: 1; background: var(--moss-500); }
  .tchart .col.sel .stack i { background: var(--ink-1); }
  .tchart .col { cursor: pointer; }
  .avg { position: absolute; left: 0; right: 0; border-top: 1px dashed var(--ink-3); pointer-events: none; }
  .avg span { position: absolute; right: 0; bottom: 2px; font-size: 0.68rem; color: var(--ink-3); }
  .c-forest, .c-forecast { grid-column: span 6 !important; }
  @media (max-width: 900px) {
    .c-chart, .c-kinds, .c-chapters, .c-ai, .c-forest, .c-forecast { grid-column: span 12 !important; }
  }
  h1 { margin: 0; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
  .top p { margin: 2px 0 0; }
  .nav { display: flex; gap: 6px; }
  .sm { padding: 6px 12px; font-size: 0.85rem; }
  .tiles { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-top: 14px; }
  @media (max-width: 640px) { .tiles { grid-template-columns: repeat(2, 1fr); } }
  .tiles .v { font-size: 1.4rem; font-weight: 600; }
  .tiles .d { font-size: 0.74rem; color: var(--ink-3); }

  .legend { list-style: none; display: flex; flex-wrap: wrap; gap: 4px 14px; padding: 0; margin: 8px 0 0; color: var(--ink-2); }
  .legend li { display: flex; align-items: center; gap: 6px; }
  .legend i, .rows i, .trow i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; }
  .trow i { width: 12px; height: 2px; border-radius: 1px; }

  .chart { display: grid; grid-template-columns: 34px 1fr; height: 220px; margin-top: 12px; padding-bottom: 22px; }
  .yaxis { position: relative; }
  .yaxis span {
    position: absolute;
    right: 6px;
    transform: translateY(50%);
    font-size: 0.7rem;
    color: var(--ink-3);
    font-variant-numeric: tabular-nums;
  }
  .plot { position: relative; display: grid; grid-template-columns: repeat(7, 1fr); }
  .gl { position: absolute; left: 0; right: 0; height: 1px; background: var(--grid); }
  .col {
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    align-items: center;
    background: none;
    border: 0;
    padding: 0;
    cursor: default;
    font: inherit;
    color: inherit;
    border-radius: 8px;
  }
  .col:hover .stack, .col:focus-visible .stack { filter: brightness(1.12); }
  .stack {
    position: relative;
    width: min(24px, 60%);
    display: flex;
    flex-direction: column-reverse;
    gap: 2px;
    min-height: 0;
  }
  .stack i { display: block; flex-basis: 0; min-height: 2px; }
  .stack i.cap { border-radius: 4px 4px 0 0; }
  .val {
    position: absolute;
    bottom: calc(100% + 4px);
    left: 50%;
    transform: translateX(-50%);
    white-space: nowrap;
    font-size: 0.72rem;
    font-weight: 600;
    color: var(--ink-1);
  }
  .x {
    position: absolute;
    top: 100%;
    margin-top: 4px;
    font-size: 0.72rem;
    color: var(--ink-3);
    white-space: nowrap;
  }
  .col.today .x { color: var(--ink-1); font-weight: 600; }
  @media (max-width: 480px) { .dn { display: none; } }
  .tip {
    position: absolute;
    top: 0;
    transform: translateX(-50%);
    z-index: 3;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 10px;
    border-radius: 12px;
    font-size: 0.78rem;
    pointer-events: none;
    white-space: nowrap;
  }
  .trow { display: flex; align-items: center; gap: 6px; color: var(--ink-2); }
  .trow b { color: var(--ink-1); }

  .table { margin-top: 6px; }
  .table summary { cursor: pointer; color: var(--ink-2); }
  .table table { width: 100%; border-collapse: collapse; margin-top: 6px; font-variant-numeric: tabular-nums; }
  .table th, .table td { text-align: right; padding: 3px 6px; border-bottom: 1px solid var(--grid); font-weight: 400; }
  .table th:first-child { text-align: left; }
  .table thead th { color: var(--ink-3); font-weight: 500; }
  @media (max-width: 640px) { .table { overflow-x: auto; } }

  .seg-bar { display: flex; gap: 2px; height: 8px; margin: 12px 0 10px; }
  .seg-bar i { display: block; flex-basis: 0; border-radius: 999px; }
  .rows { list-style: none; padding: 0; margin: 0; display: grid; gap: 6px; }
  .rows li { display: grid; grid-template-columns: 1fr auto 44px; gap: 10px; align-items: center; }
  .rows li span:first-child { display: flex; align-items: center; gap: 8px; }
  .rows li.zero { color: var(--ink-3); }
  .rows b, .chs b { font-variant-numeric: tabular-nums; text-align: right; }
  .rows .muted { text-align: right; font-variant-numeric: tabular-nums; }

  .chs { list-style: none; padding: 0; margin: 10px 0 0; display: grid; gap: 6px; }
  .chs li { display: grid; grid-template-columns: 62px 1fr 80px 82px; gap: 10px; align-items: center; }
  .chs .muted { text-align: right; font-variant-numeric: tabular-nums; }
  .dbar { position: relative; height: 8px; }
  .dbar::before { content: ''; position: absolute; left: 50%; top: -3px; bottom: -3px; width: 1px; background: var(--ink-3); }
  .dbar i { position: absolute; top: 0; bottom: 0; left: 50%; background: var(--cat-psani); border-radius: 0 4px 4px 0; }
  .dbar i.neg { left: auto; right: 50%; background: var(--ink-3); border-radius: 4px 0 0 4px; }

  .facts { list-style: none; padding: 0; margin: 8px 0; display: grid; gap: 5px; }
  .facts li { display: grid; grid-template-columns: 80px auto 1fr; gap: 10px; align-items: baseline; }
  .facts .muted { text-align: right; }
  .big { font-size: 1.6rem; margin: 8px 0 2px; }
  article p { margin: 8px 0; }
</style>
