// 解析 src/i18n/messages.ts 里的 zh / en 两张表，供拆分脚本和校验脚本共用。
import fs from "node:fs"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const ts = require("typescript")

function litValue(init, sf) {
  if (ts.isStringLiteral(init) || ts.isNoSubstitutionTemplateLiteral(init)) return init.text
  // "a" + "b" 拼接
  if (ts.isBinaryExpression(init) && init.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    return litValue(init.left, sf) + litValue(init.right, sf)
  }
  throw new Error("非字面量值：" + init.getText(sf))
}

export function parseMessages(file = "src/i18n/messages.ts") {
  const text = fs.readFileSync(file, "utf8")
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  const out = { zh: [], en: [] }
  for (const st of sf.statements) {
    if (!ts.isVariableStatement(st)) continue
    for (const d of st.declarationList.declarations) {
      const name = d.name.getText(sf)
      if ((name !== "zh" && name !== "en") || !d.initializer) continue
      let obj = d.initializer
      if (ts.isAsExpression(obj)) obj = obj.expression
      if (!ts.isObjectLiteralExpression(obj)) continue
      for (const p of obj.properties) {
        if (!ts.isPropertyAssignment(p)) throw new Error("非普通属性：" + p.getText(sf))
        const key = ts.isStringLiteral(p.name) || ts.isIdentifier(p.name) ? p.name.text : p.name.getText(sf)
        out[name].push([key, litValue(p.initializer, sf)])
      }
    }
  }
  return out
}

if (process.argv[1]?.endsWith("i18n-parse.mjs")) {
  const { zh, en } = parseMessages()
  const zk = new Set(zh.map(([k]) => k))
  const ek = new Set(en.map(([k]) => k))
  console.log("zh", zh.length, "en", en.length, "zhUnique", zk.size, "enUnique", ek.size)
  console.log("zh 缺 en:", [...zk].filter((k) => !ek.has(k)).length)
  console.log("en 多余:", [...ek].filter((k) => !zk.has(k)).length)
  const pre = {}
  for (const [k] of zh) {
    const p = k.split(".")[0]
    pre[p] = (pre[p] || 0) + 1
  }
  console.log(JSON.stringify(pre))
  // 前缀出现顺序
  const order = []
  let last = ""
  for (const [k] of zh) {
    const p = k.split(".")[0]
    if (p !== last) order.push(p)
    last = p
  }
  console.log(order.join(" > "))
}
