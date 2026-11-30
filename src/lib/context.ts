/**
 * „Kontext pro Clauda“: krátký Markdown se stavem práce k vložení do Claude projektu
 * (znalosti nebo instrukce). Čistá funkce – data skládá volající.
 * Žádný text práce, jen čísla, osnova, mise a termíny.
 */
import type { GroveRow } from './groves';
import { daysLeft, dueText, parseDay, rhythm, sortOpen } from './missions/logic';
import type { Forecast, OverallProgress, Roots } from './progress';
import type { ScopeTarget } from './thesis';
import { WORK_KINDS, type AiLog, type DocStats, type Idea, type Mission, type SectionStats, type Session } from './types';

export interface ContextInput {
  now: Date;
  rows: GroveRow[];
  sections?: SectionStats[];
  body?: DocStats['body'];
  references?: number;
  docTakenAt?: number;
  progress: OverallProgress;
  scope: ScopeTarget;
  forecast: Forecast;
  missions: Mission[];
  sessions: Session[];
  aiLogs: AiLog[];
  deadline: string;
  level: string;
  xp: number;
  roots: Roots;
  /** Otevřené nápady ze schránky (volitelné) */
  ideas?: Idea[];
}

/** Kolik nápadů nejvýš do kontextu (ať souhrn zůstane krátký) */
export const CONTEXT_IDEAS_MAX = 12;
const short = (s: string, max = 200) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

const DAY = 86_400_000;
const n1 = (x: number) => x.toLocaleString('cs-CZ', { maximumFractionDigits: 1 });
const int = (x: number) => Math.round(x).toLocaleString('cs-CZ');
const date = (d: Date) => d.toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric' });
const hours = (min: number) => (min < 60 ? `${Math.round(min)} min` : `${n1(min / 60)} h`);
const dnu = (n: number) => (n === 1 ? 'den' : n >= 2 && n <= 4 ? 'dny' : 'dní');
/** Svislá čára by rozbila tabulku */
const cell = (s: string) => s.replace(/\|/g, '/').replace(/\s+/g, ' ').trim();

function chapterState(r: GroveRow): string {
  if (r.done) return 'hotová';
  if (r.over) return `přerostla plán o ${n1(r.pages - r.max)} str.`;
  if (r.min > 0 && r.pages >= r.min) return 'v rozsahu';
  if (r.pages < 0.3) return 'nezačatá';
  return 'rozepsaná';
}

