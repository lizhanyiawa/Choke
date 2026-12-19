import { forwardRef, useEffect, useImperativeHandle, useRef } from "react"

import { reducedImpactMotion } from "./impact"

/**
 * 战斗事件特效层：classic / modern 共用。
 * 全部事件驱动：命令式生成一小撮 DOM，播完即卸载，没有常驻 rAF，也没有常驻动画。
 * 挂在 .choke-boss-zone 里（需要 position: relative 的父层），中心点由 --vfx-y 决定。
 */

export interface VfxHitInput {
  element: string
  amount: number
  /** 这一击占敌方总血量的比例 */
  ratio: number
  crit?: boolean
  weak?: boolean
  /** 这一击打空了敌人的血 */
  lethal?: boolean
}

export interface VfxHandle {
  /** 出牌前摇：属性色 Approach Circle 向圈心收拢 */
  anticipate(element: string): void
  hit(input: VfxHitInput): void
  breakShield(): void
  heal(amount: number): void
  /** 挡下伤害时的天蓝上浮字 */
  guard(text: string): void
  combo(count: number): void
  /** 重开 / 换局时清掉所有残留 */
  clear(): void
}

/** 文案里用的属性色：火红 / 冰蓝 / 风绿 / 岩金 / 光黄 / 暗紫，其余给个干净的亮色 */
const VFX_COLOR: Record<string, string> = {
  fire: "#ff5a3c",
  ice: "#6fd0ff",
  wood: "#5fe08a",
  earth: "#e0b25a",
  light: "#fff08a",
  dark: "#a67bff",
  thunder: "#ffe14d",
  metal: "#cfd8e6",
  physical: "#eef0f6",
}

const MAX_LIVE = 28

function colorOf(element: string) {
  return VFX_COLOR[element] ?? "#eef0f6"
}

type Tier = 1 | 2 | 3

function gradeOf(input: VfxHitInput): Tier {
  if (input.crit || input.lethal || input.ratio >= 0.1) return 3
  if (input.weak || input.ratio >= 0.03) return 2
  return 1
}

