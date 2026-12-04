import { constants, watch as watchFolder } from 'node:fs'
import { lstat, open, readdir, realpath } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { deckCssPath } from '../core/lang/css/deck-css'
import { csvPath } from '../core/model/resources/table-resources'
import { MAX_CSS_BYTES } from '../io/public/deck-css-files'
import { MAX_ARCHIVE_BYTES, MAX_ASSET_BYTES, MAX_SOURCE_BYTES } from '../io/public/document-assets'
import { readKomaDoc } from '../io/public/komadoc-archive'
import { hash, parts, resourceType } from './local-files/paths'
import { documentWrites } from './local-files/writes'
import { decodeSource } from './source-bytes'

export { resourceType } from './local-files/paths'

export async function localFiles(input: string) {
  const document = resolve(input)
  const isPackage = /\.komadoc$/i.test(document)
  if ((!/\.koma$/i.test(document) && !isPackage) || (await lstat(document)).isSymbolicLink())
    throw new Error('Only regular .koma or .komadoc documents can be opened')
  const root = await realpath(dirname(document)),
    name = basename(document)
  const requireTextDocument = () => {
    if (isPackage) throw new Error('Package documents do not read or write sibling files')
  }
  let queue = Promise.resolve()
  const serial = <T>(work: () => Promise<T>) => {
    const next = queue.then(work)
    queue = next.then(
      () => {},
      () => {},
    )
    return next
  }
  async function safe(path: string, missing = false) {
    if ((await lstat(root)).isSymbolicLink() || (await realpath(root)) !== root)
      throw new Error('Document root is no longer available')
    const names = parts(path)
    let full = root
    for (const [index, name] of names.entries()) {
      full = join(full, name)
      try {
        const stat = await lstat(full)
        if (stat.isSymbolicLink() || (index < names.length - 1 && !stat.isDirectory()))
          throw new Error('Symbolic links are not available')
      } catch (error) {
        if (
          !(
            missing &&
            index === names.length - 1 &&
            (error as NodeJS.ErrnoException).code === 'ENOENT'
          )
        )
          throw error
      }
    }
    return full
  }
  async function read(path: string) {
    if (path !== name) {
      requireTextDocument()
      if (!resourceType(path)) throw new Error('File is not available')
    }
    const file = await open(await safe(path), constants.O_RDONLY | constants.O_NOFOLLOW)
    try {
      const stat = await file.stat()
      const maxSize =
        path === name ? (isPackage ? MAX_ARCHIVE_BYTES : MAX_SOURCE_BYTES) : MAX_ASSET_BYTES
      if (!stat.isFile() || stat.size > maxSize)
        throw new Error('File is unavailable or exceeds the size limit')
      const bytes = await file.readFile()
      const after = await file.stat()
      const pathStat = await lstat(await safe(path))
      if (
        stat.dev !== pathStat.dev ||
        stat.ino !== pathStat.ino ||
        stat.size !== after.size ||
        stat.mtimeMs !== after.mtimeMs ||
        stat.ctimeMs !== after.ctimeMs
      )
        throw new Error('File changed while reading')
      if (path === name) {
        if (isPackage) await readKomaDoc(bytes)
        else decodeSource(bytes)
      }
      return {
        bytes,
        lastModified: stat.mtimeMs,
        version: hash(bytes),
        revision: `${stat.mtimeMs}:${stat.size}:${hash(bytes)}`,
      }
    } finally {
      await file.close()
    }
  }
  await read(name)
  return {
    name,
    isPackage,
    read,
    /**
     * Calls `changed` when the document may have changed on disk (IO-001, NAT-002). The folder is
     * watched, not the file, so an editor that saves by replacing the file is seen too.
     */
    watch(changed: () => void): () => void {
      const watcher = watchFolder(root, { persistent: false }, (_event, file) => {
        if (file === null || String(file) === name) changed()
      })
      watcher.on('error', () => {})
      return () => watcher.close()
    },
    /** Metadata first, then a stable image snapshot when it changed; never writes resources. */
    async readImage(path: string, previous: string) {
      requireTextDocument()
      const type = resourceType(path)
      if (!(type?.startsWith('image/') || type === 'application/pdf'))
        throw Error('Only image resources can be refreshed')
      const file = await open(await safe(path), constants.O_RDONLY | constants.O_NOFOLLOW)
      try {
        const stat = await file.stat()
        if (!stat.isFile() || stat.size > MAX_ASSET_BYTES)
          throw Error('Image is unavailable or exceeds the size limit')
        const stamp = `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`
        if (stamp === previous) return { stamp }
        const bytes = await file.readFile()
        const after = await file.stat()
        const named = await lstat(await safe(path))
        if (
          bytes.length !== stat.size ||
          after.size !== stat.size ||
          after.mtimeMs !== stat.mtimeMs ||
          after.ctimeMs !== stat.ctimeMs ||
          named.dev !== stat.dev ||
          named.ino !== stat.ino
        )
          throw Error('Image changed while reading')
        return { stamp, bytes, version: hash(bytes) }
      } finally {
        await file.close()
      }
    },
    /** Internal, bounded CSV read; callers must derive paths from the selected document. */
    async readTable(path: string) {
      requireTextDocument()
      if (csvPath(path) !== path) throw Error('CSV resource is not available')
      const file = await open(await safe(path), constants.O_RDONLY | constants.O_NOFOLLOW)
      try {
        const stat = await file.stat()
        if (!stat.isFile() || stat.size > MAX_ASSET_BYTES)
          throw Error('CSV is unavailable or exceeds the size limit')
        const bytes = await file.readFile()
        const after = await file.stat()
        const named = await lstat(await safe(path))
        if (
          bytes.length !== stat.size ||
          after.size !== stat.size ||
          after.mtimeMs !== stat.mtimeMs ||
          after.ctimeMs !== stat.ctimeMs ||
          named.dev !== stat.dev ||
          named.ino !== stat.ino
        )
          throw Error('CSV changed while reading')
        return { bytes, version: hash(bytes) }
      } finally {
        await file.close()
      }
    },
    /**
     * A style sheet the deck's `css:` names (LANG-002), admitted as a picture is: inside the
     * deck's folder, no link followed, at most MAX_CSS_BYTES.
     */
    async readStyle(path: string) {
      requireTextDocument()
      if (deckCssPath(path) !== path) throw Error('Style sheet is not available')
      const file = await open(await safe(path), constants.O_RDONLY | constants.O_NOFOLLOW)
      try {
        const stat = await file.stat()
        if (!stat.isFile() || stat.size > MAX_CSS_BYTES)
          throw Error('Style sheet is unavailable or exceeds the size limit')
        const bytes = await file.readFile()
        const after = await file.stat()
        const named = await lstat(await safe(path))
        if (
          bytes.length !== stat.size ||
          after.size !== stat.size ||
          after.mtimeMs !== stat.mtimeMs ||
          named.dev !== stat.dev ||
          named.ino !== stat.ino
        )
          throw Error('Style sheet changed while reading')
        return { bytes, version: hash(bytes) }
      } finally {
        await file.close()
      }
    },
    /** Internal theme loading only; never exposed by the ordinary resource endpoint. */
    async readTheme(path: string) {
      requireTextDocument()
      if (!/\.koma$/i.test(path) || path === name) throw new Error('Theme is not available')
      const file = await open(await safe(path), constants.O_RDONLY | constants.O_NOFOLLOW)
      try {
        const stat = await file.stat()
        if (!stat.isFile() || stat.size > MAX_SOURCE_BYTES)
          throw new Error('Theme is unavailable or exceeds the size limit')
        const bytes = await file.readFile()
        new TextDecoder('utf-8', { fatal: true }).decode(bytes)
        return { bytes, version: hash(bytes) }
      } finally {
        await file.close()
      }
    },
    /**
     * The size of a file a deck names (CLI-009), read from its metadata alone; nothing when it is
     * not a regular file inside the folder (missing, a folder, a link, a path the session never
     * admits). Throws when it is there but cannot be looked at.
     */
    async inspect(path: string): Promise<number | undefined> {
      requireTextDocument()
      let full: string
      try {
        full = await safe(path)
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code
        if (code === 'ENOENT' || code === 'ENOTDIR' || code === undefined) return undefined
        throw error
      }
      const stat = await lstat(full)
      return stat.isFile() ? stat.size : undefined
    },
    /** What a file is now, from its metadata alone; `''` when it is not a file there (CLI-009). */
    async stamp(path: string): Promise<string> {
      requireTextDocument()
      try {
        const stat = await lstat(await safe(path))
        return stat.isFile()
          ? `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`
          : ''
      } catch {
        return ''
      }
    },
    async list() {
      requireTextDocument()
      await safe(name)
      const found: string[] = []
      async function walk(path: string, depth: number) {
        if (depth > 4 || found.length >= 500) return
        for (const entry of await readdir(path ? await safe(path) : root, {
          withFileTypes: true,
        })) {
          if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.isSymbolicLink())
            continue
          const relative = path ? `${path}/${entry.name}` : entry.name
          if (entry.isDirectory()) await walk(relative, depth + 1)
          else if (entry.isFile() && resourceType(relative) && found.length < 500)
            found.push(relative)
        }
      }
      await walk('', 0)
      return found.sort()
    },
    ...documentWrites({ root, name, isPackage, requireTextDocument, serial, safe, read }),
  }
}
