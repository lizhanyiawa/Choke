// 桌面文案抽离 codemod 的回写步骤（一次性迁移工具）。
//   node scripts/i18n-codemod-apply.mjs <目录|文件...> --work <工作目录> [--dry]
// 读取 <work>/entries.json 和 <work>/trans/*.json，生成/更新 <work>/keys.json，
// 回写源码（字面量 → t("key") / translate(getLocale(), "key")），
// 并重新生成 src/i18n/sections/desk.ts，以及 tutorial.ts 里 invite 区块。
import fs from "node:fs"
import path from "node:path"
import { createRequire } from "node:module"
import { analyze } from "./i18n-codemod.mjs"

const require = createRequire(import.meta.url)
const ts = require("typescript")
const HAN = /[\u3400-\u9fff]/

const MODULE_TITLES = {
  page: "桌面主页面（DeskPage）",
  hud: "桌面外壳与面板容器",
  login: "桌面登录",
  opening: "开包动画",
  expedition: "远征（准备、地图、途中、结算）",
  cards: "卡册、卡组、背包、图鉴、卡牌详情",
  battle: "远征面板与战斗入口",
  quests: "任务与签到",
  player: "玩家资料",
  market: "市场",
  chat: "聊天",
  session: "会话与接口错误提示",
  lib: "桌面物件与公共工具",
  mail: "邮件",
  shell: "桌面外壳",
  shop: "商店",
  ui: "通用控件",
}

function walkFiles(inputs) {
  const out = []
  const rec = (p) => {
    const st = fs.statSync(p)
    if (st.isDirectory()) for (const n of fs.readdirSync(p)) rec(path.join(p, n))
    else if (/\.(ts|tsx)$/.test(p) && !/\.test\./.test(p)) out.push(p)
  }
  inputs.forEach(rec)
  return out.sort()
}

const norm = (f) => f.replace(/\\/g, "/")
const entryId = (file, zh, params) => `${norm(file)}::${zh}::${params.map((p) => p.name ?? p).join(",")}`

function moduleOf(file) {
  const r = norm(file).replace(/^src\/desk\//, "")
  const parts = r.split("/")
  const base = parts[parts.length - 1].replace(/\.(tsx?|ts)$/, "")
  if (parts.length === 1) return base === "DeskPage" ? "page" : base.replace(/^./, (c) => c.toLowerCase())
  if (parts[0] === "panels") return parts.length > 2 ? parts[1] : base.replace(/^./, (c) => c.toLowerCase())
  return parts[0]
}

const isInvite = (file) => norm(file).includes("panels/invite/")

const placeholders = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",")

/* ---------------------------------------------------------------- 键表 */

function loadKeys(work, entries) {
  const kf = path.join(work, "keys.json")
  const keys = fs.existsSync(kf) ? JSON.parse(fs.readFileSync(kf, "utf8")) : { byId: {}, order: [] }
  const trans = new Map()
  const tdir = path.join(work, "trans")
  for (const f of fs.readdirSync(tdir).filter((n) => n.endsWith(".json")).sort()) {
    for (const t of JSON.parse(fs.readFileSync(path.join(tdir, f), "utf8"))) trans.set(t.n, t)
  }
  const used = new Set(Object.values(keys.byId).map((v) => v.key))
  const reuse = new Map()
  for (const v of Object.values(keys.byId)) reuse.set(`${v.module}|${v.zh}|${v.params.join(",")}|${v.en}`, v.key)
  const problems = []
  const skipped = []
  const manual = []
  for (const e of entries) {
    if (keys.byId[e.id]) continue
    const t = trans.get(e.n)
    if (!t) {
      problems.push(`n=${e.n} 没有译文：${e.zh}`)
      continue
    }
    if (t.skip) {
      skipped.push({ n: e.n, zh: e.zh, why: t.skip })
      continue
    }
    if (t.manual) {
      manual.push({ n: e.n, zh: e.zh, file: e.file, why: t.manual })
      continue
    }
    if (typeof t.en !== "string" || HAN.test(t.en)) {
      problems.push(`n=${e.n} 英文缺失或含汉字：${e.zh}`)
      continue
    }
    // 首尾空白以中文为准（行内片段的空白留在 JSX 里，不进词典）
    t.en = (e.zh.match(/^\s*/)[0] + t.en.trim() + e.zh.match(/\s*$/)[0])
    if (placeholders(e.zh) !== placeholders(t.en)) {
      problems.push(`n=${e.n} 占位符不一致：${e.zh} / ${t.en}`)
      continue
    }
    const module = moduleOf(e.file)
    const prefix = isInvite(e.file) ? "tutorial.invite" : `desk.${module}`
    const rk = `${module}|${e.zh}|${e.params.join(",")}|${t.en}`
    let key = reuse.get(rk)
    if (!key) {
      const slug = String(t.slug || "text").replace(/[^A-Za-z0-9]/g, "") || "text"
      key = `${prefix}.${slug}`
      let i = 2
      while (used.has(key)) key = `${prefix}.${slug}${i++}`
      used.add(key)
      reuse.set(rk, key)
    }
    keys.byId[e.id] = { key, module, file: norm(e.file), zh: e.zh, en: t.en, params: e.params }
    keys.order.push(e.id)
  }
  fs.writeFileSync(kf, JSON.stringify(keys, null, 1))
  const leave = new Set(entries.filter((e) => !keys.byId[e.id]).map((e) => e.id))
  return { keys, problems, skipped, manual, leave }
}

