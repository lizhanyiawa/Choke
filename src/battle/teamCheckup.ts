import { ELEMENT_CYCLE } from "@choke/shared/battle/config"
import { skillDefFromCardSkill, type SkillDef } from "@choke/shared/skills"
import type { CardFaceData, Element } from "@choke/shared/types"

export type RoleCheckId = "tank" | "interrupt" | "heavyHit" | "breaker" | "sustain"

export type RolePresence = "field" | "bench" | "missing"

export interface RoleCheckItem {
  id: RoleCheckId
  label: string
  hint: string
  missingHint: string
  presence: RolePresence
  fieldNames: string[]
  benchNames: string[]
}

export interface TeamCheckupResult {
  roles: RoleCheckItem[]
  coveredElements: Set<Element>
  elementCounts: Map<Element, number>
}

interface RoleMatcher {
  id: RoleCheckId
  label: string
  hint: string
  missingHint: string
  match: (face: CardFaceData, skills: SkillDef[]) => boolean
}

const ROLE_MATCHERS: readonly RoleMatcher[] = [
  {
    id: "tank",
    label: "坦克承伤",
    hint: "前排有坦克时解锁 4 档 90% 手动防御，并大幅提高抗 Down 率",
    missingHint: "提醒：无坦克在场时手动防御最高仅 2 档（−40%），面对高威胁易减员",
    match: (face, skills) =>
      face.job === "tank" || skills.some((s) => !s.passive && (s.kind === "guard" || s.kind === "taunt")),
  },
  {
    id: "interrupt",
    label: "打断蓄力",
    hint: "可在敌方蓄力或准备大招时尝试打断并施加脆弱（易伤）",
    missingHint: "提醒：无法打断敌方关键行动与蓄力槽",
    match: (_face, skills) => skills.some((s) => !s.passive && s.kind === "interrupt"),
  },
  {
    id: "heavyHit",
    label: "重击破甲",
    hint: "单段倍率 ≥ 1.5× 的技能可击穿敌人的「硬壳」减伤门槛",
    missingHint: "提醒：遇到「硬壳」敌人时，低倍率伤害会被压至保底伤害",
    match: (_face, skills) =>
      skills.some(
        (s) =>
          !s.passive &&
          (s.kind === "damage" || s.kind === "interrupt" || s.kind === "debuff") &&
          (s.hits ?? 1) === 1 &&
          (s.power ?? 1) >= 1.5,
      ),
  },
  {
    id: "breaker",
    label: "破盾 / 控场",
    hint: "包含多段削弱点盾、无视弱点破盾、拆除敌方支援或控制技能",
    missingHint: "提醒：面对高护盾、强力侧面支援或高频行动敌人时节奏吃紧",
    match: (_face, skills) =>
      skills.some(
        (s) =>
          !s.passive &&
          (Boolean(s.shieldBreakAny) ||
            Boolean(s.clearEnemySupports) ||
            s.kind === "control" ||
            (s.shieldBreak ?? 0) >= 2 ||
            (s.hits ?? 1) >= 2),
      ),
  },
  {
    id: "sustain",
    label: "治疗 / 增益",
    hint: "提供全队回血、净化异常状态、复活队友或攻防增益",
    missingHint: "提醒：长线多场远征缺乏回血与净化手段",
    match: (_face, skills) =>
      skills.some((s) => s.kind === "heal" || s.kind === "buff" || Boolean(s.passive && s.regenPct)),
  },
]

function skillsOf(face: CardFaceData): SkillDef[] {
  return (face.skills ?? []).map((s) => skillDefFromCardSkill(s))
}

/**
 * 战术职能与 8 属性覆盖体检（纯函数）：
 * - 在 Prepare.tsx 中传入前排 starterFaces 与替补 benchFaces，区分「前排已有 / 仅在替补 / 全队缺失」
 * - 在 DeckPage.tsx 中传入全部预设卡（bench 传空），统计整体覆盖情况
 */
export function evaluateTeamCheckup(
  field: readonly CardFaceData[],
  bench: readonly CardFaceData[] = [],
): TeamCheckupResult {
  const fieldSkills = field.map((f) => ({ face: f, skills: skillsOf(f) }))
  const benchSkills = bench.map((f) => ({ face: f, skills: skillsOf(f) }))

  const elementCounts = new Map<Element, number>()
  const coveredElements = new Set<Element>()
  for (const el of ELEMENT_CYCLE) elementCounts.set(el, 0)

  for (const { skills } of [...fieldSkills, ...benchSkills]) {
    for (const s of skills) {
      if (s.passive) continue
      if (s.element === "physical") continue
      if (elementCounts.has(s.element)) {
        coveredElements.add(s.element)
        elementCounts.set(s.element, (elementCounts.get(s.element) ?? 0) + 1)
      }
    }
  }

  const roles: RoleCheckItem[] = ROLE_MATCHERS.map((m) => {
    const fieldNames = fieldSkills.filter(({ face, skills }) => m.match(face, skills)).map(({ face }) => face.name)
    const benchNames = benchSkills.filter(({ face, skills }) => m.match(face, skills)).map(({ face }) => face.name)
    const presence: RolePresence = fieldNames.length > 0 ? "field" : benchNames.length > 0 ? "bench" : "missing"
    return {
      id: m.id,
      label: m.label,
      hint: m.hint,
      missingHint: m.missingHint,
      presence,
      fieldNames,
      benchNames,
    }
  })

  return { roles, coveredElements, elementCounts }
}
