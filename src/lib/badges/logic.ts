/**
 * Odznaky (pixel art) podle schváleného návrhu z Fáze 1. Čisté funkce.
 * Odznak se počítá z dat (jako zvířata v lese). Za první získání je +50 XP
 * s odkazem `odznak:<id>`; jednou získaný odznak se už nebere.
 */
import type { GroveRow } from '../groves';
import { onTime } from '../missions/logic';
import { isNightSession } from '../forest/plant';
import { dayKey } from '../time';
import { weekStartOf } from '../weekly';
import type { AiLog, Mission, Session } from '../types';

export const BADGE_XP = 50;

export type Tier = 'bronz' | 'stribro' | 'zlato';

export interface BadgeDef {
  id: string;
  name: string;
  /** Za co (krátce, zobrazí se i u nezískaného) */
  how: string;
  tier: Tier;
}

export const BADGES: BadgeDef[] = [
  { id: 'prvni-koren', name: 'První kořen', how: 'první sezení', tier: 'bronz' },
  { id: 'ranni-ptace', name: 'Ranní ptáče', how: 'sezení začaté před 7:00', tier: 'bronz' },
  { id: 'nocni-sova', name: 'Noční sova', how: 'sezení po 22:00', tier: 'bronz' },
  { id: 'maratonec', name: 'Maratonec', how: '8 h práce za jeden den', tier: 'stribro' },
  { id: 'hodiny-25', name: '25 hodin', how: '25 h práce celkem', tier: 'bronz' },
  { id: 'hodiny-50', name: '50 hodin', how: '50 h práce celkem', tier: 'stribro' },
  { id: 'hodiny-100', name: '100 hodin', how: '100 h práce celkem', tier: 'zlato' },
  { id: 'slova-10k', name: '10 000 slov', how: '10 000 slov v těle práce', tier: 'stribro' },
  { id: 'prvni-haj', name: 'První háj', how: 'první kapitola v cílovém rozsahu', tier: 'bronz' },
  { id: 'hugin-munin', name: 'Hugin a Munin', how: '50 položek literatury', tier: 'stribro' },
  { id: 'korektor', name: 'Korektor', how: '100 upravených odstavců', tier: 'stribro' },
  { id: 'vcas', name: 'Včas', how: 'milník harmonogramu splněný v termínu', tier: 'bronz' },
  { id: 'vlastni-koreny', name: 'Vlastní kořeny', how: 'hotová kapitola bez záznamu AI úrovně 3', tier: 'stribro' },
  { id: 'lehka-stopa', name: 'Lehká stopa', how: 'týden s AI stopou pod tvým průměrem', tier: 'bronz' },
  { id: 'kalliope', name: 'Kalliopé', how: 'hotový Úvod i Závěr', tier: 'zlato' },
  { id: 'cisty-pramen', name: 'Čistý pramen', how: 'odevzdáno s nejvýš 3 záznamy AI úrovně 3', tier: 'zlato' },
  { id: 'yggdrasil', name: 'Yggdrasil', how: 'odevzdaná práce', tier: 'zlato' },
];

export const badgeById = new Map(BADGES.map((b) => [b.id, b]));

export interface BadgeInput {
  now: Date;
  sessions: Session[];
  aiLogs: AiLog[];
  rows: GroveRow[];
  missions: Mission[];
  /** Slova v těle podle poslední verze dokumentu */
  words: number;
  references: number;
  /** Upravené odstavce celkem (z účetní knihy XP) */
  revisedTotal: number;
  submitted: boolean;
  /** Odhad g CO₂e jednoho záznamu AI (střed rozpětí) */
  co2: (l: AiLog) => number;
}

const end = (s: Session) => s.endedAt ?? s.startedAt;

/** Sezení začaté ráno mezi 4:00 a 7:00 */
export function isEarlySession(s: Session): boolean {
  const h = new Date(s.startedAt).getHours();
  return h >= 4 && h < 7;
}

/** Nejdelší den (minuty soustředění) */
export function bestDayMinutes(sessions: Session[]): number {
  const m = new Map<string, number>();
  for (const s of sessions) {
    const k = dayKey(new Date(end(s)));
    m.set(k, (m.get(k) ?? 0) + s.focusMinutes);
  }
  return Math.max(0, ...m.values());
}

