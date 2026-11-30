/**
 * Podklad pro přílohu „Deklarace využití AI“ (MPR 4/2026 + PD 3/2024).
 * Čisté funkce: z nasbíraných záznamů AI složí fakta a pracovní návrh textu.
 * Návrh je jen podklad: znění je potřeba porovnat s doporučeným zněním
 * z čl. 4 odst. 3 MPR 4/2026 a upravit.
 * Text je psaný bez rodu v minulém čase (sedí na kohokoli).
 */
import type { AiLog, AiTag, AiTool } from '../types';

export const TOOL_NAME: Record<AiTool, string> = {
  claude: 'Claude (Anthropic, model Claude Opus 5.5)',
  gemini: 'Gemini (Google)',
  elicit: 'Elicit',
  scispace: 'SciSpace',
  consensus: 'Consensus',
  jine: 'jiný nástroj',
};

/** Účel podle štítku (úroveň 3 = štítek „text“ se popisuje zvlášť) */
const PURPOSE: Record<Exclude<AiTag, 'text'>, string> = {
  napady: 's hledáním nápadů a připomínkami ke struktuře textu',
  zdroje: 's vyhledáváním a tříděním odborných zdrojů',
  korektura: 's jazykovou a formální kontrolou textu a citací',
};

export interface DeclarationFacts {
  count: number;
  from?: number;
  to?: number;
  tools: { tool: AiTool; count: number }[];
  tags: { tag: AiTag; count: number }[];
  levels: [number, number, number];
  /** Záznamy úrovně 3 (od nejstaršího) – ke každému patří poznámka pod čarou a citace */
  level3: AiLog[];
  /** Claude se štítkem „zdroje“ = rešerše přes rozšíření Elicit, SciSpace, Consensus */
  researchPlugins: boolean;
}

export function declarationFacts(logs: AiLog[]): DeclarationFacts {
  const sorted = [...logs].sort((a, b) => a.at - b.at);
  const count = (pred: (l: AiLog) => boolean) => sorted.filter(pred).length;
  const toolIds = [...new Set(sorted.map((l) => l.tool))];
  const tagIds: AiTag[] = ['napady', 'zdroje', 'korektura', 'text'];
  return {
    count: sorted.length,
    from: sorted[0]?.at,
    to: sorted[sorted.length - 1]?.at,
    tools: toolIds.map((tool) => ({ tool, count: count((l) => l.tool === tool) })).sort((a, b) => b.count - a.count),
    tags: tagIds.map((tag) => ({ tag, count: count((l) => l.tags.includes(tag)) })).filter((t) => t.count > 0),
    levels: [1, 2, 3].map((lv) => count((l) => l.level === lv)) as [number, number, number],
    level3: sorted.filter((l) => l.level === 3),
    researchPlugins: sorted.some((l) => l.tool === 'claude' && l.tags.includes('zdroje')),
  };
}

const date = (ms: number) => new Date(ms).toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric' });

/** Výčet „a, b a c“ */
export function joinCs(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} a ${items[items.length - 1]}`;
}

function toolList(f: DeclarationFacts): string {
  return joinCs(
    f.tools.map(({ tool }) => (tool === 'claude' && f.researchPlugins ? `${TOOL_NAME.claude} s rozšířeními Elicit, SciSpace a Consensus pro rešerši zdrojů` : TOOL_NAME[tool])),
  );
}

/** Pracovní návrh textu přílohy (prostý text pro Word, bez Markdownu) */
export function declarationText(f: DeclarationFacts): string {
  if (!f.count) return '';
  const out: string[] = [];
  const period = f.from && f.to ? ` v období od ${date(f.from)} do ${date(f.to)}` : '';
  const purposes = f.tags.filter((t) => t.tag !== 'text').map((t) => PURPOSE[t.tag as Exclude<AiTag, 'text'>]);
  out.push(
    `Při zpracování diplomové práce${period} mi nástroje umělé inteligence pomáhaly${purposes.length ? ` ${joinCs(purposes)}` : ''}. ` +
      `Konkrétně šlo o ${toolList(f)}.`,
  );

  const n = f.level3.length;
  if (n === 0) {
    out.push('Text kapitol je mou vlastní prací. Výstupy umělé inteligence v něm nejsou převzaté ani parafrázované.');
  } else {
    const mist = n === 1 ? 'jednom místě' : `${n} místech`;
    out.push(
      `Text kapitol je mou vlastní prací. Na ${mist} text vychází z výstupu nástroje umělé inteligence (převzetí nebo parafráze). ` +
        `${n === 1 ? 'Toto místo je označené' : 'Tato místa jsou označená'} poznámkou pod čarou s uvedením nástroje, účelu a zadání a nástroj je uvedený v seznamu literatury.`,
    );
  }
  out.push('Za obsah práce, správnost údajů a výběr zdrojů odpovídám.');
  return out.join('\n\n');
}

/** Návrh položky do seznamu literatury (APA 7, software) – ověřit podle úpravy SU OPF */
export function apaReferences(f: DeclarationFacts, year: number): string[] {
  const out: string[] = [];
  if (f.tools.some((t) => t.tool === 'claude')) out.push(`Anthropic. (${year}). Claude (verze Opus 5.5) [Velký jazykový model]. https://claude.ai`);
  if (f.tools.some((t) => t.tool === 'gemini')) out.push(`Google. (${year}). Gemini [Velký jazykový model]. https://gemini.google.com`);
  return out;
}
