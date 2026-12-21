// 一次性迁移：把 messages.ts 里的 zh / en 两张平铺表拆成 sections/*.ts（中英同条对照）。
// 用法：node scripts/i18n-split.mjs <旧 messages.ts 路径>
import fs from "node:fs"
import path from "node:path"
import { parseMessages } from "./i18n-parse.mjs"

const src = process.argv[2] ?? "src/i18n/messages.ts"
const { zh, en } = parseMessages(src)
const E = new Map(en)

/** 区块标题：前缀 → 中文说明 */
const BLOCK_TITLE = {
  common: "通用按钮与状态",
  util: "通用小工具（错误、时间）",
  loading: "加载提示",
  lock: "功能锁提示",
  rewards: "奖励通用",
  speaker: "角色名",
  element: "元素名",
  job: "职业名",
  enemyTier: "敌人阶位",
  welcome: "欢迎页",
  login: "登录页",
  email: "邮箱登录表单",
  guest: "游客登录",
  menu: "设置与头像菜单",
  notice: "公告与更新日志",
  nav: "导航项名称",
  hint: "导航项副标题",
  more: "“更多”入口分组",
  topbar: "顶栏",
  shell: "外壳无障碍",
  chrome: "主题切换",
  home: "首页大厅",
  quests: "任务公告板",
  signin: "每日签到",
  osu: "osu! 每日谱面",
  achievements: "成就",
  achievementToast: "成就 / 解锁通知条",
  cards: "卡牌通用",
  deck: "展示与预设队",
  album: "卡册",
  codex: "图鉴",
  card: "卡面",
  backpack: "背包",
  supply: "补给箱",
  packs: "卡包库",
  opening: "开包",
  shop: "商店",
  market: "市场",
  prep: "出征准备",
  exp: "远征大厅与地图列表",
  settle: "远征结算",
  node: "地图节点",
  run: "远征途中",
  map: "地图舞台",
  lane: "难度档位",
  detail: "节点详情",
  line: "战前选阵",
  banner: "进行中的远征横幅",
  cardexp: "出征卡牌经验",
  drawer: "出征阵容抽屉",
  page: "远征页确认弹窗",
  chat: "远征群聊",
  fight: "战斗",
}

/** 文件 → 文件说明 + 其包含的前缀（顺序即目录顺序） */
const SECTIONS = [
  { file: "common", title: "通用文案", desc: "跨页面共用的按钮、状态、错误提示，以及游戏通用词（元素、职业、阶位）", prefixes: ["common", "util", "loading", "lock", "rewards", "speaker", "element", "job", "enemyTier"] },
  { file: "auth", title: "欢迎页、登录页与协议提示", desc: "未登录时看到的页面", prefixes: ["welcome", "login", "email", "guest"] },
  { file: "topbar", title: "顶栏、设置与头像菜单、导航", desc: "扁平外壳的顶栏、导航项、公告入口", prefixes: ["menu", "chrome", "shell", "notice", "nav", "hint", "more", "topbar"] },
  { file: "flatHome", title: "扁平首页大厅", desc: "首页“今天能做什么”", prefixes: ["home"] },
  { file: "daily", title: "任务、签到、成就", desc: "任务公告板、签到、osu! 每日谱面、成就与解锁通知", prefixes: ["quests", "signin", "osu", "achievements", "achievementToast"] },
  { file: "cards", title: "卡牌：卡册、图鉴、预设队", desc: "卡牌浏览与养成相关界面", prefixes: ["cards", "deck", "album", "codex", "card"] },
  { file: "inventory", title: "背包与补给箱", desc: "物品、碎片、经验池与离线补给", prefixes: ["backpack", "supply"] },
  { file: "pack", title: "卡包库与开包", desc: "卡包库存、开包动画与结算", prefixes: ["packs", "opening"] },
  { file: "shop", title: "商店", desc: "每日 / 每周限购的补给与盲盒", prefixes: ["shop"] },
  { file: "market", title: "市场", desc: "玩家之间买卖卡牌：在售、上架、求购、私人交易", prefixes: ["market"] },
  { file: "expedition", title: "远征", desc: "出征准备、地图、途中、结算与群聊", prefixes: ["prep", "exp", "node", "map", "lane", "detail", "line", "run", "banner", "cardexp", "drawer", "page", "settle", "chat"] },
  { file: "battle", title: "战斗", desc: "战斗界面的提示与错误", prefixes: ["fight"] },
]

const used = new Set()
for (const s of SECTIONS) for (const p of s.prefixes) used.add(p)
const unknown = [...new Set(zh.map(([k]) => k.split(".")[0]))].filter((p) => !used.has(p))
if (unknown.length) throw new Error("未归类的前缀：" + unknown.join(","))

const width = (s) => [...s].reduce((n, c) => n + (c.charCodeAt(0) > 0x2e80 ? 2 : 1), 0)
const q = (s) => JSON.stringify(s)

function entry(key, zhV, enV) {
  const one = `  ${q(key)}: { zh: ${q(zhV)}, en: ${q(enV)} },`
  if (width(one) <= 118) return one
  return `  ${q(key)}: {\n    zh: ${q(zhV)},\n    en: ${q(enV)},\n  },`
}

const outDir = "src/i18n/sections"
fs.mkdirSync(outDir, { recursive: true })
const report = []
for (const s of SECTIONS) {
  const rows = zh.filter(([k]) => s.prefixes.includes(k.split(".")[0]))
  const toc = s.prefixes
    .filter((p) => rows.some(([k]) => k.split(".")[0] === p))
    .map((p, i) => ` *   ${String(i + 1).padStart(2, " ")}. ${p}.*  ${BLOCK_TITLE[p]}`)
  const lines = []
  lines.push(`import type { SectionDict } from "./types"`, "")
  lines.push("/**")
  lines.push(` * 【${s.title}】${s.desc}。`)
  lines.push(" *")
  lines.push(" * 目录：")
  lines.push(...toc)
  lines.push(" *")
  lines.push(" * 每条是 \"key\": { zh, en }，中英文紧挨着改；{name} 是插值占位符，两种语言必须写同样的占位符。")
  lines.push(" */")
  lines.push(`export const ${s.file} = {`)
  s.prefixes.forEach((p) => {
    const part = rows.filter(([k]) => k.split(".")[0] === p)
    if (!part.length) return
    const no = s.prefixes.filter((x) => rows.some(([k]) => k.split(".")[0] === x)).indexOf(p) + 1
    lines.push(`  // ───── ${no}. ${BLOCK_TITLE[p]}（${p}.*）─────`)
    for (const [k, v] of part) {
      const e = E.get(k)
      if (e === undefined) throw new Error("缺英文：" + k)
      lines.push(entry(k, v, e))
    }
    lines.push("")
  })
  lines.pop()
  lines.push("} satisfies SectionDict", "")
  fs.writeFileSync(path.join(outDir, s.file + ".ts"), lines.join("\n"), "utf8")
  report.push(`${s.file}.ts\t${rows.length} 条\t${lines.length} 行`)
}
fs.writeFileSync(
  path.join(outDir, "types.ts"),
  `/** 一条文案：同一句话的中英文放在一起，改的时候不会漏掉另一种语言 */
export interface MessageEntry {
  zh: string
  en: string
}

/** 一个分区文件导出的词典；用 \`satisfies SectionDict\` 校验，同时保留字面量 key 供 MessageKey 推导 */
export type SectionDict = Record<string, MessageEntry>
`,
  "utf8",
)
console.log(report.join("\n"))
console.log("总计", zh.length)
