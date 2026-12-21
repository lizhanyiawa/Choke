import { getLocale } from "@/i18n/locale"
import { rarityName } from "@/i18n/rarity"
import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react"
import { LuRecycle, LuTrash2 } from "react-icons/lu"

import { playSfx } from "@/audio/sfx"
import { GameCardFace } from "@/card/GameCardFace"
import { expToNext, isHeroCardId, levelCap } from "@/card/progression"

import {
  ApiError,
  dismantleCardsBatch,
  fetchRecycleQuota,
  fetchUserCards,
  recycleCardsBatch,
  toFace,
  type ApiUserCard,
  type CardSort,
  type RecycleQuota,
  type SortOrder,
} from "@/desk/session/api"
import { npcRecycleValue } from "@choke/shared/economy"
import { ITEMS, SHARDS_PER_DISMANTLE } from "@choke/shared/items"
import { emitTutorialEvent } from "@/tutorial/events"
import { CardDetail } from "@/desk/panels/cards/DeskCardDetail"
import { FitArea } from "@/desk/shell/FitArea"
import { startCardPointerDrag, toDeskCard } from "@/desk/lib/drag"
import { onDeskHover } from "@/desk/session/events"
import { useDeskCardIds } from "@/desk/session/presence"
import { GuestLoginButton } from "@/desk/login/GuestLoginButton"
import { usePanel } from "@/desk/hud/HudPanel"
import { HudSelect, type HudOption } from "@/desk/hud/HudSelect"
import { usePageCache } from "@/desk/hud/usePageCache"
import { BookSpread } from "@/desk/panels/cards/CardBook"
import {
  AlbumFilters,
  NO_FILTER,
  isFiltered,
  type AlbumFilter,
} from "@/desk/panels/cards/AlbumFilters"
import {
  cardFilterParams,
  defaultSortOrder,
} from "@/desk/panels/cards/cardFilter"
import "@/desk/panels/cards/album-panel.css"
import { useT, translate } from "@/i18n/messages"

const SORT_OPTIONS: HudOption<CardSort>[] = [
  { value: "recent", get label() {
    return translate(getLocale(), "desk.cards.sortRecent")
  } },
  { value: "rarity", get label() {
    return translate(getLocale(), "desk.cards.rarityLabel")
  } },
  { value: "level", get label() {
    return translate(getLocale(), "desk.cards.sortLevel")
  } },
  { value: "pp", label: "pp" },
  { value: "name", get label() {
    return translate(getLocale(), "desk.cards.sortName")
  } },
]
/** 搜索词上限（与服务端一致） */
const QUERY_MAX = 64

/** 一个跨页：左页筛选下面两排，右页三排；放不下时卡按页高缩小，不出滚动条 */
const COLS = 4
const LEFT_SIZE = COLS * 2
const RIGHT_ROWS = 3
const PAGE_SIZE = LEFT_SIZE + COLS * RIGHT_ROWS
/** 和 album-panel.css 的 .album-sheet__grid gap 一致 */
const SHEET_GAP = 10

interface Result {
  rows: ApiUserCard[]
  total: number
  error: string | null
}

/**
 * 卡册：书里的一章。左页顶上是总数、搜索、排序、批量分解 / 回收和筛选，下面两排卡；右页三排卡。
 * 卡可以拖出来放到桌上，桌上的卡拖回来放进卡册；点卡打开卡牌详情浮层。
 */
