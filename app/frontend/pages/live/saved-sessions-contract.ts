// What the saved sessions (`use-saved-sessions.ts`) are to the rest of the
// page: what their controls and the agent's tools are handed, and what the
// hook and the page's station say to each other. Types only, so that naming
// one of them does not name the hook.

import type { Account, PieceCopy, PieceShare, SavedSummary, SessionLink, SharedSummary } from './saved-sessions'
import type { SilentSound } from './session-audio-files'
import type { RecentFile, ReadFile } from './session-files'
import type { ReadableValue } from './value-store'

/** What the session controls are waiting on, so they can say so and hold their buttons. */
export type SessionBusy = 'signing-in' | 'saving' | 'opening' | 'deleting' | null

/** A session file that was written or opened: its name, where it is when the app can say, and its size. */
export interface SessionFile {
  name: string
  /** The file's path in the desktop app; null in a browser, where it is a copy the session does not stay on. */
  path: string | null
  bytes: number
  /**
   * How it went with the account, for a session that is kept there too:
   * `saved` when the account has this save, `behind` when it could not be
   * given it (`note` says why; it gets it at the next chance), `newer` when
   * the account's copy was saved from somewhere else meanwhile and the person
   * has to choose. Absent for a session that is in no account.
   */
  account?: 'saved' | 'behind' | 'newer'
  /** Something the person should be told: why the account lacks a save, or which carried sounds are silent where a file was opened. */
  note?: string
}

/** A saved session opened from the account. */
export type OpenedSession = SavedSummary & {
  /** Which of the sounds it carries are silent here, and why. */
  note?: string
}

/**
 * The account's copy of the session on the field was saved from somewhere
 * else since this one was opened or last saved here.
 */
export interface NewerSave {
  /** The account's copy as it stands. */
  theirs: SavedSummary
  /** The session here has something that copy lacks: opening theirs loses it. */
  mine: boolean
  /**
   * Another person saved it, and not this account from somewhere else: their
   * name, or null where the server cannot say who. Absent for a save of the
   * account's own. There is one copy of the piece for everyone and theirs
   * went over the one this started from, which only the field still has, so
   * `mine` is true with it whatever has changed here.
   */
  savedBy?: { name: string | null }
  /**
   * The session here was never in the account, and the account has one of
   * its name: taken to be the same session, saved from another machine, for
   * the person to say which stays.
   */
  named?: boolean
}

/** The marks a piece has beside what is in it: the saved session it belongs to, and whether it is as it was saved. */
export interface PieceMarks {
  link: SessionLink | null
  /** Nothing of it would be lost: it is as it was last saved or opened, or a start nobody has touched. */
  saved: boolean
}

/** What the page's station says to the saved sessions (`use-station.ts`). */
export interface SessionsStation {
  /**
   * True while the field holds a main station's piece: this station is a
   * remote. Nothing here reads or writes its saved sessions then, the link
   * stays as it is, and every session control is refused with the line that
   * names the main station. When it turns false this station's own piece is
   * back, and its marks are what they were.
   */
  follows: ReadableValue<boolean>
  /** The main station's name, for that line; null while it has none. */
  main: () => string | null
  /**
   * The marks of the piece this tab put aside when it became a remote, where
   * the page opened on that piece (`readOwnPiece` in `station/station.ts`);
   * null where it kept none.
   */
  own: PieceMarks | null
}

/** What the saved sessions tell the page's station. */
export interface SessionsForStation {
  /**
   * Resolves once nothing is out that could still change the piece or its
   * link: the look at the account made as the page opened, which may bring a
   * newer save, and any save, open or delete. The piece is put aside after it.
   */
  settled: () => Promise<void>
  /** The marks of the piece on the field as they stand. */
  marks: () => PieceMarks
}

/** The session on the field as its file's bytes (`SavedSessions.pieceFile`). */
export interface PieceFile {
  bytes: Uint8Array
  /** Which piece on the field the bytes are of (`Arrangement.piece`): another that took its place is not in them. */
  field: number
  /** The arrangement's change mark the bytes were read at: changes made since are not in them. */
  mark: number
  /** How long one pass of the loop in the bytes is, in seconds. */
  passSec: number
}

