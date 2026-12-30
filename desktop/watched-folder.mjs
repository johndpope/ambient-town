// A folder the app keeps an eye on: the person picks it once, in the system's
// own folder panel, and from then on its audio files are among the page's
// Local sounds by themselves, on the next launch too, and a file that turns
// up in it is listed a moment later. Made for the folder the Mac's Voice
// Memos records into, and it is any folder: a field recorder's card, a folder
// another program bounces into.
//
// The page never names a place. It is told what the folder is called and what
// is in it, each file under a key, and asks for a file's bytes by that key
// (`file`); the shell reads them where they are. Nothing here writes into the
// folder, moves a file or deletes one, and nothing leaves the machine: a
// recording is sent somewhere only as any Local sound is, once it is on the
// field and the session is saved.
//
// A recording goes by its title where its file carries one (an M4A does, in
// its tags: `titleOf` below), since a recorder's own file names are dates.
// A piece knows a Local sound by its name, so the names a file has gone by
// are kept: a recording renamed where it was made keeps its strokes.
//
// Nothing here knows Electron: the folder panel is handed in, so the same
// class runs in a test with answers of the test's own.

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, watch as watchFolder } from 'node:fs'
import { open, readdir, stat } from 'node:fs/promises'
import { basename, dirname, extname, join, resolve } from 'node:path'

import { keepJsonSync } from './whole-file.mjs'

/** Where the folder and the names its files have gone by are kept, in the app's own folder. */
export const WATCHED_FILE = 'watched-folder.json'
/** Where the page asks for a file of the folder, under the app's own address: the key follows. */
export const WATCHED_ROUTE = '/watched-folder/'

/**
 * What a file's name ends in when it is audio the page takes in. The page's
 * own table is `app/frontend/audio/audio-file.ts`; a test holds the two equal.
 */
export const AUDIO_EXTENSIONS = [
  'wav',
  'wave',
  'mp3',
  'm4a',
  'aac',
  'flac',
  'ogg',
  'oga',
  'opus',
  'aif',
  'aiff',
  'aifc',
  'caf',
  'weba',
]

/** How many files are listed; a folder with more says how many were left out. */
export const MAX_FILES = 2000
/** How far under the folder a file is looked for. */
const MAX_DEPTH = 6
/** How many names a file is remembered to have gone by. */
const NAMES_KEPT = 6
/** How many files are asked about their tags before the list is told again. */
const TAGS_AT_ONCE = 400
/** How many readings of the folder a file's tags are asked for at, when the system has no answer: after that it keeps the tags it had. */
const TAG_TRIES = 3
/** How long a title may be. */
const TITLE_LENGTH = 120
/** How the line begins that says a Mac keeps the app out of the folder: what tells that from a folder that is not there (mac-privacy.mjs). */
export const KEPT_OUT = 'The Mac does not let the app read this folder.'

/** A file is listed once it has been left alone this long: one still being recorded into is not audio yet. */
const SETTLE_MS = 2000
/** How long after the system says something changed the folder is read: a recorder writes in bursts. */
const QUIET_MS = 400
/** And it is read this often whatever the system says: not every disk tells of its changes. */
const POLL_MS = 10_000
/**
 * How many times as long as a reading took the folder is left alone before
 * it is read again by itself. A folder of a few hundred files is read in
 * a few milliseconds and is not held back by it; a whole drive that takes
 * seconds to walk is walked once in a minute or two and not without end.
 */
const REST = 20

const extensionOf = (name) => extname(name).slice(1).toLowerCase()
/** Names in the order a person reads them: `Memo 2` before `Memo 10`. */
const byName = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })

/** The key the page asks for a file by: it says nothing of where the file is. */
const keyOf = (relative) => createHash('sha256').update(relative).digest('hex').slice(0, 32)

// The title in a file --------------------------------------------------------------

const TITLE_ATOM = '©nam'
/** How much of a file's tags is read: a title sits in the first few hundred bytes of them. */
const TAGS_LIMIT = 1 << 20

