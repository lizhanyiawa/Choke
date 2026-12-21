import { getLocale } from "@/i18n/locale"
import { rarityName } from "@/i18n/rarity"
import { useCallback, useEffect, useState } from "react"

import { playSfx } from "@/audio/sfx"
import { GameCardFace } from "@/card/GameCardFace"
import { MARKET_MAX_PRICE, defaultListingPrice, marketListingFees } from "@choke/shared/economy"

import {
  fetchMarketHistory,
  listMarketCard,
  type MarketPriceBand,
} from "@/desk/session/api"
import { CARD_POINTER_DROP_EVENT, type CardPointerDrop } from "@/desk/lib/drag"
import { onDeskHover, type MarketOfferDetail } from "@/desk/session/events"
import { HudIcon } from "@/desk/hud/HudIcon"
import { HudReason, HudSection } from "@/desk/hud/HudParts"
import { useT } from "@/i18n/messages"

const num = (value: number) => value.toLocaleString("en-US")

/**
 * 市场的上架台：把桌上的卡、卡册里的卡拖进来，填价格、看清预扣多少，再点两下上架。
 * 空着的时候整块就是落点；有卡时显示卡、参考价、可挂区间、上架税和押金。
 */
export function ListingDesk({
  userId,
  coins,
  offer,
  locked,
  onOffer,
  onClear,
  onListed,
  onOpenAlbum,
}: {
  userId: string
  coins: number | null
  offer: MarketOfferDetail | null
  /** 不能交易时的原因（未解锁），有值时上架台只显示原因 */
  locked: string | null
  onOffer: (offer: MarketOfferDetail) => void
  /** 退回：从桌上来的卡由外面放回桌上 */
  onClear: () => void
  onListed: (text: string, coins: number) => void
  onOpenAlbum: () => void
}) {
  const t = useT()
  const [hover, setHover] = useState(false)

  useEffect(() => onDeskHover("market", setHover), [])

  // 空落点每次重新出现时，都要在新节点接收卡册拖来的卡。
  const bindDropZone = useCallback(
    (zone: HTMLDivElement | null) => {
      if (!zone) return
      const onDrop = (event: Event) => {
        const { payload } = (event as CustomEvent<CardPointerDrop>).detail
        if (!payload.card) return
        event.preventDefault()
        onOffer({ card: payload.card, from: "book" })
      }
      zone.addEventListener(CARD_POINTER_DROP_EVENT, onDrop)
      return () => zone.removeEventListener(CARD_POINTER_DROP_EVENT, onDrop)
    },
    [onOffer]
  )

  return (
    <section className="mk-list" aria-label={t("desk.shop.listingDesk")}>
      <HudSection icon="tag" title={t("desk.shop.listingDesk")} />
      {locked ? (
        <HudReason>{t("desk.shop.lockedBrowseOnly", { locked })}</HudReason>
      ) : offer ? (
        <ListingForm
          key={offer.card.userCardId ?? offer.card.cardId}
          userId={userId}
          coins={coins}
          offer={offer}
          onClear={onClear}
          onListed={onListed}
        />
      ) : (
        <div
          ref={bindDropZone}
          className={`mk-list__zone ${hover ? "is-card-drop" : ""}`}
          data-card-drop="list"
          data-card-drop-any
        >
          <HudIcon name="tag" />
          <b>{t("desk.shop.dragToList")}</b>
          <span>{t("desk.shop.deskOrAlbum")}</span>
          <button
            type="button"
            className="hud-btn hud-btn--sm hud-btn--ghost"
            onClick={onOpenAlbum}
          >
            <HudIcon name="album" />
            {t("desk.shop.openAlbum")}
          </button>
        </div>
      )}
    </section>
  )
}

