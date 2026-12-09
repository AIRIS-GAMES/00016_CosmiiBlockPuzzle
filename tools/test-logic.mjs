/**
 * ビルド済みの js/*.js（DOM に依存しないモジュール）を直接読み込んで
 * 盤面・ライン判定・拡張・ピース生成のロジックを検証する。
 *   node tools/test-logic.mjs
 */
import { Board } from '../js/board.js';
import { PieceGenerator, ALL_SHAPES } from '../js/pieces.js';
import { pickExpansionCells, expansionCandidates } from '../js/expansion.js';
import {
  GRID_W, GRID_H, MAX_ACTIVE_CELLS, MIN_LINE_LENGTH, INITIAL_SHAPES,
  expansionCountFor, lineBaseScore, comboMultiplier, SCORE, COLORS,
} from '../js/config.js';
import { key, rowOf, colOf, inGrid, isConnected, NEIGHBORS_4 } from '../js/util.js';

let pass = 0;
let fail = 0;
const ok = (label, cond, detail = '') => {
  if (cond) { pass++; console.log(`PASS  ${label}`); }
  else { fail++; console.log(`FAIL  ${label}  ${detail}`); }
};
const eq = (label, got, want) =>
  ok(label, JSON.stringify(got) === JSON.stringify(want), `got=${JSON.stringify(got)} want=${JSON.stringify(want)}`);

console.log('=== 1. 初期モコモコ ===');
{
  let allGood = true;
  const details = [];
  INITIAL_SHAPES.forEach((shape, i) => {
    const board = new Board();
    board.reset(shape);
    const n = board.activeCount;
    const b = board.bounds();
    const w = b.maxC - b.minC + 1;
    const h = b.maxR - b.minR + 1;
    const connected = isConnected(board.activeCells);
    // 「1マスだけ孤立する形」= 4近傍がゼロのセルが無いこと
    let lonely = 0;
    for (const k of board.activeCells) if (board.activeNeighborCount(k) === 0) lonely++;
    // 完全な正方形ではない（5x5=25マス全部埋まっていない）
    const notFullRect = n < w * h;
    const good = n >= 15 && n <= 20 && w <= 5 && h <= 5 && connected && lonely === 0 && notFullRect;
    if (!good) { allGood = false; details.push(`#${i} n=${n} ${w}x${h} conn=${connected} lonely=${lonely}`); }
  });
  ok(`パターン数 5 以上 (${INITIAL_SHAPES.length}個)`, INITIAL_SHAPES.length >= 5);
  ok('全パターン: 15〜20マス / 最大5x5 / 連結 / 孤立なし / 正方形でない', allGood, details.join(' | '));

  // 内部グリッドに収まる
  const board = new Board();
  let fits = true;
  for (const shape of INITIAL_SHAPES) {
    board.reset(shape);
    const b = board.bounds();
    if (b.minR < 0 || b.maxR >= GRID_H || b.minC < 0 || b.maxC >= GRID_W) fits = false;
  }
  ok('全パターンが内部グリッド 9x12 に収まる', fits);
}

console.log('\n=== 2. 配置判定（不規則な盤面） ===');
{
  const board = new Board();
  board.reset(['.###.', '#####', '#####', '.###.', '..#..']);
  const R = 3, C = 2; // INITIAL_ORIGIN
  const dot = ALL_SHAPES.find((s) => s.size === 1);
  const h3 = ALL_SHAPES.find((s) => s.id === 'h3');

  ok('モコモコの外には置けない', !board.canPlace(dot, R + 0, C + 0));
  ok('モコモコの中には置ける', board.canPlace(dot, R + 0, C + 1));
  ok('一部だけはみ出す配置は不可', !board.canPlace(h3, R + 0, C + 0));
  ok('全部が盤面内なら可', board.canPlace(h3, R + 0, C + 1));

  board.place(dot, R + 0, C + 1, 'pink');
  ok('すでに猫がいるマスには置けない', !board.canPlace(dot, R + 0, C + 1));
  ok('盤外（負座標）は不可', !board.canPlace(dot, -1, 0));
  ok('盤外（右端超え）は不可', !board.canPlace(dot, 0, GRID_W));
}

