// 主线地图蓝图模拟（只读，不碰数据库）：
// 1) 画出各幕的 ASCII 拓扑；2) 列出每个终点的路线、单趟节点/战斗数、难度和奖励阶梯；
// 3) 用固定标尺队伍打每个终点的稳健线和冒险线，给出通关率、回合数和剩血。
//
// 用法：
//   pnpm sim:map-blueprint                      序章（Lv.1 常规队 + normal 队）+ 第 1 章（mid 队 + strong 队）
//   pnpm sim:map-blueprint story-prologue --seeds=50
//   pnpm sim:map-blueprint story-ch1 --team=mid --seeds=20
//
// 参数：
//   --team=lv1|normal|mid|strong|e10   只跑一个标尺队伍。默认序章跑 lv1 + normal，第 1 章跑 mid + strong
//   --seeds=30              每条路线跑几个种子
//   --ap=N                  AP 上限（默认：lv1 用基础 AP，其他 10）
//
// 注意：这是机器人，不会看意图也不会主动留 AP，只适合看相对难度和趋势。
import { resolveEncounter } from "@choke/shared/battle/content"
import { BASE_AP_MAX } from "@choke/shared/expedition-points"
import {
  allRoutes,
  BLUEPRINTS,
  checkBlueprint,
  fightFacts,
  isFight,
  laneFights,
  laneScore,
  nodeScore,
  type BlueprintContext,
  type BlueprintSpec,
} from "@choke/shared/expedition/blueprint"
import type { MapDef } from "@choke/shared/expedition/content"
import { difficultyStatus, scaleEncounter } from "@choke/shared/expedition/difficulty"

import { BATTLE_CONTENT, WORLD_CONTENT } from "../src/content"
import { BENCH, DECKS, E10_BENCH, E10_DECK, LV1_BENCH, LV1_DECK, playBot } from "./lib/battle-bot"

const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const [key, value] = arg.replace(/^--/, "").split("=")
    return [key!, value ?? "true"]
  }),
)
const mapIds = process.argv.slice(2).filter((arg) => !arg.startsWith("--"))
const seeds = Number(args.seeds ?? 30)

function squad(team: string) {
  if (team === "lv1") return { field: LV1_DECK.slice(0, 4), bench: LV1_BENCH.slice(0, 4), apMax: Number(args.ap ?? BASE_AP_MAX), label: "Lv.1 常规队" }
  if (team === "e10") return { field: E10_DECK.slice(0, 4), bench: [...E10_BENCH, ...BENCH].slice(0, 4), apMax: Number(args.ap ?? 10), label: "E 卡 Lv.10 前期门槛队" }
  if (team === "mid") return { field: DECKS.mid!.slice(0, 4), bench: BENCH.slice(0, 4), apMax: Number(args.ap ?? 10), label: "mid 队（R~E 卡 Lv.40 级中期队）" }
  if (team === "strong") return { field: DECKS.strong!.slice(0, 4), bench: BENCH.slice(0, 4), apMax: Number(args.ap ?? 10), label: "strong 队（满养成顶配队）" }
  return { field: (DECKS.normal ?? DECKS.mid!).slice(0, 4), bench: BENCH.slice(0, 4), apMax: Number(args.ap ?? 10), label: "normal 队" }
}

const SECONDS = { perTurn: 18, battleOverhead: 30, storyLine: 4, storyChoice: 5, storyNode: 5, event: 15, eventOption: 3, branch: 12, plain: 6, mapStep: 5 } as const

function humanTurns(ctx: BlueprintContext, encounterId: string): number {
  const encounter = ctx.battle.encounters[encounterId]
  const star = encounter?.stars.find((s) => s.type === "turnsAtMost")
  const tier = encounter ? ctx.battle.enemies[encounter.enemy]?.tier : undefined
  return (star && star.type === "turnsAtMost" ? star.value : tier === "boss" ? 10 : 7) * 1.4
}

// 真人用时估算：口径和 sim-expedition 一致（战斗回合取「N 回合内」星级条件 ×1.4，不用机器人的回合数）
function nodeSeconds(ctx: BlueprintContext, id: string): number {
  const node = ctx.map.nodes[id]!
  if (node.type === "battle" || node.type === "boss") return Math.ceil(humanTurns(ctx, node.encounter)) * SECONDS.perTurn + SECONDS.battleOverhead + SECONDS.mapStep
  if (node.type === "story") {
    const story = WORLD_CONTENT.stories[node.story]
    const choices = story?.lines.filter((line) => "choice" in line).length ?? 0
    return (story?.lines.length ?? 0) * SECONDS.storyLine + choices * SECONDS.storyChoice + SECONDS.storyNode + SECONDS.mapStep
  }
  if (node.type === "event") return SECONDS.event + (ctx.events[node.event]?.options.length ?? 0) * SECONDS.eventOption + SECONDS.mapStep
  if (node.type === "branch") return SECONDS.branch + SECONDS.mapStep
  return SECONDS.plain + SECONDS.mapStep
}

