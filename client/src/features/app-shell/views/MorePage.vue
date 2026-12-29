<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronDown, ChevronRight, Info, LayoutGrid, LogOut, Smartphone, Sparkles } from '@lucide/vue'
import PageTitleRow from '@/components/page-header/PageTitleRow.vue'
import UserAvatar from '@/components/UserAvatar.vue'
import SidebarBadge from '@/components/sidebar/SidebarBadge.vue'
import { useLegalNotices } from '@/components/legal/useLegalNotices'
import { formatCompactNumber } from '@/i18n/formatters'
import { useAuth } from '@/features/auth/composables/useAuth'
import { usePermissions } from '@/features/auth/composables/usePermissions'
import { useBookRequestVisibility } from '@/features/book-requests/composables/useBookRequestVisibility'
import { nativeServerOrigin } from '@/features/native/net/server-origin'
import { useAppUpdate } from '@/features/native/update/useAppUpdate'
import { visibleSettingsNav, type SettingsNavItem } from '@/features/settings/lib/settings-nav'
import { useWhatsNew } from '@/features/whats-new/composables/useWhatsNew'
import { useAppShellNav } from '../composables/useAppShellNav'
import { APP_UPDATE_ROUTE_NAME } from '../lib/app-tabs'

type SettingsRow = { kind: 'heading'; id: string; labelKey: string } | { kind: 'link'; id: string; item: SettingsNavItem }

const { t } = useI18n()
const { user, logout } = useAuth()
const { isSuperuser, userPermissions, isDemoRestrictedAccount } = usePermissions()
const { showBookRequests } = useBookRequestVisibility()
const { hasUnseen: hasUnseenWhatsNew } = useWhatsNew()
const { openLegalNotices } = useLegalNotices()
const { groups } = useAppShellNav()
const { supported: canUpdateApp, available: updateAvailable, release: appRelease } = useAppUpdate()

const serverAddress = nativeServerOrigin()

/** The settings rail's own groups and visibility rules, so the app reaches exactly the pages the rail would. */
const settingsGroups = computed(() =>
  visibleSettingsNav({
    isSuperuser: isSuperuser.value,
    permissions: userPermissions.value,
    isDemoRestricted: isDemoRestrictedAccount.value,
    showBookRequests: showBookRequests.value,
  }).map((group) => ({
    id: group.id,
    labelKey: group.labelKey,
    icon: group.icon,
    rows: group.items.flatMap((item): SettingsRow[] =>
      item.children?.length
        ? [
            { kind: 'heading', id: item.id, labelKey: item.labelKey },
            ...item.children.map((child): SettingsRow => ({ kind: 'link', id: child.id, item: child })),
          ]
        : [{ kind: 'link', id: item.id, item }],
    ),
  })),
)

const openSettingsGroup = ref<string | null>(null)

function toggleSettingsGroup(id: string) {
  openSettingsGroup.value = openSettingsGroup.value === id ? null : id
}

function settingsPanelId(id: string): string {
  return `more-settings-${id}`
}

function handleAbout() {
  openLegalNotices()
}

function handleSignOut() {
  void logout()
}

const ROW =
  'flex min-h-12 w-full items-center gap-3 py-2 text-start outline-hidden transition-colors active:bg-(--shell-accent-wash) focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring'
const SURFACE = 'overflow-hidden rounded-(--shell-radius) border border-(--shell-border) bg-(--shell-surface)'
const rowClass = `${ROW} px-3.5 text-[15px] text-foreground`
const subRowClass = `${ROW} ps-12 pe-3.5 text-[14.5px] text-foreground`
const signOutClass = `${ROW} px-3.5 text-[15px] text-destructive`
const cardClass = `${SURFACE} divide-y divide-border`
const accountClass = `${SURFACE} flex items-center gap-3.5 px-3.5 py-3 text-foreground outline-hidden transition-colors active:bg-(--shell-accent-wash) focus-visible:ring-2 focus-visible:ring-ring`
</script>

