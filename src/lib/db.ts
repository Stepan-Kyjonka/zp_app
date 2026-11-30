/**
 * Lokální databáze v prohlížeči (IndexedDB přes Dexie).
 * Nic z toho neodchází ze zařízení. Zálohu dělá export do JSON.
 */
import Dexie, { type EntityTable } from 'dexie';
import type { AiLog, ChapterTarget, Idea, KV, Mission, Session, Snapshot, XpEvent } from './types';

export class YggdrasilDB extends Dexie {
  snapshots!: EntityTable<Snapshot, 'id'>;
  sessions!: EntityTable<Session, 'id'>;
  missions!: EntityTable<Mission, 'id'>;
  aiLogs!: EntityTable<AiLog, 'id'>;
  xp!: EntityTable<XpEvent, 'id'>;
  chapters!: EntityTable<ChapterTarget, 'key'>;
  /** Drobná nastavení a handle souboru (FileSystemFileHandle jde uložit do IndexedDB) */
  kv!: EntityTable<KV, 'key'>;
  /** Schránka nápadů (Fáze 3) */
  ideas!: EntityTable<Idea, 'id'>;

  constructor(name = 'yggdrasil') {
    super(name);
    this.version(1).stores({
      snapshots: '++id, takenAt',
      sessions: '++id, startedAt, kind, chapterKey',
      missions: '++id, due, done, chapterKey',
      aiLogs: '++id, at, sessionId, tool, level',
      xp: '++id, at, source, ref',
      chapters: 'key',
      kv: 'key',
    });
    // Fáze 3: schránka nápadů (přidaná tabulka, stávající data zůstávají)
    this.version(2).stores({ ideas: '++id, at, chapterKey, done' });
  }
}

export const db = new YggdrasilDB();

export async function kvGet<T>(key: string): Promise<T | undefined> {
  return (await db.kv.get(key))?.value as T | undefined;
}

export async function kvSet(key: string, value: unknown): Promise<void> {
  await db.kv.put({ key, value });
}
