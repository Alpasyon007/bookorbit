<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ListEnd, ListX } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { useUpNext, type UpNextItem } from './composables/useUpNext'

/** Queues an audiobook in the player's Up Next list, or takes it out again. For book pages and cards. */
const props = defineProps<{ item: UpNextItem }>()

const { t } = useI18n()
const upNext = useUpNext()
const queued = computed(() => upNext.items.value.some((entry) => entry.bookId === props.item.bookId))
const label = computed(() => (queued.value ? t('bookorbitpp.audiobook.upNext.removeFromQueue') : t('bookorbitpp.audiobook.upNext.add')))

function toggle() {
  if (queued.value) upNext.remove(props.item.bookId)
  else upNext.add(props.item)
}
</script>

<template>
  <Button variant="outline" size="sm" :aria-pressed="queued" data-testid="add-to-up-next" @click="toggle">
    <ListX v-if="queued" />
    <ListEnd v-else />
    {{ label }}
  </Button>
</template>
