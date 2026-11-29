/**
 * Parser .docx bez DOM (běží ve Web Workeru i v Node testech).
 *
 * .docx je ZIP s XML. Čteme:
 *  - word/styles.xml   → které styly jsou nadpisy (úroveň osnovy, i přes basedOn)
 *  - word/document.xml → odstavce, styly, text, poznámky, obrázky, tabulky
 *  - docProps/app.xml  → kontrolní hodnoty Wordu (strany, slova)
 *
 * Tělo práce = od nadpisu „Úvod“ po konec oddílu „Závěr“.
 * Text práce se NEUKLÁDÁ – vrací se jen čísla, nadpisy a otisky odstavců.
 */
import { unzipSync } from 'fflate';
import type { DocStats, SectionStats } from '../types';
import { countCitations } from './citations';

interface StyleInfo {
  name: string;
  basedOn?: string;
  outline?: number;
}

/** Jeden blok dokumentu v pořadí čtení */
type Block =
  | { t: 'p'; style?: string; outline?: number; text: string; footnotes: number; figures: number; inTable: boolean }
  | { t: 'tbl' };

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function decodeXml(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-z]+);/g, (m, e: string) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENTITIES[e] ?? m;
  });
}

function attr(tag: string, name: string): string | undefined {
  const m = tag.match(new RegExp(`${name}="([^"]*)"`));
  return m ? decodeXml(m[1]) : undefined;
}

export function parseStyles(xml: string): Map<string, StyleInfo> {
  const map = new Map<string, StyleInfo>();
  const re = /<w:style\b([^>]*)>([\s\S]*?)<\/w:style>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const id = attr(m[1], 'w:styleId');
    if (!id) continue;
    const body = m[2];
    const name = body.match(/<w:name w:val="([^"]*)"/)?.[1] ?? id;
    const basedOn = body.match(/<w:basedOn w:val="([^"]*)"/)?.[1];
    const ol = body.match(/<w:pPr>[\s\S]*?<w:outlineLvl w:val="(\d+)"/)?.[1];
    map.set(id, { name: decodeXml(name), basedOn, outline: ol !== undefined ? Number(ol) : undefined });
  }
  return map;
}

function styleOutline(styles: Map<string, StyleInfo>, id: string | undefined, depth = 0): number | undefined {
  if (!id || depth > 12) return undefined;
  const s = styles.get(id);
  if (!s) return undefined;
  return s.outline ?? styleOutline(styles, s.basedOn, depth + 1);
}

/**
 * Projde document.xml jako proud značek. Přeskakuje:
 *  - mc:Fallback (duplicitní kopie obrázků pro staré Wordy),
 *  - obsah textových polí (w:txbxContent) – popisky uvnitř obrázků,
 *  - smazaný text (w:delText se nečte).
 */
