import { Fragment, type ReactNode } from "react"

import { autoDescribeSkill, describeSkillEffects } from "@choke/shared/skill-check"
import { skillAttackStat, type SkillDef, type SkillEffect } from "@choke/shared/skills"

/** 全局语义色：HP 绿 / ATK 红 / DEF 灰蓝 / INT 紫 / 增幅金（深浅主题的具体色值在 card-skills.css） */
export type SkillTone = "hp" | "atk" | "def" | "int" | "boost"

/*
 * 捕获组依次是：
 * 1 伤害短语（150% 火伤害打 2 次，按技能吃 ATK / INT 上色）
 * 2 增幅  3 防御  4 智力  5 攻击  6 生命
 * 7 泛指的「伤害」（按技能吃 ATK / INT 上色）
 * 8 数值（带 % 或带正负号），颜色跟着它前面最近的属性词
 * 顺序就是优先级：「受到的伤害」「物理伤害」要先于泛指的「伤害」被吃掉。
 */
const TOKEN =
  /(\d+(?:\.\d+)?%\s?[^\s·；，（）【】+−-]{0,4}?伤害(?:打\d+次)?)|(BOOST|Boost|必杀|暴击|连击|Combo|增幅)|(受到的伤害|DEF|防御|护盾|减伤)|(INT|智力|法术|元素)|(ATK|攻击|物理伤害)|(HP|生命|治疗|回复|救醒)|(伤害)|([+−-]\d+(?:\.\d+)?%?|\d+(?:\.\d+)?%)/g

const GROUP_TONE: Array<SkillTone | "damage" | "number"> = [
  "damage",
  "boost",
  "def",
  "int",
  "atk",
  "hp",
  "damage",
  "number",
]

/** 把自动描述压成更直观的短句：多段伤害写成「150% 火伤害打 2 次」，持续回合并进「 · N 回合」 */
function compact(text: string): string {
  return text
    .replace(/(\d+) 段，每段造成 (\d+(?:\.\d+)?%) ?(\S*?)伤害/g, "$2$3伤害打$1次")
    .replace(/，持续 (\d+) 回合/g, " · $1 回合")
}

/** 技能的具体数值描述（以 shared 的字段为准，不看手写文案），分句用「；」连接 */
export function skillNumbersText(def: SkillDef): string {
  return compact(autoDescribeSkill(def))
}

/** 命名效果（支援、附带效果）里没被主描述覆盖的那些 */
export function skillExtraEffects(def: SkillDef, mainText: string): SkillEffect[] {
  return describeSkillEffects(def).filter((e) => !mainText.includes(e.description))
}

/** 这个技能的伤害按 ATK / INT 结算吗（决定要不要显示关联属性小标） */
export function skillScalesWithStat(def: SkillDef): boolean {
  if (def.passive) return false
  if (def.kind === "damage" || def.kind === "interrupt") return true
  return (def.kind === "control" || def.kind === "debuff") && (def.power ?? 0) > 0
}

function renderClause(clause: string, damageTone: SkillTone, keyPrefix: string): ReactNode[] {
  const out: ReactNode[] = []
  let cursor = 0
  let lastTone: SkillTone | null = null
  let i = 0
  for (const m of clause.matchAll(TOKEN)) {
    const at = m.index ?? 0
    if (at > cursor) out.push(clause.slice(cursor, at))
    const group = m.findIndex((g, idx) => idx > 0 && g !== undefined)
    const kind = GROUP_TONE[group - 1]
    let tone: SkillTone | null
    if (kind === "number") {
      tone = lastTone
    } else {
      tone = kind === "damage" ? damageTone : kind
      lastTone = tone
    }
    out.push(
      <b key={`${keyPrefix}-${i}`} className={`card-sk__t${tone ? ` card-sk__t--${tone}` : ""}`}>
        {m[0]}
      </b>,
    )
    i += 1
    cursor = at + m[0].length
  }
  if (cursor < clause.length) out.push(clause.slice(cursor))
  return out
}

/** 数值与属性词按语义色加粗；纯 React 节点，不用 innerHTML */
export function RichSkillText({ text, def }: { text: string; def?: SkillDef }) {
  const damageTone: SkillTone = def && skillAttackStat(def) === "int" ? "int" : "atk"
  return (
    <>
      {text
        .split("；")
        .filter(Boolean)
        .map((clause, i) => (
          <Fragment key={i}>
            {i > 0 && (
              <span className="card-sk__dot" aria-hidden>
                {" · "}
              </span>
            )}
            {renderClause(clause, damageTone, String(i))}
          </Fragment>
        ))}
    </>
  )
}
