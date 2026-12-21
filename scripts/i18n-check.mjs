// 校验 sections/*.ts：中英成对、没有重复 key、占位符一致；可选与旧 messages 对照。
// 用法：node scripts/i18n-check.mjs [--against <旧 messages.ts>]
import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { parseMessages } from "./i18n-parse.mjs"

const dir = "src/i18n/sections"
/** 英文有意留空的 key（比如中文要写“第 N 页”，英文只要 “Page N”） */
const EMPTY_EN_OK = new Set(["cards.pager.after"])
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".ts") && f !== "types.ts" && f !== "index.ts")
const errors = []
const all = new Map()
const counts = []

for (const f of files) {
  const mod = await import(pathToFileURL(path.resolve(dir, f)).href)
  const name = f.replace(/\.ts$/, "")
  const dict = mod[name]
  if (!dict) {
    errors.push(`${f}: 没有导出同名常量 ${name}`)
    continue
  }
  counts.push(`${f}\t${Object.keys(dict).length}`)
  for (const [key, v] of Object.entries(dict)) {
    if (all.has(key)) errors.push(`重复 key ${key}：${all.get(key).file} 与 ${f}`)
    if (typeof v?.zh !== "string" || typeof v?.en !== "string") {
      errors.push(`${f}: ${key} 缺 zh 或 en`)
      continue
    }
    if (!v.zh.trim()) errors.push(`${f}: ${key} 的 zh 为空`)
    if (!v.en.trim() && !EMPTY_EN_OK.has(key)) errors.push(`${f}: ${key} 的 en 为空`)
    const ph = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",")
    if (ph(v.zh) !== ph(v.en)) errors.push(`${f}: ${key} 占位符不一致 zh{${ph(v.zh)}} en{${ph(v.en)}}`)
    if (/[\u3400-\u9fff]/.test(v.en)) errors.push(`${f}: ${key} 的 en 里有汉字：${v.en.slice(0, 40)}`)
    all.set(key, { file: f, ...v })
  }
}

const against = process.argv.indexOf("--against")
if (against > 0) {
  const old = parseMessages(process.argv[against + 1])
  const oz = new Map(old.zh)
  const oe = new Map(old.en)
  if (oz.size !== all.size) errors.push(`key 数量不一致：旧 ${oz.size} 新 ${all.size}`)
  for (const [k, v] of oz) {
    const n = all.get(k)
    if (!n) errors.push(`新表缺 key ${k}`)
    else {
      if (n.zh !== v) errors.push(`zh 不一致 ${k}`)
      if (n.en !== oe.get(k)) errors.push(`en 不一致 ${k}`)
    }
  }
}

console.log(counts.join("\n"))
console.log(`合计 ${all.size} 条，${files.length} 个分区文件`)
if (errors.length) {
  console.log(`\n发现 ${errors.length} 个问题：`)
  for (const e of errors.slice(0, 80)) console.log(" - " + e)
  process.exit(1)
}
console.log("校验通过：中英成对、无重复 key、占位符一致")
