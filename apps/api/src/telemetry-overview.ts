import { and, count, desc, gte, isNull, sql } from "drizzle-orm"

import { ONLINE_WINDOW_MS } from "@choke/shared/plantation"

import { chatHub } from "./chat/hub"
import { db } from "./db/client"
import { onlineSnapshots, users } from "./db/schema"
import { PACKS } from "./gacha/packs"
import { RARITY_ORDER } from "./gacha/pools"
import { loadGameplay } from "./gameplay-stats"
import { SOURCE_LABELS } from "./ledger"
import { MIRROR_RATE } from "./mirror"

export const OVERVIEW_RANGES = ["24h", "7d", "30d"] as const
export type OverviewRange = (typeof OVERVIEW_RANGES)[number]

const HOUR = 3_600_000
const DAY = 24 * HOUR
const RANGE_MS: Record<OverviewRange, number> = { "24h": DAY, "7d": 7 * DAY, "30d": 30 * DAY }

/** 图表按北京时间分桶（UTC+8，没有夏令时） */
const BUCKET_OFFSET_MS = 8 * HOUR
const ECONOMY_KINDS = ["coins", "essence", "expPool", "pack", "item"] as const
type EconomyKind = (typeof ECONOMY_KINDS)[number]

/** db.execute 在 postgres-js 里直接返回行数组，在 PGlite 里是 { rows } */
const rowsOf = <T>(result: unknown): T[] =>
  (Array.isArray(result) ? result : ((result as { rows?: T[] }).rows ?? [])) as T[]

const num = (value: unknown): number => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}
const ratio = (part: number, whole: number) => (whole > 0 ? part / whole : 0)
const at = (date: Date) => sql`${date.toISOString()}::timestamptz`

/** 实测占比相对理论值的偏差，用二项分布的标准差折算（样本太小或理论值是 0 / 1 时没有意义，返回 null） */
function zScore(actual: number, theory: number | null, samples: number): number | null {
  if (theory === null || samples <= 0 || theory <= 0 || theory >= 1) return null
  return (actual - theory) / Math.sqrt((theory * (1 - theory)) / samples)
}

// ───────────── 在线与用户 ─────────────

export interface OnlinePoint {
  /** 毫秒时间戳 */
  t: number
  online: number
  ws: number
}

async function loadOnline(now: number, start: Date, range: OverviewRange) {
  const cutoff = new Date(now - ONLINE_WINDOW_MS)
  const live = and(isNull(users.sealedAt), gte(users.lastSeenAt, cutoff))
  const hourly = range === "30d"

  const seriesQuery = hourly
    ? db.execute(sql`
        select (extract(epoch from date_trunc('hour', sampled_at)) * 1000)::float8 as t,
               max(online_count)::int as online,
               max(ws_count)::int as ws
        from online_snapshots
        where sampled_at >= ${at(start)}
        group by 1
        order by 1
      `)
    : db
        .select({ t: onlineSnapshots.sampledAt, online: onlineSnapshots.onlineCount, ws: onlineSnapshots.wsCount })
        .from(onlineSnapshots)
        .where(gte(onlineSnapshots.sampledAt, start))
        .orderBy(onlineSnapshots.sampledAt)

  const [seriesRaw, [peak], [total], [fresh], [active24h], [active7d], [online], logins] = await Promise.all([
    seriesQuery,
    db
      .select({ online: onlineSnapshots.onlineCount, ws: onlineSnapshots.wsCount, at: onlineSnapshots.sampledAt })
      .from(onlineSnapshots)
      .orderBy(desc(onlineSnapshots.onlineCount), desc(onlineSnapshots.sampledAt))
      .limit(1),
    db.select({ n: count() }).from(users).where(isNull(users.sealedAt)),
    db.select({ n: count() }).from(users).where(and(isNull(users.sealedAt), gte(users.createdAt, start))),
    db
      .select({ n: count() })
      .from(users)
      .where(and(isNull(users.sealedAt), gte(users.lastSeenAt, new Date(now - DAY)))),
    db
      .select({ n: count() })
      .from(users)
      .where(and(isNull(users.sealedAt), gte(users.lastSeenAt, new Date(now - 7 * DAY)))),
    db.select({ n: count() }).from(users).where(live),
    db.execute(sql`
      select case
               when osu_id is not null then 'osu'
               when email is not null then 'email'
               else 'guest'
             end as method,
             count(*)::int as n
      from users
      where sealed_at is null
      group by 1
    `),
  ])

  const series: OnlinePoint[] = hourly
    ? rowsOf<{ t: unknown; online: unknown; ws: unknown }>(seriesRaw).map((row) => ({
        t: num(row.t),
        online: num(row.online),
        ws: num(row.ws),
      }))
    : (seriesRaw as { t: Date; online: number; ws: number }[]).map((row) => ({
        t: row.t.getTime(),
        online: row.online,
        ws: row.ws,
      }))

  const loginMix = { osu: 0, email: 0, guest: 0 }
  for (const row of rowsOf<{ method: string; n: unknown }>(logins)) {
    if (row.method === "osu" || row.method === "email" || row.method === "guest") loginMix[row.method] = num(row.n)
  }

  return {
    now: { online: online?.n ?? 0, ws: chatHub.connectedUsers(), windowMs: ONLINE_WINDOW_MS },
    resolution: hourly ? ("1h" as const) : ("5m" as const),
    series,
    windowPeak: series.reduce((best, point) => Math.max(best, point.online), 0),
    allTimePeak: peak ? { online: peak.online, ws: peak.ws, at: peak.at.toISOString() } : null,
    users: {
      total: total?.n ?? 0,
      newInRange: fresh?.n ?? 0,
      active24h: active24h?.n ?? 0,
      active7d: active7d?.n ?? 0,
      loginMix,
    },
  }
}

