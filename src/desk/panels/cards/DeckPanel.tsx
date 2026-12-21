import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
} from "react"

import { playSfx } from "@/audio/sfx"
import { JobGlyph } from "@/card/CardFace"
import { JOB_LABEL, JOB_ORDER } from "@/card/data"
import { PoolFilters } from "@/desk/expedition/PoolFilters"
import {
  POOL_SORT_OPTIONS,
  rarityCounts,
  sortPool,
  toPoolRow,
  type PoolRow,
  type PoolSortKey,
} from "@/desk/expedition/poolRows"
import { DeskStage } from "@/desk/hud/DeskStage"
import { HudIcon } from "@/desk/hud/HudIcon"
import { HudLogin } from "@/desk/hud/HudLogin"
import { usePanel } from "@/desk/hud/HudPanel"
import { HudSelect } from "@/desk/hud/HudSelect"
import { CardDetail } from "@/desk/panels/cards/DeskCardDetail"
import {
  NO_FILTER,
  countryCounts,
  matchCardFilter,
  type CardFilter,
} from "@/desk/panels/cards/cardFilter"
import { ApiError, fetchDeck, type ApiUserCard } from "@/desk/session/api"
import {
  EXPEDITION_OFFER_EVENT,
  type ExpeditionOfferDetail,
} from "@/desk/session/events"
import { ConfirmBar } from "@/desk/shell/ConfirmBar"
import { loadAllCards } from "@/desk/expedition/cards"
import {
  makeCardSlots,
  placeCard,
  removeCard,
  type CardSlots,
} from "@/desk/expedition/cardSlots"
import {
  PickCard,
  PickSlots,
  usePickLineup,
  type PickCardInfo,
} from "@/desk/expedition/PickBoard"
import { errorText } from "@/desk/expedition/util"
import { autoLineup } from "@choke/shared/auto-lineup"
import { DECK_SIZE } from "@choke/shared/config"

import { deckSaves, readDeck } from "./deckSession"

import "./deck-panel.css"
import { useT, translate } from "@/i18n/messages"
import { getLocale } from "@/i18n/locale"

type Notify = (text: string, kind?: "info" | "success" | "error") => void

/** 卡池一次摆多少张，往下点「显示更多」再加 */
const PAGE = 24

/** 这张卡为什么放不进卡组：在售 / 出征中（服务端存卡组时也查这两样）；能放返回 undefined */
function blockOf(r: PoolRow): string | undefined {
  if (r.row.listed) return translate(getLocale(), "desk.cards.onSale")
  if (r.row.locked) return translate(getLocale(), "desk.cards.onExpedition")
  return undefined
}

const EMPTY_SLOTS = makeCardSlots(DECK_SIZE)

const timeOf = (iso: string | null) => {
  const date = iso ? new Date(iso) : null
  return date && Number.isFinite(date.getTime())
    ? date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })
    : null
}

/**
 * 配队（桌上的卡套槽）：编排主卡组。远征准备页可以独立选卡。
 * 嵌在浮桌实体板里（DeskStage）：顶栏右边是保存状态胶囊；
 * 左台是选卡托盘（搜索、排序、和远征准备页同一套筛选），右台是 7×2 的 14 格缝线卡垫。
 * 点卡池里的卡放进下一个空格，点格子里的卡拿下；拖卡在格子之间换位置，拖回卡池拿下。
 * 桌上的卡、卡册里的卡也能拖到格子或卡池上，两条路都进 offerFromDesk。
 * 改完自己存（停一会儿没再动就存），存不上留着改动给重试。
 */
export function DeckPanel({
  userId,
  notify,
}: {
  userId: string | null
  notify: Notify
}) {
  const t = useT()
  if (!userId) {
    return (
      <DeskStage tag={t("desk.cards.deckTag")} en="DECK" subtitle={t("desk.cards.deckSubtitle", { DECK_SIZE })}>
        <div className="ds-card">
          <HudLogin
            icon="deck"
            title={t("desk.cards.loginToDeck")}
            text={t("desk.cards.loginToDeckText")}
          />
        </div>
      </DeskStage>
    )
  }
  return <DeckBuilder key={userId} userId={userId} notify={notify} />
}

