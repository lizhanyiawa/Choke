import { useState } from "react"

import { playSfx } from "@/audio/sfx"
import { HudIcon } from "@/desk/hud/HudIcon"
import { HudSection } from "@/desk/hud/HudParts"
import {
  SUPPORT_DATA,
  type SupportChannelId,
} from "@/desk/panels/player/support-data"
import "@/desk/panels/player/support-panel.css"

/**
 * 独立的支持与账单公开界面：
 * - 左栏：本月固定支出 KPI、进度条与无边框账单明细、非盈利说明
 * - 右栏：微信赞赏 / 支付宝 / 爱发电 通道切换与占位二维码
 */
export function SupportPanel() {
  const [channelId, setChannelId] = useState<SupportChannelId>("wechat")

  const totalMonthlyCny = SUPPORT_DATA.bills.reduce(
    (sum, item) => sum + item.monthlyCny,
    0
  )
  const receivedCny = SUPPORT_DATA.receivedMonthlyCny
  const coverRatio =
    totalMonthlyCny > 0 ? Math.min(1, Math.max(0, receivedCny / totalMonthlyCny)) : 0
  const coverPercent = Math.round(coverRatio * 100)

  const activeChannel =
    SUPPORT_DATA.channels.find((ch) => ch.id === channelId) ??
    SUPPORT_DATA.channels[0]

  const switchChannel = (next: SupportChannelId) => {
    if (next === channelId) return
    playSfx("tab")
    setChannelId(next)
  }

  return (
    <section className="sup" aria-label="支持与账单公开">
      {/* 左栏：账单公开 */}
      <div className="sup-ledger">
        <div className="sup-head">
          <span className="sup-badge">{SUPPORT_DATA.stageLabel}</span>
          <span className="sup-updated">更新：{SUPPORT_DATA.updatedAt}</span>
        </div>

        <div className="sup-kpi" aria-label="本月收支概览">
          <div className="sup-kpi__row">
            <div className="sup-kpi__stat">
              <span className="sup-kpi__label">本月固定支出（占位）</span>
              <strong className="sup-kpi__value hud-num">¥{totalMonthlyCny}</strong>
            </div>
            <div className="sup-kpi__stat sup-kpi__stat--right">
              <span className="sup-kpi__label">本月已获支持</span>
              <strong className="sup-kpi__value sup-kpi__value--accent hud-num">
                ¥{receivedCny}
              </strong>
            </div>
          </div>
          <div
            className="sup-progress"
            role="progressbar"
            aria-valuenow={coverPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="本月成本覆盖进度"
          >
            <div
              className="sup-progress__fill"
              style={{ width: `${coverPercent}%` }}
            />
          </div>
          <p className="sup-kpi__sub hud-num">
            当前覆盖 {coverPercent}% · 仅用于抵扣域名、服务器与 AI 工具订阅费用
          </p>
        </div>

        <div className="sup-bills">
          <HudSection
            icon="ledger"
            title="运维账单明细"
            aside="月均折算"
          />
          <ul className="sup-bill-list">
            {SUPPORT_DATA.bills.map((bill) => (
              <li key={bill.id} className="sup-bill-row">
                <div className="sup-bill-row__main">
                  <b>{bill.name}</b>
                  <small>{bill.note}</small>
                </div>
                <span className="sup-bill-row__cycle">{bill.cycle}</span>
                <strong className="sup-bill-row__amount hud-num">
                  ¥{bill.monthlyCny}
                </strong>
              </li>
            ))}
          </ul>
        </div>

        <p className="sup-disclaimer">
          Choke! 目前处于 Alpha 内测阶段，为面向 osu! 社区的非盈利同人项目。所有支持均为纯自愿赠与，
          <strong>不提供任何游戏内道具、抽卡资源、特权或数值加成</strong>。
        </p>
      </div>

      {/* 右栏：通道切换与扫码区 */}
      <aside className="sup-pay" aria-label="支持通道">
        <HudSection icon="heart" title="请作者喝杯奶茶" />

        <div className="sup-tabs" role="tablist" aria-label="选择支持方式">
          {SUPPORT_DATA.channels.map((ch) => {
            const active = ch.id === channelId
            return (
              <button
                key={ch.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`sup-tab ${active ? "is-active" : ""}`}
                onClick={() => switchChannel(ch.id)}
              >
                {ch.label}
              </button>
            )
          })}
        </div>

        <div className="sup-channel-body" role="tabpanel">
          {activeChannel.id === "afdian" ? (
            <div className="sup-afdian">
              <div className="sup-afdian__icon" aria-hidden>
                <HudIcon name="heart" />
              </div>
              <b>{activeChannel.url ? "前往爱发电主页" : "爱发电页面筹备中"}</b>
              <p>{activeChannel.hint}</p>
              {activeChannel.url ? (
                <a
                  className="hud-btn"
                  href={activeChannel.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  打开爱发电
                  <HudIcon name="external" />
                </a>
              ) : (
                <span className="sup-placeholder-tag">暂未开通 · 敬请期待</span>
              )}
            </div>
          ) : (
            <div className="sup-qr">
              <div className="sup-qr__frame">
                {activeChannel.qrSrc ? (
                  <img
                    className="sup-qr__img"
                    src={activeChannel.qrSrc}
                    alt={`${activeChannel.label}二维码`}
                  />
                ) : (
                  <div className="sup-qr__placeholder" aria-label="二维码占位">
                    <svg viewBox="0 0 80 80" fill="none" aria-hidden>
                      <rect x="6" y="6" width="24" height="24" rx="4" stroke="currentColor" strokeWidth="3" />
                      <rect x="13" y="13" width="10" height="10" rx="1.5" fill="currentColor" />
                      <rect x="50" y="6" width="24" height="24" rx="4" stroke="currentColor" strokeWidth="3" />
                      <rect x="57" y="13" width="10" height="10" rx="1.5" fill="currentColor" />
                      <rect x="6" y="50" width="24" height="24" rx="4" stroke="currentColor" strokeWidth="3" />
                      <rect x="13" y="57" width="10" height="10" rx="1.5" fill="currentColor" />
                      <path
                        d="M38 10h6v10h-6zM38 28h6v6h-6zM10 38h14v6H10zM32 38h16v6H32zM56 38h14v6H56zM38 50h12v6H38zM56 50h14v12H56zM38 64h10v10H38zM56 68h14v6H56z"
                        fill="currentColor"
                        opacity="0.7"
                      />
                    </svg>
                    <span>{activeChannel.label}（占位）</span>
                  </div>
                )}
              </div>
              <p className="sup-qr__hint">{activeChannel.hint}</p>
            </div>
          )}
        </div>
      </aside>
    </section>
  )
}