// ───────────── 抽卡与爆率 ─────────────

interface RarityStat {
  rarity: string
  actual: number
  actualRate: number
  theoryRate: number | null
  /** 实测 - 理论（占比差，不是百分点的百分比） */
  deviation: number | null
  z: number | null
}

interface PoolStat {
  pool: string
  name: string
  openings: number
  /** 样本量：这些包一共出了多少张公共卡池的卡 */
  sampleCards: number
  /** 新手包兜底改出来的张数（它们会抬高对应稀有度的实测值） */
  guaranteed: number
  rarities: RarityStat[]
  mirror: { actual: number; actualRate: number; theoryRate: number | null; deviation: number | null; z: number | null }
}

const theoryOf = (pool: string): { rates: Record<string, number>; mirror: number } | null => {
  const config = (PACKS as Record<string, { weights: Record<string, number> } | undefined>)[pool]
  if (!config) return null
  const total = Object.values(config.weights).reduce((sum, weight) => sum + weight, 0)
  const rates: Record<string, number> = {}
  for (const rarity of RARITY_ORDER) rates[rarity] = total > 0 ? (config.weights[rarity] ?? 0) / total : 0
  return { rates, mirror: pool === "bulk" ? 0 : MIRROR_RATE }
}

const poolName = (pool: string) => (PACKS as Record<string, { name: string } | undefined>)[pool]?.name ?? pool

