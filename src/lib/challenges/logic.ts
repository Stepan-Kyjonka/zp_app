/**
 * Denní a týdenní výzvy (Fáze 3). Čisté funkce bez databáze.
 *
 * Princip ze schváleného návrhu: appka nabídne 3, vybereš si 1–2. Malé a splnitelné.
 * Nesplněná výzva nic nebere, prostě vyprší. Výzvy s měřitelným cílem se
 * splní samy (z času, dokumentu a misí), ostatní odškrtneš ty.
 *
 * Denní výzvy odemyká úroveň Klíček, týdenní úroveň Strom.
 */

export type ChallengeScope = 'den' | 'tyden';

/** Co appka umí změřit za období výzvy */
export interface PeriodMetrics {
  /** Minuty soustředění celkem */
  minutes: number;
  /** Minuty psaní */
  writingMinutes: number;
  /** Minuty rešerše */
  researchMinutes: number;
  /** Dokončené celé bloky */
  blocks: number;
  /** Upravené odstavce podle otisků (undefined = dokument se v období neuložil) */
  revised?: number;
  /** Největší přírůstek stran jedné kapitoly */
  bestChapterPages?: number;
  /** Přírůstek položek literatury */
  referencesDelta?: number;
  /** Splněné úkoly a milníky v období */
  missionsDone: number;
}

export interface ChallengeDef {
  id: string;
  scope: ChallengeScope;
  title: string;
  /** Krátké upřesnění pod názvem */
  hint: string;
  /** Měřitelná výzva: vrátí dosaženou hodnotu a cíl. Bez měření = odškrtává se ručně. */
  measure?: (m: PeriodMetrics) => { value: number; goal: number; unit: string };
}

export const CHALLENGE_XP: Record<ChallengeScope, number> = { den: 30, tyden: 100 };
/** Kolik výzev appka nabízí a kolik si jich jde vybrat */
export const OFFER_COUNT = 3;
export const PICK_MAX = 2;
/** Úroveň (index v LEVELS), která výzvy odemyká: Klíček 1, Strom 3 */
export const UNLOCK_LEVEL: Record<ChallengeScope, number> = { den: 1, tyden: 3 };

export const CHALLENGES: ChallengeDef[] = [
  // ===== Denní =====
  {
    id: 'dva-bloky',
    scope: 'den',
    title: '2 celé bloky soustředění',
    hint: 'Dva bloky dotažené do konce, klidně s pauzou mezi nimi.',
    measure: (m) => ({ value: m.blocks, goal: 2, unit: 'bloky' }),
  },
  {
    id: 'psani-25',
    scope: 'den',
    title: '25 minut psaní',
    hint: 'Čas v Sezení s druhem práce Psaní.',
    measure: (m) => ({ value: Math.floor(m.writingMinutes), goal: 25, unit: 'min' }),
  },
  {
    id: 'revize-5',
    scope: 'den',
    title: 'Uprav 5 odstavců',
    hint: 'Korektura a krácení se počítají stejně jako nový text.',
    measure: (m) => ({ value: m.revised ?? 0, goal: 5, unit: 'odstavců' }),
  },
  { id: 'citace-strany', scope: 'den', title: 'Doplň stranu u 3 přímých citací', hint: 'APA 7: (Autor, rok, s. 12).' },
  { id: 'smysl', scope: 'den', title: 'Přepiš 1 odstavec, který nedává smysl', hint: 'I přepis je plnohodnotná práce.' },
  { id: 'apa-5', scope: 'den', title: 'Zkontroluj 5 položek literatury podle APA 7', hint: 'Autoři, rok, kurzíva, DOI nebo URL.' },
  { id: 'teorie-praxe', scope: 'den', title: 'Napiš 1 odstavec, který propojí teorii s praxí', hint: 'Teorie z kapitoly 1 na příkladu vybrané firmy.' },

  // ===== Týdenní =====
  {
    id: 'hodiny-8',
    scope: 'tyden',
    title: '8 h práce za týden',
    hint: 'Všechny druhy práce dohromady.',
    measure: (m) => ({ value: Math.floor(m.minutes / 6) / 10, goal: 8, unit: 'h' }),
  },
  {
    id: 'kapitola-2',
    scope: 'tyden',
    title: 'Posuň 1 kapitolu o 2 strany',
    hint: 'Přírůstek stran šablony v jedné kapitole.',
    measure: (m) => ({ value: Math.max(0, Math.floor((m.bestChapterPages ?? 0) * 10) / 10), goal: 2, unit: 'str.' }),
  },
  {
    id: 'ukol',
    scope: 'tyden',
    title: 'Uzavři 1 úkol z harmonogramu',
    hint: 'Jakýkoli úkol nebo milník v Misích.',
    measure: (m) => ({ value: m.missionsDone, goal: 1, unit: 'úkol' }),
  },
  {
    id: 'zdroje-3',
    scope: 'tyden',
    title: 'Přidej 3 položky do literatury',
    hint: 'Počítá se seznam literatury v dokumentu.',
    measure: (m) => ({ value: Math.max(0, m.referencesDelta ?? 0), goal: 3, unit: 'položky' }),
  },
  {
    id: 'reserse-2',
    scope: 'tyden',
    title: '2 h rešerše a práce se zdroji',
    hint: 'Čas v Sezení s druhem práce Rešerše.',
    measure: (m) => ({ value: Math.floor(m.researchMinutes / 6) / 10, goal: 2, unit: 'h' }),
  },
  { id: 'korektor', scope: 'tyden', title: 'Projdi 1 kapitolu jako korektor', hint: 'Překlepy, opakování slov, dlouhá souvětí.' },
];

