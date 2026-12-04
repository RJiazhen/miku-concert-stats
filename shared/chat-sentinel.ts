/**
 * Sentinel the model returns when it cannot answer a question. The system prompt asks for
 * exactly this token; the browser swaps it for a localized sentence before rendering, so the
 * raw transcript (and the history sent back to the model) keeps the sentinel unchanged.
 */
export const CHAT_UNANSWERABLE_ANSWER = '0'

/** Returns true when one assistant message is only the unanswerable sentinel. */
export const isUnanswerableAnswer = (text: string): boolean => {
  return text.trim() === CHAT_UNANSWERABLE_ANSWER
}
