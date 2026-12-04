<script setup lang="ts">
import { useAiChatPanel } from '~/composables/useAiChatPanel.ts'
import { useLocale } from '~/composables/useLocale.ts'

const { t } = useLocale()
const { open, togglePanel } = useAiChatPanel()
</script>

<template>
  <UTooltip :text="t('chat.shortcutHint')">
    <!-- Icon-only: `tabler:ai` is the AI mark itself, so no text label is needed. -->
    <!-- 28px square button (same as `size="sm"`) with a 28px glyph box; `justify-center`
         centers it horizontally, since the base theme only centers vertically. -->
    <UButton
      id="ai-chat-toggle"
      icon="i-tabler:ai"
      color="neutral"
      variant="ghost"
      :ui="{ base: 'size-11 justify-center p-0', leadingIcon: 'size-5' }"
      size="sm"
      :aria-label="open ? t('chat.close') : t('chat.open')"
      :aria-expanded="open"
      aria-controls="ai-chat-inspector"
      @click="togglePanel"
    />
  </UTooltip>
</template>
