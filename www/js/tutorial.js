import { isTutorialDone, markTutorialDone } from './storage.js';
import { HOWTO_PAGES, buildIllust } from './howto.js';
// はじめての人には、あそびかたの中から大事な4枚だけを見せる（フィーバーなどは遊びながら）
const STEPS = HOWTO_PAGES.filter((p) => ['place', 'clear', 'grow', 'skills'].includes(p.kind));
/**
 * 初回チュートリアル。
 * 4枚の説明カードのあと、実際にピースを1つ置かせて完了する。
 */
export class Tutorial {
    constructor(host) {
        this.host = host;
        this.index = 0;
        this.awaitingPlacement = false;
        this.running = false;
        this.root = this.must('tutorial');
        this.stepEl = this.must('tutorialStep');
        this.titleEl = this.must('tutorialTitle');
        this.bodyEl = this.must('tutorialBody');
        this.nextEl = this.must('tutorialNext');
        this.nextEl.addEventListener('click', () => this.advance());
    }
    must(id) {
        const el = document.getElementById(id);
        if (!el)
            throw new Error(`要素が見つかりません: #${id}`);
        return el;
    }
    get active() {
        return this.running;
    }
    /** 操作チュートリアル待ち（この間だけドラッグを許可する） */
    get waitingForPlacement() {
        return this.awaitingPlacement;
    }
    static shouldRun() {
        return !isTutorialDone();
    }
    start() {
        this.running = true;
        this.index = 0;
        this.awaitingPlacement = false;
        this.render();
        this.root.classList.remove('hidden');
    }
    render() {
        const step = STEPS[this.index];
        if (!step)
            return;
        this.stepEl.textContent = `${this.index + 1} / ${STEPS.length}`;
        this.titleEl.textContent = step.title;
        this.bodyEl.textContent = step.body;
        const ill = document.getElementById('tutorialIllust');
        if (ill) {
            ill.textContent = '';
            ill.appendChild(buildIllust(step.kind));
        }
        const label = this.nextEl.querySelector('#tutorialNextLabel') ?? this.nextEl;
        label.textContent = this.index === STEPS.length - 1 ? 'やってみる' : 'つぎへ';
    }
    advance() {
        if (this.index < STEPS.length - 1) {
            this.index++;
            this.render();
            return;
        }
        // 説明おわり → 実際に1つ置いてもらう
        this.awaitingPlacement = true;
        this.stepEl.textContent = 'ためしてみよう';
        this.titleEl.textContent = '光っている場所へ置いてみよう';
        this.bodyEl.textContent = '下のCosmiiピースを白いマスへドラッグ';
        this.nextEl.classList.add('hidden');
        const ill = document.getElementById('tutorialIllust');
        if (ill)
            ill.textContent = '';
        this.root.classList.add('tutorial-compact');
        this.host.showPlacementHint();
    }
    /** ピースが1つ置かれたら呼ぶ */
    notifyPlacement() {
        if (!this.running || !this.awaitingPlacement)
            return;
        this.finish();
    }
    finish() {
        this.running = false;
        this.awaitingPlacement = false;
        this.host.hidePlacementHint();
        this.root.classList.add('hidden');
        this.root.classList.remove('tutorial-compact');
        this.nextEl.classList.remove('hidden');
        markTutorialDone();
    }
    /** 設定からのスキップ */
    skip() {
        if (!this.running)
            return;
        this.finish();
    }
}
//# sourceMappingURL=tutorial.js.map