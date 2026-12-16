/**
 * IndexedDB persistence for pan-free stream flight mips.
 *
 * Keys are build-time content fingerprints from `virtual:assembly-cache-key` (not browser-hashed
 * file paths). Values are compressed image blobs per (frame, mip).
 */

const DB_NAME = 'poster-wall-stream-prebake'
const DB_VERSION = 1
const STORE = 'mips'
/** Soft cap on total stored blob bytes across all content keys. */
const MAX_STORE_BYTES = 256 * 1024 * 1024

/** One stored mip record. */
type MipRecord = {
  id: string
  contentKey: string
  frameIndex: number
  mipIndex: number
  blob: Blob
  bytes: number
  updatedAt: number
}

/** Opened DB promise (shared). */
let dbPromise: Promise<IDBDatabase> | null = null

/**
 * Builds the primary key for a mip under a content fingerprint.
 *
 * @param contentKey Build fingerprint
 * @param frameIndex Frame
 * @param mipIndex Mip
 */
const recordId = (contentKey: string, frameIndex: number, mipIndex: number): string =>
  `${contentKey}:${frameIndex}:${mipIndex}`

/**
 * Opens (or reuses) the stream-prebake database.
 */
const openDb = (): Promise<IDBDatabase> => {
  if (dbPromise !== null) return dbPromise
  if (typeof indexedDB === 'undefined') {
    dbPromise = Promise.reject(new Error('indexedDB unavailable'))
    return dbPromise
  }
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onerror = () => reject(request.error ?? new Error('idb open failed'))
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'id' })
        store.createIndex('contentKey', 'contentKey', { unique: false })
        store.createIndex('updatedAt', 'updatedAt', { unique: false })
      }
    }
    request.onsuccess = () => resolve(request.result)
  })
  return dbPromise
}

/**
 * Reads one mip blob, or null when missing.
 *
 * @param contentKey Build fingerprint
 * @param frameIndex Frame
 * @param mipIndex Mip
 */
export const getStreamPrebakeMip = async (
  contentKey: string,
  frameIndex: number,
  mipIndex: number,
): Promise<Blob | null> => {
  try {
    const db = await openDb()
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly')
      const request = tx.objectStore(STORE).get(recordId(contentKey, frameIndex, mipIndex))
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const row = request.result as MipRecord | undefined
        resolve(row?.blob ?? null)
      }
    })
  } catch {
    return null
  }
}

/**
 * Lists stored mip coordinates for a content key (for hydrate planning).
 *
 * @param contentKey Build fingerprint
 */
export const listStreamPrebakeMips = async (
  contentKey: string,
): Promise<Array<{ frameIndex: number; mipIndex: number }>> => {
  try {
    const db = await openDb()
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly')
      const index = tx.objectStore(STORE).index('contentKey')
      const request = index.getAll(contentKey)
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const rows = (request.result as MipRecord[]).map((row) => ({
          frameIndex: row.frameIndex,
          mipIndex: row.mipIndex,
        }))
        resolve(rows)
      }
    })
  } catch {
    return []
  }
}

/**
 * Evicts oldest records until total bytes ≤ budget.
 *
 * @param db Database
 */
const evictUntilUnderBudget = async (db: IDBDatabase): Promise<void> => {
  const rows = await new Promise<MipRecord[]>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly')
    const request = tx.objectStore(STORE).getAll()
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result as MipRecord[])
  })
  let total = rows.reduce((sum, row) => sum + row.bytes, 0)
  if (total <= MAX_STORE_BYTES) return
  const ordered = [...rows].sort((a, b) => a.updatedAt - b.updatedAt)
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    const store = tx.objectStore(STORE)
    tx.onerror = () => reject(tx.error)
    tx.oncomplete = () => resolve()
    for (const row of ordered) {
      if (total <= MAX_STORE_BYTES) break
      store.delete(row.id)
      total -= row.bytes
    }
  })
}

/**
 * Writes one mip blob and enforces the store byte budget.
 *
 * @param contentKey Build fingerprint
 * @param frameIndex Frame
 * @param mipIndex Mip
 * @param blob Encoded image
 */
export const putStreamPrebakeMip = async (
  contentKey: string,
  frameIndex: number,
  mipIndex: number,
  blob: Blob,
): Promise<void> => {
  try {
    const db = await openDb()
    const record: MipRecord = {
      id: recordId(contentKey, frameIndex, mipIndex),
      contentKey,
      frameIndex,
      mipIndex,
      blob,
      bytes: blob.size,
      updatedAt: Date.now(),
    }
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.onerror = () => reject(tx.error)
      tx.oncomplete = () => resolve()
      tx.objectStore(STORE).put(record)
    })
    await evictUntilUnderBudget(db)
  } catch {
    // Persistence is best-effort; bake still lives in RAM.
  }
}

/**
 * Encodes an offscreen surface to a WebP (or PNG) blob for IDB.
 *
 * @param surface Ready surface
 */
export const encodeSurfaceBlob = async (surface: {
  width: number
  height: number
}): Promise<Blob | null> => {
  if (typeof HTMLCanvasElement !== 'undefined' && surface instanceof HTMLCanvasElement) {
    const webp = await new Promise<Blob | null>((resolve) => {
      surface.toBlob((blob) => resolve(blob), 'image/webp', 0.82)
    })
    if (webp !== null) return webp
    return await new Promise<Blob | null>((resolve) => {
      surface.toBlob((blob) => resolve(blob), 'image/png')
    })
  }
  return null
}
