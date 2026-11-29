/** Formátování odhadů pro češtinu: rozumný počet platných číslic, jednotky se samy zvětší. */
import type { Range } from './estimate';

const nf = (digits: number) => new Intl.NumberFormat('cs-CZ', { maximumSignificantDigits: digits });

/** Číslo na 2–3 platné číslice (malá čísla nezaokrouhlí na nulu). */
export function num(n: number, digits = 2): string {
  if (!Number.isFinite(n) || n === 0) return '0';
  if (Math.abs(n) >= 100) return Math.round(n).toLocaleString('cs-CZ');
  return nf(digits).format(n);
}

type Unit = 'Wh' | 'g' | 'ml' | 'tok' | 'Kč';

/** Zvolí jednotku podle velikosti (Wh → kWh, g → kg, ml → l, tokeny → tis./mil.). */
function scale(n: number, unit: Unit): { div: number; unit: string } {
  const a = Math.abs(n);
  switch (unit) {
    case 'Wh':
      return a >= 1000 ? { div: 1000, unit: 'kWh' } : { div: 1, unit: 'Wh' };
    case 'g':
      return a >= 1000 ? { div: 1000, unit: 'kg' } : { div: 1, unit: 'g' };
    case 'ml':
      return a >= 1000 ? { div: 1000, unit: 'l' } : { div: 1, unit: 'ml' };
    case 'tok':
      return a >= 1e6 ? { div: 1e6, unit: 'mil.' } : a >= 1000 ? { div: 1000, unit: 'tis.' } : { div: 1, unit: '' };
    default:
      return { div: 1, unit };
  }
}

export function qty(n: number, unit: Unit): string {
  const s = scale(n, unit);
  return `${num(n / s.div)}${s.unit ? ' ' + s.unit : ''}`;
}

/** „6–150 Wh“ – rozpětí v jednotce horní meze. */
export function span(r: Range, unit: Unit): string {
  const s = scale(r.high, unit);
  if (scale(r.low, unit).unit !== s.unit) return `${qty(r.low, unit)} – ${qty(r.high, unit)}`;
  return `${num(r.low / s.div)}–${num(r.high / s.div)}${s.unit ? ' ' + s.unit : ''}`;
}

/** Doba v minutách → „45 min“, „3,2 h“, „2,1 dne“ */
export function minutesText(min: number): string {
  if (min < 90) return `${num(min)} min`;
  if (min < 48 * 60) return `${num(min / 60)} h`;
  return `${num(min / 1440)} dne`;
}
