/**
 * 功能总开关：前后端共用的编译期常量。
 * 关掉的系统保留全部实现代码和数据库数据，只是入口、产出、接口和战斗战力全部不生效。
 */

/**
 * MOD 芯片系统。内测期关闭（见 docs/MOD_SYSTEM_MEMO.md）。
 * 关闭时：前端入口隐藏；远征不掉芯片、种植园不吃芯片加成；芯片接口一律返回「功能暂未开放」；
 * 战斗引擎与战力计算忽略所有芯片（包括数据库里的历史芯片）。
 * 显式标成 boolean，避免 TypeScript 把条件分支收窄成死代码。
 */
export const MOD_SYSTEM_ENABLED: boolean = false

export const MOD_SYSTEM_CLOSED_MESSAGE = "MOD 芯片系统暂未开放"

/**
 * 自由市场系统（挂单/求购）。核心玩法与关卡调优期间暂不开放；
 * 保留代码与 private_trades 骨架，后续改做 1v1 卡片交换。
 */
export const MARKET_ENABLED: boolean = false

export const MARKET_CLOSED_MESSAGE = "自由市场暂未开放"

/** 卡片交换能否附带金币。关闭时只能以卡换卡，双方总底价须相等。 */
export const TRADE_COINS_ENABLED: boolean = false

export const TRADE_COINS_CLOSED_MESSAGE = "卡片交换暂不支持附带金币"

/**
 * PP 种植园系统。内测期封存，桌面与入口默认隐藏。
 */
export const PLANTATION_ENABLED: boolean = false

export const PLANTATION_CLOSED_MESSAGE = "种植园暂未开放"
