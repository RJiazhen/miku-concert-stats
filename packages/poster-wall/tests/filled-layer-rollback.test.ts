import { describe, expect, test } from 'vitest'

/**
 * 分档 filled 底图仅正向播放启用；回 scrub 整帧走逐格，不维护 stamp 回滚。
 * 本文件保留「门闩语义」说明性断言，避免误以为仍有局部擦除路径。
 */
describe('filled tier cache gate', () => {
  test('forward play required; scrub and free view use legacy per-cell', () => {
    const useTier = (forwardPlay: boolean, freeView: boolean): boolean =>
      forwardPlay && !freeView
    expect(useTier(true, false)).toBe(true)
    expect(useTier(false, false)).toBe(false)
    expect(useTier(true, true)).toBe(false)
  })
})
