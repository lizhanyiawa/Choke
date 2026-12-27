// pnpm test:auto-lineup —— 一键配队：职能均衡（主动攻击、续航、辅助、属性覆盖）、筛选、替补补位、阵容体检和换人建议、结果固定。
import assert from "node:assert/strict"

import {
  autoLineup,
  BURST_EFFICIENCY,
  lineupGaps,
  MIN_ELEMENT_COVER,
  roleProfileOf,
  suggestLineupFix,
  traitsOf,
  type AutoCard,
} from "@choke/shared/auto-lineup"
import { SKILLS } from "@choke/shared/skills"
import type { Element, Job, Rarity } from "@choke/shared/types"

const all = Object.values(SKILLS)
const isActive = (s: (typeof all)[number]) => !s.passive && s.kind !== "passive"
const efficiency = (s: (typeof all)[number]) => ((s.power ?? 0) * (s.hits ?? 1)) / Math.max(s.ap, 1)

/** 每种属性挑一个高性价比的主动攻击技（id 排序，结果固定） */
const burstByElement = new Map<Element, string>()
for (const s of [...all].sort((a, b) => a.id.localeCompare(b.id))) {
  if (isActive(s) && s.kind === "damage" && !s.supportDef && efficiency(s) >= BURST_EFFICIENCY && !burstByElement.has(s.element)) {
    burstByElement.set(s.element, s.id)
  }
}
const elements = [...burstByElement.keys()]
assert.ok(elements.length >= 4, "需要至少 4 种属性有高性价比攻击技")
const [e1, e2, e3, e4] = elements as [Element, Element, Element, Element]
const atk = (el: Element) => burstByElement.get(el)!

const pick = (kind: string) => {
  const def = all.find((s) => isActive(s) && s.kind === kind && !(s.element === e1 && kind === "damage"))
  assert.ok(def, `缺少 ${kind} 技能`)
  return def.id
}
const healId = pick("heal")
const buffId = pick("buff")
const passiveId = all.find((s) => s.passive && s.kind === "passive" && !s.regenPct && !s.teamDamageReduce)?.id
assert.ok(passiveId, "缺少纯被动技能")

const attackOf = (element: Element) => {
  const def = all.find((s) => s.element === element && (s.power ?? 0) > 0 && !s.supportDef)
  assert.ok(def, `缺少 ${element} 属性攻击技能`)
  return def.id
}
const sideId = all.find((s) => s.supportDef)?.id
assert.ok(sideId, "缺少带侧面支援的技能")
const fire = attackOf("fire")
const other = all.find((s) => s.element !== "fire" && (s.power ?? 0) > 0 && !s.supportDef)!

const card = (key: number, job: Job, power: number, skillIds: string[] = [], rarity: Rarity = "R"): AutoCard => ({
  key,
  job,
  rarity,
  power,
  skillIds,
})
const keys = (picks: ReturnType<typeof autoLineup>) => picks.map((p) => p.key)
const fieldKeys = (picks: ReturnType<typeof autoLineup>) => picks.filter((p) => p.slot === "field").map((p) => p.key)

let count = 0
const failures: string[] = []
async function test(name: string, fn: () => void) {
  count += 1
  try {
    fn()
    console.log(`  ok  ${name}`)
  } catch (error) {
    failures.push(name)
    console.log(`FAIL  ${name}`)
    console.log(error)
  }
}

console.log("auto lineup tests")

await test("特征：属性去重、侧面支援识别、技能强度按 power 求和", () => {
  const t = traitsOf([fire, fire, sideId!])
  assert.deepEqual(t.elements.sort(), [...new Set(["fire", SKILLS[sideId!]!.element])].sort())
  assert.equal(t.sideSupport, true)
  assert.equal(t.skillStrength, (SKILLS[fire]!.power ?? 0) + (SKILLS[sideId!]!.power ?? 0))
  assert.equal(traitsOf([]).sideSupport, false)
})

await test("职能画像：被动不算主动，攻击技、续航、辅助分开识别", () => {
  assert.equal(roleProfileOf([passiveId!]).activeSkills, 0)
  assert.equal(roleProfileOf([passiveId!]).attackSkills, 0)
  const a = roleProfileOf([atk(e1)])
  assert.equal(a.attackSkills, 1)
  assert.ok(a.burst >= BURST_EFFICIENCY)
  assert.deepEqual(a.attackElements, [e1])
  assert.equal(roleProfileOf([healId]).sustain, true)
  assert.equal(roleProfileOf([buffId]).support, true)
  assert.equal(roleProfileOf([], "tank").sustain, true)
})

