<script setup lang="ts">
import { useAiChatPanel } from '~/composables/useAiChatPanel.ts'
import { useLocale } from '~/composables/useLocale.ts'

const { t } = useLocale()
const { open, togglePanel } = useAiChatPanel()
</script>

<template>
  <UTooltip :text="t('chat.shortcutHint')">
    <UButton
      id="ai-chat-toggle"
      icon="i-tabler:message-question"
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