/* ---------------------------------------------------------------- 词典输出 */

const q = (s) => JSON.stringify(s)

function entryText(key, v) {
  return `  ${q(key)}: {\n    zh: ${q(v.zh)},\n    en: ${q(v.en)},\n  },\n`
}

function writeDeskSection(keys) {
  const byKey = new Map()
  for (const id of keys.order) {
    const v = keys.byId[id]
    if (!v.key.startsWith("desk.") && !v.key.startsWith("tutorial.invite.")) continue
    if (!byKey.has(v.key)) byKey.set(v.key, v)
  }
  const mods = new Map()
  const invite = []
  for (const [key, v] of byKey) {
    if (key.startsWith("tutorial.invite.")) {
      invite.push([key, v])
      continue
    }
    if (!mods.has(v.module)) mods.set(v.module, [])
    mods.get(v.module).push([key, v])
  }
  const names = [...mods.keys()].sort((a, b) => {
    const ia = Object.keys(MODULE_TITLES).indexOf(a)
    const ib = Object.keys(MODULE_TITLES).indexOf(b)
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b)
  })
  const unknown = names.filter((n) => !MODULE_TITLES[n])
  let head = `import type { SectionDict } from "./types"\n\n/**\n * 【拟物桌面】桌面界面的全部文案，按桌面模块分区。\n *\n * 目录：\n`
  names.forEach((n, i) => {
    head += ` *   ${String(i + 1).padStart(2, " ")}. desk.${n}.*  ${MODULE_TITLES[n] ?? n}\n`
  })
  head += ` *\n * 邀请函（InviteLetter）的文案在 tutorial.ts 的 Step 1 区块（tutorial.invite.*），不在这里。\n * 每条是 "key": { zh, en }，中英文紧挨着改；{name} 是插值占位符，两种语言必须写同样的占位符。\n */\nexport const desk = {\n`
  let body = ""
  names.forEach((n, i) => {
    body += `  // ───── ${i + 1}. ${MODULE_TITLES[n] ?? n}（desk.${n}.*）─────\n`
    let lastFile = null
    for (const [key, v] of mods.get(n)) {
      if (v.file !== lastFile) {
        body += `  // ${v.file.replace(/^src\/desk\//, "")}\n`
        lastFile = v.file
      }
      body += entryText(key, v)
    }
    body += "\n"
  })
  fs.writeFileSync("src/i18n/sections/desk.ts", `${head}${body.trimEnd()}\n} satisfies SectionDict\n`)

  const tf = "src/i18n/sections/tutorial.ts"
  let tt = fs.readFileSync(tf, "utf8")
  const re = /(  \/\/ @generated-begin invite\r?\n)[\s\S]*?(  \/\/ @generated-end invite)/
  if (!re.test(tt)) throw new Error("tutorial.ts 里找不到 invite 区块标记")
  tt = tt.replace(re, (_, a, b) => `${a}${invite.map(([k, v]) => entryText(k, v)).join("")}${b}`)
  fs.writeFileSync(tf, tt)
  return { count: byKey.size, invite: invite.length, unknown }
}

/* ---------------------------------------------------------------- 回写源码 */

const SAFE_CB = new Set(["useCallback", "useEffect", "useLayoutEffect"])

function calleeName(call) {
  const c = call.expression
  return ts.isIdentifier(c) ? c.text : ts.isPropertyAccessExpression(c) ? c.name.text : ""
}

function bindsT(name) {
  if (ts.isIdentifier(name)) return name.text === "t"
  return name.elements.some((el) => !ts.isOmittedExpression(el) && bindsT(el.name))
}

function isUseTDecl(d) {
  return ts.isIdentifier(d.name) && d.name.text === "t" && d.initializer && ts.isCallExpression(d.initializer) && calleeName(d.initializer) === "useT"
}

