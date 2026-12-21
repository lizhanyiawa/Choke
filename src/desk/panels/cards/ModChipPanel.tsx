import { useCallback, useEffect, useState } from "react"
import { LuTrash2 } from "react-icons/lu"

import { marketListingFees } from "@choke/shared/economy"
import { MOD_SLOT_COUNT } from "@choke/shared/mod-chips/rules"
import type { ModChipListingView, ModChipView } from "@choke/shared/mod-chips/view"

import {
  buyModChipListing,
  dismantleModChip,
  fetchModChipListings,
  fetchModChips,
  listModChip,
  setModSlots,
  unlistModChip,
  upgradeModChip,
} from "@/desk/session/api"
import { useT, translate } from "@/i18n/messages"
import { getLocale } from "@/i18n/locale"

const MOD_NAME: Record<string, string> = {
  get DT() {
    return translate(getLocale(), "desk.cards.modDt")
  },
  get HD() {
    return translate(getLocale(), "desk.cards.modHd")
  },
  get HR() {
    return translate(getLocale(), "desk.cards.modHr")
  },
  get EZ() {
    return translate(getLocale(), "desk.cards.modEz")
  },
  get NF() {
    return translate(getLocale(), "desk.cards.modNf")
  },
  get SD() {
    return translate(getLocale(), "desk.cards.modSd")
  },
  get FL() {
    return translate(getLocale(), "desk.cards.modFl")
  },
}

const SUB_NAME: Record<string, string> = {
  get atk() {
    return translate(getLocale(), "desk.cards.statAtk")
  },
  get int() {
    return translate(getLocale(), "desk.cards.statInt")
  },
  get def() {
    return translate(getLocale(), "desk.cards.statDef")
  },
  get hp() {
    return translate(getLocale(), "desk.cards.statHp")
  },
  get crit() {
    return translate(getLocale(), "desk.cards.statCrit")
  },
  get critDmg() {
    return translate(getLocale(), "desk.cards.critDamage")
  },
  get upkeep() {
    return translate(getLocale(), "desk.cards.statUpkeep")
  },
  get interrupt() {
    return translate(getLocale(), "desk.cards.partInterrupt")
  },
  get pen() {
    return translate(getLocale(), "desk.cards.statPen")
  },
}

function errorText(err: unknown) {
  return err instanceof Error ? err.message : translate(getLocale(), "desk.cards.opFailed")
}

function chipTitle(chip: ModChipView) {
  return `${chip.kind} ${MOD_NAME[chip.kind] ?? ""} · ${"★".repeat(chip.stars)} · Lv ${chip.level}/${chip.maxLevel}${chip.bound ? translate(getLocale(), "desk.cards.boundSuffix") : ""}`
}

function chipStatus(chip: ModChipView, userCardId: number) {
  if (chip.equipped) return chip.equipped.userCardId === userCardId ? translate(getLocale(), "desk.cards.equippedHere") : translate(getLocale(), "desk.cards.equippedElsewhere")
  if (chip.listed) return translate(getLocale(), "desk.cards.listedOnMarket")
  return translate(getLocale(), "desk.cards.idle")
}