export function buildContext(i: ContextInput): string {
  const out: string[] = [];
  const today = date(i.now);
  out.push(`# Stav diplomky k ${today}`, '');
  out.push(
    'Souhrn z mé appky Yggdrasil, ve které sleduju psaní diplomové práce. Ber ho jako aktuální stav: co je hotové, kde jsem a co mě čeká. Strany jsou strany fakultní šablony od Úvodu po Závěr.',
    '',
  );

  // ===== Kde jsem =====
  const dl = parseDay(i.deadline);
  const left = Math.round((dl.getTime() - new Date(i.now).setHours(0, 0, 0, 0)) / DAY);
  const deadlineM = i.missions.find((m) => m.tag === 'odevzdani');
  out.push('## Kde jsem', '');
  out.push(`- Celkový postup k odevzdání: **${Math.round(i.progress.total * 100)} %**`);
  if (i.rows.length) {
    out.push(`- Rozsah: ${n1(i.progress.pages.value)} z ${i.scope.target} stran (plán ${i.scope.min}–${i.scope.max})`);
  } else {
    out.push('- Diplomka zatím není v appce načtená, rozsah neznám.');
  }
  if (i.body) {
    out.push(`- Tělo práce: ${int(i.body.words)} slov, ${int(i.body.citations)} citací v textu, ${int(i.references ?? 0)} položek literatury, ${i.body.figures} obrázků, ${i.body.tables} tabulek`);
  }
  out.push(`- Termín odevzdání: ${date(dl)} (${left >= 0 ? `za ${left} ${dnu(left)}` : `${-left} ${dnu(-left)} po termínu`})${deadlineM?.note ? `, ${deadlineM.note}` : ''}`);
  out.push(`- Prognóza: ${i.forecast.text}`);
  const r = rhythm(i.missions, i.now);
  out.push(`- Harmonogram: ${r.text}`);
  out.push(`- Odpracováno celkem: ${hours(i.roots.minutes)} za ${i.roots.days} ${dnu(i.roots.days)} · úroveň ${i.level} (${int(i.xp)} XP)`);
  if (i.docTakenAt) out.push(`- Poslední načtení dokumentu: ${date(new Date(i.docTakenAt))}`);
  out.push('');

  // ===== Kapitoly =====
  if (i.rows.length) {
    out.push('## Kapitoly', '', '| Kapitola | Strany | Plán | Stav |', '|---|---:|---:|---|');
    for (const row of i.rows) {
      const plan = row.min === row.max ? `${row.min}` : `${row.min}–${row.max}`;
      out.push(`| ${cell(`${row.name}: ${row.title}`)} | ${n1(row.pages)} | ${plan} | ${chapterState(row)} |`);
    }
    out.push('');
  }

  // ===== Osnova =====
  const withSubs = (i.sections ?? []).filter((s) => s.subheadings.length);
  if (withSubs.length) {
    out.push('## Osnova', '');
    for (const s of i.sections ?? []) {
      out.push(`- ${cell(s.title)}`);
      for (const h of s.subheadings) out.push(`${h.level === 2 ? '  ' : '    '}- ${cell(h.title)}`);
    }
    out.push('');
  }

  // ===== Další kroky =====
  const open = sortOpen(i.missions.filter((m) => !m.done && m.size !== 'milnik')).slice(0, 6);
  const chapterName = (key?: string) => i.rows.find((x) => x.key === key)?.name;
  out.push('## Další kroky', '');
  if (open.length) {
    for (const m of open) {
      const extra = [m.due ? dueText(daysLeft(m, i.now)) : '', chapterName(m.chapterKey) ?? ''].filter(Boolean).join(', ');
      out.push(`- ${cell(m.title)}${extra ? ` (${extra})` : ''}`);
    }
  } else {
    out.push('- Žádné otevřené úkoly. Navrhni mi prosím další krok podle stavu kapitol.');
  }
  out.push('');

  // ===== Nápady ve schránce =====
  const ideas = (i.ideas ?? []).filter((x) => !x.done).sort((a, b) => b.at - a.at).slice(0, CONTEXT_IDEAS_MAX);
  if (ideas.length) {
    out.push('## Nápady ve schránce (zatím nezpracované)', '');
    for (const x of ideas) out.push(`- ${chapterName(x.chapterKey) ? `${chapterName(x.chapterKey)}: ` : ''}${cell(short(x.text))}`);
    out.push('');
  }

  // ===== Harmonogram =====
  const ms = sortOpen(i.missions.filter((m) => m.size === 'milnik'));
  if (ms.length) {
    out.push('## Harmonogram', '');
    for (const m of ms) {
      const when = m.due ? date(parseDay(m.due)) : 'bez termínu';
      out.push(`- [${m.done ? 'x' : ' '}] ${cell(m.title)}: ${when}${m.note ? ` (${cell(m.note)})` : ''}`);
    }
    out.push('');
  }

  // ===== Posledních 7 dní =====
  const weekFrom = i.now.getTime() - 7 * DAY;
  const week = i.sessions.filter((s) => (s.endedAt ?? s.startedAt) >= weekFrom);
  out.push('## Posledních 7 dní', '');
  if (week.length) {
    const min = week.reduce((a, s) => a + s.focusMinutes, 0);
    const days = new Set(week.map((s) => new Date(s.endedAt ?? s.startedAt).toDateString())).size;
    const kinds = WORK_KINDS.map((k) => ({ k, m: week.reduce((a, s) => a + (s.kindMinutes?.[k.id] ?? 0), 0) }))
      .filter((x) => x.m > 0)
      .map((x) => `${x.k.label.toLowerCase()} ${hours(x.m)}`);
    const chapters = [...new Set(week.map((s) => chapterName(s.chapterKey)).filter(Boolean))];
    out.push(`- ${hours(min)} soustředěné práce (${days} ${dnu(days)} práce)${kinds.length ? `: ${kinds.join(', ')}` : ''}`);
    if (chapters.length) out.push(`- Pracoval jsem na: ${chapters.join(', ')}`);
  } else {
    out.push('- Žádné zaznamenané sezení.');
  }
  out.push('');

  // ===== AI =====
  if (i.aiLogs.length) {
    const lv = [1, 2, 3].map((l) => i.aiLogs.filter((x) => x.level === l).length);
    out.push('## Využití AI (podle MPR 4/2026)', '');
    out.push(`- Záznamů celkem ${i.aiLogs.length}: úroveň 1 (korektura) ${lv[0]}×, úroveň 2 (podpora obsahu) ${lv[1]}×, úroveň 3 (převzetí výstupu) ${lv[2]}×`);
    out.push('- Chci co nejméně úrovně 3: text si píšu a upravuju sám, AI beru na nápady, zdroje a korekturu.', '');
  }

  // ===== Na co dát pozor =====
  const warn: string[] = [];
  for (const row of i.rows.filter((x) => x.over && !x.done)) warn.push(`${row.name} přerostla plán (${n1(row.pages)} str., plán nejvýš ${row.max}). Při návrzích spíš krátit než přidávat.`);
  if (r.state === 'skluz') warn.push(`Harmonogram: ${r.text}.`);
  if (i.forecast.hint && (i.forecast.state === 'tesne' || i.forecast.state === 'skluz')) warn.push(i.forecast.hint);
  if (warn.length) {
    out.push('## Na co dát pozor', '');
    for (const w of warn) out.push(`- ${w}`);
    out.push('');
  }

  out.push('---', `_Vygenerováno appkou Yggdrasil ${today}. Až budeš navrhovat další kroky, drž se plánovaného rozsahu kapitol a termínů výše._`, '');
  return out.join('\n');
}