/** 从 node 到组件 fn 之间，t 有没有被别的东西占用 */
function shadowed(node, fn) {
  let cur = node.parent
  while (cur) {
    if (ts.isFunctionLike(cur)) {
      if (cur.parameters.some((p) => bindsT(p.name))) return true
    }
    if (ts.isBlock(cur) || ts.isCaseBlock(cur) || ts.isSourceFile(cur)) {
      const stmts = ts.isCaseBlock(cur) ? cur.clauses.flatMap((c) => [...c.statements]) : [...cur.statements]
      for (const s of stmts) {
        if (ts.isVariableStatement(s)) {
          for (const d of s.declarationList.declarations) {
            if (bindsT(d.name) && !(cur.parent === fn && isUseTDecl(d))) return true
          }
        } else if (ts.isFunctionDeclaration(s) && s.name?.text === "t") return true
      }
    }
    if ((ts.isForStatement(cur) || ts.isForOfStatement(cur) || ts.isForInStatement(cur)) && cur.initializer && ts.isVariableDeclarationList(cur.initializer)) {
      if (cur.initializer.declarations.some((d) => bindsT(d.name))) return true
    }
    if (ts.isCatchClause(cur) && cur.variableDeclaration && bindsT(cur.variableDeclaration.name)) return true
    if (cur === fn) break
    cur = cur.parent
  }
  return false
}

/** node 到 fn 之间：在 useCallback / useEffect 的回调里 → "safe"；在 useMemo 的回调里 → 返回那个调用 */
function hookAncestors(node, fn) {
  let cur = node.parent
  let safe = false
  let memo = null
  while (cur && cur !== fn) {
    if ((ts.isArrowFunction(cur) || ts.isFunctionExpression(cur)) && ts.isCallExpression(cur.parent) && cur.parent.arguments[0] === cur) {
      const n = calleeName(cur.parent)
      if (SAFE_CB.has(n)) safe = true
      else if (n === "useMemo" && !memo) memo = cur.parent
    }
    cur = cur.parent
  }
  return { safe, memo }
}

function importNames(sf, re) {
  const names = new Set()
  let decl = null
  for (const s of sf.statements) {
    if (!ts.isImportDeclaration(s) || !ts.isStringLiteral(s.moduleSpecifier) || !re.test(s.moduleSpecifier.text)) continue
    const nb = s.importClause?.namedBindings
    if (!nb || !ts.isNamedImports(nb)) continue
    if (s.importClause.isTypeOnly) continue
    decl = decl ?? s
    for (const el of nb.elements) if (!el.isTypeOnly && !el.propertyName) names.add(el.name.text)
  }
  return { names, decl }
}

