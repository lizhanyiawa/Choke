import { getLocale } from "@/i18n/locale"
import { rarityName } from "@/i18n/rarity"
import { formatPublicId } from "@/lib/publicId"
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react"

import { playSfx } from "@/audio/sfx"
import { GameCardFace } from "@/card/GameCardFace"
import { RARITIES, type Rarity } from "@/card/types"

import {
  ApiError,
  buyMarketListing,
  fetchMarketPage,
  fetchMe,
  fetchOwnListings,
  toFace,
  unlistMarketCard,
  type CardPage,
  type MarketCardType,
  type MarketListing,
  type MarketSort,
  type OwnMarketListing,
} from "@/desk/session/api"
import { ConfirmBar } from "@/desk/shell/ConfirmBar"
import {
  emitDeskData,
  MARKET_OFFER_EVENT,
  type MarketOfferDetail,
} from "@/desk/session/events"
import { DeskStage } from "@/desk/hud/DeskStage"
import { HudIcon } from "@/desk/hud/HudIcon"
import { usePanel } from "@/desk/hud/HudPanel"
import { HudSelect, type HudOption } from "@/desk/hud/HudSelect"
import { HudEmpty, HudReason, HudSection } from "@/desk/hud/HudParts"
import { ListingDesk } from "@/desk/panels/shop/ListingDesk"
import { useTutorialProgress } from "@/tutorial/store"
import { isModuleUnlocked, lockHintOf } from "@/tutorial/unlocks"
import "@/desk/panels/shop/market-panel.css"
import { useT, translate } from "@/i18n/messages"

/** 服务端分页：一页多少张 */
const PAGE_SIZE = 24
/** 搜索框停手多久再去问服务端 */
const SEARCH_DEBOUNCE_MS = 250
const SEARCH_MAX = 64

const KIND_OPTIONS: HudOption<MarketCardType | "">[] = [
  { value: "", get label() {
    return translate(getLocale(), "desk.shop.allKinds")
  } },
  { value: "pool", get label() {
    return translate(getLocale(), "desk.shop.kindRegular")
  } },
  { value: "mirror", get label() {
    return translate(getLocale(), "desk.shop.kindMirrorOnly")
  } },
]
const RARITY_OPTIONS: HudOption<Rarity | "">[] = [
  { value: "", get label() {
    return translate(getLocale(), "desk.shop.allRarities")
  } },
  ...RARITIES.map((item) => ({
    value: item,
    label: rarityName(item, getLocale()),
  })),
]
const SORT_OPTIONS: HudOption<MarketSort>[] = [
  { value: "new", get label() {
    return translate(getLocale(), "desk.shop.sortNew")
  } },
  { value: "asc", get label() {
    return translate(getLocale(), "desk.shop.sortPriceAsc")
  } },
  { value: "desc", get label() {
    return translate(getLocale(), "desk.shop.sortPriceDesc")
  } },
]

const bindToBuy = () => translate(getLocale(), "desk.shop.bindToBuy")

const isMirrorCard = (card: { id: string; cardType?: string }) =>
  card.cardType === "mirror" || card.id.startsWith("mirror-")

const num = (value: number) => value.toLocaleString("en-US")

interface Notice {
  text: string
  error?: boolean
}

/** 从桌上拿来的卡不卖了：放回桌上 */
const returnOffer = (offer: MarketOfferDetail | null) => {
  if (offer?.from === "desk") emitDeskData("cards", [offer.card])
}

/**
 * 市场：没有窗框，铺在压暗的桌面上（DeskStage）。
 * 左台是在售展架：搜索、类型、品质、排序都交给服务端分页（GET /market/listings/page），
 * 底下是分页栏和购买确认槽；右台是交易台：上架台（桌上或卡册里的卡拖进来就能上架）和我的上架。
 * readOnly：完成了教程、只差绑定 osu! 的游客和邮箱号——能逛、能搜、能翻页，买和上架都换成去绑定的引导。
 */
