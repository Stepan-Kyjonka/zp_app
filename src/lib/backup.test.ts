import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { backupFileName, exportBackup, isJsonSafe, parseBackup, restoreBackup, summarize } from './backup';
import { YggdrasilDB } from './db';

let d: YggdrasilDB;
let n = 0;
beforeEach(() => {
  d = new YggdrasilDB(`backup-test-${n++}`);
});

async function seed(db: YggdrasilDB) {
  await db.sessions.add({ id: 12, startedAt: 1000, endedAt: 4000, kind: 'psani', kindMinutes: { psani: 50 }, focusMinutes: 50, blocks: 1, blockLength: 50 });
  await db.xp.add({ at: 4000, amount: 50, source: 'cas', ref: 'session:12' });
  await db.missions.add({ title: 'Odevzdání', size: 'milnik', due: '2027-03-31', done: false, createdAt: 1 });
  await db.aiLogs.add({ at: 2000, tool: 'claude', intensity: 'trochu', tags: ['zdroje'], level: 2, sessionId: 12 });
  await db.chapters.add({ key: 'k1', title: 'Teorie', min: 13, max: 15, done: false });
  await db.snapshots.add({ takenAt: 3000, fileModified: 1, fileName: 'dp.docx', stats: { sections: [], body: { words: 0, chars: 0, citations: 0, footnotes: 0, figures: 0, tables: 0 }, references: 0, appendices: 0, wordApp: {}, paragraphHashes: [], warnings: [] } });
  await db.kv.put({ key: 'scope', value: { min: 45, target: 55, max: 65 } });
  // Simulace handle souboru: hodnota, která do JSON nejde
  await db.kv.put({ key: 'fileHandle', value: new Date(5) });
}

describe('záloha a obnova', () => {
  it('export → JSON → obnova vrátí stejná data i s id', async () => {
    await seed(d);
    const b = await exportBackup(d, { phase: 'auto' });
    expect(b.tables.kv.map((r) => r.key)).toEqual(['scope']); // handle vynechán
    const text = JSON.stringify(b);

    const target = new YggdrasilDB(`backup-test-${n++}`);
    await target.sessions.add({ startedAt: 9, kind: 'data', kindMinutes: {}, focusMinutes: 1, blocks: 0, blockLength: 0 });
    await target.kv.put({ key: 'fileHandle', value: new Date(7) });
    await restoreBackup(parseBackup(text), target);

    expect(await target.sessions.toArray()).toEqual(await d.sessions.toArray());
    expect((await target.xp.toArray())[0].ref).toBe('session:12');
    expect(await target.aiLogs.count()).toBe(1);
    expect(await target.chapters.get('k1')).toMatchObject({ min: 13, max: 15 });
    // handle cílového zařízení zůstal, nastavení se obnovilo
    expect((await target.kv.get('fileHandle'))?.value).toEqual(new Date(7));
    expect((await target.kv.get('scope'))?.value).toEqual({ min: 45, target: 55, max: 65 });
  });

  it('souhrn zálohy', async () => {
    await seed(d);
    const s = summarize(await exportBackup(d));
    expect(s).toMatchObject({ sessions: 1, snapshots: 1, missions: 1, aiLogs: 1, xp: 50 });
  });

  it('odmítne cizí, poškozený nebo jiný formát a nic nezmění', async () => {
    expect(() => parseBackup('nejson')).toThrow('platný JSON');
    expect(() => parseBackup('{"app":"jina"}')).toThrow('není záloha');
    expect(() => parseBackup('{"app":"yggdrasil","format":2,"tables":{}}')).toThrow('formát 2');
    const bad = { app: 'yggdrasil', format: 1, exportedAt: '', tables: { sessions: [{ startedAt: 'včera' }] } };
    expect(() => parseBackup(JSON.stringify(bad))).toThrow('sessions, záznam 1');
  });

  it('chybějící tabulky bere jako prázdné', () => {
    const b = parseBackup('{"app":"yggdrasil","format":1,"exportedAt":"x","tables":{"missions":[]}}');
    expect(b.tables.sessions).toEqual([]);
    expect(b.tables.kv).toEqual([]);
  });

  it('JSON-bezpečné hodnoty', () => {
    expect(isJsonSafe({ a: [1, 'x', null, { b: true }] })).toBe(true);
    expect(isJsonSafe(new Date())).toBe(false);
    expect(isJsonSafe(Number.NaN)).toBe(false);
    expect(isJsonSafe({ f: () => 1 })).toBe(false);
  });

  it('název souboru s datem', () => {
    expect(backupFileName(new Date(2026, 10, 9))).toBe('yggdrasil-zaloha-2026-11-09.json');
  });
});

describe('kontrola záznamů AI v záloze', () => {
  const wrap = (log: Record<string, unknown>) =>
    JSON.stringify({ app: 'yggdrasil', format: 1, exportedAt: 'x', tables: { aiLogs: [log] } });
  it('přijme platný záznam a odmítne neznámou intenzitu nebo štítek, který není text', () => {
    expect(() => parseBackup(wrap({ at: 1, tool: 'claude', intensity: 'trochu', tags: ['zdroje'], level: 2 }))).not.toThrow();
    expect(() => parseBackup(wrap({ at: 1, tool: 'claude', intensity: 'moc', tags: [], level: 2 }))).toThrow('aiLogs, záznam 1');
    expect(() => parseBackup(wrap({ at: 1, tool: 'claude', intensity: 'trochu', tags: [3], level: 2 }))).toThrow('aiLogs');
    expect(() => parseBackup(wrap({ at: 1, tool: 'claude', intensity: 'trochu', tags: [], level: 2, tokensIn: 'x' }))).toThrow('aiLogs');
  });
});
