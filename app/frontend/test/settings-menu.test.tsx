// @vitest-environment jsdom
//
// The header's Settings cell and the panel it opens into the themed shell:
// the colour scheme, the shortcut sheet, in a browser the way to the Mac app,
// the outside agent, in the desktop app the agent window's key, on the site
// the key the signed-in account keeps, the account's name, for the site's
// owner the invitations accounts are made by, clearing the field and, signed
// in, signing out; and in the desktop app the folder it watches, and which
// copy of the app it is with whether there is a newer one, and in the Mac
// app what the Mac allows it. With them, the page's note that shows the
// address of an invitation just made.
//
// Lives outside `pages/`: the Inertia page glob bundles every `.tsx` there as
// a page, and `entrypoints/` files are Vite entries.

import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { DISPLAY_SIZES, type DisplaySize } from '@/pages/live/display-size'
import HistoryControls from '@/pages/live/history-controls'
import { InvitationNote } from '@/pages/live/invitation-note'
import { shortcutLabel } from '@/pages/live/keymap'
import { MAC_APP_INFO, macAppDownload, type DesktopApp } from '@/pages/live/mac-app-link'
import type { Account } from '@/pages/live/saved-sessions'
import { SCHEMES, type Scheme } from '@/pages/live/scheme-switch'
import type { PieceTimeControls } from '@/pages/live/time-controls'
import type { AgentKeyStatus } from '@/agent/desktop'
import { accountKeyLine } from '@/pages/live/account-key-field'
import type { AppPrivacyStatus } from '@/pages/live/app-privacy'
import type { AppUpdateStatus } from '@/pages/live/app-update'
import SettingsMenu, { accountKeptLine, agentKeyLine, outsideAgentStatus } from '@/pages/live/settings-menu'
import type { AccountKey, AccountKeyStatus } from '@/pages/live/use-account-key'
import { railsAccountNameServer, useAccountName, type AccountName } from '@/pages/live/use-account-name'
import { railsInvitationServer, useInvitations, type Invitation, type Invitations } from '@/pages/live/use-invitations'
import type { AgentKey } from '@/pages/live/use-agent-key'
import type { AppPrivacy } from '@/pages/live/use-app-privacy'
import type { AppUpdate } from '@/pages/live/use-app-update'
import type { OutsideAgent } from '@/pages/live/use-outside-agent'
import type { WatchedFolder } from '@/pages/live/use-watched-folder'
import type { WatchedFolderStatus } from '@/pages/live/watched-folder'

import { undescribedControls } from './info-coverage'

afterEach(cleanup)

/** A browser tab on its first visit: the bridge is not looked for. */
const NO_BRIDGE: Omit<OutsideAgent, 'setOn'> = {
  on: false,
  status: 'off',
  agents: [],
  commands: null,
  desktop: false,
  note: null,
}

/** The desktop app on a machine with no key anywhere it looks. The keys below are made up. */
const NO_KEY: AgentKeyStatus = {
  available: false,
  source: null,
  hint: null,
  automatic: true,
  passed: [],
  model: 'claude-test',
  modelFrom: 'default',
  models: [
    { id: 'claude-test', name: 'Test', note: 'the one the tests ask' },
    { id: 'claude-other', name: 'Other', note: 'another, slower' },
  ],
}
const SHELL_KEY: AgentKeyStatus = { ...NO_KEY, available: true, source: 'shell', hint: '…0001' }
const GIVEN_KEY: AgentKeyStatus = { ...NO_KEY, available: true, source: 'given', hint: '…0002' }

/** The site, signed in: whose key the agent asks with. No key is ever in the page, so none is here. */
const NO_ACCOUNT_KEY: AccountKeyStatus = { source: null, hint: null }
const SERVERS_KEY: AccountKeyStatus = { source: 'server', hint: null }
const OWN_KEY: AccountKeyStatus = { source: 'account', hint: '…0003' }

/** The desktop app, watching nothing; then a folder of two recordings, and one the Mac will not let it read. */
const NOT_WATCHING: WatchedFolderStatus = { folder: null, files: [], error: null, more: 0 }
const RECORDINGS: WatchedFolderStatus = {
  folder: { name: 'Recordings', path: '/Users/someone/Recordings' },
  files: [
    { key: 'a'.repeat(32), name: 'Rain on the roof.m4a', former: [], size: 4000, modified: 2000 },
    { key: 'b'.repeat(32), name: 'Kitchen hum.m4a', former: [], size: 4000, modified: 1000 },
  ],
  error: null,
  more: 0,
}
const SHUT_OUT =
  'The Mac does not let the app read this folder. Allow the app under System Settings, Privacy & Security, Full Disk Access, then open the app again.'

/** The desktop app's update: a copy that has not looked yet, on a Mac that can put a newer build in; then each place it can stand. */
const NOT_LOOKED: AppUpdateStatus = {
  current: { version: '0.1.0', commit: '975fef5', builtAt: '2026-10-12T12:00:00.000Z' },
  canInstall: true,
  automatic: true,
  state: 'idle',
  update: null,
  error: null,
  checkedAt: null,
}
const NEWER_BUILD = {
  version: '0.1.0',
  commit: 'a1b2c3d',
  publishedAt: '2026-10-14T12:00:00.000Z',
  page: 'https://ambient.town/download',
  needed: false,
}
const LOOKING: AppUpdateStatus = { ...NOT_LOOKED, state: 'checking' }
const NEWEST: AppUpdateStatus = { ...NOT_LOOKED, state: 'current', checkedAt: '2026-10-14T12:30:00.000Z' }
const TO_GET: AppUpdateStatus = { ...NEWEST, canInstall: false, state: 'available', update: NEWER_BUILD }
const ON_ITS_WAY: AppUpdateStatus = { ...NEWEST, state: 'downloading', update: NEWER_BUILD }
const READY: AppUpdateStatus = { ...NEWEST, state: 'ready', update: NEWER_BUILD }
const UNREACHED = 'The site could not be reached. Check the network and try again.'

/** The Mac app: a Mac that allows it everything it has asked for; then each way the two can stand. */
const ALL_ALLOWED: AppPrivacyStatus = { microphone: 'allowed', files: 'unknown', error: null }
const NOT_ASKED: AppPrivacyStatus = { ...ALL_ALLOWED, microphone: 'unasked' }
const NO_MICROPHONE: AppPrivacyStatus = { ...ALL_ALLOWED, microphone: 'refused' }
const MANAGED: AppPrivacyStatus = { ...ALL_ALLOWED, microphone: 'managed' }
const NO_FOLDERS: AppPrivacyStatus = { ...ALL_ALLOWED, files: 'refused' }
const NOTHING_ALLOWED: AppPrivacyStatus = { microphone: 'refused', files: 'refused', error: null }
const NOT_OPENED = 'System Settings did not open. It is under the Apple menu: Privacy & Security.'

/** The site's invitations as its owner is shown them: one that waits, one that made an account, one that ran out. */
const INVITED: Invitation[] = [
  { id: 3, email: 'robin@example.com', state: 'waiting', expiresAt: '2026-10-12T09:00:00.000Z', name: null },
  { id: 2, email: 'kim@example.com', state: 'accepted', expiresAt: '2026-10-01T09:00:00.000Z', name: 'Kim' },
  { id: 1, email: 'lee@example.com', state: 'expired', expiresAt: '2026-09-20T09:00:00.000Z', name: null },
]

/** What the Rails app hands the page while it has a Mac app to download. */
const DOWNLOAD: DesktopApp = { url: '/download' }

const COMMANDS = {
  claudeCode: 'claude mcp add --scope user ambient-live -- node /app/bridge/stdio.mjs',
  codex: 'codex mcp add ambient-live -- node /app/bridge/stdio.mjs',
  antigravity: 'agy mcp add ambient-live -- node /app/bridge/stdio.mjs',
}

function setup({
  canClear = true,
  initiallyOpen = false,
  outsideAgent = {},
  account = 'kieran@example.com',
  touch = false,
  restarts = false,
  agentKey,
  accountKey,
  accountName,
  invitations,
  kept = true,
  desktopApp,
  watchedFolder,
  appUpdate,
  appPrivacy,
  time,
}: {
  /** The page has a piece: the panel has the Time section, with how it is read. Left out, a page with none. */
  time?: PieceTimeControls
  /** The site's owner, signed in: the panel has the invitations' rows. Left out, anyone else. */
  invitations?: Partial<Pick<Invitations, 'rows' | 'busy' | 'note'>>
  /** The site, signed in: the panel has the row for the account's name. Left out, anywhere else. */
  accountName?: Partial<Pick<AccountName, 'name' | 'busy' | 'note'>>
  /** The desktop app: the panel has the watched folder's rows. Left out, a browser. */
  watchedFolder?: Partial<Pick<WatchedFolder, 'status' | 'busy' | 'note'>>
  /** A desktop app that has an updater: General has the update's rows. Left out, a browser, or an app with none. */
  appUpdate?: Partial<Pick<AppUpdate, 'status' | 'busy' | 'note'>>
  /** The Mac app: General has the rows of what the Mac allows it. Left out, a browser, or the app anywhere else. */
  appPrivacy?: Partial<Pick<AppPrivacy, 'status' | 'busy' | 'note'>>
  /** The site, signed in: the panel has the rows for the key the account keeps. Left out, anywhere else. */
  accountKey?: Partial<Pick<AccountKey, 'status' | 'busy' | 'note'>>
  /** Whether the server keeps what is pasted. */
  kept?: boolean
  /** The site has a Mac app to download, and this is a browser: the panel has the row that goes there. */
  desktopApp?: DesktopApp | null
  /** The desktop app: the panel has the agent key's rows. Left out, a browser. */
  agentKey?: Partial<Pick<AgentKey, 'status' | 'busy' | 'note'>>
  /** A touch screen whose page is the whole tab: the panel has its Size row. */
  touch?: boolean
  /** The page is inside another: a larger size starts it again. */
  restarts?: boolean
  canClear?: boolean
  initiallyOpen?: boolean
  outsideAgent?: Partial<OutsideAgent>
  account?: string | null
} = {}) {
  const onOutsideAgent = vi.fn()
  const onShortcuts = vi.fn()
  const onClear = vi.fn()
  const onSignOut = vi.fn()
  const onSchemeChange = vi.fn()
  const onSizeChange = vi.fn()
  const key = {
    setAutomatic: vi.fn(() => Promise.resolve()),
    lookAgain: vi.fn(() => Promise.resolve()),
    useClipboard: vi.fn(() => Promise.resolve()),
    forget: vi.fn(() => Promise.resolve()),
    setModel: vi.fn(() => Promise.resolve()),
    sendToAccount: vi.fn(() => Promise.resolve()),
    forgetAccountKey: vi.fn(() => Promise.resolve()),
  }
  const own = {
    keep: vi.fn((_apiKey: string) => Promise.resolve(kept)),
    forget: vi.fn(() => Promise.resolve()),
  }
  const invite = {
    look: () => Promise.resolve(null),
    make: () => Promise.resolve(null),
    cancel: () => Promise.resolve(null),
    dismiss: () => {},
  }
  const watched = {
    choose: vi.fn(() => Promise.resolve()),
    forget: vi.fn(() => Promise.resolve()),
    look: vi.fn(() => Promise.resolve()),
  }
  const update = {
    check: vi.fn(() => Promise.resolve()),
    restart: vi.fn(() => Promise.resolve()),
    page: vi.fn(() => Promise.resolve()),
    setAutomatic: vi.fn((_on: boolean) => Promise.resolve()),
  }
  const privacy = {
    look: vi.fn(() => Promise.resolve()),
    ask: vi.fn((_permission: 'microphone' | 'files') => Promise.resolve()),
    reopen: vi.fn(() => Promise.resolve()),
  }

  function Shell() {
    const [size, setSize] = useState<DisplaySize>(125)
    const [open, setOpen] = useState(initiallyOpen)
    const [scheme, setScheme] = useState<Scheme>('graphite')
    const [agentOn, setAgentOn] = useState(outsideAgent.on ?? false)
    return (
      <main className="workstation-shell" data-lm-theme={scheme} data-testid="shell">
        <header data-testid="header">
          <button type="button" data-testid="elsewhere">
            Elsewhere
          </button>
          <SettingsMenu
            open={open}
            onOpenChange={setOpen}
            scheme={scheme}
            onSchemeChange={(next) => {
              setScheme(next)
              onSchemeChange(next)
            }}
            onShortcuts={onShortcuts}
            time={time}
            desktopApp={desktopApp}
            outsideAgent={{
              ...NO_BRIDGE,
              ...outsideAgent,
              on: agentOn,
              setOn: (on) => {
                setAgentOn(on)
                onOutsideAgent(on)
              },
            }}
            agentKey={agentKey && { status: NO_KEY, busy: false, note: null, ...agentKey, ...key }}
            accountKey={accountKey && { status: NO_ACCOUNT_KEY, busy: false, note: null, ...accountKey, ...own }}
            accountName={accountName && { name: null, busy: false, note: null, save: () => Promise.resolve(null), ...accountName }}
            invitations={invitations && { rows: null, busy: false, note: null, made: null, ...invitations, ...invite }}
            watchedFolder={watchedFolder && { status: NOT_WATCHING, busy: false, note: null, ...watchedFolder, ...watched }}
            appUpdate={appUpdate && { status: NOT_LOOKED, busy: false, note: null, ...appUpdate, ...update }}
            appPrivacy={appPrivacy && { status: ALL_ALLOWED, busy: false, note: null, ...appPrivacy, ...privacy }}
            canClear={canClear}
            onClear={onClear}
            account={account}
            onSignOut={onSignOut}
            displaySize={
              touch
                ? {
                    size,
                    restarts,
                    onChange: (next) => {
                      setSize(next)
                      onSizeChange(next)
                    },
                  }
                : undefined
            }
          />
        </header>
        <button type="button" data-testid="close-from-page" onClick={() => setOpen(false)}>
          Close
        </button>
      </main>
    )
  }

  render(<Shell />)
  const toggle = screen.getByTestId('settings-toggle')
  return { toggle, onShortcuts, onClear, onSignOut, onSchemeChange, onOutsideAgent, onSizeChange, key, own, watched, update, privacy }
}

