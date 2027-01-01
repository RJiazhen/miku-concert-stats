import { describe, expect, it } from 'vitest'
import { countVisibleLinks, inlineNavWidth } from '../shared/header-navigation.ts'

describe('header navigation', () => {
  it('keeps the same threshold after the compact toolbar releases space', () => {
    for (const width of [198.25, 198.5, 198.75]) {
      expect(inlineNavWidth(width + 170, 260, 90)).toBe(inlineNavWidth(width, 260, 0))
    }
  })

  it('switches directly between compact and two links plus More at the exact measured width', () => {
    const widths = [60.5, 80, 40, 90]
    expect(countVisibleLinks(198.49, widths, 4, 50)).toBe(0)
    expect(countVisibleLinks(198.5, widths, 4, 50)).toBe(2)
    expect(countVisibleLinks(198.5, widths, 4, 51)).toBe(0)
    expect(countVisibleLinks(242.5, widths, 4, 50)).toBe(3)
  })

  it('drops More as soon as all links fit, even when the final link is narrower than More', () => {
    const widths = [70, 80, 60, 20]
    expect(countVisibleLinks(241, widths, 4, 50)).toBe(2)
    expect(countVisibleLinks(242, widths, 4, 50)).toBe(4)
  })
})
