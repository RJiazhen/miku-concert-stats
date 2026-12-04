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
  // Neutralizes `javascript:` style targets before they reach the HTML output.
  walkTokens: (token: Token) => {
    if (token.type !== 'link' && token.type !== 'image') return
    if (!isSafeHref(token.href)) token.href = '#'
  },
})

/** Renders one assistant answer from Markdown to sanitized HTML. */
export const renderChatMarkdown = (text: string): string => {
  if (text === '') return ''
  return renderer.parse(text, { async: false })
}