const kilo = (n: number) => `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}k`
const LABEL: Record<string, string> = { story: "剧", battle: "战", boss: "王", event: "事", rest: "息", treasure: "箱", branch: "岔", empty: "空" }

function label(ctx: BlueprintContext, id: string): string {
  const node = ctx.map.nodes[id]!
  if (isFight(node)) {
    const facts = fightFacts(ctx, node.encounter)
    return `${LABEL[node.type]}:${node.encounter} ${facts ? `${kilo(facts.hp)}/${kilo(facts.atk)}` : "?"}`
  }
  if (node.type === "event") return `${LABEL.event}:${node.event}`
  if (node.type === "treasure") return `${LABEL.treasure}:${Math.round(nodeScore(ctx, id))}`
  return `${LABEL[node.type] ?? node.type}${node.type === "story" ? `:${node.story}` : ""}`
}

function printTopology(spec: BlueprintSpec, ctx: BlueprintContext) {
  console.log("拓扑（每幕一块；车道出口连到下一幕的 同序号 / 序号+1）")
  spec.acts.forEach((act, k) => {
    console.log(`\n┌ ${act.name}（${act.lanes.length} 轨）`)
    act.lanes.forEach((laneDef, i) => {
      const meta = ctx.map.nodes[laneDef.entry]!.lane
      const tag = meta ? ` ${"★".repeat(meta.stars)}${meta.risk}${meta.bonusPct !== undefined ? ` +${meta.bonusPct}%` : ""}` : ""
      // 沿第一条出边画链；车道出口有多个时用 | 表示二选一
      const chain: string[] = []
      const inLane = new Set(laneDef.nodes)
      let id: string | undefined = laneDef.entry
      while (id) {
        const node: { next: string[] } = ctx.map.nodes[id]!
        const inNext: string[] = node.next.filter((n: string) => inLane.has(n))
        if (inNext.length > 1) {
          chain.push(`[${label(ctx, id)}] ─┬ ${inNext.map((n) => `[${label(ctx, n)}]`).join(" | ")}`)
          id = undefined
        } else {
          chain.push(`[${label(ctx, id)}]`)
          id = inNext[0]
        }
      }
      const nextAct = spec.acts[k + 1]
      const exits = nextAct
        ? ` ──▶ 下一幕 ${[i + 1, ...(nextAct.lanes.length > act.lanes.length ? [i + 2] : [])].map((n) => `L${n}`).join(" / ")}`
        : " ■ 终点"
      console.log(`│ L${i + 1}${tag}  ${chain.join(" → ")}${exits}`)
    })
  })
  console.log("")
}

function playRoute(ctx: BlueprintContext, route: string[], policy: "steady" | "push", team: ReturnType<typeof squad>, seed: number): { won: boolean; turns: number; hpRatio: number; bossHp: number } {
  const map = ctx.map
  let threat = map.difficulty?.startThreat ?? 0
  let hpRatio = 1
  let turns = 0
  let bossHp = 1
  for (const id of route) {
    const node = map.nodes[id]!
    if (node.threat) threat = Math.max(0, threat + node.threat)
    if (node.type === "event") {
      const event = ctx.events[node.event]!
      const cost = (i: number) => {
        const option = event.options[i]!
        return (option.threat ?? 0) * 10 + (option.hpLossPct ?? 0) * 20 + (option.reward ? 0.1 : 0)
      }
      const order = event.options.map((_, i) => i).sort((a, b) => (policy === "steady" ? cost(a) - cost(b) : cost(b) - cost(a)))
      const option = event.options[order[0]!]!
      if (option.threat) threat = Math.max(0, threat + option.threat)
      if (option.hpLossPct) hpRatio = Math.max(0.05, hpRatio - option.hpLossPct)
    } else if (node.type === "rest") {
      hpRatio = 1
    } else if (isFight(node)) {
      const raw = resolveEncounter(BATTLE_CONTENT, node.encounter)!
      const encounter = scaleEncounter(raw, difficultyStatus(map, threat))
      const { state } = playBot(encounter, team.field, `bp-${map.name}-${policy}-${seed}-${id}`, team.bench, { apMax: team.apMax, hpRatio, policy: "smart" })
      turns += state.turn
      if (state.phase !== "won") return { won: false, turns, hpRatio: 0, bossHp: 0 }
      hpRatio = state.teamHp / Math.max(1, state.teamHpMax)
      if (node.type === "boss") bossHp = hpRatio
      continue
    }
  }
  return { won: true, turns, hpRatio, bossHp }
}

