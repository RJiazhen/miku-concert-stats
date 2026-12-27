import { SITE_URL } from '../../shared/site.ts'
import { computed } from 'vue'
import { useLocale } from './useLocale.ts'

/**
 * The demo prompt that points an external AI at `/skill.md`.
 * Copied from inside the AI inspector so the header entry can open the panel instead.
 */
export const useAiPrompt = () => {
  const { t } = useLocale()

  /** Prompt text: the skill link plus two short questions, in the active language. */
  const prompt = computed(() => [t('ai.promptIntro', { site: SITE_URL }), t('ai.promptQ1'), t('ai.promptQ2')].join('\n'))

  /** Copies the prompt; `false` means the clipboard refused so the caller can report it. */
  const copyPrompt = async (): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(prompt.value)
      return true
    } catch {
      return false
    }
  }

  return { prompt, copyPrompt }
}
