import { describe, expect, it } from 'vitest';
import type { AiLog } from '../types';
import { apaReferences, declarationFacts, declarationText, joinCs } from './declaration';

const L = (p: Partial<AiLog>): AiLog => ({ at: new Date(2026, 9, 8).getTime(), tool: 'claude', intensity: 'trochu', tags: ['napady'], level: 2, ...p });

describe('podklad k deklaraci AI', () => {
  it('bez záznamů prázdný text', () => {
    expect(declarationText(declarationFacts([]))).toBe('');
  });

  it('fakta: období, nástroje, štítky, úrovně', () => {
    const f = declarationFacts([
      L({ at: new Date(2026, 10, 29).getTime(), tool: 'gemini', tags: ['korektura'], level: 1 }),
      L({ tags: ['zdroje'] }),
      L({ tags: ['text'], level: 3, at: new Date(2026, 9, 20).getTime() }),
    ]);
    expect(f.count).toBe(3);
    expect(f.levels).toEqual([1, 1, 1]);
    expect(f.tools).toEqual([{ tool: 'claude', count: 2 }, { tool: 'gemini', count: 1 }]);
    expect(f.researchPlugins).toBe(true);
    expect(f.level3).toHaveLength(1);
    expect(new Date(f.from!).getDate()).toBe(8);
  });

  it('text bez úrovně 3 a s ní', () => {
    const t0 = declarationText(declarationFacts([L({}), L({ tool: 'gemini', tags: ['korektura'], level: 1 })]));
    expect(t0).toContain('v období od 8. 10. 2026 do 8. 10. 2026');
    expect(t0).toContain('s hledáním nápadů a připomínkami ke struktuře textu a s jazykovou a formální kontrolou');
    expect(t0).toContain('Claude (Anthropic, model Claude Opus 5.5) a Gemini (Google)');
    expect(t0).toContain('nejsou převzaté ani parafrázované');
    expect(t0).not.toMatch(/[—*#]/);

    const t3 = declarationText(declarationFacts([L({}), L({ tags: ['text'], level: 3 }), L({ tags: ['text'], level: 3 })]));
    expect(t3).toContain('Na 2 místech text vychází');
    expect(t3).toContain('Tato místa jsou označená');
    const t1 = declarationText(declarationFacts([L({ tags: ['text'], level: 3 })]));
    expect(t1).toContain('Na jednom místě');
  });

  it('výčet a literatura', () => {
    expect(joinCs(['a', 'b', 'c'])).toBe('a, b a c');
    expect(joinCs(['a'])).toBe('a');
    expect(apaReferences(declarationFacts([L({})]), 2026)).toEqual(['Anthropic. (2026). Claude (verze Opus 5.5) [Velký jazykový model]. https://claude.ai']);
  });
});
