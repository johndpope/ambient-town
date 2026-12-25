import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'

import { infoProps, infoText, type PlateLook } from '@kieranklaassen/live-mix/react'

import AccountKeyField, { accountKeyLine, accountKeyLineInfo } from './account-key-field'
import AccountNameField from './account-name-field'
import {
  APP_UPDATE_AUTOMATIC,
  APP_UPDATE_DEED_LABEL,
  APP_UPDATE_DEED_TITLE,
  GENERAL_SECTION_INFO_WITH_UPDATES,
  appCopyInfo,
  appCopyName,
  appUpdateAutomaticInfo,
  appUpdateDeed,
  appUpdateDeedInfo,
  appUpdateErrorInfo,
  appUpdateGroupInfo,
  appUpdateInfo,
  appUpdateLine,
  appUpdateUnderWay,
} from './app-update'
import {
  APP_PERMISSIONS,
  APP_PRIVACY_ERROR_INFO,
  APP_PRIVACY_GROUP_INFO,
  APP_PRIVACY_HEADING,
  APP_PRIVACY_REOPEN,
  APP_PRIVACY_REOPEN_INFO,
  GENERAL_SECTION_INFO_PERMISSIONS,
  KEPT_OUT_ALLOW_INFO,
  KEPT_OUT_REOPEN_INFO,
  appPermissionDeed,
  appPermissionDeedInfo,
  appPermissionDeedLabel,
  appPermissionInfo,
  appPermissionKept,
  appPermissionLine,
  appPrivacyOffersReopen,
  keptOutOfFolder,
} from './app-privacy'
import AudioRows, { type AudioSettings } from './audio-settings'
import { DISPLAY_SIZES, type DisplaySize } from './display-size'
import { keyLine } from './info-keys'
import InvitationRows from './invitation-rows'
import { shortcutLabel } from './keymap'
import type { LinkAudioState } from '@/audio/link-sync'
import { HOST_REBUILD_COMMAND } from './live-input-settings'
import MacAppLink, { type DesktopApp } from './mac-app-link'
import PlateLookSwitch from './plate-look'
import SchemeSwitch, { type Scheme } from './scheme-switch'
import { TimeRows, type PieceTimeControls } from './time-controls'
import type { AccountKeyKept, KeyPassed, KeySource } from '@/agent/desktop'
import type { AccountKey } from './use-account-key'
import type { AccountName } from './use-account-name'
import type { AgentKey } from './use-agent-key'
import type { AppPrivacy } from './use-app-privacy'
import type { AppUpdate } from './use-app-update'
import type { Invitations } from './use-invitations'
import type { OutsideAgent } from './use-outside-agent'
import type { WatchedFolder } from './use-watched-folder'
import { watchedFolderInfo, watchedFolderLine } from './watched-folder'

/** Ableton Link's two switches, as the panel shows them, and whether audio can come in over it. */
export interface LinkSettings {
  /** Link is on: the switches only do something then, and say so otherwise. */
  on: boolean
  startStopSync: boolean
  onStartStopSyncChange: (on: boolean) => void
  audio: LinkAudioState
  audioError: string | null
  onAudioChange: (on: boolean) => void
  /**
   * The plug-in host can receive Link Audio, so the channels other programs
   * send are among the input devices. One built before it could cannot, and
   * the panel says how to build it again. Left out, it is taken as able.
   */
  canReceive?: boolean
}

/** The line under the Link switches: where audio from Link comes in, or what stands in its way. */
export function linkReceiveLine(link: Pick<LinkSettings, 'on' | 'canReceive'>): string {
  if (link.canReceive === false) return `To take audio in from Link, build the plug-in host again: ${HOST_REBUILD_COMMAND}`
  return link.on ? 'Audio from Link: pick a channel under Audio, Input.' : 'Audio from Link shows under Audio, Input once Link is on.'
}

/** The same at more length, for the info view. */
function linkReceiveInfo(link: Pick<LinkSettings, 'on' | 'canReceive'>): string {
  if (link.canReceive === false) {
    return `This plug-in host was built before the app could take audio in over Link, so the channels other programs send are not offered as inputs. Run ${HOST_REBUILD_COMMAND} in the app folder and start the app again. Sending audio to Link works as it is.`
  }
  return infoText(
    'A channel another Link program sends is listed among the input devices: under Input in the Audio section, and in the Mic tab. Picked and switched on, it is heard, recorded and painted with like a microphone.',
    !link.on && 'The channels show once Link is on: the Link cell in the transport.',
  )
}

/** What the Link Audio row says at its right edge. */
export function linkAudioLabel(audio: LinkAudioState): string {
  switch (audio) {
    case 'off':
      return 'Off'
    case 'open':
      return 'Sending'
    case 'closed':
      return 'Stopped'
    case 'waiting':
    case 'connecting':
      return 'Waiting'
  }
}

interface SettingsMenuProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /**
   * The section the window is asked to show: Configure Link…, in the Link menu, asks for Link. A new object
   * each time it is asked, so the same section can be asked for twice. Left out, the window opens where it was left.
   */
  openAt?: { section: SettingsSection } | null
  scheme: Scheme
  onSchemeChange: (scheme: Scheme) => void
  /** How the effects and the instruments are drawn, Studio or Flat; left out where there is nothing to choose. */
  plates?: { look: PlateLook; drawn?: PlateLook; onChange: (look: PlateLook) => void }
  /** Opens the keyboard shortcut sheet. */
  onShortcuts: () => void
  /** How the piece is read, by time or by tempo, with its tempo, signature and grid; left out where there is no piece to set it on. */
  time?: PieceTimeControls
  /** Where the Mac app is downloaded; null or left out in the desktop app, and where the site has none to hand out. */
  desktopApp?: DesktopApp | null
  /** The local bridge an agent outside the app comes in over. */
  outsideAgent: OutsideAgent
  /** The API key the agent window runs on; left out where the app does not hold it (anywhere but the desktop app). */
  agentKey?: AgentKey
  /** The account's own API key for the agent, in the Rails app with someone signed in; left out anywhere else. */
  accountKey?: AccountKey
  /** The signed-in account's name, where there is an account's server; left out with nobody signed in, and in the static build. */
  accountName?: AccountName
  /** The invitations accounts are made by, for the site's owner; left out for every other account. */
  invitations?: Invitations
  /** There is at least one stroke to take off the field. */
  canClear: boolean
  onClear: () => void
  /** The email signed in with; null when nobody is, or the build has no server. */
  account?: string | null
  onSignOut: () => void
  /** Ableton Link's switches; left out where Link cannot run (a browser tab). */
  link?: LinkSettings
  /**
   * How large the page is drawn; left out where it cannot be changed (a desktop, a page inside another that
   * cannot scale it). `restarts`: a size above 100 starts the page again here, and its info text says so.
   */
  displaySize?: { size: DisplaySize; onChange: (size: DisplaySize) => void; restarts?: boolean }
  /** The output and input devices and the buffer; left out where there is no audio to set up. */
  audio?: AudioSettings
  /** The folder whose recordings are listed under Local by themselves; left out anywhere but the desktop app. */
  watchedFolder?: WatchedFolder
  /**
   * What the Mac allows the app, in the Mac app: General has its rows, and a
   * watched folder the Mac keeps the app out of has the two presses that get
   * it in. Left out in a browser, and in the app anywhere but on a Mac.
   */
  appPrivacy?: AppPrivacy
  /** Which copy of the app this is and whether there is a newer one; left out in a browser, and in an app with no updater. */
  appUpdate?: AppUpdate
}