console.log('\n=== 3. ライン完成判定 ===');
{
  // 3マスだけの行と2マスだけの行を持つ盤面を作る
  const board = new Board();
  board.activeCells.clear();
  // row0: 2マス（短いライン）/ row1: 3マス / col2: 縦3マス
  [[0, 2], [0, 3], [1, 2], [1, 3], [1, 4], [2, 2]].forEach(([r, c]) => board.activeCells.add(key(r, c)));

  board.occupiedCells.set(key(0, 2), 'pink');
  board.occupiedCells.set(key(0, 3), 'pink');
  let res = board.completedLines();
  eq('2マスしかない行は消えない', { rows: res.rows, cols: res.cols }, { rows: [], cols: [] });

  board.occupiedCells.set(key(1, 2), 'blue');
  board.occupiedCells.set(key(1, 3), 'blue');
  board.occupiedCells.set(key(1, 4), 'green');
  res = board.completedLines();
  eq('3マスの行は消える / 色は混在してよい', res.rows, [1]);

  board.occupiedCells.set(key(2, 2), 'red');
  res = board.completedLines();
  eq('縦3マスの列も同時に完成する', { rows: res.rows, cols: res.cols }, { rows: [1], cols: [2] });
  ok('同時消去のセルは重複しない', new Set(res.cells).size === res.cells.length);
  eq('消去対象セル数', res.cells.length, 5); // row1の3マス + col2の(0,2)(2,2)

  ok('MIN_LINE_LENGTH は 3', MIN_LINE_LENGTH === 3);
}

console.log('\n=== 4. 拡張ルール ===');
{
  eq('拡張数 1コンボ', expansionCountFor(1), 0);
  eq('拡張数 2コンボ', expansionCountFor(2), 1);
  eq('拡張数 3コンボ', expansionCountFor(3), 1);
  eq('拡張数 4コンボ', expansionCountFor(4), 2);
  eq('拡張数 7コンボ', expansionCountFor(7), 2);

  let violations = [];
  for (let trial = 0; trial < 400; trial++) {
    const board = new Board();
    board.reset();
    // 猫をランダムに置いて評価に影響を与える
    const free = board.freeCells();
    for (let i = 0; i < 5 && i < free.length; i++) {
      board.occupiedCells.set(free[(Math.random() * free.length) | 0], COLORS[i % COLORS.length]);
    }
    for (let step = 0; step < 40; step++) {
      const before = new Set(board.activeCells);
      const cells = pickExpansionCells(board, 3, { clearedRows: [], clearedCols: [] });
      for (const k of cells) {
        // 上下左右で既存に隣接しているか
        const r = rowOf(k), c = colOf(k);
        const adj = NEIGHBORS_4.some(([dr, dc]) => before.has(key(r + dr, c + dc)) || cells.includes(key(r + dr, c + dc)));
        if (!adj) violations.push(`孤立セル ${r},${c}`);
        if (!inGrid(r, c)) violations.push(`盤外 ${r},${c}`);
        if (before.has(k)) violations.push('既存セルを重複追加');
        board.addCell(k);
      }
      if (!isConnected(board.activeCells)) violations.push('連結が壊れた');
      if (board.activeCount > MAX_ACTIVE_CELLS) violations.push('上限超過');
      const b = board.bounds();
      if (b.minR < 0 || b.maxR >= GRID_H || b.minC < 0 || b.maxC >= GRID_W) violations.push('グリッド外へ拡張');
      if (cells.length === 0) break;
    }
  }
  ok('400回の連続拡張: 孤立/盤外/重複/非連結/上限超過なし', violations.length === 0, violations.slice(0, 5).join(' | '));

  // 上限に達したら候補が出ない
  const full = new Board();
  full.reset();
  let guard = 0;
  while (full.activeCount < MAX_ACTIVE_CELLS && guard++ < 300) {
    const cells = pickExpansionCells(full, 3, { clearedRows: [], clearedCols: [] });
    if (cells.length === 0) break;
    for (const k of cells) full.addCell(k);
  }
  ok(`人為的な上限なく広がれる (${full.activeCount}マス)`, full.activeCount > 60);
  ok('内部グリッドを超えては広がらない', full.activeCount <= MAX_ACTIVE_CELLS);
}

