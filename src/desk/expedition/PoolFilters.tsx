import { getLocale } from "@/i18n/locale"
import { rarityName } from "@/i18n/rarity"
import { useEffect, useRef, useState, type CSSProperties } from "react"

import { ElementGlyph, JobGlyph } from "@/card/CardFace"
import {
  ELEMENT_COLOR,
  ELEMENT_INK,
  ELEMENT_LABEL,
  JOB_LABEL,
  JOB_ORDER,
} from "@/card/data"
import { ELEMENTS, RARITIES, type Rarity } from "@/card/types"
import { HudIcon } from "@/desk/hud/HudIcon"
import { isInHudSelectList } from "@/desk/hud/HudSelect"
import { RARITY_COLOR, RARITY_SHORT } from "@/desk/lib/rarity"
import {
  CARD_TYPE_LABEL,
  CountrySelect,
  NO_FILTER,
  SkillSelect,
  filterTags,
  moreCount,
  toggle,
  type CardFilter,
  type CardTypeFilter,
} from "@/desk/panels/cards/cardFilter"
import { useT, translate } from "@/i18n/messages"

/**
 * 远征准备页、配队页卡池的筛选：职业 / 稀有度 / 属性三组可多选的小按钮（同组是「或」，组间是「且」），
 * "更多筛选"浮层放类型、闪卡、技能、国家，下面是正在生效的条件标签，一眼看出卡为什么变少了。
 * 条件和卡册是同一套（cardFilter.tsx）。
 */
