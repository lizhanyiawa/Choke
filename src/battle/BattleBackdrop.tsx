import { useEffect, useMemo, useState, type CSSProperties } from "react"

/**
 * 谱面曲绘全幅构图：classic / modern 两套舞台共用。
 * 清晰主曲绘 edge-to-edge 铺满整个舞台背景（object-cover，默认 center 28%，支持每名敌人 bgPosition 覆盖），
 * 叠加轻量底部/顶部/四角暗层保证亮色谱面 BG 上文字清晰可读；
 * 图 404 / 缺失时退回 osu! 几何构装（Approach Circle + 波形纹）。
 * 常驻动画只动 transform / opacity，严禁动画化大面积 blur(...)。
 */

export type BackdropTier = "normal" | "elite" | "boss"

/** 已探测过的图：避免每次进战斗都重新发一次 404 请求 */
const probed = new Map<string, boolean>()

function useArtOk(url: string): boolean | null {
  const [state, setState] = useState<{ url: string; ok: boolean } | null>(() => {
    const hit = probed.get(url)
    return hit == null ? null : { url, ok: hit }
  })
  useEffect(() => {
    if (probed.has(url)) return
    let alive = true
    const img = new Image()
    img.onload = () => {
      probed.set(url, true)
      if (alive) setState({ url, ok: true })
    }
    img.onerror = () => {
      probed.set(url, false)
      if (alive) setState({ url, ok: false })
    }
    img.src = url
    return () => {
      alive = false
      img.onload = null
      img.onerror = null
    }
  }, [url])
  const known = probed.get(url)
  if (known != null) return known
  return state?.url === url ? state.ok : null
}

const DUST_COUNT = 14

