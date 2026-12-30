// A page for the tools' tests: the same AgentHost the live page hands them,
// over a real arrangement, a real made library, and state kept in a plain
// object. There is no audio engine unless a test brings one; the tools that
// need none (reading, painting, making sounds, which are rendered offline)
// run as they do in a browser before Start audio.

import { PROMPT_SHAPES, makePrompt, shapeNamed, type PromptKind } from '@/audio/prompts'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { AGENT_AUTHOR, controlTargetKey, type StorageLike } from '@kieranklaassen/live-mix'
import { isKitInstrument, type RenderPatchOptions } from '@kieranklaassen/live-mix/dsp'

import { clampTapeSpeed } from '@/audio/tape'
import { followHeldActions } from '@/pages/live/map-holds'
import {
  FREEZE_HOLD_ACTION,
  PERFORM_CUE_ACTION,
  PERFORM_RESET_ACTION,
  PERFORM_SCENE_ACTION,
  fallbackTargetLabel,
  markerMapTargets,
  performActionPlace,
  performDialMacro,
  performMapTargets,
  recordMapTargets,
} from '@/pages/live/map-targets'
import { FACTORY_SAMPLES, NO_VARY, clampVaryAmounts, factorySample, packSamples } from '@/audio/factory-sounds'
import {
  KEY_MAP_STORAGE_KEY,
  LIVE_CONTROLS,
  createLiveControlSurface,
} from '@/audio/live-controls'
import {
  VOICE_MAP_STORAGE_KEY,
  clearVoiceKnobs,
  giveVoiceKnob,
  setVoiceKnobRange,
  voiceEvent,
  markGone,
  voiceMoves,
  voiceShare,
  withVoiceSemantics,
  type VoiceSource,
} from '@/audio/voice-map'
import {
  VOWEL_FILTER_CLOSED,
  VOWEL_FILTER_LABEL,
  VOWEL_FILTER_OPEN,
  VOWEL_FILTER_REFUSALS,
  addVowelFilter,
  vowelFilterAmong,
} from '@/audio/vowel-filter'
import { BEHIND_FIRST, behindStrength } from '@/pages/live/visual-behind'
import { DEFAULT_SING, changedSing, singSnap, voicePlays, voiceTakes } from '@/pages/live/use-sing'
import { BUILT_IN_INSTRUMENT, LOOP_LENGTH_SEC, type LiveEngine } from '@/audio/live-engine'
import { inPlayedLoop, loopFromSec, loopSecOf, loopSpanSec, pieceSecOf } from '@/audio/loop-brace'
import { HITS_FIRST_KEY, hitKeys, keyReach, nextUsefulKey } from '@/audio/instrument-zones'
import { ZONE_BUDGET_BYTES, ZONE_INSTRUMENT, instrumentBytes, keyName, playedInstrument, soundsThatDiffer, type MadeInstrument } from '@/audio/made-instruments'
import { madeKeyTuning } from '@/audio/made-render'
import { instrumentPatchId } from '@/audio/instrument-preview'
import { DEFAULT_PREVIEW_VOLUME_DB, clampPreviewVolume } from '@/pages/live/preview-volume'
import { EDIT_NO_INSTRUMENT, editFromSeconds } from '@/pages/live/use-instrument-editor'
import { changeSounds, revertSounds, saveSoundsAsNew, saveSoundsToInstrument, seenSounds, type EditPlace } from '@/pages/live/instrument-edits'
import { IMPORT_NOTHING_WAITS } from '@/pages/live/use-instrument-files'
import { WALK_AGENT_MIC, WALK_MAIN_NO_AUDIO, WALK_NOT_RECORDING, WALK_NOT_REMOTE } from '@/pages/live/use-walk'
import { WalkInbox } from '@/audio/walk-catch'
import { PULL_NOTHING_KEPT, PULL_NO_MOMENT, PULL_NO_SOUND, type PullMoment } from '@/pages/live/use-pull-instrument'
import { SAMPLE_COVERED, SAMPLE_NOTHING, type MadeOutcome } from '@/pages/live/use-sample-instrument'
import { NO_MADE_INSTRUMENT } from '@/pages/live/use-made-instrument'
import { EMPTY_PERFORMANCE, type PerformanceReading } from '@/audio/performance'
import { EQUAL_TUNING, NoteRouter, keysTuning, pieceTuning } from '@/audio/play-tools'
import { chordRootOf } from '@/audio/chord-engine'
import { chordParameters } from '@/audio/chords'
import { newPieceScore, type StartPlugin } from '@/audio/piece-start'
import type { PluginHost } from '@/audio/plugin-host'
import { nextTakeSampleId, takeNumber, takeUrl } from '@/audio/takes'
import { beatSecAt, defaultGrid, loopLengthAt, setFieldGrid } from '@/audio/tempo'
import { Arrangement } from '@/pages/live/arrangement'
import { Hand } from '@/pages/live/focus-hand'
import { DialMacro, PERFORM_DIALS, PerformRig, followPiece } from '@/pages/live/perform'
import { lastOf, scatterHand } from '@/pages/live/focus-scatter'
import { MadeLibrary, madeSampleItem } from '@/pages/live/made-library'
import { createPickPrefs } from '@/pages/live/pick-prefs'
import { LoopOffers } from '@/pages/live/loop-offer'
import { Proposals } from '@/pages/live/proposals'
import { Sketches } from '@/pages/live/sketches'
import { cutsInto, rangeOf, rangeOfSelection, rangeStamp, type StrokeRange } from '@/pages/live/stroke-range'
import type { SampleItem } from '@/pages/live/sample-library'
import {
  SESSION_NAME_LENGTH,
  ServerError,
  SessionConflict,
  ShareEnded,
  cutLink,
  newerSave,
  packSession,
  sessionName,
  unpackSession,
  type Account,
  type SavedBy,
  type SavedLists,
  type SavedSession,
  type SavedSummary,
  type SessionDraft,
  type SessionLink,
  type SessionServer,
} from '@/pages/live/saved-sessions'
import type { KeptExport } from '@/pages/live/kept-exports/server'
import type { KeepingFile } from '@/pages/live/kept-exports/use-kept-exports'
import { MEGABYTE, MP3_BYTES_PER_SEC, type PublishLimits, type PublishedPiece } from '@/pages/live/publish/server'
import { EXPORT_FIRST as PUBLISH_EXPORT_FIRST, NO_NAME, SIGNED_OUT, publishNote } from '@/pages/live/publish/use-publish'
import { packSessionFile, readSessionFile } from '@/pages/live/session-file'
import type { SessionFiles } from '@/pages/live/session-files'
import type { SoundcloudUpload } from '@/pages/live/soundcloud/server'
import { pieceFacts, textFromFacts } from '@/pages/live/soundcloud/track-text'
import { EXPORT_MIME, overFullScaleDb, type RenderedFile } from '@/pages/live/export-file'
import { EXPORT_FIRST, HOSTED_SITE, isRunning, noServerNote } from '@/pages/live/soundcloud/use-soundcloud'
import type { Invitation, MadeInvitation } from '@/pages/live/use-invitations'
import { MERGED_LABEL, joinOps, mergeNote, mergedField, planMerge } from '@/pages/live/stroke-merge'
import { DEFAULT_STROKE_ROWS } from '@/pages/live/timeline-model'
import { clampZoom } from '@/pages/live/timeline-view'
import { DEFAULT_AGENT_COLS, DEFAULT_VIEW_ROWS, barHeightOf, type BarHeight, type StripView } from '@/pages/live/workstation-layout'
import { PLACE } from '@/lib/place'
import { NanokontrolConnection } from '@/nanokontrol/connection'
import { PushConnection } from '@/push/connection'

import {
  ABSENT_LINK,
  type AgentHost,
  type AgentPageState,
  type AgentKeptExports,
  type AgentPublish,
  type AgentSoundcloud,
  type AgentStation,
  type SoundEntry,
} from './host'
import { createTheoryHostHandlers } from './theory-host'

const here = dirname(fileURLToPath(import.meta.url))
const libraryWasm = join(here, '../../../node_modules/@kieranklaassen/live-mix/dist/wasm')

/** Node cannot fetch the device modules' urls, so they are read from where they are committed. */
/** The rate a made instrument's sounds are read at here, where no recording is behind one. */
export const STAND_IN_SAMPLE_RATE = 48000

export const compileFromDisk: NonNullable<RenderPatchOptions['compile']> = async (_source, descriptor) =>
  WebAssembly.compile(
    await readFile(
      descriptor.id === BUILT_IN_INSTRUMENT
        ? join(here, '../audio/engine.wasm')
        : join(libraryWasm, `${descriptor.id}.wasm`),
    ),
  )

export function memoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

/** One of the two people the tests' account knows: the person a host is signed in as, and a second. */
export type TestPerson = 'me' | 'other'

/** What a page asks the account's server about pieces, as far as the tests' account answers it: it keeps no audio. */
export type TestPieceServer = Pick<
  SessionServer,
  'list' | 'open' | 'save' | 'remove' | 'shares' | 'share' | 'endShare' | 'leave' | 'copy'
>

/**
 * The account's server as the tests keep it in memory: two people, their
 * saved sessions and the shares between them, each answered as the Rails app
 * answers (`saved-sessions.ts`), its refusals included. The host's own
 * session calls go to it as whoever the page is answered as.
 */
export interface TestAccount {
  /** The two people. Each address has an account, with a name; `me` has the address the host was signed in with. */
  people: Readonly<Record<TestPerson, Account>>
  /**
   * The server as it answers one of the two, whoever the page is answered
   * as. Through it a test has the second person do what they would on a page
   * of their own: save a piece (`draft`), share it, open one shared with
   * them, save it again, end a share.
   */
  as(who: TestPerson): TestPieceServer
  /**
   * Answers the page as this person from here on, as the server does once
   * another tab of the browser has signed in as them: the page still says who
   * it was signed in as, and the lists and the pieces are the other's.
   */
  answerAs(who: TestPerson): void
  /** The field as it stands, packed to be saved under `name`: what a test hands either of the two to save. */
  draft(name: string): SessionDraft
}

/** A saved session as the tests' account keeps it beside its row of the list. */
interface KeptPiece {
  owner: TestPerson
  /** Who saved it last. */
  saver: TestPerson
  body: Pick<SavedSession, 'score' | 'made' | 'takes' | 'files'>
}

/** A share as the tests' account keeps it: against an address, and kept once it was opened, so that its ending can be told. */
interface KeptShare {
  id: number
  piece: number
  email: string
  since: string
  /** Opened or saved by the person since it was last made. */
  opened: boolean
  /** An account opened it at some time: it stays with that account when it is ended and made again. */
  stays: boolean
  ended: boolean
}

/** The tests' account for a host signed in with `email`, and what the host itself needs of it. */
function createTestAccount(email: string) {
  const people: Record<TestPerson, Account> = {
    me: { email, name: 'Sam', id: '5a3c9e1b7d2f4a60', invites: true },
    other: { email: 'robin@example.com', name: 'Robin', id: 'c41d8e06b2a97f35', invites: false },
  }
  // Each person's own saved sessions as the list has them, the last saved first.
  const rows: Record<TestPerson, readonly SavedSummary[]> = { me: [], other: [] }
  const pieces = new Map<number, KeptPiece>()
  let shares: KeptShare[] = []
  // The site's invitations, the newest first.
  let invitations: Invitation[] = []
  let lastPiece = 0
  let lastShare = 0
  let lastInvitation = 0
  let answering: TestPerson = 'me'

  const when = (second: number) => new Date(2026, 9, 2, 12, 0, second).toISOString()
  const copyOf = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T
  const gone = (who: TestPerson) => new ServerError('That saved session is gone.', 404, people[who].id)
  const standing = (id: number) => shares.filter((share) => share.piece === id && !share.ended)
  const savedBy = (id: number, asking: TestPerson): SavedBy | null => {
    const piece = pieces.get(id)
    return piece ? { name: people[piece.saver].name, you: piece.saver === asking } : null
  }
  /** One no account ever opened goes altogether; one that stays with an account is kept, so that the person is told it ended. */
  const end = (share: KeptShare) => {
    if (share.stays) share.ended = true
    else shares = shares.filter((entry) => entry !== share)
  }
  /** Its owner is shown the person's name from here on. */
  const opening = (share: KeptShare | null | undefined) => {
    if (share) Object.assign(share, { opened: true, stays: true })
  }

  /** The piece for its owner and for a person it is shared with (`share` is theirs); refused for everyone else. */
  const reach = (id: number, who: TestPerson) => {
    const piece = pieces.get(id)
    const row = piece && rows[piece.owner].find((entry) => entry.id === id)
    const theirs = shares.filter((share) => share.piece === id && share.email === people[who].email)
    if (piece && row) {
      if (piece.owner === who) return { piece, row, share: null }
      const share = theirs.find((entry) => !entry.ended)
      if (share) return { piece, row, share }
    }
    // Shared with them once, and no longer: whether the share was ended or the piece is gone.
    if (theirs.length > 0) throw new ShareEnded('This piece is no longer shared with you.', id)
    throw gone(who)
  }
  /** Invitations are the site owner's: whoever else the page is answered as is refused. */
  const ownerOnly = () => {
    if (!people[answering].invites) throw new ServerError("Only the site's owner makes invitations.", 403)
  }
  /** The same, for what only its owner does. */
  const owned = (id: number, who: TestPerson) => {
    const found = reach(id, who)
    if (found.share) throw new ServerError('Only the person whose piece this is can do that.', 403)
    return found
  }

  /** What the account holds for one of the two: their own sessions, and the pieces that are shared with them. */
  const listOf = (who: TestPerson): SavedLists & { shared: NonNullable<SavedLists['shared']> } => {
    const owner: TestPerson = who === 'me' ? 'other' : 'me'
    return {
      own: rows[who].map((row) => ({ ...row, savedBy: savedBy(row.id, who), sharedWith: standing(row.id).length })),
      shared: rows[owner].flatMap((row) => {
        const share = standing(row.id).find((entry) => entry.email === people[who].email)
        if (!share) return []
        return [{ ...row, by: people[owner].name ?? '', savedBy: savedBy(row.id, who), opened: share.opened }]
      }),
      account: people[who].id,
    }
  }

  const as = (who: TestPerson): TestPieceServer => ({
    async list() {
      return listOf(who)
    },
    async open(id) {
      const { piece, row, share } = reach(id, who)
      opening(share)
      return { ...row, ...copyOf(piece.body) }
    },
    async save({ id, revision, name, score, made, takes, files = [] }) {
      const body = copyOf({ score, made, takes, files })
      const taken = (owner: TestPerson, called: string) =>
        rows[owner].some((row) => row.name === called && row.id !== id)
      if (id === undefined) {
        if (taken(who, name)) throw new ServerError('Name is already the name of a saved session', 422)
        const row = { id: ++lastPiece, name, updatedAt: when(lastPiece), revision: 0 }
        pieces.set(row.id, { owner: who, saver: who, body })
        rows[who] = [row, ...rows[who]]
        return row
      }
      const { piece, row, share } = reach(id, who)
      if (share && revision === undefined) {
        throw new ServerError('A save of a piece that is shared with you says which save it started from.', 422)
      }
      // Whoever saves it has it open, whatever becomes of the save.
      opening(share)
      if (revision !== undefined && revision !== row.revision) {
        throw new SessionConflict('This session was saved from somewhere else since it was opened here.', {
          ...row,
          savedBy: savedBy(id, who),
        })
      }
      // The name is its owner's to give.
      const called = share ? row.name : name
      if (taken(piece.owner, called)) throw new ServerError('Name is already the name of a saved session', 422)
      // Each save over a session is one revision on.
      const saved = { id, name: called, updatedAt: when(id), revision: (row.revision ?? -1) + 1 }
      pieces.set(id, { owner: piece.owner, saver: who, body })
      rows[piece.owner] = [saved, ...rows[piece.owner].filter((entry) => entry.id !== id)]
      return saved
    },
    async remove(id) {
      owned(id, who)
      pieces.delete(id)
      rows[who] = rows[who].filter((row) => row.id !== id)
      // Its shares end with it.
      for (const share of standing(id)) end(share)
    },
    async shares(id) {
      owned(id, who)
      return standing(id).map(({ id: share, email: address, since, opened }) => ({
        id: share,
        hint: address.replace(/^(.)[^@]*/, '$1…'),
        since,
        opened,
        name: opened ? (Object.values(people).find((person) => person.email === address)?.name ?? null) : null,
      }))
    },
    async share(id, address) {
      owned(id, who)
      const to = address.trim().toLowerCase()
      if (!standing(id).some((share) => share.email === to)) {
        // One that ended is taken up again as one not opened yet, which stays with the account that opened it before.
        const before = shares.find((share) => share.piece === id && share.email === to)
        const others = shares.filter((share) => share !== before)
        shares = [...others, { id: ++lastShare, piece: id, email: to, since: when(lastShare), opened: false, stays: before?.stays ?? false, ended: false }]
      }
      return 'This piece is shared with that address. An account that has it finds the piece under Shared with you. No mail is sent, so tell them yourself.'
    },
    async endShare(id, share) {
      owned(id, who)
      const found = standing(id).find((entry) => entry.id === share)
      if (!found) throw new ServerError('That share has ended already.', 404)
      end(found)
    },
    async leave(id) {
      const { share } = reach(id, who)
      // Its owner has no share of it to end.
      if (!share) throw gone(who)
      end(share)
    },
    async copy(id) {
      const { piece, row } = reach(id, who)
      // Under its name, or with the first count after it that is free, cut to make room for the count (`name_free_for` in `arrangement.rb`).
      let name = row.name
      for (let n = 2; rows[who].some((entry) => entry.name === name); n += 1) {
        name = `${row.name.slice(0, SESSION_NAME_LENGTH - ` ${n}`.length).trimEnd()} ${n}`
      }
      const copied = { id: ++lastPiece, name, updatedAt: when(lastPiece), revision: 0 }
      pieces.set(copied.id, { owner: who, saver: who, body: copyOf(piece.body) })
      rows[who] = [copied, ...rows[who]]
      return { ...copied, leftOut: [] }
    },
  })

  return {
    people,
    as,
    answerAs: (who: TestPerson) => {
      answering = who
    },
    /** The server as it answers the page, and the id of the account it answers as. */
    page: () => ({ server: as(answering), id: people[answering].id }),
    /** What a link to this piece says of whose it is, for whoever the page is answered as: null for their own. */
    sharedBy: (id: number): SessionLink['shared'] => {
      const piece = pieces.get(id)
      return piece && piece.owner !== answering ? { by: people[piece.owner].name ?? '' } : null
    },
    /** What the account holds for whoever the page is answered as: what the host shows as the account's. */
    listed: () => listOf(answering),
    setRows: (listed: readonly SavedSummary[]) => {
      // A row as the list has it says who saved it and how many it is shared with: the account keeps neither with the row.
      rows[answering] = listed.map(({ id, name, updatedAt, revision }) => ({ id, name, updatedAt, revision }))
    },
    /**
     * Gives whoever the page is answered as another name, by the server's
     * rules for one (`user.rb`). Answers with the name it kept, or with the
     * sentence it refuses in.
     */
    rename: (given: string): { name: string } | { refused: string } => {
      const name = given.replace(/\p{Zs}+/gu, ' ').trim()
      if (name.length < 1 || name.length > 40) return { refused: 'A name is 1 to 40 characters.' }
      if (name.includes('@')) return { refused: 'A name has no @ in it.' }
      if (/\p{Cc}/u.test(name)) return { refused: 'A name is one line of plain text.' }
      people[answering] = { ...people[answering], name }
      return { name }
    },
    /** The site's invitations as the Rails app answers them: its owner's alone, and no answer but the one to making one has an address. */
    invitations: {
      list: (): Invitation[] => {
        ownerOnly()
        return invitations
      },
      make: (address: string): MadeInvitation => {
        ownerOnly()
        const email = address.trim().toLowerCase()
        if (!/^[^@\s]+@[^@\s]+$/.test(email)) throw new ServerError('That does not look like an email address.', 422)
        if (Object.values(people).some((person) => person.email === email)) {
          throw new ServerError('That address has an account already, so it gets no invitation.', 422)
        }
        const made: Invitation = { id: ++lastInvitation, email, state: 'waiting', expiresAt: when(lastInvitation), name: null }
        // It takes the place of one that waited for the same address.
        invitations = [made, ...invitations.filter((entry) => entry.email !== email || entry.state !== 'waiting')]
        // The token is made up, and opens nothing.
        return { ...made, address: `https://ambient.test/join#made-up-token-${made.id}-that-opens-nothing` }
      },
      cancel: (id: number): void => {
        ownerOnly()
        if (!invitations.some((entry) => entry.id === id && entry.state !== 'accepted')) {
          throw new ServerError('No invitation waits there any more.', 404)
        }
        invitations = invitations.filter((entry) => entry.id !== id)
      },
    },
  }
}

