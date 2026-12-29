import chatMessages from '../i18n/modules/chat.ts'
import { CHAT_UNANSWERABLE_ANSWER } from './chat-sentinel.ts'
import { LOCALES, type Locale } from './i18n/locale.ts'
import type { ChatAction, ChatMessage } from './chat.ts'

/** One complete fixed reply the local dev preview route streams. */
export type ChatPreviewReply = {
  message: string
  actions: ChatAction[]
  model: string
  /** When set, the route streams an error frame with this message instead of a reply. */
  error?: string
}

/** Model label attached to every local preview reply. */
const PREVIEW_MODEL = 'local-preview'

/** Fixed Markdown answer used for ordinary preset prompts and as the fallback for any input. */
const DEMO_MARKDOWN = [
  '### 本地演示回复',
  '',
  '我收到了你的问题。当前曲目统计请以对应资料页为准：',
  '',
  '- 按 **场次** 查看：[歌曲排行](/rank)',
  '- 按 **演出** 查看：[时间线](/timeline)',
  '- 想找某场演出的歌单：[系列](/series)',
  '',
  '> 本地开发环境未连接 Workers AI，这里只是 Markdown 格式预览。',
].join('\n')

/** One song in the fixed 7215 preview setlist, with localized titles and its wiki note. */
type PreviewSong = { ja: string; zh?: string; en?: string; note?: string }

/** Programme played on 2024-08-30 and 2024-09-01 (both day and night shows). */
const MM2024_PROGRAMME_A: readonly PreviewSong[] = [
  { ja: 'ブリキノダンス', zh: '马口铁之舞', en: 'Tin Plate Dance', note: '初披露' },
  { ja: '混沌ブギ', zh: '混沌布吉', en: 'Chaos Boogie', note: '初披露' },
  { ja: '愛の詩', zh: '爱之诗', en: 'Love Song' },
  { ja: 'HERO', en: 'HERO', note: "MM'23 テーマソング" },
  { ja: 'SUPERHERO', zh: '超级英雄', en: 'SUPERHERO', note: "楽曲コンテ'24 GP・初披露" },
  { ja: 'Call!!', en: 'Call!!', note: '初披露' },
  { ja: 'TYQOON', en: 'TYQOON', note: '初披露' },
  { ja: 'REALITY', en: 'REALITY', note: '初披露' },
  { ja: '新人類', zh: '新人类', en: 'New Human Race', note: '初披露' },
  { ja: '流星のパルス', zh: '流星的脉搏', en: 'Pulse of The Meteor', note: '初披露' },
  { ja: '踊', en: 'Dance', note: '初披露' },
  { ja: 'lost and found', en: 'lost and found', note: '初披露' },
  { ja: 'letter song', en: 'letter song' },
  { ja: '陽だまりのセツナ', zh: '向阳处的刹那', en: 'A moment in the sun', note: '初披露' },
  { ja: 'すろぉもぉしょん', zh: '慢动作', en: 'SLoWMoTIoN' },
  { ja: '快晴', en: 'Good Weather' },
  { ja: '僕が夢を捨てて大人になるまで', zh: '直到我舍弃梦想成为大人', en: 'Until I Throw My Dreams Away and Become an Adult' },
  { ja: 'Satisfaction', en: 'Satisfaction' },
  { ja: 'グリーンライツ・セレナーデ', zh: '绿灯小夜曲', en: 'Greenlights Serenade', note: "MM'18 テーマソング" },
  { ja: 'ノヴァ', zh: '新星', en: 'Nova' },
  { ja: '初めての恋が終わる時', zh: '初恋终结之时', en: 'When First Love Ends' },
  { ja: 'アンテナ39', zh: '天线39', en: 'Antenna 39', note: "MM'24 テーマソング・初披露※" },
  { ja: 'ボルテッカー', zh: '伏特攻击', en: 'Volt Tackle', note: '初披露' },
  { ja: 'Hand in Hand', en: 'Hand in Hand', note: "MM'15 テーマソング※" },
]

