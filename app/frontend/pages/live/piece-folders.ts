// Folders of `.ambient` session files browsed under the Pieces tab.
// Mirrors `local-folders.ts`: in the desktop app the shell keeps and watches
// each folder (`desktop/session-folders.mjs`); in a browser with
// `showDirectoryPicker` the handle is persisted in IndexedDB
// (`piece-folder-store.ts`); otherwise files are listed until the page closes.

import { inTreeOrder } from './local-folders'
import { SESSION_FILE_EXTENSION, sessionNameOfFile } from './session-file'
import type { ReadFile } from './session-files'

const SESSION_SUFFIX = `.${SESSION_FILE_EXTENSION}`

/** True for a name the system hides: leading dot in the last path segment. */
function isHiddenName(name: string): boolean {
  return name.slice(name.lastIndexOf('/') + 1).startsWith('.')
}

/** True for a non-hidden `.ambient` session file name. */
export function isSessionFileName(name: string): boolean {
  if (isHiddenName(name)) return false
  return name.toLowerCase().endsWith(SESSION_SUFFIX)
}

/** One `.ambient` file discovered inside a piece folder. */
export interface PieceFileItem {
  key: string
  /** Path beneath the folder (e.g. `Act 1/01_Intro.ambient`). */
  name: string
  /** Display name without `.ambient` or parent path (e.g. `01_Intro`). */
  displayName: string
  /** Folder name this piece came from, when listed under one. */
  folder?: string
  /** Full path on disk (desktop app only); null in a browser. */
  path: string | null
  size: number
  modified: number
  /** Reads the file's bytes on demand. Throws a user-facing Error on failure. */
  read: () => Promise<ReadFile>
}

/** A folder the person added under Pieces. */
export interface AddedPieceFolder {
  id: string
  name: string
  /** Where it is on disk (desktop app only); null in a browser. */
  path: string | null
  files: readonly PieceFileItem[]
  error: string | null
  more: number
  asks: boolean
  reading: boolean
  again: boolean
}

export type PieceFoldersWay = 'app' | 'directory-picker' | 'file-input'

/** One file entry as reported by `desktop/session-folders.mjs`. */
export interface ShellPieceFile {
  key: string
  name: string
  size: number
  modified: number
}

export interface ShellPieceFolder {
  id: string
  name: string
  path: string
  files: readonly ShellPieceFile[]
  error: string | null
  more: number
  reading?: boolean
}

export interface ShellPieceFolders {
  folders: readonly ShellPieceFolder[]
  added?: string
  error?: string
}

type ShellReadResult =
  | { path: string; name: string; bytes: Uint8Array }
  | { error: string }
  | null

/** `ambientLiveDesktop.sessionFolders`, as exposed by `desktop/preload.cjs`. */
export interface DesktopSessionFolders {
  status: () => Promise<ShellPieceFolders | null>
  add: () => Promise<ShellPieceFolders | null>
  remove: (id: string) => Promise<ShellPieceFolders | null>
  look: (id?: string) => Promise<ShellPieceFolders | null>
  read: (key: string) => Promise<ShellReadResult>
  onChange: (listener: (status: ShellPieceFolders) => void) => () => void
}

export function findDesktopSessionFolders(): DesktopSessionFolders | null {
  const candidate = (globalThis as { ambientLiveDesktop?: { sessionFolders?: Partial<DesktopSessionFolders> } })
    .ambientLiveDesktop?.sessionFolders
  return candidate &&
    typeof candidate.status === 'function' &&
    typeof candidate.add === 'function' &&
    typeof candidate.remove === 'function' &&
    typeof candidate.look === 'function' &&
    typeof candidate.read === 'function' &&
    typeof candidate.onChange === 'function'
    ? (candidate as DesktopSessionFolders)
    : null
}

/** Human-readable display label for a piece file name (strips path and `.ambient`). */
export function pieceDisplayName(relativePath: string): string {
  const slash = relativePath.lastIndexOf('/')
  const base = slash >= 0 ? relativePath.slice(slash + 1) : relativePath
  return sessionNameOfFile(base)
}

