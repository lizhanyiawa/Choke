import { useReducer, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from "react"

import { playSfx } from "@/audio/sfx"
import { battlePower } from "@/card/data"
import { MARKET_MAX_PRICE, essenceOf } from "@/card/economy"
import {
  breakthroughCoinCost,
  constellationCap,
  expToNext,
  investedExp,
  refundExpOf,
  isHeroCardId,
  levelCap,
  totalExpAtLevel,
} from "@choke/shared/progression"
import { constellationShardCost, defaultListingPrice, npcRecycleValue } from "@choke/shared/economy"
import { MOD_SYSTEM_ENABLED } from "@choke/shared/feature-flags"
import { ITEMS, shardItemId, type ItemStack } from "@choke/shared/items"
import { skillById } from "@choke/shared/skills"
import { defaultSubJobFor, isSubJobOf, type SubJob } from "@choke/shared/sub-jobs"
import type { Rarity } from "@choke/shared/types"
import { useT, translate } from "@/i18n/messages"
import { useModal } from "@/ui/useModal"

import { emitTutorialEvent, TUTORIAL_CLOSE_PANEL_EVENT } from "@/tutorial/events"
import { useTutorialProgress } from "@/tutorial/store"
import { isModuleUnlocked, lockHintOf } from "@/tutorial/unlocks"

import {
  ApiError,
  allocateExpPool,
  ascendCard,
  dismantleCard,
  enhanceCard,
  feedCardsToCard,
  feedCardShards,
  fetchFodderCandidates,
  fetchRecycleQuota,
  recycleCardsBatch,
  switchCardSubJob,
  unlockCardSubJob,
  type ApiFodderCandidate,
  type RecycleQuota,
  fetchFuel,
  fetchMe,
  fetchResonance,
  fetchSkillRerollInfo,
  fetchUserCards,
  levelUpCard,
  listMarketCard,
  rerollCardSkill,
  toFace,
  type ApiUserCard,
  type ItemWallet,
  type ResonanceOverview,
  type SkillRerollInfo,
} from "@/desk/session/api"
import { emitDeskData } from "@/desk/session/events"
import { getLocale } from "@/i18n/locale"

export interface CardDetailProps {
  card: ApiUserCard
  userId: string | null
  readOnly?: boolean
  onClose: () => void
  onChanged?: () => void
  onDismantled?: (userCardId: number) => void
}

type Pending =
  | { kind: "ascend"; material?: ApiUserCard; useShards?: boolean }
  | { kind: "list"; value: number }
  | { kind: "dismantle" }
  | { kind: "recycle" }
  | { kind: "exp"; amount: number }
  | { kind: "foil" }
  | { kind: "reroll" }

interface Message {
  text: string
  error?: boolean
}

/** 分解成功后留这么久给玩家看反馈，再关弹窗 */
const DISMANTLE_CLOSE_MS = 1100
/** 与 card-detail-out 的时长一致 */
const CLOSE_MS = 160

function describeStacks(stacks: readonly ItemStack[]): string {
  return stacks.map((stack) => `${ITEMS[stack.itemId]?.name ?? stack.itemId} ×${stack.count}`).join("、")
}

/** 详情的读写与确认状态由两个视图共用，具体按钮和标签页留在视图。 */
export function useCardDetail({ card, userId, readOnly = false, onClose, onChanged, onDismantled }: CardDetailProps) {
  const t = useT()
  const [current, setCurrent] = useState(card)
  const [fuel, setFuel] = useState<ApiUserCard[]>([])
  const [busy, setBusyLabel] = useState<string | null>(null)
  const running = useRef(false)
  function setBusy(label: string | null) {
    running.current = label !== null
    setBusyLabel(label)
  }
  const [message, setMessage] = useState<Message | null>(null)
  const [pending, setPending] = useState<Pending | null>(null)
  const [listed, setListed] = useState(false)
  const [essence, setEssence] = useState<number | null>(null)
  const [expPool, setExpPool] = useState<number | null>(null)
  const [expAllocInput, setExpAllocInput] = useState("")
  const [items, setItems] = useState<ItemWallet | null>(null)
  const [coins, setCoins] = useState<number | null>(null)
  const [rerollInfo, setRerollInfo] = useState<SkillRerollInfo | null>(null)
  const [meLoadFailed, setMeLoadFailed] = useState(false)
  const [fuelLoadFailed, setFuelLoadFailed] = useState(false)
  const [rerollLoadFailed, setRerollLoadFailed] = useState(false)
  const [reloadKey, retry] = useReducer((n: number) => n + 1, 0)
  const [resonance, setResonance] = useState<ResonanceOverview | null>(null)
  const [mirrorCards, setMirrorCards] = useState<ApiUserCard[]>([])
  const [mirrorPickerOpen, setMirrorPickerOpen] = useState(false)
  const [selectingSlot, setSelectingSlot] = useState<number | null>(null)
  const [price, setPrice] = useState(() => String(defaultListingPrice(card.rarity)))
  const [fodderRows, setFodderRows] = useState<ApiFodderCandidate[] | null>(null)
  const [fodderLoading, setFodderLoading] = useState(false)
  const [recycleQuota, setRecycleQuota] = useState<RecycleQuota | null>(null)
  const progress = useTutorialProgress(userId)
  const marketUnlocked = isModuleUnlocked("market", progress)
  const dialogRef = useRef<HTMLDivElement>(null)
  const [fuelVersion, reloadFuel] = useReducer((n: number) => n + 1, 0)
  const [skillVersion, reloadSkill] = useReducer((n: number) => n + 1, 0)
  const closeTimer = useRef<number | undefined>(undefined)
  const closing = useRef(false)
  const [isClosing, setClosing] = useState(false)

  const face = useMemo(() => toFace(current), [current])
  const loadFailures = [
    meLoadFailed && t("desk.cards.loadFailMe"),
    fuelLoadFailed && t("desk.cards.loadFailFuel"),
    rerollLoadFailed && t("desk.cards.loadFailReroll"),
  ].filter((item): item is string => Boolean(item))

  /** 玩家自己关掉（×、点外面、Esc）：先播一小段退场动画，再真正合上 */
  const close = () => {
    if (closing.current) return
    closing.current = true
    playSfx("close")
    setClosing(true)
    closeTimer.current = window.setTimeout(onClose, CLOSE_MS)
  }

  // Esc 先收起确认条，再关弹窗
  /** 教程期间防误触：仅点击弹窗左右两侧空白区域时才允许暂时关闭，避免点到上下方的对话框区域误关 */
  const handleBackdropClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (document.querySelector(".tut-layer")) {
      const panel = event.currentTarget.querySelector<HTMLElement>(".card-detail__panel")
      if (panel) {
        const rect = panel.getBoundingClientRect()
        if (event.clientX >= rect.left && event.clientX <= rect.right) {
          return
        }
      }
    }
    close()
  }

  const closeRef = useRef(close)
  useEffect(() => {
    closeRef.current = close
  })

  useEffect(() => {
    const onTutorialClose = () => closeRef.current()
    window.addEventListener(TUTORIAL_CLOSE_PANEL_EVENT, onTutorialClose)
    return () => window.removeEventListener(TUTORIAL_CLOSE_PANEL_EVENT, onTutorialClose)
  }, [])

  useModal(dialogRef, {
    onClose: () => (pending ? setPending(null) : close()),
  })

  useEffect(() => {
    // 卡被抽出来放到面前
    playSfx("paper")
    return () => window.clearTimeout(closeTimer.current)
  }, [])

  useEffect(() => {
    if (readOnly || !userId) return
    let cancelled = false
    fetchMe()
      .then((data) => {
        if (!cancelled) {
          setMeLoadFailed(false)
          setEssence(data.essence)
          setExpPool(data.expPool ?? 0)
          setItems(data.items ?? {})
          setCoins(data.coins)
        }
      })
      .catch(() => {
        if (!cancelled) setMeLoadFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [readOnly, userId, reloadKey])

  useEffect(() => {
    if (readOnly || !userId) return
    const controller = new AbortController()
    fetchFuel(userId, card.userCardId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setFuelLoadFailed(false)
          setFuel(data.rows)
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setFuelLoadFailed(true)
      })
    return () => controller.abort()
  }, [readOnly, userId, card.userCardId, reloadKey, fuelVersion])

  useEffect(() => {
    if (readOnly || !userId || isHeroCardId(card.id)) return
    const controller = new AbortController()
    fetchSkillRerollInfo(userId, card.userCardId, controller.signal)
      .then((info) => {
        if (!controller.signal.aborted) {
          setRerollLoadFailed(false)
          setRerollInfo(info)
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setRerollLoadFailed(true)
      })
    return () => controller.abort()
  }, [readOnly, userId, card.id, card.userCardId, reloadKey, skillVersion])

  useEffect(() => {
    if (readOnly || !userId || !isHeroCardId(card.id)) return
    const controller = new AbortController()
    fetchResonance(userId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResonance(data)
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return
        setMessage({
          text: reason instanceof Error ? translate(getLocale(), "desk.cards.resonanceLoadFailedMsg", { message: reason.message }) : translate(getLocale(), "desk.cards.resonanceLoadFailed"),
          error: true,
        })
      })
    ;(async () => {
      try {
        const first = await fetchUserCards(userId, {
          cardType: "mirror",
          limit: 60,
          page: 0,
          signal: controller.signal,
        })
        const all = [...first.rows]
        const totalPages = Math.ceil(first.total / 60)
        for (let p = 1; p < totalPages; p += 1) {
          if (controller.signal.aborted) return
          const next = await fetchUserCards(userId, {
            cardType: "mirror",
            limit: 60,
            page: p,
            signal: controller.signal,
          })
          all.push(...next.rows)
        }
        if (!controller.signal.aborted) {
          setMirrorCards(all)
        }
      } catch (reason: unknown) {
        if (controller.signal.aborted) return
        setMessage({
          text: reason instanceof Error ? translate(getLocale(), "desk.cards.mirrorLoadFailedMsg", { message: reason.message }) : translate(getLocale(), "desk.cards.mirrorLoadFailed"),
          error: true,
        })
      }
    })()
    return () => controller.abort()
  }, [readOnly, userId, card.id])

  useEffect(() => {
    if (readOnly || !userId || isHeroCardId(card.id)) return
    const controller = new AbortController()
    fetchRecycleQuota(userId, controller.signal)
      .then((q) => {
        if (!controller.signal.aborted) setRecycleQuota(q)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [readOnly, userId, card.id, reloadKey])

  const hero = isHeroCardId(current.id)
  const cap = levelCap(hero)
  const conCap = constellationCap(hero)
  const need = expToNext(current.level, current.rarity, hero)
  const maxed = current.level >= cap
  const canLevel = !maxed && current.exp >= need
  const btCoins = breakthroughCoinCost(current.level)
  const ownShardId = shardItemId(current.rarity)
  const ownShardCount = items?.[ownShardId] ?? 0
  const sameCardFuel = fuel.filter((row) => row.id === current.id).length
  const shardAscendCost = constellationShardCost(current.rarity)
  const subJob = isSubJobOf(current.subJob, current.job) ? current.subJob : defaultSubJobFor(current.job)
  const unlockedSubJobs: SubJob[] = useMemo(() => {
    const set = new Set<SubJob>()
    for (const item of current.unlockedSubJobs ?? []) {
      if (isSubJobOf(item, current.job)) set.add(item)
    }
    set.add(subJob)
    return [...set]
  }, [current.unlockedSubJobs, current.job, subJob])
  const recycleCoins = useMemo(
    () =>
      hero
        ? 0
        : npcRecycleValue(
            current.rarity,
            current.level,
            current.exp,
            hero,
            recycleQuota ? recycleQuota.remaining <= 0 : false,
          ),
    [hero, current.rarity, current.level, current.exp, recycleQuota],
  )
  const resonatedSources = useMemo(
    () => new Set(resonance?.records.map((r) => r.sourceCardId) ?? []),
    [resonance],
  )
  const availableMirrors = useMemo(
    () => mirrorCards.filter((m) => !resonatedSources.has(m.id)),
    [mirrorCards, resonatedSources],
  )
  const canAscend =
    current.constellation < conCap &&
    (hero ? availableMirrors.length > 0 : sameCardFuel > 0 || ownShardCount >= shardAscendCost)
  const expPct = maxed ? 100 : Math.min(100, (current.exp / Math.max(1, need)) * 100)
  const expRoom = Math.max(
    0,
    totalExpAtLevel(cap, current.rarity, hero) - investedExp(current.level, current.exp, current.rarity, hero),
  )
  const dismantleEssence = essenceOf(current.rarity, current.foil)
  const dismantleExp = refundExpOf(current.level, current.exp, current.rarity, hero)
  const bp = battlePower(face)

  async function run<
    T extends { card: ApiUserCard; essence?: number; items?: ItemWallet; coins?: number },
  >(
    label: string,
    action: () => Promise<T>,
    done: (result: T) => string,
    sound: () => void,
  ) {
    if (!userId || readOnly || running.current) return
    setBusy(label)
    setMessage(null)
    try {
      const result = await action()
      sound()
      setCurrent(result.card)
      if (typeof result.essence === "number") setEssence(result.essence)
      if (result.items) setItems(result.items)
      if (typeof result.coins === "number") setCoins(result.coins)
      setMessage({ text: done(result) })
      onChanged?.()
      reloadFuel()
    } catch (error) {
      playSfx("error")
      const code = error instanceof ApiError ? error.code : undefined
      let text: string
      if (code === "card_listed") {
        setListed(true)
        text = t("desk.cards.errListed")
      } else if (code === "in_expedition") {
        text = t("desk.cards.errInExpedition")
      } else if (code === "not_enough_coins") {
        text = t("desk.cards.errNoCoins")
      } else if (code === "not_enough_exp") {
        text = t("desk.cards.errNoExp")
      } else if (code === "not_enough_items") {
        text = t("desk.cards.errNoMaterials")
      } else if (code === "already_foil") {
        text = t("desk.cards.errAlreadyFoil")
      } else if (code === "feature_locked") {
        text = error instanceof ApiError ? error.message : t("desk.cards.errLocked")
      } else {
        text = error instanceof Error ? error.message : t("desk.cards.errActionFailed")
      }
      setMessage({ text, error: true })
    } finally {
      setBusy(null)
    }
  }

  const levelUp = () => {
    if (!userId) return
    return run(
      "level",
      () => levelUpCard(userId, current.userCardId),
      (result) => t("desk.cards.levelUpDone", { spent: result.spent }),
      () => {
        playSfx("levelup")
        emitTutorialEvent("card-upgraded")
      },
    )
  }

  const allocateExp = async (amount: number) => {
    if (!userId || readOnly || running.current || listed) return
    if (!Number.isInteger(amount) || amount <= 0) {
      setMessage({ text: t("desk.cards.expInvalid"), error: true })
      return
    }
    setBusy("exp-pool")
    setMessage(null)
    try {
      const result = await allocateExpPool(userId, current.userCardId, amount)
      playSfx("levelup")
      setCurrent(result.card)
      setExpPool(result.expPool)
      setExpAllocInput("")
      setMessage({ text: t("desk.cards.expAllocated", { toLocaleString: result.spent.toLocaleString("en-US") }) })
      onChanged?.()
      emitDeskData("user")
    } catch (error) {
      playSfx("error")
      const code = error instanceof ApiError ? error.code : undefined
      if (code === "not_enough_exp_pool") {
        fetchMe()
          .then((me) => setExpPool(me.expPool ?? 0))
          .catch(() => {})
      }
      let text: string
      if (code === "card_listed") {
        setListed(true)
        text = t("desk.cards.expListedBlock")
      } else if (code === "max_level") {
        text = t("desk.cards.expMaxLevel")
      } else if (code === "exp_over_cap" || code === "not_enough_exp_pool") {
        text = error instanceof ApiError ? error.message : t("desk.cards.expAllocFailed")
      } else {
        text = error instanceof Error ? error.message : t("desk.cards.expAllocFailed")
      }
      setMessage({ text, error: true })
    } finally {
      setBusy(null)
    }
  }

  const ascend = async (opts?: { material?: ApiUserCard; useShards?: boolean }) => {
    if (!userId || readOnly || running.current) return
    setBusy("ascend")
    setMessage(null)
    try {
      const result = await ascendCard(
        userId,
        current.userCardId,
        opts?.useShards ? { useShards: true } : opts?.material?.userCardId,
      )
      if (opts?.useShards) {
        fetchMe().then((me) => setItems(me.items ?? {})).catch(() => {})
      }
      playSfx("levelup", { rate: 1.25 })
      setCurrent(result.card)
      if (result.resonance && result.summary) {
        setResonance({ records: result.resonance, summary: result.summary })
      }
      if (opts?.material) {
        setMirrorCards((prev) => prev.filter((c) => c.userCardId !== result.consumedUserCardId))
        setMirrorPickerOpen(false)
      }
      const resMsg = result.addedResonance
        ? t("desk.cards.constellationResonance", { toFixed: (result.addedResonance.valueBp / 100).toFixed(1), attribute: result.addedResonance.attribute })
        : result.capped
          ? t("desk.cards.constellationSlotsFull")
          : t("desk.cards.constellationUp")
      setMessage({ text: resMsg })
      onChanged?.()
      reloadFuel()
    } catch (error) {
      playSfx("error")
      const code = error instanceof ApiError ? error.code : undefined
      let text: string
      if (code === "duplicate_source") text = t("desk.cards.errDuplicateSource")
      else if (code === "invalid_material") text = t("desk.cards.errInvalidMaterial")
      else if (code === "in_expedition") text = t("desk.cards.errMirrorInExpedition")
      else if (code === "max_constellation") text = t("desk.cards.errMaxConstellation")
      else if (code === "missing_material") text = t("desk.cards.errMissingMaterial")
      else text = error instanceof Error ? error.message : t("desk.cards.constellationFailed")
      setMessage({ text, error: true })
    } finally {
      setBusy(null)
    }
  }

  const doReroll = async (slot: number, skillId?: string) => {
    if (!userId || readOnly || running.current || listed) return
    setBusy(`reroll-${slot}`)
    setMessage(null)
    try {
      const result = await rerollCardSkill(userId, current.userCardId, { slot, skillId })
      playSfx("shine")
      setCurrent(result.card)
      setCoins(result.coins)
      setItems(result.items)
      setSelectingSlot(null)
      setRerollInfo((prev) =>
        prev
          ? {
              ...prev,
              skillRerollCount: result.skillRerollCount,
              pityInterval: result.pityInterval,
              remainingUntilSelect: Math.max(0, result.pityInterval - 1 - result.skillRerollCount),
              selectReady: result.selectReady,
            }
          : prev,
      )
      const prevName = skillById(result.previousSkillId)?.name ?? result.previousSkillId
      const nextName = skillById(result.newSkillId)?.name ?? result.newSkillId
      setMessage({
        text: `${result.mode === "select" ? t("desk.cards.rerollSelect") : t("desk.cards.rerollRandom")}：${prevName} → ${nextName}`,
      })
      onChanged?.()
      reloadSkill()
    } catch (error) {
      playSfx("error")
      const code = error instanceof ApiError ? error.code : undefined
      if (code === "card_listed") {
        setListed(true)
        setSelectingSlot(null)
        setMessage({ text: t("desk.cards.rerollListed"), error: true })
      } else if (code === "in_expedition") {
        setSelectingSlot(null)
        setMessage({ text: t("desk.cards.rerollInExpedition"), error: true })
      } else if (code === "select_not_ready" || code === "skill_id_required") {
        reloadSkill()
        setMessage({ text: error instanceof Error ? error.message : t("desk.cards.rerollStateChanged"), error: true })
      } else if (code === "not_enough_coins") {
        setMessage({ text: error instanceof Error ? error.message : t("desk.cards.rerollNoCoins"), error: true })
      } else if (code === "not_enough_items") {
        setMessage({ text: error instanceof Error ? error.message : t("desk.cards.rerollNoShards"), error: true })
      } else {
        setMessage({ text: error instanceof Error ? error.message : t("desk.cards.rerollFailed"), error: true })
      }
    } finally {
      setBusy(null)
    }
  }

  const enhance = () => {
    if (!userId) return
    return run(
      "foil",
      () => enhanceCard(userId, current.userCardId, "foil"),
      () => t("desk.cards.foilDone"),
      () => playSfx("shine"),
    )
  }

  const reroll = () => {
    if (!userId) return
    return run(
      "foil-reroll",
      () => enhanceCard(userId, current.userCardId, "reroll"),
      () => t("desk.cards.foilRerolled"),
      () => playSfx("shine"),
    )
  }

  /** 通用分解：任意卡 → 碎片（闪卡另给精华），本体卡除外。成功后先给反馈，稍后再关弹窗。 */
  const dismantle = async () => {
    if (!userId || readOnly || running.current) return
    setBusy("dismantle")
    setMessage(null)
    let ok = false
    try {
      const result = await dismantleCard(userId, current.userCardId)
      ok = true
      playSfx("shatter")
      setEssence(result.essence)
      setExpPool(result.expPool)
      setItems(result.items)
      setMessage({
        text: t("desk.cards.dismantleDone", { itemsGained: describeStacks(result.itemsGained), expGained: result.expGained > 0 ? t("desk.cards.dismantleDoneExp", { toLocaleString: result.expGained.toLocaleString("en-US") }) : "", essenceGained: result.essenceGained > 0 ? t("desk.cards.dismantleDoneEssence", { essenceGained: result.essenceGained }) : "" }),
      })
      onDismantled?.(result.removedUserCardId)
      onChanged?.()
      emitDeskData("packs")
      closeTimer.current = window.setTimeout(onClose, DISMANTLE_CLOSE_MS)
    } catch (error) {
      playSfx("error")
      setMessage({ text: error instanceof Error ? error.message : t("desk.cards.dismantleFailed"), error: true })
    } finally {
      if (!ok) setBusy(null)
    }
  }

  const askList = () => {
    if (!userId || readOnly || running.current) return
    if (!marketUnlocked) {
      setMessage({ text: t("desk.cards.listLocked2", { progress: lockHintOf("market", progress) }), error: true })
      return
    }
    const value = Number(price)
    if (!Number.isInteger(value) || value <= 0 || value > MARKET_MAX_PRICE) {
      setMessage({
        text: t("desk.cards.listPriceInvalid", { toLocaleString: MARKET_MAX_PRICE.toLocaleString("en-US") }),
        error: true,
      })
      return
    }
    setMessage(null)
    setPending({ kind: "list", value })
  }

  const list = async (value: number) => {
    if (!userId || readOnly || running.current) return
    setBusy("list")
    setMessage(null)
    try {
      await listMarketCard(userId, current.userCardId, value)
      playSfx("coin")
      setListed(true)
      setMessage({ text: t("desk.cards.listDone", { toLocaleString: value.toLocaleString("en-US") }) })
      onChanged?.()
      emitDeskData("packs")
    } catch (error) {
      playSfx("error")
      const code = error instanceof ApiError ? error.code : undefined
      let text: string
      if (code === "already_listed") {
        setListed(true)
        text = t("desk.cards.listAlready")
      } else if (code === "in_deck") {
        text = t("desk.cards.listInDeck")
      } else if (code === "in_expedition") {
        text = t("desk.cards.listInExpedition")
      } else if (code === "not_enough_coins") {
        text = t("desk.cards.listNoDeposit")
      } else if (code === "price_out_of_band" || code === "feature_locked") {
        text = error instanceof ApiError ? error.message : t("desk.cards.listCant")
      } else {
        text = error instanceof Error ? error.message : t("desk.cards.listFailed")
      }
      setMessage({ text, error: true })
    } finally {
      setBusy(null)
    }
  }

  const unlockSubJob = async (target: SubJob) => {
    if (!userId || readOnly || running.current || listed) return
    setBusy("subjob")
    setMessage(null)
    try {
      const res = await unlockCardSubJob(userId, current.userCardId, target)
      playSfx("levelup")
      setCurrent((prev) => ({ ...prev, subJob: res.subJob, unlockedSubJobs: res.unlockedSubJobs }))
      setCoins(res.coins)
      setMessage({ text: t("desk.cards.subJobUnlocked") })
      onChanged?.()
      emitDeskData("user")
    } catch (error) {
      playSfx("error")
      setMessage({ text: error instanceof Error ? error.message : t("desk.cards.errActionFailed"), error: true })
    } finally {
      setBusy(null)
    }
  }

  const switchSubJob = async (target: SubJob) => {
    if (!userId || readOnly || running.current || listed || target === subJob) return
    setBusy("subjob")
    setMessage(null)
    try {
      const res = await switchCardSubJob(userId, current.userCardId, target)
      playSfx("tab")
      setCurrent((prev) => ({ ...prev, subJob: res.subJob, unlockedSubJobs: res.unlockedSubJobs }))
      setMessage({ text: t("desk.cards.subJobSwitched") })
      onChanged?.()
    } catch (error) {
      playSfx("error")
      setMessage({ text: error instanceof Error ? error.message : t("desk.cards.errActionFailed"), error: true })
    } finally {
      setBusy(null)
    }
  }

  const loadFodder = async () => {
    if (!userId || readOnly || fodderLoading) return
    setFodderLoading(true)
    try {
      const res = await fetchFodderCandidates(userId, current.userCardId)
      setFodderRows(res.rows)
    } catch {
      setFodderRows([])
    } finally {
      setFodderLoading(false)
    }
  }

  const feedShards = async (shardRarity: Rarity, count: number) => {
    if (!userId || readOnly || running.current || listed || count <= 0) return
    setBusy("feed-shards")
    setMessage(null)
    try {
      const res = await feedCardShards(userId, current.userCardId, shardRarity, count)
      playSfx("levelup")
      setCurrent(res.card)
      setItems(res.items)
      setMessage({ text: t("desk.cards.feedExpDone", { exp: res.expGained.toLocaleString("en-US") }) })
      onChanged?.()
      emitDeskData("user")
    } catch (error) {
      playSfx("error")
      setMessage({ text: error instanceof Error ? error.message : t("desk.cards.errActionFailed"), error: true })
    } finally {
      setBusy(null)
    }
  }

  const feedFodderCards = async (fodderIds: number[]) => {
    if (!userId || readOnly || running.current || listed || fodderIds.length === 0) return
    setBusy("feed-cards")
    setMessage(null)
    try {
      const res = await feedCardsToCard(userId, current.userCardId, fodderIds)
      playSfx("levelup")
      setCurrent(res.card)
      if (typeof res.essence === "number") setEssence(res.essence)
      setFodderRows((prev) => (prev ? prev.filter((r) => !res.consumedIds.includes(r.userCardId)) : prev))
      setMessage({ text: t("desk.cards.feedExpDone", { exp: res.expGained.toLocaleString("en-US") }) })
      onChanged?.()
      reloadFuel()
      emitDeskData("packs")
    } catch (error) {
      playSfx("error")
      setMessage({ text: error instanceof Error ? error.message : t("desk.cards.errActionFailed"), error: true })
    } finally {
      setBusy(null)
    }
  }

  const recycleSelf = async () => {
    if (!userId || readOnly || running.current || hero) return
    setBusy("recycle")
    setMessage(null)
    let ok = false
    try {
      const res = await recycleCardsBatch(userId, [current.userCardId])
      ok = true
      playSfx("coin")
      setCoins(res.coins)
      setMessage({ text: t("desk.cards.recycleSingleDone", { coins: res.coinsGained.toLocaleString("en-US") }) })
      onDismantled?.(current.userCardId)
      onChanged?.()
      emitDeskData("packs")
      closeTimer.current = window.setTimeout(onClose, DISMANTLE_CLOSE_MS)
    } catch (error) {
      playSfx("error")
      setMessage({ text: error instanceof Error ? error.message : t("desk.cards.errActionFailed"), error: true })
    } finally {
      if (!ok) setBusy(null)
    }
  }

  const confirmPending = () => {
    const action = pending
    setPending(null)
    if (!action) return
    if (action.kind === "ascend") void ascend({ material: action.material, useShards: action.useShards })
    else if (action.kind === "recycle") void recycleSelf()
    else if (action.kind === "list") void list(action.value)
    else if (action.kind === "exp") void allocateExp(action.amount)
    else if (action.kind === "foil") void enhance()
    else if (action.kind === "reroll") void reroll()
    else void dismantle()
  }

  return {
    listingNote: MOD_SYSTEM_ENABLED && current.chips?.length ? t("market.chipsStay") : t("desk.cards.listingNote"),
    progress, marketUnlocked, dialogRef, face, loadFailures, close, handleBackdropClick, hero, cap, conCap,
    need, maxed, canLevel, btCoins, ownShardCount, sameCardFuel, resonatedSources,
    availableMirrors, canAscend, expPct, expRoom, dismantleEssence, dismantleExp, reroll, bp, levelUp, allocateExp,
    subJob, unlockedSubJobs, unlockSubJob, switchSubJob, shardAscendCost,
    fodderRows, fodderLoading, loadFodder, feedShards, feedFodderCards, recycleQuota, recycleCoins,
    doReroll, askList, confirmPending, current, busy, message, pending,
    listed, essence, expPool, expAllocInput, items, coins, rerollInfo, fuelLoadFailed,
    resonance, mirrorCards, mirrorPickerOpen, selectingSlot, price, isClosing, setPending,
    setExpAllocInput, retry, setMirrorPickerOpen, setSelectingSlot, setPrice, enhance,
  }
}
