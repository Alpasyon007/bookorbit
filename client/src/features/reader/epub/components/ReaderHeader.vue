<script setup lang="ts">
import { computed, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  ALargeSmall,
  ArrowLeft,
  BookOpen,
  BookText,
  BookUser,
  Bookmark,
  BookmarkCheck,
  CircleHelp,
  Clock3,
  Columns3,
  FileText,
  Headphones,
  Maximize,
  MessagesSquare,
  Minimize,
  Pin,
  PinOff,
  Search,
} from '@lucide/vue'
import { useMediaQuery } from '@vueuse/core'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import ReaderSettingsSheet from '@/features/reader/shared/components/ReaderSettingsSheet.vue'
import ReaderOverflowMenu, { type ReaderMenuAction } from '@/features/reader/shared/components/ReaderOverflowMenu.vue'
import { useFullscreen } from '../../shared/composables/useFullscreen'

const { t } = useI18n()

const props = defineProps<{
  chapterTitle: string
  /** Shown on phones until the reader knows which chapter it is in. */
  bookTitle?: string
  isBookmarked: boolean
  settingsOpen: boolean
  footerMode: 0 | 1 | 2
  peekMode?: boolean
  isTtsActive?: boolean
  isTtsAvailable?: boolean
  isMediaOverlay?: boolean
  isPinned?: boolean
  showTapZones?: boolean
  /** BookOrbit++ reading companion: shown once the server offers reading help. */
  companionAvailable?: boolean
  companionOpen?: boolean
  /** BookOrbit++ story guide: shown for text formats on servers that serve guides. */
  storyGuideAvailable?: boolean
  storyGuideOpen?: boolean
}>()

const emit = defineEmits<{
  back: []
  toggleSidebar: []
  toggleSearch: []
  toggleBookmark: []
  'update:settingsOpen': [open: boolean]
  'update:menuOpen': [open: boolean]
  toggleFullscreen: []
  toggleHelp: []
  cycleFooterMode: []
  startReading: []
  startTts: []
  togglePin: []
  toggleTapZones: []
  toggleCompanion: []
  toggleStoryGuide: []
}>()

const { isFullscreen } = useFullscreen()

// The settings surface is one panel in two containers: an anchored popover where there
// is room beside the text, a bottom sheet where the thumb is and the page must stay visible.
// The same width decides which actions keep their own button and which wait in the overflow menu.
const isCompact = useMediaQuery('(max-width: 639px)')

interface HeaderAction {
  id: string
  /** Accessible name of the inline button. */
  label: string
  /** Visible text of the menu item, when it should read differently from the button's name. */
  menuLabel?: string
  tooltip?: string
  icon: Component
  iconClass?: string
  run: () => void
  /** A toggle's state: exposed as aria-pressed inline and as a checkbox item in the menu. */
  pressed?: boolean
  activeClass?: string
  group: 'left' | 'right'
  /** Where the action lives on wide screens. Phones keep every action they offer in the menu. */
  wide: 'inline' | 'menu'
  /** Phones never offered these, as there is no keyboard or pointer to use them with. */
  wideOnly?: boolean
  /** Moves focus into a panel, so closing the menu must not pull it back to the trigger. */
  opensPanel?: boolean
}

const ttsTooltip = computed(() => {
  if (props.isTtsActive) return props.isMediaOverlay ? t('reader.header.narrationPlaying') : t('reader.header.ttsPlaying')
  return props.isMediaOverlay ? t('reader.header.listenWithNarrationShort') : t('reader.header.listen')
})

const fullscreenLabel = computed(() => (isFullscreen.value ? t('reader.header.exitFullscreen') : t('reader.header.enterFullscreen')))
const pinLabel = computed(() => t(props.isPinned ? 'reader.header.unpinToolbar' : 'reader.header.pinToolbar'))
const displayTitle = computed(() => props.chapterTitle || props.bookTitle || '')

function getFooterModeIcon(mode: 0 | 1 | 2) {
  if (mode === 0) return FileText
  if (mode === 1) return Clock3
  return BookText
}

function getFooterModeTooltip(mode: 0 | 1 | 2): string {
  if (mode === 0) return t('reader.header.footerMode.pageProgress')
  if (mode === 1) return t('reader.header.footerMode.sessionTimeLeft')
  return t('reader.header.footerMode.chapterTimeLeft')
}

