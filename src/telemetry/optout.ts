import { useSyncExternalStore } from "react"

/**
 * 匿名使用统计的退出开关。只存在本机 localStorage，默认不退出（即默认开启统计）；
 * 退出后前端立即清空队列、停止一切上报（见 engine.ts）。
 */
const KEY = "choke.telemetry_opt_out"

/** localStorage 读写不了（隐私模式等）时，这次页面里先按内存里的值算 */
let memory = false
const listeners = new Set<() => void>()

export function readTelemetryOptOut(): boolean {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw !== null) return raw === "1" || raw === "true"
  } catch {
    /* 读不到按内存里的值 */
  }
  return memory
}

export function setTelemetryOptOut(optOut: boolean) {
  memory = optOut
  try {
    if (optOut) localStorage.setItem(KEY, "1")
    else localStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
  for (const listener of listeners) listener()
}

export function subscribeTelemetryOptOut(listener: () => void) {
  listeners.add(listener)
  // 别的标签页改了开关，这边也要跟上
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY || event.key === null) listener()
  }
  window.addEventListener("storage", onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener("storage", onStorage)
  }
}

/** 组件里用：当前是不是已退出匿名统计 */
export function useTelemetryOptOut(): [boolean, (optOut: boolean) => void] {
  const optOut = useSyncExternalStore(subscribeTelemetryOptOut, readTelemetryOptOut, () => false)
  return [optOut, setTelemetryOptOut]
}
