import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type CSSProperties, type RefObject } from "react"

import "./battle-hit-vfx.css"

export type HitKind = "melee" | "ranged" | "magic"

/**
 * 独立 2D 高打击感命中特效层（classic 战斗专用，兰斯10 近战/远程/魔法 + Choke! 深色霓虹质感）
 * 所有关键时长、光柱宽度、震屏强度集中在此调参。
 */
export const HIT_VFX_CONFIG = {
  /** 1. 命中瞬间闪白时长 (ms) */
  flashDurMs: 52,
  /** 1. 震屏衰减时长 (ms) */
  shakeDurMs: 240,
  shakeMeleePx: 9,
  shakeRangedPx: 5,
  shakeMagicPx: 8,
  shakeCritBonusPx: 4,
  /** 2. 近战斜切刀光 / 远程弹道 / 魔法阵前摇时长 (ms) */
  meleeSlashDurMs: 120,
  rangedBoltDurMs: 140,
  magicCircleDurMs: 240,
  /** 贯通冲天光柱时长 & 宽度 */
  pillarDurMs: 300,
  pillarCoreWidthPx: 14,
  pillarGlowWidthPx: 118,
  /** 中心放射星芒时长 (ms) */
  starburstDurMs: 140,
  /** 扩张冲击波圆环时长 (ms) */
  shockwaveDurMs: 400,
  /** Canvas 飞溅光屑数量区间与生命周期 */
  sparksMin: 16,
  sparksMax: 28,
  sparksLifeMs: 440,
  /** 伤害数字总生命周期 (ms)：0~120ms 砸落，120~950ms 稳稳停留读数，950~1380ms 柔和上浮淡出 */
  damageLifeMs: 1380,
  /** 同屏并发命中实例上限，防止 4× 速连击堆爆 DOM */
  maxConcurrentHits: 12,
} as const

/** 并发命中时未指定坐标的轻微错位表（百分比偏移），避免多个伤害数字完全叠在一起 */
const CONCURRENT_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [-6, -4],
  [6, 3],
  [-9, 4],
  [8, -5],
  [0, -7],
]

export interface HitPalette {
  core: string
  primary: string
  secondary: string
  textTop: string
  textBot: string
}

/** 六大属性配色映射（同时兼容中文与英文 key，方便所有技能直接复用） */
export const HIT_ELEMENT_PALETTES: Record<string, HitPalette> = {
  物: { core: "#ffffff", primary: "#ff3b5c", secondary: "#ff66aa", textTop: "#ffffff", textBot: "#ff5c8a" },
  physical: { core: "#ffffff", primary: "#ff3b5c", secondary: "#ff66aa", textTop: "#ffffff", textBot: "#ff5c8a" },
  火: { core: "#ffffff", primary: "#ff7a1a", secondary: "#ff2e38", textTop: "#fff7e0", textBot: "#ff6b2b" },
  fire: { core: "#ffffff", primary: "#ff7a1a", secondary: "#ff2e38", textTop: "#fff7e0", textBot: "#ff6b2b" },
  冰: { core: "#ffffff", primary: "#38bdf8", secondary: "#a5f3fc", textTop: "#ffffff", textBot: "#5eead4" },
  ice: { core: "#ffffff", primary: "#38bdf8", secondary: "#a5f3fc", textTop: "#ffffff", textBot: "#5eead4" },
  雷: { core: "#ffffff", primary: "#22d3ee", secondary: "#fde047", textTop: "#ffffff", textBot: "#fde047" },
  thunder: { core: "#ffffff", primary: "#22d3ee", secondary: "#fde047", textTop: "#ffffff", textBot: "#fde047" },
  光: { core: "#ffffff", primary: "#facc15", secondary: "#fef08a", textTop: "#ffffff", textBot: "#fde047" },
  light: { core: "#ffffff", primary: "#facc15", secondary: "#fef08a", textTop: "#ffffff", textBot: "#fde047" },
  暗: { core: "#ffffff", primary: "#a855f7", secondary: "#d946ef", textTop: "#f7ecff", textBot: "#d946ef" },
  dark: { core: "#ffffff", primary: "#a855f7", secondary: "#d946ef", textTop: "#f7ecff", textBot: "#d946ef" },
}

