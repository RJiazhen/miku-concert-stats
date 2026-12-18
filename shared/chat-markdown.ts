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
export const renderChatMarkdown = (text: string, songName?: (id: number) => string): string => {
  if (text === '') return ''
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
