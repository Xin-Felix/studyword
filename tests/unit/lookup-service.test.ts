import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  BUFFER_HIGH, BUFFER_LOW, LookupService, MAX_FORMAT_ERRORS, MIN_GAP_MS, RETRY_DELAY_MS, type FetchLike
} from '../../src/main/lookup/lookup-service'
import { JsonFile } from '../../src/main/store/json-file'
import { LocalWordsStore } from '../../src/main/store/local-words-store'
import { emptyWordsFile } from '../../src/main/store/words-store'
const BOOK = { id: 'local-mine-1', name: '我的词库', origin: 'mine' as const }
/** 照有道返回的结构自己编的回复：查得到的词 */
const found = (word: string) => ({
  input: word,
  ec: { word: [{ usphone: 'u', ukphone: 'k', usspeech: `${word}&type=2`, ukspeech: `${word}&type=1`, trs: [{ tr: [{ l: { i: [`n. ${word} 的自编释义`] } }] }] }] },
  blng_sents_part: { 'sentence-pair': [{ sentence: `A line with ${word}.`, 'sentence-translation': '自编例句。', 'sentence-speech': 'a&le=eng' }] }
})
const notFound = (word: string) => ({ input: word, lang: 'en', le: 'en', meta: { input: word } })
const wordOf = (url: string): string => decodeURIComponent(new URL(url).searchParams.get('q') ?? '')
function setup(opts: { names?: string[]; reply?: (word: string, n: number) => Response | Promise<Response>; enabled?: () => boolean; shown?: Set<string> } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'sw-lookup-'))
  const words = new LocalWordsStore(new JsonFile(join(dir, 'lw.json'), emptyWordsFile, 5000))
  const names = opts.names ?? Array.from({ length: 100 }, (_, i) => `w${String(i).padStart(3, '0')}`)
  words.addWords(BOOK, names)
  words.setCurrent(BOOK.id)
  const requests: Array<{ url: string; init?: RequestInit; word: string }> = []
  let active = 0
  let maxActive = 0
  const fetch: FetchLike = async (url, init) => {
    requests.push({ url, init, word: wordOf(url) })
    active++
    maxActive = Math.max(maxActive, active)
    await Promise.resolve()
    try {
      const body = opts.reply ? await opts.reply(wordOf(url), requests.length) : Response.json(found(wordOf(url)))
      return body
    } finally {
      active--
    }
  }
  const sleeps: number[] = []
  let clock = 1_000_000
  const changes = vi.fn()
  const shown = opts.shown ?? new Set<string>()
  const svc = new LookupService({
    words,
    shown: (id) => (shown.has(id) ? 1 : 0),
    fetch,
    enabled: opts.enabled ?? (() => true),
    userAgent: 'StudyWord/0.0.0 test',
    onChange: changes,
    now: () => clock,
    // 不真的等：记下要等多久，让时间往前走。要让出一次事件循环：不然一直失败时退避会在微任务里空转，测试里的 dispose 永远轮不到
    sleep: async (ms) => {
      sleeps.push(ms)
      clock += ms
      await new Promise((r) => setImmediate(r))
    },
    log: () => undefined
  })
  /** 一直等到服务空闲（循环跑完） */
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 400; i++) {
      await new Promise((r) => setImmediate(r))
      if (svc.status().state !== 'working' && !(svc as unknown as { running: boolean }).running) return
    }
    throw new Error('服务一直没停下')
  }
  return { svc, words, requests, sleeps, shown, changes, settle, maxActive: () => maxActive, tick: (ms: number) => (clock += ms) }
}
const reply = (status: number, body: unknown = {}): Response => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
describe('LookupService：不批量爬，只保证有词备着', () => {
  it('一整本词书全是待查的：只查到 BUFFER_HIGH 个就停，按词书里的顺序，一次一个', async () => {
    const s = setup()
    s.svc.kick()
    await s.settle()
    expect(s.requests).toHaveLength(BUFFER_HIGH)
    expect(s.requests.map((r) => r.word)).toEqual(Array.from({ length: BUFFER_HIGH }, (_, i) => `w${String(i).padStart(3, '0')}`))
    expect(s.maxActive()).toBe(1)
    expect(s.words.counts()).toEqual({ ready: BUFFER_HIGH, missing: 0, pending: 100 - BUFFER_HIGH })
  })
  it('相邻两个请求之间至少隔 MIN_GAP_MS（第一个请求不用等）', async () => {
    const s = setup({ names: ['a1', 'b1', 'c1'] })
    s.svc.kick()
    await s.settle()
    expect(s.requests).toHaveLength(3)
    expect(s.sleeps).toEqual([MIN_GAP_MS, MIN_GAP_MS])
  })
  it('存够了就不动；看过一些、没看过的少于 BUFFER_LOW 了才再补，补回 BUFFER_HIGH', async () => {
    const s = setup()
    s.svc.kick()
    await s.settle()
    const first = s.requests.length
    s.svc.kick()
    await s.settle()
    expect(s.requests.length).toBe(first)
    // 看过 BUFFER_HIGH - BUFFER_LOW 个：剩下没看过的刚好等于下限，还不补
    for (const r of s.requests.slice(0, BUFFER_HIGH - BUFFER_LOW)) s.shown.add(`local:${r.word}`)
    s.svc.kick()
    await s.settle()
    expect(s.requests.length).toBe(first)
    // 再看一个：低于下限了，补到上限
    s.shown.add(`local:${s.requests[BUFFER_HIGH - BUFFER_LOW].word}`)
    s.svc.kick()
    await s.settle()
    expect(s.words.counts().ready).toBe(BUFFER_HIGH + (BUFFER_HIGH - BUFFER_LOW) + 1)
    expect(new Set(s.requests.map((r) => r.word)).size).toBe(s.requests.length)
  })
  it('查到的写进词里：释义、音标、发音、例句，状态 ok；查不到的标 missing 并且不再重查', async () => {
    const s = setup({
      names: ['good', 'nothing'],
      reply: (w) => Response.json(w === 'nothing' ? notFound(w) : found(w))
    })
    s.svc.kick()
    await s.settle()
    expect(s.words.get('local:good')).toMatchObject({ lookup: 'ok', ipaUs: 'u', senses: [{ pos: 'n.', cn: 'good 的自编释义' }] })
    expect(s.words.get('local:good')?.examples).toHaveLength(1)
    expect(s.words.get('local:nothing')).toMatchObject({ lookup: 'missing', senses: [] })
    const n = s.requests.length
    s.svc.kick()
    await s.settle()
    expect(s.requests).toHaveLength(n)
  })
  it('请求本身：固定的查词地址、带自己的 User-Agent、不带 cookie、有超时', async () => {
    const s = setup({ names: ['look up'] })
    s.svc.kick()
    await s.settle()
    const { url, init } = s.requests[0]
    expect(url).toBe('https://dict.youdao.com/jsonapi?q=look%20up&le=en&client=web')
    expect(init).toMatchObject({ credentials: 'omit', headers: { 'User-Agent': 'StudyWord/0.0.0 test', Accept: 'application/json' } })
    expect(init?.method).toBeUndefined()
    expect(init?.signal).toBeInstanceOf(AbortSignal)
  })
  it('没开（不是本地模式或关了在线查词）：不发任何请求，状态是 off；开了再 kick 就开始', async () => {
    let on = false
    const s = setup({ enabled: () => on })
    s.svc.kick()
    await s.settle()
    expect(s.requests).toHaveLength(0)
    expect(s.svc.status().state).toBe('off')
    on = true
    s.svc.kick()
    await s.settle()
    expect(s.requests.length).toBe(BUFFER_HIGH)
  })
  it('查的过程中被关掉：下一个词之前就停，不再发请求', async () => {
    let on = true
    const s = setup({ reply: async (w) => ((on = w !== 'w004'), Response.json(found(w))) , enabled: () => on })
    s.svc.kick()
    await s.settle()
    expect(s.requests.map((r) => r.word)).toEqual(['w000', 'w001', 'w002', 'w003', 'w004'])
    expect(s.svc.status().state).toBe('off')
  })
})
describe('LookupService：出错时的表现', () => {
  it('网络错误：词保持待查，等 RETRY_DELAY_MS 后重试同一个词，成功后恢复；错误不会让词被标成查不到', async () => {
    let calls = 0
    const s = setup({
      names: ['aa', 'bb'],
      reply: (w) => {
        calls++
        if (calls <= 2) throw new TypeError('fetch failed')
        return Response.json(found(w))
      }
    })
    s.svc.kick()
    await s.settle()
    expect(s.requests.map((r) => r.word)).toEqual(['aa', 'aa', 'aa', 'bb'])
    expect(s.sleeps.filter((x) => x >= RETRY_DELAY_MS)).toEqual([RETRY_DELAY_MS, RETRY_DELAY_MS])
    expect(s.words.counts()).toEqual({ ready: 2, missing: 0, pending: 0 })
    expect(s.svc.status().error).toBeUndefined()
  })
  it('429、403、5xx 都当作暂时不可用，退避重试；等待期间状态是 waiting，带原因和重试时间', async () => {
    for (const code of [429, 403, 500, 503]) {
      let seenWaiting: ReturnType<LookupService['status']> | null = null
      let first = true
      const holder: { svc?: LookupService } = {}
      const s = setup({
        names: ['aa'],
        reply: (w) => {
          if (first) {
            first = false
            return reply(code)
          }
          return Response.json(found(w))
        }
      })
      holder.svc = s.svc
      s.changes.mockImplementation(() => {
        const st = s.svc.status()
        if (st.state === 'waiting') seenWaiting = st
      })
      s.svc.kick()
      await s.settle()
      expect(seenWaiting, String(code)).toMatchObject({ state: 'waiting' })
      expect(seenWaiting!.error).toMatch(/有道词典/)
      expect(seenWaiting!.retryAt).toBeGreaterThan(0)
      expect(s.words.get('local:aa')?.lookup, String(code)).toBe('ok')
    }
  })
  it('连续出错很多次：每次都还是等 RETRY_DELAY_MS，不会越等越久', async () => {
    let n = 0
    const s = setup({ names: ['aa'], reply: (w) => (++n <= 12 ? reply(503) : Response.json(found(w))) })
    s.svc.kick()
    await s.settle()
    const waits = s.sleeps.filter((x) => x >= RETRY_DELAY_MS)
    expect(waits).toHaveLength(12)
    expect(waits.every((x) => x === RETRY_DELAY_MS)).toBe(true)
  })
  it('超时和被中止：当作网络问题重试', async () => {
    let first = true
    const s = setup({
      names: ['aa'],
      reply: (w) => {
        if (first) {
          first = false
          throw new DOMException('The operation timed out', 'TimeoutError')
        }
        return Response.json(found(w))
      }
    })
    s.svc.kick()
    await s.settle()
    expect(s.words.get('local:aa')?.lookup).toBe('ok')
  })
  it('某个词读不懂（不是 JSON）：跳过它，不影响后面的词；它保持待查，下次启动再试', async () => {
    const s = setup({ names: ['aa', 'bb', 'cc'], reply: (w) => (w === 'bb' ? new Response('<html>oops</html>') : Response.json(found(w))) })
    s.svc.kick()
    await s.settle()
    expect(s.words.get('local:aa')?.lookup).toBe('ok')
    expect(s.words.get('local:bb')?.lookup).toBe('pending')
    expect(s.words.get('local:cc')?.lookup).toBe('ok')
    expect(s.svc.status().state).toBe('idle')
    expect(s.requests.filter((r) => r.word === 'bb')).toHaveLength(1)
  })
  it(`连续 ${MAX_FORMAT_ERRORS} 个词都读不懂：停下来，状态 stopped 并说明原因；不再发请求；点重试后恢复`, async () => {
    let broken = true
    const s = setup({ reply: (w) => (broken ? Response.json({ unexpected: true }) : Response.json(found(w))) })
    s.svc.kick()
    await s.settle()
    expect(s.requests).toHaveLength(MAX_FORMAT_ERRORS)
    expect(s.svc.status()).toMatchObject({ state: 'stopped' })
    expect(s.svc.status().error).toMatch(/格式/)
    s.svc.kick()
    await s.settle()
    expect(s.requests).toHaveLength(MAX_FORMAT_ERRORS)
    broken = false
    s.svc.retry()
    await s.settle()
    expect(s.svc.status().state).toBe('idle')
    expect(s.words.counts().ready).toBe(BUFFER_HIGH)
  })
  it('中间有一个查得到的词，就重新数：不是“累计”读不懂，而是“连续”', async () => {
    let n = 0
    const s = setup({ names: Array.from({ length: 20 }, (_, i) => `w${i}x`), reply: (w) => (++n % 3 === 0 ? Response.json(found(w)) : Response.json({ unexpected: true })) })
    s.svc.kick()
    await s.settle()
    expect(s.svc.status().state).not.toBe('stopped')
    expect(s.words.counts().ready).toBeGreaterThan(5)
  })
  it('响应特别大：不当回事，当作读不懂', async () => {
    const s = setup({ names: ['aa'], reply: () => new Response('x'.repeat(2_000_001)) })
    s.svc.kick()
    await s.settle()
    expect(s.words.get('local:aa')?.lookup).toBe('pending')
  })
})
describe('LookupService：两本词书共用同一个词（真实事故：切到第二本后永远卡在共用的第一个词上）', () => {
  it('第一本查完、切到共用同一个词的第二本：不会一直重查那个共用的词，能往后继续查完第二本', async () => {
    const s = setup({ names: ['shared', 'onlyfirst'] })
    s.svc.kick()
    await s.settle()
    expect(s.words.counts()).toEqual({ ready: 2, missing: 0, pending: 0 })
    const hitsBeforeSwitch = s.requests.length
    const SECOND = { id: 'local-mine-2', name: '第二本', origin: 'mine' as const }
    // 第二本第一个词和第一本的某个词同名（local: 前缀下 id 会撞），复现真实场景：两本考试词表大概率共用很多常见词
    s.words.addWords(SECOND, ['shared', 'onlysecond'])
    s.words.setCurrent(SECOND.id)
    s.svc.kick()
    await s.settle()
    // 曾经的 bug：applyLookup 跨书找同名词，总是先找到第一本已经查过的那份，第二本自己的 shared 永远是 pending，
    // pendingIds 每次都还是先吐出它，查词服务卡在这一个词上，'onlysecond' 永远轮不到。
    expect(s.words.counts()).toEqual({ ready: 2, missing: 0, pending: 0 })
    expect(s.requests.length).toBeGreaterThan(hitsBeforeSwitch + 1) // 真的为第二本多发了请求（shared 和 onlysecond 各一次），不是卡死不动
    expect(s.requests.map((r) => r.word)).toContain('onlysecond')
  })
})
describe('LookupService：别的', () => {
  it('同时 kick 很多次也只有一个循环在跑', async () => {
    const s = setup()
    for (let i = 0; i < 10; i++) s.svc.kick()
    await s.settle()
    expect(s.maxActive()).toBe(1)
    expect(s.requests).toHaveLength(BUFFER_HIGH)
  })
  it('dispose 之后立刻停：不再发请求，等待中的退避也会醒来结束', async () => {
    const s = setup({ names: ['aa', 'bb'], reply: () => reply(503) })
    s.svc.kick()
    await new Promise((r) => setImmediate(r))
    s.svc.dispose()
    await s.settle()
    const n = s.requests.length
    s.svc.kick()
    await new Promise((r) => setImmediate(r))
    expect(s.requests.length).toBe(n)
  })
  it('状态：数量和 state 随进度变；onChange 在每个词查完后都会调', async () => {
    const s = setup({ names: ['aa', 'bb', 'cc'] })
    expect(s.svc.status()).toMatchObject({ state: 'idle', ready: 0, missing: 0, pending: 3 })
    s.svc.kick()
    await s.settle()
    expect(s.svc.status()).toMatchObject({ state: 'idle', ready: 3, pending: 0 })
    expect(s.changes.mock.calls.length).toBeGreaterThanOrEqual(3)
  })
  it('词书是空的、或者没有待查的词：什么也不发', async () => {
    const s = setup({ names: [] })
    s.svc.kick()
    await s.settle()
    expect(s.requests).toHaveLength(0)
    expect(s.svc.status()).toMatchObject({ state: 'idle', ready: 0, pending: 0 })
  })
})