export const AlbumPanel = memo(function AlbumPanel({
  userId,
}: {
  userId: string | null
}) {
  const t = useT()
  const panel = usePanel()
  const [filter, setFilter] = useState<AlbumFilter>(NO_FILTER)
  const [moreFilters, setMoreFilters] = useState(false)
  const [query, setQuery] = useState("")
  const [deferredQuery, setDeferredQuery] = useState("")
  const [sort, setSort] = useState<CardSort>("recent")
  const [order, setOrder] = useState<SortOrder>(defaultSortOrder("recent"))
  const [page, setPage] = useState(0)
  const [detail, setDetail] = useState<ApiUserCard | null>(null)
  const [batchMode, setBatchMode] = useState<"dismantle" | "recycle" | null>(
    null
  )
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [batchConfirm, setBatchConfirm] = useState(false)
  const [batchBusy, setBatchBusy] = useState(false)
  const [batchNotice, setBatchNotice] = useState<string | null>(null)
  const [recycleQuota, setRecycleQuota] = useState<RecycleQuota | null>(null)
  const [recycleLockMsg, setRecycleLockMsg] = useState<string | null>(null)
  const [prevUserId, setPrevUserId] = useState(userId)
  const [prevRevision, setPrevRevision] = useState(panel.revision)
  const rootRef = useRef<HTMLDivElement>(null)
  const deskIds = useDeskCardIds()

  if (prevUserId !== userId) {
    setPrevUserId(userId)
    setDetail(null)
    setBatchMode(null)
    setSelectedIds([])
    setBatchConfirm(false)
    setBatchNotice(null)
    setRecycleQuota(null)
    setRecycleLockMsg(null)
  }
  if (prevRevision !== panel.revision) {
    setPrevRevision(panel.revision)
    setSelectedIds([])
    setBatchConfirm(false)
  }

  useEffect(() => {
    if (!userId || batchMode !== "recycle") return
    const ctl = new AbortController()
    fetchRecycleQuota(userId, ctl.signal)
      .then((q) => {
        if (ctl.signal.aborted) return
        setRecycleQuota(q)
        setRecycleLockMsg(null)
      })
      .catch((error: unknown) => {
        if (ctl.signal.aborted) return
        const code = error instanceof ApiError ? error.code : undefined
        setRecycleLockMsg(
          code === "feature_locked"
            ? error instanceof Error
              ? error.message
              : translate(getLocale(), "desk.cards.recycleLocked")
            : error instanceof Error
              ? error.message
              : translate(getLocale(), "desk.cards.quotaFailed")
        )
      })
    return () => ctl.abort()
  }, [userId, batchMode, panel.revision])

  const maxBatchSelect = 60

  const openDetail = useCallback((row: ApiUserCard) => {
    setDetail(row)
    emitTutorialEvent("card-detail-opened")
  }, [])

  // 详情关掉（不论哪条路径，包括合书卸载）都告诉教程，让它换成"先点开这张卡"的台词
  const detailShown = detail !== null
  useEffect(() => {
    if (!detailShown) return
    return () => emitTutorialEvent("card-detail-closed")
  }, [detailShown])
  const toggleSelect = useCallback(
    (row: ApiUserCard) => {
      if (batchBusy || isHeroCardId(row.id)) return
      setBatchConfirm(false)
      setBatchNotice(null)
      setSelectedIds((cur) => {
        if (cur.includes(row.userCardId))
          return cur.filter((id) => id !== row.userCardId)
        if (cur.length >= maxBatchSelect) return cur
        return [...cur, row.userCardId]
      })
    },
    [batchBusy, maxBatchSelect]
  )
  const exitBatchMode = useCallback(() => {
    if (batchBusy) return
    setBatchMode(null)
    setSelectedIds([])
    setBatchConfirm(false)
    setBatchNotice(null)
  }, [batchBusy])

  useEffect(() => {
    return onDeskHover("album", (value) => {
      rootRef.current?.classList.toggle("is-drop-target", Boolean(value))
    })
  }, [])

  // 防抖：只有搜索词真的变了才生效并回到第 1 页；输入后又删回原值不打扰已翻到的页码
  useEffect(() => {
    const next = query.trim()
    if (next === deferredQuery) return
    const timer = window.setTimeout(() => {
      setDeferredQuery(next)
      setPage(0)
    }, 280)
    return () => window.clearTimeout(timer)
  }, [query, deferredQuery])

  const key = userId
    ? `${userId}|${JSON.stringify(filter)}|${deferredQuery}|${sort}|${order}|${panel.revision}`
    : ""
  const loadPage = useCallback(
    async (index: number, signal: AbortSignal): Promise<Result> => {
      try {
        const data = await fetchUserCards(userId!, {
          ...cardFilterParams(filter),
          q: deferredQuery || undefined,
          sort,
          order,
          page: index,
          limit: PAGE_SIZE,
          signal,
        })
        return { rows: data.rows, total: data.total, error: null }
      } catch (error) {
        if (signal.aborted) throw error
        return {
          rows: [],
          total: 0,
          error: error instanceof Error ? error.message : translate(getLocale(), "desk.cards.loadFailed"),
        }
      }
    },
    [userId, filter, deferredQuery, sort, order]
  )
  // 同一账号换筛选 / 搜索 / 排序：新数据到之前保留上一页（stale），不闪成空骨架
  const { entries: cachedPages, stale } = usePageCache(
    key,
    page,
    PAGE_SIZE,
    loadPage,
    userId ?? ""
  )
  const currentResult = cachedPages.find(([index]) => index === page)?.[1]
  // 渲染期钳制页码：React 会丢弃这次渲染立刻重来，不会提交越界的中间帧；改 effect 反而会闪一帧空页
  if (currentResult && !currentResult.error && !stale) {
    const lastPage = Math.max(0, Math.ceil(currentResult.total / PAGE_SIZE) - 1)
    if (page > lastPage) setPage(lastPage)
  }

  if (!userId) {
    return (
      <BookSpread
        left={
          <>
            <p className="bk-note">
              {t("desk.cards.loginToView")}
            </p>
            <div className="login-actions">
              <a className="bk-btn bk-btn--main album-login" href="/auth/osu">
                {t("desk.cards.loginOsu")}
              </a>
              <GuestLoginButton className="bk-btn bk-btn--ghost album-login" />
            </div>
          </>
        }
        right={<div className="bk-empty album-fill">{t("desk.cards.notLoggedIn")}</div>}
      />
    )
  }

  const filtered = isFiltered(filter, deferredQuery)
  const selectedSet = new Set(selectedIds)
  const currentRows =
    currentResult && !currentResult.error ? currentResult.rows : null

  const resetPage = () => setPage(0)

  const changeFilter = (patch: Partial<AlbumFilter>) => {
    playSfx("tick")
    setFilter((current) => ({ ...current, ...patch }))
    resetPage()
  }
  const toggleMore = (open: boolean) => {
    if (open) playSfx("tick")
    setMoreFilters(open)
  }
  const clearQuery = () => {
    setQuery("")
    setDeferredQuery("")
    resetPage()
  }
  const clearAll = () => {
    playSfx("tick")
    setFilter(NO_FILTER)
    setQuery("")
    setDeferredQuery("")
    resetPage()
  }

  const startBatch = (mode: "dismantle" | "recycle") => {
    if (batchBusy) return
    playSfx("tick")
    if (batchMode === mode) {
      exitBatchMode()
      return
    }
    setDetail(null)
    setSelectedIds([])
    setBatchConfirm(false)
    setBatchMode(mode)
    setBatchNotice(null)
  }

  const selectCurrentPage = () => {
    // 换了筛选、新页还没到：眼前是旧条件的卡，不能整页塞进批量集合
    if (stale || !currentRows) return
    playSfx("tick")
    setBatchConfirm(false)
    setBatchNotice(null)
    const eligible = currentRows
      .filter((r) => !isHeroCardId(r.id))
      .map((r) => r.userCardId)
    setSelectedIds((cur) => {
      const next = new Set(cur)
      for (const id of eligible) {
        if (next.size >= maxBatchSelect) break
        next.add(id)
      }
      return [...next]
    })
  }
  const estimatedCoins =
    batchMode === "recycle" && currentRows
      ? selectedIds.reduce((sum, id, index) => {
          const card = currentRows.find((r) => r.userCardId === id)
          const isOverflow =
            recycleQuota != null && index >= recycleQuota.remaining
          return (
            sum +
            (card
              ? npcRecycleValue(
                  card.rarity,
                  card.level,
                  card.exp,
                  false,
                  isOverflow
                )
              : 0)
          )
        }, 0)
      : 0
  const runBatchAction = async () => {
    if (selectedIds.length === 0 || batchBusy) return
    if (!batchConfirm) {
      playSfx("tick")
      setBatchConfirm(true)
      return
    }
    setBatchBusy(true)
    setBatchNotice(null)
    try {
      if (batchMode === "recycle") {
        const res = await recycleCardsBatch(userId, selectedIds)
        playSfx("coin")
        setSelectedIds([])
        setBatchConfirm(false)
        setRecycleQuota({
          dailyLimit: res.dailyLimit,
          usedToday: res.usedToday,
          remaining: res.remaining,
        })
        const skipNote = res.skipped?.length
          ? t("desk.cards.skipNote", { length: res.skipped.length })
          : ""
        setBatchNotice(
          t("desk.cards.recycleDone", { recycledCount: res.recycledCount, coinsGained: res.coinsGained, remaining: res.remaining, dailyLimit: res.dailyLimit, skipNote })
        )
        panel.invalidate()
        return
      }
      const res = await dismantleCardsBatch(userId, selectedIds)
      playSfx("pick")
      setSelectedIds([])
      setBatchConfirm(false)
      const shardCount = res.itemsGained
        .filter((s) => s.itemId.startsWith("shard-"))
        .reduce((sum, s) => sum + s.count, 0)
      const expParts = res.itemsGained
        .filter((s) => s.itemId.startsWith("exp-"))
        .map((s) => `${ITEMS[s.itemId]?.name ?? s.itemId} ×${s.count}`)
      const skipNote = res.skipped?.length
        ? t("desk.cards.skipNote", { length: res.skipped.length })
        : ""
      const extra = [
        ...expParts,
        ...(res.expGained > 0 ? [t("desk.cards.batchExpPool", { n: res.expGained.toLocaleString("en-US") })] : []),
        ...(res.essenceGained > 0 ? [t("desk.cards.batchEssence", { n: res.essenceGained })] : []),
      ]
      setBatchNotice(
        t("desk.cards.batchDismantled", {
          count: res.removedUserCardIds.length,
          shards: shardCount,
          extra: extra.length > 0 ? t("desk.cards.batchExtra", { list: extra.join(t("desk.cards.listSep")) }) : "",
          skipNote,
        })
      )
      panel.invalidate()
    } catch (error) {
      setBatchConfirm(false)
      const code = error instanceof ApiError ? error.code : undefined
      if (code === "daily_limit_reached") {
        setBatchNotice(
          error instanceof Error ? error.message : t("desk.cards.quotaUsedUp")
        )
      } else if (code === "feature_locked") {
        setBatchNotice(
          error instanceof Error ? error.message : t("desk.cards.notUnlocked")
        )
      } else {
        setBatchNotice(
          error instanceof Error
            ? error.message
            : batchMode === "recycle"
              ? t("desk.cards.batchRecycleFailed")
              : t("desk.cards.batchDismantleFailed")
        )
      }
    } finally {
      setBatchBusy(false)
    }
  }

  const batchLabel = batchMode === "recycle" ? t("desk.cards.verbRecycle") : t("desk.cards.verbDismantle")

  const renderPage = (index: number, result: Result | null) => {
    const current = index === page
    const ready = result !== null
    const total = result?.total ?? 0
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
    const rows = result && !result.error ? result.rows : null
    const failed = ready && !!result.error
    const empty = ready && rows !== null && rows.length === 0
    /** 教程「点发光的那张卡」：当前页第一张 */
    const firstCardId = current ? rows?.[0]?.userCardId : undefined
    const busy = current && stale

    /** 一页卡位：有卡放卡，剩下的补空位；没加载完时全是空位 */
    const sheet = (
      items: ApiUserCard[] | null,
      size: number,
      label: string
    ) => (
      <FitArea
        className="album-sheet"
        cols={COLS}
        rows={size / COLS}
        gapX={SHEET_GAP}
        gapY={SHEET_GAP}
        style={{ "--cols": COLS, "--rows": size / COLS } as CSSProperties}
      >
        <div
          className="album-sheet__grid"
          style={{ visibility: ready ? undefined : "hidden" }}
          aria-label={ready && items ? label : t("desk.cards.loadingAria")}
          aria-busy={ready && !busy ? undefined : true}
        >
          {items?.map((row) => (
            <AlbumSlot
              key={row.userCardId}
              row={row}
              onDesk={deskIds.has(row.userCardId)}
              batchMode={batchMode !== null}
              selected={selectedSet.has(row.userCardId)}
              disabled={busy}
              tutorialId={
                row.userCardId === firstCardId ? "album-first-card" : undefined
              }
              onDetail={openDetail}
              onToggleSelect={toggleSelect}
            />
          ))}
          {Array.from({ length: size - (items?.length ?? 0) }, (_, i) => (
            <div className="bk-slot" key={`empty-${i}`} aria-hidden />
          ))}
        </div>
        {/* 骨架只在没数据时挂：就绪的页不再多带一份隐藏卡位 */}
        {!ready && (
          <div className="album-sheet__grid album-sheet__loading" aria-hidden>
            {Array.from({ length: size }, (_, i) => (
              <div className="bk-slot" key={i} />
            ))}
          </div>
        )}
      </FitArea>
    )

    return (
      <BookSpread
        key={index}
        rootRef={current ? rootRef : undefined}
        preload={!current}
        className={current ? "album-panel" : undefined}
        ready={ready}
        busy={busy}
        tutorialId={current ? "album-grid" : undefined}
        pager={
          totalPages > 1
            ? {
                page: Math.min(index, totalPages - 1),
                pages: totalPages,
                onPage: (next: number) => {
                  if (!stale) setPage(next)
                },
              }
            : undefined
        }
        aside={
          <p className="album-count">
            <b>{ready && !failed ? total.toLocaleString("en-US") : "—"}</b>
            <span>{filtered ? t("desk.cards.countFiltered") : t("desk.cards.countCollected")}</span>
          </p>
        }
        left={
          <>
            <div className="album-head">
              <input
                className="bk-input album-head__search"
                value={query}
                maxLength={QUERY_MAX}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t("desk.cards.searchPlayer")}
                aria-label={t("desk.cards.searchPlayer")}
              />
              <HudSelect
                look="book"
                label={t("desk.cards.sort")}
                minWidth={140}
                value={sort}
                options={SORT_OPTIONS}
                onChange={(next) => {
                  setSort(next)
                  // 换排序键时方向回到该键的默认（名字升序、其余降序）
                  setOrder(defaultSortOrder(next))
                  resetPage()
                }}
              />
              <button
                type="button"
                className="bk-chip album-head__order"
                aria-label={t("desk.cards.sortDirAria", { order: order === "asc" ? t("desk.cards.sortAsc") : t("desk.cards.sortDesc") })}
                title={t("desk.cards.sortToggleTitle")}
                onClick={() => {
                  playSfx("tick")
                  setOrder(order === "asc" ? "desc" : "asc")
                  resetPage()
                }}
              >
                {order === "asc" ? t("desk.cards.ascending") : t("desk.cards.descending")}
              </button>
              <button
                type="button"
                className={`bk-btn album-head__batch ${batchMode === "dismantle" ? "bk-btn--main" : "bk-btn--ghost"}`}
                disabled={batchBusy}
                aria-pressed={batchMode === "dismantle"}
                onClick={() => startBatch("dismantle")}
              >
                <LuTrash2 size={14} aria-hidden />
                {batchMode === "dismantle" ? t("desk.cards.exitDismantle") : t("desk.cards.bulkDismantle")}
              </button>
              <button
                type="button"
                className={`bk-btn album-head__batch ${batchMode === "recycle" ? "bk-btn--main" : "bk-btn--ghost"}`}
                disabled={batchBusy}
                aria-pressed={batchMode === "recycle"}
                onClick={() => startBatch("recycle")}
              >
                <LuRecycle size={14} aria-hidden />
                {batchMode === "recycle" ? t("desk.cards.exitRecycle") : t("desk.cards.bulkRecycle")}
              </button>
            </div>

            {batchMode && (
              <div
                className="album-batch-bar"
                role="region"
                aria-label={t("desk.cards.batchBarAria", { batchLabel })}
              >
                <button
                  type="button"
                  className="bk-btn bk-btn--ghost"
                  disabled={
                    busy ||
                    !rows ||
                    rows.length === 0 ||
                    batchBusy ||
                    Boolean(batchMode === "recycle" && recycleLockMsg)
                  }
                  onClick={selectCurrentPage}
                >
                  {t("desk.cards.selectPage")}
                </button>
                <button
                  type="button"
                  className="bk-btn bk-btn--ghost"
                  disabled={selectedIds.length === 0 || batchBusy}
                  onClick={() => {
                    playSfx("tick")
                    setSelectedIds([])
                    setBatchConfirm(false)
                  }}
                >
                  {t("desk.cards.clearSelection")}
                </button>
                <span className="album-batch-bar__info" aria-live="polite">
                  {batchMode === "recycle" ? (
                    (recycleLockMsg ?? (
                      <>
                        {t("desk.cards.recycleSummary", { length: selectedIds.length, estimatedCoins, recycleQuota: recycleQuota
                          ? recycleQuota.remaining > 0
                            ? `${recycleQuota.remaining}/${recycleQuota.dailyLimit}`
                            : t("desk.cards.recycleQuotaZero")
                          : "—/—" })}
                      </>
                    ))
                  ) : (
                    <>
                      {t("desk.cards.dismantleSummary", { length: selectedIds.length, length2: selectedIds.length * SHARDS_PER_DISMANTLE })}
                    </>
                  )}
                </span>
                <button
                  type="button"
                  className={`bk-btn ${batchConfirm ? "album-batch-bar__danger" : "bk-btn--main"}`}
                  disabled={
                    selectedIds.length === 0 ||
                    batchBusy ||
                    Boolean(batchMode === "recycle" && recycleLockMsg)
                  }
                  onClick={() => void runBatchAction()}
                >
                  {batchMode === "recycle" ? <LuRecycle size={14} aria-hidden /> : <LuTrash2 size={14} aria-hidden />}
                  {batchBusy
                    ? t("desk.cards.batchBusy", { batchLabel })
                    : batchConfirm
                      ? t("desk.cards.batchConfirm", { batchLabel, length: selectedIds.length })
                      : `${batchLabel} (${selectedIds.length})`}
                </button>
                {batchNotice && (
                  <div className="album-batch-bar__notice" role="status">
                    {batchNotice}
                  </div>
                )}
              </div>
            )}

            <AlbumFilters
              filter={filter}
              query={deferredQuery}
              more={current && moreFilters}
              onChange={changeFilter}
              onClearQuery={clearQuery}
              onClearAll={clearAll}
              onMore={toggleMore}
            />

            {!empty &&
              !failed &&
              sheet(rows && rows.slice(0, LEFT_SIZE), LEFT_SIZE, t("desk.cards.leftPage"))}
          </>
        }
        right={
          failed ? (
            <div className="bk-empty bk-error album-fill" role="alert">
              <span>{t("desk.cards.albumLoadFailed", { error: result.error ?? "" })}</span>
              <button
                type="button"
                className="bk-btn"
                onClick={panel.invalidate}
              >
                {t("desk.cards.retry")}
              </button>
            </div>
          ) : empty ? (
            // 有筛选生效导致 0 张 ≠ 卡册真的是空的：前者给「清空筛选」，后者给「去开包」
            <div className="bk-empty album-fill">
              <span>
                {filtered ? t("desk.cards.emptyFiltered") : t("desk.cards.emptyAlbum")}
              </span>
              {filtered ? (
                <button
                  type="button"
                  className="bk-btn bk-btn--main"
                  onClick={clearAll}
                >
                  {t("desk.cards.clearFilters")}
                </button>
              ) : (
                <button
                  type="button"
                  className="bk-btn bk-btn--main"
                  onClick={() => panel.open("packs")}
                >
                  {t("desk.cards.goOpenPacks")}
                </button>
              )}
            </div>
          ) : (
            sheet(
              rows && rows.slice(LEFT_SIZE),
              PAGE_SIZE - LEFT_SIZE,
              t("desk.cards.rightPage")
            )
          )
        }
      />
    )
  }

  return (
    <>
      {cachedPages.map(([index, result]) => renderPage(index, result))}
      {detail && (
        <CardDetail
          key={detail.userCardId}
          hud
          card={detail}
          userId={userId}
          onClose={() => setDetail(null)}
          onChanged={panel.invalidate}
        />
      )}
    </>
  )
})