export const BattleVfxLayer = forwardRef<VfxHandle>(function BattleVfxLayer(_, ref) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const timers = useRef(new Set<number>())
  const live = useRef(0)
  const comboNode = useRef<HTMLDivElement | null>(null)
  const comboTimer = useRef(0)
  const shakeAnim = useRef<Animation | null>(null)

  useEffect(() => {
    const set = timers.current
    const root = rootRef.current
    return () => {
      set.forEach(id => window.clearTimeout(id))
      set.clear()
      window.clearTimeout(comboTimer.current)
      shakeAnim.current?.cancel()
      root?.replaceChildren()
    }
  }, [])

  useImperativeHandle(
    ref,
    () => {
      const later = (fn: () => void, ms: number) => {
        const id = window.setTimeout(() => {
          timers.current.delete(id)
          fn()
        }, ms)
        timers.current.add(id)
      }

      /** 生成一个短命节点，到点自毁；同屏过多时丢弃新的，防止 4× 速连击堆爆 */
      const spawn = (className: string, life: number, setup?: (node: HTMLDivElement) => void) => {
        const root = rootRef.current
        if (!root || live.current >= MAX_LIVE) return null
        const node = document.createElement("div")
        node.className = className
        setup?.(node)
        root.appendChild(node)
        live.current++
        later(() => {
          node.remove()
          live.current = Math.max(0, live.current - 1)
        }, life)
        return node
      }

      const art = () => rootRef.current?.parentElement?.querySelector<HTMLElement>(".choke-art") ?? null

      let hitToken = 0
      const artHit = (tier: Tier, hitstop: number) => {
        const el = art()
        if (!el) return
        const token = ++hitToken
        delete el.dataset.hit
        delete el.dataset.hitstop
        void el.offsetWidth
        el.dataset.hit = String(tier)
        if (hitstop > 0) {
          el.dataset.hitstop = "true"
          later(() => {
            if (token === hitToken) delete el.dataset.hitstop
          }, hitstop)
        }
        later(() => {
          if (token === hitToken) delete el.dataset.hit
        }, 340)
      }

      const shake = (tier: Tier, delay: number) => {
        const zone = rootRef.current?.parentElement
        if (!zone || reducedImpactMotion()) return
        const amp = tier === 3 ? 1.1 : tier === 2 ? 0.6 : 0.28
        const unit = (n: number) => `${(n * amp).toFixed(2)}cqw`
        const steps = tier === 3 ? 7 : tier === 2 ? 5 : 3
        const frames: Keyframe[] = [{ translate: "0 0" }]
        for (let i = 0; i < steps; i++) {
          const fade = 1 - i / (steps + 1)
          const dir = i % 2 === 0 ? 1 : -1
          frames.push({ translate: `${unit(dir * fade)} ${unit(-dir * fade * 0.5)}` })
        }
        frames.push({ translate: "0 0" })
        later(() => {
          shakeAnim.current?.cancel()
          shakeAnim.current = zone.animate(frames, { duration: 90 + steps * 34, easing: "linear" })
        }, delay)
      }

      const floatText = (
        text: string,
        opts: {
          cls: string
          color?: string
          sub?: string
          offsetX?: number
          offsetY?: number
          life?: number
          pop?: boolean
        },
      ) => {
        const life = opts.life ?? 900
        const reduced = reducedImpactMotion()
        spawn(`choke-vfx-text ${opts.cls}`, life + 40, node => {
          if (opts.color) node.style.setProperty("--c", opts.color)
          node.style.setProperty("--ox", `${opts.offsetX ?? 0}cqw`)
          node.style.setProperty("--oy", `${opts.offsetY ?? 0}cqw`)
          const b = document.createElement("b")
          b.textContent = text
          node.appendChild(b)
          if (opts.sub) {
            const em = document.createElement("em")
            em.textContent = opts.sub
            node.appendChild(em)
          }
          const rise = opts.pop ? -2.6 : -4.4
          const from = reduced ? 1 : opts.pop ? 1.8 : 1
          node.animate(
            [
              { opacity: 0, transform: `translate(-50%, -50%) scale(${from})` },
              {
                offset: 0.16,
                opacity: 1,
                transform: "translate(-50%, -50%) scale(1)",
                easing: "ease-out",
              },
              { offset: 0.7, opacity: 1, transform: `translate(-50%, calc(-50% + ${rise * 0.45}cqw)) scale(1)` },
              { opacity: 0, transform: `translate(-50%, calc(-50% + ${rise}cqw)) scale(0.96)` },
            ],
            {
              duration: life,
              easing: opts.pop ? "cubic-bezier(0.2, 1.7, 0.4, 1)" : "ease-out",
              fill: "forwards",
            },
          )
        })
      }

      /** 同时飘着几个伤害数字：错开位置，连击时不叠成一团 */
      let dmgLive = 0

      return {
        anticipate(element) {
          spawn("choke-vfx-approach", 360, node => {
            node.style.setProperty("--c", colorOf(element))
            node.innerHTML = "<i></i><i></i><u></u>"
          })
        },

        hit(input) {
          const tier = gradeOf(input)
          const color = colorOf(input.element)
          const reduced = reducedImpactMotion()
          const hitstop = reduced ? 0 : tier === 3 ? 70 : tier === 2 ? 40 : 0

          spawn("choke-vfx-hit", 560, node => {
            node.dataset.tier = String(tier)
            node.style.setProperty("--c", color)
            node.style.setProperty("--jx", `${((Math.random() - 0.5) * 7).toFixed(2)}cqw`)
            node.style.setProperty("--rot", `${(-34 + Math.random() * 20).toFixed(1)}deg`)
            const sparks = tier === 3 ? 8 : tier === 2 ? 6 : 4
            let html = '<i class="ring"></i><i class="slash"></i>'
            if (tier >= 2) html += '<i class="rays"></i>'
            for (let i = 0; i < sparks; i++) {
              const a = (360 / sparks) * i + Math.random() * 40
              const d = 4 + Math.random() * (tier === 3 ? 9 : 6)
              html += `<s style="--a:${a.toFixed(0)}deg;--d:${d.toFixed(1)}cqw"></s>`
            }
            node.innerHTML = html
          })

          if (tier === 3 && !reduced) {
            const ms = input.lethal ? 90 : 70
            spawn("choke-vfx-flash", ms + 20, node => {
              node.style.animationDuration = `${ms}ms`
            })
          } else if (tier === 2 && !reduced) {
            spawn("choke-vfx-flash choke-vfx-flash--soft", 70, node => {
              node.style.setProperty("--c", color)
            })
          }

          if (!reduced) artHit(tier, hitstop)
          shake(tier, hitstop)

          const n = dmgLive
          dmgLive++
          later(() => {
            dmgLive = Math.max(0, dmgLive - 1)
          }, 900)
          const side = n % 2 === 0 ? 1 : -1
          const cls = input.crit ? "is-crit" : input.weak ? "is-weak" : "is-normal"
          floatText(input.amount.toLocaleString("en-US"), {
            cls,
            sub: input.crit ? "CRIT!" : input.weak ? "WEAK!" : undefined,
            offsetX: side * Math.ceil(n / 2) * 6,
            offsetY: -(n % 3) * 2.4,
            pop: true,
            life: 960,
          })
        },

        breakShield() {
          spawn("choke-vfx-break", 1000, node => {
            node.innerHTML = "<b>BREAK!</b><i></i>"
          })
          if (!reducedImpactMotion()) {
            spawn("choke-vfx-flash", 110, node => {
              node.style.animationDuration = "90ms"
            })
            artHit(3, 70)
            shake(3, 70)
          }
        },

        heal(amount) {
          floatText(`+${amount.toLocaleString("en-US")}`, { cls: "is-heal", offsetY: 16, life: 1000 })
        },

        guard(text) {
          floatText(text, { cls: "is-guard", offsetY: 14, offsetX: -6, life: 900 })
        },

        combo(count) {
          const root = rootRef.current
          if (!root || count < 1) return
          let node = comboNode.current
          if (!node || !node.isConnected) {
            node = document.createElement("div")
            node.className = "choke-vfx-combo"
            root.appendChild(node)
            comboNode.current = node
          }
          node.dataset.tier = count >= 5 ? "5" : count >= 2 ? "2" : "1"
          node.innerHTML = `<b>${count}<small>x</small></b><span>COMBO!</span>`
          node.style.opacity = "1"
          if (!reducedImpactMotion()) {
            node.animate(
              [
                { transform: "rotate(-6deg) scale(1.38)" },
                { transform: "rotate(-6deg) scale(1)" },
              ],
              { duration: 240, easing: "cubic-bezier(0.2, 1.8, 0.4, 1)" },
            )
          }
          window.clearTimeout(comboTimer.current)
          comboTimer.current = window.setTimeout(() => {
            const cur = comboNode.current
            if (!cur) return
            cur.style.opacity = "0"
            comboTimer.current = window.setTimeout(() => {
              cur.remove()
              if (comboNode.current === cur) comboNode.current = null
            }, 320)
          }, 1700)
        },

        clear() {
          timers.current.forEach(id => window.clearTimeout(id))
          timers.current.clear()
          window.clearTimeout(comboTimer.current)
          comboNode.current = null
          live.current = 0
          shakeAnim.current?.cancel()
          rootRef.current?.replaceChildren()
        },
      }
    },
    [],
  )

  return <div className="choke-vfx" ref={rootRef} aria-hidden />
})
