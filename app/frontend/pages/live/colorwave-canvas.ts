// Canvas renderer for FindSounds 6-band frequency-colored waveforms inside
// `<Stroke>` elements, reproducing live-mix's `columnAmps` pill geometry
// (`STROKE_COLUMN_PX = 2`, `STROKE_INSET_PX = 3`, `HALO_SCALE = 1.4`) and
// FindSounds' `sandwiched` pixel-colouring mode (`src/colorwave/display.py`).

import type { WaveformPeaks } from '@kieranklaassen/live-mix'

import { colorwaveBandHex, type ColorwaveSignature } from '@/audio/colorwave'

export const STROKE_COLUMN_PX = 2
export const STROKE_INSET_PX = 3
export const HALO_SCALE = 1.4

export interface DrawColorwaveOptions {
  width: number
  height: number
  peaks: WaveformPeaks
  colorwave: ColorwaveSignature
  repeats?: number
  phase?: number
  fadeIn?: number
  fadeOut?: number
  gain?: number
  reversed?: boolean
  normalize?: boolean
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

function fadeEase(progress: number): number {
  return Math.sin((Math.PI / 2) * clamp01(progress)) ** 2
}

const FULL_EASE = fadeEase(1)

function passPhase(phase?: number): number {
  return phase !== undefined && phase > 0 && phase < 1 ? phase : 0
}

function capInset(x: number, width: number, height: number): number {
  const radius = height / 2
  const fromEnd = Math.min(x, width - x)
  if (fromEnd >= radius) return 0
  return radius - Math.sqrt(Math.max(0, radius * radius - (radius - fromEnd) ** 2))
}

/**
 * Draws a FindSounds `sandwiched` frequency-colored waveform into `ctx` in
 * logical CSS pixel coordinates `[0, width] × [0, height]`.
 */
export function drawColorwaveStroke(
  ctx: CanvasRenderingContext2D,
  {
    width,
    height,
    peaks,
    colorwave,
    repeats = 1,
    phase = 0,
    fadeIn = 0,
    fadeOut = 0,
    gain = 1,
    reversed = false,
    normalize = true,
  }: DrawColorwaveOptions,
): void {
  const columns = Math.max(0, Math.floor(width / STROKE_COLUMN_PX))
  if (columns === 0 || !(height > 0)) return

  const mid = height / 2
  const radius = mid
  const room = Math.max(0, radius - STROKE_INSET_PX)
  const peakCount = Math.min(peaks.min.length, peaks.max.length)
  const buckets = colorwave.dominant.length
  if (peakCount === 0 || buckets === 0) return

  let loudest = 1
  if (normalize) {
    loudest = 0
    for (let i = 0; i < peakCount; i++) {
      loudest = Math.max(loudest, Math.abs(peaks.min[i]), Math.abs(peaks.max[i]))
    }
    if (loudest <= 0) loudest = 1
  }

  const passes = Math.max(repeats, 1e-6)
  const into = passPhase(phase)
  const rises = fadeIn > 0
  const falls = fadeOut > 0
  const barWidth = 1.8
  const halfBar = barWidth / 2

  for (let col = 0; col < columns; col++) {
    const x = col * STROKE_COLUMN_PX + STROKE_COLUMN_PX / 2
    const t = x / width
    const along = into > 0 ? t * passes + into : t * passes
    let position = along < 1 ? along : along % 1
    if (reversed) position = 1 - position

    const pIdx = Math.min(peakCount - 1, Math.max(0, Math.floor(position * peakCount)))
    const bIdx = Math.min(buckets - 1, Math.max(0, Math.floor(position * buckets)))
    const value = Math.max(Math.abs(peaks.min[pIdx]), Math.abs(peaks.max[pIdx])) / loudest

    const limit = Math.min(x, width - x) >= radius ? room : Math.max(0, room - capInset(x, width, height))
    let amp = clamp01(value * gain)
    if (rises || falls) {
      const rise = rises ? (t / fadeIn >= 1 ? FULL_EASE : fadeEase(t / fadeIn)) : 1
      const fall = falls ? ((1 - t) / fadeOut >= 1 ? FULL_EASE : fadeEase((1 - t) / fadeOut)) : 1
      amp *= Math.min(rise, fall)
    }
    const clampedAmp = Math.max(0.5, Math.min(limit, amp * room))
    const haloAmp = Math.min(limit, clampedAmp * HALO_SCALE)

    const dom = colorwave.dominant[bIdx]
    const sub = colorwave.subordinate[bIdx]
    const ratio = colorwave.subRatio[bIdx] / 256
    const cDom = colorwaveBandHex(dom)
    const barX = x - halfBar

    // Soft outer halo in the dominant frequency band.
    ctx.globalAlpha = 0.24
    ctx.fillStyle = cDom
    ctx.fillRect(barX, mid - haloAmp, barWidth, haloAmp * 2)

    // FindSounds `sandwiched` foreground bar: outer dominant colour with centered subordinate band.
    const yTop = mid - clampedAmp
    const barH = clampedAmp * 2
    ctx.globalAlpha = 0.96
    ctx.fillStyle = cDom
    ctx.fillRect(barX, yTop, barWidth, barH)

    if (dom !== 0 && sub !== 0 && sub !== dom && ratio > 0.02 && barH >= 3) {
      const subH = Math.max(1, Math.min(barH - 2, barH * ratio))
      ctx.fillStyle = colorwaveBandHex(sub)
      ctx.fillRect(barX, mid - subH / 2, barWidth, subH)
    }
  }

  // Subtle zero-axis hairline across the centre of the stroke.
  ctx.globalAlpha = 0.14
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, mid - 0.5, width, 1)
  ctx.globalAlpha = 1
}
