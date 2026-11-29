import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { YggdrasilDB } from '../db';
import type { AiLog } from '../types';
import {
  AI_CONFIG,
  applyOverrides,
  compare,
  estimateLog,
  gridIntensity,
  levelFor,
  logTokens,
  subscriptionFor,
  sumEstimates,
} from './estimate';
import { addAiLog, AI_XP, askedFor, deleteAiLog, lastChoice, markNoAi } from './store';

const log = (p: Partial<AiLog> = {}): AiLog => ({ at: 0, tool: 'claude', intensity: 'trochu', tags: [], level: 2, ...p });

describe('úroveň podle MPR 4/2026', () => {
  it('text = 3, nápady a zdroje = 2, jen korektura = 1, bez štítku 2', () => {
    expect(levelFor(['korektura'])).toBe(1);
    expect(levelFor(['korektura', 'zdroje'])).toBe(2);
    expect(levelFor(['napady', 'text'])).toBe(3);
    expect(levelFor([])).toBe(2);
  });
});

describe('odhad tokenů', () => {
  it('Claude „trochu“ = 4 zprávy z presetu (kalibrace z exportu)', () => {
    expect(logTokens(log())).toEqual({ freshIn: 22_000, cachedIn: 680_000, out: 7_200, exact: false });
  });
  it('štítky násobí, při víc štítcích platí největší násobek', () => {
    const t = logTokens(log({ tags: ['zdroje', 'korektura'] }));
    expect(t.freshIn).toBe(55_000); // 2,5× ze zdrojů
    expect(t.cachedIn).toBe(1_700_000); // 2,5× ze zdrojů
    expect(t.out).toBe(9_360); // 1,3× ze zdrojů (víc než 1,2× z korektury)
  });
  it('ručně zadané tokeny mají přednost a nemají rozpětí', () => {
    const t = logTokens(log({ tokensIn: 1000, tokensOut: 500 }));
    expect(t).toEqual({ freshIn: 1000, cachedIn: 0, out: 500, exact: true });
    const e = estimateLog(log({ tokensIn: 1000, tokensOut: 500 }));
    expect(e.tokens.low).toBe(1500);
    expect(e.tokens.high).toBe(1500);
  });
});

describe('cena, energie, CO₂ a voda', () => {
  const e = estimateLog(log());
  it('cena přes API podle ceníku Opus 5.5 ($4 / $0,20 cache / $20)', () => {
    // 22 tis. × $4 + 680 tis. × $0,20 + 7,2 tis. × $20 (za milion)
    expect(e.usd.mid).toBeCloseTo(0.368, 6);
    expect(e.czk.mid).toBeCloseTo(0.368 * AI_CONFIG.fx.usdCzk, 6);
    expect(e.usd.low).toBeCloseTo(0.184, 6);
    expect(e.usd.high).toBeCloseTo(0.736, 6);
  });
  it('energie: nízký odhad < střední < vysoký', () => {
    expect(e.wh.mid).toBeCloseTo(22 * 0.22 + 680 * 0.022 + 7.2 * 1.4, 6); // 29,88
    expect(e.wh.low).toBeCloseTo((22 * 0.12 + 680 * 0.006 + 7.2 * 0.6) * 0.5, 6);
    expect(e.wh.high).toBeCloseTo((22 * 0.4 + 680 * 0.1 + 7.2 * 3.2) * 2, 6);
  });
  it('CO₂ podle mixu datacenter poskytovatele, volitelně ČR / EU / vlastní', () => {
    expect(e.gCo2.mid).toBeCloseTo((29.88 * 287) / 1000, 6);
    const cz = estimateLog(log(), AI_CONFIG, 'cz');
    expect(cz.gCo2.mid).toBeCloseTo((29.88 * 450) / 1000, 6);
    expect(gridIntensity('gemini', 'provider')).toBe(375);
    expect(gridIntensity('claude', 'custom', AI_CONFIG, 100)).toBe(100);
    expect(gridIntensity('claude', 'custom', AI_CONFIG, Number.NaN)).toBe(287);
  });
  it('voda: střední jen chlazení, vysoký i výroba elektřiny', () => {
    expect(e.mlWater.mid).toBeCloseTo(29.88 * 0.15, 6);
    expect(e.mlWater.high).toBeCloseTo(e.wh.high * (0.15 + 5.11), 6);
  });
  it('součet záznamů', () => {
    const s = sumEstimates([e, e]);
    expect(s.wh.mid).toBeCloseTo(59.76, 6);
    expect(sumEstimates([]).wh.high).toBe(0);
  });
});

