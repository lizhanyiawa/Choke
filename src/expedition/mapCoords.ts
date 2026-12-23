import type { MapDef, MapNode } from "@choke/shared/expedition/content"

/**
 * 远征棋盘二维整数坐标系统（标准 2:1 等距投影 Isometric）。
 *
 * 设计约定：
 * - `x`: 主推进方向（向右上延伸），每 +1 步对应 2 个棋盘格单位。
 * - `y`: 分叉/纵向偏移（向右下延伸），0 为中线，每 +0.5 车道对应 1 个棋盘格单位。
 * - 两个等距基向量 `(+140, -70)` 与 `(+140, +70)` 长度严格相等且夹角对称，
 *   因此世界空间中的每个棋盘单元都是标准等距正方形（屏幕投影为 280×140 菱形），
 *   与 228×114 节点地砖四边完全平行且严丝合缝居中对齐。
 */
export interface MapGridCoord {
  x: number
  y: number
}

export interface MapGridNode extends MapGridCoord {
  id: string
  type: MapNode["type"]
  nextIds: string[]
  requiresFlag?: string
  node: MapNode
}

export interface MapGridEdge {
  from: string
  to: string
}

export interface MapGridData {
  startId: string
  nodes: Record<string, MapGridNode>
  edges: MapGridEdge[]
}

/** 等距菱形地砖尺寸（2:1 标准比例） */
export const ISO_TILE_W = 228
export const ISO_TILE_H = 114
export const ISO_TILE_DEPTH = 30

/** 等距棋盘格半宽 / 半高（280×140 标准等距正方形单元，四周留出均匀边距） */
export const ISO_CELL_HALF_W = 140
export const ISO_CELL_HALF_H = 70

/**
 * 将 `content/maps/*.json` 的 `[col, lane]` 规整为棋盘格整数坐标 `(x, y)`。
 * 统一乘以 2，使 `.5` 半格分叉也能落到标准整数格中心，不破坏等距正方形比例。
 */
export function normalizePosToGridCoord(col: number, lane: number): MapGridCoord {
  return {
    x: Math.round(col * 2),
    y: Math.round(lane * 2),
  }
}

/**
 * 将棋盘格坐标 `(x, y)` 转换为 SVG 世界坐标 `(wx, wy)`。
 * 支持传入半整数（如 `x + 0.5`）用于绘制与地砖边缘平行的棋盘网格线。
 */
export function gridToWorld(x: number, y: number): { wx: number; wy: number } {
  return {
    wx: (x + y) * ISO_CELL_HALF_W,
    wy: (-x + y) * ISO_CELL_HALF_H,
  }
}

/**
 * 将 `MapDef` 解析为标准化的二维整数坐标图数据，供渲染层与未来的地图编辑器共用。
 */
export function buildMapGrid(map: MapDef): MapGridData {
  const reachable: string[] = []
  const seen = new Set<string>()
  const queue = [map.start]
  const depth: Record<string, number> = { [map.start]: 0 }

  while (queue.length > 0) {
    const id = queue.shift()!
    if (seen.has(id)) continue
    seen.add(id)
    const node = map.nodes[id]
    if (!node) continue
    reachable.push(id)
    for (const nextId of node.next) {
      if (!(nextId in depth)) depth[nextId] = depth[id]! + 1
      queue.push(nextId)
    }
  }

  const allPlaced = reachable.length > 0 && reachable.every((id) => map.nodes[id]?.pos)
  const rawCoords: Record<string, [number, number]> = {}

  if (allPlaced) {
    for (const id of reachable) rawCoords[id] = map.nodes[id]!.pos!
  } else {
    const byDepth = new Map<number, string[]>()
    for (const id of reachable) {
      const d = depth[id]!
      const list = byDepth.get(d) ?? []
      list.push(id)
      byDepth.set(d, list)
    }
    for (const [d, ids] of byDepth) {
      ids.forEach((id, i) => {
        rawCoords[id] = [d, i - (ids.length - 1) / 2]
      })
    }
  }

  const nodes: Record<string, MapGridNode> = {}
  const edges: MapGridEdge[] = []

  for (const id of reachable) {
    const node = map.nodes[id]!
    const [col, lane] = rawCoords[id]!
    const coord = normalizePosToGridCoord(col, lane)
    nodes[id] = {
      id,
      x: coord.x,
      y: coord.y,
      type: node.type,
      nextIds: [...node.next],
      requiresFlag: node.requires?.flag,
      node,
    }
  }

  for (const id of reachable) {
    for (const nextId of nodes[id]!.nextIds) {
      if (nodes[nextId]) edges.push({ from: id, to: nextId })
    }
  }

  return { startId: map.start, nodes, edges }
}

/** 分叉路线配色表：多条可达路线时按顺序赋予醒目的主题强调色（青蓝 / 翠绿 / 玫粉 / 琥珀金） */
export const ROUTE_PALETTE = [
  { key: "cyan", color: "#38bdf8", glow: "rgb(56 189 248 / 0.36)", label: "A" },
  { key: "emerald", color: "#22c55e", glow: "rgb(34 197 94 / 0.36)", label: "B" },
  { key: "pink", color: "#ff66aa", glow: "rgb(255 102 170 / 0.36)", label: "C" },
  { key: "amber", color: "#f59e0b", glow: "rgb(245 158 11 / 0.36)", label: "D" },
] as const

export type RouteTone = (typeof ROUTE_PALETTE)[number]
