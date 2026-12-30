import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { parseScore, type Score, type StorageLike } from '@kieranklaassen/live-mix'

import { loopLengthAt } from '@/audio/tempo'
import type { Arrangement } from './arrangement'
import type { MadeLibrary } from './made-library'
import {
  SESSION_NAME_LENGTH,
  ServerError,
  SessionConflict,
  ShareEnded,
  fetchTakes,
  isReadableSession,
  keepTakes,
  messageOf,
  noSuchPiece,
  packSession,
  sessionName,
  takesForFile,
  takesFromFile,
  takesIn,
  takesNamedBy,
  unpackSession,
  type Account,
  type SavedLists,
  type SavedSummary,
  type SessionServer,
  type SharedSummary,
  type TakeShelf,
} from './saved-sessions'
import type {
  NewerSave,
  PieceFile,
  PieceMarks,
  SavedSessions,
  SessionBusy,
  SessionFile,
  SessionsForStation,
  SessionsStation,
} from './saved-sessions-contract'
import {
  adoptSoundFiles,
  browserSoundFiles,
  carriedBefore,
  fetchSoundFiles,
  isSavedSoundFile,
  keepSoundFiles,
  readSoundFiles,
  soundFilesIn,
  soundsWithoutFile,
  unreadSoundsNote,
  type CarriedSoundFile,
  type SilentSound,
  type SoundFileHost,
  type SoundToCarry,
} from './session-audio-files'
import { packSessionFile, readSessionFile } from './session-file'
import type { ReadFile, RecentFile, SessionFiles } from './session-files'
import {
  IN_NO_ACCOUNT,
  cutLink,
  keptLink,
  newMark,
  newerSave,
  serverFor,
  storeSessionLink,
  type SessionLink,
} from './session-link'
import { startOf } from './soundcloud/track-text'
import { switchedOffLine } from './station-words'
import { usePieceShares } from './use-piece-shares'

// What the saved sessions are to the rest of the page is declared in a file of its own, which has no
// hook in it, and is still had from here.
export type {
  NewerSave,
  OpenedSession,
  PieceFile,
  PieceMarks,
  SavedSessions,
  SessionBusy,
  SessionFile,
  SessionsForStation,
  SessionsStation,
} from './saved-sessions-contract'

/** The audio files an earlier copy of the session has: its own file, or what the account sent. */
interface EarlierCopy {
  files: readonly unknown[]
  soundFile(uid: string): ArrayBuffer | null
}

/** The audio files a save is to carry: the sounds that have one, and what could be read of them. */
interface Carried {
  sounds: readonly SoundToCarry[]
  read: readonly CarriedSoundFile[]
}

/**
 * What the piece's file is refused with when sounds that belong in it have
 * no audio here: whoever opened the file would hear the piece without them.
 */
export function noAudioFor(names: readonly string[]): string {
  const one = names.length === 1
  const told = names.slice(0, 3).map((name) => `“${name}”`)
  const more = names.length - told.length
  const which =
    more > 0
      ? `${told.join(', ')} and ${more} more`
      : told.length > 1
        ? `${told.slice(0, -1).join(', ')} and ${told[told.length - 1]}`
        : told[0]
  return `The piece's file carries the audio of its sounds, and ${which} ${one ? 'has' : 'have'} none here. Open the folder ${one ? 'it is' : 'they are'} in, or take ${one ? 'it' : 'them'} out of the piece, and try again.`
}

/**
 * What the piece's file is refused with when recordings that belong in it
 * are not in this browser any more: their strokes would be silent for
 * whoever opened the file.
 */
export function noRecordingFor(names: readonly string[]): string {
  const one = names.length === 1
  const told = names.slice(0, 3).map((name) => `“${name}”`)
  const more = names.length - told.length
  const which =
    more > 0
      ? `${told.join(', ')} and ${more} more`
      : told.length > 1
        ? `${told.slice(0, -1).join(', ')} and ${told[told.length - 1]}`
        : told[0]
  return `The piece's file carries its recordings, and ${which} ${one ? 'is' : 'are'} not in this browser any more. Take ${one ? 'it' : 'them'} out of the piece and try again.`
}

/** What a session that has never been saved is called, in the file it is first saved to. */
const UNTITLED = 'Untitled'
/** What a save says when the session it was asked of has left the field before it could be read. */
const LEFT_BEFORE_SAVING = 'The session was not saved: another took its place on the field first.'
/** What a newer save that was coming by itself is refused with, when the session here has been changed meanwhile. */
const CHANGED_BEFORE_OPENING = 'The session here was changed before the newer save could take its place.'
/** What an open says when another session has taken the field since it was asked for. */
const LEFT_BEFORE_OPENING = 'The session was not opened: another took its place on the field first.'
/** What a save to the account is refused with while the piece has no name there. */
const NAME_IT = 'Give the session a name to save it under.'
/** What a save of someone else's piece is refused with where the server shares no pieces: one from before it did. */
export const SERVER_SHARES_NONE =
  'This server cannot save a piece that is shared with you. Save a copy keeps it in your own account.'
/** A save of someone else's piece, refused where the server shares no pieces. */
class SharesNone extends Error {
  constructor() {
    super(SERVER_SHARES_NONE)
  }
}
/**
 * The revision of a link that was stored with none and has since turned out
 * to be another kind of piece to the account that is signed in: no save has
 * this count, so the piece is taken as saved since, and the next save asks.
 */
const NO_SAVE_KNOWN = -1
/** No sound is silent: one list, so that saying so again changes nothing. */
const NO_SILENT_SOUNDS: readonly SilentSound[] = []
/** What the person is told of the sounds that could not be read. */
const silentSounds = (unread: readonly SilentSound[]): readonly SilentSound[] =>
  unread.length === 0 ? NO_SILENT_SOUNDS : unread.map(({ name, why }) => ({ name, why }))

interface UseSavedSessionsOptions {
  /** The account's server: the Rails app behind the page, or in the desktop app its shell's way to it; null in the static build. */
  server: SessionServer | null
  /** The server has answered at some time; false where it has not yet (the desktop app before it has seen its server). */
  reachable?: boolean
  /** Where a session is written as a file and read from one; null where there is nowhere to. */
  files?: SessionFiles | null
  /** Who the page was served to; null when signed out. */
  account: Account | null
  arrangement: Arrangement
  made: MadeLibrary
  /** The takes recorded in this browser: their audio goes to the account with a session that uses them. */
  takes: TakeShelf
  storage: StorageLike | null
  /**
   * Puts a score in place of the arrangement on the field, or an empty one
   * for null. Throws what to tell the person when it cannot (this browser
   * cannot play it, a take is being recorded); nothing has changed then.
   */
  swap: (score: Score | null) => void
  /** Before the arrangement is read for a save: whatever is still on its way into it (a plug-in's own state). */
  beforeSave?: () => Promise<void>
  /** Signed in or out: what the server hands the page (the library) is out of date. */
  onAccountChange?: () => void
  /**
   * The audio files of Local and Library sounds, which a session file carries:
   * where each is listed now, how one is fetched, and how one is decoded when
   * a file brings it. What is left out is as a browser does it by itself
   * (`browserSoundFiles`).
   */
  soundFiles?: Partial<SoundFileHost>
  /** The page's station, where it has one. */
  station?: SessionsStation | null
  /**
   * Tells the autosave which link the piece on the field goes with
   * (`setStoredMark` of `useArrangement`): the link's mark while the piece
   * is someone else's, null otherwise, and `now` when the piece is to be
   * written at once: with a mark the link has just been given, or without
   * the one it has just dropped.
   */
  setStoredMark?: (mark: string | null, now?: boolean) => void
}

