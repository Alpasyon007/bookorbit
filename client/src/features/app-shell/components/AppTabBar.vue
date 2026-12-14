<script setup lang="ts">
import { computed, onScopeDispose, ref, watch, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { formatCompactNumber } from '@/i18n/formatters'
import { useCommandPalette } from '@/features/command-palette/composables/useCommandPalette'
import { APP_TABS, isTabBarHidden, tabForRoute, tabNavigation, type AppTab, type AppTabId } from '../lib/app-tabs'
import { useAppTabBadges } from '../composables/useAppTabBadges'
import { useCloseSearchOnBack } from '../composables/useCloseSearchOnBack'
import { useSoftKeyboardOpen } from '../composables/useSoftKeyboardOpen'

const emit = defineEmits<{
  /** The current tab's own page was tapped again: the layout scrolls it back to the top. */
  reselect: [tab: AppTabId]
}>()

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { isOpen: searchOpen, openPalette, closePalette } = useCommandPalette()
const badges = useAppTabBadges()
const keyboardOpen = useSoftKeyboardOpen()
useCloseSearchOnBack()

const routeTab = computed(() => tabForRoute(route))
/** A page any tab can open (a book, an author) keeps the tab it was opened from lit. */
const lastTab = ref<AppTabId>(routeTab.value ?? 'home')
watch(routeTab, (tab) => {
  if (tab) lastTab.value = tab
})

const activeTab = computed<AppTabId>(() => (searchOpen.value ? 'search' : (routeTab.value ?? lastTab.value)))
const hidden = computed(() => isTabBarHidden(route) || keyboardOpen.value)

// Floating players and toasts clear the bar (--app-tabbar-height, app-shell.css) only while it is on screen.
watchEffect(() => {
  document.documentElement.toggleAttribute('data-app-tabbar', !hidden.value)
})
onScopeDispose(() => document.documentElement.removeAttribute('data-app-tabbar'))

function hrefFor(tab: AppTab): string | undefined {
  return tab.rootName ? router.resolve({ name: tab.rootName }).href : undefined
}

function badgeText(tab: AppTab): string {
  const value = badges[tab.id]?.value
  return value === undefined ? '' : formatCompactNumber(value)
}

function select(tab: AppTab) {
  if (!tab.rootName) {
    openPalette()
    return
  }
  if (searchOpen.value) closePalette()
  const target = router.resolve({ name: tab.rootName })
  const back = router.options.history.state.back
  const action = tabNavigation({
    currentName: typeof route.name === 'string' ? route.name : '',
    currentPath: route.path,
    targetName: tab.rootName,
    targetPath: target.path,
    backPath: typeof back === 'string' ? back : null,
  })
  if (action === 'scroll-top') emit('reselect', tab.id)
  else if (action === 'back') router.back()
  else if (action === 'replace') void router.replace(target)
  else void router.push(target)
}
</script>

<template>
  <nav
    v-if="!hidden"
    class="app-chrome relative z-40 flex-none border-t border-(--shell-border) bg-(--shell-surface) shell-backdrop pb-(--app-safe-bottom) ps-(--app-safe-left) pe-(--app-safe-right)"
    :aria-label="t('bookorbitpp.appShell.tabBar.label')"
    data-testid="app-tab-bar"
  >
    <ul class="mx-auto grid h-14 max-w-xl grid-cols-5">
      <li v-for="tab in APP_TABS" :key="tab.id" class="flex">
        <component
          :is="tab.rootName ? 'a' : 'button'"
          :type="tab.rootName ? undefined : 'button'"
          :href="hrefFor(tab)"
          class="group flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          :aria-current="tab.rootName && activeTab === tab.id ? 'page' : undefined"
          :aria-haspopup="tab.rootName ? undefined : 'dialog'"
          :aria-expanded="tab.rootName ? undefined : searchOpen"
          :data-active="activeTab === tab.id"
          :data-testid="`app-tab-${tab.id}`"
          @click.prevent="select(tab)"
        >
          <span
            class="relative grid h-7 w-14 place-items-center rounded-(--shell-radius) transition-colors duration-150 group-active:bg-(--shell-accent-wash)"
            :class="activeTab === tab.id ? 'bg-(--shell-accent-tint) text-primary' : 'text-muted-foreground'"
          >
            <component :is="tab.icon" :size="21" :stroke-width="activeTab === tab.id ? 2.25 : 1.85" aria-hidden="true" />
            <span
              v-if="badges[tab.id]"
              class="absolute -top-1 start-[calc(50%+0.35rem)] grid place-items-center rounded-full bg-primary text-primary-foreground ring-2 ring-(--shell-surface)"
              :class="badgeText(tab) ? 'h-4 min-w-4 px-1 text-[10px] leading-none font-semibold tabular-nums' : 'size-2'"
              aria-hidden="true"
              data-testid="app-tab-badge"
              >{{ badgeText(tab) }}</span
            >
          </span>
          <span
            class="max-w-full truncate px-0.5 text-[11.5px] leading-4"
            :class="activeTab === tab.id ? 'font-semibold text-foreground' : 'font-medium text-muted-foreground'"
            >{{ t(tab.labelKey) }}</span
          >
          <span v-if="badges[tab.id]?.label" class="sr-only">{{ badges[tab.id]?.label }}</span>
        </component>
      </li>
    </ul>
  </nav>
</template>
