<script setup lang="ts">
import { onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { Server } from '@lucide/vue'
import { useNativeServer } from './useNativeServer'

const { t } = useI18n()
const { available, server, changing, load, changeServer } = useNativeServer()

onMounted(load)

function handleChangeServer() {
  void changeServer()
}
</script>

<template>
  <div v-if="available && server" class="mb-[1.125rem] flex items-center gap-3 rounded-[3px] border border-input px-3 py-2">
    <Server :size="16" class="shrink-0 text-muted-foreground" aria-hidden="true" />
    <div class="min-w-0 flex-1">
      <p class="text-xs text-muted-foreground">{{ t('bookorbitpp.native.serverLabel') }}</p>
      <p class="truncate text-sm font-medium text-foreground" data-testid="native-server">{{ server }}</p>
    </div>
    <button
      type="button"
      class="shrink-0 text-[0.84375rem] font-medium text-primary hover:underline focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-progress disabled:opacity-70"
      :disabled="changing"
      @click="handleChangeServer"
    >
      {{ t('bookorbitpp.native.changeServer') }}
    </button>
  </div>
</template>
