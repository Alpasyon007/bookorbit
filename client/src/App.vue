<script setup lang="ts">
import { computed, defineAsyncComponent, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useChangePasswordDialog } from '@/composables/useChangePasswordDialog'
import ChangePasswordDialog from '@/features/auth/ChangePasswordDialog.vue'
import WhatsNewDialog from '@/features/whats-new/WhatsNewDialog.vue'
import { useWhatsNew } from '@/features/whats-new/composables/useWhatsNew'
import { useAuth } from '@/features/auth/composables/useAuth'
import { useSessionBootstrap } from '@/features/auth/composables/useSessionBootstrap'
import ServerReconnectScreen from '@/features/auth/components/ServerReconnectScreen.vue'
import TtsMiniPlayer from '@/features/tts/components/TtsMiniPlayer.vue'
import MediaOverlayMiniPlayer from '@/features/reader/media-overlay/components/MediaOverlayMiniPlayer.vue'
import PlayerDock from '@/features/audio-player/components/PlayerDock.vue'
import { useNowPlayingSlot } from '@/features/audio-player/composables/useNowPlayingSlot'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { isPdfReader, resolveRouteViewKey } from '@/router/view-key'
import LegalNotices from '@/components/legal/LegalNotices.vue'
import StoryGuideBuildDialog from '@/features/story-guide/components/StoryGuideBuildDialog.vue'
import { useReadAloudMenuRequest } from '@/features/read-aloud/composables/useReadAloudMenuRequest'
import { useStoryGuideBuildRequest } from '@/features/story-guide/composables/useStoryGuideBuildRequest'
import { startOfflineSync } from '@/features/offline/composables/useOfflineSync'
import { startOfflineMode } from '@/features/offline/composables/useOfflineMode'
import { startDownloadsBadge } from '@/features/offline/composables/useDownloadsBadge'
import { clearBrowserDownloads } from '@/features/offline/lib/browser-downloads'
import { isBundledApp } from '@/features/native/net/server-origin'

const ReadAloudMenuDialog = defineAsyncComponent(() => import('@/features/read-aloud/components/ReadAloudMenuDialog.vue'))

const TOASTER_BOTTOM =
  'max(16px, calc(16px + var(--app-tabbar-height, 0px)), var(--tts-mini-player-clearance, 0px), var(--now-playing-clearance, 0px), var(--chapter-save-bar-clearance, 0px))'
const TOASTER_OFFSET = { right: '16px', bottom: TOASTER_BOTTOM }
const TOASTER_MOBILE_OFFSET = { ...TOASTER_OFFSET, left: '16px' }

const { isOpen } = useChangePasswordDialog()
const { request: storyGuideBuildRequest, closeStoryGuideBuild } = useStoryGuideBuildRequest()

const { request: readAloudMenuRequest, closeReadAloudMenu } = useReadAloudMenuRequest()

const route = useRoute()
const { user } = useAuth()
const { unreachable: serverUnreachable } = useSessionBootstrap()
const { popupOpen, evaluate, syncPopup } = useWhatsNew()
// The app shell hosts the players in its now-playing slot; pages without the shell get floating bars.
const { slotMounted, fullPlayerOpen } = useNowPlayingSlot()

startOfflineSync()
startOfflineMode()
if (isBundledApp()) startDownloadsBadge()
else void clearBrowserDownloads()

// BookOrbit++: the Android app keeps working without its server (downloads, offline banner,
// per-page "not available offline"), so only a browser is stopped by the reconnect page.
const showReconnectScreen = computed(() => serverUnreachable.value && !isBundledApp())

watch(
  () => user.value,
  async (current) => {
    if (!current) {
      closeReadAloudMenu()
      return
    }
    await evaluate()
    syncPopup(route.name as string | undefined)
  },
  { immediate: true },
)

watch(
  () => route.name,
  (name) => syncPopup(name as string | undefined),
)
</script>

<template>
  <TooltipProvider :delay-duration="0">
    <ServerReconnectScreen v-if="showReconnectScreen" />
    <router-view v-slot="{ Component, route: activeRoute }">
      <!-- A leaving viewer releases its image tiles immediately, before a CSS fade could finish. -->
      <component v-if="isPdfReader(activeRoute)" :is="Component" :key="resolveRouteViewKey(activeRoute)" />
      <Transition v-else name="page" mode="out-in">
        <component :is="Component" :key="resolveRouteViewKey(activeRoute)" />
      </Transition>
    </router-view>
    <ChangePasswordDialog v-if="isOpen" />
    <WhatsNewDialog v-if="popupOpen" />
    <StoryGuideBuildDialog
      v-if="storyGuideBuildRequest"
      :key="storyGuideBuildRequest.bookId"
      :request="storyGuideBuildRequest"
      @close="closeStoryGuideBuild"
    />
    <ReadAloudMenuDialog v-if="readAloudMenuRequest" :key="readAloudMenuRequest.bookId" :request="readAloudMenuRequest" @close="closeReadAloudMenu" />
    <LegalNotices />
    <template v-if="!slotMounted && !fullPlayerOpen">
      <PlayerDock floating class="app-tabbar-clear" />
      <TtsMiniPlayer class="app-tabbar-clear" />
      <MediaOverlayMiniPlayer class="app-tabbar-clear" />
    </template>
    <Toaster rich-colors position="bottom-right" :visible-toasts="5" :gap="8" :offset="TOASTER_OFFSET" :mobile-offset="TOASTER_MOBILE_OFFSET" />
  </TooltipProvider>
</template>