/** The atoms between `start` and `end` of `bytes`: each with its type and where its body lies. */
function atomsIn(bytes, start = 0, end = bytes.length) {
  const atoms = []
  let at = start
  while (at + 8 <= end) {
    let size = bytes.readUInt32BE(at)
    let header = 8
    if (size === 1) {
      if (at + 16 > end) break
      size = Number(bytes.readBigUInt64BE(at + 8))
      header = 16
    } else if (size === 0) {
      size = end - at
    }
    if (size < header || at + size > end) break
    atoms.push({ type: bytes.latin1Slice(at + 4, at + 8), start: at + header, end: at + size })
    at += size
  }
  return atoms
}

/** The text in a tag's `data` atom, when it holds text. */
function dataText(bytes, tag) {
  const data = atomsIn(bytes, tag.start, tag.end).find((atom) => atom.type === 'data')
  if (!data || data.end - data.start < 8) return null
  // A kind of value, then a locale, then the value: 1 is UTF-8 and 2 UTF-16.
  const kind = bytes.readUInt32BE(data.start) & 0xffffff
  const text = bytes.subarray(data.start + 8, data.end)
  if (kind === 1) return text.toString('utf8')
  if (kind === 2) return Buffer.from(text).swap16().toString('utf16le')
  return null
}

/** A `meta` atom's children. It has four bytes of version before them in an MP4 and none in a QuickTime file. */
function metaAtoms(bytes, meta) {
  const bare = bytes.latin1Slice(meta.start + 4, meta.start + 8) === 'hdlr'
  return atomsIn(bytes, meta.start + (bare ? 0 : 4), meta.end)
}

/** The title among a `meta` atom's tags: under `©nam`, or under the key `com.apple.quicktime.title`. */
function titleInMeta(bytes, meta) {
  const atoms = metaAtoms(bytes, meta)
  const list = atoms.find((atom) => atom.type === 'ilst')
  if (!list) return null
  const tags = atomsIn(bytes, list.start, list.end)
  const named = tags.find((tag) => tag.type === TITLE_ATOM)
  if (named) return dataText(bytes, named)
  // QuickTime's own tags: the list numbers its entries, and `keys` says what each number is.
  const keys = atoms.find((atom) => atom.type === 'keys')
  if (!keys || keys.end - keys.start < 8) return null
  const count = bytes.readUInt32BE(keys.start + 4)
  let at = keys.start + 8
  for (let index = 1; index <= count && at + 8 <= keys.end; index += 1) {
    const size = bytes.readUInt32BE(at)
    if (size < 8 || at + size > keys.end) break
    if (bytes.latin1Slice(at + 8, at + size) === 'com.apple.quicktime.title') {
      const tag = tags.find((entry) => bytes.readUInt32BE(entry.start - 4) === index)
      return tag ? dataText(bytes, tag) : null
    }
    at += size
  }
  return null
}

/** The title in a `moov` atom's `udta` or `meta`, read into `bytes`; null when there is none. */
function titleInTags(bytes, type) {
  const whole = { start: 0, end: bytes.length }
  if (type === 'meta') return titleInMeta(bytes, whole)
  for (const atom of atomsIn(bytes)) {
    if (atom.type === 'meta') {
      const title = titleInMeta(bytes, atom)
      if (title) return title
    }
    // QuickTime's older way: the text itself, behind its length and its language.
    if (atom.type === TITLE_ATOM && atom.end - atom.start > 4 && !atomsIn(bytes, atom.start, atom.end).length) {
      const length = bytes.readUInt16BE(atom.start)
      return bytes.subarray(atom.start + 4, Math.min(atom.end, atom.start + 4 + length)).toString('utf8')
    }
  }
  return null
}

/** A title as a name can carry it: one line, nothing a path is cut at, not endless. */
function tidyTitle(title) {
  const tidy = String(title ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/[\\/]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, TITLE_LENGTH)
    // The cut may fall inside a character that takes two places (an emoji): half of one is no character,
    // and the server refuses a save that names a sound so.
    .replace(/[\uD800-\uDBFF]$/, '')
    .trim()
  return tidy === '' ? null : tidy
}

/**
 * The title an MP4 or QuickTime file carries in its tags, as an M4A does;
 * null for a file with none, one that is not such a file, or one that cannot
 * be read. Only the tags are read, a few small reads however long the file.
 */
