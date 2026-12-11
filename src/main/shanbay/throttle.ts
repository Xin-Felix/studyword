export const defaultSleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

/** 请求串行执行，且相邻两次请求的起点至少间隔 minIntervalMs，避免打扰扇贝服务器 */
export class Throttle {
  private tail: Promise<unknown> = Promise.resolve()
  private lastStart = 0

  constructor(
    private readonly minIntervalMs: number,
    private readonly now: () => number = Date.now,
    private readonly sleep: (ms: number) => Promise<void> = defaultSleep
  ) {}

  run<T>(task: () => Promise<T>): Promise<T> {
    const result = this.tail.then(async () => {
      const wait = this.lastStart + this.minIntervalMs - this.now()
      if (wait > 0) await this.sleep(wait)
      this.lastStart = this.now()
      return task()
    })
    this.tail = result.catch(() => undefined)
    return result
  }
}
