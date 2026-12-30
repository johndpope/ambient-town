import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { directoryPickerAbortReason, localFolderMode, type LocalFolderMode } from './local-folder'
import { openPieceFolderStore, type FolderStore } from './piece-folder-store'
import {
  collectSessionFilesFromDirectory,
  findDesktopSessionFolders,
  isSessionFileName,
  pieceDisplayName,
  shellPieceFolder,
  type AddedPieceFolder,
  type DesktopSessionFolders,
  type PieceFileItem,
  type PieceFoldersWay,
  type ShellPieceFolders,
} from './piece-folders'
import type { ReadFile } from './session-files'

export interface PieceFolders {
  way: PieceFoldersWay
  kept: boolean
  folders: readonly AddedPieceFolder[]
  busy: boolean
  note: string | null
  add: () => Promise<'input' | void>
  addFiles: (files: readonly File[]) => void
  remove: (id: string) => Promise<void>
  allow: (id: string) => Promise<void>
  look: (id?: string) => Promise<void>
  findPiece: (key: string) => PieceFileItem | null
  readPiece: (key: string) => Promise<ReadFile>
}

export interface PieceFoldersSurroundings {
  shell?: () => DesktopSessionFolders | null
  store?: () => Promise<FolderStore>
  mode?: () => LocalFolderMode
  pick?: () => Promise<FileSystemDirectoryHandle>
}

interface OwnPieceFolder extends Omit<AddedPieceFolder, 'again'> {
  handle: FileSystemDirectoryHandle | null
  addedAt: number
}

const LOOSE_PIECES = 'Local pieces'

const newId = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID().slice(0, 12)
    : Math.random().toString(16).slice(2, 14)

const isNamed = (error: unknown, ...names: string[]) => error instanceof DOMException && names.includes(error.name)

async function allowed(handle: FileSystemDirectoryHandle): Promise<boolean> {
  try {
    return handle.queryPermission ? (await handle.queryPermission({ mode: 'read' })) === 'granted' : true
  } catch {
    return false
  }
}

async function same(one: FileSystemDirectoryHandle, other: FileSystemDirectoryHandle): Promise<boolean> {
  try {
    return (await one.isSameEntry?.(other)) ?? false
  } catch {
    return false
  }
}

function inputFolderAndName(file: File): { folder: string; name: string } {
  const rel = file.webkitRelativePath
  if (rel && rel.includes('/')) {
    const slash = rel.indexOf('/')
    return { folder: rel.slice(0, slash), name: rel.slice(slash + 1) }
  }
  return { folder: LOOSE_PIECES, name: file.name }
}

/**
 * Manages folders of `.ambient` session files for the Pieces browser tab.
 * Works across the Electron desktop app, directory-picker browsers (with
 * IndexedDB persistence), and file-input fallback browsers.
 */
