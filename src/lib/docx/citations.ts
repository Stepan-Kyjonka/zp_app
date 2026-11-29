/**
 * Počítání citací APA 7 (úprava SU OPF) psaných ručně.
 *
 * Počítá se:
 *  - závorková citace: (Machková, 2021, s. 40), (Machková & Machek, 2021; Kotler et al., 2019)
 *    → každá část oddělená středníkem, která obsahuje „Autor…, rok“, je jedna citace
 *  - narativní citace: Machková (2021, s. 40), Kotler et al. (2019)
 *    → závorka začíná rokem a těsně před ní stojí jméno s velkým písmenem
 *  - „b. r.“ / „n.d.“ místo roku
 *  - osobní komunikace (jen v textu, do seznamu literatury nepatří)
 *
 * Nepočítá se: (2. pololetí 2026), (1. 7.–31. 12. 2026), (viz kapitola 3) apod.
 */

const YEAR = String.raw`(?:(?:19|20)\d{2}[a-z]?|b\.\s?r\.|n\.\s?d\.)`;
/** „Autor…, rok“ uvnitř části závorky */
const AUTHOR_YEAR = new RegExp(String.raw`\p{Lu}[\p{L}'’\-]+[^;]*?,\s*${YEAR}`, 'u');
/** Část závorky, která začíná rokem (narativní citace) */
const STARTS_WITH_YEAR = new RegExp(String.raw`^\s*${YEAR}(?=\s*(?:[,;)]|$))`, 'u');
/** Osobní komunikace: (A. Nováková, osobní komunikace, 20. 1. 2027) */
const PERSONAL = /osobn[ií] komunikace/i;
/** Jméno (nebo et al.) těsně před závorkou */
const NAME_BEFORE = /(?:\p{Lu}[\p{L}'’-]+|et al\.)\s*$/u;

export function countCitations(text: string): number {
  let n = 0;
  const re = /\(([^()]{1,300})\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const inner = m[1];
    const before = text.slice(Math.max(0, m.index - 60), m.index);
    const parts = inner.split(';');
    parts.forEach((part, i) => {
      if (AUTHOR_YEAR.test(part) || PERSONAL.test(part)) n++;
      else if (i === 0 && STARTS_WITH_YEAR.test(part) && NAME_BEFORE.test(before)) n++;
    });
  }
  return n;
}
