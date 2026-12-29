<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, navigateTo } from '#imports'
import { AI_CHAT_PANEL_WIDTH, useAiChatPanel } from '~/composables/useAiChatPanel.ts'
import { useAiChatSession } from '~/composables/useAiChatSession.ts'
import { useAiPrompt } from '~/composables/useAiPrompt.ts'
import { useSongLookup } from '~/composables/useSongLookup.ts'
import { useLocale } from '~/composables/useLocale.ts'
import { useCatalog } from '~/composables/useCatalog.ts'
import { useSongTitle } from '~/composables/useSongTitle.ts'
import { useTourTitles } from '~/composables/useTourTitles.ts'
import { exportSetlistForPerformance } from '~/utils/setlist-image.ts'
import { CHAT_MAX_MESSAGE_CHARS, CHAT_MAX_ROUNDS } from '~~/shared/chat.ts'
import { renderChatMarkdown } from '~~/shared/chat-markdown.ts'
import { CHAT_DEV_PRESETS } from '~~/shared/chat-preview-presets.ts'
import { isUnanswerableAnswer } from '~~/shared/chat-sentinel.ts'
import type { MessageKey } from '~~/shared/i18n/index.ts'

/** Minimal message shape the rendering helpers read from a transcript row. */
type MessageLike = { id?: string; role?: string; parts?: { text: string }[] }

/** Transient feedback shown under the copy-prompt control. */
type CopyHint = 'copied' | 'failed'

/** One preset chip shown in the welcome state and above the composer. */
type PresetQuestion = { id: string; labelKey: MessageKey; promptKey: MessageKey }

const { t, locale } = useLocale()
const { songName } = useSongLookup()
const { catalog, load: loadCatalog } = useCatalog()
const { titleView } = useSongTitle()
const { localizeTourName } = useTourTitles()
const toast = useToast()
const route = useRoute()
const { open, closePanel, togglePanel, syncInset } = useAiChatPanel()
const { copyPrompt: writePrompt } = useAiPrompt()
const {
  items,
  status,
  errorMessage,
  draft,
  hasMessages,
  isStreaming,
  roundsLeft,
  roundLimitReached,
  promptError,
  send,
  sendText,
  stop,
  retry,
  clearChat,
  restore,
} = useAiChatSession()

const copyHint = ref<CopyHint | null>(null)

/** Transcript scroll container rendered by ChatPalette's `content` slot. */
const transcriptEl = ref<HTMLElement | null>(null)

/** Whether new streamed text should pull the transcript down; cleared when the reader scrolls up. */
const followStream = ref(true)

/** Distance from the bottom that still counts as "following" the newest text. */
const FOLLOW_THRESHOLD = 64

/** Height mirrored from the site header so both top bars line up. */
const headerHeight = ref('4rem')

/** The site header currently observed for height changes. */
let siteHeaderEl: HTMLElement | null = null

/** Watches the site header box as the viewport or layout changes. */
let headerObserver: ResizeObserver | null = null

/** How long the copy-prompt confirmation stays visible. */
const CONFIRM_MS = 2600

let copyResetTimer: ReturnType<typeof setTimeout> | undefined

/** Preset prompts inspired by the site's existing AI demo questions. */
const presets: PresetQuestion[] = [
  { id: 'melt', labelKey: 'chat.presetMeltLabel', promptKey: 'chat.presetMeltPrompt' },
  { id: 'mm2024', labelKey: 'chat.presetMm2024Label', promptKey: 'chat.presetMm2024Prompt' },
  { id: 'open-tour', labelKey: 'chat.presetOpenTourLabel', promptKey: 'chat.presetOpenTourPrompt' },
  { id: 'rank', labelKey: 'chat.presetRankLabel', promptKey: 'chat.presetRankPrompt' },
  // Dev-only preview triggers for each fixed local reply type (marker, unanswerable, error).
  ...(import.meta.dev ? CHAT_DEV_PRESETS : []),
]

/** Message props shared by the user side of the transcript. */
const userMessageProps = {
  side: 'right' as const,
  variant: 'soft' as const,
  color: 'primary' as const,
  ui: { content: 'whitespace-pre-wrap leading-6', actions: 'hidden' },
}

