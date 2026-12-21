import { useLayoutEffect, useRef, useState, type CSSProperties } from "react"
import { createPortal } from "react-dom"

import { playSfx } from "@/audio/sfx"
import { useModal } from "@/ui/useModal"
import { TRAITS } from "@choke/shared/content"
import { TRAIT_IDS, type TraitId } from "@choke/shared/traits"
import { HudIcon } from "@/desk/hud/HudIcon"
import "@/desk/hud/hud.css"
import "./mystery-questionnaire.css"
import { useT, translate } from "@/i18n/messages"
import { getLocale } from "@/i18n/locale"

export interface HeroPrefs {
  job: "tank" | "warrior" | "mage" | "support"
  style: "attack" | "defend" | "support" | "control"
  mode: "active" | "balanced" | "passive"
  /** 第 4 题：认领的特质，会覆写全服所有你的卡牌特质 */
  trait: TraitId
}

interface Option {
  value: string
  label: string
  detail?: string
}

const QUESTIONS: { title: string; options: Option[] }[] = [
  {
    get title() {
    return translate(getLocale(), "desk.cards.qPosition")
  },
    options: [
      { value: "tank", get label() {
    return translate(getLocale(), "desk.cards.jobTank")
  } },
      { value: "warrior", get label() {
    return translate(getLocale(), "desk.cards.jobWarrior")
  } },
      { value: "mage", get label() {
    return translate(getLocale(), "desk.cards.jobMage")
  } },
      { value: "support", get label() {
    return translate(getLocale(), "desk.cards.jobSupport")
  } },
    ],
  },
  {
    get title() {
    return translate(getLocale(), "desk.cards.qSkillRole")
  },
    options: [
      { value: "attack", get label() {
    return translate(getLocale(), "desk.cards.roleDamage")
  } },
      { value: "defend", get label() {
    return translate(getLocale(), "desk.cards.roleHold")
  } },
      { value: "support", get label() {
    return translate(getLocale(), "desk.cards.roleSupport")
  } },
      { value: "control", get label() {
    return translate(getLocale(), "desk.cards.roleControl")
  } },
    ],
  },
  {
    get title() {
    return translate(getLocale(), "desk.cards.qSkillKind")
  },
    options: [
      { value: "active", get label() {
    return translate(getLocale(), "desk.cards.kindActive")
  } },
      { value: "balanced", get label() {
    return translate(getLocale(), "desk.cards.kindBalanced")
  } },
      { value: "passive", get label() {
    return translate(getLocale(), "desk.cards.kindPassive")
  } },
    ],
  },
  {
    get title() {
    return translate(getLocale(), "desk.cards.qPlayerType")
  },
    options: TRAIT_IDS.map((id) => ({
      value: id,
      label: TRAITS[id].name,
      detail: `${TRAITS[id].quip}｜${TRAITS[id].effect}`,
    })),
  },
]

interface Props {
  onSubmit: (prefs: HeroPrefs) => Promise<void>
  onClose: () => void
  onError?: (message: string) => void
  /** 桌面用 HUD 玻璃皮肤；Flat UI 不传 */
  hud?: boolean
}

const FIELDS = ["job", "style", "mode", "trait"] as const

