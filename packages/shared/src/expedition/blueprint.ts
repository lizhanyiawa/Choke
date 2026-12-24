import type { BattleContent } from "../battle/content"
import type { MapDef, MapEvent, Reward, RewardTable } from "./content"

/**
 * 章节蓝图：主线地图（序章、第 1 章）的结构与数值规则，纯逻辑，供校验脚本和模拟脚本共用。
 * 规则文字见 Design/主线关卡蓝图 v0.1.md；改规则时两边一起改。
 */

// ---------- 奖励分 ----------

const SHARD_SCORE: Record<string, number> = { "shard-C": 20, "shard-UC": 40, "shard-R": 80, "shard-E": 200, "shard-L": 500 }
const PACK_SCORE: Record<string, number> = { normal: 250, sky: 500, golden: 800 }

/** 把一份奖励折成一个可比较的分数（只用来比较路线孰高孰低，不是经济数值） */
export function rewardScore(reward: Reward | undefined | null): number {
  if (!reward) return 0
  let score = (reward.coins ?? 0) + (reward.expPool ?? 0) * 0.5 + (reward.cardExp ?? 0) * 0.5 + (reward.playerExp ?? 0) * 0.5 + (reward.essence ?? 0) * 10
  for (const { itemId, count } of reward.items ?? []) score += (SHARD_SCORE[itemId] ?? 50) * count
  for (const { pool, count } of reward.packs ?? []) score += (PACK_SCORE[pool] ?? 250) * count
  score += (reward.cards?.length ?? 0) * 100
  return score
}

/** 掉落表的期望分：固定 + 随机期望；星级加成和首通奖励不计（它们和路线无关） */
export function tableScore(table: RewardTable | undefined | null): number {
  if (!table) return 0
  let score = rewardScore(table.fixed)
  if (table.random) {
    const total = table.random.entries.reduce((sum, entry) => sum + entry.weight, 0)
    const mean = table.random.entries.reduce((sum, entry) => sum + entry.weight * rewardScore(entry.reward), 0) / Math.max(1, total)
    score += mean * table.random.rolls
  }
  return score
}

/** 事件的奖励分取最好的一个选项（玩家选得到） */
export function eventScore(event: MapEvent | undefined): number {
  return Math.max(0, ...(event?.options ?? []).map((option) => rewardScore(option.reward)))
}

// ---------- 蓝图规格 ----------

export interface BlueprintLane {
  entry: string
  /** 车道最后一格（可能有多个：稳健和冒险两条出口） */
  exits: string[]
  nodes: string[]
}

export interface BlueprintAct {
  name: string
  lanes: BlueprintLane[]
  /** 迂回绕路 vs 危险近道（战斗数不同，仅校验右侧/高风险线总奖励更高） */
  allowDiffFights?: boolean
}

export interface BlueprintSpec {
  mapId: string
  acts: BlueprintAct[]
  /** 单趟节点数范围（含剧情） */
  routeNodes: [number, number]
  /** 单趟战斗数范围 */
  routeFights: [number, number]
  /** 单趟能经过的整备点数量范围；min 是「至少有一种走法」，max 是任意一条路线的上限 */
  routeRests: [number, number]
  /** 这些幕的每个车道入口必须写 lane 预览（星级严格递增） */
  previewActs: number[]
  /** 星级进图时的终点数量 */
  terminals: number
}

const lane = (entry: string, exits: string[], nodes: string[]): BlueprintLane => ({ entry, exits, nodes })

function ch1Spec(): BlueprintSpec {
  const acts: BlueprintAct[] = [
    { name: "Act1 定调", lanes: [lane("a1-1", ["a1-4"], ["a1-1", "a1-2", "a1-3", "a1-4"])] },
    {
      name: "Act2 小高潮 1",
      lanes: [1, 2].map((i) => lane(`a2l${i}-1`, [`a2l${i}-2`], [`a2l${i}-1`, `a2l${i}-2`])),
    },
    {
      name: "Act3 放松整备",
      lanes: [
        lane("a3l1-1", ["a3l1-2", "a3l1-3"], ["a3l1-1", "a3l1-2", "a3l1-3"]),
        lane("a3l2-1", ["a3l2-2"], ["a3l2-1", "a3l2-2"]),
        lane("a3l3-1", ["a3l3-2"], ["a3l3-1", "a3l3-2"]),
      ],
    },
    {
      name: "Act4 小高潮 2",
      lanes: [1, 2, 3, 4].map((i) => lane(`a4l${i}-1`, [`a4l${i}-2`, `a4l${i}-3`], [`a4l${i}-1`, `a4l${i}-2`, `a4l${i}-3`])),
    },
    {
      name: "Act5 大高潮",
      lanes: [1, 2, 3, 4, 5].map((i) => lane(`a5l${i}-1`, [`a5l${i}-2`], [`a5l${i}-1`, `a5l${i}-2`])),
    },
  ]
  return { mapId: "story-ch1", acts, routeNodes: [12, 14], routeFights: [4, 6], routeRests: [1, 2], previewActs: [1, 2, 3, 4], terminals: 5 }
}