await test("数量对：上场在前、替补在后，没有技能的卡也能凑数", () => {
  const pool = [
    card(1, "tank", 100),
    card(2, "warrior", 300),
    card(3, "mage", 200),
    card(4, "support", 150),
    card(5, "warrior", 250),
  ]
  const picks = autoLineup(pool, 5)
  assert.equal(picks.length, 5)
  assert.deepEqual(
    picks.map((p) => p.slot),
    ["field", "field", "field", "field", "bench"],
  )
  assert.equal(new Set(keys(picks)).size, 5)
})

await test("卡池不够就少选", () => {
  const pool = [card(1, "warrior", 300), card(2, "warrior", 200), card(3, "mage", 100)]
  assert.equal(autoLineup(pool, 4).length, 3)
})

await test("防呆：战力最高的全是被动卡，上场也必须带主动攻击技", () => {
  const pool = [
    card(1, "tank", 900, [passiveId!]),
    card(2, "warrior", 880, [passiveId!]),
    card(3, "mage", 860, [passiveId!]),
    card(4, "support", 840, [passiveId!]),
    card(5, "warrior", 100, [atk(e1)]),
    card(6, "mage", 90, [atk(e2)]),
  ]
  const picks = autoLineup(pool, 4)
  const field = pool.filter((c) => fieldKeys(picks).includes(c.key))
  assert.ok(field.some((c) => roleProfileOf(c.skillIds, c.job).attackSkills > 0), "上场没有主动攻击技")
  assert.ok(field.filter((c) => roleProfileOf(c.skillIds, c.job).activeSkills === 0).length <= 2)
})

await test("职能均衡：一个队里尽量凑齐输出、续航、辅助，攻击属性覆盖 ≥ 3 种", () => {
  const pool = [
    card(1, "warrior", 900, [atk(e1)]),
    card(2, "warrior", 880, [atk(e1)]),
    card(3, "mage", 870, [atk(e1)]),
    card(4, "mage", 860, [atk(e1)]),
    card(5, "warrior", 300, [atk(e2)]),
    card(6, "mage", 280, [atk(e3)]),
    card(7, "support", 200, [healId, atk(e2)]),
    card(8, "support", 190, [buffId, atk(e3)]),
  ]
  const picks = autoLineup(pool, 4)
  const field = pool.filter((c) => fieldKeys(picks).includes(c.key))
  const profiles = field.map((c) => roleProfileOf(c.skillIds, c.job))
  assert.equal(field.length, 4)
  assert.ok(profiles.some((p) => p.burst >= BURST_EFFICIENCY), "缺主力输出")
  assert.ok(profiles.some((p) => p.sustain), "缺续航")
  assert.ok(profiles.some((p) => p.support), "缺辅助")
  const covered = new Set(profiles.flatMap((p) => p.attackElements))
  assert.ok(covered.size >= Math.min(MIN_ELEMENT_COVER, 3), `属性覆盖只有 ${covered.size} 种`)
})

await test("职能均衡：战力榜前四全是同一个职业同一种属性时会被拆开", () => {
  const pool = [
    card(1, "warrior", 900, [atk(e1)]),
    card(2, "warrior", 890, [atk(e1)]),
    card(3, "warrior", 880, [atk(e1)]),
    card(4, "warrior", 870, [atk(e1)]),
    card(5, "tank", 100, [atk(e2)]),
    card(6, "support", 90, [healId, atk(e3)]),
  ]
  const field = fieldKeys(autoLineup(pool, 4))
  assert.ok(field.includes(5) || field.includes(6), "没有换进不同职业或属性的卡")
})

await test("替补：优先补不同属性、不同职业的卡", () => {
  const pool = [
    card(1, "tank", 500, [atk(e1)]),
    card(2, "warrior", 490, [atk(e2)]),
    card(3, "mage", 480, [atk(e3)]),
    card(4, "support", 470, [healId]),
    card(5, "warrior", 300, [atk(e1)]),
    card(6, "mage", 200, [atk(e4)]),
  ]
  const picks = autoLineup(pool, 5)
  const bench = picks.filter((p) => p.slot === "bench")
  assert.equal(bench.length, 1)
  assert.equal(bench[0]!.key, 6, "替补应该补新属性 e4")
})

