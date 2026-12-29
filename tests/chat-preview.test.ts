import { describe, expect, it } from 'vitest'
import { buildChatPreviewReply } from '../shared/chat-preview.ts'
import { CHAT_DEV_PRESETS } from '../shared/chat-preview-presets.ts'
import { CHAT_UNANSWERABLE_ANSWER } from '../shared/chat-sentinel.ts'
import chatMessages from '../i18n/modules/chat.ts'
import { LOCALES } from '../shared/i18n/locale.ts'

/** Builds a one-message request for a preset prompt key in the given locale. */
const askPreset = (key: keyof typeof chatMessages, locale: (typeof LOCALES)[number] = 'zh') => {
  return buildChatPreviewReply([{ role: 'user', content: chatMessages[key][locale] }])
}

describe('buildChatPreviewReply', () => {
  it('returns a full setlist answer with link and marker for the mm2024 preset in every locale', () => {
    for (const locale of LOCALES) {
      const reply = askPreset('chat.presetMm2024Prompt', locale)
      expect(reply.message).toContain('[[setlist-download:7215]]')
      // Text setlist first, performance link after it, and the download marker last.
      const firstSong = reply.message.indexOf('1. ')
      const link = reply.message.indexOf('](/tours/magical-mirai-2024#p-7215)')
      const marker = reply.message.indexOf('[[setlist-download:7215]]')
      expect(firstSong).toBeGreaterThan(-1)
      expect(link).toBeGreaterThan(firstSong)
      expect(marker).toBeGreaterThan(link)
      expect(reply.message.match(/^1\. /gm)?.length).toBe(2)
      expect(reply.message.match(/^24\. /gm)?.length).toBe(2)
      expect(reply.message).toContain('初披露')
      expect(reply.actions).toEqual([])
      expect(reply.error).toBeUndefined()
    }
    expect(askPreset('chat.presetMm2024Prompt', 'zh').message).toContain('1. 马口铁之舞（初披露）')
    expect(askPreset('chat.presetMm2024Prompt', 'ja').message).toContain('1. ブリキノダンス（初披露）')
    expect(askPreset('chat.presetMm2024Prompt', 'en').message).toContain('1. Tin Plate Dance (初披露)')
  })

  it('returns the custom-label marker for the dev custom download preset', () => {
    const reply = askPreset('chat.presetDevCustomDownloadPrompt')
    expect(reply.message).toContain('[[setlist-download:7215|')
  })

  it('returns the navigation action for the open-tour preset in each locale', () => {
    for (const locale of LOCALES) {
      const reply = askPreset('chat.presetOpenTourPrompt', locale)
      expect(reply.actions).toEqual([{ type: 'navigate', path: '/tours/magical-mirai-2024' }])
      expect(reply.message).not.toBe('')
    }
  })

  it('returns the unanswerable sentinel for the dev unanswerable preset', () => {
    const reply = askPreset('chat.presetDevUnanswerablePrompt')
    expect(reply.message).toBe(CHAT_UNANSWERABLE_ANSWER)
  })

  it('returns an error frame payload for the dev error preset', () => {
    const reply = askPreset('chat.presetDevErrorPrompt')
    expect(reply.error).toBeTruthy()
    expect(reply.message).toBe('')
  })

  it('falls back to the demo Markdown for any other prompt', () => {
    const reply = buildChatPreviewReply([{ role: 'user', content: '下载魔法未来 2024 东京场的歌单长图' }])
    expect(reply.message).toContain('本地演示回复')
    expect(reply.message).not.toContain('[[setlist-download:')
    expect(reply.actions).toEqual([])
  })

  it('keeps every dev preset prompt distinct from the production presets', () => {
    const production = [
      'chat.presetMeltPrompt',
      'chat.presetMm2024Prompt',
      'chat.presetOpenTourPrompt',
      'chat.presetRankPrompt',
    ] as const
    for (const preset of CHAT_DEV_PRESETS) {
      expect(production).not.toContain(preset.promptKey)
      expect(preset.labelKey in chatMessages).toBe(true)
      expect(preset.promptKey in chatMessages).toBe(true)
    }
  })
})