export function PoolFilters({
  filter,
  query,
  rarities,
  countries,
  onlyUsable,
  usableLabel = translate(getLocale(), "desk.expedition.usableOnly"),
  usableTitle = translate(getLocale(), "desk.expedition.usableTitle"),
  onChange,
  onClearQuery,
  onOnlyUsable,
}: {
  filter: CardFilter
  /** 已生效的搜索词：也显示成一个可去掉的标签 */
  query: string
  /** 卡池里真有的稀有度和张数，没有的不列 */
  rarities: ReadonlyMap<Rarity, number>
  /** 卡池里出现过的国家 / 地区和张数 */
  countries: readonly { code: string; total: number }[]
  onlyUsable: boolean
  /** 「只看能用的」开关的字和悬停说明：远征是「能带」，配队是「能放」 */
  usableLabel?: string
  usableTitle?: string
  onChange: (patch: Partial<CardFilter>) => void
  onClearQuery: () => void
  onOnlyUsable: (on: boolean) => void
}) {
  const t = useT()
  const [more, setMore] = useState(false)
  const moreRef = useRef<HTMLDivElement>(null)
  const hidden = moreCount(filter)

  // 浮层开着：点外面、按 Esc 收起（Esc 先给浮层，不关整个面板）
  useEffect(() => {
    if (!more) return
    const onDown = (event: PointerEvent) => {
      if (isInHudSelectList(event.target)) return
      if (!moreRef.current?.contains(event.target as Node)) setMore(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || isInHudSelectList(event.target)) return
      event.preventDefault()
      event.stopPropagation()
      setMore(false)
    }
    document.addEventListener("pointerdown", onDown, true)
    window.addEventListener("keydown", onKey, true)
    return () => {
      document.removeEventListener("pointerdown", onDown, true)
      window.removeEventListener("keydown", onKey, true)
    }
  }, [more])

  const tags = [
    ...(query
      ? [{ key: "q", label: t("desk.expedition.searchTag", { query }), clear: onClearQuery }]
      : []),
    ...filterTags(filter, onChange),
    ...(onlyUsable
      ? [
          {
            key: "usable",
            label: usableLabel,
            clear: () => onOnlyUsable(false),
          },
        ]
      : []),
  ]

  return (
    <div className="xd-filter">
      <div className="xd-filter__row">
        <div
          className="hud-seg hud-seg--sm"
          role="group"
          aria-label={t("desk.expedition.filterJobAria")}
          data-sfx="tick"
        >
          {JOB_ORDER.map((job) => (
            <button
              key={job}
              type="button"
              aria-pressed={filter.job.includes(job)}
              onClick={() => onChange({ job: toggle(filter.job, job) })}
            >
              <JobGlyph job={job} />
              {JOB_LABEL[job]}
            </button>
          ))}
        </div>

        {rarities.size > 1 && (
          <div
            className="hud-seg hud-seg--sm xd-filter__rarity"
            role="group"
            aria-label={t("desk.expedition.filterRarityAria")}
            data-sfx="tick"
          >
            {RARITIES.filter((rarity) => rarities.has(rarity)).map((rarity) => (
              <button
                key={rarity}
                type="button"
                aria-pressed={filter.rarity.includes(rarity)}
                aria-label={rarityName(rarity, getLocale())}
                title={t("desk.expedition.rarityCount", { rarity: rarityName(rarity, getLocale()), rarity2: rarities.get(rarity) ?? 0 })}
                style={{ "--c": RARITY_COLOR[rarity] } as CSSProperties}
                onClick={() =>
                  onChange({ rarity: toggle(filter.rarity, rarity) })
                }
              >
                <i aria-hidden />
                {RARITY_SHORT[rarity]}
              </button>
            ))}
          </div>
        )}

        <div
          className="hud-seg hud-seg--sm xd-filter__elements"
          role="group"
          aria-label={t("desk.expedition.filterElementAria")}
          data-sfx="tick"
        >
          {ELEMENTS.map((element) => (
            <button
              key={element}
              type="button"
              aria-pressed={filter.element.includes(element)}
              aria-label={t("desk.expedition.elementSkillAria", { v: ELEMENT_LABEL[element] })}
              title={t("desk.expedition.elementSkillTitle", { v: ELEMENT_LABEL[element] })}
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

        <button
          type="button"
          className="hud-chip xd-filter__toggle"
          aria-pressed={onlyUsable}
          title={usableTitle}
          onClick={() => onOnlyUsable(!onlyUsable)}
        >
          {usableLabel}
        </button>

        <div ref={moreRef} className="xd-filter__more-wrap">
          <button
            type="button"
            className="hud-chip xd-filter__more"
            aria-expanded={more}
            aria-controls="xd-filter-more"
            data-on={hidden > 0 || undefined}
            onClick={() => setMore((open) => !open)}
          >
            {t("desk.expedition.moreFilters")}
            {hidden > 0 && <small>{hidden}</small>}
            <HudIcon name="chevron-down" />
          </button>
          {more && (
            <div
              id="xd-filter-more"
              className="xd-filter__pop"
              role="group"
              aria-label={t("desk.expedition.moreFilters")}
            >
              <div
                className="xd-filter__pop-row"
                role="group"
                aria-label={t("desk.expedition.cardTypeAria")}
              >
                <span>{t("desk.expedition.typeLabel")}</span>
                <div className="hud-seg hud-seg--sm">
                  {(Object.keys(CARD_TYPE_LABEL) as CardTypeFilter[]).map(
                    (type) => (
                      <button
                        key={type}
                        type="button"
                        aria-pressed={filter.cardType === type}
                        onClick={() => onChange({ cardType: type })}
                      >
                        {CARD_TYPE_LABEL[type]}
                      </button>
                    )
                  )}
                </div>
              </div>
              <div
                className="xd-filter__pop-row"
                role="group"
                aria-label={t("desk.expedition.foil")}
              >
                <span>{t("desk.expedition.foil")}</span>
                <button
                  type="button"
                  className="hud-chip xd-filter__toggle"
                  aria-pressed={filter.foil}
                  onClick={() => onChange({ foil: !filter.foil })}
                >
                  {t("desk.expedition.foilOnly")}
                </button>
              </div>
              <div className="xd-filter__pop-row">
                <span aria-hidden>{t("desk.expedition.skill")}</span>
                <SkillSelect
                  look="hud"
                  filter={filter}
                  onChange={(skill) => onChange({ skill })}
                />
              </div>
              <div className="xd-filter__pop-row">
                <span aria-hidden>{t("desk.expedition.region")}</span>
                <CountrySelect
                  look="hud"
                  multiple
                  value={filter.country}
                  countries={countries}
                  onChange={(country) => onChange({ country })}
                />
              </div>
              <p className="xd-filter__note">
                {t("desk.expedition.skillFilterHint")}
              </p>
            </div>
          )}
        </div>
      </div>

      {tags.length > 0 && (
        <div className="xd-filter__tags" aria-label={t("desk.expedition.activeFiltersAria")}>
          {tags.map((tag) => (
            <button
              key={tag.key}
              type="button"
              className="hud-chip hud-chip--pink xd-filter__tag"
              aria-label={t("desk.expedition.removeFilterAria", { label: tag.label })}
              onClick={tag.clear}
            >
              {tag.label}
              <HudIcon name="close" />
            </button>
          ))}
          {/* 只要有一项条件生效就给「清空筛选」（卡册 / 图鉴 / 市场同一规则） */}
          <button
            type="button"
            className="xd-filter__clear"
            onClick={() => {
              onClearQuery()
              onChange(NO_FILTER)
              onOnlyUsable(false)
            }}
          >
            {t("desk.expedition.clearFilters")}
          </button>
        </div>
      )}
    </div>
  )
}
