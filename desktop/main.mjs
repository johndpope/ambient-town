// Ambient Town as a desktop app: the standalone build in an Electron window,
// with live-mix's plug-in host running beside it, so VST3 and Audio Unit
// plug-ins can sit in the device chains. A browser tab cannot load a plug-in;
// this is the only place where they work.
//
//   npm run standalone        the page, into standalone/dist
//   npm run desktop:host      the plug-in host, into desktop/build/host
//   npm run desktop           this
//   npm run desktop:package   an app to hand to someone, with both inside it
//
// The page is served from app://ambient-live/ rather than file:// or a local
// port: the address never changes, so what the page saves in the browser's
// storage (the arrangement, MIDI mappings) is there on the next launch, and
// every answer carries the cross-origin isolation headers the plug-in audio
// bridge needs (it shares memory between the audio thread and a worker).
//
// The app also runs the outside-agent bridge (`bridge/`): an MCP server on
// this machine through which Claude Code or Codex in a terminal uses the
// app's tools. The page is told where it is and connects to it by itself.
//
// And it is where the agent window's model is asked from, since there is no
// server here to do it: with an API key found on this machine (`agent-key.mjs`),
// in a request the page never sees the key of (`agent-turn.mjs`). Signed in,
// the same key can be sent to the person's account, which keeps it for the
// agent on the website (`account-key.mjs`): from here too, not from the page.
//
// A session is saved to a file on disk and opened from one here
// (`session-files.mjs`): the shell shows the system's dialogs, writes and
// reads the file, and has a File menu for it.
//
// Signed in, the app is one of the account's stations: its page holds a
// socket to the account server's cable, as a page of the website does. The
// page opens that socket itself and the shell adds the sign-in to its
// handshake (`signCableIn`), so the token stays here.
//
// And a folder of recordings is watched from here (`watched-folder.mjs`): one
// the person picks in the system's folder panel, whose audio files are then
// among the page's Local sounds by themselves, read where they are. So are
// the folders a person adds under Local (`local-folders.mjs`): each is picked
// once and is there again on every launch.
//
// On a Mac the shell also says what the Mac keeps the app from until its
// owner allows it, the microphone and the folders a Mac keeps apps out of
// (`mac-privacy.mjs`): it asks where a Mac lets an app ask, opens System
// Settings where it does not, and reopens the app, which is when what was
// allowed there is the app's.
//
// A packaged app also looks for a newer build of itself (`updater.mjs`): it
// asks the account's server, and a copy signed with a Developer ID on a Mac
// fetches the newer build with Electron's own updater. It restarts into it
// only when the person says so.

import { existsSync, mkdirSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { delimiter, dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  BrowserWindow,
  Menu,
  app,
  autoUpdater,
  clipboard,
  dialog,
  ipcMain,
  net,
  protocol,
  session,
  shell,
  systemPreferences,
} from 'electron'

import { pluginHostBinaryPath, startPluginHost } from '@kieranklaassen/live-mix/native/shell'

import { startBridge } from '../bridge/server.mjs'
import { AccountKey } from './account-key.mjs'
import { Account, isAccountAudio } from './account.mjs'
import { AgentKey } from './agent-key.mjs'
import { chooseModel, modelNow } from './agent-model.mjs'
import { TurnFailed, answerTurn } from './agent-turn.mjs'
import { fileTagsOf, readsFileTags } from './file-tags.mjs'
import { LocalFolders } from './local-folders.mjs'
import { MacPrivacy, filesAllowed } from './mac-privacy.mjs'
import { PageWatch } from './page-watch.mjs'
import { permits, restrictedPick } from './permissions.mjs'
import { quitWhenDone } from './quit.mjs'
import { SESSION_EXTENSION, SESSION_KIND, SessionFiles, sessionFileAmong } from './session-files.mjs'
import { SessionFolders } from './session-folders.mjs'
import { Updater, readBuild } from './updater.mjs'
import { UsageMeter } from './usage.mjs'
import { KEPT_OUT, WATCHED_ROUTE, WatchedFolder } from './watched-folder.mjs'

const here = dirname(fileURLToPath(import.meta.url))

const SCHEME = 'app'
const ORIGIN = `${SCHEME}://ambient-live`
/**
 * A packaged app (`npm run desktop:package`) carries the page and the plug-in
 * host in its resources; from a checkout they are where their builds put them.
 */
const PACKAGED = app.isPackaged
// The app was first called Ambient Live, and a packaged app keeps what it
// saves in a folder under its name. That folder keeps its first name, so a new
// name for the app never leaves an arrangement behind.
if (PACKAGED) app.setPath('userData', join(app.getPath('appData'), 'Ambient Live'))
/**
 * The built page. From a checkout `AMBIENT_LIVE_SITE` points somewhere else. A
 * packaged app shows the page it carries and no other: whatever started it
 * cannot hand its window, and what the window may ask of the shell, to
 * another page.
 */
const SITE = resolve(
  PACKAGED ? join(process.resourcesPath, 'site') : (process.env.AMBIENT_LIVE_SITE ?? join(here, '..', 'standalone', 'dist')),
)
/**
 * Where `npm run desktop:host` builds. From a checkout
 * `AMBIENT_LIVE_PLUGIN_HOST` names a binary instead; a packaged app starts the
 * host it carries and no other program.
 */
const HOST_BUILD = PACKAGED ? join(process.resourcesPath, 'host') : join(here, 'build', 'host')

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
  '.m4a': 'audio/mp4',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
}

// Every answer, scripts for workers and worklets included: a page is only
// given shared memory when it and everything it loads opt in.
const ISOLATION = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'same-origin',
}

/** Ableton's USB vendor id, and the Push 2 and the Push 3 under it. */
const ABLETON_USB_VENDOR = 0x2982
const PUSH_USB_PRODUCTS = new Set([0x1967, 0x1969])
const isPush = (device) =>
  device?.vendorId === ABLETON_USB_VENDOR && PUSH_USB_PRODUCTS.has(device?.productId)

protocol.registerSchemesAsPrivileged([
  {
    scheme: SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true },
  },
])

/** The file a request names, or null when it points outside the site. */
function siteFile(url) {
  const { host, pathname } = new URL(url)
  if (host !== 'ambient-live') return null
  let relative
  try {
    relative = decodeURIComponent(pathname)
  } catch {
    return null
  }
  if (relative.endsWith('/')) relative += 'index.html'
  const file = resolve(join(SITE, relative))
  return file === SITE || file.startsWith(SITE + sep) ? file : null
}

/**
 * The key of a file of the watched folder or of a folder added under Local,
 * when that is what a request asks for; null for any other request. The page
 * has the keys from the shell and never a path (`watched-folder.mjs`,
 * `local-folders.mjs`).
 */
