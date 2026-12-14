<script setup lang="ts">
import { ref, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check, EllipsisVertical } from '@lucide/vue'
import { DropdownMenuCheckboxItem, DropdownMenuItemIndicator } from 'reka-ui'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'

export interface ReaderMenuAction {
  id: string
  label: string
  icon: Component
  iconClass?: string
  /** A toggle's state, read out as a checked menu item. Leave undefined for a plain command. */
  pressed?: boolean
  /** Moves focus into a panel, so closing the menu must not pull it back to the trigger. */
  opensPanel?: boolean
  run: () => void
}

const props = defineProps<{
  actions: ReaderMenuAction[]
  /** A colour dot on the trigger, for something in the menu that wants noticing. */
  indicatorColor?: string | null
  iconSize?: number
}>()

const emit = defineEmits<{
  'update:open': [open: boolean]
}>()

const { t } = useI18n()

const open = ref(false)
let focusMovedToPanel = false

function onOpenChange(next: boolean) {
  open.value = next
  emit('update:open', next)
}

function runAction(action: ReaderMenuAction) {
  focusMovedToPanel = !!action.opensPanel
  action.run()
}

function onCloseAutoFocus(event: Event) {
  if (focusMovedToPanel) event.preventDefault()
  focusMovedToPanel = false
}

const itemClass =
  'flex min-h-10 cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-sm text-foreground outline-hidden select-none focus:bg-muted data-[highlighted]:bg-muted sm:min-h-9'
</script>

<template>
  <DropdownMenu :open="open" @update:open="onOpenChange">
    <DropdownMenuTrigger as-child>
      <button
        type="button"
        class="viewer-btn relative focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
        :class="open ? '!bg-muted !text-foreground' : ''"
        :title="t('bookorbitpp.readerChrome.header.more')"
        :aria-label="t('bookorbitpp.readerChrome.header.more')"
        data-testid="reader-overflow-menu"
      >
        <EllipsisVertical :size="props.iconSize ?? 18" />
        <span
          v-if="props.indicatorColor"
          aria-hidden="true"
          class="absolute end-1 top-1 size-2 rounded-full ring-2 ring-background"
          :style="{ background: props.indicatorColor }"
        />
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuContent
      align="end"
      side="bottom"
      :side-offset="8"
      class="w-64 max-w-[calc(100vw-1rem)] border-border bg-card p-1.5 shadow-xl"
      @close-auto-focus="onCloseAutoFocus"
    >
      <template v-for="action in props.actions" :key="action.id">
        <DropdownMenuCheckboxItem
          v-if="action.pressed !== undefined"
          :model-value="action.pressed"
          :class="itemClass"
          :data-action="action.id"
          @select="runAction(action)"
        >
          <component :is="action.icon" :size="17" class="shrink-0 text-muted-foreground" :class="action.iconClass" aria-hidden="true" />
          <span class="min-w-0 flex-1 truncate">{{ action.label }}</span>
          <DropdownMenuItemIndicator class="text-primary">
            <Check :size="16" aria-hidden="true" />
          </DropdownMenuItemIndicator>
        </DropdownMenuCheckboxItem>
        <DropdownMenuItem v-else :class="itemClass" :data-action="action.id" @select="runAction(action)">
          <component :is="action.icon" :size="17" class="shrink-0 text-muted-foreground" :class="action.iconClass" aria-hidden="true" />
          <span class="min-w-0 flex-1 truncate">{{ action.label }}</span>
        </DropdownMenuItem>
      </template>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
