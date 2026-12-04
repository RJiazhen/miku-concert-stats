import { useState } from '#imports'

/** CSS length reserved for the docked AI column while it is open. */
export const AI_CHAT_PANEL_WIDTH = '24rem'

/**
 * Shared open state for the docked AI inspector panel.
 * Header entry points, layouts, and the panel itself share one Nuxt state key.
 */
export const useAiChatPanel = () => {
  /** Whether the right-edge AI inspector is currently shown. */
  const open = useState<boolean>('ai-chat-panel-open', () => false)

  /** Opens the inspector without toggling. */
  const openPanel = (): void => {
    open.value = true
  }

  /** Hides the inspector. */
  const closePanel = (): void => {
    open.value = false
  }

  /** Shows the inspector when closed and hides it when open. */
  const togglePanel = (): void => {
    open.value = !open.value
  }

  /** Writes the CSS inset used by fixed bottom chrome while the panel is open. */
  const syncInset = (): void => {
    if (!import.meta.client) return
    document.documentElement.style.setProperty('--ai-chat-inset', open.value ? AI_CHAT_PANEL_WIDTH : '0px')
  }

  return { open, openPanel, closePanel, togglePanel, syncInset }
}
