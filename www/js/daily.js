/* ==========================================================
   きょうのチャレンジ（デイリー）
   ・日付から作った乱数で、全員が同じ形の盤面・同じ乱数の並びから始める
   ・何回でも遊べて、その日のベストを記録する（週間ランキングには送らない）
   ・保存先は localStorage（bugneco.daily）
   ========================================================== */
import { todayKey } from './missions.js';
import { SeededRandom } from './util.js';
const STORAGE_KEY = 'bugneco.daily';
function read() {
    const day = todayKey();
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
            const v = JSON.parse(raw);
            if (v.day === day) {
                return { day, best: Math.max(0, Math.round(v.best ?? 0)), plays: Math.max(0, Math.round(v.plays ?? 0)) };
            }
        }
    }
    catch {
        /* 読めなければ今日の分を新しく始める */
    }
    return { day, best: 0, plays: 0 };
}
function write(s) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    }
    catch {
        /* 保存できなくても遊べる */
    }
}
export const dailyDay = () => todayKey();
/** その日の乱数（同じ日なら誰でも同じ） */
export function dailyRandom(day) {
    return SeededRandom.fromText(`cosmii-block-puzzle-daily-${day}`);
}
export function loadDailyBest() {
    return read().best;
}
export function loadDailyPlays() {
    return read().plays;
}
/** スコアを記録する。ベストを更新したら true */
export function recordDaily(day, score) {
    const s = read();
    if (s.day !== day)
        return false;
    const updated = score > s.best;
    if (updated)
        s.best = score;
    write(s);
    return updated;
}
export function countDailyPlay(day) {
    const s = read();
    if (s.day !== day)
        return;
    s.plays++;
    write(s);
}
//# sourceMappingURL=daily.js.map