export function ModChipPanel({
  userId,
  userCardId,
  onChanged,
}: {
  userId: string
  userCardId: number
  onChanged?: () => void
}) {
  const t = useT()
  const [chips, setChips] = useState<ModChipView[]>([])
  const [material, setMaterial] = useState(0)
  const [listings, setListings] = useState<ModChipListingView[]>([])
  const [slots, setSlots] = useState<(number | null)[]>(() => Array.from({ length: MOD_SLOT_COUNT }, () => null))
  const [prices, setPrices] = useState<Record<number, string>>({})
  const [busy, setBusy] = useState(false)
  // 读完之前不显示「还没有芯片」，免得把加载中 / 读取失败说成空背包
  const [loaded, setLoaded] = useState<"loading" | "ready" | "error">("loading")
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)

  const load = useCallback(
    () =>
      Promise.all([fetchModChips(userId), fetchModChipListings()]).then(([payload, market]) => {
        setChips(payload.chips)
        setMaterial(payload.material)
        setLoaded("ready")
        setListings(market)
        setSlots(
          Array.from({ length: MOD_SLOT_COUNT }, (_, slot) => {
            const here = payload.chips.find((c) => c.equipped?.userCardId === userCardId && c.equipped.slot === slot)
            return here?.id ?? null
          }),
        )
      }),
    [userId, userCardId],
  )

  useEffect(() => {
    load().catch((err: unknown) => {
      setLoaded((prev) => (prev === "ready" ? prev : "error"))
      setMessage({ text: errorText(err), error: true })
    })
  }, [load])

  const run = async (text: string, action: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true)
    setMessage(null)
    try {
      await action()
      await load()
      onChanged?.()
      setMessage({ text, error: false })
    } catch (err) {
      setMessage({ text: errorText(err), error: true })
    } finally {
      setBusy(false)
    }
  }

  // 能放进这张卡的槽：没挂单，且没装在别的卡上（或者就装在这张卡上）
  const selectable = chips.filter((c) => !c.listed && (!c.equipped || c.equipped.userCardId === userCardId))
  const optionsFor = (index: number) =>
    selectable.filter((c) => c.id === slots[index] || !slots.includes(c.id))

  const forSale = listings.filter((l) => l.sellerId !== userId)

  return (
    <div className="bk-box" style={{ display: "grid", gap: 10 }}>
      <div className="bk-label">{t("desk.cards.chipsTitle", { material })}</div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {slots.map((value, index) => (
          <label key={index} style={{ display: "grid", gap: 4 }}>
            <span className="bk-label">{t("desk.cards.slotN", { index: index + 1 })}</span>
            <select
              className="bk-input"
              value={value ?? ""}
              disabled={busy}
              onChange={(event) => {
                const next = event.target.value ? Number(event.target.value) : null
                setSlots((prev) => prev.map((v, i) => (i === index ? next : v)))
              }}
            >
              <option value="">{t("desk.cards.slotEmpty")}</option>
              {optionsFor(index).map((c) => (
                <option key={c.id} value={c.id}>
                  {chipTitle(c)}
                </option>
              ))}
            </select>
          </label>
        ))}
        <button
          type="button"
          className="bk-btn bk-btn--sm bk-btn--main"
          disabled={busy}
          onClick={() => void run(t("desk.cards.slotsSaved"), () => setModSlots(userId, userCardId, slots))}
        >
          {t("desk.cards.saveSlots")}
        </button>
      </div>

      {loaded === "loading" ? (
        <p className="bk-label">{t("desk.cards.loadingChips")}</p>
      ) : loaded === "error" ? (
        <p className="bk-label">{t("desk.cards.chipsLoadFail")}</p>
      ) : chips.length === 0 ? (
        <p className="bk-label">{t("desk.cards.noChips")}</p>
      ) : (
        <ul style={{ display: "grid", gap: 8, listStyle: "none", padding: 0, margin: 0 }}>
          {chips.map((chip) => (
            <li key={chip.id} className="bk-box" style={{ display: "grid", gap: 4 }}>
              <div>{chipTitle(chip)}</div>
              <div className="bk-label" style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                {chip.subs.map((sub) => (
                  <span key={sub.stat}>
                    {SUB_NAME[sub.stat] ?? sub.stat} +{(sub.value * 100).toFixed(1)}%
                  </span>
                ))}
                <span>{chipStatus(chip, userCardId)}</span>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                {chip.upgrade && !chip.listed && (
                  <button
                    type="button"
                    className="bk-btn bk-btn--sm"
                    disabled={busy}
                    onClick={() => void run(t("desk.cards.upgraded"), () => upgradeModChip(userId, chip.id))}
                  >
                    {t("desk.cards.upgradeCost", { coins: chip.upgrade.coins, material: chip.upgrade.material })}
                  </button>
                )}
                {!chip.equipped && !chip.listed && (
                  <button
                    type="button"
                    className="bk-btn bk-btn--sm"
                    disabled={busy}
                    onClick={() => void run(t("desk.cards.chipDismantled", { dismantleMaterial: chip.dismantleMaterial }), () => dismantleModChip(userId, chip.id))}
                  >
                    <LuTrash2 size={14} aria-hidden />
                    {t("desk.cards.dismantleChip", { dismantleMaterial: chip.dismantleMaterial })}
                  </button>
                )}
                {!chip.bound && !chip.equipped && !chip.listed && (
                  <>
                    <input
                      className="bk-input bk-num"
                      inputMode="numeric"
                      placeholder={t("desk.cards.pricePlaceholder")}
                      style={{ width: 100 }}
                      value={prices[chip.id] ?? ""}
                      onChange={(event) => setPrices((prev) => ({ ...prev, [chip.id]: event.target.value }))}
                    />
                    <button
                      type="button"
                      className="bk-btn bk-btn--sm"
                      disabled={busy}
                      onClick={() => {
                        const price = Number(prices[chip.id])
                        if (!Number.isInteger(price) || price <= 0) {
                          setMessage({ text: t("desk.cards.needPrice"), error: true })
                          return
                        }
                        const fees = marketListingFees(price)
                        void run(t("desk.cards.chipListed", { upfrontTotal: fees.upfrontTotal }), () =>
                          listModChip(userId, chip.id, price),
                        )
                      }}
                    >
                      {t("desk.cards.listChip")}
                    </button>
                  </>
                )}
                {chip.listed && (
                  <button
                    type="button"
                    className="bk-btn bk-btn--sm"
                    disabled={busy}
                    onClick={() => {
                      const id = chip.listingId ?? listings.find((l) => l.sellerId === userId && l.chip.id === chip.id)?.id
                      if (id) void run(t("desk.cards.unlisted"), () => unlistModChip(userId, id))
                    }}
                  >
                    {t("desk.cards.unlist")}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="bk-label">{t("desk.cards.chipMarket")}</div>
      {forSale.length === 0 ? (
        <p className="bk-label">{t("desk.cards.noChipListings")}</p>
      ) : (
        <ul style={{ display: "grid", gap: 6, listStyle: "none", padding: 0, margin: 0 }}>
          {forSale.map((listing) => (
            <li key={listing.id} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <span>{chipTitle(listing.chip)}</span>
              <b className="bk-num">{t("desk.cards.priceCoins", { price: listing.price })}</b>
              <button
                type="button"
                className="bk-btn bk-btn--sm"
                disabled={busy}
                onClick={() => void run(t("desk.cards.bought"), () => buyModChipListing(userId, listing.id))}
              >
                {t("desk.cards.buy")}
              </button>
            </li>
          ))}
        </ul>
      )}

      {message && (
        <p className={`card-detail__message ${message.error ? "is-error" : ""}`} role={message.error ? "alert" : "status"}>
          {message.text}
        </p>
      )}
    </div>
  )
}