export function readBlocks(xml: string): Block[] {
  const blocks: Block[] = [];
  const tagRe = /<(\/?)([a-zA-Z]+:[a-zA-Z]+)([^>]*?)(\/?)>/g;
  let p: Extract<Block, { t: 'p' }> | null = null;
  let tableDepth = 0;
  let fallback = 0;
  let txbx = 0;
  let inText = false;
  let textStart = 0;
  let pDepth = 0; // vnořené odstavce (textová pole)
  let m: RegExpExecArray | null;

  while ((m = tagRe.exec(xml))) {
    const [, close, name, rest, selfClose] = m;
    const isClose = close === '/';

    if (name === 'mc:Fallback') {
      if (!selfClose) fallback += isClose ? -1 : 1;
      continue;
    }
    if (fallback > 0) continue;

    if (name === 'w:txbxContent') {
      if (!selfClose) txbx += isClose ? -1 : 1;
      continue;
    }

    if (name === 'w:t') {
      if (isClose) {
        if (inText && p && txbx === 0 && pDepth === 1) p.text += decodeXml(xml.slice(textStart, m.index));
        inText = false;
      } else if (!selfClose) {
        inText = true;
        textStart = tagRe.lastIndex;
      }
      continue;
    }
    if (txbx > 0 && name !== 'w:p') continue;

    switch (name) {
      case 'w:p':
        if (selfClose) {
          if (pDepth === 0) blocks.push({ t: 'p', text: '', footnotes: 0, figures: 0, inTable: tableDepth > 0 });
        } else if (!isClose) {
          pDepth++;
          if (pDepth === 1) p = { t: 'p', text: '', footnotes: 0, figures: 0, inTable: tableDepth > 0 };
        } else {
          if (pDepth === 1 && p) blocks.push(p);
          pDepth = Math.max(0, pDepth - 1);
          if (pDepth === 0) p = null;
        }
        break;
      case 'w:pStyle':
        if (p && pDepth === 1 && txbx === 0) p.style = attr(rest, 'w:val');
        break;
      case 'w:outlineLvl':
        if (p && pDepth === 1 && txbx === 0) p.outline = Number(attr(rest, 'w:val'));
        break;
      case 'w:tab':
      case 'w:br':
      case 'w:cr':
        if (p && pDepth === 1 && txbx === 0 && !isClose) p.text += ' ';
        break;
      case 'w:noBreakHyphen':
        if (p && pDepth === 1) p.text += '-';
        break;
      case 'w:footnoteReference':
        if (p && pDepth === 1) p.footnotes++;
        break;
      case 'w:drawing':
      case 'w:pict':
        if (p && !isClose && txbx === 0) p.figures++;
        break;
      case 'w:tbl':
        if (!isClose && !selfClose) {
          if (tableDepth === 0) blocks.push({ t: 'tbl' });
          tableDepth++;
        } else if (isClose) {
          tableDepth = Math.max(0, tableDepth - 1);
        }
        break;
    }
  }
  return blocks;
}