/** What the info view says of each size. */
const DISPLAY_SIZE_INFO: Record<DisplaySize, string> = {
  100: 'Draws the page at its own size: a row is 20 points high. The most fits on the screen, and it suits a pencil better than a finger.',
  125: 'Draws the whole page a quarter larger: a row is 25 points high. What a phone starts at.',
  150: 'Draws the whole page half as large again: a row is 30 points high, the easiest for a finger. Less fits, and more of the top bar waits in its menu.',
}

/** What a larger size adds to its info where the page has to start again to be drawn larger. */
const RESTARTS_INFO =
  'Inside another page the app starts again to be drawn larger. What is painted is kept, and the sound starts again with the next press.'

/** The sections of the settings window, in the order its sidebar lists them. */
export const SETTINGS_SECTIONS = ['look', 'time', 'audio', 'link', 'files', 'agent', 'account', 'general'] as const

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]

/** What the sidebar calls each section. */
export const SECTION_NAME: Record<SettingsSection, string> = {
  look: 'Look',
  time: 'Time',
  audio: 'Audio',
  link: 'Link',
  files: 'Files',
  agent: 'Agent',
  account: 'Account',
  general: 'General',
}

/** What the info view says each section holds. */
const SECTION_INFO: Record<SettingsSection, string> = {
  look: 'The colours the whole page is drawn in and, on a touch screen, how large it is drawn.',
  time: 'How this piece is read: in seconds, or by BPM in bars and beats on a grid, with its tempo, time signature and grid.',
  audio: 'The device the sound goes out to, the device the live input comes in from, and the buffer the output is asked for.',
  link: 'What is shared with the other programs of an Ableton Link session: play and stop, and the master as audio.',
  files: 'The folder on this computer whose recordings are listed under Local by themselves.',
  agent: 'Whether an agent outside the app may work in it, and the API key and the model the agent asks with.',
  account: 'The name other people see of your account, the invitations it has made, and signing out.',
  general: 'The list of keyboard shortcuts, where the Mac app is downloaded, and clearing the field.',
}

/** The settings window's size, where the screen has room for it: twenty-one cells by eighteen rows. */
const WINDOW_WIDTH = 420
const WINDOW_HEIGHT = 360

/** Which of the sections there is something to show in, given what the page handed the window. */
export function settingsSections(has: {
  time?: boolean
  audio: boolean
  link: boolean
  files: boolean
  account: boolean
}): SettingsSection[] {
  return SETTINGS_SECTIONS.filter((section) => {
    if (section === 'time') return has.time ?? false
    if (section === 'audio') return has.audio
    if (section === 'link') return has.link
    if (section === 'files') return has.files
    if (section === 'account') return has.account
    return true
  })
}

/** Which section the sidebar goes to after `key`, among `count` with the `at`th shown; null when the key picks none. */
export function sectionStep(key: string, at: number, count: number): number | null {
  if (count <= 0) return null
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  if (key !== 'ArrowDown' && key !== 'ArrowUp') return null
  return (Math.max(0, at) + (key === 'ArrowDown' ? 1 : -1) + count) % count
}

/** Where a panel of a bar hangs: in the themed shell, under its cell, right edges together. */
export interface PanelAnchor {
  host: HTMLElement
  top: number
  right: number
  /** Under a cell of the status bar there is no room: the panel hangs over the bar, this far from the foot of the screen. */
  lift: number | null
}

interface Box {
  bottom: number
  right: number
}

/**
 * The panel's place in the viewport under a cell, kept on screen: its right
 * edge on the cell's, unless the panel (`width`) would then start left of the
 * screen, as under a cell at the left of a phone's menu.
 */
export function panelPlace(cell: Box, viewportWidth: number, width = 0): { top: number; right: number } {
  const right = Math.min(viewportWidth - cell.right, viewportWidth - width)
  return { top: Math.max(0, cell.bottom), right: Math.max(0, right) }
}

/** A panel under the top bar is no taller than the screen under it: what does not fit scrolls inside it. */
export function panelFit(top: number): { maxHeight: string; maxWidth: string; overflowY: 'auto' } {
  return { maxHeight: `calc(100dvh - ${top}px)`, maxWidth: '100vw', overflowY: 'auto' }
}

/**
 * How far from the foot of the screen a panel of this bar starts, for a bar
 * at the foot of the shell (`data-panels="up"`, the status bar): its panels
 * open upward. Null for any other bar, whose panels hang under it.
 */
export function panelLift(bar: HTMLElement, viewportHeight: number): number | null {
  if (!bar.closest('[data-panels="up"]')) return null
  return Math.max(0, viewportHeight - bar.getBoundingClientRect().top)
}

/** Where a panel is put up and down, and how tall it may be: under its bar, or over one at the foot. */
export function panelBlock(anchor: Pick<PanelAnchor, 'top' | 'lift'>) {
  return anchor.lift === null
    ? { top: anchor.top, ...panelFit(anchor.top) }
    : { bottom: anchor.lift, ...panelFit(anchor.lift) }
}

/** Which row takes focus after `key`, among `count` rows with the `at`th focused; null when the key moves nothing. */
export function panelFocusStep(
  key: string,
  shiftKey: boolean,
  at: number,
  count: number,
): number | null {
  if (count <= 0) return null
  const forward = key === 'ArrowDown' || key === 'ArrowRight' || (key === 'Tab' && !shiftKey)
  const back = key === 'ArrowUp' || key === 'ArrowLeft' || (key === 'Tab' && shiftKey)
  if (!forward && !back) return null
  // Focus that is not on a row enters at the near end.
  if (at < 0) return forward ? 0 : count - 1
  return (at + (forward ? 1 : -1) + count) % count
}

/** Where the bridge stands, in a line under its switch. */
export function outsideAgentStatus(agent: Pick<OutsideAgent, 'on' | 'status' | 'agents' | 'desktop'>): string {
  if (!agent.on) return 'No agent outside the app can reach it.'
  if (agent.status !== 'connected') {
    return agent.desktop ? 'Looking for the bridge…' : 'No bridge found. Run npm run bridge.'
  }
  if (agent.agents.length === 0) return 'Bridge ready. No agent yet.'
  return `${agent.agents.join(', ')} connected.`
}

/** What each side of the switch does, and whether it is the side that is set. */
function outsideAgentSwitchInfo(on: boolean, agent: Pick<OutsideAgent, 'on' | 'desktop'>): string {
  if (on) {
    return infoText(
      'Lets an agent outside the app work in it over the bridge on this machine. What it suggests for the field arrives as ghost strokes that you keep or drop.',
      agent.on
        ? 'It is on.'
        : agent.desktop
          ? 'The desktop app runs the bridge itself.'
          : 'In a browser, start the bridge first: npm run bridge.',
    )
  }
  return infoText(
    'Shuts the bridge: no agent outside the app can reach it. The agent window is not touched.',
    !agent.on && 'It is off.',
  )
}

