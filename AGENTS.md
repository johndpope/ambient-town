# AGENTS.md

The canonical guide for agents and people working in this repository.
`CLAUDE.md` is a symlink to this file.

## What this is

Ambient Town is an instrument in the browser: painting sound onto a slow
timeline is playing it. The repository, the package and what the app stores
keep its first name, `ambient-live`. [README.md](README.md) says what it does.

- **The Rails app** (`app/`, `config/`, `db/`, `test/`): Rails 8 with Inertia.
  It keeps the accounts and what they save, share and publish.
- **The page** (`app/frontend/`): React and TypeScript, built by Vite. The live
  page is `pages/live/`, the agent's tools are `agent/`, the audio is `audio/`.
- **The engine** is `@kieranklaassen/live-mix`, pinned by commit in
  `package.json` and `package-lock.json`. It brings the audio engine, the kit
  of controls (`/react`) and the plug-in host (`native/host`).
- **`engine/`** is the app's own instrument core in C++, which the engine
  hosts. Its build is committed ([engine/README.md](engine/README.md)).
- **`standalone/`** is the page with no Rails server behind it.
  `npm run standalone` writes it to `standalone/dist`.
- **`desktop/`** is the Mac app: an Electron window on the standalone build,
  with the plug-in host beside it ([desktop/README.md](desktop/README.md)).
- **`bridge/`** is the small program through which an agent in a terminal uses
  the app's tools ([docs/outside-agent.md](docs/outside-agent.md)).

## Local development

Ruby is the version in `.ruby-version`. Node is 22.

```sh
bin/setup                  # gems, npm install, the database, then bin/dev
bin/dev                    # Rails and Vite together (Procfile.dev)

npm run desktop:install    # desktop/package.json's packages, into desktop/node_modules
npm run desktop:host       # the plug-in host (needs CMake and a C++ compiler)
npm run desktop            # builds the page and opens the app
```

## Checks before a merge

Run these yourself. Do not count on CI to have run them.

- `npm run check` checks types and nothing else: `app/frontend` and
  `standalone` (`tsconfig.app.json`), then the five `vite.*.ts` files in the
  root (`tsconfig.node.json`). It leaves out every `*.test.ts` and `*.test.tsx`
  under `app/frontend`, every `.mjs` in `desktop/` and `bridge/`, and
  `vitest.config.ts`. It runs no test.
- `npm test` is the whole front-end suite: `app/frontend`, `standalone` and
  `bridge` (`vitest.config.ts`). `npx vitest run app/frontend` leaves out nine
  files, four in `standalone/` and five in `bridge/`. Vitest checks no types.
- `bin/rails test` runs the Rails tests. `bin/rails db:test:prepare test` prepares the database too.
- `bin/rubocop` checks the Ruby's style. `bin/ci` runs it with the gem audit,
  Brakeman, the Rails tests and the seeds (`config/ci.rb`), and none of the
  npm checks.
- `npm run standalone` builds the page without Rails, which the desktop app
  shows. It is a build and runs no test.
- `npm run desktop:test` runs the files listed in `desktop/package.json` with
  `node --test`. Every file but `test/desktop.test.mjs` is plain Node. That one
  launches the real app: it needs Electron's binary, a display, the standalone
  build and the plug-in host built with `--test-plugins`. Each group of tests
  in it is skipped when what it needs was not built, so read what was skipped.
  It does not look for Electron's binary
  ([what to do](docs/solutions/electrons-binary-is-missing-after-an-install.md)).
  With no screen: `xvfb-run -a -s "-screen 0 1920x1080x24" npm run desktop:test`.
  Each plain Node file has a three-minute limit. The launch file then runs
  on its own, with three minutes per suite and forty minutes for the full
  sequence of launches.
- `script/test-engine` runs the native tests of `engine/`.

Judge a whole run by its exit code, not by its count of passed tests
([why](docs/solutions/a-whole-test-run-can-pass-every-test-and-exit-1.md)).