export function resolveHitPalette(element?: string): HitPalette {
  if (!element) return HIT_ELEMENT_PALETTES["物"]!
  return HIT_ELEMENT_PALETTES[element] ?? HIT_ELEMENT_PALETTES["物"]!
}

/** 根据职业与属性可靠映射「近战 / 远程 / 魔法」；缺失字段时默认走近战 */
export function resolveHitKind(job?: string, element?: string): HitKind {
  if (
    job === "mage" ||
    element === "fire" ||
    element === "ice" ||
    element === "thunder" ||
    element === "light" ||
    element === "dark" ||
    element === "火" ||
    element === "冰" ||
    element === "雷" ||
    element === "光" ||
    element === "暗"
  ) {
    return "magic"
  }
  if (job === "support" || element === "wind" || element === "风") {
    return "ranged"
  }
  return "melee"
}

export interface BattleHitInput {
  damage: number
  kind?: HitKind
  element?: string
  isWeak?: boolean
  isCrit?: boolean
  combo?: number
  /** 受击锚点（相对特效层宽高百分比 0~100，默认 50 / 45） */
  xPct?: number
  yPct?: number
}

export interface BattleHitVfxHandle {
  trigger: (input: BattleHitInput) => void
  clear: () => void
}

interface HitInstance {
  id: number
  kind: HitKind
  damage: number
  big: boolean
  palette: HitPalette
  isWeak: boolean
  isCrit: boolean
  combo: number
  xPct: number
  yPct: number
  lifeMs: number
}

interface Spark {
  x: number
  y: number
  vx: number
  vy: number
  len: number
  width: number
  life: number
  maxLife: number
  color: string
}

export const BattleHitVfx = forwardRef<
  BattleHitVfxHandle,
  { shakeTargetRef?: RefObject<HTMLElement | null> }
