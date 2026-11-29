<script lang="ts">
  /** Domovská obrazovka: progress, háje kapitol, stav dokumentu a kalibrace. */
  import { cappedPages, groveRows } from '../lib/groves';
  import { DEFAULT_CHARS_PER_PAGE, normPages } from '../lib/pages';
  import { bodyPages, calibration, chapterTargets, DEFAULT_SCOPE, latestSnapshot, recentSnapshots, scope } from '../lib/thesis';
  import { fmt, plural } from '../lib/time';
  import Calibration from '../lib/ui/Calibration.svelte';
  import WatchPanel from '../lib/ui/WatchPanel.svelte';
  import { progressSince, startOfDay } from '../lib/diff';
  import { clock } from '../lib/settings.svelte';
  import NextMissions from '../lib/missions/NextMissions.svelte';
  import { overview } from '../lib/overview.svelte';
  import { setChapterDone } from '../lib/xp';
  import ForecastCard from '../lib/ui/ForecastCard.svelte';
  import LevelCard from '../lib/ui/LevelCard.svelte';
  import Ratatoskr from '../lib/forest/Ratatoskr.svelte';
  import { durationText } from '../lib/session/timer';

  const snap = $derived($latestSnapshot);
  const cal = $derived($calibration ?? { charsPerPage: DEFAULT_CHARS_PER_PAGE });
  const sc = $derived($scope ?? DEFAULT_SCOPE);
  const rows = $derived(groveRows(snap, $chapterTargets ?? [], cal));
  const pages = $derived(snap ? bodyPages(snap.stats, cal) : 0);
  // Rozsah k cíli; přerostlá kapitola se počítá jen do horní hranice plánu
  const pct = $derived(Math.min(100, Math.round((cappedPages(rows) / sc.target) * 100)));
  const op = $derived(overview.progress);
  const total = $derived(Math.round(op.total * 100));
  const scaleMax = $derived(Math.max(22, ...rows.map((r) => Math.max(r.pages, r.max))));
  const overRows = $derived(rows.filter((r) => r.over));
  const loadedAt = $derived(snap ? new Date(snap.takenAt).toLocaleString('cs-CZ') : '');
  const today = $derived(progressSince($recentSnapshots ?? [], startOfDay(clock.now), cal));
  const signed = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + fmt.format(Math.abs(n));
</script>

<Ratatoskr />

