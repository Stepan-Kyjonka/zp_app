/**
 * Co v lese roste a kdo v něm žije – čistá logika bez kreslení.
 *
 * Strom za sezení: druh podle převažující práce, velikost podle délky.
 * Druh, který ještě není odemčený úrovní, roste zatím jako smrk; po odemčení
 * se všechny jeho dřívější stromy promění (odměna zpětně).
 */
import type { GroveRow } from '../groves';
import { WORK_KINDS, type Mission, type Session, type TreeKind } from '../types';

export type TreeSize = 0 | 1 | 2 | 3;
export const SIZE_LABEL = ['sazenička', 'mladý strom', 'strom', 'velikán'] as const;
/** 2. pád („do mladého stromu chybí…“) */
export const SIZE_GENITIVE = ['sazeničky', 'mladého stromu', 'stromu', 'velikána'] as const;
/** Zvětšení spritu podle velikosti */
export const SIZE_SCALE = [0.5, 0.75, 1, 1.45] as const;

export interface SessionTree {
  id: number;
  kind: TreeKind;
  size: TreeSize;
}

/** < 1 h sazenička, 1–3 h mladý strom, 3–5 h strom, 5 h+ velikán */
export function treeSize(minutes: number): TreeSize {
  if (minutes < 60) return 0;
  if (minutes < 180) return 1;
  if (minutes < 300) return 2;
  return 3;
}

/** Druhy stromů odemčené úrovní (index v LEVELS; Yggdrasil = vše) */
export function unlockedKinds(levelIdx: number): Set<TreeKind> {
  const s = new Set<TreeKind>(['smrk', 'kaprad']);
  if (levelIdx >= 1) s.add('dub');
  if (levelIdx >= 2) s.add('briza');
  if (levelIdx >= 3) s.add('jerab');
  return s;
}

export function sessionTree(s: Session, unlocked: Set<TreeKind>): SessionTree {
  const tree = WORK_KINDS.find((k) => k.id === s.kind)?.tree ?? 'smrk';
  return { id: s.id ?? s.startedAt, kind: unlocked.has(tree) ? tree : 'smrk', size: treeSize(s.focusMinutes) };
}

/** Kolik stromů ze sezení nejvýš v jednom háji (aby les nezarostl k nepoznání) */
export const MAX_TREES_PER_GROVE = 16;

export interface Planted {
  byGrove: Record<string, SessionTree[]>;
  /** Sezení bez kapitoly – mýtina kolem světového stromu */
  clearing: SessionTree[];
}

/** Rozsadí stromy ze sezení do hájů kapitol (nejnovější vpředu). */
export function plantForest(sessions: Session[], groveKeys: string[], levelIdx: number): Planted {
  const unlocked = unlockedKinds(levelIdx);
  const keys = new Set(groveKeys);
  const out: Planted = { byGrove: {}, clearing: [] };
  const sorted = [...sessions].filter((s) => s.focusMinutes > 0).sort((a, b) => a.startedAt - b.startedAt);
  for (const s of sorted) {
    const t = sessionTree(s, unlocked);
    if (s.chapterKey && keys.has(s.chapterKey)) (out.byGrove[s.chapterKey] ??= []).push(t);
    else out.clearing.push(t);
  }
  for (const k of Object.keys(out.byGrove)) out.byGrove[k] = out.byGrove[k].slice(-MAX_TREES_PER_GROVE);
  out.clearing = out.clearing.slice(-MAX_TREES_PER_GROVE * 2);
  return out;
}

export type AnimalId = 'liska' | 'sova' | 'jelen' | 'svetlusky' | 'potok' | 'havrani' | 'medved' | 'orel';

export interface Animal {
  id: AnimalId;
  name: string;
  /** Podmínka (jak se objeví) */
  how: string;
  on: boolean;
}

export interface AnimalInput {
  totalMinutes: number;
  sessions: Session[];
  rows: GroveRow[];
  /** Celkový progress 0–1 */
  progress: number;
  references: number;
  missions: Mission[];
  submitted: boolean;
}

/** Sezení „po 22:00“: skončilo mezi 22:00 a 4:00 */
export function isNightSession(s: Session): boolean {
  const h = new Date(s.endedAt ?? s.startedAt).getHours();
  return h >= 22 || h < 4;
}

/** Zvířata a vzácné prvky podle milníků z návrhu (Fáze 1). */
export function animals(i: AnimalInput): Animal[] {
  return [
    { id: 'liska', name: 'Liška', how: '10 h práce celkem', on: i.totalMinutes >= 600 },
    { id: 'sova', name: 'Sova', how: 'první sezení po 22:00', on: i.sessions.some(isNightSession) },
    { id: 'jelen', name: 'Jelen', how: 'první kapitola v cílovém rozsahu', on: i.rows.some((r) => r.min > 0 && r.pages >= r.min) },
    { id: 'svetlusky', name: 'Světlušky', how: '25 h práce celkem', on: i.totalMinutes >= 1500 },
    { id: 'potok', name: 'Potok', how: '50 % cesty k odevzdání', on: i.progress >= 0.5 },
    { id: 'havrani', name: 'Hugin a Munin', how: '50 položek literatury', on: i.references >= 50 },
    { id: 'medved', name: 'Medvěd', how: 'dokončený experiment Meta Ads', on: i.missions.some((m) => m.tag === 'meta-ads' && m.done) },
    { id: 'orel', name: 'Orel na vrcholu', how: 'odevzdání', on: i.submitted },
  ];
}
