import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { RawItem } from '../../src/main/shanbay/raw'
import { JsonFile } from '../../src/main/store/json-file'
import { emptyProgressFile, ProgressStore } from '../../src/main/store/progress-store'
import { emptyWordsFile, WordsStore } from '../../src/main/store/words-store'
import { SyncService, type SyncApi } from '../../src/main/sync/sync-service'

const NOW = new Date(2026, 11, 11, 9, 0, 0).getTime()
const item = (id: string): RawItem => ({ familiarity: 3, unit: '', vocab_with_senses: { id, word: `w-${id}`, senses: [{ pos: 'n.', definition_cn: '释义' }] } })

/**
 * README 里写了“首次同步约 N 次请求、之后每天几十次”。这个测试把数字算出来，
 * 数字变了（比如改了批量大小）就会失败，提醒同步改文档，避免文档和实际不符。
 */
function setup(learned: number, today: number) {
  const calls: string[] = []
  const all = Array.from({ length: learned }, (_, i) => `b${i}`)
  const todayIds = all.slice(0, today)
  const page = (ids: string[], p: number) => ({ ipp: 50, page: p, total: ids.length, objects: ids.slice((p - 1) * 50, p * 50).map(item) })
  const api: SyncApi = {
    currentBook: async () => (calls.push('current'), { id: 'bk', name: '书', dictionaryId: 'd', total: learned }),
    learningItems: async (_b, p) => (calls.push('learning_items'), page(all, p)),
    todayItems: async (_b, t, p) => (calls.push('today_items'), page(t === 'REVIEW' ? todayIds : [], p)),
    examples: async (ids) => (calls.push('examples'), ids.map((id) => ({ vocab_id: id, examples: [] }))),
    extExamples: async (ids) => (calls.push('ext_examples'), ids.map((id) => ({ vocab_id: id, examples: [] }))),
    freqs: async (ids) => (calls.push('freqs'), ids.map((id) => ({ id, freqs: [] })))
  }
  const dir = mkdtempSync(join(tmpdir(), 'sw-budget-'))
  const words = new WordsStore(new JsonFile(join(dir, 'w.json'), emptyWordsFile))
  const progress = new ProgressStore(new JsonFile(join(dir, 'p.json'), emptyProgressFile))
  let now = NOW
  const make = () => new SyncService({ api, words, progress, now: () => now, onAuthExpired: () => {}, onStatus: () => {} })
  return { calls, make, advance: (ms: number) => (now += ms) }
}

describe('请求量（和 README 里写的数字对得上）', () => {
  it('首次完整同步 6543 个学过的词、今日 1000 个：547 次请求', async () => {
    const { calls, make } = setup(6543, 1000)
    await make().startup()
    const count = (k: string) => calls.filter((c) => c === k).length
    expect(count('current')).toBe(2) // 启动校验 + 同步整本各一次
    expect(count('learning_items')).toBe(Math.ceil(6543 / 50)) // 131
    expect(count('today_items')).toBe(Math.ceil(1000 / 50) + 1) // REVIEW 20 页 + NEW 1 页
    expect(count('examples')).toBe(Math.ceil(6543 / 50))
    expect(count('ext_examples')).toBe(Math.ceil(6543 / 50))
    expect(count('freqs')).toBe(Math.ceil(6543 / 50))
    expect(calls.length).toBe(2 + 131 + 21 + 3 * 131) // 547
  })

  it('同一天再次启动：只有 1 次校验请求', async () => {
    const { calls, make } = setup(6543, 1000)
    await make().startup()
    calls.length = 0
    await make().startup()
    expect(calls).toEqual(['current'])
  })

  it('第二天启动：1 次校验 + 重新拉今日列表（21 次），不重新下载整本', async () => {
    const { calls, make, advance } = setup(6543, 1000)
    await make().startup()
    calls.length = 0
    advance(24 * 3600 * 1000)
    await make().startup()
    expect(calls.length).toBe(1 + 21)
    expect(calls.filter((c) => c === 'learning_items')).toHaveLength(0)
  })
})
