import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, mkdir, open, readdir, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { readCsvTable } from '../../core/lang/semantics/charts/csv'
import { csvPath } from '../../core/model/resources/table-resources'
import { themeCopyName } from '../../core/model/themes/theme-copy-name'
import { numberedResourceName, resourceName } from '../../io/public/assets'
import {
  MAX_ARCHIVE_BYTES,
  MAX_ASSET_BYTES,
  MAX_DOCUMENT_BYTES,
  MAX_SOURCE_BYTES,
} from '../../io/public/document-assets'
import type { DocumentByteFile } from '../../io/public/document-files'
import { readKomaDoc } from '../../io/public/komadoc-archive'
import { parts, resourceType } from './paths'

export function documentWrites({
  root,
  name,
  isPackage,
  requireTextDocument,
  serial,
  safe,
  read,
}: {
  root: string
  name: string
  isPackage: boolean
  requireTextDocument: () => void
  serial: <T>(work: () => Promise<T>) => Promise<T>
  safe: (path: string, missing?: boolean) => Promise<string>
  read: (path: string) => Promise<{ bytes: Buffer; revision: string }>
}) {
  return {
    /** Explicit snapshot preparation only; not exposed by the local resource HTTP API. */
    createThemeSnapshot(files: readonly DocumentByteFile[]) {
      return serial(async () => {
        requireTextDocument()
        const directory = /^(themes\/koma-snapshot-[a-f0-9]{64})\//.exec(files[0]?.path ?? '')?.[1]
        if (!directory || !files.length || files.length > 500)
          throw Error('Invalid theme snapshot destination')
        let size = 0
        const expected = new Set<string>()
        for (const file of files) {
          parts(file.path)
          size += file.bytes.length
          if (
            !file.path.startsWith(`${directory}/`) ||
            expected.has(file.path) ||
            (!resourceType(file.path) && !file.path.endsWith('/theme.koma')) ||
            file.bytes.length >
              (file.path.endsWith('/theme.koma') ? MAX_SOURCE_BYTES : MAX_ASSET_BYTES)
          )
            throw Error('Invalid theme snapshot file')
          expected.add(file.path)
        }
        if (size > MAX_DOCUMENT_BYTES) throw Error('Theme snapshot exceeds the size limit')
        await mkdir(await safe('themes', true)).catch((error) => {
          if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
        })
        let existing = false
        await mkdir(await safe(directory, true)).catch((error) => {
          if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
          existing = true
        })
        if (existing) {
          const inspect = async (path: string) => {
            for (const entry of await readdir(await safe(path), { withFileTypes: true })) {
              const next = `${path}/${entry.name}`
              if (entry.isSymbolicLink())
                throw Error('Snapshot destination contains a symbolic link')
              if (entry.isDirectory() && [...expected].some((file) => file.startsWith(`${next}/`)))
                await inspect(next)
              else if (!entry.isFile() || !expected.has(next))
                throw Error('Snapshot destination contains unexpected files')
            }
          }
          await inspect(directory)
        }
        const result: DocumentByteFile[] = []
        for (const file of files) {
          if (!existing) {
            const directories = file.path.split('/').slice(0, -1)
            for (let at = 3; at <= directories.length; at++) {
              await mkdir(await safe(directories.slice(0, at).join('/'), true)).catch((error) => {
                if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
              })
            }
            const opened = await open(
              await safe(file.path, true),
              constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW,
              0o600,
            )
            try {
              await opened.writeFile(file.bytes)
              await opened.sync()
            } finally {
              await opened.close()
            }
          }
          const opened = await open(
            await safe(file.path),
            constants.O_RDONLY | constants.O_NOFOLLOW,
          )
          try {
            const stat = await opened.stat()
            if (!stat.isFile() || stat.size !== file.bytes.length)
              throw Error('Snapshot readback does not match')
            const bytes = await opened.readFile()
            if (!bytes.equals(file.bytes))
              throw Error('Snapshot destination conflicts with the approved bytes')
            result.push({ path: file.path, bytes })
          } finally {
            await opened.close()
          }
        }
        return result
      })
    },
    /**
     * Edit Theme's copy (FP-019): a new `themes/<name>/` folder holding `theme.koma` and the
     * resources it uses, never an existing folder (`<name>-2`, `<name>-3`, …). Only `themes/`
     * (when missing), the new folder and folders inside it are made; every file is created
     * exclusively, `theme.koma` last, then read back. Nothing outside the new folder is written.
     */
    createThemeCopy(label: string, files: readonly DocumentByteFile[]) {
      return serial(async () => {
        requireTextDocument()
        if (!files.length || files.length > 500) throw Error('Invalid theme copy')
        let size = 0
        const seen = new Set<string>()
        for (const file of files) {
          parts(file.path)
          const key = file.path.normalize('NFC').toLowerCase()
          size += file.bytes.length
          if (
            seen.has(key) ||
            (file.path !== 'theme.koma' && !resourceType(file.path)) ||
            file.bytes.length > (file.path === 'theme.koma' ? MAX_SOURCE_BYTES : MAX_ASSET_BYTES)
          )
            throw Error('Invalid theme copy file')
          seen.add(key)
        }
        const source = files.find((file) => file.path === 'theme.koma')
        if (!source) throw Error('The theme copy has no theme.koma')
        if (size > MAX_DOCUMENT_BYTES) throw Error('Theme copy exceeds the size limit')
        new TextDecoder('utf-8', { fatal: true }).decode(source.bytes)
        const ignoreExisting = (error: unknown) => {
          if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
        }
        await mkdir(await safe('themes', true)).catch(ignoreExisting)
        const base = themeCopyName(label)
        let folder: string | undefined
        for (let attempt = 1; attempt <= 50 && !folder; attempt++) {
          const candidate = `themes/${attempt === 1 ? base : `${base}-${attempt}`}`
          try {
            // Made exclusively: an existing folder, even one made meanwhile, is never written into.
            await mkdir(await safe(candidate, true))
            folder = candidate
          } catch (error) {
            ignoreExisting(error)
          }
        }
        if (!folder) throw Error('Could not create a new theme folder')
        for (const file of [...files.filter((item) => item !== source), source]) {
          const names = file.path.split('/')
          for (let at = 1; at < names.length; at++)
            await mkdir(await safe(`${folder}/${names.slice(0, at).join('/')}`, true)).catch(
              ignoreExisting,
            )
          const created = await open(
            await safe(`${folder}/${file.path}`, true),
            constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW,
            0o600,
          )
          try {
            await created.writeFile(file.bytes)
            await created.sync()
          } finally {
            await created.close()
          }
        }
        // A theme document alone is not a complete copy: every file is read back after the last.
        for (const file of files) {
          const opened = await open(
            await safe(`${folder}/${file.path}`),
            constants.O_RDONLY | constants.O_NOFOLLOW,
          )
          try {
            if (!(await opened.readFile()).equals(file.bytes))
              throw Error('Saved theme bytes did not match')
          } finally {
            await opened.close()
          }
        }
        return { folder, reference: `./${folder}/theme.koma` }
      })
    },
    writeDocument(bytes: Buffer, version: string) {
      return serial(async () => {
        if (bytes.length > (isPackage ? MAX_ARCHIVE_BYTES : MAX_SOURCE_BYTES))
          throw new Error(
            isPackage ? 'Package exceeds the size limit' : 'Source exceeds the size limit',
          )
        if (isPackage) await readKomaDoc(bytes)
        else new TextDecoder('utf-8', { fatal: true }).decode(bytes)
        const current = await read(name)
        if (current.revision !== version)
          throw new Error('Document changed on disk; read the external changes before saving')
        const target = await safe(name)
        const temporary = join(root, `.koma-${randomUUID()}.tmp`)
        try {
          const file = await open(temporary, 'wx', (await lstat(target)).mode)
          try {
            await file.writeFile(bytes)
            await file.sync()
          } finally {
            await file.close()
          }
          if ((await read(name)).revision !== version)
            throw new Error('Document changed on disk before saving')
          await rename(temporary, await safe(name))
          const committed = await read(name)
          if (!committed.bytes.equals(bytes)) throw new Error('Document changed after saving')
          return committed.revision
        } finally {
          await rm(temporary, { force: true })
        }
      })
    },
    /** Only explicitly selected tabular bytes; creation never replaces an existing path. */
    createTableAsset(inputName: string, bytes: Buffer) {
      return serial(async () => {
        requireTextDocument()
        const name = resourceName(inputName)
        if (csvPath(`assets/${name}`) !== `assets/${name}` || bytes.length > MAX_ASSET_BYTES)
          throw Error('Invalid table resource')
        const parsed = readCsvTable(bytes, /\.tsv$/i.test(name) ? '\t' : ',')
        if (parsed.error) throw Error(parsed.error)
        await mkdir(await safe('assets', true), { recursive: false }).catch((error) => {
          if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
        })
        const folder = await safe('assets')
        const key = (value: string) => value.normalize('NFC').toLowerCase()
        const known = new Map<string, string>()
        for (const existing of await readdir(folder)) {
          const normalized = key(existing)
          if (known.has(normalized) && known.get(normalized) !== existing)
            throw Error('Existing resource names collide across filesystems')
          known.set(normalized, existing)
        }
        for (let n = 1; n <= 10000; n++) {
          const candidate = n === 1 ? name : numberedResourceName(name, n)
          const prior = known.get(key(candidate))
          if (prior) {
            try {
              const path = `assets/${prior}`
              if (csvPath(path) !== path) continue
              const handle = await open(await safe(path), constants.O_RDONLY | constants.O_NOFOLLOW)
              try {
                const stat = await handle.stat()
                if (
                  stat.isFile() &&
                  stat.size === bytes.length &&
                  (await handle.readFile()).equals(bytes)
                )
                  return path
              } finally {
                await handle.close()
              }
            } catch {
              /* Do not follow or replace an inaccessible existing entry. */
            }
            continue
          }
          const path = `assets/${candidate}`
          try {
            const handle = await open(
              await safe(path, true),
              constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW,
              0o600,
            )
            try {
              await handle.writeFile(bytes)
              await handle.sync()
            } finally {
              await handle.close()
            }
            return path
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
          }
        }
        throw Error('Too many table resource names')
      })
    },
    createAsset(path: string, bytes: Buffer) {
      return serial(async () => {
        requireTextDocument()
        const names = parts(path)
        const type = resourceType(path)
        // New pictures go into `assets/`, made when missing, or into a folder the deck already
        // keeps its pictures in (AST-001), which must exist: no other folder is made.
        if (names.length < 2 || !(type?.startsWith('image/') || type === 'application/pdf'))
          throw new Error('Only new image or PDF assets in a picture folder can be written')
        if (names.length === 2 && names[0] === 'assets')
          await mkdir(await safe('assets', true), { recursive: false }).catch((error) => {
            if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
          })
        const target = await safe(path, true)
        const file = await open(
          target,
          constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW,
          0o600,
        )
        try {
          await file.writeFile(bytes)
          await file.sync()
        } catch (error) {
          await rm(target, { force: true })
          throw error
        } finally {
          await file.close()
        }
      })
    },
  }
}