function prologueSpec(): BlueprintSpec {
  const acts: BlueprintAct[] = [
    { name: "Act1 开篇热身与彩蛋", lanes: [lane("p1", ["p9"], ["p1", "p2", "p3", "w1", "p4", "p5", "p6", "p7", "p8", "p9"])] },
    {
      name: "Act2 绿光绕路 vs 红光近道",
      allowDiffFights: true,
      lanes: [
        lane("pu1", ["pu4"], ["pu1", "pu2", "pd1", "pd2", "pu3", "pu4"]),
        lane("ps1", ["ps4"], ["ps1", "ps2", "ps3", "ps4"]),
      ],
    },
    { name: "Act3 汇合整备", lanes: [lane("p10", ["p10"], ["p10"])] },
    {
      name: "Act4 Z字主线 vs 侧边支线",
      allowDiffFights: true,
      lanes: [lane("wz1", ["wz1"], ["wz1"]), lane("pb1", ["pb2"], ["pb1", "pb2"])],
    },
    { name: "Act5 Boss 决战", lanes: [lane("wz2", ["p13"], ["wz2", "wz3", "p11", "p12", "p13"])] },
  ]
  return { mapId: "story-prologue", acts, routeNodes: [21, 24], routeFights: [3, 5], routeRests: [0, 1], previewActs: [1], terminals: 1 }
}

export const BLUEPRINTS: Record<string, BlueprintSpec> = {
  "story-prologue": prologueSpec(),
  "story-ch1": ch1Spec(),
}

// ---------- 数据上下文 ----------

export interface BlueprintContext {
  map: MapDef
  rewards: Record<string, RewardTable>
  events: Record<string, MapEvent>
  battle: BattleContent
}

export interface FightFacts {
  encounter: string
  enemy: string
  name: string
  tier: string
  hp: number
  /** 物攻和魔攻里较高的那个 */
  atk: number
  def: number
  shield: number
  supports: number
}

export function fightFacts(ctx: BlueprintContext, encounterId: string): FightFacts | null {
  const encounter = ctx.battle.encounters[encounterId]
  const enemy = encounter ? ctx.battle.enemies[encounter.enemy] : undefined
  if (!encounter || !enemy) return null
  return {
    encounter: encounterId,
    enemy: encounter.enemy,
    name: enemy.name,
    tier: enemy.tier,
    hp: enemy.stats.hp,
    atk: Math.max(enemy.stats.atk, enemy.stats.int),
    def: enemy.stats.def,
    shield: enemy.shieldMax ?? 0,
    supports: encounter.supports?.length ?? 0,
  }
}

type Node = MapDef["nodes"][string]

export const isFight = (node: Node | undefined): node is Node & { type: "battle" | "boss"; encounter: string } =>
  node?.type === "battle" || node?.type === "boss"

export function nodeScore(ctx: BlueprintContext, nodeId: string): number {
  const node = ctx.map.nodes[nodeId]
  if (!node) return 0
  if (node.type === "battle" || node.type === "boss" || node.type === "treasure") return tableScore(node.rewards ? ctx.rewards[node.rewards] : undefined)
  if (node.type === "event") return eventScore(ctx.events[node.event])
  return 0
}

/** 车道奖励分：车道内最好的一条走法（营地二选一取收益高的那条） */
export function laneScore(ctx: BlueprintContext, laneDef: BlueprintLane): number {
  const inLane = new Set(laneDef.nodes)
  const memo = new Map<string, number>()
  const best = (id: string): number => {
    const cached = memo.get(id)
    if (cached !== undefined) return cached
    const next = (ctx.map.nodes[id]?.next ?? []).filter((n) => inLane.has(n))
    const value = nodeScore(ctx, id) + Math.max(0, ...next.map(best))
    memo.set(id, value)
    return value
  }
  return best(laneDef.entry)
}