/** Message props shared by the assistant side, marked with the Q&A icon. */
const assistantMessageProps = {
  side: 'left' as const,
  variant: 'naked' as const,
  icon: 'i-tabler:message-question',
  ui: {
    content: 'leading-6',
    leadingIcon: 'text-primary',
    // Keep the copy action in flow under the answer instead of over its last line.
    actions: 'static mt-1',
  },
}

/** Id of the assistant message whose text was just copied. */
const copiedId = ref<string | null>(null)

let copiedResetTimer: ReturnType<typeof setTimeout> | undefined

/** Reads the joined text of one transcript row. */
const rowText = (message: MessageLike): string => {
  return (message.parts ?? []).map((part) => part.text).join('')
}

/**
 * Text shown for one row. The model's unanswerable sentinel stays in the transcript (and in
 * the history sent to the API), but the reader sees the localized sentence instead.
 */
const displayText = (message: MessageLike): string => {
  const text = rowText(message)
  return message.role === 'assistant' && isUnanswerableAnswer(text) ? t('chat.unanswerable') : text
}

/** Copies text with the Clipboard API, falling back to a temporary selection. */
const writeClipboard = async (text: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // The Clipboard API can be blocked; try the legacy selection path instead.
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const copied = document.execCommand('copy')
    area.remove()
    return copied
  } catch {
    return false
  }
}

/** Copies one answer and flashes a check on that message for a moment. */
const copyAnswer = async (message: { id?: string; role?: string; parts?: { text: string }[] }): Promise<void> => {
  const text = displayText(message)
  if (text === '' || !(await writeClipboard(text))) return
  copiedId.value = message.id ?? null
  if (copiedResetTimer !== undefined) clearTimeout(copiedResetTimer)
  copiedResetTimer = setTimeout(() => {
    copiedId.value = null
    copiedResetTimer = undefined
  }, CONFIRM_MS)
}

/** Remaining / total turn counter, e.g. `39/39`. */
const roundsLabel = computed(() => `${roundsLeft.value}/${CHAT_MAX_ROUNDS}`)

/** Length of the last message's text; every streamed delta changes it. */
const lastMessageLength = computed(() => {
  const last = items.value.at(-1)
  if (last === undefined) return 0
  return last.parts.reduce((total, part) => total + part.text.length, 0)
})

/** Characters revealed so far per assistant message; unknown ids render in full. */
const revealed = ref<Record<string, number>>({})

/** Floor reveal speed, so streamed deltas are never held back by the typewriter. */
const MIN_REVEAL_CHARS_PER_SECOND = 60

/** Ceiling reveal speed, so a long answer still reads like typing instead of a jump. */
const MAX_REVEAL_CHARS_PER_SECOND = 220

/** Time budget to finish revealing an answer that arrived in one piece. */
const REVEAL_SECONDS = 1.2

/** Pending reveal frame, or `null` while nothing is being typed out. */
let revealFrame: number | null = null

/** Timestamp of the previous reveal frame, used to scale the step to the frame time. */
let revealLastAt = 0

/** Characters revealed so far for one row; user rows and unknown ids read as complete. */
const revealedLength = (message: MessageLike): number => {
  const total = rowText(message).length
  const shown = message.id === undefined ? undefined : revealed.value[message.id]
  return shown === undefined ? total : Math.min(shown, total)
}

/** Text currently visible for one row, before Markdown conversion. */
const visibleText = (message: MessageLike): string => {
  return rowText(message).slice(0, revealedLength(message))
}

/** Renders one answer to sanitized HTML, following the typewriter reveal. */
const answerHtml = (message: MessageLike): string => {
  // The unanswerable sentinel is replaced with the localized sentence, never typed out.
  if (message.role === 'assistant' && isUnanswerableAnswer(rowText(message))) {
    return renderChatMarkdown(t('chat.unanswerable'))
  }
  return renderChatMarkdown(visibleText(message), songName, t('tour.exportSetlist'))
}

/**
 * Follows a link inside an answer without loading the document again — a full page
 * load would tear down the dock and end the conversation. External targets open in a
 * new tab; modified clicks keep their native behavior so "open in new tab" still works.
 */
