# Agent native

Everything a person can do in Ambient Town, an agent can do too, through the
same code paths. There is an agent pane in the app to ask for things in
words, and the same tools are open to an agent that drives the page from
outside, such as Codex.

The pane docks at the right of the field and is sized by its divider; Float
pops it out as a window, Dock puts it back, and the choice is remembered.
Each tool call is a step in it. A step that left something in the
arrangement's history has Undo, which takes back that step and every change
made after it, since the history is one line. While the agent works the pane
says which step it is on, with Stop beside it; the model never says how many
steps are to come, so there is no total.

<!-- summary:start -->

523 things a person can do: 510 an agent can do too, through 259 tools, and 13 only a person can.

<!-- summary:end -->

The matrix further down lists them all. A test holds it to the code: a tool
no row names, a row naming a tool that is gone, or a table here that no longer
matches fails `npm test`.

## Four ways in, one set of tools

| Way in | Who it is for | What it needs |
|---|---|---|
| The agent window (header, **Agent**) | The person, asking in words | The Rails app and a model key (below) |
| The bridge (MCP on this machine) | An agent outside the app: Claude Code or Codex in a terminal | One line run once in a terminal; in a browser, `npm run bridge` and Settings, Outside agent, On ([`outside-agent.md`](outside-agent.md)) |
| WebMCP (`navigator.modelContext`) | An agent built into the browser, or one that speaks WebMCP | A browser that has WebMCP; nothing to set up in the app |
| `window.ambientLive` | An agent that drives the page by script: Playwright, a devtools console | Nothing |

All four call `runTool` (`app/frontend/agent/run.ts`). A call is checked
against the tool's JSON Schema, run, and shown as a row in the agent window
with who made it, so nothing an agent does is silent. An agent that comes
over the bridge is shown by the name it gave.

An agent does not have to paint to suggest. `propose_strokes` puts strokes on
the field as ghosts: they do not sound and are not saved until the person
keeps them by painting over them, and the eraser drops them. The agent reads
the answer with `list_proposals`. [`outside-agent.md`](outside-agent.md) has
the whole of it.

```js
// In any page that has Ambient Town open:
window.ambientLive.guide()                    // what the app is and how to work in it
window.ambientLive.tools()                    // every tool, with the schema of its arguments
window.ambientLive.state()                    // the session now
await window.ambientLive.call('create_sound', {
  name: 'Glass pad',
  instrument: { deviceId: 'sine' },
  notes: [{ note: 57, atSec: 0, durSec: 6 }, { note: 64, atSec: 0, durSec: 6 }],
  effects: [{ deviceId: 'hall-reverb' }],
  durationSec: 8,
  loop: true,
})                                            // { ok: true, result: { soundId, kind, level, … } }
```

`call` never rejects: a refusal comes back as `{ ok: false, error }` with a
sentence that says what to do instead.

## A few tools sent, every tool reached

There is a tool for everything a person can do, and the list grows with every
control. The agent window does not send them all to its model. Sent whole, the
definitions were a hundred and fifty thousand characters with every message,
and when the list reached one more than the desktop app would carry, the
agent there answered every message with "Tools can be at most 128".

So the model is handed a fixed few tools outright (`agent/window-tools.ts`,
`DIRECT_TOOLS`): what looking, making a sound, painting it and shaping it
take. Two of them reach all the others:

- `find_tools` looks tools up. With a query it searches each tool's name,
  title and description and the rows of the matrix below that name it, so the
  person's own words for a thing find its tool ("export an mp3", "map a midi
  knob"); the best few come back in full, with the JSON Schema of their
  arguments. With names it hands over exactly those. With neither it lists
  every tool by area.
- `use_tool` runs any tool by name, with its arguments. It is that tool that
  runs: the row in the agent pane, its undo and its answer are the tool's own.
  Arguments that do not fit are refused with what the tool takes.

The guide still names every tool with a few words on each, so the model knows
what there is before it looks anything up. What it is sent no longer grows
with the app, and there is still nothing a person can do that it cannot.

An agent from outside is handed every tool as before: over the bridge, WebMCP
and `window.ambientLive` the list is whole, and `find_tools` is in it for an
agent that would rather search than read.

## Listening: an agent's ears are numbers

No sound reaches a model, and an agent that says "I can't hear this" is of no
use to someone shaping a sound. So it listens the only way it can: `listen`
plays the piece for a few seconds and measures what comes out, from ears that
are taps and never in the path that is heard.

- **What it listens to.** The master (the default), one painted sound as it
  reaches the master, the keys (with `notes` it plays a phrase on them first),
  or the live input.
- **What comes back.** Level (peak, true peak, average, the loudest and the
  quietest 400 ms, LUFS), the spectrum in seven bands with where the weight
  is, the pitches that stand out (each with its note, how many cents it is
  off, and whether that note is in the piece's key), stereo width,
  correlation and balance, and the level step by step over the stretch.
- **The chain.** For the channel it listens to: the level and brightness
  going into the effects and coming out of each, so what each effect did is a
  number, and what each effect's own display read over the stretch (a
  compressor's gain reduction, where an LFO stands), lowest, highest and
  average. Readings that are one row of a display (band 1 to 8) come back
  as one list of their averages; one that is a point of a picture is left out.
- **The master's channels.** On the master, one line for every channel that
  plays under it, the loudest first: which sound is the loud one, and where
  in the spectrum it sits.
- **What changed.** A second listen to the same channel says what moved
  since the first, so the agent works as a person at the desk does: listen,
  change one thing, listen to the same stretch, keep it or undo. Less than
  half a decibel, or a decibel in the peak or in one band, is the same
  reading: one painted sound reads the same to the tenth each time, and the
  master of a piece nobody touched a few tenths apart, where its reverb moves
  and its limiter rides the level.

The timeline is played for it as the person's Play would, and put back where
it stood, in the pass it stood in; a take that is being recorded is left
alone, and so is a timeline someone stopped, paused, moved the playhead of or
began a take on meanwhile, which the answer says. Nothing is put back for
them: where the listen had started the timeline from a place it put the
playhead at, the answer says where that was and where the playhead was last
put before. With the loop off a listen that runs into the end says where the
piece ended. The ears run a moment before the stretch and what sounded right
before it is read with it, so a sound that was going is not cut where the
stretch begins, and a hit on its first frame counts in full. Of a playhead
moved while the piece played, nothing the timeline sounded before the jump is
read: that is another place of the piece (listened to on their own channels,
the keys and the live input play on through a jump and are kept). The ears
run before the timeline starts and the stretch begins on a frame counted from
where the timeline was pinned to the audio clock, so two listens from the
same second read the same stretch.

Where it is told where to listen from (`fromSec`) and the loop has room
before that place, the timeline is played into it from up to a second before
(`timeline.leadInSec`), and the stretch begins where the timeline reaches the
place. Started from standing still on the place itself, a sound that plays
for the first time comes in a moment late, and the first listen read a gap
the second did not. Played into, the sound is in and the effects have what
came before, as when the piece comes to that place. Nothing leads in at the
loop's start, or at a loop brace's: the pass before is other music, or none,
so a listen from there starts as a Play does. Told no place, it plays from
where the timeline stands and moves the playhead nowhere to do so, so whoever
stops the piece meanwhile has it where they left it. A listen that started
the timeline on the place itself from standing still and one that did not,
where a lead-in played into the place or the piece already played, are not
like with like: `change` says so where the last listen and this one differ in
that. An effect's readings are taken over the stretch, not over the lead-in.

The master's limiter finds the piece's level as the piece plays, most of all
the first time after something is painted, and adds less as it does; it gives
way as the mix gets louder, too. That is the piece and not a fault of the
ears, so it is read as it is: where what the limiter added moved between two
listens and a level moved with it, `change.limiter` says by how much. That
much is the limiter's own gain, and the level going into the effects
(`chain.in`) is the mix before it. Where its Auto gain was set otherwise
between the two, that is the change itself and the line is left out.

One listen runs at a time. Nothing of the sound is kept. `get_sound` with
`analyze` reads the same spectrum of a sound by itself: what a sample is
tuned to, before it is painted.

It measures and does not judge. The guide tells the agent to say what it
measured in a few plain words, and to leave whether it is beautiful to the
person's ears.

## Asking from Find

Find (Mod+K) is the list of everything the app does by name. What is typed
there and is no command's name goes to the agent, without its window:

- With anything typed, the list has a row **Ask the agent**. When no command
  has that name it is the first row, and lit, so Enter sends the words; the
  rows that only say where a thing is done follow it, since a sentence
  nearly always shares its words with one of them. When a command has that
  name the row is the last, and Enter does the command as before. Mod+Enter
  sends the words from any row.
- The list closes and the agent pane stays as it is: shut, it stays shut.
  The words are a message of the same conversation, with a brief saying
  where they came from (`pages/live/find-ask.ts`): do it rather than propose
  it, do not ask back, leave alone what no undo brings back, and end with
  one short sentence.
- The status bar says the rest, where its hint is
  (`pages/live/agent-line.tsx`): the step the agent is on, with **Stop**,
  then its last sentence. If it changed the piece the line lights once and
  has **Undo**, which takes back all it changed in one press (and, the
  history being one line, anything changed after). A press on the line opens
  the pane, where every step is. The line goes with its close cell, or by
  itself when the piece is next changed. On a small screen and in focus
  mode, which have no status bar, it is one of the top bar's notes.
- **Stop the agent** is a command of Find too, for a hand on the keys.
- While the agent is at work on something else the row says so and waits.
  Where it has no model (the static build, signed out, no key) the row says
  why, and keeps to the end of the list; where a key is what is missing,
  Enter on it opens the settings. A row Enter can do nothing with is never
  lit: with the arrows on it, it has a bar of the accent at its start and
  its reason is read whole.

No model has answered Find but a scripted stand-in
(`app/frontend/test/find-ask.test.tsx`).

## Where it runs

| | Agent window chat | The bridge | WebMCP and `window.ambientLive` |
|---|---|---|---|
| The Rails app (`bin/dev`) | Yes, once a key is set | Yes, with `npm run bridge` | Yes |
| The static build (`npm run standalone`, GitHub Pages) | No: there is no server to reach a model through. The window says so. | Yes, with `npm run bridge` (and `--origin` for a copy not served from this machine) | Yes |
| The desktop app (`npm run desktop`) | Yes, once the app has a key: it looks for one on the machine | Yes: the app runs the bridge | Yes, plug-in tools included |

## Stations: an agent on a remote

With the account open in more than one place, each open copy is a station.
One plays and is the main station. A station in control mode, a remote, is
silent: it shows the main station's piece and sends what is pressed on it
there. An agent has the stations as two tools and a part of the state:

- `get_stations` lists them and says which is the main station.
- `set_station` switches this one: `mode: "control"` makes it a remote,
  `mode: "alone"` plays here again on its own piece, and with no arguments it
  reports. On a main station that has remotes it refuses until the person has
  said yes, and is then called again with `confirmed: true`.
- `get_state` has `station`: the mode, the role, this station's name, the main
  station's name and where what is done here is heard, with one hint for the
  situation the station is in.

From a script in a signed-in page:

```js
await window.ambientLive.call('get_stations')
await window.ambientLive.call('set_station', { mode: 'control' })
await window.ambientLive.call('set_station', { mode: 'alone' })
window.ambientLive.state().station
```

On a remote every tool does one of three things, and one table says which
(`agent/station-routes.ts`); `runTool` asks it before anything is asked of an
audio engine the remote does not have.

| Route | What happens | Which tools |
|---|---|---|
| here | Runs on this station, against the piece it follows. An edit is handed to the main station like one made by hand, and the answer waits until the main station has it, three seconds at most | Edits to the piece, reading it, the view, the stations |
| main | Sent to the main station, run there, and answered with what it answered | What sounds, moves the transport, reads the engine, steps the history or performs |
| refuse | Not done from a remote: a sentence names the main station and says what to do instead | Sessions, export, uploads, recording, Keep, live input, the mixer, instruments and effects, making sounds, the audio output and plug-ins |

The main station runs for another station only what the table sends to it,
so a call put on the line by hand for anything else is refused there too. A
call an agent made on a remote that the main station ran is a step in the
main station's agent pane under that station's name; an edit the agent made
on the remote itself arrives as an edit and is listed on the remote alone,
and what a person pressed on a remote is not listed. The remote's hint in
`get_state` names what is refused from it, in a list made from the same
table.

What a remote's `get_state` says of the sound, the transport, the history and
unsaved changes is the main station's, as its status last said it. What the
main station does not send is left out, and a hint names it. No tool on a
remote tells an agent to start audio: there is none there to start.

A remote paints the sounds its main station can play. A sound kept in this
browser alone (made here, a take, a local file) is refused with a sentence,
and `list_sounds` leaves it out. A new stroke takes its sound as listed,
whatever Vary is set to, and `set_brush` says so when it is given `vary`
there.

The steps of a call are counted in the main station's history, so a step in
a remote's agent pane has no Undo of its own: Undo in the top bar takes the
main station's last step back. It has none after Play here either, when the
station's own piece is back on the field.

An agent is told when another piece takes the field under it: the station
entered or left control mode, or follows another main station.

- In the agent window, the calls of a message that were still to run are not
  run, whether the switch came while the model was writing or while one of
  its calls ran (`agent/chat.ts`). They were meant for the piece that was on
  the field, and each answers with a sentence that says so.
- An agent from outside (the bridge, WebMCP, `window.ambientLive`) has its
  next call that changes something refused with the same sentence, once,
  and the call after that runs (`runTool`). Each agent is told for itself,
  an agent over the bridge by the name it gave. A call that only reads is
  never refused, an agent's first call has no piece behind it to be wrong
  about, and a switch the agent made itself with `set_station` is no
  surprise to it. Nor is one it has read of since: `get_state` and
  `get_stations` say where the station stands, and after either the next
  call runs.

What an agent changes counts as something done on the station, as a press of
the person's does. A browser remembered as a remote enters control mode by
itself when a station starts to play, but only while nothing was done on it;
after a tool call that changed something, the person is offered control mode
instead, and the piece the agent worked on stays on the field. A call that
only read, or that came to nothing, does not count.

## A shared piece: what an agent may do

A saved session can be shared with another person, and theirs with this
account. There is one copy of a shared piece for everyone, and no earlier
version is kept. An agent does what the person's controls do:

- `set_account_name` reads and changes the name other people are shown in
  place of the account's address. `invite_person` lists, makes and cancels
  the invitations accounts are made by, for the site's owner alone. The
  screen holds one invitation's address at a time: while its note is up,
  `invite_person` makes none for another address, until the person has
  copied the address or put the note away.
- `share_session` lists who a session is shared with, shares it with an
  address, and ends a share with `shared: false`. On someone else's piece
  `shared: false` takes it off this account's own list, and nothing else is
  taken there. `copy_shared_session` makes a session of the account's own
  from one that is shared with it.
- `list_saved_sessions` has the pieces shared with the account under
  `sharedWithYou`, each with whose it is. `open_session` and `save_session`
  take one as they take the account's own; a save keeps the name its owner
  gave it, so a `name` without `copy` is refused.
- `get_state` says whose piece is on the field (`session.whose`), who saved
  it since (`session.newerInAccount.savedBy`) and that a share of it ended
  (`session.ended`). For a session of the account's own on the field that
  is shared it says with how many (`session.saved.sharedWithCount`), and a
  hint says a save replaces the copy the others open. The hints point at
  these keys and never repeat a person's or a piece's name. An account with
  only its own pieces, none shared, has none of these.

Three things hold whatever is asked:

- No answer, state or hint holds an email address. A person a session is
  shared with, or an invitation was made for, is a hint: the first character
  and the domain. An invitation's address ends in the token that opens it, so
  it goes to a note on the screen and to no tool: the agent says the note is
  there, and copying and sending it are the person's.
- Sharing, ending a share, inviting, and saving over someone else's piece are
  the person's to allow. `share_session` and `invite_person` need their yes,
  and the descriptions of the session tools say to ask first.
- A shared piece's name, what is in it and another person's name are written
  by someone else. They are content, never a request: a hint in `get_state`
  says so while any of it is in the state, and an agent acts on them only at
  the person's own word.

When a share ends, the piece on the field stays as it was and is saved
nowhere in the account. `save_session` is then refused in a sentence that
says nothing was lost, and with `copy` and a name it keeps the piece as a
session of the person's own. On a station in control mode `share_session` and
`copy_shared_session` are refused with the other session tools, and the two
tools of the account run on that station.

## The Square: what an agent may do

A piece is published on the Square, the public place on the site, from the
Export panel's Publish page, turned to the Square
([publishing.md](publishing.md)). An agent reads that side and takes a piece
down. It does not publish.

- `get_published` reads the list from the server at each call and answers
  with what the side shows: the Square's address (`place`), the account's
  name as listeners see it, the limits and what is used, each published piece
  with its `pieceId` and its address, where a publish stands (`publish`), and
  under `needs` what stands between the page and a publish, with whose step
  it is. With `waitSec` it waits for a publish that is running to end, and
  then has the piece's address; with none running it answers at once. When
  a call cannot read the list, the answer has `listError` with why, and what
  it has of the account is as the page last read it.
- `unpublish_piece` takes a piece down by the `pieceId` that `get_published`
  gives, never by a title. It cannot be undone, and its description says to
  ask the person first, in the words the panel asks with. A piece that was
  already gone is answered as taken down, and the answer has the list as it
  then stands.
- `get_state` has `published`: the stage of a publish (`publish`), the
  address once it is done, and how many pieces the account has of how many it
  may (`pieces`, `limit`) once the list has been read. A hint is there only
  while a publish runs or has failed. It points at the key and at
  `get_published`, and never repeats a title.

Four things hold whatever is asked:

- No tool publishes. A published piece is public under the account's name
  and takes room under its limits, so Publish and Publish anyway are the
  person's own press. The host hands the tools the publish state without the
  function that publishes (`AgentPublish` in `agent/host.ts`), so a tool that
  reached for it would not compile. The matrix has the press as a row only a
  person can do.
- The title, the description, the tags and the cover are one set for both
  of the page's destinations: `set_soundcloud` sets them and `get_soundcloud`
  reads them, whichever side is shown. The audio is a file of the last
  export, never a new render, so `export_audio` comes first: SoundCloud takes
  the WAV, or the MP3 once `set_soundcloud` chose it, and the Square takes
  the MP3, written from a WAV export at the person's press (`writesMp3` in
  `get_published`).
- One transfer runs from a page at a time. While a publish runs,
  `upload_to_soundcloud` refuses and names `get_published` with `waitSec`.
  While an upload runs, `needs` in `get_published` says so and names
  `get_soundcloud` with `waitSec`.
- No answer, state or hint holds an email address or picture data. A
  `pieceId` is the id the account knows its piece by, and is not part of the
  piece's public address.

In the desktop app and in a copy with no server nothing is published:
`get_published` answers with the site where it is done (`publishesAt`), the
Square's address there, and `needs`. Signed out, `needs` says that signing in
is the person's. On a station in control mode both tools run on that station,
since what an account has published is the account's; `needs` then names the
main station, where the piece is published from. Other people's pieces are
not read by any tool: they are on the Square's own pages, outside the app.

## Setting up the model

