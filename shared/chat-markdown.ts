import { Marked, type Token, type Tokens } from 'marked'

/** Escapes the HTML-significant characters of one raw text segment. */
const escapeHtml = (text: string): string => {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

/** Returns true when a link or image target is a relative path or a safe protocol. */
const isSafeHref = (href: string): boolean => {
  const target = href.trim().toLowerCase()
  if (target.startsWith('#') || target.startsWith('/')) return true
  return /^(https?:|mailto:)/.test(target)
}

/**
 * Markdown renderer for assistant answers.
 * Raw HTML in model output is escaped and unsafe link protocols are dropped, so
 * answers can be injected with `v-html` without letting the model run scripts.
 */
const renderer = new Marked({
  gfm: true,
  breaks: true,
})

renderer.use({
  renderer: {
    // Escapes a raw HTML block or inline tag instead of passing it through.
    html: (token: Tokens.HTML | Tokens.Tag) => escapeHtml(token.text),
  },
})

/** Marker the assistant emits to offer a finite setlist download button. */
const SETLIST_DOWNLOAD_PREFIX = '[[setlist-download:'

/** Matches `[[setlist-download:123]]` and the optional custom label form `[[setlist-download:123|Label]]`. */
const SETLIST_DOWNLOAD_PATTERN = /^\[\[setlist-download:(\d+)(?:\|([^\n\]]+))?\]\]/

/** Inline Lucide `image-down` icon rendered inside every setlist download button. */
const SETLIST_DOWNLOAD_ICON =
  '<svg class="chat-setlist-download-btn__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M10.3 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10l-3.1-3.1a2 2 0 0 0-2.814.014L6 21"/><path d="m14 19l3 3v-5.5m0 5.5l3-3"/><circle cx="9" cy="9" r="2"/></g></svg>'

/** Label used when the marker carries no custom text; updated per synchronous render. */
let defaultDownloadLabel = '导出歌单'

/** Turns a setlist download marker into a button whose click the chat widget handles. */
renderer.use({
  extensions: [
    {
      name: 'setlistDownload',
      level: 'inline',
      start(src: string) {
        return src.indexOf(SETLIST_DOWNLOAD_PREFIX)
      },
      tokenizer(src: string) {
        const match = SETLIST_DOWNLOAD_PATTERN.exec(src)
        if (!match) return undefined
        return {
          type: 'setlistDownload',
          raw: match[0],
          performanceId: match[1]!,
          label: match[2]?.trim() ?? '',
        }
      },
      renderer(token: Tokens.Generic) {
        const performanceId = String(token.performanceId)
        const label = typeof token.label === 'string' && token.label !== ''
          ? token.label
          : defaultDownloadLabel
        return `<button type="button" class="chat-setlist-download-btn" data-setlist-download="${escapeHtml(performanceId)}">${SETLIST_DOWNLOAD_ICON}${escapeHtml(label)}</button>`
      },
    },
  ],
})

/** Recover standalone site paths in plain paragraphs and list items, leaving code and links alone. */
const linkPageLines = (tokens: Token[], songName?: (id: number) => string): void => {
  for (const [index, part] of tokens.entries()) {
    if (part.type !== 'text') continue
    if (index > 0 && tokens[index - 1]?.type !== 'br') continue
    if (index + 1 < tokens.length && tokens[index + 1]?.type !== 'br') continue
    const href = part.text.trim()
    const match = /^\/(?:songs\/(\d+)|(?:shows|series)\/\d+|tours\/[\w-]+|producers\/[^\s/?#<>"]+|rank|timeline|cities)(?:[?#][^\s<>"]+)?$/.exec(href)
    if (!match) continue
    const text = match[1] && songName ? songName(Number(match[1])) : href
    tokens[index] = { type: 'link', raw: part.raw, href, text, tokens: [{ type: 'text', raw: text, text }] }
  }
}

/** Renders one assistant answer from Markdown to sanitized HTML. */
export const renderChatMarkdown = (text: string, songName?: (id: number) => string, downloadLabel?: string): string => {
  if (text === '') return ''
  if (downloadLabel !== undefined && downloadLabel !== '') defaultDownloadLabel = downloadLabel
  return renderer.parse(text, {
    async: false,
    // Validate explicit links and recover plain page lines before rendering.
    walkTokens: (token: Token) => {
      if (token.type === 'link' || token.type === 'image') {
        if (!isSafeHref(token.href)) token.href = '#'
      } else if ((token.type === 'paragraph' || token.type === 'text') && token.tokens) {
        linkPageLines(token.tokens, songName)
      }
    },
  })
}
