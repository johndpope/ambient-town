// Runs in the page before its own scripts, in the desktop app only. It tells
// the page where the plug-in host listens: `liveMixHost` is the name live-mix
// looks for (`findNativeHost`), and with it the page shows its Plug-ins tab.
// `ambientLiveBridge` is where the outside-agent bridge listens (`bridge/`).
// It also lets the page finish its last save before the window closes,
// ask the agent window's model through the shell, which holds the key, and
// save a session to a file on disk and open one, in a place the person picks,
// and sign in to the account, ask it for saved sessions, and learn where its
// cable is, for the page's line to the account's other stations, and have a
// folder of recordings watched, whose files are then among its Local sounds,
// and have folders of sounds added that stay listed there from launch to
// launch, and learn of a newer build of the app, and restart into one, and,
// on a Mac, learn what the Mac allows the app, ask for it, and reopen the app.
// CommonJS because a sandboxed preload script cannot be a module.

const { contextBridge, ipcRenderer } = require('electron')

const desktop = ipcRenderer.sendSync('ambient-live:desktop')
// How many listeners the page has for the window closing; the shell waits while there is one.
let closeListeners = 0

if (desktop) {
  if (desktop.host) {
    contextBridge.exposeInMainWorld('liveMixHost', {
      url: desktop.host.url,
      token: desktop.host.token,
    })
  }
  if (desktop.bridge) {
    contextBridge.exposeInMainWorld('ambientLiveBridge', { url: desktop.bridge.url })
  }
  contextBridge.exposeInMainWorld('ambientLiveDesktop', {
    platform: process.platform,
    // Why there are no plug-ins, when the host is not running.
    pluginHostError: desktop.pluginHostError,
    // The only folders a scan looks in, when the shell was given some.
    pluginFolders: desktop.pluginFolders ?? null,
    // "plain" when a new piece is to be the plain one and not drawn a start.
    start: desktop.start ?? null,
    // What the app's processes, the plug-in host and the computer take of the
    // processor and of memory, as the system counts them; a page cannot see
    // that. Shares of the processor are since the last call.
    metrics: () => ipcRenderer.invoke('ambient-live:metrics'),
    // The agent window's model, asked from the shell with an API key it found
    // on this machine. The key never comes here: `key` answers with where it
    // came from and how it ends, for `status`, `look` (look again),
    // `automatic` and `manual` (whether the shell looks by itself),
    // `clipboard` (keep the key that was copied) and `forget`. Signed in, the
    // account can keep that key for the agent on the website, and the shell
    // sends it: `account` asks the server what the account keeps, `send`
    // gives it the key in use, `forget-account` has it forget, and
    // `clipboard` sends the key it kept as well. Every answer says in
    // `account` whether the account keeps a key and how it ends, as far as
    // the shell has asked, and in `accountFailed` why the account did not do
    // what was asked. `model` picks the model asked, by its name, and answers
    // as `key` does. `turn` is one request to the model under an id of the
    // page's choosing, and `stop` ends the one with that id.
    agent: {
      key: (action) => ipcRenderer.invoke('ambient-live:agent-key', action),
      model: (id) => ipcRenderer.invoke('ambient-live:agent-model', id),
      turn: (id, request) => ipcRenderer.invoke('ambient-live:agent-turn', id, request),
      stop: (id) => ipcRenderer.send('ambient-live:agent-stop', id),
    },
    // Session files. `save` writes `bytes` over the file at `path`, when that
    // is one the person picked before, else where they pick in the system's
    // Save dialog, which starts on `name`. `open` reads the file at `path`
    // (one picked before), or the one they pick. Each answers with the file's
    // path and the session's name (and `open` with its bytes), `{ error }`
    // in words for the person, or null when they cancel. `recent` lists the
    // files saved or opened lately.
    files: {
      save: (request) => ipcRenderer.invoke('ambient-live:session-save', request),
      open: (path) => ipcRenderer.invoke('ambient-live:session-open', path),
      recent: () => ipcRenderer.invoke('ambient-live:session-recent'),
    },
    // The account, where there is a server to sign in to: the Rails app that
    // keeps saved sessions. `status` says the server's name, whether it has
    // ever answered and who is signed in (`account`: their `email`, the
    // `name` other people see and an `id` that is not the address, each null
    // where the server has said none, and whether the account `invites`);
    // `look` asks the server first. `signIn` answers `{ account }`, the same
    // four, or `{ error, status }`; `signOut` as `status`. `request` is one
    // request (`method`, `path`, and `json` or `form`) for saved sessions and
    // their audio, who a session is shared with and a copy of it, the
    // account's name or the invitations to the site, and answers
    // `{ status, type, body }`. The shell adds the sign-in: the token never
    // comes here, and nothing else on the server can be asked for. `cable`
    // answers where the page opens its socket to the account's other stations
    // (`wss://…/cable`), or null while nobody is signed in. The page opens
    // that socket itself, and the shell adds the sign-in to its handshake.
    ...(desktop.account
      ? {
          account: {
            status: () => ipcRenderer.invoke('ambient-live:account', 'status'),
            look: () => ipcRenderer.invoke('ambient-live:account', 'look'),
            signIn: (email, password) => ipcRenderer.invoke('ambient-live:account-sign-in', email, password),
            signOut: () => ipcRenderer.invoke('ambient-live:account', 'sign-out'),
            request: (request) => ipcRenderer.invoke('ambient-live:account-request', request),
            cable: () => ipcRenderer.invoke('ambient-live:account', 'cable'),
          },
        }
      : {}),
    // The watched folder: one the person picks in the system's folder panel,
    // whose audio files the page then lists under Local by itself. Each of
    // these answers with what it is called and where it is (`folder`, null
    // while none is watched), its audio files (`files`: each with the `key`
    // its bytes are fetched by, at /watched-folder/<key>, the `name` it goes
    // by, the names it went by before, its size and when it was last
    // written), `error` in words for the person when it cannot be read, and
    // how many files were `more` than are listed. `choose` shows the panel
    // and answers null when the person closes it; `forget` stops watching;
    // `look` reads the folder again. `onChange` hears of every change, and
    // returns the function that stops listening.
    ...(desktop.watchedFolder
      ? {
          watchedFolder: {
            status: () => ipcRenderer.invoke('ambient-live:watched-folder', 'status'),
            choose: () => ipcRenderer.invoke('ambient-live:watched-folder', 'choose'),
            forget: () => ipcRenderer.invoke('ambient-live:watched-folder', 'forget'),
            look: () => ipcRenderer.invoke('ambient-live:watched-folder', 'look'),
            onChange: (listener) => {
              const hear = (_event, status) => listener(status)
              ipcRenderer.on('ambient-live:watched-folder', hear)
              return () => ipcRenderer.removeListener('ambient-live:watched-folder', hear)
            },
          },
        }
      : {}),
    // The folders added under Local: each one the person picks in the
    // system's folder panel, whose audio files the page then lists under
    // Local by itself, under the folder, on every launch. Each of these
    // answers with the `folders` in the order they were added: each with its
    // `id`, what it is called (`name`), where it is (`path`), its audio
    // `files` (as the watched folder's, each under its name beneath the
    // folder), `error` in words for the person when it cannot be read, and
    // how many files were `more` than are listed. `add` shows the panel and
    // answers null when the person closes it, else with the id of the
    // folder under `added` (or `error` when no more are kept); `remove`
    // takes the folder of an id off the list, and nothing in it is touched;
    // `look` reads them again, or the one of an id. `onChange` hears of
    // every change, and returns the function that stops listening.
    ...(desktop.localFolders
      ? {
          localFolders: {
            status: () => ipcRenderer.invoke('ambient-live:local-folders', 'status'),
            add: () => ipcRenderer.invoke('ambient-live:local-folders', 'add'),
            remove: (id) => ipcRenderer.invoke('ambient-live:local-folders', 'remove', id),
            look: (id) => ipcRenderer.invoke('ambient-live:local-folders', 'look', id),
            onChange: (listener) => {
              const hear = (_event, status) => listener(status)
              ipcRenderer.on('ambient-live:local-folders', hear)
              return () => ipcRenderer.removeListener('ambient-live:local-folders', hear)
            },
          },
        }
      : {}),
    // The folders added under Pieces: `.ambient` session files listed under the folder they came from,
    // kept from launch to launch, and read by key when opened.
    ...(desktop.sessionFolders
      ? {
          sessionFolders: {
            status: () => ipcRenderer.invoke('ambient-live:session-folders', 'status'),
            add: () => ipcRenderer.invoke('ambient-live:session-folders', 'add'),
            remove: (id) => ipcRenderer.invoke('ambient-live:session-folders', 'remove', id),
            look: (id) => ipcRenderer.invoke('ambient-live:session-folders', 'look', id),
            read: (key) => ipcRenderer.invoke('ambient-live:session-folders', 'read', key),
            onChange: (listener) => {
              const hear = (_event, status) => listener(status)
              ipcRenderer.on('ambient-live:session-folders', hear)
              return () => ipcRenderer.removeListener('ambient-live:session-folders', hear)
            },
          },
        }
      : {}),
    // A newer build of the app, where this copy looks for one: a packaged
    // app with a server to ask. Each of these answers with what this copy is
    // (`current`: its `version`, the first seven characters of its `commit`
    // or null, and `builtAt`), whether a newer build can be put in from here
    // (`canInstall`: a copy signed with a Developer ID, on a Mac), whether
    // the app looks by itself (`automatic`), how things stand (`state`:
    // `idle` before the first look, `checking`, `current` when there is
    // nothing newer, `available` when there is and the person is to get it
    // themselves, `downloading`, and `ready` once it has come down and goes
    // in when the app next quits), the newer build (`update`: its `version`,
    // `commit`, `publishedAt`, the `page` it is downloaded from, and whether
    // it is `needed`, which says this copy no longer pairs with the site),
    // `error` in words for the person when a look they asked for or the
    // download did not go through, and when the site last answered
    // (`checkedAt`). `check` asks the site now and answers once it has, not
    // when a download ends. `restart` quits, puts the newer build in and
    // starts it, when the state is `ready`, and does nothing otherwise.
    // `page` opens the page the newer build is downloaded from, in the
    // browser. `automatic` has the app look by itself, or not (`on`), from
    // then on and at the next launch. `onChange` hears of every change, and
    // returns the function that stops listening.
    ...(desktop.update
      ? {
          update: {
            status: () => ipcRenderer.invoke('ambient-live:update', 'status'),
            check: () => ipcRenderer.invoke('ambient-live:update', 'check'),
            restart: () => ipcRenderer.invoke('ambient-live:update', 'restart'),
            page: () => ipcRenderer.invoke('ambient-live:update', 'page'),
            automatic: (on) => ipcRenderer.invoke('ambient-live:update', 'automatic', on === true),
            onChange: (listener) => {
              const hear = (_event, status) => listener(status)
              ipcRenderer.on('ambient-live:update', hear)
              return () => ipcRenderer.removeListener('ambient-live:update', hear)
            },
          },
        }
      : {}),
    // What the Mac keeps the app from until its owner allows it, on a Mac
    // only. Each of these answers with how the `microphone` stands
    // (`allowed`, `refused`, `unasked` while the Mac has not asked the person
    // yet, `managed` when whoever manages the Mac keeps it off, `unknown`),
    // how the folders a Mac keeps apps out of stand, which is Full Disk
    // Access (`files`: `allowed`, `refused`, or `unknown` while the app has
    // had no cause to look), and `error` in words for the person when what
    // was last asked here did not happen. `look` reads both again. `ask`
    // does what can be done about one (`microphone` or `files`): the Mac
    // asks the person for a microphone it has not asked for yet, and System
    // Settings opens where anything else is switched on. `reopen` quits the
    // app and starts it again, which is when what was switched on is the
    // app's. `onChange` hears of every change, and returns the function that
    // stops listening.
    ...(desktop.privacy
      ? {
          privacy: {
            status: () => ipcRenderer.invoke('ambient-live:privacy', 'status'),
            look: () => ipcRenderer.invoke('ambient-live:privacy', 'look'),
            ask: (permission) => ipcRenderer.invoke('ambient-live:privacy', 'ask', permission),
            reopen: () => ipcRenderer.invoke('ambient-live:privacy', 'reopen'),
            onChange: (listener) => {
              const hear = (_event, status) => listener(status)
              ipcRenderer.on('ambient-live:privacy', hear)
              return () => ipcRenderer.removeListener('ambient-live:privacy', hear)
            },
          },
        }
      : {}),
    // What the File menu asks of the page (`{ action }`: new, open, save,
    // save-as, and for the account sign-in, open-account, save-account,
    // sign-out), what the app's own menu asks of it (`{ action: 'updates' }`,
    // "Check for Updates…": open Settings where the newer build is told of,
    // and look now) and a file to open (`{ action: 'open-file', path }`): one
    // picked under Open Recent, or one the app was opened with. Returns the
    // function that stops listening.
    onFileRequest: (listener) => {
      const hear = (_event, request) => listener(request)
      ipcRenderer.on('ambient-live:file-request', hear)
      // A file the app was started with waited for a page to hear of it.
      ipcRenderer
        .invoke('ambient-live:session-pending')
        .then((path) => {
          if (path) listener({ action: 'open-file', path })
        })
        .catch(() => {})
      return () => ipcRenderer.removeListener('ambient-live:file-request', hear)
    },
    // The window is about to close and waits for `listener` (a few seconds at
    // most): the page's last chance to read its plug-ins and save. Returns
    // the function that stops listening.
    onBeforeClose: (listener) => {
      const flush = () => {
        Promise.resolve()
          .then(listener)
          .catch(() => {})
          .finally(() => ipcRenderer.send('ambient-live:flushed'))
      }
      ipcRenderer.on('ambient-live:flush', flush)
      closeListeners += 1
      ipcRenderer.send('ambient-live:flushes', true)
      let listening = true
      return () => {
        if (!listening) return
        listening = false
        ipcRenderer.removeListener('ambient-live:flush', flush)
        closeListeners -= 1
        ipcRenderer.send('ambient-live:flushes', closeListeners > 0)
      }
    },
  })
}