/** 光尘：纯 CSS，位置、节奏按序号铺开，不用随机数，重渲染也不会跳 */
function Dust() {
  const items = useMemo(
    () =>
      Array.from({ length: DUST_COUNT }, (_, i) => ({
        left: (i * 37 + 11) % 97,
        size: 0.22 + ((i * 13) % 5) * 0.08,
        dur: 9 + ((i * 7) % 7),
        delay: -((i * 5) % 13),
        drift: ((i % 5) - 2) * 1.6,
      })),
    [],
  )
  return (
    <div className="choke-art__dust" aria-hidden>
      {items.map((d, i) => (
        <i
          key={i}
          style={
            {
              left: `${d.left}%`,
              width: `${d.size}cqw`,
              height: `${d.size}cqw`,
              animationDuration: `${d.dur}s`,
              animationDelay: `${d.delay}s`,
              "--drift": `${d.drift}cqw`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  )
}

function Fallback() {
  return (
    <div className="choke-art__fallback" aria-hidden>
      <svg className="choke-art__fb-circle" viewBox="0 0 200 200">
        <circle cx="100" cy="100" r="62" className="fb-target" />
        <circle cx="100" cy="100" r="46" className="fb-target fb-target--in" />
        <circle cx="100" cy="100" r="8" className="fb-dot" />
        <circle cx="100" cy="100" r="62" className="fb-approach" />
        <circle cx="100" cy="100" r="62" className="fb-approach fb-approach--late" />
      </svg>
      <div className="choke-art__fb-wave">
        <svg viewBox="0 0 400 40" preserveAspectRatio="none">
          <path d="M0 20 Q 10 4 20 20 T 40 20 T 60 20 T 80 20 T 100 20 T 120 20 T 140 20 T 160 20 T 180 20 T 200 20 T 220 20 T 240 20 T 260 20 T 280 20 T 300 20 T 320 20 T 340 20 T 360 20 T 380 20 T 400 20" />
        </svg>
        <svg viewBox="0 0 400 40" preserveAspectRatio="none">
          <path d="M0 20 Q 10 4 20 20 T 40 20 T 60 20 T 80 20 T 100 20 T 120 20 T 140 20 T 160 20 T 180 20 T 200 20 T 220 20 T 240 20 T 260 20 T 280 20 T 300 20 T 320 20 T 340 20 T 360 20 T 380 20 T 400 20" />
        </svg>
      </div>
    </div>
  )
}

function Aura({ tier }: { tier: BackdropTier }) {
  if (tier === "normal") return null
  if (tier === "elite") {
    return (
      <div className="choke-art__aura" data-tier="elite" aria-hidden>
        <i className="choke-art__halo" />
        <svg className="choke-art__ring choke-art__ring--cw" viewBox="0 0 200 200">
          <circle cx="100" cy="100" r="96" />
          <circle cx="100" cy="100" r="88" className="thin" />
        </svg>
      </div>
    )
  }
  return (
    <div className="choke-art__aura" data-tier="boss" aria-hidden>
      <i className="choke-art__halo" />
      <i className="choke-art__glitch-glow" />
      <svg className="choke-art__ring choke-art__ring--cw" viewBox="0 0 200 200">
        <circle cx="100" cy="100" r="96" strokeDasharray="120 60 40 90" />
      </svg>
      <svg className="choke-art__ring choke-art__ring--ccw" viewBox="0 0 200 200">
        <circle cx="100" cy="100" r="82" strokeDasharray="70 30 150 50" />
      </svg>
    </div>
  )
}

export interface BattleBackdropProps {
  /** 背景图名，对应 public/battle-bg/<名>.webp */
  background: string
  tier?: BackdropTier
  /** 默认 center 28%：把人物脸部留在上半，可由敌人 bgPosition 覆盖 */
  position?: string
  /** 开局偷袭的预警文案；只在挂载时放一次 */
  ambush?: string | null
  /** 撤退倒计时剩余回合；null 为未触发 */
  fleeTurns?: number | null
  /** 弱点护盾被打破、处于脆弱期 */
  vulnerable?: boolean
  dead?: boolean
  /** 外层会整块震动时向四周多铺一圈，避免露边 */
  bleed?: boolean
}

export function BattleBackdrop({
  background,
  tier = "normal",
  position = "center 28%",
  ambush,
  fleeTurns,
  vulnerable,
  dead,
  bleed,
}: BattleBackdropProps) {
  const url = `/battle-bg/${background}.webp`
  const ok = useArtOk(url)
  const [ambushOn, setAmbushOn] = useState(Boolean(ambush))
  const fleeing = fleeTurns != null && fleeTurns > 0

  return (
    <div
      className="choke-art"
      data-art={ok == null ? "loading" : ok ? "ok" : "none"}
      data-tier={tier}
      data-vulnerable={vulnerable ? "true" : undefined}
      data-dead={dead ? "true" : undefined}
      data-flee={fleeing ? "true" : undefined}
      data-bleed={bleed ? "true" : undefined}
      style={{ "--art-pos": position } as CSSProperties}
      aria-hidden
    >
      <div className="choke-art__focus">
        {ok && (
          <>
            <img className="choke-art__img" src={url} alt="" draggable={false} decoding="async" />
            <img className="choke-art__img choke-art__img--r" src={url} alt="" draggable={false} decoding="async" />
            <img className="choke-art__img choke-art__img--b" src={url} alt="" draggable={false} decoding="async" />
          </>
        )}
      </div>
      {ok === false && <Fallback />}
      <div className="choke-art__grid" />
      <div className="choke-art__vignette" />
      <div className="choke-art__edge choke-art__edge--foe" />
      <div className="choke-art__edge choke-art__edge--ally" />
      <Aura tier={tier} />
      <Dust />
      <div className="choke-art__shade" />
      {vulnerable && !dead && (
        <div className="choke-art__crack">
          <svg viewBox="0 0 200 200">
            <circle cx="100" cy="100" r="58" className="crack-ring" />
            <circle cx="100" cy="100" r="74" className="crack-ring crack-ring--out" />
            <path d="M100 100 L72 60 L84 44 M100 100 L136 74 L152 82 M100 100 L118 146 L106 166 M100 100 L58 124 L40 118 M72 60 L52 52 M136 74 L142 52" />
          </svg>
        </div>
      )}
      {fleeing && (
        <>
          <div className="choke-art__flee-pulse" />
          <div className="choke-art__flee-badge" key={fleeTurns}>
            <small>撤退倒计时</small>
            <b>{fleeTurns}</b>
          </div>
        </>
      )}
      {ambush && ambushOn && (
        <div className="choke-art__ambush" onAnimationEnd={() => setAmbushOn(false)}>
          <span>AMBUSH! · {ambush}</span>
        </div>
      )}
    </div>
  )
}