/** 车道里的战斗节点，按走到的先后排列 */
export function laneFights(ctx: BlueprintContext, laneDef: BlueprintLane): string[] {
  const inLane = new Set(laneDef.nodes)
  const out: string[] = []
  const seen = new Set<string>()
  const walk = (id: string) => {
    if (seen.has(id)) return
    seen.add(id)
    if (isFight(ctx.map.nodes[id])) out.push(id)
    for (const next of ctx.map.nodes[id]?.next ?? []) if (inLane.has(next)) walk(next)
  }
  walk(laneDef.entry)
  return out
}

/** 从起点到每个终点的所有路线 */
export function allRoutes(map: MapDef): string[][] {
  const routes: string[][] = []
  const walk = (id: string, path: string[]) => {
    const next = [...path, id]
    const node = map.nodes[id]
    if (!node || node.next.length === 0) {
      routes.push(next)
      return
    }
    for (const n of node.next) walk(n, next)
  }
  walk(map.start, [])
  return routes
}

// ---------- 校验 ----------

export function checkBlueprint(spec: BlueprintSpec, ctx: BlueprintContext): string[] {
  const { map } = ctx
  const problems: string[] = []
  const fail = (message: string) => problems.push(message)
  const nodes = map.nodes
  const has = (id: string) => Object.hasOwn(nodes, id)

  // 规格里写的节点都要存在，且图里没有规格之外的节点
  const declared = new Set(spec.acts.flatMap((act) => act.lanes.flatMap((l) => l.nodes)))
  for (const id of declared) if (!has(id)) fail(`蓝图里的节点 ${id} 在地图中不存在`)
  for (const id of Object.keys(nodes)) if (!declared.has(id)) fail(`节点 ${id} 不属于任何幕/车道`)
  if (problems.length > 0) return problems
  const routes = allRoutes(map)
  // 1. 金字塔拓扑：相邻层 i -> i 与 i -> i+1
  spec.acts.forEach((act, k) => {
    const nextAct = spec.acts[k + 1]
    if (!nextAct) return
    act.lanes.forEach((laneDef, i) => {
      const want = new Set<string>()
      if (nextAct.lanes.length === 1) {
        want.add(nextAct.lanes[0]!.entry)
      } else {
        const same = nextAct.lanes[i]
        const right = nextAct.lanes[i + 1]
        if (same) want.add(same.entry)
        if (right && nextAct.lanes.length > act.lanes.length) want.add(right.entry)
      }
      for (const exit of laneDef.exits) {
        const got = new Set(nodes[exit]!.next)
        if (got.size !== want.size || [...want].some((id) => !got.has(id))) {
          fail(`${act.name} 第 ${i + 1} 轨出口 ${exit} 应连到 [${[...want].join(", ")}]，实际是 [${[...got].join(", ")}]`)
        }
      }
    })
  })

  // 2. 连通：全部可达，全部能走到终点，终点数量对得上
  const reached = new Set<string>()
  const stack = [map.start]
  while (stack.length > 0) {
    const id = stack.pop()!
    if (reached.has(id)) continue
    reached.add(id)
    stack.push(...nodes[id]!.next)
  }
  for (const id of Object.keys(nodes)) if (!reached.has(id)) fail(`孤立节点：${id} 从起点走不到`)
  const terminals = Object.entries(nodes).filter(([, node]) => node.next.length === 0).map(([id]) => id)
  if (terminals.length !== spec.terminals) fail(`终点数量应为 ${spec.terminals}，实际 ${terminals.length}`)
  for (const id of terminals) {
    if (!routes.some((route) => route.at(-1) === id && route.some((n) => nodes[n]!.type === "boss"))) fail(`终点 ${id} 的路线上没有 Boss 战`)
  }

  // 3. 路线内：不连续战斗，不重复敌人
  for (const [id, node] of Object.entries(nodes)) {
    if (!isFight(node)) continue
    for (const next of node.next) {
      if (isFight(nodes[next])) fail(`${id} → ${next} 连着两场战斗，中间要隔一个非战斗节点`)
    }
  }
  for (const route of routes) {
    const enemies = new Map<string, string>()
    for (const id of route) {
      const node = nodes[id]
      if (!isFight(node)) continue
      const facts = fightFacts(ctx, node.encounter)
      if (!facts) {
        fail(`${id} 的遭遇 ${node.encounter} 不存在`)
        continue
      }
      const seen = enemies.get(facts.enemy)
      if (seen) fail(`路线 ${route.at(-1)} 上 ${seen} 和 ${id} 是同一个敌人 ${facts.enemy}`)
      enemies.set(facts.enemy, id)
    }
  }

  // 4. 整备点：必须是二选一（不能是 Boss 前的无条件满血），并且每趟数量合规
  const preds = new Map<string, string[]>()
  for (const [id, node] of Object.entries(nodes)) for (const n of node.next) preds.set(n, [...(preds.get(n) ?? []), id])
  for (const [id, node] of Object.entries(nodes)) {
    if (node.type !== "rest") continue
    for (const pred of preds.get(id) ?? []) {
      const siblings = nodes[pred]!.next.filter((n) => n !== id)
      if (siblings.length === 0 || siblings.every((n) => nodes[n]!.type === "rest")) {
        fail(`整备点 ${id} 是无条件满血（${pred} 没有给出不回血的另一个选项）`)
      }
    }
  }
  const restsOn = (route: string[]) => route.filter((id) => nodes[id]!.type === "rest").length
  for (const route of routes) {
    if (restsOn(route) > spec.routeRests[1]) fail(`路线 ${route.at(-1)} 经过 ${restsOn(route)} 个整备点，上限 ${spec.routeRests[1]}`)
    if (route.length < spec.routeNodes[0] || route.length > spec.routeNodes[1]) fail(`路线 ${route.at(-1)} 有 ${route.length} 个节点，应在 ${spec.routeNodes.join("~")}`)
    const fights = route.filter((id) => isFight(nodes[id])).length
    if (fights < spec.routeFights[0] || fights > spec.routeFights[1]) fail(`路线 ${route.at(-1)} 有 ${fights} 场战斗，应在 ${spec.routeFights.join("~")}`)
  }
  if (spec.routeRests[0] > 0) {
    for (const terminal of terminals) {
      const withRest = routes.some((route) => route.at(-1) === terminal && restsOn(route) >= spec.routeRests[0])
      if (!withRest) fail(`终点 ${terminal} 没有任何一条带整备点的路线`)
    }
  }

  // 5. 同层从左到右：难度严格递增，奖励严格递增
  spec.acts.forEach((act) => {
    if (act.lanes.length < 2) return
    const facts = act.lanes.map((l) => laneFights(ctx, l).map((id) => ({ id, ...fightFacts(ctx, (nodes[id] as { encounter: string }).encounter)!, score: nodeScore(ctx, id) })))
    const counts = new Set(facts.map((f) => f.length))
    if (!act.allowDiffFights && counts.size > 1) fail(`${act.name} 各轨战斗数不一致`)
    const scores = act.lanes.map((l) => laneScore(ctx, l))
    for (let i = 0; i + 1 < act.lanes.length; i++) {
      for (let k = 0; k < Math.min(facts[i]!.length, facts[i + 1]!.length); k++) {
        const a = facts[i]![k]!
        const b = facts[i + 1]![k]!
        if (!(b.hp > a.hp)) fail(`${act.name} 第 ${k + 1} 场：${a.id}(${a.hp}) → ${b.id}(${b.hp}) HP 没有严格递增`)
        if (!(b.atk > a.atk)) fail(`${act.name} 第 ${k + 1} 场：${a.id}(${a.atk}) → ${b.id}(${b.atk}) 攻击没有严格递增`)
        if (!(b.score > a.score)) fail(`${act.name} 第 ${k + 1} 场：${a.id}(${Math.round(a.score)}) → ${b.id}(${Math.round(b.score)}) 战斗奖励没有严格递增`)
      }
      if (!(scores[i + 1]! > scores[i]!)) fail(`${act.name} 第 ${i + 1} → ${i + 2} 轨奖励总分没有严格递增（${Math.round(scores[i]!)} → ${Math.round(scores[i + 1]!)}）`)
    }
  })

  // 6. 车道预览：星级严格递增
  spec.previewActs.forEach((actIndex) => {
    const act = spec.acts[actIndex]
    if (!act) return
    let prev = 0
    act.lanes.forEach((l, i) => {
      const meta = nodes[l.entry]!.lane
      if (!meta) {
        fail(`${act.name} 第 ${i + 1} 轨入口 ${l.entry} 缺少 lane 预览（星级/风险）`)
        return
      }
      if (meta.stars <= prev) fail(`${act.name} 第 ${i + 1} 轨星级 ${meta.stars} 没有比左边的 ${prev} 更高`)
      prev = meta.stars
    })
  })

  return problems
}