export interface TestHostOptions {
  /** Uploaded library samples: with any, the host says it has a server. */
  library?: SampleItem[]
  /**
   * Whether the account's server can be asked for its library and its kept
   * exports. Left out, it can wherever the host has a server. True with
   * `server` false is the desktop app, which is no page of the site and
   * reaches the account through its shell.
   */
  accountServer?: boolean
  /** Takes already recorded and kept. */
  takes?: (SampleItem & { durationSec: number })[]
  /** False for a browser with no WebGL: the studio look is picked there and the plates are drawn flat. */
  studioDrawn?: boolean
  server?: boolean
  /** Where session files are written and read: the disk and its dialogs, as the test has them. */
  files?: SessionFiles
  /** Signed in with this email: the host then has an account to save sessions to. */
  account?: string
  /** The account has no name yet: other people are shown none, and nothing is published under it until it has one. */
  nameless?: boolean
  /** Connected to SoundCloud as this username: a signed-in host then has an account to upload to. */
  soundcloud?: string
  /** The page is the desktop app's, which uploads and publishes through the account and connects SoundCloud on the site. */
  fromDesktop?: boolean
  engine?: LiveEngine | null
  storage?: StorageLike | null
  /** What the header's meter reads; nothing measured unless a test says. */
  performance?: PerformanceReading
  /** The desktop app's plug-in host; none, as in a browser tab, unless a test brings one. */
  plugins?: PluginHost | null
  /** The hosted reverbs a start can land on; none, as in a browser tab, unless a test brings some. */
  startPlugins?: readonly StartPlugin[]
  /** Lists the packs' sounds after the bank's once they have arrived, as the page does; the bank alone unless a test says. */
  packSounds?: boolean
}

export interface TestHost extends AgentHost {
  /** The state behind `state()`: a test sets what it needs. */
  page: AgentPageState
  /** What the host was asked to do that a test host has no page for, in order. */
  log: string[]
  /** Audio starts: from here the host has an engine. */
  attach(engine: LiveEngine): void
  /**
   * The person sings: where the vowel or the loudness of their voice stands,
   * 0 to 1, as Sing would hear it. The knobs it was given follow. No tool
   * does this: an agent has no voice.
   */
  sing(source: VoiceSource, value: number): void
  /** The page's station; none, as in the static build, unless a test gives it one (`station-testing.ts`). */
  station: AgentStation | null
  /** The account the host saves to, and the second person in it: what a test has them do, and which of the two answers the page. */
  account: TestAccount
  /** The site's invitations as the page has them for its owner. A test sets it to null for the page of any other account. */
  invitations: AgentHost['invitations']
  /**
   * The address of the invitation made last, which the page shows in a note
   * of its own and hands to no tool; null while there is none, once that
   * invitation is cancelled, and once the note is put away.
   */
  readonly invitationNote: string | null
  /** Puts the note with the invitation's address away, as the person's × on it does. Nothing gives the address again. */
  dismissInvitationNote(): void
  /**
   * What stands behind the host's SoundCloud, where the page has Rails and
   * SoundCloud itself. A test replaces it to say how the next upload goes,
   * or to hold it where it is. What goes up is the last export's file, which
   * a test puts in `page.lastExport`.
   */
  soundcloudRun: {
    /** What becomes of an upload Rails has: how it ends, as the fields of it that change. */
    answer: (upload: SoundcloudUpload) => Promise<Partial<SoundcloudUpload>>
  }
  /**
   * What stands behind the host's publishing, where the page has Rails. A
   * test takes a piece out of `pieces` to have it gone behind the page's
   * back, replaces `read` to have a read of the list fail, and replaces
   * `send` to hold a publish where it is or to fail it.
   */
  publishRun: {
    /** The account's published pieces as Rails has them, the newest first. The page has them once it has read the list. */
    pieces: PublishedPiece[]
    /** A read of the list on its way to Rails: resolves once Rails has answered, and rejects with why it has not. */
    read: () => Promise<void>
    /** The audio of a publish on its way to Rails: resolves once Rails has all of it, and rejects with why it has not. */
    send: () => Promise<void>
  }
  /**
   * What stands behind the host's kept exports, where the page has an
   * account's server. A test puts exports in `exports` as the account keeps
   * them, and replaces `send` to hold a file on its way or to fail it. The
   * files that go are the last export's, which a test puts in
   * `page.lastExport`.
   */
  keptRun: {
    /** The account's kept exports as the server has them, the newest first. The page has them once it has read the list. */
    exports: KeptExport[]
    /** A file on its way to the account: resolves once the server has kept it, and rejects with why it has not. */
    send: () => Promise<void>
  }
  /**
   * The person's press on Publish in the Export panel, which no tool has: the
   * exported MP3 is sent, written first from the WAV where the export has
   * none, and published under the page's title. Resolves when the publish
   * has ended, as the page's does.
   */
  pressPublish(): Promise<void>
}

/** A prompt as the page reports it, in C major on the key's own chord at 120 beats a minute. */
function describeTestPrompt(kind: PromptKind, index: number, shown: boolean): AgentPageState['prompt'] {
  const prompt = makePrompt(kind, index, { root: 0, scale: 'major' }, 0)
  return {
    shown,
    kind,
    name: prompt.name,
    words: prompt.words,
    notes: prompt.notes.map((one) => ({ note: one.note, atSec: one.atBeat * 0.5, durationSec: one.beats * 0.5 })),
    lengthSec: prompt.beats * 0.5,
    degree: 0,
    atSec: 0,
  }
}

