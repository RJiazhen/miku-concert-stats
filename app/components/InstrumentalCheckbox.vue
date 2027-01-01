<script setup lang="ts">
import { ref, useId } from 'vue'
import { useLocale } from '~/composables/useLocale.ts'

const { t } = useLocale()
const included = defineModel<boolean>({ required: true })
const open = ref(false)
const hintId = useId()
</script>

<template>
  <UTooltip v-model:open="open" :text="t('common.instrumentalPerformanceHint')">
    <div class="inline-flex" @focusin="open = true" @focusout="open = false">
      <UCheckbox
        v-model="included"
        :label="t('common.instrumentalPerformance')"
        :aria-describedby="hintId"
        size="sm"
      />
      <span :id="hintId" class="sr-only">{{ t('common.instrumentalPerformanceHint') }}</span>
    </div>
  </UTooltip>
</template>
