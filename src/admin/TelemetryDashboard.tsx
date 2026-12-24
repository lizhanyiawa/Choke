import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react"

import { TELEMETRY_RETENTION_OPTIONS } from "@choke/shared/telemetry"

import {
  cleanupTelemetry,
  fetchTelemetryOverview,
  fetchTelemetrySettings,
  saveTelemetrySettings,
  type EconomyKind,
  type EconomyKindStat,
  type PoolStat,
  type TelemetryOverview,
  type TelemetryRange,
} from "./api"
import { GameplaySection } from "./GameplaySection"
import { LogSettingsPanel } from "./LogSettingsPanel"

const RANGES: { id: TelemetryRange; label: string }[] = [
  { id: "24h", label: "24小时" },
  { id: "7d", label: "7天" },
  { id: "30d", label: "30天" },
]

const KINDS: { id: EconomyKind; label: string }[] = [
  { id: "coins", label: "金币" },
  { id: "essence", label: "精华" },
  { id: "expPool", label: "经验" },
  { id: "pack", label: "卡包" },
  { id: "item", label: "碎片" },
]

const POOL_ORDER = ["all", "normal", "golden", "radiant", "sky", "prism", "starter", "bulk"]

const TARGET_LABELS: Record<string, string> = {
  "chat.toggle": "聊天开关",
  "pack.open": "开包",
  "pack.open_multi": "连开",
  "album.filter": "卡册筛选",
  "card.level_up": "升级",
  "card.level_up5": "连升五级",
  "card.breakthrough": "突破",
  "card.skill_reroll": "重抽技能",
  "card.foil": "镀闪",
  "card.foil_reroll": "重抽闪效",
  "card.resonance": "共鸣",
  "expedition.start": "出征",
}

const targetLabel = (target: string) =>
  target.startsWith("nav.") ? `导航 · ${target.slice(4)}` : (TARGET_LABELS[target] ?? target)

const TIME_ZONE = "Asia/Shanghai"
const dateFmt = new Intl.DateTimeFormat("zh-CN", { timeZone: TIME_ZONE, month: "2-digit", day: "2-digit" })
const clockFmt = new Intl.DateTimeFormat("zh-CN", {
  timeZone: TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
})
const fullFmt = new Intl.DateTimeFormat("zh-CN", {
  timeZone: TIME_ZONE,
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
})