function DeckBuilder({ userId, notify }: { userId: string; notify: Notify }) {
  const t = useT()
  const panel = usePanel()
  const rootRef = useRef<HTMLDivElement>(null)
  const [rows, setRows] = useState<ReturnType<typeof toPoolRow>[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const subscribe = useCallback(
    (listener: () => void) =>
      deckSaves.watch(userId, listener, (reason) =>
        notify(translate(getLocale(), "desk.cards.deckSaveFail", { reason: errorText(reason) }), "error")
      ),
    [userId, notify]
  )
  const {
    saved,
    picked: draft,
    dirty,
    saving,
    supplementing,
    failure,
  } = useSyncExternalStore(subscribe, () => deckSaves.read(userId))
  const picked = draft ?? EMPTY_SLOTS
  const conflicted =
    failure?.reason instanceof ApiError &&
    failure.reason.code === "deck_conflict"
  const [filter, setFilter] = useState<CardFilter>(NO_FILTER)
  const [onlyUsable, setOnlyUsable] = useState(false)
  const [sortKey, setSortKey] = useState<PoolSortKey>("power")
  const [sortDesc, setSortDesc] = useState(true)
  const [query, setQuery] = useState("")
  const [limit, setLimit] = useState(PAGE)
  const [detail, setDetail] = useState<ApiUserCard | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const leaving = useRef(false)
  /** 桌面数据变了（开包、分解、收卡……）就重新翻一次卡册，开着配队也能跟上 */
  const revision = panel.revision

  useEffect(() => {
    const ctl = new AbortController()
    // 卡组也一起重读：别处分解了卡组里的卡，服务端已经删掉那一格，干净快照要跟上，免得下次保存 409
    const base = deckSaves.read(userId).saved
    Promise.all([
      loadAllCards(userId, ctl.signal),
      fetchDeck(userId, ctl.signal),
    ])
      .then(([cards, deck]) => {
        if (ctl.signal.aborted) return
        setRows(cards.rows.map(toPoolRow))
        setLoadError(null)
        deckSaves.forUser(userId)?.syncServer(readDeck(deck), base)
      })
      .catch((reason: unknown) => {
        if (!ctl.signal.aborted) setLoadError(errorText(reason))
      })
    return () => ctl.abort()
  }, [userId, reloadKey, revision])

  const byId = useMemo(
    () => new Map((rows ?? []).map((r) => [r.row.userCardId, r])),
    [rows]
  )
  /** 卡组里有卡正在出征：服务端这时不让存卡组，整页只能看 */
  const marching =
    saved?.slots.filter((id) => id !== null && byId.get(id)?.row.locked)
      .length ?? 0
  const frozen = marching > 0
  const pickedIds = useMemo(() => picked.filter((id) => id !== null), [picked])
  const full = pickedIds.length === DECK_SIZE

  useLayoutEffect(() => {
    if (rows) deckSaves.forUser(userId)?.setFrozen(frozen)
  }, [userId, rows, frozen])
  useLayoutEffect(
    () => () => {
      leaving.current = false
    },
    []
  )

  /** 编辑卡组都走这里：出征中改不了；改了就清掉上次的保存失败，重新排队存 */
  const edit = (next: CardSlots | ((current: CardSlots) => CardSlots)) => {
    if (!rows) return false
    if (frozen) {
      notify(t("desk.cards.deckOnExpedition"), "info")
      return false
    }
    return deckSaves.forUser(userId)?.edit(next) ?? false
  }

  // ---------- 卡池 ----------
  const rarities = useMemo(() => rarityCounts(rows ?? []), [rows])
  const countries = useMemo(
    () => countryCounts((rows ?? []).map((r) => r.row)),
    [rows]
  )
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    const blocked = (r: PoolRow) => !!blockOf(r)
    return sortPool(
      (rows ?? []).filter(
        (r) =>
          matchCardFilter(filter, r.row, r.skillIds) &&
          (!q || r.row.name.toLowerCase().includes(q)) &&
          (!onlyUsable || !blocked(r))
      ),
      sortKey,
      sortDesc,
      blocked
    )
  }, [rows, filter, onlyUsable, query, sortKey, sortDesc])
  const page = shown.slice(0, limit)
  const filterBy = (apply: () => void) => {
    apply()
    setLimit(PAGE)
  }

  const cards = useMemo(() => {
    const out = new Map<number, PickCardInfo>()
    for (const r of rows ?? []) {
      out.set(r.row.userCardId, {
        id: r.row.userCardId,
        face: r.face,
        blocked: blockOf(r),
        meta: <span>BP {r.power.toLocaleString("en-US")}</span>,
      })
    }
    return out
  }, [rows])

  const explainBlocked = (r: PoolRow) =>
    notify(
      r.row.listed
        ? t("desk.cards.blockListed")
        : t("desk.cards.blockLocked"),
      "info"
    )

  /** 点卡池里的卡：没放就补到下一个空格，放了就拿下 */
  const toggle = (id: number) => {
    const r = byId.get(id)
    if (!r) return
    if (picked.includes(id)) {
      if (edit((current) => removeCard(current, id))) playSfx("tick")
      return
    }
    if (blockOf(r)) return explainBlocked(r)
    if (full) {
      notify(t("desk.cards.deckFullTake", { DECK_SIZE }), "info")
      return
    }
    if (edit((current) => placeCard(current, id, current.indexOf(null))))
      playSfx("deal")
  }

  /**
   * 桌上的卡（EXPEDITION_OFFER_EVENT）、卡册里的卡（拖拽层 onOffer）拖到格子 / 卡池上：
   * 和从卡池拖进来一样。真放进卡组了才返回 true，拖拽层据此决定卡飞不飞回去
   */
  const offerFromDesk = (offer: ExpeditionOfferDetail) => {
    const r = byId.get(offer.userCardId)
    if (!r) {
      notify(t("desk.cards.cardGone"), "info")
      return false
    }
    if (blockOf(r)) {
      explainBlocked(r)
      return false
    }
    if (offer.slot === -1 && picked.includes(offer.userCardId)) return false
    const to = offer.slot === -1 ? picked.indexOf(null) : offer.slot
    if (to < 0) {
      notify(t("desk.cards.deckFullSwap", { DECK_SIZE }), "info")
      return false
    }
    if (picked[to] === offer.userCardId) return false
    const placed = edit((current) => placeCard(current, offer.userCardId, to))
    if (placed) playSfx("deal")
    return placed
  }
  const onDeskOffer = useEffectEvent((offer: ExpeditionOfferDetail) => {
    offerFromDesk(offer)
  })

  // 拖放：卡池 ↔ 格子、格子之间换位（和远征准备页同一套）；卡册拖来的卡走 offerFromDesk
  usePickLineup(
    rootRef,
    picked,
    (next) => void edit(next),
    frozen,
    (userCardId, slot) => offerFromDesk({ userCardId, slot })
  )
  useEffect(() => {
    const onOffer = (event: Event) =>
      onDeskOffer((event as CustomEvent<ExpeditionOfferDetail>).detail)
    window.addEventListener(EXPEDITION_OFFER_EVENT, onOffer)
    return () => window.removeEventListener(EXPEDITION_OFFER_EVENT, onOffer)
  }, [])

  /** 一键配队：按当前筛选从卡池里挑一队（职业搭配、品质、属性），之后可以逐张改 */
  const oneClick = () => {
    const pool = shown
      .filter((r) => !blockOf(r))
      .map((r) => ({
        key: r.row.userCardId,
        job: r.row.job,
        rarity: r.row.rarity,
        power: r.power,
        skillIds: r.skillIds,
      }))
    const chosen = autoLineup(pool, DECK_SIZE).map((pick) => pick.key)
    if (chosen.length === 0) {
      notify(t("desk.cards.noEligible"), "info")
      return
    }
    if (!edit(makeCardSlots(DECK_SIZE, chosen))) return
    playSfx("deal")
    notify(
      chosen.length < DECK_SIZE
        ? t("desk.cards.onlyFound", { length: chosen.length })
        : t("desk.cards.autoApplied"),
      chosen.length < DECK_SIZE ? "info" : "success"
    )
  }

  /** 去远征前先把没存的改动存上：远征准备页一打开就按服务端的卡组摆卡 */
  const goExpedition = async () => {
    if (leaving.current) return
    const account = deckSaves.forUser(userId)
    if (!account) return
    leaving.current = true
    const flushed = await account.flush()
    if (!leaving.current) return
    leaving.current = false
    if (!flushed) return
    const latest = account.read()
    if (latest.dirty || !latest.picked?.some((id) => id !== null)) return
    panel.open("battle")
  }

  const discard = async () => {
    const account = deckSaves.forUser(userId)
    if (!account) return
    const failed = account.read().failure
    try {
      const latest = conflicted ? readDeck(await fetchDeck(userId)) : undefined
      if (account.read().failure === failed) account.discard(latest)
    } catch (reason) {
      notify(errorText(reason), "error")
    }
  }

  // 卡上右键看详情（卡池和格子都行）
  const onContextMenu = (event: MouseEvent) => {
    const el = (event.target as Element).closest<HTMLElement>("[data-pick-id]")
    const r = el ? byId.get(Number(el.dataset.pickId)) : undefined
    if (!r) return
    event.preventDefault()
    setDetail(r.row)
  }

  // ---------- 右边的统计 ----------
  const pickedRows = pickedIds
    .map((id) => byId.get(id))
    .filter((r) => r !== undefined)
  const totalPower = pickedRows.reduce((sum, r) => sum + r.power, 0)
  const jobCount = new Map<string, number>()
  for (const r of pickedRows)
    jobCount.set(r.row.job, (jobCount.get(r.row.job) ?? 0) + 1)

  const savedTime = timeOf(saved?.updatedAt ?? null)

  return (
    <DeskStage
      tag={t("desk.cards.deckTag")}
      en="DECK"
      subtitle={t("desk.cards.mainDeckCount", { length: pickedIds.length, DECK_SIZE })}
      extra={
        frozen ? (
          <span className="dk-badge-lock">
            <HudIcon name="lock" />
            {t("desk.cards.lockedOnExpedition")}
          </span>
        ) : undefined
      }
      actions={
        <SaveChip
          failure={failure ? errorText(failure.reason) : null}
          conflicted={conflicted}
          frozen={frozen}
          busy={saving || dirty}
          savedTime={savedTime}
          onRetry={() => void deckSaves.forUser(userId)?.flush()}
          onDiscard={() => void discard()}
        />
      }
    >
      {/* 两块嵌入件之间的缝是托盘：按住能拖动整块板 */}
      <div
        ref={rootRef}
        className="dk"
        data-window-grip
        onContextMenu={onContextMenu}
      >
        <section className="dk-pool" aria-label={t("desk.cards.cardPool")}>
          <div className="dk-pool__head">
            <label className="hud-search dk-pool__search">
              <HudIcon name="search" />
              <input
                className="hud-input"
                value={query}
                maxLength={64}
                onChange={(event) =>
                  filterBy(() => setQuery(event.target.value))
                }
                placeholder={t("desk.cards.searchPlayer")}
                aria-label={t("desk.cards.searchPlayer")}
              />
            </label>
            <HudSelect
              label={t("desk.cards.sortMethod")}
              minWidth={140}
              value={sortKey}
              options={POOL_SORT_OPTIONS}
              onChange={(next) => filterBy(() => setSortKey(next))}
            />
            <button
              type="button"
              className="hud-icon-btn hud-icon-btn--sm dk-pool__dir"
              aria-label={
                sortDesc
                  ? t("desk.cards.sortDescToAsc")
                  : t("desk.cards.sortAscToDesc")
              }
              title={sortDesc ? t("desk.cards.highToLow") : t("desk.cards.lowToHigh")}
              data-desc={sortDesc || undefined}
              onClick={() => filterBy(() => setSortDesc((value) => !value))}
            >
              <HudIcon name="sort" />
            </button>
          </div>
          <PoolFilters
            filter={filter}
            query={query}
            rarities={rarities}
            countries={countries}
            onlyUsable={onlyUsable}
            usableLabel={t("desk.cards.eligibleOnly")}
            usableTitle={t("desk.cards.eligibleOnlyTitle")}
            onChange={(patch) =>
              filterBy(() => setFilter((prev) => ({ ...prev, ...patch })))
            }
            onClearQuery={() => filterBy(() => setQuery(""))}
            onOnlyUsable={(on) => filterBy(() => setOnlyUsable(on))}
          />
          {loadError && !rows ? (
            <div className="hud-empty dk-pool__empty" role="alert">
              <HudIcon name="warn" />
              <span>{loadError}</span>
              <button
                type="button"
                className="hud-btn hud-btn--sm"
                onClick={() => setReloadKey((key) => key + 1)}
              >
                {t("desk.cards.tryAgain")}
              </button>
            </div>
          ) : rows === null ? (
            <div className="hud-empty dk-pool__empty" role="status">
              <span>{t("desk.cards.flippingAlbum")}</span>
            </div>
          ) : rows.length === 0 ? (
            <div className="hud-empty dk-pool__empty" role="status">
              <HudIcon name="album" />
              <span>{t("desk.cards.albumEmpty")}</span>
              <button
                type="button"
                className="hud-btn hud-btn--primary hud-btn--sm"
                onClick={() => panel.open("packs")}
              >
                {t("desk.cards.goOpen")}
                <HudIcon name="arrow-right" />
              </button>
            </div>
          ) : (
            <div
              className="xp-pickpool dk-pool__grid"
              data-card-drop="pick"
              data-card-drop-any
              data-pick-slot={-1}
            >
              {page.length === 0 && (
                <p className="dk-pool__more hud-muted">{t("desk.cards.noCardsMatch")}</p>
              )}
              {page.map((r) => {
                const id = r.row.userCardId
                const order = picked.indexOf(id) + 1
                return (
                  <PickCard
                    key={id}
                    card={cards.get(id)!}
                    zone="pool"
                    from={-1}
                    order={order}
                    dim={full}
                    label={t("desk.cards.cardAria", { name: r.row.name, power: r.power, order: order ? t("desk.cards.deckSlot", { order }) : "" })}
                    onClick={() => toggle(id)}
                  />
                )
              })}
              {shown.length > page.length && (
                <button
                  type="button"
                  className="hud-btn hud-btn--ghost dk-pool__more"
                  onClick={() => setLimit((value) => value + PAGE)}
                >
                  {t("desk.cards.showMore", { length: page.length, length2: shown.length })}
                </button>
              )}
            </div>
          )}
        </section>

        <aside className="dk-mat" aria-label={t("desk.cards.mainDeck")}>
          <div className="dk-mat__body">
            <header className="dk-mat__head">
              <span className="dk-mat__icon" aria-hidden>
                <HudIcon name="deck" />
              </span>
              <h3>{t("desk.cards.mainDeck")}</h3>
              <span className="dk-mat__sub">
                {t("desk.cards.deckBringNote", { DECK_SIZE })}
              </span>
              <b className="hud-num dk-mat__count" aria-live="polite">
                {pickedIds.length} / {DECK_SIZE}
              </b>
            </header>

            <div className="dk-mat__pad">
              <PickSlots
                slots={DECK_SIZE}
                cards={picked}
                byId={cards}
                onTap={toggle}
                className="dk-slots"
                acceptCards
              />
            </div>
            <p className="dk-tip">
              <HudIcon name="arrow-left" />
              {t("desk.cards.dragHint2")}
            </p>

            <div className="dk-stats">
              <p className="dk-power">
                <span>{t("desk.cards.totalPower")}</span>
                <b className="hud-num">{totalPower.toLocaleString("en-US")}</b>
                <small>BP</small>
              </p>
              <ul className="dk-jobs" aria-label={t("desk.cards.jobMixAria")}>
                {JOB_ORDER.map((job) => {
                  const count = jobCount.get(job) ?? 0
                  return (
                    <li
                      key={job}
                      data-empty={count === 0 || undefined}
                      title={t("desk.cards.jobCount", { v: JOB_LABEL[job], count })}
                    >
                      <JobGlyph job={job} />
                      <span>{JOB_LABEL[job]}</span>
                      <b className="hud-num">{count}</b>
                    </li>
                  )
                })}
              </ul>
            </div>

            {frozen ? (
              <p className="dk-lock" role="note">
                <HudIcon name="lock" />
                <span>
                  {t("desk.cards.marchingLead")} <b>{marching}</b>{t("desk.cards.marchingTail")}
                </span>
              </p>
            ) : (
              <>
                <div className="dk-actions">
                  <button
                    type="button"
                    className="hud-btn hud-btn--sm"
                    disabled={!rows || supplementing}
                    onClick={oneClick}
                    title={t("desk.cards.autoLineupTitle")}
                  >
                    <HudIcon name="sparkle" />
                    {t("desk.cards.autoLineup")}
                  </button>
                  <button
                    type="button"
                    className="hud-btn hud-btn--sm hud-btn--ghost"
                    disabled={pickedIds.length === 0 || supplementing}
                    onClick={() => setConfirmClear(true)}
                  >
                    {t("desk.cards.clearSelection")}
                  </button>
                </div>
                {confirmClear && (
                  <ConfirmBar
                    message={t("desk.cards.clearConfirmMsg", { length: pickedIds.length })}
                    confirmLabel={t("desk.cards.clearSelection")}
                    danger
                    onCancel={() => setConfirmClear(false)}
                    onConfirm={() => {
                      setConfirmClear(false)
                      if (edit(makeCardSlots(DECK_SIZE))) playSfx("tick")
                    }}
                  />
                )}
                <p className="dk-note">
                  <HudIcon name="info" />
                  <span>
                    {t("desk.cards.autoLineupNote")}
                  </span>
                </p>
              </>
            )}
          </div>

          <div className="dk-mat__foot">
            <button
              type="button"
              className="hud-btn hud-btn--primary hud-btn--lg hud-btn--block dk-go"
              disabled={
                !rows ||
                pickedIds.length === 0 ||
                saving ||
                supplementing ||
                (frozen && dirty)
              }
              onClick={() => void goExpedition()}
            >
              {t("desk.cards.setOutWithTeam")}
              <HudIcon name="arrow-right" />
            </button>
          </div>
        </aside>
      </div>
      {detail && (
        <CardDetail
          key={detail.userCardId}
          hud
          card={detail}
          userId={userId}
          onClose={() => setDetail(null)}
          onDismantled={(id) => {
            deckSaves.forUser(userId)?.remove(id)
            setRows(
              (current) =>
                current?.filter((row) => row.row.userCardId !== id) ?? null
            )
          }}
          onChanged={() => setReloadKey((key) => key + 1)}
        />
      )}
    </DeskStage>
  )
}

