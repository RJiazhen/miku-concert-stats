/**
 * Small file helpers for the poster-wall build cache.
 *
 * Cached artifacts live under `node_modules/.cache/nuxt/poster-wall/` and are addressed by a
 * fingerprint of their inputs. Text entries carry their key on a leading comment line, JSON entries
 * are written as `{ key, value }`, and binary entries keep a sidecar `.json` metadata file. Every
 * write goes through a temporary file and rename so an interrupted build cannot leave a truncated
 * cache entry behind.
 */
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, readdir, rename, stat, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'

/** Recursively lists regular files under `directory`, sorted for deterministic fingerprints. */
export const listFilesDeep = async (directory: string): Promise<string[]> => {
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => [])
  const files: string[] = []
  for (const entry of entries) {
    const absolute = path.join(directory, entry.name)
    if (entry.isDirectory()) files.push(...await listFilesDeep(absolute))
    else if (entry.isFile()) files.push(absolute)
  }
  return files.sort()
}

/** Atomically replaces `file` with `content`, creating parent directories on demand. */
const writeAtomic = async (file: string, content: string | Uint8Array): Promise<void> => {
  await mkdir(path.dirname(file), { recursive: true })
  const temporary = `${file}.${randomUUID()}.tmp`
  await writeFile(temporary, content)
  await rename(temporary, file)
}

/** Writes a JSON cache entry tagged with its key. */
export const writeCacheJson = (file: string, key: string, value: unknown): Promise<void> =>
  writeAtomic(file, JSON.stringify({ key, value }))

/** Reads a keyed JSON cache entry, returning null on a missing file, bad JSON or key mismatch. */
export const readCacheJson = async <T>(file: string, key: string): Promise<T | null> => {
  const raw = await readFile(file, 'utf8').catch(() => null)
  if (raw === null) return null
  try {
    const parsed = JSON.parse(raw) as { key?: unknown; value?: T }
    return parsed.key === key ? parsed.value ?? null : null
  } catch {
    return null
  }
}

/** Writes a text cache entry with its key on the first line. */
export const writeCacheText = (file: string, key: string, text: string): Promise<void> =>
  writeAtomic(file, `// ${key}\n${text}`)

/** Reads a text cache entry whose first line names the expected key. */
export const readCacheText = async (file: string, key: string): Promise<string | null> => {
  const raw = await readFile(file, 'utf8').catch(() => null)
  if (raw === null) return null
  return raw.startsWith(`// ${key}\n`) ? raw.slice(key.length + 4) : null
}

/** Writes a binary cache entry and the metadata needed to describe it without reading it back. */
export const writeBinaryCache = async (
  file: string,
  key: string,
  content: Uint8Array,
  meta: { bytes: number },
): Promise<void> => {
  await writeAtomic(file, content)
  await writeCacheJson(`${file}.json`, key, meta)
}

/** Reads a binary cache entry's metadata when the entry and its content file both exist. */
export const readBinaryCacheMeta = async <T>(
  file: string,
  key: string,
): Promise<T | null> => {
  const meta = await readCacheJson<T>(`${file}.json`, key)
  if (meta === null) return null
  const info = await stat(file).catch(() => null)
  return info !== null && info.size > 0 ? meta : null
}

/** Deletes every file in `directory` whose name is not in `keep`. */
export const pruneCacheDirectory = async (
  directory: string,
  keep: ReadonlySet<string>,
): Promise<void> => {
  const entries = await readdir(directory).catch(() => [] as string[])
  await Promise.all(entries
    .filter((entry) => !keep.has(entry))
    .map((entry) => unlink(path.join(directory, entry)).catch(() => {})))
}
