# Live input: recording and looping

Play an instrument in through an audio interface, hear it through effects, and
record it onto the paint field as strokes. Recording runs with the loop: every
time the loop comes round, what was played is laid down as a stroke of its own
and the next pass is played over it. The takes are sounds like any other, so
they can be painted with, trimmed, reversed, faded and exported.

Recording is armed before playing, and it goes on and off while the loop
plays. **Keep** is the other way round: what is played into the input always
runs into a short buffer and is kept afterwards, a section at a time, with
nothing armed at all. It uses the same recorder and the same clock; see
`docs/keep.md`.

## What is on the screen

**Device strip → Input.** The block's groups, each under its name:

| Group | What it does |
|---|---|
| Input: the device | Which input the browser opens. Names appear once the microphone has been allowed; the choice is kept for the next visit. A device that is no longer there falls back to the default one. On Linux, another program's output can come in through a PipeWire virtual input (`docs/pipewire.md`). In the desktop app with Link on, the channels other Link programs send are listed after the hardware inputs (`Link: Main (Studio)`): see "Link Audio in" in `docs/link.md`. |
| Input: Stereo / Mono / In 1 / In 2 | Stereo keeps inputs 1 and 2 left and right. Mono sums them into the middle. In 1 and In 2 take one input alone, in the middle: a mono microphone or a guitar on one socket of a stereo interface. A device with one channel is always in the middle. |
| Level coming in | The level the device sends, before effects, level and the monitor switch, so it reads with the monitor off: a meter with its scale, a mark that holds the highest level of the last two seconds, and that peak as a number. |
| In the mix | Level and Pan of the channel, after its effects. |
| A take keeps `With effects` / `Dry` | Whether takes carry the input's effect chain and level, or the input as it comes in. |
| A new layer `Keep` / `−1.5` / `−3` / `−6` | The tape loop: how many dB the earlier layers of a recording drop each time the loop lays down a new one. See below. |
| Monitor: Hear myself | Hear the input through the mix. Recording works with it off. |

Along the block's foot is **Timing**: how far a take is moved earlier to sit
where it was played, in words, the figures behind it, and Measure. The info
view of the line gives every figure.

**Transport.** The red dot, or **F9**. Record opens the input if it is off, starts the
loop if it is not running, and records from where the playhead is. Press again
to stop recording; the loop plays on with the take in it.

**While a voice plays the Keys** (Voice, in the Play block of the Keys: Sing
with its notes on) and is not kept too, Record records what the instrument
plays in place of the microphone, after the instrument's effects and level,
and lays the take where it was sung. The button says "Record what your voice
plays" then. Switched under a recording, the layer in hand ends there and the
next is a layer of its own (`docs/sing.md`).

**When there is no input to record from.** The press does not sit silent: the
dot is ringed and a note hangs under it that says what Record needs, what the
browser said of the microphone, and what to do about it. No device found:
plug one in and pick it under Device on the Input tab. Not allowed: allow it
beside the address in a browser, under System Settings, Privacy & Security,
Microphone for the desktop app; and a page shown inside another page (a
preview in a frame) is told to open the app in a tab of its own. **Show
Input** on the note brings the Input tab forward, in front of the mix. A Link
channel picked as the input says in the same note why it cannot be recorded
(`docs/link.md`): a browser tab has no way in from Link, the host needs
building again, or the channel is still waited for. The
note takes no focus. It is said once: the top bar's own red line does not
repeat it. Shutting the note (Close, Escape from inside it, Show Input, a
press anywhere else) lets the reason go, ring and all, since it has been
read; the next press on Record that cannot start says it again, and the
input coming on clears a refusal that was the input's. The loop is not
started for a recording that did not start, and one that is playing plays
on.

A press that got no take going for some other reason (the loop never ran,
audio has not started) gets the same note without **Show Input**: the Input
tab has nothing to do with it. A take that did start and was then cut short
(one that could not be laid on the field, or a capture that ended of itself)
is headed **Recording was cut short** instead, so the note never claims a
recording never started when it did. While the recording still runs (a take
could not be laid, and the next pass is being recorded) there is no note
under a lit button: the top bar's one line says it, and hands it to the note
when the recording ends.

## On and off while the loop plays

Record is a switch, and the loop does not know about it. Neither press stops,
starts or moves the transport, and nothing that is playing is touched: a
press only begins or ends what is written down. So a set can be played with
the loop running throughout and Record pressed for the passages that should
stay.

- **On.** Recording starts where the playhead is. If the input was off it is
  opened first, which is the one wait (the button says `Opening the input…`);
  with the input already on it is immediate.