{#if !snap}
  <div class="grid">
    <article class="glass c-welcome" aria-labelledby="w-title">
      <div class="label" id="w-title">Vítej v lese</div>
      <p>
        Každé sezení zasadí strom, každá kapitola je háj a uprostřed roste Yggdrasil. Připoj svou diplomku a les začne
        růst podle skutečného textu.
      </p>
      <WatchPanel />
      <p class="small muted">Z dokumentu se ukládají jen čísla, nadpisy a otisky odstavců. Text práce zůstává jen ve Wordu.</p>
      <p class="small muted">Nebo soubor přetáhni kamkoli do okna.</p>
    </article>
    <article class="glass c-next" aria-labelledby="n-title">
      <NextMissions />
    </article>
    <article class="glass c-level" aria-labelledby="l-title">
      <LevelCard />
    </article>
  </div>
{:else}
  <div class="grid">
    <article class="glass c-progress" aria-labelledby="p-title">
      <div class="label" id="p-title">Cesta k odevzdání</div>
      <div class="hero">{total} %</div>
      <div class="meter" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow={total} aria-label="Celkem {total} procent cesty k odevzdání">
        <i style:width="{total}%"></i>
      </div>
      <ul class="parts small">
        <li><span>Rozsah těla <span class="muted">· 60 %</span></span><span class="pm" aria-hidden="true"><i style:width="{pct}%"></i></span><b>{fmt.format(Math.round(op.pages.value * 10) / 10)} / {sc.target} str.</b></li>
        <li><span>Hotové kapitoly <span class="muted">· 25 %</span></span><span class="pm" aria-hidden="true"><i style:width="{op.chapters.share * 100}%"></i></span><b>{op.chapters.done} z {op.chapters.count}</b></li>
        <li><span>Milníky <span class="muted">· 15 %</span></span><span class="pm" aria-hidden="true"><i style:width="{op.milestones.share * 100}%"></i></span><b>{op.milestones.done} z {op.milestones.count}</b></li>
      </ul>
      <div class="tiles">
        <div><div class="label">Strany šablony</div><div class="v">{fmt.format(pages)} / {sc.target}</div><div class="d">rozmezí {sc.min}–{sc.max}{cal.calibratedAt ? '' : ' · odhad'}</div></div>
        <div><div class="label">Normostrany</div><div class="v">{fmt.format(normPages(snap.stats.body.chars))}</div><div class="d">1 800 znaků</div></div>
        <div><div class="label">Slova</div><div class="v">{fmt.format(snap.stats.body.words)}</div><div class="d">bez tabulek</div></div>
        <div><div class="label">Citace v textu</div><div class="v">{fmt.format(snap.stats.body.citations)}</div><div class="d">{snap.stats.references} v literatuře</div></div>
      </div>
      <div class="today" aria-label="Dnešní změny v dokumentu">
        <span class="label">Dnes v dokumentu</span>
        <span><b>{signed(today.pagesDelta)}</b> {plural(Math.abs(today.pagesDelta), 'strana', 'strany', 'stran')}</span>
        <span><b>{signed(today.wordsDelta)}</b> slov</span>
        <span><b>{today.revised}</b> {plural(today.revised, 'upravený odstavec', 'upravené odstavce', 'upravených odstavců')}</span>
      </div>
    </article>

    <article class="glass c-groves" aria-labelledby="g-title">
      <div class="label" id="g-title">Háje = kapitoly (strany šablony vs. plán)</div>
      {#each rows as r (r.key)}
        <div class="grove" class:done={r.done}>
          <button
            class="gcheck"
            aria-pressed={r.done}
            aria-label={r.done ? `${r.name} je hotová, klikni pro vrácení` : `Označit ${r.name} jako hotovou (+300 XP)`}
            title={r.done ? 'Hotová · klikni pro vrácení' : 'Označit jako hotovou (+300 XP)'}
            onclick={() => setChapterDone(r.key, !r.done)}>{r.done ? '✓' : ''}</button>
          <span title={r.title}>{r.name}</span>
          <span class="bar" role="meter" aria-label="{r.name}: {fmt.format(r.pages)} stran z plánu {r.min}–{r.max}" aria-valuemin="0" aria-valuemax={r.max} aria-valuenow={Math.round(r.pages * 10) / 10}>
            <i style:width="{Math.min(100, (r.pages / scaleMax) * 100)}%"></i>
            {#if r.max > 0}<span class="zone" style:left="{(r.min / scaleMax) * 100}%" style:width="{Math.max(0.8, ((r.max - r.min) / scaleMax) * 100)}%"></span>{/if}
          </span>
          <span class="num">{fmt.format(r.pages)} / {r.min}–{r.max}{r.over ? ' ▲' : ''}</span>
        </div>
      {/each}
      {#if overRows.length}
        <p class="note">
          <b>Ratatoskr:</b>
          {#each overRows as r, i (r.key)}{i ? ', ' : ''}{r.name} má asi {Math.round(r.pages)} {plural(Math.round(r.pages), 'stranu', 'strany', 'stran')} (plán {r.min}–{r.max}){/each}.
          Do rozsahu se počítá jen do horní hranice. Nic se neděje, jen ať o tom víš, až budeš krátit.
        </p>
      {/if}
    </article>

    <article class="glass c-forecast" aria-labelledby="f-title">
      <ForecastCard />
    </article>

    <article class="glass c-next" aria-labelledby="n-title">
      <NextMissions />
    </article>

    <article class="glass c-level" aria-labelledby="l-title">
      <LevelCard />
    </article>

    <article class="glass c-doc" aria-labelledby="d-title">
      <div class="label" id="d-title">Dokument</div>
      <p class="file"><b>{snap.fileName}</b><br /><span class="small muted">načteno {loadedAt}</span></p>
      <ul class="small facts">
        <li>
          {snap.stats.body.figures} {plural(snap.stats.body.figures, 'obrázek', 'obrázky', 'obrázků')},
          {snap.stats.body.tables} {plural(snap.stats.body.tables, 'tabulka', 'tabulky', 'tabulek')},
          {snap.stats.body.footnotes} {plural(snap.stats.body.footnotes, 'poznámka', 'poznámky', 'poznámek')} pod čarou
        </li>
        <li>{snap.stats.appendices} {plural(snap.stats.appendices, 'příloha', 'přílohy', 'příloh')} (do rozsahu se nepočítají)</li>
        {#if snap.stats.wordApp.pages}<li>Word udává {snap.stats.wordApp.pages} stran celého dokumentu</li>{/if}
        {#if snap.stats.wordApp.editMinutes}
          <li title="Word počítá čas s otevřeným a upravovaným dokumentem, Yggdrasil čas soustředění (včetně rešerší mimo Word).">
            Doba úprav ve Wordu {durationText(snap.stats.wordApp.editMinutes)} · v Yggdrasilu {durationText(overview.roots.minutes)}
          </li>
        {/if}
      </ul>
      {#each snap.stats.warnings as w}<p class="small warn" role="status">⚠ {w}</p>{/each}
      <WatchPanel />
    </article>

    <article class="glass c-cal" aria-labelledby="c-title">
      <div class="label" id="c-title">Kalibrace stran</div>
      <Calibration body={snap.stats.body} current={cal} />
    </article>
  </div>
{/if}

<style>
  .grid {
    display: grid;
    gap: 14px;
    grid-template-columns: repeat(12, 1fr);
  }
  .grid > article {
    grid-column: span 12;
  }
  .c-progress { grid-column: span 5 !important; }
  .c-groves { grid-column: span 7 !important; }
  .grid > article { min-width: 0; }
  .c-forecast, .c-next, .c-level { grid-column: span 4 !important; }
  .c-doc, .c-cal { grid-column: span 6 !important; }
  .c-welcome { grid-column: span 6 !important; }
  .c-welcome ~ .c-next, .c-welcome ~ .c-level { grid-column: span 3 !important; }
  @media (max-width: 900px) {
    .c-progress, .c-groves, .c-doc, .c-cal, .c-welcome { grid-column: span 12 !important; }
    .c-forecast, .c-next, .c-level, .c-welcome ~ .c-next, .c-welcome ~ .c-level { grid-column: span 6 !important; }
  }
  @media (max-width: 640px) {
    .c-forecast, .c-next, .c-level, .c-welcome ~ .c-next, .c-welcome ~ .c-level { grid-column: span 12 !important; }
  }
  .parts { list-style: none; padding: 0; margin: 10px 0 0; display: grid; gap: 5px; }
  .parts li { display: grid; grid-template-columns: 1fr 70px auto; gap: 10px; align-items: center; }
  .parts b { font-variant-numeric: tabular-nums; text-align: right; min-width: 88px; }
  .pm { height: 5px; border-radius: 999px; background: var(--track); overflow: hidden; }
  .pm i { display: block; height: 100%; background: var(--cat-psani); border-radius: 999px; }
  .gcheck {
    width: 20px;
    height: 20px;
    border-radius: 6px;
    border: 2px solid var(--ink-3);
    background: transparent;
    cursor: pointer;
    padding: 0;
    font-size: 0.72rem;
    font-weight: 700;
    line-height: 1;
    display: grid;
    place-items: center;
  }
  .gcheck[aria-pressed='true'] { background: var(--moss-500); border-color: var(--moss-500); color: #fff; }
  .gcheck:hover { border-color: var(--moss-500); }
  .hero {
    font-size: 3.4rem;
    font-weight: 600;
    letter-spacing: -0.02em;
    line-height: 1;
    margin: 6px 0 10px;
  }
  .tiles {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 12px;
    margin-top: 14px;
  }
  .tiles .v { font-size: 1.3rem; font-weight: 600; }
  .tiles .d { font-size: 0.74rem; color: var(--ink-3); }
  .grove {
    display: grid;
    grid-template-columns: 20px 62px 1fr 110px;
    gap: 10px;
    align-items: center;
    padding: 6px 0;
    font-size: 0.86rem;
  }
  .bar {
    position: relative;
    height: 8px;
    border-radius: 999px;
    background: var(--track);
  }
  .bar i {
    position: absolute;
    inset: 0 auto 0 0;
    border-radius: 999px;
    background: var(--cat-psani);
  }
  .bar .zone {
    position: absolute;
    top: -3px;
    bottom: -3px;
    border-left: 1px solid var(--ink-3);
    border-right: 1px solid var(--ink-3);
  }
  .num {
    text-align: right;
    font-variant-numeric: tabular-nums;
    color: var(--ink-2);
  }
  .note {
    margin: 10px 0 0;
    font-size: 0.84rem;
    color: var(--ink-2);
    background: rgba(255, 255, 255, 0.3);
    border-radius: 12px;
    padding: 8px 10px;
  }
  :global(:root[data-mode='dark']) .note { background: rgba(255, 255, 255, 0.05); }
  .file { margin: 6px 0; }
  .facts { margin: 6px 0 12px; padding-left: 18px; color: var(--ink-2); }
  .warn { color: var(--ink-1); font-weight: 500; }
  .today {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 16px;
    align-items: baseline;
    margin-top: 14px;
    padding-top: 10px;
    border-top: 1px solid var(--grid);
    font-size: 0.88rem;
  }
  .today .label { width: 100%; }
  article p { margin: 8px 0; }
</style>