<template>
  <div class="app-chrome mx-auto flex w-full max-w-2xl flex-col gap-5 pb-6" data-testid="more-page">
    <PageTitleRow :title="t('bookorbitpp.appShell.more.title')" :icon="LayoutGrid" />

    <RouterLink
      v-if="user"
      :to="{ name: 'settings-account-profile' }"
      :class="accountClass"
      :aria-label="t('bookorbitpp.appShell.more.account')"
      data-testid="more-account"
    >
      <span class="size-12 shrink-0 overflow-hidden rounded-full">
        <UserAvatar :name="user.name" :avatar-url="user.avatarUrl ?? null" size-class="h-full w-full" text-class="text-base" />
      </span>
      <span class="min-w-0 flex-1">
        <span class="block truncate text-[16px] font-semibold">{{ user.name }}</span>
        <span class="block truncate text-[13px] text-muted-foreground">{{ user.username }}</span>
        <span v-if="serverAddress" class="block truncate text-[12px] text-muted-foreground">{{
          t('bookorbitpp.appShell.more.server', { address: serverAddress })
        }}</span>
      </span>
      <ChevronRight :size="18" class="shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
    </RouterLink>

    <RouterLink v-if="updateAvailable && appRelease" :to="{ name: APP_UPDATE_ROUTE_NAME }" :class="accountClass" data-testid="more-update-available">
      <Smartphone :size="22" class="shrink-0 text-primary" aria-hidden="true" />
      <span class="min-w-0 flex-1">
        <span class="block truncate text-[15px] font-semibold">{{ t('bookorbitpp.appUpdate.availableTitle') }}</span>
        <span class="block truncate text-[13px] text-muted-foreground">{{
          t('bookorbitpp.appUpdate.version', { version: appRelease.versionName })
        }}</span>
      </span>
      <ChevronRight :size="18" class="shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
    </RouterLink>

    <section v-for="group in groups" :key="group.id" data-testid="more-group">
      <h2 v-if="group.labelKey" class="sidebar-section-label px-3.5 pb-2">{{ t(group.labelKey) }}</h2>
      <ul :class="cardClass">
        <li v-for="entry in group.entries" :key="entry.id">
          <RouterLink :to="entry.to" :class="rowClass" :data-testid="`more-entry-${entry.id}`">
            <component :is="entry.icon" :size="19" class="shrink-0 text-primary" aria-hidden="true" />
            <span class="min-w-0 flex-1 truncate">{{ entry.label }}</span>
            <SidebarBadge v-if="entry.badge" :tone="entry.badge.tone" :label="entry.badge.label">{{
              formatCompactNumber(entry.badge.value)
            }}</SidebarBadge>
            <ChevronRight :size="16" class="shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
          </RouterLink>
        </li>
      </ul>
    </section>

    <section v-if="settingsGroups.length" data-testid="more-settings">
      <h2 class="sidebar-section-label px-3.5 pb-2">{{ t('settings.nav.title') }}</h2>
      <ul :class="cardClass">
        <li v-for="group in settingsGroups" :key="group.id">
          <button
            type="button"
            :class="rowClass"
            :aria-expanded="openSettingsGroup === group.id"
            :aria-controls="settingsPanelId(group.id)"
            :data-testid="`more-settings-group-${group.id}`"
            @click="toggleSettingsGroup(group.id)"
          >
            <component :is="group.icon" :size="19" class="shrink-0 text-primary" aria-hidden="true" />
            <span class="min-w-0 flex-1 truncate">{{ t(group.labelKey) }}</span>
            <ChevronDown
              :size="16"
              class="shrink-0 text-muted-foreground motion-safe:transition-transform"
              :class="openSettingsGroup === group.id ? 'rotate-180' : ''"
              aria-hidden="true"
            />
          </button>
          <ul v-if="openSettingsGroup === group.id" :id="settingsPanelId(group.id)" class="border-t border-border bg-(--shell-accent-wash) pb-1">
            <li v-for="row in group.rows" :key="row.id">
              <p v-if="row.kind === 'heading'" class="px-12 pt-3 pb-1 text-[12px] font-semibold text-muted-foreground">{{ t(row.labelKey) }}</p>
              <RouterLink v-else :to="{ name: row.item.routeName }" :class="subRowClass" :data-testid="`more-settings-item-${row.item.id}`">
                <component :is="row.item.icon" :size="16" class="shrink-0 text-muted-foreground" aria-hidden="true" />
                <span class="min-w-0 flex-1 truncate">{{ t(row.item.labelKey) }}</span>
              </RouterLink>
            </li>
          </ul>
        </li>
      </ul>
    </section>

    <ul :class="cardClass">
      <li>
        <RouterLink :to="{ name: 'whats-new' }" :class="rowClass" data-testid="more-whats-new">
          <Sparkles :size="19" class="shrink-0 text-primary" aria-hidden="true" />
          <span class="min-w-0 flex-1 truncate">{{ t('components.appHeader.whatsNew') }}</span>
          <span
            v-if="hasUnseenWhatsNew"
            class="size-2 shrink-0 rounded-full bg-primary"
            role="img"
            :aria-label="t('components.appHeader.newReleaseNotes')"
          />
        </RouterLink>
      </li>
      <li v-if="canUpdateApp">
        <RouterLink :to="{ name: APP_UPDATE_ROUTE_NAME }" :class="rowClass" data-testid="more-app-update">
          <Smartphone :size="19" class="shrink-0 text-primary" aria-hidden="true" />
          <span class="min-w-0 flex-1 truncate">{{ t('bookorbitpp.appUpdate.title') }}</span>
        </RouterLink>
      </li>
      <li>
        <button type="button" :class="rowClass" data-testid="more-about" @click="handleAbout">
          <Info :size="19" class="shrink-0 text-primary" aria-hidden="true" />
          <span class="min-w-0 flex-1 truncate">{{ t('components.legalNotices.about') }}</span>
        </button>
      </li>
      <li v-if="user">
        <button type="button" :class="signOutClass" data-testid="more-sign-out" @click="handleSignOut">
          <LogOut :size="19" class="shrink-0" aria-hidden="true" />
          <span class="min-w-0 flex-1 truncate">{{ t('components.appHeader.signOut') }}</span>
        </button>
      </li>
    </ul>
  </div>
</template>
