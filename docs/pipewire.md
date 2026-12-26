# PipeWire: another program as the live input

On Linux, Chrome can take another program's output as Ambient Town's live
input through a PipeWire virtual cable. The browser asks for the input as a
microphone; Ambient Town then treats it like any other stereo input, with
voice processing off (`docs/live-input-latency.md`). No application code has
to change.

The example below sends **atemusic** to Chrome. It needs PipeWire's
PulseAudio-compatible server (`pactl info` works), `pw-link`, and permission
to load PulseAudio modules.

## Make the virtual input

Create a null sink, then expose its monitor as an ordinary source. The second
step matters for browser capture: in the checked session the null sink's
monitor did not give Chrome a usable microphone, while the remapped source
did.

```sh
pactl load-module module-null-sink \
  sink_name=atemusic_daw \
  sink_properties=device.description='Atemusic DAW Input'

pactl load-module module-remap-source \
  master=atemusic_daw.monitor \
  source_name=atemusic_daw_input \
  source_properties=device.description='Atemusic DAW Input' \
  remix=no

pactl set-default-source atemusic_daw_input
```

Each `load-module` prints a module id; keep both ids for cleanup. The names
and source are visible with `pactl list short sinks` and
`pactl list short sources`.

Start atemusic and connect its stereo output to the null sink:

```sh
pw-link atemusic:output_FL atemusic_daw:playback_FL
pw-link atemusic:output_FR atemusic_daw:playback_FR
```

If atemusic also connected itself to the headphones or speakers, disconnect
that automatic route. Replace `<output-sink>` with the real sink name from
`pactl list short sinks`:

```sh
pw-link -d atemusic:output_FL '<output-sink>:playback_FL'
pw-link -d atemusic:output_FR '<output-sink>:playback_FR'
```

In the checked session, leaving both sets of links in place was not enough:
`pw-link -l` showed the headphone and null-sink routes, but the null sink
received silence. Making the null sink atemusic's only destination produced a
signal immediately. This is an observation about that atemusic stream, not a
general rule that PipeWire cannot fan out audio. A link listing alone is not
proof that samples are arriving.

Use Ambient Town's **Hear myself** monitor to hear the input. Adding a second
loopback to the headphones as well would duplicate the sound.

## Choose it in Ambient Town

1. Open **Input** and switch the live input on.
2. Allow Chrome's microphone prompt. Only the person using the browser can
   answer it; input names remain hidden until permission has been given.
3. Choose **Atemusic DAW Input** (its displayed name may be shortened to
   **Atemusic**) and **Stereo**.
4. Leave **Hear myself** on to monitor through the DAW, or turn it off to
   record without monitoring.

The agent equivalents are `set_live_input`, `set_input_source`, and
`get_live_input`. `listen` with `channel: "input"` verifies that samples are
reaching the instrument rather than merely showing that a device is selected.

## Verify the cable independently

A two-second level check should report varying levels, not a flat digital
silence floor:

```sh
ffmpeg -f pulse -i atemusic_daw.monitor \
  -t 2 -af volumedetect -f null -
```

`pw-link -l` shows the routes, and `pactl list short source-outputs` shows
Chrome capturing from the remapped source.

## Lifetime and cleanup

These modules and links are temporary. Restarting PipeWire removes them.
Restarting atemusic, or recreating its stream for a different sample rate or
channel count, requires making the output links again. Reopen or reselect the
Ambient Town input if Chrome has lost the device.

To remove the virtual input, first restore another default source if wanted,
then unload the remap module before the null-sink module:

```sh
pactl set-default-source '<physical-source>'
pactl unload-module '<remap-source-module-id>'
pactl unload-module '<null-sink-module-id>'
```

The source and module names are listed by `pactl list short sources` and
`pactl list short modules`. Reconnect atemusic to a real output afterwards if
it does not reconnect itself.

## What was checked, and where

Checked on 2026-12-26 on Ubuntu with PipeWire 1.6.2, Chrome 159, the built
standalone app at `http://localhost:4173/`, and atemusic's raw PipeWire output
(44.1 kHz stereo feeding the 48 kHz virtual input). After the null sink became
the sole output, FFmpeg measured about −36.8 dB mean and −19 dB peak at its
monitor. Ambient Town's `listen` tool then measured a stereo input at about
−42.6 dB average and −29 dB peak.

No reboot persistence, other sending applications, or completed recording take
was tested. No source code was changed for the routing.
