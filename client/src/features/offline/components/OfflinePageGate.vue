<script setup lang="ts">
import { computed, defineAsyncComponent } from 'vue'
import { useRoute } from 'vue-router'
import OfflineUnavailable from './OfflineUnavailable.vue'
import { useOfflineMode } from '../composables/useOfflineMode'

const OfflineHomeView = defineAsyncComponent(() => import('../views/OfflineHomeView.vue'))
const OfflineLibraryView = defineAsyncComponent(() => import('../views/OfflineLibraryView.vue'))

/**
 * Wraps a page of the app's main layout. While the app works without its server, a page whose
 * route is not marked `offlineCapable` gives way to its offline stand-in (`meta.offlineFallback`:
 * `home` or `library`, built from downloads) or to a "not available offline" note. Browsers keep
 * their reconnect page instead, so this passes the page through there.
 */
const route = useRoute()
const { offline, isApp, routeWorksOffline } = useOfflineMode()

const available = computed(() => !isApp || !offline.value || routeWorksOffline(route))
const fallback = computed(() => {
  const value = route.meta.offlineFallback
  return value === 'home' || value === 'library' ? value : null
})
</script>

<template>
  <slot v-if="available" />
  <OfflineHomeView v-else-if="fallback === 'home'" />
  <OfflineLibraryView v-else-if="fallback === 'library'" />
  <OfflineUnavailable v-else />
</template>
