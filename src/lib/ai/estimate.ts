/**
 * Odhady AI z jednoho klepnutí: tokeny, cena přes API, energie, CO₂e a voda.
 * Všechno je rozpětí (nízký – střední – vysoký odhad), protože studie se liší řádově.
 * Nic se neukládá: odhad se počítá vždy znovu z aktuální konfigurace,
 * takže oprava čísla v Nastavení přepočítá i staré záznamy.
 */
import BASE from './ai-config.json';
import type { AiLog, AiTag } from '../types';

export type AiConfig = typeof BASE;
export type ToolId = keyof AiConfig['tools'];
export type GridChoice = 'provider' | 'cz' | 'eu' | 'custom';

export const AI_CONFIG: AiConfig = BASE;

export interface Range {
  low: number;
  mid: number;
  high: number;
}

/** Uživatelské úpravy konfigurace (ukládají se do kv `aiOverrides`) */
export interface AiOverrides {
  usdCzk?: number;
  grid?: GridChoice;
  customGPerKwh?: number;
  subscriptions?: Partial<Record<ToolId, number>>;
  prices?: Partial<Record<string, Partial<{ input: number; cacheRead: number; output: number }>>>;
}

/** Konfigurace po promítnutí úprav. Neplatné hodnoty (≤ 0, NaN) se ignorují. */
export function applyOverrides(base: AiConfig, o: AiOverrides | undefined): AiConfig {
  const cfg: AiConfig = structuredClone(base);
  if (!o) return cfg;
  const ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;
  if (ok(o.usdCzk)) cfg.fx.usdCzk = o.usdCzk;
  for (const [tool, czk] of Object.entries(o.subscriptions ?? {})) {
    const t = cfg.tools[tool as ToolId];
    if (t && (ok(czk) || czk === 0)) t.subscription.czkPerMonth = czk;
  }
  for (const [model, p] of Object.entries(o.prices ?? {})) {
    const m = (cfg.models as Record<string, { usdPerMTok: { input: number; cacheRead: number; output: number } }>)[model];
    if (!m || !p) continue;
    if (ok(p.input)) m.usdPerMTok.input = p.input;
    if (ok(p.cacheRead)) m.usdPerMTok.cacheRead = p.cacheRead;
    if (ok(p.output)) m.usdPerMTok.output = p.output;
  }
  return cfg;
}

export function isToolId(t: string, cfg: AiConfig = AI_CONFIG): t is ToolId {
  return t in cfg.tools;
}

/** Úroveň podle MPR 4/2026: korektura 1, nápady a zdroje 2, převzatý / parafrázovaný text 3. Bez štítku 2. */
export function levelFor(tags: AiTag[]): 1 | 2 | 3 {
  if (tags.includes('text')) return 3;
  if (tags.includes('napady') || tags.includes('zdroje')) return 2;
  if (tags.includes('korektura')) return 1;
  return 2;
}

export interface TokenSplit {
  freshIn: number;
  cachedIn: number;
  out: number;
  /** Tokeny zadané ručně – rozpětí se u nich nepočítá */
  exact: boolean;
}

/** Odhad tokenů jednoho záznamu (střední hodnota). */
export function logTokens(log: AiLog, cfg: AiConfig = AI_CONFIG): TokenSplit {
  if (log.tokensIn !== undefined || log.tokensOut !== undefined) {
    return { freshIn: log.tokensIn ?? 0, cachedIn: log.tokensCached ?? 0, out: log.tokensOut ?? 0, exact: true };
  }
  const tool = isToolId(log.tool, cfg) ? cfg.tools[log.tool] : cfg.tools.claude;
  // Neznámá intenzita nebo štítek (např. ze zálohy novější verze) appku neshodí
  const p = tool.presets[log.intensity] ?? tool.presets.trochu;
  const f = { freshIn: 1, cachedIn: 1, out: 1 };
  for (const tag of log.tags) {
    const tf = cfg.tagFactors[tag];
    if (!tf) continue;
    f.freshIn = Math.max(f.freshIn, tf.freshIn);
    f.cachedIn = Math.max(f.cachedIn, tf.cachedIn);
    f.out = Math.max(f.out, tf.out);
  }
  return {
    freshIn: Math.round(p.messages * p.freshIn * f.freshIn),
    cachedIn: Math.round(p.messages * p.cachedIn * f.cachedIn),
    out: Math.round(p.messages * p.out * f.out),
    exact: false,
  };
}

export interface Estimate {
  tokens: Range;
  usd: Range;
  czk: Range;
  wh: Range;
  gCo2: Range;
  mlWater: Range;
}

export const ZERO_RANGE: Range = { low: 0, mid: 0, high: 0 };
export const ZERO_ESTIMATE: Estimate = {
  tokens: ZERO_RANGE,
  usd: ZERO_RANGE,
  czk: ZERO_RANGE,
  wh: ZERO_RANGE,
  gCo2: ZERO_RANGE,
  mlWater: ZERO_RANGE,
};