/** Programme played on 2024-08-31 (both day and night shows). */
const MM2024_PROGRAMME_B: readonly PreviewSong[] = [
  { ja: 'ブリキノダンス', zh: '马口铁之舞', en: 'Tin Plate Dance', note: '初披露' },
  { ja: '混沌ブギ', zh: '混沌布吉', en: 'Chaos Boogie', note: '初披露' },
  { ja: 'すきなことだけでいいです', zh: '只做喜欢的事就好', en: 'All I Need are Things I Like' },
  { ja: 'フューチャー・イヴ', zh: '未来前夜', en: 'FUTURE EVE', note: 'MM 10th テーマソング' },
  { ja: 'SUPERHERO', zh: '超级英雄', en: 'SUPERHERO', note: "楽曲コンテ'24 GP・初披露" },
  { ja: 'Call!!', en: 'Call!!', note: '初披露' },
  { ja: 'TYQOON', en: 'TYQOON', note: '初披露' },
  { ja: 'REALITY', en: 'REALITY', note: '初披露' },
  { ja: '新人類', zh: '新人类', en: 'New Human Race', note: '初披露' },
  { ja: '流星のパルス', zh: '流星的脉搏', en: 'Pulse of The Meteor', note: '初披露' },
  { ja: '踊', en: 'Dance', note: '初披露' },
  { ja: 'lost and found', en: 'lost and found', note: '初披露' },
  { ja: 'letter song', en: 'letter song' },
  { ja: '陽だまりのセツナ', zh: '向阳处的刹那', en: 'A moment in the sun', note: '初披露' },
  { ja: 'すろぉもぉしょん', zh: '慢动作', en: 'SLoWMoTIoN' },
  { ja: 'Calc.', en: 'Calc.' },
  { ja: '命に嫌われている。', zh: '被生命所厌恶', en: 'Hated By Life.' },
  { ja: 'テオ', zh: '将手', en: 'Teo' },
  { ja: 'ブレス・ユア・ブレス', zh: '祝福你的呼吸', en: 'Bless Your Breath', note: "MM'19 テーマソング" },
  { ja: 'ノヴァ', zh: '新星', en: 'Nova' },
  { ja: '初めての恋が終わる時', zh: '初恋终结之时', en: 'When First Love Ends' },
  { ja: 'アンテナ39', zh: '天线39', en: 'Antenna 39', note: "MM'24 テーマソング・初披露※" },
  { ja: 'ボルテッカー', zh: '伏特攻击', en: 'Volt Tackle', note: '初披露' },
  { ja: 'Hand in Hand', en: 'Hand in Hand', note: "MM'15 テーマソング※" },
]

/** Localized wording for the fixed 7215 setlist answer around the shared song rows. */
type SetlistPreviewCopy = {
  intro: string
  firstProgramme: string
  secondProgramme: string
  detailsLink: string
  noteOpen: string
  noteClose: string
}

