/**
 * Záloha a obnova všech dat appky do jednoho JSON souboru.
 * Ukládá se i id záznamů, takže odkazy v XP (session:12, ai:3…) po obnově sedí.
 * Handle sledovaného souboru (FileSystemFileHandle) do JSON nejde: vynechá se
 * a při obnově zůstane ten, který appka už má.
 */
import { db as defaultDb, type YggdrasilDB } from './db';

export const BACKUP_APP = 'yggdrasil';
export const BACKUP_FORMAT = 1;
/** Větší soubor by nebyla rozumná záloha (ochrana před omylem vybraným souborem) */
export const BACKUP_MAX_BYTES = 50 * 1024 * 1024;

const TABLES = ['snapshots', 'sessions', 'missions', 'aiLogs', 'xp', 'chapters', 'kv', 'ideas'] as const;
type TableName = (typeof TABLES)[number];

export interface Backup {
  app: typeof BACKUP_APP;
  format: number;
  exportedAt: string;
  /** Nastavení vzhledu z localStorage */
  ui?: Record<string, unknown>;
  tables: Record<TableName, Record<string, unknown>[]>;
}

/** Hodnota přežije JSON beze změny (jen prosté objekty, pole, text, čísla, boolean, null). */
export function isJsonSafe(v: unknown, depth = 0): boolean {
  if (depth > 40) return false;
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return true;
  if (typeof v === 'number') return Number.isFinite(v);
  if (Array.isArray(v)) return v.every((x) => isJsonSafe(x, depth + 1));
  if (typeof v === 'object') {
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) return false;
    return Object.values(v as Record<string, unknown>).every((x) => x === undefined || isJsonSafe(x, depth + 1));
  }
  return false;
}

export async function exportBackup(d: YggdrasilDB = defaultDb, ui?: Record<string, unknown>): Promise<Backup> {
  const tables = {} as Backup['tables'];
  await d.transaction('r', TABLES.map((t) => d.table(t)), async () => {
    for (const t of TABLES) {
      const rows = (await d.table(t).toArray()) as Record<string, unknown>[];
      tables[t] = t === 'kv' ? rows.filter((r) => isJsonSafe(r.value)) : rows;
    }
  });
  return { app: BACKUP_APP, format: BACKUP_FORMAT, exportedAt: new Date().toISOString(), ...(ui ? { ui } : {}), tables };
}

export interface BackupSummary {
  exportedAt: string;
  sessions: number;
  snapshots: number;
  missions: number;
  aiLogs: number;
  xp: number;
}

const isNum = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown) => typeof v === 'string';
const optNum = (v: unknown) => v === undefined || isNum(v);

/** Povinná pole každé tabulky – stačí k tomu, aby appka po obnově nespadla. */
const CHECKS: Record<TableName, (r: Record<string, unknown>) => boolean> = {
  snapshots: (r) => isNum(r.takenAt) && typeof r.stats === 'object' && r.stats !== null && Array.isArray((r.stats as { sections?: unknown }).sections),
  sessions: (r) => isNum(r.startedAt) && isNum(r.focusMinutes) && isStr(r.kind) && optNum(r.endedAt),
  missions: (r) => isStr(r.title) && isStr(r.size) && typeof r.done === 'boolean',
  aiLogs: (r) =>
    isNum(r.at) &&
    isStr(r.tool) &&
    ['trochu', 'hodne'].includes(r.intensity as string) &&
    Array.isArray(r.tags) &&
    r.tags.every(isStr) &&
    [1, 2, 3].includes(r.level as number) &&
    optNum(r.tokensIn) &&
    optNum(r.tokensCached) &&
    optNum(r.tokensOut),
  xp: (r) => isNum(r.at) && isNum(r.amount) && isStr(r.source),
  chapters: (r) => isStr(r.key) && isNum(r.min) && isNum(r.max),
  kv: (r) => isStr(r.key) && isJsonSafe(r.value),
  ideas: (r) => isNum(r.at) && isStr(r.text) && isStr(r.source),
};

/** Zkontroluje soubor zálohy. Vyhodí srozumitelnou chybu, když něco nesedí. */
export function parseBackup(text: string): Backup {
  if (text.length > BACKUP_MAX_BYTES) throw new Error('Soubor je na zálohu Yggdrasilu příliš velký.');
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('Soubor není platný JSON.');
  }
  const b = raw as Partial<Backup>;
  if (!b || typeof b !== 'object' || b.app !== BACKUP_APP) throw new Error('Tohle není záloha Yggdrasilu.');
  if (b.format !== BACKUP_FORMAT) throw new Error(`Záloha má formát ${String(b.format)}, appka umí ${BACKUP_FORMAT}.`);
  if (!b.tables || typeof b.tables !== 'object') throw new Error('Záloze chybí data.');
  for (const t of TABLES) {
    const rows = (b.tables as Record<string, unknown>)[t] ?? [];
    if (!Array.isArray(rows)) throw new Error(`Záloha je poškozená (${t}).`);
    const bad = rows.findIndex((r) => !r || typeof r !== 'object' || !CHECKS[t](r as Record<string, unknown>));
    if (bad >= 0) throw new Error(`Záloha je poškozená (${t}, záznam ${bad + 1}).`);
    (b.tables as Record<string, unknown>)[t] = rows;
  }
  if (b.ui !== undefined && !(typeof b.ui === 'object' && b.ui !== null && isJsonSafe(b.ui))) delete b.ui;
  return b as Backup;
}

export function summarize(b: Backup): BackupSummary {
  return {
    exportedAt: b.exportedAt,
    sessions: b.tables.sessions.length,
    snapshots: b.tables.snapshots.length,
    missions: b.tables.missions.length,
    aiLogs: b.tables.aiLogs.length,
    xp: b.tables.xp.reduce((a, x) => a + (x.amount as number), 0),
  };
}

/**
 * Nahradí všechna data appky obsahem zálohy (v jedné transakci: buď celé, nebo nic).
 * Položky kv, které do JSON nejdou (handle souboru), zůstanou.
 */
export async function restoreBackup(b: Backup, d: YggdrasilDB = defaultDb): Promise<void> {
  await d.transaction('rw', TABLES.map((t) => d.table(t)), async () => {
    const keepKv = (await d.kv.toArray()).filter((r) => !isJsonSafe(r.value));
    for (const t of TABLES) {
      await d.table(t).clear();
      if (b.tables[t].length) await d.table(t).bulkPut(b.tables[t]);
    }
    if (keepKv.length) await d.kv.bulkPut(keepKv);
  });
}

/** Název souboru: yggdrasil-zaloha-2026-11-29.json */
export function backupFileName(now = new Date(), prefix = 'yggdrasil-zaloha', ext = 'json'): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${prefix}-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.${ext}`;
}

/** Stažení souboru z prohlížeče (bez serveru). */
export function downloadText(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
