# Choke! 文档索引（Active Docs Index）

> 本目录存放现役正式文档。所有数值、规则与内容以当前仓库代码（`packages/shared/`、`apps/api/`、`src/`）与 `content/` JSON 为唯一事实来源。

## 一、现役核心文档

| 文档 | 定位与用途 | 维护方式 |
|---|---|---|
| [docs/GDD.md](./GDD.md) | **《Choke! 游戏策划案总纲》**：基于现役代码与 `content/` 反向工程整理的完整策划案（核心定位、养成经济闭环、战斗规格书、74 敌与全主线/周常总表、待实装路线图） | 随核心机制与 `content/` 迭代同步更新 |
| [AGENTS.md](../AGENTS.md) | AI 协作与开发总规范（目录结构、环境命令、验证规则、联动检查、产品红线） | 手动维护 |
| [CLAUDE.md](../CLAUDE.md) | 验证档位规范（`pnpm check:fast` vs `pnpm check:full`） | 手动维护 |
| [README.md](../README.md) | 本地启动、数据库导入与常用测试命令 | 手动维护 |
| [README-部署.md](../README-部署.md) | 干净演示库部署包与一键部署说明 | 手动维护 |

## 二、`Design/` 目录现役参考

`Design/` 为开发过程中沉淀的专项设计稿，其中以下文档仍为现役或由脚本自动维护：

- [Design/设计原则与方向 v0.1.md](../Design/设计原则与方向%20v0.1.md) — 最高优先级产品原则与设计红线
- [Design/职业与技能总表 v0.1.md](../Design/职业与技能总表%20v0.1.md) — **脚本生成**（改技能后跑 `pnpm docs:skills`，校验跑 `pnpm docs:check`）
- [Design/战斗内容编写指南 v0.1.md](../Design/战斗内容编写指南%20v0.1.md) — 敌人/遭遇/地图编写规范
- [Design/测试说明 v0.1.md](../Design/测试说明%20v0.1.md) — 测试体系、快速验证与真库测试说明
- [Design/前端不用做的界面（已取消的功能）v0.1.md](../Design/前端不用做的界面（已取消的功能）v0.1.md) — 永久取消功能清单

> **提示**：`Design/` 下其余早期版本文档（如早期 `MOD 系统 v0.1.md`、早期 2 章规划 `内测前待办与系统规划 v0.1.md`、早期 34 敌/旧市场文档）已被现役代码超越，系统现状请一律以 [docs/GDD.md](./GDD.md) 与源码为准。

## 三、历史归档（`docs/archive/` & `Design/archive/`）

- `docs/archive/`：存放从根目录移出的过时文档（如早期自动生成的 `DESIGN.md`、`PRODUCT.md` 等，含已关闭的旧 Mod/旧市场描述），避免误导后续开发。
- `Design/archive/`：存放早期开发阶段的交接与历史设计稿。
