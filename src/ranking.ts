/**
 * Supabase を使った週間ランキング。
 *
 * このプロジェクトはバンドラを使わず tsc の出力をそのまま読み込む構成なので、
 * @supabase/supabase-js は入れず、必要な3つの呼び出しだけを fetch で書いている。
 *   - 匿名サインイン        POST /auth/v1/signup
 *   - トークン更新          POST /auth/v1/token?grant_type=refresh_token
 *   - RPC                   POST /rest/v1/rpc/<関数名>
 *
 * ネットワークが無くてもゲームは通常どおり遊べる。
 * 失敗はすべて呼び出し側へ「結果なし」として返し、例外は投げない。
 */

import { SUPABASE_URL, SUPABASE_KEY, STORAGE } from './config.js';

/* ---------------- 型 ---------------- */

/** DB が返す3種類に、クライアント側の『サーバがエラーを返した』を足したもの */
export type SubmitStatus = 'ok' | 'rejected' | 'rate_limited' | 'error';

export interface SubmitResult {
  status: SubmitStatus;
  weekKey: string;
  bestScore: number | null;
  rank: number | null;
  total: number | null;
}

export interface RankInfo {
  weekKey: string;
  score: number | null;
  rank: number | null;
  total: number;
}

export interface LeaderboardRow {
  rank: number;
  name: string;
  score: number;
  maxCombo: number;
  isMe: boolean;
}

/** 送信したいプレイ結果 */
export interface RunSummary {
  name: string;
  score: number;
  maxCombo: number;
  area: number;
  linesCleared: number;
  turns: number;
  durationMs: number;
}

/** post() の結果。通信できないのか、サーバに拒否されたのかを区別する */
type PostResult =
  | { kind: 'ok'; body: unknown }
  | { kind: 'error'; status: number }
  | { kind: 'offline' };

interface Session {
  accessToken: string;
  refreshToken: string;
  /** 期限（epoch ミリ秒） */
  expiresAt: number;
}

/* ---------------- セッションの保存 ---------------- */

function readSession(): Session | null {
  try {
    const raw = localStorage.getItem(STORAGE.session);
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<Session>;
    if (typeof s.accessToken !== 'string' || typeof s.refreshToken !== 'string') return null;
    return {
      accessToken: s.accessToken,
      refreshToken: s.refreshToken,
      expiresAt: Number(s.expiresAt) || 0,
    };
  } catch {
    return null;
  }
}

function writeSession(s: Session | null): void {
  try {
    if (s) localStorage.setItem(STORAGE.session, JSON.stringify(s));
    else localStorage.removeItem(STORAGE.session);
  } catch {
    /* プライベートモードなどでは保存できないが、その回のプレイでは使える */
  }
}

/* ---------------- 本体 ---------------- */

class Ranking {
  private session: Session | null = null;
  /** 同時に何度もサインインしないよう、進行中の処理を共有する */
  private authInFlight: Promise<Session | null> | null = null;
  /** 設定漏れなどで使えないときは、以降の通信をやめる */
  private disabled = false;

  get isConfigured(): boolean {
    return !this.disabled && SUPABASE_URL.length > 0 && SUPABASE_KEY.length > 0;
  }

  /** 起動時に呼ぶ。失敗しても何も起きない */
  async init(): Promise<void> {
    if (!this.isConfigured) return;
    this.session = readSession();
    await this.ensureSession();
  }

  /* ---------------- 認証 ---------------- */

  private async ensureSession(): Promise<Session | null> {
    if (!this.isConfigured) return null;

    const now = Date.now();
    if (this.session && this.session.expiresAt > now + 60_000) return this.session;
    if (this.authInFlight) return this.authInFlight;

    this.authInFlight = (async () => {
      // まずは更新を試し、だめなら匿名で作り直す
      if (this.session?.refreshToken) {
        const refreshed = await this.refresh(this.session.refreshToken);
        if (refreshed) return refreshed;
      }
      return this.signInAnonymously();
    })();

    try {
      this.session = await this.authInFlight;
    } finally {
      this.authInFlight = null;
    }
    return this.session;
  }

  private toSession(body: unknown): Session | null {
    const b = body as { access_token?: string; refresh_token?: string; expires_in?: number };
    if (typeof b?.access_token !== 'string' || typeof b?.refresh_token !== 'string') return null;
    const s: Session = {
      accessToken: b.access_token,
      refreshToken: b.refresh_token,
      expiresAt: Date.now() + (Number(b.expires_in) || 3600) * 1000,
    };
    writeSession(s);
    return s;
  }

