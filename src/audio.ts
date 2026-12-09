import type { GameOptions } from './types.js';

/**
 * 効果音は Web Audio API で合成する（外部ファイルなし）。
 */
class AudioEngine {
  private ctx: AudioContext | null = null;
  private opts: GameOptions = { sound: true, vibe: true };
  private bgm: HTMLAudioElement | null = null;
  private unlocked = false;

  private hiddenNow = false;
  private lifecycleBound = false;

  /**
   * アプリを閉じた・ホームに戻った・別のタブにした時は BGM と効果音を止め、
   * 戻ってきたら（音がオンなら）また流す。
   */
  bindLifecycle(): void {
    if (this.lifecycleBound) return;
    this.lifecycleBound = true;
    const sleep = (): void => {
      this.hiddenNow = true;
      this.pauseBgm();
      if (this.ctx && this.ctx.state === 'running') void this.ctx.suspend().catch(() => undefined);
    };
    const wake = (): void => {
      if (document.visibilityState !== 'visible') return;
      this.hiddenNow = false;
      if (!this.unlocked || !this.opts.sound) return;
      if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined);
      this.playBgm();
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') sleep();
      else wake();
    });
    window.addEventListener('pagehide', sleep);
    window.addEventListener('pageshow', wake);
    document.addEventListener('freeze', sleep);
    document.addEventListener('resume', wake);
    // iOS アプリ側（SceneDelegate）からも、裏に回った・戻ったを知らせてもらう
    (window as unknown as { cosmiiAudio?: { sleep(): void; wake(): void } }).cosmiiAudio = {
      sleep,
      wake: () => {
        this.hiddenNow = false;
        wake();
      },
    };
  }

  bindOptions(opts: GameOptions): void {
    this.opts = opts;
    if (!this.opts.sound) this.pauseBgm();
    else if (this.unlocked) this.playBgm();
  }

  /** 最初のユーザー操作で解錠する */
  unlock(): void {
    this.unlocked = true;
    if (!this.opts.sound) {
      this.pauseBgm();
      return;
    }
    const ctx = this.ensure();
    if (ctx && ctx.state === 'suspended') void ctx.resume();
    this.playBgm();
  }

  private ensureBgm(): HTMLAudioElement | null {
    if (this.bgm) return this.bgm;
    try {
      const bgm = new Audio('Asset/BGM.mp3');
      bgm.loop = true;
      bgm.preload = 'auto';
      bgm.volume = 0.32;
      this.bgm = bgm;
    } catch {
      this.bgm = null;
    }
    return this.bgm;
  }

  private playBgm(): void {
    // 画面が見えていない間は流さない
    if (this.hiddenNow || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) return;
    const bgm = this.ensureBgm();
    if (!bgm || !this.opts.sound) return;
    const play = bgm.play();
    if (play && typeof play.catch === 'function') void play.catch(() => undefined);
  }

  private pauseBgm(): void {
    if (!this.bgm) return;
    this.bgm.pause();
  }

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    try {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
    } catch {
      this.ctx = null;
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType,
    gain: number,
    delay = 0,
    slideTo?: number,
  ): void {
    if (!this.opts.sound) return;
    const ctx = this.ensure();
    if (!ctx) return;
    if (ctx.state === 'suspended') void ctx.resume();

    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + duration);
    }
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(amp);
    amp.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  /* ---------------- 効果音 ---------------- */

  place(): void {
    this.tone(520, 0.06, 'square', 0.05);
    this.vibrate(10);
  }

  invalid(): void {
    this.tone(150, 0.09, 'sawtooth', 0.03);
  }

  pick(): void {
    this.tone(760, 0.04, 'sine', 0.035);
  }

  /** ライン完成 */
  match(lineCount: number, combo: number): void {
    const base = 620 + Math.min(combo, 6) * 60;
    const steps = Math.min(3 + lineCount, 6);
    for (let i = 0; i < steps; i++) {
      this.tone(base * Math.pow(1.18, i), 0.13, 'triangle', 0.055, i * 0.055);
    }
    this.vibrate(lineCount >= 2 ? [18, 40, 26] : 24);
  }

  /**
   * データバブル用の音。3つを重ねる。
   *   1) 柔らかい「ポン」という泡の音
   *   2) 短いデジタルノイズ
   *   3) コンボ数で音程が上がる電子音
   * すべて Web Audio API で合成しており、外部素材は使っていない。
   */
  dataBurst(lineCount: number, combo: number): void {
    // 1) ポン（低い方から一気に上げる短い正弦波）
    this.tone(210, 0.11, 'sine', 0.075, 0, 620);
    this.tone(330, 0.09, 'sine', 0.05, 0.02, 880);

    // 2) デジタルノイズ
    this.noise(0.09, 0.05, 1400 + Math.min(combo, 6) * 500);

    // 3) 電子音：コンボが増えるほど高くなる
    const base = 560 * Math.pow(1.11, Math.min(combo, 8) - 1);
    const steps = Math.min(2 + lineCount, 5);
    for (let i = 0; i < steps; i++) {
      this.tone(base * Math.pow(1.2, i), 0.12, 'triangle', 0.045, 0.05 + i * 0.05);
    }
    this.vibrate(combo >= 3 ? [16, 34, 22] : 20);
  }

  /** ラインが揃わなかったときの、ごく短い低音 */
  failPuff(): void {
    this.tone(240, 0.07, 'sine', 0.03, 0, 190);
    this.noise(0.05, 0.018, 700);
  }

  /** 短いノイズ（バグっぽさ用）。バンドパスで刺さらない帯域にする */
  private noise(duration: number, gain: number, freq: number): void {
    if (!this.opts.sound) return;
    const ctx = this.ensure();
    if (!ctx) return;
    if (ctx.state === 'suspended') void ctx.resume();
    const t0 = ctx.currentTime;
    const frames = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.setValueAtTime(freq, t0);
    band.Q.setValueAtTime(1.1, t0);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(gain, t0);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(band);
    band.connect(amp);
    amp.connect(ctx.destination);
    src.start(t0);
    src.stop(t0 + duration + 0.02);
  }

  /** モコモコ拡張：やわらかいポップ音 + 電子音（エラー音にならないよう上向き） */
  expand(index = 0): void {
    const d = index * 0.09;
    // ぽふっとしたポップ
    this.tone(300, 0.09, 'sine', 0.06, d, 720);
    // きらっとした電子音を重ねる
    this.tone(1180, 0.16, 'triangle', 0.03, d + 0.03, 1560);
    this.vibrate(14);
  }

  maxArea(): void {
    this.tone(880, 0.18, 'triangle', 0.05, 0);
    this.tone(1320, 0.22, 'sine', 0.04, 0.08);
  }

  comboLost(): void {
    this.tone(400, 0.14, 'sine', 0.035, 0, 260);
  }

  gameOver(): void {
    [440, 370, 294, 220].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.055, i * 0.13));
    this.vibrate([30, 60, 30]);
  }

  private vibrate(pattern: number | number[]): void {
    if (!this.opts.vibe) return;
    if (typeof navigator.vibrate === 'function') navigator.vibrate(pattern);
  }
}

export const audio = new AudioEngine();