console.log('\n=== 5. ピース生成 ===');
{
  const need = ['1マス', '縦2', '横2', '縦3', '横3', '2x2', 'L字3', 'L字4', 'T字4', 'ジグザグ4'];
  const has = {
    '1マス': ALL_SHAPES.some((s) => s.size === 1),
    '縦2': ALL_SHAPES.some((s) => s.id === 'v2'),
    '横2': ALL_SHAPES.some((s) => s.id === 'h2'),
    '縦3': ALL_SHAPES.some((s) => s.id === 'v3'),
    '横3': ALL_SHAPES.some((s) => s.id === 'h3'),
    '2x2': ALL_SHAPES.some((s) => s.id === 'sq'),
    'L字3': ALL_SHAPES.filter((s) => s.id.startsWith('l3')).length === 4,
    'L字4': ALL_SHAPES.filter((s) => s.id.startsWith('l4') || s.id.startsWith('j4')).length === 8,
    'T字4': ALL_SHAPES.filter((s) => s.id.startsWith('t4')).length === 4,
    'ジグザグ4': ALL_SHAPES.filter((s) => s.id.startsWith('s4') || s.id.startsWith('z4')).length === 4,
  };
  ok(`必要な形が全種類ある (${ALL_SHAPES.length}バリエーション)`, need.every((n) => has[n]),
    need.filter((n) => !has[n]).join(','));

  const gen = new PieceGenerator();
  let guaranteed = true, smallSeen = 0, rounds = 0;
  for (let trial = 0; trial < 300; trial++) {
    const board = new Board();
    board.reset();
    // 空きを削って厳しい盤面にする
    const free = board.freeCells();
    for (let i = 0; i < free.length * 0.75; i++) board.occupiedCells.set(free[i], 'pink');
    const q = gen.generateQueue(board);
    if (q === null) continue;
    rounds++;
    if (!q.some((p) => board.canPlaceAnywhere(p.shape))) guaranteed = false;
    if (q.some((p) => p.shape.size <= 2)) smallSeen++;
  }
  ok('狭い盤面でも「最低1つは置ける」保証が守られる', guaranteed);
  ok(`狭い盤面では小さいピースが高確率で出る (${Math.round((smallSeen / rounds) * 100)}%)`, smallSeen / rounds > 0.6);

  // 完全に埋まった盤面では null（=詰み）
  const dead = new Board();
  dead.reset();
  for (const k of dead.activeCells) dead.occupiedCells.set(k, 'pink');
  eq('置く場所が無ければ null を返す', gen.generateQueue(dead), null);
}

console.log('\n=== 6. スコア計算 ===');
{
  eq('タイル1マス', SCORE.TILE, 10);
  eq('1ライン', lineBaseScore(1), 100);
  eq('2ライン同時', lineBaseScore(2), 300);
  eq('3ライン同時', lineBaseScore(3), 600);
  eq('4ライン同時', lineBaseScore(4), 900);
  eq('コンボ倍率 1', comboMultiplier(1), 1);
  eq('コンボ倍率 2', comboMultiplier(2), 1.2);
  eq('コンボ倍率 3', comboMultiplier(3), 1.5);
  eq('コンボ倍率 4', comboMultiplier(4), 2.0);
  ok('コンボ倍率 5以上は上昇し続ける', comboMultiplier(5) > comboMultiplier(4) && comboMultiplier(6) > comboMultiplier(5));
  eq('拡張1マス', SCORE.EXPAND_CELL, 50);
  eq('上限後の代替ボーナス', SCORE.MAX_AREA_CELL, 100);
}

