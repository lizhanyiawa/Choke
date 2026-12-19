// 只读体检：74 个遭遇的战斗背景（public/battle-bg/*.webp）
// 用法：node apps/api/scripts/audit-battle-bg.mjs [--json]
// 不改任何数据，只打印：缺图、重复引用、非横屏、宽度不足 960 的清单
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..")
const ENC_DIR = path.join(root, "content/encounters")
const ENEMY_DIR = path.join(root, "content/enemies")
const BG_DIR = path.join(root, "public/battle-bg")
const MIN_WIDTH = 960

/** 读 webp 头拿宽高，支持 VP8 / VP8L / VP8X */
function webpSize(file) {
  const buf = fs.readFileSync(file)
  if (buf.length < 30 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WEBP") return null
  const kind = buf.toString("ascii", 12, 16)
  if (kind === "VP8X") return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) }
  if (kind === "VP8L") {
    const b = buf.readUInt32LE(21)
    return { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1 }
  }
  if (kind === "VP8 ") return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff }
  return null
}

const bgFiles = new Map()
if (fs.existsSync(BG_DIR)) {
  for (const f of fs.readdirSync(BG_DIR)) {
    if (f.endsWith(".webp")) bgFiles.set(f.slice(0, -5), path.join(BG_DIR, f))
  }
}

const rows = []
for (const f of fs.readdirSync(ENC_DIR).filter(n => n.endsWith(".json")).sort()) {
  const id = f.slice(0, -5)
  const enc = JSON.parse(fs.readFileSync(path.join(ENC_DIR, f), "utf8"))
  let tier = "?"
  try {
    tier = JSON.parse(fs.readFileSync(path.join(ENEMY_DIR, `${enc.enemy}.json`), "utf8")).tier ?? "normal"
  } catch {
    /* 敌人文件缺失也照样列出 */
  }
  const bg = enc.background || id
  const file = bgFiles.get(bg)
  const size = file ? webpSize(file) : null
  rows.push({ id, enemy: enc.enemy, tier, bg, explicit: Boolean(enc.background), file: Boolean(file), size })
}

const refCount = new Map()
for (const r of rows) if (r.file) refCount.set(r.bg, (refCount.get(r.bg) ?? 0) + 1)

const missing = rows.filter(r => !r.file)
const dup = [...refCount].filter(([, n]) => n > 1)
const badRatio = rows.filter(r => r.size && (r.size.w / r.size.h < 1.6 || r.size.w / r.size.h > 2.0))
const portrait = rows.filter(r => r.size && r.size.w / r.size.h < 1.3)
const narrow = rows.filter(r => r.size && r.size.w < MIN_WIDTH)
const orphan = [...bgFiles.keys()].filter(k => !rows.some(r => r.bg === k))

const pct = n => `${((n / rows.length) * 100).toFixed(0)}%`
const fmt = r => `${r.id}  [${r.tier}]  → ${r.bg}.webp${r.size ? `  ${r.size.w}×${r.size.h}` : ""}`

if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ total: rows.length, missing, dup, portrait, narrow, orphan }, null, 2))
} else {
  const out = []
  out.push(`# 战斗背景体检（遭遇 ${rows.length} 个，现有图 ${bgFiles.size} 张）`)
  out.push("")
  out.push(`- 缺图：${missing.length}（${pct(missing.length)}）→ 舞台会走 osu! 几何构装兜底`)
  out.push(`- 被多个遭遇共用：${dup.length} 张图 / ${dup.reduce((a, [, n]) => a + n, 0)} 个遭遇`)
  out.push(`- 非 16:9 左右（比例 <1.6 或 >2.0）：${badRatio.length}`)
  out.push(`- 竖图/近方图（比例 <1.3）：${portrait.length}`)
  out.push(`- 宽度 <${MIN_WIDTH}px：${narrow.length}`)
  out.push(`- 没有遭遇引用的孤图：${orphan.length}`)
  const byTier = t => missing.filter(r => r.tier === t).length
  out.push(`- 缺图按阶：普通 ${byTier("normal")} / 精英 ${byTier("elite")} / Boss ${byTier("boss")}`)
  const section = (title, list, f) => {
    out.push("", `## ${title}（${list.length}）`)
    for (const x of list) out.push(`- ${f(x)}`)
  }
  section("缺图清单", missing, fmt)
  section("重复引用", dup, ([bg, n]) => `${bg}.webp ×${n}：${rows.filter(r => r.bg === bg).map(r => r.id).join("、")}`)
  section("非横屏 / 比例异常", badRatio, fmt)
  section(`宽度不足 ${MIN_WIDTH}px`, narrow, fmt)
  section("孤图", orphan, k => `${k}.webp`)
  console.log(out.join("\n"))
}
