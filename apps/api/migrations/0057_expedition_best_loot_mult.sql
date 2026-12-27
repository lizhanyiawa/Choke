-- 记录主线关卡与节点的历史最高领奖倍率，支持低威胁度通关后以高威胁度再次通关补全差额奖励
ALTER TABLE map_clears ADD COLUMN IF NOT EXISTS best_loot_mult double precision NOT NULL DEFAULT 0;
UPDATE map_clears SET best_loot_mult = 1 WHERE clears > 0 AND best_loot_mult = 0;

ALTER TABLE expedition_node_stars ADD COLUMN IF NOT EXISTS best_loot_mult double precision NOT NULL DEFAULT 0;
UPDATE expedition_node_stars SET best_loot_mult = 1 WHERE claimed_mask > 0 AND best_loot_mult = 0;
