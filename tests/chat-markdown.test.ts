import { describe, expect, it } from 'vitest'
import { renderChatMarkdown } from '../shared/chat-markdown.ts'

describe('renderChatMarkdown', () => {
  it('renders headings, emphasis, and lists', () => {
    const html = renderChatMarkdown('# 标题\n\n**加粗** 与 *斜体*\n\n- 一\n- 二')
    expect(html).toContain('<h1>标题</h1>')
    expect(html).toContain('<strong>加粗</strong>')
    expect(html).toContain('<em>斜体</em>')
    expect(html).toContain('<li>一</li>')
  })

  it('renders GitHub-flavored tables and inline code', () => {
    const html = renderChatMarkdown('| 曲目 | 次数 |\n| --- | --- |\n| Melt | 12 |\n\n`show` 模式')
    expect(html).toContain('<table>')
    expect(html).toContain('<td>Melt</td>')
    expect(html).toContain('<code>show</code>')
  })

  it('links standalone related pages without rewriting Markdown links or code', () => {
    const html = renderChatMarkdown(
      '相关页面：\\\n/songs/121110\\\n/songs/164111\n\n- /songs/207476\n- [快晴](/songs/164111)\n\n`/songs/99`',
      (id) => id === 121110 ? 'Satisfaction' : 'A < B',
    )
    expect(html).toContain('<a href="/songs/121110">Satisfaction</a>')
    expect(html).toContain('<a href="/songs/164111">A &lt; B</a>')
    expect(html).toContain('<a href="/songs/207476">A &lt; B</a>')
    expect(html).toContain('<a href="/songs/164111">快晴</a>')
    expect(html).toContain('<code>/songs/99</code>')
  })

  it('escapes raw HTML instead of rendering it', () => {
    const html = renderChatMarkdown('<img src=x onerror=alert(1)>\n\n<script>alert(2)</script>')
    expect(html).not.toContain('<img')
    expect(html).not.toContain('<script')
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
  })

  it('drops unsafe link and image protocols', () => {
    const html = renderChatMarkdown('[x](javascript:alert(1))\n\n![y](javascript:alert(2))')
    expect(html).not.toContain('javascript:')
    expect(html).toContain('href="#"')
    expect(renderChatMarkdown('[ok](https://example.com)')).toContain('href="https://example.com"')
  })

  it('keeps code fences escaped and survives an unfinished fence', () => {
    const html = renderChatMarkdown('```js\nconst a = 1 < 2 && 3 > 2;\n```')
    expect(html).toContain('<pre><code class="language-js">')
    expect(html).toContain('1 &lt; 2 &amp;&amp; 3 &gt; 2;')
    expect(renderChatMarkdown('```js\nconst a = 1')).toContain('<pre><code')
  })

  it('turns setlist download markers into buttons, with optional labels', () => {
    const html = renderChatMarkdown('下载：[[setlist-download:7215]]\n\n[[setlist-download:7215|导出这张歌单]]')
    expect(html).toContain('<button type="button" class="chat-setlist-download-btn" data-setlist-download="7215">')
    expect(html).toContain('chat-setlist-download-btn__icon')
    expect(html).toContain('>导出这张歌单</button>')
    expect(html).not.toContain('[[setlist-download:')
  })

  it('escapes a custom marker label instead of rendering raw HTML', () => {
    const html = renderChatMarkdown('[[setlist-download:9|<img src=x>]]')
    expect(html).toContain('data-setlist-download="9"')
    expect(html).toContain('&lt;img src=x&gt;')
    expect(html).not.toContain('<img')
  })

  it('leaves malformed download markers as plain text', () => {
    expect(renderChatMarkdown('[[setlist-download:]]')).not.toContain('data-setlist-download')
    expect(renderChatMarkdown('`[[setlist-download:1]]`')).not.toContain('data-setlist-download')
  })

  it('returns an empty string for empty input', () => {
    expect(renderChatMarkdown('')).toBe('')
  })
})