export function createTestHost(options: TestHostOptions = {}): TestHost {
  // As the page's: played under its loop brace.
  const arrangement = new Arrangement(undefined, { bracePlays: true })
  const made = new MadeLibrary(options.storage ?? null)
  // The library and the piece as an edit of an instrument's sounds reaches them. No document is behind
  // the instrument here, so what the piece says of it is the page's own word.
  const soundEdits: EditPlace = {
    made,
    playingNow: () => page.madeInstrument.named,
    namePlaying: (named) => {
      if (!page.madeInstrument.named) return false
      page.madeInstrument = { ...page.madeInstrument, named }
      return true
    },
  }
  /** What the page shows of the instrument the piece plays, once the library's or the piece's own edits have changed. */
  const showPlayed = () => {
    const { named } = page.madeInstrument
    const kept = named ? made.instrument(named.id) : undefined
    if (!named || !kept) return
    const instrument = playedInstrument(kept, named)
    page.madeInstrument = {
      ...page.madeInstrument,
      instrument,
      own: named.edits !== undefined,
      differs: soundsThatDiffer(instrument, kept),
      usedBytes: instrumentBytes(instrument.sounds),
    }
  }
  const proposals = new Proposals()
  const loopOffers = new LoopOffers()
  const sketches = new Sketches()
  // Always the same hand: its lots are drawn by this seed.
  const hand = new Hand(null, () => 7)
  // The performance follows the arrangement as the page's does; with no engine a move stands at once.
  const perform = new PerformRig(arrangement.snapshot.perform, {
    bpm: () => arrangement.bpm,
    seed: () => arrangement.snapshot.seed,
  })
  followPiece(perform, arrangement)
  const log: string[] = []
  // The undo steps there were before the last throw of the hand, and how many throws there have been.
  let lastThrow: { step: number; before: readonly number[] } | null = null
  let throws = 0
  let engine = options.engine ?? null
  // A chain is being loaded: the page loads one at a time (use-factory.ts).
  let chainBusy = false
  const library = options.library ?? []
  const studioDrawn = options.studioDrawn ?? true
  const takes = options.takes ?? []
  const walkInbox = new WalkInbox()
  // The chord a click on the panel chose for edits, as `useChords` keeps it.
  let picked: number | null = null
  // Who is signed in and the saved session on the field, and the arrangement's
  // edit mark when it last matched what was saved. What the account holds is
  // the account's to keep (`createTestAccount`).
  let kept: Pick<AgentPageState['session'], 'account' | 'current' | 'recentFiles' | 'newer' | 'note' | 'ended'> = {
    account: options.account ?? null,
    current: null,
    recentFiles: [],
    newer: null,
    note: null,
    ended: null,
  }
  let savedMark = 0
  // Answer has run since the last Keep of it.
  let answered = false
  const accounts = createTestAccount(options.account ?? 'sam@example.com')
  if (options.nameless) accounts.people.me.name = null
  // The account's name as the page knows it: the one it was signed in with, until the server keeps another.
  let named = accounts.people.me.name

  const sounds = (): SoundEntry[] => [
    ...[...FACTORY_SAMPLES, ...(options.packSounds ? packSamples() : [])].map(({ id, name, url, sound }) => ({
      id,
      name,
      url,
      source: 'factory' as const,
      kind: sound.kind,
      durationSec: sound.durationSec,
      description: sound.description,
      ...(sound.pack === undefined ? {} : { pack: sound.pack }),
    })),
    ...made.snapshot.sounds.map((sound) => ({ ...madeSampleItem(sound), source: 'made' as const })),
    ...library.map((sample) => ({ ...sample, source: 'library' as const })),
    ...takes.map((take) => ({ ...take, source: 'take' as const })),
  ]

  // As on the page: the chain and the mix have one height between them, and the perform deck keeps its own.
  const barRows: Record<BarHeight, number> = { bar: DEFAULT_VIEW_ROWS.mix, perform: DEFAULT_VIEW_ROWS.perform }
  const showView = (view: StripView) => {
    page.stripView = view
    page.panes = { ...page.panes, deviceRows: barRows[barHeightOf(view)] }
  }

  // As on the page: what the bar was on before the mixer was asked for, and whether focus mode has it up.
  let mixerFrom: { view: StripView; open: boolean } | null = null
  let focusMixer = false

  // The grid is the field's own, kept outside any one page: each one made here starts on the grid a browser starts on.
  setFieldGrid(defaultGrid())
  // The strokes selected beside the one picked last (`select` with `add`), and the stroke they were picked with.
  let alsoSelected: { with: string | null; ids: string[] } = { with: null, ids: [] }
  // The part of strokes that is selected, until anything else is: as the page holds it (`stroke-range.ts`).
  let partHeld: { range: StrokeRange; stamp: string } | null = null
  const page: AgentPageState = {
    audio: { started: engine !== null, status: engine ? 'live' : 'starting', error: null },
    scheme: 'graphite',
    plateLook: 'studio',
    plateLookDrawn: studioDrawn ? 'studio' : 'flat',
    previewMode: true,
    previewVolumeDb: DEFAULT_PREVIEW_VOLUME_DB,
    computerKeys: true,
    panes: { browserCols: 12, deviceRows: DEFAULT_VIEW_ROWS.chain },
    stripView: 'chain',
    get mixer() {
      return (page.focus.on ? focusMixer : page.barOpen) && page.stripView === 'mix'
    },
    agentPane: 'docked',
    agentCols: DEFAULT_AGENT_COLS,
    agentOpen: false,
    infoView: true,
    browserShown: true,
    barOpen: true,
    randomizeOpen: true,
    // A window on a desktop: it can have the whole screen, and a test says when the browser refuses.
    focus: { on: false, fullScreen: false, canFullScreen: true, bar: 'hand' },
    displaySize: { size: 100, applies: false },
    shortcutsOpen: false,
    browser: { mode: 'samples', tab: 'factory' },
    transport: 'stopped',
    playheadSec: 0,
    elapsedSec: 0,
    startSec: 0,
    pass: 0,
    tapeSpeed: 1,
    zoom: 1,
    grid: defaultGrid(),
    click: false,
    follow: 'on',
    link: { ...ABSENT_LINK },
    saveState: 'saved',
    // Whether it has changed since it was saved follows the arrangement, as on the page.
    get session() {
      const edited = arrangement.editMark !== savedMark
      const current = kept.current ? { ...kept.current, edited } : null
      const { strokes, sounds, canUndo } = arrangement.snapshot
      return {
        // The Rails app has an account to sign in to, and so does a desktop app that is signed in.
        available: server || kept.account !== null,
        account: kept.account,
        accountName: kept.account === null ? null : named,
        current,
        unsaved: current ? edited : (strokes.length > 0 || sounds.length > 0 || canUndo) && edited,
        newer: kept.newer,
        note: kept.note,
        // The lists are the account's as they stand: the page's are as it last read them.
        saved: accounts.listed().own,
        shared: server && kept.account !== null ? accounts.listed().shared : null,
        whose: current?.shared?.by ?? null,
        ended: kept.ended,
        files: options.files ? { keepsPaths: options.files.keepsPaths } : null,
        recentFiles: kept.recentFiles,
      }
    },
    set session(next) {
      kept = {
        account: next.account,
        current: next.current,
        recentFiles: next.recentFiles,
        newer: next.newer,
        note: next.note,
        ended: next.ended,
      }
      // A test that sets the list says what the account holds: a session taken off it was deleted elsewhere.
      accounts.setRows(next.saved)
    },
    unplayable: null,
    tool: 'select',
    pencil: { on: false, penSeen: false },
    brush: null,
    brushRows: DEFAULT_STROKE_ROWS,
    // Scripts lay the sounds as they are listed unless they turn Vary up.
    vary: NO_VARY,
    selectedId: null,
    // As the page has it: the strokes selected beside the one picked last, then that one. Whatever
    // selects a stroke by itself lets the others go, so they count only beside the stroke they were picked with.
    get selectedIds() {
      const id: string | null = this.selectedId
      if (id === null) return []
      const beside = alsoSelected.with === id ? alsoSelected.ids.filter((each) => each !== id) : []
      return [...beside, id].filter((each) => arrangement.strokes.some((stroke) => stroke.id === each))
    },
    // As the page has it: the part while its strokes are what is selected, and while they lie where they lay when
    // it was made. Once it is no part any more it is let go of for good: a redo does not bring it back.
    get selectedPart() {
      const ids: readonly string[] = this.selectedIds
      const part =
        partHeld && rangeStamp(partHeld.range, arrangement.strokes) === partHeld.stamp
          ? rangeOfSelection(
              partHeld.range,
              ids.map((id) => ({ id })),
              arrangement.strokes,
            )
          : null
      if (!part) partHeld = null
      return part
    },
    selectedMarkerId: null,
    visuals: { section: false, full: false, screen: false, sync: false, perform: true, behind: { on: true, stays: false, strength: BEHIND_FIRST }, selectedId: null, pedal: null, drawn: true },
    map: { mode: null, picked: null, waiting: false },
    deviceChannel: 'instrument',
    activeSound: null,
    instrumentId: BUILT_IN_INSTRUMENT,
    instrumentLoadingId: null,
    instrumentError: null,
    madeInstrument: NO_MADE_INSTRUMENT,
    // The workstation's own controls are the arrangement's, as on the page.
    get controls() {
      return arrangement.snapshot.controls
    },
    latch: false,
    scaleOn: false,
    // The key and the chord loop are the arrangement's, as on the page.
    get scale() {
      return arrangement.snapshot.key
    },
    latched: [],
    get chords() {
      return arrangement.snapshot.chords
    },
    chordsPlaying: false,
    chordStep: -1,
    chordHold: null,
    get chordTarget() {
      return page.chordHold ?? picked ?? Math.max(0, page.chordStep)
    },
    // Drift is kept with the chords, in the arrangement.
    get chordDrift() {
      return arrangement.snapshot.chords.drift === true
    },
    input: {
      enabled: false,
      busy: false,
      error: null,
      deviceLabel: null,
      deviceId: null,
      devices: [],
      mode: 'stereo',
      channelCount: null,
      recordWet: true,
      layerFadeDb: 0,
      takeLatency: { sec: 0.05, source: 'estimated' },
      kind: 'device',
      waiting: false,
      notice: null,
      linkDelaySec: null,
      linkInputs: 'absent',
      linkOffers: [],
      second: {
        on: false,
        deviceId: null,
        mode: 'stereo',
        gain: 1,
        voiceOver: false,
        enabled: false,
        busy: false,
        error: null,
        notice: null,
        deviceLabel: null,
        firstDeviceId: null,
      },
    },
    output: {
      supported: true,
      devices: [],
      systemLabel: null,
      deviceId: null,
      activeId: null,
      activeLabel: null,
      missing: false,
      buffer: 'min',
      runningBuffer: 'min',
      resampledFromHz: null,
      error: null,
    },
    recording: { state: 'idle', error: null },
    keep: { state: 'idle', source: 'played', heldSec: 0, sections: [] },
    record: { mode: 'sing', inside: false, running: [] },
    freeze: { held: false, latch: false, heldSec: 0, note: null },
    prompt: describeTestPrompt('chord', 0, false),
    answer: { on: false, phase: null, round: 0, from: 'key', beats: 4, lengthSec: 2, lead: false, note: null },
    grains: { sound: null, openable: null, sounding: false, hold: false, size: 180, spray: 0.15, density: 8, pitch: 60, spot: null, heldSec: 0, scrub: false, scrubSec: 0, note: null },
    openWindow: { listening: false, sinceMs: null, heardSec: 0, standOut: 12, moments: [], hearing: null, note: null },
    pull: { sound: null, moments: [], hitsFrom: HITS_FIRST_KEY, hearing: null, name: '', usedBytes: 0, budgetBytes: ZONE_BUDGET_BYTES, note: null },
    instrumentFiles: { note: null, waiting: false },
    walk: { remote: false, phase: 'idle', seconds: 0, sent: null, autoPlace: false, allowed: false, last: null, note: null },
    sampling: { recording: false, again: 'replace', name: '', keys: [], last: null, asked: null, usedBytes: 0, budgetBytes: ZONE_BUDGET_BYTES, skipped: 0, note: null },
    clean: { sound: null, parts: [], join: 'close', fade: 30, afterSec: 0, hearing: null, note: null },
    tape: { recording: false, playing: false, reel: null, from: 'keys', fast: false, speed: 1, wobble: 0, shadow: false, after: 4, kind: 'half', keeps: 'reel', passSec: 0, lineSec: 0, note: null },
    sing: {
      on: false,
      busy: false,
      plays: false,
      takes: voiceTakes(DEFAULT_SING.voice, { enabled: false, voiceOver: false }),
      ...DEFAULT_SING,
      snap: singSnap(DEFAULT_SING),
      learning: null,
      moves: [],
      picking: null,
      gridSec: 0.125,
      note: null,
      heard: { notes: [], hits: [], loudness: 0, vowel: null, formants: null },
    },
    // A take on the field, or that a made sound is made from, is in use, as on the page.
    get takesInUse() {
      const isTake = (sampleId: number | null) => takes.some((take) => take.id === sampleId)
      return new Set([
        ...arrangement.snapshot.sounds
          .filter((sound) => sound.strokes > 0 && isTake(sound.sampleId))
          .map((sound) => sound.sampleId),
        ...made.snapshot.sounds.flatMap((sound) => (isTake(sound.source) ? [sound.source!] : [])),
      ])
    },
    takesPersistent: true,
    latency: null,
    measurement: null,
    measureError: null,
    playingSampleId: null,
    auditionAt: null,
    previewingId: null,
    exporting: false,
    exportNote: null,
    lastExport: null,
    exportPasses: 1,
    exportFormat: 'wav',
    exportShape: 'one-shot',
    exportFadeSec: 20,
    exportFadeIn: 'off',
    exportFadeInSec: 30,
    sounds: [],
    library: 'no-server',
    // A browser with no folder picker, and no folder added.
    localFolders: { folders: [], way: 'file-input', kept: false },
    pieceFolders: { folders: [], way: 'file-input', kept: false },
    watchedFolder: null,
    // A browser tab: there is no app to update.
    appUpdate: null,
    // And no Mac to allow it anything.
    appPermissions: null,
    sampleInfo: new Map(),
    sampleFaults: new Map(),
    brushColours: new Map(),
    patchError: null,
    // A browser tab with the bridge not looked for, as a first visit is.
    outsideAgent: { on: false, status: 'off', agents: [], commands: null, desktop: false },
    // A browser tab: the key is no business of the page's.
    agentKey: null,
    // Nobody signed in, so no account to keep a key with.
    accountKey: null,
    // A site with no Mac app to download, as the static build is.
    desktopApp: null,
    // No station, as in the static build.
    station: null,
  }
  // As on the page: a change of tempo is carried through what the page holds in seconds, one that is
  // set and one that an undo or a redo brings back alike.
  let retiming = false
  // As on the page: in a piece cut shorter than where the playhead stands, the
  // playhead is folded into what is left and the start marker goes to the start.
  const fold = () => {
    if (page.playheadSec >= LOOP_LENGTH_SEC) page.playheadSec %= LOOP_LENGTH_SEC
    if (page.startSec >= LOOP_LENGTH_SEC) page.startSec = 0
    // As on the page: with the loop around a part of the piece, a playhead outside that part goes to its start.
    if (!inPlayedLoop(page.playheadSec)) page.playheadSec = loopFromSec()
  }
  const carryTempo = (change: () => void) => {
    const before = arrangement.bpm
    // The loop is another length in seconds once the tempo has moved, and the playhead is still in the
    // seconds of the tempo before: it is put on its beat first, and folded after.
    retiming = true
    try {
      change()
    } finally {
      retiming = false
    }
    const after = arrangement.bpm
    if (after !== before) {
      // The playhead and where it was put stay on their beats.
      page.playheadSec = (page.playheadSec * before) / after
      page.startSec = (page.startSec * before) / after
      // The ghosts and the sketches stay on theirs too.
      proposals.tempoChanged(before, after)
      sketches.tempoChanged(before, after)
    }
    fold()
  }
  arrangement.onTempoReplayed((_before, _after, change) => carryTempo(change))
  arrangement.onChange(() => {
    if (!retiming) fold()
  })

  // As on the page: what was proposed for a session goes when the session does.
  const dropWaiting = () =>
    void proposals.answer(
      proposals.snapshot.waiting.map((proposal) => proposal.id),
      'dropped',
      'person',
    )
  const account = (): string => {
    if (!host.server) throw new ServerError('This build has no server to save on: the session is kept in this browser.', 0)
    if (page.session.account === null) throw new ServerError('Sign in to save sessions and open them again.', 401)
    return page.session.account
  }
  // As the page does once a piece that was someone else's is no longer shared with the account: where it
  // is the one on the field, the field stays, saved nowhere there (on its file still, where it has one).
  // `say` is set where it was not the person's own doing, for `session.ended` to tell them.
  const unshared = (id: number | null, say: boolean) => {
    const link = kept.current
    if (id === null || !link?.shared || link.id !== id) return
    kept = {
      ...kept,
      newer: null,
      ended: say ? { by: link.shared.by, name: link.name } : null,
      current: cutLink(link),
    }
    savedMark = Number.NaN
  }
  /** A request the server refuses because a share ended is seen to as the page sees to it, whatever was asked. */
  const asking = async <T,>(ask: () => Promise<T>): Promise<T> => {
    try {
      return await ask()
    } catch (error) {
      if (error instanceof ShareEnded) unshared(error.id, true)
      throw error
    }
  }
  // The site's invitations as the page's hook has them for the owner (`use-invitations.ts`): what the
  // server refuses is resolved as its sentence and left in `note`, and the address of one that was made
  // goes to the page's note alone. Of the invitation in that note the tools have whom it was made for.
  let shown: MadeInvitation | null = null
  const whyNot = (error: unknown) => (error instanceof Error ? error.message : String(error))
  const invitations: NonNullable<AgentHost['invitations']> = {
    note: null,
    get shownFor() {
      return shown?.email ?? null
    },
    look: async () => {
      invitations.note = null
      try {
        return accounts.invitations.list()
      } catch (error) {
        invitations.note = whyNot(error)
        return null
      }
    },
    make: async (email) => {
      invitations.note = null
      try {
        shown = accounts.invitations.make(email)
        return null
      } catch (error) {
        return (invitations.note = whyNot(error))
      }
    },
    cancel: async (id) => {
      invitations.note = null
      try {
        accounts.invitations.cancel(id)
        // The address on the screen opens nothing once its invitation is cancelled.
        if (shown?.id === id) shown = null
        return null
      } catch (error) {
        return (invitations.note = whyNot(error))
      }
    },
  }

  const noteRouter = new NoteRouter({
    noteOn: (noteId) => log.push(`note on ${noteId}`),
    noteOff: (noteId) => log.push(`note off ${noteId}`),
  })
  noteRouter.onLatchedChange(() => {
    page.latched = noteRouter.latched
  })
  // As on the page: the lock is the key of the piece while it is on, and nothing on a kit, whose keys
  // are drums and not pitches. The page sets it as it is drawn; here it is set where one of the three
  // changes, and in `settle` for an instrument a test put straight on `page`.
  const relock = () => {
    noteRouter.lock = page.scaleOn && !isKitInstrument(page.instrumentId) ? page.scale : null
  }
  // As on the page: each key is tuned against the root of the chord the loop plays.
  const loopChordRoot = () =>
    page.chordsPlaying && page.chordStep >= 0 ? chordRootOf(chordParameters(page.chords, page.scale, page.chordHold), page.chordStep) : null
  noteRouter.tuning = () => keysTuning(page.instrumentId, arrangement.snapshot.tuning, page.scale.root, loopChordRoot())

  // What a mapped key or pad does when it is an action: a test reads the log.
  // The performance's are done as the page does them: a scene and a cue by
  // their place in the row, and Reset.
  // Freeze under a key, a pad or a pedal, as its cell is under the pointer: held while it is down, or with
  // the latch from one press to the next. It does not bring the Record panel up, as the agent's hold does.
  const pressFreeze = (down: boolean) => {
    const { latch } = page.freeze
    if (latch && !down) return
    const held = latch ? !page.freeze.held : down
    page.freeze = { held, latch, heldSec: held || page.freeze.held ? 2 : page.freeze.heldSec, note: null }
    page.record = { ...page.record, running: held ? ['freeze'] : [] }
  }
  const action = (id: string) => () => {
    log.push(`action ${id}`)
    if (id === FREEZE_HOLD_ACTION) return pressFreeze(true)
    const set = arrangement.snapshot.perform
    const scene = performActionPlace(id, PERFORM_SCENE_ACTION)
    if (scene !== null) {
      const found = set.scenes[scene - 1]
      if (found) host.goToScene(found.id)
      return
    }
    const cue = performActionPlace(id, PERFORM_CUE_ACTION)
    if (cue !== null) {
      const found = set.cues[cue - 1]
      if (found) void host.playCue(found.id)
      return
    }
    if (id === PERFORM_RESET_ACTION) perform.reset()
  }
  const storage = options.storage ?? null
  const server = options.server ?? (library.length > 0 || options.account !== undefined)
  const accountServer = options.accountServer ?? server

  // The last export's files as the Publish page has them, as far as a summary
  // of one goes: a name, a size and a length. The same file is the same bytes
  // for as long as that export is the last.
  const exportedFiles = new WeakMap<object, RenderedFile>()
  const exportedFile = (format: 'wav' | 'mp3'): RenderedFile | null => {
    const last = page.lastExport
    const summary = last?.files.find((each) => each.name.endsWith(`.${format}`))
    if (!last || !summary) return null
    const made = exportedFiles.get(summary) ?? {
      blob: new Blob([new Uint8Array(summary.bytes)], { type: EXPORT_MIME[format] }),
      name: summary.name,
      durationSec: last.lengthSec,
      peak: last.truePeakDb !== null && last.truePeakDb > 0 ? 10 ** (last.truePeakDb / 20) : 0.5,
      wave: [],
    }
    exportedFiles.set(summary, made)
    return made
  }
  // Which of an export's two files goes to SoundCloud: the WAV, until MP3 is chosen.
  let uploadKind: 'wav' | 'mp3' = 'wav'
  let theoryPaneOpen = false

  // SoundCloud as the page's hook keeps it, with nothing behind it: an upload
  // sends the exported file, is made as Rails would make it, and ends as `soundcloudRun` says.
  const soundcloudRun: TestHost['soundcloudRun'] = {
    answer: async (upload) => ({
      status: 'done',
      permalinkUrl: `https://soundcloud.com/${upload.username ?? 'you'}/${upload.uid}`,
      cover: 'attached',
    }),
  }
  let uploadsMade = 0
  /** Rails has the upload: the page goes back to private, and the upload ends as SoundCloud answers. */
  const publish = async (upload: SoundcloudUpload) => {
    soundcloud.latest = upload
    soundcloud.sharing = 'private'
    soundcloud.stage = { kind: 'publishing' }
    const ended = { ...upload, ...(await soundcloudRun.answer(upload)) }
    soundcloud.latest = ended
    soundcloud.stage =
      ended.status === 'done'
        ? { kind: 'done' }
        : { kind: ended.status === 'interrupted' ? 'interrupted' : 'failed', error: ended.error ?? 'The upload failed.' }
  }
  const soundcloud: AgentSoundcloud = {
    available: server,
    unavailable: server ? null : noServerNote(),
    site: server ? null : HOSTED_SITE,
    connectAt: server && options.fromDesktop ? HOSTED_SITE : null,
    signedIn: options.account !== undefined,
    service:
      server && options.account !== undefined
        ? { configured: true, setup: null, redirectUri: 'https://ambient.town/soundcloud/callback', draft: true }
        : null,
    connection:
      options.soundcloud === undefined
        ? null
        : {
            username: options.soundcloud,
            permalinkUrl: `https://soundcloud.com/${options.soundcloud}`,
            needsReconnect: false,
          },
    serviceError: null,
    // Written from the piece, as the panel's fields start.
    text: textFromFacts(
      pieceFacts({
        sessionName: null,
        key: arrangement.snapshot.key,
        chords: [],
        instrument: 'Sine',
        preset: null,
        sounds: [],
        bars: 16,
        bpm: 120,
        passes: 1,
        seed: arrangement.snapshot.seed,
        date: new Date(2026, 9, 2),
      }),
    ),
    authors: { title: 'facts', description: 'facts', tags: 'facts' },
    setText: (patch) => {
      soundcloud.text = { ...soundcloud.text, ...patch }
      const typed = Object.fromEntries(Object.keys(patch).map((field) => [field, 'owner']))
      soundcloud.authors = { ...soundcloud.authors, ...typed }
    },
    drafting: false,
    draftError: null,
    // The model's words, where the server has a key; its refusal where it has none.
    draft: async () => {
      if (!server || soundcloud.drafting) return
      log.push('draft')
      soundcloud.draftError = null
      if (!soundcloud.service?.draft) {
        soundcloud.draftError = 'Set ANTHROPIC_API_KEY on the server to draft the text.'
        return
      }
      soundcloud.text = {
        title: 'Slow water',
        description: 'A slow piece that never quite settles.',
        tags: ['ambient', 'drone'],
      }
      soundcloud.authors = { title: 'model', description: 'model', tags: 'model' }
    },
    variation: 0,
    setVariation: (variation) => {
      soundcloud.variation = variation
    },
    look: { style: 'brush', ground: 'plain', texture: 'tape' },
    setLook: (patch) => {
      soundcloud.look = { ...soundcloud.look, ...patch }
    },
    // The export's file of the kind chosen, and its other one where it wrote only that.
    get file() {
      return exportedFile(uploadKind) ?? exportedFile(uploadKind === 'wav' ? 'mp3' : 'wav')
    },
    sharing: 'private',
    setSharing: (sharing) => {
      soundcloud.sharing = sharing
    },
    get canSend() {
      return soundcloud.file !== null
    },
    stage: { kind: 'idle' },
    latest: null,
    rendered: null,
    get canRetry() {
      const ended = soundcloud.stage.kind === 'failed' || soundcloud.stage.kind === 'interrupted'
      return ended && soundcloud.latest !== null && soundcloud.latest.canRetry
    },
    // As the hook does: the text and the sharing are taken at the call, the
    // exported file goes up, a file that clips waits for Upload anyway, and
    // that sends the file kept.
    upload: async (asked = {}) => {
      if (!server || isRunning(soundcloud.stage)) return
      // The log has what was asked for; what the upload was made as is in `latest`.
      log.push(['upload', asked.sharing, asked.allowClipping ? 'anyway' : ''].filter(Boolean).join(' '))
      const sharing = asked.sharing ?? soundcloud.sharing
      const words = { ...soundcloud.text, tags: [...soundcloud.text.tags] }
      const kept = soundcloud.stage.kind === 'clipped' && asked.allowClipping === true
      if (!kept) {
        const { file } = soundcloud
        if (!file) {
          soundcloud.stage = { kind: 'failed', error: EXPORT_FIRST }
          return
        }
        const rendered = { durationSec: file.durationSec, overDb: overFullScaleDb(file.peak) }
        soundcloud.rendered = rendered
        if (rendered.overDb > 0 && !asked.allowClipping) {
          soundcloud.stage = { kind: 'clipped', overDb: rendered.overDb }
          return
        }
      }
      // Nothing of a file that was stopped for clipping has left the page.
      if (soundcloud.file) log.push(`send ${soundcloud.file.name}`)
      await publish({
        uid: `upload-${++uploadsMade}`,
        status: 'queued',
        ...words,
        sharing,
        byteSize: 1024,
        bytesReceived: 1024,
        durationSec: soundcloud.rendered?.durationSec ?? 0,
        permalinkUrl: null,
        cover: 'pending',
        error: null,
        canRetry: false,
        username: soundcloud.connection?.username ?? null,
      })
    },
    // Send again: the file Rails kept, with the text and the sharing as they are now.
    retry: async () => {
      const failed = soundcloud.latest
      if (!server || !failed || !soundcloud.canRetry || isRunning(soundcloud.stage)) return
      log.push('send again')
      const words = { ...soundcloud.text, tags: [...soundcloud.text.tags] }
      await publish({ ...failed, ...words, sharing: soundcloud.sharing, status: 'queued', error: null, canRetry: false })
    },
  }

  // Publishing as the page's hook keeps it, with a list in the place of Rails: a press sends the
  // export's MP3 as `publishRun` says, and the piece is then on the list with an address.
  const publishLimits: PublishLimits = { pieces: 20, bytes: 250 * MEGABYTE, pieceBytes: 60 * MEGABYTE }
  const placeAddress = `https://ambient.test${PLACE.path}`
  const publishRun: TestHost['publishRun'] = { pieces: [], read: async () => {}, send: async () => {} }
  /** What a playable piece's file weighs here: a piece with no recordings in it. */
  const PLAYABLE_BYTES = 8192
  let publishesMade = 0
  /** The list as Rails answers it, which the page keeps until it reads it again. */
  const readPublished = () => {
    const pieces = [...publishRun.pieces]
    publishing.pieces = pieces
    publishing.limits = publishLimits
    publishing.used = {
      pieces: pieces.length,
      bytes: pieces.reduce((sum, piece) => sum + piece.byteSize + (piece.audioByteSize ?? 0), 0),
    }
    publishing.place = placeAddress
    publishing.name = named
    publishing.listError = null
    // The address of a piece that is gone is not shown as where it is.
    const { stage } = publishing
    if (stage.kind === 'done' && !pieces.some((piece) => piece.uid === stage.piece.uid)) publishing.stage = { kind: 'idle' }
  }
  // The account's kept exports as the page's hook keeps them, with nothing behind it: a file of the last
  // export is sent as `keptRun` says, and is then on the account's list.
  const keptRun: TestHost['keptRun'] = { exports: [], send: async () => {} }
  const keptLimits = { files: 100, bytes: 5120 * MEGABYTE, fileBytes: 1200 * MEGABYTE }
  const readKept = () => {
    const exports = [...keptRun.exports]
    keptExports.list = {
      exports,
      limits: keptLimits,
      used: { files: exports.length, bytes: exports.reduce((sum, kept) => sum + kept.byteSize, 0) },
    }
  }
  const keptExports: AgentKeptExports = {
    get state() {
      return !accountServer ? 'no-server' : options.account === undefined ? 'signed-out' : keptExports.keeping ? 'ready' : 'off'
    },
    keeping: true,
    setKeeping: (on) => {
      log.push(`keep exports ${on ? 'on' : 'off'}`)
      keptExports.keeping = on
    },
    files: [],
    get sending() {
      return keptExports.files.some((file) => file.state.kind === 'sending' || file.state.kind === 'waiting')
    },
    get canKeepLast() {
      const last = page.lastExport
      const settled = last !== null && keptExports.files.length === last.files.length && keptExports.files.every((file) => file.state.kind !== 'failed')
      return accountServer && options.account !== undefined && last !== null && !settled
    },
    list: null,
    error: null,
    saving: null,
    // As the hook does: each file of the last export that is not kept is sent, one after another.
    keepLast: async () => {
      const last = page.lastExport
      if (!last) throw new Error('There is no export to keep. Export the piece first.')
      log.push('keep last export')
      const before = new Map(keptExports.files.map((file) => [file.name, file]))
      keptExports.files = last.files.map((file, at) => {
        const kept = before.get(file.name)
        return kept && kept.state.kind !== 'failed'
          ? kept
          : { uid: `kept-export-${at + 1}`, name: file.name, format: file.name.endsWith('.mp3') ? 'mp3' : 'wav', state: { kind: 'waiting' } }
      })
      for (const file of keptExports.files) {
        if (file.state.kind !== 'waiting') continue
        const size = last.files.find((each) => each.name === file.name)?.bytes ?? 0
        const show = (state: KeepingFile['state']) => {
          keptExports.files = keptExports.files.map((each) => (each.uid === file.uid ? { ...each, state } : each))
        }
        show({ kind: 'sending', sentBytes: 0, totalBytes: size })
        try {
          await keptRun.send()
        } catch (error) {
          show({ kind: 'failed', error: whyNot(error) })
          continue
        }
        show({ kind: 'kept' })
        keptRun.exports.unshift({
          uid: file.uid,
          name: file.name,
          format: file.format,
          status: 'kept',
          byteSize: size,
          bytesReceived: size,
          durationSec: last.lengthSec,
          lufs: last.loudnessLufs,
          peakDb: last.truePeakDb,
          piece: null,
          madeOn: 'Website',
          keptAt: '2026-10-08T21:30:00Z',
          url: `/exports/${file.uid}/audio`,
        })
        if (keptExports.list) readKept()
      }
    },
    refresh: async () => {
      if (!accountServer || options.account === undefined) throw new Error('Sign in to keep exports in your account.')
      readKept()
    },
    save: async (uid) => {
      const kept = keptExports.list?.exports.find((each) => each.uid === uid)
      if (!kept) throw new Error('That export is not in the list. Read the list again.')
      log.push(`save kept ${kept.name}`)
    },
    remove: async (uid) => {
      const at = keptRun.exports.findIndex((each) => each.uid === uid)
      if (at < 0) throw new Error('That export is not in your account. It may have been deleted already.')
      log.push(`delete kept ${keptRun.exports[at].name}`)
      keptRun.exports.splice(at, 1)
      keptExports.files = keptExports.files.filter((file) => file.uid !== uid)
      readKept()
    },
  }
  const publishing: AgentPublish = {
    available: server,
    unavailable: server ? null : publishNote(),
    site: server ? null : HOSTED_SITE,
    through: server && options.fromDesktop ? HOSTED_SITE : null,
    signedIn: options.account !== undefined,
    // Nothing of the account is known until the list is read, as on a page that never showed this side.
    name: null,
    limits: null,
    used: null,
    pieces: [],
    place: server && !options.fromDesktop ? PLACE.path : `${HOSTED_SITE.url}${PLACE.path}`,
    listError: null,
    // As the hook does: a read that fails leaves what was read before, with why.
    refresh: async () => {
      if (!server || !publishing.signedIn) return
      try {
        await publishRun.read()
      } catch (error) {
        publishing.listError = whyNot(error)
        return
      }
      readPublished()
    },
    kind: 'audio',
    // As the hook does: not while a publish runs, and what was asked or said of the other kind's file goes.
    setKind: (next) => {
      if (publishing.running || publishing.kind === next) return
      log.push(`publish as ${next}`)
      publishing.kind = next
      const ended = publishing.stage.kind
      if (ended === 'clipped' || ended === 'failed') publishing.stage = { kind: 'idle' }
    },
    stage: { kind: 'idle' },
    get running() {
      const { kind } = publishing.stage
      return kind === 'encoding' || kind === 'packing' || kind === 'sending'
    },
    get file() {
      return exportedFile('mp3')
    },
    get willEncode() {
      return publishing.kind !== 'playable' && page.lastExport !== null && exportedFile('mp3') === null
    },
    // What the hook says where Publish would be pressed, as far as a test host has it: no limit is ever reached here.
    get needs() {
      if (publishing.unavailable !== null) return publishing.unavailable
      if (!publishing.signedIn) return SIGNED_OUT
      if (publishing.limits !== null && publishing.name === null) return NO_NAME
      // A playable piece is the piece as it stands: it waits for no export. Published as both, its audio does.
      if (publishing.kind !== 'playable' && page.lastExport === null) return PUBLISH_EXPORT_FIRST
      return null
    },
    // No press is ever stopped for size here.
    stopped: null,
    // As the hook does: a piece Rails no longer has was gone already, which is what was asked for.
    unpublish: async (uid) => {
      if (!server) throw new Error(publishNote())
      log.push(`take down ${uid}`)
      publishRun.pieces = publishRun.pieces.filter((piece) => piece.uid !== uid)
      readPublished()
    },
  }
  const pressPublish = async () => {
    if (!server || publishing.running) return
    log.push('publish')
    // A press that comes before the list was read reads it first.
    if (publishing.signedIn && publishing.limits === null) readPublished()
    const refused = publishing.needs
    if (refused !== null) {
      publishing.stage = { kind: 'failed', error: refused }
      return
    }
    // The title is the panel's at the press, whatever it is by the time the piece is there.
    const { title } = soundcloud.text
    // The kind is the one chosen at the press.
    const kind = publishing.kind
    // One pass of the loop is a playable piece's length, until an MP3 goes with it.
    let durationSec = loopLengthAt(arrangement.bpm, arrangement.snapshot.bars)
    let byteSize = 0
    let audioByteSize: number | null = null
    if (kind !== 'audio') {
      // The piece itself, put together as its file.
      publishing.stage = { kind: 'packing' }
      log.push('put the piece together')
      byteSize = PLAYABLE_BYTES
    }
    if (kind !== 'playable') {
      const last = page.lastExport!
      let file = exportedFile('mp3')
      if (!file) {
        // The export is a WAV: its MP3 is written first, and stays with the export's files.
        publishing.stage = { kind: 'encoding' }
        log.push('write mp3')
        const wav = last.files.find((each) => each.name.endsWith('.wav'))
        const name = (wav?.name ?? 'ambient-town.wav').replace(/\.wav$/, '.mp3')
        page.lastExport = {
          ...last,
          files: [...last.files, { name, bytes: Math.round(last.lengthSec * MP3_BYTES_PER_SEC) }],
        }
        file = exportedFile('mp3')!
      }
      durationSec = file.durationSec
      // Published as both, the MP3 goes beside the piece's own file; as audio, it is the piece's file.
      if (kind === 'both') audioByteSize = file.blob.size
      else byteSize = file.blob.size
      if (kind === 'both') log.push('send the piece')
      log.push(`send ${file.name}`)
    } else {
      log.push('send the piece')
    }
    publishing.stage = { kind: 'sending', sentBytes: 0, totalBytes: byteSize + (audioByteSize ?? 0) }
    try {
      await publishRun.send()
    } catch (error) {
      publishing.stage = { kind: 'failed', error: whyNot(error) }
      return
    }
    const count = ++publishesMade
    const piece: PublishedPiece = {
      uid: `made-up-uid-${count}`,
      kind: kind === 'audio' ? 'audio' : 'playable',
      status: 'published',
      title,
      durationSec,
      byteSize,
      bytesReceived: byteSize,
      audioByteSize,
      audioBytesReceived: audioByteSize ?? 0,
      publishedAt: new Date(Date.UTC(2026, 9, 7, 12, 0, count)).toISOString(),
      publishedOn: '7 October 2026',
      address: `${placeAddress}/piece-${count}`,
    }
    publishRun.pieces = [piece, ...publishRun.pieces]
    publishing.stage = { kind: 'done', piece }
    readPublished()
  }

  const surface = createLiveControlSurface(() => engine, { storage, action })
  const keySurface = createLiveControlSurface(() => engine, { storage, key: KEY_MAP_STORAGE_KEY, action })
  // The knobs the voice moves, as Sing hears it.
  const voiceSurface = createLiveControlSurface(() => engine, {
    storage,
    key: VOICE_MAP_STORAGE_KEY,
    semantics: withVoiceSemantics,
    history: false,
  })
  // What is held is let go when its key, pad or pedal comes up, as on the page.
  followHeldActions([surface, keySurface], (id) =>
    id === FREEZE_HOLD_ACTION ? { press: () => pressFreeze(true), release: () => pressFreeze(false) } : undefined,
  )
  // A controller's knob given to a dial turns it, as on the page.
  for (const each of [surface, keySurface, voiceSurface]) {
    for (const dial of PERFORM_DIALS) {
      each.registerMacro(performDialMacro(dial.id), new DialMacro(perform, dial.id, dial.rest))
    }
  }
  const mapLabels = new Map<string, string>()
  /** The page hears of the voice's knobs as the surface has them. */
  const voiceMoved = () => {
    page.sing = {
      ...page.sing,
      moves: voiceMoves(voiceSurface.table).map((move) => ({
        ...move,
        label: mapLabels.get(move.key) ?? fallbackTargetLabel(move.target),
      })),
    }
  }

  const host: TestHost = {
    page,
    log,
    server,
    libraryServer: accountServer,
    arrangement,
    made,
    proposals,
    loopOffers,
    sketches,
    hand,
    perform,
    surface,
    keySurface,
    noteRouter,
    plugins: options.plugins ?? null,
    startPlugins: () => options.startPlugins ?? [],
    picks: createPickPrefs(null),
    // No MIDI under Node: a test that wants a Push puts a connection with a stand-in device here.
    push: new PushConnection({ host: { page: () => host, chords: () => null }, storage: null, usb: null }),
    nanokontrol: new NanokontrolConnection({ host: { page: () => host }, storage: null }),
    soundcloud,
    soundcloudRun,
    publish: publishing,
    keptExports,
    keptRun,
    publishRun,
    pressPublish,
    station: null,
    // As the page has it: there to be asked where there is a server and somebody is signed in.
    get accountName() {
      if (!server || kept.account === null) return null
      return {
        save: async (given: string) => {
          const answer = accounts.rename(given)
          if ('refused' in answer) return answer.refused
          named = answer.name
          return null
        },
      }
    },
    invitations: server && options.account !== undefined ? invitations : null,
    get invitationNote() {
      return shown?.address ?? null
    },
    dismissInvitationNote: () => {
      shown = null
    },
    engine: () => engine,
    state: () => ({
      ...page,
      sing: {
        ...page.sing,
        // As the page says them: whether the voice plays the Keys, and what Keep and Record take while it does.
        plays: voicePlays(page.sing),
        takes: voiceTakes(page.sing.voice, page.input.second),
        // On an engine that runs, a knob that is no longer there is listed as gone, as on the page.
        moves: engine && typeof engine.addEffect === 'function' ? markGone(page.sing.moves, voiceSurface) : page.sing.moves,
      },
      sounds: sounds(),
      library: !accountServer ? 'no-server' : options.account === undefined ? 'signed-out' : 'ready',
    }),
    // As the page does when it is drawn again: the hand hears of the sounds there are now.
    settle: () => {
      relock()
      hand.setSounds(
        sounds().map(({ id, name, url, source, kind, durationSec, description }) => ({
          id,
          name,
          url,
          kind: (source === 'factory' || source === 'made') && kind ? kind : null,
          durationSec,
          description,
        })),
      )
      return Promise.resolve()
    },
    renderContext: () => ({
      sampleRate: engine?.context.sampleRate ?? 48_000,
      compile: compileFromDisk,
    }),
    performance: () => options.performance ?? EMPTY_PERFORMANCE,
    startAudio: async () => {
      log.push('start audio')
      page.audio = engine
        ? { started: true, status: 'live', error: null }
        : { started: false, status: 'failed', error: 'No audio here.' }
    },
    setScheme: (scheme) => {
      page.scheme = scheme
    },
    setPlateLook: (look) => {
      page.plateLook = look
      // A test's browser draws Studio unless the test says it cannot (`studioDrawn`).
      page.plateLookDrawn = look === 'studio' && !studioDrawn ? 'flat' : look
    },
    setPreviewMode: (on) => {
      page.previewMode = on
    },
    setPreviewVolume: (db) => {
      page.previewVolumeDb = clampPreviewVolume(db)
    },
    setComputerKeys: (on) => {
      page.computerKeys = on
    },
    setPencil: (on) => {
      page.pencil = { ...page.pencil, on }
    },
    setPanes: ({ agentCols, ...panes }) => {
      page.panes = { ...page.panes, ...panes }
      if (agentCols !== undefined) page.agentCols = agentCols
      barRows[barHeightOf(page.stripView)] = page.panes.deviceRows
    },
    setStripView: showView,
    showMixer: (shown) => {
      if (shown === page.mixer) return
      if (shown) {
        if (!(page.focus.on && focusMixer)) {
          mixerFrom = { view: page.stripView, open: page.focus.on ? focusMixer : page.barOpen }
        }
        showView('mix')
        if (page.focus.on) focusMixer = true
        else page.barOpen = true
        return
      }
      const from = mixerFrom
      mixerFrom = null
      if (from) showView(from.view)
      if (page.focus.on) focusMixer = false
      else page.barOpen = from?.open ?? false
    },
    setAgentPane: (pane) => {
      page.agentPane = pane
    },
    setInfoView: (shown) => {
      page.infoView = shown
    },
    setBrowserShown: (shown) => {
      page.browserShown = shown
    },
    setBarOpen: (open) => {
      page.barOpen = open
    },
    setRandomizeOpen: (open) => {
      page.randomizeOpen = open
    },
    setFocus: (on) => {
      // The mixer brought up in focus mode goes with the mode, and the bar is on what it showed before.
      if (!on && focusMixer) {
        focusMixer = false
        if (mixerFrom) showView(mixerFrom.view)
        mixerFrom = null
      }
      page.focus = { ...page.focus, on }
      // As on the page: entering it is picking up the brush.
      if (on) page.tool = 'paint'
    },
    setFocusBar: (bar) => {
      page.focus = { ...page.focus, bar }
    },
    setFullScreen: async (on) => {
      if (!page.focus.canFullScreen) return false
      page.focus = { ...page.focus, fullScreen: on }
      return true
    },
    setDisplaySize: (size) => {
      page.displaySize = { ...page.displaySize, size }
    },
    setShortcutsOpen: (open) => {
      page.shortcutsOpen = open
    },
    // No bridge runs under a test: switched on, the page looks and finds none.
    setOutsideAgent: (on) => {
      page.outsideAgent = { ...page.outsideAgent, on, status: on ? 'looking' : 'off' }
    },
    // As the desktop app with an empty home: looking finds nothing, and the switch is kept.
    lookForAgentKey: async (automatic) => {
      const key = page.agentKey
      if (key && key !== 'looking' && automatic !== undefined) page.agentKey = { ...key, automatic }
    },
    // As the desktop app keeps it: the pick is the model in use from then on.
    setAgentModel: async (id) => {
      const key = page.agentKey
      if (key && key !== 'looking') page.agentKey = { ...key, model: id, modelFrom: 'chosen' }
    },
    showBrowser: (view) => {
      page.browser = { ...page.browser, ...view }
    },
    saveNow: () => void log.push('save'),
    newSession: () => {
      // As the page does: on a start of its own where there is chance, the plain piece under test.
      arrangement.replace(newPieceScore({ plugins: options.startPlugins ?? [] }))
      dropWaiting()
      page.selectedId = null
      kept = { ...kept, current: null, ended: null }
      savedMark = arrangement.editMark
    },
    listSessions: async () => {
      account()
      return (await asking(() => accounts.page().server.list())).own
    },
    saveSession: async (name, copy) => {
      account()
      const current = page.session.current
      const over = copy || current?.id == null ? undefined : current.id
      // Someone else's piece keeps the name its owner gave it.
      const wanted = sessionName(over !== undefined && current?.shared ? current.name : (name ?? current?.name ?? ''))
      if (!wanted) throw new Error('Give the session a name to save it under.')
      const { server, id: asked } = accounts.page()
      const packed = packSession(arrangement.serialize(), made)
      let saved: SavedSummary
      try {
        // Over a session it starts from the revision the field was opened or last saved at, as the page's save does.
        const from = over === undefined ? {} : { id: over, ...(current?.revision == null ? {} : { revision: current.revision }) }
        saved = await server.save({ ...from, name: wanted, ...packed })
      } catch (error) {
        if (error instanceof SessionConflict) kept = { ...kept, newer: newerSave(error.theirs, true, current?.shared != null) }
        if (error instanceof ShareEnded) unshared(error.id, true)
        // Deleted from the account meanwhile: it is saved afresh. Not someone else's piece, and not where
        // another account answered: the piece is no piece of theirs, and is not made one.
        const deleted = error instanceof ServerError && error.status === 404 && error.account === current?.account
        if (over === undefined || !deleted || current?.shared != null) throw error
        saved = await server.save({ name: wanted, ...packed })
      }
      kept = {
        ...kept,
        newer: null,
        ended: null,
        current: {
          id: saved.id,
          file: copy ? null : (current?.file ?? null),
          name: saved.name,
          edited: false,
          revision: saved.revision,
          behind: false,
          account: asked,
          shared: accounts.sharedBy(saved.id),
          mark: null,
        },
      }
      savedMark = arrangement.editMark
      return saved
    },
    openSession: async (id) => {
      account()
      const { server, id: asked } = accounts.page()
      const { score, made: recipes, takes: _takes, files: _files, ...saved } = await asking(() => server.open(id))
      arrangement.replace(unpackSession({ score, made: recipes }, made))
      dropWaiting()
      page.selectedId = null
      kept = {
        ...kept,
        newer: null,
        ended: null,
        current: {
          id,
          file: null,
          name: saved.name,
          edited: false,
          revision: saved.revision,
          behind: false,
          account: asked,
          shared: accounts.sharedBy(id),
          mark: null,
        },
      }
      savedMark = arrangement.editMark
      return saved
    },
    deleteSession: async (id) => {
      account()
      try {
        await accounts.page().server.remove(id)
      } catch (error) {
        // Already gone is what was asked for.
        if (!(error instanceof ServerError && error.status === 404)) throw error
      }
      // The one on the field is saved nowhere now: what is there would be lost.
      if (kept.current?.id === id) savedMark = Number.NaN
      kept = { ...kept, current: kept.current?.id === id ? null : kept.current }
    },
    // As the page does it, with the test's own files standing where the disk and its dialogs are.
    // The account's copy is looked at as the page looks at it, as far as what the account holds says: a
    // newer save there is asked about, and a piece that is no longer shared with the account is let go
    // of. A test sets `session.newer` to stand for a save the account here does not hold.
    syncSession: async () => {
      account()
      const link = kept.current
      const { own, shared } = await accounts.page().server.list()
      const theirs = link?.id == null ? undefined : (link.shared ? (shared ?? []) : own).find((row) => row.id === link.id)
      if (link && !theirs && link.shared) unshared(link.id, true)
      if (link && theirs && theirs.revision !== null && link.revision !== null && theirs.revision > link.revision) {
        kept = { ...kept, newer: newerSave(theirs, page.session.current?.edited === true || link.behind, link.shared !== null) }
      }
      return kept.newer ? 'newer' : null
    },
    settleNewerSave: async (keep) => {
      account()
      const asked = page.session.newer
      if (!asked) return
      if (keep === 'theirs') return void (await host.openSession(asked.theirs.id))
      // Mine goes over theirs: it is saved as if it had started from the save the account has now.
      const { own, shared } = await accounts.page().server.list()
      const theirs = [...own, ...(shared ?? [])].find((row) => row.id === asked.theirs.id)
      if (theirs && kept.current?.id === theirs.id) kept = { ...kept, current: { ...kept.current, revision: theirs.revision } }
      await host.saveSession()
    },
    sessionShares: async (id) => {
      account()
      return asking(() => accounts.page().server.shares(id))
    },
    shareSession: async (id, email) => {
      account()
      return asking(() => accounts.page().server.share(id, email))
    },
    endShare: async (id, share) => {
      account()
      await asking(() => accounts.page().server.endShare(id, share))
    },
    leaveSharedSession: async (id) => {
      account()
      try {
        await accounts.page().server.leave(id)
      } catch (error) {
        // No longer shared with the account, or gone, is what was asked for.
        if (!(error instanceof ShareEnded || (error instanceof ServerError && error.status === 404))) throw error
      }
      // The person's own doing: the field stays where it was that piece, and nothing is said of a share that ended.
      unshared(id, false)
    },
    copySharedSession: async (id) => {
      account()
      return asking(() => accounts.page().server.copy(id))
    },
    saveSessionFile: async (as, toAccount) => {
      const files = options.files
      if (!files) throw new Error('This build cannot save a session to a file: it is kept in this browser.')
      const current = page.session.current
      const name = current?.name ?? 'Untitled'
      const bytes = await packSessionFile({ name, ...packSession(arrangement.serialize(), made) }, new Map())
      const written = await files.save({ path: as ? null : (current?.file ?? null), name, bytes })
      if (!written) return null
      if (written.path !== null) {
        kept = {
          ...kept,
          current: {
            id: as && current?.file != null ? null : (current?.id ?? null),
            file: written.path,
            name: written.name,
            edited: false,
            revision: as && current?.file != null ? null : (current?.revision ?? null),
            behind: false,
            account: as && current?.file != null ? null : (current?.account ?? null),
            shared: null,
            mark: null,
          },
          ended: null,
          recentFiles: await files.recent(),
        }
        savedMark = arrangement.editMark
        // A session that is in the account, or is to be, goes there with the same save.
        if (kept.account !== null && (kept.current?.id != null || toAccount)) {
          const file = kept.current
          const saved = await host.saveSession(file?.id == null ? written.name : undefined)
          kept = { ...kept, current: { ...kept.current!, file: written.path, name: written.name } }
          void saved
          return { name: written.name, path: written.path, bytes: bytes.length, account: 'saved' }
        }
      }
      return { name: written.name, path: written.path, bytes: bytes.length }
    },
    openSessionFile: async (path) => {
      const files = options.files
      if (!files) throw new Error('This build cannot save a session to a file: it is kept in this browser.')
      const picked = await files.open(path)
      if (!picked) return null
      arrangement.replace(unpackSession(await readSessionFile(picked.bytes), made))
      dropWaiting()
      page.selectedId = null
      kept = {
        ...kept,
        current:
          picked.path === null
            ? null
            : {
                id: null,
                file: picked.path,
                name: picked.name,
                edited: false,
                revision: null,
                behind: false,
                account: null,
                shared: null,
                mark: null,
              },
        ended: null,
        recentFiles: await files.recent(),
      }
      savedMark = arrangement.editMark
      return { name: picked.name, path: picked.path, bytes: picked.bytes.length }
    },
    removePieceFolder: async (id) => {
      log.push(`remove piece folder ${id}`)
      page.pieceFolders = { ...page.pieceFolders, folders: page.pieceFolders.folders.filter((folder) => folder.id !== id) }
    },
    lookAtPieceFolders: async (id) => void log.push(id === undefined ? 'look at piece folders' : `look at piece folder ${id}`),
    openPieceFile: async (key) => {
      log.push(`open piece file ${key}`)
      for (const folder of page.pieceFolders.folders) {
        const hit = folder.files.find((file) => file.key === key)
        if (hit) {
          return { name: hit.displayName, path: hit.path, bytes: hit.size }
        }
      }
      throw new Error('That piece is no longer listed. Refresh its folder and try again.')
    },
    setTransport: (next) => {
      // Stop comes back to where the playhead was put; stopped already, it goes to 0.
      if (next === 'stopped') {
        if (page.transport === 'stopped') page.startSec = 0
        // (With the loop around a part of the piece, a marker outside that part is the part's start.)
        page.playheadSec = pieceSecOf(loopSecOf(page.startSec))
        // Stop starts the lanes together again.
        page.elapsedSec = loopSecOf(page.startSec)
        // Stop goes back to the first pass, as the transport does.
        page.pass = 0
      }
      if (next === 'playing' && page.follow === 'held') page.follow = 'on'
      page.transport = next
    },
    seek: (asked) => {
      // Where the transport takes it: with the loop around a part of the piece, a time outside it is the part's start.
      const sec = pieceSecOf(loopSecOf(asked))
      // The run moves by as much as the playhead: the pass it is in stays.
      page.elapsedSec = Math.max(0, page.elapsedSec + sec - page.playheadSec)
      page.playheadSec = sec
      page.startSec = sec
      if (page.follow === 'held') page.follow = 'on'
    },
    playFromStart: () => {
      const sec = pieceSecOf(loopSecOf(page.startSec))
      page.elapsedSec = Math.max(0, page.elapsedSec + sec - page.playheadSec)
      page.playheadSec = sec
      page.transport = 'playing'
      if (page.follow === 'held') page.follow = 'on'
    },
    setPass: (pass) => {
      page.pass = Math.max(0, Math.floor(pass))
      // The run goes with the pass, as the transport's does: each lane is where it is on that pass.
      if (arrangement.snapshot.loopEnabled) page.elapsedSec = page.pass * loopSpanSec() + loopSecOf(page.playheadSec)
    },
    holdTape: (speed) => {
      if (speed !== 1 && page.recording.state !== 'idle') return false
      page.tapeSpeed = clampTapeSpeed(speed)
      return true
    },
    setZoom: (zoom) => {
      page.zoom = clampZoom(zoom)
    },
    setGrid: (grid) => {
      page.grid = grid
      setFieldGrid(grid)
    },
    setClick: (on) => {
      page.click = on
    },
    setFollow: (follow) => {
      page.follow = follow ? 'on' : 'off'
    },
    tempoFollowed: async () => {},
    setTempo: (bpm, runMs) => {
      carryTempo(() => void arrangement.setTempo(bpm, 'here', runMs))
      return arrangement.bpm
    },
    // A session of one, as the desktop app's host gives it: the switches take, and nobody else is there.
    setLink: async (change) => {
      if (page.link.status === 'absent' || page.link.status === 'unavailable') return
      if (change.enabled !== undefined) page.link.status = change.enabled ? 'on' : 'off'
      if (change.startStopSync !== undefined) page.link.startStopSync = change.startStopSync
      if (change.audio !== undefined) page.link.audio = change.audio ? 'waiting' : 'off'
      page.link.sessionBpm = arrangement.bpm
    },
    loadSample: async (sampleId) => engine?.sample(sampleId) ?? null,
    adoptSample: async (sampleId, audio, replacing) => {
      if (!engine) return null
      if (replacing) engine.forgetSample(sampleId)
      return engine.adoptSample(sampleId, audio)
    },
    removeMadeSound: (sampleId) => {
      made.removeSound(sampleId)
      if (page.brush?.id === sampleId) page.brush = null
    },
    playSample: async (sample, fromSec = 0) => {
      page.playingSampleId = sample.id
      // A stand-in for the engine may have no samples at all.
      const lengthSec = engine?.sample?.(sample.id)?.durationSec
      page.auditionAt = lengthSec === undefined ? null : { sec: Math.min(fromSec, lengthSec), lengthSec }
    },
    stopSample: () => {
      page.playingSampleId = null
      page.auditionAt = null
    },
    // As the page does: the folders the person added leave the list, and the voice memos folder stays.
    clearLocalSamples: async () => {
      log.push('clear local')
      page.localFolders = { ...page.localFolders, folders: page.localFolders.folders.filter((folder) => folder.kind !== 'added') }
    },
    removeLocalFolder: async (id) => {
      log.push(`remove local folder ${id}`)
      page.localFolders = { ...page.localFolders, folders: page.localFolders.folders.filter((folder) => folder.id !== id) }
    },
    lookAtLocalFolders: async (id) => void log.push(id === undefined ? 'look at local folders' : `look at local folder ${id}`),
    // As the desktop app does: the folder is read again as it is, or let go with its files.
    lookAtWatchedFolder: async () => void log.push('look at watched folder'),
    stopWatchingFolder: async () => {
      log.push('stop watching')
      const watched = page.watchedFolder
      if (watched && watched !== 'asking') page.watchedFolder = { folder: null, files: [], error: null, more: 0 }
    },
    // As the desktop app with a site that has nothing newer: the look is answered, and the switch is kept.
    checkForAppUpdate: async () => {
      log.push('check for app update')
      const update = page.appUpdate
      if (update && update !== 'asking' && (update.state === 'idle' || update.state === 'current')) {
        page.appUpdate = { ...update, state: 'current', error: null, checkedAt: '2026-10-12T19:45:00.000Z' }
      }
    },
    setAppUpdateAutomatic: async (on) => {
      log.push(`app update automatic ${on}`)
      const update = page.appUpdate
      if (update && update !== 'asking') page.appUpdate = { ...update, automatic: on }
    },
    lookAtAppPermissions: async () => void log.push('look at app permissions'),
    // As the Mac app with a person who allows the microphone when the Mac asks: anything else only opens System Settings.
    askAppPermission: async (permission) => {
      log.push(`ask app permission ${permission}`)
      const allowed = page.appPermissions
      if (allowed && allowed !== 'asking' && permission === 'microphone' && allowed.microphone === 'unasked') {
        page.appPermissions = { ...allowed, microphone: 'allowed' }
      }
    },
    uploadSample: async (name) => {
      log.push(`upload ${name}`)
      library.push({ id: library.length + 1, name, url: `/samples/${library.length + 1}.wav` })
    },
    deleteLibrarySample: async (sampleId) => {
      log.push(`delete ${sampleId}`)
      const at = library.findIndex((sample) => sample.id === sampleId)
      if (at >= 0) library.splice(at, 1)
    },
    pickBrush: (sample) => {
      page.brush = { id: sample.id, name: sample.name, url: sample.url }
      page.selectedId = null
      page.tool = 'paint'
    },
    setBrushRows: (rows) => {
      page.brushRows = rows
    },
    setVary: (amounts) => {
      page.vary = clampVaryAmounts({ ...page.vary, ...amounts })
    },
    setTool: (tool) => {
      page.tool = tool
    },
    select: (strokeId, add) => {
      partHeld = null
      alsoSelected = add && strokeId !== null ? { with: strokeId, ids: [...page.selectedIds] } : { with: null, ids: [] }
      page.selectedId = strokeId
      if (strokeId !== null) page.selectedMarkerId = null
    },
    // As the page selects a part: its strokes are the selection, and over whole strokes only there is no part.
    selectPart: (fromSec, toSec, strokeIds) => {
      const next = rangeOf(arrangement.strokes, fromSec, toSec, strokeIds)
      if (!next) return null
      const last = next.ids[next.ids.length - 1]
      alsoSelected = { with: last, ids: [...next.ids] }
      page.selectedId = last
      page.selectedMarkerId = null
      partHeld = cutsInto(next, arrangement.strokes) ? { range: next, stamp: rangeStamp(next, arrangement.strokes) } : null
      return next
    },
    // Merge without a render behind it: what a merge comes to is worked out as on the page, and the
    // take is as long as its parts were.
    mergeStrokes: async (ids) => {
      log.push(`merge ${ids.join(' ')}`)
      const wanted = new Set(ids)
      const plan = planMerge({
        selected: arrangement.strokes.filter((stroke) => wanted.has(stroke.id)),
        strokes: arrangement.strokes,
        score: arrangement.score,
        depth: arrangement.snapshot.depth,
        channelsOf: () => 2,
      })
      if (!plan.ok) return { merged: false, reason: plan.why }
      const soundId = nextTakeSampleId(takes.map((take) => take.id))
      const name = `${MERGED_LABEL} ${takeNumber(soundId)}`
      const url = takeUrl(soundId)
      takes.push({ id: soundId, name, url, durationSec: plan.spanSec })
      host.ensureSound(soundId, name, url)
      const field = mergedField(
        plan,
        { sampleId: soundId, name, url, durationSec: plan.spanSec },
        arrangement.strokes,
        LOOP_LENGTH_SEC,
      )
      arrangement.commit(field.strokes, 'Merge strokes', joinOps(arrangement.score, plan, soundId))
      host.select(field.stroke.id)
      return {
        merged: true,
        stroke: field.stroke,
        parts: plan.parts.length,
        left: plan.left.length,
        place: plan.place,
        channel: plan.channel,
        back: field.back,
        over: field.over,
        note: mergeNote(plan, name, field),
      }
    },
    selectMarker: (markerId) => {
      page.selectedMarkerId = markerId
      if (markerId !== null) page.selectedId = null
    },
    selectVisual: (visualId) => {
      page.visuals = { ...page.visuals, selectedId: visualId }
    },
    selectPedal: (device) => {
      page.visuals = { ...page.visuals, pedal: device }
    },
    showVisuals: (show) => {
      const behind = { ...page.visuals.behind, ...show.behind }
      page.visuals = { ...page.visuals, ...show, behind: { ...behind, strength: behindStrength(behind.strength) } }
    },
    // No picture is painted and nothing sounds here: the view is on or off, and every line is empty.
    visualSync: () => ({ on: page.visuals.sync, hearing: false, speakersMs: 0, screenMs: 25, spanSec: 8, piece: { behindMs: null, sure: false }, pictures: [] }),
    // A window opens here as it does in the desktop app: with nothing in its way.
    showVisualScreen: (shown) => {
      page.visuals = { ...page.visuals, screen: shown }
      return true
    },
    ensureSound: (sampleId, name, url) =>
      arrangement.ensureSound({ sampleId, name, url, colour: 1, durationSec: null }),
    // As on the page: kept together, they are one commit and so one undo step.
    keepProposals: (ids, by) => {
      const kept = proposals.keep(ids, by, LOOP_LENGTH_SEC)
      if (kept.length === 0) return
      for (const { stroke } of kept) host.ensureSound(stroke.sampleId, stroke.name, stroke.url)
      arrangement.commit(
        [...arrangement.strokes, ...kept.map((proposal) => proposal.stroke)],
        kept.length === 1 ? 'Keep proposed stroke' : 'Keep proposed strokes',
      )
    },
    dropProposals: (ids, by) => void proposals.answer(ids, 'dropped', by),
    // As on the page: the sketch goes and its stroke is laid in one commit.
    fillSketch: (sketchId, stroke) => {
      if (sketches.take([sketchId]).length === 0) return
      host.ensureSound(stroke.sampleId, stroke.name, stroke.url)
      arrangement.commit([...arrangement.strokes, stroke], 'Fill sketch')
      page.selectedId = stroke.id
    },
    dropSketches: (ids) => void sketches.take(ids),
    // As on the page: a piece that stands still starts playing.
    goToScene: (sceneId, moves) => {
      if (!perform.go(sceneId, moves)) return false
      if (page.transport === 'stopped') host.playFromStart()
      else if (page.transport === 'paused') host.setTransport('playing')
      return true
    },
    // No engine plays under Node: a cue is asked for and nothing sounds.
    playCue: (cueId) => Promise.resolve(perform.cue(cueId)),
    fireSound: (soundId) => Promise.resolve(perform.fire(soundId)),
    dealHand: () => hand.deal(),
    // As on the page: one commit, and the throw before it taken back first where that was asked for.
    scatterHand: ({ throw: nth, again = false } = {}) => {
      const tookBack =
        again &&
        lastThrow !== null &&
        lastOf(arrangement.undoSteps) === lastThrow.step &&
        arrangement.undoSince(lastThrow.before)
      const throwNumber = nth ?? (throws += 1)
      const before = arrangement.undoSteps
      const laid = scatterHand({
        sounds: hand.hand(),
        strokes: arrangement.strokes,
        seed: hand.snapshot.seed,
        throw: throwNumber,
        loopSec: LOOP_LENGTH_SEC,
        beatSec: beatSecAt(arrangement.bpm),
        decodedSec: () => null,
      })
      lastThrow = null
      if (laid.length > 0) {
        for (const stroke of laid) host.ensureSound(stroke.sampleId, stroke.name, stroke.url)
        arrangement.commit([...arrangement.strokes, ...laid], 'Scatter the hand')
        const step = lastOf(arrangement.undoSteps)
        lastThrow = step === undefined || before.includes(step) ? null : { step, before }
        page.selectedId = null
        page.transport = 'playing'
      }
      return { laid, again: tookBack, throw: throwNumber }
    },
    showChannel: (channel) => {
      page.deviceChannel = channel
      showView('chain')
    },
    changeInstrument: async (deviceId) => {
      page.instrumentError = null
      try {
        if (await engine?.setInstrument(deviceId, undefined, undefined, AGENT_AUTHOR)) {
          page.instrumentId = deviceId
          relock()
        }
      } catch (error) {
        page.instrumentError = error instanceof Error ? error.message : String(error)
      }
    },
    // With no audio behind it: the piece names the instrument, and the Zone Sampler is under the keys.
    loadMadeInstrument: async (id) => {
      const instrument = made.instrument(id)
      if (!instrument) return 'That instrument is not in the library.'
      log.push(`load instrument ${instrument.name}`)
      page.instrumentError = null
      page.instrumentId = ZONE_INSTRUMENT
      relock()
      const usedBytes = instrumentBytes(instrument.sounds)
      page.madeInstrument = { ...NO_MADE_INSTRUMENT, named: { id, name: instrument.name }, instrument, usedBytes }
      return null
    },
    deleteMadeInstrument: (id) => {
      if (page.madeInstrument.named?.id === id) return 'This piece plays it: pick another instrument first, then delete it.'
      log.push(`delete instrument ${id}`)
      return made.removeInstrument(id) ? null : 'That instrument is not in the library.'
    },
    // With no audio behind it: the instrument's row is the one that previews.
    previewMadeInstrument: async (id) => {
      const instrument = made.instrument(id)
      if (!instrument) return EDIT_NO_INSTRUMENT
      log.push(`preview instrument ${instrument.name}`)
      page.previewingId = instrumentPatchId(id)
      return null
    },
    // No recording is behind an instrument here: its sounds are read at `STAND_IN_SAMPLE_RATE`.
    instrumentSounds: async (id, where) => {
      const seen = seenSounds(soundEdits, id, where)
      return seen.refused !== undefined ? seen : { ...seen, sampleRate: STAND_IN_SAMPLE_RATE }
    },
    editInstrumentSounds: async (id, sound, change, where) => {
      const outcome = changeSounds(soundEdits, id, sound, change === null ? null : editFromSeconds(change, STAND_IN_SAMPLE_RATE), where, AGENT_AUTHOR)
      if (outcome.refused !== undefined) return outcome
      log.push(`edit instrument ${outcome.instrument.name} ${sound ?? 'every sound'}${change === null ? ' reset' : ''}${outcome.where === 'piece' ? ' in the piece' : ''}`)
      showPlayed()
      return { ...outcome, sampleRate: STAND_IN_SAMPLE_RATE }
    },
    hearInstrumentSound: async (id, sound, where) => {
      const seen = seenSounds(soundEdits, id, where)
      if (seen.refused !== undefined) return seen.refused
      if (!seen.instrument.sounds.some((one) => one.name === sound)) return `“${seen.instrument.name}” has no sound called “${sound}”.`
      log.push(`hear instrument ${seen.instrument.name} ${sound}`)
      return null
    },
    saveInstrumentSounds: (id, to, name) => {
      const outcome = to === 'new' ? saveSoundsAsNew(soundEdits, id, name, AGENT_AUTHOR) : saveSoundsToInstrument(soundEdits, id)
      if (outcome.refused === undefined) log.push(`save sounds of ${id} ${to === 'new' ? `as ${outcome.instrument.name}` : 'to the instrument'}`)
      showPlayed()
      return outcome
    },
    revertInstrumentSounds: (id) => {
      const outcome = revertSounds(soundEdits, id, AGENT_AUTHOR)
      if (outcome.refused === undefined) log.push(`revert sounds of ${outcome.instrument.name}`)
      showPlayed()
      return outcome
    },
    // Walk with no microphone: on a station made a remote (`page.walk.remote`) a catch that ends is three seconds, kept by a main station that is not there.
    walkCatch: async (change) => {
      log.push(`walk ${JSON.stringify(change)}`)
      const refuse = (reason: string) => {
        page.walk = { ...page.walk, note: reason }
        return { ok: false as const, reason }
      }
      if (change.autoPlace !== undefined) page.walk = { ...page.walk, autoPlace: change.autoPlace }
      if (change.on === undefined) return { ok: true, kept: null }
      if (!page.walk.remote) return refuse(WALK_NOT_REMOTE)
      if (change.on) {
        if (!page.walk.allowed) return refuse(WALK_AGENT_MIC)
        page.walk = { ...page.walk, phase: 'recording', seconds: 0, note: null }
        return { ok: true, kept: null }
      }
      if (page.walk.phase !== 'recording') return refuse(WALK_NOT_RECORDING)
      const kept = { soundId: nextTakeSampleId(takes.map((one) => one.id)), name: 'Walk 1', durationSec: 3, placed: page.walk.autoPlace }
      page.walk = { ...page.walk, phase: 'idle', last: kept, note: null }
      return { ok: true, kept }
    },
    // The main station's side: parts are put together as on the page, and a whole catch is a take a second a 10,000 bytes long; none is decoded.
    takeCatch: async (part) => {
      log.push(`take catch ${part.catchId} ${part.part}/${part.parts}`)
      const taken = walkInbox.take(part, Date.now())
      if (taken.state !== 'whole') return taken
      if (!engine) return { state: 'refused', reason: WALK_MAIN_NO_AUDIO }
      const soundId = nextTakeSampleId(takes.map((one) => one.id))
      const name = `${taken.name ?? 'Walk'} ${takes.length + 1}`
      const durationSec = Math.max(0.1, taken.bytes.length / 10_000)
      takes.push({ id: soundId, name, url: takeUrl(soundId), durationSec })
      return { state: 'kept', kept: { soundId, name, durationSec, placed: taken.autoPlace } }
    },
    // No file is ever picked here; a test sets `page.instrumentFiles.waiting` to stand for one that did not fit.
    thinInstrument: async () => {
      log.push('thin instrument')
      if (!page.instrumentFiles.waiting) {
        page.instrumentFiles = { note: IMPORT_NOTHING_WAITS, waiting: false }
        return { instrument: null, report: [IMPORT_NOTHING_WAITS], overBudget: false }
      }
      const take = nextTakeSampleId(takes.map((one) => one.id))
      const called = made.freeInstrumentName('Opened')
      takes.push({ id: take, name: called, url: takeUrl(take), durationSec: 1 })
      const instrument: MadeInstrument = {
        kind: 'instrument',
        id: `imported-${take}`,
        name: called,
        from: 'imported',
        take,
        sounds: [{ name: 'c3.wav', start: 0, frames: 48000, channels: 1 }],
        zones: [{ sample: 'c3.wav', rootKey: 48, loKey: 0, hiKey: 127 }],
        createdAt: 0,
      }
      made.saveInstrument(instrument)
      const report = [`Opened “${instrument.name}”.`, 'To fit 61.0 MB it was loaded with stereo folded to mono.']
      page.instrumentFiles = { note: report.join('\n'), waiting: false }
      return { instrument, report, overBudget: false }
    },
    dismissInstrumentNote: () => {
      log.push('dismiss instrument note')
      page.instrumentFiles = { note: null, waiting: false }
    },
    exportInstrument: async (id, format) => {
      log.push(`export instrument ${id} ${format}`)
      const instrument = made.instrument(id)
      if (!instrument) return { saved: null, report: ['That instrument is not in the library.'] }
      const saved = `${instrument.name} ${format}.zip`
      const report = [`“${instrument.name}” was written as ${saved}.`]
      page.instrumentFiles = { note: report.join('\n'), waiting: false }
      return { saved, report }
    },
    loadPreset: async (preset) => {
      page.patchError = null
      try {
        await engine?.loadPreset(preset, AGENT_AUTHOR)
      } catch (error) {
        page.patchError = error instanceof Error ? error.message : String(error)
      }
      if (engine) page.instrumentId = engine.instrumentId
      relock()
    },
    loadChain: async (chain, channel, sound) => {
      // As the page does (use-factory.ts): one chain at a time, and one asked for meanwhile does not start.
      if (chainBusy) return false
      chainBusy = true
      page.patchError = null
      try {
        await engine?.loadChain(channel, chain, sound?.sampleId ?? null, AGENT_AUTHOR)
      } catch (error) {
        page.patchError = error instanceof Error ? error.message : String(error)
      } finally {
        chainBusy = false
      }
      return true
    },
    previewPreset: (preset) => {
      page.previewingId = preset.id
    },
    previewChain: (chain) => {
      page.previewingId = chain.id
    },
    stopPreview: () => {
      page.previewingId = null
    },
    setControl: (id, value) => {
      arrangement.setControl(id, value)
    },
    setMapMode: (mode) => {
      surface.cancelLearn()
      page.map = { mode, picked: null, waiting: false }
      // One thing is picked at a time, as on the page.
      if (mode !== null) page.sing = { ...page.sing, picking: null }
    },
    pickMapTarget: (target) => {
      const midi = page.map.mode === 'midi'
      if (midi && target) surface.beginLearn(target.target, { inferMode: true })
      else surface.cancelLearn()
      page.map = {
        ...page.map,
        picked: target ? controlTargetKey(target.target) : null,
        waiting: midi && target !== null,
      }
      if (target) mapLabels.set(controlTargetKey(target.target), target.label)
    },
    // A test host has no page of buttons: the workstation's fixed controls, the markers, and the performance's.
    mapTargets: () => [
      ...LIVE_CONTROLS.map((spec) => ({ target: spec.target, label: `${spec.group} ${spec.label}` })),
      ...markerMapTargets(),
      ...performMapTargets(),
      ...recordMapTargets(),
    ],
    mapLabel: (target) => mapLabels.get(controlTargetKey(target)) ?? fallbackTargetLabel(target),
    mapControl: (kind, source, target) => {
      mapLabels.set(controlTargetKey(target.target), target.label)
      ;(kind === 'key' ? keySurface : surface).map({ source, target: target.target })
    },
    unmapControl: (kind, target) => (kind === 'key' ? keySurface : surface).unmap(target),
    clearMap: (kind) => (kind === 'key' ? keySurface : surface).clear(),
    setLatch: (on) => {
      page.latch = on
      noteRouter.latch = on
    },
    setScaleOn: (on) => {
      page.scaleOn = on
      relock()
    },
    setScale: (scale) => {
      arrangement.setKey(scale)
      relock()
    },
    setTuning: (tuning, key) => {
      arrangement.setTuning(tuning, key)
      relock()
    },
    setNoteMaker: (maker, label) => arrangement.setMaker(maker, label),
    keyTuning: () => noteRouter.tuning(),
    // Here no factory sound is rendered in a tuning: one plays as written.
    soundTuning: (sampleId) => {
      const { tuning } = arrangement.snapshot
      if (sampleId === undefined) return pieceTuning(tuning, page.scale.root, loopChordRoot())
      const plain = { tuning, root: page.scale.root }
      const recipe = made.sound(sampleId)
      if (recipe) return madeKeyTuning(recipe, plain) ?? plain
      return factorySample(sampleId) ? EQUAL_TUNING : plain
    },
    setChords: (setup, label) => arrangement.setChords(setup, label),
    setChordsPlaying: (playing) => {
      page.chordsPlaying = playing && engine !== null
      page.chordStep = page.chordsPlaying ? 0 : -1
    },
    pickChord: (slot) => {
      if (page.chordHold !== null) page.chordHold = slot
      else picked = picked === slot ? null : slot
    },
    setChordHold: (hold) => {
      page.chordHold = hold ? page.chordTarget : null
      picked = null
    },
    setChordDrift: (drift) => {
      const { drift: _was, ...kept } = arrangement.snapshot.chords
      if (drift !== (_was === true)) {
        arrangement.setChords(drift ? { ...kept, drift: true } : kept, drift ? 'Drift on' : 'Drift off')
      }
    },
    enableLiveInput: async () => void log.push('input on'),
    disableLiveInput: () => void log.push('input off'),
    measureLatency: async () => void log.push('measure'),
    setInputDevice: (deviceId) => {
      page.input = { ...page.input, deviceId }
    },
    setInputMode: (mode) => {
      page.input = { ...page.input, mode }
    },
    setSecondInput: (change) => {
      page.input = { ...page.input, second: { ...page.input.second, ...change } }
    },
    setOutputDevice: async (deviceId) => {
      const label = page.output.devices.find((device) => device.id === deviceId)?.label ?? null
      page.output = { ...page.output, deviceId, activeId: deviceId, activeLabel: deviceId === null ? page.output.systemLabel : label }
      return true
    },
    setOutputBuffer: (buffer) => {
      page.output = { ...page.output, buffer }
    },
    setRecordWet: (recordWet) => {
      page.input = { ...page.input, recordWet }
    },
    setLayerFade: (layerFadeDb) => {
      page.input = { ...page.input, layerFadeDb }
    },
    // The record button without a microphone behind it: it runs the loop and
    // records when the input is on, and says why not when it is off.
    startRecording: async () => {
      log.push('record')
      if (!page.input.enabled) {
        page.recording = { state: 'idle', error: 'The live input could not be opened. The Input tab says why.' }
        return
      }
      page.transport = 'playing'
      page.recording = { state: 'recording', error: null }
    },
    stopRecording: async () => {
      log.push('stop recording')
      page.recording = { state: 'idle', error: null }
    },
    // The keep button without a buffer behind it: it keeps as many seconds
    // as the page says it holds, as a take, and says so when it holds none.
    keepPlayed: async (atSec, from) => {
      log.push(atSec === undefined ? 'keep' : `keep at ${atSec}${from ? ` from ${from}` : ''}`)
      const { sections } = page.keep
      const at = sections.filter(
        (held) =>
          atSec === undefined ||
          ((from === undefined || held.from === from) && atSec >= held.startSec && atSec <= held.startSec + held.durationSec),
      )
      if (atSec !== undefined && at.length === 0) {
        return { kept: false, reason: `No section of what was played is drawn at ${atSec.toFixed(1)} s.` }
      }
      // With no sections told of, it keeps as many seconds as the page says it holds.
      const cut: { from?: string; durationSec: number; notes: number }[] =
        at.length > 0 ? at : page.keep.heldSec > 0 ? [{ durationSec: page.keep.heldSec, notes: 0 }] : []
      if (cut.length === 0) return { kept: false, reason: 'Nothing was played in the last 32 seconds.' }
      const kept = cut.map((section) => {
        const soundId = nextTakeSampleId(takes.map((take) => take.id))
        const name = `${section.from === 'input' ? 'Input' : 'Keys'} ${takeNumber(soundId)}`
        takes.push({ id: soundId, name, url: takeUrl(soundId), durationSec: section.durationSec })
        return { soundId, name, durationSec: section.durationSec, strokes: [], notes: section.notes }
      })
      const left = sections.filter((held) => !at.includes(held))
      page.keep = {
        ...page.keep,
        heldSec: left.reduce((total, held) => total + held.durationSec, 0),
        sections: left,
      }
      return { kept: true, takes: kept }
    },
    setKeepSource: (source) => {
      page.keep = { state: 'idle', source, heldSec: 0, sections: [] }
    },
    setRecordMode: (mode) => {
      log.push(`record mode ${mode}`)
      page.record = { ...page.record, mode, inside: true }
    },
    // Freeze with nothing sounding behind it: a hold is held, and counts as two seconds of a moment once let go.
    setFreeze: async (change) => {
      log.push(`freeze ${JSON.stringify(change)}`)
      const latch = change.latch ?? page.freeze.latch
      const held = change.hold ?? (change.latch === false ? false : page.freeze.held)
      page.freeze = { held, latch, heldSec: held || page.freeze.held ? 2 : page.freeze.heldSec, note: null }
      page.record = { ...page.record, running: held ? ['freeze'] : [], ...(change.hold ? { mode: 'freeze' as const, inside: true } : {}) }
    },
    keepFrozen: async () => {
      log.push('keep frozen')
      if (page.freeze.heldSec === 0) {
        const reason = 'Nothing has been frozen: hold Freeze while the keys or the input sound, then Keep.'
        page.freeze = { ...page.freeze, note: reason }
        return { kept: false, reason }
      }
      const soundId = nextTakeSampleId(takes.map((take) => take.id))
      const name = `Freeze ${takeNumber(soundId)}`
      const durationSec = page.freeze.heldSec
      takes.push({ id: soundId, name, url: takeUrl(soundId), durationSec })
      page.freeze = { ...page.freeze, held: false, heldSec: 0 }
      page.record = { ...page.record, running: [] }
      return { kept: true, takes: [{ soundId, name, durationSec, strokes: [], notes: 0 }] }
    },
    // Grains with nothing sounding behind it: a sound opens when it is one the page lists, and a press counts as two seconds heard.
    openGrains: async (what) => {
      log.push(`open grains ${JSON.stringify(what)}`)
      const soundId = what.soundId ?? page.grains.openable?.soundId
      const found = soundId === undefined ? undefined : sounds().find((sound) => sound.id === soundId)
      if (!found) {
        page.grains = { ...page.grains, note: 'No sound is open: pick one in the browser or select a stroke, then Open.' }
        return false
      }
      page.grains = { ...page.grains, sound: { soundId: found.id, name: found.name, durationSec: found.durationSec ?? 4 }, spot: what.at ?? null, sounding: false, note: null }
      page.record = { ...page.record, mode: 'grains', inside: true }
      return true
    },
    playGrains: async (change) => {
      log.push(`play grains ${JSON.stringify(change)}`)
      const { on, at, pitch, ...rest } = change
      const set = Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== undefined))
      let next = { ...page.grains, ...set, ...(pitch === undefined ? {} : { pitch }) }
      if (on === true && next.sound === null) next = { ...next, note: 'No sound is open: pick one in the browser or select a stroke, then Open.' }
      else if (on === true) next = { ...next, sounding: true, spot: at ?? next.spot ?? 0.5, heldSec: 2, note: null }
      else if (on === false) next = { ...next, sounding: false }
      else if (at !== undefined && next.sounding) next = { ...next, spot: at }
      page.grains = next
      page.record = { ...page.record, running: next.sounding ? ['grains'] : [], ...(on ? { mode: 'grains' as const, inside: true } : {}) }
    },
    // A drag counts as its own length heard.
    scrubGrains: async (change) => {
      log.push(`scrub grains ${JSON.stringify(change)}`)
      if (change.on !== undefined) page.grains = { ...page.grains, scrub: change.on, sounding: false, ...(change.on ? {} : { scrubSec: 0 }) }
      if (change.from === undefined || change.to === undefined) return true
      if (page.grains.sound === null) {
        page.grains = { ...page.grains, note: 'No sound is open: pick one in the browser or select a stroke, then Open.' }
        return false
      }
      page.grains = { ...page.grains, scrub: true, spot: change.to, scrubSec: change.from === change.to ? 0 : (change.seconds ?? 2), note: null }
      page.record = { ...page.record, mode: 'grains', inside: true }
      return true
    },
    keepGrains: async () => {
      log.push('keep grains')
      if (page.grains.scrubSec > 0) {
        const soundId = nextTakeSampleId(takes.map((take) => take.id))
        const name = `Scrub ${takeNumber(soundId)}`
        const durationSec = page.grains.scrubSec
        takes.push({ id: soundId, name, url: takeUrl(soundId), durationSec })
        page.grains = { ...page.grains, scrubSec: 0 }
        return { kept: true, takes: [{ soundId, name, durationSec, strokes: [], notes: 0 }] }
      }
      if (page.grains.heldSec === 0) {
        const reason = page.grains.scrub ? 'Nothing was scrubbed: drag across the wave, then Keep.' : 'Nothing was played: open a sound, press a spot on it, then Keep.'
        page.grains = { ...page.grains, note: reason }
        return { kept: false, reason }
      }
      const soundId = nextTakeSampleId(takes.map((take) => take.id))
      const name = `Grains ${takeNumber(soundId)}`
      const durationSec = page.grains.heldSec
      takes.push({ id: soundId, name, url: takeUrl(soundId), durationSec })
      page.grains = { ...page.grains, sounding: false, heldSec: 0 }
      page.record = { ...page.record, running: [] }
      return { kept: true, takes: [{ soundId, name, durationSec, strokes: [], notes: 0 }] }
    },
    grainsAsInstrument: async () => {
      log.push('grains as instrument')
      if (page.grains.sound === null) return false
      page.grains = { ...page.grains, sounding: false }
      page.instrumentId = 'grain-synth'
      return true
    },
    // Play this as the page has it, in the tests' key (C major) on its own chord; Another takes the next shape.
    setPrompt: (change) => {
      log.push(`prompt ${JSON.stringify(change)}`)
      const kind = change.kind ?? page.prompt.kind
      let index = kind === page.prompt.kind ? shapeNamed(kind, page.prompt.name) : 0
      if (change.shape !== undefined) {
        index = shapeNamed(kind, change.shape)
        if (index < 0) return false
      } else if (change.another) index = (index + 1) % PROMPT_SHAPES[kind].length
      page.prompt = describeTestPrompt(kind, index, true)
      page.record = { ...page.record, mode: 'play', inside: true }
      return true
    },
    // Answer with nothing sounding behind it: switched on it is in the call of its first round, and one answer counts as played.
    setAnswer: async (change) => {
      log.push(`answer ${JSON.stringify(change)}`)
      const { on, ...rest } = change
      const set = Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== undefined))
      let next = { ...page.answer, ...set }
      next = { ...next, lengthSec: next.beats * 0.5 }
      if (on === true && next.from === 'stroke' && page.selectedId === null) {
        next = { ...next, note: 'No stroke is selected to call from: select one on the field, or call from the key.' }
      } else if (on === true) next = { ...next, on: true, phase: 'call', round: 1, note: null }
      else if (on === false) next = { ...next, on: false, phase: null }
      page.answer = next
      answered = answered || next.on
      page.record = { ...page.record, running: next.on ? ['answer'] : [], ...(on ? { mode: 'answer' as const, inside: true } : {}) }
    },
    keepAnswer: async () => {
      log.push('keep answer')
      page.answer = { ...page.answer, on: false, phase: null }
      page.record = { ...page.record, running: [] }
      if (!answered) {
        const reason = 'Nothing was played in answer: switch Answer on, play after the call, then Keep.'
        page.answer = { ...page.answer, note: reason }
        return { kept: false, reason }
      }
      answered = false
      const soundId = nextTakeSampleId(takes.map((take) => take.id))
      const name = `Answer ${takeNumber(soundId)}`
      takes.push({ id: soundId, name, url: takeUrl(soundId), durationSec: page.answer.lengthSec })
      return { kept: true, takes: [{ soundId, name, durationSec: page.answer.lengthSec, strokes: [], notes: 0 }] }
    },
    // Tape with nothing sounding behind it: a recording that is ended is a reel of two seconds, and a reel that has played has two seconds in hand.
    setTape: async (change) => {
      log.push(`tape ${JSON.stringify(change)}`)
      const { record, play, ...rest } = change
      const set = Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== undefined))
      let next = { ...page.tape, ...set, note: null as string | null }
      if (record === true) next = { ...next, recording: true, playing: false }
      else if (record === false && next.recording) next = { ...next, recording: false, reel: { durationSec: next.fast ? 4 : 2, fast: next.fast } }
      if (play === true && next.reel === null) next = { ...next, note: 'The reel is empty: press Rec, play or sing, and press it again.' }
      else if (play === true) next = { ...next, playing: true, passSec: 2 }
      else if (play === false) next = { ...next, playing: false }
      page.tape = next
      const running = page.record.running.filter((mode) => mode !== 'tape')
      page.record = { ...page.record, running: next.recording || next.playing || next.shadow ? [...running, 'tape'] : running, ...(record || play ? { mode: 'tape' as const, inside: true } : {}) }
    },
    // Shadow with nothing sounding behind it: switched on, two seconds of a line count as played.
    setShadow: async (change) => {
      log.push(`shadow ${JSON.stringify(change)}`)
      let next = { ...page.tape, note: null as string | null }
      if (change.after !== undefined) next = { ...next, after: change.after }
      if (change.kind !== undefined) next = { ...next, kind: change.kind }
      if (change.on === true && next.from === 'piece') next = { ...next, note: 'Shadow follows what is played: set From to Input or Keys, then switch Shadow on again.' }
      else if (change.on === true) next = { ...next, shadow: true, lineSec: 2, keeps: next.keeps === 'reel' ? 'both' : next.keeps }
      else if (change.on === false) next = { ...next, shadow: false }
      page.tape = next
      const running = page.record.running.filter((mode) => mode !== 'tape')
      page.record = { ...page.record, running: next.recording || next.playing || next.shadow ? [...running, 'tape'] : running, ...(change.on ? { mode: 'tape' as const, inside: true } : {}) }
    },
    // Pull instrument with no sound behind it: a sound that opens has C2, a hit, C3 and a softer C3 in it, a second each.
    openPull: async (soundId) => {
      log.push(`open pull ${soundId}`)
      const found = sounds().find((sound) => sound.id === soundId)
      if (!found) {
        page.pull = { ...page.pull, note: PULL_NO_SOUND }
        return false
      }
      const moment = (id: number, key: number | null, levelDb: number): PullMoment => ({ id, fromSec: id * 1.5 - 1, toSec: id * 1.5, key, cents: 0, levelDb, kept: false, landsOn: key })
      page.pull = { ...page.pull, sound: { soundId, name: found.name, durationSec: found.durationSec ?? 8 }, moments: [moment(1, 36, -10), moment(2, null, -8), moment(3, 48, -10), moment(4, 48, -24)], hearing: null, name: '', usedBytes: 0, note: null }
      return true
    },
    closePull: () => {
      log.push('close pull')
      page.pull = { ...page.pull, sound: null, moments: [], hearing: null, usedBytes: 0, note: null }
    },
    setPull: async (change) => {
      log.push(`pull ${JSON.stringify(change)}`)
      let done = true
      let next = { ...page.pull, note: null as string | null }
      const has = (id: number) => next.moments.some((moment) => moment.id === id)
      const keep = (ids: readonly number[], kept: boolean) => {
        if (!ids.every(has)) {
          done = false
          next = { ...next, note: PULL_NO_MOMENT }
        }
        next = { ...next, moments: next.moments.map((moment) => (ids.includes(moment.id) ? { ...moment, kept } : moment)) }
      }
      if (change.hitsFrom !== undefined) next = { ...next, hitsFrom: change.hitsFrom }
      if (change.name !== undefined) next = { ...next, name: change.name }
      if (change.keepAllNotes) keep(next.moments.filter((moment) => moment.key !== null).map((moment) => moment.id), true)
      if (change.keepNone) keep(next.moments.map((moment) => moment.id), false)
      if (change.keep) keep(change.keep, true)
      if (change.letGo) keep(change.letGo, false)
      if (change.hear !== undefined) {
        if (change.hear !== null && !has(change.hear)) {
          done = false
          next = { ...next, note: PULL_NO_MOMENT }
        } else next = { ...next, hearing: change.hear }
      }
      // Where each kept hit lands, and what is kept takes: a second of mono each.
      const kept = next.moments.filter((moment) => moment.kept)
      const keys = hitKeys(kept.filter((moment) => moment.key === null).length, kept.flatMap((moment) => (moment.key === null ? [] : [moment.key])), next.hitsFrom)
      let hit = 0
      next = { ...next, usedBytes: kept.length * 48000 * 4, moments: next.moments.map((moment) => (moment.key !== null ? moment : { ...moment, landsOn: moment.kept ? (keys[hit++] ?? null) : null })) }
      page.pull = next
      return done
    },
    makePulled: async () => {
      log.push('make pulled')
      const open = page.pull.sound
      const kept = page.pull.moments.filter((moment) => moment.kept && moment.landsOn !== null)
      const refuse = (reason: string): MadeOutcome => {
        page.pull = { ...page.pull, note: reason }
        return { made: false, reason }
      }
      if (!open) return refuse(PULL_NO_SOUND)
      if (kept.length === 0) return refuse(PULL_NOTHING_KEPT)
      const take = nextTakeSampleId(takes.map((one) => one.id))
      const name = made.freeInstrumentName(page.pull.name || `${open.name} instrument`)
      takes.push({ id: take, name, url: takeUrl(take), durationSec: kept.length })
      const called = (moment: PullMoment) => `${moment.key === null ? 'hit ' : ''}${keyName(moment.landsOn!)} ${moment.id}`
      const instrument: MadeInstrument = {
        kind: 'instrument',
        id: `pulled-${take}`,
        name,
        from: 'pulled',
        take,
        sounds: kept.map((moment, index) => ({ name: called(moment), start: index * 48000, frames: 48000, channels: 1 as const })),
        zones: kept.map((moment) => ({ sample: called(moment), rootKey: moment.landsOn!, ...(moment.key === null ? { loKey: moment.landsOn!, hiKey: moment.landsOn!, pitchTrack: 0 } : {}) })),
        createdAt: 0,
      }
      made.saveInstrument(instrument)
      page.pull = { ...page.pull, sound: null, moments: [], hearing: null, usedBytes: 0, name: '', note: null }
      const refused = await host.loadMadeInstrument(instrument.id)
      return { made: true, instrument, notLoaded: refused }
    },
    // Instrument with nobody playing: recording, it has caught C2, C3 and C4, a second each; Stop makes an instrument of them.
    sampleInstrument: async (change) => {
      log.push(`sample instrument ${JSON.stringify(change)}`)
      let next = { ...page.sampling, note: null as string | null }
      let done = true
      let madeNow: MadeOutcome | null = null
      let asked: number | null = null
      const sampled = (keys: readonly number[]) => keyReach(keys).map((one) => ({ key: one.key, name: keyName(one.key), takes: 1, layers: 1, lo: one.lo, hi: one.hi }))
      const lastOf = (keys: readonly { key: number }[]) => {
        const key = keys[keys.length - 1]?.key
        return key === undefined ? null : { id: keys.length, key, name: keyName(key), cents: 0, durationSec: 1, levelDb: -12 }
      }
      if (change.again !== undefined) next = { ...next, again: change.again }
      if (change.name !== undefined) next = { ...next, name: change.name }
      if (change.on === true && !next.recording) {
        if (!page.input.enabled) {
          next = { ...next, note: 'Instrument listens to the live input for notes. It is off.' }
          done = false
        } else {
          const keys = sampled([36, 48, 60])
          next = { ...next, recording: true, keys, last: lastOf(keys), asked: null, usedBytes: keys.length * 48000 * 4, skipped: 0 }
          page.record = { mode: 'instrument', inside: true, running: [...page.record.running.filter((mode) => mode !== 'instrument'), 'instrument'] }
        }
      }
      const without = (keep: (key: number) => boolean) => {
        const keys = sampled(next.keys.map((one) => one.key).filter(keep))
        if (keys.length === next.keys.length) done = false
        next = { ...next, keys, last: lastOf(keys), usedBytes: keys.length * 48000 * 4 }
      }
      if (change.dropLast) without((key) => key !== next.last?.key)
      if (change.dropKey !== undefined) without((key) => key !== change.dropKey)
      if (change.next) {
        asked = nextUsefulKey(next.keys.map((one) => one.key))
        next = { ...next, asked, note: asked === null ? SAMPLE_COVERED : null }
      }
      if (change.on === false) {
        page.record = { ...page.record, running: page.record.running.filter((mode) => mode !== 'instrument') }
        if (next.keys.length === 0) {
          next = { ...next, recording: false, note: SAMPLE_NOTHING }
          madeNow = { made: false, reason: SAMPLE_NOTHING }
          done = false
        } else {
          const take = nextTakeSampleId(takes.map((one) => one.id))
          const name = made.freeInstrumentName(next.name || 'Instrument')
          takes.push({ id: take, name, url: takeUrl(take), durationSec: next.keys.length })
          const instrument: MadeInstrument = {
            kind: 'instrument',
            id: `sampled-${take}`,
            name,
            from: 'played',
            take,
            sounds: next.keys.map((one, index) => ({ name: one.name, start: index * 48000, frames: 48000, channels: 1 as const })),
            zones: next.keys.map((one) => ({ sample: one.name, rootKey: one.key, loKey: one.lo, hiKey: one.hi })),
            createdAt: 0,
          }
          made.saveInstrument(instrument)
          page.sampling = next
          const refused = await host.loadMadeInstrument(instrument.id)
          madeNow = { made: true, instrument, notLoaded: refused }
          next = { ...next, recording: false, keys: [], last: null, asked: null, usedBytes: 0, name: '', note: refused }
        }
      }
      page.sampling = next
      return { done, made: madeNow, asked }
    },
    // The open window with no room behind it: opened, it has heard a minute and two things stood out, at half past two.
    setOpenWindow: async (change) => {
      log.push(`open window ${JSON.stringify(change)}`)
      let next = { ...page.openWindow, note: null as string | null }
      let done = true
      if (change.standOut !== undefined) next = { ...next, standOut: change.standOut }
      if (change.on === true && !next.listening) {
        if (!page.input.enabled) {
          next = { ...next, note: 'The open window listens to the live input. It is off.' }
          done = false
        } else {
          const sinceMs = new Date(2026, 0, 5, 14, 30, 0).getTime()
          const from = Math.max(0, ...next.moments.map((moment) => moment.id))
          next = {
            ...next,
            listening: true,
            sinceMs,
            heardSec: 60,
            moments: [...next.moments, { id: from + 1, atMs: sinceMs + 12000, durationSec: 1.5, byDb: 18 }, { id: from + 2, atMs: sinceMs + 41000, durationSec: 2.5, byDb: 14 }],
          }
        }
      }
      if (change.on === false) next = { ...next, listening: false, sinceMs: null, heardSec: 0 }
      if (change.drop !== undefined) {
        if (!next.moments.some((moment) => moment.id === change.drop)) done = false
        next = { ...next, moments: next.moments.filter((moment) => moment.id !== change.drop) }
      }
      if (change.clear) next = { ...next, moments: [], hearing: null }
      if (change.hear !== undefined) {
        if (change.hear !== null && !next.moments.some((moment) => moment.id === change.hear)) done = false
        else next = { ...next, hearing: change.hear }
      }
      page.openWindow = next
      return done
    },
    keepMoment: async (what) => {
      log.push(`keep moment ${JSON.stringify(what)}`)
      const refuse = (reason: string) => {
        page.openWindow = { ...page.openWindow, note: reason }
        return { kept: false as const, reason }
      }
      const soundId = nextTakeSampleId(takes.map((take) => take.id))
      if (what.toGrains) {
        if (page.openWindow.moments.length === 0) return refuse('Nothing has stood out yet: leave the window open a while.')
        const name = `Moments ${takeNumber(soundId)}`
        const durationSec = page.openWindow.moments.reduce((sum, moment) => sum + moment.durationSec, 0)
        takes.push({ id: soundId, name, url: takeUrl(soundId), durationSec })
        page.grains = { ...page.grains, sound: { soundId, name, durationSec }, spot: null, sounding: false, note: null }
        page.record = { ...page.record, mode: 'grains', inside: true }
        return { kept: true, takes: [{ soundId, name, durationSec, strokes: [], notes: 0 }] }
      }
      const moment = page.openWindow.moments.find((one) => one.id === what.id)
      if (!moment) return refuse('That moment is no longer held.')
      const name = `Moment ${takeNumber(soundId)}`
      takes.push({ id: soundId, name, url: takeUrl(soundId), durationSec: moment.durationSec })
      page.openWindow = { ...page.openWindow, moments: page.openWindow.moments.filter((one) => one !== moment), note: null }
      return { kept: true, takes: [{ soundId, name, durationSec: moment.durationSec, strokes: [], notes: 0 }] }
    },
    // Clean with no sound behind it: a sound that opens has two parts found, a fifth and a half of the way in, each a tenth of a second.
    openClean: async (what) => {
      log.push(`open clean ${JSON.stringify(what)}`)
      const soundId = what.soundId ?? page.grains.openable?.soundId
      const found = soundId === undefined ? undefined : sounds().find((sound) => sound.id === soundId)
      if (!found) {
        page.clean = { ...page.clean, note: 'No sound is open to clean: press Clean on a sound\'s row or on a selected stroke.' }
        return false
      }
      const durationSec = found.durationSec ?? 4
      page.clean = {
        ...page.clean,
        sound: { soundId: found.id, name: found.name, durationSec },
        parts: [0.2, 0.5].map((share, index) => ({ id: index + 1, fromSec: durationSec * share, toSec: durationSec * share + 0.1, cut: false, found: true })),
        afterSec: durationSec,
        hearing: null,
        note: null,
      }
      return true
    },
    closeClean: () => {
      log.push('close clean')
      page.clean = { ...page.clean, sound: null, parts: [], afterSec: 0, hearing: null, note: null }
    },
    setClean: async (change) => {
      log.push(`clean ${JSON.stringify(change)}`)
      const open = page.clean.sound
      if (!open) return false
      let parts = [...page.clean.parts]
      const named = [...(change.cut ?? []), ...(change.restore ?? []), ...(change.edges ? [change.edges.id] : [])]
      if (named.some((id) => !parts.some((part) => part.id === id))) return false
      parts = parts.map((part) => (change.cut?.includes(part.id) ? { ...part, cut: true } : part))
      parts = parts.flatMap((part) => (change.restore?.includes(part.id) ? (part.found ? [{ ...part, cut: false }] : []) : [part]))
      if (change.edges) parts = parts.map((part) => (part.id === change.edges!.id ? { ...part, fromSec: change.edges!.fromSec, toSec: change.edges!.toSec } : part))
      if (change.add) parts = [...parts, { id: Math.max(0, ...parts.map((part) => part.id)) + 1, ...change.add, cut: true, found: false }].sort((a, b) => a.fromSec - b.fromSec)
      const join = change.join ?? page.clean.join
      const gone = join === 'fill' ? 0 : parts.filter((part) => part.cut).reduce((sum, part) => sum + part.toSec - part.fromSec, 0)
      page.clean = {
        ...page.clean,
        parts,
        join,
        fade: change.fade ?? page.clean.fade,
        afterSec: open.durationSec - gone,
        hearing: change.hear === undefined ? null : change.hear === 'stop' ? null : change.hear,
        note: null,
      }
      return true
    },
    keepCleaned: async () => {
      log.push('keep cleaned')
      const open = page.clean.sound
      const refuse = (reason: string) => {
        page.clean = { ...page.clean, note: reason }
        return { kept: false as const, reason }
      }
      if (!open) return refuse('No sound is open to clean: press Clean on a sound\'s row or on a selected stroke.')
      if (!page.clean.parts.some((part) => part.cut)) return refuse('Nothing is cut yet: press a ringed part, or anywhere on the wave, then Keep.')
      const soundId = nextTakeSampleId(takes.map((take) => take.id))
      const name = `${open.name} clean ${takeNumber(soundId)}`
      const durationSec = page.clean.afterSec
      takes.push({ id: soundId, name, url: takeUrl(soundId), durationSec })
      page.clean = { ...page.clean, sound: null, parts: [], afterSec: 0, hearing: null, note: null }
      return { kept: true, takes: [{ soundId, name, durationSec, strokes: [], notes: 0 }] }
    },
    keepTape: async (what = page.tape.keeps) => {
      log.push(`keep tape ${what}`)
      const inHand = what === 'reel' ? page.tape.passSec : page.tape.lineSec
      if (inHand === 0) {
        const reason =
          what === 'reel'
            ? page.tape.reel
              ? 'Nothing was played from the reel: press Play, move the speed if you like, then Keep.'
              : 'The reel is empty: press Rec, play or sing, and press it again.'
            : 'Nothing was played under the shadow: switch Shadow on, play, then Keep.'
        page.tape = { ...page.tape, note: reason }
        return { kept: false, reason }
      }
      const kept = (what === 'reel' ? ['Tape'] : what === 'both' ? ['Line', 'Shadow'] : [what === 'line' ? 'Line' : 'Shadow']).map((label) => {
        const soundId = nextTakeSampleId(takes.map((take) => take.id))
        const name = `${label} ${takeNumber(soundId)}`
        takes.push({ id: soundId, name, url: takeUrl(soundId), durationSec: inHand })
        return { soundId, name, durationSec: inHand, strokes: [], notes: 0 }
      })
      page.tape = what === 'reel' ? { ...page.tape, playing: false, passSec: 0 } : { ...page.tape, lineSec: 0 }
      return { kept: true, takes: kept }
    },
    // Sing with no microphone behind it: the switch opens the input, as the page's does, and hears nothing.
    setSing: async (change) => {
      log.push(`sing ${JSON.stringify(change)}`)
      const { on, ...rest } = change
      let note = page.sing.note
      if (on === true) {
        await host.enableLiveInput()
        // The tests' input opens unless the page was given a reason it cannot.
        note = page.input.error ? `Sing listens to the live input. ${page.input.error}` : null
      }
      const set = changedSing(page.sing, rest)
      const listens = on === undefined ? page.sing.on : on && note === null
      page.sing = {
        ...page.sing,
        ...set,
        snap: singSnap(set),
        on: listens,
        // Learn listens to the voice: it ends with the listening.
        learning: listens && set.mode === 'voice' ? page.sing.learning : null,
        note,
      }
    },
    // Learn with no voice behind it: it waits for the first vowel, and no test sings one.
    learnVowels: () => {
      log.push('learn vowels')
      if (!page.sing.on || page.sing.mode !== 'voice') {
        page.sing = {
          ...page.sing,
          note: 'Learn listens to your voice: switch Sing on, set to Voice, then press Learn and hold one vowel, then the other.',
        }
        return false
      }
      page.sing = { ...page.sing, learning: 'from', note: null }
      return true
    },
    stopLearningVowels: () => {
      page.sing = { ...page.sing, learning: null }
    },
    sing: (source, value) => {
      voiceSurface.handle(voiceEvent(source, value))
    },
    mapVoice: (source, target, range) => {
      if (!giveVoiceKnob(voiceSurface, source, target.target, range)) return
      mapLabels.set(controlTargetKey(target.target), target.label)
      page.sing = { ...page.sing, picking: null }
      voiceMoved()
    },
    setVoiceRange: (target, range) => {
      setVoiceKnobRange(voiceSurface, target, range)
      voiceMoved()
    },
    unmapVoice: (target) => {
      voiceSurface.unmap(target)
      voiceMoved()
    },
    clearVoice: (source) => {
      clearVoiceKnobs(voiceSurface, source)
      voiceMoved()
    },
    pickVoiceKnob: (source) => {
      // One thing is picked at a time, as on the page.
      if (source !== null) host.setMapMode(null)
      page.sing = { ...page.sing, picking: source }
    },
    // On an engine that can take an effect; a test's bare engine has no chain to put one on.
    addVowelFilter: async () => {
      log.push('add vowel filter')
      if (!engine || typeof engine.addEffect !== 'function') return VOWEL_FILTER_REFUSALS.failed
      const vowels = voiceMoves(voiceSurface.table).filter((move) => move.source === 'vowel')
      if (vowelFilterAmong(engine, vowels.map((move) => move.target))) return VOWEL_FILTER_REFUSALS.there
      const target = await addVowelFilter(engine)
      if (!target) return VOWEL_FILTER_REFUSALS.failed
      const standing = voiceSurface.read(target)
      host.mapVoice(
        'vowel',
        { target, label: VOWEL_FILTER_LABEL },
        { from: standing === null ? VOWEL_FILTER_CLOSED : voiceShare(target, standing), to: VOWEL_FILTER_OPEN },
      )
      return null
    },
    // Keep in the Record panel: the sections of the channel the mode makes, named as the page names them.
    keepSung: async () => {
      log.push('keep sung')
      const hits = page.sing.mode === 'hits'
      const channel = hits ? 'input' : 'keys'
      const wanted = page.keep.sections.filter(
        (held) => held.from === channel || (!hits && page.sing.voice && held.from === 'input'),
      )
      if (wanted.length === 0) {
        return { kept: false, reason: hits ? 'No hits were heard in the last 32 seconds.' : 'Nothing was sung into notes in the last 32 seconds.' }
      }
      const kept = wanted.map((section) => {
        const soundId = nextTakeSampleId(takes.map((take) => take.id))
        const name = `${hits ? 'Hits' : section.from === 'input' ? 'Input' : 'Keys'} ${takeNumber(soundId)}`
        takes.push({ id: soundId, name, url: takeUrl(soundId), durationSec: section.durationSec })
        return { soundId, name, durationSec: section.durationSec, strokes: [], notes: hits ? 0 : section.notes }
      })
      const left = page.keep.sections.filter((held) => !wanted.includes(held))
      page.keep = { ...page.keep, heldSec: left.reduce((total, held) => total + held.durationSec, 0), sections: left }
      return { kept: true, takes: kept }
    },
    deleteTake: (sampleId) => {
      const at = takes.findIndex((take) => take.id === sampleId)
      if (at >= 0 && !page.takesInUse.has(sampleId)) takes.splice(at, 1)
    },
    saveTake: async (sampleId) => {
      log.push(`save take ${sampleId}`)
      return takes.some((take) => take.id === sampleId)
    },
    setExportSettings: (settings) => {
      if (settings.passes !== undefined) page.exportPasses = settings.passes
      if (settings.format !== undefined) page.exportFormat = settings.format
      if (settings.shape !== undefined) page.exportShape = settings.shape
      if (settings.fadeSec !== undefined) page.exportFadeSec = settings.fadeSec
      if (settings.fadeIn !== undefined) page.exportFadeIn = settings.fadeIn
      if (settings.fadeInSec !== undefined) page.exportFadeInSec = settings.fadeInSec
    },
    // A stand-in for the loop's render: each sample says where on the timeline it lies (0 at the start, 0.8 at
    // the end; the right side the same, turned over), half as loud for one sound's channel.
    renderLoop: async ({ soundId } = {}) => {
      if (!engine) throw new Error('The audio engine is not there yet.')
      if (page.exporting) throw new Error('An export is rendering. Preview when it is done.')
      log.push(soundId === undefined ? 'render loop' : `render loop of ${soundId}`)
      // As the real render does: a channel that is muted renders silent, and silence is no render.
      if (soundId !== undefined && engine.channelStrip?.(soundId)?.strip.mute) throw new Error('Nothing to export: every sound is silent or muted.')
      const frames = Math.round(page.exportPasses * LOOP_LENGTH_SEC * STAND_IN_SAMPLE_RATE)
      const left = new Float32Array(frames)
      const right = new Float32Array(frames)
      const scale = soundId === undefined ? 0.8 : 0.4
      for (let at = 0; at < frames; at += 1) {
        left[at] = (scale * at) / frames
        right[at] = -left[at]
      }
      return { audio: { sampleRate: STAND_IN_SAMPLE_RATE, channels: [left, right] }, passes: page.exportPasses, autoGainDb: null, silent: [] }
    },
    exportAudio: async (settings = {}) => {
      host.setExportSettings(settings)
      const kind = [
        page.exportFormat === 'wav' ? '' : page.exportFormat,
        page.exportShape === 'loop' ? 'loop' : '',
        page.exportShape === 'fade-out' ? `fade ${page.exportFadeSec} s` : '',
        page.exportFadeIn === 'off' || page.exportShape === 'loop'
          ? ''
          : `in ${page.exportFadeIn === 'layers' ? 'by layer ' : ''}${page.exportFadeInSec} s`,
      ]
        .filter(Boolean)
        .join(' ')
      log.push(
        `export${kind ? ` ${kind}` : ''}${page.exportPasses === 1 ? '' : ` ${page.exportPasses} passes`}`,
      )
    },
    saveCover: async () => {
      log.push('save cover')
      return 'ambient-town-2026-10-02-0636-cover.jpg'
    },
    // Which of the last export's files goes to SoundCloud; false when it wrote none of that kind.
    pickUploadFile: (format) => {
      if (exportedFile(format) === null) return false
      uploadKind = format
      return true
    },
    ...createTheoryHostHandlers({
      arrangement,
      performRig: perform,
      getPaneOpen: () => theoryPaneOpen,
      setPaneOpen: (open) => {
        theoryPaneOpen = open
      },
      proposals,
      getAvailableSounds: sounds,
    }),
    attach(next) {
      engine = next
      page.audio = { started: true, status: 'live', error: null }
    },
    account: {
      people: accounts.people,
      as: accounts.as,
      answerAs: accounts.answerAs,
      draft: (name) => ({ name, ...packSession(arrangement.serialize(), made) }),
    },
  }
  return host
}