export function usePieceFolders(surroundings: PieceFoldersSurroundings = {}): PieceFolders {
  const [{ shell, mode, openStore, pick }] = useState(() => ({
    shell: (surroundings.shell ?? findDesktopSessionFolders)(),
    mode: (surroundings.mode ?? localFolderMode)(),
    openStore: surroundings.store ?? openPieceFolderStore,
    pick: surroundings.pick ?? (() => window.showDirectoryPicker!({ mode: 'read' })),
  }))
  const way: PieceFoldersWay = shell ? 'app' : mode
  const [told, setTold] = useState<ShellPieceFolders | null>(null)
  const [own, setOwn] = useState<readonly OwnPieceFolder[]>([])
  const [persistent, setPersistent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const said = useRef(0)
  const ownRef = useRef(own)
  const live = useRef(true)
  const store = useRef<Promise<FolderStore> | null>(null)

  const update = useCallback((to: (folders: readonly OwnPieceFolder[]) => readonly OwnPieceFolder[]) => {
    ownRef.current = to(ownRef.current)
    setOwn(ownRef.current)
  }, [])

  const change = useCallback(
    (id: string, to: Partial<OwnPieceFolder>) =>
      update((folders) => folders.map((folder) => (folder.id === id ? { ...folder, ...to } : folder))),
    [update],
  )

  const getStore = useCallback(async () => {
    if (!store.current) store.current = openStore()
    return store.current
  }, [openStore])

  const readHandle = useCallback(
    async (folder: OwnPieceFolder) => {
      if (!folder.handle) return
      change(folder.id, { reading: true, error: null, asks: false })
      try {
        const entries = await collectSessionFilesFromDirectory(folder.handle)
        if (!live.current) return
        const files: PieceFileItem[] = entries.map((entry) => ({
          key: `${folder.id}/${entry.name}`,
          name: entry.name,
          displayName: pieceDisplayName(entry.name),
          folder: folder.name,
          path: null,
          size: entry.size,
          modified: entry.modified,
          read: async () => {
            const file = await entry.handle.getFile()
            return {
              path: null,
              name: pieceDisplayName(entry.name),
              bytes: new Uint8Array(await file.arrayBuffer()),
            }
          },
        }))
        change(folder.id, { files, reading: false, error: null, more: 0, asks: false })
      } catch (error) {
        if (!live.current) return
        const denied = isNamed(error, 'NotAllowedError', 'SecurityError')
        const missing = isNamed(error, 'NotFoundError')
        change(folder.id, {
          reading: false,
          asks: denied,
          error: denied
            ? null
            : missing
              ? 'The folder is no longer there.'
              : error instanceof Error
                ? error.message
                : 'The folder could not be read.',
        })
      }
    },
    [change],
  )

  useEffect(() => {
    live.current = true
    if (shell) {
      const stop = shell.onChange((status) => {
        said.current += 1
        if (live.current) setTold(status)
      })
      const before = said.current
      void shell.status().then((status) => {
        if (live.current && status && said.current === before) setTold(status)
      })
      return () => {
        live.current = false
        stop()
      }
    }
    if (way !== 'directory-picker') {
      return () => {
        live.current = false
      }
    }
    void getStore().then(async (opened) => {
      if (!live.current) return
      setPersistent(opened.persistent)
      const kept = await opened.list()
      if (!live.current || kept.length === 0) return
      const restored: OwnPieceFolder[] = kept.map((entry) => ({
        id: entry.id,
        name: entry.name,
        path: null,
        files: [],
        error: null,
        more: 0,
        asks: true,
        reading: false,
        handle: entry.handle,
        addedAt: entry.addedAt,
      }))
      update((current) => [...restored, ...current.filter((f) => !restored.some((r) => r.id === f.id))])
      for (const entry of restored) {
        if (await allowed(entry.handle!)) {
          await readHandle(entry)
        }
      }
    })
    return () => {
      live.current = false
    }
  }, [getStore, readHandle, shell, update, way])

  const add = useCallback(async (): Promise<'input' | void> => {
    setNote(null)
    if (shell) {
      setBusy(true)
      try {
        const answer = await shell.add()
        if (!live.current || !answer) return
        said.current += 1
        setTold(answer)
        if (answer.error) setNote(answer.error)
      } catch (error) {
        if (live.current) setNote(error instanceof Error ? error.message : 'The folder could not be added.')
      } finally {
        if (live.current) setBusy(false)
      }
      return
    }
    if (way !== 'directory-picker') return 'input'
    setBusy(true)
    const startedAt = Date.now()
    try {
      const handle = await pick()
      for (const existing of ownRef.current) {
        if (existing.handle && (await same(existing.handle, handle))) {
          await readHandle(existing)
          return
        }
      }
      const entry: OwnPieceFolder = {
        id: newId(),
        name: handle.name || 'Pieces',
        path: null,
        files: [],
        error: null,
        more: 0,
        asks: false,
        reading: true,
        handle,
        addedAt: Date.now(),
      }
      update((current) => [...current, entry])
      const opened = await getStore()
      if (opened.persistent) {
        await opened.put({ id: entry.id, name: entry.name, handle, addedAt: entry.addedAt })
      }
      await readHandle(entry)
    } catch (error) {
      if (!live.current) return
      if (isNamed(error, 'AbortError')) {
        if (directoryPickerAbortReason(Date.now() - startedAt) === 'unavailable') {
          return 'input'
        }
        return
      }
      setNote(error instanceof Error ? error.message : 'The folder could not be opened.')
    } finally {
      if (live.current) setBusy(false)
    }
  }, [getStore, pick, readHandle, shell, update, way])

  const addFiles = useCallback(
    (rawFiles: readonly File[]) => {
      setNote(null)
      const grouped = new Map<string, Array<{ name: string; file: File }>>()
      for (const file of rawFiles) {
        const { folder, name } = inputFolderAndName(file)
        if (!isSessionFileName(name)) continue
        const list = grouped.get(folder) ?? []
        list.push({ name, file })
        grouped.set(folder, list)
      }
      if (grouped.size === 0) {
        setNote('No .ambient piece files were found in that selection.')
        return
      }
      update((current) => {
        const next = [...current]
        for (const [folderName, entries] of grouped) {
          let target = next.find((f) => f.handle === null && f.name === folderName)
          const id = target?.id ?? newId()
          const byName = new Map<string, PieceFileItem>((target?.files ?? []).map((f) => [f.name, f]))
          for (const { name, file } of entries) {
            byName.set(name, {
              key: `${id}/${name}`,
              name,
              displayName: pieceDisplayName(name),
              folder: folderName,
              path: null,
              size: file.size,
              modified: file.lastModified,
              read: async () => ({
                path: null,
                name: pieceDisplayName(name),
                bytes: new Uint8Array(await file.arrayBuffer()),
              }),
            })
          }
          const updated: OwnPieceFolder = target
            ? { ...target, files: [...byName.values()] }
            : {
                id,
                name: folderName,
                path: null,
                files: [...byName.values()],
                error: null,
                more: 0,
                asks: false,
                reading: false,
                handle: null,
                addedAt: Date.now(),
              }
          if (target) {
            next[next.indexOf(target)] = updated
          } else {
            next.push(updated)
          }
        }
        return next
      })
    },
    [update],
  )

  const remove = useCallback(
    async (id: string) => {
      setNote(null)
      if (shell) {
        const answer = await shell.remove(id)
        if (live.current && answer) {
          said.current += 1
          setTold(answer)
        }
        return
      }
      update((current) => current.filter((f) => f.id !== id))
      if (way === 'directory-picker') {
        const opened = await getStore()
        await opened.delete(id)
      }
    },
    [getStore, shell, update, way],
  )

  const allow = useCallback(
    async (id: string) => {
      setNote(null)
      const folder = ownRef.current.find((f) => f.id === id)
      if (!folder?.handle) return
      try {
        const perm = folder.handle.requestPermission
          ? await folder.handle.requestPermission({ mode: 'read' })
          : 'granted'
        if (perm !== 'granted') return
        await readHandle(folder)
      } catch (error) {
        if (live.current) setNote(error instanceof Error ? error.message : 'The folder could not be opened.')
      }
    },
    [readHandle],
  )

  const look = useCallback(
    async (id?: string) => {
      setNote(null)
      if (shell) {
        const answer = await shell.look(id)
        if (live.current && answer) {
          said.current += 1
          setTold(answer)
        }
        return
      }
      const targets = ownRef.current.filter((f) => (id === undefined || f.id === id) && f.handle !== null)
      for (const target of targets) {
        if (!target.asks) await readHandle(target)
      }
    },
    [readHandle, shell],
  )

  const folders = useMemo<readonly AddedPieceFolder[]>(() => {
    if (shell) {
      return (told?.folders ?? []).map((folder) => shellPieceFolder(folder, shell))
    }
    return own.map(({ handle, addedAt: _addedAt, ...rest }) => ({ ...rest, again: handle !== null }))
  }, [own, shell, told])

  const findPiece = useCallback(
    (key: string): PieceFileItem | null => {
      for (const folder of folders) {
        const hit = folder.files.find((f) => f.key === key)
        if (hit) return hit
      }
      return null
    },
    [folders],
  )

  const readPiece = useCallback(
    async (key: string): Promise<ReadFile> => {
      const piece = findPiece(key)
      if (!piece) throw new Error('That piece is no longer listed. Refresh its folder and try again.')
      return piece.read()
    },
    [findPiece],
  )

  return useMemo<PieceFolders>(
    () => ({
      way,
      kept: shell ? true : way === 'directory-picker' && persistent,
      folders,
      busy,
      note,
      add,
      addFiles,
      remove,
      allow,
      look,
      findPiece,
      readPiece,
    }),
    [add, addFiles, allow, busy, findPiece, folders, look, note, persistent, readPiece, remove, shell, way],
  )
}