async function loadGacha(start: Date) {
  /**
   * pack_openings.results 是一个 JSON 数组，每个元素是一张公共卡池的卡：{ cardId, rarity, foil, guaranteed?, ... }。
   * 镜像卡是额外送的，不在 results 里，只能从流水里数（source = pack-open、卡 id 以 mirror- 开头）。
   */
  const [openingRows, cardRows, mirrorRows] = await Promise.all([
    db.execute(sql`
      select pool, count(*)::int as openings
      from pack_openings
      where created_at >= ${at(start)}
      group by pool
    `),
    db.execute(sql`
      select p.pool as pool,
             e.card ->> 'rarity' as rarity,
             count(*)::int as n,
             (count(*) filter (where e.card ->> 'guaranteed' = 'true'))::int as guaranteed
      from pack_openings p
      cross join lateral jsonb_array_elements(p.results) as e(card)
      where p.created_at >= ${at(start)}
      group by 1, 2
    `),
    db.execute(sql`
      select source_ref as pool, count(*)::int as n
      from ledger_entries
      where created_at >= ${at(start)}
        and kind = 'card'
        and source = 'pack-open'
        and delta > 0
        and ref like 'mirror-%'
      group by source_ref
    `),
  ])

  const openings = new Map<string, number>()
  for (const row of rowsOf<{ pool: string; openings: unknown }>(openingRows)) openings.set(row.pool, num(row.openings))
  const rarityCounts = new Map<string, Map<string, number>>()
  const guaranteed = new Map<string, number>()
  for (const row of rowsOf<{ pool: string; rarity: string | null; n: unknown; guaranteed: unknown }>(cardRows)) {
    const counts = rarityCounts.get(row.pool) ?? new Map<string, number>()
    counts.set(row.rarity ?? "?", num(row.n))
    rarityCounts.set(row.pool, counts)
    guaranteed.set(row.pool, (guaranteed.get(row.pool) ?? 0) + num(row.guaranteed))
  }
  const mirrors = new Map<string, number>()
  for (const row of rowsOf<{ pool: string | null; n: unknown }>(mirrorRows)) mirrors.set(row.pool ?? "", num(row.n))

  const known = Object.keys(PACKS)
  const extra = [...openings.keys()].filter((pool) => !known.includes(pool)).sort()
  const poolIds = [...known, ...extra]

  const build = (
    pool: string,
    name: string,
    openCount: number,
    counts: Map<string, number>,
    guaranteedCount: number,
    mirrorCount: number,
    theory: { rates: Record<string, number> | null; mirror: number | null },
  ): PoolStat => {
    let cards = 0
    for (const value of counts.values()) cards += value
    const rarities = RARITY_ORDER.map((rarity): RarityStat => {
      const actual = counts.get(rarity) ?? 0
      const actualRate = ratio(actual, cards)
      const theoryRate = theory.rates ? (theory.rates[rarity] ?? 0) : null
      return {
        rarity,
        actual,
        actualRate,
        theoryRate,
        deviation: theoryRate === null || cards === 0 ? null : actualRate - theoryRate,
        z: zScore(actualRate, theoryRate, cards),
      }
    })
    const mirrorRate = ratio(mirrorCount, openCount)
    return {
      pool,
      name,
      openings: openCount,
      sampleCards: cards,
      guaranteed: guaranteedCount,
      rarities,
      mirror: {
        actual: mirrorCount,
        actualRate: mirrorRate,
        theoryRate: theory.mirror,
        deviation: theory.mirror === null || openCount === 0 ? null : mirrorRate - theory.mirror,
        z: zScore(mirrorRate, theory.mirror, openCount),
      },
    }
  }

  const pools = poolIds.map((pool) => {
    const theory = theoryOf(pool)
    return build(
      pool,
      poolName(pool),
      openings.get(pool) ?? 0,
      rarityCounts.get(pool) ?? new Map(),
      guaranteed.get(pool) ?? 0,
      mirrors.get(pool) ?? 0,
      { rates: theory?.rates ?? null, mirror: theory?.mirror ?? null },
    )
  })

  // 「全部」的理论值按各卡包实际开出的张数 / 包数加权，这样才和实测放在一起有意义
  const allCounts = new Map<string, number>()
  const expected: Record<string, number> = {}
  let allOpenings = 0
  let allCards = 0
  let allGuaranteed = 0
  let allMirrors = 0
  let expectedMirrors = 0
  let theoryComplete = true
  for (const stat of pools) {
    allOpenings += stat.openings
    allCards += stat.sampleCards
    allGuaranteed += stat.guaranteed
    allMirrors += stat.mirror.actual
    const theory = theoryOf(stat.pool)
    if (!theory) {
      if (stat.openings > 0) theoryComplete = false
      continue
    }
    expectedMirrors += stat.openings * theory.mirror
    for (const rarity of stat.rarities) {
      allCounts.set(rarity.rarity, (allCounts.get(rarity.rarity) ?? 0) + rarity.actual)
      expected[rarity.rarity] = (expected[rarity.rarity] ?? 0) + stat.sampleCards * (theory.rates[rarity.rarity] ?? 0)
    }
  }
  const allRates =
    theoryComplete && allCards > 0
      ? Object.fromEntries(RARITY_ORDER.map((rarity) => [rarity, (expected[rarity] ?? 0) / allCards]))
      : null
  const all = build("all", "全部卡包", allOpenings, allCounts, allGuaranteed, allMirrors, {
    rates: allRates,
    mirror: theoryComplete && allOpenings > 0 ? expectedMirrors / allOpenings : null,
  })

  return { rarityOrder: [...RARITY_ORDER], pools: [all, ...pools] }
}

