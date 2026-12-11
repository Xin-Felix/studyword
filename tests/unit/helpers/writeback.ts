import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { vi } from 'vitest'
import type { RawLearningSync, RawSyncPut } from '../../../src/main/shanbay/raw'
import { JsonFile } from '../../../src/main/store/json-file'
import { emptyOutboxFile, OutboxStore } from '../../../src/main/store/outbox-store'
import { WritebackService } from '../../../src/main/sync/writeback'
import type { WritebackStatus } from '../../../src/shared/state'

export const NOW = new Date(2026, 11, 11, 15, 0, 0).getTime()
export const it0 = (id: string, extra = {}) => ({ item_id: id, schedule: 0, failed_count: 0, unknown_count: 3, updated_at: '2026-11-10T01:02:03+00:00', ...extra })
export const makeState = (): RawLearningSync => ({
  a_not_finished_items: [it0('zorble')],
  c_not_finished_items: [it0('plinth'), it0('quux'), it0('flange'), it0('gimbal')],
  date: '2026-12-11',
  learning_time: 735
})

export function setup(opts: { enabled?: boolean; book?: string | null; today?: string[] } = {}) {
  const outbox = new OutboxStore(new JsonFile(join(mkdtempSync(join(tmpdir(), 'sw-wb-')), 'o.json'), emptyOutboxFile, 10))
  let now = NOW
  const flags = { enabled: opts.enabled ?? true, book: opts.book === undefined ? 'book' : opts.book, today: new Set(opts.today ?? ['zorble', 'plinth', 'quux', 'flange']) }
  const calls: string[] = []
  const puts: RawSyncPut[] = []
  const api = {
    state: makeState() as unknown,
    getError: null as unknown,
    putError: null as unknown,
    gate: null as Promise<void> | null,
    learningSync: async (b: string) => {
      calls.push(`GET ${b}`)
      if (api.gate) await api.gate
      if (api.getError) throw api.getError
      return structuredClone(api.state) as RawLearningSync
    },
    putLearningSync: async (b: string, body: RawSyncPut) => {
      calls.push(`PUT ${b}`)
      if (api.putError) throw api.putError
      puts.push(body)
      return {}
    }
  }
  const statuses: WritebackStatus[] = []
  const onAuthExpired = vi.fn()
  const svc = new WritebackService({
    api, outbox, bookId: () => flags.book, inToday: (id) => flags.today.has(id), enabled: () => flags.enabled,
    onStatus: (s) => statuses.push(s), onAuthExpired, now: () => now, debounceMs: 5000
  })
  return { svc, outbox, api, calls, puts, flags, statuses, onAuthExpired, advance: (ms: number) => void (now += ms) }
}