function applyFile(file, keys, leave, dry) {
  const { sf, text, sites } = analyze(file)
  if (!sites.length) return { edits: 0, miss: [] }
  const edits = []
  const miss = []
  const needT = new Set()
  const memoCalls = new Set()
  let usedTranslate = false
  let usedUseT = false

  for (const s of sites) {
    const id = entryId(file, s.zh, s.params)
    const v = keys.byId[id]
    if (!v) {
      if (!leave.has(id)) miss.push(`L${s.line} ${s.zh}`)
      continue
    }
    let kind = "translate"
    if (s.host.mode === "hook") {
      const fn = s.host.fn
      const { safe, memo } = hookAncestors(s.node, fn)
      if (!safe && !shadowed(s.node, fn)) {
        kind = "t"
        needT.add(fn)
        if (memo) memoCalls.add(memo)
      }
    }
    const args = s.params.length
      ? `, { ${s.params.map((p) => (p.name === p.exprText ? p.name : `${p.name}: ${p.exprText}`)).join(", ")} }`
      : ""
    const call = kind === "t" ? `t(${q(v.key)}${args})` : `translate(getLocale(), ${q(v.key)}${args})`
    if (kind === "translate") usedTranslate = true
    else usedUseT = true
    if (s.replace === "getter") {
      const p = s.prop
      edits.push({ start: p.getStart(sf), end: p.getEnd(), text: `get ${p.name.getText(sf)}() {\n    return ${call}\n  }` })
    } else if (s.replace === "jsxattr" || s.replace === "jsxrun") {
      edits.push({ start: s.start, end: s.end, text: `{${call}}` })
    } else {
      edits.push({ start: s.start, end: s.end, text: call })
    }
  }
  if (miss.length) return { edits: 0, miss }

  // useT 声明
  for (const fn of needT) {
    const body = fn.body
    let has = false
    if (ts.isBlock(body)) has = body.statements.some((st) => ts.isVariableStatement(st) && st.declarationList.declarations.some(isUseTDecl))
    if (has) continue
    if (ts.isBlock(body)) {
      const first = body.statements[0]
      const col = first ? sf.getLineAndCharacterOfPosition(first.getStart(sf)).character : sf.getLineAndCharacterOfPosition(body.getStart(sf)).character + 2
      edits.push({ start: body.getStart(sf) + 1, end: body.getStart(sf) + 1, text: `\n${" ".repeat(col)}const t = useT()` })
    } else {
      const col = sf.getLineAndCharacterOfPosition(fn.getStart(sf)).character + 2
      const b0 = body.getStart(sf)
      edits.push({ start: b0, end: b0, text: `{\n${" ".repeat(col)}const t = useT()\n${" ".repeat(col)}return ` })
      edits.push({ start: body.getEnd(), end: body.getEnd(), text: `\n${" ".repeat(col - 2)}}` })
    }
  }
  // useMemo 依赖
  for (const call of memoCalls) {
    const deps = call.arguments[1]
    if (deps && ts.isArrayLiteralExpression(deps)) {
      if (deps.elements.some((el) => ts.isIdentifier(el) && el.text === "t")) continue
      const endPos = deps.elements.length ? deps.elements[deps.elements.length - 1].getEnd() : deps.getStart(sf) + 1
      edits.push({ start: endPos, end: endPos, text: deps.elements.length ? ", t" : "t" })
    }
  }

  // 导入
  const msg = importNames(sf, /i18n\/messages$/)
  const loc = importNames(sf, /i18n\/locale$/)
  const wantMsg = []
  if (usedUseT && !msg.names.has("useT")) wantMsg.push("useT")
  if (usedTranslate && !msg.names.has("translate")) wantMsg.push("translate")
  const wantLoc = usedTranslate && !loc.names.has("getLocale") ? ["getLocale"] : []
  const newImports = []
  const addNamed = (info, want, mod) => {
    if (!want.length) return
    if (info.decl) {
      const nb = info.decl.importClause.namedBindings
      const last = nb.elements[nb.elements.length - 1]
      edits.push({ start: last.getEnd(), end: last.getEnd(), text: `, ${want.join(", ")}` })
    } else newImports.push(`import { ${want.join(", ")} } from "${mod}"`)
  }
  addNamed(msg, wantMsg, "@/i18n/messages")
  addNamed(loc, wantLoc, "@/i18n/locale")
  if (newImports.length) {
    const imps = sf.statements.filter(ts.isImportDeclaration)
    const lastImp = imps[imps.length - 1]
    const pos = lastImp ? lastImp.getEnd() : 0
    edits.push({ start: pos, end: pos, text: `${lastImp ? "\n" : ""}${newImports.join("\n")}${lastImp ? "" : "\n"}` })
  }

  edits.sort((a, b) => b.start - a.start || b.end - a.end)
  for (let i = 1; i < edits.length; i++) {
    if (edits[i].end > edits[i - 1].start) return { edits: 0, miss: [`编辑区间重叠：${edits[i].start}-${edits[i].end}`] }
  }
  let out = text
  for (const e of edits) out = out.slice(0, e.start) + e.text + out.slice(e.end)
  if (!dry) fs.writeFileSync(file, out)
  return { edits: sites.length, miss: [] }
}

/* ---------------------------------------------------------------- main */

export async function cmdApply(inputs, work, dry = false) {
  const entries = JSON.parse(fs.readFileSync(path.join(work, "entries.json"), "utf8"))
  const { keys, problems, skipped, manual, leave } = loadKeys(work, entries)
  const info = writeDeskSection(keys)
  console.log(`词条 ${info.count}（其中邀请函 ${info.invite}），未识别的模块：${info.unknown.join(",") || "无"}`)
  console.log(`问题 ${problems.length}，skip ${skipped.length}，manual ${manual.length}`)
  problems.slice(0, 30).forEach((p) => console.log("  !", p))
  fs.writeFileSync(path.join(work, "pending.json"), JSON.stringify({ problems, skipped, manual }, null, 1))
  let total = 0
  const bad = []
  for (const f of walkFiles(inputs)) {
    const r = applyFile(f, keys, leave, dry)
    total += r.edits
    if (r.miss.length) bad.push(`${f}: ${r.miss.slice(0, 5).join(" | ")}${r.miss.length > 5 ? ` …共 ${r.miss.length}` : ""}`)
  }
  console.log(`已改写站点 ${total}${dry ? "（dry-run，未写文件）" : ""}`)
  if (bad.length) {
    console.log("这些文件因缺译文/冲突而整个没改，补齐后重跑：")
    bad.forEach((b) => console.log("  -", b))
  }
}

if (process.argv[1]?.endsWith("i18n-codemod-apply.mjs")) {
  const rest = process.argv.slice(2)
  const wi = rest.indexOf("--work")
  const work = wi >= 0 ? rest[wi + 1] : null
  const inputs = rest.filter((a, i) => !a.startsWith("--") && !(i > 0 && rest[i - 1] === "--work"))
  await cmdApply(inputs, work, rest.includes("--dry"))
}