// ───────────── 经济 ─────────────

const bucketExpr = (column: string, unit: "hour" | "day") =>
  sql`to_char(date_trunc(${unit}::text, ((${sql.raw(column)} at time zone 'UTC') + interval '8 hours')), ${
    unit === "hour" ? 'YYYY-MM-DD"T"HH24:00' : "YYYY-MM-DD"
  }::text)`

/** 窗口覆盖到的每一个桶（北京时间），没有流水的桶补零，曲线不会断 */
export function bucketKeys(start: number, end: number, unit: "hour" | "day"): string[] {
  const step = unit === "hour" ? HOUR : DAY
  const floor = (time: number) => Math.floor((time + BUCKET_OFFSET_MS) / step) * step
  const keys: string[] = []
  for (let cursor = floor(start); cursor <= floor(end); cursor += step) {
    const iso = new Date(cursor).toISOString()
    keys.push(unit === "hour" ? iso.slice(0, 13) + ":00" : iso.slice(0, 10))
  }
  return keys
}

async function loadEconomy(now: number, start: Date, range: OverviewRange) {
  const unit = range === "24h" ? "hour" : "day"
  const kinds = sql.join(
    ECONOMY_KINDS.map((kind) => sql`${kind}`),
    sql`, `,
  )
  const [sourceRows, bucketRows, [stock], [packStock], [shardStock]] = await Promise.all([
    db.execute(sql`
      select kind, source,
             coalesce(sum(case when delta > 0 then delta else 0 end), 0)::float8 as inflow,
             coalesce(sum(case when delta < 0 then -delta else 0 end), 0)::float8 as outflow,
             count(*)::int as entries
      from ledger_entries
      where created_at >= ${at(start)} and kind in (${kinds})
      group by kind, source
    `),
    db.execute(sql`
      select kind, ${bucketExpr("created_at", unit)} as bucket,
             coalesce(sum(case when delta > 0 then delta else 0 end), 0)::float8 as inflow,
             coalesce(sum(case when delta < 0 then -delta else 0 end), 0)::float8 as outflow
      from ledger_entries
      where created_at >= ${at(start)} and kind in (${kinds})
      group by 1, 2
    `),
    db
      .select({
        users: count(),
        coins: sql<number>`coalesce(sum(${users.coins}), 0)::float8`,
        essence: sql<number>`coalesce(sum(${users.essence}), 0)::float8`,
        expPool: sql<number>`coalesce(sum(${users.expPool}), 0)::float8`,
      })
      .from(users)
      .where(isNull(users.sealedAt)),
    db.execute(sql`
      select coalesce(sum(p.count), 0)::float8 as n
      from user_packs p join users u on u.id = p.user_id
      where u.sealed_at is null
    `).then((result) => rowsOf<{ n: unknown }>(result).map((row) => ({ n: num(row.n) }))),
    db.execute(sql`
      select coalesce(sum(i.count), 0)::float8 as n
      from user_items i join users u on u.id = i.user_id
      where u.sealed_at is null
    `).then((result) => rowsOf<{ n: unknown }>(result).map((row) => ({ n: num(row.n) }))),
  ])

  const keys = bucketKeys(start.getTime(), now, unit)
  const perKind = Object.fromEntries(
    ECONOMY_KINDS.map((kind) => [
      kind,
      {
        inflow: 0,
        outflow: 0,
        net: 0,
        entries: 0,
        daily: keys.map((t) => ({ t, inflow: 0, outflow: 0 })),
        sources: [] as { source: string; label: string; inflow: number; outflow: number; net: number; entries: number }[],
      },
    ]),
  ) as Record<EconomyKind, {
    inflow: number
    outflow: number
    net: number
    entries: number
    daily: { t: string; inflow: number; outflow: number }[]
    sources: { source: string; label: string; inflow: number; outflow: number; net: number; entries: number }[]
  }>

  for (const row of rowsOf<{ kind: EconomyKind; source: string; inflow: unknown; outflow: unknown; entries: unknown }>(sourceRows)) {
    const bucket = perKind[row.kind]
    if (!bucket) continue
    const inflow = num(row.inflow)
    const outflow = num(row.outflow)
    bucket.inflow += inflow
    bucket.outflow += outflow
    bucket.entries += num(row.entries)
    bucket.sources.push({
      source: row.source,
      label: SOURCE_LABELS[row.source] ?? row.source,
      inflow,
      outflow,
      net: inflow - outflow,
      entries: num(row.entries),
    })
  }
  for (const row of rowsOf<{ kind: EconomyKind; bucket: string; inflow: unknown; outflow: unknown }>(bucketRows)) {
    const slot = perKind[row.kind]?.daily.find((each) => each.t === row.bucket)
    if (!slot) continue
    slot.inflow += num(row.inflow)
    slot.outflow += num(row.outflow)
  }
  for (const kind of ECONOMY_KINDS) {
    perKind[kind].net = perKind[kind].inflow - perKind[kind].outflow
    perKind[kind].sources.sort((a, b) => b.inflow + b.outflow - (a.inflow + a.outflow))
  }

  const accounts = stock?.users ?? 0
  const totals = {
    coins: num(stock?.coins),
    essence: num(stock?.essence),
    expPool: num(stock?.expPool),
    pack: num(packStock?.n),
    item: num(shardStock?.n),
  }
  return {
    bucket: unit,
    accounts,
    stock: totals,
    stockPerUser: Object.fromEntries(ECONOMY_KINDS.map((kind) => [kind, ratio(totals[kind], accounts)])) as Record<
      EconomyKind,
      number
    >,
    kinds: perKind,
  }
}

