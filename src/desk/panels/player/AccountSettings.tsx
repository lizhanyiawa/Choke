import type { CSSProperties } from "react"

import { playSfx, setSfxVolume, toggleSfxMute } from "@/audio/sfx"
import { useSfxVolume } from "@/audio/useSfxVolume"
import { useTheme } from "@/components/theme-provider"
import { HudIcon } from "@/desk/hud/HudIcon"
import { HudSection } from "@/desk/hud/HudParts"
import { useTelemetryOptOut } from "@/telemetry"
import { useT, translate } from "@/i18n/messages"
import { getLocale } from "@/i18n/locale"

const THEMES = [
  { id: "dark", get label() {
    return translate(getLocale(), "desk.player.themeDark")
  } },
  { id: "light", get label() {
    return translate(getLocale(), "desk.player.themeLight")
  } },
  { id: "system", get label() {
    return translate(getLocale(), "desk.player.themeSystem")
  } },
] as const

/** 账号里的设置：外观和音效音量。顶栏的亮色键、静音键改的是同一份 */
export function AccountSettings() {
  const t = useT()
  const { theme, setTheme } = useTheme()
  const volume = useSfxVolume()
  const percent = Math.round(volume * 100)
  const muted = volume === 0
  const [telemetryOptOut, setTelemetryOptOut] = useTelemetryOptOut()

  return (
    <section className="acct-sec">
      <HudSection icon="gear" title={t("desk.player.settings")} />
      <div className="acct-set">
        <span className="acct-set__label">{t("desk.player.appearance")}</span>
        <div className="hud-seg hud-seg--sm" role="group" aria-label={t("desk.player.appearance")}>
          {THEMES.map((each) => (
            <button
              key={each.id}
              type="button"
              aria-pressed={theme === each.id}
              onClick={() => setTheme(each.id)}
              data-sfx="toggle"
            >
              {each.label}
            </button>
          ))}
        </div>
      </div>
      <div className="acct-set">
        <span className="acct-set__label">{t("desk.player.sound")}</span>
        <button
          type="button"
          className="hud-btn hud-btn--sm acct-mute"
          onClick={toggleSfxMute}
          aria-pressed={muted}
          aria-label={muted ? t("desk.player.unmute") : t("desk.player.mute")}
          title={muted ? t("desk.player.mutedHint") : t("desk.player.mute")}
          data-sfx="none"
        >
          <HudIcon name={muted ? "volume-off" : "volume"} />
        </button>
        <input
          type="range"
          className="acct-range"
          min={0}
          max={100}
          step={5}
          value={percent}
          aria-label={t("desk.player.soundVolume")}
          aria-valuetext={`${percent}%`}
          style={{ "--p": `${percent}%` } as CSSProperties}
          onChange={(event) => setSfxVolume(Number(event.target.value) / 100)}
          // 松手响一下，听听现在多大声
          onPointerUp={() => playSfx("tick")}
          onKeyUp={() => playSfx("tick")}
        />
        <b className="acct-set__value hud-num">
          {muted ? t("desk.player.mute") : `${percent}%`}
        </b>
      </div>
      <div className="acct-set">
        <span className="acct-set__label">{t("desk.player.telemetry")}</span>
        <div className="hud-seg hud-seg--sm" role="group" aria-label={t("desk.player.telemetry")}>
          <button type="button" aria-pressed={!telemetryOptOut} onClick={() => setTelemetryOptOut(false)} data-sfx="toggle">
            {t("desk.player.telemetryOn")}
          </button>
          <button type="button" aria-pressed={telemetryOptOut} onClick={() => setTelemetryOptOut(true)} data-sfx="toggle">
            {t("desk.player.telemetryOff")}
          </button>
        </div>
      </div>
    </section>
  )
}
