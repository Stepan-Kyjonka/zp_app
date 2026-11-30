/**
 * Doménové typy appky Yggdrasil.
 * Z .docx se nikdy neukládá text práce – jen čísla, nadpisy a otisky odstavců.
 */

/** Druhy práce – pořadí je pevné (validovaná paleta barev). */
export type WorkKind = 'psani' | 'korektura' | 'reserse' | 'planovani' | 'data';
export type TreeKind = 'smrk' | 'briza' | 'dub' | 'kaprad' | 'jerab';

export const WORK_KINDS: { id: WorkKind; label: string; tree: TreeKind; color: string }[] = [
  { id: 'psani', label: 'Psaní', tree: 'smrk', color: 'var(--cat-psani)' },
  { id: 'korektura', label: 'Korektura', tree: 'briza', color: 'var(--cat-korektura)' },
  { id: 'reserse', label: 'Rešerše', tree: 'dub', color: 'var(--cat-reserse)' },
  { id: 'planovani', label: 'Plánování', tree: 'kaprad', color: 'var(--cat-planovani)' },
  { id: 'data', label: 'Data', tree: 'jerab', color: 'var(--cat-data)' },
];

/** Statistiky jedné části dokumentu (kapitola, úvod, závěr…). */
export interface SectionStats {
  /** Stabilní klíč: 'uvod', 'k1'…'k9', 'zaver' */
  key: string;
  /** Nadpis kapitoly (osnova) */
  title: string;
  words: number;
  /** Znaky včetně mezer */
  chars: number;
  citations: number;
  footnotes: number;
  figures: number;
  tables: number;
  /** Podnadpisy úrovně 2–3 (osnova) */
  subheadings: { level: 2 | 3; title: string }[];
}

/** Výsledek parsování .docx. */
export interface DocStats {
  /** Části těla práce od Úvodu po Závěr */
  sections: SectionStats[];
  /** Součty za tělo práce */
  body: { words: number; chars: number; citations: number; footnotes: number; figures: number; tables: number };
  /** Položky seznamu literatury (styl „Literatura“) */
  references: number;
  /** Počet příloh (styl „Příloha“) */
  appendices: number;
  /** Kontrolní hodnoty z docProps/app.xml (celý dokument) */
  /** editMinutes = Celková doba úprav ve Wordu (TotalTime) */
  wordApp: { pages?: number; words?: number; charsWithSpaces?: number; editMinutes?: number };
  /** Otisky odstavců těla – pro počítání revizí bez ukládání textu */
  paragraphHashes: string[];
  /** Upozornění parseru (např. nenalezený Úvod) */
  warnings: string[];
}

export interface Snapshot {
  id?: number;
  takenAt: number;
  fileModified: number;
  fileName: string;
  stats: DocStats;
}

/**
 * Sezení = souvislé posezení nad prací (jeden nebo víc bloků).
 * Po přestávce delší než 2 h nebo přes půlnoc začíná nové.
 */
export interface Session {
  id?: number;
  startedAt: number;
  /** Konec posledního bloku */
  endedAt?: number;
  /** Převažující druh práce (podle něj se zasadí strom) */
  kind: WorkKind;
  /** Minuty podle druhu práce */
  kindMinutes: Partial<Record<WorkKind, number>>;
  /** Klíč kapitoly, na které se pracovalo naposledy (volitelné) */
  chapterKey?: string;
  /** Odpracované minuty soustředění (bez pauz) */
  focusMinutes: number;
  /** Dokončené bloky (celé, ne předčasně ukončené) */
  blocks: number;
  blockLength: number;
  /** Doplněno ručně (zapomenutý časovač) */
  manual?: boolean;
}

export type MissionSize = 'maly' | 'stredni' | 'velky' | 'milnik';

/** Zvláštní milníky, na které navazuje les a úrovně */
export type MissionTag = 'odevzdani' | 'meta-ads';

export interface Mission {
  id?: number;
  title: string;
  /** Termín YYYY-MM-DD (volitelný) */
  due?: string;
  /** Upřesnění termínu nebo poznámka („pracovně, neověřeno“) */
  note?: string;
  size: MissionSize;
  chapterKey?: string;
  tag?: MissionTag;
  done: boolean;
  doneAt?: number;
  createdAt: number;
}

export type AiTool = 'claude' | 'gemini' | 'elicit' | 'scispace' | 'consensus' | 'jine';
export type AiIntensity = 'trochu' | 'hodne';
export type AiTag = 'napady' | 'zdroje' | 'korektura' | 'text';

export interface AiLog {
  id?: number;
  at: number;
  sessionId?: number;
  tool: AiTool;
  model?: string;
  intensity: AiIntensity;
  tags: AiTag[];
  /** Úroveň podle MPR 4/2026 (1 korektura, 2 podpora obsahu, 3 převzetí/parafráze) */
  level: 1 | 2 | 3;
  /** Přesné tokeny, pokud je znáš (jinak odhad z presetu) */
  tokensIn?: number;
  /** Vstup čtený z cache (kontext projektu, historie) – levnější i úspornější */
  tokensCached?: number;
  tokensOut?: number;
}

/** Účetní kniha XP – každé připsání je dohledatelné a přepočitatelné. */
export interface XpEvent {
  id?: number;
  at: number;
  amount: number;
  source: string;
  /** Odkaz na záznam, ze kterého XP vzniklo (např. 'session:12') */
  ref?: string;
}

/** Cíl rozsahu kapitoly ve stranách šablony. */
export interface ChapterTarget {
  key: string;
  title: string;
  min: number;
  max: number;
  done: boolean;
  /** Cíl upravil uživatel – výchozí plán ho pak nepřepíše */
  custom?: boolean;
}

export type IdeaSource = 'gemini' | 'claude' | 'vlastni';

/** Nápad ze schránky (z Gemini, Clauda nebo vlastní), volitelně ke kapitole. */
export interface Idea {
  id?: number;
  at: number;
  text: string;
  source: IdeaSource;
  chapterKey?: string;
  /** Zpracováno (použito v textu nebo zahozeno) */
  done?: boolean;
  doneAt?: number;
  /** Úkol, který z nápadu vznikl */
  missionId?: number;
}

export interface KV {
  key: string;
  value: unknown;
}
