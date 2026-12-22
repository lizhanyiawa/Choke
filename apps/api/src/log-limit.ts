/**
 * 日志限速：app.log 和 request.log 都从这里过，请求被刷或错误成串时不让日志无限制地写盘。
 * 超出的行直接丢掉，下一条写出的同类日志用 dropped 带上丢了多少条。
 * 错误单独算额度，免得被大量 4xx / 正常请求挤掉。
 */
export function createLogLimiter(now: () => number = Date.now) {
  const bucket = (burst: number, perSecond: number) => {
    let tokens = burst
    let last = now()
    let dropped = 0
    return {
      /** 返回 null 表示丢弃，否则是此前丢掉的条数 */
      take(): number | null {
        const time = now()
        tokens = Math.min(burst, tokens + (Math.max(0, time - last) / 1000) * perSecond)
        last = time
        if (tokens < 1) {
          dropped += 1
          return null
        }
        tokens -= 1
        const count = dropped
        dropped = 0
        return count
      },
    }
  }

  const normal = bucket(200, 20)
  const errors = bucket(50, 5)

  /** pino 的 hooks.logMethod */
  return function logMethod<T>(this: T, args: unknown[], method: (...args: never[]) => void, level: number) {
    // 慢请求和错误共用一份额度
    const slow = (args[0] as { slow?: boolean } | null | undefined)?.slow
    const dropped = (level >= 50 || slow ? errors : normal).take()
    if (dropped === null) return
    let next = args
    if (dropped > 0) {
      const [first, ...rest] = args
      if (first instanceof Error) next = [{ err: first, dropped }, ...(rest.length ? rest : [first.message])]
      else if (typeof first === "object" && first !== null) next = [{ ...first, dropped }, ...rest]
      else next = [{ dropped }, ...args]
    }
    Reflect.apply(method, this, next)
  }
}