// ───────────── 匿名遥测 ─────────────

/**
 * 核心玩法漏斗：每一步都是「有多少个匿名会话做到了这一步」，并且要求做到前面所有步骤。
 * 页面和按钮名取自 Phase 1 实际埋点（flat 的路由路径、桌面面板 /home/<panel>、data-telemetry 键值）。
 * 第二步写成「进入页面或已经做了动作」：桌面开包是拖卡包，不一定打开过面板。
 */
const FUNNELS = [
  {
    id: "pack",
    label: "开包",
    stage: "卡包",
    pages: ["/packs", "/home/packs"],
    targets: ["pack.open", "pack.open_multi"],
  },
  {
    id: "grow",
    label: "养成",
    stage: "卡册",
    pages: ["/cards", "/cards/:id", "/cards/deck", "/cards/codex", "/home/album", "/home/deck", "/home/codex"],
    targets: [
      "card.level_up",
      "card.level_up5",
      "card.breakthrough",
      "card.skill_reroll",
      "card.resonance",
      "card.foil",
      "card.foil_reroll",
    ],
  },
  {
    id: "expedition",
    label: "远征",
    stage: "远征",
    pages: ["/expedition", "/home/battle"],
    targets: ["expedition.start"],
  },
] as const

const list = (values: readonly string[]) =>
  sql.join(
    values.map((value) => sql`${value}`),
    sql`, `,
  )

