/**
 * 支持与账单公开数据（占位模板）。
 * 后续只需修改本文件即可更新每月账单、已获支持金额、收款码图片与爱发电链接。
 */

export interface BillItem {
  id: string
  /** 支出项目名称 */
  name: string
  /** 计费说明（如：月付 / 年付折算） */
  cycle: string
  /** 折合人民币月均金额（元） */
  monthlyCny: number
  /** 备注 */
  note: string
}

export type SupportChannelId = "wechat" | "alipay" | "afdian"

export interface SupportChannel {
  id: SupportChannelId
  label: string
  /** 提示文案 */
  hint: string
  /** 放进 public/ 后的图片路径，例如 "/support/wechat-qr.png"；为 null 时显示占位码 */
  qrSrc: string | null
  /** 外部链接（如爱发电主页）；为 null 时显示筹备中占位 */
  url: string | null
}

export const SUPPORT_DATA = {
  /** 页面顶部阶段标签 */
  stageLabel: "Alpha 内测 · 个人同人项目",
  /** 账单统计月份/更新时间（占位） */
  updatedAt: "2026-12（占位示例）",
  /** 本月已获支持金额（元，占位） */
  receivedMonthlyCny: 0,
  /** 账单明细（占位数字，按实际支出修改即可） */
  bills: [
    {
      id: "domain",
      name: "域名",
      cycle: "年付折月",
      monthlyCny: 10,
      note: "站点域名与 DNS 解析",
    },
    {
      id: "server",
      name: "服务器与数据库",
      cycle: "按月计费",
      monthlyCny: 120,
      note: "后端 API、PostgreSQL 与静态资源带宽",
    },
    {
      id: "ai",
      name: "AI 订阅费",
      cycle: "按月计费",
      monthlyCny: 145,
      note: "开发辅助与素材生成工具订阅",
    },
  ] satisfies BillItem[],
  /** 支持通道（可切换） */
  channels: [
    {
      id: "wechat",
      label: "微信赞赏",
      hint: "推荐优先使用微信赞赏码，纯自愿分摊服务器与开发工具费用。",
      qrSrc: null,
      url: null,
    },
    {
      id: "alipay",
      label: "支付宝",
      hint: "支付宝扫码支持，无任何游戏内道具或数值回报。",
      qrSrc: null,
      url: null,
    },
    {
      id: "afdian",
      label: "爱发电",
      hint: "爱发电主页尚未开通，开通后会在此挂出链接。",
      qrSrc: null,
      url: null,
    },
  ] satisfies SupportChannel[],
} as const