/** What the line under the switch is telling, at more length than the line has. */
function outsideAgentStatusInfo(agent: Pick<OutsideAgent, 'on' | 'status' | 'agents' | 'desktop'>): string {
  if (!agent.on) return 'The switch is off, so the app is not looking for the bridge and no outside agent can reach it.'
  if (agent.status !== 'connected') {
    return agent.desktop
      ? 'The app is looking for the bridge that the desktop app runs. It keeps trying until it finds it.'
      : 'Nothing answers on this machine. Run npm run bridge in a terminal in the app folder; the app keeps trying until it finds it.'
  }
  if (agent.agents.length === 0) {
    return 'The bridge is running and the app is on it, but no agent has come yet. The rows below copy the line that points one here.'
  }
  return 'The agents on the bridge now, by the name each gave. What they do shows for a moment in the top bar and as steps in the agent window.'
}

/** How long a copy row says Copied. */
const COPIED_MS = 1500

/**
 * The outside agent's rows: the switch, where the bridge stands, and the
 * line to run in a terminal so Claude Code or Codex finds the app.
 */
function OutsideAgentRows({ agent }: { agent: OutsideAgent }) {
  const [copied, setCopied] = useState<string | null>(null)
  useEffect(() => {
    if (copied === null) return
    const timer = setTimeout(() => setCopied(null), COPIED_MS)
    return () => clearTimeout(timer)
  }, [copied])

  function copy(which: string, text: string) {
    void navigator.clipboard?.writeText(text).then(
      () => setCopied(which),
      // No clipboard here: the line is in the row's title to read off.
      () => {},
    )
  }

  const commands = agent.on ? agent.commands : null
  return (
    <>
      <p
        className="al-heading flex h-5 items-center border-b border-al-border px-1.5 text-al-dim"
        {...infoProps(
          'Outside agent',
          'Whether an agent outside the app, such as Claude Code or Codex, may work in it. It reaches the app over a bridge on this machine and uses the same tools as the agent window.',
        )}
      >
        Outside agent
      </p>
      <div className="al-bar flex h-5 border-b border-al-border" role="radiogroup" aria-label="Outside agent">
        {[false, true].map((on) => (
          <button
            key={String(on)}
            type="button"
            role="radio"
            aria-checked={agent.on === on}
            onClick={() => agent.setOn(on)}
            title={
              on
                ? 'Let an agent outside the app, such as Claude Code or Codex, work in it over the bridge on this machine'
                : 'Shut the bridge: no agent outside the app can reach it'
            }
            className={`al-cell flex-1 last:border-r-0 ${agent.on === on ? 'al-cell--on' : ''}`}
            data-testid={`outside-agent-${on ? 'on' : 'off'}`}
            {...infoProps(on ? 'Outside agent on' : 'Outside agent off', outsideAgentSwitchInfo(on, agent))}
          >
            {on ? 'On' : 'Off'}
          </button>
        ))}
      </div>
      <p
        className="flex min-h-5 items-center border-b border-al-border px-1.5 py-0.5 text-[10px] text-al-muted"
        role="status"
        data-testid="outside-agent-status"
        data-status={agent.status}
        {...infoProps('Bridge', outsideAgentStatusInfo(agent))}
      >
        {outsideAgentStatus(agent)}
      </p>
      {commands &&
        (
          [
            ['claude-code', 'Copy line for Claude Code', 'Claude Code', commands.claudeCode],
            ['codex', 'Copy line for Codex', 'Codex', commands.codex],
            ...(commands.antigravity
              ? ([['antigravity', 'Copy line for Antigravity', 'Antigravity', commands.antigravity]] as const)
              : []),
          ] as const
        ).map(([which, label, name, line]) => (
          <button
            key={which}
            type="button"
            onClick={() => copy(which, line)}
            className="al-tab w-full"
            title={`Run once in a terminal: ${line}`}
            data-testid={`outside-agent-copy-${which}`}
            {...infoProps(
              label,
              `Copies the line that tells ${name} where the app is. Run it once in a terminal; after that the agent finds the app whenever this switch is on.`,
            )}
          >
            {copied === which ? 'Copied' : label}
          </button>
        ))}
    </>
  )
}

/**
 * The voice memos folder's rows, in the desktop app: which folder the app
 * watches and keeps listing first under Local by itself, picking one in the
 * system's own folder panel, and letting it go. The page is told the folder
 * and what is in it; the app's shell reads the files.
 */
function WatchedFolderRows({ watched, privacy }: { watched: WatchedFolder; privacy?: AppPrivacy }) {
  const { status } = watched
  const folder = status?.folder ?? null
  const trouble = watched.note !== null || (status?.error ?? null) !== null
  return (
    <>
      <p
        className="al-heading flex h-5 items-center border-b border-al-border px-1.5 text-al-dim"
        {...infoProps(
          'Voice memos folder',
          'The folder on this computer your voice memos are recorded into, such as the one the Mac’s Voice Memos uses. The app watches it and lists its recordings first under Local: each time the app opens, and a new one a moment after it is finished. The files are read where they are and never changed. Any other folder is added under Local, with Add folder.',
        )}
      >
        Voice memos folder
      </p>
      <p
        className={`flex min-h-5 items-center border-b border-al-border px-1.5 py-0.5 text-[10px] ${trouble ? 'text-al-danger' : 'text-al-muted'}`}
        role="status"
        title={folder?.path}
        data-testid="watched-folder-status"
        data-watching={folder ? 'true' : 'false'}
        {...infoProps(
          'Voice memos folder',
          watched.note ? 'The app did not answer the last press, so nothing was changed.' : watchedFolderInfo(status),
        )}
      >
        {watched.note ?? watchedFolderLine(status)}
      </p>
      <button
        type="button"
        onClick={() => void watched.choose()}
        disabled={watched.busy || !status}
        className="al-tab w-full"
        title="Pick the folder to watch in the system’s folder panel"
        data-testid="watched-folder-choose"
        {...infoProps(
          folder ? 'Choose another folder' : 'Choose folder',
          infoText(
            'Shows the system’s folder panel. The folder you pick there is watched from then on, and its audio files are listed under Local, the newest first.',
            folder
              ? 'It takes the place of the folder watched now.'
              : 'On a Mac the panel starts in the folder Voice Memos records into, when it is there.',
          ),
        )}
      >
        {folder ? 'Choose another folder…' : 'Choose folder…'}
      </button>
      {folder && (
        <button
          type="button"
          onClick={() => void watched.forget()}
          disabled={watched.busy}
          className="al-tab w-full"
          title="Stop watching the folder; nothing in it is touched"
          data-testid="watched-folder-stop"
          {...infoProps(
            'Stop watching',
            'Stops watching the folder and takes its files off the Local list. Nothing in the folder is touched. Strokes painted with its recordings stay on the field and fall silent until the folder is watched again.',
          )}
        >
          Stop watching
        </button>
      )}
      {privacy && keptOutOfFolder(privacy.status, status?.error ?? null) && <KeptOutRows privacy={privacy} />}
    </>
  )
}