const actions = computed<HeaderAction[]>(() => {
  const list: HeaderAction[] = [
    {
      id: 'bookmark',
      label: t('reader.header.toggleBookmark'),
      menuLabel: t('bookorbitpp.readerChrome.header.bookmark'),
      icon: props.isBookmarked ? BookmarkCheck : Bookmark,
      run: () => emit('toggleBookmark'),
      pressed: props.isBookmarked,
      activeClass: props.isBookmarked ? '!text-primary' : '',
      group: 'left',
      wide: 'inline',
    },
  ]
  if (props.isTtsAvailable !== false) {
    list.push({
      id: 'tts',
      label: props.isMediaOverlay ? t('reader.header.listenWithNarration') : t('reader.header.listenWithTts'),
      menuLabel: ttsTooltip.value,
      tooltip: ttsTooltip.value,
      icon: Headphones,
      iconClass: props.isTtsActive ? 'animate-pulse' : '',
      run: () => emit('startTts'),
      activeClass: props.isTtsActive ? '!text-primary' : '',
      group: 'right',
      wide: 'inline',
    })
  }
  if (props.companionAvailable) {
    list.push({
      id: 'companion',
      label: t('bookorbitpp.readingCompanion.open'),
      icon: MessagesSquare,
      run: () => emit('toggleCompanion'),
      pressed: !!props.companionOpen,
      activeClass: props.companionOpen ? '!bg-muted !text-primary' : '',
      group: 'right',
      wide: 'inline',
      opensPanel: true,
    })
  }
  if (props.storyGuideAvailable) {
    list.push({
      id: 'storyGuide',
      label: t('bookorbitpp.storyGuideReader.title'),
      icon: BookUser,
      run: () => emit('toggleStoryGuide'),
      pressed: !!props.storyGuideOpen,
      activeClass: props.storyGuideOpen ? '!bg-muted !text-primary' : '',
      group: 'right',
      wide: 'inline',
      opensPanel: true,
    })
  }
  list.push(
    {
      id: 'search',
      label: t('common.search'),
      icon: Search,
      run: () => emit('toggleSearch'),
      group: 'right',
      wide: 'inline',
      opensPanel: true,
    },
    {
      id: 'fullscreen',
      label: fullscreenLabel.value,
      icon: isFullscreen.value ? Minimize : Maximize,
      run: () => emit('toggleFullscreen'),
      group: 'right',
      wide: 'inline',
    },
    {
      id: 'pin',
      label: pinLabel.value,
      icon: props.isPinned ? PinOff : Pin,
      run: () => emit('togglePin'),
      activeClass: props.isPinned ? '!bg-muted !text-primary' : '',
      group: 'right',
      wide: 'inline',
      wideOnly: true,
    },
    {
      id: 'footerMode',
      label: t('reader.header.cycleFooterMode'),
      tooltip: getFooterModeTooltip(props.footerMode),
      icon: getFooterModeIcon(props.footerMode),
      run: () => emit('cycleFooterMode'),
      group: 'right',
      wide: 'menu',
      wideOnly: true,
    },
    {
      id: 'tapZones',
      label: 'Toggle tap zones',
      menuLabel: t('bookorbitpp.readerChrome.header.tapZones'),
      icon: Columns3,
      run: () => emit('toggleTapZones'),
      pressed: !!props.showTapZones,
      group: 'right',
      wide: 'menu',
      wideOnly: true,
    },
    {
      id: 'help',
      label: t('reader.shortcuts.title'),
      tooltip: t('reader.header.keyboardShortcutsHint'),
      icon: CircleHelp,
      run: () => emit('toggleHelp'),
      group: 'right',
      wide: 'menu',
      wideOnly: true,
      opensPanel: true,
    },
  )
  return list
})

const inlineLeft = computed(() => (isCompact.value ? [] : actions.value.filter((action) => action.group === 'left' && action.wide === 'inline')))
const inlineRight = computed(() => (isCompact.value ? [] : actions.value.filter((action) => action.group === 'right' && action.wide === 'inline')))
const menuActions = computed<ReaderMenuAction[]>(() =>
  (isCompact.value ? actions.value.filter((action) => !action.wideOnly) : actions.value.filter((action) => action.wide === 'menu')).map((action) => ({
    ...action,
    label: action.menuLabel ?? action.label,
  })),
)

function onMenuOpenChange(open: boolean) {
  emit('update:menuOpen', open)
}

function runAction(action: HeaderAction) {
  action.run()
}

function goBack() {
  emit('back')
}

function toggleSidebar() {
  emit('toggleSidebar')
}

function startReading() {
  emit('startReading')
}

function onSettingsOpenChange(open: boolean) {
  emit('update:settingsOpen', open)
}

