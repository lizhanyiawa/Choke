-- MOD 芯片系统由 MOD_SYSTEM_ENABLED = false 封闭：芯片加成不再计入战力。
-- 清空存量 bp 缓存（里面可能含历史芯片加成），下次翻看卡册或排序时按纯白板公式懒重算。
UPDATE user_cards SET bp = NULL;