/**
 * Under a watched folder the Mac keeps the app out of: the press that opens
 * System Settings where the app is let in, and the one that reopens the app,
 * which is when the Mac lets it. The line above says the rest.
 */
function KeptOutRows({ privacy }: { privacy: AppPrivacy }) {
  const label = appPermissionDeedLabel('files', 'settings')
  return (
    <>
      <button
        type="button"
        onClick={() => void privacy.ask('files')}
        disabled={privacy.busy}
        className="al-tab w-full"
        title="Open System Settings where the app is let into the folder"
        data-testid="watched-folder-allow"
        {...infoProps(label, KEPT_OUT_ALLOW_INFO)}
      >
        {label}
      </button>
      <button
        type="button"
        onClick={() => void privacy.reopen()}
        disabled={privacy.busy}
        className="al-tab w-full"
        title="Quit the app and start it again, once it is allowed"
        data-testid="watched-folder-reopen"
        {...infoProps(APP_PRIVACY_REOPEN, KEPT_OUT_REOPEN_INFO)}
      >
        {APP_PRIVACY_REOPEN}
      </button>
    </>
  )
}

/**
 * What the Mac allows the app, in the Mac app: how the microphone and Full
 * Disk Access stand, the press that fits each (the Mac asks, or System
 * Settings opens where it is switched on) and, while something is not
 * allowed, the press that reopens the app. The shell asks the Mac and opens
 * System Settings; the page is told how things stand.
 */
function AppPrivacyRows({ privacy }: { privacy: AppPrivacy }) {
  const { status } = privacy
  const trouble = privacy.note ?? status?.error ?? null
  return (
    <>
      <p
        className="al-heading flex h-5 items-center border-b border-al-border px-1.5 text-al-dim"
        {...infoProps(APP_PRIVACY_HEADING, APP_PRIVACY_GROUP_INFO)}
      >
        {APP_PRIVACY_HEADING}
      </p>
      {APP_PERMISSIONS.map((permission) => {
        const line = appPermissionLine(permission, status)
        const deed = appPermissionDeed(permission, status)
        if (line === null) return null
        return (
          <Fragment key={permission}>
            <p
              className={`flex min-h-5 items-center border-b border-al-border px-1.5 py-0.5 text-[10px] ${appPermissionKept(permission, status) ? 'text-al-danger' : 'text-al-muted'}`}
              role="status"
              data-testid={`app-privacy-${permission}`}
              data-state={status?.[permission] ?? ''}
              {...infoProps(APP_PRIVACY_HEADING, appPermissionInfo(permission, status))}
            >
              {line}
            </p>
            {deed && (
              <button
                type="button"
                onClick={() => void privacy.ask(permission)}
                disabled={privacy.busy}
                className="al-tab w-full"
                title={deed === 'ask' ? 'Have the Mac ask whether the app may use it' : 'Open System Settings where it is switched on'}
                data-testid={`app-privacy-${permission}-deed`}
                data-deed={deed}
                {...infoProps(appPermissionDeedLabel(permission, deed), appPermissionDeedInfo(permission, deed))}
              >
                {appPermissionDeedLabel(permission, deed)}
              </button>
            )}
          </Fragment>
        )
      })}
      {trouble && (
        <p
          className="flex min-h-5 items-center border-b border-al-border px-1.5 py-0.5 text-[10px] text-al-danger"
          role="status"
          data-testid="app-privacy-error"
          {...infoProps(
            APP_PRIVACY_HEADING,
            privacy.note ? 'The app did not answer the last press, so nothing was changed.' : APP_PRIVACY_ERROR_INFO,
          )}
        >
          {trouble}
        </p>
      )}
      {appPrivacyOffersReopen(status) && (
        <button
          type="button"
          onClick={() => void privacy.reopen()}
          disabled={privacy.busy}
          className="al-tab w-full"
          title="Quit the app and start it again, once it is allowed"
          data-testid="app-privacy-reopen"
          {...infoProps(APP_PRIVACY_REOPEN, APP_PRIVACY_REOPEN_INFO)}
        >
          {APP_PRIVACY_REOPEN}
        </button>
      )}
    </>
  )
}

/**
 * The update's rows, in a desktop app that has an updater: which copy this
 * is, how the update stands, the one press that fits (look now, open the
 * page the newer build is downloaded from, restart with the one that is
 * ready) and whether the app looks by itself. They are the app's counterpart
 * of the browser's way to the Mac app. The shell asks the site and puts the
 * newer build in; the page is told how it stands.
 */
function AppUpdateRows({ update }: { update: AppUpdate }) {
  const { status } = update
  const line = appUpdateLine(status)
  const trouble = update.note ?? status?.error ?? null
  const deed = appUpdateDeed(status)
  // Until the app has answered, the switch reads as the app starts: looking by itself.
  const automatic = status?.automatic ?? true
  return (
    <>
      <p
        className="al-heading flex h-5 items-center border-b border-al-border px-1.5 text-al-dim"
        {...infoProps('Updates', appUpdateGroupInfo(status))}
      >
        Updates
      </p>
      {status && (
        <p
          className="flex min-h-5 items-center border-b border-al-border px-1.5 py-0.5 text-[10px] text-al-muted"
          data-testid="app-update-copy"
          {...infoProps('This copy', appCopyInfo(status.current))}
        >
          {appCopyName(status.current)}
        </p>
      )}
      {line && (
        <p
          className="flex min-h-5 items-center border-b border-al-border px-1.5 py-0.5 text-[10px] text-al-muted"
          role="status"
          data-testid="app-update-status"
          data-state={status?.state ?? ''}
          {...infoProps('Updates', appUpdateInfo(status))}
        >
          {line}
        </p>
      )}
      {trouble && (
        <p
          className="flex min-h-5 items-center border-b border-al-border px-1.5 py-0.5 text-[10px] text-al-danger"
          role="status"
          data-testid="app-update-error"
          {...infoProps(
            'Updates',
            update.note ? 'The app did not answer the last press, so nothing was changed.' : appUpdateErrorInfo(status),
          )}
        >
          {trouble}
        </p>
      )}
      <button
        type="button"
        onClick={() => void update[deed]()}
        disabled={update.busy || !status || appUpdateUnderWay(status)}
        className="al-tab w-full"
        title={APP_UPDATE_DEED_TITLE[deed]}
        data-testid="app-update-deed"
        data-deed={deed}
        {...infoProps(APP_UPDATE_DEED_LABEL[deed], appUpdateDeedInfo(status))}
      >
        {APP_UPDATE_DEED_LABEL[deed]}
      </button>
      <button
        type="button"
        onClick={() => void update.setAutomatic(!automatic)}
        aria-pressed={automatic}
        disabled={!status}
        className="al-tab w-full justify-between"
        title="Whether the app asks the site for a newer version by itself"
        data-testid="app-update-automatic"
        {...infoProps(APP_UPDATE_AUTOMATIC, appUpdateAutomaticInfo(automatic))}
      >
        {APP_UPDATE_AUTOMATIC}
        <span className={automatic ? 'text-al-control-value' : 'text-al-dim'}>{automatic ? 'On' : 'Off'}</span>
      </button>
    </>
  )
}

