/**
 * Ratatoskr, veverka z Yggdrasilu, nosí zprávy: co je teď důležité, co se blíží
 * a drobné tipy. Žádné výčitky – jen upozorní a nabídne další krok.
 */
import type { GroveRow } from '../groves';
import { daysLeft, dueText, sortOpen } from '../missions/logic';
import type { Forecast } from '../progress';
import { durationText } from '../session/timer';
import type { Phase } from '../time';
import type { Mission } from '../types';
import type { Animal } from './plant';

export interface Message {
  id: string;
  text: string;
  /** Kam vede (hash route), volitelné */
  link?: string;
}

export interface MessageInput {
  now: Date;
  phase: Phase;
  hasDoc: boolean;
  calibrated: boolean;
  rows: GroveRow[];
  missions: Mission[];
  forecast?: Forecast;
  todayMinutes: number;
  totalMinutes: number;
  animals: Animal[];
  /** Je co zálohovat (aspoň jedno sezení nebo verze dokumentu) */
  hasData?: boolean;
  /** Dny od poslední zálohy (undefined = nikdy) */
  backupDays?: number;
  /** Prohlížeč úložiště neoznačil jako trvalé */
  storageAtRisk?: boolean;
}

export const BACKUP_DAYS = 7;

/** Drobné tipy – střídají se po dnech */
export const TIPS: string[] = [
  'Malá výzva: doplň stranu u 3 přímých citací.',
  'Přepiš jeden odstavec, který ti nedává smysl. I přepis je plnohodnotná práce.',
  'Zkontroluj 5 položek literatury podle APA 7.',
  'Napiš jeden odstavec, který propojí teorii s praxí vybrané firmy.',
  'Parafráze výstupu AI je podle MPR 4/2026 úroveň 3. Vlastní formulace jsou vlastní kořeny.',
  'Korektura a krácení nepřidají strany, ale každý upravený odstavec dá +2 XP.',
  'Dva bloky bez přerušení jsou dobrý den. Víc je bonus, ne povinnost.',
];

const GREETING: Record<Phase, string> = {
  rano: 'Dobré ráno! Jeden blok je jeden krok.',
  den: 'Ahoj! Les čeká na další strom.',
  soumrak: 'Dobrý večer. Ještě jeden blok, nebo už jen korektura?',
  noc: 'Pozdě v noci? Sova ocení noční sezení, ale spánek je taky práce na diplomce.',
};

export function messages(i: MessageInput): Message[] {
  const out: Message[] = [];

  if (!i.hasDoc) out.push({ id: 'doc', text: 'Připoj diplomku (tlačítko níže) a háje začnou růst podle skutečného textu.' });
  else if (!i.calibrated) out.push({ id: 'cal', text: 'Zkalibruj strany: stačí jednou zadat, kolik stran má ve Wordu Úvod až Závěr.' });

  // Nejbližší milník do 3 dní
  const next = sortOpen(i.missions.filter((m) => m.size === 'milnik' && !m.done))[0];
  const nd = next ? daysLeft(next, i.now) : undefined;
  if (next && nd !== undefined && nd <= 3) {
    out.push({
      id: `ms-${next.id}`,
      text: nd < 0 ? `Milník „${next.title}“ je ${dueText(nd)}. Nevadí, posuň termín, ať plán sedí.` : `Milník „${next.title}“ je ${dueText(nd)}. Držím palce!`,
      link: '#/mise',
    });
  }

  // Prognóza
  const f = i.forecast;
  if (f && (f.state === 'skluz' || f.state === 'tesne') && f.hint) out.push({ id: 'fc', text: f.hint });

  // Přerostlé kapitoly
  const over = i.rows.filter((r) => r.over);
  if (over.length) {
    const r = over[0];
    out.push({ id: `over-${r.key}`, text: `${r.name} má asi ${Math.round(r.pages)} stran (plán ${r.min}–${r.max}). Až budeš krátit, krácení je taky mise.` });
  }

  // Kapitola v rozsahu, ale ještě neoznačená jako hotová
  const ready = i.rows.find((r) => !r.done && r.min > 0 && r.pages >= r.min && !r.over);
  if (ready) out.push({ id: `ready-${ready.key}`, text: `${ready.name} je v rozsahu. Až bude hotová, zaškrtni ji v hájích: +300 XP.` });

  // Záloha: data jsou jen v prohlížeči
  if (i.hasData && (i.backupDays === undefined || i.backupDays >= BACKUP_DAYS)) {
    const when = i.backupDays === undefined ? 'Ještě nemáš žádnou zálohu.' : `Poslední záloha je ${i.backupDays} dní stará.`;
    out.push({
      id: 'backup',
      text: `${when} Les žije jen v tomhle prohlížeči${i.storageAtRisk ? ', který ho může při nedostatku místa smazat' : ''}. Stáhni zálohu v Nastavení.`,
      link: '#/nastaveni',
    });
  }

  // Dnešek
  out.push(
    i.todayMinutes > 0
      ? { id: 'today', text: `Dnes už ${durationText(i.todayMinutes)} soustředění. Les roste.` }
      : { id: 'hello', text: GREETING[i.phase], link: '#/sezeni' },
  );

  // Další zvíře na dosah (podle hodin)
  const h = i.totalMinutes;
  const nextAnimal = !i.animals.find((a) => a.id === 'liska')?.on
    ? { name: 'liška', verb: 'přijde', at: 600 }
    : !i.animals.find((a) => a.id === 'svetlusky')?.on
      ? { name: 'světlušky', verb: 'přiletí', at: 1500 }
      : null;
  if (nextAnimal) out.push({ id: 'animal', text: `Do lesa ${nextAnimal.verb} ${nextAnimal.name} za ${durationText(Math.max(1, nextAnimal.at - h))} práce.` });

  // Tip dne
  const day = Math.floor(i.now.getTime() / 86_400_000);
  out.push({ id: `tip-${day % TIPS.length}`, text: TIPS[day % TIPS.length] });
  return out;
}
