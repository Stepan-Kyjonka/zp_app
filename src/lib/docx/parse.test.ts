import { describe, expect, it } from 'vitest';
import { countCitations } from './citations';
import { makeDocx, type FixtureBlock } from './fixture';
import { countWords, hashText, parseDocx } from './parse';
import { calibrate, templatePages } from '../pages';

/** Dokument ve struktuře šablony OPF */
const THESIS: FixtureBlock[] = [
  { style: 'Nnadpis', text: 'Obsah' },
  { style: 'Obsah1', text: 'Úvod 7' },
  { style: 'Obsah1', text: '1 Teoretická východiska 9' },
  { text: 'Abstrakt, který do těla nepatří.' },
  { style: 'Nnadpis', text: 'Úvod' },
  { text: 'Cílem práce je zhodnotit komunikaci (Machková, 2021, s. 40).' },
  { style: 'Nadpis1', text: 'Teoretická východiska' },
  { style: 'Nadpis2', text: 'Komunikační proces' },
  { text: 'Podle Kotler et al. (2019) je komunikace proces.', footnote: true },
  { text: 'Obrázek níže.', image: true },
  { style: 'Nadpis3', text: 'Online reklama' },
  { table: ['Kanál', 'CPC'] },
  { text: 'Druhý odstavec (Machková & Machek, 2021; Meta, 2025).' },
  { style: 'Nadpis1', text: 'Vybraná firma' },
  { text: 'Data za 2. pololetí 2026 (1. 7.–31. 12. 2026) nejsou citace.', fallbackImage: true },
  { text: 'Text s textovým polem.', textbox: 'Popisek v obrázku' },
  { text: 'Upravený odstavec', deleted: ' smazaný text navíc' },
  { style: 'Nnadpis', text: 'Závěr' },
  { text: 'Shrnutí práce.' },
  { style: 'Nnadpis', text: 'Seznam použité literatury' },
  { style: 'Literatura', text: 'Kotler, P. (2019). Marketing.' },
  { style: 'Literatura', text: 'Machková, H. (2021). Mezinárodní marketing.' },
  { style: 'Nnadpis', text: 'Seznam příloh' },
  { style: 'Ploha', text: 'Ukázky reklam' },
  { text: 'Text přílohy se nepočítá.' },
];

describe('parseDocx – struktura šablony OPF', () => {
  const stats = parseDocx(makeDocx(THESIS, { pages: 48, words: 9654 }));

  it('rozdělí tělo na Úvod, kapitoly a Závěr', () => {
    expect(stats.sections.map((s) => s.key)).toEqual(['uvod', 'k1', 'k2', 'zaver']);
    expect(stats.sections.map((s) => s.title)).toEqual(['Úvod', 'Teoretická východiska', 'Vybraná firma', 'Závěr']);
  });

  it('přeskočí obsah, abstrakt, literaturu a přílohy', () => {
    const all = stats.sections.flatMap((s) => s.subheadings.map((h) => h.title));
    expect(all).toEqual(['Komunikační proces', 'Online reklama']);
    expect(stats.body.words).toBe(
      countWords('Cílem práce je zhodnotit komunikaci (Machková, 2021, s. 40).') +
        countWords('Podle Kotler et al. (2019) je komunikace proces.') +
        countWords('Obrázek níže.') +
        countWords('Druhý odstavec (Machková & Machek, 2021; Meta, 2025).') +
        countWords('Data za 2. pololetí 2026 (1. 7.–31. 12. 2026) nejsou citace.') +
        countWords('Text s textovým polem.') +
        countWords('Upravený odstavec') +
        countWords('Shrnutí práce.'),
    );
  });

  it('počítá literaturu, přílohy, poznámky, obrázky a tabulky', () => {
    expect(stats.references).toBe(2);
    expect(stats.appendices).toBe(1);
    expect(stats.body.footnotes).toBe(1);
    const k1 = stats.sections[1];
    expect(k1.figures).toBe(1);
    expect(k1.tables).toBe(1);
    // mc:Fallback se nepočítá dvakrát; textové pole je 1 obrázek
    expect(stats.sections[2].figures).toBe(2);
  });

  it('nečte text z textových polí ani smazaný text', () => {
    expect(stats.sections.map((s) => s.title)).not.toContain('Popisek v obrázku');
    const k2 = stats.sections[2];
    expect(k2.chars).toBe(
      'Data za 2. pololetí 2026 (1. 7.–31. 12. 2026) nejsou citace.'.length +
        'Text s textovým polem.'.length +
        'Upravený odstavec'.length,
    );
  });

  it('počítá citace autor–rok', () => {
    expect(stats.sections[0].citations).toBe(1);
    expect(stats.sections[1].citations).toBe(3);
    expect(stats.sections[2].citations).toBe(0);
    expect(stats.body.citations).toBe(4);
  });

  it('čte kontrolní hodnoty Wordu a vrací otisky odstavců', () => {
    expect(stats.wordApp).toEqual({ pages: 48, words: 9654, charsWithSpaces: 999, editMinutes: 480 });
    expect(stats.paragraphHashes).toHaveLength(8);
    expect(stats.warnings).toEqual([]);
  });
});