const int = (value: number) => Math.round(value).toLocaleString("zh-CN")
const signed = (value: number) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${int(Math.abs(value))}`
const compact = (value: number) =>
  value >= 10_000 ? new Intl.NumberFormat("zh-CN", { notation: "compact", maximumFractionDigits: 1 }).format(value) : int(value)
const pct = (value: number) => `${(value * 100).toFixed(value > 0 && value < 0.01 ? 2 : 1)}%`
const points = (value: number) => `${value >= 0 ? "+" : "−"}${(Math.abs(value) * 100).toFixed(2)}pp`
const duration = (ms: number) => {
  if (ms < 1000) return `${ms}ms`
  const seconds = ms / 1000
  if (seconds < 60) return `${seconds.toFixed(1)}秒`
  return `${Math.floor(seconds / 60)}分${Math.round(seconds % 60)}秒`
}

function niceMax(value: number): number {
  const target = Math.max(value, 1)
  const magnitude = 10 ** Math.floor(Math.log10(target))
  const n = target / magnitude
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * magnitude
}

// ───────────── 图表通用：宽度自适应 + 悬停提示 ─────────────

interface Tip {
  x: number
  y: number
  lines: string[]
  /** 容器实际宽度，用来判断提示框该朝左还是朝右展开 */
  w?: number
}

function useChart() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [tip, setTip] = useState<Tip | null>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const show = useCallback((x: number, y: number, lines: string[]) => setTip({ x, y, lines }), [])
  const hide = useCallback(() => setTip(null), [])
  return { ref, width, tip, show, hide }
}

/** 页面上任意元素的悬停提示（横向条形图、表格行用） */
function useHoverTip() {
  const ref = useRef<HTMLDivElement>(null)
  const [tip, setTip] = useState<Tip | null>(null)
  const show = useCallback((event: ReactPointerEvent, lines: string[]) => {
    const box = ref.current?.getBoundingClientRect()
    if (box) setTip({ x: event.clientX - box.left, y: event.clientY - box.top, lines, w: box.width })
  }, [])
  const hide = useCallback(() => setTip(null), [])
  const bind = useCallback(
    (lines: string[]) => {
      const handler = (event: ReactPointerEvent) => show(event, lines)
      return { onPointerMove: handler, onPointerDown: handler }
    },
    [show],
  )
  return { ref, tip, show, hide, bind }
}

function TipBubble({ tip, width }: { tip: Tip | null; width: number }) {
  if (!tip) return null
  return (
    <div className="tm-tip" role="tooltip" data-flip={tip.x > (tip.w ?? width) * 0.6} style={{ left: tip.x, top: tip.y }}>
      {tip.lines.map((line, index) => (
        <span key={index}>{line}</span>
      ))}
    </div>
  )
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="tm-empty">{children}</p>
}

function Pane({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="tm-pane">
      <div className="tm-pane__head">
        <span className="bk-label">{title}</span>
        {hint && <span className="bk-note">{hint}</span>}
      </div>
      {children}
    </div>
  )
}

function Kpi({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "good" | "bad" }) {
  return (
    <div className="tm-kpi" data-tone={tone}>
      <span className="bk-label">{label}</span>
      <strong>{value}</strong>
      {sub && <span className="bk-note">{sub}</span>}
    </div>
  )
}

// ───────────── ① 在线与用户活跃 ─────────────

function OnlineChart({ data }: { data: TelemetryOverview }) {
  const { ref, width, tip, show, hide } = useChart()
  const [hover, setHover] = useState<number | null>(null)
  const { series } = data.online
  const W = Math.max(width, 260)
  const H = Math.round(Math.min(300, Math.max(210, W * 0.24)))
  const pad = { l: 38, r: 14, t: 18, b: 26 }

  if (series.length === 0) {
    return (
      <div className="tm-chart" ref={ref}>
        <Empty>这个时间窗里还没有在线采样（后端每 5 分钟记一次，刚部署时需要等一会儿）。</Empty>
      </div>
    )
  }

  const t0 = Date.parse(data.since)
  const t1 = Date.parse(data.generatedAt)
  const yMax = niceMax(Math.max(...series.map((point) => Math.max(point.online, point.ws))))
  const x = (time: number) => pad.l + ((time - t0) / Math.max(t1 - t0, 1)) * (W - pad.l - pad.r)
  const y = (value: number) => pad.t + (1 - value / yMax) * (H - pad.t - pad.b)
  const line = (pick: (point: (typeof series)[number]) => number) =>
    series.map((point, index) => `${index ? "L" : "M"}${x(point.t).toFixed(1)} ${y(pick(point)).toFixed(1)}`).join("")
  const onlinePath = line((point) => point.online)
  const base = y(0)
  const area = `${onlinePath}L${x(series[series.length - 1].t).toFixed(1)} ${base}L${x(series[0].t).toFixed(1)} ${base}Z`

  const peakIndex = series.reduce((best, point, index) => (point.online > series[best].online ? index : best), 0)
  const peak = series[peakIndex]
  const ticks = Array.from({ length: 5 }, (_, index) => t0 + ((t1 - t0) * index) / 4)
  const tickLabel = (time: number) =>
    data.range === "24h" ? clockFmt.format(time) : dateFmt.format(time).replace("/", "-")

  const move = (event: ReactPointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const px = event.clientX - box.left
    let best = 0
    let bestGap = Infinity
    series.forEach((point, index) => {
      const gap = Math.abs(x(point.t) - px)
      if (gap < bestGap) {
        best = index
        bestGap = gap
      }
    })
    const point = series[best]
    setHover(best)
    show(x(point.t), y(point.online), [fullFmt.format(point.t), `在线 ${int(point.online)} 人`, `WS 连接 ${int(point.ws)}`])
  }
  const leave = () => {
    setHover(null)
    hide()
  }
  const hovered = hover === null ? null : series[hover]

  return (
    <div className="tm-chart" ref={ref}>
      <svg
        width={W}
        height={H}
        role="img"
        aria-label={`在线人数曲线，窗口内峰值 ${peak.online}`}
        onPointerMove={move}
        onPointerDown={move}
        onPointerLeave={leave}
      >
        {[0, 0.5, 1].map((fraction) => (
          <g key={fraction}>
            <line x1={pad.l} x2={W - pad.r} y1={y(yMax * fraction)} y2={y(yMax * fraction)} className="tm-grid" />
            <text x={pad.l - 6} y={y(yMax * fraction) + 3} textAnchor="end" className="tm-axis">
              {Math.round(yMax * fraction)}
            </text>
          </g>
        ))}
        {ticks.map((time, index) => (
          <text
            key={time}
            x={x(time)}
            y={H - 8}
            textAnchor={index === 0 ? "start" : index === ticks.length - 1 ? "end" : "middle"}
            className="tm-axis"
          >
            {tickLabel(time)}
          </text>
        ))}
        <path d={area} className="tm-area" />
        <path d={line((point) => point.ws)} className="tm-line tm-line--ws" />
        <path d={onlinePath} className="tm-line tm-line--main" />
        <circle cx={x(peak.t)} cy={y(peak.online)} r={4} className="tm-dot" />
        <text
          x={x(peak.t)}
          y={y(peak.online) - 9}
          textAnchor={x(peak.t) > W - 70 ? "end" : "middle"}
          className="tm-peak"
        >
          峰值 {peak.online}
        </text>
        {hovered && (
          <g>
            <line x1={x(hovered.t)} x2={x(hovered.t)} y1={pad.t} y2={base} className="tm-cross" />
            <circle cx={x(hovered.t)} cy={y(hovered.online)} r={4} className="tm-dot tm-dot--hover" />
          </g>
        )}
      </svg>
      <TipBubble tip={tip} width={W} />
    </div>
  )
}

function OnlineSection({ data }: { data: TelemetryOverview }) {
  const { online } = data
  const mix = online.users.loginMix
  const mixTotal = mix.osu + mix.email + mix.guest
  const share = (value: number) => (mixTotal > 0 ? value / mixTotal : 0)
  const { ref, tip, hide, bind } = useHoverTip()
  const segments = [
    { id: "osu", label: "osu!", value: mix.osu },
    { id: "email", label: "邮箱", value: mix.email },
    { id: "guest", label: "游客", value: mix.guest },
  ]

  return (
    <section className="admin-card">
      <h2>在线与用户活跃</h2>
      <div className="tm-kpis">
        <Kpi label="实时在线" value={int(online.now.online)} sub={`${online.now.windowMs / 60000} 分钟内活跃`} />
        <Kpi label="WS 连接" value={int(online.now.ws)} sub="聊天长连接的用户数" />
        <Kpi
          label="历史峰值"
          value={online.allTimePeak ? int(online.allTimePeak.online) : "—"}
          sub={online.allTimePeak ? fullFmt.format(Date.parse(online.allTimePeak.at)) : "暂无采样"}
        />
        <Kpi label="窗口峰值" value={int(online.windowPeak)} />
        <Kpi label="总用户" value={int(online.users.total)} sub="不含封存账号" />
        <Kpi label="窗口内新增" value={int(online.users.newInRange)} tone={online.users.newInRange > 0 ? "good" : undefined} />
        <Kpi label="24h 活跃" value={int(online.users.active24h)} />
        <Kpi label="7d 活跃" value={int(online.users.active7d)} />
      </div>
      <div className="admin-grid tm-split">
        <Pane title="在线人数" hint={online.resolution === "1h" ? "按小时取峰值" : "每 5 分钟一个点"}>
          <OnlineChart data={data} />
          <p className="bk-note tm-legend">
            <i className="tm-swatch tm-swatch--main" />
            在线
            <i className="tm-swatch tm-swatch--ws" />
            WS 连接
          </p>
        </Pane>
        <Pane title="登录方式" hint={`共 ${int(mixTotal)} 个账号`}>
          {mixTotal === 0 ? (
            <Empty>还没有账号。</Empty>
          ) : (
            <div className="tm-hover" ref={ref}>
              <div className="tm-stack-bar" onPointerLeave={hide}>
                {segments.map((segment) => (
                  <span
                    key={segment.id}
                    className="tm-stack-bar__seg"
                    data-seg={segment.id}
                    style={{ flexGrow: segment.value }}
                    {...bind([segment.label, `${int(segment.value)} 个账号`, `占 ${pct(share(segment.value))}`])}
                  />
                ))}
              </div>
              <ul className="tm-legend-list">
                {segments.map((segment) => (
                  <li key={segment.id}>
                    <i className="tm-swatch" data-seg={segment.id} />
                    <span>{segment.label}</span>
                    <strong>{int(segment.value)}</strong>
                    <span className="bk-note">{pct(share(segment.value))}</span>
                  </li>
                ))}
              </ul>
              <TipBubble tip={tip} width={320} />
            </div>
          )}
        </Pane>
      </div>
    </section>
  )
}

// ───────────── ② 抽卡与爆率 ─────────────

function verdict(z: number | null, sample: number, theory: number | null) {
  if (sample === 0) return { text: "暂无样本", tone: "dim" }
  if (z === null || theory === null) return { text: "无理论值", tone: "dim" }
  const thin = theory * sample < 5
  const abs = Math.abs(z)
  const base = abs < 2 ? "正常" : abs < 3 ? "偏离偏大" : "疑似异常"
  const tone = thin ? "dim" : abs < 2 ? "good" : abs < 3 ? "warn" : "bad"
  return { text: thin ? `${base}（样本少）` : base, tone }
}

function Spotlight({
  title,
  theory,
  actual,
  deviation,
  count,
  sample,
  unit,
  z,
}: {
  title: string
  theory: number | null
  actual: number
  deviation: number | null
  count: number
  sample: number
  unit: string
  z: number | null
}) {
  const result = verdict(z, sample, theory)
  return (
    <div className="tm-spot" data-tone={result.tone}>
      <div className="tm-spot__head">
        <strong>{title}</strong>
        <span className="tm-flag" data-tone={result.tone}>
          {result.text}
        </span>
      </div>
      <dl>
        <div>
          <dt>理论</dt>
          <dd>{theory === null ? "—" : pct(theory)}</dd>
        </div>
        <div>
          <dt>实测</dt>
          <dd>{sample === 0 ? "—" : pct(actual)}</dd>
        </div>
        <div>
          <dt>偏差</dt>
          <dd>{deviation === null ? "—" : points(deviation)}</dd>
        </div>
        <div>
          <dt>样本</dt>
          <dd>
            {int(count)} / {int(sample)} {unit}
          </dd>
        </div>
      </dl>
    </div>
  )
}

function GachaSection({ data }: { data: TelemetryOverview }) {
  const [poolId, setPoolId] = useState("all")
  const { ref, tip, hide, bind } = useHoverTip()
  const pools = [...data.gacha.pools].sort((a, b) => {
    const rank = (id: string) => (POOL_ORDER.includes(id) ? POOL_ORDER.indexOf(id) : POOL_ORDER.length)
    return rank(a.pool) - rank(b.pool)
  })
  const pool: PoolStat = pools.find((item) => item.pool === poolId) ?? pools[0]
  const prismatic = pool.rarities.find((item) => item.rarity === "Prismatic")

  const rows = [
    ...pool.rarities.map((item) => ({
      id: item.rarity,
      theory: item.theoryRate,
      actual: item.actualRate,
      deviation: item.deviation,
      z: item.z,
      count: item.actual,
      sample: pool.sampleCards,
      unit: "张",
    })),
    {
      id: "Mirror",
      theory: pool.mirror.theoryRate,
      actual: pool.mirror.actualRate,
      deviation: pool.mirror.deviation,
      z: pool.mirror.z,
      count: pool.mirror.actual,
      sample: pool.openings,
      unit: "包",
    },
  ]

  return (
    <section className="admin-card">
      <h2>抽卡与爆率校验</h2>
      <div className="tm-chips" role="group" aria-label="卡池">
        {pools.map((item) => (
          <button
            key={item.pool}
            type="button"
            className="bk-chip"
            aria-pressed={pool.pool === item.pool}
            onClick={() => setPoolId(item.pool)}
            title={item.name}
          >
            {item.pool === "all" ? "全部" : item.pool}
          </button>
        ))}
      </div>
      {pool.openings === 0 ? (
        <Empty>
          {pool.pool === "all" ? "这个时间窗里还没有人开包。" : `这个时间窗里没有人开「${pool.name}」。`}
        </Empty>
      ) : (
        <>
          <p className="bk-note tm-sample">
            开包 {int(pool.openings)} 次 · 公共卡池出卡 {int(pool.sampleCards)} 张（实测占比的样本量）
            {pool.guaranteed > 0 && ` · 含 ${int(pool.guaranteed)} 张新手包兜底改出的卡，会抬高对应稀有度的实测值`}
          </p>
          <div className="tm-gacha">
          <div className="tm-spots">
            {prismatic && (
              <Spotlight
                title="Prismatic"
                theory={prismatic.theoryRate}
                actual={prismatic.actualRate}
                deviation={prismatic.deviation}
                z={prismatic.z}
                count={prismatic.actual}
                sample={pool.sampleCards}
                unit="张"
              />
            )}
            <Spotlight
              title="Mirror 镜像卡"
              theory={pool.mirror.theoryRate}
              actual={pool.mirror.actualRate}
              deviation={pool.mirror.deviation}
              z={pool.mirror.z}
              count={pool.mirror.actual}
              sample={pool.openings}
              unit="包"
            />
          </div>
          <div className="tm-hover" ref={ref} onPointerLeave={hide}>
            <div className="tm-table-wrap">
            <div className="tm-table" role="table" aria-label="实测与理论爆率对比">
              <div className="tm-table__row tm-table__row--head" role="row">
                <span>稀有度</span>
                <span>理论</span>
                <span>实测</span>
                <span>偏差</span>
                <span>出货</span>
                <span>对比（每行各自归一）</span>
              </div>
              {rows.map((row) => {
                const top = Math.max(row.theory ?? 0, row.actual, 1e-9)
                const result = verdict(row.z, row.sample, row.theory)
                return (
                  <div
                    key={row.id}
                    className="tm-table__row"
                    role="row"
                    data-key={row.id === "Prismatic" || row.id === "Mirror"}
                    {...bind([
                      row.id === "Mirror" ? "Mirror 镜像卡（每包额外一张）" : row.id,
                      `理论 ${row.theory === null ? "—" : pct(row.theory)} · 实测 ${row.sample === 0 ? "—" : pct(row.actual)}`,
                      `偏差 ${row.deviation === null ? "—" : points(row.deviation)}${row.z === null ? "" : ` · z=${row.z.toFixed(1)}`}`,
                      `出货 ${int(row.count)} / 样本 ${int(row.sample)} ${row.unit}`,
                      result.text,
                    ])}
                  >
                    <strong>{row.id}</strong>
                    <span>{row.theory === null ? "—" : pct(row.theory)}</span>
                    <span>{row.sample === 0 ? "—" : pct(row.actual)}</span>
                    <span data-tone={row.deviation === null ? undefined : result.tone}>
                      {row.deviation === null ? "—" : points(row.deviation)}
                    </span>
                    <span>{int(row.count)}</span>
                    <span className="tm-pair" aria-hidden="true">
                      <i className="tm-pair__bar tm-pair__bar--theory" style={{ width: `${((row.theory ?? 0) / top) * 100}%` }} />
                      <i className="tm-pair__bar tm-pair__bar--actual" style={{ width: `${(row.actual / top) * 100}%` }} />
                    </span>
                  </div>
                )
              })}
            </div>
            </div>
            <TipBubble tip={tip} width={640} />
          </div>
          </div>
          <p className="bk-note tm-legend">
            <i className="tm-swatch tm-swatch--theory" />
            理论
            <i className="tm-swatch tm-swatch--actual" />
            实测；z 是实测相对理论的标准差倍数，超过 3 才算疑似异常；期望出货不足 5 张时只供参考。
          </p>
        </>
      )}
    </section>
  )
}

// ───────────── ③ 经济 ─────────────

function DualBars({ data, kind }: { data: TelemetryOverview; kind: EconomyKindStat }) {
  const { ref, width, tip, show, hide } = useChart()
  const [hover, setHover] = useState<number | null>(null)
  const daily = kind.daily
  const W = Math.max(width, 260)
  const H = Math.round(Math.min(300, Math.max(210, W * 0.24)))
  const pad = { l: 44, r: 8, t: 14, b: 26 }

  if (kind.inflow === 0 && kind.outflow === 0) {
    return (
      <div className="tm-chart" ref={ref}>
        <Empty>这个时间窗里这类资源没有任何流水。</Empty>
      </div>
    )
  }

  const yMax = niceMax(Math.max(...daily.map((point) => Math.max(point.inflow, point.outflow))))
  const slot = (W - pad.l - pad.r) / daily.length
  const barWidth = Math.max(2, Math.min(14, slot * 0.36))
  const y = (value: number) => pad.t + (1 - value / yMax) * (H - pad.t - pad.b)
  const base = y(0)
  const every = Math.max(1, Math.ceil(daily.length / Math.max(1, Math.floor((W - pad.l - pad.r) / 56))))
  const label = (key: string) => (data.economy.bucket === "hour" ? key.slice(11) : key.slice(5))
  const tipLines = (point: EconomyKindStat["daily"][number]) => [
    point.t.replace("T", " "),
    `产出 +${int(point.inflow)}`,
    `消耗 −${int(point.outflow)}`,
    `净增减 ${signed(point.inflow - point.outflow)}`,
  ]

  return (
    <div className="tm-chart" ref={ref}>
      <svg width={W} height={H} role="img" aria-label="每日产出与消耗" onPointerLeave={() => { setHover(null); hide() }}>
        {[0, 0.5, 1].map((fraction) => (
          <g key={fraction}>
            <line x1={pad.l} x2={W - pad.r} y1={y(yMax * fraction)} y2={y(yMax * fraction)} className="tm-grid" />
            <text x={pad.l - 6} y={y(yMax * fraction) + 3} textAnchor="end" className="tm-axis">
              {compact(yMax * fraction)}
            </text>
          </g>
        ))}
        {daily.map((point, index) => {
          const center = pad.l + slot * (index + 0.5)
          return (
            <g key={point.t}>
              {hover === index && <rect x={pad.l + slot * index} y={pad.t} width={slot} height={base - pad.t} className="tm-hit" />}
              <rect
                x={center - barWidth - 1}
                y={y(point.inflow)}
                width={barWidth}
                height={Math.max(base - y(point.inflow), point.inflow > 0 ? 1 : 0)}
                className="tm-bar tm-bar--in"
              />
              <rect
                x={center + 1}
                y={y(point.outflow)}
                width={barWidth}
                height={Math.max(base - y(point.outflow), point.outflow > 0 ? 1 : 0)}
                className="tm-bar tm-bar--out"
              />
              {index % every === 0 && (
                <text x={center} y={H - 8} textAnchor="middle" className="tm-axis">
                  {label(point.t)}
                </text>
              )}
              <rect
                x={pad.l + slot * index}
                y={pad.t}
                width={slot}
                height={base - pad.t}
                className="tm-catch"
                onPointerDown={() => {
                  setHover(index)
                  show(center, y(Math.max(point.inflow, point.outflow)), tipLines(point))
                }}
                onPointerMove={() => {
                  setHover(index)
                  show(center, y(Math.max(point.inflow, point.outflow)), tipLines(point))
                }}
              />
            </g>
          )
        })}
      </svg>
      <TipBubble tip={tip} width={W} />
    </div>
  )
}

function SourceBars({ title, rows, tone }: { title: string; rows: { source: string; label: string; value: number }[]; tone: "in" | "out" }) {
  const { ref, tip, hide, bind } = useHoverTip()
  const top = rows[0]?.value ?? 0
  return (
    <Pane title={title}>
      {rows.length === 0 ? (
        <Empty>暂无。</Empty>
      ) : (
        <div className="tm-hover" ref={ref} onPointerLeave={hide}>
          <ul className="tm-hbars">
            {rows.map((row) => (
              <li key={row.source} {...bind([row.label, row.source, `${tone === "in" ? "产出" : "消耗"} ${int(row.value)}`])}>
                <span className="tm-hbars__name">{row.label}</span>
                <span className="tm-hbars__track">
                  <i className={`tm-hbars__fill tm-hbars__fill--${tone}`} style={{ width: `${top > 0 ? (row.value / top) * 100 : 0}%` }} />
                </span>
                <span className="tm-hbars__value">{compact(row.value)}</span>
              </li>
            ))}
          </ul>
          <TipBubble tip={tip} width={320} />
        </div>
      )}
    </Pane>
  )
}

function EconomySection({ data }: { data: TelemetryOverview }) {
  const [kindId, setKindId] = useState<EconomyKind>("coins")
  const { economy } = data
  const kind = economy.kinds[kindId]
  const label = KINDS.find((item) => item.id === kindId)?.label ?? kindId
  const tops = (pick: (source: EconomyKindStat["sources"][number]) => number) =>
    kind.sources
      .map((source) => ({ source: source.source, label: source.label, value: pick(source) }))
      .filter((row) => row.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 6)

  return (
    <section className="admin-card">
      <h2>经济流水</h2>
      <div className="tm-chips" role="group" aria-label="资源">
        {KINDS.map((item) => (
          <button key={item.id} type="button" className="bk-chip" aria-pressed={kindId === item.id} onClick={() => setKindId(item.id)}>
            {item.label}
          </button>
        ))}
      </div>
      <div className="tm-kpis">
        <Kpi label={`${label}存量`} value={int(economy.stock[kindId])} sub={`人均 ${economy.stockPerUser[kindId].toFixed(1)} · ${int(economy.accounts)} 个账号`} />
        <Kpi label="窗口产出" value={`+${int(kind.inflow)}`} tone="good" />
        <Kpi label="窗口消耗" value={`−${int(kind.outflow)}`} tone="bad" />
        <Kpi label="净增减" value={signed(kind.net)} tone={kind.net > 0 ? "good" : kind.net < 0 ? "bad" : undefined} sub={`${int(kind.entries)} 条流水`} />
      </div>
      <div className="admin-grid tm-split">
        <Pane title={data.economy.bucket === "hour" ? "每小时产出 vs 消耗" : "每日产出 vs 消耗"} hint="按北京时间分桶">
          <DualBars data={data} kind={kind} />
          <p className="bk-note tm-legend">
            <i className="tm-swatch tm-swatch--in" />
            产出
            <i className="tm-swatch tm-swatch--out" />
            消耗
          </p>
        </Pane>
        <div className="tm-pane-stack">
          <SourceBars title="产出 Top 来源" rows={tops((source) => source.inflow)} tone="in" />
          <SourceBars title="消耗 Top 去向" rows={tops((source) => source.outflow)} tone="out" />
        </div>
      </div>
      <p className="bk-note">存量是当前全服快照（不含封存账号），不随时间窗变化。</p>
    </section>
  )
}

// ───────────── ④ 匿名 UI 遥测 ─────────────

function UiSection({
  data,
  busy,
  message,
  retentionDays,
  onRefresh,
  onCleanup,
  onRetentionChange,
}: {
  data: TelemetryOverview
  busy: boolean
  message: { ok: boolean; text: string } | null
  retentionDays: number | null
  onRefresh: () => void
  onCleanup: () => void
  onRetentionChange: (days: number) => void
}) {
  const { telemetry } = data
  const { ref: dwellRef, tip: dwellTip, hide: dwellHide, bind: dwellBind } = useHoverTip()
  const { ref: clicksRef, tip: clicksTip, hide: clicksHide, bind: clicksBind } = useHoverTip()
  const { ref: modesRef, tip: modesTip, hide: modesHide, bind: modesBind } = useHoverTip()
  const pages = telemetry.pages
    .filter((page) => page.dwellEvents > 0)
    .sort((a, b) => b.avgMs - a.avgMs)
    .slice(0, 10)
  const topDwell = pages[0]?.avgMs ?? 0
  const topClicks = telemetry.clicks.slice(0, 10)
  const clickMax = topClicks[0]?.clicks ?? 0
  const modeTotal = telemetry.uiModes.reduce((sum, item) => sum + item.events, 0)
  const modeLabel = (mode: string) => (mode === "desk" ? "桌面" : mode === "flat" ? "扁平" : mode)

  return (
    <section className="admin-card">
      <h2>UI 停留与点击</h2>
      <div className="tm-toolbar">
        <button type="button" className="bk-btn bk-btn--sm" onClick={onRefresh} disabled={busy}>
          刷新
        </button>
        <button type="button" className="bk-btn bk-btn--ghost bk-btn--sm" onClick={onCleanup} disabled={busy}>
          立即清理过期遥测
        </button>
        {retentionDays !== null && (
          <label>
            自动保存{" "}
            <select value={retentionDays} disabled={busy} onChange={(event) => onRetentionChange(Number(event.target.value))}>
              {[...new Set<number>([...TELEMETRY_RETENTION_OPTIONS, retentionDays])]
                .sort((a, b) => a - b)
                .map((days) => (
                  <option key={days} value={days}>
                    {days} 天
                  </option>
                ))}
            </select>
          </label>
        )}
        <span className="bk-note">
          {int(telemetry.totals.events)} 条事件 · {int(telemetry.totals.sessions)} 个匿名会话（只含没关闭匿名统计的玩家）
        </span>
      </div>
      {message && <p className={`admin-msg ${message.ok ? "is-ok" : "is-error"}`}>{message.text}</p>}
      {telemetry.totals.events === 0 ? (
        <Empty>这个时间窗里没有遥测事件：可能还没人访问，或者玩家都关闭了匿名统计。</Empty>
      ) : (
        <div className="tm-ui">
          <div className="tm-trio">
            <Pane title="页面平均停留" hint="只含有停留记录的页面，前 10">
              {pages.length === 0 ? (
                <Empty>还没有停留记录。</Empty>
              ) : (
                <div className="tm-hover" ref={dwellRef} onPointerLeave={dwellHide}>
                  <ul className="tm-hbars">
                    {pages.map((page) => (
                      <li
                        key={page.page}
                        {...dwellBind([
                          page.page,
                          `平均停留 ${duration(page.avgMs)} · 最长 ${duration(page.maxMs)}`,
                          `访问 ${int(page.views)} 次 · ${int(page.sessions)} 个会话`,
                          `人均每次访问 ${duration(page.perViewMs)}`,
                        ])}
                      >
                        <span className="tm-hbars__name tm-mono">{page.page}</span>
                        <span className="tm-hbars__track">
                          <i className="tm-hbars__fill tm-hbars__fill--main" style={{ width: `${topDwell > 0 ? (page.avgMs / topDwell) * 100 : 0}%` }} />
                        </span>
                        <span className="tm-hbars__value">{duration(page.avgMs)}</span>
                      </li>
                    ))}
                  </ul>
                  <TipBubble tip={dwellTip} width={520} />
                </div>
              )}
            </Pane>
            <Pane title="点击排行" hint="前 10">
              {topClicks.length === 0 ? (
                <Empty>还没有点击记录。</Empty>
              ) : (
                <div className="tm-hover" ref={clicksRef} onPointerLeave={clicksHide}>
                  <ul className="tm-hbars">
                    {topClicks.map((click) => (
                      <li
                        key={click.target}
                        {...clicksBind([targetLabel(click.target), click.target, `${int(click.clicks)} 次 · ${int(click.sessions)} 个会话`])}
                      >
                        <span className="tm-hbars__name">{targetLabel(click.target)}</span>
                        <span className="tm-hbars__track">
                          <i className="tm-hbars__fill tm-hbars__fill--click" style={{ width: `${clickMax > 0 ? (click.clicks / clickMax) * 100 : 0}%` }} />
                        </span>
                        <span className="tm-hbars__value">{int(click.clicks)}</span>
                      </li>
                    ))}
                  </ul>
                  <TipBubble tip={clicksTip} width={520} />
                </div>
              )}
            </Pane>
            <Pane title="界面模式占比" hint="按事件数">
              {modeTotal === 0 ? (
                <Empty>暂无。</Empty>
              ) : (
                <div className="tm-hover" ref={modesRef} onPointerLeave={modesHide}>
                  <div className="tm-stack-bar">
                    {telemetry.uiModes.map((item) => (
                      <span
                        key={item.mode}
                        className="tm-stack-bar__seg"
                        data-seg={item.mode}
                        style={{ flexGrow: item.events }}
                        {...modesBind([modeLabel(item.mode), `${int(item.events)} 条事件 · ${int(item.sessions)} 个会话`, `占 ${pct(item.events / modeTotal)}`])}
                      />
                    ))}
                  </div>
                  <ul className="tm-legend-list">
                    {telemetry.uiModes.map((item) => (
                      <li key={item.mode}>
                        <i className="tm-swatch" data-seg={item.mode} />
                        <span>{modeLabel(item.mode)}（{item.mode}）</span>
                        <strong>{pct(item.events / modeTotal)}</strong>
                      </li>
                    ))}
                  </ul>
                  <TipBubble tip={modesTip} width={320} />
                </div>
              )}
            </Pane>
          </div>
          <Pane title="核心玩法漏斗" hint="按匿名会话，要求做到前面所有步骤">
              <div className="tm-funnels">
                {telemetry.funnels.map((funnel) => {
                  const first = funnel.steps[0]?.sessions ?? 0
                  return (
                    <div key={funnel.id} className="tm-funnel">
                      <strong>{funnel.label}</strong>
                      {funnel.steps.map((step, index) => {
                        const previous = index === 0 ? step.sessions : funnel.steps[index - 1].sessions
                        return (
                          <div
                            key={step.label}
                            className="tm-funnel__step"
                            title={`${step.label}：${int(step.sessions)} 个会话`}
                          >
                            <span className="tm-funnel__name">{step.label}</span>
                            <span className="tm-hbars__track">
                              <i className="tm-hbars__fill tm-hbars__fill--main" style={{ width: `${first > 0 ? (step.sessions / first) * 100 : 0}%` }} />
                            </span>
                            <span className="tm-hbars__value">
                              {int(step.sessions)}
                              {index > 0 && <small>{previous > 0 ? pct(step.sessions / previous) : "—"}</small>}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  )
                })}
              </div>
            </Pane>
        </div>
      )}
    </section>
  )
}

// ───────────── 入口 ─────────────

export function TelemetryDashboard() {
  const [range, setRange] = useState<TelemetryRange>("7d")
  const [data, setData] = useState<TelemetryOverview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [settledKey, setSettledKey] = useState("")
  const [reloadKey, setReloadKey] = useState(0)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [cleaning, setCleaning] = useState(false)
  const [retentionDays, setRetentionDays] = useState<number | null>(null)
  const requestKey = `${range}:${reloadKey}`
  const loading = settledKey !== requestKey

  useEffect(() => {
    const controller = new AbortController()
    fetchTelemetryOverview(range, controller.signal)
      .then((overview) => {
        setData(overview)
        setError(null)
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return
        setError(reason instanceof Error ? reason.message : "加载失败")
      })
      .finally(() => {
        if (!controller.signal.aborted) setSettledKey(`${range}:${reloadKey}`)
      })
    return () => controller.abort()
  }, [range, reloadKey])

  useEffect(() => {
    const controller = new AbortController()
    fetchTelemetrySettings(controller.signal)
      .then((settings) => setRetentionDays(settings.retentionDays))
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return
        setMessage({ ok: false, text: reason instanceof Error ? reason.message : "保存天数读取失败" })
      })
    return () => controller.abort()
  }, [reloadKey])

  const refresh = useCallback(() => {
    setMessage(null)
    setReloadKey((key) => key + 1)
  }, [])

  const cleanup = useCallback(async () => {
    if (!window.confirm("清理超过保存天数的匿名遥测事件？删除后无法恢复。")) return
    setCleaning(true)
    try {
      const result = await cleanupTelemetry()
      setMessage({ ok: true, text: `已清理 ${result.removed} 条 ${result.retentionDays} 天前的遥测事件。` })
      setReloadKey((key) => key + 1)
    } catch (reason) {
      setMessage({ ok: false, text: reason instanceof Error ? reason.message : "清理失败" })
    } finally {
      setCleaning(false)
    }
  }, [])

  const changeRetention = useCallback(
    async (days: number) => {
      const shorter = retentionDays !== null && days < retentionDays
      if (shorter && !window.confirm(`改为只保存 ${days} 天？更早的匿名遥测事件会立即删除，无法恢复。`)) return
      setCleaning(true)
      try {
        const result = await saveTelemetrySettings(days)
        setRetentionDays(result.retentionDays)
        setMessage({ ok: true, text: `已设为保存 ${result.retentionDays} 天，本次清理 ${result.removed} 条。` })
        setReloadKey((key) => key + 1)
      } catch (reason) {
        setMessage({ ok: false, text: reason instanceof Error ? reason.message : "保存失败" })
      } finally {
        setCleaning(false)
      }
    },
    [retentionDays],
  )

  return (
    <div className="tm-stack">
      <div className="tm-head">
        <div className="tm-chips" role="group" aria-label="时间窗口">
          {RANGES.map((item) => (
            <button key={item.id} type="button" className="bk-chip" aria-pressed={range === item.id} onClick={() => setRange(item.id)}>
              {item.label}
            </button>
          ))}
        </div>
        <span className="bk-note">
          {loading ? "加载中…" : data ? `更新于 ${fullFmt.format(Date.parse(data.generatedAt))}（北京时间）` : ""}
        </span>
      </div>
      {error && (
        <p className="admin-msg is-error" role="alert">
          {error}
          <button type="button" className="bk-btn bk-btn--ghost bk-btn--sm" onClick={refresh}>
            重试
          </button>
        </p>
      )}
      {data && (
        <div className="tm-body" data-loading={loading}>
          <OnlineSection data={data} />
          <GachaSection data={data} />
          <EconomySection data={data} />
          <GameplaySection data={data.gameplay} />
          <UiSection data={data} busy={loading || cleaning} message={message} retentionDays={retentionDays} onRefresh={refresh} onCleanup={cleanup} onRetentionChange={changeRetention} />
        </div>
      )}
      <LogSettingsPanel />
    </div>
  )
}