export async function titleOf(path) {
  let file
  try {
    file = await open(path, 'r')
    const { size } = await file.stat()
    const head = Buffer.alloc(16)
    /** The atoms from `start` to `end` of the file, by their headers alone. */
    const atoms = async function* (start, end) {
      let at = start
      // A file is a handful of atoms; one that seems to be thousands is not what it claims.
      for (let seen = 0; seen < 256 && at + 8 <= end; seen += 1) {
        const { bytesRead } = await file.read(head, 0, 16, at)
        if (bytesRead < 8) return
        let length = head.readUInt32BE(0)
        let header = 8
        if (length === 1) {
          if (bytesRead < 16) return
          length = Number(head.readBigUInt64BE(8))
          header = 16
        } else if (length === 0) {
          length = end - at
        }
        if (length < header || at + length > end) return
        yield { type: head.latin1Slice(4, 8), start: at + header, end: at + length }
        at += length
      }
    }
    for await (const top of atoms(0, size)) {
      if (top.type !== 'moov') continue
      for await (const atom of atoms(top.start, top.end)) {
        if (atom.type !== 'udta' && atom.type !== 'meta') continue
        const length = atom.end - atom.start
        if (length <= 0 || length > TAGS_LIMIT) continue
        const bytes = Buffer.alloc(length)
        const { bytesRead } = await file.read(bytes, 0, length, atom.start)
        if (bytesRead < length) continue
        const title = tidyTitle(titleInTags(bytes, atom.type))
        if (title) return title
      }
      return null
    }
    return null
  } catch {
    // Not there any more, not ours to read, or not what its name says: it goes by its file name.
    return null
  } finally {
    await file?.close().catch(() => {})
  }
}

// The folder -----------------------------------------------------------------------

/** Why the folder could not be read, in words for the person. */
function whyUnread(error, platform, holds) {
  switch (error?.code) {
    case 'ENOENT':
    case 'ENOTDIR':
      return `The folder is not there now. Its ${holds} are listed again when it is back.`
    case 'EPERM':
    case 'EACCES':
      return platform === 'darwin'
        ? `${KEPT_OUT} Allow the app under System Settings, Privacy & Security, Full Disk Access, then open the app again.`
        : 'The system does not let the app read this folder.'
    default:
      return `The folder could not be read: ${error instanceof Error ? error.message : String(error)}.`
  }
}

export class WatchedFolder {
  /** One look at a time: the one under way, and the one waiting its turn, which sees whatever is asked for meanwhile. */
  #running = Promise.resolve()
  #next = null
  #reading = false
  #watcher = null
  #poll = null
  #soon = null
  /** What the page was last told, as one string: it is told again only of something else. */
  #told = ''
  /** The files listed, by the key the page asks for each by. */
  #listed = new Map()
  /** The title read from each file, kept while the file stays as it was. */
  #titles = new Map()
  /** How long the last reading of the folder took, and when it was done. */
  #took = 0
  #ended = 0
  /** The tags read from each file, by where it is under the folder, and what the file was like when they were read. */
  #tags = new Map()
  /** The files whose tags are still to be read. */
  #untagged = new Map()
  #tagging = false
  #tagged = Promise.resolve()
  #closed = false
  /** Where each listed file is under the folder, by its key. */
  #under = new Map()

