/* ==========================================================
   きょうのミッション（参考: Flappy Cosmii の「きょうのミッション」）
   ・毎日（端末の日付）3つ選び直す。選び方は日付から決まるので、同じ日は同じ3つ
   ・達成したら「受け取る」でコイン。3つ全部受け取るとボーナス
   ・保存先は localStorage（bugneco.missions）
   ========================================================== */

import { loadCoins, saveCoins } from './storage.js';

/** 進み方の種類。add は足していく、max はいちばん良い値を残す */
export type MissionKind = 'lines' | 'plays' | 'place' | 'combo' | 'score' | 'area' | 'skill';
const ACCUMULATE: Readonly<Record<MissionKind, 'add' | 'max'>> = {
  lines: 'add',
  plays: 'add',
  place: 'add',
  combo: 'max',
  score: 'max',
  area: 'max',
  skill: 'add',
};

export interface MissionDef {
  id: string;
  kind: MissionKind;
  target: number;
  reward: number;
  label: string;
}

/** ミッションの候補。1日に kind が重ならないよう3つ選ぶ */
export const MISSION_POOL: readonly MissionDef[] = [
  { id: 'lines10', kind: 'lines', target: 10, reward: 5, label: 'ラインを10本けす' },
  { id: 'lines25', kind: 'lines', target: 25, reward: 10, label: 'ラインを25本けす' },
  { id: 'plays2', kind: 'plays', target: 2, reward: 5, label: '2回あそぶ' },
  { id: 'plays4', kind: 'plays', target: 4, reward: 10, label: '4回あそぶ' },
  { id: 'place30', kind: 'place', target: 30, reward: 5, label: 'ピースを30こ置く' },
  { id: 'place80', kind: 'place', target: 80, reward: 10, label: 'ピースを80こ置く' },
  { id: 'combo3', kind: 'combo', target: 3, reward: 5, label: '3コンボをだす' },
  { id: 'combo5', kind: 'combo', target: 5, reward: 10, label: '5コンボをだす' },
  { id: 'score1500', kind: 'score', target: 1500, reward: 5, label: '1回で1500点とる' },
  { id: 'score4000', kind: 'score', target: 4000, reward: 10, label: '1回で4000点とる' },
  { id: 'area30', kind: 'area', target: 30, reward: 5, label: 'モコモコを30マスに広げる' },
  { id: 'area45', kind: 'area', target: 45, reward: 10, label: 'モコモコを45マスに広げる' },
  { id: 'skill2', kind: 'skill', target: 2, reward: 5, label: 'キャラの能力を2回つかう' },
  { id: 'skill5', kind: 'skill', target: 5, reward: 10, label: 'キャラの能力を5回つかう' },
];

export const MISSIONS_PER_DAY = 3;
export const MISSION_BONUS = 20;

const STORAGE_KEY = 'bugneco.missions';

interface MissionSave {
  day: string;
  ids: string[];
  progress: Record<string, number>;
  claimed: Record<string, boolean>;
  bonus: boolean;
}

export interface MissionView {
  def: MissionDef;
  progress: number;
  done: boolean;
  claimed: boolean;
}

/** 端末の日付（YYYY-MM-DD） */
export function todayKey(now: Date = new Date()): string {
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${m}-${d}`;
}

/** 日付から決まる乱数（同じ日は同じ並び） */
function seededPick(day: string): string[] {
  let h = 2166136261;
  for (const ch of day) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const rand = (): number => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
  const pool = [...MISSION_POOL];
  const picked: MissionDef[] = [];
  while (picked.length < MISSIONS_PER_DAY && pool.length > 0) {
    const i = Math.floor(rand() * pool.length);
    const def = pool.splice(i, 1)[0];
    if (!def || picked.some((p) => p.kind === def.kind)) continue;
    picked.push(def);
  }
  return picked.map((p) => p.id);
}

function read(): MissionSave | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<MissionSave>;
    if (typeof v.day !== 'string' || !Array.isArray(v.ids)) return null;
    return {
      day: v.day,
      ids: v.ids.filter((id) => MISSION_POOL.some((m) => m.id === id)),
      progress: v.progress && typeof v.progress === 'object' ? v.progress : {},
      claimed: v.claimed && typeof v.claimed === 'object' ? v.claimed : {},
      bonus: !!v.bonus,
    };
  } catch {
    return null;
  }
}

function write(s: MissionSave): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* 保存できなくても遊べる */
  }
}

/** きょうの分を読む。日付が変わっていれば選び直す */
function current(now?: Date): MissionSave {
  const day = todayKey(now);
  const saved = read();
  if (saved && saved.day === day && saved.ids.length === MISSIONS_PER_DAY) return saved;
  const fresh: MissionSave = { day, ids: seededPick(day), progress: {}, claimed: {}, bonus: false };
  write(fresh);
  return fresh;
}

const defOf = (id: string): MissionDef => MISSION_POOL.find((m) => m.id === id) as MissionDef;

export function listMissions(now?: Date): MissionView[] {
  const s = current(now);
  return s.ids.map((id) => {
    const def = defOf(id);
    const progress = Math.min(def.target, s.progress[id] ?? 0);
    return { def, progress, done: progress >= def.target, claimed: !!s.claimed[id] };
  });
}

/** ゲーム中の出来事を記録する */
export function trackMission(kind: MissionKind, value: number): void {
  if (!(value > 0)) return;
  const s = current();
  let changed = false;
  for (const id of s.ids) {
    const def = defOf(id);
    if (def.kind !== kind) continue;
    const before = s.progress[id] ?? 0;
    const after = ACCUMULATE[kind] === 'add' ? before + value : Math.max(before, value);
    if (after !== before) {
      s.progress[id] = after;
      changed = true;
    }
  }
  if (changed) write(s);
}

/** 報酬を受け取る。受け取れたらもらったコイン数、だめなら 0 */
export function claimMission(id: string): number {
  const s = current();
  if (!s.ids.includes(id) || s.claimed[id]) return 0;
  const def = defOf(id);
  if ((s.progress[id] ?? 0) < def.target) return 0;
  s.claimed[id] = true;
  write(s);
  saveCoins(loadCoins() + def.reward);
  return def.reward;
}

export function bonusState(): { ready: boolean; claimed: boolean; count: number } {
  const s = current();
  const count = s.ids.filter((id) => s.claimed[id]).length;
  return { ready: count >= MISSIONS_PER_DAY && !s.bonus, claimed: s.bonus, count };
}

export function claimBonus(): number {
  const s = current();
  const count = s.ids.filter((id) => s.claimed[id]).length;
  if (count < MISSIONS_PER_DAY || s.bonus) return 0;
  s.bonus = true;
  write(s);
  saveCoins(loadCoins() + MISSION_BONUS);
  return MISSION_BONUS;
}

/** 下のメニューの赤い点：受け取れる報酬があるか */
export function hasClaimable(): boolean {
  return listMissions().some((m) => m.done && !m.claimed) || bonusState().ready;
}

/** まだ終わっていないミッションの数 */
export function remainingCount(): number {
  return listMissions().filter((m) => !m.claimed).length;
}