/** Preview answer wording per locale; the song titles come from the row data. */
const SETLIST_PREVIEW_COPY: Record<Locale, SetlistPreviewCopy> = {
  zh: {
    intro: '魔法未来 2024 东京场的歌单如下。初音ミク「マジカルミライ 2024」in TOKYO 于 2024-08-30 至 2024-09-01 在幕張メッセ举行，共 6 个场次，使用两套曲目：',
    firstProgramme: '8 月 30 日、9 月 1 日场次',
    secondProgramme: '8 月 31 日场次',
    detailsLink: '查看演出详情：[魔法未来 2024 东京 · 演出详情](/tours/magical-mirai-2024#p-7215)',
    noteOpen: '（',
    noteClose: '）',
  },
  'zh-Hant': {
    intro: '魔法未來 2024 東京場的歌單如下。初音ミク「マジカルミライ 2024」in TOKYO 於 2024-08-30 至 2024-09-01 在幕張メッセ舉行，共 6 個場次，使用兩套曲目：',
    firstProgramme: '8 月 30 日、9 月 1 日場次',
    secondProgramme: '8 月 31 日場次',
    detailsLink: '查看演出詳情：[魔法未來 2024 東京 · 演出詳情](/tours/magical-mirai-2024#p-7215)',
    noteOpen: '（',
    noteClose: '）',
  },
  ja: {
    intro: 'マジカルミライ 2024 東京公演のセットリストです。初音ミク「マジカルミライ 2024」in TOKYO は 2024-08-30 から 2024-09-01 まで幕張メッセで開催され、全 6 公演が 2 つのプログラムで構成されています：',
    firstProgramme: '8 月 30 日・9 月 1 日の公演',
    secondProgramme: '8 月 31 日の公演',
    detailsLink: '公演の詳細を見る：[マジカルミライ 2024 東京 · 公演詳細](/tours/magical-mirai-2024#p-7215)',
    noteOpen: '（',
    noteClose: '）',
  },
  ko: {
    intro: '마지컬 미라이 2024 도쿄 공연의 세트리스트입니다. 初音ミク「マジカルミライ 2024」in TOKYO는 2024-08-30부터 2024-09-01까지 幕張メッセ에서 열렸으며, 총 6개 공연이 두 가지 프로그램으로 진행되었습니다:',
    firstProgramme: '8월 30일·9월 1일 공연',
    secondProgramme: '8월 31일 공연',
    detailsLink: '공연 상세 보기：[마지컬 미라이 2024 도쿄 · 공연 상세](/tours/magical-mirai-2024#p-7215)',
    noteOpen: ' (',
    noteClose: ')',
  },
  en: {
    intro: 'Here is the setlist for Magical Mirai 2024 in Tokyo. Hatsune Miku "Magical Mirai 2024" in TOKYO ran from 2024-08-30 to 2024-09-01 at Makuhari Messe, with six shows across two programmes:',
    firstProgramme: 'August 30 & September 1 shows',
    secondProgramme: 'August 31 show',
    detailsLink: 'View the performance details: [Magical Mirai 2024 Tokyo · Performance details](/tours/magical-mirai-2024#p-7215)',
    noteOpen: ' (',
    noteClose: ')',
  },
}

/** Picks the localized primary title for one preview song row. */
const previewSongTitle = (song: PreviewSong, locale: Locale): string => {
  if (locale === 'en') return song.en ?? song.ja
  if (locale === 'zh' || locale === 'zh-Hant') return song.zh ?? song.ja
  return song.ja
}

/** Formats one programme block as a bold heading followed by a numbered setlist. */
const previewProgrammeLines = (
  heading: string,
  songs: readonly PreviewSong[],
  locale: Locale,
  copy: SetlistPreviewCopy,
): string[] => {
  const lines = [`**${heading}**`, '']
  for (const [index, song] of songs.entries()) {
    const note = song.note === undefined ? '' : `${copy.noteOpen}${song.note}${copy.noteClose}`
    lines.push(`${index + 1}. ${previewSongTitle(song, locale)}${note}`)
  }
  lines.push('')
  return lines
}

/** Fixed setlist answer: both programmes as text, the performance link, then the export button. */
const previewSetlistAnswer = (locale: Locale): string => {
  const copy = SETLIST_PREVIEW_COPY[locale]
  return [
    copy.intro,
    '',
    ...previewProgrammeLines(copy.firstProgramme, MM2024_PROGRAMME_A, locale, copy),
    ...previewProgrammeLines(copy.secondProgramme, MM2024_PROGRAMME_B, locale, copy),
    copy.detailsLink,
    '',
    '[[setlist-download:7215]]',
  ].join('\n')
}

/** Fixed setlist answer using the custom-label form of the download marker. */
const DEMO_SETLIST_CUSTOM_LABEL = [
  '### 自定义按钮文字的下载示例',
  '',
  '下面用 `[[setlist-download:performanceId|Label]]` 形式给按钮换文字：',
  '',
  '[[setlist-download:7215|下载这份歌单]]',
  '',
  '> 仅本地预览；生产环境由模型决定是否输出标记。',
].join('\n')

