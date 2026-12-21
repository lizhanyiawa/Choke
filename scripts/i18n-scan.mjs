// 扫描目录里的「玩家可见」硬编码中文：只看字符串字面量、模板字符串和 JSX 文本，忽略注释。
// 用法：node scripts/i18n-scan.mjs src/tutorial src/desk [--json]
import fs from "node:fs"
import path from "node:path"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const ts = require("typescript")

const HAN = /[\u3400-\u9fff\uff00-\uffef\u3000-\u303f]/
const HAN_ONLY = /[\u3400-\u9fff]/

function walk(dir, out) {
  for (const name of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, name.name)
    if (name.isDirectory()) walk(p, out)
    else if (/\.(ts|tsx)$/.test(name.name) && !/\.test\./.test(name.name)) out.push(p)
  }
}

export function scanFile(file) {
  const text = fs.readFileSync(file, "utf8")
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const hits = []
  const push = (node, kind, value) => {
    if (!HAN_ONLY.test(value)) return
    const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf))
    hits.push({ file, line: line + 1, kind, text: value.trim().replace(/\s+/g, " ") })
  }
  const visit = (node) => {
    switch (node.kind) {
      case ts.SyntaxKind.StringLiteral:
      case ts.SyntaxKind.NoSubstitutionTemplateLiteral:
        push(node, "str", node.text)
        break
      case ts.SyntaxKind.TemplateHead:
      case ts.SyntaxKind.TemplateMiddle:
      case ts.SyntaxKind.TemplateTail:
        push(node, "tpl", node.text)
        break
      case ts.SyntaxKind.JsxText:
        push(node, "jsx", node.getText(sf))
        break
      case ts.SyntaxKind.RegularExpressionLiteral:
        break
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return hits
}

if (process.argv[1] && process.argv[1].endsWith("i18n-scan.mjs")) {
  const args = process.argv.slice(2)
  const json = args.includes("--json")
  const dirs = args.filter((a) => !a.startsWith("--"))
  const files = []
  for (const d of dirs) walk(d, files)
  const all = files.flatMap(scanFile)
  if (json) console.log(JSON.stringify(all, null, 1))
  else {
    const byFile = new Map()
    for (const h of all) byFile.set(h.file, (byFile.get(h.file) ?? 0) + 1)
    for (const h of all) console.log(`${h.file}:${h.line} [${h.kind}] ${h.text.slice(0, 90)}`)
    console.log(`\n共 ${all.length} 处，${byFile.size} 个文件`)
  }
}
