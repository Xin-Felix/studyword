import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { BuiltinCatalogEntry, ImportOutcome, LocalLibraryView, LookupStatus } from '../../../shared/state'
/** 本地词库：词书列表和在线查词的状态。打开设置页时取一次，之后跟着主进程的推送更新 */
export function useLocal() {
  const api = window.api.settings
  const library = ref<LocalLibraryView>({ books: [] })
  const lookup = ref<LookupStatus>({ state: 'off', ready: 0, missing: 0, pending: 0 })
  // 词书市场的目录是固定的，取一次就够，不用订阅推送
  const catalog = ref<BuiltinCatalogEntry[]>([])
  const off: Array<() => void> = []
  onMounted(async () => {
    off.push(api.onLocal((v) => (library.value = v)))
    off.push(api.onLookup((s) => (lookup.value = s)))
    ;[library.value, lookup.value, catalog.value] = await Promise.all([api.getLocal(), api.getLookup(), api.getCatalog()])
  })
  onBeforeUnmount(() => off.forEach((f) => f()))
  return {
    library,
    lookup,
    catalog,
    importWords: (req: { text: string; name?: string; bookId?: string }): Promise<ImportOutcome> => api.importWords(req),
    removeBook: (id: string): Promise<boolean> => api.removeBook(id),
    retryLookup: (): Promise<void> => api.retryLookup(),
    retryMissing: (): Promise<number> => api.retryMissing(),
    importBuiltinList: (id: string): Promise<ImportOutcome> => api.importBuiltinList(id)
  }
}
