// 桌面文案抽离 codemod（一次性迁移工具）。
//   node scripts/i18n-codemod.mjs extract <目录|文件...> --out <工作目录>   抽取待翻译条目，分块写出
//   node scripts/i18n-codemod.mjs apply   <目录|文件...> --work <工作目录>  读取译文，回写源码并更新 sections/desk.ts
// 规则：字符串字面量 / 模板字符串 / JSX 文本（含相邻的 {表达式}，合成一条带 {参数} 的整句）→ t("key", {参数})。
// 组件和自定义 hook 里用 useT() 的 t；模块级函数用 translate(getLocale(), ...)；模块顶层常量列入“需人工处理”。
import fs from "node:fs"
import path from "node:path"
import { createRequire } from "node:module"
import { pathToFileURL } from "node:url"

const require = createRequire(import.meta.url)
const ts = require("typescript")
const HAN = /[\u3400-\u9fff]/
const HOOK_CALLS = new Set(["useCallback", "useMemo", "useEffect", "useLayoutEffect"])
const SK = ts.SyntaxKind

/* ---------------------------------------------------------------- 工具 */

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

/** JSX 文本的空白折叠规则（和 Babel / TS 的 JSX 语义一致） */
function cleanJsxText(raw) {
  const lines = raw.split(/\r\n|\n|\r/)
  let last = 0
  lines.forEach((l, i) => {
    if (/[^ \t]/.test(l)) last = i
  })
  let str = ""
  lines.forEach((line, i) => {
    let t = line.replace(/\t/g, " ")
    if (i !== 0) t = t.replace(/^ +/, "")
    if (i !== lines.length - 1) t = t.replace(/ +$/, "")
    if (t) {
      if (i !== last) t += " "
      str += t
    }
  })
  return str
}

function isFunctionLike(n) {
  return ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n) || ts.isMethodDeclaration(n)
}

function fnName(fn) {
  if ((ts.isFunctionDeclaration(fn) || ts.isFunctionExpression(fn)) && fn.name) return fn.name.text
  let p = fn.parent
  if (p && ts.isParenthesizedExpression(p)) p = p.parent
  if (p && ts.isVariableDeclaration(p) && ts.isIdentifier(p.name)) return p.name.text
  if (p && ts.isCallExpression(p)) {
    const callee = p.expression
    const cn = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : ""
    if (cn === "memo" || cn === "forwardRef") {
      const pp = p.parent
      if (pp && ts.isVariableDeclaration(pp) && ts.isIdentifier(pp.name)) return pp.name.text
      if (pp && ts.isCallExpression(pp)) return fnName({ parent: pp, kind: 0 })
    }
  }
  return null
}

const isCompName = (n) => !!n && (/^[A-Z]/.test(n) || /^use[A-Z0-9]/.test(n))

function paramable(e) {
  if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return true
  let ok = true
  const walk = (n) => {
    if (!ok) return
    if (
      ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n) || ts.isJsxFragment(n) ||
      ts.isArrowFunction(n) || ts.isFunctionExpression(n)
    ) {
      ok = false
      return
    }
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === SK.AmpersandAmpersandToken) {
      ok = false
      return
    }
    if (n.kind === SK.NullKeyword || n.kind === SK.FalseKeyword) {
      ok = false
      return
    }
    if (ts.isIdentifier(n) && n.text === "undefined") {
      ok = false
      return
    }
    ts.forEachChild(n, walk)
  }
  walk(e)
  return ok
}

function nameFromExpr(e) {
  let n = "v"
  const unwrap = (x) => (ts.isParenthesizedExpression(x) || ts.isNonNullExpression(x) || ts.isAsExpression(x) ? unwrap(x.expression) : x)
  e = unwrap(e)
  if (ts.isIdentifier(e)) n = e.text
  else if (ts.isPropertyAccessExpression(e)) n = e.name.text
  else if (ts.isCallExpression(e)) {
    const arg = e.arguments.map(unwrap).find((a) => ts.isIdentifier(a) || ts.isPropertyAccessExpression(a))
    if (arg) n = ts.isIdentifier(arg) ? arg.text : arg.name.text
    else if (ts.isIdentifier(e.expression)) n = e.expression.text
    else if (ts.isPropertyAccessExpression(e.expression)) n = e.expression.name.text
  } else if (ts.isBinaryExpression(e) || ts.isConditionalExpression(e)) {
    const ids = []
    const w = (x) => {
      if (ts.isIdentifier(x)) ids.push(x.text)
      else if (ts.isPropertyAccessExpression(x)) ids.push(x.name.text)
      else ts.forEachChild(x, w)
    }
    w(e)
    if (ids.length) n = ids[0]
  }
  n = n.replace(/[^A-Za-z0-9_]/g, "")
  if (!n || /^\d/.test(n)) n = "v" + n
  return n
}

