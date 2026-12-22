export type LegalDocId = "terms" | "privacy"

export interface LegalSection {
  heading: string
  /** 一段一项，渲染时逐段排成段落 */
  body: readonly string[]
}

export interface LegalDocument {
  id: LegalDocId
  title: string
  updatedAt: string
  summary: string
  sections: readonly LegalSection[]
}

/**
 * 协议与隐私政策的唯一数据源（暂未定稿正式法务条文）。
 * 登录页弹窗、扁平设置里的「隐私政策」、桌面「关于」面板都读这里，定稿后只改本文件。
 * 方括号开头的是待补的占位说明；其余是已经在用的正式说明，替换占位时别删。
 */
export const TERMS_OF_SERVICE: LegalDocument = {
  id: "terms",
  title: "服务协议",
  updatedAt: "待定（占位版本）",
  summary: "[待补充正式条文：说明 Choke! 非盈利同人项目的服务范围、账号规则与用户责任。]",
  sections: [
    {
      heading: "1. 服务说明",
      body: ["[待补充正式条文：Choke! 为面向 osu! 社区的非盈利同人网页游戏，与 osu! 官方无隶属关系。]"],
    },
    {
      heading: "2. 账号与行为规范",
      body: ["[待补充正式条文：禁止利用漏洞刷取数据、恶意干扰服务或发布违规内容。]"],
    },
    {
      heading: "3. 变更与终止",
      body: ["[待补充正式条文：项目保留在必要时调整功能、维护服务或更新本协议的权利。]"],
    },
  ],
}

export const PRIVACY_POLICY: LegalDocument = {
  id: "privacy",
  title: "隐私政策",
  updatedAt: "待定（占位版本）",
  summary:
    "我们只保存运行游戏所必需的数据：osu! 公开资料（用户名、头像、pp、排名）、你主动填写的邮箱，以及你的卡册、卡组、金币与进度。",
  sections: [
    {
      heading: "1. osu! 公开数据读取范围",
      body: [
        "[待补充正式条文：仅通过 osu! OAuth 与公开接口读取公开的玩家资料、Rank/PP 与谱面成绩，用于卡牌生成与打歌悬赏校验。]",
        "卡面头像与封面来自 osu! 公开 CDN，由你的浏览器直接加载。",
      ],
    },
    {
      heading: "2. 界面停留时长与交互遥测说明",
      body: [
        "我们会匿名统计页面停留时长和界面点击次数（比如哪个页面被打开、哪个按钮被点击），只用来改进界面。这些统计不关联你的账号、邮箱或 IP 地址，数据到期自动删除，默认保留 30 天、最长不超过 180 天；你可以随时在设置里关闭「匿名使用统计」。",
      ],
    },
    {
      heading: "3. 本地存储与游客账号说明",
      body: ["[待补充正式条文：说明浏览器本地存储（主题、偏好、会话标识）及游客试玩账号的数据保存与清理规则。]"],
    },
    {
      heading: "4. 邮箱与账号数据",
      body: [
        "邮箱只用于登录与找回账号，不会用于营销，也不会出售或提供给第三方。",
        "你可以随时要求删除账号及全部数据；删除后卡册、卡组与市场挂单都会一并清除。",
      ],
    },
  ],
}

export const LEGAL_DOCS: Record<LegalDocId, LegalDocument> = {
  terms: TERMS_OF_SERVICE,
  privacy: PRIVACY_POLICY,
}
