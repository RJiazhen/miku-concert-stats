/** Reconstruct the space beside the full toolbar when the hamburger has freed extra room. */
export const inlineNavWidth = (nav: number, fullTools: number, compactTools: number): number => {
  return compactTools > 0 ? nav + compactTools - fullTools : nav
}

/** Return the longest fitting prefix, or zero for the compact menu below two links. */
export const countVisibleLinks = (available: number, widths: number[], gap: number, more: number): number => {
  const total = widths.reduce((sum, width) => sum + width, 0) + gap * (widths.length - 1)
  if (total <= available) return widths.length

  let used = more
  for (const [index, width] of widths.entries()) {
    used += width + gap
    if (used > available) return index < 2 ? 0 : index
  }
  return widths.length
}