function ListingForm({
  userId,
  coins,
  offer,
  onClear,
  onListed,
}: {
  userId: string
  coins: number | null
  offer: MarketOfferDetail
  onClear: () => void
  onListed: (text: string, coins: number) => void
}) {
  const t = useT()
  const card = offer.card
  const [band, setBand] = useState<MarketPriceBand | null>(null)
  const [bandError, setBandError] = useState(false)
  const [chosenPrice, setChosenPrice] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [bandSeq, setBandSeq] = useState(0)

  useEffect(() => {
    if (!card.cardId) return
    const controller = new AbortController()
    fetchMarketHistory(card.cardId, controller.signal)
      .then((history) => {
        if (controller.signal.aborted) return
        setBand(history.priceBand)
        setBandError(false)
      })
      .catch(() => {
        if (!controller.signal.aborted) setBandError(true)
      })
    return () => controller.abort()
  }, [card.cardId, bandSeq])

  const price = chosenPrice ?? String(band?.avgPrice ?? defaultListingPrice(card.rarity))
  const value = Number(price)
  const inRange =
    Number.isInteger(value) && value >= 1 && value <= MARKET_MAX_PRICE
  const fees = inRange ? marketListingFees(value) : null
  const short = fees && coins != null && coins < fees.upfrontTotal
  const hero = card.isHero
  /** 旧存档、本地原型卡没有服务端 id，卖不了 */
  const orphan = card.userCardId == null || !card.cardId
  const canList = !hero && !orphan && !!fees && !short

  const submit = async () => {
    if (!canList || busy || card.userCardId == null) return
    if (!confirming) {
      playSfx("tick")
      // 第一次确认时锁住所见价格，迟来的参考价只更新提示和区间。
      setChosenPrice(price)
      setConfirming(true)
      return
    }
    setBusy(true)
    setError(null)
    try {
      const result = await listMarketCard(userId, card.userCardId, value)
      playSfx("coin")
      onListed(t("desk.shop.listedMsg", { name: card.name, price: num(result.price) }), result.coins)
    } catch (reason) {
      playSfx("error")
      // 服务端的报错已经是给玩家看的中文（已在市场里、远征中、价格超出区间……）
      setError(reason instanceof Error ? reason.message : t("desk.shop.listFail"))
      setConfirming(false)
      setBandSeq((seq) => seq + 1)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mk-list__form">
      <div className="mk-list__card">
        <div className="mk-list__face">
          {card.face ? (
            <GameCardFace card={card.face} />
          ) : (
            <span className="mk-list__blank">{card.name}</span>
          )}
        </div>
        <div className="mk-list__info">
          <b>{card.name}</b>
          <span>
            {rarityName(card.rarity, getLocale())}
            {card.foil ? t("desk.shop.foilSuffix") : ""} · Lv.{card.face?.level ?? 1}
          </span>
          <button
            type="button"
            className="hud-btn hud-btn--sm"
            onClick={onClear}
            disabled={busy}
          >
            {offer.from === "desk" ? t("desk.shop.putBack") : t("desk.shop.dontSell")}
          </button>
        </div>
      </div>

      {hero ? (
        <HudReason tone="bad">{t("desk.shop.heroNoList")}</HudReason>
      ) : orphan ? (
        <HudReason tone="bad">
          {t("desk.shop.localCardNoSell")}
        </HudReason>
      ) : (
        <>
          <p className="mk-list__band">
            {band ? (
              <>
                {t("desk.shop.refAvg")} <b>{num(band.avgPrice)}</b>{t("desk.shop.freePricing")}
              </>
            ) : bandError ? (
              <>
                {t("desk.shop.refFail")}
                <button
                  type="button"
                  className="mk-list__link"
                  onClick={() => setBandSeq((seq) => seq + 1)}
                >
                  {t("desk.shop.retry")}
                </button>
              </>
            ) : (
              t("desk.shop.noSalesYet")
            )}
          </p>
          <label className="mk-list__price">
            <HudIcon name="coin" />
            <input
              className="hud-input"
              type="number"
              inputMode="numeric"
              min={1}
              max={MARKET_MAX_PRICE}
              step={1}
              value={price}
              disabled={busy}
              aria-label={t("desk.shop.listPriceAria")}
              onChange={(event) => {
                setChosenPrice(event.target.value)
                setConfirming(false)
                setError(null)
              }}
            />
            <span>{t("desk.shop.coinsUnit")}</span>
          </label>
          {fees ? (
            <p className="mk-list__fees">
              {t("desk.shop.upfront")} <b>{num(fees.upfrontTotal)}</b> {t("desk.shop.upfrontDetail", { listTax: num(fees.listTax), deposit: num(fees.deposit) })}
            </p>
          ) : (
            <HudReason>
              {!inRange
                ? t("desk.shop.priceRange", { MARKET_MAX_PRICE: num(MARKET_MAX_PRICE) })
                : t("desk.shop.bandRange", { minPrice: num(band!.minPrice), maxPrice: num(band!.maxPrice) })}
            </HudReason>
          )}
          {short && fees && (
            <HudReason>
              {t("desk.shop.upfrontShort", { num: num(fees.upfrontTotal - (coins ?? 0)) })}
            </HudReason>
          )}
          {error && <HudReason tone="bad">{error}</HudReason>}
          <button
            type="button"
            className="hud-btn hud-btn--primary hud-btn--block"
            disabled={!canList || busy}
            onClick={() => void submit()}
          >
            {busy
              ? t("desk.shop.listing")
              : confirming
                ? t("desk.shop.confirmList", { value: num(value) })
                : t("desk.shop.list")}
          </button>
        </>
      )}
    </div>
  )
}