export function MysteryQuestionnaire({ onSubmit, onClose, onError, hud = false }: Props) {
  const t = useT()
  const [step, setStep] = useState(0)
  const [answers, setAnswers] = useState<Partial<Record<(typeof FIELDS)[number], string>>>({})
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const pending = useRef(false)
  const mounted = useRef(false)
  const modalRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  useModal(modalRef, { onClose: () => { if (!pending.current) onClose() } })

  async function submit() {
    if (pending.current || !answers.job || !answers.style || !answers.mode || !answers.trait) return
    pending.current = true
    setOpening(true)
    setError(null)
    try {
      await onSubmit({ job: answers.job as HeroPrefs["job"], style: answers.style as HeroPrefs["style"], mode: answers.mode as HeroPrefs["mode"], trait: answers.trait as TraitId })
      if (mounted.current) onClose()
    } catch (reason) {
      if (!mounted.current) return
      const message = reason instanceof Error ? reason.message : t("desk.cards.openFailed")
      playSfx("error")
      setError(message)
      onError?.(message)
    } finally {
      pending.current = false
      if (mounted.current) setOpening(false)
    }
  }

  const question = QUESTIONS[step]!
  const field = FIELDS[step]!
  const picked = answers[field]
  if (hud) {
    return createPortal(
      <div className="backpack-modal hud is-hud" role="dialog" aria-modal="true" aria-label={t("desk.cards.dialogAria")} ref={modalRef}>
        <div className="backpack-modal__panel">
          <div className="backpack-modal__head">
            <span className="backpack-modal__step">{t("desk.cards.stepTitle", { step: step + 1, length: QUESTIONS.length })}</span>
            <button type="button" className="hud-icon-btn hud-icon-btn--sm" onClick={onClose} disabled={opening} aria-label={t("desk.cards.close")}>
              <HudIcon name="close" />
            </button>
          </div>
          <div className="hud-meter" aria-hidden>
            <i style={{ width: `${((step + 1) / QUESTIONS.length) * 100}%` }} />
          </div>
          <h3>{question.title}</h3>
          <div className="backpack-modal__options">
            {question.options.map((option) => (
              <button
                type="button"
                key={option.value}
                aria-pressed={picked === option.value}
                disabled={opening}
                onClick={() => {
                  playSfx("tick")
                  setAnswers((current) => ({ ...current, [field]: option.value }))
                }}
              >
                {option.label}
              </button>
            ))}
          </div>
          {error && <p className="backpack-modal__error" role="alert">{error}</p>}
          <div className="backpack-modal__actions">
            <button type="button" className="hud-btn hud-btn--ghost" onClick={() => setStep(step - 1)} disabled={step === 0 || opening}>{t("desk.cards.prevStep")}</button>
            {step < QUESTIONS.length - 1 ? (
              <button type="button" className="hud-btn hud-btn--primary" onClick={() => setStep(step + 1)} disabled={!picked}>{t("desk.cards.nextStep")}</button>
            ) : (
              <button type="button" className="hud-btn hud-btn--primary" onClick={() => void submit()} disabled={opening || !picked}>
                {opening ? t("desk.cards.opening") : t("desk.cards.openPack")}
              </button>
            )}
          </div>
        </div>
      </div>,
      document.body,
    )
  }

  return createPortal(
    <div className="backpack-modal" role="dialog" aria-modal="true" aria-label={t("desk.cards.dialogAria")} ref={modalRef}>
      <div className="backpack-modal__panel">
        <div className="backpack-modal__head">
          <span className="bk-label">{t("desk.cards.stepShort", { step: step + 1, length: QUESTIONS.length })}</span>
          <button type="button" className="bk-btn bk-btn--ghost bk-btn--sm" onClick={onClose} disabled={opening} aria-label={t("desk.cards.close")}>×</button>
        </div>
        <div className="bk-bar" style={{ "--p": ((step + 1) / QUESTIONS.length) * 100 } as CSSProperties} aria-hidden><i /></div>
        <h3>{question.title}</h3>
        <div className="backpack-modal__options">
          {question.options.map((option) => (
            <button
              type="button"
              key={option.value}
              aria-pressed={picked === option.value}
              disabled={opening}
              onClick={() => {
                playSfx("tick")
                setAnswers((current) => ({ ...current, [field]: option.value }))
              }}
            >
              {option.label}
              {option.detail && <small className="bk-note"> {option.detail}</small>}
            </button>
          ))}
        </div>
        {error && <p className="bk-note bk-error" role="alert">{error}</p>}
        <div className="backpack-modal__actions">
          <button type="button" className="bk-btn bk-btn--ghost" onClick={() => setStep(step - 1)} disabled={step === 0 || opening}>{t("desk.cards.prevStep")}</button>
          {step < QUESTIONS.length - 1 ? (
            <button type="button" className="bk-btn bk-btn--main" onClick={() => setStep(step + 1)} disabled={!picked}>{t("desk.cards.nextStep")}</button>
          ) : (
            <button type="button" className="bk-btn bk-btn--main" onClick={() => void submit()} disabled={opening || !picked}>
              {opening ? t("desk.cards.opening") : t("desk.cards.openPack")}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