/** Where the key in use was found, in a few words. */
const KEY_SOURCE: Record<KeySource, string> = {
  given: 'Using the key you gave',
  environment: 'Using ANTHROPIC_API_KEY, set where the app was started',
  shell: 'Using ANTHROPIC_API_KEY from your shell',
  'claude-code': 'Using the key in Claude Code’s settings',
}

/** The same at more length, for the info view. */
const KEY_SOURCE_INFO: Record<KeySource, string> = {
  given:
    'the key you gave the app. It is kept in ~/.ambient-live/agent.json, which only your user can read, and comes before any key the app finds',
  environment: 'the ANTHROPIC_API_KEY that was set where the app was started',
  shell: 'the ANTHROPIC_API_KEY your login shell sets, in ~/.zshrc for instance',
  'claude-code': 'the ANTHROPIC_API_KEY in the env of Claude Code’s settings, ~/.claude/settings.json',
}

/** What the app saw where a key could be and did not take. */
const KEY_PASSED_INFO: Record<KeyPassed, string> = {
  login: 'It found a Claude Code login and left it alone.',
  gateway: 'It found a key that is for a gateway, not for Anthropic, and left it alone.',
  admin: 'It found an admin key and left it alone: that cannot ask a model anything.',
}

/** Where the agent window's key stands, in a line under its switch. */
export function agentKeyLine(key: Pick<AgentKey, 'status' | 'note'>): string {
  if (key.note) return key.note
  const { status } = key
  if (!status) return 'Looking for a key…'
  if (status.source) return `${KEY_SOURCE[status.source]} · ${status.hint ?? ''}`
  return status.automatic ? 'No API key found on this computer.' : 'Not looking, and no key given.'
}

/** What the line under the switch is telling, at more length than the line has. */
function agentKeyLineInfo({ status }: Pick<AgentKey, 'status'>): string {
  if (!status) {
    return 'The app is looking where an API key can be on this computer. It asks a login shell what it sets, which takes a moment.'
  }
  if (status.source) {
    return `The agent window asks its model, ${status.model}, with ${KEY_SOURCE_INFO[status.source]}. The key goes to Anthropic and nowhere else, and only its last four characters are shown.`
  }
  if (!status.automatic) {
    return 'The switch is off, so the app looks nowhere, and it was given no key: the agent window cannot talk. Use key on clipboard gives it one.'
  }
  return infoText(
    'The app found no API key in ANTHROPIC_API_KEY, in your login shell or in Claude Code’s settings. A Claude Code login is not one: Anthropic keeps it for Claude Code.',
    ...status.passed.filter((passed) => passed !== 'login').map((passed) => KEY_PASSED_INFO[passed]),
    'Copy a key from the Claude Console and press Use key on clipboard.',
  )
}

/** What the model row is for, and how the models on offer stand beside one another. */
function agentModelInfo(status: AgentKey['status']): string {
  return infoText(
    'The model the agent window and Make in the browser ask. Pick another and the next message goes to it; a conversation under way carries on.',
    ...(status?.models ?? []).filter((model) => model.note).map((model) => `${model.name}: ${model.note}.`),
    status?.modelFrom === 'environment' &&
      `AMBIENT_LIVE_AGENT_MODEL names the one in use, ${status.model}; a model picked here comes before it.`,
    'The choice is kept on this computer, beside the key.',
  )
}

/** What the signed-in account keeps for the agent on the site, in a line. */
export function accountKeptLine(account: AccountKeyKept | null): string {
  if (!account) return 'Your account has not said what it keeps.'
  return account.kept ? `Your account keeps a key · ${account.hint ?? ''}` : 'Your account keeps no key.'
}

/** The same at more length, for the info view. */
function accountKeptInfo(account: AccountKeyKept | null): string {
  if (!account) {
    return 'The app has asked the server of your account whether it keeps an API key, and has no answer yet: it may be off the network. Send key to account asks again.'
  }
  return account.kept
    ? 'Your account keeps an API key on its server, encrypted, and the agent on the site asks with it. Only its last four characters are shown. It need not be the key the app uses on this computer.'
    : 'Your account keeps no API key, so the agent on the site runs on the server’s own key, if it has one. Send key to account gives it the one the app is using.'
}

/**
 * The account's own key for the agent, in the Rails app: whose key the agent
 * asks with, a field to paste one's own into, and having it forgotten. The
 * key goes to the server once and is never here again.
 */
function AccountKeyRows({ accountKey }: { accountKey: AccountKey }) {
  return (
    <>
      <p
        className="al-heading flex h-5 items-center border-b border-al-border px-1.5 text-al-dim"
        {...infoProps(
          'Agent key',
          'The Anthropic API key the agent asks its model with. Your account can keep one of your own, which comes before the server’s. It is kept encrypted on the server and never sent back to the page.',
        )}
      >
        Agent key
      </p>
      <p
        className={`flex min-h-5 items-center border-b border-al-border px-1.5 py-0.5 text-[10px] ${accountKey.note ? 'text-al-danger' : 'text-al-muted'}`}
        role="status"
        data-testid="account-key-status"
        data-source={accountKey.status.source ?? ''}
        {...infoProps(
          'Agent key',
          accountKey.note
            ? 'Why the server did not keep what was pasted. Nothing was changed.'
            : accountKeyLineInfo(accountKey),
        )}
      >
        {accountKeyLine(accountKey)}
      </p>
      <AccountKeyField accountKey={accountKey} testId="account-key" />
      {accountKey.status.hint !== null && (
        <button
          type="button"
          onClick={accountKey.forget}
          disabled={accountKey.busy}
          className="al-tab w-full"
          title="Have your account forget the API key it keeps"
          data-testid="account-key-forget"
          {...infoProps(
            'Forget key',
            'Has your account forget the API key it keeps. The agent is back on the server’s own key, if the server has one.',
          )}
        >
          Forget key
        </button>
      )}
    </>
  )
}

/**
 * The account's name, signed in: what other people are shown of the account
 * in place of its address, in a field to change it in, and under it why the
 * server did not take the last one given.
 */
function AccountNameRows({ accountName }: { accountName: AccountName }) {
  return (
    <>
      <p
        className="al-heading flex h-5 items-center border-b border-al-border px-1.5 text-al-dim"
        {...infoProps(
          'Your name',
          'What other people are shown of your account: a name, never its address. An account made by an invitation gave its name there; one from before has none until it is given here.',
        )}
      >
        Your name
      </p>
      <AccountNameField accountName={accountName} testId="account-name" />
      {accountName.note && (
        <p
          className="flex min-h-5 items-center border-b border-al-border px-1.5 py-0.5 text-[10px] text-al-danger"
          role="status"
          data-testid="account-name-status"
          {...infoProps('Your name', 'Why the server did not take the name that was typed. Nothing was changed.')}
        >
          {accountName.note}
        </p>
      )}
    </>
  )
}

/**
 * The agent window's key, in the desktop app: whether the app looks for one
 * on this computer, where the one in use came from, a key of the person's
 * own from the clipboard, what the signed-in account keeps of it, and the
 * model asked with it. The key itself is never here; the shell holds it.
 */
