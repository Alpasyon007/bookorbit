<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, Search } from '@lucide/vue'
import { SidebarTrigger, useSidebar } from '@/components/ui/sidebar'
import { useCommandPalette } from '@/features/command-palette/composables/useCommandPalette'
import JobsNeedsYouDot from '@/features/jobs/components/JobsNeedsYouDot.vue'
import { useJobsNeedsYou } from '@/features/jobs/composables/useJobsSummary'
import { useAppShell } from '@/features/app-shell/composables/useAppShell'
import { subjectTitle, useDocumentTitle } from '@/features/app-shell/composables/useDocumentTitle'
import { isTabRootRoute } from '@/features/app-shell/lib/app-tabs'
import NotificationsUnreadDot from '@/features/notifications/components/NotificationsUnreadDot.vue'
import { useNotifications } from '@/features/notifications/composables/useNotifications'

/**
 * Phones have no global header. Pages that open with a title row carry the menu and search buttons
 * themselves (route `meta.titleRow`); every other page gets this slim bar so navigation is never lost.
 * In the Android app the tab bar replaces the menu, so the bar carries back, the page title and search.
 */
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const sidebar = useSidebar(null)
const { openPalette } = useCommandPalette()
const { active: appShell } = useAppShell()
const documentTitle = appShell ? useDocumentTitle() : null
const pageTitle = computed(() => subjectTitle(documentTitle?.value ?? ''))

const visible = computed(() => (appShell || sidebar?.isMobile.value === true) && route.meta.titleRow !== true)
const needsYou = useJobsNeedsYou()
const descriptionId = useId()
const { visibleUnreadCount } = useNotifications()
const unreadDescriptionId = useId()
const describedBy = computed(
  () => [needsYou.value > 0 && descriptionId, visibleUnreadCount.value > 0 && unreadDescriptionId].filter(Boolean).join(' ') || undefined,
)

/** Detail pages step back to where they were opened from; a tab's own page has nothing behind it in its tab. */
const showBack = computed(() => {
  void route.fullPath
  return !isTabRootRoute(route) && typeof router.options.history.state.back === 'string'
})

function handleSearch() {
  openPalette()
}

function handleBack() {
  router.back()
}
</script>

<template>
  <div v-if="appShell && visible" class="app-chrome relative z-30 flex h-12 flex-none shrink-0 items-center gap-1 px-1" data-testid="app-top-bar">
    <button
      v-if="showBack"
      type="button"
      class="grid size-11 shrink-0 place-items-center rounded-full text-foreground transition-colors active:bg-(--shell-accent-wash)"
      :aria-label="t('common.back')"
      data-testid="app-top-bar-back"
      @click="handleBack"
    >
      <ArrowLeft :size="20" class="rtl:rotate-180" aria-hidden="true" />
    </button>
    <span class="min-w-0 flex-1 truncate px-2 text-[17px] font-semibold text-foreground" data-testid="app-top-bar-title">{{ pageTitle }}</span>
    <button
      type="button"
      class="grid size-11 shrink-0 place-items-center rounded-full text-foreground transition-colors active:bg-(--shell-accent-wash)"
      :aria-label="t('common.search')"
      @click="handleSearch"
    >
      <Search :size="19" aria-hidden="true" />
    </button>
  </div>
  <div
    v-else-if="visible"
    class="relative z-30 mx-(--shell-gap) mt-(--shell-gap) flex h-12 flex-none shrink-0 items-center gap-2 rounded-(--shell-radius) border border-(--shell-border) bg-(--shell-surface) px-2 shadow-(--shell-shadow) shell-backdrop"
    data-testid="mobile-shell-bar"
  >
    <span class="relative flex">
      <SidebarTrigger class="size-9 rounded-md text-foreground hover:bg-(--shell-accent-wash)" :described-by="describedBy" />
      <JobsNeedsYouDot :description-id="descriptionId" ring="shell" />
      <NotificationsUnreadDot :description-id="unreadDescriptionId" ring="shell" />
    </span>
    <span class="flex-1" aria-hidden="true" />
    <button
      type="button"
      class="grid size-9 place-items-center rounded-md text-foreground transition-colors hover:bg-(--shell-accent-wash)"
      :aria-label="t('common.search')"
      @click="handleSearch"
    >
      <Search :size="17" aria-hidden="true" />
    </button>
  </div>
</template>