const AlbumSlot = memo(function AlbumSlot({
  row,
  onDesk,
  batchMode,
  selected,
  tutorialId,
  disabled,
  onDetail,
  onToggleSelect,
}: {
  row: ApiUserCard
  onDesk: boolean
  batchMode: boolean
  selected: boolean
  /** 旧页占位（新筛选的数据还没到）：只看不点 */
  disabled: boolean
  tutorialId?: string
  onDetail: (row: ApiUserCard) => void
  onToggleSelect: (row: ApiUserCard) => void
}) {
  const t = useT()
  const face = toFace(row)
  const hero = isHeroCardId(row.id)
  const disabledInBatch = batchMode && hero
  const handleActivate = () => {
    if (disabled) return
    if (batchMode) {
      if (disabledInBatch) return
      playSfx("tick")
      onToggleSelect(row)
      return
    }
    playSfx("pick")
    onDetail(row)
  }
  return (
    <div
      className={`album-slot ${onDesk ? "is-on-desk" : ""} ${batchMode ? "is-batch" : ""} ${disabledInBatch ? "is-batch-disabled" : ""} ${selected ? "is-selected" : ""}`}
      data-user-card={row.userCardId}
      data-tutorial-id={tutorialId}
      role="button"
      tabIndex={disabledInBatch ? -1 : 0}
      aria-pressed={batchMode ? selected : undefined}
      aria-disabled={disabled || undefined}
      title={disabledInBatch ? t("desk.cards.signatureNoDismantle") : undefined}
      aria-label={`${row.name}，${rarityName(row.rarity, getLocale())}，Lv.${row.level}${row.foil ? t("desk.cards.ariaFoil") : ""}${onDesk ? t("desk.cards.ariaOnDesk") : ""}${batchMode ? (selected ? t("desk.cards.ariaSelected") : t("desk.cards.ariaClickSelect")) : t("desk.cards.ariaViewDetails")}`}
      onPointerDown={
        batchMode
          ? undefined
          : (event) =>
              startCardPointerDrag(event, {
                card: toDeskCard(face, row.userCardId),
              })
      }
      onClick={handleActivate}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault()
          handleActivate()
        }
      }}
    >
      <GameCardFace card={face} eager />
      {batchMode && !disabledInBatch && (
        <span className="album-slot__check" aria-hidden>
          ✓
        </span>
      )}
      <div className="album-slot__tags">
        {onDesk && <span className="bk-tag album-slot__on-desk">{t("desk.cards.onDesk")}</span>}
        {row.level < levelCap(hero) && <ReadyBadge row={row} />}
      </div>
    </div>
  )
})

function ReadyBadge({ row }: { row: ApiUserCard }) {
  const t = useT()
  const need = expToNext(row.level, row.rarity, isHeroCardId(row.id))
  if (need <= 0 || row.exp < need) return null
  return <span className="bk-tag album-slot__ready">{t("desk.cards.upgradable")}</span>
}
