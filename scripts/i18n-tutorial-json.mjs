// 一次性迁移：把 src/tutorial/script.json 里的玩家可见文本换成 textKey（保持原有排版，只替换文本行）。
import fs from "node:fs"

const file = "src/tutorial/script.json"
let text = fs.readFileSync(file, "utf8")
const eol = text.includes("\r\n") ? "\r\n" : "\n"

// scripts 段：台词按出现顺序对应 key
const KEYS = [
  "welcome.1", "welcome.2",
  "gachaEntry.1", "gachaEntry.2",
  "gachaOpen.1", "gachaOpen.2", "gachaOpen.aside1.1",
  "album.1",
  "albumDetail.1",
  "cardTrain.closed.1", "cardTrain.1", "cardTrain.2", "cardTrain.3",
  "expeditionEntry.1", "expeditionEntry.2", "expeditionEntry.3", "expeditionEntry.4",
  "prologue.1", "prologue.2",
  "graduation.1", "graduation.2", "graduation.3",
].map((k) => "tutorial." + k)

const hintsAt = text.indexOf('"hints"')
const charAt = text.indexOf('"character"')
let head = text.slice(0, charAt)
let mid = text.slice(charAt, hintsAt)
let tail = text.slice(hintsAt)

let i = 0
head = head.replace(/"text": "(?:[^"\\]|\\.)*"/g, () => `"textKey": "${KEYS[i++]}"`)
if (i !== KEYS.length) throw new Error(`台词数量不符：替换了 ${i}，预期 ${KEYS.length}`)

mid = mid
  .replace(/"name": "[^"]*"/, '"nameKey": "tutorial.character.name"')
  .replace(/"title": "[^"]*"/, '"titleKey": "tutorial.character.title"')

const HINT_SLUG = { backpack: "backpack", battle: "battle", codex: "codex", market: "market", "market-locked": "marketLocked", account: "account", quests: "quests", shop: "shop", mail: "mail" }
tail = tail.replace(/"([a-z-]+)": \{(\s*)"lines": \[([\s\S]*?)\]/g, (m, id, ws, body) => {
  const slug = HINT_SLUG[id]
  if (!slug) return m
  let n = 0
  const rows = body.replace(/"(?:[^"\\]|\\.)*"/g, () => `{ "textKey": "tutorial.hint.${slug}.${++n}" }`)
  return `"${id}": {${ws}"lines": [${rows}]`
})

const out = head + mid + tail
fs.writeFileSync(file, out, "utf8")
console.log("台词替换", i, "条；剩余中文：", (out.match(/[\u3400-\u9fff]/g) ?? []).length)