/* ---------------------------------------------------------------- 分析 */

export function analyze(file) {
  const text = fs.readFileSync(file, "utf8")
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const sites = []
  const manual = []
  const consumed = new Set()
  const lineOf = (n) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1
  const lineText = (n) => {
    const l = lineOf(n) - 1
    return text.split(/\r?\n/)[l]?.trim().slice(0, 140) ?? ""
  }

  function host(node) {
    let prev = node
    let cur = node.parent
    let inFn = false
    while (cur) {
      if (isFunctionLike(cur)) {
        inFn = true
        if (isCompName(fnName(cur))) {
          // 组件的参数默认值先于函数体执行，这时 t 还没声明，只能走 translate
          if (cur.parameters && cur.parameters.includes(prev)) return { mode: "translate", fn: null }
          return { mode: "hook", fn: cur }
        }
      }
      prev = cur
      cur = cur.parent
    }
    return { mode: inFn ? "translate" : "module", fn: null }
  }

  const LOGIC_METHODS = new Set(["startsWith", "endsWith", "includes", "indexOf", "lastIndexOf", "split", "replace", "replaceAll", "match", "matchAll", "test", "localeCompare", "search"])

  /** 不是给玩家看的字符串：开发日志、拿文字做判断的参数 */
  function nonVisible(node) {
    const p = node.parent
    if (p && ts.isCallExpression(p) && p.arguments.includes(node)) {
      const c = p.expression
      if (ts.isPropertyAccessExpression(c)) {
        if (ts.isIdentifier(c.expression) && c.expression.text === "console") return "开发日志"
        if (LOGIC_METHODS.has(c.name.text)) return "文字判断"
      }
    }
    return null
  }

  function addSite(site) {
    const h = host(site.node)
    const nv = nonVisible(site.node)
    if (nv) {
      manual.push({ file, line: lineOf(site.node), why: nv, zh: site.zh, ctx: lineText(site.node) })
      return
    }
    if (h.mode === "module") {
      // 模块顶层对象的字符串属性：改成 getter，读取时才按当前语言取词，调用方不用改
      const p = site.node.parent
      if (
        site.replace === "expr" &&
        !site.params.length &&
        p && ts.isPropertyAssignment(p) && p.initializer === site.node &&
        (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) &&
        ts.isObjectLiteralExpression(p.parent)
      ) {
        sites.push({
          ...site, replace: "getter", prop: p, file, line: lineOf(site.node),
          host: { mode: "translate", fn: null }, ctx: lineText(site.node),
        })
        return
      }
      manual.push({ file, line: lineOf(site.node), why: "模块顶层", zh: site.zh, ctx: lineText(site.node) })
      return
    }
    sites.push({ ...site, file, line: lineOf(site.node), host: h, ctx: lineText(site.node) })
  }

  function makeParams(items) {
    // items: [{expr}] → [{name, exprText}]，同表达式复用同名
    const used = new Map()
    const byText = new Map()
    const params = []
    for (const e of items) {
      const exprText = e.getText(sf)
      if (byText.has(exprText)) continue
      let base = nameFromExpr(e)
      let name = base
      let i = 2
      while (used.has(name)) name = base + i++
      used.set(name, true)
      byText.set(exprText, name)
      params.push({ name, exprText })
    }
    return { params, byText }
  }

  function processChildren(node) {
    const run = []
    const flush = () => {
      if (run.length) makeRun(run.splice(0), node)
    }
    for (const c of node.children) {
      if (ts.isJsxText(c)) run.push(c)
      else if (ts.isJsxExpression(c) && c.expression && paramable(c.expression)) run.push(c)
      else flush()
    }
    flush()
  }

  function makeRun(items, parent) {
    const hasHan = items.some((c) =>
      ts.isJsxText(c) ? HAN.test(c.text) : (ts.isStringLiteral(c.expression) || ts.isNoSubstitutionTemplateLiteral(c.expression)) && HAN.test(c.expression.text),
    )
    if (!hasHan) return
    // 去掉头尾纯空白文本
    while (items.length && ts.isJsxText(items[0]) && !items[0].text.trim()) items.shift()
    while (items.length && ts.isJsxText(items[items.length - 1]) && !items[items.length - 1].text.trim()) items.pop()
    if (!items.length) return
    const exprs = items
      .filter((c) => ts.isJsxExpression(c) && !ts.isStringLiteral(c.expression) && !ts.isNoSubstitutionTemplateLiteral(c.expression))
      .map((c) => c.expression)
    const { params, byText } = makeParams(exprs)
    let zh = ""
    for (const c of items) {
      if (ts.isJsxText(c)) zh += cleanJsxText(c.text)
      else if (ts.isStringLiteral(c.expression) || ts.isNoSubstitutionTemplateLiteral(c.expression)) zh += c.expression.text
      else zh += `{${byText.get(c.expression.getText(sf))}}`
    }
    zh = zh.trim()
    if (!zh) return
    const first = items[0]
    const last = items[items.length - 1]
    let start = first.getStart(sf)
    let end = last.getEnd()
    if (ts.isJsxText(first)) start += first.getFullText(sf).length - first.getFullText(sf).trimStart().length
    if (ts.isJsxText(last)) end -= last.getText(sf).length - last.getText(sf).trimEnd().length
    // JsxText.getStart 不含前导空白吗？TS 的 JsxText 的 getStart 就是文本开头，用原文本再修一次
    const raw0 = text.slice(first.getStart(sf), first.getEnd())
    if (ts.isJsxText(first)) start = first.getStart(sf) + (raw0.length - raw0.trimStart().length)
    const rawN = text.slice(last.getStart(sf), last.getEnd())
    if (ts.isJsxText(last)) end = last.getStart(sf) + rawN.trimEnd().length
    items.forEach((c) => consumed.add(c))
    const sibling = parent.children.some((c) => ts.isJsxElement(c) || ts.isJsxSelfClosingElement(c))
    addSite({ node: first, start, end, zh, params, replace: "jsxrun", fragment: sibling })
  }

  function visit(node) {
    if (consumed.has(node)) return
    if (ts.isJsxElement(node) || ts.isJsxFragment(node)) processChildren(node)

    if (ts.isJsxAttribute(node) && node.initializer && ts.isStringLiteral(node.initializer) && HAN.test(node.initializer.text)) {
      const lit = node.initializer
      addSite({ node: lit, start: lit.getStart(sf), end: lit.getEnd(), zh: lit.text, params: [], replace: "jsxattr" })
      return
    }

    if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && HAN.test(node.text)) {
      const p = node.parent
      let skip = null
      if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isLiteralTypeNode(p)) skip = "类型/导入"
      else if (ts.isPropertyAssignment(p) && p.name === node) skip = "属性名"
      else if (ts.isPropertySignature(p) || ts.isEnumMember(p)) skip = "类型成员"
      else if (ts.isCaseClause(p)) skip = "case"
      else if (ts.isBinaryExpression(p) && [SK.EqualsEqualsEqualsToken, SK.ExclamationEqualsEqualsToken, SK.EqualsEqualsToken, SK.ExclamationEqualsToken].includes(p.operatorToken.kind)) skip = "比较"
      else if (ts.isElementAccessExpression(p) && p.argumentExpression === node) skip = "下标"
      else if (ts.isTaggedTemplateExpression(p)) skip = "标签模板"
      if (skip) {
        manual.push({ file, line: lineOf(node), why: skip, zh: node.text, ctx: lineText(node) })
        return
      }
      addSite({ node, start: node.getStart(sf), end: node.getEnd(), zh: node.text, params: [], replace: "expr" })
      return
    }

    if (ts.isTemplateExpression(node) && !ts.isTaggedTemplateExpression(node.parent)) {
      const lits = [node.head.text, ...node.templateSpans.map((s) => s.literal.text)]
      if (lits.some((s) => HAN.test(s))) {
        const { params, byText } = makeParams(node.templateSpans.map((s) => s.expression))
        let zh = node.head.text
        for (const s of node.templateSpans) zh += `{${byText.get(s.expression.getText(sf))}}` + s.literal.text
        addSite({ node, start: node.getStart(sf), end: node.getEnd(), zh, params, replace: "expr" })
        return
      }
    }

    ts.forEachChild(node, visit)
  }
  visit(sf)
  return { sf, text, sites, manual }
}

