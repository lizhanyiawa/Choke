-- 远征内 3 槽位快照存档 + 主线节点星级独立去重（见 2026-12-24 方案）
ALTER TABLE expeditions
  ADD COLUMN IF NOT EXISTS snapshots jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE TABLE IF NOT EXISTS expedition_node_stars (
  user_id text NOT NULL,
  map_id text NOT NULL,
  node_id text NOT NULL,
  claimed_mask integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, map_id, node_id)
);
