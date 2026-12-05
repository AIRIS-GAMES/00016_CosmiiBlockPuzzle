-- ============================================================================
--  Bugneco ランキング — Supabase スキーマ案
--
--  方針
--    * ログインは「匿名サインイン」。auth.uid() を本人確認の唯一の根拠にする。
--    * テーブルへの直接の書き込みは一切許可しない。書き込みは RPC 経由だけ。
--    * 週の区切りはサーバ側で決める（クライアントが過去の週へ書き込めないように）。
--    * スコアはブラウザで計算されるため、完全な不正防止はできない。
--      ここでできるのは「明らかにおかしい値を弾く」ことと「監査ログを残す」ことまで。
--
--  事前準備
--    Dashboard > Authentication > Providers > Anonymous sign-ins を ON
-- ============================================================================


-- ============================================================================
--  1. テーブル
-- ============================================================================

-- プレイヤー。auth.users と 1:1 で、表示名だけを持つ。
create table if not exists public.players (
  id          uuid        primary key references auth.users (id) on delete cascade,
  name        text        not null default 'ななしのバグ猫'
                          check (char_length(btrim(name)) between 1 and 12),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- 週間ベスト。1人1週につき1行だけを持ち、より高いスコアが来たら上書きする。
-- ランキング表示はこの1枚だけを見るので、行数はプレイヤー数×週数に収まる。
create table if not exists public.weekly_scores (
  player_id      uuid        not null references public.players (id) on delete cascade,
  week_key       text        not null,                    -- 'IYYY-Www'（例 2026-W36）
  score          integer     not null check (score >= 0),
  max_combo      smallint    not null default 0 check (max_combo between 0 and 999),
  area           smallint    not null default 0 check (area between 0 and 108),
  lines_cleared  integer     not null default 0 check (lines_cleared >= 0),
  turns          integer     not null default 0 check (turns >= 0),
  duration_ms    integer     not null default 0 check (duration_ms >= 0),
  achieved_at    timestamptz not null default now(),
  primary key (player_id, week_key)
);

-- 全プレイの記録（監査用）。
-- 不正の調査と、下の「妥当な上限」を実データから決め直すために残す。
create table if not exists public.runs (
  id             bigint      generated always as identity primary key,
  player_id      uuid        not null references public.players (id) on delete cascade,
  week_key       text        not null,
  score          integer     not null,
  max_combo      smallint    not null default 0,
  area           smallint    not null default 0,
  lines_cleared  integer     not null default 0,
  turns          integer     not null default 0,
  duration_ms    integer     not null default 0,
  accepted       boolean     not null default true,       -- 妥当性チェックを通ったか
  created_at     timestamptz not null default now()
);


-- ============================================================================
--  2. インデックス
-- ============================================================================

-- ランキングの並べ替えと「自分より上に何人いるか」の数え上げ。
-- 同点は先に到達した人を上位にするため achieved_at を昇順で第2キーに入れる。
create index if not exists weekly_scores_rank_idx
  on public.weekly_scores (week_key, score desc, achieved_at asc);

create index if not exists weekly_scores_player_idx
  on public.weekly_scores (player_id);

-- レート制限のカウント用
create index if not exists runs_player_time_idx
  on public.runs (player_id, created_at desc);


-- ============================================================================
--  3. Row Level Security
--     読み取りだけ開放し、書き込みポリシーは作らない（= 直接の書き込みは全拒否）。
-- ============================================================================

alter table public.players       enable row level security;
alter table public.weekly_scores enable row level security;
alter table public.runs          enable row level security;

-- ランキング表示のため、名前とスコアは誰でも読める
drop policy if exists players_read on public.players;
create policy players_read on public.players
  for select using (true);

drop policy if exists weekly_scores_read on public.weekly_scores;
create policy weekly_scores_read on public.weekly_scores
  for select using (true);

-- 他人のプレイ履歴は見せない
drop policy if exists runs_read_own on public.runs;
create policy runs_read_own on public.runs
  for select using (auth.uid() = player_id);

-- INSERT / UPDATE / DELETE のポリシーは意図的に作らない。
-- 更新はすべて下の security definer 関数を通す。


-- ============================================================================
--  4. スコア送信 RPC
-- ============================================================================

create or replace function public.submit_score(
  p_name          text,
  p_score         integer,
  p_max_combo     integer default 0,
  p_area          integer default 0,
  p_lines_cleared integer default 0,
  p_turns         integer default 0,
  p_duration_ms   integer default 0
)
returns table (status text, week_key text, best_score integer, rank integer, total integer)
language plpgsql
security definer
set search_path = public
as $$
-- OUT パラメータ（week_key / score / rank / total）と列名がぶつかるため、
-- 曖昧なときは列を優先させる。これが無いと on conflict で 42702 になる。
#variable_conflict use_column
declare
  v_uid    uuid    := auth.uid();
  v_week   text    := to_char(now() at time zone 'utc', 'IYYY"-W"IW');
  v_recent integer;
  v_cap    integer;
  v_name   text;
  v_turns  integer := greatest(coalesce(p_turns, 0), 0);
begin
  -- 未認証だけは例外にする（残すものが無いので巻き戻っても困らない）
  if v_uid is null then
    raise exception '認証されていません' using errcode = '28000';
  end if;

  -- 名前は CHECK 制約に合わせてここで切り詰める
  v_name := coalesce(nullif(left(btrim(p_name), 12), ''), 'ななしのバグ猫');

  -- --------------------------------------------------------------------
  -- レート制限：1時間に30件まで。
  -- --------------------------------------------------------------------
  select count(*) into v_recent
    from public.runs
   where player_id = v_uid
     and created_at > now() - interval '1 hour';

  if v_recent >= 30 then
    return query select 'rate_limited'::text, v_week, null::integer, null::integer, null::integer;
    return;
  end if;

  -- プレイヤー行を用意（拒否したときも runs の外部キーに必要）
  insert into public.players (id, name)
  values (v_uid, v_name)
  on conflict (id) do update
     set name       = excluded.name,
         updated_at = now();

  -- --------------------------------------------------------------------
  -- 妥当性の上限。
  --   1手で入りうる最大は「タイル40点 + 5ライン同時1200点 × コンボ倍率 + 拡張150点」。
  --   倍率はコンボ数で伸び続けるので厳密な上限は出せない。
  --   ここでは「まず到達しない」線を引き、実データ(runs)を見て調整する前提の値にする。
  --
  --   例外ではなく status で返すのが要点。
  --   raise exception にすると、直前に入れた監査ログも一緒にロールバックされてしまう。
  -- --------------------------------------------------------------------
  v_cap := 20000 + v_turns * 15000;

  if coalesce(p_score, -1) < 0
     or p_score > v_cap
     or coalesce(p_duration_ms, 0) < v_turns * 250 then
    insert into public.runs (player_id, week_key, score, max_combo, area,
                             lines_cleared, turns, duration_ms, accepted)
    values (v_uid, v_week, greatest(coalesce(p_score, 0), 0), coalesce(p_max_combo, 0),
            coalesce(p_area, 0), coalesce(p_lines_cleared, 0), v_turns,
            coalesce(p_duration_ms, 0), false);

    return query select 'rejected'::text, v_week, null::integer, null::integer, null::integer;
    return;
  end if;

  -- 監査ログ
  insert into public.runs (player_id, week_key, score, max_combo, area,
                           lines_cleared, turns, duration_ms, accepted)
  values (v_uid, v_week, p_score, coalesce(p_max_combo, 0), coalesce(p_area, 0),
          coalesce(p_lines_cleared, 0), v_turns, coalesce(p_duration_ms, 0), true);

  -- --------------------------------------------------------------------
  -- 週間ベストを更新。スコアが伸びたときだけ達成時刻を進める。
  -- --------------------------------------------------------------------
  insert into public.weekly_scores as w
        (player_id, week_key, score, max_combo, area, lines_cleared, turns, duration_ms)
  values (v_uid, v_week, p_score, coalesce(p_max_combo, 0), coalesce(p_area, 0),
          coalesce(p_lines_cleared, 0), v_turns, coalesce(p_duration_ms, 0))
  -- 列名で指定すると OUT パラメータと衝突するので、主キー制約名で指定する
  on conflict on constraint weekly_scores_pkey do update
     set score         = greatest(w.score, excluded.score),
         max_combo     = greatest(w.max_combo, excluded.max_combo),
         area          = greatest(w.area, excluded.area),
         lines_cleared = greatest(w.lines_cleared, excluded.lines_cleared),
         turns         = case when excluded.score > w.score then excluded.turns else w.turns end,
         duration_ms   = case when excluded.score > w.score then excluded.duration_ms else w.duration_ms end,
         achieved_at   = case when excluded.score > w.score then now() else w.achieved_at end;

  return query
  with me as (
    select s.score, s.achieved_at
      from public.weekly_scores s
     where s.player_id = v_uid and s.week_key = v_week
  )
  select 'ok'::text,
         v_week,
         me.score,
         (select count(*)::int + 1
            from public.weekly_scores s
           where s.week_key = v_week
             and (s.score > me.score
                  or (s.score = me.score and s.achieved_at < me.achieved_at))),
         (select count(*)::int
            from public.weekly_scores s
           where s.week_key = v_week)
    from me;
end;
$$;


-- ============================================================================
--  5. ランキング取得 RPC
-- ============================================================================

-- 今週の上位。is_me で自分の行に印を付けられる。
create or replace function public.weekly_leaderboard(p_limit integer default 50)
returns table (rank integer, name text, score integer, max_combo smallint, is_me boolean)
language sql
stable
security definer
set search_path = public
as $$
  with ranked as (
    select w.player_id,
           p.name,
           w.score,
           w.max_combo,
           rank() over (order by w.score desc, w.achieved_at asc) as rank
      from public.weekly_scores w
      join public.players p on p.id = w.player_id
     where w.week_key = to_char(now() at time zone 'utc', 'IYYY"-W"IW')
  )
  select r.rank::int, r.name, r.score, r.max_combo,
         coalesce(r.player_id = auth.uid(), false)
    from ranked r
   order by r.rank
   limit greatest(1, least(coalesce(p_limit, 50), 100));
$$;

-- 自分の今週の順位だけを軽く取る（タイトル画面の「今週の順位 ○○位」用）。
create or replace function public.my_weekly_rank()
returns table (week_key text, score integer, rank integer, total integer)
language sql
stable
security definer
set search_path = public
as $$
  with wk as (
    select to_char(now() at time zone 'utc', 'IYYY"-W"IW') as k
  ),
  me as (
    select s.score, s.achieved_at
      from public.weekly_scores s, wk
     where s.player_id = auth.uid() and s.week_key = wk.k
  )
  -- 今週まだ遊んでいなくても、週と参加人数は返す（score と rank は null）
  select wk.k,
         me.score,
         case when me.score is null then null else
           (select count(*)::int + 1
              from public.weekly_scores s
             where s.week_key = wk.k
               and (s.score > me.score
                    or (s.score = me.score and s.achieved_at < me.achieved_at)))
         end,
         (select count(*)::int from public.weekly_scores s where s.week_key = wk.k)
    from wk left join me on true;
$$;


-- ============================================================================
--  6. 実行権限
--     関数は security definer なので、誰に実行させるかを明示的に絞る。
-- ============================================================================

revoke all on function public.submit_score(text, integer, integer, integer, integer, integer, integer) from public;
revoke all on function public.weekly_leaderboard(integer) from public;
revoke all on function public.my_weekly_rank() from public;

grant execute on function public.submit_score(text, integer, integer, integer, integer, integer, integer) to authenticated;
grant execute on function public.weekly_leaderboard(integer) to anon, authenticated;
grant execute on function public.my_weekly_rank() to authenticated;


-- ============================================================================
--  7. 後片付け（任意）
--     pg_cron を有効にしたうえで、古い監査ログと過去の週を落としていく。
-- ============================================================================
-- select cron.schedule('bugneco-prune', '0 4 * * *', $$
--   delete from public.runs         where created_at  < now() - interval '30 days';
--   delete from public.weekly_scores where achieved_at < now() - interval '90 days';
-- $$);
