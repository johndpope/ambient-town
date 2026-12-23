# KORG nanoKONTROL Studio

A **KORG nanoKONTROL Studio** plugged in over USB or paired over Bluetooth
drives Ambient Town's mixer, performance deck, devices, transport, and jog
wheel. It follows the CC and SysEx layout from
`knksflstudio` (`AftaKNKSFLStudio.nktrl_st_set` and
`device_KORG nanoKONTROL Studio.py`), and also accepts the factory fader CCs
(`2–9`) alongside the preset's fader CCs (`91–98`).

Nothing here has run on a physical nanoKONTROL Studio yet. It is written from
the `knksflstudio` preset and script and checked against an in-memory stand-in
device (`VirtualNanokontrol`) that speaks the same protocol. See "What has been
checked, and what has not" at the end.

## Where it works

| Where                                     | Transport, jog, faders, knobs, LEDs | SysEx scene switching |
| ----------------------------------------- | ----------------------------------- | --------------------- |
| Chrome or Edge, on `https` or `localhost` | yes                                 | yes                   |
| Firefox                                   | yes                                 | yes (when allowed)    |
| The desktop app (`npm run desktop`)       | yes                                 | yes                   |
| Safari                                    | no (no Web MIDI)                    |                       |

Without SysEx permission, scene changes are still followed automatically as
soon as a fader, knob, or strip button moves on MIDI channels 1–5.

## Connecting and hardware setup

1. Open **Keys** in the bottom bar and press **Set up inputs** in its Play
   block.
2. Under **nanoKONTROL Studio**, click **Connect nanoKONTROL**. The browser
   asks for MIDI permission once (requesting SysEx so Scene button presses are
   detected directly).
3. After that it comes back automatically when the page opens or the device
   reconnects. **Disconnect** clears the LEDs, stops automatic reconnection,
   and returns the ports to the generic MIDI picker.

While connected, ports matching `/nanokontrol\s*studio/i` are hidden from the
generic **MIDI** picker so faders and buttons are never handled twice.

### KORG Kontrol Editor preset

Load `AftaKNKSFLStudio.nktrl_st_set` in **KORG Kontrol Editor** and run
**Communication → Write Scene Set**:

- **LED Mode:** External (`1`), so Ambient Town lights Mute, Solo, Rec, Select,
  and transport LEDs to match the piece.
- **MIDI Channels:** Scene 1 uses channel 1 (index `0`); Scenes 2–5 use
  channels 2–5 (indices `1–4`). Transport and jog wheel always use channel 1.
- **Button Mode:** In `AftaKNKSFLStudio.nktrl_st_set`, Play, Stop, Record,
  Beginning, Marker Set/Prev/Next, Track Prev/Next, and all 32 strip buttons
  are **Toggle** (alternating `127` and `0` on each press). **Toggle buttons**
  is **on** by default so every press acts. Turn it off if your device is set
  to **Momentary** buttons. Cycle, Rewind, and Fast Forward are always
  momentary.
- **Factory faders:** If your unit still sends factory fader CCs `2–9` instead
  of `91–98`, those are accepted for strips 1–8 automatically.

Note: KORG skips CC `32` (Bank Select LSB) in the Solo row:
Solo 1–8 are CCs `29, 30, 31, 33, 34, 35, 36, 37`.

## Global transport and jog wheel

Transport buttons and the jog wheel work across **all 5 scenes**. Hold
**Cycle** (`CC 54`) as **Shift**.

| Control          | CC    | Action                                     | With **Cycle** (Shift)                                     |
| ---------------- | ----- | ------------------------------------------ | ---------------------------------------------------------- |
| **Cycle**        | 54    | Shift modifier (momentary)                 | —                                                          |
| **Play**         | 80    | Play / Stop                                | Play / Pause                                               |
| **Stop**         | 63    | Stop; pressed again while stopped → start  | Cancel queued scene, stop chords, latched notes & previews |
| **Record**       | 81    | Start / stop live input recording          | Keep what was just played                                  |
| **Beginning**    | 62    | Jump to start (`0:00`)                     | Toggle loop on/off                                         |
| **Rewind**       | 58    | Step back a bar (repeats while held)       | Reverse selected stroke or active stem                     |
| **Fast Forward** | 59    | Step forward a bar (repeats while held)    | Step forward a beat                                        |
| **Jog wheel**    | 83/85 | Move playhead by a beat (CW/CCW)           | Move playhead by a quarter-beat                            |
| **Marker Set**   | 55    | Tap tempo (Perform: capture scene)         | Toggle marker at playhead                                  |
| **Marker ‹**     | 56    | Previous marker (Perform: previous scene)  | Undo                                                       |
| **Marker ›**     | 57    | Next marker (Perform: next scene)          | Redo                                                       |
| **Track ‹ / ›**  | 60/61 | Stem bank down / up                        | Stems 1–8 / Main (Mixer), or channel cycle (Device)        |

## Scene 1 modes

Scene 1 SysEx is `F0 42 4x 00 01 37 02 00 00 4F 00 F7` (Scenes 2–5 end in
`01`..`04`).

### Mixer mode (default)

Moving a fader or knob opens the Mix view in the bottom bar when **Show mixer
on move** is on. With **0 dB fader cap** on, full fader travel lands at `0 dB`
(unity `1.0`); off, it reaches `+3.5 dB` (`1.5`). Pan knobs snap cleanly to
center (`0`) when raw values fall in `55..70`.

**Select 1–8** (`CC 46–53`) jumps straight to banks 1–8:

