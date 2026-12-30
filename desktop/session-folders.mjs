// The folders a person adds under Pieces: each is picked once, in the
// system's own folder panel, and from then on its `.ambient` session files are
// listed under Pieces by themselves, on the next launch too, under the folder
// they came from. Taking a folder off the list forgets it and touches nothing
// on disk.
//
// Nothing here knows Electron: the folder panel is handed in, so the same
// class runs in a test with answers of the test's own.

import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'

import { SESSION_EXTENSION, sessionNameOf } from './session-files.mjs'
import { WatchedFolder } from './watched-folder.mjs'
import { keepJsonSync } from './whole-file.mjs'

/** Where the folders added are kept, in the app's own folder. */
export const SESSION_FOLDERS_FILE = 'session-folders.json'
/** How many folders are kept: the panel is not shown for one more. */
export const MAX_SESSION_FOLDERS = 32
/** How many `.ambient` files of one folder are listed. */
export const MAX_SESSION_FILES = 5_000
/** How far under a folder a piece is looked for. */
export const MAX_SESSION_DEPTH = 8

const newId = () => randomBytes(6).toString('hex')
const isId = (id) => typeof id === 'string' && /^[0-9a-f]{12}$/.test(id)

/** Why a piece could not be read, in words for the person. */
function reason(error) {
  switch (error?.code) {
    case 'EACCES':
    case 'EPERM':
      return 'the system does not allow reading it there'
    case 'ENOENT':
      return 'it is no longer there'
    case 'EISDIR':
      return 'a folder has that name'
    default:
      return error instanceof Error ? error.message : String(error)
  }
}

export class SessionFolders {
  /** The folders, in the order they were added: each an id, the place, and what watches it. */
  #folders = []
  /** What the page was last told, as one string: it is told again only of something else. */
  #told = ''

  /**
   * @param {object} options
   * @param {string} options.dir  The app's own folder: which folders were added is kept there.
   * @param {() => string} options.home  Where the folder panel starts.
   * @param {{ pick(defaultPath: string): Promise<string | null> }} options.dialogs
   *   The system's folder panel: it answers with the folder picked, or null when the person closes it.
   * @param {(status: object) => void} [options.onChange]  What the page is told changed.
   * @param {object} [options.watching]  What each folder is watched with (`fs`, `watch`, `now`, the waits), for a test.
   */
  constructor({ dir, home, dialogs, onChange = () => {}, watching = {} }) {
    this.keptIn = join(dir, SESSION_FOLDERS_FILE)
    this.home = home
    this.dialogs = dialogs
    this.onChange = onChange
    this.watching = watching
    for (const { id, folder } of this.#read()) this.#folders.push(this.#entry(id, folder))
  }

  #read() {
    try {
      const kept = JSON.parse(readFileSync(this.keptIn, 'utf8'))
      const seen = new Set()
      const folders = []
      for (const entry of Array.isArray(kept?.folders) ? kept.folders : []) {
        if (!isId(entry?.id) || typeof entry.folder !== 'string' || entry.folder === '') continue
        const folder = resolve(entry.folder)
        if (seen.has(entry.id) || seen.has(folder) || folders.length >= MAX_SESSION_FOLDERS) continue
        seen.add(entry.id).add(folder)
        folders.push({ id: entry.id, folder })
      }
      return folders
    } catch {
      return []
    }
  }

  #keep() {
    try {
      mkdirSync(dirname(this.keptIn), { recursive: true })
      const folders = this.#folders.map(({ id, folder }) => ({ id, folder }))
      keepJsonSync(this.keptIn, { folders })
    } catch {
      // Not kept on disk: the folders stay listed until the app closes.
    }
  }

  #entry(id, folder) {
    const entry = { id, folder, watcher: null, read: false }
    entry.watcher = new WatchedFolder({
      maxFiles: MAX_SESSION_FILES,
      maxDepth: MAX_SESSION_DEPTH,
      extensions: [SESSION_EXTENSION],
      ...this.watching,
      home: this.home,
      dialogs: { pick: async () => null },
      kept: { read: () => ({ folder, names: {} }), write: () => {} },
      salt: `${id}/`,
      titles: false,
      holds: 'pieces',
      onChange: () => {
        entry.read = true
        this.#tell()
      },
    })
    return entry
  }

  #tell() {
    const status = this.status()
    const told = JSON.stringify(status)
    if (told === this.#told) return
    this.#told = told
    this.onChange(status)
  }

  /** What the page may know: each folder with its name, path, `.ambient` files, and any error. */
  status() {
    return {
      folders: this.#folders.map(({ id, watcher, read }) => {
        const { folder, files, error, more } = watcher.status()
        return { id, name: folder.name, path: folder.path, files, error, more, ...(read ? {} : { reading: true }) }
      }),
    }
  }

  /** The place of the file the page asks for by `key`; null for anything not listed now. */
  file(key) {
    for (const { watcher } of this.#folders) {
      const file = watcher.file(key)
      if (file) return file
    }
    return null
  }

  /** Reads the bytes of a listed `.ambient` piece by its key. */
  async read(key) {
    const place = typeof key === 'string' ? this.file(key) : null
    if (!place) return { error: 'That piece is no longer listed. Refresh the folder and try again.' }
    let bytes
    try {
      bytes = await readFile(place)
    } catch (error) {
      return { error: `“${basename(place)}” could not be read: ${reason(error)}.` }
    }
    return {
      path: place,
      name: sessionNameOf(place),
      bytes: new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    }
  }

  /** Begins watching the folders kept from an earlier launch. */
  start() {
    return Promise.all(this.#folders.map(({ watcher }) => watcher.start())).then(() => {})
  }

  /** Shows the folder panel and adds the picked folder to the list. */
  async add() {
    if (this.#folders.length >= MAX_SESSION_FOLDERS) {
      return {
        ...this.status(),
        error: `${MAX_SESSION_FOLDERS} folders are listed, which is as many as are kept. Take one off the list to add another.`,
      }
    }
    const last = this.#folders.at(-1)
    const picked = await this.dialogs.pick(last ? dirname(last.folder) : this.home())
    if (!picked) return null
    const folder = resolve(picked)
    let entry = this.#folders.find((other) => other.folder === folder)
    if (!entry) {
      entry = this.#entry(newId(), folder)
      this.#folders.push(entry)
      this.#keep()
    }
    await entry.watcher.start()
    this.#tell()
    return { ...this.status(), added: entry.id }
  }

  /** Takes a folder off the list and stops watching it. Nothing in the folder is touched. */
  async remove(id) {
    const at = this.#folders.findIndex((entry) => entry.id === id)
    if (at >= 0) {
      const [entry] = this.#folders.splice(at, 1)
      entry.watcher.close()
      this.#keep()
      this.#tell()
    }
    return this.status()
  }

  /** Reads every folder again now, or the one named. */
  async look(id) {
    await Promise.all(
      this.#folders.filter((entry) => id === undefined || entry.id === id).map(({ watcher }) => watcher.look()),
    )
    this.#tell()
    return this.status()
  }

  /** The app is closing. */
  close() {
    for (const { watcher } of this.#folders) watcher.close()
  }
}