function AgentKeyRows({ agentKey, signedIn }: { agentKey: AgentKey; signedIn: boolean }) {
  const { status } = agentKey
  const automatic = status?.automatic ?? true
  const account = signedIn ? (status?.account ?? null) : null
  return (
    <>
      <p
        className="al-heading flex h-5 items-center border-b border-al-border px-1.5 text-al-dim"
        {...infoProps(
          'Agent key',
          'The Anthropic API key the agent window asks its model with. The app looks for one on this computer so that nothing has to be set up. The key leaves it to ask Anthropic for an answer and, when you send it there, for your own account to keep; it goes nowhere else.',
        )}
      >
        Agent key
      </p>
      <div className="al-bar flex h-5 border-b border-al-border" role="radiogroup" aria-label="Agent key">
        {[true, false].map((on) => (
          <button
            key={String(on)}
            type="button"
            role="radio"
            aria-checked={automatic === on}
            disabled={!status}
            onClick={() => agentKey.setAutomatic(on)}
            title={
              on
                ? 'Look for an Anthropic API key on this computer and use it for the agent window'
                : 'Look nowhere: use only a key given to the app'
            }
            className={`al-cell flex-1 last:border-r-0 ${automatic === on ? 'al-cell--on' : ''}`}
            data-testid={`agent-key-${on ? 'automatic' : 'off'}`}
            {...infoProps(
              on ? 'Find a key' : 'Do not look',
              on
                ? infoText(
                    'The app looks for an Anthropic API key on this computer and uses it for the agent window: ANTHROPIC_API_KEY where the app was started and in your login shell, then Claude Code’s settings. A key you gave the app comes first.',
                    automatic && 'It is on.',
                  )
                : infoText(
                    'The app looks nowhere for a key. Only one you gave it with Use key on clipboard is used.',
                    !automatic && 'It is off.',
                  ),
            )}
          >
            {on ? 'Automatic' : 'Off'}
          </button>
        ))}
      </div>
      <p
        className="flex min-h-5 items-center border-b border-al-border px-1.5 py-0.5 text-[10px] text-al-muted"
        role="status"
        data-testid="agent-key-status"
        data-source={status?.source ?? ''}
        {...infoProps('Agent key', agentKeyLineInfo(agentKey))}
      >
        {agentKeyLine(agentKey)}
      </p>
      {automatic && (
        <button
          type="button"
          onClick={agentKey.lookAgain}
          disabled={agentKey.busy || !status}
          className="al-tab w-full"
          title="Look again for an API key on this computer"
          data-testid="agent-key-look"
          {...infoProps(
            'Look again',
            'Looks again where a key can be, for instance after you have set ANTHROPIC_API_KEY in your shell. The app also looks each time it starts.',
          )}
        >
          Look again
        </button>
      )}
      <button
        type="button"
        onClick={agentKey.useClipboard}
        disabled={agentKey.busy || !status}
        className="al-tab w-full"
        title="Keep the API key you have copied as the app’s own"
        data-testid="agent-key-clipboard"
        {...infoProps(
          'Use key on clipboard',
          infoText(
            'Keeps the API key you have copied as the app’s own and uses it ahead of any it finds. The app reads the clipboard itself, so the key is never on the page; it is kept in ~/.ambient-live/agent.json, which only your user can read.',
            signedIn && 'You are signed in, so it is sent to your account as well, where it is kept encrypted for the agent on the site.',
          ),
        )}
      >
        Use key on clipboard
      </button>
      {status?.source === 'given' && (
        <button
          type="button"
          onClick={agentKey.forget}
          disabled={agentKey.busy}
          className="al-tab w-full"
          title="Take the key you gave out of the app’s file"
          data-testid="agent-key-forget"
          {...infoProps(
            'Forget given key',
            'Takes the key you gave out of the app’s file. The agent window goes back to a key the app finds, when Automatic is on.',
          )}
        >
          Forget given key
        </button>
      )}
      {signedIn && (
        <>
          <p
            className="flex min-h-5 items-center border-b border-al-border px-1.5 py-0.5 text-[10px] text-al-muted"
            role="status"
            data-testid="agent-key-account"
            data-kept={account?.kept ?? ''}
            {...infoProps('Key in your account', accountKeptInfo(account))}
          >
            {accountKeptLine(account)}
          </p>
          <button
            type="button"
            onClick={agentKey.sendToAccount}
            disabled={agentKey.busy || !status?.available}
            className="al-tab w-full"
            title="Give your account the API key the app is using"
            data-testid="agent-key-send"
            {...infoProps(
              'Send key to account',
              status?.available
                ? 'Gives your account the API key the app is using, in place of any it keeps. The app sends it itself, so the key is never on the page; the server keeps it encrypted and never sends it back. The agent on the site then asks with it.'
                : 'The app has no API key to send. Use key on clipboard gives it one.',
            )}
          >
            Send key to account
          </button>
          {account?.kept && (
            <button
              type="button"
              onClick={agentKey.forgetAccountKey}
              disabled={agentKey.busy}
              className="al-tab w-full"
              title="Have your account forget the API key it keeps"
              data-testid="agent-key-forget-account"
              {...infoProps(
                'Forget account’s key',
                'Has your account forget the API key it keeps on the server. The key the app uses on this computer stays as it is.',
              )}
            >
              Forget account’s key
            </button>
          )}
        </>
      )}
      <div className="al-bar flex h-5 border-b border-al-border">
        <span
          className="flex w-[60px] shrink-0 items-center border-r border-al-border px-1.5 text-al-dim"
          {...infoProps('Agent model', agentModelInfo(status))}
        >
          Model
        </span>
        <select
          aria-label="Agent model"
          value={status?.model ?? ''}
          disabled={agentKey.busy || !status}
          onChange={(event) => agentKey.setModel(event.target.value)}
          className="al-field min-w-0 flex-1"
          data-testid="agent-model-select"
          {...infoProps('Agent model', agentModelInfo(status))}
        >
          {(status?.models ?? []).map((model) => (
            <option key={model.id} value={model.id}>
              {model.name}
            </option>
          ))}
        </select>
      </div>
    </>
  )
}

/**
 * The Settings cell and the window it opens: the sections down a sidebar at
 * the left, and at the right the rows of the one that is picked. Look holds
 * the colour scheme and the size; Audio the devices and the buffer; Link, in
 * the desktop app, what is shared with a Link session; Files, there too, the
 * watched folder; Agent the outside agent and the agent's key; Account,
 * signed in, the name, the invitations and signing out; General the shortcut
 * sheet, the way to the Mac app, clearing the field and, in the desktop app,
 * which copy it is and whether there is a newer one. Every section is in
 * the window from the moment it opens and only the picked one is shown, so
 * what is typed in a field stays there while another section is looked at.
 * The bar the cell sits in clips what hangs out of it, so the window is
 * rendered into the shell beside it, where the scheme's colours still reach
 * it, and stands in the middle of the screen.
 */