const onAnswerClick = async (event: MouseEvent): Promise<void> => {
  if (event.defaultPrevented) return
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  const target = event.target
  if (!(target instanceof Element)) return
  const downloadButton = target.closest<HTMLElement>('[data-setlist-download]')
  if (downloadButton !== null) {
    event.preventDefault()
    const rawId = downloadButton.getAttribute('data-setlist-download')
    const performanceId = rawId === null ? NaN : Number(rawId)
    if (!Number.isInteger(performanceId) || performanceId <= 0) return
    downloadButton.setAttribute('aria-busy', 'true')
    try {
      await loadCatalog()
      const current = catalog.value
      if (current === null) throw new Error('Catalog unavailable')
      const result = await exportSetlistForPerformance(performanceId, current, {
        t,
        locale: locale.value,
        songName,
        primaryTitle: (songId, fallback) => titleView(songId, fallback).primary,
        localizeTour: localizeTourName,
      })
      if (result === 'fallback') toast.add({ title: t('tour.shareFallback'), color: 'info' })
    } catch {
      toast.add({ title: t('tour.exportFailed'), color: 'error' })
    } finally {
      downloadButton.removeAttribute('aria-busy')
    }
    return
  }
  const anchor = target.closest('a')
  if (anchor === null) return
  const href = anchor.getAttribute('href')
  if (href === null || href === '') return
  event.preventDefault()

  // Markdown links point to either an in-page anchor or a neutralized (`#`) target.
  if (href.startsWith('#')) {
    if (href !== '#') document.getElementById(href.slice(1))?.scrollIntoView({ behavior: 'smooth' })
    return
  }

  const url = new URL(href, window.location.href)
  if (url.origin !== window.location.origin) {
    window.open(url.href, '_blank', 'noopener,noreferrer')
    return
  }
  await navigateTo(`${url.pathname}${url.search}${url.hash}`)
}

/** Records whether the reader is still at the bottom of the transcript. */
const onTranscriptScroll = (): void => {
  const el = transcriptEl.value
  if (el === null) return
  followStream.value = el.scrollHeight - el.scrollTop - el.clientHeight <= FOLLOW_THRESHOLD
}

/** Finds the palette's scroll container, which only exists while the panel is open. */
const bindTranscript = (): void => {
  const panel = document.getElementById('ai-chat-inspector')
  const next = panel?.querySelector<HTMLElement>('[data-slot="content"]') ?? null
  if (next === transcriptEl.value) return
  transcriptEl.value?.removeEventListener('scroll', onTranscriptScroll)
  transcriptEl.value = next
  next?.addEventListener('scroll', onTranscriptScroll, { passive: true })
}

/**
 * Pins the transcript to its very end so the last answer, its copy action, and the
 * content padding below it are all visible — not just the final line of text.
 */
const scrollToNewest = (): void => {
  const el = transcriptEl.value
  if (el === null || !followStream.value) return
  el.scrollTop = el.scrollHeight
}

/** Advances every pending typewriter reveal by one frame and keeps the transcript pinned. */
const stepReveal = (time: number): void => {
  // Clamp the frame gap so a throttled background frame catches up without dumping the rest.
  const elapsed = revealLastAt === 0 ? 1 / 60 : Math.min((time - revealLastAt) / 1000, 0.5)
  revealLastAt = time
  let typing = false

  for (const item of items.value) {
    if (item.role !== 'assistant') continue
    const total = rowText(item).length
    const shown = revealed.value[item.id]
    if (shown === undefined || shown >= total) continue
    const speed = Math.min(
      MAX_REVEAL_CHARS_PER_SECOND,
      Math.max(MIN_REVEAL_CHARS_PER_SECOND, total / REVEAL_SECONDS),
    )
    const step = Math.max(1, Math.round(speed * elapsed))
    revealed.value[item.id] = Math.min(total, shown + step)
    typing = true
  }

  if (typing) void nextTick().then(scrollToNewest)
  if (typing) {
    revealFrame = requestAnimationFrame(stepReveal)
    return
  }
  revealFrame = null
  revealLastAt = 0
}

/** Starts the typewriter loop when an answer still has characters to reveal. */
const startReveal = (): void => {
  if (revealFrame !== null) return
  revealLastAt = 0
  revealFrame = requestAnimationFrame(stepReveal)
}

/** Starts typing out a freshly created answer row from its first character. */
const beginAnswer = (messageId: string): void => {
  revealed.value[messageId] = 0
  startReveal()
}

watch(() => items.value.length, async (next, previous) => {
  if (next === 0) {
    revealed.value = {}
    return
  }
  const last = items.value.at(-1)
  if (next > previous && last?.role === 'assistant') beginAnswer(last.id)
  await nextTick()
  bindTranscript()
  scrollToNewest()
})

