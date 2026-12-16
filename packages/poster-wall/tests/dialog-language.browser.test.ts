import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { commands } from 'vitest/browser'
import {
  dialog,
  mountApp,
  openWithKeyboard,
  pause,
  settle,
  unmountApp,
  waitForDialogSettled,
  waitForWall,
} from './harness/app'

/** Box of one element, in viewport pixels, rounded so equality checks stay stable. */
type Box = { width: number; height: number; top: number; left: number }

type Card = {
  dialog: { width: number; height: number; scrollHeight: number; scrollWidth: number; top: number; bottom: number }
  poster: Box
  copy: Box
  actions: Box
}

/** Reads one element's box from the live page. */
const boxOf = (selector: string): Box => {
  const rect = document.querySelector<HTMLElement>(selector)!.getBoundingClientRect()
  return {
    width: +rect.width.toFixed(2),
    height: +rect.height.toFixed(2),
    top: +rect.top.toFixed(2),
    left: +rect.left.toFixed(2),
  }
}

/** Measures everything that would move if opening the menu changed the card's layout. */
const measureCard = (): Card => {
  const card = document.querySelector<HTMLElement>('.dialog')!
  const rect = card.getBoundingClientRect()
  return {
    dialog: {
      width: +rect.width.toFixed(2),
      height: +rect.height.toFixed(2),
      top: +rect.top.toFixed(2),
      bottom: +rect.bottom.toFixed(2),
      scrollHeight: card.scrollHeight,
      scrollWidth: card.scrollWidth,
    },
    poster: boxOf('.dialog-poster-wrap'),
    copy: boxOf('.dialog-copy'),
    actions: boxOf('.dialog-copy-actions'),
  }
}

/**
 * Opens one poster and forces the card into its landscape shape.
 *
 * Which poster it is does not matter: the layout rules key off `--poster-aspect` alone, and
 * hunting the wall for a real landscape poster costs ~20 s per run. Rendering keeps using the
 * real image, so the card is laid out exactly as a landscape one would be.
 */
const openLandscapeCard = async (): Promise<void> => {
  await openWithKeyboard()
  await waitForDialogSettled()
  document.querySelector<HTMLElement>('.dialog')!.style.setProperty('--poster-aspect', '1.7778')
  await settle(150)
}

/** The dialog's language trigger button. */
const languageTrigger = (): HTMLButtonElement => {
  const button = document.querySelector<HTMLButtonElement>('.language-trigger')
  if (button === null) throw new Error('the language trigger is missing')
  return button
}

describe('dialog layout and language menu', () => {
  beforeEach(async () => {
    await commands.clearStorage()
    await mountApp()
    await waitForWall()
    await pause()
  })

  afterEach(() => {
    unmountApp()
  })

  test('opens the language menu without moving the card', async () => {
    await openLandscapeCard()
    const closed = measureCard()
    // The forced ratio must actually reach the layout, or the test would prove nothing.
    expect(closed.poster.width).toBeGreaterThan(closed.copy.width)

    languageTrigger().click()
    await vi.waitFor(() => {
      if (document.querySelector('.language-menu') === null) throw new Error('the menu did not open')
    }, { timeout: 5000, interval: 50 })
    await settle(250)
    const opened = measureCard()

    // The menu is portaled to <body> and floating-positioned, so it must not add scrollable
    // overflow to the card — that used to add a scrollbar and shift a landscape dialog.
    expect(opened).toEqual(closed)
    // `scrollHeight`/`scrollWidth` are integers, so compare them against rounded sizes: the card
    // must have no scrollable overflow in either axis.
    expect(opened.dialog.scrollHeight).toBe(Math.round(opened.dialog.height))
    expect(opened.dialog.scrollWidth).toBe(Math.round(opened.dialog.width))

    // Structurally, the list must live outside the dialog's scroll container. This is the actual
    // guard: a menu rendered inside `.dialog` would contribute scrollable overflow again.
    expect(document.querySelector('.language-menu')!.closest('.dialog')).toBeNull()

    // The list still anchors to its trigger instead of the page corner.
    const anchor = languageTrigger().getBoundingClientRect()
    const menu = document.querySelector('.language-menu')!.getBoundingClientRect()
    const gapBelow = Math.abs(menu.top - (anchor.top + anchor.height))
    const gapAbove = Math.abs(anchor.top - (menu.top + menu.height))
    expect(Math.min(gapBelow, gapAbove)).toBeLessThan(16)
    expect(menu.left + menu.width).toBeGreaterThan(anchor.left)
  })

  test('keeps the secondary actions at the bottom of the text column', async () => {
    await openLandscapeCard()
    const view = measureCard()

    // The action row closes the text column: same width and edges, pinned to its bottom…
    expect(Math.abs(view.actions.width - view.copy.width)).toBeLessThan(1)
    expect(Math.abs(view.actions.left - view.copy.left)).toBeLessThan(1)
    const actionsBottom = view.actions.top + view.actions.height
    const copyBottom = view.copy.top + view.copy.height
    expect(actionsBottom).toBeLessThanOrEqual(copyBottom + 0.5)
    expect(copyBottom - actionsBottom).toBeLessThan(10)
    // …and it is not the card's footer: the card's padding still sits below it.
    expect(view.dialog.bottom - actionsBottom).toBeGreaterThan(8)
  })

  test('switches the language from the dialog menu', async () => {
    await openLandscapeCard()
    const facts = document.querySelectorAll('.dialog-facts dt')
    const dateLabel = facts[0]?.textContent

    languageTrigger().click()
    await vi.waitFor(() => {
      if (document.querySelector('.language-menu') === null) throw new Error('the menu did not open')
    }, { timeout: 5000, interval: 50 })
    const japanese = [...document.querySelectorAll<HTMLElement>('.language-item')]
      .find((item) => item.textContent?.includes('日本語'))
    if (japanese === undefined) throw new Error('the Japanese entry is missing')
    japanese.click()

    // Assert on the message catalog rather than the tour name: some tours keep the same Latin
    // name in both languages, so a title comparison would be flaky.
    await vi.waitFor(() => expect(document.documentElement.lang).toBe('ja'), { timeout: 5000, interval: 50 })
    expect(dateLabel).not.toBe('日付')
    expect(document.querySelectorAll('.dialog-facts dt')[0]?.textContent).toBe('日付')
    // Choosing a language dismisses the list…
    await vi.waitFor(() => {
      if (document.querySelector('.language-menu') !== null) throw new Error('the menu stayed open')
    }, { timeout: 5000, interval: 50 })
    // …and the card stayed put through the switch.
    const after = measureCard()
    expect(after.dialog.scrollHeight).toBe(Math.round(after.dialog.height))
    // The dialog is still the open one; the wall behind it was not disturbed.
    expect(dialog()).not.toBeNull()
  })
})
