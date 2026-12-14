<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { CircleAlert, Server, ShieldAlert, X } from '@lucide/vue'
import AuthAlert from '@/features/auth/components/AuthAlert.vue'
import AuthField from '@/features/auth/components/AuthField.vue'
import AuthSubmit from '@/features/auth/components/AuthSubmit.vue'
import { isUnencryptedAddress, normalizeServerAddress, useNativeServer, type ServerChoiceError } from './useNativeServer'

/** True while the server address step is shown; the page hides its own form meanwhile. */
const open = defineModel<boolean>('open', { default: false })

const ERROR_KEYS: Record<ServerChoiceError, string> = {
  invalid: 'bookorbitpp.nativeApp.server.errors.invalid',
  unavailable: 'bookorbitpp.nativeApp.server.errors.unavailable',
  failed: 'bookorbitpp.nativeApp.server.errors.failed',
}

const { t } = useI18n()
const { available, server, recent, connecting, error, errorDetail, load, connect, forget } = useNativeServer()
const address = ref(server.value ?? '')

const stepShown = computed(() => available && (server.value === null || open.value))
const unencrypted = computed(() => isUnencryptedAddress(normalizeServerAddress(address.value)))
const errorMessage = computed(() => (error.value ? t(ERROR_KEYS[error.value]) : null))

onMounted(async () => {
  if (!available) return
  if (server.value === null) open.value = true
  await load()
  if (!address.value && recent.value.length > 0) address.value = recent.value[0] ?? ''
})

function handleChange() {
  address.value = server.value ?? ''
  error.value = null
  open.value = true
}

function handleCancel() {
  error.value = null
  open.value = false
}

function handleSubmit() {
  void connect(address.value)
}

function handleRecent(url: string) {
  address.value = url
  void connect(url)
}

function handleForget(url: string) {
  void forget(url)
}
</script>

<template>
  <template v-if="available">
    <div v-if="!stepShown" class="mb-[1.125rem] flex items-center gap-3 rounded-[3px] border border-input px-3 py-2">
      <Server :size="16" class="shrink-0 text-muted-foreground" aria-hidden="true" />
      <div class="min-w-0 flex-1">
        <p class="text-xs text-muted-foreground">{{ t('bookorbitpp.native.serverLabel') }}</p>
        <p class="truncate text-sm font-medium text-foreground" data-testid="native-server">{{ server }}</p>
      </div>
      <button
        type="button"
        class="shrink-0 text-[0.84375rem] font-medium text-primary hover:underline focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        data-testid="native-server-change"
        @click="handleChange"
      >
        {{ t('bookorbitpp.nativeApp.server.change') }}
      </button>
    </div>

    <div v-else class="flex flex-col gap-[1.375rem]" data-testid="native-server-step">
      <form class="flex flex-col gap-[1.125rem]" novalidate @submit.prevent="handleSubmit">
        <AuthAlert v-if="errorMessage" id="native-server-error" :icon="CircleAlert">
          {{ errorMessage }}
          <span v-if="errorDetail" class="mt-1 block text-xs opacity-80" data-testid="native-server-error-detail">{{ errorDetail }}</span>
        </AuthAlert>
        <AuthField
          id="server-address"
          v-model="address"
          :label="t('bookorbitpp.nativeApp.server.label')"
          :hint="t('bookorbitpp.nativeApp.server.hint')"
          autocomplete="url"
          inputmode="url"
          required
          :disabled="connecting"
          :invalid="error === 'invalid'"
          :describedby="errorMessage ? 'native-server-error' : undefined"
        />
        <AuthAlert v-if="unencrypted" tone="notice" :icon="ShieldAlert">{{ t('bookorbitpp.nativeApp.server.insecure') }}</AuthAlert>
        <AuthSubmit
          :label="t('bookorbitpp.nativeApp.server.connect')"
          :loading-label="t('bookorbitpp.nativeApp.server.connecting')"
          :loading="connecting"
        />
        <button
          v-if="server"
          type="button"
          class="self-center text-[0.84375rem] font-medium text-primary hover:underline focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"
          :disabled="connecting"
          @click="handleCancel"
        >
          {{ t('common.cancel') }}
        </button>
      </form>

      <section v-if="recent.length > 0" aria-labelledby="native-recent-servers">
        <h2 id="native-recent-servers" class="text-[0.65625rem] leading-[0.875rem] font-semibold tracking-[0.16em] text-muted-foreground uppercase">
          {{ t('bookorbitpp.nativeApp.server.recent') }}
        </h2>
        <ul class="mt-2 flex flex-col gap-1.5">
          <li v-for="url in recent" :key="url" class="flex items-center gap-1.5">
            <button
              type="button"
              class="min-w-0 flex-1 truncate rounded-[3px] border border-input px-3 py-2 text-start text-sm text-foreground transition-colors hover:border-foreground/25 hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-progress disabled:opacity-70"
              data-testid="native-recent-server"
              :disabled="connecting"
              @click="handleRecent(url)"
            >
              {{ url }}
            </button>
            <button
              type="button"
              class="grid size-9 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-foreground/8 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"
              :aria-label="t('bookorbitpp.nativeApp.server.forget', { server: url })"
              :title="t('bookorbitpp.nativeApp.server.forget', { server: url })"
              :disabled="connecting"
              @click="handleForget(url)"
            >
              <X :size="16" aria-hidden="true" />
            </button>
          </li>
        </ul>
      </section>
    </div>
  </template>
</template>
