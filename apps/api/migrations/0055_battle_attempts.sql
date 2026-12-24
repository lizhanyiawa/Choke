-- 远征战斗尝试记录：expedition_battles 重试时会覆盖阵容，这里每打完一场留一行
CREATE TABLE IF NOT EXISTS battle_attempts (
  id bigserial PRIMARY KEY,
  user_id text NOT NULL,
  expedition_id integer NOT NULL,
  map_id text NOT NULL,
  node_id text NOT NULL,
  enemy_id text NOT NULL,
  won boolean NOT NULL,
  stars integer,
  cards jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS battle_attempts_created_idx ON battle_attempts (created_at);