console.log('\n=== 7. 通しシミュレーション（1手ごとの不変条件） ===');
{
  const gen = new PieceGenerator();
  const problems = [];
  let games = 0, totalTurns = 0, maxCombo = 0, maxArea = 0, expansions = 0, maxScore = 0;

  for (let g = 0; g < 200; g++) {
    const board = new Board();
    board.reset();
    gen.reset();
    let queue = gen.generateQueue(board);
    if (!queue) { problems.push('初手から詰み'); continue; }
    let combo = 0, score = 0, turns = 0;

    while (turns < 4000) {
      // 置ける手を探す（適当な方策: 最初に見つかった場所）
      let acted = false;
      for (let slot = 0; slot < queue.length; slot++) {
        const piece = queue[slot];
        if (!piece) continue;
        const spot = board.findPlacement(piece.shape);
        if (!spot) continue;

        const placed = board.place(piece.shape, spot.row, spot.col, piece.color);
        score += placed.length * SCORE.TILE;
        queue[slot] = null;
        turns++;
        acted = true;

        const lines = board.completedLines();
        const n = lines.rows.length + lines.cols.length;
        if (n > 0) {
          // 短いラインが混ざっていないか
          for (const r of lines.rows) if (board.rowCells(r).length < MIN_LINE_LENGTH) problems.push('短い行が消えた');
          for (const c of lines.cols) if (board.colCells(c).length < MIN_LINE_LENGTH) problems.push('短い列が消えた');
          board.clearCells(lines.cells);
          combo++;
          score += lineBaseScore(n) * comboMultiplier(combo);
          const count = expansionCountFor(combo);
          if (count > 0) {
            if (board.isAtMaxArea) {
              score += count * SCORE.MAX_AREA_CELL;
            } else {
              const cells = pickExpansionCells(board, count, { clearedRows: lines.rows, clearedCols: lines.cols });
              for (const k of cells) board.addCell(k);
              score += cells.length * SCORE.EXPAND_CELL;
              score += (count - cells.length) * SCORE.MAX_AREA_CELL;
              expansions += cells.length;
            }
          }
        } else {
          combo = 0;
        }

        // ---- 不変条件 ----
        if (!isConnected(board.activeCells)) problems.push('モコモコが分断された');
        if (board.activeCount > MAX_ACTIVE_CELLS) problems.push('エリア上限超過');
        for (const k of board.occupiedCells.keys()) {
          if (!board.activeCells.has(k)) problems.push('モコモコ外に猫が存在');
        }
        const b = board.bounds();
        if (b.maxR >= GRID_H || b.maxC >= GRID_W || b.minR < 0 || b.minC < 0) problems.push('グリッド外');
        break;
      }
      if (!acted) break;

      if (queue.every((p) => p === null)) {
        const next = gen.generateQueue(board);
        if (!next) break;
        queue = next;
      }
      if (!queue.some((p) => p && board.canPlaceAnywhere(p.shape))) break; // ゲームオーバー
      maxCombo = Math.max(maxCombo, combo);
    }
    games++;
    totalTurns += turns;
    maxArea = Math.max(maxArea, board.activeCount);
    maxScore = Math.max(maxScore, Math.round(score));
  }

  ok('200ゲーム: 不変条件の違反なし', problems.length === 0, [...new Set(problems)].slice(0, 5).join(' | '));
  ok('すべてのゲームがゲームオーバーで正常終了', games === 200);
  console.log(`      平均 ${Math.round(totalTurns / games)} 手 / 最大コンボ ${maxCombo} / 最大エリア ${maxArea} / 累計拡張 ${expansions} / 最高スコア ${maxScore}`);
  ok('ライン消去とコンボが実際に発生している', maxCombo >= 2);
  ok('モコモコが初期(最大20)より拡張されている', maxArea > 20);
}

console.log('\n=== 8. 候補列挙の健全性 ===');
{
  const board = new Board();
  board.reset();
  const cands = expansionCandidates(board.activeCells);
  ok('候補はすべて未使用セル', cands.every((k) => !board.activeCells.has(k)));
  ok('候補はすべてグリッド内', cands.every((k) => inGrid(rowOf(k), colOf(k))));
  ok('候補はすべて既存セルに4近傍で隣接', cands.every((k) => board.activeNeighborCount(k) > 0));
}

console.log(`\n===== ${pass} PASS / ${fail} FAIL =====`);
process.exit(fail ? 1 : 0);
