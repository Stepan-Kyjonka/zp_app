/**
 * Testovací .docx skládaný přímo v kódu (fflate zipSync).
 * Napodobuje šablonu OPF: Nadpis1–3, „N. nadpis“, „Příloha“, „Literatura“, obsah (toc 1).
 */
import { strToU8, zipSync } from 'fflate';

export type FixtureBlock =
  | { style?: string; text: string; footnote?: boolean; image?: boolean; fallbackImage?: boolean; textbox?: string; deleted?: string }
  | { table: string[] };

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:style w:type="paragraph" w:default="1" w:styleId="Normln"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Nadpis1"><w:name w:val="heading 1"/><w:basedOn w:val="Normln"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Nadpis2"><w:name w:val="heading 2"/><w:basedOn w:val="Nadpis1"/><w:pPr><w:outlineLvl w:val="1"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Nadpis3"><w:name w:val="heading 3"/><w:basedOn w:val="Nadpis2"/><w:pPr><w:outlineLvl w:val="2"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Nnadpis"><w:name w:val="N. nadpis"/><w:basedOn w:val="Nadpis1"/></w:style>
<w:style w:type="paragraph" w:styleId="Ploha"><w:name w:val="Příloha"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Literatura"><w:name w:val="Literatura"/></w:style>
<w:style w:type="paragraph" w:styleId="Obsah1"><w:name w:val="toc 1"/></w:style>
</w:styles>`;

function para(b: Extract<FixtureBlock, { text: string }>): string {
  const ppr = b.style ? `<w:pPr><w:pStyle w:val="${b.style}"/></w:pPr>` : '';
  let runs = `<w:r><w:t xml:space="preserve">${esc(b.text)}</w:t></w:r>`;
  if (b.deleted) runs += `<w:del w:id="1" w:author="x"><w:r><w:delText>${esc(b.deleted)}</w:delText></w:r></w:del>`;
  if (b.footnote) runs += `<w:r><w:footnoteReference w:id="2"/></w:r>`;
  if (b.image) runs += `<w:r><w:drawing><wp:inline/></w:drawing></w:r>`;
  if (b.fallbackImage)
    runs += `<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wp:anchor/></w:drawing></mc:Choice><mc:Fallback><w:pict><v:shape/></w:pict></mc:Fallback></mc:AlternateContent></w:r>`;
  if (b.textbox)
    runs += `<w:r><w:drawing><wps:txbx><w:txbxContent><w:p><w:pPr><w:pStyle w:val="Nadpis1"/></w:pPr><w:r><w:t>${esc(b.textbox)}</w:t></w:r></w:p></w:txbxContent></wps:txbx></w:drawing></w:r>`;
  return `<w:p>${ppr}${runs}</w:p>`;
}

export function makeDocx(blocks: FixtureBlock[], app?: { pages: number; words: number }): Uint8Array {
  const body = blocks
    .map((b) =>
      'table' in b
        ? `<w:tbl><w:tr>${b.table.map((c) => `<w:tc><w:p><w:r><w:t>${esc(c)}</w:t></w:r></w:p></w:tc>`).join('')}</w:tr></w:tbl>`
        : para(b),
    )
    .join('');
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><w:body>${body}<w:sectPr/></w:body></w:document>`;
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8('<Types/>'),
    'word/document.xml': strToU8(doc),
    'word/styles.xml': strToU8(STYLES),
  };
  if (app)
    files['docProps/app.xml'] = strToU8(
      `<Properties><Pages>${app.pages}</Pages><Words>${app.words}</Words><CharactersWithSpaces>999</CharactersWithSpaces><TotalTime>480</TotalTime></Properties>`,
    );
  return zipSync(files);
}
