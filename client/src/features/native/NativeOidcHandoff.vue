<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Smartphone } from '@lucide/vue'
import { buttonVariants } from '@/components/ui/button'
import { oidcAppHandoffUrl } from './oidcHandoff'

const { t } = useI18n()
const href = oidcAppHandoffUrl()
const linkClass = buttonVariants({ variant: 'default', size: 'lg' })
</script>

<template>
  <div v-if="href" class="mt-[1.125rem] flex flex-col items-center gap-3 text-center" data-testid="oidc-app-handoff">
    <p class="text-sm text-muted-foreground">{{ t('bookorbitpp.native.oidcHandoff.body') }}</p>
    <a :href="href" :class="linkClass">
      <Smartphone aria-hidden="true" />
      {{ t('bookorbitpp.native.oidcHandoff.continue') }}
    </a>
  </div>
</template>
