# MOD 芯片系统备忘

## 现状：内测期暂时封闭

内测期已通过 `MOD_SYSTEM_ENABLED = false` 暂时封闭 MOD 芯片系统。开关定义在 `packages/shared/src/feature-flags.ts`（`@choke/shared/feature-flags`），前后端共用。

所有实现代码、数据库表和历史数据都保留，只是以下三端不再生效：

- **前端入口**：卡牌详情的「MOD 芯片插槽」和选芯片弹窗、桌面版卡牌详情的 `ModChipPanel`、背包里的 MOD 分区、奖励行里的芯片、市场挂牌的「芯片留在背包」提示、种植园选工人时的芯片加成都不显示。
- **产出与接口**：远征不掷芯片、不入库，奖励里不展示芯片；种植园不吃芯片带来的 mods；`apps/api/src/routes/mod-chips.ts` 的全部接口（背包、强化、分解、装卸、市场挂单与购买）统一返回 403 `feature_closed`「MOD 芯片系统暂未开放」。
- **战斗与战力**：`faceFromDef`、`chipPowerBonus`、`buildModEffects`、`battlePowerBreakdown`、`createBattleCard`、`hasMod` / `hasSynergy` 等在关闭时一律忽略芯片，数据库里的历史测试芯片也不生效，白板数值保持纯净。`equippedChipsSql` / `loadEquippedChips` 在关闭时返回空，远征出征快照和 BP 缓存都不会带上芯片。

`apps/api/migrations/0044_bp_mod_system_closed.sql` 清空了 `user_cards.bp` 缓存，让含历史芯片加成的旧值按白板公式重算。

## 二期重启方向

- 低难度内容不需要 MOD。
- 高难度内容里，MOD 作为风险收益型打法的放大器。
- 深度接入兰斯10 的核心机制：破盾、AP 窗口、支援、轮换。
- 配合新机制重做 UI，而不是沿用现在的插槽加背包形态。

## 重启时的检查清单

1. 把 `MOD_SYSTEM_ENABLED` 改成 `true`，再按新设计重做规则（`packages/shared/src/mod-chips/`）和界面。
2. 重启前先决定历史测试芯片怎么处理：保留、清库或补偿。
3. 开关打开后 `user_cards.bp` 缓存同样需要清空一次。
4. 改动战斗引擎后跑 `pnpm test:battle`，基准不匹配时先查原因，不要为了变绿直接重录 `battle-golden.json`。
