-- ============================================================================
--  修正: submit_score が 42702 (column reference "week_key" is ambiguous) で
--        失敗する問題。schema.sql を実行済みのプロジェクトはこれを流すだけでよい。
--
--  原因
--    returns table (... week_key ...) の OUT パラメータ名が
--    weekly_scores.week_key 列とぶつかり、on conflict (player_id, week_key)
--    の week_key がどちらを指すか決まらなかった。
--
--  対応
--    #variable_conflict use_column を付けて曖昧なときは列を優先させ、
--    on conflict の対象を主キー制約名で指定して曖昧さ自体を消した。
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

-- 実行権限を付け直す（create or replace で消えることがあるため）
revoke all on function public.submit_score(text, integer, integer, integer, integer, integer, integer) from public;
grant execute on function public.submit_score(text, integer, integer, integer, integer, integer, integer) to authenticated;