function watchedKey(url) {
  const { host, pathname } = new URL(url)
  return host === 'ambient-live' && pathname.startsWith(WATCHED_ROUTE) ? pathname.slice(WATCHED_ROUTE.length) : null
}

/**
 * A sound of the account's library or an export it keeps, which the page asks
 * for at the address a page of the website asks the server at
 * (`/library/12/audio`): the shell asks the account's server with the
 * sign-in, and the file goes to the page as it arrives. Null for any other
 * request.
 */
function accountAudio(request) {
  const { host, pathname, search } = new URL(request.url)
  if (host !== 'ambient-live' || search !== '' || !isAccountAudio(pathname)) return null
  if (request.method !== 'GET' || !account) return new Response('Not found', { status: 404, headers: ISOLATION })
  return account.audio(pathname, request.headers.get('range')).then(
    (answer) => new Response(answer.body, { status: answer.status, headers: { ...Object.fromEntries(answer.headers), ...ISOLATION, 'Cache-Control': 'no-cache' } }),
    () => new Response('Not found', { status: 502, headers: ISOLATION }),
  )
}

async function serve(request) {
  const audio = accountAudio(request)
  if (audio) return audio
  const key = watchedKey(request.url)
  // A recording is read where it is, when it is asked for; one that is not listed now is not there to ask for.
  const file = key === null ? siteFile(request.url) : (watchedFolder.file(key) ?? localFolders.file(key))
  if (!file) return new Response('Not found', { status: 404, headers: ISOLATION })
  try {
    const body = await readFile(file)
    return new Response(body, {
      headers: {
        ...ISOLATION,
        'Content-Type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
        'Cache-Control': 'no-cache',
      },
    })
  } catch {
    return new Response('Not found', { status: 404, headers: ISOLATION })
  }
}

function hostBinary() {
  const named = PACKAGED ? undefined : process.env.AMBIENT_LIVE_PLUGIN_HOST
  if (!named) return pluginHostBinaryPath(HOST_BUILD)
  // A build directory or the binary itself.
  return existsSync(named) && statSync(named).isDirectory() ? pluginHostBinaryPath(named) : named
}

/**
 * `AMBIENT_LIVE_PLUGIN_FOLDERS` names the only folders a scan looks in, set
 * apart like PATH: no standard folders then, and no Audio Units, which the
 * system lists and no folder holds. For a machine where a scan of everything
 * installed is not wanted, and for the test, which has plug-ins of its own.
 */
function pluginFolders() {
  const named = (process.env.AMBIENT_LIVE_PLUGIN_FOLDERS ?? '').split(delimiter).filter(Boolean)
  return named.length > 0 ? named.map((folder) => resolve(folder)) : null
}

/**
 * "plain" when every new piece is to be the plain one (AMBIENT_LIVE_START):
 * no start drawn for it, so a run can be repeated. For the test.
 */
function start() {
  return process.env.AMBIENT_LIVE_START === 'plain' ? 'plain' : null
}

/** What the page is told about its surroundings, through the preload script. */
const desktop = {
  host: null,
  pluginHostError: null,
  pluginFolders: pluginFolders(),
  start: start(),
  bridge: null,
  account: false,
  watchedFolder: true,
  localFolders: true,
  sessionFolders: true,
  update: false,
  privacy: false,
}
let pluginHost = null
let bridge = null

async function startHost() {
  const binary = hostBinary()
  if (!existsSync(binary)) {
    desktop.pluginHostError = PACKAGED
      ? 'This copy of Ambient Town came without its plug-in host. Download the app again.'
      : 'The plug-in host has not been built. Run "npm run desktop:host" once, then start the app again.'
    return
  }
  // The host notes there which plug-in it is scanning, so one that crashes it is
  // left out on the next launch; it does not make the folder before a scan ends.
  const dataDir = join(app.getPath('userData'), 'plugin-host')
  mkdirSync(dataDir, { recursive: true })
  try {
    pluginHost = await startPluginHost({
      binary,
      dataDir,
      onLog: (line) => console.error(`[plug-in host] ${line}`),
      onExit: ({ code, signal }) => {
        console.error(`[plug-in host] ended (${signal ?? `status ${code}`})`)
        pluginHost = null
      },
    })
    desktop.host = { url: pluginHost.url, token: pluginHost.token }
  } catch (error) {
    desktop.pluginHostError = `The plug-in host did not start: ${error instanceof Error ? error.message : String(error)}`
  }
}

/** Where the bridge listens: `AMBIENT_LIVE_BRIDGE_PORT` names another port, and 0 any free one. */
function bridgePort() {
  const named = Number(process.env.AMBIENT_LIVE_BRIDGE_PORT ?? '')
  return process.env.AMBIENT_LIVE_BRIDGE_PORT && Number.isInteger(named) && named >= 0 ? named : 47447
}

/**
 * The outside agent's way in. The page gets the address only; the token an
 * agent shows the bridge stays in the bridge's own file, where the agent's
 * command reads it.
 */
async function startOutsideBridge() {
  const port = bridgePort()
  try {
    bridge = await startBridge({
      port,
      version: app.getVersion(),
      // Packaged, the agent's command runs a file beside the app's archive: `node` cannot read inside one.
      ...(PACKAGED ? { stdio: join(process.resourcesPath, 'bridge', 'stdio.mjs') } : {}),
      log: (line) => console.error(`[bridge] ${line}`),
    })
    desktop.bridge = { url: bridge.url }
  } catch (error) {
    if (error?.code === 'EADDRINUSE') {
      // `npm run bridge` is running, most likely. It serves this app as well, and agents already know it.
      desktop.bridge = { url: `http://127.0.0.1:${port}` }
      console.error(`[bridge] port ${port} is taken: using the bridge that is already there`)
      return
    }
    // The app is whole without it; Settings then shows no bridge.
    console.error(`[bridge] did not start: ${error instanceof Error ? error.message : String(error)}`)
  }
}

const fromApp = (url) => typeof url === 'string' && url.startsWith(`${ORIGIN}/`)

/**
 * The picture of a piece in a window of its own, for a second screen or a call
 * (the page's `screen.html`, docs/visuals.md): the one window the page may
 * open. It only paints what the window with the piece sends it, inside the
 * app, and asks the shell for nothing.
 */
const isScreenPage = (url) => {
  if (!fromApp(url)) return false
  try {
    return new URL(url).pathname === '/screen.html'
  } catch {
    return false
  }
}

/** The windows that show the picture: never the one a menu item, a file or a dialog is for. */
const screens = new Set()

/** The windows with the instrument in them. */
const appWindows = () => BrowserWindow.getAllWindows().filter((window) => !screens.has(window))