watch(lastMessageLength, () => {
  startReveal()
  void nextTick().then(scrollToNewest)
})

/** Sends the composer draft, re-pinning the transcript so the coming answer stays visible. */
const submitDraft = async (): Promise<void> => {
  followStream.value = true
  await send()
}

/** Sends one preset question, re-pinning the transcript for the coming answer. */
const submitPreset = async (preset: PresetQuestion): Promise<void> => {
  followStream.value = true
  await sendText(t(preset.promptKey))
}

/** Retries the failed turn, re-pinning the transcript for the retried answer. */
const submitRetry = async (): Promise<void> => {
  followStream.value = true
  await retry()
}

/** Cancels a pending copy-hint reset. */
const stopCopyReset = (): void => {
  if (copyResetTimer === undefined) return
  clearTimeout(copyResetTimer)
  copyResetTimer = undefined
}

/** Shows a copy result under the toolbar button, then restores the idle state. */
const showCopyHint = (value: CopyHint): void => {
  copyHint.value = value
  stopCopyReset()
  copyResetTimer = setTimeout(() => {
    copyHint.value = null
    copyResetTimer = undefined
  }, CONFIRM_MS)
}

/** Copies the external-skill demo prompt and reports the outcome inline. */
const copyPrompt = async (): Promise<void> => {
  showCopyHint((await writePrompt()) ? 'copied' : 'failed')
}

/** Measures the site header so the dock's toolbar matches its height. */
const measureSiteHeader = (): void => {
  if (siteHeaderEl === null) return
  headerHeight.value = `${Math.round(siteHeaderEl.getBoundingClientRect().height)}px`
}

/** Observes the layout's site header, rebinding when a layout swap replaces the element. */
const bindSiteHeader = (): void => {
  if (!import.meta.client) return
  const next = document.querySelector<HTMLElement>('header.glass-header')
  if (next === siteHeaderEl) {
    measureSiteHeader()
    return
  }
  headerObserver?.disconnect()
  headerObserver = null
  siteHeaderEl = next
  if (siteHeaderEl === null) return
  headerObserver = new ResizeObserver(measureSiteHeader)
  headerObserver.observe(siteHeaderEl)
  measureSiteHeader()
}

/** Closes the panel and returns keyboard focus to its page-header toggle. */
const closeAndRestoreFocus = async (): Promise<void> => {
  closePanel()
  await nextTick()
  document.getElementById('ai-chat-toggle')?.focus()
}

/** Clears the transcript and the inline copy hint. */
const clearAll = (): void => {
  clearChat()
  revealed.value = {}
  copyHint.value = null
  stopCopyReset()
}

/** Toggles the panel for Ctrl/Cmd+I, ignoring the shortcut while composing IME text. */
const onShortcut = (event: KeyboardEvent): void => {
  if (event.isComposing) return
  if (event.key === 'Escape' && open.value) {
    event.preventDefault()
    void closeAndRestoreFocus()
    return
  }
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return
  if (event.key.toLowerCase() !== 'i') return
  event.preventDefault()
  togglePanel()
}

onMounted(() => {
  syncInset()
  bindSiteHeader()
  // Reload the cached transcript; the dock itself always starts closed after a reload.
  restore()
  // The panel may already be open after a layout swap, so bind the transcript here too.
  bindTranscript()
  startReveal()
  window.addEventListener('keydown', onShortcut)
})

onBeforeUnmount(() => {
  // The stream keeps running: the session state is shared, so a layout swap keeps the reply.
  headerObserver?.disconnect()
  if (revealFrame !== null) cancelAnimationFrame(revealFrame)
  revealFrame = null
  transcriptEl.value?.removeEventListener('scroll', onTranscriptScroll)
  transcriptEl.value = null
  window.removeEventListener('keydown', onShortcut)
  stopCopyReset()
  if (copiedResetTimer !== undefined) clearTimeout(copiedResetTimer)
  if (import.meta.client) {
    document.documentElement.style.setProperty('--ai-chat-inset', '0px')
  }
})

watch(open, async (isOpen) => {
  syncInset()
  if (!isOpen) return
  await nextTick()
  bindTranscript()
  followStream.value = true
  scrollToNewest()
})

watch(() => route.fullPath, async () => {
  await nextTick()
  bindSiteHeader()
})
</script>

