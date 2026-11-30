import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { exportBackup, parseBackup, restoreBackup } from '../backup';
import { YggdrasilDB } from '../db';
import { addIdea, deleteIdea, IDEA_MAX, ideaToMission, setIdeaDone, taskTitle, updateIdea } from './store';

describe('schránka nápadů', () => {
  let d: YggdrasilDB;
  beforeEach(async () => {
    d = new YggdrasilDB(`t-i-${Math.random()}`);
    await d.open();
  });

  it('uložení, oprava kapitoly, zpracování, smazání', async () => {
    const id = await addIdea('  Porovnat CTR kampaní s benchmarkem  ', 'gemini', 'k3', d);
    expect(await d.ideas.get(id)).toMatchObject({ text: 'Porovnat CTR kampaní s benchmarkem', source: 'gemini', chapterKey: 'k3' });
    await updateIdea(id, { chapterKey: '' }, d);
    expect((await d.ideas.get(id))?.chapterKey).toBeUndefined();
    await setIdeaDone(id, true, d, 5);
    expect(await d.ideas.get(id)).toMatchObject({ done: true, doneAt: 5 });
    await deleteIdea(id, d);
    expect(await d.ideas.count()).toBe(0);
  });

  it('prázdný a příliš dlouhý nápad odmítne', async () => {
    await expect(addIdea('   ', 'vlastni', undefined, d)).rejects.toThrow();
    await expect(addIdea('x'.repeat(IDEA_MAX + 1), 'vlastni', undefined, d)).rejects.toThrow();
  });

  it('z nápadu malý úkol ve stejné kapitole, jen jednou', async () => {
    const id = await addIdea('Doplnit příklad remarketingu. Pak ověřit čísla s firmou.', 'claude', 'k2', d);
    const m1 = await ideaToMission(id, d);
    const m2 = await ideaToMission(id, d);
    expect(m1).toBe(m2);
    expect(await d.missions.get(m1!)).toMatchObject({ title: 'Doplnit příklad remarketingu.', size: 'maly', chapterKey: 'k2', done: false });
    expect(await d.ideas.get(id)).toMatchObject({ done: true, missionId: m1 });
  });

  it('název úkolu z dlouhého textu', () => {
    expect(taskTitle('Krátké. Druhá věta')).toBe('Krátké.');
    const t = taskTitle('slovo '.repeat(40));
    expect(t.length).toBeLessThanOrEqual(120);
    expect(t.endsWith('…')).toBe(true);
  });

  it('záloha obsahuje nápady a starší záloha bez nich jde obnovit', async () => {
    await addIdea('Nápad do zálohy', 'gemini', undefined, d);
    const b = await exportBackup(d);
    expect(b.tables.ideas).toHaveLength(1);
    const d2 = new YggdrasilDB(`t-i2-${Math.random()}`);
    await restoreBackup(parseBackup(JSON.stringify(b)), d2);
    expect((await d2.ideas.toArray())[0].text).toBe('Nápad do zálohy');

    const old = JSON.parse(JSON.stringify(b));
    delete old.tables.ideas;
    await restoreBackup(parseBackup(JSON.stringify(old)), d2);
    expect(await d2.ideas.count()).toBe(0);
  });
});