/** How a window for the picture is made: no smaller limit than a corner of a screen, and black until the picture is there. */
const SCREEN_WINDOW = {
  width: 1280,
  height: 720,
  minWidth: 320,
  minHeight: 180,
  title: 'Ambient Town visuals',
  backgroundColor: '#000000',
  autoHideMenuBar: true,
  webPreferences: {
    contextIsolation: true,
    sandbox: true,
    nodeIntegration: false,
    // The picture keeps moving while another window is in front.
    backgroundThrottling: false,
  },
}

/** A window the page opened for the picture, kept apart from the app's own. */
function keepScreen(screen, owner) {
  screens.add(screen)
  // It shows the picture and nothing else: it goes nowhere, and opens nothing.
  screen.webContents.on('will-navigate', (event, url) => {
    if (!isScreenPage(url)) event.preventDefault()
  })
  screen.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  // The picture comes from the window with the piece. With that one gone there is nothing to
  // show, and a window left open would keep the app from ending. Electron closes a window with
  // the one that opened it (seen in 44.5.1); this does not leave it to that.
  const close = () => {
    if (!screen.isDestroyed()) screen.close()
  }
  owner.once('closed', close)
  // Nor is there with the page's process gone: the page that is loaded again knows nothing of
  // this window, and opens one of its own when it is asked for the picture.
  const gone = (_event, details) => {
    if (details?.reason !== 'clean-exit') close()
  }
  owner.webContents.on('render-process-gone', gone)
  screen.once('closed', () => {
    screens.delete(screen)
    owner.removeListener('closed', close)
    if (!owner.isDestroyed()) owner.webContents.removeListener('render-process-gone', gone)
  })
}

function allowPermissions() {
  const { defaultSession } = session
  // What the page may ask for is in permissions.mjs: the microphone, MIDI, the
  // display of a Push, reading a folder of sounds the person picked, the whole
  // screen, and writing to the clipboard.
  defaultSession.setPermissionCheckHandler(
    (_contents, permission, origin, details) => permits(permission, details) && fromApp(`${origin}/`),
  )
  defaultSession.setPermissionRequestHandler((contents, permission, grant, details) => {
    // Judged by the frame that asks, as the check above is: a frame from somewhere
    // else is not the app, whatever the window around it shows.
    const asking = details?.requestingUrl || contents.getURL()
    // With a stroke added, so the app's address said as an origin, without one, is the app's too.
    if (!permits(permission, details) || !fromApp(`${asking}/`)) {
      grant(false)
      return
    }
    if (permission === 'media' && process.platform === 'darwin') {
      // macOS asks the person once, in its own dialog. What they said is what Settings shows from then on.
      systemPreferences
        .askForMediaAccess('microphone')
        .then(grant, () => grant(false))
        .finally(() => void privacy?.look())
      return
    }
    grant(true)
  })
  // A folder of sounds picked for the Local tab that a browser would keep a web
  // page out of, such as Downloads. Electron waits for this answer.
  defaultSession.on('file-system-access-restricted', (_event, details, answer) => {
    answer(fromApp(`${String(details.origin).replace(/\/$/, '')}/`) ? restrictedPick(details) : 'deny')
  })
  // The Push display. A browser shows a chooser for `navigator.usb.requestDevice`;
  // here the page only ever asks for a Push, so the one plugged in is the answer.
  defaultSession.on('select-usb-device', (event, details, pick) => {
    event.preventDefault()
    const push = fromApp(details.frame?.url) ? details.deviceList.find(isPush) : undefined
    // Called with nothing, the page's request ends as a chooser closed without a pick.
    if (push) pick(push.deviceId)
    else pick()
  })
  // And once picked it stays allowed, so the display comes back by itself.
  defaultSession.setDevicePermissionHandler(
    ({ deviceType, origin, device }) =>
      deviceType === 'usb' && fromApp(`${origin}/`) && isPush(device),
  )
}

/**
 * The window a menu item or a dialog is about: the one in front, else the only
 * one. Never a window that shows the picture: with that one in front, it is
 * the window with the piece that is meant.
 */
const frontWindow = (window) => {
  const named = window ?? BrowserWindow.getFocusedWindow()
  return (named && !screens.has(named) ? named : null) ?? appWindows()[0] ?? null
}

/** Asks the page for what a File menu item does: the page's own cells and keys do the same. */
function askPage(request, window) {
  const target = frontWindow(window)
  if (!target || target.webContents.isDestroyed()) return
  if (target.isMinimized()) target.restore()
  target.focus()
  target.webContents.send('ambient-live:file-request', request)
}

const SESSION_FILTERS = [{ name: SESSION_KIND, extensions: [SESSION_EXTENSION] }]

/** Session files: where they were saved and opened, and the system's dialogs for picking a place. */
const sessionFiles = new SessionFiles({
  dir: app.getPath('userData'),
  documents: () => app.getPath('documents'),
  dialogs: {
    save: async (defaultPath) => {
      const options = { title: 'Save Session', defaultPath, filters: SESSION_FILTERS }
      const window = frontWindow()
      const { canceled, filePath } = await (window
        ? dialog.showSaveDialog(window, options)
        : dialog.showSaveDialog(options))
      return canceled || !filePath ? null : filePath
    },
    open: async (defaultPath) => {
      const options = { title: 'Open Session', defaultPath, filters: SESSION_FILTERS, properties: ['openFile'] }
      const window = frontWindow()
      const { canceled, filePaths } = await (window
        ? dialog.showOpenDialog(window, options)
        : dialog.showOpenDialog(options))
      return canceled || !filePaths[0] ? null : filePaths[0]
    },
  },
  onChange: (recent) => {
    // The system's own list of recent documents, where it has one (the Dock's menu on a Mac).
    if (recent[0]) app.addRecentDocument(recent[0].path)
    if (app.isReady()) setMenu()
  },
})

/**
 * Where the Mac's Voice Memos keeps its recordings, under the home folder,
 * the newer place first. The folder panel starts in the one that is there,
 * so the folder need not be found by hand; the person still picks it, and
 * nothing is read there until they have.
 */
const RECORDINGS_FOLDERS = [
  join('Library', 'Group Containers', 'group.com.apple.VoiceMemos.shared', 'Recordings'),
  join('Library', 'Application Support', 'com.apple.voicememos', 'Recordings'),
]

/** A window's page is told what the page is told, when it is the app's own. */
function tellPages(channel, said) {
  for (const window of appWindows()) {
    const contents = window.webContents
    if (!contents.isDestroyed() && fromApp(contents.getURL())) contents.send(channel, said)
  }
}

/**
 * What reads the colour tags a Mac keeps on a file; null on anything but a
 * Mac, where there are none. `AMBIENT_LIVE_FILE_TAGS` names what stands in
 * for the Mac's `xattr`, for the test, which runs where there is none.
 */
function fileTags() {
  const named = process.env.AMBIENT_LIVE_FILE_TAGS
  if (named) return (paths) => fileTagsOf(paths, { xattr: named })
  return readsFileTags() ? (paths) => fileTagsOf(paths) : null
}