describe('SettingsMenu', () => {
  it('is one cell that says it opens a panel, closed until pressed', () => {
    const { toggle } = setup()
    expect(toggle.textContent).toBe('Settings')
    expect(toggle.getAttribute('aria-haspopup')).toBe('dialog')
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByTestId('settings-panel')).toBeNull()

    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    const panel = screen.getByTestId('settings-panel')
    expect(panel.getAttribute('role')).toBe('dialog')
    expect(toggle.getAttribute('aria-controls')).toBe(panel.id)
  })

  it('renders the panel in the themed shell, outside the header that would clip it', () => {
    const { toggle } = setup()
    fireEvent.click(toggle)
    const panel = screen.getByTestId('settings-panel')
    expect(screen.getByTestId('header').contains(panel)).toBe(false)
    expect(panel.parentElement).toBe(screen.getByTestId('shell'))
    expect(panel.closest('[data-lm-theme]')?.getAttribute('data-lm-theme')).toBe('graphite')
  })

  it('has no Size row where the page cannot be drawn larger', () => {
    const { toggle } = setup()
    fireEvent.click(toggle)
    expect(screen.queryByRole('radiogroup', { name: 'Size' })).toBeNull()
  })

  it('offers three sizes on a touch screen and stays open while they are tried', () => {
    const { toggle, onSizeChange } = setup({ touch: true })
    fireEvent.click(toggle)
    const group = screen.getByRole('radiogroup', { name: 'Size' })
    expect(within(group).getAllByRole('radio').map((cell) => cell.textContent)).toEqual(
      DISPLAY_SIZES.map((size) => `${size}%`),
    )
    expect(screen.getByTestId('display-size-125').getAttribute('aria-checked')).toBe('true')
    expect(screen.getByTestId('display-size-125').className).toContain('al-cell--on')

    fireEvent.click(screen.getByTestId('display-size-150'))
    expect(onSizeChange).toHaveBeenLastCalledWith(150)
    expect(screen.getByTestId('display-size-150').getAttribute('aria-checked')).toBe('true')
    expect(screen.getByTestId('display-size-125').getAttribute('aria-checked')).toBe('false')
    expect(undescribedControls(screen.getByTestId('settings-panel'))).toEqual([])
  })

  it('says of a larger size that the page starts again, where it does', () => {
    const { toggle } = setup({ touch: true, restarts: true })
    fireEvent.click(toggle)
    const info = (size: number) => screen.getByTestId(`display-size-${size}`).getAttribute('data-lm-info')
    expect(info(125)).toContain('starts again')
    expect(info(150)).toContain('What is painted is kept')
    // The page's own size starts nothing again.
    expect(info(100)).not.toContain('starts again')
    cleanup()

    // In a whole tab, and once the page is in the frame that is scaled, no size starts it again.
    fireEvent.click(setup({ touch: true }).toggle)
    expect(info(125)).not.toContain('starts again')
  })

  it('offers the ten schemes as radios and stays open while they are tried', () => {
    const { toggle, onSchemeChange } = setup()
    fireEvent.click(toggle)
    const group = screen.getByRole('radiogroup', { name: 'Colour scheme' })
    expect(within(group).getAllByRole('radio')).toHaveLength(SCHEMES.length)
    expect(screen.getByTestId('scheme-graphite').getAttribute('aria-checked')).toBe('true')

    for (const scheme of [...SCHEMES.map((entry) => entry.scheme)].reverse()) {
      fireEvent.click(screen.getByTestId(`scheme-${scheme}`))
      expect(onSchemeChange).toHaveBeenLastCalledWith(scheme)
      expect(screen.getByTestId(`scheme-${scheme}`).getAttribute('aria-checked')).toBe('true')
      expect(screen.getByTestId('shell').getAttribute('data-lm-theme')).toBe(scheme)
      expect(screen.queryByTestId('settings-panel')).not.toBeNull()
    }
  })

  it('moves focus into the panel when it opens and back to the cell when it closes', () => {
    const { toggle } = setup()
    toggle.focus()
    fireEvent.click(toggle)
    // The sidebar's row of the section that shows.
    expect(document.activeElement).toBe(screen.getByTestId('settings-section-look'))

    // The page closes it, as Escape does through the keymap.
    fireEvent.click(screen.getByTestId('close-from-page'))
    expect(screen.queryByTestId('settings-panel')).toBeNull()
    expect(document.activeElement).toBe(toggle)
  })

  it('walks its rows with Tab and the arrows without leaving the panel', () => {
    const { toggle } = setup()
    fireEvent.click(toggle)
    const panel = screen.getByTestId('settings-panel')
    const press = (key: string, shiftKey = false) =>
      fireEvent.keyDown(document.activeElement ?? panel, { key, shiftKey })

    // From the section's row in the sidebar, Tab goes into its rows.
    expect(document.activeElement).toBe(screen.getByTestId('settings-section-look'))
    press('Tab')
    expect(document.activeElement).toBe(screen.getByTestId('scheme-graphite'))
    press('Tab')
    expect(document.activeElement).toBe(screen.getByTestId('scheme-paper'))
    press('ArrowRight')
    expect(document.activeElement).toBe(screen.getByTestId('scheme-water'))
    // The grid's cells are walked in reading order, row after row.
    for (const scheme of ['dusk', 'night', 'sand', 'groovebox', 'chalk', 'mist', 'iris']) {
      press('ArrowRight')
      expect(document.activeElement).toBe(screen.getByTestId(`scheme-${scheme}`))
    }
    // After the section's last row comes Close, and no row of a section that does not show.
    press('ArrowDown')
    expect(document.activeElement).toBe(screen.getByTestId('settings-close'))
    // Past Close comes the section's row in the sidebar again, and no other section's.
    press('Tab')
    expect(document.activeElement).toBe(screen.getByTestId('settings-section-look'))
    press('Tab', true)
    expect(document.activeElement).toBe(screen.getByTestId('settings-close'))
    press('Tab', true)
    expect(document.activeElement).toBe(screen.getByTestId('scheme-iris'))
  })

  it('lists its sections down the left, shows the rows of one, and goes from one to the next with the arrows', () => {
    const { toggle } = setup()
    fireEvent.click(toggle)
    const sections = within(screen.getByRole('tablist', { name: 'Settings sections' })).getAllByRole('tab')
    // In a browser tab with someone signed in: no Audio handed in, no Link and no watched folder.
    expect(sections.map((tab) => tab.textContent)).toEqual(['Look', 'Agent', 'Account', 'General'])
    expect(sections.map((tab) => tab.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false', 'false'])
    const shown = () => screen.getAllByRole('tabpanel').map((pane) => pane.getAttribute('data-testid'))
    expect(shown()).toEqual(['settings-pane-look'])
    expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe(sections[0].id)

    // Down goes to the next section and shows it; the keys stay on the sidebar.
    fireEvent.keyDown(sections[0], { key: 'ArrowDown' })
    expect(document.activeElement).toBe(sections[1])
    expect(sections[1].getAttribute('aria-selected')).toBe('true')
    expect(shown()).toEqual(['settings-pane-agent'])
    // Up from the first goes to the last, End and Home to the two ends.
    fireEvent.keyDown(sections[1], { key: 'ArrowUp' })
    fireEvent.keyDown(sections[0], { key: 'ArrowUp' })
    expect(document.activeElement).toBe(sections[3])
    expect(shown()).toEqual(['settings-pane-general'])
    fireEvent.keyDown(sections[3], { key: 'Home' })
    expect(shown()).toEqual(['settings-pane-look'])
    fireEvent.keyDown(sections[0], { key: 'End' })
    expect(shown()).toEqual(['settings-pane-general'])

    // A press picks one, and Tab walks that one's rows.
    fireEvent.click(sections[2])
    expect(shown()).toEqual(['settings-pane-account'])
    sections[2].focus()
    fireEvent.keyDown(sections[2], { key: 'Tab' })
    expect(document.activeElement).toBe(screen.getByTestId('sign-out'))
    // Only the picked section's row can be tabbed to.
    expect(sections.map((tab) => tab.tabIndex)).toEqual([-1, -1, 0, -1])
  })

  it('keeps the section it was left on, and Close shuts it', () => {
    const { toggle } = setup()
    fireEvent.click(toggle)
    fireEvent.click(screen.getByTestId('settings-section-general'))
    fireEvent.click(screen.getByTestId('settings-close'))
    expect(screen.queryByTestId('settings-panel')).toBeNull()
    expect(document.activeElement).toBe(toggle)

    fireEvent.click(toggle)
    expect(screen.getByTestId('settings-section-general').getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(screen.getByTestId('settings-section-general'))
  })

  it('has no Account section with nobody signed in', () => {
    const { toggle } = setup({ account: null })
    fireEvent.click(toggle)
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Look', 'Agent', 'General'])
  })

  it('opens at the section it is asked for, each time it is asked, and shows the first when the one that showed has gone', () => {
    const base = {
      onOpenChange: () => {},
      scheme: 'graphite' as const,
      onSchemeChange: () => {},
      onShortcuts: () => {},
      outsideAgent: { on: false, status: 'off' as const, agents: [], commands: null, desktop: false, note: null, setOn: () => {} },
      canClear: true,
      onClear: () => {},
      onSignOut: () => {},
    }
    const picked = () => screen.getAllByRole('tab').find((tab) => tab.getAttribute('aria-selected') === 'true')?.textContent
    const { rerender } = render(
      <main data-lm-theme="graphite">
        <SettingsMenu {...base} open account="kieran@example.com" openAt={{ section: 'account' }} />
      </main>,
    )
    expect(picked()).toBe('Account')
    expect(screen.getByRole('tabpanel').getAttribute('data-testid')).toBe('settings-pane-account')

    // Another section is looked at, and the same one is asked for again: a new asking, so it shows again.
    fireEvent.click(screen.getByTestId('settings-section-general'))
    expect(picked()).toBe('General')
    rerender(
      <main data-lm-theme="graphite">
        <SettingsMenu {...base} open account="kieran@example.com" openAt={{ section: 'account' }} />
      </main>,
    )
    expect(picked()).toBe('Account')

    // Signed out, Account is no section any more: the first one shows.
    rerender(
      <main data-lm-theme="graphite">
        <SettingsMenu {...base} open account={null} openAt={null} />
      </main>,
    )
    expect(screen.queryByTestId('settings-section-account')).toBeNull()
    expect(picked()).toBe('Look')
    expect(screen.getByRole('tabpanel').getAttribute('data-testid')).toBe('settings-pane-look')
  })

  it('skips Clear field while there is nothing to clear', () => {
    const { toggle, onClear } = setup({ canClear: false })
    fireEvent.click(toggle)
    const clear = screen.getByTestId('clear-field') as HTMLButtonElement
    expect(clear.disabled).toBe(true)
    fireEvent.click(clear)
    expect(onClear).not.toHaveBeenCalled()

    // Keyboard shortcuts is the row before it in General; the row after is Close.
    fireEvent.click(screen.getByTestId('settings-section-general'))
    screen.getByTestId('settings-shortcuts').focus()
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(screen.getByTestId('settings-close'))
  })

  it('offers Sign out only to someone signed in, and says who that is', () => {
    const signedIn = setup()
    fireEvent.click(signedIn.toggle)
    expect(screen.getByTestId('sign-out').textContent).toBe('Sign outkieran@example.com')
    cleanup()

    // Signed out, or the static build: there is no Account section to hold it.
    const { toggle } = setup({ account: null })
    fireEvent.click(toggle)
    expect(screen.queryByTestId('sign-out')).toBeNull()
    expect(screen.queryByTestId('settings-section-account')).toBeNull()
  })

  it('closes on a press outside it, and not on one inside', () => {
    const { toggle } = setup()
    fireEvent.click(toggle)
    fireEvent.pointerDown(screen.getByTestId('settings-shortcuts'))
    expect(screen.queryByTestId('settings-panel')).not.toBeNull()
    fireEvent.pointerDown(screen.getByTestId('elsewhere'))
    expect(screen.queryByTestId('settings-panel')).toBeNull()
  })

  it('closes when its own cell is pressed again', () => {
    const { toggle } = setup()
    fireEvent.click(toggle)
    fireEvent.pointerDown(toggle)
    fireEvent.click(toggle)
    expect(screen.queryByTestId('settings-panel')).toBeNull()
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
  })

  it('runs Keyboard shortcuts, Clear field and Sign out, closing after each', () => {
    const { toggle, onShortcuts, onClear, onSignOut } = setup()
    const cases = [
      ['settings-shortcuts', onShortcuts],
      ['clear-field', onClear],
      ['sign-out', onSignOut],
    ] as const
    for (const [testId, handler] of cases) {
      fireEvent.click(toggle)
      fireEvent.click(screen.getByTestId(testId))
      expect(handler, testId).toHaveBeenCalledTimes(1)
      expect(screen.queryByTestId('settings-panel'), testId).toBeNull()
    }
  })

  it('prints on the Keyboard shortcuts row the key that opens the sheet, as the keymap has it', () => {
    const { toggle } = setup()
    fireEvent.click(toggle)
    const row = screen.getByTestId('settings-shortcuts')
    // A bare ? shows and hides the info view; the sheet is on the key the row's own info text names.
    expect(row.querySelector('kbd')!.textContent).toBe(shortcutLabel('overlay.shortcuts'))
    expect(row.querySelector('kbd')!.textContent).not.toBe(shortcutLabel('view.info'))
    expect(row.getAttribute('data-lm-info')).toContain(`Key: ${row.querySelector('kbd')!.textContent}.`)
  })

  it('says in the info view what every control does', () => {
    // The shell's two other buttons are this file's own, there to be pressed outside the menu.
    const own = ['[data-testid="elsewhere"]', '[data-testid="close-from-page"]']
    const bridge = { on: true, status: 'connected', commands: COMMANDS } as const
    for (const state of [
      {},
      { initiallyOpen: true },
      { initiallyOpen: true, canClear: false },
      { initiallyOpen: true, desktopApp: DOWNLOAD },
      // The outside agent's rows in each state the bridge can be in.
      { initiallyOpen: true, outsideAgent: { on: true, status: 'looking' } as const },
      { initiallyOpen: true, outsideAgent: { on: true, status: 'looking', desktop: true } as const },
      { initiallyOpen: true, outsideAgent: bridge },
      { initiallyOpen: true, outsideAgent: { ...bridge, agents: ['Claude Code'] } },
      // The agent key's rows in each state the desktop app's key can be in.
      { initiallyOpen: true, agentKey: { status: null } },
      { initiallyOpen: true, agentKey: { status: NO_KEY } },
      { initiallyOpen: true, agentKey: { status: { ...NO_KEY, passed: ['login', 'gateway', 'admin'] as const } } },
      { initiallyOpen: true, agentKey: { status: { ...NO_KEY, automatic: false } } },
      { initiallyOpen: true, agentKey: { status: SHELL_KEY, busy: true } },
      { initiallyOpen: true, agentKey: { status: { ...GIVEN_KEY, automatic: false } } },
      { initiallyOpen: true, agentKey: { status: NO_KEY, note: 'No API key on the clipboard.' } },
      {
        initiallyOpen: true,
        agentKey: {
          status: {
            ...SHELL_KEY,
            model: 'claude-named',
            modelFrom: 'environment' as const,
            models: [...NO_KEY.models, { id: 'claude-named', name: 'claude-named' }],
          },
        },
      },
      // The watched folder's rows in each state the desktop app's folder can be in.
      { initiallyOpen: true, watchedFolder: { status: null } },
      { initiallyOpen: true, watchedFolder: { status: NOT_WATCHING } },
      { initiallyOpen: true, watchedFolder: { status: RECORDINGS, busy: true } },
      { initiallyOpen: true, watchedFolder: { status: { ...RECORDINGS, files: [], more: 0 } } },
      { initiallyOpen: true, watchedFolder: { status: { ...RECORDINGS, more: 12 } } },
      { initiallyOpen: true, watchedFolder: { status: { ...RECORDINGS, files: [], error: SHUT_OUT } } },
      { initiallyOpen: true, watchedFolder: { status: NOT_WATCHING, note: 'The app did not answer. Try again.' } },
      // The update's rows in each place the desktop app's update can stand.
      { initiallyOpen: true, appUpdate: { status: null } },
      { initiallyOpen: true, appUpdate: { status: NOT_LOOKED } },
      { initiallyOpen: true, appUpdate: { status: { ...NOT_LOOKED, automatic: false, error: UNREACHED } } },
      { initiallyOpen: true, appUpdate: { status: LOOKING, busy: true } },
      { initiallyOpen: true, appUpdate: { status: NEWEST } },
      { initiallyOpen: true, appUpdate: { status: TO_GET } },
      { initiallyOpen: true, appUpdate: { status: { ...TO_GET, canInstall: true, error: 'The download broke off.' } } },
      { initiallyOpen: true, appUpdate: { status: { ...TO_GET, update: { ...NEWER_BUILD, needed: true } } } },
      { initiallyOpen: true, appUpdate: { status: ON_ITS_WAY } },
      { initiallyOpen: true, appUpdate: { status: READY } },
      { initiallyOpen: true, appUpdate: { status: NEWEST, note: 'The app did not answer. Try again.' } },
      // What the Mac allows the app, each way it can stand, and under a watched folder the Mac keeps the app out of.
      { initiallyOpen: true, appPrivacy: { status: null } },
      { initiallyOpen: true, appPrivacy: { status: ALL_ALLOWED } },
      { initiallyOpen: true, appPrivacy: { status: NOT_ASKED } },
      { initiallyOpen: true, appPrivacy: { status: NO_MICROPHONE, busy: true } },
      { initiallyOpen: true, appPrivacy: { status: MANAGED } },
      { initiallyOpen: true, appPrivacy: { status: NO_FOLDERS } },
      { initiallyOpen: true, appPrivacy: { status: { ...NOTHING_ALLOWED, error: NOT_OPENED } } },
      { initiallyOpen: true, appPrivacy: { status: NO_FOLDERS, note: 'The app did not answer. Try again.' } },
      {
        initiallyOpen: true,
        appPrivacy: { status: NO_FOLDERS },
        watchedFolder: { status: { ...RECORDINGS, files: [], error: SHUT_OUT } },
      },
      // The row for the account's name in each state the name can be in.
      { initiallyOpen: true, accountName: { name: null } },
      { initiallyOpen: true, accountName: { name: 'Sam' } },
      { initiallyOpen: true, accountName: { name: 'Sam', busy: true } },
      { initiallyOpen: true, accountName: { name: 'Sam', note: 'A name has no @ in it.' } },
      // The invitations' rows in each state the list can be in.
      { initiallyOpen: true, invitations: { rows: null } },
      { initiallyOpen: true, invitations: { rows: [] } },
      { initiallyOpen: true, invitations: { rows: INVITED } },
      { initiallyOpen: true, invitations: { rows: INVITED, busy: true } },
      { initiallyOpen: true, invitations: { rows: [], note: 'That does not look like an email address.' } },
      { initiallyOpen: true, accountName: { name: 'Sam' }, invitations: { rows: INVITED } },
    ]) {
      setup(state)
      expect(screen.queryByTestId('settings-panel') !== null, JSON.stringify(state)).toBe(state.initiallyOpen === true)
      const missing = undescribedControls(screen.getByTestId('shell')).filter((name) => !own.includes(name))
      expect(missing, JSON.stringify(state)).toEqual([])
      // The line under the switch is no control, and says at more length what it reports.
      if (state.initiallyOpen) {
        expect(screen.getByTestId('outside-agent-status').getAttribute('data-lm-info'), JSON.stringify(state)).toBeTruthy()
      }
      if ('agentKey' in state) {
        expect(screen.getByTestId('agent-key-status').getAttribute('data-lm-info'), JSON.stringify(state)).toBeTruthy()
      }
      if ('watchedFolder' in state) {
        expect(screen.getByTestId('watched-folder-status').getAttribute('data-lm-info'), JSON.stringify(state)).toBeTruthy()
      }
      if ('appUpdate' in state) {
        // The lines are no controls, and each says at more length what it reports.
        for (const id of ['app-update-copy', 'app-update-status', 'app-update-error']) {
          for (const line of screen.queryAllByTestId(id)) {
            expect(line.getAttribute('data-lm-info'), `${id} ${JSON.stringify(state)}`).toBeTruthy()
            expect(line.getAttribute('data-lm-info')!.length, `${id} ${JSON.stringify(state)}`).toBeLessThanOrEqual(300)
          }
        }
        for (const id of ['app-update-deed', 'app-update-automatic']) {
          const info = screen.getByTestId(id).getAttribute('data-lm-info') ?? ''
          expect(info.length, `${id} ${JSON.stringify(state)}`).toBeGreaterThan(0)
          expect(info.length, `${id} ${JSON.stringify(state)}`).toBeLessThanOrEqual(300)
        }
      }
      if ('appPrivacy' in state) {
        // Every line and every press says at more length what it is, in what fits the info view's box.
        const ids = ['app-privacy-microphone', 'app-privacy-files', 'app-privacy-error', 'app-privacy-microphone-deed', 'app-privacy-files-deed', 'app-privacy-reopen', 'watched-folder-allow', 'watched-folder-reopen']
        for (const id of ids) {
          for (const row of screen.queryAllByTestId(id)) {
            const info = row.getAttribute('data-lm-info') ?? ''
            expect(info.length, `${id} ${JSON.stringify(state)}`).toBeGreaterThan(0)
            expect(info.length, `${id} ${JSON.stringify(state)}`).toBeLessThanOrEqual(300)
          }
        }
      }
      if ('accountName' in state) {
        expect(screen.getByTestId('account-name').getAttribute('data-lm-info'), JSON.stringify(state)).toBeTruthy()
      }
      if ('invitations' in state) {
        expect(screen.getByTestId('invitation-email').getAttribute('data-lm-info'), JSON.stringify(state)).toBeTruthy()
        expect(screen.getByTestId('invitation-cost').getAttribute('data-lm-info'), JSON.stringify(state)).toBeTruthy()
        for (const row of screen.queryAllByTestId('invitation')) {
          expect(row.getAttribute('data-lm-info'), JSON.stringify(state)).toBeTruthy()
        }
      }
      cleanup()
    }
  })
})

describe('SettingsMenu, the piece\'s time', () => {
  /** A piece and what its Time rows call: read by time until a test says otherwise. */
  function piece(over: Partial<PieceTimeControls> = {}): PieceTimeControls {
    return {
      by: 'time',
      onByChange: vi.fn(),
      bpm: 120,
      onTempoChange: vi.fn(),
      signature: { beats: 4, unit: 4 },
      onSignatureChange: vi.fn(),
      grid: { step: '1/4', triplet: false, snap: true },
      onGridChange: vi.fn(),
      click: false,
      onClickChange: vi.fn(),
      onTap: vi.fn(),
      ...over,
    }
  }

  it('has no Time section where the page has no piece to set it on', () => {
    const { toggle } = setup()
    fireEvent.click(toggle)
    expect(screen.queryByTestId('settings-section-time')).toBeNull()
    expect(screen.queryByTestId('settings-pane-time')).toBeNull()
  })

  it('lists Time second in the sidebar, and shows its rows when it is picked', () => {
    const time = piece()
    const { toggle } = setup({ time })
    fireEvent.click(toggle)
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Look', 'Time', 'Agent', 'Account', 'General'])
    // The window still opens on Look: the Time rows are there and not shown.
    expect(screen.getByRole('tabpanel').getAttribute('data-testid')).toBe('settings-pane-look')
    expect(screen.getByTestId('settings-pane-time').hidden).toBe(true)

    const tab = screen.getByTestId('settings-section-time')
    expect(tab.getAttribute('data-lm-info')).toContain('How this piece is read')
    fireEvent.click(tab)
    expect(tab.getAttribute('aria-selected')).toBe('true')
    expect(tab.getAttribute('data-lm-info')).toContain('It is the section that shows.')
    const pane = screen.getByRole('tabpanel')
    expect(pane.getAttribute('data-testid')).toBe('settings-pane-time')
    expect(within(pane).getByRole('radiogroup', { name: 'How the piece is read' })).toBeTruthy()
    expect(within(pane).getByTestId('time-base-time').getAttribute('aria-checked')).toBe('true')
    expect(within(pane).getByTestId('time-note').textContent).toContain('The tempo underneath is 120 bpm')
    expect(within(pane).queryByTestId('settings-tempo')).toBeNull()

    fireEvent.click(within(pane).getByTestId('time-base-bpm'))
    expect(time.onByChange).toHaveBeenCalledWith('bpm')
    // The window stays open while the piece is set.
    expect(screen.queryByTestId('settings-panel')).not.toBeNull()
    expect(undescribedControls(screen.getByTestId('settings-panel'))).toEqual([])
  })

  it('has the tempo, the signature and the grid on rows of the section once the piece is read by BPM', () => {
    const time = piece({ by: 'bpm', bpm: 96, signature: { beats: 3, unit: 4 }, grid: { step: '1/8', triplet: false, snap: true } })
    const { toggle } = setup({ time })
    fireEvent.click(toggle)
    fireEvent.click(screen.getByTestId('settings-section-time'))
    const pane = screen.getByRole('tabpanel')
    expect(within(pane).getByTestId('time-base-bpm').getAttribute('aria-checked')).toBe('true')
    expect(within(pane).getByTestId<HTMLInputElement>('settings-tempo').value).toBe('96')
    expect(within(pane).getByTestId<HTMLSelectElement>('settings-signature').value).toBe('3/4')
    expect(within(pane).getByTestId<HTMLSelectElement>('settings-grid').value).toBe('1/8')

    fireEvent.change(within(pane).getByTestId('settings-signature'), { target: { value: '6/8' } })
    expect(time.onSignatureChange).toHaveBeenCalledWith({ beats: 6, unit: 8 })
    fireEvent.click(within(pane).getByTestId('settings-grid-snap'))
    expect(time.onGridChange).toHaveBeenCalledWith({ step: '1/8', triplet: false, snap: false })
    expect(undescribedControls(screen.getByTestId('settings-panel'))).toEqual([])
  })

  it('walks the rows of the section with Tab, from its row in the sidebar', () => {
    const { toggle } = setup({ time: piece({ by: 'bpm' }) })
    fireEvent.click(toggle)
    const tab = screen.getByTestId('settings-section-time')
    fireEvent.click(tab)
    tab.focus()
    fireEvent.keyDown(tab, { key: 'Tab' })
    expect(document.activeElement).toBe(screen.getByTestId('time-base-time'))
  })
})

describe('SettingsMenu, the Mac app', () => {
  const row = () => screen.queryByTestId('settings-mac-app') as HTMLAnchorElement | null

  it('has no row for it where the site has no app to download', () => {
    for (const desktopApp of [undefined, null]) {
      const { toggle } = setup({ desktopApp })
      fireEvent.click(toggle)
      expect(row(), String(desktopApp)).toBeNull()
      cleanup()
    }
  })

  it('goes to the download page in a new tab, so what is playing carries on', () => {
    const { toggle } = setup({ desktopApp: DOWNLOAD })
    fireEvent.click(toggle)
    const link = row()!
    expect(link.tagName).toBe('A')
    expect(link.textContent).toBe('Download the Mac app')
    expect(link.getAttribute('href')).toBe('/download')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toBe('noopener')
    // A row like the others, under Keyboard shortcuts and over the outside agent's.
    expect(link.className).toContain('al-tab w-full')
    expect(screen.getByTestId('settings-shortcuts').nextElementSibling).toBe(link)
    expect(link.compareDocumentPosition(screen.getByTestId('clear-field')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('leaves the press to the browser and shuts the panel behind it', () => {
    const { toggle } = setup({ desktopApp: DOWNLOAD })
    fireEvent.click(toggle)
    const link = row()!
    // The tests' DOM opens no tab; what counts is that nothing here stopped the browser from opening one.
    expect(fireEvent.click(link)).toBe(true)
    expect(screen.queryByTestId('settings-panel')).toBeNull()
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
  })

  it('is a row Tab and the arrows stop on', () => {
    const { toggle } = setup({ desktopApp: DOWNLOAD })
    fireEvent.click(toggle)
    fireEvent.click(screen.getByTestId('settings-section-general'))
    screen.getByTestId('settings-shortcuts').focus()
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Tab' })
    expect(document.activeElement).toBe(row())
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(screen.getByTestId('clear-field'))
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(row())
  })

  it('says in the info view where it goes and what the Mac app adds, in what the box holds', () => {
    const { toggle } = setup({ desktopApp: DOWNLOAD })
    fireEvent.click(toggle)
    expect(row()!.getAttribute('data-lm-info-title')).toBe('Download the Mac app')
    expect(row()!.getAttribute('data-lm-info')).toBe(MAC_APP_INFO)
    expect(MAC_APP_INFO).toContain('in a new tab')
    expect(MAC_APP_INFO).toContain('What is playing here carries on.')
    expect(MAC_APP_INFO.length).toBeLessThanOrEqual(300)
    expect(undescribedControls(screen.getByTestId('settings-panel'))).toEqual([])
  })

  it('is offered in a browser tab only: the desktop app is that app already', () => {
    expect(macAppDownload(DOWNLOAD, false)).toEqual(DOWNLOAD)
    expect(macAppDownload(DOWNLOAD, true)).toBeNull()
    // No app to download on this site, and the static build, which has no site behind it.
    expect(macAppDownload(null, false)).toBeNull()
    expect(macAppDownload(undefined, false)).toBeNull()
  })
})

describe('SettingsMenu, the watched folder', () => {
  it('has no rows for it in a browser, which watches nothing', () => {
    setup({ initiallyOpen: true })
    expect(screen.queryByTestId('watched-folder-status')).toBeNull()
    expect(screen.queryByTestId('watched-folder-choose')).toBeNull()
    expect(screen.queryByTestId('watched-folder-stop')).toBeNull()
  })

  it('says that nothing is watched, and offers to choose a folder and nothing else', () => {
    const { watched } = setup({ initiallyOpen: true, watchedFolder: { status: NOT_WATCHING } })
    const line = screen.getByTestId('watched-folder-status')
    expect(line.textContent).toBe('No folder is watched.')
    expect(line.getAttribute('data-watching')).toBe('false')
    expect(screen.queryByTestId('watched-folder-stop')).toBeNull()

    const choose = screen.getByTestId('watched-folder-choose')
    expect(choose.textContent).toBe('Choose folder…')
    fireEvent.click(choose)
    expect(watched.choose).toHaveBeenCalledTimes(1)
    // The panel stays, so what was picked is read where it was asked for.
    expect(screen.queryByTestId('settings-panel')).not.toBeNull()
  })

  it('waits for the app before it offers anything', () => {
    setup({ initiallyOpen: true, watchedFolder: { status: null } })
    expect(screen.getByTestId('watched-folder-status').textContent).toBe('Asking the app…')
    expect((screen.getByTestId('watched-folder-choose') as HTMLButtonElement).disabled).toBe(true)
  })

  it('names the folder watched and how much it holds, with its place on the line', () => {
    const { watched } = setup({ initiallyOpen: true, watchedFolder: { status: RECORDINGS } })
    const line = screen.getByTestId('watched-folder-status')
    expect(line.textContent).toBe('Watching Recordings · 2 audio files')
    expect(line.getAttribute('data-watching')).toBe('true')
    expect(line.getAttribute('title')).toBe('/Users/someone/Recordings')
    expect(line.className).not.toContain('text-al-danger')
    expect(screen.getByTestId('watched-folder-choose').textContent).toBe('Choose another folder…')

    fireEvent.click(screen.getByTestId('watched-folder-stop'))
    expect(watched.forget).toHaveBeenCalledTimes(1)
    expect(watched.choose).not.toHaveBeenCalled()
    expect(screen.queryByTestId('settings-panel')).not.toBeNull()
  })

  it('says why a folder cannot be read, in the words the app gives, and keeps both ways out', () => {
    setup({ initiallyOpen: true, watchedFolder: { status: { ...RECORDINGS, files: [], error: SHUT_OUT } } })
    const line = screen.getByTestId('watched-folder-status')
    expect(line.textContent).toBe(SHUT_OUT)
    expect(line.className).toContain('text-al-danger')
    expect(line.getAttribute('data-lm-info')).toContain('The app keeps trying')
    expect((screen.getByTestId('watched-folder-choose') as HTMLButtonElement).disabled).toBe(false)
    expect((screen.getByTestId('watched-folder-stop') as HTMLButtonElement).disabled).toBe(false)
  })

  it('takes no second press while the folder panel is up', () => {
    const { watched } = setup({ initiallyOpen: true, watchedFolder: { status: RECORDINGS, busy: true } })
    for (const id of ['watched-folder-choose', 'watched-folder-stop']) {
      expect((screen.getByTestId(id) as HTMLButtonElement).disabled, id).toBe(true)
      fireEvent.click(screen.getByTestId(id))
    }
    expect(watched.choose).not.toHaveBeenCalled()
    expect(watched.forget).not.toHaveBeenCalled()
  })

  it('says when the app did not answer, in place of the line', () => {
    setup({ initiallyOpen: true, watchedFolder: { status: RECORDINGS, note: 'The app did not answer. Try again.' } })
    const line = screen.getByTestId('watched-folder-status')
    expect(line.textContent).toBe('The app did not answer. Try again.')
    expect(line.className).toContain('text-al-danger')
  })
})

describe('SettingsMenu, what the Mac allows the app', () => {
  const line = (permission: 'microphone' | 'files') => screen.queryByTestId(`app-privacy-${permission}`)
  const deed = (permission: 'microphone' | 'files') => screen.queryByTestId(`app-privacy-${permission}-deed`) as HTMLButtonElement | null
  const reopen = () => screen.queryByTestId('app-privacy-reopen') as HTMLButtonElement | null
  const trouble = () => screen.queryByTestId('app-privacy-error')
  /** The window open on General, where the rows are. */
  function open(appPrivacy?: Partial<Pick<AppPrivacy, 'status' | 'busy' | 'note'>>, more: Parameters<typeof setup>[0] = {}) {
    const made = setup({ initiallyOpen: true, appPrivacy, ...more })
    fireEvent.click(screen.getByTestId('settings-section-general'))
    return made
  }

  it('has no rows for it in a browser, nor in the app anywhere but on a Mac', () => {
    open()
    for (const id of ['app-privacy-microphone', 'app-privacy-files', 'app-privacy-microphone-deed', 'app-privacy-files-deed', 'app-privacy-reopen', 'app-privacy-error']) {
      expect(screen.queryByTestId(id), id).toBeNull()
    }
    expect(screen.getByTestId('settings-pane-general').textContent).not.toContain('Permissions')
    expect(screen.getByTestId('settings-section-general').getAttribute('data-lm-info')).not.toContain('what the Mac allows')
  })

  it('is one group at the foot of General, under its heading, after the update’s rows', () => {
    open({ status: NO_MICROPHONE }, { appUpdate: { status: NEWEST } })
    const pane = screen.getByTestId('settings-pane-general')
    const heading = screen.getByTestId('app-update-automatic').nextElementSibling!
    expect(heading.textContent).toBe('Permissions')
    expect(heading.className).toContain('al-heading')
    expect(heading.getAttribute('data-lm-info')).toContain('What this Mac lets the app use')
    expect([...pane.children].slice(-4)).toEqual([heading, line('microphone'), deed('microphone'), reopen()])
    expect(deed('microphone')!.className).toContain('al-tab w-full')
    // General says that it holds them, after what it said before.
    const info = screen.getByTestId('settings-section-general').getAttribute('data-lm-info')!
    expect(info).toContain('which copy of the app this is')
    expect(info).toContain('On a Mac, also what the Mac allows the app.')
  })

  it('says only the heading until the app has answered', () => {
    open({ status: null })
    expect(screen.getByTestId('settings-pane-general').textContent).toContain('Permissions')
    for (const permission of ['microphone', 'files'] as const) {
      expect(line(permission)).toBeNull()
      expect(deed(permission)).toBeNull()
    }
    expect(reopen()).toBeNull()
  })

  it('says a microphone that is allowed, with nothing to press, and no row for folders the app has not looked into', () => {
    open({ status: ALL_ALLOWED })
    expect(line('microphone')!.textContent).toBe('Microphone: allowed.')
    expect(line('microphone')!.getAttribute('data-state')).toBe('allowed')
    expect(line('microphone')!.className).toContain('text-al-muted')
    expect(deed('microphone')).toBeNull()
    expect(line('files')).toBeNull()
    expect(deed('files')).toBeNull()
    expect(reopen()).toBeNull()
    expect(trouble()).toBeNull()
  })

  it('has the Mac ask for a microphone it has not asked for yet', () => {
    const { privacy } = open({ status: NOT_ASKED })
    expect(line('microphone')!.textContent).toBe('Microphone: the Mac has not asked yet.')
    expect(line('microphone')!.className).toContain('text-al-muted')
    expect(deed('microphone')!.textContent).toBe('Ask for the microphone')
    expect(deed('microphone')!.getAttribute('data-deed')).toBe('ask')
    expect(deed('microphone')!.getAttribute('data-lm-info')).toContain('in its own dialog')
    fireEvent.click(deed('microphone')!)
    expect(privacy.ask.mock.calls).toEqual([['microphone']])
    // Nothing is refused, so there is nothing to reopen for.
    expect(reopen()).toBeNull()
  })

  it('opens System Settings for a microphone that was refused, and offers to reopen', () => {
    const { privacy } = open({ status: NO_MICROPHONE })
    expect(line('microphone')!.textContent).toBe('Microphone: not allowed.')
    expect(line('microphone')!.className).toContain('text-al-danger')
    expect(deed('microphone')!.textContent).toBe('Allow the microphone…')
    expect(deed('microphone')!.getAttribute('data-deed')).toBe('settings')
    fireEvent.click(deed('microphone')!)
    expect(privacy.ask.mock.calls).toEqual([['microphone']])
    expect(reopen()!.textContent).toBe('Reopen the app')
    fireEvent.click(reopen()!)
    expect(privacy.reopen).toHaveBeenCalledTimes(1)
    // The window stays as it was: the app is what ends.
    expect(screen.queryByTestId('settings-panel')).not.toBeNull()
  })

  it('says who keeps a microphone off when it is whoever manages the Mac, with nothing to press for it', () => {
    open({ status: MANAGED })
    expect(line('microphone')!.textContent).toBe('Microphone: kept off by whoever manages this Mac.')
    expect(line('microphone')!.className).toContain('text-al-danger')
    expect(line('microphone')!.getAttribute('data-lm-info')).toContain('only they can switch it on')
    // No switch of the person's changes it, so no press promises one.
    expect(deed('microphone')).toBeNull()
    expect(reopen()).toBeNull()
  })

  it('has a row for Full Disk Access once the Mac keeps the app out of a folder, and opens System Settings for it', () => {
    const { privacy } = open({ status: NO_FOLDERS })
    expect(line('files')!.textContent).toBe('Full Disk Access: not allowed.')
    expect(line('files')!.className).toContain('text-al-danger')
    expect(deed('files')!.textContent).toBe('Allow Full Disk Access…')
    expect(deed('files')!.getAttribute('data-lm-info')).toContain('Then reopen the app')
    fireEvent.click(deed('files')!)
    expect(privacy.ask.mock.calls).toEqual([['files']])
    expect(reopen()).not.toBeNull()
    // The rows in the order they are read: each line with its press under it, then reopening.
    const pane = screen.getByTestId('settings-pane-general')
    expect([...pane.children].slice(-5)).toEqual([line('microphone'), line('files'), deed('files'), reopen()].flatMap((row, at) => (at === 0 ? [row!.previousElementSibling, row] : [row])))
  })

  it('says it once Full Disk Access is allowed', () => {
    open({ status: { ...ALL_ALLOWED, files: 'allowed' } })
    expect(line('files')!.textContent).toBe('Full Disk Access: allowed.')
    expect(deed('files')).toBeNull()
    expect(reopen()).toBeNull()
  })

  it('says why a press did nothing, in the words the app gives, and when the app did not answer', () => {
    open({ status: { ...NOTHING_ALLOWED, error: NOT_OPENED } })
    expect(trouble()!.textContent).toBe(NOT_OPENED)
    expect(trouble()!.className).toContain('text-al-danger')
    expect(trouble()!.getAttribute('data-lm-info')).toBe('Why the last press here did not do what it says. Nothing was changed.')
    cleanup()
    open({ status: NO_FOLDERS, note: 'The app did not answer. Try again.' })
    expect(trouble()!.textContent).toBe('The app did not answer. Try again.')
    expect(trouble()!.getAttribute('data-lm-info')).toBe('The app did not answer the last press, so nothing was changed.')
  })

  it('takes no second press while one is with the app: the Mac’s own dialog may be up', () => {
    const { privacy } = open({ status: NOTHING_ALLOWED, busy: true })
    for (const press of [deed('microphone')!, deed('files')!, reopen()!]) {
      expect(press.disabled).toBe(true)
      fireEvent.click(press)
    }
    expect(privacy.ask).not.toHaveBeenCalled()
    expect(privacy.reopen).not.toHaveBeenCalled()
  })

  describe('under a watched folder the Mac keeps the app out of', () => {
    const allow = () => screen.queryByTestId('watched-folder-allow') as HTMLButtonElement | null
    const again = () => screen.queryByTestId('watched-folder-reopen') as HTMLButtonElement | null
    const KEPT_OUT = { status: { ...RECORDINGS, files: [], error: SHUT_OUT } }

    it('has the press that opens System Settings and the one that reopens, under the folder’s own', () => {
      const { privacy } = setup({ initiallyOpen: true, appPrivacy: { status: NO_FOLDERS }, watchedFolder: KEPT_OUT })
      const pane = screen.getByTestId('settings-pane-files')
      expect([...pane.children].slice(-3)).toEqual([screen.getByTestId('watched-folder-stop'), allow(), again()])
      expect(allow()!.textContent).toBe('Allow Full Disk Access…')
      expect(again()!.textContent).toBe('Reopen the app')
      expect(allow()!.className).toContain('al-tab w-full')
      fireEvent.click(allow()!)
      expect(privacy.ask.mock.calls).toEqual([['files']])
      fireEvent.click(again()!)
      expect(privacy.reopen).toHaveBeenCalledTimes(1)
      // The line above still says what the app said.
      expect(screen.getByTestId('watched-folder-status').textContent).toBe(SHUT_OUT)
    })

    it('has them before the app has looked into what the Mac allows: the folder’s line is cause enough', () => {
      setup({ initiallyOpen: true, appPrivacy: { status: ALL_ALLOWED }, watchedFolder: KEPT_OUT })
      expect(allow()).not.toBeNull()
      expect(again()).not.toBeNull()
    })

    it('has neither for a folder that reads, nor for one that cannot be read for another reason', () => {
      setup({ initiallyOpen: true, appPrivacy: { status: NO_FOLDERS }, watchedFolder: { status: RECORDINGS } })
      expect([allow(), again()]).toEqual([null, null])
      cleanup()
      // Kept out once, and on a drive that was unplugged since: the Mac's switch would not bring the folder back.
      const gone = 'The folder is not there now. It is looked for again by itself.'
      setup({ initiallyOpen: true, appPrivacy: { status: NO_FOLDERS }, watchedFolder: { status: { ...RECORDINGS, files: [], error: gone } } })
      expect(screen.getByTestId('watched-folder-status').textContent).toBe(gone)
      expect([allow(), again()]).toEqual([null, null])
    })

    it('has neither once the Mac is known to let the app in, nor outside the Mac app', () => {
      setup({ initiallyOpen: true, appPrivacy: { status: { ...ALL_ALLOWED, files: 'allowed' } }, watchedFolder: KEPT_OUT })
      expect([allow(), again()]).toEqual([null, null])
      cleanup()
      setup({ initiallyOpen: true, watchedFolder: KEPT_OUT })
      expect([allow(), again()]).toEqual([null, null])
    })

    it('takes no press while one is with the app', () => {
      const { privacy } = setup({ initiallyOpen: true, appPrivacy: { status: NO_FOLDERS, busy: true }, watchedFolder: KEPT_OUT })
      for (const press of [allow()!, again()!]) {
        expect(press.disabled).toBe(true)
        fireEvent.click(press)
      }
      expect(privacy.ask).not.toHaveBeenCalled()
      expect(privacy.reopen).not.toHaveBeenCalled()
    })
  })
})

describe('SettingsMenu, the app’s update', () => {
  const copy = () => screen.queryByTestId('app-update-copy')
  const line = () => screen.queryByTestId('app-update-status')
  const trouble = () => screen.queryByTestId('app-update-error')
  const deed = () => screen.getByTestId('app-update-deed') as HTMLButtonElement
  const automatic = () => screen.getByTestId('app-update-automatic') as HTMLButtonElement
  /** The window open on General, where the update's rows are. */
  function open(appUpdate?: Partial<Pick<AppUpdate, 'status' | 'busy' | 'note'>>) {
    const made = setup({ initiallyOpen: true, appUpdate })
    fireEvent.click(screen.getByTestId('settings-section-general'))
    return made
  }

  it('has no rows for it in a browser, nor in an app with no updater', () => {
    open()
    for (const id of ['app-update-copy', 'app-update-status', 'app-update-error', 'app-update-deed', 'app-update-automatic']) {
      expect(screen.queryByTestId(id), id).toBeNull()
    }
    // General says what it holds there as it always did.
    expect(screen.getByTestId('settings-section-general').getAttribute('data-lm-info')).toContain('where the Mac app is downloaded')
  })

  it('is one group at the foot of General, under a heading, in the rows the others are made of', () => {
    open({ status: NEWEST })
    const pane = screen.getByTestId('settings-pane-general')
    const rows = [copy()!, line()!, deed(), automatic()]
    for (const row of rows) expect(pane.contains(row)).toBe(true)
    // Under Clear field, in the order they are read: the copy, how it stands, the press, the switch.
    const heading = screen.getByTestId('clear-field').nextElementSibling!
    expect(heading.textContent).toBe('Updates')
    expect(heading.className).toContain('al-heading')
    expect([...pane.children].slice(-4)).toEqual(rows)
    expect(deed().className).toContain('al-tab w-full')
    expect(automatic().className).toContain('al-tab w-full justify-between')
    expect(screen.getByTestId('settings-section-general').getAttribute('data-lm-info')).toContain('which copy of the app this is')
    expect(undescribedControls(screen.getByTestId('settings-panel'))).toEqual([])
  })

  it('waits for the app before it says which copy this is, and offers nothing to press', () => {
    open({ status: null })
    expect(copy()).toBeNull()
    expect(line()!.textContent).toBe('Asking the app…')
    expect(deed().textContent).toBe('Check for updates')
    expect(deed().disabled).toBe(true)
    expect(automatic().disabled).toBe(true)
    expect(undescribedControls(screen.getByTestId('settings-panel'))).toEqual([])
  })

  it('says which copy this is, and nothing more before the app has looked', () => {
    const { update } = open({ status: NOT_LOOKED })
    expect(copy()!.textContent).toBe('Ambient Town 0.1.0 (975fef5)')
    expect(copy()!.getAttribute('data-lm-info')).toContain('It was built on 12 Oct 2026.')
    expect(line()).toBeNull()
    expect(trouble()).toBeNull()

    expect(deed().textContent).toBe('Check for updates')
    expect(deed().dataset.deed).toBe('check')
    expect(deed().disabled).toBe(false)
    fireEvent.click(deed())
    expect(update.check).toHaveBeenCalledTimes(1)
    expect(update.page).not.toHaveBeenCalled()
    expect(update.restart).not.toHaveBeenCalled()
    // The panel stays, so the answer is read where it was asked for.
    expect(screen.queryByTestId('settings-panel')).not.toBeNull()
    expect(undescribedControls(screen.getByTestId('settings-panel'))).toEqual([])
  })

  it('says it is looking, and takes no press until the site has answered', () => {
    const { update } = open({ status: LOOKING })
    expect(line()!.textContent).toBe('Looking for a newer version.')
    expect(line()!.dataset.state).toBe('checking')
    expect(deed().textContent).toBe('Check for updates')
    expect(deed().disabled).toBe(true)
    expect(deed().getAttribute('data-lm-info')).toContain('nothing to press')
    fireEvent.click(deed())
    expect(update.check).not.toHaveBeenCalled()
    // Whether it looks by itself can still be said meanwhile.
    expect(automatic().disabled).toBe(false)
    expect(undescribedControls(screen.getByTestId('settings-panel'))).toEqual([])
  })

  it('says this is the newest version, and looks again when asked', () => {
    const { update } = open({ status: NEWEST })
    expect(line()!.textContent).toBe('This is the newest version.')
    expect(line()!.className).not.toContain('text-al-danger')
    expect(deed().textContent).toBe('Check for updates')
    fireEvent.click(deed())
    expect(update.check).toHaveBeenCalledTimes(1)
  })

  it('says where a newer version is, by the site’s own name, and Get it opens its page', () => {
    const { update } = open({ status: TO_GET })
    expect(line()!.textContent).toBe('A newer version is on ambient.town.')
    expect(line()!.getAttribute('data-lm-info')).toContain('Ambient Town 0.1.0 (a1b2c3d)')
    expect(deed().textContent).toBe('Get it')
    expect(deed().dataset.deed).toBe('page')
    expect(deed().getAttribute('data-lm-info-title')).toBe('Get it')
    expect(deed().getAttribute('data-lm-info')).toContain('Opens ambient.town/download in your browser')
    fireEvent.click(deed())
    expect(update.page).toHaveBeenCalledTimes(1)
    expect(update.check).not.toHaveBeenCalled()
    expect(update.restart).not.toHaveBeenCalled()
    expect(undescribedControls(screen.getByTestId('settings-panel'))).toEqual([])
    cleanup()

    // Another server says its own name.
    open({ status: { ...TO_GET, update: { ...NEWER_BUILD, page: 'https://studio.example/download' } } })
    expect(line()!.textContent).toBe('A newer version is on studio.example.')
  })

  it('says of a copy the site has left behind that it is too old for the stations there', () => {
    open({ status: { ...TO_GET, update: { ...NEWER_BUILD, needed: true } } })
    expect(line()!.textContent).toBe('A newer version is on ambient.town. This copy is too old to work with stations on the site.')
    expect(deed().textContent).toBe('Get it')
  })

  it('says a newer version is being downloaded, and takes no press until it is here', () => {
    const { update } = open({ status: ON_ITS_WAY })
    expect(line()!.textContent).toBe('A newer version is being downloaded.')
    expect(deed().textContent).toBe('Check for updates')
    expect(deed().disabled).toBe(true)
    expect(deed().getAttribute('data-lm-info')).toContain('this row is Restart now')
    fireEvent.click(deed())
    expect(update.check).not.toHaveBeenCalled()
    expect(undescribedControls(screen.getByTestId('settings-panel'))).toEqual([])
  })

  it('says a newer version is ready, and Restart now says what it costs before it is pressed', () => {
    const { update } = open({ status: READY })
    expect(line()!.textContent).toBe('A newer version is ready. It goes in when you quit.')
    expect(deed().textContent).toBe('Restart now')
    expect(deed().dataset.deed).toBe('restart')
    expect(deed().disabled).toBe(false)
    const info = deed().getAttribute('data-lm-info')!
    expect(info).toContain('What is playing stops, so save the session first.')
    expect(info.length).toBeLessThanOrEqual(300)
    expect(update.restart).not.toHaveBeenCalled()
    fireEvent.click(deed())
    expect(update.restart).toHaveBeenCalledTimes(1)
    expect(update.check).not.toHaveBeenCalled()
    expect(undescribedControls(screen.getByTestId('settings-panel'))).toEqual([])
  })

  it('gives the reason a look or a download did not go through on a line of its own, as the settings show a refusal', () => {
    open({ status: { ...NOT_LOOKED, error: UNREACHED } })
    expect(trouble()!.textContent).toBe(UNREACHED)
    expect(trouble()!.className).toContain('text-al-danger')
    expect(trouble()!.getAttribute('data-lm-info')).toContain('Check for updates asks again.')
    // The look left the update where it stood: before any, there is still nothing more to say of it.
    expect(line()).toBeNull()
    expect(deed().disabled).toBe(false)
    cleanup()

    // A download that broke off: the newer version is still said, and where to get it.
    open({ status: { ...TO_GET, canInstall: true, error: 'The download broke off.' } })
    expect(line()!.textContent).toBe('A newer version is on ambient.town.')
    expect(line()!.className).not.toContain('text-al-danger')
    expect(trouble()!.textContent).toBe('The download broke off.')
    expect(trouble()!.getAttribute('data-lm-info')).toContain('Get it opens the page')
    expect(deed().textContent).toBe('Get it')
  })

  it('says when the app did not answer, ahead of a reason of the update’s own', () => {
    open({ status: { ...NEWEST, error: UNREACHED }, note: 'The app did not answer. Try again.' })
    expect(trouble()!.textContent).toBe('The app did not answer. Try again.')
    expect(trouble()!.getAttribute('data-lm-info')).toContain('nothing was changed')
  })

  it('takes no second press of the same kind while the app is busy with one', () => {
    const { update } = open({ status: READY, busy: true })
    expect(deed().disabled).toBe(true)
    fireEvent.click(deed())
    expect(update.restart).not.toHaveBeenCalled()
  })

  it('switches looking by itself off and on, built as the Link switches are', () => {
    const { update } = open({ status: NEWEST })
    expect(automatic().textContent).toBe('Look for updates by itselfOn')
    expect(automatic().getAttribute('aria-pressed')).toBe('true')
    expect(automatic().getAttribute('data-lm-info-title')).toBe('Look for updates by itself')
    expect(automatic().getAttribute('data-lm-info')).toContain('A press switches this off')
    fireEvent.click(automatic())
    expect(update.setAutomatic).toHaveBeenLastCalledWith(false)
    expect(screen.queryByTestId('settings-panel')).not.toBeNull()
    cleanup()

    const off = open({ status: { ...NEWEST, automatic: false } })
    expect(automatic().textContent).toBe('Look for updates by itselfOff')
    expect(automatic().getAttribute('aria-pressed')).toBe('false')
    expect(automatic().getAttribute('data-lm-info')).toContain('A press switches this on')
    fireEvent.click(automatic())
    expect(off.update.setAutomatic).toHaveBeenLastCalledWith(true)
  })

  it('is rows Tab and the arrows stop on, the press skipped while it takes none', () => {
    open({ status: NEWEST })
    screen.getByTestId('clear-field').focus()
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Tab' })
    expect(document.activeElement).toBe(deed())
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(automatic())
    cleanup()

    open({ status: ON_ITS_WAY })
    screen.getByTestId('clear-field').focus()
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Tab' })
    expect(document.activeElement).toBe(automatic())
  })
})

describe('SettingsMenu, outside agent', () => {
  it('is off in a browser until switched on, and stays open while it is', () => {
    const { toggle, onOutsideAgent } = setup()
    fireEvent.click(toggle)
    fireEvent.click(screen.getByTestId('settings-section-agent'))
    const group = screen.getByRole('radiogroup', { name: 'Outside agent' })
    expect(within(group).getAllByRole('radio')).toHaveLength(2)
    expect(screen.getByTestId('outside-agent-off').getAttribute('aria-checked')).toBe('true')
    expect(screen.getByTestId('outside-agent-status').textContent).toBe('No agent outside the app can reach it.')

    fireEvent.click(screen.getByTestId('outside-agent-on'))
    expect(onOutsideAgent).toHaveBeenLastCalledWith(true)
    expect(screen.getByTestId('outside-agent-on').getAttribute('aria-checked')).toBe('true')
    expect(screen.queryByTestId('settings-panel')).not.toBeNull()
  })

  it('says where the bridge stands', () => {
    const base = { on: true, agents: [], desktop: false } as const
    expect(outsideAgentStatus({ ...base, on: false, status: 'off' })).toBe('No agent outside the app can reach it.')
    // In a browser the person starts the bridge; the desktop app is only a moment from having it.
    expect(outsideAgentStatus({ ...base, status: 'looking' })).toBe('No bridge found. Run npm run bridge.')
    expect(outsideAgentStatus({ ...base, status: 'looking', desktop: true })).toBe('Looking for the bridge…')
    expect(outsideAgentStatus({ ...base, status: 'connected' })).toBe('Bridge ready. No agent yet.')
    expect(outsideAgentStatus({ ...base, status: 'connected', agents: ['Claude Code'] })).toBe('Claude Code connected.')
    expect(outsideAgentStatus({ ...base, status: 'connected', agents: ['Claude Code', 'codex'] })).toBe(
      'Claude Code, codex connected.',
    )
  })

  it('has no line to copy until the bridge has said where it is', () => {
    const { toggle } = setup({ outsideAgent: { on: true, status: 'looking' } })
    fireEvent.click(toggle)
    expect(screen.queryByTestId('outside-agent-copy-claude-code')).toBeNull()
    expect(screen.queryByTestId('outside-agent-copy-codex')).toBeNull()
    expect(screen.queryByTestId('outside-agent-copy-antigravity')).toBeNull()
  })

  it('copies the line that connects Claude Code or Codex, and says so', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    try {
      const { toggle } = setup({ outsideAgent: { on: true, status: 'connected', commands: COMMANDS } })
      fireEvent.click(toggle)
      const claude = screen.getByTestId('outside-agent-copy-claude-code')
      expect(claude.textContent).toBe('Copy line for Claude Code')
      expect(claude.title).toContain(COMMANDS.claudeCode)
      fireEvent.click(claude)
      expect(writeText).toHaveBeenLastCalledWith(COMMANDS.claudeCode)
      expect((await screen.findByText('Copied')).getAttribute('data-testid')).toBe('outside-agent-copy-claude-code')
      // Copying is not leaving: the panel stays for the other line.
      expect(screen.queryByTestId('settings-panel')).not.toBeNull()

      fireEvent.click(screen.getByTestId('outside-agent-copy-codex'))
      expect(writeText).toHaveBeenLastCalledWith(COMMANDS.codex)

      fireEvent.click(screen.getByTestId('outside-agent-copy-antigravity'))
      expect(writeText).toHaveBeenLastCalledWith(COMMANDS.antigravity)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('hides the lines while it is switched off', () => {
    const { toggle } = setup({ outsideAgent: { on: false, status: 'off', commands: COMMANDS } })
    fireEvent.click(toggle)
    expect(screen.queryByTestId('outside-agent-copy-claude-code')).toBeNull()
  })
})

describe('SettingsMenu, agent key', () => {
  it('has no rows for it in a browser, where the key is the server’s', () => {
    const { toggle } = setup()
    fireEvent.click(toggle)
    expect(screen.queryByRole('radiogroup', { name: 'Agent key' })).toBeNull()
    expect(screen.queryByTestId('agent-key-status')).toBeNull()
  })

  it('says where the key in use came from, and only how it ends', () => {
    const { toggle } = setup({ agentKey: { status: SHELL_KEY } })
    fireEvent.click(toggle)
    fireEvent.click(screen.getByTestId('settings-section-agent'))
    const group = screen.getByRole('radiogroup', { name: 'Agent key' })
    expect(within(group).getAllByRole('radio').map((cell) => cell.textContent)).toEqual(['Automatic', 'Off'])
    expect(screen.getByTestId('agent-key-automatic').getAttribute('aria-checked')).toBe('true')
    const line = screen.getByTestId('agent-key-status')
    expect(line.textContent).toBe('Using ANTHROPIC_API_KEY from your shell · …0001')
    expect(line.getAttribute('data-source')).toBe('shell')
    expect(line.getAttribute('data-lm-info')).toContain('claude-test')
    // A key that was found is not one to forget.
    expect(screen.queryByTestId('agent-key-forget')).toBeNull()
  })

  it('stops looking and looks again when asked, and stays open while it does', () => {
    const { toggle, key } = setup({ agentKey: { status: SHELL_KEY } })
    fireEvent.click(toggle)
    fireEvent.click(screen.getByTestId('agent-key-off'))
    expect(key.setAutomatic).toHaveBeenLastCalledWith(false)
    fireEvent.click(screen.getByTestId('agent-key-automatic'))
    expect(key.setAutomatic).toHaveBeenLastCalledWith(true)
    fireEvent.click(screen.getByTestId('agent-key-look'))
    expect(key.lookAgain).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('settings-panel')).not.toBeNull()
  })

  it('takes a key from the clipboard and lets a given one go', () => {
    const { toggle, key } = setup({ agentKey: { status: GIVEN_KEY } })
    fireEvent.click(toggle)
    expect(screen.getByTestId('agent-key-status').textContent).toBe('Using the key you gave · …0002')
    fireEvent.click(screen.getByTestId('agent-key-clipboard'))
    expect(key.useClipboard).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByTestId('agent-key-forget'))
    expect(key.forget).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('settings-panel')).not.toBeNull()
  })

  it('has nothing to look again for while it is off', () => {
    const { toggle } = setup({ agentKey: { status: { ...NO_KEY, automatic: false } } })
    fireEvent.click(toggle)
    expect(screen.getByTestId('agent-key-off').getAttribute('aria-checked')).toBe('true')
    expect(screen.queryByTestId('agent-key-look')).toBeNull()
    expect(screen.getByTestId('agent-key-status').textContent).toBe('Not looking, and no key given.')
    expect((screen.getByTestId('agent-key-clipboard') as HTMLButtonElement).disabled).toBe(false)
  })

  it('waits for the app to have looked before anything can be pressed', () => {
    const { toggle, key } = setup({ agentKey: { status: null } })
    fireEvent.click(toggle)
    expect(screen.getByTestId('agent-key-status').textContent).toBe('Looking for a key…')
    for (const testId of ['agent-key-automatic', 'agent-key-off', 'agent-key-look', 'agent-key-clipboard']) {
      const control = screen.getByTestId(testId) as HTMLButtonElement
      expect(control.disabled, testId).toBe(true)
      fireEvent.click(control)
    }
    expect(key.setAutomatic).not.toHaveBeenCalled()
    expect(key.useClipboard).not.toHaveBeenCalled()
    const models = screen.getByTestId('agent-model-select') as HTMLSelectElement
    expect(models.disabled).toBe(true)
    expect(models.options).toHaveLength(0)
  })

  it('lists the models there are, with the one asked picked, and asks for another', () => {
    const { toggle, key } = setup({ agentKey: { status: SHELL_KEY } })
    fireEvent.click(toggle)
    const models = screen.getByTestId('agent-model-select') as HTMLSelectElement
    expect([...models.options].map((option) => [option.value, option.textContent])).toEqual([
      ['claude-test', 'Test'],
      ['claude-other', 'Other'],
    ])
    expect(models.value).toBe('claude-test')
    expect(models.disabled).toBe(false)
    const info = models.getAttribute('data-lm-info') ?? ''
    expect(info).toContain('Test: the one the tests ask.')
    expect(info).toContain('Other: another, slower.')
    expect(info).not.toContain('AMBIENT_LIVE_AGENT_MODEL')

    fireEvent.change(models, { target: { value: 'claude-other' } })
    expect(key.setModel).toHaveBeenCalledWith('claude-other')
  })

  it('can pick a model with no key yet, and not while the app is busy', () => {
    const none = setup({ agentKey: { status: NO_KEY } })
    fireEvent.click(none.toggle)
    expect((screen.getByTestId('agent-model-select') as HTMLSelectElement).disabled).toBe(false)
    cleanup()

    const busy = setup({ agentKey: { status: SHELL_KEY, busy: true } })
    fireEvent.click(busy.toggle)
    expect((screen.getByTestId('agent-model-select') as HTMLSelectElement).disabled).toBe(true)
  })

  it('offers a model the environment names beside its own, and says a pick comes before it', () => {
    const status = {
      ...SHELL_KEY,
      model: 'claude-named',
      modelFrom: 'environment' as const,
      models: [...NO_KEY.models, { id: 'claude-named', name: 'claude-named' }],
    }
    const { toggle } = setup({ agentKey: { status } })
    fireEvent.click(toggle)
    const models = screen.getByTestId('agent-model-select') as HTMLSelectElement
    expect(models.value).toBe('claude-named')
    expect(models.selectedOptions[0].textContent).toBe('claude-named')
    const info = models.getAttribute('data-lm-info') ?? ''
    expect(info).toContain('AMBIENT_LIVE_AGENT_MODEL names the one in use, claude-named; a model picked here comes before it.')
    // A model the list does not know has nothing said of it.
    expect(info).not.toContain('claude-named:')
  })

  it('says where the key stands in a line, the last press first', () => {
    expect(agentKeyLine({ status: null, note: null })).toBe('Looking for a key…')
    expect(agentKeyLine({ status: NO_KEY, note: null })).toBe('No API key found on this computer.')
    expect(agentKeyLine({ status: { ...NO_KEY, automatic: false }, note: null })).toBe('Not looking, and no key given.')
    expect(agentKeyLine({ status: { ...SHELL_KEY, source: 'environment' }, note: null })).toBe(
      'Using ANTHROPIC_API_KEY, set where the app was started · …0001',
    )
    expect(agentKeyLine({ status: { ...SHELL_KEY, source: 'claude-code' }, note: null })).toBe(
      'Using the key in Claude Code’s settings · …0001',
    )
    expect(agentKeyLine({ status: SHELL_KEY, note: 'That is an admin key. It cannot ask a model anything.' })).toBe(
      'That is an admin key. It cannot ask a model anything.',
    )
  })

  it('says what it left alone when it found no key', () => {
    const { toggle } = setup({ agentKey: { status: { ...NO_KEY, passed: ['login', 'gateway'] } } })
    fireEvent.click(toggle)
    const info = screen.getByTestId('agent-key-status').getAttribute('data-lm-info') ?? ''
    expect(info).toContain('A Claude Code login is not one')
    expect(info).toContain('a gateway')
  })
})

describe('SettingsMenu, the key the app sends to the account', () => {
  it('has no rows for the account while nobody is signed in', () => {
    const { toggle } = setup({ agentKey: { status: { ...SHELL_KEY, account: { kept: true, hint: '…0001' } } }, account: null })
    fireEvent.click(toggle)
    expect(screen.queryByTestId('agent-key-account')).toBeNull()
    expect(screen.queryByTestId('agent-key-send')).toBeNull()
    expect(screen.queryByTestId('agent-key-forget-account')).toBeNull()
  })

  it('says what the account keeps, sends it the key in use and has it forget', () => {
    const { toggle, key } = setup({ agentKey: { status: { ...SHELL_KEY, account: { kept: true, hint: '…0009' } } } })
    fireEvent.click(toggle)
    const line = screen.getByTestId('agent-key-account')
    expect(line.textContent).toBe('Your account keeps a key · …0009')
    expect(line.getAttribute('data-kept')).toBe('true')
    fireEvent.click(screen.getByTestId('agent-key-send'))
    expect(key.sendToAccount).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByTestId('agent-key-forget-account'))
    expect(key.forgetAccountKey).toHaveBeenCalledTimes(1)
    // The app's own key is another matter: nothing here lets it go.
    expect(key.forget).not.toHaveBeenCalled()
    expect(screen.queryByTestId('settings-panel')).not.toBeNull()
    expect(undescribedControls(screen.getByTestId('settings-panel'))).toEqual([])
  })

  it('has nothing to forget where the account keeps none, and nothing to send while the app has no key', () => {
    const { toggle, key } = setup({ agentKey: { status: { ...NO_KEY, account: { kept: false, hint: null } } } })
    fireEvent.click(toggle)
    expect(screen.getByTestId('agent-key-account').textContent).toBe('Your account keeps no key.')
    expect(screen.queryByTestId('agent-key-forget-account')).toBeNull()
    const send = screen.getByTestId('agent-key-send') as HTMLButtonElement
    expect(send.disabled).toBe(true)
    expect(send.getAttribute('data-lm-info')).toContain('The app has no API key to send')
    fireEvent.click(send)
    expect(key.sendToAccount).not.toHaveBeenCalled()
  })

  it('says so while the server has not answered', () => {
    expect(accountKeptLine(null)).toBe('Your account has not said what it keeps.')
    const { toggle } = setup({ agentKey: { status: SHELL_KEY } })
    fireEvent.click(toggle)
    expect(screen.getByTestId('agent-key-account').textContent).toBe('Your account has not said what it keeps.')
    expect((screen.getByTestId('agent-key-send') as HTMLButtonElement).disabled).toBe(false)
  })
})

describe('SettingsMenu, the key the account keeps', () => {
  it('has no rows for it where there is no account to keep one', () => {
    const { toggle } = setup()
    fireEvent.click(toggle)
    expect(screen.queryByTestId('account-key-status')).toBeNull()
    expect(screen.queryByTestId('account-key')).toBeNull()
  })

  it('says whose key the agent asks with, and only how the account’s own ends', () => {
    const { toggle } = setup({ accountKey: { status: OWN_KEY } })
    fireEvent.click(toggle)
    const line = screen.getByTestId('account-key-status')
    expect(line.textContent).toBe('Using your key · …0003')
    expect(line.getAttribute('data-source')).toBe('account')
    expect(line.getAttribute('data-lm-info')).toContain('never sent back')
    expect(screen.queryByTestId('account-key-forget')).not.toBeNull()
    expect(undescribedControls(screen.getByTestId('settings-panel'))).toEqual([])
  })

  it('keeps what is pasted, drawn as dots, and empties the field once the server has it', async () => {
    const { toggle, own } = setup({ accountKey: { status: SERVERS_KEY } })
    fireEvent.click(toggle)
    expect(screen.getByTestId('account-key-status').textContent).toBe('Using the server’s key.')
    // The server's own key is not the account's to forget.
    expect(screen.queryByTestId('account-key-forget')).toBeNull()
    const field = screen.getByTestId('account-key') as HTMLInputElement
    const keep = screen.getByTestId('account-key-keep') as HTMLButtonElement
    // Not a password field: a browser would offer to keep the key as the site's password.
    expect(field.type).toBe('text')
    expect(field.className).toContain('[-webkit-text-security:disc]')
    expect(field.getAttribute('autocomplete')).toBe('off')
    expect(keep.disabled).toBe(true)

    fireEvent.change(field, { target: { value: '  sk-ant-api03-made-up-for-the-tests-0003  ' } })
    expect(keep.disabled).toBe(false)
    fireEvent.click(keep)
    expect(own.keep).toHaveBeenCalledExactlyOnceWith('sk-ant-api03-made-up-for-the-tests-0003')
    await vi.waitFor(() => expect(field.value).toBe(''))
    expect(screen.queryByTestId('settings-panel')).not.toBeNull()
  })

  it('leaves what was pasted in the field when the server did not keep it, and says why', async () => {
    const note = 'That is not an Anthropic API key. One starts with sk-ant-.'
    const { toggle, own } = setup({ accountKey: { status: NO_ACCOUNT_KEY, note }, kept: false })
    fireEvent.click(toggle)
    const line = screen.getByTestId('account-key-status')
    expect(line.textContent).toBe(note)
    expect(line.className).toContain('text-al-danger')
    const field = screen.getByTestId('account-key') as HTMLInputElement
    fireEvent.change(field, { target: { value: 'not-a-key' } })
    // Until the server's answer is in and the page has drawn again: only then could the field have been emptied.
    await act(async () => {
      fireEvent.submit(field.closest('form')!)
    })
    expect(own.keep).toHaveBeenCalledTimes(1)
    expect(field.value).toBe('not-a-key')
  })

  it('keeps nothing while the server is being asked', () => {
    const { toggle, own } = setup({ accountKey: { status: OWN_KEY, busy: true } })
    fireEvent.click(toggle)
    const field = screen.getByTestId('account-key') as HTMLInputElement
    fireEvent.change(field, { target: { value: 'sk-ant-api03-made-up-for-the-tests-0003' } })
    fireEvent.submit(field.closest('form')!)
    expect(own.keep).not.toHaveBeenCalled()
    expect((screen.getByTestId('account-key-keep') as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByTestId('account-key-forget') as HTMLButtonElement).disabled).toBe(true)
  })

  it('has the account forget its key', () => {
    const { toggle, own } = setup({ accountKey: { status: OWN_KEY } })
    fireEvent.click(toggle)
    fireEvent.click(screen.getByTestId('account-key-forget'))
    expect(own.forget).toHaveBeenCalledTimes(1)
  })

  it('takes the arrow keys in the field as the field’s own', () => {
    const { toggle } = setup({ accountKey: { status: SERVERS_KEY } })
    fireEvent.click(toggle)
    const field = screen.getByTestId('account-key') as HTMLInputElement
    field.focus()
    fireEvent.keyDown(field, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(field)
  })

  it('says where the key stands in a line, the last press first', () => {
    expect(accountKeyLine({ status: NO_ACCOUNT_KEY, note: null })).toBe('No key yet. Paste one of your own.')
    expect(accountKeyLine({ status: SERVERS_KEY, note: null })).toBe('Using the server’s key.')
    expect(accountKeyLine({ status: OWN_KEY, note: null })).toBe('Using your key · …0003')
    expect(accountKeyLine({ status: { ...SERVERS_KEY, hint: '…0003', unreadable: true }, note: null })).toBe(
      'Your key can no longer be read. Paste it again.',
    )
    expect(accountKeyLine({ status: OWN_KEY, note: 'Too many keys in a row.' })).toBe('Too many keys in a row.')
  })
})

/** Who is signed in to the site, as the page is told: an account that makes no invitations, and the site's owner. */
const SAM: Account = { email: 'sam@example.com', name: 'Sam', id: 'a1b2c3d4e5f60718', invites: false }
const OWNER: Account = { email: 'owner@example.com', name: null, id: '8170f6e5d4c3b2a1', invites: true }

/** The token an invitation's address ends in. This one is made up and opens nothing. */
const TOKEN = 'made-up-for-the-tests-and-opens-nothing-0001'
const ADDRESS = `https://ambient.test/join#${TOKEN}`

/** An invitation as the Rails app writes it out. */
interface InvitationRow {
  id: number
  email_address: string
  state: string
  expires_at: string
  name?: string | null
}

const ROWS: InvitationRow[] = [
  { id: 3, email_address: 'robin@example.com', state: 'waiting', expires_at: '2026-10-12T09:00:00.000Z' },
  { id: 2, email_address: 'kim@example.com', state: 'accepted', expires_at: '2026-10-01T09:00:00.000Z', name: 'Kim' },
  { id: 1, email_address: 'lee@example.com', state: 'expired', expires_at: '2026-09-20T09:00:00.000Z' },
]

/**
 * The account's server as the tests stand in for it. It keeps the account's
 * name and the site's invitations, and answers as the Rails app does, a
 * refusal in the server's own sentence. `closed` is a site that is its
 * owner's alone. `asked` is every request that reached it.
 */
function site({
  account = SAM,
  rows = [],
  closed = false,
}: { account?: Account; rows?: InvitationRow[]; closed?: boolean } = {}) {
  let held = account
  let invitations = rows
  const asked: { method: string; path: string }[] = []
  const answer = (status: number, body?: unknown) =>
    new Response(body === undefined ? null : JSON.stringify(body), { status })
  const send = ((input, init) => {
    const method = init?.method ?? 'GET'
    const path = String(input)
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {}
    asked.push({ method, path })
    if (method === 'PATCH' && path === '/account') {
      // A name is kept with single spaces and none at its ends.
      const name = String(body.name ?? '').replace(/\s+/g, ' ').trim()
      if (name.includes('@')) return Promise.resolve(answer(422, { error: 'A name has no @ in it.' }))
      held = { ...held, name }
      return Promise.resolve(answer(200, { account: held }))
    }
    if (path === '/invitations' || path.startsWith('/invitations/')) {
      if (!held.invites) return Promise.resolve(answer(403, { error: 'Only the site’s owner makes invitations.' }))
      if (closed) {
        const error = 'This site is set to be its owner’s alone, so there are no invitations here.'
        return Promise.resolve(answer(403, { error }))
      }
      if (method === 'GET') return Promise.resolve(answer(200, { invitations }))
      if (method === 'POST') {
        const email = String(body.email_address ?? '').trim().toLowerCase()
        // Whoever accepted an invitation has an account.
        if (invitations.some((row) => row.email_address === email && row.state === 'accepted')) {
          const error = 'That address has an account already, so it gets no invitation.'
          return Promise.resolve(answer(422, { error }))
        }
        const made = { id: 4, email_address: email, state: 'waiting', expires_at: '2026-10-12T10:00:00.000Z' }
        invitations = [made, ...invitations.filter((row) => row.email_address !== email)]
        return Promise.resolve(answer(201, { ...made, address: ADDRESS }))
      }
      if (method === 'DELETE') {
        invitations = invitations.filter((row) => `/invitations/${row.id}` !== path)
        return Promise.resolve(answer(204))
      }
    }
    return Promise.resolve(answer(404, { error: 'Not found.' }))
  }) as typeof fetch
  return { send, asked }
}

/**
 * The panel, open, on a page of the site, and beside it the page's note for an
 * invitation just made: what they show of the account comes from the hooks
 * the page uses, asked of `site`.
 */
function setupAccount({
  account = SAM,
  rows,
  closed,
}: { account?: Account | null; rows?: InvitationRow[]; closed?: boolean } = {}) {
  const served = site({ ...(account ? { account } : {}), rows, closed })
  const onSaved = vi.fn()

  function Shell() {
    const [open, setOpen] = useState(true)
    const [nameServer] = useState(() => railsAccountNameServer(served.send))
    const accountName = useAccountName({ account, server: nameServer, onSaved })
    const [invitationServer] = useState(() => railsInvitationServer(served.send))
    const invitations = useInvitations({ account, server: invitationServer })
    return (
      <main className="workstation-shell" data-lm-theme="graphite" data-testid="shell">
        <div data-testid="notes">
          <InvitationNote invitations={invitations} />
        </div>
        <header>
          <SettingsMenu
            open={open}
            onOpenChange={setOpen}
            scheme="graphite"
            onSchemeChange={() => {}}
            onShortcuts={() => {}}
            outsideAgent={{ ...NO_BRIDGE, setOn: () => {} }}
            accountName={accountName ?? undefined}
            invitations={invitations ?? undefined}
            canClear
            onClear={() => {}}
            account={account?.email ?? null}
            onSignOut={() => {}}
          />
        </header>
      </main>
    )
  }

  render(<Shell />)
  return { ...served, onSaved }
}

describe('SettingsMenu, your name', () => {
  const field = () => screen.getByTestId('account-name') as HTMLInputElement
  const save = () => screen.getByTestId('account-name-save') as HTMLButtonElement

  it('has no row for it while nobody is signed in', () => {
    setupAccount({ account: null })
    expect(screen.queryByTestId('account-name')).toBeNull()
    expect(screen.queryByTestId('account-name-save')).toBeNull()
  })

  it('shows the name the account has, with nothing to save until it is changed', () => {
    setupAccount()
    expect(field().value).toBe('Sam')
    expect(save().disabled).toBe(true)
    fireEvent.change(field(), { target: { value: 'Sam B' } })
    expect(save().disabled).toBe(false)
    // The same name with a space after it is no other name.
    fireEvent.change(field(), { target: { value: 'Sam ' } })
    expect(save().disabled).toBe(true)
    expect(undescribedControls(screen.getByTestId('settings-panel'))).toEqual([])
  })

  it('is an empty field for an account that has given no name yet', () => {
    setupAccount({ account: { ...SAM, name: null } })
    expect(field().value).toBe('')
    expect(save().disabled).toBe(true)
  })

  it('saves a new name, shows it as the server kept it, and tells the page', async () => {
    const { asked, onSaved } = setupAccount()
    fireEvent.change(field(), { target: { value: 'Sam   B' } })
    fireEvent.click(save())
    await vi.waitFor(() => expect(field().value).toBe('Sam B'))
    expect(asked).toEqual([{ method: 'PATCH', path: '/account' }])
    expect(onSaved).toHaveBeenCalledExactlyOnceWith({ ...SAM, name: 'Sam B' })
    // The name the account has now is no name to save.
    expect(save().disabled).toBe(true)
    expect(screen.queryByTestId('account-name-status')).toBeNull()
    expect(screen.queryByTestId('settings-panel')).not.toBeNull()
  })

  it('shows the server’s sentence for a name it refused, and keeps what was typed', async () => {
    const { onSaved } = setupAccount()
    fireEvent.change(field(), { target: { value: 'sam@home' } })
    fireEvent.submit(field().closest('form')!)
    const line = await screen.findByTestId('account-name-status')
    expect(line.textContent).toBe('A name has no @ in it.')
    expect(line.className).toContain('text-al-danger')
    expect(field().value).toBe('sam@home')
    expect(onSaved).not.toHaveBeenCalled()
    expect(undescribedControls(screen.getByTestId('settings-panel'))).toEqual([])
  })
})

describe('SettingsMenu, invitations', () => {
  const field = () => screen.getByTestId('invitation-email') as HTMLInputElement
  const invite = () => screen.getByTestId('invitation-make') as HTMLButtonElement
  /** The rows as they read: the address, where the invitation stands, and whether it can be cancelled. */
  const shown = () =>
    screen.queryAllByTestId('invitation').map((row) => ({
      email: within(row).getByTestId('invitation-for').textContent,
      state: row.getAttribute('data-state'),
      line: within(row).getByTestId('invitation-state').textContent,
      cancel: within(row).queryByTestId('invitation-cancel') !== null,
    }))

  it('has no rows for them for an account that makes none, nor with nobody signed in, and asks the server nothing', () => {
    for (const account of [SAM, null]) {
      const { asked } = setupAccount({ account, rows: ROWS })
      expect(screen.queryByTestId('invitation-email'), String(account?.email)).toBeNull()
      expect(screen.queryByTestId('invitation-cost'), String(account?.email)).toBeNull()
      expect(screen.queryAllByTestId('invitation'), String(account?.email)).toEqual([])
      expect(asked, String(account?.email)).toEqual([])
      cleanup()
    }
  })

  it('says what an account costs the server, where invitations are made', async () => {
    setupAccount({ account: OWNER })
    const cost = screen.getByTestId('invitation-cost')
    expect(cost.textContent).toBe('Each account keeps its pieces and audio on this server, and nothing limits how much.')
    const info = cost.getAttribute('data-lm-info') ?? ''
    expect(info).toContain('can fill the disk')
    expect(info).toContain('API key')
    expect(info.length).toBeLessThanOrEqual(300)
    // Nobody has been invited yet, and the line says so once the server has.
    expect((await screen.findByTestId('invitation-status')).textContent).toBe('No invitation has been made yet.')
  })

  it('lists the invitations with where each stands: Cancel on one that waits, the name on one that made an account', async () => {
    const { asked } = setupAccount({ account: OWNER, rows: ROWS })
    await vi.waitFor(() => expect(shown()).toHaveLength(3))
    expect(asked).toEqual([{ method: 'GET', path: '/invitations' }])
    const [waiting, accepted, expired] = shown()
    expect(waiting).toMatchObject({ email: 'robin@example.com', state: 'waiting', cancel: true })
    expect(waiting.line).toContain('Waiting')
    expect(accepted).toEqual({ email: 'kim@example.com', state: 'accepted', line: 'Accepted · Kim', cancel: false })
    expect(expired).toEqual({ email: 'lee@example.com', state: 'expired', line: 'Expired', cancel: false })
    expect(screen.queryByTestId('invitation-status')).toBeNull()
    expect(undescribedControls(screen.getByTestId('settings-panel'))).toEqual([])
  })

  it('makes an invitation: a waiting row comes first, the field is emptied, and the panel never holds its address', async () => {
    const { asked } = setupAccount({ account: OWNER, rows: ROWS })
    await vi.waitFor(() => expect(shown()).toHaveLength(3))
    expect(invite().disabled).toBe(true)
    fireEvent.change(field(), { target: { value: ' Pat@Example.com ' } })
    expect(invite().disabled).toBe(false)
    fireEvent.click(invite())

    await vi.waitFor(() => expect(shown()).toHaveLength(4))
    expect(shown()[0]).toMatchObject({ email: 'pat@example.com', state: 'waiting', cancel: true })
    expect(field().value).toBe('')
    expect(asked).toContainEqual({ method: 'POST', path: '/invitations' })
    // The address ends in the token that opens the invitation: it is in no row, no title and no info text.
    const panel = screen.getByTestId('settings-panel')
    expect(panel.outerHTML).not.toContain(TOKEN)
    expect(panel.outerHTML).not.toContain('/join')
    expect(screen.queryByTestId('settings-panel')).not.toBeNull()
    expect(undescribedControls(panel)).toEqual([])
  })

  it('cancels an invitation that waits: its row goes, and the others stay', async () => {
    const { asked } = setupAccount({ account: OWNER, rows: ROWS })
    await vi.waitFor(() => expect(shown()).toHaveLength(3))
    fireEvent.click(within(screen.getAllByTestId('invitation')[0]).getByTestId('invitation-cancel'))
    await vi.waitFor(() => expect(shown()).toHaveLength(2))
    expect(shown().map((row) => row.email)).toEqual(['kim@example.com', 'lee@example.com'])
    expect(asked).toContainEqual({ method: 'DELETE', path: '/invitations/3' })
    expect(screen.queryByTestId('settings-panel')).not.toBeNull()
  })

  it('shows the server’s sentence for an address that has an account, makes no row, and keeps what was typed', async () => {
    setupAccount({ account: OWNER, rows: ROWS })
    await vi.waitFor(() => expect(shown()).toHaveLength(3))
    fireEvent.change(field(), { target: { value: 'kim@example.com' } })
    fireEvent.submit(field().closest('form')!)
    const line = await screen.findByTestId('invitation-status')
    expect(line.textContent).toBe('That address has an account already, so it gets no invitation.')
    expect(line.className).toContain('text-al-danger')
    expect(shown().map((row) => row.email)).toEqual(['robin@example.com', 'kim@example.com', 'lee@example.com'])
    expect(field().value).toBe('kim@example.com')
    expect(screen.queryByTestId('invitation-note')).toBeNull()
    expect(undescribedControls(screen.getByTestId('settings-panel'))).toEqual([])
  })

  it('says so, in the server’s sentence, where the site is its owner’s alone', async () => {
    setupAccount({ account: OWNER, rows: ROWS, closed: true })
    const line = await screen.findByTestId('invitation-status')
    expect(line.textContent).toBe('This site is set to be its owner’s alone, so there are no invitations here.')
    expect(shown()).toEqual([])
  })

  it('asks again which invitations there are each time the panel opens', async () => {
    const { asked } = setupAccount({ account: OWNER, rows: ROWS })
    await vi.waitFor(() => expect(shown()).toHaveLength(3))
    fireEvent.click(screen.getByTestId('settings-toggle'))
    expect(screen.queryByTestId('settings-panel')).toBeNull()
    fireEvent.click(screen.getByTestId('settings-toggle'))
    await vi.waitFor(() => expect(asked).toEqual(Array(2).fill({ method: 'GET', path: '/invitations' })))
    // What was listed shows at once, while the server is asked.
    expect(shown()).toHaveLength(3)
  })
})

describe('InvitationNote', () => {
  /** Invites an address from the panel, and waits for the note that says where its invitation is. */
  async function inviting(email: string) {
    fireEvent.change(screen.getByTestId('invitation-email'), { target: { value: email } })
    fireEvent.click(screen.getByTestId('invitation-make'))
    return screen.findByTestId('invitation-note')
  }

  it('is not there until an invitation is made', async () => {
    setupAccount({ account: OWNER, rows: ROWS })
    await vi.waitFor(() => expect(screen.getAllByTestId('invitation')).toHaveLength(3))
    expect(screen.queryByTestId('invitation-note')).toBeNull()
    expect(screen.getByTestId('notes').textContent).toBe('')
  })

  it('shows the address of the invitation just made, once, beside the page’s notes and not in the panel', async () => {
    setupAccount({ account: OWNER, rows: ROWS })
    const note = await inviting('pat@example.com')
    expect(screen.getByTestId('notes').contains(note)).toBe(true)
    expect(note.textContent).toContain('pat@example.com')
    expect(screen.getByTestId('invitation-address').textContent).toBe(ADDRESS)
    expect(screen.getByTestId('settings-panel').outerHTML).not.toContain(TOKEN)
    // Held in memory, and in nothing the browser keeps.
    expect(localStorage.length + sessionStorage.length).toBe(0)
    expect(undescribedControls(screen.getByTestId('notes'))).toEqual([])
  })

  it('copies the address, and says so', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    try {
      setupAccount({ account: OWNER })
      await inviting('pat@example.com')
      const copy = screen.getByTestId('invitation-copy')
      expect(copy.textContent).toBe('Copy')
      fireEvent.click(copy)
      expect(writeText).toHaveBeenCalledExactlyOnceWith(ADDRESS)
      await vi.waitFor(() => expect(copy.textContent).toBe('Copied'))
      // Copying is not putting away: the note stays.
      expect(screen.queryByTestId('invitation-note')).not.toBeNull()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('stays while the panel is shut, and once closed its address is nowhere on the page', async () => {
    setupAccount({ account: OWNER })
    await inviting('pat@example.com')
    fireEvent.click(screen.getByTestId('settings-toggle'))
    expect(screen.queryByTestId('settings-panel')).toBeNull()
    expect(screen.getByTestId('invitation-address').textContent).toBe(ADDRESS)

    fireEvent.click(screen.getByTestId('invitation-dismiss'))
    expect(screen.queryByTestId('invitation-note')).toBeNull()
    fireEvent.click(screen.getByTestId('settings-toggle'))
    await vi.waitFor(() => expect(screen.getAllByTestId('invitation')).toHaveLength(1))
    // The invitation still waits; what opens it is not given again.
    expect(document.body.outerHTML).not.toContain(TOKEN)
  })

  it('goes when its invitation is cancelled, since the address opens nothing then', async () => {
    setupAccount({ account: OWNER })
    await inviting('pat@example.com')
    fireEvent.click(within(screen.getByTestId('invitation')).getByTestId('invitation-cancel'))
    await vi.waitFor(() => expect(screen.queryByTestId('invitation-note')).toBeNull())
    expect(screen.queryAllByTestId('invitation')).toEqual([])
  })
})

describe('HistoryControls', () => {
  it('keeps undo and redo, and leaves saving to the session cells and clearing to the settings panel', () => {
    const onUndo = vi.fn()
    const onRedo = vi.fn()
    render(
      <HistoryControls canUndo canRedo={false} onUndo={onUndo} onRedo={onRedo} />,
    )
    fireEvent.click(screen.getByTestId('undo'))
    expect(onUndo).toHaveBeenCalledTimes(1)
    expect((screen.getByTestId('redo') as HTMLButtonElement).disabled).toBe(true)
    expect(screen.queryByTestId('save-state')).toBeNull()
    expect(screen.queryByTestId('clear-field')).toBeNull()
  })

  it('says in the info view what every control does', () => {
    for (const canRedo of [false, true]) {
      const { container, unmount } = render(
        <HistoryControls canUndo canRedo={canRedo} onUndo={vi.fn()} onRedo={vi.fn()} />,
      )
      expect(undescribedControls(container), String(canRedo)).toEqual([])
      unmount()
    }
  })
})
