import { describe, expect, it, vi } from 'vitest'

import { DEFAULT_PEAK_BUCKETS, analyzeSound, computePeaks, type PlanarAudio } from '@kieranklaassen/live-mix'

import {
  READ_ELSEWHERE_FROM,
  READ_ELSEWHERE_UP_TO,
  breathe,
  copyForReading,
  describeAudio,
  knownLook,
  knownSample,
  lookTransfers,
  withLook,
  worthReadingElsewhere,
  type SoundLook,
} from './sound-look'

/** A second of a 220 Hz tone that fades out, in stereo. */
function tone(): PlanarAudio {
  const frames = 48000
  const left = new Float32Array(frames)
  for (let frame = 0; frame < frames; frame += 1) {
    left[frame] = Math.sin((2 * Math.PI * 220 * frame) / 48000) * (1 - frame / frames) * 0.5
  }
  return { sampleRate: 48000, channels: [left, left.map((value) => value * 0.5)] }
}

describe('describeAudio', () => {
  it('works out what the engine’s sample store would: the same peaks, the same kind, the length', () => {
    const audio = tone()
    const look = describeAudio(audio)
    expect(look.peaks).toEqual(computePeaks(audio.channels, 48000, DEFAULT_PEAK_BUCKETS))
    expect(look.peaks!.min).toHaveLength(DEFAULT_PEAK_BUCKETS)
    expect(look.analysis).toEqual(analyzeSound(audio.channels, 48000))
    expect(look.durationSec).toBe(1)
  })

  it('describes audio with nothing in it without failing', () => {
    expect(describeAudio({ sampleRate: 48000, channels: [] }).durationSec).toBe(0)
  })
})

describe('a look beside its audio', () => {
  const look: SoundLook = describeAudio(tone())

  it('is known of the audio it was said of, and of no copy of it', () => {
    const audio = tone()
    expect(knownLook(audio)).toBeUndefined()
    expect(withLook(audio, look)).toBe(audio)
    expect(knownLook(audio)).toBe(look)
    // A copy, a cut or a changed version is other audio: nothing is known of it.
    expect(knownLook({ ...audio })).toBeUndefined()
    expect(knownLook({ sampleRate: audio.sampleRate, channels: audio.channels.map((channel) => channel.slice(0, 10)) })).toBeUndefined()
  })

  it('says nothing where there is no look to say', () => {
    const audio = tone()
    withLook(audio, undefined)
    expect(knownLook(audio)).toBeUndefined()
  })
})

describe('knownSample', () => {
  it('hands the sample store only the parts that are there', () => {
    const look = describeAudio(tone())
    expect(knownSample(look)).toEqual({ peaks: look.peaks, analysis: look.analysis })
    expect(knownSample({ ...look, analysis: null })).toEqual({ peaks: look.peaks })
    expect(knownSample({ peaks: null, analysis: null, durationSec: 1 })).toBeUndefined()
    expect(knownSample(undefined)).toBeUndefined()
  })
})

describe('lookTransfers', () => {
  it('gives the buffers of the peaks and colorwave away, and nothing of a look without them', () => {
    const look = describeAudio(tone())
    expect(lookTransfers(look)).toEqual([
      look.peaks!.min.buffer,
      look.peaks!.max.buffer,
      look.colorwave!.dominant.buffer,
      look.colorwave!.subordinate.buffer,
      look.colorwave!.subRatio.buffer,
    ])
    expect(lookTransfers({ peaks: null, analysis: null, durationSec: 1 })).toEqual([])
  })
})

describe('reading audio somewhere else', () => {
  const sized = (samples: number, channels = 1): PlanarAudio => ({
    sampleRate: 48000,
    channels: Array.from({ length: channels }, () => ({ length: samples / channels }) as Float32Array),
  })

  it('is worth it from about ten seconds in stereo, and not for audio too long to copy', () => {
    expect(worthReadingElsewhere(sized(READ_ELSEWHERE_FROM - 2, 2))).toBe(false)
    expect(worthReadingElsewhere(sized(READ_ELSEWHERE_FROM, 2))).toBe(true)
    expect(worthReadingElsewhere(sized(READ_ELSEWHERE_UP_TO))).toBe(true)
    expect(worthReadingElsewhere(sized(READ_ELSEWHERE_UP_TO + 1))).toBe(false)
    expect(worthReadingElsewhere({ sampleRate: 48000, channels: [] })).toBe(false)
  })

  it('copies audio whole into buffers of its own, pausing between pieces of a long one', async () => {
    const slice = 1 << 21
    const left = new Float32Array(slice * 2 + 5)
    left[0] = 0.5
    left[slice] = -0.25
    left[left.length - 1] = 1
    // A view onto part of a larger buffer, as a decoded file cut short is.
    const right = new Float32Array(slice + 16).subarray(8, slice + 8)
    right[3] = 0.75
    const pause = vi.fn(() => Promise.resolve())
    const copy = await copyForReading({ sampleRate: 44100, channels: [left, right] }, pause)
    expect(copy.sampleRate).toBe(44100)
    expect(copy.channels.map((channel) => channel.length)).toEqual([left.length, right.length])
    expect([copy.channels[0][0], copy.channels[0][slice], copy.channels[0].at(-1)]).toEqual([0.5, -0.25, 1])
    expect(copy.channels[1][3]).toBe(0.75)
    // Each channel has a buffer of its own that holds nothing else: it can be given away.
    expect(copy.channels[0].buffer === left.buffer).toBe(false)
    expect(copy.channels[1].byteLength).toBe(copy.channels[1].buffer.byteLength)
    // A pause after each full piece that was copied, while there is more to copy: two in the left channel.
    expect(pause).toHaveBeenCalledTimes(2)
  })

  it('copies a short sound in one go', async () => {
    const pause = vi.fn(() => Promise.resolve())
    const copy = await copyForReading({ sampleRate: 48000, channels: [Float32Array.of(1, 2, 3)] }, pause)
    expect([...copy.channels[0]]).toEqual([1, 2, 3])
    expect(pause).not.toHaveBeenCalled()
  })

  it('gives the thread away and comes back', async () => {
    const order: string[] = []
    setTimeout(() => order.push('timer'), 0)
    await breathe()
    order.push('back')
    expect(order).toContain('back')
  })
})