/** The folder whose recordings are among the page's Local sounds by themselves, and the panel it is picked in. */
const watchedFolder = new WatchedFolder({
  tags: fileTags(),
  dir: app.getPath('userData'),
  home: () => app.getPath('home'),
  suggestions: () =>
    process.platform === 'darwin' ? RECORDINGS_FOLDERS.map((folder) => join(app.getPath('home'), folder)) : [],
  dialogs: {
    pick: async (defaultPath) => {
      const options = {
        title: 'Watch Folder',
        message: 'Pick a folder of recordings. Its audio files are listed under Local, and new ones as they arrive.',
        buttonLabel: 'Watch',
        defaultPath,
        // A recorder's folder is often in the Library, which the panel hides.
        properties: ['openDirectory', 'showHiddenFiles'],
      }
      const window = frontWindow()
      const { canceled, filePaths } = await (window
        ? dialog.showOpenDialog(window, options)
        : dialog.showOpenDialog(options))
      return canceled || !filePaths[0] ? null : filePaths[0]
    },
  },
  onChange: (status) => {
    tellPages('ambient-live:watched-folder', status)
    // A folder the Mac keeps the app out of is the one cause to look into what the Mac allows: now, not at the next press.
    void privacy?.look()
  },
})

/** What the page asks of the watched folder: what it is, picking one, letting it go, reading it again. */
function watchedFolderAnswer(action) {
  const answers = {
    status: () => watchedFolder.status(),
    choose: () => watchedFolder.choose(),
    forget: () => watchedFolder.forget(),
    look: () => watchedFolder.look().then(() => watchedFolder.status()),
  }
  return Object.hasOwn(answers, action) ? answers[action]() : null
}

/** The folders added under Local: each stays listed from launch to launch until it is taken off the list. */
const localFolders = new LocalFolders({
  watching: { tags: fileTags() },
  dir: app.getPath('userData'),
  home: () => app.getPath('home'),
  dialogs: {
    pick: async (defaultPath) => {
      const options = {
        title: 'Add Folder',
        message: 'Pick a folder of sounds. Its audio files are listed under Local, and it stays there until you take it off.',
        buttonLabel: 'Add',
        defaultPath,
        properties: ['openDirectory'],
      }
      const window = frontWindow()
      const { canceled, filePaths } = await (window
        ? dialog.showOpenDialog(window, options)
        : dialog.showOpenDialog(options))
      return canceled || !filePaths[0] ? null : filePaths[0]
    },
  },
  onChange: (status) => {
    tellPages('ambient-live:local-folders', status)
    // As with the watched folder: one the Mac keeps the app out of is cause to look into what the Mac allows.
    void privacy?.look()
  },
})

/** What the page asks of the folders added under Local: what they are, adding one, taking one off, reading them again. */
function localFoldersAnswer(action, id) {
  const answers = {
    status: () => localFolders.status(),
    add: () => localFolders.add(),
    remove: () => localFolders.remove(typeof id === 'string' ? id : ''),
    look: () => localFolders.look(typeof id === 'string' ? id : undefined),
  }
  return Object.hasOwn(answers, action) ? answers[action]() : null
}

/** The folders added under Pieces: each stays listed from launch to launch until it is taken off the list. */
const sessionFolders = new SessionFolders({
  dir: app.getPath('userData'),
  home: () => app.getPath('home'),
  dialogs: {
    pick: async (defaultPath) => {
      const options = {
        title: 'Add Pieces Folder',
        message: 'Pick a folder of Ambient Town pieces (.ambient). Its files stay listed under Pieces until you take the folder off.',
        buttonLabel: 'Add',
        defaultPath,
        properties: ['openDirectory'],
      }
      const window = frontWindow()
      const { canceled, filePaths } = await (window
        ? dialog.showOpenDialog(window, options)
        : dialog.showOpenDialog(options))
      return canceled || !filePaths[0] ? null : filePaths[0]
    },
  },
  onChange: (status) => {
    tellPages('ambient-live:session-folders', status)
    void privacy?.look()
  },
})

/** What the page asks of the folders added under Pieces: status, add, remove, look, and read by key. */
function sessionFoldersAnswer(action, arg) {
  const answers = {
    status: () => sessionFolders.status(),
    add: () => sessionFolders.add(),
    remove: () => sessionFolders.remove(typeof arg === 'string' ? arg : ''),
    look: () => sessionFolders.look(typeof arg === 'string' ? arg : undefined),
    read: async () => {
      const res = await sessionFolders.read(typeof arg === 'string' ? arg : '')
      if (res && !res.error && res.path) sessionFiles.allow(res.path)
      return res
    },
  }
  return Object.hasOwn(answers, action) ? answers[action]() : null
}

/** The app was asked to reopen (`privacy.reopen`) and has not ended yet: it is started again as it quits. */
let reopening = false

/**
 * Quits the app, to start it again as it ends (`will-quit`, below). It quits
 * as on any quit: a window whose page listens waits for its last save. A
 * page that is sending something keeps its window, and then the reopen is
 * off: the app says so, and does not start again whenever it is next quit.
 */
function reopenApp() {
  // A newer build that has come down goes in as the app quits, and what puts it in starts the app
  // again. Reopening is left to that then: started from here as well, the app could come up from
  // a build that is being swapped under it. What keeps the app open then is said with the update.
  if (updater?.status().state === 'ready') {
    updater.restart()
    return
  }
  reopening = true
  for (const window of BrowserWindow.getAllWindows()) {
    const contents = window.webContents
    const held = () => {
      if (!reopening) return
      reopening = false
      privacy?.reopenHeld()
    }
    contents.once('will-prevent-unload', held)
    // A window that went leaves nothing listening.
    window.once('closed', () => contents.removeListener('will-prevent-unload', held))
  }
  app.quit()
}

/**
 * What a Mac keeps the app from until its owner allows it (`mac-privacy.mjs`):
 * the microphone, and the folders it keeps apps out of, which the watched
 * folder or a folder added under Local may be in. Only on a Mac: nothing
 * else has such switches. Whether the Mac lets the app into those folders is
 * looked into only while one of the app's folders is kept from it, or once
 * the person has pressed for it.
 */
const privacy =
  process.platform === 'darwin'
    ? new MacPrivacy({
        microphone: {
          status: () => systemPreferences.getMediaAccessStatus('microphone'),
          ask: () => systemPreferences.askForMediaAccess('microphone'),
        },
        files: () => filesAllowed(app.getPath('home')),
        wantsFiles: () =>
          [watchedFolder.status(), ...localFolders.status().folders, ...sessionFolders.status().folders].some((folder) => folder.error?.startsWith(KEPT_OUT) === true),
        open: (address) => shell.openExternal(address),
        reopen: reopenApp,
        onChange: (status) => tellPages('ambient-live:privacy', status),
      })
    : null
