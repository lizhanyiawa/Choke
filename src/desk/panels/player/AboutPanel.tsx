import { Fragment, useRef, useState } from "react"
import { createPortal } from "react-dom"

import { playSfx } from "@/audio/sfx"
import { PRIVACY_POLICY } from "@/flat/login/legalDocs"
import { useModal } from "@/ui/useModal"
import { usePresence } from "@/ui/usePresence"

import { HudIcon } from "@/desk/hud/HudIcon"
import { HudSection } from "@/desk/hud/HudParts"
import "@/desk/panels/player/about-panel.css"
import { useT, translate } from "@/i18n/messages"
import { getLocale } from "@/i18n/locale"

/** vite.config.ts 从 package.json 注入 */
const VERSION = String(import.meta.env.VITE_APP_VERSION ?? "0.0.0")

const TOOLS = [
  {
    href: "/card-lab",
    get label() {
    return translate(getLocale(), "desk.player.labCardFace")
  },
    get note() {
    return translate(getLocale(), "desk.player.labCardFaceNote")
  },
  },
  {
    href: "/card-editor",
    get label() {
    return translate(getLocale(), "desk.player.labCardEditor")
  },
    get note() {
    return translate(getLocale(), "desk.player.labCardEditorNote")
  },
  },
  {
    href: "/pool-lab",
    get label() {
    return translate(getLocale(), "desk.player.labPool")
  },
    get note() {
    return translate(getLocale(), "desk.player.labPoolNote")
  },
  },
  {
    href: "/holo-lab",
    get label() {
    return translate(getLocale(), "desk.player.labHolo")
  },
    get note() {
    return translate(getLocale(), "desk.player.labHoloNote")
  },
    external: false,
  },
  // 音效实验室和战斗预览只在开发模式存在，正式版不带
  ...(import.meta.env.DEV
    ? [
        {
          href: "/battle-lab",
          get label() {
    return translate(getLocale(), "desk.player.labBattle")
  },
          get note() {
    return translate(getLocale(), "desk.player.labBattleNote")
  },
          external: false,
        },
        {
          href: "/sfx-lab",
          get label() {
    return translate(getLocale(), "desk.player.labSound")
  },
          get note() {
    return translate(getLocale(), "desk.player.labSoundNote")
  },
          external: false,
        },
      ]
    : []),
]

const CONTRIBUTORS = [
  { name: "Glimmer_Miku", get role() {
    return translate(getLocale(), "desk.player.roleDesign")
  } },
  { name: "Yqihotaru", get role() {
    return translate(getLocale(), "desk.player.roleLightTheme")
  } },
]

const POLICIES = {
  privacy: { title: PRIVACY_POLICY.title },
  terms: {
    get title() {
    return translate(getLocale(), "desk.player.playTerms")
  },
    get body() {
      return [
        translate(getLocale(), "desk.player.termsBody1"),
        translate(getLocale(), "desk.player.termsBody2"),
        translate(getLocale(), "desk.player.termsBody3"),
        translate(getLocale(), "desk.player.termsBody4"),
      ]
    },
  },
} as const

type PolicyKey = keyof typeof POLICIES

/** 和 about-panel.css 里弹层离场动画的时长一致 */
const POLICY_EXIT_MS = 170

/**
 * 关于：左边一块标识牌（Choke! 标志 + 版本铭牌），
 * 右边是项目说明、参与者、两份协议；开发模式下多一组实验页入口。
 */
