-- 匿名 UI 遥测与在线人数历史。
-- telemetry_events 故意不放 user_id / IP / 邮箱 / osu! id：anon_session_id 是浏览器标签页里生成的一次性随机 id，
-- 关掉标签页就作废，没法和任何账号对上。meta 只放白名单里的短标识（卡包 id、稀有度 id 等），不放自由文本。
CREATE TABLE IF NOT EXISTS telemetry_events (
  id bigserial PRIMARY KEY,
  anon_session_id text NOT NULL,
  event_type text NOT NULL,
  page text NOT NULL,
  target text,
  duration_ms integer,
  ui_mode text NOT NULL,
  meta jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT telemetry_events_type_chk CHECK (event_type IN ('page_view', 'page_dwell', 'ui_click', 'funnel_step')),
  CONSTRAINT telemetry_events_ui_mode_chk CHECK (ui_mode IN ('flat', 'desk')),
  CONSTRAINT telemetry_events_target_len_chk CHECK (target IS NULL OR char_length(target) <= 64),
  CONSTRAINT telemetry_events_duration_chk CHECK (duration_ms IS NULL OR (duration_ms >= 0 AND duration_ms <= 3600000))
);

CREATE INDEX IF NOT EXISTS telemetry_events_created_idx ON telemetry_events (created_at);
CREATE INDEX IF NOT EXISTS telemetry_events_type_page_idx ON telemetry_events (event_type, page, created_at);

-- 在线人数采样：服务端每 5 分钟记一行。
-- online_count 和玩家列表同口径（last_seen_at 在在线窗口内、未封存）；ws_count 是聊天 WebSocket 当前连着的人数。
CREATE TABLE IF NOT EXISTS online_snapshots (
  id bigserial PRIMARY KEY,
  online_count integer NOT NULL,
  ws_count integer NOT NULL,
  sampled_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS online_snapshots_sampled_idx ON online_snapshots (sampled_at);

-- 后台按时间窗口聚合经济和抽卡统计用。没用 CONCURRENTLY（同一个文件里有多条语句，PostgreSQL 不允许），
-- 流水表很大时建索引会短暂挡住写入，线上执行最好挑低峰。
CREATE INDEX IF NOT EXISTS ledger_created_idx ON ledger_entries (created_at);