function report(mapId: string) {
  const spec = BLUEPRINTS[mapId]
  const map: MapDef | undefined = WORLD_CONTENT.maps[mapId]
  if (!spec || !map) {
    console.error(`没有蓝图或地图 ${mapId}。可用：${Object.keys(BLUEPRINTS).join(", ")}`)
    process.exit(1)
  }
  const ctx: BlueprintContext = { map, rewards: WORLD_CONTENT.rewards, events: WORLD_CONTENT.events, battle: BATTLE_CONTENT }

  console.log(`\n==================== ${mapId} · ${map.name} ====================`)
  printTopology(spec, ctx)
  const problems = checkBlueprint(spec, ctx)
  console.log(problems.length === 0 ? "蓝图校验：通过" : `蓝图校验：${problems.length} 项问题\n  - ${problems.join("\n  - ")}`)

  const routes = allRoutes(map)
  const nodeCounts = routes.map((route) => route.length)
  const fightCounts = routes.map((route) => route.filter((id) => isFight(map.nodes[id])).length)
  const range = (list: number[]) => (Math.min(...list) === Math.max(...list) ? `${list[0]}` : `${Math.min(...list)}~${Math.max(...list)}`)
  console.log(`单趟：${range(nodeCounts)} 个节点（含剧情），${range(fightCounts)} 场战斗；路线共 ${routes.length} 条，${new Set(routes.map((r) => r.at(-1))).size} 个终点`)

  // 难度/奖励阶梯：每幕车道里的战斗，从左到右
  console.log("\n同层难度与奖励阶梯（HP/攻击 · 奖励分）")
  spec.acts.forEach((act) => {
    if (act.lanes.length < 2) return
    const cells = act.lanes.map((laneDef, i) => {
      const fights = laneFights(ctx, laneDef).map((id) => {
        const facts = fightFacts(ctx, (map.nodes[id] as { encounter: string }).encounter)!
        return `${kilo(facts.hp)}/${kilo(facts.atk)}`
      })
      return `L${i + 1} ${fights.join(" + ") || "—"} · ${Math.round(laneScore(ctx, laneDef))}`
    })
    console.log(`  ${act.name.padEnd(12)} ${cells.join("  <  ")}`)
  })

  // 标尺队伍打每个终点：先是首通标尺，再是养成过的 normal 队
  const rests = (route: string[]) => route.filter((id) => map.nodes[id]!.type === "rest").length
  const terminals = [...new Set(routes.map((route) => route.at(-1)!))]
  const teamNames = args.team ? [args.team] : mapId === "story-prologue" ? ["lv1", "normal"] : ["mid", "strong"]
  for (const teamName of teamNames) {
    const team = squad(teamName)
    console.log(`\n标尺：${team.label}（上场 ${team.field.length} · 替补 ${team.bench.length} · AP ${team.apMax} · ${seeds} 个种子）`)
    const rows: Record<string, string | number>[] = []
    for (const terminal of terminals) {
      const options = routes.filter((route) => route.at(-1) === terminal)
      const steady = [...options].sort((a, b) => rests(b) - rests(a))[0]!
      const push = [...options].sort((a, b) => rests(a) - rests(b))[0]!
      const boss = steady.find((id) => map.nodes[id]!.type === "boss")!
      const facts = fightFacts(ctx, (map.nodes[boss] as { encounter: string }).encounter)!
      const finalLane = spec.acts.at(-1)!.lanes.find((l) => l.nodes.includes(terminal) || l.nodes.includes(boss))
      const star = finalLane ? map.nodes[finalLane.entry]!.lane : undefined
      for (const [policy, route] of [["steady", steady], ["push", push]] as const) {
        if (policy === "push" && rests(push) === rests(steady)) continue
        let wins = 0
        let turns = 0
        let bossHp = 0
        for (let seed = 0; seed < seeds; seed++) {
          const result = playRoute(ctx, route, policy, team, seed)
          if (result.won) {
            wins += 1
            turns += result.turns
            bossHp += result.bossHp
          }
        }
        const routeScore = route.reduce((sum, id) => sum + nodeScore(ctx, id), 0)
        const seconds = route.reduce((sum, id) => sum + nodeSeconds(ctx, id), 0)
        rows.push({
          终点: terminal,
          星级: star ? "★".repeat(star.stars) : "—",
          路线: rests(route) > 0 ? `走营地回血(${rests(route)})` : "不回血",
          Boss: `${facts.name} ${kilo(facts.hp)}/${kilo(facts.atk)}`,
          节点: route.length,
          战斗: route.filter((id) => isFight(map.nodes[id])).length,
          奖励分: Math.round(routeScore),
          通关率: `${Math.round((wins / seeds) * 100)}%`,
          平均回合: wins ? (turns / wins).toFixed(1) : "—",
          关底剩血: wins ? `${Math.round((bossHp / wins) * 100)}%` : "—",
          估算分钟: (seconds / 60).toFixed(1),
        })
      }
    }
    console.table(rows)
  }
}

for (const id of mapIds.length > 0 ? mapIds : ["story-prologue", "story-ch1"]) report(id)
