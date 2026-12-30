// What a list row and a stroke on the field draw of a sound without playing
// it: its waveform, what kind of sound it is, how long it is. Working it out
// reads every frame, 30 to 60 ms for a long pad, so it is worked out where
// the sound is rendered (a worker, render-worker.ts), kept beside the audio
// (render-store.ts), and handed to the engine with the audio so the page's
// own thread never reads the sound for it. Audio that was not rendered (a
// file, a take) is long enough to hold the page up too, a tenth of a second
// for a minute of it: that is copied to a worker a piece at a time and read
// there (`worthReadingElsewhere`, `copyForReading`). Boundary rule (plan
// KTD-8 / R16): this module imports nothing from Inertia, pages, or server
// state.

import {
  DEFAULT_PEAK_BUCKETS,
  analyzeSound,
  computePeaks,
  type KnownSample,
  type PlanarAudio,
  type SoundAnalysis,
  type WaveformPeaks,
} from '@kieranklaassen/live-mix'

import { analyzeColorwave, type ColorwaveSignature } from './colorwave'

/** What a list row and a stroke on the field show of a sound, without its audio. */
export interface SoundLook {
  peaks: WaveformPeaks | null
  analysis: SoundAnalysis | null
  durationSec: number
  colorwave?: ColorwaveSignature | null
}

/**
 * Reads audio for its look somewhere the page is not held up by it (a
 * worker); nothing when it is as well read where it is taken in.
 */
export type SoundReader = (audio: PlanarAudio) => Promise<SoundLook | undefined>

/** The look of this audio, worked out the way the engine's sample store does when it is given none. */
export function describeAudio(audio: PlanarAudio): SoundLook {
  const frames = audio.channels[0]?.length ?? 0
  return {
    peaks: computePeaks(audio.channels, frames, DEFAULT_PEAK_BUCKETS),
    analysis: analyzeSound(audio.channels, audio.sampleRate),
    durationSec: audio.sampleRate > 0 ? frames / audio.sampleRate : 0,
    colorwave: analyzeColorwave(audio.channels, audio.sampleRate),
  }
}

/**
 * Samples, over all channels, from which audio is read by a worker: about
 * ten seconds in stereo. Below it reading takes the page a frame or less,
 * and the way to a worker and back would only make the sound later.
 */
export const READ_ELSEWHERE_FROM = 1_000_000
/**
 * Samples above which audio is read where it is after all: a worker reads a
 * copy, and a second copy of eight minutes in stereo is more memory than a
 * waveform is worth.
 */
export const READ_ELSEWHERE_UP_TO = 48_000_000
/** Samples copied in one go: a few milliseconds of the thread that copies. */
const COPY_SLICE = 1 << 21

function samplesIn(audio: PlanarAudio): number {
  return audio.channels.reduce((total, channel) => total + channel.length, 0)
}

/** True for audio long enough that reading it would hold the page up, and not so long that a copy of it is too much. */
export function worthReadingElsewhere(audio: PlanarAudio): boolean {
  const samples = samplesIn(audio)
  return samples >= READ_ELSEWHERE_FROM && samples <= READ_ELSEWHERE_UP_TO
}

/** Gives the thread to whatever else waits for it, and comes back right after: not held back in a hidden tab the way a timer is. */
export function breathe(): Promise<void> {
  const scheduler = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler
  if (typeof scheduler?.yield === 'function') return scheduler.yield()
  if (typeof MessageChannel === 'undefined') return new Promise((resolve) => setTimeout(resolve, 0))
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      port1.close()
      resolve()
    }
    port2.postMessage(null)
  })
}

/**
 * A copy of audio that is nobody else's, so it can be given to a worker
 * whole. Copying is the one part of reading a sound elsewhere that the
 * calling thread does itself: it is done a few milliseconds at a time, with
 * a `pause` between, so a long file never holds the thread for long.
 */
export async function copyForReading(
  audio: PlanarAudio,
  pause: () => Promise<void> = breathe,
): Promise<PlanarAudio> {
  const channels: Float32Array[] = []
  let sinceBreath = 0
  for (const channel of audio.channels) {
    const copy = new Float32Array(channel.length)
    for (let at = 0; at < channel.length; at += COPY_SLICE) {
      if (sinceBreath >= COPY_SLICE) {
        await pause()
        sinceBreath = 0
      }
      const slice = channel.subarray(at, at + COPY_SLICE)
      copy.set(slice, at)
      sinceBreath += slice.length
    }
    channels.push(copy)
  }
  return { sampleRate: audio.sampleRate, channels }
}

// A look belongs to the audio it was worked out from and to no other. It is
// kept beside that very object, not on it and not by a name: audio that was
// copied, cut or changed is another object and has no look, so a look can
// never be shown for audio it does not describe.
const looks = new WeakMap<PlanarAudio, SoundLook>()

/** Says what this audio looks like. Only for a look worked out from exactly this audio. */
export function withLook<Audio extends PlanarAudio>(audio: Audio, look: SoundLook | undefined): Audio {
  if (look) looks.set(audio, look)
  return audio
}

/** What this audio looks like, where whoever made it said. */
export function knownLook(audio: PlanarAudio): SoundLook | undefined {
  return looks.get(audio)
}

/** A look as the engine's sample store takes it: only the parts that are there, the rest it works out. */
export function knownSample(look: SoundLook | undefined): KnownSample | undefined {
  if (!look || (look.peaks === null && look.analysis === null)) return undefined
  return {
    ...(look.peaks ? { peaks: look.peaks } : {}),
    ...(look.analysis ? { analysis: look.analysis } : {}),
  }
}

/** The buffers of a look that can be given to another thread instead of copied. */
export function lookTransfers(look: SoundLook): ArrayBuffer[] {
  const buffers = new Set<ArrayBuffer>()
  for (const peaks of look.peaks ? [look.peaks.min, look.peaks.max] : []) {
    if (peaks.buffer instanceof ArrayBuffer && peaks.byteLength === peaks.buffer.byteLength) buffers.add(peaks.buffer)
  }
  if (look.colorwave) {
    for (const part of [look.colorwave.dominant, look.colorwave.subordinate, look.colorwave.subRatio]) {
      if (part.buffer instanceof ArrayBuffer && part.byteLength === part.buffer.byteLength) buffers.add(part.buffer)
    }
  }
  return [...buffers]
}
