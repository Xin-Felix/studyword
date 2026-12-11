import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { JsonFile } from '../../src/main/store/json-file'
import { emptyOutboxFile, OutboxStore, type OutboxFile } from '../../src/main/store/outbox-store'

const HOUR = 3600_000
const make = (path = join(mkdtempSync(join(tmpdir(), 'sw-outbox-')), 'outbox.json')) => ({
  path,
  store: new OutboxStore(new JsonFile<OutboxFile>(path, emptyOutboxFile, 10))
})

describe('OutboxStore', () => {
  it('评分按顺序排队，编号递增，按编号删除不会误删后来的', () => {
    const { store } = make()
    store.add('zorble', 'unknown', 100, 'book')
    store.add('plinth', 'known', 200, 'book')
    const first = store.pending(300, HOUR)
    expect(first.map((e) => [e.seq, e.id, e.rating])).toEqual([[1, 'zorble', 'unknown'], [2, 'plinth', 'known']])
    store.add('quux', 'vague', 250, 'book')
    store.remove(first.map((e) => e.seq))
    expect(store.pending(300, HOUR).map((e) => e.id)).toEqual(['quux'])
    expect(store.size()).toBe(1)
  })

  it('超过有效期的评分在取出时被丢掉', () => {
    const { store } = make()
    store.add('old', 'known', 0, 'book')
    store.add('new', 'known', 5 * HOUR, 'book')
    expect(store.pending(7 * HOUR, 6 * HOUR).map((e) => e.id)).toEqual(['new'])
    expect(store.size()).toBe(1)
  })

  it('重启后队列还在，编号接着往下排', () => {
    const { store, path } = make()
    store.add('a', 'known', 1, 'book')
    store.add('b', 'unknown', 2, 'book')
    store.markReported('2026-12-11', 3, 99)
    store.flush()
    const again = new OutboxStore(new JsonFile<OutboxFile>(path, emptyOutboxFile, 10))
    expect(again.pending(10, HOUR).map((e) => e.id)).toEqual(['a', 'b'])
    expect(again.reported()).toEqual({ date: '2026-12-11', words: 3, at: 99 })
    again.add('c', 'known', 3, 'book')
    expect(again.pending(10, HOUR).map((e) => e.seq)).toEqual([1, 2, 3])
  })

  it('同一天的上报词数累加，换一天重新计', () => {
    const { store } = make()
    store.markReported('2026-12-11', 2, 1)
    store.markReported('2026-12-11', 5, 2)
    expect(store.reported()).toEqual({ date: '2026-12-11', words: 7, at: 2 })
    store.markReported('2026-12-12', 1, 3)
    expect(store.reported()).toEqual({ date: '2026-12-12', words: 1, at: 3 })
  })

  it('文件里有坏数据时只丢坏的，不影响启动', () => {
    const { path } = make()
    const good = { seq: 4, id: 'ok', rating: 'known', at: 1, book: 'b' }
    writeFileSync(path, JSON.stringify({ version: 1, seq: 4, events: [good, { seq: 5, id: 'x', rating: 'maybe', at: 1, book: 'b' }, 7, null], reported: 'x' }))
    const store = new OutboxStore(new JsonFile<OutboxFile>(path, emptyOutboxFile, 10))
    expect(store.pending(2, HOUR)).toEqual([good])
    expect(store.reported()).toBeNull()
    writeFileSync(path, '{not json')
    expect(new OutboxStore(new JsonFile<OutboxFile>(path, emptyOutboxFile, 10)).size()).toBe(0)
  })

  it('积压太多时丢最旧的', () => {
    const { store } = make()
    for (let i = 0; i < 520; i++) store.add(`w${i}`, 'known', i, 'book')
    const all = store.pending(520, HOUR)
    expect(all).toHaveLength(500)
    expect(all[0].id).toBe('w20')
  })

  it('clear 清空队列但保留“今天已上报”的记录', () => {
    const { store, path } = make()
    store.add('a', 'known', 1, 'book')
    store.markReported('2026-12-11', 2, 5)
    store.clear()
    store.flush()
    expect(store.size()).toBe(0)
    expect(JSON.parse(readFileSync(path, 'utf8'))).toMatchObject({ events: [], reported: { words: 2 } })
  })
})
