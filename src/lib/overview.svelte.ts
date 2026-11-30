/**
 * Společný přehled pro les, hlavičku a domovskou obrazovku:
 * celkový progress, prognóza, kořeny, úroveň. Data z IndexedDB (liveQuery),
 * výpočty z čistých funkcí v progress.ts.
 */
import { liveQuery } from 'dexie';
import { db } from './db';
import { groveRows } from './groves';
import { levelFor, LEVELS } from './levels';
import { animals, plantForest } from './forest/plant';
import { parseDay } from './missions/logic';
import { allMissions, isSubmitted } from './missions/store';
import { DEFAULT_CHARS_PER_PAGE, type Calibration } from './pages';
import { forecast, overallProgress, roots, snapshotPages, WINDOW_DAYS, workDays } from './progress';
import { clock } from './settings.svelte';
import { calibration, chapterTargets, DEFAULT_SCOPE, latestSnapshot, scope, type ScopeTarget } from './thesis';
import type { ChapterTarget, Mission, Session, Snapshot, XpEvent } from './types';
import { xpEvents, xpTotal } from './xp';

const DAY = 86_400_000;
export const DEFAULT_DEADLINE = '2027-03-31';

const allSessions = liveQuery(() => db.sessions.toArray());
/** Snapshoty za posledních 28 dní + poslední starší (výchozí bod okna) */
const windowSnapshots = liveQuery(async () => {
  const since = Date.now() - WINDOW_DAYS * DAY;
  const recent = await db.snapshots.where('takenAt').above(since).toArray();
  const before = await db.snapshots.where('takenAt').belowOrEqual(since).last();
  return before ? [before, ...recent] : recent;
});

const data = $state<{
  snap?: Snapshot;
  targets: ChapterTarget[];
  cal: Calibration;
  scope: ScopeTarget;
  missions: Mission[];
  sessions: Session[];
  windowSnaps: Snapshot[];
  xp: XpEvent[];
  xpLoaded: boolean;
  /** Které dotazy už jednou odpověděly (snapshot, cíle, mise, sezení) */
  loaded: Record<'snap' | 'targets' | 'missions' | 'sessions' | 'cal', boolean>;
}>({
  xpLoaded: false,
  loaded: { snap: false, targets: false, missions: false, sessions: false, cal: false },
  targets: [],
  cal: { charsPerPage: DEFAULT_CHARS_PER_PAGE },
  scope: DEFAULT_SCOPE,
  missions: [],
  sessions: [],
  windowSnaps: [],
  xp: [],
});

if (typeof indexedDB !== 'undefined') {
  latestSnapshot.subscribe((v) => {
    data.snap = v;
    data.loaded.snap = true;
  });
  chapterTargets.subscribe((v) => {
    data.targets = v ?? [];
    data.loaded.targets = true;
  });
  calibration.subscribe((v) => {
    data.cal = v ?? { charsPerPage: DEFAULT_CHARS_PER_PAGE };
    data.loaded.cal = true;
  });
  scope.subscribe((v) => (data.scope = v ?? DEFAULT_SCOPE));
  allMissions.subscribe((v) => {
    data.missions = v ?? [];
    data.loaded.missions = true;
  });
  allSessions.subscribe((v) => {
    data.sessions = v ?? [];
    data.loaded.sessions = true;
  });
  windowSnapshots.subscribe((v) => (data.windowSnaps = v ?? []));
  xpEvents.subscribe((v) => {
    data.xp = v ?? [];
    data.xpLoaded = true;
  });
}

class Overview {
  rows = $derived(groveRows(data.snap, data.targets, data.cal));
  milestones = $derived.by(() => {
    const ms = data.missions.filter((m) => m.size === 'milnik');
    return { done: ms.filter((m) => m.done).length, count: ms.length };
  });
  progress = $derived(overallProgress(this.rows, data.scope.target, this.milestones));
  deadline = $derived(data.missions.find((m) => m.tag === 'odevzdani')?.due ?? DEFAULT_DEADLINE);
  submitted = $derived(isSubmitted(data.missions));
  xp = $derived(xpTotal(data.xp));
  xpEvents = $derived(data.xp);
  level = $derived(levelFor(this.xp, this.submitted));
  /** Kořeny: hodiny a dny soustředěné práce (ze sezení) */
  roots = $derived(roots(data.sessions));
  hasDoc = $derived(!!data.snap);
  /** Slova v těle a položky literatury podle poslední verze */
  words = $derived(data.snap?.stats.body.words ?? 0);
  references = $derived(data.snap?.stats.references ?? 0);
  sessions = $derived(data.sessions);
  calibrated = $derived(!!data.cal.calibratedAt);
  missions = $derived(data.missions);
  /** Index úrovně (Semínko 0 … Prales 6, Yggdrasil 7) */
  levelIdx = $derived(this.submitted ? LEVELS.length : LEVELS.findIndex((l) => l.name === this.level.level.name));
  planted = $derived(plantForest(data.sessions, this.rows.map((r) => r.key), this.levelIdx));
  animals = $derived(
    animals({
      totalMinutes: data.sessions.reduce((a, s) => a + s.focusMinutes, 0),
      sessions: data.sessions,
      rows: this.rows,
      progress: this.progress.total,
      references: data.snap?.stats.references ?? 0,
      missions: data.missions,
      submitted: this.submitted,
    }),
  );
  /** XP už jsou načtená z databáze (aby start nevypadal jako postup o úroveň) */
  ready = $derived(data.xpLoaded);
  /** Načteno všechno, z čeho se počítají odznaky a výzvy (žádný falešný stav při startu) */
  allLoaded = $derived(data.xpLoaded && Object.values(data.loaded).every(Boolean));

  forecast = $derived.by(() => {
    const now = clock.now;
    const snaps = [...data.windowSnaps].sort((a, b) => a.takenAt - b.takenAt);
    const windowFrom = now.getTime() - WINDOW_DAYS * DAY;
    // Tempo = přírůstek stran, proto se pracovní dny počítají až od první uložené verze
    // dokumentu (historie sezení z doby před připojením diplomky by tempo zkreslila na nulu)
    const firstSnap = snaps[0]?.takenAt ?? now.getTime();
    const start = Math.max(windowFrom, firstSnap);
    // Výchozí bod: poslední snapshot do začátku okna, jinak první v okně
    const base = [...snaps].reverse().find((s) => s.takenAt <= start) ?? snaps[0];
    const pagesNow = data.snap ? snapshotPages(data.snap, data.targets, data.cal) : 0;
    const pagesAtStart = base ? snapshotPages(base, data.targets, data.cal) : pagesNow;
    const wd = workDays(data.sessions, snaps, start, now.getTime()).size;
    return forecast({
      now,
      deadline: parseDay(this.deadline),
      target: data.scope.target,
      pagesNow,
      pagesAtStart,
      windowStart: new Date(start),
      workDaysInWindow: wd,
    });
  });
}

export const overview = new Overview();