/** Uhlíková intenzita elektřiny (g CO₂e / kWh) pro nástroj podle volby. */
export function gridIntensity(tool: ToolId, choice: GridChoice, cfg: AiConfig = AI_CONFIG, custom?: number): number {
  if (choice === 'cz') return cfg.grids.cz.gPerKwh;
  if (choice === 'eu') return cfg.grids.eu.gPerKwh;
  if (choice === 'custom' && custom !== undefined && Number.isFinite(custom) && custom >= 0) return custom;
  return cfg.grids[cfg.tools[tool].grid as keyof AiConfig['grids']].gPerKwh;
}

export function estimateLog(log: AiLog, cfg: AiConfig = AI_CONFIG, grid: GridChoice = 'provider', customG?: number): Estimate {
  const toolId: ToolId = isToolId(log.tool, cfg) ? log.tool : 'claude';
  const tool = cfg.tools[toolId];
  const t = logTokens(log, cfg);
  const rLow = t.exact ? 1 : cfg.tokenRange.low;
  const rHigh = t.exact ? 1 : cfg.tokenRange.high;
  const total = t.freshIn + t.cachedIn + t.out;

  const price = (cfg.models as Record<string, { usdPerMTok: { input: number; cacheRead: number; output: number } }>)[tool.model].usdPerMTok;
  const usdMid = (t.freshIn * price.input + t.cachedIn * price.cacheRead + t.out * price.output) / 1e6;

  const e = cfg.energyWhPer1kTokens;
  const whAt = (lvl: keyof Range, factor: number) =>
    ((t.freshIn * e.inputFresh[lvl] + t.cachedIn * e.inputCached[lvl] + t.out * e.output[lvl]) / 1000) * factor;
  const wh: Range = { low: whAt('low', rLow), mid: whAt('mid', 1), high: whAt('high', rHigh) };

  const g = gridIntensity(toolId, grid, cfg, customG);
  const onsite = cfg.water.onsiteLPerKwh[tool.waterOnsite as keyof AiConfig['water']['onsiteLPerKwh']];
  // l/kWh = ml/Wh
  const water: Range = {
    low: wh.low * onsite,
    mid: wh.mid * onsite,
    high: wh.high * (onsite + cfg.water.offsiteLPerKwh),
  };

  return {
    tokens: { low: total * rLow, mid: total, high: total * rHigh },
    usd: { low: usdMid * rLow, mid: usdMid, high: usdMid * rHigh },
    czk: { low: usdMid * rLow * cfg.fx.usdCzk, mid: usdMid * cfg.fx.usdCzk, high: usdMid * rHigh * cfg.fx.usdCzk },
    wh,
    gCo2: { low: (wh.low * g) / 1000, mid: (wh.mid * g) / 1000, high: (wh.high * g) / 1000 },
    mlWater: water,
  };
}

const addR = (a: Range, b: Range): Range => ({ low: a.low + b.low, mid: a.mid + b.mid, high: a.high + b.high });

export function sumEstimates(list: Estimate[]): Estimate {
  return list.reduce(
    (acc, x) => ({
      tokens: addR(acc.tokens, x.tokens),
      usd: addR(acc.usd, x.usd),
      czk: addR(acc.czk, x.czk),
      wh: addR(acc.wh, x.wh),
      gCo2: addR(acc.gCo2, x.gCo2),
      mlWater: addR(acc.mlWater, x.mlWater),
    }),
    ZERO_ESTIMATE,
  );
}

/** Kolik předplatné stojí za dané období (poměrná část měsíční ceny). */
export function subscriptionFor(days: number, tools: ToolId[], cfg: AiConfig = AI_CONFIG): number {
  const DAYS_PER_MONTH = 365.25 / 12;
  return tools.reduce((a, t) => a + (cfg.tools[t].subscription.czkPerMonth * days) / DAYS_PER_MONTH, 0);
}

export interface Comparison {
  /** Minuty, za které vzrostlý strom pohltí tolik CO₂ */
  treeMinutes: number;
  kettles: number;
  carKm: number;
  phones: number;
  ledMinutes: number;
  glasses: number;
}

/** Srovnání z přírody a běžného života ze středního odhadu. */
export function compare(wh: number, gCo2: number, mlWater: number, cfg: AiConfig = AI_CONFIG): Comparison {
  const c = cfg.compare;
  const treeGPerMin = (c.treeKgPerYear * 1000) / (365 * 24 * 60);
  return {
    treeMinutes: gCo2 / treeGPerMin,
    kettles: wh / c.kettleWh,
    carKm: gCo2 / c.carGPerKm,
    phones: wh / c.phoneWh,
    ledMinutes: (wh / c.ledW) * 60,
    glasses: mlWater / c.glassMl,
  };
}