describe('parseDocx – odolnost', () => {
  it('bez Úvodu začne tělo první kapitolou a upozorní', () => {
    const s = parseDocx(makeDocx([{ style: 'Nadpis1', text: 'Kapitola' }, { text: 'Text.' }]));
    expect(s.sections.map((x) => x.key)).toEqual(['k1']);
    expect(s.warnings.join(' ')).toMatch(/Úvod/);
    expect(s.warnings.join(' ')).toMatch(/Závěr/);
  });

  it('prázdný dokument nespadne', () => {
    const s = parseDocx(makeDocx([]));
    expect(s.sections).toEqual([]);
    expect(s.warnings.length).toBeGreaterThan(0);
  });

  it('jiný soubor než Word odmítne srozumitelně', () => {
    expect(() => parseDocx(new Uint8Array([1, 2, 3]))).toThrow();
  });
});

describe('citace', () => {
  it.each([
    ['(Machková, 2021, s. 40)', 1],
    ['(Machková & Machek, 2021, s. 18)', 1],
    ['(Kotler et al., 2019; Machková, 2021)', 2],
    ['Machková (2021, s. 40) uvádí', 1],
    ['Kotler et al. (2019) uvádí', 1],
    ['(Meta, b. r.)', 1],
    ['(viz kapitola 3)', 0],
    ['(2. pololetí 2026)', 0],
    ['v roce (2026)', 0],
    ['(A. Nováková, osobní komunikace, 20. 1. 2027)', 1],
  ])('%s → %i', (text, n) => {
    expect(countCitations(text)).toBe(n);
  });
});

describe('otisky a slova', () => {
  it('otisk ignoruje rozdíly v mezerách, ne v textu', () => {
    expect(hashText('Ahoj  světe ')).toBe(hashText('Ahoj světe'));
    expect(hashText('Ahoj světe')).not.toBe(hashText('Ahoj světě'));
  });
  it('slova: počítá tokeny s písmenem nebo číslicí (samotná pomlčka a % ne)', () => {
    expect(countWords('A/B test – 65 % (Meta, 2025)')).toBe(5);
  });
});

describe('strany šablony a kalibrace', () => {
  const body = { words: 0, chars: 38000, citations: 0, footnotes: 0, figures: 3, tables: 2 };
  it('kalibrace dopočítá znaky na stranu', () => {
    const cal = calibrate(body, 21.6)!;
    // 21,6 − 3×0,33 − 2×0,3 = 20,01 stran textu → ~1899 znaků/stranu
    expect(cal.charsPerPage).toBe(1899);
    expect(templatePages(body, cal)).toBeCloseTo(21.6, 1);
  });
  it('nesmyslná kalibrace se odmítne', () => {
    expect(calibrate(body, 0)).toBeUndefined();
    expect(calibrate(body, 1)).toBeUndefined();
    expect(calibrate(body, 400)).toBeUndefined();
  });
});