desktop.privacy = privacy !== null

/**
 * What the page asks about what the Mac allows the app: how things stand,
 * looking again, asking for one of them (`value`: `microphone` or `files`),
 * and reopening the app.
 */
function privacyAnswer(action, value) {
  if (!privacy) return null
  const answers = {
    status: () => privacy.status(),
    look: () => privacy.look(),
    ask: () => (typeof value === 'string' ? privacy.ask(value) : null),
    reopen: () => privacy.reopen(),
  }
  return Object.hasOwn(answers, action) ? answers[action]() : null
}

/**
 * The account: the Rails app that keeps saved sessions, signed in to from
 * here (`account.mjs`). `AMBIENT_LIVE_SERVER` names another server than
 * ambient.town, and empty says there is none to ask.
 */
const account =
  process.env.AMBIENT_LIVE_SERVER === ''
    ? null
    : new Account({
        dir: app.getPath('userData'),
        server: process.env.AMBIENT_LIVE_SERVER,
        // Chromium's own network: the system's proxy and certificates.
        fetch: (input, init) => net.fetch(input, init),
        // The File menu has the account's items for who is signed in now, and
        // what was known of the key an account keeps was about who was signed in before.
        onChange: () => {
          accountKey.clear()
          if (app.isReady()) setMenu()
        },
      })
desktop.account = account !== null

/**
 * What this copy is: the stamp a packaged app carries beside this file, which
 * `package.mjs` writes there. `AMBIENT_LIVE_BUILD` names another file, for
 * the test. An app run from a checkout has none, and looks for nothing newer
 * than itself.
 */
function build() {
  const named = process.env.AMBIENT_LIVE_BUILD
  if (named) return readBuild(resolve(named))
  return PACKAGED ? readBuild(join(here, 'build.json')) : null
}
const stamp = build()

/** The menu bar's item for a newer build reads "Restart to Update": one has come down. */
let menuOffersRestart = false

/**
 * Newer builds of the app (`updater.mjs`): none without a stamp to compare
 * one with, and none without a server to ask. The feed is asked as the
 * account's server is asked anything, with the sign-in when there is one, and
 * what fetches a newer build and puts it in is Electron's own updater, which
 * is asked something only by a copy that can install.
 */
const updater =
  stamp && account
    ? new Updater({
        build: stamp,
        packaged: PACKAGED,
        ask: (query) => account.desktopUpdate(query),
        installer: autoUpdater,
        open: (url) => shell.openExternal(url),
        dir: app.getPath('userData'),
        server: account.status().address,
        onChange: (status) => {
          tellPages('ambient-live:update', status)
          // The menu bar's item is another one once a newer build has come down, and only then.
          const offersRestart = status.state === 'ready'
          if (offersRestart === menuOffersRestart) return
          menuOffersRestart = offersRestart
          if (app.isReady()) setMenu()
        },
      })
    : null
desktop.update = updater !== null

/**
 * What the page asks about a newer build: how things stand, looking now,
 * restarting into one that has come down, the page it is downloaded from,
 * and whether the app looks by itself (`value`, on or off).
 */
function updateAnswer(action, value) {
  if (!updater) return null
  const answers = {
    status: () => updater.status(),
    // The person asked: a look that fails says so.
    check: () => updater.check({ asked: true }),
    restart: () => updater.restart(),
    page: () => updater.page(),
    automatic: () => (typeof value === 'boolean' ? updater.setAutomatic(value) : null),
  }
  return Object.hasOwn(answers, action) ? answers[action]() : null
}

function accountAnswer(action) {
  if (!account) return null
  if (action === 'look') return account.look()
  if (action === 'sign-out') return account.signOut()
  if (action === 'cable') return account.cable()
  return account.status()
}

/**
 * The line between the account's stations is a socket the page opens itself
 * to the server's cable, as a browser's page does (`station/cable.ts`). The
 * server lets a socket in by its sign-in and the page has none to give, so the
 * token is added here to that one handshake as it leaves: for the cable's
 * address and no other, and only when the app's own page opened the socket. A
 * handshake's headers are not the page's to read, so the page is told the
 * address (`account.cable`) and still never the token.
 */
function signCableIn() {
  if (!account) return
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: [account.cableAddress] }, (details, proceed) => {
    const signIn = fromApp(details.frame?.url) ? account.cableSignIn(details.url) : null
    proceed(signIn ? { requestHeaders: { ...details.requestHeaders, ...signIn } } : {})
  })
}

/** A session file the app was opened with, kept until the page asks for it. */
let pendingFile = null
/**
 * The page in the window has asked for that file, which it does as it starts to listen for the
 * ones that follow. A page that is done loading sets that up a moment later, and what it is sent
 * before then nobody hears.
 */
let pageListens = false

/**
 * A file the system handed the app, or one picked under Open Recent: the page
 * opens it, asking first when something would be lost.
 */
function handOver(path) {
  if (!sessionFiles.allow(path)) return
  const [window] = appWindows()
  // No page yet to hear of it: it asks when it is there.
  if (!window || window.webContents.isLoading() || !pageListens) pendingFile = path
  else askPage({ action: 'open-file', path }, window)
}

/**
 * The menu bar. Electron's own puts Cmd+M on Minimise and Cmd+Shift+R on a
 * reload, and both are the app's keys (the MIDI map, Export), as are undo and
 * redo. So the items a person expects are here, and only the ones whose keys
 * the page does not use keep a key: cut, copy, paste and select all, which a
 * text field needs from the menu on a Mac, and the window's own. The File
 * menu's items have the page's keys (New, Open, Save, Save As on their usual
 * keys), so they carry none here: the page hears the key, and the menu asks
 * the page for the same thing. The account's items are the lines the page's
 * File cell has, under the same conditions: none until the server has
 * answered, then the sign-in, or what someone signed in can do.
 *
 * A Mac's own menu for the app is made by hand, with what a Mac app has there
 * (Electron's ready-made one takes no item of the app's): "Check for
 * Updates…" belongs under About. It has no key, and asks the page, which
 * opens Settings where the newer build is told of and looks now. Once a newer
 * build has come down the item reads "Restart to Update" and does that. Off
 * a Mac it is in the Window menu, above Quit, where what is the app's own
 * is. There only for a copy that looks for newer builds at all.
 */
