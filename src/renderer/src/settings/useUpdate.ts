import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { UpdateStatus } from '../../../shared/state'

/** “检查更新”的状态：打开设置页时取一次，之后跟着主进程的推送更新（自动检查和手动检查都会推） */
export function useUpdate() {
  const api = window.api.settings
  const update = ref<UpdateStatus>({ state: 'idle', current: '', checkedAt: 0 })
  let off: (() => void) | undefined
  onMounted(async () => {
    off = api.onUpdate((s) => (update.value = s))
    update.value = await api.getUpdate()
  })
  onBeforeUnmount(() => off?.())
  const check = async (): Promise<void> => {
    update.value = await api.checkUpdate()
  }
  return { update, check }
}