/** Mirrors PopoverTrigger on the wide path, so the icon means the same thing in both containers. */
function toggleSettings() {
  emit('update:settingsOpen', !props.settingsOpen)
}
</script>

<template>
  <header
    class="z-50 box-content flex h-10 shrink-0 items-center gap-1 border-b border-border bg-background/90 px-2 pt-(--app-safe-top) backdrop-blur-md sm:h-11 sm:px-3"
    :class="props.isPinned ? 'relative' : 'absolute inset-x-0 top-0'"
  >
    <div class="flex shrink-0 items-center gap-1">
      <Tooltip>
        <TooltipTrigger as-child>
          <button type="button" class="viewer-btn" :aria-label="t('reader.header.goBack')" @click="goBack">
            <ArrowLeft :size="18" />
          </button>
        </TooltipTrigger>
        <TooltipContent>{{ t('reader.header.goBack') }}</TooltipContent>
      </Tooltip>

      <div class="viewer-sep" />

      <Tooltip>
        <TooltipTrigger as-child>
          <button type="button" class="viewer-btn" :aria-label="t('reader.header.tableOfContents')" @click="toggleSidebar">
            <BookOpen :size="18" />
          </button>
        </TooltipTrigger>
        <TooltipContent>{{ t('reader.header.tableOfContents') }}</TooltipContent>
      </Tooltip>

      <Tooltip v-for="action in inlineLeft" :key="action.id">
        <TooltipTrigger as-child>
          <button
            type="button"
            class="viewer-btn"
            :class="action.activeClass"
            :aria-label="action.label"
            :aria-pressed="action.pressed"
            :data-action="action.id"
            @click="runAction(action)"
          >
            <component :is="action.icon" :size="18" :class="action.iconClass" />
          </button>
        </TooltipTrigger>
        <TooltipContent>{{ action.tooltip ?? action.label }}</TooltipContent>
      </Tooltip>
    </div>

    <p class="min-w-0 flex-1 truncate px-1 text-center font-serif text-sm font-medium text-muted-foreground" data-testid="reader-header-title">
      {{ displayTitle }}
    </p>

    <div class="flex shrink-0 items-center gap-1">
      <div v-if="props.peekMode" class="flex h-7 items-center gap-1 rounded-md border border-primary/30 bg-primary/10 px-1.5 text-primary">
        <span class="hidden text-[11px] font-medium sm:inline">{{ t('reader.peek.badge') }}</span>
        <button
          type="button"
          class="h-5 rounded-sm bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground transition-colors hover:bg-primary/90 sm:h-6 sm:px-2 sm:text-[11px]"
          @click="startReading"
        >
          {{ t('reader.peek.startReading') }}
        </button>
      </div>

      <Tooltip v-for="action in inlineRight" :key="action.id">
        <TooltipTrigger as-child>
          <button
            type="button"
            class="viewer-btn"
            :class="action.activeClass"
            :aria-label="action.label"
            :aria-pressed="action.pressed"
            :data-action="action.id"
            @click="runAction(action)"
          >
            <component :is="action.icon" :size="18" :class="action.iconClass" />
          </button>
        </TooltipTrigger>
        <TooltipContent>{{ action.tooltip ?? action.label }}</TooltipContent>
      </Tooltip>

      <template v-if="isCompact">
        <button
          type="button"
          class="viewer-btn"
          :class="props.settingsOpen ? '!bg-muted !text-foreground' : ''"
          :title="t('reader.settings.title')"
          :aria-label="t('reader.settings.ariaLabel')"
          @click="toggleSettings"
        >
          <ALargeSmall :size="20" />
        </button>
        <ReaderSettingsSheet :open="props.settingsOpen" @update:open="onSettingsOpenChange">
          <slot name="settingsPanel" />
        </ReaderSettingsSheet>
      </template>

      <Popover v-else :open="props.settingsOpen" @update:open="onSettingsOpenChange">
        <PopoverTrigger as-child>
          <button
            type="button"
            class="viewer-btn"
            :class="props.settingsOpen ? '!bg-muted !text-foreground' : ''"
            :title="t('reader.settings.title')"
            :aria-label="t('reader.settings.ariaLabel')"
          >
            <ALargeSmall :size="20" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          side="bottom"
          :side-offset="10"
          class="flex max-h-[min(80vh,40rem)] w-[21rem] max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-xl border-border bg-card p-0 shadow-2xl"
        >
          <slot name="settingsPanel" />
        </PopoverContent>
      </Popover>

      <ReaderOverflowMenu v-if="menuActions.length > 0" :actions="menuActions" @update:open="onMenuOpenChange" />
    </div>
  </header>
</template>
