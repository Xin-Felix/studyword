import { normalizeSettings } from '../../shared/normalize'
import type { Settings } from '../../shared/settings'
import type { JsonFile } from './json-file'

type Listener = (next: Settings, prev: Settings) => void

export class SettingsStore {
  private value: Settings
  private readonly listeners = new Set<Listener>()

  constructor(private readonly file: JsonFile<Partial<Settings>>) {
    this.value = normalizeSettings(file.load())
  }

  get(): Settings {
    return this.value
  }

  /** 合并并校验后保存，返回生效的完整设置 */
  update(patch: Partial<Settings>): Settings {
    const prev = this.value
    const next = normalizeSettings({ ...prev, ...patch })
    if (JSON.stringify(next) === JSON.stringify(prev)) return prev
    this.value = next
    this.file.save(next)
    for (const l of this.listeners) l(next, prev)
    return next
  }

  onChange(cb: Listener): () => void {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  flush(): void {
    this.file.save(this.value)
    this.file.flush()
  }
}