  /**
   * @param {object} options
   * @param {string} options.dir  The app's own folder: which folder is watched is kept there.
   * @param {() => string} options.home  Where the folder panel starts when nothing better is known.
   * @param {() => string[]} [options.suggestions]  Folders the panel starts in when one of them is there, the likeliest first.
   * @param {{ pick(defaultPath: string): Promise<string | null> }} options.dialogs
   *   The system's folder panel: it answers with the folder picked, or null when the person closes it.
   * @param {(status: object) => void} [options.onChange]  What the page is told changed.
   * @param {object} [options.fs]  `readdir` and `stat`, for a test to stand in for.
   * @param {typeof watchFolder} [options.watch]  The system's word that something changed in a folder.
   * @param {{ read(): { folder?: unknown, names?: unknown } | null, write(kept: { folder: string | null, names: object }): void }} [options.kept]
   *   Where the folder and its files' names are kept, in place of this folder's own file in `dir`: one of several
   *   folders is kept in a file they share (`local-folders.mjs`).
   * @param {string} [options.salt]  Goes into every key, so two folders that each hold `Kick.wav` hand out two keys.
   * @param {boolean} [options.titles]  False lists every file under its own name and reads no title from it.
   * @param {number} [options.maxFiles]  How many files are listed; a folder with more says how many were left out.
   * @param {number} [options.maxDepth]  How far under the folder a file is looked for.
   * @param {string} [options.holds]  What its audio files are called when a line speaks of them.
   * @param {string[]} [options.extensions]  File extensions (lowercase, without dot) to list; defaults to audio files.
   * @param {((paths: string[]) => Promise<(object[] | null)[]>) | null} [options.tags]
   *   Reads the tags the system keeps on files (`file-tags.mjs`); null where there are none, and no file then has `tags`.
   */
  constructor({
    dir,
    home,
    suggestions = () => [],
    dialogs,
    onChange = () => {},
    fs = { readdir, stat },
    watch = watchFolder,
    now = Date.now,
    platform = process.platform,
    settleMs = SETTLE_MS,
    quietMs = QUIET_MS,
    pollMs = POLL_MS,
    kept = null,
    salt = '',
    titles = true,
    maxFiles = MAX_FILES,
    maxDepth = MAX_DEPTH,
    holds = 'recordings',
    extensions = AUDIO_EXTENSIONS,
    tags = null,
  }) {
    this.keptIn = kept ? null : join(dir, WATCHED_FILE)
    this.kept = kept
    this.salt = salt
    this.titles = titles
    this.maxFiles = maxFiles
    this.maxDepth = maxDepth
    this.holds = holds
    this.extensions = extensions
    this.tags = tags
    this.home = home
    this.suggestions = suggestions
    this.dialogs = dialogs
    this.onChange = onChange
    this.fs = fs
    this.watch = watch
    this.now = now
    this.platform = platform
    this.settleMs = settleMs
    this.quietMs = quietMs
    this.pollMs = pollMs
    const before = this.#read()
    /** The folder watched, as the place it is; null while none is. */
    this.folder = before.folder
    /** The names each file has gone by, by where it is under the folder, the one it goes by now first. */
    this.names = before.names
    this.files = []
    this.error = null
    /** How many audio files were left out because the folder has more than are listed. */
    this.more = 0
  }