<template>
  <!-- The outer element reserves the dock width; the inner panel is pinned to the viewport. -->
  <aside
    id="ai-chat-inspector"
    role="complementary"
    :aria-label="t('chat.title')"
    :aria-hidden="!open"
    :inert="!open"
    class="ai-chat-reserve shrink-0 grow-0"
    :style="{ width: open ? AI_CHAT_PANEL_WIDTH : '0px', flexBasis: open ? AI_CHAT_PANEL_WIDTH : '0px' }"
  >
    <!-- Mounted only while open: a zero-width dock would make the composer measure a
         wrapped height and stick at maxrows when it later opens. -->
    <Transition
      enter-active-class="transition-opacity duration-200 ease-out"
      enter-from-class="opacity-0"
      leave-active-class="transition-opacity duration-150 ease-in"
      leave-to-class="opacity-0"
    >
      <div
        v-if="open"
        class="fixed inset-y-0 right-0 z-30 flex h-dvh max-w-[100vw] flex-col overflow-hidden border-l border-default bg-default/95 backdrop-blur-xl"
        :style="{ width: `min(${AI_CHAT_PANEL_WIDTH}, 100vw)` }"
      >
        <!-- Same height as the site header so the two top bars read as one strip. -->
        <header
          class="flex w-full shrink-0 items-center gap-3 border-b border-default px-4 sm:px-6"
          :style="{ height: headerHeight }"
        >
          <span class="flex min-w-0 flex-1 items-center gap-2">
            <UIcon name="i-tabler:message-question" class="size-5 shrink-0 text-primary" />
            <h2 class="truncate text-base font-medium">{{ t('chat.title') }}</h2>
          </span>
          <div class="flex shrink-0 items-center gap-0.5">
            <div class="relative flex shrink-0">
              <UTooltip :text="t('ai.copyPrompt')">
                <UButton
                  :icon="copyHint === 'copied' ? 'i-lucide-check' : 'i-lucide-clipboard-copy'"
                  :color="copyHint === 'copied' ? 'success' : copyHint === 'failed' ? 'error' : 'neutral'"
                  variant="ghost"
                  size="sm"
                  class="size-11 shrink-0"
                  :ui="{ base: 'justify-center' }"
                  :aria-label="t('ai.copyPrompt')"
                  @click="copyPrompt"
                />
              </UTooltip>
              <!-- Absolutely positioned so the hint never widens the toolbar row. -->
              <Transition
                enter-active-class="transition duration-150 ease-out"
                enter-from-class="opacity-0 -translate-y-1"
                leave-active-class="transition duration-150 ease-in"
                leave-to-class="opacity-0 -translate-y-1"
              >
                <p
                  v-if="copyHint"
                  role="status"
                  aria-live="polite"
                  class="absolute top-full right-0 z-50 mt-2 w-max max-w-56 rounded-md border bg-elevated px-2.5 py-1.5 text-xs shadow-lg"
                  :class="copyHint === 'failed' ? 'border-error/40 text-error' : 'border-success/40 text-success'"
                >
                  {{ copyHint === 'failed' ? t('ai.failedHint') : t('ai.tryIt') }}
                </p>
              </Transition>
            </div>
            <UTooltip :text="t('chat.clear')">
              <UButton
                icon="i-lucide-eraser"
                color="neutral"
                variant="ghost"
                size="sm"
                class="size-11 shrink-0"
                :ui="{ base: 'justify-center' }"
                :aria-label="t('chat.clear')"
                :disabled="!hasMessages && draft === ''"
                @click="clearAll"
              />
            </UTooltip>
            <UTooltip :text="t('chat.closeHint')">
              <UButton
                icon="i-lucide-panel-right-close"
                color="neutral"
                variant="ghost"
                size="sm"
                class="size-11 shrink-0"
                :ui="{ base: 'justify-center' }"
                :aria-label="t('chat.close')"
                @click="closeAndRestoreFocus"
              />
            </UTooltip>
          </div>
        </header>

        <!-- `scrollbar-gutter: stable` reserves the scrollbar lane up front, so the
             transcript does not reflow when it starts overflowing. -->
        <UChatPalette class="min-h-0 flex-1" :ui="{ content: 'pb-6 [scrollbar-gutter:stable]' }">
          <!-- Messages render first so ChatPalette forwards its compact context to them. -->
          <UChatMessages
            v-if="hasMessages"
            :messages="items"
            :status="status"
            :user="userMessageProps"
            :assistant="assistantMessageProps"
            :should-scroll-to-bottom="hasMessages"
            :should-auto-scroll="true"
            :auto-scroll="{ size: 'sm', color: 'neutral', variant: 'outline' }"
            auto-scroll-icon="i-lucide-arrow-down"
            :ui="{ viewport: 'sticky top-auto bottom-4 h-0' }"
            class="flex-1"
          >
            <!-- Answers render Markdown; prompts stay as the visitor typed them. -->
            <template #content="{ message }">
              <div
                v-if="message?.role === 'assistant'"
                class="chat-md"
                v-html="answerHtml(message as MessageLike)"
                @click="onAnswerClick"
              />
              <p v-else class="whitespace-pre-wrap">{{ rowText(message as MessageLike) }}</p>
            </template>

            <!-- Only answers get a copy action; prompts are already the visitor's own text. -->
            <template #actions="{ message }">
              <UTooltip
                v-if="message?.role === 'assistant'"
                :text="copiedId === message.id ? t('chat.copiedAnswer') : t('chat.copyAnswer')"
              >
                <UButton
                  size="sm"
                  color="neutral"
                  variant="ghost"
                  :icon="copiedId === message.id ? 'i-lucide-check' : 'i-lucide-copy'"
                  :aria-label="copiedId === message.id ? t('chat.copiedAnswer') : t('chat.copyAnswer')"
                  @click="copyAnswer(message)"
                />
              </UTooltip>
            </template>
          </UChatMessages>

          <div v-else class="flex flex-1 flex-col justify-center gap-5 overflow-y-auto px-4 py-8">
            <div class="space-y-1">
              <p class="text-base font-medium text-highlighted">{{ t('chat.title') }}</p>
              <p class="text-sm leading-6 text-muted">{{ t('chat.empty') }}</p>
            </div>

            <div class="space-y-1">
              <p class="px-1 text-xs font-medium tracking-wide text-muted uppercase">{{ t('chat.presetHeading') }}</p>
              <UButton
                v-for="preset in presets"
                :key="preset.id"
                block
                color="neutral"
                variant="ghost"
                size="md"
                class="justify-start transition-colors"
                :ui="{ base: 'justify-start whitespace-normal text-left bg-transparent hover:bg-transparent active:bg-transparent hover:text-primary disabled:bg-transparent' }"
                :label="t(preset.labelKey)"
                :disabled="isStreaming || roundLimitReached"
                @click="submitPreset(preset)"
              />
            </div>
          </div>

          <template #prompt>
            <div class="flex w-full flex-col gap-2 px-3 pb-3 pt-2">
              <UAlert
                v-if="errorMessage"
                color="error"
                variant="subtle"
                icon="i-lucide-triangle-alert"
                :description="errorMessage"
              />

              <UChatPrompt
                v-model="draft"
                :error="promptError"
                :placeholder="t('chat.placeholder')"
                :aria-label="t('chat.inputLabel')"
                :autofocus="false"
                :rows="2"
                :maxrows="8"
                :maxlength="CHAT_MAX_MESSAGE_CHARS"
                :disabled="roundLimitReached"
                size="sm"
                variant="naked"
                class="w-full"
                @submit="submitDraft"
              >
                <template #footer>
                  <span
                    class="min-w-0 truncate text-xs tabular-nums"
                    :class="roundLimitReached ? 'text-error' : 'text-muted'"
                    :title="roundLimitReached
                      ? t('chat.roundLimitReached', { count: CHAT_MAX_ROUNDS })
                      : t('chat.roundLimit', { count: CHAT_MAX_ROUNDS })"
                  >{{ roundsLabel }}</span>
                  <UChatPromptSubmit
                    :status="status"
                    :disabled="roundLimitReached"
                    color="primary"
                    variant="solid"
                    icon="i-lucide-send"
                    size="sm"
                    submitted-icon="i-lucide-square"
                    error-icon="i-lucide-rotate-ccw"
                    @stop="stop"
                    @reload="submitRetry"
                  />
                </template>
              </UChatPrompt>
            </div>
          </template>
        </UChatPalette>
      </div>
    </Transition>
  </aside>
