import type { UnlistenFn } from '@tauri-apps/api/event'

import { listen } from '@tauri-apps/api/event'
import { onMounted, onUnmounted } from 'vue'

export function useTauriListen<T>(...args: Parameters<typeof listen<T>>) {
  let unlisten: UnlistenFn | undefined
  let disposed = false

  onMounted(async () => {
    const cleanup = await listen<T>(...args)
    if (disposed) cleanup()
    else unlisten = cleanup
  })

  onUnmounted(() => {
    disposed = true
    unlisten?.()
    unlisten = undefined
  })
}
