import { getLocale } from "@/i18n/locale"
import { rarityName } from "@/i18n/rarity"
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react"

import { ElementGlyph, JobGlyph } from "@/card/CardFace"
import {
  ELEMENT_COLOR,
  ELEMENT_INK,
  ELEMENT_LABEL,
  JOB_LABEL,
  JOB_ORDER,
} from "@/card/data"
import { ELEMENTS, RARITIES } from "@/card/types"
import { RARITY_COLOR, RARITY_SHORT } from "@/desk/lib/rarity"
import { isInHudSelectList } from "@/desk/hud/HudSelect"
import {
  CARD_TYPE_LABEL,
  CountrySelect,
  SkillSelect,
  filterTags,
  moreCount,
  toggle,
  useCardCountries,
  type CardFilter,
  type CardTypeFilter,
} from "@/desk/panels/cards/cardFilter"
import { useT } from "@/i18n/messages"

// 条件本身在 cardFilter.tsx（扁平卡册也用）；这里沿用旧名字
export type AlbumFilter = CardFilter
export { NO_FILTER, isFiltered } from "@/desk/panels/cards/cardFilter"

/**
 * 卡册左页的筛选：稀有度 / 职业 / 属性三排一眼能点的图标，可以点亮好几个（同一排里是「或」），再点一次就取消。
 * 最后一排是"更多筛选"（卡牌类型、闪卡、技能、国家 / 地区，点开浮在卡上，不把卡往下推）
 * 和正在生效的条件：每个都是标签，单独点掉或一次清空，一眼看出卡为什么变少了。
 */