/** Fixed Markdown answer that exercises a table plus a link for the rank preset. */
const DEMO_RANK_TABLE = [
  '### 本地演示：统计口径',
  '',
  '| 统计口径 | 说明 |',
  '| --- | --- |',
  '| 场次（show） | 同一巡演内同一城市只算一次 |',
  '| 演出（event） | 每个有歌单的演出分别计数 |',
  '',
  '真实排行请查看 [歌曲排行](/rank)。',
].join('\n')

/** Localized confirmation shown when the navigation preset opens the tour page. */
const TOUR_OPENED_MESSAGE: Record<Locale, string> = {
  zh: '正在打开魔法未来 2024 巡演页面。',
  'zh-Hant': '正在開啟魔法未來 2024 巡演頁面。',
  ja: 'マジカルミライ 2024 のツアーページを開きます。',
  ko: '마지컬 미라이 2024 투어 페이지를 엽니다.',
  en: 'Opening the Magical Mirai 2024 tour page.',
}

/** One scenario: an exact preset prompt string plus the fixed reply it produces. */
type PreviewScenario = {
  promptKey: keyof typeof chatMessages
  /** Builds the reply for the locale whose prompt matched. */
  reply: (locale: Locale) => ChatPreviewReply
}

/** Fixed replies keyed by the preset prompt that triggers them. */
const SCENARIOS: readonly PreviewScenario[] = [
  {
    promptKey: 'chat.presetMeltPrompt',
    reply: () => ({ message: DEMO_MARKDOWN, actions: [], model: PREVIEW_MODEL }),
  },
  {
    promptKey: 'chat.presetMm2024Prompt',
    reply: (locale) => ({ message: previewSetlistAnswer(locale), actions: [], model: PREVIEW_MODEL }),
  },
  {
    promptKey: 'chat.presetOpenTourPrompt',
    reply: (locale) => ({
      message: TOUR_OPENED_MESSAGE[locale],
      actions: [{ type: 'navigate', path: '/tours/magical-mirai-2024' }],
      model: PREVIEW_MODEL,
    }),
  },
  {
    promptKey: 'chat.presetRankPrompt',
    reply: () => ({ message: DEMO_RANK_TABLE, actions: [], model: PREVIEW_MODEL }),
  },
  {
    promptKey: 'chat.presetDevCustomDownloadPrompt',
    reply: () => ({ message: DEMO_SETLIST_CUSTOM_LABEL, actions: [], model: PREVIEW_MODEL }),
  },
  {
    promptKey: 'chat.presetDevUnanswerablePrompt',
    reply: () => ({ message: CHAT_UNANSWERABLE_ANSWER, actions: [], model: PREVIEW_MODEL }),
  },
  {
    promptKey: 'chat.presetDevErrorPrompt',
    reply: () => ({
      message: '',
      actions: [],
      model: PREVIEW_MODEL,
      error: '本地预览：模拟对话失败，请稍后重试',
    }),
  },
]

/**
 * Finds the scenario whose preset prompt exactly matches the visitor's latest message
 * in any supported locale. Returns null when no preset phrase was used.
 */
const matchScenario = (prompt: string): { scenario: PreviewScenario; locale: Locale } | null => {
  const normalized = prompt.trim()
  for (const scenario of SCENARIOS) {
    const prompts = chatMessages[scenario.promptKey]
    for (const locale of LOCALES) {
      if (prompts[locale] === normalized) return { scenario, locale }
    }
  }
  return null
}

/**
 * Builds the fixed dev-only preview reply for the latest message.
 * Preset trigger phrases choose a reply type by exact match; anything else gets the demo Markdown.
 */
export const buildChatPreviewReply = (messages: ChatMessage[]): ChatPreviewReply => {
  const prompt = messages.at(-1)?.content ?? ''
  const matched = matchScenario(prompt)
  if (matched !== null) return matched.scenario.reply(matched.locale)
  return { message: DEMO_MARKDOWN, actions: [], model: PREVIEW_MODEL }
}