describe('předplatné, srovnání a úpravy', () => {
  it('poměrná část předplatného za týden', () => {
    const week = subscriptionFor(7, ['claude', 'gemini']);
    expect(week).toBeCloseTo(((529 + 149.99) * 7) / (365.25 / 12), 6);
  });
  it('strom pohltí ~22 kg CO₂ za rok → minuty', () => {
    const c = compare(100, 0.0419, 250);
    expect(c.treeMinutes).toBeCloseTo(1, 1);
    expect(c.kettles).toBe(1);
    expect(c.glasses).toBe(1);
    expect(c.ledMinutes).toBe(600);
  });
  it('úpravy z Nastavení se promítnou, neplatné se ignorují, základ zůstane', () => {
    const cfg = applyOverrides(AI_CONFIG, {
      usdCzk: 25,
      subscriptions: { gemini: 0, claude: -5 },
      prices: { 'claude-opus-5-5': { output: 10, input: Number.NaN } },
    });
    expect(cfg.fx.usdCzk).toBe(25);
    expect(cfg.tools.gemini.subscription.czkPerMonth).toBe(0);
    expect(cfg.tools.claude.subscription.czkPerMonth).toBe(529);
    expect(cfg.models['claude-opus-5-5'].usdPerMTok).toEqual({ input: 4, cacheRead: 0.2, output: 10 });
    expect(AI_CONFIG.fx.usdCzk).toBe(21.71);
  });
  it('každý zdroj v konfiguraci existuje', () => {
    const ids = new Set(Object.keys(AI_CONFIG.sources));
    const used = [
      AI_CONFIG.fx.source,
      ...Object.values(AI_CONFIG.models).map((m) => m.source),
      ...Object.values(AI_CONFIG.tools).map((t) => t.subscription.source),
      ...Object.values(AI_CONFIG.grids).map((g) => g.source),
      ...AI_CONFIG.energyWhPer1kTokens.sources,
      ...AI_CONFIG.water.sources,
      ...AI_CONFIG.compare.sources,
    ];
    for (const s of used) expect(ids.has(s), s).toBe(true);
  });
});

describe('záznamy v databázi', () => {
  let d: YggdrasilDB;
  let n = 0;
  beforeEach(() => {
    d = new YggdrasilDB(`ai-test-${n++}`);
  });

  it('záznam doplní úroveň, připíše +5 XP a poznamená sezení', async () => {
    const id = await addAiLog({ tool: 'claude', intensity: 'hodne', tags: ['text', 'napady'], sessionId: 7, at: 1000 }, d);
    const saved = await d.aiLogs.get(id);
    expect(saved?.level).toBe(3);
    expect(saved?.tags).toEqual(['napady', 'text']);
    expect((await d.xp.toArray()).map((x) => [x.amount, x.ref])).toEqual([[AI_XP, `ai:${id}`]]);
    expect(await askedFor(7, d)).toBe('ai');
    expect(await lastChoice(d)).toEqual({ tool: 'claude', tags: ['napady', 'text'] });
  });

  it('smazání odebere i XP', async () => {
    const id = await addAiLog({ tool: 'gemini', intensity: 'trochu', tags: [] }, d);
    await deleteAiLog(id, d);
    expect(await d.aiLogs.count()).toBe(0);
    expect(await d.xp.count()).toBe(0);
  });

  it('„bez AI“ nic nepřipíše, jen zodpoví sezení', async () => {
    await markNoAi(3, d);
    expect(await askedFor(3, d)).toBe('zadne');
    expect(await askedFor(4, d)).toBeUndefined();
    expect(await d.xp.count()).toBe(0);
  });

  it('nesmyslný počet tokenů neuloží', async () => {
    await expect(addAiLog({ tool: 'claude', intensity: 'trochu', tags: [], tokensIn: -1 }, d)).rejects.toThrow();
    expect(await d.aiLogs.count()).toBe(0);
  });
});

describe('odolnost vůči neznámým hodnotám (záloha z novější verze)', () => {
  it('neznámý štítek a intenzita appku neshodí', () => {
    const log = { at: 1, tool: 'claude', intensity: 'extremne', tags: ['preklad', 'zdroje'], level: 2 } as unknown as AiLog;
    const t = logTokens(log);
    const known = logTokens({ at: 1, tool: 'claude', intensity: 'trochu', tags: ['zdroje'], level: 2 });
    expect(t).toEqual(known);
  });
});