export function MarketPanel({
  userId,
  readOnly = false,
  onBindAccount,
}: {
  userId: string | null
  /** 只能看：没绑定 osu!（服务端同样会拒绝交易） */
  readOnly?: boolean
  /** 打开账号面板去绑定 osu! */
  onBindAccount?: () => void
}) {
  const t = useT()
  const panel = usePanel()
  const progress = useTutorialProgress(userId)
  /** 能看不能买；规则在 content/unlocks.json，服务端同一份 */
  const tradeLocked =
    readOnly || (userId != null && !isModuleUnlocked("market", progress))

  // ---------- 筛选和分页（服务端） ----------
  const [search, setSearch] = useState("")
  const [q, setQ] = useState("")
  const [rarity, setRarity] = useState<Rarity | "">("")
  const [kind, setKind] = useState<MarketCardType | "">("")
  const [sort, setSort] = useState<MarketSort>("new")
  const [page, setPage] = useState(0)
  const [refresh, setRefresh] = useState(0)
  const [result, setResult] = useState<CardPage<MarketListing> | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loadedKey, setLoadedKey] = useState<string | null>(null)

  /** 正在买 / 下架的挂单 */
  const trading = useRef(false)
  const [busy, setBusy] = useState<number | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [pendingBuy, setPendingBuy] = useState<MarketListing | null>(null)

  // 搜索框停手 250ms 再算数：换了词回到第一页
  useEffect(() => {
    const next = search.trim()
    if (next === q) return
    const timer = window.setTimeout(() => {
      setQ(next)
      setPage(0)
      setPendingBuy(null)
    }, SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [search, q])

  const requestKey = [
    q,
    rarity,
    kind,
    sort,
    page,
    refresh,
    panel.revision,
  ].join("|")
  const loaded = loadedKey !== null
  const refreshing = loaded && loadedKey !== requestKey

  useEffect(() => {
    const controller = new AbortController()
    fetchMarketPage({
      q,
      rarity,
      type: kind,
      sort,
      limit: PAGE_SIZE,
      offset: page * PAGE_SIZE,
      signal: controller.signal,
    })
      .then((data) => {
        if (controller.signal.aborted) return
        // 翻到的页已经没有了（卖掉、下架）：退回最后一页再取
        const last = Math.max(0, Math.ceil(data.total / PAGE_SIZE) - 1)
        if (data.rows.length === 0 && page > last) {
          setPage(last)
          return
        }
        setResult(data)
        setLoadError(null)
        setLoadedKey(requestKey)
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return
        setLoadError(reason instanceof Error ? reason.message : translate(getLocale(), "desk.shop.marketLoadFail"))
        setLoadedKey(requestKey)
      })
    return () => controller.abort()
    // requestKey 已经包含了所有参数
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey])

  // ---------- 自己的钱和挂单 ----------
  const [own, setOwn] = useState<OwnMarketListing[]>([])
  const [coins, setCoins] = useState<number | null>(null)
  const [ownError, setOwnError] = useState<string | null>(null)
  useEffect(() => {
    if (!userId) return
    const controller = new AbortController()
    fetchMe(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setCoins(data.coins)
      })
      .catch(() => {
        // 金币读不出来只影响「还差多少」的提示，购买时服务端会再查
      })
    fetchOwnListings(userId, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return
        setOwn(data)
        setOwnError(null)
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted)
          setOwnError(
            reason instanceof Error ? reason.message : translate(getLocale(), "desk.shop.ownLoadFail")
          )
      })
    return () => controller.abort()
  }, [userId, refresh, panel.revision])

  /** 上架台上放着的卡 */
  const [offer, setOffer] = useState<MarketOfferDetail | null>(null)
  const offerRef = useRef<MarketOfferDetail | null>(null)
  const updateOffer = useCallback((next: MarketOfferDetail | null) => {
    const previous = offerRef.current
    offerRef.current = next
    setOffer(next)
    return previous
  }, [])
  /** 新的卡放上上架台：原来那张从桌上来的先放回去 */
  const takeOffer = useCallback(
    (next: MarketOfferDetail) => {
      returnOffer(updateOffer(next))
      playSfx("pick")
    },
    [updateOffer]
  )
  useEffect(() => {
    if (!userId || tradeLocked) return
    const onOffer = (event: Event) => {
      if (event.defaultPrevented || offerRef.current) return
      event.preventDefault()
      takeOffer((event as CustomEvent<MarketOfferDetail>).detail)
    }
    window.addEventListener(MARKET_OFFER_EVENT, onOffer)
    return () => window.removeEventListener(MARKET_OFFER_EVENT, onOffer)
  }, [takeOffer, tradeLocked, userId])
  // 关掉市场时上架台上还有桌上来的卡：放回桌上，别弄丢
  useEffect(() => () => returnOffer(offerRef.current), [])

  const reload = () => setRefresh((value) => value + 1)

  /** 换筛选：回到第一页，收起没确认的购买 */
  const filterBy = (apply: () => void) => {
    apply()
    setPage(0)
    setPendingBuy(null)
  }
  const filtered = !!(search.trim() || rarity || kind)
  const clearFilters = () =>
    filterBy(() => {
      setSearch("")
      setQ("")
      setRarity("")
      setKind("")
    })

  const buy = async (listing: MarketListing) => {
    if (!userId || trading.current) return
    trading.current = true
    setPendingBuy(null)
    setBusy(listing.id)
    setNotice(null)
    try {
      const bought = await buyMarketListing(userId, listing.id)
      playSfx("coin")
      emitDeskData("user")
      setCoins(bought.coins)
      setNotice({
        text: t("desk.shop.boughtMsg", { name: bought.card.name, price: bought.price }),
      })
    } catch (reason) {
      playSfx("error")
      const code = reason instanceof ApiError ? reason.code : undefined
      if (code === "not_enough_coins") emitDeskData("user")
      let text: string
      if (code === "feature_locked") {
        text = reason instanceof ApiError ? reason.message : t("desk.shop.tradeLocked")
      } else if (code === "not_enough_coins") {
        text = t("desk.shop.coinsShortRefreshed")
      } else if (
        code === "not_found" ||
        code === "already_sold" ||
        code === "listing_not_active"
      ) {
        text = t("desk.shop.goneRefreshed")
      } else {
        text = t("desk.shop.reasonRefreshed", { reason: reason instanceof Error ? reason.message : t("desk.shop.buyFailed") })
      }
      setNotice({ text, error: true })
    } finally {
      trading.current = false
      setBusy(null)
      reload()
    }
  }

  const unlist = async (listing: OwnMarketListing) => {
    if (!userId || trading.current) return
    trading.current = true
    setBusy(listing.id)
    setNotice(null)
    try {
      const left = await unlistMarketCard(userId, listing.id)
      if (left.coins != null) setCoins(left.coins)
      emitDeskData("user")
      playSfx("pick")
      setNotice({ text: t("desk.shop.unlistedMsg", { name: listing.card.name }) })
    } catch (reason) {
      playSfx("error")
      const code = reason instanceof ApiError ? reason.code : undefined
      const text =
        code === "not_found" || code === "listing_not_active"
          ? t("desk.shop.notOnShelfRefreshed")
          : reason instanceof Error
            ? reason.message
            : t("desk.shop.unlistFail")
      setNotice({ text, error: true })
    } finally {
      trading.current = false
      setBusy(null)
      reload()
    }
  }

  /** 点「购买」：只读态不报错，说清楚要先绑定 */
  const askBuy = (listing: MarketListing) => {
    if (tradeLocked || !userId) {
      playSfx("deny")
      setNotice({
        text: userId ? bindToBuy() : t("desk.shop.needBindToBuy"),
      })
      return
    }
    setPendingBuy(listing)
  }

  const ownListings = userId ? own : []
  const rows = result?.rows ?? []
  const total = result?.total ?? 0
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const canAfford = (listing: MarketListing) =>
    coins == null || coins >= listing.price
  const pendingFace = pendingBuy?.card

  const subtitle = !loaded ? (
    t("desk.shop.browsingStalls")
  ) : (
    <span className="mk-count">
      {t("desk.shop.onSale")} <b>{num(total)}</b> {t("desk.shop.listingsRefreshing", { refreshing: refreshing ? t("desk.shop.refreshing") : "" })}
    </span>
  )

  return (
    <DeskStage
      tag={t("desk.shop.marketTag")}
      en="MARKET"
      subtitle={subtitle}
      extra={
        readOnly ? (
          <span className="mk-readonly-tag">
            <HudIcon name="lock" />
            {t("desk.shop.browseOnly")}
          </span>
        ) : undefined
      }
      actions={
        readOnly ? (
          <div className="mk-chip" data-tone="lock">
            <span className="mk-chip__text">{t("desk.shop.linkToTrade")}</span>
            <button
              type="button"
              className="mk-chip__btn"
              onClick={onBindAccount}
            >
              {t("desk.shop.linkOsu")}
              <HudIcon name="arrow-right" />
            </button>
          </div>
        ) : userId ? (
          <div
            className="mk-chip mk-chip--wallet"
            role="group"
            aria-label={t("desk.shop.walletAria")}
            data-tutorial-id="market-wallet"
          >
            <span className="mk-chip__coin">
              <HudIcon name="coin" />
              <b>{coins == null ? "—" : num(coins)}</b>
              <small>{t("desk.shop.coinsUnit")}</small>
            </span>
            <span className="mk-chip__own">
              <HudIcon name="tag" />
              {t("desk.shop.selling")} <b>{ownListings.length}</b>
            </span>
          </div>
        ) : null
      }
    >
      {/* 两张台面之间、外面的空隙都是桌面：点了收起市场 */}
      <div className="mk" data-window-grip>
        <section className="mk-browse" aria-label={t("desk.shop.cardsOnSale")}>
          <div className="mk-tools">
            <label className="hud-search mk-tools__search">
              <HudIcon name="search" />
              <input
                className="hud-input"
                type="search"
                value={search}
                maxLength={SEARCH_MAX}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t("desk.shop.searchPlaceholder")}
                aria-label={t("desk.shop.searchAria")}
              />
            </label>
            <HudSelect
              label={t("desk.shop.filterKind")}
              minWidth={130}
              value={kind}
              options={KIND_OPTIONS}
              onChange={(next) => filterBy(() => setKind(next))}
            />
            <HudSelect
              label={t("desk.shop.filterRarity")}
              minWidth={130}
              value={rarity}
              options={RARITY_OPTIONS}
              onChange={(next) => filterBy(() => setRarity(next))}
            />
            <HudSelect
              label={t("desk.shop.sort")}
              minWidth={150}
              value={sort}
              options={SORT_OPTIONS}
              onChange={(next) => filterBy(() => setSort(next))}
            />
            <span className="mk-tools__gap" />
            {filtered && (
              <button
                type="button"
                className="hud-btn hud-btn--sm hud-btn--ghost mk-tools__clear"
                onClick={clearFilters}
              >
                <HudIcon name="close" />
                {t("desk.shop.clearFilters")}
              </button>
            )}
            <button
              type="button"
              className="hud-icon-btn hud-icon-btn--sm"
              aria-label={refreshing ? t("desk.shop.refreshingList") : t("desk.shop.refreshList")}
              title={refreshing ? t("desk.shop.refreshingList") : t("desk.shop.refreshList")}
              aria-busy={refreshing || undefined}
              disabled={refreshing || !loaded}
              onClick={reload}
            >
              <HudIcon name="refresh" />
            </button>
          </div>

          <div className="mk-case" aria-busy={refreshing || !loaded}>
            {loadError && (
              <div className="mk-case__error" role="alert">
                <HudIcon name="warn" />
                <span>{loadError}</span>
                <button
                  type="button"
                  className="hud-btn hud-btn--sm"
                  onClick={reload}
                  disabled={refreshing}
                >
                  {refreshing ? t("desk.shop.retrying") : t("desk.shop.retry")}
                </button>
              </div>
            )}
            {!loaded ? (
              <HudEmpty icon="market" title={t("desk.shop.stockingShelves")} />
            ) : rows.length === 0 ? (
              loadError ? null : filtered ? (
                <HudEmpty icon="filter" title={t("desk.shop.noFilterMatch")}>
                  <button
                    type="button"
                    className="hud-btn hud-btn--sm"
                    onClick={clearFilters}
                  >
                    {t("desk.shop.clearFilters")}
                  </button>
                </HudEmpty>
              ) : (
                <HudEmpty icon="market" title={t("desk.shop.shelvesEmpty")}>
                  <p>
                    {readOnly
                      ? t("desk.shop.emptyNeedLink")
                      : t("desk.shop.emptyBeFirst")}
                  </p>
                </HudEmpty>
              )
            ) : (
              <div className="mk-shelf">
                {rows.map((listing, index) => {
                  const mine = listing.sellerId === userId
                  const afford = canAfford(listing)
                  const mirror = isMirrorCard(listing.card)
                  // 镜像 / 品质 / 闪 / 等级 + 卖家并成一行；卖家编号只放悬停提示
                  const metaShort = [
                    mirror ? t("desk.shop.mirror") : null,
                    rarityName(listing.card.rarity, getLocale()),
                    listing.card.foil ? t("desk.shop.foilShort") : null,
                    `Lv.${listing.card.level}`,
                    listing.sellerName,
                  ]
                    .filter(Boolean)
                    .join(" · ")
                  const metaFull =
                    listing.sellerPublicId != null
                      ? `${metaShort} #${formatPublicId(listing.sellerPublicId)}`
                      : metaShort
                  const priceText = t("desk.shop.priceCoins", { price: num(listing.price) })
                  return (
                    <article
                      className={`mk-item ${pendingBuy?.id === listing.id ? "is-pending" : ""}`}
                      key={listing.id}
                      style={{ "--mk-i": Math.min(index, 12) } as CSSProperties}
                    >
                      <div className="mk-item__stand">
                        <div className="mk-item__face">
                          <GameCardFace card={toFace(listing.card)} />
                        </div>
                      </div>
                      <b className="mk-item__name" title={listing.card.name}>
                        {listing.card.name}
                      </b>
                      <span className="mk-item__meta" title={metaFull}>
                        {metaShort}
                      </span>
                      <div className="mk-item__foot">
                        <p className="mk-item__price" title={priceText}>
                          <HudIcon name="coin" />
                          <b>{num(listing.price)}</b>
                        </p>
                        {mine ? (
                          <span className="mk-item__mine" title={t("desk.shop.listedByYou")}>
                            {t("desk.shop.mine")}
                          </span>
                        ) : tradeLocked || !userId ? (
                          <button
                            type="button"
                            className="hud-btn hud-btn--sm mk-item__buy"
                            data-locked
                            title={bindToBuy()}
                            aria-label={bindToBuy()}
                            onClick={() => askBuy(listing)}
                          >
                            <HudIcon name="lock" />
                            {t("desk.shop.linkBtn")}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="hud-btn hud-btn--sm mk-item__buy"
                            onClick={() => askBuy(listing)}
                            disabled={busy !== null || refreshing || !afford}
                            title={
                              !afford
                                ? t("desk.shop.coinsShortOf", { coins: coins ?? 0, price: listing.price })
                                : undefined
                            }
                          >
                            {busy === listing.id
                              ? t("desk.shop.buying")
                              : !afford
                                ? t("desk.shop.shortBy", { num: num(listing.price - (coins ?? 0)) })
                                : t("desk.shop.buy")}
                          </button>
                        )}
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </div>

          {/* 分页栏：服务端算好的总数 */}
          {loaded && total > 0 && (
            <nav className="mk-pager" aria-label={t("desk.shop.pagerAria")}>
              <button
                type="button"
                className="hud-btn hud-btn--sm"
                disabled={page <= 0 || refreshing}
                onClick={() => {
                  setPendingBuy(null)
                  setPage((value) => Math.max(0, value - 1))
                }}
              >
                <HudIcon name="arrow-left" />
                {t("desk.shop.prevPage")}
              </button>
              <span className="mk-pager__info" aria-live="polite">
                {t("desk.shop.pageWord")} <b>{Math.min(page + 1, pageCount)}</b> {t("desk.shop.pageOfTotal", { pageCount })}
                <b>{num(total)}</b> {t("desk.shop.listingsUnit")}
              </span>
              <button
                type="button"
                className="hud-btn hud-btn--sm"
                disabled={page + 1 >= pageCount || refreshing}
                onClick={() => {
                  setPendingBuy(null)
                  setPage((value) => value + 1)
                }}
              >
                {t("desk.shop.nextPage")}
                <HudIcon name="arrow-right" />
              </button>
            </nav>
          )}

          {/* 购买确认：展架底部单独一格，不压在卡上 */}
          {pendingBuy && pendingFace && (
            <div className="mk-buybar">
              <ConfirmBar
                confirmLabel={t("desk.shop.buyFor", { price: num(pendingBuy.price) })}
                confirmDisabled={!canAfford(pendingBuy)}
                onCancel={() => setPendingBuy(null)}
                onConfirm={() => void buy(pendingBuy)}
                message={
                  <>
                    {t("desk.shop.confirmBuyHead", { isMirrorCard: isMirrorCard(pendingFace) ? t("desk.shop.mirrorTag") : "", name: pendingFace.name, rarity: rarityName(pendingFace.rarity, getLocale()), foil: pendingFace.foil ? t("desk.shop.foilSuffix") : "", level: pendingFace.level })}
                    <b className="hud-num">{num(pendingBuy.price)}</b> {t("desk.shop.coinsUnit")}
                    {coins != null && (
                      <>
                        {t("desk.shop.balance")} <span className="hud-num">{num(coins)}</span> →{" "}
                        <span className="hud-num">
                          {num(coins - pendingBuy.price)}
                        </span>
                      </>
                    )}
                    {t("desk.shop.noRefund")}
                  </>
                }
              />
            </div>
          )}
        </section>

        <aside className="mk-side" aria-label={t("desk.shop.tradeDesk")}>
          {notice && (
            <p
              className={`mk-aside__msg ${notice.error ? "is-error" : "is-ok"}`}
              role={notice.error ? "alert" : "status"}
            >
              <HudIcon name={notice.error ? "warn" : "check"} />
              <span>{notice.text}</span>
            </p>
          )}

          {readOnly ? (
            <section className="mk-bindcard" aria-label={t("desk.shop.bindCardAria")}>
              <span className="mk-bindcard__icon" aria-hidden>
                <HudIcon name="lock" />
              </span>
              <b>{t("desk.shop.bindCardTitle")}</b>
              <p>
                {t("desk.shop.bindCardBody")}
              </p>
              <p className="mk-bindcard__sub">
                {t("desk.shop.bindCardPerk")}
              </p>
              <button
                type="button"
                className="hud-btn hud-btn--primary hud-btn--block"
                onClick={onBindAccount}
              >
                {t("desk.shop.goLinkOsu")}
                <HudIcon name="arrow-right" />
              </button>
            </section>
          ) : userId ? (
            <>
              <ListingDesk
                userId={userId}
                coins={coins}
                offer={offer}
                locked={tradeLocked ? lockHintOf("market", progress) : null}
                onOffer={takeOffer}
                onClear={() => returnOffer(updateOffer(null))}
                onListed={(text, left) => {
                  updateOffer(null)
                  setCoins(left)
                  setNotice({ text })
                  emitDeskData("user")
                  reload()
                }}
                onOpenAlbum={() => panel.open("album")}
              />

              <section className="mk-own" aria-label={t("desk.shop.myListings")}>
                <HudSection
                  icon="market"
                  title={t("desk.shop.myListings")}
                  aside={
                    <>
                      <b>{ownListings.length}</b> {t("desk.shop.unitCards")}
                    </>
                  }
                />
                {ownError ? (
                  <div className="mk-case__error mk-own__error" role="alert">
                    <HudIcon name="warn" />
                    <span>{ownError}</span>
                    <button
                      type="button"
                      className="hud-btn hud-btn--sm"
                      onClick={reload}
                    >
                      {t("desk.shop.retry")}
                    </button>
                  </div>
                ) : ownListings.length === 0 ? (
                  <p className="mk-aside__note">
                    {t("desk.shop.noOwnListings")}
                  </p>
                ) : (
                  <ul className="mk-own__list">
                    {ownListings.map((listing) => (
                      <li className="mk-own__row" key={listing.id}>
                        <div className="mk-own__face">
                          <GameCardFace card={toFace(listing.card)} />
                        </div>
                        <div className="mk-own__text">
                          <b>
                            {isMirrorCard(listing.card) ? t("desk.shop.mirrorTag") : ""}
                            {listing.card.name}
                          </b>
                          <span className="hud-num">
                            {t("desk.shop.priceCoins", { price: num(listing.price) })}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="hud-btn hud-btn--sm"
                          onClick={() => void unlist(listing)}
                          disabled={tradeLocked || busy !== null}
                          title={tradeLocked ? (lockHintOf("market", progress) ?? undefined) : undefined}
                        >
                          {busy === listing.id ? t("desk.shop.unlisting") : t("desk.shop.unlist")}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          ) : (
            <HudReason>{t("desk.shop.loginToTrade")}</HudReason>
          )}
        </aside>
      </div>
    </DeskStage>
  )
}