export function AboutPanel() {
  const t = useT()
  /** 正在看的是哪一份；关掉之后先留着，离场动画播完前内容不能空 */
  const [policy, setPolicy] = useState<PolicyKey>("privacy")
  const [open, setOpen] = useState(false)
  const policyRef = useRef<HTMLDivElement>(null)
  const { mounted, leaving } = usePresence(open, POLICY_EXIT_MS)

  const show = (key: PolicyKey) => {
    playSfx("paper")
    setPolicy(key)
    setOpen(true)
  }
  const close = () => {
    playSfx("close")
    setOpen(false)
  }

  useModal(policyRef, { active: open, onClose: close })

  return (
    <>
      <section className="about" data-hud-backdrop>
        <div className="about-stage" data-hud-backdrop>
          <figure className="about-sign" aria-label={t("desk.player.signAria")}>
            <div className="about-sign__slab">
              {/* 暗色用浅色稿，亮色用深色稿（同登录页） */}
              <img
                className="about-sign__logo about-sign__logo--dark"
                src="/brand/choke-lockup-horizontal-light.svg"
                alt="Choke!"
              />
              <img
                className="about-sign__logo about-sign__logo--light"
                src="/brand/choke-lockup-horizontal.svg"
                alt=""
                aria-hidden
              />
              <p className="about-sign__motto">
                {t("desk.player.signTagline")}
                <br />
                {t("desk.player.signLoop")}
              </p>
            </div>
            <div className="about-sign__base">
              <span className="about-sign__plate hud-num">
                v{VERSION}
                {import.meta.env.DEV ? " DEV" : ""}
              </span>
            </div>
          </figure>
          <div className="about-policies">
            <button
              type="button"
              className="hud-btn hud-btn--sm hud-btn--ghost"
              onClick={() => show("privacy")}
            >
              {t("desk.player.privacyPolicy")}
            </button>
            <button
              type="button"
              className="hud-btn hud-btn--sm hud-btn--ghost"
              onClick={() => show("terms")}
            >
              {t("desk.player.playTerms")}
            </button>
          </div>
        </div>

        <aside className="about-aside" aria-label={t("desk.player.asideAria")}>
          <section className="about-block">
            <HudSection icon="info" title={t("desk.player.projectInfo")} />
            <p className="about-text">
              {t("desk.player.projectBlurb")}
            </p>
            <p className="about-note">
              {t("desk.player.projectDisclaimer")}
            </p>
          </section>

          <section className="about-block">
            <HudSection icon="user" title={t("desk.player.contributors")} />
            <ul className="about-people">
              {CONTRIBUTORS.map((person) => (
                <li key={person.name}>
                  <b>{person.name}</b>
                  <span>{person.role}</span>
                </li>
              ))}
            </ul>
          </section>

          {TOOLS.length > 0 && (
            <section className="about-block">
              <HudSection icon="flask" title={t("desk.player.labTools")} aside={t("desk.player.devMode")} />
              <ul className="about-tools">
                {TOOLS.map((tool) => (
                  <li key={tool.href}>
                    <a
                      className="about-tool"
                      href={tool.href}
                      target={tool.external ? "_blank" : undefined}
                      rel={tool.external ? "noreferrer" : undefined}
                    >
                      <span className="about-tool__text">
                        <b>{tool.label}</b>
                        <small>{tool.note}</small>
                      </span>
                      <HudIcon name={tool.external ? "external" : "play"} />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </section>

      {/* 挂到 body：面板有自己的定位上下文，遮罩要盖住整个桌面 */}
      {mounted &&
        createPortal(
          <div
            className={`about-policy-layer hud ${leaving ? "is-leaving" : ""}`}
            role="dialog"
            aria-modal="true"
            aria-label={POLICIES[policy].title}
            ref={policyRef}
            onClick={close}
          >
            <div
              className="about-policy-card hud-plate"
              onClick={(event) => event.stopPropagation()}
            >
              <span className="hud-chip hud-chip--pink">
                {policy === "privacy" ? "PRIVACY" : "TERMS"}
              </span>
              <b>{POLICIES[policy].title}</b>
              {policy === "privacy" ? (
                <>
                  <p>{PRIVACY_POLICY.summary}</p>
                  {PRIVACY_POLICY.sections.map((section) => (
                    <Fragment key={section.heading}>
                      <h3>{section.heading}</h3>
                      {section.body.map((line) => (
                        <p key={line}>{line}</p>
                      ))}
                    </Fragment>
                  ))}
                </>
              ) : (
                POLICIES.terms.body.map((line) => <p key={line}>{line}</p>)
              )}
              <button
                type="button"
                className="hud-btn hud-btn--primary"
                onClick={close}
              >
                {t("desk.player.gotIt")}
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  )
}