export interface SavedSessions {
  /** There is a server to sign in to and save on. */
  available: boolean
  account: Account | null
  /** The account's saved sessions, latest first; empty while signed out. */
  sessions: readonly SavedSummary[]
  /**
   * The pieces other people share with the account, latest first. Null where
   * the server shares none (one from before pieces were shared), while signed
   * out, and until the server has listed them: there is nothing to share
   * with, and nothing to show of sharing, until it is a list.
   */
  shared: readonly SharedSummary[] | null
  /** The ones of `shared` that have not been opened from this account yet. */
  unopened: readonly SharedSummary[]
  /** Where the session on the field is saved, in the account, a file or both; null for one that has never been saved. */
  current: SessionLink | null
  /** The name of the person whose piece is on the field, where it is someone else's; null for a piece of the account's own, and for one saved nowhere. */
  whose: string | null
  /**
   * The piece on the field was someone else's and is no longer shared with
   * the account: `by` is whose it was and `name` what it was called. The
   * field is as it was and saved nowhere in the account, and Save keeps it
   * there under a name. Null again once it is saved, or another piece has the field.
   */
  ended: { by: string; name: string } | null
  /**
   * The piece on the field is someone else's, and the server that answers
   * shares no pieces (the site runs a build from before it did): it cannot be
   * saved over there. The link stays, and `save` with `copy` keeps what is on
   * the field as a piece of the account's own.
   */
  cannotSave: boolean
  /** Sessions can be saved to a file and opened from one here; `keepsPaths` where a file is saved over again by itself. */
  files: { keepsPaths: boolean } | null
  /** Something on the field would be lost by opening another session or starting a new one. */
  unsaved: boolean
  busy: SessionBusy
  signIn: (email: string, password: string) => Promise<Account>
  signOut: () => Promise<void>
  refresh: () => Promise<readonly SavedSummary[]>
  /**
   * Saves the arrangement to the account: over the session on the field, or
   * as a new one when there is none or `copy` is set. `name` renames it.
   * Someone else's piece keeps the name its owner gave it, whatever `name`
   * says. A copy with no `name` is a session of the account's own under the
   * name of the one on the field, or under that name counted on ("Dusk 2")
   * where the account has one of it.
   */
  save: (name?: string, options?: { copy?: boolean }) => Promise<SavedSummary>
  /**
   * The account's copy of the session on the field is not the one this
   * started from: someone saved it from another machine or browser. Null
   * while the two are in step.
   */
  newer: NewerSave | null
  /**
   * Looks at the account's copy of the session on the field. When the account
   * is only missing the last save to the file, it is given it. When the
   * account has a newer save and nothing here has changed, `pull` opens it
   * (and writes it to the session's file); otherwise `newer` says so and the
   * person chooses. Answers with what it did, or null for nothing.
   */
  sync: (options?: { pull?: boolean }) => Promise<'pulled' | 'pushed' | 'newer' | null>
  /** Answers `newer`: `theirs` opens the account's copy in place of this one, `mine` saves this one over it. */
  settle: (keep: 'theirs' | 'mine') => Promise<void>
  /** Opens a session of the account's own, or a piece that is shared with it, by its id. */
  open: (id: number) => Promise<OpenedSession>
  /**
   * The sounds the last session opened here carries that could not be read,
   * each with why: their strokes are silent. Empty when there are none; a
   * save that lands, the next open or a new session empties it. The same
   * list as long as nothing of it changes, so an effect can wait on it.
   */
  silent: readonly SilentSound[]
  /** `silent` in one line, as an agent is told it. Null when there are none. */
  note: string | null
  remove: (id: number) => Promise<void>
  /** Who a session of the account's own is shared with, the first share first. */
  shares: (id: number) => Promise<PieceShare[]>
  /**
   * Shares a session of the account's own with an address. Answers with what
   * the server says of it, which is the same whether or not the address has
   * an account; `shares` lists it from then on.
   */
  share: (id: number, email: string) => Promise<string>
  /** Ends one share of a session of the account's own. */
  endShare: (id: number, share: number) => Promise<void>
  /**
   * Takes a piece that is shared with the account off its list, which ends
   * that share. Where it is the piece on the field, the field stays as a
   * piece saved nowhere, and `ended` says nothing.
   */
  leaveShared: (id: number) => Promise<void>
  /**
   * Copies a piece that is shared with the account as a session of its own,
   * on the server: the piece as it was last saved, and not what is on the
   * field. The copy is listed among `sessions`; the field stays as it is.
   */
  copyShared: (id: number) => Promise<PieceCopy>
  /**
   * Writes the session to a file: over its own, or to one the person picks
   * when it has none or `as` is set, and it is on that file from then on.
   * Null when they cancel. In a browser every save asks, and the session
   * stays where it was: the file is a copy. A session that is in the account
   * too goes there with the same press, and `account` puts one there that is
   * not yet.
   */
  saveFile: (options?: { as?: boolean; account?: boolean }) => Promise<SessionFile | null>
  /**
   * The session on the field as the bytes of its file, written nowhere: what
   * a save to a file would write, with the audio of its takes and of its
   * Local and Library sounds. It is what a playable piece is published as.
   * Nothing about the session changes: it is no save. Throws what to tell
   * the person when a sound that should be in the file has no audio here,
   * since whoever opened the file would not hear it.
   */
  pieceFile: () => Promise<PieceFile>
  /**
   * Opens a session from the file at `path` (one saved or opened here
   * before), or from one the person picks. Null when they cancel.
   */
  openFile: (path?: string) => Promise<SessionFile | null>
  /**
   * Opens a session from already-read `.ambient` file bytes (such as a piece
   * picked in the Pieces browser). Shares the exact decode/swap/relink flow of `openFile`.
   */
  openFileBytes: (file: ReadFile) => Promise<SessionFile>
  /** The files saved or opened lately that are still there, latest first; none in a browser. */
  recentFiles: readonly RecentFile[]
  /** Clears the field, the instrument and the effects: an empty session, saved nowhere yet. Throws when it cannot right now. */
  startNew: () => void
}