>(function BattleHitVfx({ shakeTargetRef }, ref) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const sparksRef = useRef<Spark[]>([])
  const rafRef = useRef<number | null>(null)
  const lastFrameRef = useRef<number>(0)
  const nextIdRef = useRef(1)
  const timersRef = useRef(new Set<number>())
  const offsetIndexRef = useRef(0)
  const activeCountRef = useRef(0)
  const shakeAnimRef = useRef<Animation | null>(null)
  const [hits, setHits] = useState<HitInstance[]>([])

  useEffect(() => {
    const timers = timersRef.current
    return () => {
      timers.forEach((id) => window.clearTimeout(id))
      timers.clear()
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
      shakeAnimRef.current?.cancel()
    }
  }, [])

  const ensureCanvasLoop = () => {
    if (rafRef.current !== null) return
    lastFrameRef.current = performance.now()

    const tick = (now: number) => {
      const canvas = canvasRef.current
      const root = rootRef.current
      if (!canvas || !root) {
        rafRef.current = null
        return
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameRef.current) / 1000))
      lastFrameRef.current = now

      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const w = root.clientWidth
      const h = root.clientHeight
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
      }

      const ctx = canvas.getContext("2d")
      if (!ctx) {
        rafRef.current = null
        return
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      ctx.globalCompositeOperation = "lighter"

      const alive: Spark[] = []
      for (const s of sparksRef.current) {
        s.life -= dt * 1000
        if (s.life <= 0) continue
        const drag = Math.pow(0.06, dt)
        s.vx *= drag
        s.vy *= drag
        s.x += s.vx * dt
        s.y += s.vy * dt

        const alpha = Math.max(0, Math.min(1, s.life / s.maxLife))
        const speed = Math.hypot(s.vx, s.vy)
        const angle = Math.atan2(s.vy, s.vx)
        const tail = Math.max(6, Math.min(s.len, speed * 0.055))

        ctx.save()
        ctx.translate(s.x, s.y)
        ctx.rotate(angle)
        const grad = ctx.createLinearGradient(-tail, 0, 2, 0)
        grad.addColorStop(0, "rgba(255,255,255,0)")
        grad.addColorStop(0.55, s.color)
        grad.addColorStop(1, "#ffffff")
        ctx.globalAlpha = alpha
        ctx.strokeStyle = grad
        ctx.lineWidth = s.width
        ctx.lineCap = "round"
        ctx.beginPath()
        ctx.moveTo(-tail, 0)
        ctx.lineTo(2, 0)
        ctx.stroke()
        ctx.restore()

        alive.push(s)
      }
      sparksRef.current = alive

      if (alive.length > 0) {
        rafRef.current = requestAnimationFrame(tick)
      } else {
        rafRef.current = null
        ctx.clearRect(0, 0, w, h)
      }
    }

    rafRef.current = requestAnimationFrame(tick)
  }

  useImperativeHandle(
    ref,
    () => {
      const spawnHit = (input: BattleHitInput) => {
        const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false
        const kind: HitKind = input.kind ?? "melee"
        const palette = resolveHitPalette(input.element)
        // 并发命中且未显式指定落点时，按预设偏移散开，防止数字完全重叠
        const slotIdx = activeCountRef.current === 0 ? 0 : offsetIndexRef.current++ % CONCURRENT_OFFSETS.length
        const [dx, dy] = activeCountRef.current === 0 ? [0, 0] : CONCURRENT_OFFSETS[slotIdx]!
        if (activeCountRef.current === 0) offsetIndexRef.current = 1
        const xPct = input.xPct ?? 50 + dx
        const yPct = input.yPct ?? 45 + dy
        const id = nextIdRef.current++
        const isWeak = Boolean(input.isWeak)
        const isCrit = Boolean(input.isCrit)
        const big = isWeak || isCrit || input.damage >= 8000
        const combo = input.combo ?? 0
        const lifeMs = HIT_VFX_CONFIG.damageLifeMs

        const instance: HitInstance = {
          id,
          kind,
          damage: input.damage,
          big,
          palette,
          isWeak,
          isCrit,
          combo,
          xPct,
          yPct,
          lifeMs,
        }

        activeCountRef.current += 1
        setHits((prev) => [...prev.slice(-(HIT_VFX_CONFIG.maxConcurrentHits - 1)), instance])

        const cleanupTimer = window.setTimeout(() => {
          timersRef.current.delete(cleanupTimer)
          activeCountRef.current = Math.max(0, activeCountRef.current - 1)
          setHits((prev) => prev.filter((item) => item.id !== id))
        }, lifeMs + 30)
        timersRef.current.add(cleanupTimer)

        if (reduce) return

        // 1. 衰减震屏
        const target = shakeTargetRef?.current ?? rootRef.current?.parentElement
        if (target && typeof target.animate === "function") {
          const baseAmp =
            kind === "melee"
              ? HIT_VFX_CONFIG.shakeMeleePx
              : kind === "magic"
                ? HIT_VFX_CONFIG.shakeMagicPx
                : HIT_VFX_CONFIG.shakeRangedPx
          const amp = baseAmp + (isCrit || isWeak ? HIT_VFX_CONFIG.shakeCritBonusPx : 0)
          shakeAnimRef.current?.cancel()
          shakeAnimRef.current = target.animate(
            [
              { transform: `translate(${-amp}px, ${amp * 0.6}px)` },
              { transform: `translate(${amp * 0.85}px, ${-amp * 0.7}px)` },
              { transform: `translate(${-amp * 0.55}px, ${-amp * 0.4}px)` },
              { transform: `translate(${amp * 0.3}px, ${amp * 0.25}px)` },
              { transform: "translate(0px, 0px)" },
            ],
            { duration: HIT_VFX_CONFIG.shakeDurMs, easing: "ease-out" },
          )
        }

        // 2. Canvas 飞溅光屑
        const root = rootRef.current
        if (root) {
          const cx = (root.clientWidth * xPct) / 100
          const cy = (root.clientHeight * yPct) / 100
          const count =
            kind === "ranged"
              ? HIT_VFX_CONFIG.sparksMin
              : HIT_VFX_CONFIG.sparksMin +
                Math.floor(Math.random() * (HIT_VFX_CONFIG.sparksMax - HIT_VFX_CONFIG.sparksMin + 1))
          for (let i = 0; i < count; i++) {
            const angle = Math.random() * Math.PI * 2
            const speed = (kind === "ranged" ? 560 : 420) + Math.random() * 880
            const maxLife = HIT_VFX_CONFIG.sparksLifeMs * (0.65 + Math.random() * 0.5)
            sparksRef.current.push({
              x: cx,
              y: cy,
              vx: Math.cos(angle) * speed,
              vy: Math.sin(angle) * speed,
              len: 22 + Math.random() * 28,
              width: 1.5 + Math.random() * 2.2,
              life: maxLife,
              maxLife,
              color: i % 2 === 0 ? palette.primary : palette.secondary,
            })
          }
          ensureCanvasLoop()
        }
      }

      return {
        trigger(input: BattleHitInput) {
          spawnHit(input)
        },

        clear() {
          timersRef.current.forEach((id) => window.clearTimeout(id))
          timersRef.current.clear()
          activeCountRef.current = 0
          offsetIndexRef.current = 0
          sparksRef.current = []
          shakeAnimRef.current?.cancel()
          setHits([])
        },
      }
    },
    [shakeTargetRef],
  )

  return (
    <div
      className="bhv-root"
      ref={rootRef}
      style={
        {
          "--bhv-flash-dur": `${HIT_VFX_CONFIG.flashDurMs}ms`,
          "--bhv-slash-dur": `${HIT_VFX_CONFIG.meleeSlashDurMs}ms`,
          "--bhv-bolt-dur": `${HIT_VFX_CONFIG.rangedBoltDurMs}ms`,
          "--bhv-magic-dur": `${HIT_VFX_CONFIG.magicCircleDurMs}ms`,
          "--bhv-pillar-dur": `${HIT_VFX_CONFIG.pillarDurMs}ms`,
          "--bhv-pillar-core": `${HIT_VFX_CONFIG.pillarCoreWidthPx}px`,
          "--bhv-pillar-glow": `${HIT_VFX_CONFIG.pillarGlowWidthPx}px`,
          "--bhv-star-dur": `${HIT_VFX_CONFIG.starburstDurMs}ms`,
          "--bhv-ring-dur": `${HIT_VFX_CONFIG.shockwaveDurMs}ms`,
          "--bhv-dmg-dur": `${HIT_VFX_CONFIG.damageLifeMs}ms`,
        } as CSSProperties
      }
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="bhv-sparks" />

      {hits.map((hit) => {
        const gradId = `bhv-grad-${hit.id}`
        const formatted = hit.damage.toLocaleString("en-US")
        const dmgMid = "#dc2626"
        const dmgBot = "#7f1d1d"
        const dmgGlow = "rgb(185 28 28 / 0.42)"
        return (
          <div
            key={hit.id}
            className="bhv-hit"
            data-kind={hit.kind}
            style={
              {
                "--hx": `${hit.xPct}%`,
                "--hy": `${hit.yPct}%`,
                "--bhv-dmg-dur": `${hit.lifeMs}ms`,
                "--bhv-dmg-glow": dmgGlow,
                "--bhv-c1": hit.palette.primary,
                "--bhv-c2": hit.palette.secondary,
              } as CSSProperties
            }
          >
            {/* 受击闪白 + 实心高能爆心（告别空心细圈） */}
            <div className="bhv-flash" />
            <div className="bhv-core-burst" />

            {/* === 1. 近战：双道交叉锐利刀光 + 双层冲天光柱 + 星芒 + 厚壁双环冲击波 === */}
            {hit.kind === "melee" && (
              <>
                <svg className="bhv-slash" viewBox="-140 -140 280 280">
                  <path
                    className="bhv-slash__glow"
                    d="M -130,98 Q -10,-15 130,-108 Q 5,-25 -130,98 Z"
                  />
                  <path
                    className="bhv-slash__core"
                    d="M -122,92 Q -8,-12 122,-100 Q 4,-20 -122,92 Z"
                  />
                </svg>
                <svg className="bhv-slash bhv-slash--cross" viewBox="-140 -140 280 280">
                  <path
                    className="bhv-slash__glow"
                    d="M -118,-88 Q 12,10 118,92 Q -6,18 -118,-88 Z"
                  />
                  <path
                    className="bhv-slash__core"
                    d="M -110,-82 Q 10,8 110,85 Q -4,14 -110,-82 Z"
                  />
                </svg>
                <div className="bhv-pillar">
                  <i className="bhv-pillar__glow" />
                  <i className="bhv-pillar__core" />
                </div>
                <svg className="bhv-starburst" viewBox="-100 -100 200 200">
                  <polygon
                    className="bhv-starburst__spikes"
                    points="0,-96 14,-22 72,-64 26,-10 96,0 24,14 66,68 10,26 0,96 -14,22 -72,64 -26,10 -96,0 -24,-14 -66,-68 -10,-26"
                  />
                  <polygon
                    className="bhv-starburst__core"
                    points="0,-78 8,-10 78,0 8,10 0,78 -8,10 -78,0 -8,-10"
                  />
                </svg>
                <div className="bhv-ring" />
                <div className="bhv-ring-outer" />
              </>
            )}

            {/* === 2. 远程：双道高速贯通光束残影 + 命中十字穿刺闪光 + 厚壁双环 === */}
            {hit.kind === "ranged" && (
              <>
                <div className="bhv-bolt">
                  <i className="bhv-bolt__tail" />
                  <i className="bhv-bolt__head" />
                </div>
                <div className="bhv-bolt bhv-bolt--after">
                  <i className="bhv-bolt__tail" />
                  <i className="bhv-bolt__head" />
                </div>
                <svg className="bhv-pierce" viewBox="-100 -100 200 200">
                  <polygon
                    className="bhv-starburst__spikes"
                    points="0,-92 9,-12 92,0 9,12 0,92 -9,12 -92,0 -9,-12"
                  />
                  <polygon
                    className="bhv-starburst__core"
                    points="0,-62 5,-7 62,0 5,7 0,62 -5,7 -62,0 -5,-7"
                  />
                </svg>
                <div className="bhv-ring bhv-ring--compact" />
                <div className="bhv-ring-outer" />
              </>
            )}

            {/* === 3. 魔法：双层反向旋转发光几何法阵 + 元素能量光柱 + 厚壁双环 === */}
            {hit.kind === "magic" && (
              <>
                <svg className="bhv-magic-circle" viewBox="-120 -120 240 240">
                  <circle className="bhv-magic__outer" cx="0" cy="0" r="106" />
                  <circle className="bhv-magic__inner" cx="0" cy="0" r="78" strokeDasharray="10 8" />
                  <polygon className="bhv-magic__hex" points="0,-96 83,48 -83,48" />
                  <polygon className="bhv-magic__hex" points="0,96 83,-48 -83,-48" />
                </svg>
                <svg className="bhv-magic-circle bhv-magic-circle--inner" viewBox="-120 -120 240 240">
                  <circle className="bhv-magic__outer" cx="0" cy="0" r="62" strokeDasharray="14 6" />
                  <polygon className="bhv-magic__hex" points="0,-54 54,0 0,54 -54,0" />
                </svg>
                <div className="bhv-pillar bhv-pillar--magic">
                  <i className="bhv-pillar__glow" />
                  <i className="bhv-pillar__core" />
                </div>
                <svg className="bhv-starburst" viewBox="-100 -100 200 200">
                  <polygon
                    className="bhv-starburst__core"
                    points="0,-72 7,-9 72,0 7,9 0,72 -7,9 -72,0 -7,-9"
                  />
                </svg>
                <div className="bhv-ring" />
                <div className="bhv-ring-outer" />
              </>
            )}

            {/* === 超大号 SVG paint-order: stroke fill 伤害数字 + WEAK!/CRIT! + COMBO === */}
            <div className="bhv-dmg-wrap" data-big={hit.big ? "true" : undefined}>
              {(hit.isWeak || hit.isCrit) && (
                <div className="bhv-badges">
                  {hit.isWeak && <span className="bhv-badge is-weak">WEAK!</span>}
                  {hit.isCrit && <span className="bhv-badge is-crit">CRIT!</span>}
                </div>
              )}
              <svg
                className="bhv-dmg-svg"
                viewBox="0 0 680 164"
                role="img"
                aria-label={formatted}
              >
                <defs>
                  <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#ffffff" />
                    <stop offset="45%" stopColor="#ffffff" />
                    <stop offset="78%" stopColor={dmgMid} />
                    <stop offset="100%" stopColor={dmgBot} />
                  </linearGradient>
                </defs>
                <text
                  x="340"
                  y="124"
                  textAnchor="middle"
                  className="bhv-dmg-text bk-num"
                  fill={`url(#${gradId})`}
                >
                  {formatted}
                </text>
              </svg>
            </div>
          </div>
        )
      })}
    </div>
  )
})