export const byId = new Map(CHALLENGES.map((c) => [c.id, c]));

/** Stav výzev jednoho období (ukládá se do kv pod `vyzvy:<období>`) */
export interface ChallengeState {
  offered: string[];
  picked: string[];
  /** id → čas splnění */
  done: Record<string, number>;
  /** Kolikrát se nabídka vyměnila (mění los) */
  reroll: number;
}

/** Klíč období: d:2026-11-30 nebo w:2026-11-30 (pondělí týdne) */
export function periodKey(scope: ChallengeScope, dayKeyOfStart: string): string {
  return `${scope === 'den' ? 'd' : 'w'}:${dayKeyOfStart}`;
}

/** Jednoduchý deterministický hash textu (FNV-1a) */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Nabídka 3 výzev pro období. Stejné období a stejný počet výměn = stejná nabídka
 * (po obnovení stránky se nic nepřelosuje). V nabídce je vždy aspoň jedna měřitelná
 * a aspoň jedna ruční, pokud v poolu jsou.
 */
export function offerFor(scope: ChallengeScope, period: string, reroll = 0): string[] {
  const pool = CHALLENGES.filter((c) => c.scope === scope);
  const ranked = [...pool].sort((a, b) => hash(`${period}#${reroll}#${a.id}`) - hash(`${period}#${reroll}#${b.id}`));
  const out = ranked.slice(0, OFFER_COUNT);
  const hasAuto = out.some((c) => c.measure);
  const hasManual = out.some((c) => !c.measure);
  if (!hasAuto || !hasManual) {
    const missing = ranked.find((c) => !out.includes(c) && (hasAuto ? !c.measure : !!c.measure));
    if (missing) out[out.length - 1] = missing;
  }
  return out.map((c) => c.id);
}

export function emptyState(scope: ChallengeScope, period: string): ChallengeState {
  return { offered: offerFor(scope, period), picked: [], done: {}, reroll: 0 };
}

/** Výsledek měření (undefined = ruční výzva) */
export function progressOf(def: ChallengeDef, m: PeriodMetrics | undefined): { value: number; goal: number; unit: string; met: boolean } | undefined {
  if (!def.measure || !m) return undefined;
  const r = def.measure(m);
  return { ...r, met: r.value >= r.goal };
}

/** Vybrat / zrušit výběr. Splněnou výzvu nejde odebrat, víc než 2 nejde vybrat. */
export function togglePick(s: ChallengeState, id: string): ChallengeState {
  if (!s.offered.includes(id) || s.done[id]) return s;
  if (s.picked.includes(id)) return { ...s, picked: s.picked.filter((x) => x !== id) };
  if (s.picked.length >= PICK_MAX) return s;
  return { ...s, picked: [...s.picked, id] };
}

/** Vyměnit nabídku jde jen dokud není nic vybráno */
export function rerollOffer(s: ChallengeState, scope: ChallengeScope, period: string): ChallengeState {
  if (s.picked.length) return s;
  const reroll = s.reroll + 1;
  return { ...s, reroll, offered: offerFor(scope, period, reroll) };
}

/** Vybrané měřitelné výzvy, které právě splnily cíl a ještě nemají XP */
export function newlyMet(s: ChallengeState, m: PeriodMetrics): string[] {
  return s.picked.filter((id) => {
    if (s.done[id]) return false;
    const def = byId.get(id);
    return def ? progressOf(def, m)?.met === true : false;
  });
}
