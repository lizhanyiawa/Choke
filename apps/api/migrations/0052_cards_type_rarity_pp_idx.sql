-- 卡池和图鉴按稀有度筛选后以 pp、id 排序：让这类查询走索引，不用整档扫描再排序
CREATE INDEX IF NOT EXISTS cards_type_rarity_pp_idx ON cards (card_type, rarity, pp DESC NULLS LAST, id);