/** The saved session a save goes over, as the link on the field has it. */
type Over = Pick<SessionLink, 'revision' | 'account' | 'shared'> & { id: number }

/**
 * `name`, or where `taken` has it, the name with the first count after it
 * that is free ("Dusk 2", then "Dusk 3"), cut to make room for the count:
 * what the server calls a copy it makes itself (`name_free_for` in `arrangement.rb`).
 */
function freeName(name: string, taken: readonly string[]): string {
  if (!taken.includes(name)) return name
  for (let count = 2; ; count += 1) {
    const tail = ` ${count}`
    const counted = `${startOf(name, SESSION_NAME_LENGTH - tail.length).trimEnd()}${tail}`
    if (!taken.includes(counted)) return counted
  }
}

/** True while the field holds something a person made: a stroke, a sound, or an edit that can be undone. */
function touched(arrangement: Arrangement): boolean {
  const { strokes, sounds, canUndo } = arrangement.snapshot
  return strokes.length > 0 || sounds.length > 0 || canUndo
}

/**
 * Signing in, and the sessions saved to the account. The arrangement on the
 * field stays where it always was, in this browser; this keeps track of which
 * saved session it belongs to and whether it has changed since.
 */
export function useSavedSessions({
  server,
  reachable = true,
  files = null,
  account: servedAccount,
  arrangement,
  made,
  takes,
  storage,
  swap,
  beforeSave,
  onAccountChange,
  soundFiles,
  station = null,
  setStoredMark,
}: UseSavedSessionsOptions): SavedSessions & SessionsForStation {
  const [account, setAccount] = useState<Account | null>(servedAccount)
  const [sessions, setSessions] = useState<readonly SavedSummary[]>([])
  // What other people share with the account, and whether the server has said that it shares no pieces at all.
  const [shared, setShared] = useState<readonly SharedSummary[] | null>(null)
  const [sharesNone, setSharesNone] = useState(false)
  const sharedRef = useRef(shared)
  const sharesNoneRef = useRef(sharesNone)
  const [ended, setEnded] = useState<SavedSessions['ended']>(null)
  const [busy, setBusy] = useState<SessionBusy>(null)
  // A page that opened on the piece its tab put aside as a remote has that piece's marks, which were put
  // aside with it: the link the browser keeps may be another tab's by now.
  const own = station?.own ?? null
  const [link, setLink] = useState<SessionLink | null>(() => {
    const kept = own ? own.link : keptLink(storage)
    if (!kept) return null
    // A link to what this build cannot reach is none: an account with no server, a file with no way to it.
    const id = server ? kept.id : null
    const file = files?.keepsPaths ? kept.file : null
    if (id === null && file === null) return null
    return { ...kept, id, file, ...(id === null ? { shared: null, mark: null } : {}) }
  })
  const linkRef = useRef(link)
  // The id of the account that answers: whoever the page was served to or signed in as, and since then
  // whoever a list or a piece that is gone was answered as. Another tab of the browser may have signed in.
  const whoRef = useRef(servedAccount?.id ?? null)
  const setStoredMarkRef = useRef(setStoredMark)
  setStoredMarkRef.current = setStoredMark
  // The autosave is told the link's mark: one is there while the piece on the field is someone else's.
  useEffect(() => setStoredMarkRef.current?.(linkRef.current?.mark ?? null), [])
  // The arrangement's edit mark when it last matched what was saved, or when
  // it was put on the field. The page opens with nothing to undo, so that is
  // mark 0, unless the session had changes the last visit left unsaved, or
  // has never been saved at all: then nothing matches. A piece put aside says itself whether it matched.
  const savedMarkRef = useRef<number>((own ? own.saved : link && !link.edited) ? 0 : Number.NaN)
  // With no link: the field holds something that was neither opened nor started just now.
  const loose = useCallback(
    () => touched(arrangement) && arrangement.editMark !== savedMarkRef.current,
    [arrangement],
  )
  const [isLoose, setLoose] = useState(loose)
  const swapRef = useRef(swap)
  swapRef.current = swap
  const beforeSaveRef = useRef(beforeSave)
  beforeSaveRef.current = beforeSave
  const onAccountChangeRef = useRef(onAccountChange)
  onAccountChangeRef.current = onAccountChange
  const takesRef = useRef(takes)
  takesRef.current = takes
  const soundFilesRef = useRef(soundFiles)
  soundFilesRef.current = soundFiles
  const accountRef = useRef(account)
  accountRef.current = account
  const sessionsRef = useRef(sessions)
  sessionsRef.current = sessions
  const busyRef = useRef(busy)
  busyRef.current = busy
  const [newer, setNewer] = useState<NewerSave | null>(null)
  const [silent, setSilent] = useState<readonly SilentSound[]>(NO_SILENT_SOUNDS)
  const note = useMemo(() => unreadSoundsNote(silent), [silent])
  // Of the audio files the session last opened from the account came with, the ones that could
  // not be read here, as they came: the session's file is given them all the same.
  const unreadRef = useRef<EarlierCopy | null>(null)
  // Counts the sessions that have taken the field: a new one, one opened. A save that was out
  // while another came is not the save of what is on the field now.
  const fieldRef = useRef(0)
  // The save that is out, to the account or to the session's file, if one is.
  const savingRef = useRef<Promise<unknown> | null>(null)
  // The station is a remote: the piece on the field is a main station's, and none of this is about it.
  const follows = station?.follows ?? null
  const mainRef = useRef(station?.main)
  mainRef.current = station?.main
  /** Throws the line every session control is refused with while the station is a remote. */
  const requireOwnPiece = useCallback(() => {
    if (follows?.get()) throw new Error(switchedOffLine('session', mainRef.current?.() ?? null))
  }, [follows])
  // Whether this station's own piece was as it was saved when it was put aside.
  const asSavedRef = useRef(false)
  // Everything that is out and could still change the piece or its link: what `settled` waits for.
  const outRef = useRef(new Set<Promise<unknown>>())
  const out = useCallback(<T,>(asked: Promise<T>): Promise<T> => {
    outRef.current.add(asked)
    const done = () => void outRef.current.delete(asked)
    asked.then(done, done)
    return asked
  }, [])
  const settled = useCallback(async () => {
    while (outRef.current.size > 0) await Promise.allSettled([...outRef.current])
  }, [])
  const marks = useCallback(
    (): PieceMarks => ({ link: linkRef.current, saved: !touched(arrangement) || arrangement.editMark === savedMarkRef.current }),
    [arrangement],
  )
  // True while a session is put on the field from here: one opened, or a new one.
  const swappingRef = useRef(false)
  const swapIn = useCallback((score: Score | null) => {
    swappingRef.current = true
    try {
      swapRef.current(score)
    } finally {
      swappingRef.current = false
    }
  }, [])

  /** The one place the link changes: state, the ref the callbacks read, and storage. */
  const relink = useCallback(
    (next: SessionLink | null) => {
      const before = linkRef.current?.mark ?? null
      linkRef.current = next
      setLink(next)
      storeSessionLink(storage, next)
      // The piece the browser keeps says which link it goes with, and is written anew for a mark just given
      // and for one just dropped, which the next start would take for someone else's piece beside this link:
      // after the link, so that what a restart in between finds is a link without its piece, which it drops.
      const mark = next?.mark ?? null
      if (mark !== before) setStoredMarkRef.current?.(mark, true)
    },
    [storage],
  )

  /** What is shared with the account, as the server listed it or as it is known to have changed since. */
  const sharing = useCallback((rows: readonly SharedSummary[] | null, none: boolean) => {
    sharedRef.current = rows
    sharesNoneRef.current = none
    setShared(rows)
    setSharesNone(none)
  }, [])

  /** The arrangement as it stands is what was saved (or, with no link, is a fresh start). */
  const markSaved = useCallback(
    (mark: number) => {
      savedMarkRef.current = mark
      setLoose(loose())
      const current = linkRef.current
      const edited = arrangement.editMark !== mark
      if (current && current.edited !== edited) relink({ ...current, edited })
    },
    [arrangement, loose, relink],
  )

  useEffect(
    () =>
      arrangement.onChange(() => {
        // A change to a main station's piece says nothing of this station's own.
        if (follows?.get()) return
        setLoose(loose())
        const current = linkRef.current
        if (!current) return
        const edited = arrangement.editMark !== savedMarkRef.current
        if (current.edited !== edited) relink({ ...current, edited })
      }),
    [arrangement, follows, loose, relink],
  )

  // Into control mode and out of it. Going in, the piece has just been put aside: whether it was as
  // it was saved is kept. Coming out, it is back on the field with a history of its own, so
  // the mark it is held against is taken anew, and the link, which nothing touched meanwhile, goes back
  // to the browser, where another tab may have written its own.
  useEffect(
    () =>
      follows?.subscribe(() => {
        if (follows.get()) {
          asSavedRef.current = arrangement.editMark === savedMarkRef.current
          // Another piece has the field: an open or a save still out is not of what is there now.
          fieldRef.current += 1
          return
        }
        savedMarkRef.current = asSavedRef.current ? arrangement.editMark : Number.NaN
        setLoose(loose())
        storeSessionLink(storage, linkRef.current)
      }),
    [arrangement, follows, loose, storage],
  )

  // Whenever the server hands the page its props again, they say who is signed
  // in: after signing in or out here, and in development, where signing out
  // is followed by the server signing the owner straight back in.
  useEffect(() => {
    setAccount(servedAccount)
    whoRef.current = servedAccount?.id ?? null
  }, [servedAccount])

  // Counts the times the lists were let go of: a list that is answered after the person signed out is nobody's.
  const eraRef = useRef(0)

  /** The lists go, and so does any question about the account's copy. */
  const forget = useCallback(() => {
    eraRef.current += 1
    setSessions([])
    sharing(null, false)
    setNewer(null)
    setEnded(null)
  }, [sharing])

  /** Signed out, by the person or by the server. */
  const signedOut = useCallback(() => {
    setAccount(null)
    whoRef.current = null
    forget()
  }, [forget])

  /** An account that has no such piece says which account it is: another may have signed in, in another tab. */
  const answeredAs = useCallback((error: unknown) => {
    const by = noSuchPiece(error)?.by ?? null
    if (by !== null) whoRef.current = by
  }, [])

  /** The piece on the field is in no account any more: its link is cut, and what is on the field would be lost. */
  const cut = useCallback(
    (link: SessionLink) => {
      setNewer(null)
      relink(cutLink(link))
      savedMarkRef.current = Number.NaN
      setLoose(loose())
    },
    [loose, relink],
  )

  /**
   * A piece that was someone else's is no longer shared with the account:
   * the share ended, the piece is gone, or the person took it off their list.
   * Where it is the piece on the field, the field stays as it is and its
   * link to the piece is cut. `say` is set where it was not the person's own
   * doing, for `ended` to tell them. Answers whether it was that piece.
   */
  const unshared = useCallback(
    (id: number | null, say: boolean): boolean => {
      const link = linkRef.current
      // A remote's own piece is put aside, link and all.
      if (id === null || !link?.shared || link.id !== id || follows?.get()) return false
      setEnded(say ? { by: link.shared.by, name: link.name } : null)
      cut(link)
      return true
    },
    [cut, follows],
  )

  /**
   * A request the server refused for want of a sign-in means the sign-in has
   * lapsed, and one it refused because a share ended means that of whichever
   * piece was asked for: each is seen to here, once, whatever was asked.
   */
  const asking = useCallback(
    <T,>(what: SessionBusy, ask: () => Promise<T>): Promise<T> => {
      const asked = (async () => {
        // Reading the list holds nothing up.
        if (what !== null) setBusy(what)
        try {
          return await ask()
        } catch (error) {
          if (error instanceof ServerError && error.status === 401 && what !== 'signing-in') signedOut()
          if (error instanceof ShareEnded) unshared(error.id, true)
          answeredAs(error)
          throw error
        } finally {
          if (what !== null) setBusy(null)
        }
      })()
      return what === null ? asked : out(asked)
    },
    [answeredAs, out, signedOut, unshared],
  )

  const requireServer = useCallback((): SessionServer => {
    if (!server) throw new Error('This build has no server to save on: the session is kept in this browser.')
    return server
  }, [server])

  /**
   * Aims the link at the account that answered, where that is not the one
   * the piece was opened or saved under, or the link names none: the piece is
   * what that account's lists say it is. One of its own, or one shared with
   * it, stays linked at the save the link was stored with, never the list's.
   * One in neither list is no piece of that account's: the field stays,
   * saved nowhere there, and nothing is said of a share.
   */
  const aim = useCallback(
    (lists: SavedLists) => {
      const link = linkRef.current
      const who = lists.account
      // A remote's own piece is put aside, link and all.
      if (who === null || !link || link.id === null || link.account === who || follows?.get()) return
      const theirs = lists.shared?.find((entry) => entry.id === link.id)
      if (!theirs && !lists.own.some((entry) => entry.id === link.id)) return cut(link)
      const whose = theirs ? { by: theirs.by } : null
      // Another kind of piece to this account than to the one before it: someone else's now, or its own now.
      const crossed = (whose === null) !== (link.shared === null)
      relink({
        ...link,
        account: who,
        shared: whose,
        revision: crossed && link.revision === null ? NO_SAVE_KNOWN : link.revision,
        // Someone else's piece under this account has a mark of its own, which the piece the browser keeps is written with.
        mark: whose === null ? null : newMark(),
      })
    },
    [cut, follows, relink],
  )

  /** Reads what the account holds, its own sessions and what is shared with it, and aims the link by it. */
  const read = useCallback(async (): Promise<SavedLists> => {
    const asked = linkRef.current?.id ?? null
    const era = eraRef.current
    const lists = await asking(null, () => requireServer().list())
    // Signed out since it was asked for: nothing of it is taken, and whoever asked is still answered.
    if (eraRef.current !== era) return lists
    setSessions(lists.own)
    // No list of shared pieces at all is a server from before pieces were shared.
    sharing(lists.shared, lists.shared === null)
    whoRef.current = lists.account
    // A list asked for before the field's piece was the saved session it is now says nothing of that one:
    // one saved for the first time since is on no list that was made before it.
    if ((linkRef.current?.id ?? null) === asked) aim(lists)
    return lists
  }, [aim, asking, requireServer, sharing])

  const refresh = useCallback(async () => (await read()).own, [read])

  /**
   * Before the piece on the field is saved: another account may be signed in
   * than the one its link names, and the piece is asked for as what it is to
   * that one. Where the lists cannot be read now the link stays, and the
   * server refuses what is no piece of the account that asks.
   */
  const aimed = useCallback(async () => {
    const link = linkRef.current
    const who = whoRef.current
    if (who === null || !link || link.id === null || link.account === who) return
    await read().catch(() => {})
  }, [read])

  /** A save landed: its row is the first of the list it is on, and says that this account saved it. */
  const landed = useCallback(
    (saved: SavedSummary, theirs: boolean) => {
      // Who saved it is said only where the server says it at all.
      const by = (before: SavedSummary | undefined) =>
        before?.savedBy === undefined ? {} : { savedBy: { name: accountRef.current?.name ?? null, you: true } }
      if (!theirs) {
        setSessions((rows) => {
          const before = rows.find((entry) => entry.id === saved.id)
          return [{ ...before, ...saved, ...by(before) }, ...rows.filter((entry) => entry.id !== saved.id)]
        })
        return
      }
      const rows = sharedRef.current
      const before = rows?.find((entry) => entry.id === saved.id)
      if (!rows || !before) return
      sharing([{ ...before, ...saved, ...by(before) }, ...rows.filter((entry) => entry !== before)], false)
    },
    [sharing],
  )

  /** The audio files of the Local and Library sounds a save needs, read as they are where they can be. */
  const readCarried = useCallback(
    async (serialized: string): Promise<Carried> => {
      const sounds = soundFilesIn(parseScore(serialized), made)
      return { sounds, read: await readSoundFiles(sounds, { ...browserSoundFiles, ...soundFilesRef.current }) }
    },
    [made],
  )

  /**
   * Puts what was read of the arrangement in the account: over the session
   * `over` names, which the server refuses when it has been saved from
   * somewhere else since its revision (`newer` then says so), or as a new one.
   */
  const push = useCallback(
    async (
      plain: SessionServer,
      serialized: string,
      name: string,
      { over = null, carried, field = fieldRef.current }: { over?: Over | null; carried?: Carried; field?: number } = {},
    ): Promise<SavedSummary> => {
      // Which of two saves stays is asked of the session this save is of, and of no other: once
      // another has taken the field, neither the question nor its being settled is that one's.
      const onField = () => fieldRef.current === field
      // Set where the save goes over someone else's piece.
      const theirs = over?.shared ? over : null
      // A server from before pieces were shared has no way to take a save of such a piece.
      if (theirs && sharesNoneRef.current) throw new SharesNone()
      const target = serverFor(plain, over)
      let saved: SavedSummary
      try {
        // The audio of its takes goes first: the session is saved once the account has it. Someone
        // else's account keeps a take from here only under a uid of the take's own.
        const kept = await keepTakes(target, takesRef.current, takesIn(parseScore(serialized), made), {
          theirs: theirs !== null,
        })
        // So do the audio files of its Local and Library sounds, as they are. One that cannot be read
        // here now keeps the file the account's copy names for it.
        const { sounds, read } = carried ?? (await readCarried(serialized))
        const files = await keepSoundFiles(target, sounds, read, async () =>
          over === null ? [] : (await target.open(over.id)).files,
        )
        const packed = { ...packSession(serialized, made, kept), ...(files === null ? {} : { files }) }
        try {
          saved = await target.save({
            ...(over === null ? {} : { id: over.id, ...(over.revision == null ? {} : { revision: over.revision }) }),
            name,
            ...packed,
          })
        } catch (error) {
          if (error instanceof SessionConflict && onField()) setNewer(newerSave(error.theirs, true, theirs !== null))
          // Deleted from the account meanwhile (in another browser): it is saved afresh. Only a piece of the
          // account's own is, and only where the account that has no such piece is the one it was saved under.
          const gone = noSuchPiece(error)
          if (!gone || over === null || theirs || gone.by !== over.account) throw error
          saved = await target.save({ name, ...packed })
        }
      } catch (error) {
        // Someone else's piece is never saved afresh, wherever in the save the server had no such piece.
        const gone = noSuchPiece(error)
        if (!theirs || !gone) throw error
        // A server that names no account is one from before pieces were shared: the piece is not gone, and it cannot be saved there.
        if (gone.by === null) {
          sharing(null, true)
          throw new SharesNone()
        }
        // The account the piece was opened under has it no longer: its share ended, by another name.
        if (gone.by === theirs.account) throw new ShareEnded(messageOf(error), theirs.id)
        throw error
      }
      if (onField()) {
        setNewer(null)
        setEnded(null)
      }
      landed(saved, theirs !== null)
      return saved
    },
    [landed, made, readCarried, sharing],
  )

  /**
   * A copy under the name of the session on the field, as a session of the
   * account's own: under that name where the account has none of it, and
   * otherwise counted on. A name the server answers as taken after all (saved
   * from another browser since the list was read) is counted on once more.
   */
  const pushCopy = useCallback(
    async (plain: SessionServer, serialized: string, name: string, options: { carried?: Carried; field?: number }) => {
      const names = (rows: readonly SavedSummary[]) => rows.map((row) => row.name)
      const called = freeName(name, names(sessionsRef.current))
      try {
        return await push(plain, serialized, called, options)
      } catch (error) {
        if (!(error instanceof ServerError && error.status === 422)) throw error
        const listed = await refresh().catch(() => null)
        if (!listed?.some((row) => row.name === called)) throw error
        return push(plain, serialized, freeName(name, names(listed)), options)
      }
    },
    [push, refresh],
  )

  /**
   * The audio files a save carries. A sound that cannot be read now (one from
   * a folder, after a restart, before the folder is opened again) keeps the
   * audio the session's file at `path` has for it: a save never takes out of
   * the session what only that file still has. `sent` is what the account
   * sent for such sounds, which comes before what the file had.
   */
  const carriedForFile = useCallback(
    async (serialized: string, path: string | null, sent: EarlierCopy | null = null): Promise<Carried> => {
      const carried = await readCarried(serialized)
      const { sounds } = carried
      let { read } = carried
      if (sent) read = [...read, ...carriedBefore(soundsWithoutFile(sounds, read), sent)]
      const missing = soundsWithoutFile(sounds, read)
      if (missing.length === 0 || path === null || !files) return { sounds, read }
      try {
        const earlier = await files.open(path)
        if (!earlier) return { sounds, read }
        return { sounds, read: [...read, ...carriedBefore(missing, await readSessionFile(earlier.bytes))] }
      } catch {
        // No file there any more, or not one that can be read: those sounds go without.
        return { sounds, read }
      }
    },
    [files, readCarried],
  )

  const signIn = useCallback(
    async (address: string, password: string) => {
      const signedIn = await asking('signing-in', () => requireServer().signIn(address, password))
      setAccount(signedIn)
      whoRef.current = signedIn.id
      onAccountChangeRef.current?.()
      return signedIn
    },
    [asking, requireServer],
  )

  const signOut = useCallback(async () => {
    await asking(null, () => requireServer().signOut())
    signedOut()
    onAccountChangeRef.current?.()
  }, [asking, requireServer, signedOut])

  const save = useCallback(
    async (name?: string, options: { copy?: boolean } = {}) => {
      requireOwnPiece()
      const target = requireServer()
      // The session this save is asked of, as the field counts them.
      const field = fieldRef.current
      for (let again = false; ; again = true) {
        // Asked for again while a save is out (the key, pressed twice): it starts from what that
        // save leaves, or the account would take the first for a save from somewhere else. Another
        // that waited may go out while the link is aimed, so the wait is looked at again after it:
        // nothing is waited for between the last look and this save being the one that is out.
        do {
          while (savingRef.current) await savingRef.current.catch(() => {})
          await aimed()
        } while (savingRef.current)
        // The station became a remote while this one waited its turn: the piece on the field is a
        // main station's, and the line says where sessions are saved.
        requireOwnPiece()
        // Another session took the field while this one waited its turn: the name, or the copy,
        // was asked of the one that left, and is not given to the one that came.
        if (fieldRef.current !== field) throw new Error(LEFT_BEFORE_SAVING)
        const current = linkRef.current
        const over = options.copy || current?.id == null ? null : { ...current, id: current.id }
        // Asked once more of an account that has no such piece: nothing goes there under a name nobody gave.
        if (again && over === null && name === undefined) throw new Error(NAME_IT)
        // Someone else's piece keeps the name its owner gave it.
        const wanted = sessionName(over?.shared ? over.name : (name ?? current?.name ?? ''))
        if (!wanted) throw new Error(NAME_IT)
        const saving = asking('saving', async () => {
          await beforeSaveRef.current?.()
          // Another session took the field while that was waited for: what would be read now is not
          // the one this save was asked of, and would go over it.
          if (fieldRef.current !== field) throw new Error(LEFT_BEFORE_SAVING)
          // Read together: edits made while the requests are out are not in it.
          const mark = arrangement.editMark
          const serialized = arrangement.serialize()
          // A sound that cannot be read here keeps the audio the session's own file has for it.
          const carried = await carriedForFile(serialized, current?.file ?? null)
          // A copy nobody named takes the name of the one on the field, or the next one that is free.
          const saved =
            options.copy && name === undefined
              ? await pushCopy(target, serialized, wanted, { carried, field })
              : await push(target, serialized, wanted, { over, carried, field })
          // Another session took the field while the request was out: the account has this save, and the field is not it.
          if (fieldRef.current !== field) return saved
          setSilent(NO_SILENT_SOUNDS)
          const file = options.copy ? null : (current?.file ?? null)
          if (file !== null && current) {
            // On a file too, which this did not write: the account has what is on the field, and the
            // session is as much changed since its file was written as it was.
            const now = linkRef.current ?? current
            relink({ ...now, id: saved.id, revision: saved.revision, behind: false, account: whoRef.current })
            return saved
          }
          // A copy is a session of the account's own; the file, if it has one, stays the first one's.
          relink({
            id: saved.id,
            file,
            name: saved.name,
            edited: false,
            revision: saved.revision,
            behind: false,
            account: whoRef.current,
            shared: over?.shared ?? null,
            mark: over?.shared ? over.mark : null,
          })
          markSaved(mark)
          return saved
        })
        savingRef.current = saving
        try {
          return await saving
        } catch (error) {
          // Answered by another account than the one the piece was saved under, which has no such piece:
          // nothing was saved afresh. The save is asked once more, of what the piece is to that account.
          const by = noSuchPiece(error)?.by ?? null
          const elsewhere = by !== null && by !== over?.account
          if (again || over === null || !elsewhere) throw error
        } finally {
          if (savingRef.current === saving) savingRef.current = null
        }
      }
    },
    [aimed, arrangement, asking, carriedForFile, markSaved, push, pushCopy, relink, requireOwnPiece, requireServer],
  )

  const openPiece = useCallback(
    // `whose` is set for someone else's piece. `lost` is asked just before the field is taken, by an open
    // nobody pressed for: true leaves the field alone.
    async (id: number, whose: SessionLink['shared'], lost?: () => boolean) => {
      requireOwnPiece()
      const target = serverFor(requireServer(), { id, shared: whose })
      const field = fieldRef.current
      return asking('opening', async () => {
        const saved = await target.open(id)
        if (!isReadableSession(saved)) {
          throw new Error('This saved session cannot be read by this version of the app.')
        }
        // Its takes come first: the strokes that use them have something to play.
        const moved = await fetchTakes(target, takesRef.current, saved.takes, takesNamedBy(saved))
        // The audio files it carries are kept here as takes, as those of a session file are. A sound
        // of the library this page has is that sound already, and stays one.
        const host = { ...browserSoundFiles, ...soundFilesRef.current }
        const carried = saved.files.filter(
          (entry) => isSavedSoundFile(entry) && !(entry.sampleId > 0 && host.listed(entry.sampleId)?.name === entry.name),
        )
        const soundFile = await fetchSoundFiles(target, carried)
        const brought = await adoptSoundFiles(
          { score: saved.score, made: saved.made, files: carried, soundFile },
          takesRef.current,
          host.decode,
          moved,
        )
        // Another session took the field while this one was fetched: the later one stays, with what was done on it.
        // Asked before its made sounds are taken into the library: one that is not opened leaves none there.
        if (fieldRef.current !== field) throw new Error(LEFT_BEFORE_OPENING)
        if (lost?.()) throw new Error(CHANGED_BEFORE_OPENING)
        const score = unpackSession({ ...saved, ...brought }, made, brought.moved)
        swapIn(score)
        fieldRef.current += 1
        setNewer(null)
        setEnded(null)
        const unread = unreadSoundsNote(brought.unread)
        setSilent(silentSounds(brought.unread))
        const silent = new Map(brought.unread.map(({ uid }) => [uid, soundFile(uid)]))
        unreadRef.current =
          silent.size === 0
            ? null
            : {
                files: carried.filter((entry) => isSavedSoundFile(entry) && silent.has(entry.uid)),
                soundFile: (uid) => silent.get(uid) ?? null,
              }
        // Someone else's piece has taken the field: its link has a mark of its own, which the piece the browser keeps is written with.
        relink({
          id: saved.id,
          file: null,
          name: saved.name,
          edited: false,
          revision: saved.revision,
          behind: false,
          account: whoRef.current,
          shared: whose,
          mark: whose ? newMark() : null,
        })
        markSaved(arrangement.editMark)
        // Opened from this account now, as the server has it from here on.
        const rows = sharedRef.current
        if (whose && rows?.some((row) => row.id === id && !row.opened)) {
          sharing(rows.map((row) => (row.id === id ? { ...row, opened: true } : row)), false)
        }
        return {
          id: saved.id,
          name: saved.name,
          updatedAt: saved.updatedAt,
          revision: saved.revision,
          ...(unread ? { note: unread } : {}),
        }
      })
    },
    [arrangement, asking, made, markSaved, relink, requireOwnPiece, requireServer, sharing, swapIn],
  )

  const open = useCallback(
    async (id: number) => {
      requireOwnPiece()
      // Whose it is, by the account's lists: a piece on neither, where the server may share some, has them read again.
      const among = (own: readonly SavedSummary[], theirs: readonly SharedSummary[] | null) => {
        const row = theirs?.find((entry) => entry.id === id)
        return row ? { by: row.by } : own.some((entry) => entry.id === id) || sharesNoneRef.current ? null : undefined
      }
      let whose = among(sessionsRef.current, sharedRef.current)
      if (whose === undefined) {
        const lists = await read().catch(() => null)
        whose = lists ? among(lists.own, lists.shared) : undefined
      }
      return openPiece(id, whose ?? null)
    },
    [openPiece, read, requireOwnPiece],
  )

  const remove = useCallback(
    async (id: number) => {
      requireOwnPiece()
      const target = requireServer()
      await asking('deleting', async () => {
        try {
          await target.remove(id)
        } catch (error) {
          // Already gone is what was asked for.
          if (!(error instanceof ServerError && error.status === 404)) throw error
        }
      })
      setSessions((listed) => listed.filter((entry) => entry.id !== id))
      // What is on the field stays; it is no longer a session of the account, though its file is still its file.
      const current = linkRef.current
      if (current?.id !== id) return
      setNewer(null)
      if (current.file !== null) return relink({ ...current, id: null, revision: null, behind: false })
      relink(null)
      // Saved nowhere now: what is on the field would be lost.
      savedMarkRef.current = Number.NaN
      setLoose(loose())
    },
    [asking, loose, relink, requireOwnPiece, requireServer],
  )

  // The files saved or opened lately, as the shell last listed them.
  const [recentFiles, setRecentFiles] = useState<readonly RecentFile[]>([])
  const readRecent = useCallback(() => {
    void files?.recent().then(setRecentFiles, () => {})
  }, [files])
  useEffect(readRecent, [readRecent])

  const requireFiles = useCallback((): SessionFiles => {
    if (!files) throw new Error('This build cannot save a session to a file: it is kept in this browser.')
    return files
  }, [files])

  /** The bytes of a session file for what was read of the arrangement. */
  const fileBytes = useCallback(
    async (
      serialized: string,
      name: string,
      carried: readonly CarriedSoundFile[],
      // `whole` refuses a file that would leave a take out, naming it by the names given; a save writes one all the same.
      { whole }: { whole?: ReadonlyMap<number, string> } = {},
    ): Promise<Uint8Array> => {
      // The audio of its takes goes into the file with it.
      const bundle = takesForFile()
      const wanted = takesIn(parseScore(serialized), made)
      const kept = await keepTakes(bundle.server, takesRef.current, wanted)
      if (whole) {
        const here = new Set(kept.map((take) => take.sampleId))
        const lost = wanted.filter((sampleId) => !here.has(sampleId))
        if (lost.length > 0) {
          throw new Error(noRecordingFor(lost.map((sampleId) => whole.get(sampleId) ?? 'A recording a made sound plays')))
        }
      }
      // So do the audio files of its Local and Library sounds, as they are.
      return packSessionFile({ name, ...packSession(serialized, made, kept), files: carried }, bundle.audio)
    },
    [made],
  )

  /**
   * Gives the account what was just written to the session's file. Whatever
   * goes wrong, the file has the save: the link says the account is behind,
   * and the answer says why in words for the person.
   */
  const pushAfterFile = useCallback(
    async (
      serialized: string,
      fileName: string,
      // `over` is the session of the account the file's save goes over as well; null for its first save there.
      { over, carried }: { over: Over | null; carried?: Carried },
    ): Promise<Pick<SessionFile, 'account' | 'note'>> => {
      if (!server) return {}
      const field = fieldRef.current
      // The link of the session this save is of: none once another has taken the field.
      const linkNow = () => (fieldRef.current === field ? linkRef.current : null)
      try {
        if (over === null) {
          // Its first save to the account. One of its name there is most likely this session,
          // saved from another machine: neither goes over the other until the person says which.
          const listed = await refresh().catch(() => sessionsRef.current)
          const theirs = listed.find((entry) => entry.name === (sessionName(fileName) ?? UNTITLED))
          if (theirs) {
            // Asked of this session only: a file opened meanwhile is not the one of that name.
            if (fieldRef.current === field) setNewer({ theirs, mine: true, named: true })
            return { account: 'newer' }
          }
        }
        // The account keeps the name it has for it: two machines may call their files differently.
        // A list that was not read yet (the app opened while the account was away) is read for it now.
        // Someone else's piece is among what is shared with the account, and its name is its owner's.
        const nameThere = (own: readonly SavedSummary[], theirs: readonly SharedSummary[] | null) =>
          (over?.shared ? (theirs ?? []) : own).find((entry) => entry.id === over?.id)?.name
        let there = nameThere(sessionsRef.current, sharedRef.current)
        if (there === undefined && over !== null) {
          const lists = await read().catch(() => null)
          if (lists) there = nameThere(lists.own, lists.shared)
        }
        const name = there ?? sessionName(fileName) ?? UNTITLED
        const saved = await push(server, serialized, name, { over, carried, field })
        const now = linkNow()
        // Edits made while the request was out stay marked.
        if (now) relink({ ...now, id: saved.id, revision: saved.revision, behind: false, account: whoRef.current })
        return { account: 'saved' }
      } catch (error) {
        if (error instanceof SessionConflict) return { account: 'newer' }
        // No longer shared with the account: the piece is on its file alone from here, and in no account.
        if (error instanceof ShareEnded && unshared(error.id, true)) return { note: error.message }
        // The next save looks the piece up in the account that answered.
        answeredAs(error)
        // The file has the save and the account does not, whether or not it had the session before.
        const now = linkNow()
        if (now && !now.behind) relink({ ...now, behind: true })
        if (error instanceof SharesNone) return { account: 'behind', note: `Saved to its file. ${SERVER_SHARES_NONE}` }
        if (error instanceof ServerError && error.status === 401) {
          signedOut()
          return { account: 'behind', note: 'Saved to its file. Sign in again to save it to your account too.' }
        }
        const why = error instanceof ServerError && error.status === 0 ? 'The account could not be reached' : messageOf(error)
        return { account: 'behind', note: `Saved to its file. ${why.replace(/\.$/, '')}: your account gets it at the next save.` }
      }
    },
    [answeredAs, push, read, refresh, relink, server, signedOut, unshared],
  )

  const saveFile = useCallback(
    async ({ as = false, account: toAccount = false }: { as?: boolean; account?: boolean } = {}): Promise<SessionFile | null> => {
      requireOwnPiece()
      const target = requireFiles()
      // The session this save is asked of, as the field counts them.
      const field = fieldRef.current
      // Asked for again while a save is out (an agent's, beside the person's): it starts from what
      // that save leaves, or the account would take the first for a save from somewhere else. Another
      // that waited may go out while the link is aimed, so the wait is looked at again after it:
      // nothing is waited for between the last look and this save being the one that is out.
      do {
        while (savingRef.current) await savingRef.current.catch(() => {})
        await aimed()
      } while (savingRef.current)
      // The station became a remote while this one waited its turn: the piece on the field is a main station's.
      requireOwnPiece()
      // Another session took the field while this one waited its turn: it is not the one whose file this is.
      if (fieldRef.current !== field) throw new Error(LEFT_BEFORE_SAVING)
      const current = linkRef.current
      const saving = asking('saving', async () => {
        await beforeSaveRef.current?.()
        // Another session took the field while that was waited for: it is not the one whose file this is.
        if (fieldRef.current !== field) throw new Error(LEFT_BEFORE_SAVING)
        // Read together: edits made while the file is written are not in it.
        const saved = arrangement.editMark
        const serialized = arrangement.serialize()
        const name = current?.name ?? UNTITLED
        const carried = await carriedForFile(serialized, current?.file ?? null)
        const bytes = await fileBytes(serialized, name, carried.read)
        const written = await target.save({ path: as ? null : (current?.file ?? null), name, bytes })
        if (!written) return null
        readRecent()
        const file: SessionFile = { name: written.name, path: written.path, bytes: bytes.length }
        // Another session took the field while the file was written: the file has this save, and the field is not it.
        if (fieldRef.current !== field) return file
        setSilent(NO_SILENT_SOUNDS)
        setEnded(null)
        // In a browser the file is a copy: the session stays where it was.
        if (written.path === null) return file
        // The session is on this file from here on, under the file's name. Saved as another file, it
        // leaves the account's copy behind with the first one; a session that had no file keeps it.
        const detached = as && current?.file != null
        const id = detached ? null : (current?.id ?? null)
        const revision = id === null ? null : (current?.revision ?? null)
        // A save the account was meant to have and did not get is owed it still, and goes with this one.
        const behind = id !== null || (!detached && current?.behind === true)
        const goes = accountRef.current !== null && (behind || toAccount)
        // What the link says of the account's session stays with it: under which account, and whose piece it is.
        const over = id === null || !current ? null : { id, revision, account: current.account, shared: current.shared }
        const mark = over?.shared ? (current?.mark ?? null) : null
        relink({
          id,
          file: written.path,
          name: written.name,
          edited: false,
          revision,
          behind,
          ...(over ? { account: over.account, shared: over.shared, mark } : IN_NO_ACCOUNT),
        })
        markSaved(saved)
        // On another file now, and not in the account: what was asked of the first one is not asked of this.
        if (as && id === null) setNewer(null)
        if (!goes) return file
        return { ...file, ...(await pushAfterFile(serialized, written.name, { over, carried })) }
      })
      savingRef.current = saving
      try {
        return await saving
      } finally {
        if (savingRef.current === saving) savingRef.current = null
      }
    },
    [aimed, arrangement, asking, carriedForFile, fileBytes, markSaved, pushAfterFile, readRecent, relink, requireFiles, requireOwnPiece],
  )

  const pieceFile = useCallback(async (): Promise<PieceFile> => {
    requireOwnPiece()
    await beforeSaveRef.current?.()
    // Read together: edits made while the file is put together are not in it, and neither is another piece.
    const field = arrangement.piece
    const mark = arrangement.changeMark
    const passSec = loopLengthAt(arrangement.bpm, arrangement.bars)
    const serialized = arrangement.serialize()
    const names = new Map(arrangement.snapshot.sounds.map((sound) => [sound.sampleId, sound.name]))
    const current = linkRef.current
    // A sound that cannot be read here keeps the audio the session's own file has for it.
    const carried = await carriedForFile(serialized, current?.file ?? null)
    const without = soundsWithoutFile(carried.sounds, carried.read)
    if (without.length > 0) throw new Error(noAudioFor(without.map((sound) => sound.name ?? `Sample ${sound.sampleId}`)))
    return { bytes: await fileBytes(serialized, current?.name ?? UNTITLED, carried.read, { whole: names }), field, mark, passSec }
  }, [arrangement, carriedForFile, fileBytes, requireOwnPiece])

  const openReadFile = useCallback(
    async (picked: ReadFile): Promise<SessionFile> => {
      requireOwnPiece()
      const field = fieldRef.current
      return asking('opening', async () => {
        const file = await readSessionFile(picked.bytes)
        if (!isReadableSession(file)) {
          throw new Error('This session file cannot be read by this version of the app.')
        }
        // Its takes come first: the strokes that use them have something to play.
        const moved = await fetchTakes(takesFromFile(file), takesRef.current, file.takes, takesNamedBy(file))
        // The audio files it carries are kept here as takes, and its strokes of those sounds go to them.
        const decode = soundFilesRef.current?.decode ?? browserSoundFiles.decode
        const brought = await adoptSoundFiles(file, takesRef.current, decode, moved)
        // Another session took the field while the file was read: the later one stays, and none of
        // this one's made sounds are taken into the library.
        if (fieldRef.current !== field) throw new Error(LEFT_BEFORE_OPENING)
        const score = unpackSession(brought, made, brought.moved)
        swapIn(score)
        fieldRef.current += 1
        // In a browser the file was only where it came from: the session is on none.
        setNewer(null)
        setEnded(null)
        relink(
          picked.path === null
            ? null
            : { id: null, file: picked.path, name: picked.name, edited: false, revision: null, behind: false, ...IN_NO_ACCOUNT },
        )
        markSaved(arrangement.editMark)
        readRecent()
        const unread = unreadSoundsNote(brought.unread)
        setSilent(silentSounds(brought.unread))
        return { name: picked.name, path: picked.path, bytes: picked.bytes.length, ...(unread ? { note: unread } : {}) }
      })
    },
    [arrangement, asking, made, markSaved, readRecent, relink, requireOwnPiece, swapIn],
  )

  const openFile = useCallback(
    async (path?: string): Promise<SessionFile | null> => {
      requireOwnPiece()
      // The dialog is the person's for as long as they like: nothing is held until there is a file to read.
      const picked = await requireFiles().open(path)
      if (!picked) return null
      return openReadFile(picked)
    },
    [openReadFile, requireFiles, requireOwnPiece],
  )


  /** The field holds a piece that is saved nowhere, in place of the session that was on it. */
  const letGo = useCallback(() => {
    fieldRef.current += 1
    setNewer(null)
    setEnded(null)
    setSilent(NO_SILENT_SOUNDS)
    relink(null)
    markSaved(arrangement.editMark)
  }, [arrangement, markSaved, relink])

  const startNew = useCallback(() => {
    requireOwnPiece()
    swapIn(null)
    letGo()
  }, [letGo, requireOwnPiece, swapIn])

  // Another piece was loaded onto the field, and not from here: the engine could not play the one that was
  // there and put an empty arrangement in its place as it was built (`makePlayable` in `audio/live-engine.ts`).
  // The session is that piece's and not this one's, so it is let go of, as one whose piece did not come back
  // from the browser is (`openingScore`): left as it was, Save would write the empty piece over the session,
  // and so would the save an account is owed, with nobody pressing.
  useEffect(
    () =>
      arrangement.document.onChange((change) => {
        // Nor is it the engine's doing while the station is a remote: a main station's piece took the field, or
        // this station's own came back to it, and the session that is put aside keeps its link either way.
        if (change.kind === 'load' && !swappingRef.current && !follows?.get()) letGo()
      }),
    [arrangement, follows, letGo],
  )

  /**
   * Opens the account's copy of the session on the field in its place. A
   * session that is on a file stays on it, and the file is written with what
   * came, so the two are in step again.
   */
  const pull = useCallback(
    async (id: number, onto: SessionLink | null = null, lost?: () => boolean) => {
      const before = linkRef.current
      const kept = onto ?? (before?.id === id ? before : null)
      // Whose piece it is, the link it is opened in place of says.
      await openPiece(id, kept?.shared ?? null, lost)
      const opened = linkRef.current
      if (!kept || kept.file === null || !files || opened?.id !== id) return
      const { file } = kept
      // Still on its file, which has yet to be given what was opened: should
      // the write fail, the session shows as changed and Save tries again.
      relink({ ...opened, file, name: kept.name, edited: true })
      savedMarkRef.current = Number.NaN
      const serialized = arrangement.serialize()
      const mark = arrangement.editMark
      const field = fieldRef.current
      await asking('saving', async () => {
        // A sound whose file could not be read here (the others became takes) goes into the file
        // as the account sent it, else as the file had it.
        const { read } = await carriedForFile(serialized, file, unreadRef.current)
        const written = await files.save({ path: file, name: kept.name, bytes: await fileBytes(serialized, kept.name, read) })
        if (!written || written.path === null) return
        // Another session took the field while the file was written: it is not on this file.
        if (fieldRef.current !== field) return void readRecent()
        relink({ ...opened, file: written.path, name: written.name, edited: false })
        markSaved(mark)
        readRecent()
      })
    },
    [arrangement, asking, carriedForFile, fileBytes, files, markSaved, openPiece, readRecent, relink],
  )

  const look = useCallback(
    async ({ pull: mayPull = false }: { pull?: boolean } = {}) => {
      const current = linkRef.current
      // A remote asks the account nothing: its own session is put aside, and the one on the field is not its own.
      if (!server || accountRef.current === null || busyRef.current !== null || follows?.get()) return null
      let lists: SavedLists
      try {
        lists = await read()
      } catch {
        // Not reachable, or signed out meanwhile: nothing to say about it now.
        return null
      }
      const link = linkRef.current
      // It became a remote while the list was fetched.
      if (follows?.get()) return null
      if (!current || current.id === null || link?.id !== current.id || busyRef.current !== null) return null
      // Someone else's piece is among what is shared with the account. A server that shares none
      // cannot say how it stands: the link stays, and `cannotSave` says the piece cannot be saved there.
      if (link.shared && lists.shared === null) return null
      const theirs = (link.shared ? (lists.shared ?? []) : lists.own).find((entry) => entry.id === link.id)
      // No longer among what is shared with the account: the share ended.
      if (!theirs && link.shared) unshared(link.id, true)
      // Gone from the account (the next save puts it back), or a server that does not count saves.
      if (!theirs || theirs.revision === null) return null
      if (link.revision === null) {
        // Linked before saves were counted: taken to be in step from here.
        relink({ ...link, revision: theirs.revision })
        return null
      }
      if (theirs.revision <= link.revision) {
        setNewer(null)
        // The file has a save the account could not be given then, and nothing has changed since: it goes now.
        if (!link.behind || link.edited) return null
        // A save that is out gives the account what it is owed, or leaves it owed for the next look.
        if (savingRef.current) return null
        // The session this save is of: another may take the field while its sounds are read.
        const field = fieldRef.current
        // A save asked for while this one is out (an agent's) waits for it as for a save, and starts
        // from what it leaves: or the account would take one of the two for a save from somewhere else.
        const saving = asking('saving', async () => {
          const serialized = arrangement.serialize()
          // On a launch the folder is not open: a sound that cannot be read keeps what its file has.
          const carried = await carriedForFile(serialized, link.file)
          const saved = await push(server, serialized, theirs.name, { over: { ...link, id: theirs.id }, carried, field })
          const now = linkRef.current
          if (now?.id === saved.id) relink({ ...now, revision: saved.revision, behind: false })
        })
        savingRef.current = saving
        try {
          await saving
          return 'pushed'
        } catch (error) {
          return error instanceof SessionConflict ? 'newer' : null
        } finally {
          if (savingRef.current === saving) savingRef.current = null
        }
      }
      // A save by another person is asked about whatever has changed here: it never comes by itself.
      const asks = newerSave(theirs, link.edited || link.behind, link.shared !== null)
      if (asks.mine || !mayPull) {
        setNewer(asks)
        return 'newer'
      }
      try {
        // Nothing here would be lost as this is decided. A change made while the save is on its way would be.
        await pull(theirs.id, null, () => linkRef.current?.edited === true)
        return 'pulled'
      } catch {
        const now = linkRef.current
        // Another session has the field by now: which save of this one stays is not asked of it.
        if (!now || now.id !== theirs.id) return null
        // It is on the field and its file could not be written: the session shows as changed, and Save writes it.
        if (now.revision !== null && now.revision >= theirs.revision) return 'pulled'
        // It could not take the field's place right now, or the session here has changed since: the person is asked instead.
        setNewer(newerSave(theirs, now.edited || now.behind, now.shared !== null))
        return 'newer'
      }
    },
    [arrangement, asking, carriedForFile, follows, pull, push, read, relink, server, unshared],
  )
  const sync = useCallback((options?: { pull?: boolean }) => out(look(options)), [look, out])

  const settle = useCallback(
    async (keep: 'theirs' | 'mine') => {
      requireOwnPiece()
      const asked = newer
      const link = linkRef.current
      // The account's session of this name becomes this one's, whichever of the two stays.
      const theirsToBe = asked?.named === true && link !== null && link.id === null
      if (!asked || !link || (link.id !== asked.theirs.id && !theirsToBe)) return void setNewer(null)
      if (keep === 'theirs') return pull(asked.theirs.id, link)
      // This one goes over theirs: it is saved as if it had started from their save.
      relink({
        ...link,
        id: asked.theirs.id,
        revision: asked.theirs.revision,
        // One that was in no account until now is the account's from here.
        account: link.id === null ? whoRef.current : link.account,
      })
      setNewer(null)
      if (link.file !== null && files) {
        const written = await saveFile()
        if (written?.account === 'behind') throw new Error(written.note)
      } else {
        await save()
      }
    },
    [files, newer, pull, relink, requireOwnPiece, save, saveFile],
  )

  // Signed in, at the start or just now: the list, and a look at whether the
  // session on the field is still the account's latest. Nothing here has to be
  // lost for the newer one to come, so it comes by itself.
  const email = account?.email ?? null
  const syncRef = useRef(sync)
  syncRef.current = sync
  useEffect(() => {
    if (!server || email === null) {
      // Signed out, here or by a token the shell found dead.
      forget()
      return
    }
    void syncRef.current({ pull: true })
  }, [server, email, forget])

  const { shares, share, endShare, leaveShared, copyShared } = usePieceShares({
    asking,
    requireOwnPiece,
    requireServer,
    setSessions,
    sharing,
    sharedRef,
    sharesNoneRef,
    unshared,
  })

  const unopened = useMemo(() => (shared ?? []).filter((row) => !row.opened), [shared])

  return {
    available: server !== null && reachable,
    account,
    sessions,
    shared,
    unopened,
    current: link,
    whose: link?.shared?.by ?? null,
    ended,
    cannotSave: sharesNone && link !== null && link.shared !== null,
    files: files ? { keepsPaths: files.keepsPaths } : null,
    unsaved: link ? link.edited : isLoose,
    busy,
    signIn,
    signOut,
    refresh,
    save,
    newer,
    sync,
    settle,
    open,
    silent,
    note,
    remove,
    shares,
    share,
    endShare,
    leaveShared,
    copyShared,
    saveFile,
    pieceFile,
    openFile,
    openFileBytes: openReadFile,
    recentFiles,
    startNew,
    settled,
    marks,
  }
}