  private async signInAnonymously(): Promise<Session | null> {
    const res = await this.post(`${SUPABASE_URL}/auth/v1/signup`, {}, SUPABASE_KEY);
    if (res.kind === 'error') {
      // 匿名サインインが無効なプロジェクトなど。設定の問題なので以降は諦める
      this.disabled = true;
      return null;
    }
    if (res.kind !== 'ok') return null; // 圏外。次回また試す
    return this.toSession(res.body);
  }

  private async refresh(refreshToken: string): Promise<Session | null> {
    const res = await this.post(
      `${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`,
      { refresh_token: refreshToken },
      SUPABASE_KEY,
    );
    if (res.kind !== 'ok') {
      if (res.kind === 'error') writeSession(null); // 期限切れ。作り直す
      return null;
    }
    return this.toSession(res.body);
  }

  /* ---------------- HTTP ---------------- */

  private async post(url: string, payload: unknown, bearer: string): Promise<PostResult> {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${bearer}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        // サーバまでは届いている。原因が分かるようログには残す
        const detail = await res.text().catch(() => '');
        console.warn(`[ranking] ${res.status} ${url}`, detail.slice(0, 300));
        return { kind: 'error', status: res.status };
      }
      return { kind: 'ok', body: (await res.json()) as unknown };
    } catch {
      return { kind: 'offline' }; // 圏外など。ゲーム側は何事もなく続行する
    }
  }

  /** RPC を呼ぶ。ログインが要る場合は先に済ませる */
  private async rpc(fn: string, args: Record<string, unknown>, needsAuth: boolean): Promise<PostResult> {
    if (!this.isConfigured) return { kind: 'offline' };
    let bearer = SUPABASE_KEY;
    if (needsAuth) {
      const s = await this.ensureSession();
      if (!s) return { kind: 'offline' };
      bearer = s.accessToken;
    }
    let res = await this.post(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, args, bearer);
    // 401 はトークン切れ。作り直して1度だけ再試行する
    if (needsAuth && res.kind === 'error' && res.status === 401) {
      writeSession(null);
      this.session = null;
      const s = await this.ensureSession();
      if (!s) return res;
      res = await this.post(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, args, s.accessToken);
    }
    return res;
  }

  /* ---------------- 公開API ---------------- */

  /** スコアを送る。送れなければ null */
  async submit(run: RunSummary): Promise<SubmitResult | null> {
    const res = await this.rpc(
      'submit_score',
      {
        p_name: run.name,
        p_score: Math.max(0, Math.round(run.score)),
        p_max_combo: Math.max(0, Math.round(run.maxCombo)),
        p_area: Math.max(0, Math.round(run.area)),
        p_lines_cleared: Math.max(0, Math.round(run.linesCleared)),
        p_turns: Math.max(0, Math.round(run.turns)),
        p_duration_ms: Math.max(0, Math.round(run.durationMs)),
      },
      true,
    );
    if (res.kind === 'error') return { status: 'error', weekKey: '', bestScore: null, rank: null, total: null };
    if (res.kind !== 'ok') return null;
    const row = Array.isArray(res.body) ? (res.body[0] as Record<string, unknown> | undefined) : undefined;
    if (!row) return null;

    const status = String(row['status'] ?? '');
    if (status !== 'ok' && status !== 'rejected' && status !== 'rate_limited') return null;

    return {
      status,
      weekKey: String(row['week_key'] ?? ''),
      bestScore: numOrNull(row['best_score']),
      rank: numOrNull(row['rank']),
      total: numOrNull(row['total']),
    };
  }

  /** 自分の今週の順位 */
  async myRank(): Promise<RankInfo | null> {
    const res = await this.rpc('my_weekly_rank', {}, true);
    if (res.kind !== 'ok') return null;
    const row = Array.isArray(res.body) ? (res.body[0] as Record<string, unknown> | undefined) : undefined;
    if (!row) return null;
    return {
      weekKey: String(row['week_key'] ?? ''),
      score: numOrNull(row['score']),
      rank: numOrNull(row['rank']),
      total: Number(row['total']) || 0,
    };
  }

  /** 今週の上位。未ログインでも読める */
  async leaderboard(limit = 30): Promise<LeaderboardRow[] | null> {
    const res = await this.rpc('weekly_leaderboard', { p_limit: limit }, false);
    if (res.kind !== 'ok' || !Array.isArray(res.body)) return null;
    return res.body.map((r) => {
      const row = r as Record<string, unknown>;
      return {
        rank: Number(row['rank']) || 0,
        name: String(row['name'] ?? ''),
        score: Number(row['score']) || 0,
        maxCombo: Number(row['max_combo']) || 0,
        isMe: row['is_me'] === true,
      };
    });
  }
}

const numOrNull = (v: unknown): number | null =>
  v === null || v === undefined ? null : Number(v);

export const ranking = new Ranking();
