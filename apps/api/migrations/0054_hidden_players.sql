-- 后台隐藏玩家卡：原资料备份在 hidden_players，cards 上只留一个标记（cards 整行会返回给前端）
CREATE TABLE IF NOT EXISTS hidden_players (
  osu_id bigint PRIMARY KEY,
  reason text NOT NULL DEFAULT '',
  hidden_by text NOT NULL,
  originals jsonb NOT NULL DEFAULT '{}'::jsonb,
  hidden_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE cards ADD COLUMN IF NOT EXISTS hidden boolean NOT NULL DEFAULT false;