- **Banks 1–7 (Painted stems 1–56, starting on Stems 1–8)**
  - **Fader:** stem level
  - **Knob:** stem pan (center snap `55..70 → 0`)
  - **Mute / Solo:** stem mute / solo
  - **Rec:** pick stem as brush and show its channel

- **Bank 8 (Main)**

| Strip | Label   | Fader       | Knob                        | Mute                 | Solo | Rec                  |
| ----- | ------- | ----------- | --------------------------- | -------------------- | ---- | -------------------- |
| 1     | Master  | Master gain | Reverb mix                  | —                    | —    | Show Master channel  |
| 2     | Keys    | Keys level  | Keys pan (center snap)      | Keys mute            | Solo | Toggle Latch         |
| 3     | Strokes | Clips level | Clips pan (center snap)     | —                    | —    | Toggle Scale lock    |
| 4     | Mic     | Mic level   | Mic pan (center snap)       | Mic mute             | Solo | Toggle Live input    |
| 5     | Reverb  | Reverb mix  | Decay (Cycle: Damping)      | Master plate bypass  | —    | —                    |
| 6–8   | Dials   | Energy/Space/Tone | Energy/Space/Tone (snap) | —                 | —    | Reset dial to rest   |

### Perform mode

- **Faders 1–8:** ride sounds (`bank * 8 + i`, immediate)
- **Mute 1–8:** toggle sounds in / out on the next line
- **Knobs 1–3:** Energy, Space, Tone dials (center snap to `50 %`)
- **Knob 4 / 5:** Master gain / Reverb mix
- **Select 1–8:** launch scenes 1–8
- **Rec 1–8:** fire cues 1–8
- **Solo 1:** reset performance
- **Solo 2:** capture current performance as a new scene

### Device mode

- **Select 1–8:** pick device on the shown channel
- **Mute 1–8:** toggle bypass on device slot `i`
- **Faders 1–8:** parameters `1–8` (shifted by `bank * 8`)
- **Knobs 1–8:** parameters `9–16` (shifted by `bank * 8`)
- **Cycle + Track ‹ / ›:** cycle between Keys, Strokes, Mic, and Master

## Scenes 2–5 (MIDI Map)

Any fader, knob, or strip button on Scenes 2–5 (MIDI channels 2–5) forwards
straight to the page's `ControlSurface` (192 assignable controls for **MIDI
Map**, `Cmd+M`). LEDs on Scenes 2–5 light up for buttons that have a mapping.
Global transport and the jog wheel stay live in every scene.

## For an agent

- `get_nanokontrol` reports connection status, active scene, mode, bank,
  hardware options, what each of the eight strips currently controls, and the
  transport/select button descriptions and LED states.
- `set_nanokontrol` connects/disconnects and updates `mode`, `scene`, `bank`,
  `autoShowMixer`, `unityCap`, `toggleButtons`, and `beat`.

## How it is built

- `app/frontend/nanokontrol/protocol.ts`: port discovery, CC/SysEx parser, and
  `NanokontrolDevice` with LED deduplication.
- `app/frontend/nanokontrol/model.ts`: settings, defaults, and reading types.
- `app/frontend/nanokontrol/script.ts`: `NanokontrolScript` mapping events onto
  `AgentHost` and computing LEDs.
- `app/frontend/nanokontrol/connection.ts`: `NanokontrolConnection` managing
  Web MIDI access, reconnect, persistence (`ambient-live:nanokontrol`), and
  the 40 ms LED timer.
- `app/frontend/nanokontrol/testing.ts`: `VirtualNanokontrol` and test rigs.
- `app/frontend/pages/live/use-nanokontrol.ts` and `nanokontrol-panel.tsx`:
  the hook and sheet panel.
- `app/frontend/agent/tools/nanokontrol.ts`: `get_nanokontrol` and
  `set_nanokontrol`.

## What has been checked, and what has not

Checked, without hardware:

- Protocol parsing, Solo CC 32 gap, factory fader CCs `2–9`, Scene SysEx, port
  matching (USB, Bluetooth, Windows, Linux), and LED deduplication
  (`app/frontend/nanokontrol/protocol.test.ts`).
- Transport, jog wheel, Cycle modifier, Rew/FF hold repeat, Tap Tempo, markers,
  Mixer Bank 0 and Banks 1–7, pan center snap, 0 dB fader cap, auto-show mixer,
  Perform mode, Device mode, Scenes 2–5 MIDI Map forwarding, and Toggle vs
  Momentary buttons (`app/frontend/nanokontrol/script.test.ts`).
- Connection lifecycle, SysEx-denied fallback with channel-based scene
  inference, unplug/replug auto-reconnect, resume, and persistence
  (`app/frontend/nanokontrol/connection.test.ts`).
- Agent tools (`app/frontend/agent/tools/nanokontrol.test.ts`), panel UI and
  info-view coverage (`app/frontend/test/nanokontrol-panel.test.tsx`), and
  DeviceStrip integration (`app/frontend/test/device-strip.test.tsx`).

Not checked:

- Any of it on a physical KORG nanoKONTROL Studio (USB or Bluetooth LE MIDI).
- Exact jog wheel step scaling and LED refresh timing feel on real hardware.
- Behaviour with other KORG Kontrol Editor scene presets beyond
  `AftaKNKSFLStudio.nktrl_st_set` and factory fader CCs `2–9`.
- Whether Bluetooth MIDI latency affects Tap Tempo or Rew/FF hold repeat feel.
