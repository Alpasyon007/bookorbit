<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { SidebarProvider, SidebarInset } from '@/components/ui/sidebar'
import AppSidebar from '@/components/AppSidebar.vue'
import MobileShellBar from '@/components/MobileShellBar.vue'
import NowPlayingSlot from '@/features/audio-player/components/NowPlayingSlot.vue'
import DatabaseCollationWarning from '@/components/DatabaseCollationWarning.vue'
import AchievementCelebrationHost from '@/features/achievements/components/AchievementCelebrationHost.vue'
import CommandPalette from '@/features/command-palette/components/CommandPalette.vue'
import NativeSharedFilesDialog from '@/features/native/NativeSharedFilesDialog.vue'
import BookMetadataFetchWidget from '@/features/book-metadata-fetch/components/BookMetadataFetchWidget.vue'
import AppTabBar from '@/features/app-shell/components/AppTabBar.vue'
import { useAppShell } from '@/features/app-shell/composables/useAppShell'
import { startAppShellSync } from '@/features/app-shell/composables/useAppShellNav'
import OfflineBanner from '@/features/offline/components/OfflineBanner.vue'
import OfflinePageGate from '@/features/offline/components/OfflinePageGate.vue'
import { useOfflineMode } from '@/features/offline/composables/useOfflineMode'
import { useAppStyleScope } from '@/composables/useAppStyleScope'
import { useShellGlowAnchor } from '@/composables/useShellGlowAnchor'
import { useShellServices } from '@/composables/useShellServices'
import { useCustomPatchSettings } from '@/features/custom-patches/composables/useCustomPatchSettings'
import { useThemeStore } from '@/stores/theme'

const route = useRoute()
const offlineMode = useOfflineMode()
// In the app, a page that needs the server gives way to its offline stand-in instead of failing.
const pageOffline = computed(() => offlineMode.offline.value && !offlineMode.routeWorksOffline(route))
const themeStore = useThemeStore()
useAppStyleScope()
useShellServices()
useCustomPatchSettings()

/** The Android app swaps the sidebar for bottom tabs; it stays one or the other for the page's life. */
const { active: appShell } = useAppShell()
// The sidebar normally keeps its lists and badges in sync; with no sidebar the shell does it.
if (appShell) startAppShellSync()

const shellGlow = ref<HTMLElement | null>(null)
useShellGlowAnchor(shellGlow)

const scrollArea = ref<HTMLElement | null>(null)

const BOOK_ROUTE_NAMES = new Set(['book-detail'])

/**
 * The request drawer is a child route of the list, so the list has to stay mounted while the URL
 * moves under it. Keying on the path would remount it, re-fetch the rows and run the page
 * transition every time a drawer opened.
 */
const REQUEST_ROUTE_NAMES = new Set(['book-requests', 'book-request-detail', 'book-request-releases'])

// Grid views are kept alive so scroll position and virtual list state survive
// round-trips to the book detail / metadata editor page.
const GRID_VIEW_NAMES = [
  'HomeView',
  'SmartScopeView',
  'CollectionView',
  'AuthorsView',
  'SeriesView',
  'SeriesDetailView',
  'MagazinesView',
  'MagazineDetailView',
  'TaxonomyIndexView',
  'TaxonomyView',
  'AuthorDetailView',
  'LibrariesView',
  'SmartScopesView',
  'CollectionsView',
  'StatisticsBooksView',
  'DiscoverView',
]

const viewKey = computed(() => {
  const name = String(route.name)
  if (BOOK_ROUTE_NAMES.has(name)) return name
  if (REQUEST_ROUTE_NAMES.has(name)) return 'requests'
  if (name.startsWith('settings-')) return 'settings'
  if (name.startsWith('tools-')) return 'tools'
  // The books behind a Library Stats number differ only by the query, so each address is its own page.
  if (name === 'statistics-books') return route.fullPath
  return route.path
})

const shellRoot = appShell ? 'div' : SidebarProvider
const shellRootClass = appShell ? 'app-shell flex h-dvh flex-col overflow-hidden' : 'app-shell min-h-svh'
const insetClass = appShell
  ? 'app-shell-inset relative flex min-h-0 flex-1 flex-col overflow-hidden bg-transparent pt-(--app-safe-top) ps-(--app-safe-left) pe-(--app-safe-right)'
  : 'app-shell-inset flex flex-col h-svh overflow-hidden relative bg-transparent pb-(--shell-gap)'
const scrollClass = appShell
  ? 'app-shell-scroll ps-(--shell-content-gutter) pe-(--shell-gap) pt-(--shell-gap) pb-(--shell-gap) flex-1 overflow-y-auto overflow-x-hidden relative bg-transparent'
  : 'app-shell-scroll ps-(--shell-content-gutter) pe-(--shell-gap) pt-(--shell-gap) flex-1 overflow-y-auto overflow-x-hidden relative scroll-smooth bg-transparent'
const pageTransition = appShell ? 'app-page' : 'page'

function handleTabReselect() {
  scrollArea.value?.scrollTo({ top: 0, behavior: 'smooth' })
}
</script>

<template>
  <component :is="shellRoot" :class="[shellRootClass, themeStore.appliedBackgroundClass]">
    <AppSidebar v-if="!appShell" />
    <SidebarInset :class="insetClass">
      <div ref="shellGlow" aria-hidden="true" class="shell-glow" />
      <!-- No global header: the sidebar holds the shell controls. Phones get a slim bar only on
           pages that do not open with their own title row. -->
      <MobileShellBar />
      <OfflineBanner />
      <DatabaseCollationWarning />

      <!-- Independent View Area: every page scrolls here, without a document-level scrollbar. -->
      <div ref="scrollArea" :class="scrollClass">
        <router-view v-slot="{ Component }">
          <Transition :name="pageTransition" mode="out-in">
            <KeepAlive :include="GRID_VIEW_NAMES" :max="10">
              <OfflinePageGate v-if="pageOffline" :key="`offline:${viewKey}`" />
              <component :is="Component" v-else :key="viewKey" />
            </KeepAlive>
          </Transition>
        </router-view>
      </div>
      <NowPlayingSlot />
    </SidebarInset>
    <AppTabBar v-if="appShell" @reselect="handleTabReselect" />
    <BookMetadataFetchWidget :hide-book-card="route.name === 'settings-metadata-auto-fetch'" />
    <CommandPalette />
    <NativeSharedFilesDialog />
    <AchievementCelebrationHost v-if="appShell" />
  </component>
</template>

<style scoped>
/* No more masks or negative margins. Clean, stable layout. */
</style>