export default function SettingsMenu({
  open,
  onOpenChange,
  openAt,
  scheme,
  onSchemeChange,
  plates,
  onShortcuts,
  time,
  desktopApp = null,
  outsideAgent,
  agentKey,
  accountKey,
  accountName,
  invitations,
  canClear,
  onClear,
  account = null,
  onSignOut,
  link,
  displaySize,
  audio,
  watchedFolder,
  appPrivacy,
  appUpdate,
}: SettingsMenuProps) {
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [host, setHost] = useState<HTMLElement | null>(null)
  const [picked, setPicked] = useState<SettingsSection>('look')

  const sections = settingsSections({
    time: time !== undefined,
    audio: audio !== undefined,
    link: link !== undefined,
    files: watchedFolder !== undefined,
    account: account !== null || accountName !== undefined || invitations !== undefined,
  })
  // A section that went while it was picked (signing out takes Account) gives way to the first.
  const section = sections.includes(picked) ? picked : sections[0]

  useLayoutEffect(() => {
    setHost(open ? (buttonRef.current?.closest<HTMLElement>('[data-lm-theme]') ?? null) : null)
  }, [open])

  // Asked for at a section (Configure Link…, in the Link menu), the window opens there.
  useEffect(() => {
    if (openAt) setPicked(openAt.section)
  }, [openAt])

  const shown = host !== null

  // Focus goes to the picked section's row when the window opens and back to the cell when it closes.
  useEffect(() => {
    if (!shown) return
    const button = buttonRef.current
    panelRef.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus()
    return () => {
      // The focused row left with the window; a press elsewhere keeps the focus it took.
      const active = document.activeElement
      if (!active || active === document.body || panelRef.current?.contains(active)) button?.focus()
    }
  }, [shown])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (panelRef.current?.contains(target) || buttonRef.current?.contains(target)) return
      onOpenChange(false)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [open, onOpenChange])

  /**
   * On the sidebar the up and down arrows go from section to section, as in a
   * list. Everywhere else Tab and the arrows walk the rows of the section
   * that shows, from its row in the sidebar to Close and round again, and
   * stay in the window; Escape is the page's own dismiss key.
   */
  function handleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    // In a list of devices the arrows pick a device, and in a field they move through what is typed; Tab still moves on.
    if ((event.target instanceof HTMLSelectElement || event.target instanceof HTMLInputElement) && event.key !== 'Tab') return
    if (event.target instanceof HTMLElement && event.target.getAttribute('role') === 'tab') {
      const step = sectionStep(event.key, sections.indexOf(section), sections.length)
      if (step !== null) {
        event.preventDefault()
        setPicked(sections[step])
        event.currentTarget.querySelector<HTMLElement>(`[data-section="${sections[step]}"]`)?.focus()
        return
      }
    }
    // The way to the Mac app is a link, and a row like the others. One selector and not a list of three:
    // the tests' DOM hands a list back kind by kind, and the rows are walked in the order they are drawn.
    // Of the sidebar only the picked section's row is walked, and of the sections only the one that shows.
    const rows = [
      ...event.currentTarget.querySelectorAll<HTMLElement>(
        ':is(button:not(:disabled), select:not(:disabled), input:not(:disabled), a[href])',
      ),
    ].filter(
      (row) =>
        !row.closest('[hidden]') && (row.getAttribute('role') !== 'tab' || row.getAttribute('aria-selected') === 'true'),
    )
    const next = panelFocusStep(
      event.key,
      event.shiftKey,
      rows.indexOf(document.activeElement as HTMLElement),
      rows.length,
    )
    if (next === null) return
    event.preventDefault()
    rows[next]?.focus()
  }

  function run(action: () => void) {
    onOpenChange(false)
    action()
  }

  const panes: Record<SettingsSection, ReactNode> = {
    look: (
      <>
        <p
          className="al-heading flex h-5 items-center border-b border-al-border px-1.5 text-al-dim"
          {...infoProps(
            'Colour scheme',
            'The rows below pick the colours the whole page is drawn in. The choice is kept in this browser.',
          )}
        >
          Colour scheme
        </p>
        <SchemeSwitch scheme={scheme} onSchemeChange={onSchemeChange} className="al-bar" />
        {plates && (
          <>
            <p
              className="al-heading flex h-5 items-center border-b border-al-border px-1.5 text-al-dim"
              {...infoProps(
                'Effects and instruments',
                'The row below picks how the effects and the instruments are drawn: as boxes photographed from above, or flat. Nothing on them changes but the look. The choice is kept in this browser.',
              )}
            >
              Effects and instruments
            </p>
            <PlateLookSwitch look={plates.look} drawn={plates.drawn} onLookChange={plates.onChange} className="al-bar" />
          </>
        )}
        {displaySize && (
          <>
            <p
              className="al-heading flex h-5 items-center border-b border-al-border px-1.5 text-al-dim"
              {...infoProps(
                'Size',
                'The row below picks how large the whole page is drawn on this touch screen. Larger is easier for a finger and shows less. The choice is kept in this browser.',
              )}
            >
              Size
            </p>
            <div className="al-bar flex h-5 border-b border-al-border" role="radiogroup" aria-label="Size">
              {DISPLAY_SIZES.map((size) => (
                <button
                  key={size}
                  type="button"
                  role="radio"
                  aria-checked={displaySize.size === size}
                  onClick={() => displaySize.onChange(size)}
                  className={`al-cell flex-1 last:border-r-0 ${displaySize.size === size ? 'al-cell--on' : ''}`}
                  data-testid={`display-size-${size}`}
                  {...infoProps(
                    `Size ${size}%`,
                    infoText(DISPLAY_SIZE_INFO[size], displaySize.restarts && size > 100 && RESTARTS_INFO),
                  )}
                >
                  {size}%
                </button>
              ))}
            </div>
          </>
        )}
      </>
    ),
    time: time && <TimeRows time={time} />,
    audio: audio && <AudioRows audio={audio} />,
    link: link && (
      <>
        <p className="al-heading flex h-5 items-center border-b border-al-border px-1.5 text-al-dim">Ableton Link</p>
        <button
          type="button"
          onClick={() => link.onStartStopSyncChange(!link.startStopSync)}
          aria-pressed={link.startStopSync}
          className="al-tab w-full justify-between"
          title={`Play and Stop here start and stop other Link apps that have Start Stop Sync on too, and theirs start and stop this.${link.on ? '' : ' It takes effect once Link is on (the Link cell in the transport).'}`}
          data-testid="link-start-stop"
          {...infoProps(
            'Start and stop together',
            infoText(
              'Play and Stop here start and stop other Link apps that have Start Stop Sync on, and theirs start and stop this.',
              !link.on && 'It takes effect once Link is on: the Link cell in the transport.',
            ),
          )}
        >
          Start and stop together
          <span className={link.startStopSync ? 'text-al-control-value' : 'text-al-dim'}>
            {link.startStopSync ? 'On' : 'Off'}
          </span>
        </button>
        <button
          type="button"
          onClick={() => link.onAudioChange(link.audio === 'off')}
          aria-pressed={link.audio !== 'off'}
          className="al-tab w-full justify-between"
          title={
            link.audioError ??
            `Link Audio: the master goes to the session as a channel named Main, on the beat, for another Link program to monitor or record.${link.on ? '' : ' It sends once Link is on (the Link cell in the transport).'}`
          }
          data-testid="link-audio"
          data-audio={link.audio}
          {...infoProps(
            'Send audio to Link',
            infoText(
              'Link Audio: the master goes to the Link session as a channel named Main, on the beat, for another Link program to monitor or record.',
              link.audioError !== null && `It is not sending: ${link.audioError}`,
              !link.on && 'It sends once Link is on: the Link cell in the transport.',
            ),
          )}
        >
          Send audio to Link
          <span className={link.audio === 'open' ? 'text-al-control-value' : 'text-al-dim'}>
            {linkAudioLabel(link.audio)}
          </span>
        </button>
        <p
          className="flex min-h-5 items-center border-b border-al-border px-1.5 py-0.5 text-[10px] text-al-muted"
          role="status"
          data-testid="link-receive"
          data-can-receive={link.canReceive !== false}
          {...infoProps('Audio from Link', linkReceiveInfo(link))}
        >
          {linkReceiveLine(link)}
        </p>
      </>
    ),
    files: watchedFolder && <WatchedFolderRows watched={watchedFolder} privacy={appPrivacy} />,
    agent: (
      <>
        <OutsideAgentRows agent={outsideAgent} />
        {agentKey && <AgentKeyRows agentKey={agentKey} signedIn={account !== null} />}
        {accountKey && <AccountKeyRows accountKey={accountKey} />}
      </>
    ),
    account: (
      <>
        {accountName && <AccountNameRows accountName={accountName} />}
        {invitations && <InvitationRows invitations={invitations} />}
        {account && (
          <button
            type="button"
            onClick={() => run(onSignOut)}
            className="al-tab w-full justify-between gap-1.5"
            title={`Signed in as ${account}`}
            data-testid="sign-out"
            {...infoProps(
              'Sign out',
              `Signs ${account} out. What is on the field stays in this browser; the sessions saved to the account wait there until you sign in again.`,
            )}
          >
            Sign out
            <span className="min-w-0 truncate text-[10px] text-al-dim">{account}</span>
          </button>
        )}
      </>
    ),
    general: (
      <>
        <button
          type="button"
          onClick={() => run(onShortcuts)}
          className="al-tab w-full justify-between"
          data-testid="settings-shortcuts"
          {...infoProps(
            'Keyboard shortcuts',
            infoText('Opens the list of every key the page answers to, with what each one does.', keyLine('overlay.shortcuts')),
          )}
        >
          Keyboard shortcuts
          {/* From the keymap, as the info text's line is: a bare ? is the info view's key. */}
          <kbd className="font-mono text-[10px] text-al-dim">{shortcutLabel('overlay.shortcuts')}</kbd>
        </button>
        {desktopApp && (
          // Leaving for another tab shuts the window, as every row that goes somewhere does.
          <MacAppLink
            url={desktopApp.url}
            className="al-tab w-full"
            onClick={() => onOpenChange(false)}
            testId="settings-mac-app"
          />
        )}
        <button
          type="button"
          onClick={() => run(onClear)}
          disabled={!canClear}
          className="al-tab w-full"
          title="Take every stroke off the field (undo brings them back)"
          data-testid="clear-field"
          {...infoProps(
            'Clear field',
            canClear
              ? 'Takes every stroke off the field in one step. Undo brings them back.'
              : 'The field is empty already: there are no strokes to take off.',
          )}
        >
          Clear field
        </button>
        {appUpdate && <AppUpdateRows update={appUpdate} />}
        {appPrivacy && <AppPrivacyRows privacy={appPrivacy} />}
      </>
    ),
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => onOpenChange(!open)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls="settings-panel"
        className={`al-cell w-[60px] border-r-0 border-l border-al-border ${open ? 'al-cell--on' : ''}`}
        data-testid="settings-toggle"
        {...infoProps(
          'Settings',
          open
            ? infoText('Closes the settings. Close in the window or a press anywhere outside it does the same.', keyLine('overlay.dismiss'))
            : 'Opens the settings in a window of sections: the colour scheme, the audio devices and buffer, the agent, the list of keyboard shortcuts, Clear field and Sign out.',
        )}
      >
        Settings
      </button>
      {host &&
        createPortal(
          <div
            ref={panelRef}
            id="settings-panel"
            role="dialog"
            aria-label="Settings"
            className="fixed inset-0 z-40 m-auto flex flex-col bg-al-panel text-[11px] outline outline-al-rule"
            style={{ width: WINDOW_WIDTH, height: WINDOW_HEIGHT, maxWidth: '100%', maxHeight: '100%' }}
            onKeyDown={handleKeyDown}
            data-testid="settings-panel"
            {...infoProps(
              'Settings',
              'The settings, a section at a time: pick one at the left and its rows show at the right. On the sections the up and down arrows go from one to the next; Tab and the arrow keys move through the rows; Esc, Close or a press outside closes the window.',
            )}
          >
            <div className="flex min-h-0 flex-1">
              <div
                role="tablist"
                aria-label="Settings sections"
                aria-orientation="vertical"
                className="shrink-0 overflow-y-auto border-r border-al-border bg-al-sunken"
                style={{ width: 'clamp(80px, 30%, 120px)' }}
                data-testid="settings-sections"
              >
                {sections.map((id) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    id={`settings-tab-${id}`}
                    aria-selected={id === section}
                    aria-controls={`settings-pane-${id}`}
                    tabIndex={id === section ? 0 : -1}
                    onClick={() => setPicked(id)}
                    className={`al-tab w-full ${id === section ? 'al-tab--on' : ''}`}
                    data-section={id}
                    data-testid={`settings-section-${id}`}
                    {...infoProps(
                      SECTION_NAME[id],
                      infoText(
                        // In an app with an updater General has no way to the Mac app, and has the update's rows.
                        id === 'general' && appUpdate ? GENERAL_SECTION_INFO_WITH_UPDATES : SECTION_INFO[id],
                        // And in the Mac app it has what the Mac allows the app.
                        id === 'general' && appPrivacy && GENERAL_SECTION_INFO_PERMISSIONS,
                        id === section && 'It is the section that shows.',
                      ),
                    )}
                  >
                    {SECTION_NAME[id]}
                  </button>
                ))}
              </div>
              <div className="min-w-0 flex-1 overflow-y-auto">
                {sections.map((id) => (
                  <div
                    key={id}
                    role="tabpanel"
                    id={`settings-pane-${id}`}
                    aria-labelledby={`settings-tab-${id}`}
                    hidden={id !== section}
                    data-testid={`settings-pane-${id}`}
                  >
                    {panes[id]}
                  </div>
                ))}
              </div>
            </div>
            {/* Drawn at the top, and the last thing Tab comes to: the sections and their rows come first. */}
            <div className="order-first flex h-5 shrink-0 border-b border-al-border bg-al-raised">
              <p className="flex min-w-0 flex-1 items-center px-1.5 text-al-text">Settings</p>
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                aria-label="Close the settings"
                className="al-cell w-5 border-l border-r-0 px-0"
                data-testid="settings-close"
                {...infoProps('Close', infoText('Closes the settings. A press anywhere outside the window does the same.', keyLine('overlay.dismiss')))}
              >
                ×
              </button>
            </div>
          </div>,
          host,
        )}
    </>
  )
}
