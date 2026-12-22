-- 历史通关配队按地图查通关过的出征。
CREATE INDEX IF NOT EXISTS expeditions_clears_idx
  ON expeditions (map_id, user_id, ended_at DESC)
  WHERE end_reason = 'cleared';