/** Normalizace pro porovnání nadpisů (bez diakritiky, malá písmena) */
export function norm(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Slova: tokeny oddělené mezerou, které obsahují písmeno nebo číslici (jako Word). */
export function countWords(text: string): number {
  let n = 0;
  for (const tok of text.split(/\s+/)) if (/[\p{L}\p{N}]/u.test(tok)) n++;
  return n;
}

/** FNV-1a 32 bit – otisk odstavce (z otisku nejde text zpětně získat). */
export function hashText(text: string): string {
  let h = 0x811c9dc5;
  const s = text.replace(/\s+/g, ' ').trim();
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

function parseAppXml(xml: string | undefined): DocStats['wordApp'] {
  if (!xml) return {};
  const num = (tag: string) => {
    const v = xml.match(new RegExp(`<${tag}>(\\d+)</${tag}>`))?.[1];
    return v ? Number(v) : undefined;
  };
  // TotalTime = „Celková doba úprav“ ve Vlastnostech souboru (minuty s otevřeným dokumentem)
  return { pages: num('Pages'), words: num('Words'), charsWithSpaces: num('CharactersWithSpaces'), editMinutes: num('TotalTime') };
}

type HeadingKind = 'chapter' | 'h2' | 'h3' | 'unnumbered' | 'appendix' | 'toc' | 'reference' | 'other';

function classify(styles: Map<string, StyleInfo>, b: Extract<Block, { t: 'p' }>): HeadingKind {
  const st = b.style ? styles.get(b.style) : undefined;
  const name = norm(st?.name ?? b.style ?? '');
  const id = norm(b.style ?? '');
  if (name.startsWith('toc') || /^obsah\d/.test(id) || name === 'table of figures' || name === 'seznam obrazku') return 'toc';
  if (name === 'literatura' || id === 'literatura') return 'reference';
  if (name === 'priloha' || id === 'ploha' || id === 'priloha') return 'appendix';
  const outline = b.outline ?? styleOutline(styles, b.style);
  if (name === 'n. nadpis' || id === 'nnadpis') return 'unnumbered';
  if (outline === 0) return name === 'heading 1' || /nadpis ?1$/.test(id) ? 'chapter' : 'unnumbered';
  if (outline === 1) return 'h2';
  if (outline === 2) return 'h3';
  return 'other';
}

function emptySection(key: string, title: string): SectionStats {
  return { key, title, words: 0, chars: 0, citations: 0, footnotes: 0, figures: 0, tables: 0, subheadings: [] };
}

/** Hlavní vstup: bajty .docx → statistiky. */
export function parseDocx(bytes: Uint8Array): DocStats {
  const wanted = new Set(['word/document.xml', 'word/styles.xml', 'docProps/app.xml']);
  const files = unzipSync(bytes, { filter: (f) => wanted.has(f.name) });
  const dec = new TextDecoder('utf-8');
  const docXml = files['word/document.xml'];
  if (!docXml) throw new Error('Soubor nevypadá jako dokument Wordu (chybí word/document.xml).');
  const styles = files['word/styles.xml'] ? parseStyles(dec.decode(files['word/styles.xml'])) : new Map();
  const blocks = readBlocks(dec.decode(docXml));

  const warnings: string[] = [];
  const sections: SectionStats[] = [];
  const hashes: string[] = [];
  let references = 0;
  let appendices = 0;
  let chapterNo = 0;
  let cur: SectionStats | null = null; // aktuální oddíl těla (null = mimo tělo)
  let started = false; // narazili jsme na Úvod / první kapitolu
  let ended = false; // za Závěrem
  let sawUvod = false;
  let sawZaver = false;

  for (const b of blocks) {
    if (b.t === 'tbl') {
      if (cur && !ended) cur.tables++;
      continue;
    }
    const kind = classify(styles, b);
    const title = b.text.trim();
    if (kind === 'toc') continue;
    if (kind === 'reference') {
      if (title) references++;
      continue;
    }
    if (kind === 'appendix') {
      if (title) appendices++;
      ended = started;
      cur = null;
      continue;
    }
    if ((kind === 'unnumbered' || kind === 'chapter') && title) {
      const n = norm(title);
      if (kind === 'unnumbered' && n === 'uvod' && !ended) {
        started = true;
        sawUvod = true;
        cur = emptySection('uvod', title);
        sections.push(cur);
        continue;
      }
      if (kind === 'unnumbered' && n === 'zaver' && started && !ended) {
        sawZaver = true;
        cur = emptySection('zaver', title);
        sections.push(cur);
        continue;
      }
      if (kind === 'chapter' && !ended) {
        if (!started) {
          started = true;
          warnings.push('Nenašel jsem nadpis „Úvod“ ve stylu N. nadpis – tělo začíná první kapitolou.');
        }
        chapterNo++;
        cur = emptySection(`k${chapterNo}`, title);
        sections.push(cur);
        continue;
      }
      // Jiný nečíslovaný nadpis (Seznam literatury, Abstrakt…) – po Závěru ukončí tělo
      if (started && sawZaver) ended = true;
      if (started && !sawZaver && /literatur|seznam/.test(n)) ended = true;
      cur = null;
      continue;
    }
    if ((kind === 'h2' || kind === 'h3') && cur && !ended && title) {
      cur.subheadings.push({ level: kind === 'h2' ? 2 : 3, title });
      continue;
    }
    // Běžný odstavec
    if (!cur || ended || b.inTable) continue;
    cur.figures += b.figures;
    cur.footnotes += b.footnotes;
    if (!title) continue;
    cur.words += countWords(b.text);
    cur.chars += b.text.length;
    cur.citations += countCitations(b.text);
    hashes.push(hashText(b.text));
  }

  if (!started) warnings.push('V dokumentu jsem nenašel Úvod ani kapitoly (styly Nadpis 1 / N. nadpis).');
  else if (!sawUvod && sections.length === 0) warnings.push('Tělo práce je prázdné.');
  if (started && !sawZaver) warnings.push('Nenašel jsem nadpis „Závěr“ – tělo končí seznamem literatury nebo přílohami.');

  const body = sections.reduce(
    (a, s) => ({
      words: a.words + s.words,
      chars: a.chars + s.chars,
      citations: a.citations + s.citations,
      footnotes: a.footnotes + s.footnotes,
      figures: a.figures + s.figures,
      tables: a.tables + s.tables,
    }),
    { words: 0, chars: 0, citations: 0, footnotes: 0, figures: 0, tables: 0 },
  );

  const app = files['docProps/app.xml'] ? dec.decode(files['docProps/app.xml']) : undefined;
  return { sections, body, references, appendices, wordApp: parseAppXml(app), paragraphHashes: hashes, warnings };
}
