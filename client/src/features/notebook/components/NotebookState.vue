<script setup lang="ts">
import { computed, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { LoaderCircle, NotebookPen, ShieldOff, TriangleAlert } from '@lucide/vue'
import { Button } from '@/components/ui/button'

/** One place for a section's loading, empty, failed and switched-off states, so they read alike. */
const props = withDefaults(
  defineProps<{
    state: 'loading' | 'empty' | 'error' | 'unavailable'
    title?: string
    body?: string
    icon?: Component
  }>(),
  { title: undefined, body: undefined, icon: undefined },
)

const emit = defineEmits<{ retry: [] }>()

const { t } = useI18n()

function handleRetry() {
  emit('retry')
}

const resolvedIcon = computed<Component>(() => {
  if (props.icon) return props.icon
  if (props.state === 'error') return TriangleAlert
  if (props.state === 'unavailable') return ShieldOff
  return NotebookPen
})

const heading = computed(() => {
  if (props.title) return props.title
  if (props.state === 'error') return t('bookorbitpp.notebook.errors.load')
  if (props.state === 'unavailable') return t('bookorbitpp.notebook.errors.unavailableTitle')
  return t('bookorbitpp.notebook.empty.title')
})

const description = computed(() => props.body ?? (props.state === 'unavailable' ? t('bookorbitpp.notebook.errors.unavailableBody') : null))
</script>

<template>
  <div v-if="state === 'loading'" class="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground" role="status">
    <LoaderCircle :size="16" class="animate-spin motion-reduce:animate-none" aria-hidden="true" />
    {{ t('bookorbitpp.notebook.loading') }}
  </div>
  <section
    v-else
    class="mx-auto flex w-full max-w-xl flex-col items-center gap-3 rounded-xl border border-border bg-card px-6 py-10 text-center"
    :role="state === 'error' ? 'alert' : undefined"
    :data-state="state"
  >
    <span
      class="grid size-12 place-items-center rounded-full border border-border bg-muted"
      :class="state === 'error' ? 'text-destructive' : 'text-muted-foreground'"
      aria-hidden="true"
    >
      <component :is="resolvedIcon" :size="20" />
    </span>
    <div>
      <h2 class="text-[15px] font-bold text-foreground">{{ heading }}</h2>
      <p v-if="description" class="mx-auto mt-1.5 max-w-[48ch] text-xs leading-relaxed text-muted-foreground">{{ description }}</p>
    </div>
    <slot />
    <Button v-if="state === 'error'" variant="outline" size="sm" @click="handleRetry">{{ t('bookorbitpp.notebook.errors.retry') }}</Button>
  </section>
</template>
