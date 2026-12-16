import { describe, expect, test } from 'vitest'
import {
  type StoredLabForm,
  isFreeViewFormKey,
  listDirtyOverrides,
  sanitizeStoredLabForm,
} from '../src/lab/shared/form-storage'
import { emptyRawOptions } from '../src/lab/shared/normalize'

describe('sanitizeStoredLabForm', () => {
  test('keeps known limit and bool keys; drops junk', () => {
    const out = sanitizeStoredLabForm({
      fillSeconds: 20,
      freeView: true,
      freeze: 2.5,
      notAKey: 1,
      nearMatchCount: 'nope',
      hideDecor: false,
      pathEaseAffectsSpeed: false,
    })
    expect(out.fillSeconds).toBe(20)
    expect(out.freeView).toBe(true)
    expect(out.freeze).toBe(2.5)
    // 已删除的旧键（hideDecor）被丢弃。
    expect('hideDecor' in out).toBe(false)
    expect(out.pathEaseAffectsSpeed).toBe(false)
    expect('notAKey' in out).toBe(false)
    expect('nearMatchCount' in out).toBe(false)
  })

  test('accepts null for limit keys', () => {
    expect(sanitizeStoredLabForm({ freeX: null }).freeX).toBeNull()
  })

  test('returns empty object for invalid payloads', () => {
    expect(sanitizeStoredLabForm(null)).toEqual({})
    expect(sanitizeStoredLabForm([])).toEqual({})
    expect(sanitizeStoredLabForm('x')).toEqual({})
  })
})

describe('listDirtyOverrides', () => {
  /** 空白表单只含 LimitKey / 布尔键，按存储形状收窄（`RawOptions` 还带旧键）。 */
  const defaults = emptyRawOptions() as StoredLabForm
  /** 在默认值上叠一组改动，得到「当前表单」。 */
  const withPatch = (patch: StoredLabForm): StoredLabForm => ({ ...defaults, ...patch })

  test('excludes free-view keys even when dirty', () => {
    const rows = listDirtyOverrides(
      withPatch({
        freeView: true,
        freeze: 3,
        freeX: 100,
        freeY: -50,
        fillSeconds: 20,
      }),
      defaults,
    )
    expect(rows.some((row) => isFreeViewFormKey(row.id))).toBe(false)
    expect(rows.some((row) => row.id === 'fillSeconds')).toBe(true)
    const fill = rows.find((row) => row.id === 'fillSeconds')
    expect(fill?.display).toBe('20')
  })

  test('groups ease quartet into one row', () => {
    const rows = listDirtyOverrides(
      withPatch({
        fillEaseX1: 0.1,
        fillEaseY1: 0.2,
        fillEaseX2: 0.3,
        fillEaseY2: 0.4,
      }),
      defaults,
    )
    expect(rows.some((row) => row.id === 'fillEase')).toBe(true)
    expect(rows.some((row) => row.id === 'fillEaseX1')).toBe(false)
    const curve = rows.find((row) => row.id === 'fillEase')
    expect(curve?.label).toBe('已装配比例曲线')
    expect(curve?.display).toBe('0.1, 0.2, 0.3, 0.4')
  })

  test('lists dirty bool switches except freeView', () => {
    const rows = listDirtyOverrides(
      withPatch({
        showOffscreen: true,
        pathEaseAffectsSpeed: false,
      }),
      defaults,
    )
    expect(rows.some((row) => row.id === 'showOffscreen' && row.display === '开')).toBe(true)
    expect(rows.some((row) => row.id === 'pathEaseAffectsSpeed' && row.display === '关')).toBe(
      true,
    )
  })

  test('empty when only free-view differs', () => {
    const rows = listDirtyOverrides(
      withPatch({ freeView: true, freeze: 4 }),
      defaults,
    )
    expect(rows).toEqual([])
  })
})
