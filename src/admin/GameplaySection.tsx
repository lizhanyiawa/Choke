import type { ReactNode } from "react"

import type { GameplayStats } from "./api"

const pct = (value: number) => `${(value * 100).toFixed(1)}%`
const of = (part: number, whole: number) => (whole ? `${part}（${pct(part / whole)}）` : "—")

function Table({ title, hint, head, rows, empty }: { title: string; hint?: string; head: string[]; rows: ReactNode[][]; empty: string }) {
  const columns = { gridTemplateColumns: `minmax(130px, 1.6fr) repeat(${head.length - 1}, minmax(70px, 1fr))` }
  return (
    <div className="tm-pane">
      <div className="tm-pane__head">
        <span className="bk-label">{title}</span>
        {hint && <span className="bk-note">{hint}</span>}
      </div>
      {rows.length === 0 ? (
        <p className="tm-empty">{empty}</p>
      ) : (
        <div className="tm-table-wrap">
          <div className="tm-table" role="table">
            {[head, ...rows].map((cells, i) => (
              <div key={i} className={i === 0 ? "tm-table__row bk-label" : "tm-table__row"} style={columns} role="row">
                {cells.map((cell, j) => (
                  <span key={j} role={i === 0 ? "columnheader" : "cell"}>
                    {cell}
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export function GameplaySection({ data }: { data: GameplayStats }) {
  const { owned, rerolls, expedition, usage, afterLoss } = data
  return (
    <>
      <section className="admin-card">
        <h2>养成数值</h2>
        <Table
          title="全服持有卡（不含本体卡）"
          hint="当前现状，不随时间窗口变化"
          head={["稀有度", "张数", "持有人数", "平均等级", "平均命座", "满级", "满命"]}
          rows={owned.rarities
            .filter((row) => row.cards > 0)
            .map((row) => [
              row.rarity,
              row.cards,
              row.owners,
              row.avgLevel.toFixed(1),
              row.avgConstellation.toFixed(2),
              of(row.maxLevel, row.cards),
              of(row.maxConstellation, row.cards),
            ])}
          empty="还没有卡。"
        />
        <Table
          title="本体卡命座分布"
          head={["命座", "人数"]}
          rows={owned.heroConstellations.map((row) => [`${row.constellation} 命`, row.players])}
          empty="还没有本体卡。"
        />
        <p className="bk-note">
          时间窗口内洗技能 {rerolls.times} 次，{rerolls.players} 人，涉及 {rerolls.cards} 张卡。
        </p>
      </section>

      <section className="admin-card">
        <h2>远征</h2>
        <Table
          title="出征结果"
          hint="按出征开始时间"
          head={["地图", "次数", "人数", "通关", "提前结算", "放弃", "过期", "进行中"]}
          rows={expedition.maps.map((row) => [
            row.name,
            row.runs,
            row.players,
            of(row.cleared, row.runs),
            row.early,
            row.abandoned,
            row.expired,
            row.open,
          ])}
          empty="这段时间没有人出征。"
        />
        <Table
          title="每场战斗"
          hint="打得最多的 60 场；只含本次更新之后打完的"
          head={["地图 · 节点", "敌人", "场次", "人数", "胜率", "胜场平均星"]}
          rows={expedition.battles.map((row) => [
            `${row.mapName} · ${row.nodeId}`,
            row.enemy,
            row.attempts,
            row.players,
            pct(row.winRate),
            row.avgStars === null ? "—" : row.avgStars.toFixed(2),
          ])}
          empty="还没有战斗记录。"
        />
      </section>

      <section className="admin-card">
        <h2>构筑</h2>
        <Table
          title="输了之后下一次怎么打"
          hint={`战败 ${afterLoss.losses} 次，其中 ${afterLoss.followed} 次之后又打了同一场；改动可以同时发生`}
          head={["做法", "次数"]}
          rows={
            afterLoss.followed
              ? [
                  ["换了人", of(afterLoss.swapped, afterLoss.followed)],
                  ["换成稀有度更高的队伍", of(afterLoss.rarerTeam, afterLoss.followed)],
                  ["换了技能", of(afterLoss.rerolled, afterLoss.followed)],
                  ["升了级或命座", of(afterLoss.trained, afterLoss.followed)],
                  ["阵容没变", of(afterLoss.unchanged, afterLoss.followed)],
                  ["下一次赢了", of(afterLoss.wonNext, afterLoss.followed)],
                ]
              : []
          }
          empty="还没有战败后再打的记录。"
        />
        <Table
          title="上场卡稀有度"
          head={["稀有度", "上场次数", "占比", "平均等级", "平均命座"]}
          rows={usage.rarities
            .filter((row) => row.picks > 0)
            .map((row) => [row.rarity, row.picks, pct(row.share), row.avgLevel.toFixed(1), row.avgConstellation.toFixed(2)])}
          empty="还没有战斗记录。"
        />
        <Table
          title="常用技能"
          hint={`上场过 ${usage.distinctSkills} 种，列出前 30；胜率是带着它的场次胜率`}
          head={["技能", "携带次数", "胜率"]}
          rows={usage.skills.map((row) => [row.name, row.picks, pct(row.winRate)])}
          empty="还没有战斗记录。"
        />
      </section>
    </>
  )
}
