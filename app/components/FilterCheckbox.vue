<script setup lang="ts">
import { ref, useId } from 'vue'

defineProps<{ label: string; hint: string }>()
const included = defineModel<boolean>({ required: true })
const open = ref(false)
const hintId = useId()
</script>

<template>
  <UTooltip v-model:open="open" :text="hint">
    <div class="inline-flex" @focusin="open = true" @focusout="open = false">
      <UCheckbox
        v-model="included"
        :label="label"
        :aria-describedby="hintId"
        size="sm"
      />
      <span :id="hintId" class="sr-only">{{ hint }}</span>
    </div>
  </UTooltip>
</template>
