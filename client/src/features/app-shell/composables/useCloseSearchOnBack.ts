import { onScopeDispose } from 'vue'
import { useRouter } from 'vue-router'
import { useCommandPalette } from '@/features/command-palette/composables/useCommandPalette'

/**
 * The Search tab opens the palette full screen, so the system back button should close it, the way
 * it leaves a native search screen, instead of moving the page underneath. A history step taken
 * while the palette is open is cancelled (the router puts the URL back) and closes the palette.
 */
export function useCloseSearchOnBack() {
  const router = useRouter()
  const { isOpen, closePalette } = useCommandPalette()
  let steppedThroughHistory = false

  // History listeners run synchronously on popstate, before the router's guards, which run async.
  const stopListening = router.options.history.listen(() => {
    steppedThroughHistory = true
  })

  const removeGuard = router.beforeEach(() => {
    const fromHistory = steppedThroughHistory
    steppedThroughHistory = false
    if (!fromHistory || !isOpen.value) return true
    closePalette()
    return false
  })

  onScopeDispose(() => {
    stopListening()
    removeGuard()
  })
}