- **Off.** The layer in hand ends where the playhead is and lands a moment
  later. The button is ready again as soon as it has.
- **What ends a recording.** A second press, F9, or stopping the transport.
  Nothing else.
- **What does not.** Moving the playhead (the ruler, Home, a marker), a change
  of tempo or of the piece's length, a pass picked in the lane, and Ableton
  Link pulling the field into step. Each of these cuts the layer in hand
  where the playhead was, lays it down, and begins the next where the
  playhead now is. The capture runs on underneath, so the two are cut on one
  frame and nothing that came in is lost between them. Before, any of them
  ended the recording without a word, which with Link on could happen by
  itself.
- **A change of tempo.** The layer it cuts lands on the beat it was played
  on, which at the new tempo is another second; it is as long as it sounded,
  and its line is found again there, so it does not share one with a stroke
  it now lies over.
  (Before, it landed at the old tempo's second, and one from late in the
  loop could land past the end of a loop the faster tempo had made shorter,
  with a length below nothing, which the arrangement then refused to play.)
  A layer the piece was made shorter under, so that it starts past the new
  end, is dropped, as a stroke there would be.
- **Not pressed in time.** What was played into the input with Record off is
  held for one pass of the loop: Keep has it (`docs/keep.md`, The live
  input). While Record is on, Keep leaves the input to the take.

**The field.** What is being recorded is drawn as a growing stroke at the
playhead. When the loop comes round it lands: `Take 1` on the first free pair
of rows, the next pass as `Take 2` on the rows below, and so on. Layers never
share rows, because strokes that share rows crossfade where they overlap. A
pass with nothing played into it (never above −60 dB) is not kept.

The field has depth, and a take is a stroke like any other: on the top rows it
comes back as it was played, and each pair of rows further down it comes back
a little further off (quieter, duller, to one side, more in the room). So the
layers of a recording that runs on stack away from the listener, and dragging
a take down the field pushes it back. Depth at 0 in the paint toolbar makes
every row sound the same.

**Browser → Takes.** Every take, as a brush. `↓` saves one as a WAV file, `×`
deletes one once its strokes are off the field.

## The tape loop

With **Layers** set to anything but Keep, a recording that runs on round the
loop behaves like a tape loop with its feedback turned down: each layer that
lands turns down the layers the same recording laid down before it. What was
played first is still there some passes later, further off each time; at −3 dB
a layer is 12 dB down after four more passes, and gone (below −60 dB) after
twenty.

The fade is the take's own fader in the mixer, so it can be seen there and
pushed back up, and it is one undo step together with the layer that caused
it. Layers from an earlier recording are left alone. The setting is read as
each layer lands, so it can be changed while recording.

## How a take is placed

`app/frontend/audio/`:

- `input-format.ts`: the channel modes, as a small graph between the stream
  and the input strip.
- `take-recorder.ts` and `take-recorder-processor.ts`: a worklet that posts
  what it hears in chunks, each with the render frame it starts on, so every
  recorded sample has a place on the audio clock. It is a tap: after the
  input's fader (`with FX`) or straight after the channel mode (`dry`).
- `take-session.ts` (pure): a frame captured at clock time `c` belongs at the
  timeline position the transport had at `c − latency`. A recording is cut
  where a pass of the loop ends, to the frame.
- `loop-recorder.ts`: follows the transport and hands over one layer per pass.
  Record is a switch it remembers (`wanted`): a change of the transport that
  leaves it playing ends the layer in hand (`finish`), and `end` begins the
  next from the frame that one was cut on, with the capture left running.
  A layer is handed over where its beat is at that moment (`placed`), and
  every pass is told of by a number no earlier one had (`told`), so two
  layers either side of a jump never share a place in the page's list.
- `takes.ts` and `take-store.ts`: a take's sample id (three billion and up), its
  `take:<n>` url, and its audio in IndexedDB (`ambient-live-takes`). Takes are
  kept in this browser. If the browser refuses the store, the list under Takes says
  they last until the page closes. A take used by a session saved to the
  account goes there with it: it gets a `uid`, its audio is uploaded on Save
  and fetched on Open in a browser that lacks it, under an id free there
  (`app/frontend/pages/live/saved-sessions.ts`, `app/models/take.rb`).

`app/frontend/pages/live/`: `use-live-input.ts` (device, mode, latency),
`use-live-recording.ts` (layers to strokes), `use-takes.ts` (the list),
`take-rows.ts` (which rows), `layer-fade.ts` (the tape loop),
`live-input-settings.ts` (what is remembered, under `ambient-live.input`).