/** Formats byte size compactly for browser rows (e.g. `15.7 MB`, `420 KB`). */
export function formatPieceSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${Math.round(bytes)} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`
  const mb = kb / 1024
  return `${mb < 10 ? mb.toFixed(1) : mb < 100 ? mb.toFixed(1) : Math.round(mb)} MB`
}

/** Recursively collects `.ambient` file handles under a directory picker handle. */
export async function collectSessionFilesFromDirectory(
  handle: FileSystemDirectoryHandle,
  prefix = '',
  out: Array<{ name: string; handle: FileSystemFileHandle; size: number; modified: number }> = [],
): Promise<Array<{ name: string; handle: FileSystemFileHandle; size: number; modified: number }>> {
  for await (const entry of handle.values()) {
    if (isHiddenName(entry.name)) continue
    const path = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.kind === 'file') {
      if (!isSessionFileName(entry.name)) continue
      const file = await entry.getFile()
      out.push({ name: path, handle: entry as FileSystemFileHandle, size: file.size, modified: file.lastModified })
      continue
    }
    if (entry.kind === 'directory') {
      await collectSessionFilesFromDirectory(entry, path, out)
    }
  }
  return out
}

const joinPath = (folderPath: string, relative: string): string => {
  const sep = folderPath.includes('\\') && !folderPath.includes('/') ? '\\' : '/'
  const cleanDir = folderPath.replace(/[\\/]+$/, '')
  return `${cleanDir}${sep}${relative.replace(/\//g, sep)}`
}

const isRefusal = (answer: unknown): answer is { error: string } =>
  typeof answer === 'object' && answer !== null && typeof (answer as { error?: unknown }).error === 'string'

export function shellPieceFolder(folder: ShellPieceFolder, shell: DesktopSessionFolders): AddedPieceFolder {
  return {
    id: folder.id,
    name: folder.name,
    path: folder.path,
    files: folder.files.map((file) => ({
      key: file.key,
      name: file.name,
      displayName: pieceDisplayName(file.name),
      folder: folder.name,
      path: joinPath(folder.path, file.name),
      size: file.size,
      modified: file.modified,
      read: async () => {
        const answer = await shell.read(file.key)
        if (!answer) throw new Error('That piece could not be read.')
        if (isRefusal(answer)) throw new Error(answer.error)
        return answer
      },
    })),
    error: folder.error,
    more: folder.more,
    asks: false,
    reading: folder.reading === true,
    again: false,
  }
}

/** Tree row inside one piece folder: either a nested subfolder heading or a `.ambient` file. */
export type PieceTreeRow =
  | { kind: 'folder'; key: string; name: string; depth: number; count: number }
  | { kind: 'file'; key: string; file: PieceFileItem; depth: number }

/**
 * Turns one folder's flat `.ambient` list into a nested tree ordered with
 * `inTreeOrder` (folders first, numeric natural sort at every level).
 */
export function pieceTree(files: readonly PieceFileItem[], folderId: string): PieceTreeRow[] {
  const sorted = [...files].sort((a, b) => inTreeOrder(a.name, b.name))
  const counts = new Map<string, number>()
  for (const file of sorted) {
    const parts = file.name.split('/')
    let acc = ''
    for (let i = 0; i < parts.length - 1; i += 1) {
      acc = acc ? `${acc}/${parts[i]}` : parts[i]
      counts.set(acc, (counts.get(acc) ?? 0) + 1)
    }
  }
  const rows: PieceTreeRow[] = []
  const openDirs: string[] = []
  for (const file of sorted) {
    const parts = file.name.split('/')
    const dirs = parts.slice(0, -1)
    let common = 0
    while (common < openDirs.length && common < dirs.length && openDirs[common] === dirs[common]) {
      common += 1
    }
    openDirs.length = common
    for (let i = common; i < dirs.length; i += 1) {
      openDirs.push(dirs[i])
      const dirPath = openDirs.join('/')
      rows.push({
        kind: 'folder',
        key: `${folderId}/dir/${dirPath}`,
        name: dirs[i],
        depth: i,
        count: counts.get(dirPath) ?? 0,
      })
    }
    rows.push({ kind: 'file', key: file.key, file, depth: dirs.length })
  }
  return rows
}
