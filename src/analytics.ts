type GameAnalyticsApi = {
  configureBuild(build?: string): void;
  initialize(gameKey?: string, gameSecret?: string): void;
  addDesignEvent(eventId: string, value?: number, customFields?: Record<string, unknown>): void;
  setEnabledInfoLog(flag?: boolean): void;
  setEnabledVerboseLog(flag?: boolean): void;
};

declare global {
  interface Window {
    gameanalytics?: {
      GameAnalytics?: GameAnalyticsApi;
    };
  }
}

const GAME_KEY = 'bd6dbe46b743b1b4645a513029228d58';
const SECRET_KEY = '54095062415fdb9f707fd5d7fd8fc066e58499e4';
const BUILD = '1';

class Analytics {
  private ready = false;
  private warned = false;

  init(): void {
    if (this.ready || navigator.webdriver) return;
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

  trackRevive(score: number, cost: number): void {
    this.design(`game:revive:${cost}`, score);
  }

  trackGameStart(kind: 'new' | 'resume'): void {
    this.design(`game:start:${kind}`);
  }

  trackTutorialReplay(): void {
    this.design('tutorial:replay');
  }

  trackLineClear(combo: number, lineCount: number, score: number, area: number): void {
    this.design(`match:lines:${lineCount}`, score, { combo, area });
    if (combo >= 2) this.design(`combo:${Math.min(combo, 10)}`, combo, { lineCount, area });
  }

  trackFeverStart(combo: number, score: number, area: number): void {
    this.design('fever:start', combo, { score, area });
  }

  trackGameOver(score: number, maxCombo: number, area: number, lines: number): void {
    this.design('game:over', score, { maxCombo, area, lines });
  }

  trackSetting(name: 'sound' | 'vibe', enabled: boolean): void {
    this.design(`setting:${name}:${enabled ? 'on' : 'off'}`);
  }

  private design(eventId: string, value?: number, fields?: Record<string, unknown>): void {
    if (!this.ready) this.init();
    const ga = this.api();
    if (!this.ready || !ga) return;
    ga.addDesignEvent(eventId, value, fields);
  }

  private api(): GameAnalyticsApi | null {
    return window.gameanalytics?.GameAnalytics ?? null;
  }

  private warnMissing(): void {
    if (this.warned) return;
    this.warned = true;
    console.warn('GameAnalytics SDK was not loaded.');
  }
}

export const analytics = new Analytics();