## The rules every change keeps

Read the doc named beside a group before changing its area.

**Agent native** ([agent-native](docs/agent-native.md))

- Everything a person can do in the app has an agent tool, or a row that says
  why only a person can. A new control needs what it calls on the `AgentHost`,
  its tool under `app/frontend/agent/tools/`, and a row in each of `coverage.ts`
  and `station-routes.ts` in `app/frontend/agent/`. `npm test` fails a tool
  that no row names, a row whose tool is gone, and a tool with no station row.
- Then run `UPDATE_DOCS=1 npx vitest run app/frontend/agent/coverage.test.ts`.
  It writes the summary, the matrix and the list of tools in
  `docs/agent-native.md`, between their `start` and `end` marks. Never edit
  those by hand. The prose around them is written by hand.
- Add nothing to `DIRECT_TOOLS` (`app/frontend/agent/window-tools.ts`). A test
  keeps what the model is sent to forty tools with `use_tool`, and to less
  than 70,000 characters as JSON. A name goes on only when another comes off.
- The landing page's lists and numbers (`app/frontend/pages/welcome/copy.ts`)
  are held to the code by `app/frontend/test/welcome-copy.test.ts`.
  `COUNTS.toolsOver` is the highest ten below the number of tools. When a new
  tool passes a ten, the test says which number to write.

**Info view** ([info-view](docs/info-view.md))

- Every control carries an info entry of its own: `infoProps(title, text)`, or
  the `info` prop of the kit's controls. A tooltip does not count.
- A component test ends with `expect(undescribedControls(container)).toEqual([])`
  in each state that shows different controls.

**Front-end tests**

- A component test is a `.test.tsx` in `app/frontend/test/`, with
  `// @vitest-environment jsdom` at its top. A test fails one left under
  `pages/`, where the page build would take it in. A file that runs long with
  no real wait gives the event loop a turn after each test.

**Desktop shell** ([desktop/README.md](desktop/README.md), [cloud-sync](docs/cloud-sync.md), [stations](docs/stations.md))

- Only `desktop/main.mjs` and `desktop/preload.cjs` import `electron`. The
  shell's other modules know nothing of Electron: the dialog or the panel one
  needs is handed in, and `node --test` covers it.
- `main.mjs` itself is tested in plain Node, under the stand-in in
  `desktop/test/electron-stand-in.mjs`. Where the shell leans on something
  Electron does, the stand-in models it
  ([an example](docs/solutions/a-quit-asked-while-one-is-being-called-off-is-not-taken.md)).
- The page is never handed the account's token. The shell makes the requests
  (`desktop/account.mjs`), the page may ask only for the short list there, and
  the shell adds the sign-in to the page's socket by itself.
- A file a module of `desktop/` writes while the app runs is written whole:
  `writeWholeSync`, `writeWhole` or `keepJsonSync` in `desktop/whole-file.mjs`,
  and no other way
  ([why](docs/solutions/a-kept-file-could-be-left-half-written.md)). The
  bridge's own file is written by `bridge/state.mjs`.
- What the shell must finish before the app goes is in the list handed to
  `quitWhenDone` (`desktop/quit.mjs`), which waits for it and never longer
  than its limit: the plug-in host, the bridge, a session being saved.
- A packaged app shows the page and starts the plug-in host it carries. It
  reads no `AMBIENT_LIVE_SITE` and no `AMBIENT_LIVE_PLUGIN_HOST`.
- The preload and `main.mjs` name the same channels, and no other file names
  one.
- A new test file is added to the `test` script in `desktop/package.json`,
  which is a list kept by hand.
- `desktop/test/shell-holds.test.mjs` holds the first rule of this group, the
  whole-file rule, the packaged app's two variables, the channels and the
  list of tests, by reading the files of `desktop/` itself.

**Rails**