function setMenu() {
  const mac = process.platform === 'darwin'
  const recent = sessionFiles.recent()
  const signIn = account?.status()
  const ask = (action) => (_item, window) => askPage({ action }, window)
  const updateItems = !updater
    ? []
    : updater.status().state === 'ready'
      ? [{ label: 'Restart to Update', click: () => void updater.restart() }]
      : [{ label: 'Check for Updates…', click: ask('updates') }]
  const accountItems = !signIn?.available
    ? []
    : signIn.account
      ? [
          { type: 'separator' },
          { label: 'Open from Account…', click: ask('open-account') },
          { label: 'Save to Account', click: ask('save-account') },
          { label: 'Sign Out', toolTip: signIn.account.email, click: ask('sign-out') },
        ]
      : [{ type: 'separator' }, { label: `Sign In to ${signIn.server}…`, click: ask('sign-in') }]
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(mac
        ? [
            {
              label: app.name,
              submenu: [
                { role: 'about' },
                ...updateItems,
                { type: 'separator' },
                { role: 'services' },
                { type: 'separator' },
                { role: 'hide' },
                { role: 'hideOthers' },
                { role: 'unhide' },
                { type: 'separator' },
                { role: 'quit' },
              ],
            },
          ]
        : []),
      {
        label: 'File',
        submenu: [
          { label: 'New Session', click: (_item, window) => askPage({ action: 'new' }, window) },
          { label: 'Open…', click: (_item, window) => askPage({ action: 'open' }, window) },
          {
            label: 'Open Recent',
            submenu:
              recent.length > 0
                ? recent.map(({ path, name }) => ({
                    label: name,
                    toolTip: path,
                    // The menu bar is there before the page is: a pick waits for it, as a file handed over does.
                    click: () => handOver(path),
                  }))
                : [{ label: 'No Recent Sessions', enabled: false }],
          },
          { type: 'separator' },
          { label: 'Save', click: (_item, window) => askPage({ action: 'save' }, window) },
          { label: 'Save As…', click: (_item, window) => askPage({ action: 'save-as' }, window) },
          ...accountItems,
        ],
      },
      {
        label: 'Edit',
        submenu: [
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' },
          { role: 'selectAll' },
        ],
      },
      {
        label: 'View',
        submenu: [
          { role: 'togglefullscreen' },
          { type: 'separator' },
          // No key: a reload drops what is playing, so it is never one slip away.
          { label: 'Reload', click: (_item, window) => window?.webContents.reload() },
          { role: 'toggleDevTools' },
        ],
      },
      {
        label: 'Window',
        role: 'window',
        submenu: [
          { label: 'Minimize', click: (_item, window) => window?.minimize() },
          { role: 'zoom' },
          ...(mac ? [{ type: 'separator' }, { role: 'front' }] : []),
          ...(!mac && updateItems.length > 0 ? [{ type: 'separator' }, ...updateItems] : []),
          { type: 'separator' },
          { role: mac ? 'close' : 'quit' },
        ],
      },
    ]),
  )
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    title: 'Ambient Town',
    backgroundColor: '#1d1d1f',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(here, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // Audio keeps running while another window is in front.
      backgroundThrottling: false,
    },
  })
  // The window shows this app and nothing else; links open in the browser, and the one window
  // the page may open is the picture's.
  window.webContents.on('will-navigate', (event, url) => {
    if (!fromApp(url)) event.preventDefault()
  })
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (isScreenPage(url)) return { action: 'allow', overrideBrowserWindowOptions: SCREEN_WINDOW }
    if (/^https?:/.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  window.webContents.on('did-create-window', (screen) => keepScreen(screen, window))
  // A page whose process died is loaded again, a few times (`page-watch.mjs`): the window is not
  // left empty in the middle of a piece, and the page brings back the arrangement it had kept.
  const watch = new PageWatch()
  window.webContents.on('render-process-gone', (_event, details) => {
    if (details?.reason === 'clean-exit' || window.isDestroyed() || window.webContents.isDestroyed()) return
    const again = watch.gone() === 'reload'
    console.error(`[page] ended (${details?.reason ?? 'no reason given'})${again ? ', loading it again' : ', and is left: it keeps ending'}`)
    if (again) window.webContents.reload()
  })
  // A page that has just come in, the first or one a reload brought, does not listen for a file yet.
  window.webContents.on('did-navigate', () => {
    pageListens = false
  })
  // A file kept while the window was loading, for a page that had already asked: it asks once, so
  // the file is sent to it now that the window is done.
  window.webContents.on('did-stop-loading', () => {
    if (!pageListens || pendingFile === null) return
    const path = pendingFile
    pendingFile = null
    askPage({ action: 'open-file', path }, window)
  })
  holdCloseForPage(window)
  void window.loadURL(`${ORIGIN}/`)
  return window
}

/** How long a closing window waits for the page to read its plug-ins and save. */
const FLUSH_TIMEOUT_MS = 3000

/**
 * What a plug-in holds besides its knobs is read from the plug-in host by the
 * page, which takes a moment a closing window does not give it. So a window
 * whose page has asked for it (`ambientLiveDesktop.onBeforeClose`) tells the
 * page it is closing and waits for the answer, or for the timeout.
 */
function holdCloseForPage(window) {
  const contents = window.webContents
  let listening = false
  let flushed = false
  const onListening = (event, on) => {
    if (event.sender === contents) listening = on === true
  }
  ipcMain.on('ambient-live:flushes', onListening)
  // A reload starts a page that has not asked yet.
  contents.on('did-navigate', () => {
    listening = false
  })
  window.on('close', (event) => {
    if (flushed || !listening || contents.isDestroyed() || contents.isCrashed()) return
    event.preventDefault()
    const finish = () => {
      if (flushed) return
      flushed = true
      clearTimeout(timer)
      ipcMain.removeListener('ambient-live:flushed', onFlushed)
      if (!window.isDestroyed()) window.close()
    }
    const onFlushed = (answer) => {
      if (answer.sender === contents) finish()
    }
    const timer = setTimeout(finish, FLUSH_TIMEOUT_MS)
    ipcMain.on('ambient-live:flushed', onFlushed)
    contents.send('ambient-live:flush')
  })
  // The page kept its window after all (its `beforeunload`, while it is sending something): the
  // next close is a new one, and waits for the page's save again.
  contents.on('will-prevent-unload', () => {
    flushed = false
  })
  window.on('closed', () => ipcMain.removeListener('ambient-live:flushes', onListening))
}

/** How long the installer gets to end the app once a restart has closed its windows, before the app ends by itself. */
const RESTART_TIMEOUT_MS = 10_000

const usage = new UsageMeter()

/**
 * The key the agent window's model is asked with. It is held here and goes to
 * Anthropic, and to the person's own account when they send it there; never
 * to the page.
 */
const agentKey = new AgentKey()
/**
 * The key the signed-in account keeps on its server for the agent on the
 * website: whether it keeps one, sending it the one above, having it forget
 * (`account-key.mjs`). What is known of it is dropped when who is signed in
 * changes (the account's `onChange`, above).
 */
const accountKey = new AccountKey({ account, agentKey })
/** The requests to the model that are under way, by the id the page gave each, so Stop can end one. */
const agentTurns = new Map()

