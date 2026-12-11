import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

/**
 * 单个 JSON 文件的读写：先写临时文件再改名，崩溃时不会留下写了一半的文件；
 * 频繁的保存请求会合并，退出时用 flush() 同步落盘。
 */
export class JsonFile<T> {
  private timer: ReturnType<typeof setTimeout> | null = null
  private pending: { data: T } | null = null
  private chain: Promise<void> = Promise.resolve()

  constructor(
    readonly path: string,
    private readonly fallback: () => T,
    private readonly delayMs = 1500,
    private readonly onError: (e: unknown) => void = (e) => console.error('[json-file]', e)
  ) {}

  load(): T {
    if (!existsSync(this.path)) return this.fallback()
    try {
      return JSON.parse(readFileSync(this.path, 'utf8')) as T
    } catch {
      // 文件损坏：留一份备份再从头开始，别让应用起不来
      try {
        renameSync(this.path, `${this.path}.corrupt-${Date.now()}`)
      } catch (e) {
        this.onError(e)
      }
      return this.fallback()
    }
  }

  /** data 传引用即可，真正序列化发生在写盘那一刻 */
  save(data: T): void {
    this.pending = { data }
    if (this.timer) return
    this.timer = setTimeout(() => {
      this.timer = null
      this.writeAsync()
    }, this.delayMs)
  }

  /** 立即同步写盘（退出前调用） */
  flush(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    const job = this.pending
    this.pending = null
    if (!job) return
    try {
      mkdirSync(dirname(this.path), { recursive: true })
      const tmp = `${this.path}.tmp`
      writeFileSync(tmp, JSON.stringify(job.data))
      renameSync(tmp, this.path)
    } catch (e) {
      this.onError(e)
    }
  }

  /** 等待已经排队的异步写入完成（测试用） */
  idle(): Promise<void> {
    return this.chain
  }

  private writeAsync(): void {
    const job = this.pending
    this.pending = null
    if (!job) return
    const json = JSON.stringify(job.data)
    this.chain = this.chain
      .then(async () => {
        mkdirSync(dirname(this.path), { recursive: true })
        const tmp = `${this.path}.tmp`
        await writeFile(tmp, json)
        await rename(tmp, this.path)
      })
      .catch((e) => this.onError(e))
  }
}