- A test that calls the app directly closes the body of the answer, as a web
  server does (`handshake` in `test/integration/cable_origin_test.rb`). A
  request left open is ended by the next one, in the middle of another test.

**The engine's pin**

- `node_modules` is not in the repository. A change to the engine, the kit or
  the plug-in host is made in the live-mix repository, and here the pin moves.
- When the pin moves, run `npm run desktop:host` again
  ([desktop/README.md](desktop/README.md)). Renders kept in the browser carry
  the pin and are thrown away when it changes (`vite.live-mix-ref.ts`).

**Secrets and honesty**

- No secret is in the repository. `.gitignore` keeps out `.env*`, the
  credentials' key files, `.kamal/deploy.env`, `.kamal/secrets` and
  `desktop/signing.json`. The keys and tokens in the desktop tests are made up.
- A doc says what ran, where, and what has not been tried, as "What has been
  checked, and where" does in [desktop/README.md](desktop/README.md). Keep
  doing so, and change the sentence in the change that proves it.

**Stem separation (`stem-fission` `v1-Large`)**

- Going forward, use Meta [`facebookresearch/stem-fission`](https://github.com/facebookresearch/stem-fission)
  (`v1-Large@high`, MIT) instead of plain `htdemucs` / Demucs whenever separating
  audio stems for Ambient Town sessions or album kits.
- Isolated venv: `/run/media/johndpope/1TB/song-harness-lab/venvs/stem-fission/bin/python`
  (`torch 2.16.0+cu132`, CUDA sm_120); weights cached in
  `/run/media/johndpope/1TB/song-harness-lab/models/stem-fission` (`v1-Large`,
  ~3.9 GB).
- Prefer `song_harness.stem_fission_local.separate_hybrid_6stem` (`stem_fission_6s`,
  now `song-harness`'s `DEFAULT_SEPARATOR`: `v1-Large` for `vocals`/`drums`/`bass`/residual
  + `BS-Roformer-SW` on the residual only for `piano`/`guitar` with exact algebraic
  conservation) when 6-stem packs are needed, or `stem_fission_local.separate` for
  4-stem splits. On `song-harness`'s 6-case benchmark (`seed=7`, RTX 5090),
  `stem_fission_6s` beat `BS-Roformer-SW` (`0.3920` vs `0.3900`, `5/6` wins;
  mean SI-SDR **`-0.06` vs `-5.04 dB`**, `+4.97 dB`) and `htdemucs` (`0.2825`, `-11.55 dB`).

**Reporting style**

- Highlight positive results, verified wins, and passing gates with clear
  emojis: `✅` passed/verified, `📈` metric lift, `🎯` target/recovery hit,
  `🏆` new best/selected winner, `🚀` breakthrough/launched. Keep
  failures/regressions plain and factual.

## Contributing from outside

Before starting work here, read `welcome` in compound.yaml
on the main branch. If your kind of work is
not listed there, stop.

Work that a teammate asked you for directly is not from outside.

## Git

External contributors open a pull request on a branch per `compound.yaml`.

Maintainers with push access work on a branch, and when the work is done, merge
it into `main` directly. Commit nothing to `main` directly. The live site
follows `main` within the hour, so a merge goes live: run the checks above,
the tests and `npm run standalone` among them, and merge only when they pass.
Fetch `main` just before and bring it into the branch if it moved.

A commit's subject is a plain sentence about what the app does now, such as
"A stroke shows the pass that sounds". It has no `feat:` or `fix:` in front.

## Documented knowledge

- **[docs/](docs/)**: one doc for each feature, under the feature's name.
- **[docs/plans/](docs/plans/)**: the dated plans.
- **[docs/solutions/](docs/solutions/README.md)**: dated write-ups of solved problems.
- **[desktop/README.md](desktop/README.md)**: the Mac app, and what has been checked.
- **[docs/desktop-download.md](docs/desktop-download.md)**: building, signing and publishing it.
- **[DEPLOYING.md](DEPLOYING.md)**: the server.