/**
 * `change`, then what the page may know: where the key came from, how it
 * ends, the model it asks and the models there are to pick from, and in
 * `account` what is known of the key the signed-in account keeps (whether it
 * keeps one and how that ends; null while nobody has asked the server).
 */
async function agentAnswer(change) {
  try {
    return { ...(await change()), ...modelNow(), account: accountKey.status() }
  } catch (error) {
    // The app's own folder could not be written, most likely.
    return {
      ...(await agentKey.status()),
      ...modelNow(),
      account: accountKey.status(),
      failed: error instanceof Error ? error.message : String(error),
    }
  }
}

/**
 * Something asked of the account about its key, then the app's own key as
 * `status` answers it, with `accountFailed` saying why when the account did
 * not do what was asked.
 */
async function withAccountKey(ask) {
  const { accountFailed } = await ask()
  return { ...(await agentKey.status()), ...(accountFailed ? { accountFailed } : {}) }
}

/**
 * Keeps the key that was copied as the app's own. Signed in, the account is
 * given it too, so the agent on the website has the key the app has. Read
 * here and not in the page, so the key is never in the page at all.
 */
async function keepCopiedKey() {
  const given = await agentKey.give(await clipboard.readText())
  if (given.refused !== null || !account?.status().account) return given
  // Kept on this computer either way: `accountFailed` says when the account could not be given it.
  const { accountFailed } = await accountKey.send()
  return { ...given, ...(accountFailed ? { accountFailed } : {}) }
}

function agentKeyAnswer(action) {
  const answers = {
    status: () => agentKey.status(),
    look: () => agentKey.look(),
    automatic: () => agentKey.setAutomatic(true),
    manual: () => agentKey.setAutomatic(false),
    clipboard: keepCopiedKey,
    // The app's own key only: what the account keeps is its own to forget (`forget-account`).
    forget: () => agentKey.forget(),
    // The key the signed-in account keeps: what the server says of it, giving it the key in use, having it forget.
    account: () => withAccountKey(() => accountKey.look()),
    send: () => withAccountKey(() => accountKey.send()),
    'forget-account': () => withAccountKey(() => accountKey.forget()),
  }
  return Object.hasOwn(answers, action) ? agentAnswer(answers[action]) : null
}

/** Picks the model the agent asks from the next request on; a name that is not on offer changes nothing. */
function agentModelAnswer(id) {
  return agentAnswer(() => {
    chooseModel(id)
    return agentKey.status()
  })
}

async function agentTurn(id, request) {
  const stop = new AbortController()
  agentTurns.set(id, stop)
  try {
    const reply = await answerTurn(request, {
      apiKey: await agentKey.key(),
      // Read at each request, so a choice made in Settings holds from the next one.
      model: modelNow().model,
      // Another host speaking Anthropic's API, as for the Rails app: a stand-in, in the tests.
      baseURL: process.env.ANTHROPIC_API_BASE,
      signal: stop.signal,
    })
    return { reply }
  } catch (error) {
    if (stop.signal.aborted) return { stopped: true }
    if (error instanceof TurnFailed) return { error: error.message, status: error.status }
    console.error(`[agent] ${error instanceof Error ? error.message : String(error)}`)
    return { error: 'The app could not ask the model. Try again.', status: 500 }
  } finally {
    // A page counts its requests from one, so the page after a reload asks under the ids of the one
    // before it: a request that page left behind must not take the newer one's Stop with it.
    if (agentTurns.get(id) === stop) agentTurns.delete(id)
  }
}