await test("筛选：品质、职业只保留符合条件的卡", () => {
  const pool = [card(1, "warrior", 300, [], "Mythic"), card(2, "warrior", 200), card(3, "mage", 100)]
  assert.deepEqual(keys(autoLineup(pool, 4, { rarities: ["Mythic"] })), [1])
  assert.deepEqual(keys(autoLineup(pool, 4, { jobs: ["mage"] })), [3])
})

await test("筛选：属性——卡上任一技能是该属性即可（属性强势）", () => {
  const pool = [
    card(1, "warrior", 400, [other.id]),
    card(2, "warrior", 300, [fire]),
    card(3, "mage", 200, [fire, other.id]),
  ]
  assert.deepEqual(keys(autoLineup(pool, 4, { elements: ["fire"] })).sort(), [2, 3])
})

await test("筛选：侧面支援（侧面支援强势）只留带支援技能的卡", () => {
  const pool = [card(1, "warrior", 400, [fire]), card(2, "support", 100, [sideId!]), card(3, "tank", 300, [sideId!])]
  assert.deepEqual(keys(autoLineup(pool, 4, { sideSupportOnly: true })).sort(), [2, 3])
})

await test("fieldSize：上场数跟着传入的槽位数走", () => {
  const pool = [1, 2, 3, 4, 5, 6].map((k) => card(k, (["tank", "warrior", "mage", "support"] as Job[])[k % 4]!, 500 - k, [atk(elements[k % 4]!)]))
  const picks = autoLineup(pool, 6, {}, { fieldSize: 3 })
  assert.equal(picks.filter((p) => p.slot === "field").length, 3)
  assert.equal(picks.filter((p) => p.slot === "bench").length, 3)
})

await test("结果固定：同样的输入永远得到同样的结果", () => {
  const pool = [
    card(9, "warrior", 300, [atk(e1)]),
    card(3, "warrior", 300, [atk(e1)]),
    card(5, "mage", 300, [atk(e2)]),
    card(7, "mage", 300, [atk(e2)]),
  ]
  const a = keys(autoLineup(pool, 3))
  const b = keys(autoLineup([...pool].reverse(), 3))
  assert.deepEqual(a, b)
})

await test("体检：全被动、攻击偏少、缺续航、属性单一都能识别", () => {
  const field = [
    card(1, "warrior", 100, [atk(e1)]),
    card(2, "mage", 100, [atk(e1)]),
    card(3, "warrior", 100, [passiveId!]),
    card(4, "mage", 100, [atk(e1)]),
  ]
  const ids = lineupGaps(field).map((g) => g.id)
  assert.ok(ids.includes("passiveOnly"))
  assert.ok(ids.includes("noSustain"))
  assert.ok(ids.includes("narrowElements"))
  assert.deepEqual(lineupGaps(field).find((g) => g.id === "passiveOnly")!.keys, [3])
  assert.deepEqual(lineupGaps([]), [])
})

await test("体检：配齐的阵容没有提醒", () => {
  const field = [
    card(1, "tank", 100, [atk(e1)]),
    card(2, "warrior", 100, [atk(e2)]),
    card(3, "mage", 100, [atk(e3)]),
    card(4, "support", 100, [healId, buffId]),
  ]
  assert.deepEqual(lineupGaps(field), [])
})

await test("换人建议：换完这个短板消失，且不制造新的短板", () => {
  const field = [
    card(1, "warrior", 300, [atk(e1)]),
    card(2, "mage", 290, [atk(e1)]),
    card(3, "warrior", 280, [atk(e1)]),
    card(4, "mage", 270, [atk(e1)]),
  ]
  const pool = [...field, card(5, "support", 100, [healId, atk(e2)]), card(6, "mage", 90, [atk(e3)])]
  const before = lineupGaps(field, [])
  assert.ok(before.some((g) => g.id === "noSustain"))
  const fix = suggestLineupFix(pool, field, [], "noSustain")
  assert.ok(fix, "应该有换人建议")
  assert.equal(fix.inKey, 5)
  const next = field.map((c) => (c.key === fix.outKey ? pool.find((p) => p.key === fix.inKey)! : c))
  const after = lineupGaps(next, [])
  assert.ok(!after.some((g) => g.id === "noSustain"))
  assert.ok(after.length < before.length)
  assert.equal(suggestLineupFix(pool, field, [], "passiveOnly"), null, "没有这个短板就不给建议")
})