/**
 * Hotová kapitola, ke které nepatří žádný záznam úrovně 3: ani přes sezení
 * na té kapitole, ani záznam bez sezení ze dne, kdy se na kapitole pracovalo.
 */
export function ownRootsChapters(rows: GroveRow[], sessions: Session[], logs: AiLog[]): string[] {
  const l3 = logs.filter((l) => l.level === 3);
  const bySession = new Map(sessions.map((s) => [s.id, s]));
  return rows
    .filter((r) => r.done)
    .filter((r) => {
      const days = new Set(sessions.filter((s) => s.chapterKey === r.key).map((s) => dayKey(new Date(end(s)))));
      return !l3.some((l) => {
        if (l.sessionId !== undefined) return bySession.get(l.sessionId)?.chapterKey === r.key;
        return days.has(dayKey(new Date(l.at)));
      });
    })
    .map((r) => r.key);
}

/** Minimum pracovních týdnů, aby měl průměr AI stopy smysl */
export const LIGHT_MIN_WEEKS = 3;

/**
 * Lehká stopa: uzavřený pracovní týden (aspoň 2 h práce) s AI stopou pod
 * průměrem všech uzavřených pracovních týdnů. Potřebuje aspoň 3 takové týdny.
 */
export function lightWeek(sessions: Session[], logs: AiLog[], co2: (l: AiLog) => number, now: Date): boolean {
  const thisWeek = weekStartOf(now).getTime();
  const minutes = new Map<number, number>();
  for (const s of sessions) {
    const w = weekStartOf(new Date(end(s))).getTime();
    if (w < thisWeek) minutes.set(w, (minutes.get(w) ?? 0) + s.focusMinutes);
  }
  const weeks = [...minutes].filter(([, m]) => m >= 120).map(([w]) => w);
  if (weeks.length < LIGHT_MIN_WEEKS) return false;
  const grams = new Map<number, number>(weeks.map((w) => [w, 0]));
  for (const l of logs) {
    const w = weekStartOf(new Date(l.at)).getTime();
    if (grams.has(w)) grams.set(w, grams.get(w)! + co2(l));
  }
  const vals = [...grams.values()];
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  return avg > 0 && vals.some((g) => g < avg);
}

/** Které odznaky podmínky právě splňují */
export function earnedBadges(i: BadgeInput): Set<string> {
  const total = i.sessions.reduce((a, s) => a + s.focusMinutes, 0);
  const worked = i.sessions.filter((s) => s.focusMinutes > 0);
  const l3 = i.aiLogs.filter((l) => l.level === 3).length;
  const done = new Set(i.rows.filter((r) => r.done).map((r) => r.key));
  const checks: Record<string, boolean> = {
    'prvni-koren': worked.length > 0,
    'ranni-ptace': worked.some(isEarlySession),
    'nocni-sova': worked.some(isNightSession),
    maratonec: bestDayMinutes(worked) >= 480,
    'hodiny-25': total >= 25 * 60,
    'hodiny-50': total >= 50 * 60,
    'hodiny-100': total >= 100 * 60,
    'slova-10k': i.words >= 10_000,
    'prvni-haj': i.rows.some((r) => r.min > 0 && r.pages >= r.min),
    'hugin-munin': i.references >= 50,
    korektor: i.revisedTotal >= 100,
    vcas: i.missions.some((m) => m.size === 'milnik' && m.done && !!m.due && onTime(m)),
    'vlastni-koreny': ownRootsChapters(i.rows, i.sessions, i.aiLogs).length > 0,
    'lehka-stopa': lightWeek(i.sessions, i.aiLogs, i.co2, i.now),
    kalliope: done.has('uvod') && done.has('zaver'),
    'cisty-pramen': i.submitted && l3 <= 3,
    yggdrasil: i.submitted,
  };
  return new Set(Object.entries(checks).filter(([, v]) => v).map(([k]) => k));
}

/** Upravené odstavce celkem z XP za revize (+2 za odstavec, strop 30 odstavců denně) */
export function revisedFromXp(events: { source: string; amount: number }[]): number {
  return Math.floor(events.filter((e) => e.source === 'revize').reduce((a, e) => a + e.amount, 0) / 2);
}