/* ---------------------------------------------------------------- extract */

function entryId(file, zh, params) {
  return `${file.replace(/\\/g, "/")}::${zh}::${params.map((p) => p.name).join(",")}`
}

function cmdExtract(inputs, outDir) {
  const files = walkFiles(inputs)
  const entries = new Map()
  const manual = []
  const stat = { sites: 0, frag: 0, translate: 0 }
  for (const f of files) {
    const { sites, manual: m } = analyze(f)
    manual.push(...m)
    for (const s of sites) {
      stat.sites++
      if (s.fragment) stat.frag++
      if (s.host.mode === "translate") stat.translate++
      const id = entryId(f, s.zh, s.params)
      const e = entries.get(id) ?? { id, file: f.replace(/\\/g, "/"), zh: s.zh, params: s.params.map((p) => p.name), ctx: [], frag: false }
      if (e.ctx.length < 2) e.ctx.push(`L${s.line}: ${s.ctx}`)
      if (s.fragment) e.frag = true
      entries.set(id, e)
    }
  }
  fs.mkdirSync(outDir, { recursive: true })
  const list = [...entries.values()].map((e, n) => ({ n, ...e }))
  fs.writeFileSync(path.join(outDir, "entries.json"), JSON.stringify(list, null, 1))
  fs.writeFileSync(path.join(outDir, "manual.json"), JSON.stringify(manual, null, 1))
  // 给翻译切块：同一个文件尽量放在一块里，每块约 190 条
  const chunkDir = path.join(outDir, "chunks")
  fs.rmSync(chunkDir, { recursive: true, force: true })
  fs.mkdirSync(chunkDir, { recursive: true })
  let cur = []
  let idx = 0
  const flushChunk = () => {
    if (!cur.length) return
    const name = String(++idx).padStart(2, "0")
    fs.writeFileSync(
      path.join(chunkDir, `${name}.json`),
      JSON.stringify(cur.map((e) => ({ n: e.n, file: e.file, zh: e.zh, params: e.params, frag: e.frag || undefined, ctx: e.ctx })), null, 1),
    )
    cur = []
  }
  let lastFile = null
  for (const e of list) {
    if (cur.length >= 190 && e.file !== lastFile) flushChunk()
    if (cur.length >= 260) flushChunk()
    cur.push(e)
    lastFile = e.file
  }
  flushChunk()
  console.log(`站点 ${stat.sites}（整句里夹着元素的 ${stat.frag}；非组件函数 ${stat.translate}），去重后条目 ${list.length}，需人工 ${manual.length}，分 ${idx} 块`)
  const byWhy = {}
  for (const m of manual) byWhy[m.why] = (byWhy[m.why] ?? 0) + 1
  console.log("人工类别：", JSON.stringify(byWhy))
}

if (process.argv[1]?.endsWith("i18n-codemod.mjs")) {
  const [cmd, ...rest] = process.argv.slice(2)
  const flag = (name) => {
    const i = rest.indexOf(name)
    return i >= 0 ? rest[i + 1] : null
  }
  const inputs = rest.filter((a, i) => !a.startsWith("--") && !(i > 0 && rest[i - 1].startsWith("--")))
  if (cmd === "extract") cmdExtract(inputs, flag("--out"))
  else if (cmd === "apply") {
    const { cmdApply } = await import("./i18n-codemod-apply.mjs")
    await cmdApply(inputs, flag("--work"))
  } else console.log("用法见文件头注释")
}