</template>

<style scoped>
.ai-chat-reserve {
  transition: width 200ms cubic-bezier(0.23, 1, 0.32, 1), flex-basis 200ms cubic-bezier(0.23, 1, 0.32, 1);
}

/* Markdown answers: compact, data-page typography that fits the narrow dock. */
.chat-md {
  overflow-wrap: anywhere;
}

.chat-md :deep(> :first-child) { margin-top: 0; }
.chat-md :deep(> :last-child) { margin-bottom: 0; }
.chat-md :deep(p) { margin-block: 0.4rem; }
.chat-md :deep(h1),
.chat-md :deep(h2),
.chat-md :deep(h3),
.chat-md :deep(h4) {
  margin-block: 0.7rem 0.35rem;
  font-weight: 600;
  color: var(--ui-text-highlighted);
  line-height: 1.35;
}
.chat-md :deep(h1) { font-size: 1.05rem; }
.chat-md :deep(h2) { font-size: 1rem; }
.chat-md :deep(h3),
.chat-md :deep(h4) { font-size: 0.95rem; }
.chat-md :deep(strong) { font-weight: 600; color: var(--ui-text-highlighted); }
.chat-md :deep(em) { font-style: italic; }
.chat-md :deep(ul),
.chat-md :deep(ol) {
  margin-block: 0.4rem;
  padding-inline-start: 1.15rem;
}
.chat-md :deep(ul) { list-style: disc; }
.chat-md :deep(ol) { list-style: decimal; }
.chat-md :deep(li) { margin-block: 0.15rem; }
.chat-md :deep(li > p) { margin-block: 0; }
.chat-md :deep(a) {
  color: var(--ui-primary);
  text-decoration: underline;
  text-underline-offset: 2px;
}
.chat-md :deep(code) {
  border-radius: 0.25rem;
  background-color: var(--ui-bg-elevated);
  padding-inline: 0.25rem;
  padding-block: 0.1rem;
  font-family: var(--font-mono);
  font-size: 0.85em;
}
.chat-md :deep(pre) {
  margin-block: 0.5rem;
  overflow-x: auto;
  border-radius: 0.5rem;
  background-color: var(--ui-bg-muted);
  padding: 0.6rem 0.7rem;
  font-size: 0.8rem;
  line-height: 1.5;
}
.chat-md :deep(pre code) {
  background-color: transparent;
  padding: 0;
  font-size: inherit;
}
.chat-md :deep(blockquote) {
  margin-block: 0.5rem;
  border-inline-start: 2px solid var(--ui-border-accented);
  padding-inline-start: 0.7rem;
  color: var(--ui-text-muted);
}
.chat-md :deep(hr) {
  margin-block: 0.7rem;
  border-color: var(--ui-border);
}
.chat-md :deep(table) {
  margin-block: 0.5rem;
  width: 100%;
  border-collapse: collapse;
  font-size: 0.8rem;
}
.chat-md :deep(th),
.chat-md :deep(td) {
  border: 1px solid var(--ui-border);
  padding: 0.25rem 0.45rem;
  text-align: start;
}
.chat-md :deep(th) {
  background-color: var(--ui-bg-elevated);
  font-weight: 600;
}
.chat-md :deep(.chat-setlist-download-btn) {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  margin-block: 0.25rem;
  border: 1px solid var(--ui-border-accented);
  border-radius: 0.35rem;
  background-color: var(--ui-bg-elevated);
  padding: 0.12rem 0.55rem;
  font: inherit;
  font-weight: 500;
  line-height: inherit;
  color: var(--ui-primary);
  white-space: nowrap;
  cursor: pointer;
  transition: border-color 150ms ease, background-color 150ms ease;
}
.chat-md :deep(.chat-setlist-download-btn__icon) {
  flex: none;
  width: 1em;
  height: 1em;
}
.chat-md :deep(.chat-setlist-download-btn:hover) {
  border-color: var(--ui-primary);
  background-color: var(--ui-bg-muted);
}
.chat-md :deep(.chat-setlist-download-btn:focus-visible) {
  outline: 2px solid var(--ui-primary);
  outline-offset: 2px;
}
.chat-md :deep(.chat-setlist-download-btn[aria-busy='true']) {
  opacity: 0.6;
  cursor: progress;
}

@media (prefers-reduced-motion: reduce) {
  .ai-chat-reserve { transition: none; }
}

@media (max-width: 640px) {
  .ai-chat-reserve { width: 0 !important; flex-basis: 0 !important; }
}
</style>