await test("换人建议：卡池里没有合适的卡就返回 null", () => {
  const field = [card(1, "warrior", 300, [atk(e1)]), card(2, "mage", 290, [atk(e1)])]
  assert.equal(suggestLineupFix(field, field, [], "noSustain"), null)
})

await test("AP 曲线均衡：高战力全是 3-4 费时，会自动混入低费主动卡，且避开超过 apCap 的卡", () => {
  const lowAtk = all.find((s) => isActive(s) && s.kind === "damage" && s.ap <= 2)
  const highAtk = all.find((s) => isActive(s) && s.kind === "damage" && s.ap >= 3)
  const fourAp = all.find((s) => isActive(s) && s.ap >= 4)
  assert.ok(lowAtk && highAtk && fourAp, "需要低费、高费及 >=4 费主动技能")
  const pool = [
    card(1, "warrior", 900, [fourAp.id]),
    card(2, "mage", 880, [highAtk.id]),
    card(3, "tank", 860, [highAtk.id]),
    card(4, "support", 840, [highAtk.id]),
    card(5, "warrior", 400, [lowAtk.id]),
    card(6, "mage", 380, [lowAtk.id]),
  ]
  const field = fieldKeys(autoLineup(pool, 4, {}, { fieldSize: 4, apCap: 3 }))
  assert.ok(!field.includes(1), "不应选入最低主动 AP 超过 apCap=3 的卡")
  const lowCount = field
    .map((k) => pool.find((c) => c.key === k)!)
    .filter((c) => roleProfileOf(c.skillIds, c.job).hasLowAp).length
  assert.ok(lowCount >= 1, "首发阵容应至少混入低费主动技能卡")
})

await test("标准保守兜底：高战力全近战菜刀时，会混入法术/远程以及 0 费/拆支援/净化功能卡", () => {
  const melee = all.find((s) => isActive(s) && s.kind === "damage" && (s.power ?? 0) > 0 && s.attackType === "melee")
  const magicOrRanged = all.find(
    (s) =>
      isActive(s) &&
      s.kind === "damage" &&
      (s.power ?? 0) > 0 &&
      (s.attackType === "ranged" || s.attackType === "magic" || (s.element !== "physical" && (s.job === "mage" || s.job === "support"))),
  )
  const zeroAp = all.find((s) => isActive(s) && s.ap === 0)
  const dispel = all.find((s) => isActive(s) && (s.clearEnemySupports ?? 0) > 0)
  const cleanse = all.find((s) => isActive(s) && Boolean(s.cleanse))
  assert.ok(melee && magicOrRanged && zeroAp && dispel && cleanse, "技能池应包含近战、远程/法术、0费、拆支援与净化技能")

  // 用 26 张高战力纯近战卡把常规战力榜前 24 塞满，验证功能桶保底与保守评分有效
  const filler = Array.from({ length: 26 }, (_, i) => card(100 + i, "warrior", 1000 - i, [melee.id]))
  const pool = [
    ...filler,
    card(1, "tank", 500, [melee.id]),
    card(2, magicOrRanged.job, 480, [magicOrRanged.id]),
    card(3, zeroAp.job, 200, [zeroAp.id], "C"),
    card(4, dispel.job, 220, [dispel.id], "R"),
    card(5, cleanse.job, 210, [cleanse.id], "R"),
  ]
  const picks = autoLineup(pool, 6, {}, { fieldSize: 4, apCap: 6, swapUnlockTurn: 8 })
  const field = fieldKeys(picks)
  assert.ok(field.includes(2), "首发应混入远程或法术输出防止纯近战卡死")
  assert.ok(
    field.some((k) => [3, 4, 5].includes(k)),
    "低战力 0 费/拆支援/净化功能卡不应被战力榜前 24 淹没",
  )
})

console.log(`\n${count} 项检查，未通过 ${failures.length}`)
if (failures.length > 0) {
  console.log(failures.join("\n"))
  process.exit(1)
}