/**
 * 顶栏右边的保存状态胶囊：自动保存中 / 已自动保存 / 尚未保存 / 出征锁定；
 * 没存上时变红，带「重试」「放弃」。
 */
function SaveChip({
  failure,
  conflicted,
  frozen,
  busy,
  savedTime,
  onRetry,
  onDiscard,
}: {
  /** 没存上的原因；存上了是 null */
  failure: string | null
  /** 服务端的卡组比草稿新：只能放弃草稿重新取 */
  conflicted: boolean
  frozen: boolean
  /** 正在存，或者有改动排着队要存 */
  busy: boolean
  savedTime: string | null
  onRetry: () => void
  onDiscard: () => void
}) {
  const t = useT()
  if (failure) {
    return (
      <div className="dk-chip" data-tone="bad" role="alert">
        <HudIcon name="warn" />
        <span className="dk-chip__text" title={failure}>
          {t("desk.cards.saveFailed", { failure })}
        </span>
        {!conflicted && (
          <button
            type="button"
            className="dk-chip__btn"
            disabled={frozen}
            onClick={onRetry}
          >
            {t("desk.cards.retry")}
          </button>
        )}
        <button
          type="button"
          className="dk-chip__btn"
          data-ghost
          title={
            conflicted ? t("desk.cards.discardDraftConflict") : t("desk.cards.discardUnsaved")
          }
          onClick={onDiscard}
        >
          {conflicted ? t("desk.cards.discardRefresh") : t("desk.cards.discard")}
        </button>
      </div>
    )
  }
  const [tone, icon, text] = frozen
    ? (["lock", "lock", t("desk.cards.statusLocked")] as const)
    : busy
      ? (["busy", "refresh", t("desk.cards.statusSaving")] as const)
      : savedTime
        ? (["good", "check", t("desk.cards.statusSaved", { savedTime })] as const)
        : (["idle", "check", t("desk.cards.statusUnsaved")] as const)
  return (
    <p className="dk-chip" data-tone={tone} role="status">
      <HudIcon name={icon} />
      <span className="dk-chip__text">{text}</span>
    </p>
  )
}