  #read() {
    try {
      const kept = this.kept ? this.kept.read() : JSON.parse(readFileSync(this.keptIn, 'utf8'))
      const names = {}
      if (kept?.names && typeof kept.names === 'object') {
        for (const [relative, gone] of Object.entries(kept.names)) {
          if (Array.isArray(gone)) names[relative] = gone.filter((name) => typeof name === 'string').slice(0, NAMES_KEPT)
        }
      }
      return { folder: typeof kept?.folder === 'string' && kept.folder !== '' ? resolve(kept.folder) : null, names }
    } catch {
      // Nothing kept yet, or a file that cannot be read: no folder is watched.
      return { folder: null, names: {} }
    }
  }

  #keep() {
    if (this.kept) {
      this.kept.write({ folder: this.folder, names: this.names })
      return
    }
    try {
      mkdirSync(dirname(this.keptIn), { recursive: true })
      // The names of somebody's recordings: for them alone to read, as the sign-in beside it is.
      keepJsonSync(this.keptIn, { folder: this.folder, names: this.names })
    } catch {
      // Not written down: the folder is watched until the app closes.
    }
  }

  /** What the page may know: the folder, its audio files, and what stands in the way. */
  status() {
    return {
      folder: this.folder === null ? null : { name: basename(this.folder) || this.folder, path: this.folder },
      files: this.files,
      error: this.error,
      more: this.more,
    }
  }

  /** The place of the file the page asks for by `key`; null for anything that is not listed now. */
  file(key) {
    return this.#listed.get(key) ?? null
  }

  /** Begins watching the folder kept from an earlier launch. */
  start() {
    if (this.folder === null) return Promise.resolve()
    this.#watch()
    return this.look()
  }

  /** Where the folder panel starts: on the folder watched now, else on a likely one that is there, else at home. */
  #start() {
    if (this.folder !== null) return this.folder
    return this.suggestions().find((folder) => existsSync(folder)) ?? this.home()
  }

  /**
   * Shows the folder panel and watches what is picked, in place of the folder
   * watched before. Answers as `status`, or null when the person closes the panel.
   */
  async choose() {
    const picked = await this.dialogs.pick(this.#start())
    if (!picked) return null
    const folder = resolve(picked)
    if (folder !== this.folder) {
      this.#unwatch()
      this.folder = folder
      // The names were another folder's files'.
      this.names = {}
      this.#titles.clear()
      this.#tags.clear()
      this.#untagged.clear()
      this.#keep()
      this.#watch()
    }
    await this.look()
    return this.status()
  }

  /** Stops watching and lets the folder go. Nothing in the folder is touched. */
  async forget() {
    this.#unwatch()
    this.folder = null
    this.names = {}
    this.#titles.clear()
    this.#tags.clear()
    this.#untagged.clear()
    this.#keep()
    await this.look()
    return this.status()
  }

  /** Reads the folder again, after whatever look is under way. */
  look() {
    if (this.#next) return this.#next
    const run = async () => {
      this.#next = null
      this.#reading = true
      try {
        await this.#look()
      } finally {
        this.#reading = false
      }
    }
    this.#next = this.#running.then(run, run)
    this.#running = this.#next
    return this.#next
  }

  /** The app is closing, or the folder was taken off a list: nothing more is read of it. */
  close() {
    this.#closed = true
    this.#untagged.clear()
    this.#unwatch()
  }

  #watch() {
    this.#unwatch()
    if (this.folder === null) return
    this.#hear()
    this.#poll = setInterval(() => {
      if (!this.#reading && this.#rest() === 0) void this.look()
    }, this.pollMs)
    this.#poll.unref?.()
  }

  /** Asks the system for word of changes in the folder, in place of what was asked before. */
  #hear() {
    this.#unhear()
    try {
      this.#watcher = this.watch(this.folder, { recursive: true, persistent: false }, () => this.#lookIn(this.quietMs))
      // A folder that went away, or a system that will not say: the reading every few seconds is left.
      this.#watcher.on?.('error', () => this.#unhear())
    } catch {
      this.#watcher = null
    }
  }

  #unhear() {
    try {
      this.#watcher?.close()
    } catch {
      // Already gone.
    }
    this.#watcher = null
  }

  #unwatch() {
    this.#unhear()
    clearInterval(this.#poll)
    clearTimeout(this.#soon)
    this.#poll = null
    this.#soon = null
  }

  /** How long the folder is still left alone after its last reading: nothing, unless that reading took long. */
  #rest() {
    return Math.max(0, this.#ended + this.#took * REST - this.now())
  }

  /** Reads the folder in `ms`, or once it has been left alone long enough after the last reading. */
  #lookIn(ms) {
    clearTimeout(this.#soon)
    this.#soon = setTimeout(() => void this.look(), Math.max(ms, this.#rest()))
    this.#soon.unref?.()
  }

  /** The audio files under `folder`, those of its folders included, and how many were more than are listed. */
  async #walk(folder) {
    const found = []
    let more = 0
    const into = async (dir, prefix, depth) => {
      const entries = await this.fs.readdir(dir, { withFileTypes: true })
      entries.sort((a, b) => byName.compare(a.name, b.name))
      for (const entry of entries) {
        // What the system hides is not a recording: `._Memo.m4a` beside `Memo.m4a` on a drive that is not a Mac's.
        if (entry.name.startsWith('.')) continue
        const path = join(dir, entry.name)
        const relative = prefix ? `${prefix}/${entry.name}` : entry.name
        if (entry.isDirectory()) {
          // A folder under it that cannot be read is passed over; the folder itself not being readable is said.
          if (depth < this.maxDepth) await into(path, relative, depth + 1).catch(() => {})
          continue
        }
        if (!entry.isFile() || !this.extensions.includes(extensionOf(entry.name))) continue
        if (found.length >= this.maxFiles) {
          more += 1
          continue
        }
        const info = await this.fs.stat(path).catch(() => null)
        if (!info) continue
        // A tag given to a file changes nothing in it: the system notes when anything about the file last changed.
        const changed = Math.round(info.ctimeMs ?? info.mtimeMs)
        found.push({ relative, path, size: info.size, modified: Math.round(info.mtimeMs), changed })
      }
    }
    await into(folder, '', 0)
    return { found, more }
  }

  /** A file's title, read once for as long as the file stays as it is. */
  async #title(file) {
    if (!this.titles || extensionOf(file.relative) !== 'm4a') return null
    const held = this.#titles.get(file.relative)
    if (held && held.size === file.size && held.modified === file.modified) return held.title
    const title = await titleOf(file.path)
    this.#titles.set(file.relative, { size: file.size, modified: file.modified, title })
    return title
  }

  async #look() {
    const folder = this.folder
    let found = []
    let more = 0
    let error = null
    if (folder !== null) {
      const began = this.now()
      try {
        ;({ found, more } = await this.#walk(folder))
      } catch (failure) {
        error = whyUnread(failure, this.platform, this.holds)
      }
      this.#ended = this.now()
      this.#took = this.#ended - began
    }
    // Another folder was picked, or this one let go, while it was read.
    if (folder !== this.folder) return
    // Back after it could not be read: the system's word was asked of a place that went, or could not be asked at all.
    if (folder !== null && error === null && this.error !== null && this.#poll !== null) this.#hear()

    // A file written a moment ago may still be written: it is listed once it has been left alone.
    const now = this.now()
    let soonest = Infinity
    const still = found.filter((file) => {
      const age = now - file.modified
      if (age < 0 || age >= this.settleMs) return true
      soonest = Math.min(soonest, this.settleMs - age)
      return false
    })
    if (soonest < Infinity && this.#poll !== null) this.#lookIn(soonest + 50)

    // The titles first, since each is a read of its file: what follows is then done in one go.
    const titles = new Map()
    for (const file of still) {
      titles.set(file, await this.#title(file))
      // Another folder was picked, or this one let go, while a title was read: these are not the watched folder's files.
      if (folder !== this.folder) return
    }

    // A file with no title goes by its own name, which no other file has: a title that spells the same does not take it.
    const taken = new Set(still.filter((file) => !titles.get(file)).map((file) => file.relative))
    const listed = new Map()
    const places = new Map()
    const files = []
    let renamed = false
    for (const file of still) {
      const title = titles.get(file)
      const slash = file.relative.lastIndexOf('/')
      const under = file.relative.slice(0, slash + 1)
      const fileName = file.relative.slice(slash + 1)
      const extension = extname(fileName)
      // Under its title where it has one, and with the file's own name beside it when another recording has that title.
      let name = file.relative
      if (title) {
        name = `${under}${title}${extension}`
        if (taken.has(name)) name = `${under}${title} (${basename(fileName, extension)})${extension}`
        if (taken.has(name)) name = file.relative
      }
      taken.add(name)

      // A file that never goes by a title has had no other name: there is nothing to keep of it.
      const gone = this.titles ? (this.names[file.relative] ?? []) : [name]
      if (gone[0] !== name) {
        this.names[file.relative] = [name, ...gone.filter((other) => other !== name)].slice(0, NAMES_KEPT)
        renamed = true
      }
      const key = keyOf(this.salt + file.relative)
      listed.set(key, file.path)
      places.set(key, file.relative)
      const entry = {
        key,
        name,
        former: this.titles ? this.names[file.relative].slice(1) : [],
        size: file.size,
        modified: file.modified,
      }
      if (this.tags) {
        // Listed at once with the tags it had; they are read behind the list, and the list is told again with them.
        const held = this.#tags.get(file.relative)
        entry.tags = held?.tags ?? []
        if (held?.changed !== file.changed) {
          const waiting = this.#untagged.get(file.relative)
          this.#untagged.set(file.relative, { path: file.path, changed: file.changed, tries: waiting?.changed === file.changed ? waiting.tries : 0 })
        }
      }
      files.push(entry)
    }
    // What is known of a file that has gone goes with it, unless the folder itself could not be read just now.
    if (error === null) {
      const there = new Set(found.map((file) => file.relative))
      for (const relative of [...this.#tags.keys()]) if (!there.has(relative)) this.#tags.delete(relative)
      for (const relative of [...this.#untagged.keys()]) if (!there.has(relative)) this.#untagged.delete(relative)
      if (this.titles) {
        for (const relative of [...this.#titles.keys()]) if (!there.has(relative)) this.#titles.delete(relative)
        for (const relative of Object.keys(this.names)) {
          if (there.has(relative)) continue
          delete this.names[relative]
          renamed = true
        }
      }
    }
    if (renamed) this.#keep()

    this.#listed = listed
    this.#under = places
    this.files = files
    this.error = error
    this.more = more
    this.#tell()
    if (this.#closed) this.#untagged.clear()
    else if (this.#untagged.size > 0 && !this.#tagging) this.#tagged = this.#tag().catch(() => {})
  }

  /** Says what is listed, when it is not what was said last. */
  #tell() {
    const status = this.status()
    const told = JSON.stringify(status)
    if (told === this.#told) return
    this.#told = told
    this.onChange(status)
  }

  /** Done once no file's tags are still being read: for whoever must have them before going on, as a test must. */
  tagged() {
    return this.#tagged
  }

  /**
   * Reads the tags still to be read, some hundreds of files at a time, and
   * says the list again when any turned out other than what was listed. One
   * at a time, behind the list: a folder of thousands is listed at once and
   * its colours come in after. The folder is not read again for it: the
   * files listed are given what was read.
   *
   * A file the system had no answer for (it took too long, the file was not
   * there just then) keeps the tags it had and is asked about again when the
   * folder is next read, a few times and then no more until it changes.
   */
  async #tag() {
    this.#tagging = true
    // What this run asked about: a file left without an answer waits for the next reading of the folder.
    const asked = new Set()
    try {
      for (;;) {
        if (this.#closed) return
        const folder = this.folder
        const batch = [...this.#untagged].filter(([relative]) => !asked.has(relative)).slice(0, TAGS_AT_ONCE)
        if (batch.length === 0) return
        for (const [relative] of batch) asked.add(relative)
        const answers = await this.tags(batch.map(([, file]) => file.path)).catch(() => [])
        if (this.#closed) return
        // Another folder was picked, or this one let go, while they were read: these are not its files.
        if (folder !== this.folder) {
          asked.clear()
          continue
        }
        // The folder cannot be read just now: what came back says nothing of its files, which wait until it is back.
        if (this.error !== null) return
        let news = false
        for (const [at, [relative, file]] of batch.entries()) {
          const waiting = this.#untagged.get(relative)
          const answer = answers[at]
          if (!answer) {
            if (waiting?.changed !== file.changed) continue
            waiting.tries = (waiting.tries ?? 0) + 1
            if (waiting.tries < TAG_TRIES) continue
            // Asked enough: it keeps the tags it had until something about the file changes.
            this.#untagged.delete(relative)
            this.#tags.set(relative, { changed: file.changed, tags: this.#tags.get(relative)?.tags ?? [] })
            continue
          }
          // A file that changed again while it was asked about is asked about once more.
          if (waiting?.changed === file.changed) this.#untagged.delete(relative)
          else asked.delete(relative)
          if (JSON.stringify(this.#tags.get(relative)?.tags ?? []) !== JSON.stringify(answer)) news = true
          this.#tags.set(relative, { changed: file.changed, tags: answer })
        }
        if (!news) continue
        this.files = this.files.map((entry) => {
          const tags = this.#tags.get(this.#under.get(entry.key))?.tags
          return tags === undefined || JSON.stringify(tags) === JSON.stringify(entry.tags) ? entry : { ...entry, tags }
        })
        this.#tell()
      }
    } finally {
      this.#tagging = false
    }
  }
}