### Latency

A take is moved earlier by the round trip, so it lines up with what was heard
while it was played:

- after **Measure** has heard a loopback on this device, by that measured
  round trip (kept per device);
- before that, by an estimate: `baseLatency + outputLatency` plus the input
  latency Chrome reports for the track, or 10 ms where the browser says
  nothing.

The **Takes** line shows the figure and which of the two it is. For a tight
overdub, measure once on the interface in use (see `live-input-latency.md`).

A Link channel is the third case, and neither of those: its sound does not go
out and come back in, so there is no round trip. Its take is moved earlier by
how far behind its sender the channel plays (the receiver says) plus what the
master's chain holds back, which is the beat Link carries. The **Takes** line
reads `−66.6 ms Link`, or `settling` until the channel's first audio has
arrived, and **Measure** is off. `takeLatency` in `live-input-settings.ts`
has all three (`source`: `measured`, `estimated`, `link`).

The recorder reads the figure once, when a recording starts. For a device
that is all there is to it. A Link channel's delay can grow while a recording
runs, and is not known for the first quarter of a second or so after the
channel opens: such a recording keeps the figure it started with.

### The first repeat

A layer is finished at the instant the loop comes round, and its stroke cannot
be on the field before then. The library's scheduler does not start a clip
whose start has already passed until the next pass, so without help a layer
would be silent the first time round. `TakeBridge` plays that one repetition
instead: its head is scheduled 0.4 s before the loop comes round, from audio
already in hand, on the frame the stroke would have started on; the rest of the
layer joins behind it through the take's own track, crossfaded on a shared
frame. The stroke is committed once its start has passed, so the scheduler
does not play it twice, and takes over from the next pass. The same stand-in
covers a recording stopped just before the loop comes round.

The stand-in has to sound where the stroke will, or a take some rows down the
field would come back in front and jump back a pass later. So both halves are
played as voices of a library `AudioTrack`, with the level, pan, low-pass and
room send the stroke's clip names (`takePlace` reads them off the same
`regionToClip` the arrangement writes): the nodes are the library's own, not a
copy of them. The rows are known from the moment a pass starts being drawn, so
the head is in place from its first frame. The tracks are the engine's own and
are not registered with the scheduler, because an edit anywhere makes the
scheduler take back every voice that has not started yet, and the rest of a
stand-in is set a tenth of a second ahead while its own stroke is being
committed. A stroke moved while its stand-in sounds takes the stand-in with
it, and one taken off the field again (deleted, undone, muted) stops it, as
does stopping or moving the transport.

## For agents

Everything above is a tool as well (`docs/agent-native.md`): `get_live_input`
and `set_input_source` for the device (a Link channel is one), channels,
`with FX` and Layers;
`set_recording` for the record button, while the loop plays as well, and
`keep_played` for what came in with it off; `list_sounds` with `source: "take"`,
`save_take` and `delete_take` for Takes in the browser. A take is a sound like any
other to `add_strokes`, `set_brush`, `add_effect` and `create_sound`. An agent
can start and stop a recording; what is recorded is what the person plays.

## What was checked, and how

Headless Chromium with a fake stereo microphone, everything that reaches the
speakers tapped by a worklet and compared with the stored takes. Two
microphones: two sines (440 Hz left at −6 dB, 660 Hz right at −12 dB) for the
checks on a flat field, and a broadband one (the harmonics of 220 Hz left and
330 Hz right) where the low-pass and the room have to show.

On a flat field (Depth 0), where a stroke plays its take as it is:

| Check | Result |
|---|---|
| Stereo / Mono / In 1 / In 2 | Left and right as described above, levels to four decimals. |
| Meter with the monitor off | Reads the input. |
| Take cut at the loop | Take 1 is exactly 32 s (1 411 200 frames at 44.1 kHz); take 2 follows it with no jump in phase. |
| First repeat (stand-in, handover, stroke) | Identical to the take, sample for sample (residual at the −120 dB floor of the comparison), in 10 ms windows across the whole pass. |
| Next pass, two layers | Identical to the sum of both takes, one loop later to the sample. |
| Recording started mid-loop, second take over the first | Both where they were played, sample for sample. |
| Stopped 0.2 s before the loop comes round | Plays from the top of the next pass, sample for sample. |
| Layers at −6 dB, three passes | The earlier layer plays at −6.00 dB once the next has landed; the move takes about 35 ms and has no step in it. |
| Export | The WAV holds the takes at the level they play at. |
| Stop while a layer is landing | Silent within 0.3 s; the layer is on the field, nothing plays on. |
| Reload | Takes, strokes and levels come back and play. |

