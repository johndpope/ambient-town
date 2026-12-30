import { describe, expect, it } from 'vitest'

import {
  COLORWAVE_BAND_HEX,
  COLORWAVE_SILENT_HEX,
  DEFAULT_COLORWAVE_BUCKETS,
  analyzeAudioBufferColorwave,
  analyzeColorwave,
  colorwaveBandHex,
  sliceColorwave,
} from './colorwave'

const SAMPLE_RATE = 44100

function sine(freqHz: number, durationSec = 0.5, gain = 0.8): Float32Array {
  const frames = Math.round(SAMPLE_RATE * durationSec)
  const out = new Float32Array(frames)
  const w = (2 * Math.PI * freqHz) / SAMPLE_RATE
  for (let i = 0; i < frames; i++) {
    out[i] = Math.sin(w * i) * gain
  }
  return out
}

describe('colorwave', () => {
  it.each([
    [60, 1, '#8a2be2'],    // Violet: 20–125 Hz
    [220, 2, '#0052cc'],   // Blue: 125–350 Hz
    [600, 3, '#00a854'],   // Green: 350–1000 Hz
    [1800, 4, '#e6c400'],  // Yellow: 1000–2800 Hz
    [4500, 5, '#ff8000'],  // Orange: 2800–7500 Hz
    [11000, 6, '#dc1414'], // Red: 7500–20000 Hz
  ])('classifies %i Hz sine into FindSounds band %i (%s)', (freqHz, expectedBand, expectedHex) => {
    const sig = analyzeColorwave([sine(freqHz)], SAMPLE_RATE)
    expect(sig).not.toBeNull()
    expect(sig!.dominant).toHaveLength(DEFAULT_COLORWAVE_BUCKETS)
    expect(sig!.overallBand).toBe(expectedBand)
    expect(colorwaveBandHex(sig!.overallBand)).toBe(expectedHex)
    expect(COLORWAVE_BAND_HEX[expectedBand]).toBe(expectedHex)
    // Every interior bucket agrees on the pure tone band.
    const mid = sig!.dominant.subarray(8, DEFAULT_COLORWAVE_BUCKETS - 8)
    for (const band of mid) expect(band).toBe(expectedBand)
  })

  it('captures dominant and subordinate bands in a two-tone mix', () => {
    const a = sine(600, 0.5, 0.7)  // Band 3 (Green)
    const b = sine(4500, 0.5, 0.3) // Band 5 (Orange)
    const mix = new Float32Array(a.length)
    for (let i = 0; i < a.length; i++) mix[i] = a[i] + b[i]

    const sig = analyzeColorwave([mix], SAMPLE_RATE)
    expect(sig).not.toBeNull()
    expect(sig!.overallBand).toBe(3)
    const midIdx = Math.floor(DEFAULT_COLORWAVE_BUCKETS / 2)
    expect(sig!.dominant[midIdx]).toBe(3)
    expect(sig!.subordinate[midIdx]).toBe(5)
    expect(sig!.subRatio[midIdx]).toBeGreaterThan(0)
    expect(sig!.subRatio[midIdx]).toBeLessThanOrEqual(128)
  })

  it('marks silence as band 0 without NaN and returns silent hex', () => {
    const sig = analyzeColorwave([new Float32Array(4096)], SAMPLE_RATE, 16)
    expect(sig).not.toBeNull()
    expect(sig!.dominant.every((b) => b === 0)).toBe(true)
    expect(sig!.subordinate.every((b) => b === 0)).toBe(true)
    expect(sig!.subRatio.every((r) => r === 0)).toBe(true)
    expect(sig!.overallBand).toBe(1)
    expect(colorwaveBandHex(0)).toBe(COLORWAVE_SILENT_HEX)
  })

  it('returns null for empty audio or invalid sample rate', () => {
    expect(analyzeColorwave([], SAMPLE_RATE)).toBeNull()
    expect(analyzeColorwave([new Float32Array(0)], SAMPLE_RATE)).toBeNull()
    expect(analyzeColorwave([sine(440, 0.1)], 0)).toBeNull()
  })

  it('safely returns null for null or mocked AudioBuffers without getChannelData', () => {
    expect(analyzeAudioBufferColorwave(null)).toBeNull()
    expect(analyzeAudioBufferColorwave(undefined)).toBeNull()
    expect(
      analyzeAudioBufferColorwave({ length: 1024, sampleRate: 44100, numberOfChannels: 1 } as AudioBuffer),
    ).toBeNull()
  })

  it('slices proportionally and clamps out-of-bounds ranges', () => {
    const low = sine(60, 0.5, 0.8)   // Band 1
    const high = sine(11000, 0.5, 0.8) // Band 6
    const combined = new Float32Array(low.length + high.length)
    combined.set(low, 0)
    combined.set(high, low.length)

    const sig = analyzeColorwave([combined], SAMPLE_RATE, 64)
    expect(sig).not.toBeNull()

    const firstHalf = sliceColorwave(sig!, 0, 0.4, 1.0)
    const secondHalf = sliceColorwave(sig!, 0.6, 0.4, 1.0)
    expect(firstHalf.dominant.length).toBeGreaterThan(0)
    expect(secondHalf.dominant.length).toBeGreaterThan(0)
    expect(firstHalf.dominant[Math.floor(firstHalf.dominant.length / 2)]).toBe(1)
    expect(secondHalf.dominant[Math.floor(secondHalf.dominant.length / 2)]).toBe(6)
    expect(sliceColorwave(sig!, 0, 0, 1.0).dominant).toHaveLength(0)
    expect(sliceColorwave(sig!, 2, 1, 1.0).dominant).toHaveLength(0)
  })
})