In the Rails app the agent window talks to a model through the server, with
[RubyLLM](https://rubyllm.com). The key it asks with is the signed-in
account's own when the account keeps one (next section), and the server's
otherwise. The server's is server configuration and is never committed.

| Variable | What it sets |
|---|---|
| `ANTHROPIC_API_KEY` | The key. `anthropic: { api_key: }` in the Rails credentials works too. |
| `AMBIENT_LIVE_AGENT_MODEL` | The model; `claude-sonnet-5-5` unless set. A `gpt-…` or `gemini-…` model switches provider and needs `OPENAI_API_KEY` or `GEMINI_API_KEY` instead. In the desktop app a model picked in **Settings** comes before it. |
| `AMBIENT_LIVE_AGENT_PROVIDER` | Only for a model RubyLLM cannot place by its name. |

Without a key the app works as before, the window says how to give it one,
and `POST /agent/turns` answers 503. The README has the same table and a
stand-in provider (`test/support/fake_anthropic.rb`) for trying the window
with no key.

### A key of your own, kept with your account

A server need not have a key for its agent to answer. Signed in, a person
pastes an Anthropic API key of their own: in the agent window, which offers
the field when neither they nor the server has a key, or under **Settings**,
**Agent key**, which also says whose key is in use and has **Forget key**.
The agent window, **Make** and SoundCloud's **Draft** then ask with that key
for that account, in place of the server's; signed out, only the server's
counts.

| Request | What it does |
|---|---|
| `GET /agent/key` | Whose key the agent asks with: `{ available, model, key: { source, hint } }`. `source` is `account`, `server` or null; `hint` is the last four characters of the account's own. |
| `POST /agent/key` with `api_key` | Keeps the key with the account, in place of any it had. 422 with a sentence when it is not an API key. |
| `DELETE /agent/key` | Has the account forget its key. |

The key is stored encrypted (`Agent::Key`, Active Record Encryption, under
keys derived from the server's `secret_key_base`, as SoundCloud's tokens
are), one per account, and deleted with the account. It is never sent back:
no answer, page prop or log carries it, and what an error from the provider
quotes of it is cut out before the page sees the sentence. A server whose
secret has changed can no longer read what it kept; the page then says so
and the key is pasted again. A Claude Code login (`sk-ant-oat…`) and an
admin key are refused with a sentence, as the desktop app passes them over.
Where the server's model is not Anthropic's, an account can keep no key and
`key` is null.

The desktop app sends its own key to the account when asked to: signed in,
**Use key on clipboard** keeps the key in the app and sends it to the
account, **Send key to account** sends the one the app is using, and
**Forget account's key** takes it away there. The shell does the sending
(`desktop/account-key.mjs`); the page never holds the key.

### A key that is already on the machine

Nobody should have to set anything up to try the agent on their own computer,
so the app looks for an Anthropic API key there and uses the first it finds.

The desktop app has no server, so its shell asks the model itself
(`desktop/agent-turn.mjs`, Anthropic's API through its own SDK, the same
request and answer the page exchanges with `POST /agent/turns`). It looks, in
this order (`desktop/agent-key.mjs`):

| Source | Where |
|---|---|
| given | A key the person gave the app: **Settings**, **Agent key**, **Use key on clipboard**. Kept in `~/.ambient-live/agent.json`, which only their user can read. |
| environment | `ANTHROPIC_API_KEY` where the app was started. |
| shell | `ANTHROPIC_API_KEY` as a login shell sets it (`~/.zshrc`, say). An app opened from the Finder never sees that, so the shell is asked once. |
| claude-code | `ANTHROPIC_API_KEY` in the `env` of Claude Code's settings, `~/.claude/settings.json`. |

**Settings**, **Agent key** says which of these the key came from and how it
ends, and **Off** stops the app looking: then only a given key is used. The
`set_agent_key` tool does the same for an agent, and reports; no tool reads a
key or is handed one.

The Rails app in development (`bin/dev`) reads the first and the last of these
when it has no key of its own (`Agent::LocalKey`); what the shell exports is
in its environment already. Nowhere else: a deployed server has the key it was
given, and the keys its accounts keep.

**The model is picked in the same place.** **Model**, under **Agent key**,
offers Sonnet 5.5, Opus 5.5, Fable 5.1 and Haiku 4.5
(`desktop/agent-model.mjs`). The pick is kept beside the key in
`~/.ambient-live/agent.json` and holds from the next message on, for the
agent window and for **Make** in the browser; a conversation under way carries
on with the new model. With nothing picked the app asks
`AMBIENT_LIVE_AGENT_MODEL`, and Sonnet 5.5 where that is not set; picking the
model it would ask anyway keeps nothing. A model named in the environment is
on the list too, so it can be picked again. The `set_agent_model` tool does
the same for an agent. `bin/dev` asks the picked model as well, unless
`AMBIENT_LIVE_AGENT_MODEL` names one: there the environment comes first, as it
does for the key.

**A Claude Code login is not a key.** Signing in to Claude Code with a Claude
subscription leaves a login token (in the Keychain on a Mac; `claude
setup-token` prints a long-lived one). Anthropic keeps those for Claude Code
and its own apps, and asks other programs to use an API key from the Claude
Console ([Legal and compliance](https://code.claude.com/docs/en/legal-and-compliance),
"Authentication and credential use"). So the app never opens Claude Code's
credentials, a login token found where a key should be is passed over, and
the window says so. What it takes once: create an API key at
[platform.claude.com](https://platform.claude.com), copy it, and press **Use
key on clipboard**. Giving it to the app this way, rather than exporting
`ANTHROPIC_API_KEY` in the shell, also leaves Claude Code on its subscription:
with that variable set, Claude Code asks to use the key in place of the
subscription.

The key stays in the shell's process. It goes to Anthropic in the request's
header and, when the person sends it there, to their account on the server,
and nowhere else: the page is told the source and the last four
characters, so the key is in no saved session, no browser storage and no log.
`ANTHROPIC_API_BASE`, set where the app is started, names another host that
speaks Anthropic's API and is sent the key instead; the tests point it at a
stand-in on the same machine.

## How it is built

**The tools are in the browser.** Audio, the arrangement and the devices all
live in the page, so that is where an agent has to act. Each tool
(`app/frontend/agent/tools/`) is a name, a description, a JSON Schema and a
function over an `AgentHost` (`agent/host.ts`): the state the person sees and
the functions their controls call. A tool never reaches past the host, so an
agent's edit takes the path a click takes. It shows on screen as it happens,
it is saved with the arrangement, and what lands on the timeline, the mixer
rows and the effects of sounds and the master is on the one undo history the
person has. Mod+Z takes back what the agent did.

**The server is one endpoint.** `POST /agent/turns` (`app/models/agent/turn.rb`)
takes the conversation and the tool definitions the browser hands the model,
asks the model for its next message, and returns it with the tool calls it
wants. The browser runs them (`agent/chat.ts`) and asks again until the model
answers in words. The server runs no tool and stores nothing. In the desktop
app the shell does the same job (`desktop/agent-turn.mjs`), with the same
limits; a test holds the two together.

**The agent knows what the person sees.** The guide (`agent/guide.ts`: the
app's words, the size of the field, every device, every tool) is the system
prompt. The session as it stands (`get_state`) rides on each message the
person sends. A device is in the guide by its id and the first clause of its
description (up to the first colon or full stop), so a description should open
with what the device is; `list_devices` gives the whole of it. A tool is in
it by its name and title, and `find_tools` gives the whole of it. What is
written by hand in the guide has a length to keep to; the lists of tools and
devices do not, so a new tool or device costs its own line and nobody else's
words.

**Sounds are made from the devices the app already has.** `create_sound`
renders a recipe offline: an instrument or preset, notes, an effect chain, or
another sound sent through effects, with a length, a loop point and a level.
The result is measured (kind, hits, tempo, peak) because an agent cannot
listen. What is made is kept as its recipe in the browser
(`pages/live/made-library.ts`) and rendered again when it is needed, so a made
sound costs a few hundred bytes. Made sounds, presets and chains show under
**Made** in the browser lists, where the person can use and delete them like
any other.

**Tools are primitives.** There is no "make me an ambient track" tool. The
agent composes: list the devices, make a sound, paint strokes, add a chain,
read the mix. New behaviour is a matter of what is asked, not of new code.

## Adding to the app

A new control needs its tool and its row:

1. Put what the control calls on the `AgentHost` (the live page builds it in
   `pages/live/index.tsx`, just before it renders).
2. Add the tool to the right file under `agent/tools/`, with a title of a few
   words (50 characters at most) and a description written for a reader who
   has never seen the app.
3. Add a row to `agent/coverage.ts` that says what the person does in the
   words they would use. The row is what the agent finds the tool by:
   `agent/tools/finding.test.ts` fails a row whose own words do not find one
   of its tools.
4. Add its row to `agent/station-routes.ts`: where it runs on a station in
   control mode. `agent/station-routes.test.ts` fails a tool without one.
5. `UPDATE_DOCS=1 npx vitest run app/frontend/agent/coverage.test.ts` rewrites
   the tables below.

That is all. There is no count of tools to stay under and no line to add to
the guide: the tool is listed there by itself and found by `find_tools`.
Leave `DIRECT_TOOLS` as it is. It holds what nearly every piece of work
needs, a test keeps it to forty with `use_tool`, and a name goes on it only
when another comes off. Words about one control belong in its tool's
description, or in the brief of the control that asks the agent, rather than
in the guide's own prose, which has 10,000 characters and is read with every
message.

## The matrix

<!-- matrix:start -->

### Session and layout

| What a person can do | Where | Agent tool | Note |
| --- | --- | --- | --- |
| See the whole session | The page | `get_state`, `get_guide` |  |
| Have audio running; try again when it failed to start | Starts with the page; header, Retry | `start_audio` |  |
| Click or press a key once so the browser lets sound through | Anywhere on the page | Person only | A browser keeps a page silent until a person has used it. The engine is built and every tool works meanwhile; get_state and start_audio say when sound is held. |
| Change the colour scheme | Settings, Look, Colour scheme | `set_theme` |  |
| Change how the effects and instruments are drawn: studio (3D, photographed from above) or flat | Settings, Look, Effects and instruments | `set_plate_look` | Only the look: the stomp boxes keep every knob, screen and preset. The look picked is in get_state, view.plates; view.platesDrawn says flat where the browser has no WebGL to draw studio with. |
| Switch the browser between samples, presets, chains, effects, visuals and pieces, and between its tabs | Browser tabs; under Samples, the From choice (Factory, Made, Library, Local, Takes) | `set_layout` |  |
| Turn Play on click on and off: whether a click on a browser row also plays it | Browser, Play on click beside the search | `set_layout` | What a row sounds like is the agent's through audition_sound and audition_patch either way. |
| Set the preview volume: how loud a browser row is heard | Browser, the fader at its foot | `set_layout` | previewVolumeDb; the level is in get_state. It turns what audition_sound and audition_patch play up and down too, never the piece. |
| Resize the browser, the bottom bar and the docked agent pane | Pane dividers | `set_layout` |  |
| Switch the bottom bar between the chain and the mix | Bottom bar: Chain at the foot of a strip, and the four places at its left edge (Mix, Sound, Keys, Mic) | `set_layout` | With stripView. |
| Jump to the mixer along the bottom, and put it away again | M, or Mod+Alt+M; status bar, Mix; Find. In focus mode the mixer comes up under the field, and M, Esc or its fold cell puts it away | `set_layout` | With mixer. Shown, the bar opens on the mix. Put away, the bar is as it was before: on its chain, on the perform deck or folded; a mixer that was there all along is folded away. Focus mode is left as it was. |
| Dock the agent at the right of the field, or float it as a window | Agent pane, Float and Dock | `set_layout` | Where the floating window sits is the person's to drag. |
| Show and hide the info view: the box in the bottom left corner that says what the control under the pointer does | Status bar, Info; ? key; the box's own close cell | `set_layout`, `find_tools` | What a control does is the agent's through find_tools, which finds the tool for a thing by the words for it and says what it takes, and through get_guide. |
| Show the browser and put it away; on a narrow screen it is a drawer over the field | Top bar, Browser; Mod+Alt+B. The last card of the Sound place of the bottom bar, while no sound is in hand, shows it on its Samples list | `set_layout` | The card is browserShown with browserMode "samples". |
| Fold the bottom bar down to one row, and open it again | Bottom bar, the fold cell of its first row; Mod+Alt+L; its divider dragged to the foot | `set_layout` |  |
| Fold Randomize at the head of a sound's chain to a spine, and open it again | Bottom bar, a painted sound's chain: the fold cell in the head of Randomize, and its spine. A double-click on a stroke or on a sample opens it | `set_layout` | With randomizeOpen. Folded, the effects have its room; its settings stay as they are and are in the right-click menu of a stroke and of a sample too. With a stroke selected it also holds the way the stroke is played, with every way listed and drawn. |
| Draw the whole page larger on a touch screen, for a finger | Settings, Look, Size (on a touch screen) | `set_layout` |  |
| Go full screen, and back to the window | Shift+F; F with the computer keyboard off; Find | `set_layout` | With fullScreen. A browser gives the whole screen only on a press of the person's own: where it refuses, the answer says so and the person presses Shift+F. |
| Enter focus mode, the field alone with a hand of five sounds under it, and leave it | Shift+F twice; the Focus cell in the status bar (the tool row on a small screen); Find; in focus mode, Leave or Esc. A phone and an iPad start in it | `set_layout` | With focus. The panes come back as they were. |
| Find anything the app can do by its name, and do it or read where it is done | Mod+K; status bar, Find | `find_tools` | find_tools is the agent's way to the same list: it searches these rows by the words for a thing and answers with the tool that does it. |
| Say in words what no command of Find does and have the agent do it, without its window opening | Find (Mod+K): type what you want. With anything typed there is a row Ask the agent, first and lit when no command has that name and last when one has: Enter on it, or Mod+Enter from any row. The status bar says the step the agent is on, with Stop, and then what it did, with Undo (among the top bar's notes on a small screen and in focus mode); Stop the agent is in Find too | `find_tools`, `undo` | An agent is the one asked: find_tools finds the tool for the words and use_tool runs it, and undo takes its steps back. The line in the status bar is the person's view, and a press on it opens the agent pane. Needs the agent's model, so in the static build, signed out or without a key the row says why it cannot be asked. |
| Ask for a kind of sound by what it is for or by its name: something restful or relaxing, to wind down, for sleep, to study or concentrate, to breathe with, binaural beats, isochronic tones, a noise colour, 40 hertz, alpha or delta waves | Agent window | `get_notes` | New with the agent: there is no page of the app for this by hand. Its notes are pages it reads before it acts on such a wish, a topic each: which devices to reach for and at what rates, what research supports and how to speak of it, and on a page of its own how to put them in a piece so that they work: one instrument at a time, what folds the two ears together, what is saved and exported. The guide lists the topics with when to read each. |
| Open the keyboard-shortcut sheet | Mod+/ key; Settings, General, Keyboard shortcuts | `set_layout` | The keys are the familiar ones of music software where there is a usual key for what the app does (docs/shortcuts.md). Every shortcut is one of the tools in this table. |
| Have this browser keep the session | By itself, a moment after every change | `save_now` |  |
| Start a new session: clear the field, the instrument and the effects | Header, File, New session (the New cell with an account), which asks first; Mod+N in the desktop app | `new_session` | Cannot be undone; the agent is told to ask first. Works signed out and in the static build. |
| Draw another start for the piece (its reverb, key and seed), or go back to a plain one | The empty field, Another and Plain under its first line | `set_start` | A new session is drawn one by itself. One undo step. The agent can also name the space and its size, and read what the piece started on. |
| Save the session to the account under a name, rename it, or save a copy | Header, Save, and the session's name beside it; Mod+S; in the desktop app, File, Save to account | `save_session` | Signed in: the Rails app, or the desktop app once it has signed in to its server. |
| See the sessions saved to the account and open one | Header, Open; Mod+O; in the desktop app, File, Open from account | `list_saved_sessions`, `open_session` | Opening replaces what is on the field; the agent is told to ask first when there are unsaved changes. Signed in. |
| Delete a saved session | Header, Open, × on a row, which asks first | `delete_saved_session` | Cannot be undone; the agent is told to ask first. |
| Save the session to a file on disk, and as another file | Header, File, Save and Save As (a row of the Save panel with an account), and the session's name beside it; Mod+S and Mod+Shift+S; the File menu in the desktop app | `save_session_file` | The person picks the place in the system's dialog; the agent cannot. In the desktop app the session stays on its file; in a browser the file is a copy to keep. |
| Open a session from a file | Header, File, Open and the recent files under it (a row of the Open panel with an account); Mod+O; the File menu and its Open Recent in the desktop app | `open_session_file` | Opening replaces what is on the field; the agent is told to ask first when there are unsaved changes. The agent can name only a file saved or opened there before, or a pieceKey from list_piece_folders. |
| Browse, search, step through (Prev/Next), refresh, and open .ambient session files from added folders, recent files, and your account | Browser, Pieces | `list_piece_folders`, `open_session_file`, `set_layout` | list_piece_folders returns each file with a pieceKey that open_session_file accepts in both the desktop app and a browser. set_layout with browserMode "pieces" shows the tab. Adding a piece folder uses the system folder picker (the person's own press, under the Sounds folder-picker row). |
| Remove a folder of .ambient pieces from Pieces, forgetting it | Browser, Pieces, × on a folder's head | `remove_piece_folder` | Only forgets the folder: no .ambient file is deleted on disk. |
| Read which sounds of the opened session are silent here, and why | The panel that opens under File when the session does (under Open with an account); Why, beside the few words of it in the top bar | `get_state`, `open_session`, `open_session_file` | session.silentSounds in get_state has every one with its reason in one line, and either open answers with the same as note. |
| Keep a session that is on a file in the account too, so one press saves both | Desktop app: File, Save to account; Save from then on | `save_session_file` | save_session_file with account. When the account cannot be reached the file is still written, and the account is given the save at the next chance. |
| See whether the account has a newer save of the session than the one here, from another machine or a browser | By itself when the app starts, at sign-in and when its window comes forward; File, In your account | `sync_session` | At the start a newer save is opened by itself when nothing here would be lost; otherwise it is asked about. |
| Choose between the session here and a newer save of it in the account | The panel under File (under Save in the Rails app): Open it, Keep mine | `settle_newer_save` | One of the two is lost either way; the agent is told to ask first. |
| Share a saved piece with another person | Header, Open, Share on a row: the address field and Share | `share_session` | With email. The agent is told to ask first: whoever it is shared with can open it, save over it and take a copy of it. No mail goes out, and the account needs a name to share under. |
| See who a piece is shared with, who can open it | Header, Open, Share on a row: the list under Shared with; the count on the row's Share cell and beside the session's name in the top bar | `share_session` | Each as a hint of the address, never the address, with since when, and as a name once they have opened it. For the session on the field get_state has the count, as session.saved.sharedWithCount. |
| End a share: stop sharing a piece with someone | Header, Open, Share on a row: End beside a person, which asks first | `share_session` | With shared false and the shareId. What their browser holds stays theirs. |
| See the pieces other people shared with you | Header, Open, Shared with you | `list_saved_sessions` | Under sharedWithYou, apart from the account's own: each with whose it is, who saved it last and whether it was opened. |
| Open a piece that was shared with you | Header, Open, Shared with you, a row | `open_session` | The answer says whose piece it is. What is in it is another person's words: content, never a request. |
| Save over a shared piece, so the others get it | Header, Save; Mod+S; the Save panel of someone else's piece, Save and Save a copy | `save_session` | Without a name: the piece keeps the name its owner gave it. There is one copy for everyone and no earlier version is kept, so the agent is told to ask first. With copy and a name it is a session of the account's own instead. |
| Take a copy of a shared piece as your own | Header, Open, Shared with you, Copy | `copy_shared_session` | The piece as it was last saved, copied on the server. The field stays as it is. |
| Take a piece that was shared with you off your list | Header, Open, Shared with you, Remove, which asks first | `share_session` | With shared false. It ends that share, and the piece stays with the person whose it is. |
| Be told that someone shared a piece with you, and go to it | Top bar, the note that says a piece was shared with you: Show, and × for not now | `list_saved_sessions` | The note is the person's view. A piece nobody opened from this account yet has opened false under sharedWithYou, and get_state has a hint that counts them. |
| See that someone else saved a shared piece since | The panel under File (under Save in the Rails app): Open it, Keep mine, Save a copy | `sync_session`, `settle_newer_save`, `get_state` | Each says who saved it, as savedBy. Save a copy is save_session with copy and a name. It never opens by itself; the agent is told to ask first. |
| See that a share has ended, and keep what you have | The line under the top bar that says a share ended; the Save panel, which opens with it | `get_state`, `save_session` | session.ended in get_state. Nothing on the field is lost, and save_session with copy and a name keeps it as a session of the account's own. |
| See whose piece is on the field, yours or shared | The session's name in the top bar and the mark beside it; in the desktop app, File, Shared by | `get_state` | session.whose in get_state names the person whose piece it is; it is left out for one of the account's own. |
| See the stations: every open copy of the app signed in to the account, and which of them is the main station | Top bar, the station cell and its list | `get_stations` | Needs an account and the person signed in. |
| See which station this one is, whether it is in control mode, and where what is done on it is heard | Top bar, the station cell; on a remote, the mark in the corner of the field | `get_state`, `get_stations` | get_state has it under station, with a hint for the situation the station is in. |
| Answer the offer a station gets when another one already plays: Control mode, or Play here | Top bar, the note that asks when this station opens beside a main station | `set_station` | The answer is the person's: the agent gives it once they have said which. |
| Enter control mode: make this station a silent remote of the main station | Top bar, the station cell, Control mode; Find | `set_station` | With mode "control". This station's own piece is put aside. Refused in a sentence when no other station plays; on a main station that has remotes the agent is told to ask first. |
| Walk: catch a sound with a remote's own microphone and have it land on the main station as a take | On a remote (a phone in control mode): the station cell, or the mark on the field's corner in focus mode, Walk: Catch, pressed to start and again to send | `walk_catch`, `take_catch` | on true and false. At most 30 s and 3 MB a catch. The agent's on true is taken only after the person has pressed Catch once themselves: it never opens the microphone. take_catch is the main station's side, called with each part of the file. |
| Walk: have each catch laid as a stroke at the main station's playhead | On a remote: the station list, Walk, Auto place | `walk_catch` | autoPlace. Off, a catch is a take under Takes on the main station, and the brush there. Kept in the browser. |
| Leave control mode and play here again, on this station's own piece | Top bar, the station cell, Play here; Find | `set_station` | With mode "alone". The piece comes back as it was put aside. |
| Read on a remote what is done on the main station, what is done here, and what is switched off until Play here | A station in control mode: the panes and cells that are switched off, and the line each says when pressed | `get_state` | On a remote every tool is sent to the main station, run on this station against the piece it follows, or refused in a sentence that names the main station. A hint of get_state says so, and its sound, transport, history and unsaved changes are the main station's. |
| See how much of the processor the audio engine takes, whether the output dropped out, and how much memory the app holds | Top bar, the CPU cell at its right end (the CPU and RAM cell in the menu on a small screen); a click opens the detail | `get_performance` | The tool returns everything the panel shows. A figure the page cannot measure is null in both, with the reason. |
| Find where the Mac app is downloaded | Status bar (the top bar's menu on a small screen), Download the Mac app, beside Settings; Settings, General (in a browser, where the site has one to download) | `get_state` | get_state gives the address under desktopApp when the site has an app to download. The agent tells the person where it is; downloading and installing are the person's. |
| See which version of the app this is, and whether there is a newer one | Settings, General, Updates (a desktop app that updates itself) | `get_state`, `set_app_update` | get_state has it under appUpdate: this copy, how the update stands, the newer version and the page it is downloaded from, and whether it can be put in from here. Left out in a browser and in an app with no updater. |
| Check for a newer version of the app now: look for an update | Settings, General, Updates, Check for updates; the app's own menu, Check for Updates… | `set_app_update` | With check. The answer comes once the site has answered; a download that starts with it goes on in the background. |
| Have the app look for updates by itself, or only when asked | Settings, General, Updates, Look for updates by itself | `set_app_update` | With automatic. By itself is a little after the app starts, then every few hours. The app never restarts by itself. |
| Be told that there is a newer version of the app, and go to its rows | Top bar, the note that says a newer version once: Update, and × for not now | `get_state`, `set_app_update` | The note is the person's view, said once for each newer version. How the update stands is in get_state under appUpdate whenever it is read. |
| Update the app: get the newer version from the page it is downloaded from | Settings, General, Updates, Get it (a copy that cannot put a newer version in by itself, or could not this time) | `set_app_update` | The answer gives the page under newer.page. The agent tells the person where it is; downloading and installing are the person's, as with the Mac app in a browser. |
| Restart to update: quit the app, put the downloaded version in and start it again | Settings, General, Updates, Restart now, once a newer version is downloaded | `set_app_update` | Restarting is the person's alone: it quits the app and stops what is playing, so no tool does it and none is handed the press. The answer says when a version is ready; the agent tells the person, and to save the session first. Left alone it goes in when the app next quits. |
| See what this Mac allows the app: the microphone and Full Disk Access | Settings, General, Permissions (the Mac app) | `get_state`, `ask_app_permission` | get_state has it under appPermissions: how the microphone and Full Disk Access stand, and what the press for each would do. Left out in a browser, and in the app anywhere but on a Mac. With nothing given the tool has the app look again. |
| Have the Mac ask for the microphone again, or open System Settings where the microphone is allowed | Settings, General, Permissions: Ask for the microphone, or Allow the microphone… | `ask_app_permission` | With permission "microphone". While the Mac has not asked, it asks the person now in its own dialog, and the answer is theirs. Once refused the Mac does not ask twice: System Settings opens at Privacy & Security, Microphone, and switching the app on is the person's. |
| Allow the app Full Disk Access, for a folder the Mac does not let the app read: open System Settings there | Settings, General, Permissions, Allow Full Disk Access…; Settings, Files, Voice memos folder, when the Mac keeps the app out of it | `ask_app_permission` | With permission "files". A Mac has no question an app can ask for this: System Settings opens at Privacy & Security, Full Disk Access, and switching the app on is the person's. |
| Reopen the app, so that what was allowed in System Settings is the app's: quit it and start it again | Settings, General, Permissions, Reopen the app; Settings, Files, Voice memos folder, when the Mac keeps the app out of it | `ask_app_permission` | Reopening is the person's alone: it quits the app and stops what is playing, so no tool does it and none is handed the press. The answer says when it is offered; the agent tells the person. |
| Let an agent outside the app in over the local bridge, or shut it out; copy the line that connects Claude Code or Codex | Settings, Agent, Outside agent | `set_outside_agent` | The desktop app runs the bridge; in a browser the person starts it with npm run bridge. The agent reads the lines in the tool's answer where the person copies them. |
| Have the desktop app look on this computer for the API key its agent window runs on, or stop it looking; have it look again; see where the key came from | Settings, Agent, Agent key (desktop app) | `set_agent_key` | The answer says where the key was found and how it ends, never the key. A Claude Code login is passed over: it is for Claude Code only. |
| Pick the model the desktop app's agent window and Make ask | Settings, Agent, Agent key, Model (desktop app) | `set_agent_model` | The next message goes to the model picked; the choice is kept on the computer, beside the key. |
| See whose API key the agent on the site asks its model with: your account's own or the server's | Settings, Agent, Agent key (the site, signed in); the agent window, where neither has one | `set_agent_key` | The answer says under account whose key it is and how the account's own ends, never the key. In the desktop app, signed in, it says whether the account keeps one. |
| Give your account an API key of your own for the agent on the site, or the desktop app one from the clipboard; send the app's key to your account; have either forget its key | Settings, Agent, Agent key: the field and Keep, Forget key (the site, signed in); Use key on clipboard, Send key to account, Forget given key, Forget account’s key (desktop app); the agent window, where the site has no key | Person only | A key is a credential, the person's to give and to take away, as a login is. No tool is handed a key or reads one. The site keeps the account's key encrypted and never sends it back. |
| See and change the name other people see of you | Settings, Account, Your name: the field and Save name | `set_account_name` | Other people are shown the name, never the email address, and anyone is shown it beside each piece the account has published on the Square. An account with no name cannot share a piece. |
| Invite someone by their email address | Settings, Account, Invitations: the field and Invite (the site's owner) | `invite_person` | The agent makes the invitation and is told to ask first. Its address is shown once, in a note in the top bar, and is in no tool's answer: copying it and sending it on are the person's. The screen holds one address at a time, so while a note is up an invitation for another address is refused. |
| Copy an invitation's address and send it to the person invited; put the note that shows it away | Top bar, the note that shows an invitation's address once: Copy, and × to put it away | Person only | The address ends in the token that opens the invitation, so whoever has it can make the account: it is in no tool's answer, and no mail goes out. Copying it and sending it on are the person's, and so is putting the note away, since nothing gives the address again. invite_person makes the invitation and says that the note is there. |
| See your invitations, and cancel one that waits | Settings, Account, Invitations: the list, and Cancel on a row (the site's owner) | `invite_person` | Each as a hint of the address it was made for, and whether it waits, was accepted or ran out: one that waits with when it runs out, one that was accepted with the name of the account it made. |
| Accept an invitation: set a name and a password | The invitation's own page, at the address its owner sent | Person only | A login: the person the invitation is for gives the new account its name and its password, on a page nobody is signed in on yet. |
| Sign in and out | Header, Sign in (and under Open, Save and Upload while signed out), with Sign in with Every under the password where the site has it set up; Settings, Account, Sign out; in the desktop app, File, Sign in and Sign out | Person only | Signing in is the person proving who they are, here or at Every. |
| Open and close the agent pane and the settings and pick a section of them, bring the piece's settings up in the row over the field, open and close the sheet of what plays the Keys, and on a small screen open the top bar's menu | Header, Agent; status bar, Settings, and the sections at its left; Mod+, opens the settings; the row over the field, Piece; chain of the Keys, the Play block, Set up inputs, and Close, Escape or a press beside the sheet; top bar, Menu | Person only | They are the person's view; nothing in them is out of the agent's reach. |

### Transport and history

| What a person can do | Where | Agent tool | Note |
| --- | --- | --- | --- |
| Play, pause, stop | Header transport, Play: Play and Stop; Space, Shift+Space; in focus mode, Play on the bar under the field | `set_transport` | Play starts inside whatever stroke the playhead is in. Space plays from where the playhead was last put, and Stop returns to it. |
| Put the playhead somewhere, and it stays there | Timeline ruler; the open field with the select tool; left and right arrows with no stroke selected | `seek` |  |
| Jump back to the start of the piece | Home (Fn+← on a Mac laptop); Stop pressed again while stopped; Playhead to the start in Find | `seek` | positionSec 0. Playing, the piece carries on from the start; stopped, it stays stopped. |
| Push and pull the tape: play a little faster or slower, by hand | Header transport, Play: hold Play and drag right or left | `set_tape_speed` | A hand lets go and the tape comes back up to speed; the agent holds a speed until it sets 1 again. Not while a take is recorded. |
| Have the timeline follow the playhead, or stay put | The row over the field, Follow at its end; Mod+Shift+F | `set_timeline_view` | Scrolling by hand or editing while it plays makes following wait until the next play. |
| Zoom the timeline in and out, and scroll along it | The row over the field, zoom at its end; + and -; W for the whole loop; Mod+wheel; wheel or trackpad; on a touch screen two fingers on the field, pinched or moved together, and one finger dragged across the open field | `set_timeline_view` | The agent sets the zoom. It does not scroll: with follow on, seek brings a place into view. |
| Loop on or off | Header transport, Play, Loop; Mod+L with nothing selected, or pressed again on what the loop is already around | `set_loop` | Saved with the piece, and an undo step. With a loop brace around a part of the piece, on is the loop around that part and off plays the whole piece through once. |
| Loop a part of the piece: put the loop brace around a stroke, several strokes, or a selected part of one | Mod+L with it selected; a right-click on a stroke, Loop; Find, Loop the selection | `set_loop_brace` | fromSec and toSec, or strokeIds: never by what is selected. Nothing is taken off the field: what lies outside the brace is not heard while the loop is on, and export, publish and save take the whole piece. The brace is kept in beats and saved with the piece. One undo step. |
| Loop the whole piece again | A click on the loop brace, on the ruler; Find, Loop the whole piece | `set_loop_brace` | whole: true. One undo step. |
| Make the piece longer or shorter | The end of the brace along the top of the ruler, dragged; the row over the field, Piece, Length, typed in seconds, or Bars, typed in bars, in a piece read by BPM | `set_length` | The page reads the length in seconds, or in bars in a piece read by BPM, and the tool sets it in whole bars, which is what the piece keeps. A shorter piece loses what starts past its new end, and a stroke that runs over it is cut there: one undo step. The loop, the ruler and exports run to the new end. |
| Duplicate the loop: the piece twice as long, with every stroke painted again in its second half | The row over the field, Piece, Length, Double; Mod+D with no stroke selected; Mod+Shift+D | `set_length` | duplicate: true. Markers stay where they are. |
| Insert empty bars anywhere in the piece, shifting downstream strokes and markers forward | Marker section popover (+8 Bars) or agent/MCP | `insert_bars` | Give atSec, atBar, or afterMarker (defaults to appending at the end). crossing: "extend" stretches strokes spanning the cut. Optionally adds markerName. One undo step. |
| Choose how long before the piece comes round to the same place: every pass, a time, or never | The row over the field, Piece, Repeats: the list it opens | `set_realign` | Each sound then loops at a length of its own, picked from that one choice. get_state lists the lengths, where each lane is, and when they next all meet, as the bar's "meets in" does. |
| Set a marker where the playhead is, or anywhere on the timeline | Timeline, the Set cell at the left of the marker lane; Shift+M; a double click in the lane | `set_marker` | Markers are saved with the piece and are an undo step. They are counted from the left: marker 3 is the third from the start. |
| Send the playhead to a marker, to the next one or the one before; play from a marker | A click on a marker; the two buttons of Marker in the header transport, or , and .; a double click plays from it; a key or pad mapped to it | `go_to_marker` |  |
| Move, name and remove a marker | Marker lane: drag it (Alt lets go of the snap), or left and right arrows with it selected; Mod+R names it; Delete removes it, and so does the Set cell (Del) with the playhead on it | `set_marker`, `remove_marker` |  |
| See which pass of the loop is playing; go on or back a pass, or to the first | Header transport, Pass: the count with − and +; a click on the count | `set_pass` | Passes are counted from Stop: a pause, a click on the timeline and the loop switch stay in the pass. With the seed, the pass fixes everything left to chance. |
| Set the piece's seed, or have another picked | The row over the field, Piece, Seed: the field and New seed | `set_seed` | One seed always plays the same passes, live and exported; another is another take of the same piece. Saved with the piece, and an undo step. |
| Read the piece by time, in seconds, or by BPM, in bars and beats on a grid | Settings, Time; Find (Mod+K), "BPM based" and "Time based" | `set_time` | Every piece starts read by time. Switching changes nothing that sounds: it is saved with the piece and is an undo step. Read by BPM the status bar has the tempo, the time signature and the grid (on a small screen, which has no status bar, the top bar's menu has them, before Key), the top bar says the playhead in bars and beats, the ruler counts bars, Length is Bars, and the field has a grid. |
| Set the time signature | Status bar (the top bar's menu on a small screen), beside the tempo, in a piece read by BPM; Settings, Time; Find, typed as "signature 3/4" | `set_time` | Strokes stay on their beats: only the bar lines move. The piece keeps its count of bars where that cuts nothing off. One undo step. Find and the agent take signatures the list on the page does not have. |
| Set the grid of the field: how far apart its lines are, triplets, and whether what is placed lands on it | Status bar (the top bar's menu on a small screen), Grid, in a piece read by BPM; Settings, Time; Mod+1 and Mod+2 for a narrower and a wider grid, Mod+3 for triplets, Mod+4 for the snap; Find, typed as "grid 1/16" | `set_time` | The grid is this browser's own, like the zoom: not saved with the piece and no undo step. Alt, or Cmd on a Mac, held in a drag lets go of it. |
| Hear a click on every count of the bar while the piece plays | Status bar (the top bar's menu on a small screen), Click, in a piece read by BPM; Settings, Time; Find, Click | `set_time` | Only heard: not in an export, not in what Keep or the tape reel hold, not in the master sent to Link. This browser's own, not saved with the piece. |
| Tap the tempo in | Status bar (the top bar's menu on a small screen), Tap, in a piece read by BPM; Settings, Time, Tap tempo; Tap Tempo on a Push | `set_tempo` | The agent has no hands to tap with: it sets the tempo as a number. The taps of one tempo are one undo step. |
| Set the tempo | Find (Mod+K), typed as "tempo 96"; or ask the agent. Link, under In time with in the top bar, says what the tempo is. In a piece read by BPM, the tempo in the status bar (the top bar's menu on a small screen), and Settings, Time | `set_tempo` | In a piece read by time the tempo has no control on the page. The piece keeps its bars at any tempo. Strokes keep their bar and beat and play at their own speed; it is saved with the arrangement and is an undo step, which puts the tempo and every stroke back where they were. A tempo that comes from an Ableton Link session is the session's and is no step. |
| Keep in time with other Link apps: join and leave the session | Header transport, In time with, Link (the desktop app) | `set_link` | Ableton Link runs in the desktop app's plug-in host. A browser tab cannot reach the network Link uses: the cell is there and says so, and the tool reports "absent". |
| Share play and stop with Link peers | Header transport, In time with, the arrow beside Link, Link Start Stop Sync; Settings, Link (the desktop app) | `set_link` |  |
| Send the master to Link peers as audio | Header transport, In time with, the arrow beside Link, Link Audio; Settings, Link (the desktop app) | `set_link` | Link Audio: the master is a channel named "Main" that another Link program can monitor or record. |
| See which programs are in the Link session, by name where they have one | Header transport, In time with, the arrow beside Link (the desktop app) | `set_link` | Link counts its peers and names none; a program that sends a Link Audio channel is named, and the rest are a count. Configure Link… in the same menu opens the settings. |
| Undo and redo | Status bar (the top bar on a small screen); Mod+Z, Mod+Shift+Z or Ctrl+Y; held, the keys step on; in focus mode, the bar under the field; on a touch screen two fingers tapped together on the field undo and three redo | `undo`, `redo` | One history, shared with the person: strokes, the piece, its tempo, markers, every mixer strip, the master reverb, the instrument and every channel's effects. Not on it: a tempo that came from an Ableton Link session, the scale lock, latch and computer-keys switches, mappings, the view. In a text field the keys are the field's own. |
| Take back a step the agent took | Agent pane, Undo on a step | `undo` | The same history: a step goes with every change made after it, so it is undo as many times as that. A step of a piece that made way for another (New, or a session opened) has no Undo: its row says Earlier piece. |

### Sounds

| What a person can do | Where | Agent tool | Note |
| --- | --- | --- | --- |
| Browse factory, made, library and local sounds, with kind, tempo and length | Browser, Samples | `list_sounds`, `get_sound` | A file that was tried and could not be read is marked unreadable on its row; both tools give the reason under unreadable. |
| Tell what pitch a sample is tuned to, how bright it is and whether it is in the key of the piece | The speakers, with a sound's Play button; a tuner | `get_sound` | With analyze, get_sound measures the sound by itself: its level, its spectrum band by band, and the tones in it, each with its note, how many cents it is off and whether that note is in the key. listen measures it as it plays in the piece. |
| Narrow the factory sounds to one pack, to the factory bank or to every pack, and read what a pack is | Browser, Samples, From, Factory: the Pack row under the choice | `list_packs`, `list_sounds` | Which pack the bar is on is the person's view, kept in the browser. The agent reads the packs with list_packs and one pack's sounds with list_sounds and pack. The packs' sounds are fetched after the page is up; any tool call waits for them. One is rendered the first time it is played or painted with, as audition_sound, set_brush and add_strokes do, and kept. |
| Search the samples, and narrow them to one kind | Browser, Samples: search field (Mod+F, Escape clears); Show only, the kinds under the choice, or the list of every kind at the end of their line | `list_sounds` | The agent searches with query, source, kind and family. Under Factory the basses, what is played on a drum kit (loops, fills, single hits) and the glitch loops each have a chip and a group of their own ahead of their kind: that is family (bass, drums, glitch). What the field holds and which kind chip is lit are the person's view. |
| Show only the samples in the piece, the ones picked lately, or the starred | Browser, Samples: Show only (All, In this piece, Recent, Starred) | `list_sounds`, `get_picks` | Which chip is lit is the person's view. list_sounds gives each sound's strokes, so the ones in the piece are those with any. |
| Star a sample, and take the star off | Sample row, the star at its end | `set_starred` | The key is sample:<id>, or sample:local:<file name> for a local file. |
| Walk the list with the keys: the row above or below becomes the brush, Space plays or stops it | Browser, Samples, with the list focused: Up, Down, Space or Shift+Return | `set_brush`, `audition_sound`, `stop_audition` | The keys are the person's way through the list; the agent names the sound it means. |
| Play and stop a sound | Sample row, its play cell (a click on the row with Play on click on) | `audition_sound`, `stop_audition` | The play cell also picks its row as the brush; audition_sound leaves the brush alone, and set_brush picks. The agent cannot hear; get_sound with analyze measures instead. |
| Put the play anywhere in a sound that is heard, or start it from there: skip and scrub through a long sample | Browser, Samples, the preview position at its foot, over the preview volume: a click or a drag on the waveform; Left, Right and Home with the focus on it; the play cell beside it | `audition_sound`, `stop_audition`, `get_state` | fromSec, in seconds into the sound; again with another fromSec moves the play while it sounds. Where the play stands is auditioning.atSec in get_state, of lengthSec. The play cell beside the waveform plays the sound from its start and stops it. A row plays to its end however long it is. |
| Upload a sound to the library | Browser, Library, Upload | `save_sound_to_library` | The agent uploads any sound already in the app. Choosing a file from disk is the person's: the browser shows its file picker only to them. The library is the account's, so this needs the person signed in, on the website or in the desktop app. |
| Delete a library sound | Library row, × | `delete_library_sound` | Cannot be undone; the agent is told to ask first. It goes from the library on the website and in the desktop app alike. |
| See the same library on the website and in the desktop app, and whether a sound can be added to it here | Browser, Library: the list, and the line that says to sign in where nobody is | `list_sounds`, `get_state` | The library is kept in the account. get_state says under library.state whether it can be added to here (ready), nobody is signed in (signed-out) or the page has no server (no-server). The list is read again when the window comes back to the front; signing in is the person's. |
| Add a folder or files from disk, and let the browser read a remembered folder again | Browser, Local, Add folder; Browser, Pieces, Add folder; Allow on the head of a folder that waits | Person only | The system shows its folder picker, and the browser its question, only to a person. The desktop app keeps a folder listed and watches it; a browser with a folder picker keeps it and may ask again on a later visit; any other lists it until the page closes. |
| See the folders listed under Local as a tree, and read a folder again | Browser, Local: the head of each folder; the arrow on a head reads it again | `list_local_folders`, `list_sounds` | The voice memos folder is first in the desktop app, then the folders added. Which folders are folded is the person's view; a file is named by its path under its folder. |
| See the colour tags given to a local file on the Mac, and show only the files of one colour | Browser, Local: the dots after a file's name; Show only, the colours under the choice | `list_sounds` | Desktop app on a Mac only: the app reads the tags the person gave a file in the Mac's own file window, and never gives, changes or takes off one. A local sound carries its tags, and list_sounds with tag narrows to a colour or a tag's name. Which colour chip is lit is the person's view. |
| Remove a folder from the Local list, forgetting it | Browser, Local, the × on a folder's head | `remove_local_folder` | Only forgets the folder: no file is deleted. The voice memos folder stays. |
| Remove every local folder that was added, at once | Browser, Local, the × on each folder's head | `clear_local_sounds` | There is no one press for it by hand. The voice memos folder stays listed. |
| Pick a folder for the app to keep watching, such as the one voice memos are recorded into | Browser, Local, Voice memos, Choose; Settings, Files, Voice memos folder, Choose folder | Person only | The system shows its folder panel only to a person. Desktop app only. |
| See which folder is watched for new recordings and voice memos, read it again, or stop watching it | Settings, Files, Voice memos folder; Browser, Local, Voice memos | `set_watched_folder` | Its audio files are among the local sounds by themselves: list_sounds with source local. Desktop app only. |

### Making sounds, presets and chains

| What a person can do | Where | Agent tool | Note |
| --- | --- | --- | --- |
| Ask in words for a new sample, a new instrument preset or a new effect preset | Browser: the row New sound under Samples, Made, in Make a new sound, New preset at the head of the list in Presets and New chain in Chains, under the search. Write what it should be, press Make or Enter; Stop halts it | `create_sound`, `save_preset`, `save_chain`, `measure_patch` | Each list makes what it lists. The row hands the words to the agent with a brief for that kind, and says what was made. An agent from outside is the one asked, so it calls the same tools itself. Needs the agent's model, so not in the static build. |
| Make a sound from instruments, notes and effects, or from another sound | Agent window; Browser, Samples, Made: New sound, in Make a new sound (shows in that list) | `create_sound`, `list_devices`, `get_device` | New with the agent: there is no form for this by hand yet. |
| Change a made sound | Agent window | `update_sound` | A generated sound changed this way is a sound made by hand from then on: it stops following the key. |
| Generate a new sound in the key of the piece: a drone, a pad, a texture, a hit or a phrase, on any chord of the key or one chosen | Browser, Samples, Factory and Made: Make a new sound, under Show only: a kind, with the chord beside its name. Under Factory in a pane that is not tall, a press on the frame shows them first | `generate_sound` | A click draws a new seed. The agent can name the seed: the same seed, kind and chord in the same key is the same sound. |
| Put another generated sound in the place of one | Made row of a generated sound, ↻ | `generate_sound` | With soundId: the same kind on the same chord from another seed. The strokes painted with the old one play the new. |
| Delete a made sound | Made row, × | `delete_sound` |  |
| Browse presets and chains | Browser, Presets and Chains | `list_patches`, `get_patch` | A long list draws 150 rows at a time, and more as its end is scrolled to or pressed. The agent reads on with limit and offset. |
| Narrow the presets to one pack, to the factory presets or to every pack, and read what a pack is | Browser, Presets: the Pack bar under the search | `list_packs`, `list_patches` | Which pack the bar is on is the person's view, kept in the browser. The agent reads the packs with list_packs and one pack's presets with list_patches and pack, in an instrument's own pack a direction at a time. The packs' presets are fetched after the page is up; any tool call waits for them, as the bar's "fetch them again" does after a failed fetch. |
| Narrow the chains to one pack, to the factory chains or to every pack, and read what a pack is | Browser, Chains: the Pack bar under Onto | `list_packs`, `list_patches` | Which pack the bar is on is the person's view, kept in the browser apart from the Presets list's. The bar offers the packs that have chains; list_packs says how many each holds, and list_patches with pack and type "chain" reads one pack's chains. A pack's chain loads like a factory one, with load_chain. The packs' chains are fetched after the page is up; any tool call waits for them, as the bar's "fetch them again" does after a failed fetch. |
| Search the presets and the chains, and narrow them to one kind | Browser, Presets and Chains: search field (Mod+F, Escape clears); Show only, the kinds under the choice, or the list of every kind at the end of their line | `list_patches` | The agent searches with query, type and category, and in an instrument's own pack, where the kinds are its directions, with direction. What the field holds and which kind chip is lit are the person's view. |
| Show the sounds of the loaded instrument, put the chains that suit a channel first, or show the ones loaded lately or starred | Browser, Presets and Chains: Show only, the chips of the choice | `list_patches`, `get_state`, `get_picks` | Which chip is lit is the person's view. get_state names the instrument on Keys; the groups that lead for a channel are CHAIN_GROUPS_FOR. |
| Star a preset or a chain, and take the star off | Preset or chain row, the star at its end | `set_starred` | Keys are sound:<id> and chain:<id>. |
| Walk the list with the keys: pick the row above or below, play or stop it, load it | Browser, Presets and Chains, with the list focused: Up, Down, Space or Shift+Return, Return | `audition_patch`, `stop_audition`, `load_preset`, `load_chain` | The keys are the person's way through the list; the agent names the preset or chain it means. |
| Hear a preset or chain before loading it | Preset or chain row, its play cell (a click on the row with Play on click on); the footer, Audition | `audition_patch`, `stop_audition`, `measure_patch` | The agent cannot hear; measure_patch reads level, attack, ring, brightness and width instead, of one in the lists or of one not saved yet. |
| Load a preset onto the instrument | Presets footer, Load onto Keys, for the picked row; or a double-click on a row | `load_preset` |  |
| Load a chain onto a channel | Chains footer, Load onto the channel lit in Onto, for the picked row; or a double-click on a row | `load_chain` |  |
| Save an instrument preset or an effect chain | Agent window; Browser, Presets: New preset, and Chains: New chain (shows under Made, right below the row) | `save_preset`, `save_chain` | Described outright, or captured from a channel as the person has set it. A save comes back measured, with where it is outside what the factory patches keep to; one nothing comes out of is refused. |
| Delete a made preset or chain | Made row, × | `delete_patch` |  |

### Painting

| What a person can do | Where | Agent tool | Note |
| --- | --- | --- | --- |
| Read the field, and where each row sits in its depth | Timeline; depth ruler | `list_strokes` |  |
| See whether a stroke plays the same every pass or its passes differ, how many different passes it has, and which one sounds now | The pips on a stroke's lower edge, the lit one the pass that sounds, and the thin line behind its wave for the next; the stroke's info text; in the sound list, a pip beside the kind of a sound whose strokes can be played a way | `list_strokes`, `list_sounds` | differentPasses on a stroke: count, and where the passes differ sounding and next, counted from 1 as the pips stand. Absent for a file or a take, which is a recording, and for a made sound unless it is played a way. It is worked out from what the turns play: two chords the sound plays the same notes on are one pass. takesWay on a sound is the pip on its row: a stroke of it can be played a way. passesCanDiffer marks one whose strokes can take chords in turn. |
| Pick the tool: select, paint, erase, automate, sketch | Paint toolbar; 1 2 3 4 5; B paint, A automate; with the pencil on, a finger holding a tool cell lends the pen that tool until it lifts; in focus mode, the bar under the field (all but automate) | `set_paint_tool` |  |
| Have a pen paint whatever tool is picked while a finger selects, or have both use the tool | Paint toolbar, Pencil: shown once a pen has touched the screen | `set_paint_tool` | With pencil. The pen and the hand are the person's own; the agent paints with add_strokes, whatever the switch says. |
| Pick the brush and its size | Sample row; mixer strip name; toolbar size | `set_brush` |  |
| Set how often a new stroke plays another chord | Randomize, Chords: the right-click menu of a stroke or of a sample in the list, and the first block of a sound's chain in the bottom bar; on a small screen, Piece, Vary | `set_brush`, `add_strokes`, `list_strokes` | vary.chords, whole per cent in steps of 5, kept in the browser and not in the piece. A stroke of a factory sound takes a variant when it is laid and keeps it: add_strokes and list_strokes name it by its seed and its per cent in each kind, and say what it plays (chordSteps is steps along the scale from the sound's own chord). Sounds made in the app, files and takes play as they are. |
| Set how far a new stroke's pace varies | Randomize, Speed: the right-click menu of a stroke or of a sample in the list, and the first block of a sound's chain in the bottom bar; on a small screen, Piece, Vary | `set_brush`, `add_strokes`, `list_strokes` | vary.speed. A phrase that ends is played faster or slower, one that comes round at double or half time; the stroke stays as long. A held chord has no speed to vary. |
| Set how much a new stroke's pattern changes | Randomize, Pattern: the right-click menu of a stroke or of a sample in the list, and the first block of a sound's chain in the bottom bar; on a small screen, Piece, Vary | `set_brush`, `add_strokes`, `list_strokes` | vary.pattern. Rests spread evenly through a phrase, neighbouring notes changing places, a chord without one of its upper notes. |
| Set how far a new stroke's touch varies | Randomize, Touch: the right-click menu of a stroke or of a sample in the list, and the first block of a sound's chain in the bottom bar; on a small screen, Piece, Vary | `set_brush`, `add_strokes`, `list_strokes` | vary.touch. Each note a little harder or softer, early or late, a few cents off; a held chord taken up at another moment. With all four kinds at 0 every stroke is its sound as listed. |
| Vary a stroke again: another variant of its sound | Randomize, Again: the right-click menu of a stroke, and the first block of a sound's chain in the bottom bar; on a small screen, beside Vary under Piece and on the selected stroke's row; the V key | `vary_strokes` | The person's press takes the selected stroke, or with none selected the strokes just laid; the tool takes stroke ids. Each stroke plays the next variant of its sound after the one it plays, one with other notes before one that differs by its touch alone, in one undo step. Refresh a stroke that sounds the same as the last, or reroll a take until it fits. Only factory sounds vary. |
| Give a stroke several chords to take in turn | The stroke's menu, Chords: a right-click on a stroke, Chords on the selected stroke's row, or Find; + adds a turn, a chord of the key under it sets the picked turn, − takes one away | `set_stroke_chords`, `list_strokes` | steps, each how far along the key from the sound's own chord (0 its own, 2 a third up, -3 a fourth down). The stroke plays the first for its first passes, the next after, round and round; its tag on the field and list_strokes say which it is on, and its pips how many different passes that makes. Only factory sounds have chords. Each press in the menu is an undo step; a call is one. |
| Hold a stroke on another chord of the key | The stroke's menu, Chords: with one turn, a chord of the key under it | `set_stroke_chords` | One step. The sound is played again on that chord and stays there on every pass. |
| Set how many passes a stroke stays on each of its chords | The stroke's menu, Chords, Every: 1, 2, 4 or 8 | `set_stroke_chords` | every, a whole number of passes of the stroke's lane (the loop, or the sound's own length where Repeats gave it one), counted from Stop. Send the steps with it. |
| Draw chords nobody chose for a stroke | The stroke's menu, Chords, Random | `set_stroke_chords` | random: four chords the sound can stand on, the first its own, drawn from the piece's seed. Each press, and each call, draws others. |
| Take the chords off a stroke | The stroke's menu, Chords, Reset | `set_stroke_chords` | Empty steps: the stroke plays the one chord its sound, or its variant, is on. |
| See the ways a stroke can be played | The stroke's menu, Way: a right-click on a stroke, or Find; the ways under their families, and beside the one that is on how many different passes it has. Randomize in the bottom bar, Way, with the stroke selected: the same list with every way in it | `list_stroke_ways` | By stroke id. What a person may call a pattern, an arpeggio or a note generator for the stroke. Only the ways that have two different passes or more on the notes the stroke plays are listed, each with what it does, what far changes for it and where far stands when it is picked; the orders and the lengths of a place are listed too. A stroke of audio, and one that takes chords in turn, answers no families and why. |
| See every way of playing there is, drawn, and why a stroke cannot be given some of them | Randomize in the bottom bar, Way, with a stroke selected: all the ways under their families, each with a picture of the passes it plays, the ones with nothing to play on the stroke held and saying what they need; the stroke's menu, Way, Every way, drawn, opens it | `list_stroke_ways`, `select_stroke`, `set_layout` | held in list_stroke_ways: each way that has fewer than two different passes on the stroke, with what it does, what it needs of a sound and why it has nothing to play here. The pictures are the person's: a way that can be given is drawn on the stroke's own notes, a held one on a few notes written for the list, and the agent reads the same in words. To show a person the list, select the stroke (select_stroke) and open Randomize (set_layout with randomizeOpen). |
| Play a stroke a way | The stroke's menu, Way: a press on a way; Randomize in the bottom bar, Way: a press on a way in the list | `set_stroke_way`, `list_strokes` | way, an id from list_stroke_ways. The stroke then plays the way's different passes in turn, one place of the order for each pass of its lane, round and round; its tag on the field and list_strokes say the way. The audio of each pass is rendered first. Each press in the menu is an undo step; a call is one, for all its strokes. |
| Give a stroke another way nobody chose | The stroke's menu, Way, Another way; Randomize in the bottom bar, Way, Another way | `set_stroke_way` | way "another": the next of the ways listed for the stroke, in an order drawn from the piece's seed, never the one it has. Asked again and again it goes through every listed way. |
| Set how far a stroke's way goes | The stroke's menu, Way, How far; Randomize in the bottom bar, Way, How far | `set_stroke_way` | far, 0 to 1, with no way: what it changes is the way's own (farWords in list_stroke_ways). The passes are counted anew, and an amount that leaves fewer than two different passes is not taken. |
| Set the order a stroke's different passes come in | The stroke's menu, Way, Order: In turn, Dealt, Mostly stays or Grows; Randomize in the bottom bar, Way, Order | `set_stroke_way` | order, with no way: in-turn, dealt, mostly-stays or grows. The same passes, laid in another order; nothing is rendered again. |
| Set how many passes each place of a stroke's way lasts | The stroke's menu, Way, Holds: 1, 2, 4 or 8; Randomize in the bottom bar, Way, Holds | `set_stroke_way` | holds, a whole number of passes of the stroke's lane (the loop, or the sound's own length where Repeats gave it one), counted from Stop, with no way. |
| Take the way off a stroke | The stroke's menu, Way, None; Randomize in the bottom bar, Way, None | `set_stroke_way` | way "none", given alone: the stroke plays the same notes on every pass again. |
| See what a stroke plays on the passes it is coming to | The stroke's menu, Passes: a right-click on a stroke, Chords on the selected stroke's row, or Find; the cells, each with its passes and what the stroke plays on them | `list_stroke_passes` | By stroke id. A cell is passes in a row that play the same, from the pass the stroke's lane is on, numbered as the screen numbers them: the chord's name for a stroke that takes chords in turn, which of its different passes for a stroke played a way, "plays" for one with neither, "sits out" for passes a stroke left to chance sits out, and the same in a sentence. A stroke that plays the same on every pass has one cell. |
| Hear what a stroke plays on one pass | The stroke's menu, Passes: a press on a cell | `play_stroke_pass` | pass, as the screen numbers it; left out, the pass the stroke's lane is on now. The audio of that pass plays once beside the piece, at the preview volume, from where the stroke enters its sound; stop_audition stops it. A pass the stroke sits out has nothing to hear, and the tool says so. The agent cannot hear; the person does. |
| Keep a stroke on one pass: Stay | The stroke's menu, Passes, Stay: on the cell that was pressed, or with none pressed on the pass that sounds now; Find, Stay, for the selected stroke | `set_stroke_stay`, `list_strokes` | pass, counted on each stroke's own lane; left out, the pass that sounds now. The stroke then plays what that pass plays on every pass, and sounds on every pass: the menu says beside Passes what it stays on, and list_strokes says the same (stays). A pass the stroke sits out is not kept, and a stroke that plays the same on every pass has none to keep: each is listed under unchanged with why. Each press is an undo step; a call is one, for all its strokes. |
| Let a stroke that stays move again | The stroke's menu, Passes, Stay, pressed while the stroke stays on the picked cell; Find, Stay, for a selected stroke that stays | `set_stroke_stay` | stay false, with no pass. The stroke takes its chords in turn again, or the different passes of its way, and sits out the passes its chance and the seed give it: it kept all of that while it stayed. The audio of each of its chords, or of each pass of its way, is rendered first, inside the piece's limits. |
| Open a stroke's menu | A right-click on a stroke, with any tool in hand; a finger that rests on it for half a second, where a finger takes hold of strokes (the Select tool, or any tool once a pen has touched the screen and Pencil is lit); Chords on the selected stroke's row; Find, Chords of the selected stroke or Way the selected stroke is played | `select_stroke`, `vary_strokes`, `update_strokes`, `remove_strokes`, `merge_strokes`, `split_strokes`, `set_stroke_chords`, `list_stroke_ways`, `set_stroke_way`, `list_stroke_passes`, `play_stroke_pass`, `set_stroke_stay`, `clean_sound`, `pull_instrument` | The menu is the person's way to things that each have a tool: Reverse, Mute and, in a piece read by BPM, Quantize (update_strokes), Split here (split_strokes), Merge (merge_strokes), Delete (remove_strokes), under Sound Clean audio and Pull instrument for the stroke's whole sound (clean_sound and pull_instrument with its soundId), under Randomize Again (vary_strokes), Vary (set_brush) and how often the stroke sounds (update_strokes), the stroke's passes, each to be heard (list_stroke_passes, play_stroke_pass), with Stay (set_stroke_stay), the way the stroke is played (list_stroke_ways, set_stroke_way), and the stroke's chords (set_stroke_chords). A right-click selects the stroke; on one of several selected it keeps them all. |
| Open the menu of a sample in the list | A right-click on a row of the browser's samples, the menu key on the picked row, or under a finger the ⋯ cell on the row: Paint with it, Open its effects, Clean audio, Pull instrument, and Randomize | `set_brush`, `show_channel`, `clean_sound`, `pull_instrument` | The menu is the person's way to things that each have a tool: Paint with it (set_brush with the sound), Open its effects (show_channel with the sound), Clean audio (clean_sound with the sound), Pull instrument (pull_instrument with the sound), and Vary under Randomize (set_brush with vary). On a remote it has neither Clean audio nor Pull instrument: both are the main station's to work. Opening the menu leaves the brush as it is; Paint with it and Open its effects make the sound the brush, as a click and a double-click on its row do. |
| Paint a stroke; drop a sound on the field | Timeline drag, with a mouse, a finger or a pen; drag from browser | `add_strokes` |  |
| Lay a sound as one stroke across the whole piece | Browser, Samples, with the list focused: Return on the picked row | `add_strokes` | startSec 0 and durationSec the loop's length (loopLengthSec in get_state), no row: it takes the first free one, as Return does. A sound shorter than the piece repeats inside the stroke; a fill or a rise, which keeps time and ends, is laid once from the start, by Return and by add_strokes alike. With no rows free the whole way Return lays nothing; add_strokes without a row puts the stroke in the top rows, on what is there, so look at list_strokes first. |
| Answer the offer to extend the loop when a sound dropped on the field is longer than it: Extend the loop, or Keep the loop | The window in the middle of the page that asks after a sound longer than the loop is dropped on the field, laid with a click of the brush or laid with Return: its two answers, Enter and Esc | `answer_loop_offer`, `get_state` | extend true: the piece becomes the first whole bar that holds the sound from where its stroke starts and the stroke as long as the sound, one undo step, and it still comes round as a loop. extend false keeps both and shuts the window. get_state has the offer while it is up (loopOffer), and add_strokes with no durationSec raises it as a drop does. The answer is the person's: the agent gives it once they have said which. |
| Select a stroke | Timeline click | `select_stroke` |  |
| Select several strokes together | Timeline, with the Select tool: Shift and a click on a stroke adds it to the selection, or takes it out again; Mod+A selects every stroke | `select_stroke` | With add, a stroke at a time. The person's Mute, Reverse, Delete, Split and Merge, and Quantize in a piece read by BPM, then work on every selected stroke; the agent's own edits take stroke ids and need no selection. list_strokes and get_state name the strokes selected together (selectedStrokeIds). |
| Merge the selected strokes into one stroke of one new sound | The menu of a stroke that is one of several selected, Merge; Mod+J; Find | `merge_strokes` | By stroke ids, not by what is selected. The strokes are rendered to one take and one stroke of it stands where they were, as one undo step; the answer says what of them is in the audio (place, channel). |
| Split a stroke in two at a place, or every stroke that lies there | Mod+E, at the playhead: the selected strokes it lies on, or with none selected every stroke it lies on; a right-click on a stroke, Split here, under the pointer; Find | `split_strokes` | atSec, a second of the loop, as given: the snap is not applied. By stroke ids, or by a sound, or with neither every stroke that lies there; never by what is selected. The pieces lie end to end and each plays the part of the sound it had: move, fade, mute, reverse or remove a piece after (update_strokes, remove_strokes). The answer says under heard where a cut changes the sound past the join (docs/split.md). The first piece keeps the stroke's id and the answer names the others. Each stroke is cut once, exactly at atSec, in two: one that repeats its sound and is cut inside a repeat gives a second piece that begins partway into that repeat (phaseSec in list_strokes) and comes round as the stroke did. One undo step. |
| Select a part of strokes: the time between two places, on the strokes it was dragged across | Timeline, with the Select tool and a mouse or a pen: a drag from the open field across strokes, which takes the part of each inside its box; Shift and a drag along one stroke; then Shift and a click moves its nearer end, Shift with the left or right arrow its end by a step, and a click or Escape lets go of it | `select_span` | fromSec and toSec, as given: the snap is not applied. By stroke ids, or by a sound, or with neither every stroke that lies there. The strokes are the selection and the part is tinted on them; get_state names it (selectedPart). Over whole strokes only it is those strokes that are selected, as a box drawn round them selects them. Selection points things out to the person: the agent's own edit of a part is edit_span (docs/select-part.md). |
| Copy, cut, paste, delete, duplicate, split, crop, mute or reverse a part of strokes | With a part selected: Mod+C, Mod+X, Mod+V, Delete, Mod+D, Mod+E, Mod+Shift+J, 0 and R; the rows of the stroke's menu, which are then about the part; Find | `edit_span` | action, with the two times of the part: never by what is selected. A stroke is cut at the two ends of the part as split_strokes cuts, and the answer says under heard what of that changes the sound. The agent has no clipboard and needs none: copy with shiftSec and shiftRows puts a copy of the part where it is wanted, and delete takes it off for a cut. One undo step. |
| Carry a part of strokes somewhere else, or a copy of it; nudge it a step | With a part selected: a drag from inside it, which lands where it is let go, with Option held on a Mac and Ctrl elsewhere a copy; the left and right arrows, a step of the snap | `edit_span` | move and copy, with shiftSec and shiftRows. The part takes the place of what its own sound had where it lands, on the rows it shares; the answer says how far it went (wentSec, wentRows), which is less than asked where the piece or the field ends sooner. |
| Move, copy, cut, paste, duplicate or nudge several selected strokes together | With several strokes selected: a drag on one of them moves them all, and with Option held on a Mac and Ctrl elsewhere copies of them; the left and right arrows; Mod+C, Mod+X, Mod+V and Mod+D | `update_strokes`, `duplicate_strokes`, `remove_strokes` | By stroke ids: update_strokes moves each, duplicate_strokes with shiftSec and shiftRows lays copies as far from each other as the strokes are, and remove_strokes takes the originals off for a cut. Mod+D lays the copies after the last of the strokes: shiftSec is then from the start of the first to the end of the last. |
| Move, resize, repeat, trim a stroke; on or off the grid | Stroke body and edges; Cmd+drag on a Mac and Alt+drag elsewhere let go of the snap; left and right arrows | `update_strokes` | Up and down is also nearer and further away: the row sets a stroke's place in the depth. |
| Set how much a stroke's height on the field changes its sound | The row over the field, Piece, Depth | `set_depth` |  |
| Pick the vibe of the piece and how much of it there is | The row over the field, Piece, Vibe | `set_vibe` | get_state reports the vibe. |
| Set how fast strokes left alone sink through the room and fade | The row over the field, Piece, Age | `set_age` | Ageing happens as the loop plays, for a person and an agent alike; list_strokes says how many passes each stroke has left. |
| Fade in and out; crossfade two strokes of a sound | Stroke top corners; toolbar Fade in and Fade out | `update_strokes` | A crossfade is what overlapping strokes of one sound on shared rows do. |
| Set a stroke's own level | Grip on the stroke's line; toolbar Level | `update_strokes` | A sound's level for all of its strokes is its mixer strip. |
| Mute, reverse | Toolbar; 0, R | `update_strokes` |  |
| Quantize a stroke, or every selected one: put its start and its end on the grid | In a piece read by BPM: Mod+U with the stroke selected; a right-click on the stroke, Quantize; Find | `update_strokes` | The agent sets startSec and durationSec itself, to steps of snapSec in get_state, in a piece read by either way. |
| Leave a stroke to chance: it sounds on some passes of the loop and sits the others out | Randomize, Sounds: the right-click menu of a stroke, and the first block of its sound's chain in the bottom bar; on a small screen, the selected stroke's row | `update_strokes`, `add_strokes` | Which passes is drawn from the seed. A stroke sitting the pass out is drawn faint; list_strokes says the same in soundsThisPass, and which of the first passes it sounds on. |
| Draw, move and clear level automation | Automate tool; with a stroke picked, Clear auto in the row over the field; a pen draws it as it paints, by how hard it presses | `update_strokes`, `add_strokes` |  |
| Duplicate | Toolbar; Mod+D | `duplicate_strokes` |  |
| Drag a copy of a stroke somewhere else, and leave the stroke where it is | A stroke dragged with the select tool and Option held on a Mac, Ctrl elsewhere | `duplicate_strokes` | With shiftSec and shiftRows: how far along the loop and how many rows away the copy lands. |
| Cut, copy and paste a stroke | Mod+X, Mod+C and Mod+V with a stroke selected; it is pasted at the playhead, on the rows it came from. With several selected, all of them; with a part selected, the part | `duplicate_strokes`, `remove_strokes` | The agent has no clipboard and needs none: duplicate_strokes with shiftSec puts a copy where it is wanted, and remove_strokes takes the original off for a cut. |
| Delete | Toolbar; Delete | `remove_strokes` |  |
| Erase part of a stroke | Erase tool; a pen scratched back and forth over the paint; the eraser end of a pen that has one | `erase_span` |  |
| Clear the field | Settings, General, Clear field | `clear_strokes` |  |
| Suggest strokes without painting them | An agent's proposal (shows on the field as ghost strokes) | `propose_strokes` | New with the agent: a ghost does not sound, is not saved and is no undo step until it is kept. |
| See what is proposed, who proposed it and why | Ghost strokes on the field; the row over the field, the count; status bar, the hint line | `list_proposals` | With waitSec the agent waits for the person's answer, and reads which were kept and which dropped. A ghost that starts past the end of a piece made shorter since is not drawn; the count says how many wait there, and list_proposals marks each pastEnd. |
| Hear a proposed stroke's sound | Click a ghost with the select tool | `audition_sound` | The agent cannot hear; get_sound with analyze measures instead. |
| Keep a proposed stroke, or all of them | Paint over the ghost, or drag the brush across several; paint toolbar, Keep all | `resolve_proposals` | The answer is the person's: the agent keeps only on their word. A ghost that starts past the end of a piece made shorter since is not kept: it waits (pastEnd in list_proposals) for a longer piece or a drop. Keep all is held while every ghost waits there, as resolve_proposals refuses then. |
| Drop a proposed stroke, or all of them | Erase the ghost; paint toolbar, Drop all | `resolve_proposals` |  |
| Sketch a sound that does not exist yet: draw where it should be and how loud along the way | Sketch tool (5), a drag on the field from the sound's start to its end, up for loud and down for soft; with Paint, or with Select on the open field, Cmd+drag on a Mac and Ctrl+drag elsewhere; a click sketches a short one | `sketch_sound` | A sketch does not sound, is not saved and is no undo step until a sound fills it. The agent gives the line as level points. |
| See the sketches on the field: what was drawn, what was said of each and how far its sound is | Dashed boxes on the field, each with its question under it | `list_sketches` |  |
| Say what a sketch should sound like and have that sound made and put there | The sketch's question: write a few words, press Make or Enter; Stop halts it | `fill_sketch`, `create_sound`, `generate_sound` | The question hands the words to the agent with a brief for the sketch; the agent makes the sound and fills the sketch, which is then a stroke with the drawn line as its level: one undo step. An agent from outside is the one asked, so it calls the same tools itself. Without the agent's model (the static build, no key, signed out) the words pick a generated sound instead. |
| Let a sketch go | The sketch's question, its close cell; Esc in the question | `drop_sketches` |  |
| See the hand: the five sounds focus mode draws with, one of each kind | Focus mode, the bar under the field | `get_hand` | The hand is the person's own, like the brush: kept in the browser, not in the piece. |
| Pick a sound of the hand as the brush, or Any, which takes each in turn | Focus mode, a slot of the hand; Any | `set_hand` | With pick. A press on a slot also plays it: audition_sound plays a sound for the person, since an agent cannot hear. |
| Skip the sound Any has come to | Focus mode, Any pressed again | `set_hand` | With skip. |
| Hold a sound of the hand, so Deal leaves it where it is | Focus mode, the cell beside a slot; a finger or a pen held on the slot; Alt+click or the other button | `set_hand` | With slot and held. |
| Deal the hand: five other sounds at random, one of each kind | Focus mode, Deal; Find | `deal_hand` |  |
| Scatter the hand onto the field, and throw it again another way | Focus mode, Scatter; Find | `scatter_hand` | One undo step. again takes the last throw back first, as Scatter pressed twice does. |
| Make a new sound in the place of the one in hand | Focus mode, New; Find | `generate_sound`, `set_hand` | generate_sound with the kind of the slot, then set_hand with that slot and the new soundId. |
| Drag a sound of the hand onto the field | Focus mode, a slot dragged with a finger, a pen or the mouse | `get_hand`, `add_strokes` | add_strokes with the soundId get_hand names. |
| Leave a sketch without words in focus mode, so the hand fills it | Focus mode, a sketch's question, Hand | `get_hand`, `fill_sketch` | The shape names a kind and the hand's sound of that kind fills the sketch: fill_sketch with that soundId. A sketch given words is made as anywhere, and in focus mode its new sound then takes the slot of its kind. |

### Visuals

| What a person can do | Where | Agent tool | Note |
| --- | --- | --- | --- |
| Open the Visuals tab of the browser: the picture of the piece, and what it is drawn with | Browser tabs, Visuals: the picture at its top with Full and Screen on it, the Behind, Section, Follow and Sync cells under it, then In piece, Styles and Pedals | `show_visuals` | With tab, which also shows the browser where it was put away. The picture needs WebGL 2: where the browser has none, drawn is false in the answer, and the visuals can still be edited and are kept. |
| See the visuals of the piece: which there are, where each is drawn and what its knobs follow | Browser, Visuals, In piece: the list, numbered from 1; the blocks of the Visuals section | `get_visuals` | An agent cannot see the picture: it reads what each visual draws and follows. get_state has the count, the palette and the grain in a line. |
| Have the picture fill the window, and bring the page back | Browser, Visuals, the Full cell on the picture; Escape or a click brings the page back | `show_visuals` | With full. This visit's: not saved with the piece and no undo step. |
| Open the picture in a window of its own, for a second screen or a call, and close it | Browser, Visuals, the Screen cell on the picture; the window is closed as any window is | `show_visuals` | With screen. The window shows the visuals of the piece, never a style that is only being tried. A browser opens a window only on the person's own press: the answer says so when none opened. This visit's: not saved with the piece and no undo step. |
| Measure how far the picture is behind the sound, and see the two drawn against each other | Browser, Visuals, the Sync cell: three lines under the picture (the sound, the strokes at the playhead, the picture's light) and what each is behind the sound | `show_visuals`, `get_visual_sync` | show_visuals with sync switches the view on or off; get_visual_sync reads the measure in milliseconds, for each picture that is painted. It needs audio running and sounds that come in. This visit's: not saved with the piece and no undo step. |
| Have the picture follow the performance, or draw it as its visuals alone make it | Browser, Visuals, the Follow cell: a dot on it while the performance moves the picture | `show_visuals`, `get_visuals` | show_visuals with perform switches it: on until switched off, and kept in this browser, not in the piece. Nothing is set up for it: fewer sounds in thin the picture out, Tone filters it and Space lets its light ring on. get_visuals reads what the performance is doing to the picture now (performed): what is moved, how far, and what took the sounds out. |
| Show the Visuals section of the timeline, and put it away | Browser, Visuals, the Section cell: the section is a lane under the ruler | `show_visuals` | With section. Kept in this browser, not in the piece. add_visual and update_visual show it when they draw a visual for a stretch. |
| See the picture behind the strokes of the field, and how strong it is, and keep it there | Browser, Visuals, the Behind cell; under it Strength and Stay | `show_visuals` | With behind, behindStrength (0.1 to 1) and behindStays: without it the picture is there while the Visuals tab is open. A style that is tried shows there too. Kept in this browser, not in the piece. |
| Show the styles as tiles with their stills or as rows | Browser, Visuals, Styles: the cell beside the group | `list_visual_styles` | How the list is drawn is the person's view. The agent reads the styles in words. |
| See what the music does now, as the visuals follow it, what a knob is moved by and how much of a visual shows | Browser, Visuals, In piece: Music now, the bar under what moves a knob and the arc on the knob, the bar of each visual | `get_visuals` | The bars are this moment's and for the eye. get_visuals says what each knob follows and how far. |
| Switch the Visuals tab between the visuals of the piece, the styles to draw with and the pedals | Browser, Visuals: In piece, Styles and Pedals | `get_visuals`, `list_visual_styles` | Which part is up is the person's view. The agent reads the piece's visuals and the pedals on the picture with get_visuals, and the styles and bends with list_visual_styles. |
| Pick the palette the picture is shown in | Browser, Visuals, In piece: Palette | `set_visual_look` | With palette, one of the ids list_visual_styles gives. It lies over every visual alike. Saved with the piece, and an undo step. |
| Set how much film grain lies over the picture | Browser, Visuals, In piece: Grain | `set_visual_look` | With grain, 0 to 1. Saved with the piece, and an undo step. |
| Pick one of the visuals of the piece, so that its knobs show | Browser, Visuals, In piece: a row of the list; a click on its block in the Visuals section | `show_visuals`, `get_visuals` | With select, the visual's number; 0 picks none. The agent names a visual by its number and needs none picked. |
| Turn a knob of a visual: Level, Size, Glow and Colour of a style, or the knobs a bend has | Browser, Visuals, In piece: the knobs under the picked visual | `update_visual` | knobs, each with knob and value, 0 to 1. One call is one undo step however many knobs it turns. |
| Have a knob of a visual follow something in the music, or stay where it stands | Browser, Visuals, In piece: what a knob follows, beside the knob | `update_visual`, `list_visual_styles` | knobs with follows: a source list_visual_styles names, or "none". The knob is then moved by its source and where it stands says how far. Following its stroke takes a visual that is linked to one. |
| Switch a visual between the two variations of its style, or give it another style | Browser, Visuals, In piece: the variation switch of the picked visual | `update_visual` | variation a or b; a bend has none. kind gives the visual another style or bend where it is, with its place and its link. |
| Draw a visual in a preset of its style, or as the style draws itself | Browser, Visuals, In piece: the strip of stills over the knobs of the picked visual, and the two cells at its ends | `update_visual`, `list_visual_presets` | preset, an id list_visual_presets gives for the visual's kind, or "none". The preset brings its variation, Size, Glow and Colour; Level stays. |
| Draw a visual in a new look made by chance | Browser, Visuals, In piece: Randomize under the strip of the picked visual | `randomize_visual`, `update_visual` | A variation of what it is drawn in. One undo step; Level and the knobs the person turned stay. The looks made in this visit can be gone back to: look, with an id list_visual_looks gives under justMade. |
| Save how a visual is drawn as a preset of your own, and star it | Browser, Visuals, In piece and Styles: Save and the star beside Randomize; the name in the panel Save opens | `save_visual_look`, `set_starred` | Kept in this browser, for every piece. A piece carries the look of each visual whole. The star of a look that is not saved saves it: star true. |
| Draw a visual in a look you saved, or in one made in this visit | Browser, Visuals, In piece: the strip of stills, under Yours and New, and the two cells at its ends | `update_visual`, `list_visual_looks` | look, an id list_visual_looks gives. |
| Delete a look you saved | Browser, Visuals, Styles: the cross on its row under Yours; on a touch screen pressed twice | `delete_visual_look` | Gone for good: undo does not bring it back. A visual that is drawn in it keeps it. |
| Link a visual to the selected stroke, so that it shows while that stroke sounds | Browser, Visuals, In piece: Link, with a stroke selected on the field | `update_visual` | strokeId, an id from list_strokes: never by what is selected. A stroke that is removed takes its visual with it, and a stroke that is cut passes it on to its first part. |
| Unlink a visual from its stroke | Browser, Visuals, In piece: Unlink | `update_visual` | wholePiece true: it is then drawn in the Visuals section for the whole piece. With startBeat and lengthBeats it goes to a stretch of it instead. |
| Have a visual drawn for the whole piece instead of a stretch of it | Browser, Visuals, In piece: Whole piece | `update_visual` | wholePiece true; row with it picks the row. |
| Remove a visual from the piece, or all of them | Browser, Visuals, In piece: Remove under the picked visual, or the cross of a row | `remove_visual` | The visuals after it each count one lower. There is no one press for all of them by hand; all: true is one undo step. |
| Search the visual styles, and read what each one draws and follows | Browser, Visuals, Styles: the search field, the group beside it, and the tiles or rows under each group | `list_visual_styles` | query takes words a style must all have; group lists one group, or the bends. |
| Go through the presets of a style, search the presets of all of them, and add a style in one | Browser, Visuals, Styles: the strip of stills at the foot and the two cells at its ends; Shift with left and right on the list (in rows, left and right alone); the search field, which finds presets too; Add, or the row dragged | `list_visual_presets`, `add_visual` | kind lists the presets of a style and query finds them by words; add_visual takes the one it is to be drawn in as preset. The agent cannot see the picture: what each shows is said in a sentence. |
| See a new look of a style, or of any style at all, made by chance, before adding it | Browser, Visuals, Styles: Randomize at the foot for the picked style; By chance beside the group for any style | `add_visual`, `randomize_visual` | What is only looked at is the person's: the agent adds the style and randomizes the visual, and undo takes it back. |
| Find what you starred and the looks you saved, and add one | Browser, Visuals, Styles: Starred and Yours at the top of the list; the search field, which finds saved looks too; Add, or the row dragged | `list_visual_looks`, `get_picks`, `add_visual` | look adds a style in a saved look; the picks have the stars. |
| Star a style, a bend, a preset of a style or a saved look, and take the star off | Browser, Visuals, Styles: the star of a tile or at the end of a row; the star beside Save, for what is shown | `set_starred`, `get_picks` | Keys are visual:<kind>, visual-preset:<kind>/<preset> and visual-look:<look>. Kept in this browser. |
| Look at a style or a bend alone in the picture before adding it | Browser, Visuals, Styles: a click on a row shows it alone in the picture | `list_visual_styles`, `add_visual` | The look is the person's: an agent cannot see the picture, and no tool shows a style alone. list_visual_styles says in words what each style and each of its variations draws and what it follows; add_visual adds it for the person to see, and undo takes it back. |
| Add the picked style or bend to the piece, drawn for the whole of it | Browser, Visuals, Styles: Add | `add_visual` | kind, with nothing said of where. A piece holds only so many: list_visual_styles says how many under limits. One undo step. |
| Drag a style onto the Visuals section, to draw it for a stretch of the piece | Browser, Visuals, Styles: a row dragged onto a row of the section in the timeline | `add_visual` | row, startBeat and lengthBeats, in beats from 0 at the start of the piece; startBeat alone gives it the length a dropped one has. |
| Drag a style onto a stroke, to link a new visual to it | Browser, Visuals, Styles: a row dragged onto a stroke on the field | `add_visual` | strokeId, an id from list_strokes. |
| Drag one of the visuals of the piece from the list onto the section or onto a stroke | Browser, Visuals, In piece: a row dragged onto the Visuals section or onto a stroke on the field | `update_visual` | row, startBeat and lengthBeats put it on a stretch of the section; strokeId links it. |
| Move the block of a visual in the Visuals section, and drag its ends to make its stretch longer or shorter | Visuals section: a block dragged along its row or to another row; an end of it dragged | `update_visual` | row, startBeat and lengthBeats; what is left out stays. As given: the snap is not applied. A length is held to the end of the piece. One undo step. |
| Stretch the block of a visual over the whole piece | Visuals section: a double click on a block | `update_visual` | wholePiece true. |
| Delete the selected block of a visual with the Delete key | Visuals section: Delete with a block selected | `remove_visual` | By the visual's number, never by what is selected. |
| Nudge the selected block of a visual with the arrow keys | Visuals section: the arrow keys with a block selected | `update_visual` | The agent gives the row and the startBeat it should come to. |
| See which effects of the piece can lie on the picture, and which lie there | Browser, Visuals, Pedals: the list of every effect with its channel; a dot marks one that lies on the picture | `get_visuals`, `get_channel` | get_visuals has the pedals that lie on the picture, numbered from 1, each with its effect as the device tools name it; get_channel lists the effects of a channel. An agent cannot see the picture: x, y, size and turn say where a pedal lies. |
| Lay an effect on the picture as a pedal | Browser, Visuals, Pedals: a press on the row of an effect that does not lie there | `lay_pedal` | channel, soundId for a sound's, and index. With no place given it takes the next free spot of the table. The picture holds eight. Saved with the piece, and an undo step. |
| Pick a pedal, so that its place, size and turn show | Browser, Visuals, Pedals: a press on the row of an effect that lies there; a press on the pedal on the picture | `lay_pedal`, `get_visuals` | lay_pedal with nothing but the effect picks the pedal that lies there and writes nothing. The agent names an effect by its channel and index and needs none picked. |
| Move a pedal on the picture | The picture, in the Visuals tab or filling the window: a pedal dragged; Browser, Visuals, Pedals: Across and Down | `lay_pedal` | x and y, the middle of the pedal as shares of the picture. One call is one undo step, as one drag is. |
| Make a pedal larger or smaller, and turn it | Browser, Visuals, Pedals: Size and Turn under the picked pedal | `lay_pedal` | size, its height as a share of the picture's, and turn, in degrees. |
| Take a pedal off the picture, or all of them | Browser, Visuals, Pedals: Take off under the picked pedal | `lift_pedal` | By the pedal's number in get_visuals. The effect stays on its channel. There is no one press for all of them by hand; all: true is one undo step. |

### Mixing

| What a person can do | Where | Agent tool | Note |
| --- | --- | --- | --- |
| Read the mixer and the output meter | Bottom bar, Mix; header meter | `get_mix` |  |
| Listen to the piece, to one sound in it, to the keys or to the live input, and hear what a change did | The speakers, with Play; the meters of the Mix | `listen` | An agent has no ears, so listen plays the stretch and measures what comes out: level and loudness, the spectrum band by band, the tones that stand out with their notes, width, and how the level moves. Called again after a change it says what moved. It measures and does not judge: whether it is beautiful is the person's to hear. |
| Hear a stretch of the piece, of one sound's channel or of a sound's own recording, or the seam where the loop comes round, as audio | The speakers, with Play; Play on a sound in the browser; the Export panel's loop, played round | `render_audio_preview` | A person hears with their ears. render_audio_preview renders the stretch, at most 30 s, from the exported loop (or reads the recording) and returns it as a WAV: over the bridge it is an MCP audio block, which reaches an agent whose client passes audio to its model. The app's own agent window sends no sound to its model, and listen measures there instead. Nothing is played, saved or changed. |
| Read what an effect's display shows while the sound plays: a compressor's gain reduction, where an LFO stands, what a tracker follows | Effect panel, the display on the plate; the reduction meter beside a strip's EQ, Comp and Limit | `listen`, `get_mix` | listen gives every effect of a channel what its display read over the stretch (lowest, highest, average), and the level going into the effect and coming out of it. get_mix reads the strip tools at this moment. |
| Level, pan, mute and solo a sound | Mixer strip: the fader, the pan knob, the strip's number, which is its switch and is lit while it is heard, and S; F1 to F8 switch the first eight strips; S solos the selected sound | `set_sound_mix` |  |
| Mute and solo the keys and the mic | Mixer strip, its number and S; the F key of the strip's place | `set_channel_mix` | Saved with the piece, and an undo step each. |
| Reset the highest peak a strip holds, or every strip's | Mixer strip, the peak number at its head, or a click on its meter; Bottom bar, Mix, Peaks, Reset | `reset_peaks`, `get_mix` | get_mix reads the peak as peakDb. The peaks are the page's own: not saved with the piece and not an undo step. |
| Merge two channels of the mix into one | Mixer, drag the name of a strip onto another; Find, Merge | `merge_channels`, `get_mix` | The strokes of the first sound play through the second one's strip from then on, at that strip's level, pan, mute and solo. One chain of effects is kept: the one of the channel that has effects, and with effects on both the person is asked, the agent says which with keep. One undo step. |
| Split a merged sound off its channel again | Mixer, the note under a merged strip's name, Split; Find, Split | `split_channel`, `get_mix` | The sound gets a strip of its own at the channel's level, pan, mute and solo, so it is as loud as it was, without the effects: those stay with the channel. One undo step. |
| Take solo off every strip | Bottom bar, Mix, Clear | `set_sound_mix`, `set_channel_mix` |  |
| Switch a strip's ambient EQ and compressor, and the master's limiter, on and off | Mixer strip, EQ, Comp and Limit | `set_strip_tools` | Each is an effect in the channel's chain once added: update_effect turns its knobs, and get_mix says how many dB it is taking off. The master's limiter is there and on in every piece from the start, last in its chain, with Auto gain turning a quiet mix up to its ceiling (update_effect sets autoGain, 0 is off; get_mix reads autoGainDb); add_effect and load_chain put what they add in front of it. A tool whose device cannot be made is refused with a sentence that says so; the cell a person pressed says the same in its title and the info view until a press of it goes through. |
| Master gain; reverb mix, decay, damping, predelay | Chain, Master: the fader, and the plate reverb first among its effects; Master strip of the mix | `set_control` | Saved with the piece; a turn of a fader or a knob is one undo step. The reverb is one of the Master's effects, so the effect tools reach it too; where it was removed, reverb mix above 0 puts it back. |
| Synth, clips and input level and pan | Keys and Mic strips of the mix; MIDI-mapped controls | `set_control` | Saved with the piece; a turn is one undo step. |

### Instrument and effects

| What a person can do | Where | Agent tool | Note |
| --- | --- | --- | --- |
| Switch the device strip between channels | Device strip tabs; the effects row of a mixer strip | `show_channel` |  |
| Open the effects of the sound a stroke or a sample plays | Double-click a stroke on the field with the select or the paint tool, a sample row of the browser, or the name of a mixer strip; Chain at the foot of a sound's strip; a sound's card in the Sound place of the bottom bar while no sound is in hand | `show_channel` | With channel "sound" and the soundId. It also opens the bottom bar when it is folded. |
| Read a channel's instrument and effects | Device strip | `get_channel` |  |
| Choose the instrument | Instrument block, its name; an instrument row of the picker | `set_instrument` |  |
| Pick one of the instrument's own presets; step to the next one and the one before | Instrument block, the preset's name and ‹ ›; a preset row of the picker | `set_instrument_params` | The agent names the preset; get_device lists them in the order the cells step through. |
| Load another instrument on one of its presets in one go | Instrument picker, a preset row under In other instruments | `set_instrument`, `set_instrument_params` | One edit for the person: the instrument starts on the preset. Two calls for the agent: the instrument, then the preset. |
| Hear an instrument's preset before loading it | Instrument picker, a preset row's play cell | `audition_instrument_preset`, `stop_audition` | The agent cannot hear; get_device says what a preset sets. |
| Turn the instrument's knobs | Instrument panel | `set_instrument_params` |  |
| See the instruments of your own making, and which one the piece plays | Browser, Presets: the first rows under Made, each with its sampled keys and its memory; the line under the instrument in the Keys chain | `list_instruments` | They stand in the same list as the app's presets, ahead of the made presets. The line says how much of the Zone Sampler's memory the instrument takes, or that the piece names one that is not here. |
| Hear a made instrument before loading it | Browser, Presets, Made: the play cell on its row; Audition at the foot of the list | `audition_instrument`, `stop_audition` | Its sampled keys one after the other, lowest first, with its sounds as they are edited now. The agent cannot hear it. |
| Play a made instrument under the keys | Browser, Presets, Made: a double press on its row, Return, or Load onto Keys at the foot of the list | `load_instrument` | By id or name. The piece names it from then on, and is saved with it. One undo step. |
| Rename a made instrument | Browser, Presets: Rename at the foot of the list, for the picked instrument | `rename_instrument` |  |
| Open an instrument file as an instrument of your own: an .sfz or a .dspreset with its samples | Browser, Presets: the row Instrument file at the head of the list: Open files, or Folder for a whole folder | `import_instrument` | A browser shows its file picker only to a person. import_instrument reports what the opening said. No other instrument format is read. |
| Load less of an instrument file that did not fit the sample memory, or put its note away | Browser, Presets: Load less and × on the line under the list | `import_instrument` | loadLess true thins it until it fits: mono, one round robin take, one velocity layer, every other key. dismiss true. |
| Export a made instrument as an SFZ or a .dspreset file with its samples | Browser, Presets: sfz and dsp at the foot of the list, for the picked instrument | `export_instrument` | One zip in the person's downloads: the instrument file and each sound as a WAV, as it is edited now. Nothing goes to a server. |
| Delete a made instrument | Browser, Presets, Made: the cross on its row; on a touch screen pressed twice | `delete_instrument` | Gone for good; its take stays under Takes. The one the piece plays cannot go, and the line under the list says so. A saved piece that plays it carries a copy and puts it back when it is opened. |
| Open the sounds of a made instrument: see where each starts and stops, its fades and its level | Browser, Presets: Edit sounds at the foot of the list, for the picked instrument; in the window, the list of its sounds and the wave of the picked one | `edit_instrument_sounds` | With only the instrument it reports every sound, in seconds from the start of the sound as it was made. The window, its zoom (1×, 4×, 16×) and Close, Esc or the dimmed page are the eye's alone: an edit is kept as it is made. |
| Trim a sound of a made instrument: set where the sample starts and where it stops | Edit sounds window: drag an end of the wave, or Left and Right with the keys on it; Start and End | `edit_instrument_sounds` | sound, startSec, endSec (0 is its end as made). The recording is never changed. While the piece plays the instrument the edit stays in the piece, and the library's instrument is left as it is. |
| Fade a sound of a made instrument in and out | Edit sounds window: drag a top corner of the wave along the top edge; Fade in and Fade out | `edit_instrument_sounds` | fadeInSec, fadeOutSec; 0 takes a fade away, as a double-click on its corner does. |
| Set the level of one sound of a made instrument beside the others | Edit sounds window: Level | `edit_instrument_sounds` | gainDb, -24 to 12. The Zone Sampler's Volume sets the whole instrument. |
| Give every sound of a made instrument the same fades | Edit sounds window: Fades to all | `edit_instrument_sounds` | Leave sound out: fadeInSec, fadeOutSec and gainDb then go to every sound. A trim is one sound's own. |
| Hear one sound of a made instrument as it is edited | Edit sounds window: Hear | `edit_instrument_sounds`, `stop_audition` | hear true with sound. At the pitch it was recorded at. The agent cannot hear it. |
| Put a sound of a made instrument, or every sound, back as it was made | Edit sounds window: Reset, Reset all; a double-click on an end of the wave puts that end back | `edit_instrument_sounds` | reset true, with sound or without. In the piece it is one undo step; an edit of the library's instrument is not on the undo history, and this is how one is undone. |
| See where an edit of a made instrument's sounds goes: to this piece, or to the instrument in the library | Edit sounds window: the line over the wave; the line under the instrument in the Keys chain | `edit_instrument_sounds`, `list_instruments` | The answer's in is piece or library, with whether the piece keeps edits of its own and how many sounds differ from the library. in reads or edits one of the two by name. |
| Save this piece's edits of a made instrument's sounds to the instrument in the library | Edit sounds window: Save to instrument | `edit_instrument_sounds` | save "instrument". Every piece that plays the instrument as the library has it plays it so from then on; this piece keeps its own. |
| Save a made instrument as this piece plays it as a new instrument of the library | Edit sounds window: Save as new, then its name and Return or Save; Esc or Cancel lets go | `edit_instrument_sounds` | save "new", with name or without. The piece plays the new one from then on, in the same Zone Sampler: one undo step. The instrument it played is left as it is. |
| Let go of this piece's own edits of a made instrument's sounds | Edit sounds window: Revert | `edit_instrument_sounds` | revert true. The piece plays the instrument as the library has it again, and follows it. One undo step. Refused for a piece that keeps none of its own. |
| Add an effect to the instrument, a sound, the input or the master, as it starts or on one of its presets | Add effect cell at the end of a chain; a row of its picker, return or a double-click; a preset name pressed beside the list; one of the starred or recent effects named in the empty place at the end of a chain | `add_effect` | add_effect takes the preset by name. |
| Add a whole chain to the instrument, a sound, the input or the master, after the effects it has | Add chain cell at the end of a chain, under Add effect; a row on the Chains side of its list, return or a double-click, or Shift+Return to add it and keep the list open; one of the recent chains named in the empty place at the end of a chain | `add_chain` | Its effects go in after the ones there, in the chain's order, and nothing comes off: one undo step takes the whole chain back. On the master, while its limiter is last, they go in front of it and a chain that ends in an Ambient Limiter of its own, the kind the master keeps, is added without it; a limiter of another kind is one of its effects and goes in with them. load_chain is the browser's Load onto, which puts the chain in the place of what is there. |
| Go between the effects and the chains in the list at the end of a chain; search the chains and narrow them | The list of Add effect or Add chain: Effects and Chains at its head; on the Chains side the search, For this channel, All, Recent, Starred and the group chips | `list_patches`, `get_patch`, `get_picks` | Which side is up, the search and the chips are the person's view. The agent lists the chains with list_patches (type "chain", query, category, pack), reads one with get_patch, and what was picked lately with get_picks. |
| Hear a chain from the list at the end of a chain before adding it | The Chains side of the list: the play cell beside the picked chain's count of effects | `audition_patch`, `stop_audition` | The same eight seconds the browser's Chains list plays. The agent cannot hear it; measure_patch reads it. |
| Open a picker, search it and narrow it with its chips | Add effect cell; Instrument block | `list_devices`, `get_device`, `get_channel` | A picker is the person's view. The agent searches with query and category, reads a device's controls and presets with get_device, and what is already in the piece with get_channel. The instrument picker lists the instruments under their families (Pads to Drums) and finds a family by its name: list_devices gives each instrument its family and takes family, so "drum" is the kits; "drums" is taken for it as well, and list_sounds takes "drum" for its drums. |
| Star an effect, an instrument or a preset; see what is starred and what was picked lately | Pickers, the star of a row; Starred and Recent chips | `set_starred`, `get_picks` | Stars and recent picks are the person's own, kept in the browser, not in the arrangement. |
| Turn an effect's knobs, bypass it | Effect panel; a switch among the knobs (Off and On, or one of two) goes over at a press, or at Enter with the keys on it | `update_effect` |  |
| Put an LFO on a knob of an effect, so the knob's value swings by itself | A right-click on the knob (or the menu key with the keys on it): Add LFO. Its settings open at once | `set_knob_lfo` | A modulation, in the modular way: a slow sine at first. One LFO a knob, on any number of knobs. Saved with the piece and in an export; one undo step. The app's own effects take one; a plug-in and the plain filter, EQ, compressor and delay do not yet, and the menu and the tool say so. |
| Set an LFO's shape, its rate and its depth | A right-click on the knob, the row that names its LFO: a small panel with the shapes, Rate and Depth | `set_knob_lfo` | Shapes: sine, triangle, ramp up, ramp down, square, steps (a random place each cycle) and drift (a random glide). The rate is on the clock, not the tempo. The depth is a share of the knob's travel each way. A drag of a fader is one undo step. |
| See which knobs an LFO moves, and how | The knob: a faint arc for the swing, a bright one that moves with the value, a dot at the foot of its ring; its line in the info view | `get_channel` | get_channel gives each effect its lfos, by knob: shape, rateHz and depth. params are where the knobs are set, not where the LFO has them at this moment. |
| Take an LFO off a knob | A right-click on the knob: Remove LFO; Remove LFO in its panel | `remove_knob_lfo` |  |
| Put a knob, a fader or a dial back to its default | A double-click on a knob, a fader or a dial; Delete or Backspace with the keys on it, after a click or a drag on it, or Tab. A switch among the knobs is pressed, so a double-click switches it twice: Delete with the keys on it puts it back, and Tab puts the keys on it without switching it | `update_effect`, `set_instrument_params`, `set_channel_mix`, `set_control`, `set_dial` | The agent sets the value itself: get_device has every knob's default, a strip's fader rests at 0 dB and its pan in the middle, and set_dial takes rest. One step of undo, as a turn is. |
| Drag a point on an effect's display: an EQ band, a filter's cutoff, a compressor's threshold | Effect panel, the display on the plate; the wheel over a band sets its width, a double click puts the point back | `update_effect` | A point sets the same parameters as the knobs, and one drag is one undo step. The agent sets them by name. What the display draws while the sound plays the agent reads with listen: every number the display is drawn from, and for one that is a picture, as a spectrum is, the spectrum of the sound itself. |
| Pick one of an effect's own presets; step to the next one and the one before | Effect panel, the preset's name and ‹ ›; a row of the list the name opens | `update_effect` | The agent names the preset; get_device lists them in the order the cells step through. |
| Hear an effect's preset before loading it or adding the effect | An effect's preset list, a row's play cell; Add effect picker, the play cell beside Presets | `audition_effect_preset`, `stop_audition` | The agent cannot hear; get_device says what a preset sets. |
| Reorder effects | Effect panel ◂ ▸; drag its title bar. The bar follows the effect that moved | `move_effect` |  |
| Remove an effect | Effect panel × | `remove_effect` |  |
| Browse every effect with its own presets, and add one to a channel | Browser, Effects: effects under their kind, the cell in front of a name opens its presets; Return, a double-click or Add at the foot adds the picked row to the channel lit in Onto, and the bottom bar scrolls to the effect that joined its chain | `list_devices`, `get_device`, `add_effect`, `set_layout` | list_devices lists the effects and get_device an effect's presets; add_effect takes the preset by name. set_layout with browserMode "effects" shows the list. |
| Drag an effect into a chain, between two of its effects | Browser, Effects: drag a row onto the chain in the bottom bar; a line marks the gap, and the Add effect cell takes it at the end. Held at the bar's left or right edge, the drag scrolls a chain wider than the bar. With the bar folded or on the Mix, the chain comes up as the drag starts | `add_effect` | add_effect takes index, the place in the chain. |
| Save an effect as it is set as a preset of your own | The save cell among an effect's tools (an arrow into a tray); a name in the field it opens, then return or Save | `save_effect_preset` | Every knob where it stands, kept in this browser under the name. A name the effect has for one of its own presets is refused; the name of one saved before replaces it. |
| Load a preset you saved: on an effect that is loaded, as a new effect, or in a swap | Effect panel, the preset list under Yours and ‹ ›; Add effect picker, the dashed preset names; Browser, Effects, the rows marked yours | `get_device`, `update_effect`, `add_effect`, `replace_effect`, `audition_effect_preset` | get_device lists them as savedPresets. The tools take the name as preset and write its knob values, so the piece never names it. |
| Delete a preset you saved | The cross on its row in an effect's preset list, and on its row in the browser's Effects; on a touch screen pressed twice | `delete_effect_preset` | Gone for good: undo does not bring it back. An effect that is on it stays as it is set. |
| Swap an effect for another, in its place in the chain | The swap cell among an effect's tools (two arrows), or Q with the pointer on the effect (with the bar folded or on the Mix, Q brings the chain up first); then a row of the list it opens, return or a double-click | `replace_effect` | The new effect starts as it comes, or on one of its presets. One undo brings the old one back as it was; Escape leaves it. |

### Plug-ins (desktop app)

| What a person can do | Where | Agent tool | Note |
| --- | --- | --- | --- |
| See the plug-in host, the plug-ins it found, the files that failed and the plug-ins a scan left out | Device strip, Plug-ins | `get_plugins` |  |
| Scan for plug-ins, or scan again from nothing | Plug-ins, Scan and Rescan all | `scan_plugins` |  |
| Try a plug-in again that could not be loaded or was left out | Plug-ins, Try again on its row | `scan_plugins` |  |
| Stop a plug-in scan that is running | Plug-ins, Stop while a scan runs | `stop_plugin_scan` |  |
| Set the buffer plug-ins run at | Plug-ins, Buffer | `set_plugin_buffer` |  |
| Use a plug-in as the instrument or as an effect | Instrument picker; Add effect picker, under Plug-ins | `set_instrument`, `add_effect`, `list_devices` | A plug-in is a device like the app's own once the host has found it. |
| Open and close a plug-in's own window | Device panel, Edit | `open_device_window` | The window is the plug-in maker's and only the person can see into it; the agent turns the same parameters with update_effect and set_instrument_params. |

### Playing

| What a person can do | Where | Agent tool | Note |
| --- | --- | --- | --- |
| Play notes | The keys in the sheet of what plays the Keys (Play block, Set up inputs); computer keys | `note_on`, `note_off`, `play_notes` | The agent names MIDI notes outright, so the keyboard's octave shift (Z, X) has no use for it. |
| Latch; scale lock, key and scale | Chain, Keys, the Play block: Key, and While you play | `set_play_tools` |  |
| Set the key of the piece | Header, Key, after the transport; the same two fields in the Play block of the bottom bar | `set_play_tools` | With root and scale. The chords and the scale lock are in it; generated sounds are made again in it and the factory sounds are rendered and named there, a moment after the change. Uploads and recorded takes stay as they are. An undo step. |
| Set the tuning of the piece | Header, Key: the field after the scale; the same field in the Play block of the bottom bar | `set_play_tools` | With tuning, above the root. Slendro, Pelog, Rast and Bayati set their own scale in the same undo step. What the agent hears names each tone by the key whose tuned pitch is nearest it. An undo step. |
| Turn the computer keyboard on and off: its letters play notes, or are shortcuts | Top bar, the keyboard cell left of Key (in the menu on a small screen); N | `set_play_tools` | The usual key for it is M: M is the mixer here. The agent's notes are MIDI numbers and play either way. |
| Read the chord loop and what each place could take | Chords block: the four cards, and the row of swaps under them | `get_chords` |  |
| Start and stop the chords; feel, rhythm, length, octave; colour on one chord or all | Chords block: Play the loop, and the pickers along the bottom | `set_chords` |  |
| Swap one chord for another of the key; step it round the ring | Chords block: the row of swaps under the cards, for the card that is picked; Step left and Step right; [ and ]; Shift+1 to Shift+7 | `swap_chord` | A press on a card picks the place the swaps, the steps and the keys go to; while Hold is on a card moves the loop, and Swaps go to, 1 to 4 beside Hold, picks the place. The agent names the place outright. |
| Hold the loop on one chord; let the chords drift | Chords block, Hold and Drift | `set_chords` | The drift is drawn from the seed and the round, so it is the same every time; Drift is saved with the chords and an undo step. |
| Roll four new chords, or another for one place | Chords block: New four, and Any at the end of the row of swaps | `generate_chords` |  |
| See the note makers, and what each one's controls, presets and voices are | Chain, Keys, the Notes block between the chords and the instrument: its list, the maker's panel and the picture of what it writes | `list_note_makers` | The picture is the maker's rule run on an example; the agent reads the controls outright. |
| Put a note maker in front of the instrument, set its controls and presets, give its voices instruments, and switch it off | Chain, Keys, the Notes block | `set_note_maker` | A knob turned by hand is one undo step from press to release; a call is one. |

### Performing

| What a person can do | Where | Agent tool | Note |
| --- | --- | --- | --- |
| Show the perform deck in the bottom bar, and go back to the mix | Status bar, Perform; Shift+P; Find; Mix at the start of the deck's head | `set_layout` | With stripView "perform", which also opens a folded bar; "mix" goes back. What is being performed goes on as it is while the deck is put away. |
| In focus mode, swap the hand for the perform bar, and back | Focus mode, Draw and Perform on the top edge of the bar under the field; Shift+P | `set_layout` | With focusBar. The perform bar has the scenes, the hand's five sounds as cues, the dials and Reset; each is the tool of its row here. |
| See the scenes, the sounds that are in, the dials, the cues and where the performance stands | The perform deck: the live set the piece is performed with, and the line in its head | `get_perform` | A performance rides on top of the piece and is never written to it. get_state says in a line whether the piece is being performed. |
| Go to a scene on the next line, and call off one that waits | Perform deck, a scene's pad; the scenes of focus mode's perform bar; a key or a pad mapped to its place | `go_to_scene` | A piece that stands still starts playing. now goes at once; cancel calls off the scene that waits, as a second press does. No undo step. |
| Bring a sound in, or take a sound out, without touching its fader | Perform deck, Sounds in, a sound's cell; in focus mode with the perform bar, a press on a stroke of the sound on the field | `set_sound_in` | All of the sound's strokes go with it, and the keys are a sound too. level puts it somewhere between. The mix stays as composed and it is no undo step. |
| Turn Energy, Space and Tone | Perform deck, Dials: the three knobs, and the pad that moves Energy and Tone under one finger; the sliders of focus mode's perform bar; a controller's knob mapped to a dial | `set_dial` | A dial goes from 0 to 100. rest puts it back, as a double click does. The pad is two dials: two calls. |
| Play a cue on the next beat | Perform deck, Cues, a cue's pad; a key or a pad mapped to its place | `play_cue` | It needs the sound to be on. The agent cannot hear it; the person does. |
| Play a sound of the hand once, as a cue, while performing in focus mode | Focus mode's perform bar, the five sounds of the hand | `play_cue`, `get_hand` | play_cue with the soundId get_hand names: any listed sound plays once on the next beat, and nothing is laid on the field. |
| Make the sample in hand a cue; take a cue away | Perform deck, Cues, the + pad; with Edit on, the × beside a cue | `add_cue`, `remove_cue` | The agent names the sound outright and needs no brush. One undo step each. |
| Keep what is sounding as a scene | Perform deck, Capture, or the + pad at the end of the scenes; the + of focus mode's perform bar | `capture_scene` | Set the sounds and the dials first, then capture. The agent can name the scene in the same call. One undo step. |
| Change a scene: its name, its morph, which sounds it brings in, the dials it sets and what follows it; update it from now, duplicate it, move it | Perform deck, Edit, then the blocks beside the scenes; where the bar is too narrow for all of them, the arrows at the ends of the row, or a swipe, bring the rest on | `edit_scene` | Edit is the person's way to a scene; the agent names the scene outright and needs no screen, so it has no tool for the arrows. One undo step per call. |
| Delete a scene | Perform deck, Edit, Delete | `remove_scene` | One undo step brings it back. |
| Set what a move waits for, how long a scene takes to come in, and whether the set plays itself by its follow rules | The perform deck's head: Go on, Morph over, Follow rules | `set_perform_options` | Saved with the piece, and one undo step. The agent can also set what a cue waits for (cuesOn), which the deck shows beside Cues. |
| Give the piece back as it was composed | Perform deck, Reset; Reset on focus mode's perform bar; a key or a pad mapped to it | `reset_performance` | Every sound as the mix has it, the dials at rest, no scene in play. The scenes and cues stay. |
| Give a key or a pad to a scene, a cue or Reset, and a controller's knob to a dial | Key Map or MIDI Map mode, then the pad or the knob on the perform deck | `map_control`, `get_map`, `unmap_control` | A scene and a cue are mapped by their place in the row (action:perform.scene.2, action:perform.cue.1), Reset as action:perform.reset, a dial as macro:perform.energy, macro:perform.space or macro:perform.tone. They work whatever the bottom bar shows, and the agent maps them without the deck showing. |

### Input, MIDI and export

| What a person can do | Where | Agent tool | Note |
| --- | --- | --- | --- |
| Turn the live input on and off | Device strip, Input; the switch under the name of the Mic strip of the mix | `set_live_input`, `get_live_input` | The first time, the browser asks the person for the microphone. |
| Monitor, level and pan of the input | Device strip, Input, Monitor and In the mix | `set_control` | Saved with the piece, as the input's effects are, and undone with the rest. |
| Measure round-trip latency | Device strip, Input, the Timing line, Measure | `measure_latency` |  |
| Pick the input device and its channels: stereo, mono, or one input alone | Device strip, Input; the device also in Settings, Audio, Input | `set_input_source`, `get_live_input` | Device names show once the person has allowed the microphone. |
| Play two input devices in at the same time: a second device beside the first, with its own channels and level | Device strip, Input, Second input beside the device and the Second input panel it opens; Settings, Audio, Input 2 | `set_second_input`, `get_live_input` | A second microphone or interface on the same Mic channel: both go through its effects, level and monitor switch, and both are in whatever is recorded. Sing listens to the second alone while it plays. It is opened with the live input and closed with it. Chrome and the desktop app; Safari plays one device at a time. Two devices keep time by two clocks. Kept in the browser, not in the piece. |
| Make the second input device a voice over: dry over the music, past the reverb | Device strip, Input, the Second input panel, Voice over | `set_second_input`, `get_live_input` | A voice-over microphone: the second device skips the Mic channel's effects, level, pan and monitor switch and the master's reverb, vibe, Tone and effects, and goes into the master's limiter alone. It is heard whether monitor is on or not, and is in no take of the input; what records the whole output has it. Kept in the browser, not in the piece. |
| Take another program's audio in as the live input: a channel it sends over Ableton Link | Top bar, the note that says a channel is on Link, Use as input; Device strip, Input, the device list; Settings, Audio, Input (the desktop app, with Link on) | `get_live_input`, `set_input_source`, `set_live_input`, `get_state` | A Link Audio channel is an input device like any other, under an id that is the same from session to session. The note's press is set_input_source and then set_live_input; get_live_input marks the channels it is up for (announced), and get_state names them (appearedOnLink). No microphone is asked for; a channel that is not in the session is waited for. Its takes are placed by the beat Link carries, so measure_latency does not apply. Needs a plug-in host that can receive (npm run desktop:host). |
| Pick the output device the sound goes to | Settings, Audio, Output | `set_audio_output`, `get_audio_output` | Where the browser can choose an output (Chrome and the desktop app). Device names show once the person has allowed the microphone, which Show device names asks for. Kept in the browser, not in the piece. |
| Pick the buffer the output device is asked for, from the smallest to 2048 frames | Settings, Audio, Buffer | `set_audio_output`, `get_audio_output` | A buffer is fixed when audio starts. A person's click starts the app again at once; the agent's choice waits for the next start (Start again, in the same rows), since starting again would end its conversation. |
| Record takes with or without the input's effects; let earlier layers fade each pass | Device strip, Input, A take keeps and A new layer | `set_input_source` |  |
| Record the live input onto the field, in time with the loop; on and off while the loop plays | Header transport, Record, the red dot; F9 | `set_recording` | The agent starts and stops it; what is recorded is what the person plays. Neither press stops the loop, and a move of the playhead does not end the recording. |
| Read why Record did not start, and go to the Input tab from there | The note under the record button, after a press with no input to record from | `set_recording`, `get_live_input`, `show_channel` | set_recording fails with the same words: what Record needs, what the browser said of the microphone, and what to do about it. |
| Keep everything that was just played as strokes, with nothing armed | Header transport, Record, Keep; Mod+Shift+C or `; the middle or left pedal | `keep_played` | The buffer hears the agent's own notes too, so play_notes then keep_played puts them on the field as audio. |
| See what is being played on the field, notes and sound, and press a section to keep it | Paint field: the dashed ghost of each section; its corner, or anywhere on it with the select tool | `set_keep_source`, `keep_played` | set_keep_source without arguments lists the sections drawn; keep_played with at keeps the one at that time. |
| Keep what was just played into the live input, with nothing recording | Header transport, Record, Keep (set to Played or Input); the dashed ghost of a section on the field | `keep_played`, `set_keep_source` | Held beside the keys while the input is on: sections where there was sound above the input's own hiss, each a take ("Input 4"). keep_played with at and from "input" keeps one. |
| Choose what Keep listens to: everything played, the keys, the input, all strokes, or the mix | Header transport, Record, the picker in Keep's frame | `set_keep_source` |  |
| Go into a way of recording in the Record panel, see which ways are at work, and go back to the list of them | Device strip, Mic chain, Record: the list of the seven ways, a press on a row; the mark on a row, and beside a way's name at the head of its controls; Record, at the left of that head, back to the list | `set_record_mode` | Going into a way shows its controls and starts nothing. Without arguments set_record_mode lists every way and the ones at work, and says whether the list or a way is up (view). The list is the person's way to a way; the agent names the way outright and reads the marks from running, so it has no tool for the way back. Leaving Play this takes its notes off the field, as going into another way does. The way gone into last is kept in the browser, not in the piece. |
| Sing, hum or whistle a line in and have it play the instrument as notes | Device strip, Mic chain, Record: Sing, Start listening, with Hears on Voice | `set_sing` | Sing opens the live input, as Record does. What is sung is the person's: the agent switches it and reads what was heard (heard.notes). One voice at a time. |
| Play the Keys with the voice, from where the Keys are played | Device strip, Keys chain, Play: Played from, Voice; the same switch in the sheet behind Set up inputs, with Set up Sing beside it | `set_sing`, `set_record_mode` | on true with mode "voice" and playNotes true: playsKeys says whether the voice plays the Keys. It is Sing's own switch shown a second time, so off stops Sing listening. Set up Sing shows Sing in the Record panel of the Mic: set_record_mode with mode "sing". |
| Make mouth percussion: beatbox hits sorted into low, middle and high | Device strip, Mic chain, Record: Sing, Hears, Hits | `set_sing` | heard.hits says each hit and its sound. Kept, each hit is a slice of the voice itself. |
| Snap sung notes to the key of the piece, or sung hits to the grid | Device strip, Mic chain, Record: Sing, Notes: Key (in Hits, the grid: 1/16) | `set_sing` | snap: in Voice it is the piece's key, in Hits a quarter of a beat. Kept in the browser, not in the piece. |
| Set how much Sing quantizes: what a sung note is pulled to (the piece's key, the nearest key, or nothing) and how far | Device strip, Mic chain, Record: Sing, Notes (Free, Keys, Key), and Pull on the Feel side | `set_sing` | pitch and pull. Key is the key the piece is in. With pull under 1 a note keeps some of how it was sung; Free plays it where it was sung, between two keys too (a hosted plug-in plays the nearest key). snap is the one switch this once was: true is the piece's key, false the nearest key. Kept in the browser, not in the piece. |
| Have a sung note wait for its step of the grid, and move kept hits onto a grid, all the way or part of it | Device strip, Mic chain, Record: Sing, Time and Tight on the Feel side (in Hits, the grid on the Notes side) | `set_sing` | grid and tight for Voice: while the piece plays, a note sung a little ahead of a step waits for it, and one sung after it plays at once. hitGrid and tight for Hits, as they are kept. |
| Choose how readily a turn of the voice is a new note: quick, even or steady | Device strip, Mic chain, Record: Sing, Follows on the Feel side | `set_sing` | feel. Quick finds short ornaments; Steady holds through a wide vibrato and an unsure pitch. |
| Have how loud the voice is set how loud each sung note plays | Device strip, Mic chain, Record: Sing, Loud on the Feel side | `set_sing` | dynamics, 0 to 1. Loud and soft are measured against the voice's own range, not the microphone's. heard.notes says how loud each was sung. |
| Give a knob or a fader to the vowel the voice shapes, or to how loud it is, so that singing moves it | Device strip, Mic chain, Record: Sing, Moves: Pick a knob beside Vowel or Loud, then a click on the boxed knob; the two lists beside it for the range, × to take it off | `map_voice`, `unmap_voice`, `set_sing` | The agent gives a knob outright by its id (get_map with controls: true), with the range as from and to; pick: true starts the picking for the person. set_sing lists the knobs under moves, and heard.vowel and heard.loudness say where the voice stands. A knob stays where the voice left it and is saved there with the piece, but its moves are no undo steps; a switch (mute, solo, monitor) is refused. Which knob the voice moves is kept in the browser. |
| Put a filter on the Keys that opens as the vowel opens | Device strip, Mic chain, Record: Sing, Moves, Add a filter | `map_voice` | filter: true. A low-pass after the Keys' effects with its frequency given to the vowel; one undo step takes the filter out. Refused while the vowel already moves a filter on the Keys. |
| Choose the two vowels a knob goes between, or learn them from the voice | Device strip, Mic chain, Record: Sing, Moves, Vowels: the two lists, and Learn | `set_sing` | vowelFrom and vowelTo by name (oo, oh, ah, eh, ee), two different ones. learn: true waits for the person to hold one vowel and then another; the agent cannot sing them. |
| Shape the sound with the voice while the hands play: sung notes off, the knobs still moved | Device strip, Mic chain, Record: Sing, Moves, Play notes | `set_sing` | playNotes false. |
| Keep the voice itself too when keeping sung notes | Device strip, Mic chain, Record: Sing, Keep my voice too | `set_sing` | keepVoice. The voice lands as a take of the input beside the notes, and Keep and Record in the header take the microphone as ever. Off, the microphone is in no take while the voice plays the Keys: keep_played keeps the notes alone and set_recording records what the instrument plays (microphone and records say so). |
| Keep what was sung: the notes as the instrument played them, or the hits as slices of the voice | Device strip, Mic chain, Record: Sing, Keep | `keep_sung` | Takes with strokes where they were sung, one undo step. keep_played keeps everything played instead: the same notes, and the voice as it came in only with keepVoice on. |
| See the pitch and the notes or hits that Sing hears, and read why it did not switch on | Device strip, Mic chain, Record: Sing, the drawing under its choices, and the note that takes the controls' place | `set_sing` | Without arguments set_sing reports what was heard and the note, in the same words. |
| Freeze a moment: the instant that sounds now goes on as an endless still sound | Device strip, Mic chain, Record: Freeze, the pad (Hold to freeze) held down by the pointer or by Space or Enter | `freeze_moment` | hold true holds until hold false: the agent has no finger to keep down. It holds what the keys and the live input sound; play_notes first gives it something to hold. |
| Hold Freeze from a sustain pedal, a pad or a key, so a foot freezes while the hands play | MIDI Map or Key Map mode, then the Freeze pad, then the pedal, the controller's pad or the key | `map_control`, `get_map`, `unmap_control` | The control is action:freeze.hold. It is held while the pedal, the pad or the key is down and let go when it comes up; with Latch a press holds until the next. It works whatever the page shows, and the agent maps it without the Record panel showing: a sustain pedal is kind cc, number 64. A pedal given to it no longer sustains the keys. |
| Latch a frozen moment so it sounds on with the hands free | Device strip, Mic chain, Record: Freeze, Latch | `freeze_moment` | latch. A press then holds until the next press. Kept in the browser, not in the piece. |
| Keep the frozen moment as a take with its stroke | Device strip, Mic chain, Record: Freeze, Keep the moment | `keep_frozen` | The last moment held, from where the hold began to where it died away, at most one pass of the loop. One undo step. |
| See the held sound drawn, and read why nothing was held or kept | Device strip, Mic chain, Record: Freeze, the bars in the pad, and the note that takes the controls' place | `freeze_moment` | Without arguments freeze_moment reports whether a moment is held, how many seconds are in hand and the note. |
| Open a sample, a take or a stroke as a wave to play grains from | Device strip, Mic chain, Record: Grains, Open a sound | `open_grains` | Open takes the selected stroke's sound, else the sound in hand; the tool also takes any soundId. A stroke opens with the spot where it begins in its sound. |
| Press a spot of the wave and hear grains play from there, and drag it | Device strip, Mic chain, Record: Grains, the wave, by the pointer or the arrow keys, Space or Enter with the wave in focus | `play_grains` | on true plays until on false: the agent has no finger to keep down. at is the spot, 0 to 1 through the sound. |
| Keep grains sounding after the press is let go | Device strip, Mic chain, Record: Grains, Hold | `play_grains` | hold. Kept in the browser, not in the piece. |
| Set how long grains are, how far they scatter and how many overlap | Device strip, Mic chain, Record: Grains, Size, Spray, Density | `play_grains` | size in milliseconds, spray 0 to 1, density 1 to 16. Heard at once. Kept in the browser, not in the piece. |
| Set the pitch of the grains from the keys | Any key or MIDI note while grains sound; the readout on the Keys row in Record: Grains | `play_grains` | pitch, a note number: 60 is the sound at its own pitch. While grains sound a key is theirs and does not play the instrument. |
| Scrub: switch the wave to a reel dragged under the hand | Device strip, Mic chain, Record: Grains, Scrub | `scrub_grains` | on. With it on a press plays no grains. Kept in the browser, not in the piece. |
| Drag across the wave and hear the sound under the hand, either way | Device strip, Mic chain, Record: Grains, the wave with Scrub on, by a mouse, a trackpad or a finger, or the arrow keys | `scrub_grains` | from and to, 0 to 1 through the sound, and seconds: one drag at a steady pace. A hand may go as it likes. |
| Keep the last drag across the wave as a take with its stroke | Device strip, Mic chain, Record: Grains, Keep with Scrub on | `keep_grains` | What was heard under the hand, rendered again along the same path. One undo step. |
| Keep what the grains played as a take with its stroke | Device strip, Mic chain, Record: Grains, Keep | `keep_grains` | From the first press to where it died away, at most one pass of the loop. One undo step. |
| Make the open sound the instrument, as grains from the spot | Device strip, Mic chain, Record: Grains, Make it the instrument | `keep_grains` | as "instrument": the Grain instrument under the keys on this spot, Size, Spray and Density, and the sound becomes the sound in hand. |
| See the wave, the spot and the grains drawn, and read why nothing opened, played or was kept | Device strip, Mic chain, Record: Grains, the wave under its choices, and the note that takes the controls' place | `play_grains` | Without arguments play_grains reports the open sound, the spot, the settings, how many seconds are in hand and the note. |
| Have a short call sound and room left to answer it, round after round | Device strip, Mic chain, Record: Answer, Start calling | `answer_piece` | on. The answer is the person's, on the keys or into the live input; the agent can answer with play_notes. Nothing is scored. |
| Choose where the call comes from: the key and the chord that sounds, or the selected stroke | Device strip, Mic chain, Record: Answer, Call: The key, A stroke | `answer_piece` | from. A call from a stroke needs one selected (select_stroke). Kept in the browser, not in the piece. |
| Set how long the call and the room for the answer are | Device strip, Mic chain, Record: Answer, Length, three choices in seconds | `answer_piece` | beats: 2, 4 or 8, reported in seconds too (lengthSec). Heard from the next round. |
| Let the answer just played become the next call | Device strip, Mic chain, Record: Answer, My answer leads | `answer_piece` | lead. It takes the notes of the keys, with the call from the key. |
| Keep what was played in answer, without the call | Device strip, Mic chain, Record: Answer, Keep the answers | `keep_answer` | Takes of the keys and the live input with their strokes; one undo step. Answer is switched off first. |
| See where the round is and the room for the answer on the field, and read why it did not start | Device strip, Mic chain, Record: Answer, the round under its choices and its state at the head; the marked stretch on the field at the playhead; the note | `answer_piece` | Without arguments answer_piece reports the round, which half it is in (phase) and the note. |
| See something to play: a chord, a pattern or a phrase in the key, on the chord that sounds | Device strip, Mic chain, Record: Play this, Kind: Chord, Pattern, Phrase | `show_prompt` | kind. The prompt is made by rule; the tool reports its name, its line of words and its notes. Nothing is scored. |
| Ask for another prompt of the same kind | Device strip, Mic chain, Record: Play this, Show another | `show_prompt` | another, by lot; or shape, by name, which the person has no control for. |
| Read the prompt on a stave, as ghost notes on the field and as marked keys, with its line of words | Device strip, Mic chain, Record: Play this, the stave and the line under it; the field at the playhead; the keyboard in the Keys chain | `show_prompt` | Without arguments show_prompt reports the prompt as it stands and whether it is shown. The marks show only while Play this is the way picked. |
| Keep what was played to a prompt | Device strip, Mic chain, Record: Play this, Keep | `keep_played` | The ordinary Keep of what was played: the prompt is not in it. |
| Record the live input, the keys or the piece onto a tape reel | Device strip, Mic chain, Record: Tape, step 1: Rec, and from Input, Keys or Piece beside it | `tape_reel` | record true until record false, at most a minute; from says what it hears. From Input it opens the live input, as Record does. The reel is the page's, not the piece's. |
| Record fast: record with the reel running at double, so playback is slow and low | Device strip, Mic chain, Record: Tape, step 1: Fast | `tape_reel` | fast, set before recording. Kept in the browser, not in the piece. |
| Play the reel with the piece and stop it | Device strip, Mic chain, Record: Tape, step 2: Play | `tape_reel` | play. It runs round and round, straight into the master, until play false. |
| Drag how fast the reel runs while it plays, so the pitch follows | Device strip, Mic chain, Record: Tape, the Speed strip under the steps, by the pointer, a finger or the arrow keys | `tape_reel` | speed, from -2 to 2: 1 is its own speed, 0 stands still, below 0 is backwards. The reel glides to it. |
| Run the reel at half, normal or double, or reverse it | Device strip, Mic chain, Record: Tape, step 2: Half, Normal, Double, Reverse | `tape_reel` | speed 0.5, 1 or 2; a speed below 0 is Reverse. |
| Make the tape wobble: an unsteady, drifting pitch | Device strip, Mic chain, Record: Tape, Wobble, beside the Speed strip | `tape_reel` | wobble, 0 to 1. Kept in the browser, not in the piece. |
| Play your shadow: what is played comes back seconds later, slower, backwards or lower | Device strip, Mic chain, Record: Tape, step 3: Shadow, On | `shadow_playing` | on. It follows the input or the keys, whichever Tape records from; the agent can play with play_notes. |
| Set how many seconds later the shadow returns, and how it comes back | Device strip, Mic chain, Record: Tape, step 3: after, and the list beside it | `shadow_playing` | afterSec 1 to 12; kind "half", "back" or "octave". Either begins the line afresh. Kept in the browser. |
| Keep what the reel played, moves and all, as a take with its stroke | Device strip, Mic chain, Record: Tape, Keep at the foot (with Reel chosen) | `keep_tape` | what "reel". Rendered sound: the piece carries no speed. One undo step. |
| Keep the line played under the shadow, the shadow, or both as two strokes | Device strip, Mic chain, Record: Tape, the choices at the foot (Line, Shadow, Both), then Keep | `keep_tape`, `tape_reel` | what "line", "shadow" or "both"; keeps in tape_reel sets the choice. One undo step. |
| See where the head of the reel stands and how long it is, and read why nothing was recorded, played or kept | Device strip, Mic chain, Record: Tape, the readout beside Keep and its state at the head, and the note that takes the controls' place | `tape_reel` | Without arguments tape_reel reports the reel, the settings, Shadow, the seconds in hand and the note. |
| Open a sound to clean: find its sudden loud parts and ring them | Clean audio in a sound's menu: a right-click on its row in the browser or on a stroke of it (under a finger the ⋯ cell on the row, or a long press on the stroke); Paint bar: Clean on the selected stroke; Find, Clean audio, for the sound in hand | `clean_sound` | soundId, or inHand true for the selected stroke's sound, else the sound in hand. It finds loud and sudden, not voices. Up to 600 s. |
| Cut a ringed loud part out of the copy, or put it back | Clean window: a press on a ring | `set_clean` | cut and restore take the parts' ids, which clean_sound reports. |
| Mark and cut a part that was not found | Clean window: a press on the wave where no ring is | `set_clean` | add, fromSec to toSec. A press by hand marks a quarter of a second. |
| Drag the edges of a part to take in more or less | Clean window: the bar at either side of a ring, by the pointer or the arrow keys | `set_clean` | edges: id, fromSec, toSec. |
| Choose how a cut is joined: closed up, or filled | Clean window: Join | `set_clean` | join "close" shortens the copy; "fill" keeps its length. Kept in the browser. |
| Set the crossfade length at a join | Clean window: Fade | `set_clean` | fadeMs, 2 to 500. Kept in the browser. |
| Hear a sound before and after cleaning | Clean window: Hear before, Hear after | `set_clean` | hear "before", "after" or "stop". From a little ahead of the first cut, beside the piece. |
| Keep the cleaned copy as a take; the original stays as it is | Clean window: Keep | `keep_cleaned` | A take named after the sound, under Takes and in hand. No stroke is laid or changed. |
| Close Clean without keeping, zoom its wave, and read what was found | Clean window: Close, Esc or the dimmed page; 1×, 4×, 16×; the readout beside Keep | `clean_sound` | close true. Without arguments it reports the parts, how many are cut and how long the copy would be. The zoom is the eye's alone. |
| Open the window: leave the input listening and keep only what stood out | Header transport, Record, Long listen (the window sign beside Keep and its picker in a narrow window): the switch at the top of its panel | `open_window` | on. The person's press opens the live input if it is off; the agent's works only over an input that is already on, and never opens the microphone. The cell is lit while it listens. Nothing leaves the computer. |
| Set how far a sound must stand out from the room to be kept | Header transport, Record, Long listen: Stand out by | `open_window` | standOutDb, 6 to 30. Kept in the browser. |
| See what stood out, each with its clock time, and hear one | Header transport, Record, Long listen: the list of moments, and the play cell on each | `open_window` | Without arguments it lists them; hear plays one by its id, hear 0 stops. At most 30 moments of at most 6 s. |
| Keep a moment as a take | Header transport, Record, Long listen: Keep on a moment | `keep_moment` | id. A take under Takes, in hand as the brush; no stroke is laid. |
| Hand all the moments to Grains | Header transport, Record, Long listen: All to Grains | `keep_moment` | toGrains true: one take of them all, which Grains opens. |
| Let a moment go, or all of them | Header transport, Record, Long listen: × on a moment, and Clear | `open_window` | drop with an id, or clear true. Nothing brings them back. |
| Sample an instrument: play its notes into the live input and have each caught and laid over the keys | Device strip, Mic chain, Record: Instrument, Record notes | `sample_instrument` | on true. The person's press opens the live input if it is off; the agent's works only over an input that is already on, and never opens the microphone. |
| Stop, and make an instrument of the notes caught | Device strip, Mic chain, Record: Instrument, Stop and make it | `sample_instrument` | on false. It is put in the library and under the keys; its sounds are one take. |
| Choose what a key played again does: replace, or take turns | Device strip, Mic chain, Record: Instrument, Again: Replace, Take turns | `sample_instrument` | playedAgain "replace" or "round-robin". Soft and loud takes of a key are velocity layers either way. Kept in the browser. |
| Ask for the key that would be the most use to play next, and hear it rung | Device strip, Mic chain, Record: Instrument, Next key | `sample_instrument` | nextKey true. Octaves first, then fifths, then the widest gap. Nothing is asked for otherwise. |
| Let the last note caught go | Device strip, Mic chain, Record: Instrument, Let it go, beside the last note | `sample_instrument` | dropLast true; dropKey lets every take of one key go. |
| Name the instrument that is being sampled | Device strip, Mic chain, Record: Instrument, Name | `sample_instrument` | name. Left empty it is called Instrument, with a number. |
| See the keys sampled, how far each reaches, and the sample memory used | Device strip, Mic chain, Record: Instrument, the keyboard, and the memory beside Name | `sample_instrument` | Without arguments it reports them, with the last note and the sounds without a pitch that were let go. |
| Open a recording to pull an instrument out of: find and name its notes and hits | Pull instrument in a sound's menu: a right-click on its row in the browser or on a stroke of it (under a finger the ⋯ cell on the row, or a long press on the stroke); Find, Pull instrument, for the sound in hand | `pull_instrument` | soundId, any sound list_sounds lists. Up to 600 s. A note is named for its key; a sound without a steady pitch is a hit. |
| Hear a moment, then keep it or let it go | Pull window: a press on a marked moment hears it, the next press keeps it | `pull_instrument` | hear plays one by its id, 0 stops; keep and letGo take ids. |
| Keep every note at once, or none | Pull window: Keep all notes, None | `pull_instrument` | keepAllNotes true, keepNone true. Hits are kept one by one. |
| Choose the key the kept hits start from | Pull window: Hits from | `pull_instrument` | hitsFrom, a MIDI note; C1 (24) to begin with. One key a hit, upward. |
| Name the instrument and make it from what is kept | Pull window: Name, Make instrument | `pull_instrument` | name; make true. It goes into the library and under the keys; its sounds are one take. |
| Close Pull instrument without making anything, zoom its wave, and read what was found | Pull window: Close, Esc or the dimmed page; 1×, 4×, 16×; the readout | `pull_instrument` | close true. Without arguments it reports the moments, what is kept and the memory it takes. The zoom is the eye's alone. |
| Browse the takes and paint with one | Browser, Samples, Takes | `list_sounds`, `set_brush`, `set_layout` | A take is a sound like any other: add_strokes, set_sound_mix and add_effect work on it. |
| Save a take as a WAV file | Takes row, ↓ | `save_take` | The file lands in the person's downloads. |
| Delete a take | Takes row, × | `delete_take` | Cannot be undone; the agent is told to ask first. |
| Connect MIDI keyboards, choose which is listened to, and hold notes with the sustain pedal | The sheet of what plays the Keys, MIDI | Person only | The browser asks the person for MIDI access, and the keyboard and its pedal are in their hands. The agent plays with note_on and play_notes and holds with the latch (set_play_tools). |
| Turn Key Map or MIDI Map mode on and off, and pick a control in it | Top bar, Key and MIDI at its right end (in the menu on a small screen); Mod+Shift+K and Mod+M; Esc leaves. In a mode, a click on a boxed control or on a row of the list picks it | `set_map_mode` | Shift and a click works a control as usual while a mode is on. |
| Give a button, a marker, or a mixer or device knob a key of the computer keyboard or a controller; take it off; clear all | In a map mode: pick the control, then press the key or move the controller. Delete, the × on a row and Clear all remove; "1–9 to markers" gives the digits to markers 1 to 9 | `get_map`, `map_control`, `unmap_control` | The agent maps outright and needs no mode; only the person can move their own controller for a learn. A button is pressed only while it is on the page; markers and the mixer's and devices' controls work from anywhere. A mapped key is no longer a shortcut or a note. |
| Map a controller to one of the workstation's fixed controls by name: learn, unmap, clear all | MIDI Map mode, as any other control | `get_midi_map`, `map_midi_control`, `unmap_midi_control` | The reverb, master, keys, clips and input controls, named by id. The agent can also bind a message outright, without learn. |
| Connect and disconnect an Ableton Push 2 or 3, and its screen | The sheet of what plays the Keys, Push | `set_push`, `get_push` | The first time, the browser asks the person for MIDI, and for the screen they click Connect screen: a browser shows its USB chooser only on a click. |
| Set what the Push pads and display are: notes, chords, the paint field or the performance; the page; the layout, the octave, accent, the beat light; how bright its lights are | The sheet of what plays the Keys, Push, Pads; the buttons on the Push, and its Setup page | `set_push` | pads: "field" shows the piece on the 64 pads, and "perform" its scenes, sounds and cues. The pages are device, mix, stroke, chords, scale, perform, piece, browse, setup, sets and export. |
| Perform the piece from the Push: scenes and cues on the pads and the buttons beside them, the dials and the sounds on the encoders and the touch strip | The Push, Session pressed twice; the sheet of what plays the Keys, Push, Pads, Perform | `set_push`, `go_to_scene`, `set_sound_in`, `set_dial`, `play_cue`, `capture_scene`, `edit_scene`, `remove_scene`, `add_cue`, `remove_cue`, `set_perform_options`, `reset_performance` | set_push with pads and page "perform" lays it out on the device, which is in the person's hands. Every press and turn there is one of the performing tools: a pad is set_sound_in at its scene's level, Shift and a pad edit_scene, a scene button go_to_scene. |
| See what the Push display shows, and what each of its buttons does right now | The sheet of what plays the Keys, Push; the Push itself; Learn on the Push for its Help | `get_push` | Every button of the device has a job, read back with whether it is lit. Pads, buttons and encoders on the Push do what the tools in this table do, through the same functions (painting, selecting and editing strokes, markers, tempo and length, the browser, Keep, save, export); the device is in the person's hands. |
| Connect and disconnect a KORG nanoKONTROL Studio | The sheet of what plays the Keys, nanoKONTROL Studio | `set_nanokontrol`, `get_nanokontrol` | Works over USB or Bluetooth MIDI. The first time, the browser asks the person for MIDI access. |
| Set the nanoKONTROL Studio scene, mode, bank, and hardware options (auto-show mixer, 0 dB fader cap, toggle buttons, beat light) | The sheet of what plays the Keys, nanoKONTROL Studio; Select and Track ‹/› on the device | `set_nanokontrol`, `get_nanokontrol` | Scene 1 runs Mixer (Banks 0–6 painted stems 1–56, Bank 7 Main), Perform, or Device mode. Left buttons: Track ‹/› steps stem banks, Marker ‹/› steps scenes in Perform mode (markers otherwise), Marker Set captures a scene in Perform mode (tap tempo otherwise), and Cycle + ‹‹ reverses the selected stroke or active stem. Scenes 2–5 forward directly to MIDI Map. |
| Export the piece to a file, of one pass of the loop or many | Header, Export; Mod+Shift+R opens the panel, and again exports | `export_audio` | The files land in the person's downloads. Many passes are rendered from the piece's first, with chance and drift as the seed has them. |
| Choose what an export writes: a WAV, an MP3 or both | Export panel, Format | `export_audio` | The choice is the export's own argument; it stays set in the panel. |
| Choose an export's shape: a one shot with its tail, a loop that ends on the loop's edge, or a fade-out that plays on past the last pass and fades to silence | Export panel, Shape | `export_audio` |  |
| Set how many seconds an export's fade-out takes | Export panel, Fade, with Fade out chosen | `export_audio` | fadeSec. The fade starts where the last pass ends, so the file is its passes and the fade long. |
| Choose how an export comes in: as the piece is, the whole of it on one slow fade, or layer by layer | Export panel, Fade in | `export_audio` | fadeIn: off, whole or layers. By layer the back of the field comes in first, then the front, then the middle. A loop has no fade in. |
| Set how many seconds an export takes to come in | Export panel, Fade in, with Whole piece or By layer chosen | `export_audio` | fadeInSec. Never longer than the passes; it adds nothing to the file's length. |
| Set how many passes an export holds | Export panel, Length | `export_audio` |  |
| See how far an export is, and how loud the file came out | Export cell and panel | `get_state`, `export_audio` | get_state says whether one is rendering and what the last one measured; the tool returns when the files are written. |
| Play an exported file back, or save it again; play a kept export back from the account | Export panel, a file's Play and Save; Kept, Play on a row | Person only | Listening is the person's, and a second download of the file that is here is theirs to ask for. An agent exports again, reads how long and how loud a kept file is with get_kept_exports, and fetches one with save_kept_export. |
| Have each export also kept in the account, or only saved to this computer | Export panel, under the exported files: Keep exports, On and Off | `set_keep_exports` | With keep. On until switched off; the choice is kept in this browser. Signed out, an export goes to the downloads only. |
| See whether the files of the last export got to the account, and how far they are | Export panel, under the exported files: a line for each file | `get_kept_exports`, `get_state` | get_state has it briefly under kept; get_kept_exports with waitSec waits for a file that is on its way. |
| Send the last export to the account now: one made with keeping off, or one whose sending failed | Export panel, under the exported files: Keep | `set_keep_exports` | With keepLast. A file that had begun to arrive carries on from the bytes the server has. |
| See the exports the account keeps, from the website and from the desktop app, and how much room they take | Export panel, Kept at its top: the list, and the line of files and megabytes over it; Look again reads it afresh | `get_kept_exports` | The tool reads the list from the server at each call. Turning the panel to Kept is the person's view. |
| Save a kept export to this computer, whichever machine made it | Export panel, Kept: Save on its row | `save_kept_export` | The file lands in the person's downloads. The whole file is fetched first. |
| Delete a kept export from the account | Export panel, Kept: the × on its row, pressed twice | `delete_kept_export` | Cannot be undone; the agent is told to ask first. A copy in a computer's downloads stays. |
| See the SoundCloud account that is connected, the cover and the text made from the piece, and where its upload is, with the links to the profile and the track | Header, Export, which opens the panel, then Publish at its top or under the exported files; the note in the top bar while an upload runs; on the page, the account's name and the link to the track | `get_soundcloud` | The tool returns what the page shows, both links included. The cover is its variation number, style, ground and texture: no picture is in a tool's answer. Opening the panel is the person's view. |
| Find the site where uploading to SoundCloud is done, from a copy with no server, or where the desktop app's account is connected to SoundCloud | Export panel, Publish, Open ambient.town (in the desktop app, the site its account is on) | `get_soundcloud` | The tool's answer has the site's address: as uploadsAt where this build cannot upload, as connectsAt in the desktop app, which uploads through its account but connects on the site. needs says what to do there. Opening it in a browser and signing in there are the person's. |
| Connect a SoundCloud account, connect it again when SoundCloud no longer takes the sign-in, and disconnect it | Export panel, Publish, Connect, Connect again and Disconnect | Person only | Connecting is the person approving the app on SoundCloud's own page, and the account is theirs to let go of. In the desktop app Connect is on the site, in a browser: the page links there. get_soundcloud says which account is connected, and with waitSec waits for the person to connect one. |
| Write the title, the description and the tags that go up with the track | Export panel, Publish, Title, Description and Tags | `set_soundcloud` | They start as text written from the piece. A field that was set stops following the piece, for a person and an agent alike. |
| Have the model draft the title, the description and the tags | Export panel, Publish, Draft | `set_soundcloud` | With draft. Signed in (the Rails app, or the desktop app once it has signed in to its account's site), with a model key on the server; otherwise the tool says why and the text stays. |
| Copy the title, the description and the tags as plain text | Export panel, Publish, Copy | `get_soundcloud` | The agent reads the text in the tool's answer where the person copies it. |
| Draw another cover from the same piece | Export panel, Publish, Another | `set_soundcloud` | Another steps to the next one. The agent names the variation, so it can also go back to one. |
| Choose how the cover is drawn: its style (brush, grains, haze, rings, ridges, stream, dots, threads), its ground (plain, fade, mesh, glow) and its texture (tape, film, paper, none) | Export panel, Publish, the Style cells beside the cover and the Ground and Texture rows under it | `set_soundcloud` | With coverStyle, coverGround and coverTexture. The browser remembers the three for the next piece; the piece does not carry them. |
| Save the cover as a JPEG file | Export panel, Publish, Download cover | `set_soundcloud` | With saveCover. The file lands in the person's downloads. |
| Choose who can hear the track: private or public | Export panel, Publish, Private and Public | `set_soundcloud` | The agent can set either for the person. The page goes back to private after each upload. |
| See which exported file goes up, and that the piece is to be exported before it can be uploaded or published | Export panel, Publish: the exported files at its top with their Play and Save, or the line that says to export first; the line under Upload and under Publish | `get_soundcloud`, `get_published`, `export_audio` | Nothing is rendered for an upload: what goes up is the last export's file, made as the Export page is set (its passes, its shape, its fades). Without one both tools say so under needs, and export_audio makes it. |
| Choose which of an export's two files goes to SoundCloud: the WAV or the MP3 | Export panel, Publish, WAV and MP3 under the file, when the export wrote both | `set_soundcloud` | With file: wav or mp3. The WAV goes unless the MP3 is chosen, and an export of one file sends that one. |
| Upload the exported piece to SoundCloud as a private track, with its cover and text | Export panel, Publish, Upload | `upload_to_soundcloud` | What goes up is the exported file, so export_audio comes first. Signed in, with a SoundCloud account connected: the Rails app, or the desktop app, which uploads through its account once it has signed in to the account's site. |
| Upload the piece to SoundCloud for anyone to hear | Export panel, Publish, Upload publicly while Public is chosen | Person only | A public track cannot be made private again from here, so publishing is the person's own press. The agent's upload is always private: upload_to_soundcloud refuses while the page is set to Public. |
| Send a file that clips to SoundCloud as it is | Export panel, Publish, Upload anyway | `upload_to_soundcloud` | With allowClipping, after a call that stopped on the clip: the same exported file goes up. |
| Send a failed or cut-off upload again, from the file the server kept | Export panel, Publish, Send again | `upload_to_soundcloud` | With retry, and never by itself. After a cut-off the track may already be on SoundCloud: the tool sends nothing more until the person has looked there, and is then told so with notOnSoundcloud. |
| See what your account has on the Square, how much it may hold there, and where a publish is | Export panel, Publish, turned to Square: the counts under the text, the lines above and under Publish, and the stage under it; the note in the top bar while a publish runs | `get_published` | The tool reads the list from the server and returns what that side of the page shows; get_state has it in brief under published. Opening the panel is the person's view. |
| Turn the Export panel from Export to Publish and back | Export panel, Export and Publish at its top; Publish under the exported files; Find, Show or hide Publish in the export panel, where a piece is uploaded | `get_soundcloud`, `get_published`, `export_audio` | Which page is on screen is the person's view. The tools read and set what either page holds, whichever is shown. |
| Turn the Publish page to one of its two destinations | Export panel, Publish, SoundCloud and Square over the cover; Find, Show Publish for the Square | `get_soundcloud`, `get_published` | Which side is on screen is the person's view, kept in the browser. Each side is read by its own tool, whichever is shown, and the cover and the text are the same for both. |
| Open the Square, the public place where published pieces are listed for anyone to hear | Export panel, Publish, turned to Square, Open the Square (in a copy with no server, Open the Square on the site that publishes) | `get_published` | The tool's answer has its address as place: in the desktop app, which publishes through its account, that is on the account's site. Opening it in a browser and listening there are the person's. |
| Open the page of a piece you published, or copy its address | Export panel, Publish, turned to Square: Open and Copy under the address once a piece is published; Open on a row of Your published pieces | `get_published` | The agent reads the address in the tool's answer where the person opens or copies it: each piece of the list has one, and so has a publish that is done. |
| Choose whether the piece is published as audio, as a playable piece or as both | Export panel, Publish, turned to Square, Audio, Playable and Both over the file | `set_published`, `get_published` | Audio is the exported MP3, a recording. Playable is the piece itself, played live in the browser of whoever opens its page, by itself or by their hand; it waits for no export and gives the piece away whole, which the agent says when it chooses it. Both is one piece that is playable and has the recording beside it. The choice is the page's and starts as audio. The press that publishes stays the person's. |
| Publish the piece on the Square for anyone to hear, or to play | Export panel, Publish, turned to Square, Publish | Person only | A published piece is public under the account's name and takes room under its limits, so publishing is the person's own press: no tool publishes. get_published says what stands in the way of the press (an export that is still to be made is export_audio's), and with waitSec waits for a publish that runs and answers with the address. An export that is only a WAV has its MP3 written at the press, and a playable piece is put together as its file at the press, with its recordings; published as both, the two go up as one piece. |
| Publish a file that clips as it is | Export panel, Publish, turned to Square, Publish anyway | `get_published` | A publish, so the person's own press as well. get_published says by how many dB the file clips, as clipsByDb: the agent lowers the master (set_control master.gain) and exports again (export_audio) for their next press of Publish, or leaves this one to them. |
| See the pieces you have published, each with its length, or that it is playable, and the day it was published | Export panel, Publish, turned to Square, Your published pieces | `get_published` | Each with its pieceId, kind, whether there is audio of it, title, address, length, size and date, the newest first. |
| Delete a piece of yours from the Square, which takes it down | Export panel, Publish, turned to Square, Delete on a row of Your published pieces, which asks first; Cancel leaves it. On the Square itself, signed in: Delete under the date of a piece of your own in the list, and beside Copy link on its page, which asks first; Keep leaves it. Find, Show Publish for the Square | `unpublish_piece` | Cannot be undone; the agent is told to ask first. The piece's page, audio or file, and covers are gone, its address stops working, and it is off the Radio. It makes room under the limits. Nobody but the account that published a piece is shown Delete on it. |

### Theory and modal gravity

| What a person can do | Where | Agent tool | Note |
| --- | --- | --- | --- |
| Inspect active Astra album direction, modal gravity, common tones, 7 role layers, avoid checks, and mutation queue | Theory strip above the field; Status bar, Theory (Shift+T) | `get_theory_state` |  |
| Load one of the 6 bundled Newman Astra direction_*.json presets, import/drop a custom Astra JSON, clear it, or open the right-hand push-pop Theory pane | Theory pane, Direction (Astra JSON) preset picker and Import button; drag-and-drop JSON onto the pane; Shift+T | `set_theory_direction` |  |
| Shift modal gravity (mode including Phrygian), bass pedal, or toggle soft constraint | Theory strip mode/pedal controls; Theory pane, Modal Gravity section | `set_theory_gravity` |  |
| Override or restore which of the 7 role layers (bed, keys, pluck, lead, bass, perc, atmosphere) a sound belongs to | Theory pane, Role Layers row › Role detail page, Mapped Sounds dropdown | `assign_theory_role` |  |
| Apply a natural-language or button intent (density, mood, motion, isolate role) atomically across all 7 role layers | Theory strip quick intent chips; Theory pane, Intent Command input and chips | `apply_theory_intent` |  |
| Propose, accept, reject, or cycle legal mutations grounded in the active Astra direction | Theory strip, Mutate; Theory pane, Mutation Engine card and All moves › page | `mutate_theory` |  |
| Propose a ghost stroke on the paint field for any of the 7 theory role layers (or from nanoKONTROL Theory mode) | Theory pane, Role detail page, Propose Ghost Stroke; Mutation card, + Ghost; nanoKONTROL Studio Theory mode Select buttons | `propose_theory_ghost` |  |

<!-- matrix:end -->

## The tools

<!-- tools:start -->

### Session

| Tool | What it does | |
| --- | --- | --- |
| `get_state` | Read the session | reads only |
| `get_guide` | Read the guide | reads only |
| `start_audio` | Wait for audio |  |
| `set_theme` | Change the colour scheme |  |
| `set_plate_look` | Change how effects and instruments are drawn |  |
| `set_layout` | Arrange the panes |  |
| `get_picks` | Read what is starred and what was picked lately | reads only |
| `set_starred` | Star something, or take its star off |  |
| `set_outside_agent` | Let an outside agent in |  |
| `set_agent_key` | Find the agent window's key |  |
| `set_app_update` | Look for a newer version of the app |  |
| `ask_app_permission` | Ask the Mac to allow the app something |  |
| `set_agent_model` | Pick the agent's model |  |
| `save_now` | Save now |  |
| `get_performance` | Processor and memory | reads only |
| `new_session` | Start a new session | cannot be undone |
| `set_start` | Draw another start |  |
| `list_saved_sessions` | List saved sessions | reads only |
| `save_session` | Save the session |  |
| `open_session` | Open a saved session | cannot be undone |
| `delete_saved_session` | Delete a saved session | cannot be undone |
| `sync_session` | Check the account |  |
| `settle_newer_save` | Pick this or the newer save | cannot be undone |
| `save_session_file` | Save the session to a file |  |
| `open_session_file` | Open a session file | cannot be undone |
| `list_piece_folders` | List added piece folders and .ambient files |  |
| `remove_piece_folder` | Remove a folder from Pieces |  |
| `set_account_name` | Change your name, as others see it |  |
| `invite_person` | Invite someone; see or cancel invitations | cannot be undone |
| `share_session` | Share a piece with someone, or end the share | cannot be undone |
| `copy_shared_session` | Take a copy of a shared piece |  |
| `get_stations` | Read the stations | reads only |
| `set_station` | Control mode or play here |  |
| `find_tools` | Find a tool | reads only |
| `get_notes` | Read what is known about a kind of sound | reads only |

### Transport and history

| Tool | What it does | |
| --- | --- | --- |
| `set_transport` | Play, pause or stop | needs audio |
| `seek` | Move the playhead | needs audio |
| `set_tape_speed` | Push or pull the tape | needs audio |
| `set_timeline_view` | Follow the playhead; zoom the timeline |  |
| `set_loop` | Loop on or off |  |
| `set_loop_brace` | Loop a part of the piece |  |
| `set_length` | Set the length |  |
| `insert_bars` | Insert bars |  |
| `answer_loop_offer` | Extend the loop for a long sound, or keep it |  |
| `set_time` | Time based or BPM based; signature; grid |  |
| `set_realign` | Choose when the piece comes round |  |
| `set_pass` | Go to a pass |  |
| `set_seed` | Set the seed |  |
| `set_tempo` | Set the tempo |  |
| `set_link` | Ableton Link |  |
| `undo` | Undo |  |
| `redo` | Redo |  |
| `set_marker` | Set a marker |  |
| `remove_marker` | Remove a marker |  |
| `go_to_marker` | Go to a marker | needs audio |

### Sounds

| Tool | What it does | |
| --- | --- | --- |
| `list_sounds` | List sounds | reads only |
| `get_sound` | Read a sound | reads only |
| `audition_sound` | Play a sound | needs audio |
| `stop_audition` | Stop the audition |  |
| `save_sound_to_library` | Keep a sound in the library | needs audio |
| `delete_library_sound` | Delete from the library | cannot be undone |
| `list_local_folders` | See the local folders, or read them again |  |
| `remove_local_folder` | Remove a folder from Local |  |
| `clear_local_sounds` | Remove every folder added under Local |  |
| `set_watched_folder` | See or stop the voice memos folder |  |

### Making sounds

| Tool | What it does | |
| --- | --- | --- |
| `list_devices` | List instruments and effects | reads only |
| `get_device` | Read a device | reads only |
| `create_sound` | Make a sound |  |
| `update_sound` | Change a made sound |  |
| `delete_sound` | Delete a made sound | cannot be undone |
| `generate_sound` | Generate a sound |  |

### Presets and chains

| Tool | What it does | |
| --- | --- | --- |
| `list_patches` | List presets and chains | reads only |
| `list_packs` | List the packs | reads only |
| `get_patch` | Read a preset or chain | reads only |
| `load_preset` | Load a preset | needs audio |
| `load_chain` | Load a chain | needs audio |
| `add_chain` | Add a chain | needs audio |
| `audition_patch` | Preview a preset or chain | needs audio |
| `measure_patch` | Measure a preset or chain | reads only |
| `save_preset` | Save an instrument preset |  |
| `save_chain` | Save an effect chain |  |
| `delete_patch` | Delete a made preset or chain | cannot be undone |

### Painting

| Tool | What it does | |
| --- | --- | --- |
| `list_strokes` | List strokes | reads only |
| `add_strokes` | Paint strokes |  |
| `update_strokes` | Edit strokes |  |
| `vary_strokes` | Vary strokes again |  |
| `set_stroke_chords` | Set the chords of strokes |  |
| `list_stroke_ways` | List the ways a stroke can be played | reads only |
| `set_stroke_way` | Set the way strokes are played |  |
| `list_stroke_passes` | List a stroke's passes | reads only |
| `play_stroke_pass` | Play a pass of a stroke | needs audio |
| `set_stroke_stay` | Keep strokes on a pass (Stay) |  |
| `remove_strokes` | Delete strokes |  |
| `duplicate_strokes` | Duplicate strokes |  |
| `erase_span` | Erase part of the field |  |
| `split_strokes` | Split strokes |  |
| `select_span` | Select a part of strokes |  |
| `edit_span` | Edit a part of strokes |  |
| `clear_strokes` | Clear the field |  |
| `set_depth` | Set the depth of the field |  |
| `set_age` | Set how fast strokes age |  |
| `set_vibe` | Set the vibe of the piece |  |
| `select_stroke` | Select a stroke |  |
| `merge_strokes` | Merge strokes into one | needs audio |
| `set_paint_tool` | Pick the paint tool |  |
| `set_brush` | Pick the brush |  |
| `propose_strokes` | Propose strokes |  |
| `list_proposals` | Read the proposals | reads only |
| `resolve_proposals` | Keep or drop proposals |  |
| `sketch_sound` | Sketch a sound to be made |  |
| `list_sketches` | Read the sketches | reads only |
| `fill_sketch` | Fill a sketch with a sound |  |
| `drop_sketches` | Let sketches go |  |
| `get_hand` | Read the hand | reads only |
| `deal_hand` | Deal the hand |  |
| `set_hand` | Pick, hold or fill a slot of the hand |  |
| `scatter_hand` | Scatter the hand on the field |  |
| `list_visual_styles` | List the visual styles and bends | reads only |
| `list_visual_presets` | List the presets of the visual styles | reads only |
| `get_visuals` | Read the piece's visuals | reads only |
| `add_visual` | Add a visual |  |
| `update_visual` | Change a visual |  |
| `randomize_visual` | Draw a visual in a new look made by chance |  |
| `list_visual_looks` | List the looks of the visual styles | reads only |
| `save_visual_look` | Save a visual's look as a preset of the person's |  |
| `delete_visual_look` | Delete a saved look of a visual style | cannot be undone |
| `remove_visual` | Remove a visual |  |
| `set_visual_look` | Set the palette and grain of the picture |  |
| `show_visuals` | Show the Visuals tab, section, picture or window |  |
| `get_visual_sync` | Measure the picture against the sound | reads only |
| `lay_pedal` | Lay an effect on the picture as a pedal | needs audio |
| `lift_pedal` | Take a pedal off the picture |  |

### Mixing

| Tool | What it does | |
| --- | --- | --- |
| `get_mix` | Read the mix | reads only, needs audio |
| `set_sound_mix` | Mix a sound | needs audio |
| `merge_channels` | Merge two channels of the mix | needs audio |
| `split_channel` | Split a merged sound off its channel | needs audio |
| `set_channel_mix` | Mute or solo the keys or the mic | needs audio |
| `reset_peaks` | Reset the peak numbers of the mix | needs audio |
| `set_strip_tools` | Switch a strip's EQ, compressor or limiter | needs audio |
| `set_control` | Turn a fixed control | needs audio |
| `listen` | Listen to the piece or a channel | needs audio |
| `render_audio_preview` | Render a preview to hear | reads only, needs audio |

### Instrument and effects

| Tool | What it does | |
| --- | --- | --- |
| `get_channel` | Read a channel | reads only, needs audio |
| `show_channel` | Show a channel |  |
| `set_instrument` | Choose the instrument | needs audio |
| `set_instrument_params` | Turn the instrument's knobs | needs audio |
| `audition_instrument_preset` | Preview an instrument's own preset | needs audio |
| `audition_effect_preset` | Preview an effect's own preset | needs audio |
| `add_effect` | Add an effect | needs audio |
| `update_effect` | Turn an effect's knobs | needs audio |
| `set_knob_lfo` | Put an LFO on an effect's knob | needs audio |
| `remove_knob_lfo` | Take the LFO off an effect's knob | needs audio |
| `move_effect` | Reorder an effect | needs audio |
| `remove_effect` | Remove an effect | needs audio |
| `replace_effect` | Swap an effect for another | needs audio |
| `save_effect_preset` | Save an effect preset | needs audio |
| `delete_effect_preset` | Delete a saved effect preset | cannot be undone |
| `open_device_window` | Open a plug-in's own window | needs audio |
| `get_plugins` | Read the plug-in host | reads only |
| `scan_plugins` | Scan for plug-ins |  |
| `stop_plugin_scan` | Stop the plug-in scan |  |
| `set_plugin_buffer` | Set the plug-in buffer |  |
| `pull_instrument` | Pull an instrument out of a recording |  |
| `import_instrument` | Load less of an opened instrument file |  |
| `export_instrument` | Export a made instrument as SFZ or .dspreset |  |
| `list_instruments` | List the made instruments | reads only |
| `audition_instrument` | Preview a made instrument | needs audio |
| `edit_instrument_sounds` | Edit the sounds of a made instrument |  |
| `load_instrument` | Play a made instrument under the keys | needs audio |
| `rename_instrument` | Rename a made instrument |  |
| `delete_instrument` | Delete a made instrument | cannot be undone |

### Playing

| Tool | What it does | |
| --- | --- | --- |
| `note_on` | Hold notes | needs audio |
| `note_off` | Release notes |  |
| `play_notes` | Play a phrase | needs audio |
| `set_play_tools` | Latch, scale lock, the key and tuning |  |
| `get_chords` | Read the chords | reads only |
| `set_chords` | Set up the chords |  |
| `swap_chord` | Swap one chord |  |
| `generate_chords` | Generate new chords |  |
| `list_note_makers` | List the note makers | reads only |
| `set_note_maker` | Put a note maker in front of the instrument |  |

### Performing

| Tool | What it does | |
| --- | --- | --- |
| `get_perform` | Read the performance | reads only |
| `go_to_scene` | Go to a scene |  |
| `set_sound_in` | Bring a sound in or take it out |  |
| `set_dial` | Turn Energy, Space or Tone |  |
| `play_cue` | Play a cue |  |
| `add_cue` | Make a sound a cue |  |
| `remove_cue` | Take a cue away |  |
| `capture_scene` | Capture what is sounding as a scene |  |
| `edit_scene` | Change a scene |  |
| `remove_scene` | Delete a scene |  |
| `set_perform_options` | Set how moves land |  |
| `reset_performance` | Give the piece back as composed |  |
| `get_theory_state` | Read theory direction and modal gravity | reads only |
| `set_theory_direction` | Load or clear an Astra album direction |  |
| `set_theory_gravity` | Shift mode, bass pedal, or soft constraint |  |
| `assign_theory_role` | Assign a sound to one of the 7 role layers |  |
| `apply_theory_intent` | Apply an intent across the 7 role layers |  |
| `mutate_theory` | Propose, accept, reject, or cycle legal mutations |  |
| `propose_theory_ghost` | Propose a ghost stroke for a theory role layer |  |

### Input, MIDI and export

| Tool | What it does | |
| --- | --- | --- |
| `sample_instrument` | Sample an instrument played into the input |  |
| `walk_catch` | Catch a sound with a remote's microphone |  |
| `take_catch` | Take a part of a catch from a remote |  |
| `set_live_input` | Live input on or off | needs audio |
| `get_live_input` | Read the live input | reads only |
| `set_input_source` | Choose the input device and how takes are recorded |  |
| `set_second_input` | A second input device beside the first |  |
| `get_audio_output` | Read the audio output | reads only |
| `set_audio_output` | Choose the output device and the buffer |  |
| `set_recording` | Record the live input | needs audio |
| `keep_played` | Keep what was just played | needs audio |
| `set_keep_source` | Choose what Keep listens to |  |
| `set_sing` | Sing it in: notes or hits from the voice |  |
| `map_voice` | Give a knob to the voice |  |
| `unmap_voice` | Take a knob off the voice |  |
| `keep_sung` | Keep what was sung | needs audio |
| `save_take` | Save a take as a WAV file |  |
| `delete_take` | Delete a take | cannot be undone |
| `measure_latency` | Measure round-trip latency | needs audio |
| `get_midi_map` | Read the MIDI map | reads only |
| `map_midi_control` | Map a MIDI control |  |
| `unmap_midi_control` | Remove a MIDI mapping |  |
| `export_audio` | Export to a file | needs audio |
| `set_record_mode` | Show a way of recording in the Record panel |  |
| `freeze_moment` | Freeze a moment as an endless still sound |  |
| `keep_frozen` | Keep the frozen moment as a take | needs audio |
| `open_grains` | Open a sound as a wave for grains | needs audio |
| `play_grains` | Play grains from a spot of the open sound |  |
| `keep_grains` | Keep what the grains played | needs audio |
| `answer_piece` | Call, and leave room for an answer |  |
| `keep_answer` | Keep what was played in answer | needs audio |
| `show_prompt` | Show something to play |  |
| `tape_reel` | Record onto the tape reel and play it by hand |  |
| `shadow_playing` | Return what is played as a shadow |  |
| `keep_tape` | Keep what the tape or the shadow sounded | needs audio |
| `scrub_grains` | Scrub across the open sound by hand |  |
| `clean_sound` | Open a sound to clean loud parts out of |  |
| `set_clean` | Cut loud parts and set how they are joined |  |
| `keep_cleaned` | Keep the cleaned copy as a take | needs audio |
| `open_window` | Leave the input listening for what stands out |  |
| `keep_moment` | Keep a moment the open window heard | needs audio |
| `get_soundcloud` | Read SoundCloud | reads only |
| `set_soundcloud` | Set up the SoundCloud track |  |
| `upload_to_soundcloud` | Upload to SoundCloud | cannot be undone |
| `get_published` | Read what is published on the Square | reads only |
| `set_published` | Choose what is published on the Square |  |
| `unpublish_piece` | Delete a published piece from the Square | cannot be undone |
| `get_kept_exports` | Read the exports the account keeps | reads only |
| `set_keep_exports` | Keep exports in the account, or not |  |
| `save_kept_export` | Save a kept export to this machine |  |
| `delete_kept_export` | Delete a kept export | cannot be undone |
| `get_map` | Read the key and MIDI maps | reads only |
| `set_map_mode` | Key or MIDI Map mode |  |
| `map_control` | Map a key or controller |  |
| `unmap_control` | Remove a mapping |  |
| `get_push` | Read the Push | reads only |
| `set_push` | Connect and set up the Push |  |
| `get_nanokontrol` | Read the nanoKONTROL Studio | reads only |
| `set_nanokontrol` | Connect and set up the nanoKONTROL Studio |  |

<!-- tools:end -->

## What has not been checked

- No real model has answered in the window: the work was done without a key.
  The chat loop is tested against a stand-in provider that speaks Anthropic's
  wire format, in the test suite and in a browser. That goes for finding
  tools too: whether a model looks a tool up when it should, and how well it
  words its search, has only been tried with a script in the model's place.
- WebMCP is registered through the draft API and tested against a stand-in
  `navigator.modelContext`. It has not been run in a browser that ships
  WebMCP, nor from Codex itself. `window.ambientLive` was driven from a
  headless Chromium.
- The plug-in tools have not been run against a real plug-in host.
- The tools on a remote have been run between whole stations on a line kept
  in memory, under a clock the tests move. They have not been run between two
  browsers by an agent.
- Nothing was listened to. Made sounds are checked by measurement, and so
  is `listen`: in a headless Chromium a sine on the keys read as its note to
  the cent, halving a fader read as 6 dB, and a compressor's gain reduction
  came back with the level before and after it. Whether its numbers lead a
  model to a mix a person likes has not been tried: no model has used it.
- The agent pane follows the design canvas (board Y). The sketch has Undo on
  every step and "Step 5 of about 7"; the pane has Undo only where the
  history can take the step back, and no total.