if (!app.requestSingleInstanceLock()) {
  // Two copies would write the same storage and scan the same plug-in list.
  app.quit()
} else {
  app.on('second-instance', (_event, args, workingDirectory) => {
    const [window] = appWindows()
    if (window) {
      if (window.isMinimized()) window.restore()
      window.focus()
    }
    // Started again with a session file (Windows and Linux open one so): this copy opens it,
    // once its window is there when it is still starting. A name is counted from the folder
    // that launch was made in, which is not this copy's.
    const file = sessionFileAmong(args.slice(1), workingDirectory)
    if (file) handOver(file)
  })

  // A Mac hands over a file opened with the app in an event, before the app is ready when that is what started it.
  app.on('open-file', (event, path) => {
    event.preventDefault()
    handOver(path)
  })

  ipcMain.on('ambient-live:desktop', (event) => {
    event.returnValue = fromApp(event.senderFrame?.url) ? desktop : null
  })

  // What the page's CPU and memory meter cannot see of itself: the app's
  // processes, the plug-in host's process and the computer.
  ipcMain.handle('ambient-live:metrics', (event) =>
    fromApp(event.senderFrame?.url) ? usage.read(app.getAppMetrics(), pluginHost?.pid) : null,
  )

  ipcMain.handle('ambient-live:agent-key', (event, action) =>
    fromApp(event.senderFrame?.url) ? agentKeyAnswer(action) : null,
  )
  ipcMain.handle('ambient-live:agent-model', (event, id) =>
    fromApp(event.senderFrame?.url) && typeof id === 'string' ? agentModelAnswer(id) : null,
  )
  ipcMain.handle('ambient-live:agent-turn', (event, id, request) =>
    fromApp(event.senderFrame?.url) && typeof id === 'string' ? agentTurn(id, request) : null,
  )
  ipcMain.on('ambient-live:agent-stop', (event, id) => {
    if (fromApp(event.senderFrame?.url)) agentTurns.get(id)?.abort()
  })

  // Session files: the page hands over the bytes and is handed them back; the place is the person's to pick.
  ipcMain.handle('ambient-live:session-save', (event, request) =>
    fromApp(event.senderFrame?.url) ? sessionFiles.save(request) : null,
  )
  ipcMain.handle('ambient-live:session-open', (event, path) =>
    fromApp(event.senderFrame?.url) ? sessionFiles.open(path) : null,
  )
  ipcMain.handle('ambient-live:session-recent', (event) =>
    fromApp(event.senderFrame?.url) ? sessionFiles.recent() : [],
  )
  // The account: who is signed in, signing in and out, where its cable is, and the page's requests
  // to it, which are the short list in `account.mjs`. The token stays here.
  ipcMain.handle('ambient-live:account', (event, action) =>
    fromApp(event.senderFrame?.url) ? accountAnswer(action) : null,
  )
  ipcMain.handle('ambient-live:account-sign-in', (event, email, password) =>
    fromApp(event.senderFrame?.url) && account ? account.signIn(email, password) : null,
  )
  ipcMain.handle('ambient-live:account-request', (event, request) =>
    fromApp(event.senderFrame?.url) && account ? account.request(request) : null,
  )
  // The watched folder: the page is told its files and asks for one by its key (`serve`); the place is the person's to pick.
  ipcMain.handle('ambient-live:watched-folder', (event, action) =>
    fromApp(event.senderFrame?.url) ? watchedFolderAnswer(action) : null,
  )
  // The folders added under Local: the page is told their files and asks for one by its key (`serve`); the places are the person's to pick.
  ipcMain.handle('ambient-live:local-folders', (event, action, id) =>
    fromApp(event.senderFrame?.url) ? localFoldersAnswer(action, id) : null,
  )
  // The folders added under Pieces: `.ambient` files listed and read by key; the places are the person's to pick.
  ipcMain.handle('ambient-live:session-folders', (event, action, arg) =>
    fromApp(event.senderFrame?.url) ? sessionFoldersAnswer(action, arg) : null,
  )
  // A newer build of the app: how things stand, looking now, restarting into one that has come down,
  // the page it is downloaded from, and whether the app looks by itself. The page is told of every change.
  ipcMain.handle('ambient-live:update', (event, action, value) =>
    fromApp(event.senderFrame?.url) ? updateAnswer(action, value) : null,
  )
  // What the Mac allows the app: how things stand, looking again, asking for the microphone or
  // opening System Settings where it is allowed, and reopening the app. The page is told of every change.
  ipcMain.handle('ambient-live:privacy', (event, action, value) =>
    fromApp(event.senderFrame?.url) ? privacyAnswer(action, value) : null,
  )
  // The person may have been to System Settings: what they allowed there shows when they are back.
  app.on('browser-window-focus', () => void privacy?.look())
  // The file the app was opened with, once: the page asks when it is there to open it.
  ipcMain.handle('ambient-live:session-pending', (event) => {
    if (!fromApp(event.senderFrame?.url)) return null
    pageListens = true
    const file = pendingFile
    pendingFile = null
    return file
  })

  // Restarting into a newer build, which `updater.restart` does for a person who asked. None of
  // this has been run on a Mac, which is the only place it happens; it is written from what
  // Electron says of its updater, and goes in this order:
  //
  //   1. `autoUpdater.quitAndInstall()` says `before-quit-for-update` and closes every window.
  //      It says no `before-quit`: as far as Electron knows the app is not quitting yet.
  //   2. A window whose page listens for its close holds it (`holdCloseForPage`): the page
  //      reads its plug-ins and saves, and the window closes then, FLUSH_TIMEOUT_MS later at most.
  //   3. With the last window gone Electron says `window-all-closed`, on which the app
  //      otherwise quits. Not during a restart: the installer hears of the same and then
  //      writes down that the app is to be started again, and a quit of the shell's own could
  //      end the app before it has. The newer build would still go in; nothing would start it.
  //   4. The installer ends the app as `app.quit()` does. `will-quit` is called off once, as
  //      in any quit, to stop the plug-in host and the bridge, and the app quits again and is
  //      gone. What swaps the builds waits for that, and then starts the newer one.
  //
  // An installer that fails once the windows are closed, or says nothing more at all, would
  // leave the app running with nothing to show, and a second launch would find it there and do
  // nothing. So its `error` ends the app then, and so does RESTART_TIMEOUT_MS without a word.
  //
  // A page that is sending something (a publish, an export being kept) keeps its window when it
  // is closed: its `beforeunload` says no, and Electron says `will-prevent-unload`. Then the
  // restart is off: the window stays, the app is not restarting any more, and the person is told
  // why nothing happened. The newer build is still here. Electron's updater may go on waiting for
  // the windows, and put the build in and start the app when they are next closed; when the app
  // is quit, the build goes in either way.
  let restarting = false
  let restartTimer = null
  if (updater) {
    autoUpdater.on('before-quit-for-update', () => {
      restarting = true
      for (const window of BrowserWindow.getAllWindows()) {
        const contents = window.webContents
        const held = () => {
          if (!restarting) return
          restarting = false
          updater.restartHeld()
        }
        contents.once('will-prevent-unload', held)
        // A window that went, or a restart that ended otherwise, leaves nothing listening.
        window.once('closed', () => contents.removeListener('will-prevent-unload', held))
      }
    })
    autoUpdater.on('error', (error) => {
      console.error(`[update] ${error instanceof Error ? error.message : String(error)}`)
      if (!restarting) return
      // The restart is off. Windows that are still closing end the app as they always do.
      restarting = false
      if (BrowserWindow.getAllWindows().length === 0) app.quit()
    })
  }

  app.on('window-all-closed', () => {
    if (!restarting) {
      app.quit()
      return
    }
    restartTimer = setTimeout(() => app.quit(), RESTART_TIMEOUT_MS)
  })

  let stopping = false
  app.on('will-quit', (event) => {
    clearTimeout(restartTimer)
    // Every window has gone and the app ends: only now is it certain to, so only now is it told to
    // start again. Told any sooner, it would start again whenever it next quit, asked or not.
    // Not while it restarts into a newer build: what puts that in starts the app.
    if (reopening) {
      reopening = false
      if (!restarting) app.relaunch()
    }
    watchedFolder.close()
    localFolders.close()
    sessionFolders.close()
    updater?.close()
    if ((!pluginHost && !bridge && sessionFiles.writing === 0) || stopping) return
    // Let the host close its plug-ins, the bridge tell a waiting agent, and a session that is being
    // saved reach its file, before the app goes.
    stopping = true
    event.preventDefault()
    // Not in the same breath: with no host to stop and nobody on the bridge both are done at once,
    // and Electron takes no quit asked for while this one is still being called off. The app then
    // stayed, with no window, and a second launch found it running and did nothing. Nor for
    // longer than the limit (`quit.mjs`): one of them that never came back would leave it so too.
    void quitWhenDone([() => pluginHost?.stop(), () => bridge?.close(), () => sessionFiles.written()]).then(() => setImmediate(() => app.quit()))
  })

  void app.whenReady().then(async () => {
    if (!existsSync(join(SITE, 'index.html'))) {
      dialog.showErrorBox(
        'Ambient Town',
        PACKAGED
          ? 'This copy of Ambient Town is incomplete: the app itself is missing from it. Download it again.'
          : `The app has not been built: ${join(SITE, 'index.html')} is missing. Run "npm run standalone" and start again.`,
      )
      app.exit(1)
      return
    }
    protocol.handle(SCHEME, serve)
    setMenu()
    allowPermissions()
    signCableIn()
    // Asking a login shell takes a moment; the window does not wait for it.
    void agentKey.look()
    // The folder picked on an earlier launch: reading it takes a moment the window does not wait for either.
    void watchedFolder.start()
    void localFolders.start()
    void sessionFolders.start()
    // Started with a session file among its arguments, as Windows and Linux open one.
    const startedWith = sessionFileAmong(process.argv.slice(1))
    if (startedWith) handOver(startedWith)
    await Promise.all([startHost(), startOutsideBridge()])
    createWindow()
    // A newer build is looked for a little later: the window and the audio come first.
    updater?.start()
    void privacy?.look()
  })
}