export function AlbumFilters({
  filter,
  query,
  more,
  onChange,
  onClearQuery,
  onClearAll,
  onMore,
}: {
  filter: AlbumFilter
  /** 已生效的搜索词：也显示成一个可去掉的标签 */
  query: string
  /** "更多筛选"浮层开着；只给当前页传 true（预加载的邻页不挂浮层和监听） */
  more: boolean
  onChange: (patch: Partial<AlbumFilter>) => void
  onClearQuery: () => void
  /** 清空全部筛选和搜索词（并回到第 1 页） */
  onClearAll: () => void
  onMore: (open: boolean) => void
}) {
  const t = useT()
  const hidden = moreCount(filter)
  const countries = useCardCountries()
  const moreRef = useRef<HTMLDivElement>(null)
  const [popMax, setPopMax] = useState<number | null>(null)

  // 浮层向下展开，最多用到书页底边：书页 overflow 会裁掉超出的部分，放不下就在浮层内滚动
  useLayoutEffect(() => {
    if (!more) return
    const measure = () => {
      const anchor = moreRef.current
      const page = anchor?.closest(".card-book__page")
      if (!anchor || !page) return
      const room =
        page.getBoundingClientRect().bottom -
        anchor.getBoundingClientRect().bottom -
        18
      setPopMax(Math.max(160, Math.floor(room)))
    }
    measure()
    window.addEventListener("resize", measure)
    return () => window.removeEventListener("resize", measure)
  }, [more])

  // 浮层开着：点外面、按 Esc 收起（Esc 先给浮层，不关整本书）
  useEffect(() => {
    if (!more) return
    const onDown = (event: PointerEvent) => {
      if (isInHudSelectList(event.target)) return
      if (!moreRef.current?.contains(event.target as Node)) onMore(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      // 技能下拉开着时 Esc 先收下拉
      if (isInHudSelectList(event.target)) return
      event.preventDefault()
      onMore(false)
    }
    document.addEventListener("pointerdown", onDown, true)
    window.addEventListener("keydown", onKey, true)
    return () => {
      document.removeEventListener("pointerdown", onDown, true)
      window.removeEventListener("keydown", onKey, true)
    }
  }, [more, onMore])

  const active: { key: string; label: string; clear: () => void }[] = []
  if (query)
    active.push({ key: "q", label: t("desk.cards.tagSearch", { query }), clear: onClearQuery })
  active.push(...filterTags(filter, onChange))

  return (
    <div className="album-filter">
      <div className="album-filter__row" role="group" aria-label={t("desk.cards.filterRarityAria")}>
        <span className="album-filter__label">{t("desk.cards.rarityLabel")}</span>
        <div className="bk-chips">
          {RARITIES.map((item) => (
            <button
              key={item}
              type="button"
              className="bk-chip album-filter__rarity"
              aria-pressed={filter.rarity.includes(item)}
              aria-label={rarityName(item, getLocale())}
              title={rarityName(item, getLocale())}
              onClick={() => onChange({ rarity: toggle(filter.rarity, item) })}
            >
              <i
                style={{ "--c": RARITY_COLOR[item] } as CSSProperties}
                aria-hidden
              />
              {RARITY_SHORT[item]}
            </button>
          ))}
        </div>
      </div>

      <div className="album-filter__row" role="group" aria-label={t("desk.cards.filterJobAria")}>
        <span className="album-filter__label">{t("desk.cards.jobLabel")}</span>
        <div className="bk-chips">
          {JOB_ORDER.map((job) => (
            <button
              key={job}
              type="button"
              className="bk-chip album-filter__job"
              aria-pressed={filter.job.includes(job)}
              onClick={() => onChange({ job: toggle(filter.job, job) })}
            >
              <JobGlyph job={job} />
              {JOB_LABEL[job]}
            </button>
          ))}
        </div>
      </div>

      <div
        className="album-filter__row"
        role="group"
        aria-label={t("desk.cards.filterElementAria")}
      >
        <span className="album-filter__label">{t("desk.cards.elementLabel")}</span>
        <div className="bk-chips album-filter__elements">
          {ELEMENTS.map((element) => (
            <button
              key={element}
              type="button"
              className="bk-chip album-filter__element"
              aria-pressed={filter.element.includes(element)}
              aria-label={t("desk.cards.elementSkillAria", { v: ELEMENT_LABEL[element] })}
              title={t("desk.cards.elementSkillTitle", { v: ELEMENT_LABEL[element] })}
              style={
                {
                  "--c": ELEMENT_COLOR[element],
                  "--ink": ELEMENT_INK[element],
                } as CSSProperties
              }
              onClick={() =>
                onChange({ element: toggle(filter.element, element) })
              }
            >
              <ElementGlyph element={element} />
            </button>
          ))}
        </div>
      </div>

      <div className="album-filter__foot">
        <div ref={moreRef} className="album-filter__more-wrap">
          <button
            type="button"
            className={`bk-chip album-filter__more ${hidden ? "is-on" : ""}`}
            aria-expanded={more}
            aria-controls="album-filter-more"
            onClick={() => onMore(!more)}
          >
            {t("desk.cards.moreFilters")}
            {hidden > 0 && <small>{hidden}</small>}
            <svg viewBox="0 0 12 12" aria-hidden>
              <path d="M3 4.5 6 7.5 9 4.5" />
            </svg>
          </button>
          {more && (
            <div
              id="album-filter-more"
              className="album-filter__pop"
              role="group"
              aria-label={t("desk.cards.moreFilters")}
              style={popMax ? { maxHeight: popMax } : undefined}
            >
              <div
                className="album-filter__row"
                role="group"
                aria-label={t("desk.cards.filterTypeAria")}
              >
                <span className="album-filter__label">{t("desk.cards.typeLabel")}</span>
                <div className="bk-chips">
                  {(Object.keys(CARD_TYPE_LABEL) as CardTypeFilter[]).map(
                    (type) => (
                      <button
                        key={type}
                        type="button"
                        className="bk-chip"
                        aria-pressed={filter.cardType === type}
                        onClick={() => onChange({ cardType: type })}
                      >
                        {CARD_TYPE_LABEL[type]}
                      </button>
                    )
                  )}
                </div>
              </div>
              <div className="album-filter__row" role="group" aria-label={t("desk.cards.foilLabel")}>
                <span className="album-filter__label">{t("desk.cards.foilLabel")}</span>
                <div className="bk-chips">
                  <button
                    type="button"
                    className="bk-chip"
                    aria-pressed={filter.foil}
                    onClick={() => onChange({ foil: !filter.foil })}
                  >
                    {t("desk.cards.foilOnly")}
                  </button>
                </div>
              </div>
              <div className="album-filter__row">
                <span className="album-filter__label" aria-hidden>
                  {t("desk.cards.skillLabel")}
                </span>
                <SkillSelect
                  className="album-filter__skill"
                  filter={filter}
                  onChange={(skill) => onChange({ skill })}
                />
              </div>
              <div className="album-filter__row">
                <span className="album-filter__label" aria-hidden>
                  {t("desk.cards.regionLabel")}
                </span>
                <CountrySelect
                  className="album-filter__skill"
                  multiple
                  value={filter.country}
                  countries={countries.data ?? undefined}
                  onChange={(country) => onChange({ country })}
                />
              </div>
              {countries.error && (
                <p className="album-filter__pop-note" role="alert">
                  {t("desk.cards.regionFailed")}
                  <button
                    type="button"
                    className="album-filter__clear"
                    onClick={countries.reload}
                  >
                    {t("desk.cards.retry")}
                  </button>
                </p>
              )}
              <p className="album-filter__pop-note">
                {t("desk.cards.skillListNote")}
              </p>
            </div>
          )}
        </div>

        {active.length > 0 ? (
          <div
            className="bk-chips album-filter__active"
            aria-label={t("desk.cards.activeFiltersAria")}
          >
            {active.map((item) => (
              <button
                key={item.key}
                type="button"
                className="bk-chip is-on album-filter__tag"
                aria-label={t("desk.cards.removeFilterAria", { label: item.label })}
                onClick={item.clear}
              >
                {item.label}
                <svg viewBox="0 0 12 12" aria-hidden>
                  <path d="M3.5 3.5 8.5 8.5M8.5 3.5 3.5 8.5" />
                </svg>
              </button>
            ))}
            {/* 只要有一项条件生效就给「清空筛选」 */}
            <button
              type="button"
              className="album-filter__clear"
              onClick={onClearAll}
            >
              {t("desk.cards.clearFilters")}
            </button>
          </div>
        ) : (
          <span className="album-filter__none">{t("desk.cards.noFilters")}</span>
        )}
      </div>
    </div>
  )
}
