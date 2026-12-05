import { STORAGE, DEFAULT_PLAYER_NAME, PLAYER_NAME_MAX } from './config.js';
import type { GameOptions, GameStats, SavedRun } from './types.js';

/** ISO週番号ベースの週キー（今週ベストのリセット判定に使う） */
export function weekKey(d: Date = new Date()): string {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  // 木曜日を含む週をその年の週とする（ISO 8601）
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

function read(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null; // プライベートモード等
  }
}

function write(k: string, v: string): void {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* 保存できなくてもゲームは続行する */
  }
}

interface WeeklyRecord {
  week: string;
  best: number;
}

/** 今週ベスト（週が変わったら 0 に戻る） */
export function loadWeeklyBest(): number {
  const raw = read(STORAGE.weekly);
  if (!raw) return 0;
  try {
    const rec = JSON.parse(raw) as Partial<WeeklyRecord>;
    if (rec.week === weekKey() && typeof rec.best === 'number') return rec.best;
  } catch {
    /* 壊れていたら 0 扱い */
  }
  return 0;
}

export function saveWeeklyBest(best: number): void {
  const rec: WeeklyRecord = { week: weekKey(), best };
  write(STORAGE.weekly, JSON.stringify(rec));
}

export function loadAllTimeBest(): number {
  const n = Number(read(STORAGE.allTime));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function saveAllTimeBest(best: number): void {
  write(STORAGE.allTime, String(best));
}

export function loadOptions(): GameOptions {
  const opts: GameOptions = { sound: true, vibe: true };
  const raw = read(STORAGE.options);
  if (!raw) return opts;
  try {
    const parsed = JSON.parse(raw) as Partial<GameOptions>;
    if (typeof parsed.sound === 'boolean') opts.sound = parsed.sound;
    if (typeof parsed.vibe === 'boolean') opts.vibe = parsed.vibe;
  } catch {
    /* 既定値のまま */
  }
  return opts;
}


export function saveOptions(opts: GameOptions): void {
  write(STORAGE.options, JSON.stringify(opts));
}

export const isTutorialDone = (): boolean => read(STORAGE.tutorial) === '1';
export const markTutorialDone = (): void => write(STORAGE.tutorial, '1');
export const clearTutorialFlag = (): void => write(STORAGE.tutorial, '0');

/* ---------------- 累計記録 ---------------- */

const EMPTY_STATS: GameStats = { maxCombo: 0, maxArea: 0, plays: 0, totalLines: 0 };

export function loadStats(): GameStats {
  const raw = read(STORAGE.stats);
  if (!raw) return { ...EMPTY_STATS };
  try {
    const parsed = JSON.parse(raw) as Partial<GameStats>;
    return {
      maxCombo: Number(parsed.maxCombo) || 0,
      maxArea: Number(parsed.maxArea) || 0,
      plays: Number(parsed.plays) || 0,
      totalLines: Number(parsed.totalLines) || 0,
    };
  } catch {
    return { ...EMPTY_STATS };
  }
}

export function saveStats(stats: GameStats): void {
  write(STORAGE.stats, JSON.stringify(stats));
}







/* ---------------- 中断データ ---------------- */

export function saveRun(run: SavedRun): void {
  write(STORAGE.run, JSON.stringify(run));
}

/** 中断データを読む。壊れていたり形式が違えば null */
export function loadRun(): SavedRun | null {
  const raw = read(STORAGE.run);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SavedRun>;
    if (parsed.v !== 1) return null;
    if (!Array.isArray(parsed.active) || parsed.active.length === 0) return null;
    if (!Array.isArray(parsed.occupied) || !Array.isArray(parsed.queue)) return null;
    return {
      v: 1,
      active: parsed.active,
      occupied: parsed.occupied,
      queue: parsed.queue,
      score: Number(parsed.score) || 0,
      combo: Number(parsed.combo) || 0,
      maxCombo: Number(parsed.maxCombo) || 0,
      feverGauge: Number(parsed.feverGauge) || 0,
      feverTurns: Number(parsed.feverTurns) || 0,
      shuffleItems: Number(parsed.shuffleItems ?? 1),
    };
  } catch {
    return null;
  }
}

export function clearRun(): void {
  try {
    localStorage.removeItem(STORAGE.run);
  } catch {
    /* 消せなくても致命的ではない */
  }
}

export const hasSavedRun = (): boolean => loadRun() !== null;

/* ---------------- ランキング用の表示名 ---------------- */

export function loadPlayerName(): string {
  const raw = read(STORAGE.playerName);
  const name = (raw ?? '').trim();
  return name.length > 0 ? name.slice(0, PLAYER_NAME_MAX) : DEFAULT_PLAYER_NAME;
}

/** 名前を一度でも決めたか（初回だけ入力画面を出すために使う） */
export function hasPlayerName(): boolean {
  return (read(STORAGE.playerName) ?? '').trim().length > 0;
}

export function savePlayerName(name: string): void {
  const trimmed = name.trim().slice(0, PLAYER_NAME_MAX);
  write(STORAGE.playerName, trimmed.length > 0 ? trimmed : DEFAULT_PLAYER_NAME);
}

/* ---------------- コイン ---------------- */

export function loadCoins(): number {
  const n = Number(read(STORAGE.coins));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export function saveCoins(coins: number): void {
  write(STORAGE.coins, String(Math.max(0, Math.floor(coins))));
}
