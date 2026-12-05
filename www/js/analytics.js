const GAME_KEY = 'bd6dbe46b743b1b4645a513029228d58';
const SECRET_KEY = '54095062415fdb9f707fd5d7fd8fc066e58499e4';
const BUILD = '2.0.0';
class Analytics {
    constructor() {
        this.ready = false;
        this.warned = false;
    }
    init() {
        if (this.ready || navigator.webdriver)
            return;
        const ga = this.api();
        if (!ga) {
            this.warnMissing();
            return;
        }
        ga.setEnabledInfoLog(false);
        ga.setEnabledVerboseLog(false);
        ga.configureBuild(BUILD);
        ga.initialize(GAME_KEY, SECRET_KEY);
        this.ready = true;
    }
    trackRevive(score, cost) {
        this.design(`game:revive:${cost}`, score);
    }
    trackGameStart(kind) {
        this.design(`game:start:${kind}`);
    }
    trackTutorialReplay() {
        this.design('tutorial:replay');
    }
    trackLineClear(combo, lineCount, score, area) {
        this.design(`match:lines:${lineCount}`, score, { combo, area });
        if (combo >= 2)
            this.design(`combo:${Math.min(combo, 10)}`, combo, { lineCount, area });
    }
    trackFeverStart(combo, score, area) {
        this.design('fever:start', combo, { score, area });
    }
    trackGameOver(score, maxCombo, area, lines) {
        this.design('game:over', score, { maxCombo, area, lines });
    }
    trackSetting(name, enabled) {
        this.design(`setting:${name}:${enabled ? 'on' : 'off'}`);
    }
    design(eventId, value, fields) {
        if (!this.ready)
            this.init();
        const ga = this.api();
        if (!this.ready || !ga)
            return;
        ga.addDesignEvent(eventId, value, fields);
    }
    api() {
        return window.gameanalytics?.GameAnalytics ?? null;
    }
    warnMissing() {
        if (this.warned)
            return;
        this.warned = true;
        console.warn('GameAnalytics SDK was not loaded.');
    }
}
export const analytics = new Analytics();
//# sourceMappingURL=analytics.js.map