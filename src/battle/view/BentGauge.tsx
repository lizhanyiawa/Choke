import { useId } from "react"

export const DEFAULT_BOSS_POLYGON = "12,26 254,26 278,6 456,6 448,30 287,30 263,50 4,50"
export const DEFAULT_PARTY_POLYGON = "4,6 182,6 206,26 448,26 456,50 197,50 173,30 12,30"
export const DEFAULT_BOSS_BEND = [254, 278] as const
export const DEFAULT_PARTY_BEND = [182, 206] as const

interface Props {
  side: "boss" | "party"
  polygon?: string
  pct: number
  fillX: number
  fillWidth: number
  /** 折角起止 x 坐标（默认：boss=[254, 278]，party=[182, 206]） */
  bend?: readonly [number, number]
}

const TRACK_X = 4
const TRACK_W = 444

// 端盖每高 24 格横移 8 格（boss `/` 斜角，party `\` 斜角），满血时平行封口不留缝。
const FILL_MATRIX = {
  boss: `matrix(${(444 - 20 / 3) / 444} 0 ${-1 / 3} 1 ${4 + 26 / 3 - 4 * (444 - 20 / 3) / 444} 0)`,
  party: `matrix(${(444 - 20 / 3) / 444} 0 ${1 / 3} 1 ${4 - 6 / 3 - 4 * (444 - 20 / 3) / 444} 0)`,
}

const PALETTE = {
  boss: { from: "#a4102f", mid: "#ff2e58", to: "#ff9db4", track: "#181014", glow: "#ff2e58" },
  party: { from: "#0e4bb8", mid: "#2aa6ff", to: "#a5f3fc", track: "#0b0e16", glow: "#5cc8ff" },
}

/** 25/50/75% 刻度：x 为血量比例位置，y 为该位置所在台阶的上下沿 */
function ticks(side: "boss" | "party", bend?: readonly [number, number]) {
  const [b0, b1] = bend ?? (side === "boss" ? DEFAULT_BOSS_BEND : DEFAULT_PARTY_BEND)
  const at = (p: number) => (side === "boss" ? TRACK_X + TRACK_W * p : TRACK_X + TRACK_W * (1 - p))
  const low = [26, 50] as const
  const high = [6, 30] as const
  const band = (p: number) => {
    const x = at(p)
    if (side === "boss") return x < b0 ? low : x > b1 ? high : low
    return x < b0 ? high : x > b1 ? low : high
  }
  return [0.25, 0.5, 0.75].map((p) => ({ p, x: at(p), y: band(p) }))
}

export function BentGauge({ side, polygon: customPolygon, pct, fillX, fillWidth, bend }: Props) {
  const uid = useId().replace(/:/g, "")
  const polygon = customPolygon ?? (side === "boss" ? DEFAULT_BOSS_POLYGON : DEFAULT_PARTY_POLYGON)
  const c = PALETTE[side]
  const clip = `clip-${uid}`
  const fillClip = `fill-${uid}`
  const hp = `hp-${uid}`
  const flash = `flash-${uid}`
  const tube = `tube-${uid}`
  const shine = `shine-${uid}`
  const low = pct > 0 && pct <= 25

  return (
    <svg
      className={`choke-bent-svg choke-bent-svg--${side}`}
      data-low={low ? "true" : undefined}
      viewBox="0 0 460 54"
      preserveAspectRatio="none"
    >
      <defs>
        <clipPath id={clip}>
          <polygon points={polygon} />
        </clipPath>
        <clipPath id={fillClip}>
          <rect x={fillX} y="0" width={fillWidth} height="54" />
        </clipPath>
        <linearGradient id={hp} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor={c.from} />
          <stop offset="55%" stopColor={c.mid} />
          <stop offset="100%" stopColor={c.to} />
        </linearGradient>
        <linearGradient id={flash} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="50%" stopColor="#ff94a8" />
          <stop offset="100%" stopColor="#ff2e4c" />
        </linearGradient>
        <linearGradient id={tube} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#fff" stopOpacity="0.68" />
          <stop offset="16%" stopColor="#fff" stopOpacity="0.22" />
          <stop offset="32%" stopColor="#fff" stopOpacity="0.04" />
          <stop offset="65%" stopColor="#000" stopOpacity="0" />
          <stop offset="100%" stopColor="#000" stopOpacity="0.58" />
        </linearGradient>
        <linearGradient id={shine} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#fff" stopOpacity="0" />
          <stop offset="50%" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>

      <polygon points={polygon} fill={c.track} />

      <g clipPath={`url(#${clip})`}>
        <g transform={FILL_MATRIX[side]}>
          <rect className="choke-bent-ghost" x={fillX} y="0" width={fillWidth} height="54" fill={`url(#${flash})`} />
          <rect className="choke-bent-fill" x={fillX} y="0" width={fillWidth} height="54" fill={`url(#${hp})`} />
          <rect className="choke-bent-tube" x={fillX} y="0" width={fillWidth} height="54" fill={`url(#${tube})`} />
          <g clipPath={`url(#${fillClip})`}>
            <rect className="choke-bent-shine" x="-60" y="0" width="60" height="54" fill={`url(#${shine})`} />
          </g>
        </g>
        {/* 槽内侧阴影，压出凹陷感 */}
        <polygon points={polygon} fill="none" stroke="#000" strokeOpacity="0.55" strokeWidth="6" vectorEffect="non-scaling-stroke" />
      </g>

      {/* 统一使用外框微型三角凹槽 ▼ / ▲（上下严格同一垂直 x 坐标），不切断能量填充 */}
      {ticks(side, bend).map((t) => {
        const reached = pct / 100 >= t.p
        const x = t.x
        const notchFill = reached ? (side === "boss" ? "#ffe2ee" : "#e0f7ff") : "#7c6572"
        return (
          <g key={t.p} className="choke-bent-tick choke-bent-tick--notch" data-reached={reached ? "true" : undefined}>
            <polygon
              points={`${x - 3.2},${t.y[0] - 0.5} ${x + 3.2},${t.y[0] - 0.5} ${x},${t.y[0] + 4.2}`}
              fill={notchFill}
              stroke="#140c10"
              strokeWidth="1.2"
              vectorEffect="non-scaling-stroke"
            />
            <polygon
              points={`${x - 3.2},${t.y[1] + 0.5} ${x + 3.2},${t.y[1] + 0.5} ${x},${t.y[1] - 4.2}`}
              fill={notchFill}
              stroke="#140c10"
              strokeWidth="1.2"
              vectorEffect="non-scaling-stroke"
            />
          </g>
        )
      })}

      {/* 统一细匀等宽的外轮廓边框 + 细高光线 */}
      <polygon points={polygon} fill="none" stroke="#140d12" strokeWidth="5.5" strokeLinejoin="bevel" vectorEffect="non-scaling-stroke" />
      <polygon points={polygon} fill="none" stroke="#6e4b5b" strokeWidth="2.4" strokeLinejoin="bevel" vectorEffect="non-scaling-stroke" />
      <polygon points={polygon} fill="none" stroke="#f09bc2" strokeOpacity="0.4" strokeWidth="1" strokeLinejoin="bevel" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}
