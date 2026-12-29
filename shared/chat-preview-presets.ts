import type { MessageKey } from './i18n/index.ts'

/** One dev-only preset chip that triggers a fixed preview reply type. */
export type ChatPreviewPreset = {
  id: string
  labelKey: MessageKey
  promptKey: MessageKey
}

/**
 * Extra "try asking" presets appended to the chat widget in local dev only.
 * Keep this module free of runtime i18n imports so the client bundle stays per-locale;
 * the server-side preview matcher reads the same keys from `i18n/modules/chat.ts`.
 */
export const CHAT_DEV_PRESETS: readonly ChatPreviewPreset[] = [
  {
    id: 'dev-custom-download',
    labelKey: 'chat.presetDevCustomDownloadLabel',
    promptKey: 'chat.presetDevCustomDownloadPrompt',
  },
  {
    id: 'dev-unanswerable',
    labelKey: 'chat.presetDevUnanswerableLabel',
    promptKey: 'chat.presetDevUnanswerablePrompt',
  },
  {
    id: 'dev-error',
    labelKey: 'chat.presetDevErrorLabel',
    promptKey: 'chat.presetDevErrorPrompt',
  },
]