async function loadTelemetry(start: Date) {
  const funnelColumns = FUNNELS.flatMap((funnel) => [
    sql`bool_or(event_type in ('page_view', 'ui_click', 'funnel_step') and (
          (event_type = 'page_view' and page in (${list(funnel.pages)}))
          or (event_type = 'ui_click' and target in (${list(funnel.targets)}))
        )) as ${sql.raw(`${funnel.id}_reach`)}`,
    sql`bool_or(event_type = 'ui_click' and target in (${list(funnel.targets)})) as ${sql.raw(`${funnel.id}_act`)}`,
  ])
  const funnelCounts = FUNNELS.flatMap((funnel) => [
    sql`(count(*) filter (where ${sql.raw(`${funnel.id}_reach`)}))::int as ${sql.raw(`${funnel.id}_reach`)}`,
    sql`(count(*) filter (where ${sql.raw(`${funnel.id}_reach`)} and ${sql.raw(`${funnel.id}_act`)}))::int as ${sql.raw(`${funnel.id}_act`)}`,
  ])

  const [totalRows, modeRows, pageRows, clickRows, funnelRows] = await Promise.all([
    db.execute(sql`
      select count(*)::int as events, count(distinct anon_session_id)::int as sessions
      from telemetry_events
      where created_at >= ${at(start)}
    `),
    db.execute(sql`
      select ui_mode as mode, count(*)::int as events, count(distinct anon_session_id)::int as sessions
      from telemetry_events
      where created_at >= ${at(start)}
      group by ui_mode
    `),
    db.execute(sql`
      select page,
             (count(*) filter (where event_type = 'page_view'))::int as views,
             count(distinct anon_session_id)::int as sessions,
             (count(*) filter (where event_type = 'page_dwell'))::int as dwell_events,
             coalesce(avg(duration_ms) filter (where event_type = 'page_dwell'), 0)::float8 as avg_ms,
             coalesce(max(duration_ms) filter (where event_type = 'page_dwell'), 0)::int as max_ms,
             coalesce(sum(duration_ms) filter (where event_type = 'page_dwell'), 0)::float8 as total_ms
      from telemetry_events
      where created_at >= ${at(start)} and event_type in ('page_view', 'page_dwell')
      group by page
      order by views desc, sessions desc, page
      limit 30
    `),
    db.execute(sql`
      select target, count(*)::int as clicks, count(distinct anon_session_id)::int as sessions
      from telemetry_events
      where created_at >= ${at(start)} and event_type = 'ui_click' and target is not null
      group by target
      order by clicks desc, target
      limit 20
    `),
    db.execute(sql`
      select count(*)::int as sessions, ${sql.join(funnelCounts, sql`, `)}
      from (
        select anon_session_id, ${sql.join(funnelColumns, sql`, `)}
        from telemetry_events
        where created_at >= ${at(start)}
        group by anon_session_id
      ) per_session
    `),
  ])

  const [totals] = rowsOf<{ events: unknown; sessions: unknown }>(totalRows)
  const [funnelRow] = rowsOf<Record<string, unknown>>(funnelRows)
  const sessions = num(funnelRow?.sessions)

  return {
    totals: { events: num(totals?.events), sessions: num(totals?.sessions) },
    uiModes: rowsOf<{ mode: string; events: unknown; sessions: unknown }>(modeRows).map((row) => ({
      mode: row.mode,
      events: num(row.events),
      sessions: num(row.sessions),
    })),
    pages: rowsOf<{
      page: string
      views: unknown
      sessions: unknown
      dwell_events: unknown
      avg_ms: unknown
      max_ms: unknown
      total_ms: unknown
    }>(pageRows).map((row) => {
      const views = num(row.views)
      const totalMs = num(row.total_ms)
      return {
        page: row.page,
        views,
        sessions: num(row.sessions),
        dwellEvents: num(row.dwell_events),
        avgMs: Math.round(num(row.avg_ms)),
        maxMs: num(row.max_ms),
        totalMs,
        perViewMs: Math.round(ratio(totalMs, views)),
      }
    }),
    clicks: rowsOf<{ target: string; clicks: unknown; sessions: unknown }>(clickRows).map((row) => ({
      target: row.target,
      clicks: num(row.clicks),
      sessions: num(row.sessions),
    })),
    funnels: FUNNELS.map((funnel) => ({
      id: funnel.id,
      label: funnel.label,
      steps: [
        { label: "有访问的会话", sessions },
        { label: `进入${funnel.stage}`, sessions: num(funnelRow?.[`${funnel.id}_reach`]) },
        { label: funnel.label, sessions: num(funnelRow?.[`${funnel.id}_act`]) },
      ],
    })),
  }
}

// ───────────── 总览 ─────────────

export async function buildOverview(range: OverviewRange, now: number = Date.now()) {
  const start = new Date(now - RANGE_MS[range])
  const [online, gacha, economy, telemetry, gameplay] = await Promise.all([
    loadOnline(now, start, range),
    loadGacha(start),
    loadEconomy(now, start, range),
    loadTelemetry(start),
    loadGameplay(start),
  ])
  return {
    range,
    generatedAt: new Date(now).toISOString(),
    since: start.toISOString(),
    online,
    gacha,
    economy,
    telemetry,
    gameplay,
  }
}

export type TelemetryOverview = Awaited<ReturnType<typeof buildOverview>>