With depth (Depth 1, the default), a take that lands some rows down is not
its raw audio any more, so the first repeat is compared with the pass after
it, which the stroke plays alone. A take on rows 6 and 7 (3 dB down, panned
0.35 left, low-pass at 13.5 kHz, room send at −21 dB):

| Check | Result |
|---|---|
| First repeat against the next pass | The same to one step of a 32-bit float (−139 dB over the pass, −136 dB across the head and the handover, −127 dB in the room's tail), in 20 of 21 runs. |
| The 21st run | One 10 ms window differed at −39 dB. Nine longer runs then compared two passes played by strokes alone, and two of them showed the same thing (about 1 ms, at −46 to −50 dB), so it is in how a placed stroke plays here, not in the stand-in. It is not explained. |
| A take on the top rows | Level, pan and room as the raw take; it differs from it by −55 to −57 dB, which is the open low-pass every placed clip passes through. |
| Loop, layers, stop and export, as above | The same results. |

One thing these runs turned up was not about takes. In 4 of about 170 runs of
"reload, then play", the strokes at 0 were silent for that whole pass, with
the transport running (and, in the run that was timed, the takes decoded
0.8 s before Play). The library's
scheduler looked for starts from where the audio clock had got to by its first
pass, and that clock can move on by a render quantum between Play pinning the
transport and that pass, which steps over a stroke that starts exactly where
Play was pressed. It is fixed in the library (live-mix #62): the first look
after Play or a seek starts at the pin. With the clock made to move between
two reads every time, 4 of 6 plays were silent before the fix and 0 of 8
after it; a further 80 plain runs after it had none.

And one thing seen once and not chased: in one of about ten runs of the mid-loop
check, the first take's stroke came in 12 ms into its audio on the pass after
it was recorded, in time but without its first 512 frames, and was whole on
the pass after that. That is what the scheduler does when its timer has been
held up for longer than its 0.2 s lookahead (it joins the clip late rather
than skip it), so a stall of the page is the likely cause; it is not
confirmed.

Record on and off while the loop plays, 2026-10-02, on the same rig
(`/mnt/project-files/ambient-live/live-capture/check.mjs`), the field flat
and the input not monitored, so only strokes were at the output:

| Check | Result |
|---|---|
| Record pressed on and, 0.9 s later, off, under a stroke that was playing | State `recording` then `idle`, the transport `playing` throughout. The 2.6 s of output round the presses against the same stretch one pass earlier: lag 0 frames, correlation 1.00000. |
| The playhead across each press | Where the audio clock says it should be, within the 5 to 22 ms two separate reads of it are apart. |
| F9, a recording that runs over the end of the loop, F9 | Recording throughout; the takes landed with the loop still playing. |
| The playhead moved under a recording (5.1 s to 12 s) | Still recording. One stroke ends where the playhead left (5.16 s), the next starts where it was put (12.00 s). |
| Tempo 120 to 100 and back under it | Still recording. The layer played at 120 lies from 12.00 to 28.44 s; the one played at 100 begins at 28.44 s, on the frame; the last begins where that one's beats end. No stroke has a length below nothing and none lies past the end. |
| Stop | Ends the recording. |

Before the fix for the tempo, the same run laid the 120 bpm layer at 10.02 s
instead of 12.00 s and gave the 100 bpm layer a length of −2.15 s, and the
arrangement refused to render from then on. That was there before this
change for any recording a tempo change ended.

Not run: Ableton Link, which lives in the desktop app. What it does to a
recording is a `seek` when the field is more than 20 ms out (which is the
move that was run) and a nudge that tells nobody when it is less. And the
one wait in turning Record on, opening an input that was off, was only run
against Chromium's stand-in device.

A Link channel as the input was not part of these runs: see "What has been
checked" in `docs/link.md` for how little of it has been.

Not checked, because a cloud machine has no interface and no ears: a real
audio interface with a piano on it, the estimate against a measured round trip
on real hardware, and how any of it sounds. Firefox and Safari were not run;
Safari reports no output latency, so there the estimate is short and Measure
matters more.

## Limits

- Takes live in this browser's storage, not on the server and not in the
  saved arrangement file. Save the ones that matter as WAV.
- A recording follows the loop. There is no count-in and no punch-in at a
  set bar: Record goes on and off by hand.
- The stand-in's first half second bypasses the take's own track. A new take
  has no effects there yet, so nothing is lost.
- Recording `with FX` records the input's effects; the master reverb is after
  the tap and is not in the take.
