// 6-band frequency-colored waveform analysis, ported from FindSounds'
// `colorwave` module (src/colorwave/signature.py, processor.py, display.py,
// and src/instrumental/waveform.py).
//
// Each time bucket stores a dominant band (1..6, or 0 for silence), a
// subordinate band (1..6, or 0 for silence), and the subordinate ratio
// quantized to 0..128 (representing 0.0..0.5). The overall band is the
// variance-weighted dominant band across non-silent buckets.
//
// Boundary rule (plan KTD-8 / R16): this module imports nothing from
// Inertia, pages, or server state.

/** Perceptually balanced 6-band spectrum edges in Hz (matching FindSounds `BandSpec.default_bands`). */
export const COLORWAVE_BAND_EDGES_HZ = [20, 125, 350, 1000, 2800, 7500, 20000] as const

/** Exact FindSounds RGB palette, indexed 1..6 (index 0 unused). */
export const COLORWAVE_BAND_RGB: readonly (readonly [number, number, number])[] = [
  [140, 140, 140], // 0: silent fallback
  [138, 43, 226],  // 1: Violet (20–125 Hz, sub/bass)
  [0, 82, 204],    // 2: Blue (125–350 Hz, low-mid)
  [0, 168, 84],    // 3: Green (350–1000 Hz, mid)
  [230, 196, 0],   // 4: Yellow (1000–2800 Hz, upper-mid)
  [255, 128, 0],   // 5: Orange (2800–7500 Hz, presence)
  [220, 20, 20],   // 6: Red (7500–20000 Hz, air/treble)
]

/** Exact FindSounds hex palette, indexed 1..6 (index 0 unused). */
export const COLORWAVE_BAND_HEX: readonly string[] = [
  '#8c8c8c', // 0: silent
  '#8a2be2', // 1: Violet
  '#0052cc', // 2: Blue
  '#00a854', // 3: Green
  '#e6c400', // 4: Yellow
  '#ff8000', // 5: Orange
  '#dc1414', // 6: Red
]

/** Silent column colour matching FindSounds `display.py` (`silent_color = (140, 140, 140)`). */
export const COLORWAVE_SILENT_HEX = '#8c8c8c'

/** Number of time buckets computed per sound. */
export const DEFAULT_COLORWAVE_BUCKETS = 128

const NUM_BANDS = 6
const FFT_SIZE = 2048
const SILENCE_THRESHOLD = 1e-6

/** Compact spectral signature for frequency-colored waveform rendering. */
export interface ColorwaveSignature {
  /** Dominant band per bucket: 1..6, or 0 for silent. */
  dominant: Uint8Array
  /** Subordinate band per bucket: 1..6, or 0 for silent. */
  subordinate: Uint8Array
  /** Quantized subordinate ratio per bucket: 0..128 representing 0.0..0.5 (`ratio = subRatio[i] / 256`). */
  subRatio: Uint8Array
  /** Variance-weighted overall dominant band across non-silent buckets (1..6; defaults to 1 if silent). */
  overallBand: number
}

/** Hex colour for a 1-based FindSounds band index (1..6), or silent grey otherwise. */
export function colorwaveBandHex(band: number): string {
  return band >= 1 && band <= NUM_BANDS ? COLORWAVE_BAND_HEX[band] : COLORWAVE_SILENT_HEX
}

// Precomputed radix-2 Cooley-Tukey tables and scratch buffers for FFT_SIZE = 2048.
const BIT_REV = new Uint16Array(FFT_SIZE)
const TWIDDLE_COS = new Float64Array(FFT_SIZE / 2)
const TWIDDLE_SIN = new Float64Array(FFT_SIZE / 2)
const fftReal = new Float64Array(FFT_SIZE)
const fftImag = new Float64Array(FFT_SIZE)
const hannCache = new Map<number, Float64Array>()

;(function initFftTables() {
  const bits = Math.log2(FFT_SIZE) | 0
  for (let i = 0; i < FFT_SIZE; i++) {
    let rev = 0
    let x = i
    for (let b = 0; b < bits; b++) {
      rev = (rev << 1) | (x & 1)
      x >>>= 1
    }
    BIT_REV[i] = rev
  }
  for (let k = 0; k < FFT_SIZE / 2; k++) {
    const angle = (-2 * Math.PI * k) / FFT_SIZE
    TWIDDLE_COS[k] = Math.cos(angle)
    TWIDDLE_SIN[k] = Math.sin(angle)
  }
})()

function hannWindow(length: number): Float64Array {
  let win = hannCache.get(length)
  if (win) return win
  win = new Float64Array(length)
  if (length <= 1) {
    if (length === 1) win[0] = 1
  } else {
    const denom = length - 1
    for (let i = 0; i < length; i++) {
      win[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / denom))
    }
  }
  // Bound cache size in case unusual lengths appear.
  if (hannCache.size > 32) hannCache.clear()
  hannCache.set(length, win)
  return win
}

/** In-place iterative radix-2 forward FFT on `fftReal` / `fftImag` of length `FFT_SIZE`. */
function runFftInPlace(): void {
  // Bit-reversal permutation.
  for (let i = 0; i < FFT_SIZE; i++) {
    const j = BIT_REV[i]
    if (j > i) {
      const tr = fftReal[i]
      fftReal[i] = fftReal[j]
      fftReal[j] = tr
      const ti = fftImag[i]
      fftImag[i] = fftImag[j]
      fftImag[j] = ti
    }
  }

  for (let size = 2; size <= FFT_SIZE; size <<= 1) {
    const half = size >>> 1
    const step = FFT_SIZE / size
    for (let start = 0; start < FFT_SIZE; start += size) {
      for (let k = 0; k < half; k++) {
        const tw = k * step
        const wr = TWIDDLE_COS[tw]
        const wi = TWIDDLE_SIN[tw]
        const even = start + k
        const odd = even + half
        const or = fftReal[odd]
        const oi = fftImag[odd]
        const tr = wr * or - wi * oi
        const ti = wr * oi + wi * or
        fftReal[odd] = fftReal[even] - tr
        fftImag[odd] = fftImag[even] - ti
        fftReal[even] += tr
        fftImag[even] += ti
      }
    }
  }
}

/** Resolves 7 strictly increasing band edges in Hz (falling back to 6 linear bands for low sample rates). */
function resolveBandEdges(sampleRate: number): readonly number[] {
  const nyquist = sampleRate / 2
  const top = Math.min(20000, nyquist)
  if (top <= 7500) {
    const step = nyquist / NUM_BANDS
    return [0, step, step * 2, step * 3, step * 4, step * 5, nyquist]
  }
  return [
    COLORWAVE_BAND_EDGES_HZ[0],
    COLORWAVE_BAND_EDGES_HZ[1],
    COLORWAVE_BAND_EDGES_HZ[2],
    COLORWAVE_BAND_EDGES_HZ[3],
    COLORWAVE_BAND_EDGES_HZ[4],
    COLORWAVE_BAND_EDGES_HZ[5],
    top,
  ]
}

/** Maps each band (0..5) to its FFT bin range `[loBin, hiBin]` (inclusive) using FindSounds half-open rules. */
function bandBinRanges(sampleRate: number): Array<[number, number]> {
  const edges = resolveBandEdges(sampleRate)
  const binHz = sampleRate / FFT_SIZE
  const maxBin = FFT_SIZE / 2
  const ranges: Array<[number, number]> = []

  for (let b = 0; b < NUM_BANDS; b++) {
    const fLo = edges[b]
    const fHi = edges[b + 1]
    const isLast = b === NUM_BANDS - 1
    let lo = Math.ceil(fLo / binHz)
    let hi = isLast ? Math.floor(fHi / binHz) : Math.ceil(fHi / binHz) - 1
    // Guard against strict rounding missing a bin strictly inside [fLo, fHi).
    if (lo * binHz < fLo) lo++
    if (!isLast && hi * binHz >= fHi) hi--
    if (isLast && hi * binHz > fHi) hi--
    lo = Math.max(0, Math.min(maxBin, lo))
    hi = Math.min(maxBin, hi)
    ranges.push([lo, hi])
  }
  return ranges
}

/**
 * Analyses planar float channels into a compact 6-band FindSounds `ColorwaveSignature`.
 * Returns `null` for empty/invalid audio.
 */
export function analyzeColorwave(
  channels: readonly Float32Array[],
  sampleRate: number,
  bucketCount: number = DEFAULT_COLORWAVE_BUCKETS,
): ColorwaveSignature | null {
  if (channels.length === 0 || !(sampleRate > 0) || !Number.isFinite(sampleRate)) return null
  const frames = channels[0]?.length ?? 0
  if (frames === 0 || bucketCount < 1) return null

  const chCount = channels.length
  const invCh = 1 / chCount
  const dominant = new Uint8Array(bucketCount)
  const subordinate = new Uint8Array(bucketCount)
  const subRatio = new Uint8Array(bucketCount)
  const bandWeights = new Float64Array(NUM_BANDS)
  const bandScores = new Float64Array(NUM_BANDS)
  const ranges = bandBinRanges(sampleRate)
  const monoBuf = new Float64Array(FFT_SIZE)

  for (let b = 0; b < bucketCount; b++) {
    let s0 = Math.floor((b * frames) / bucketCount)
    let s1 = Math.floor(((b + 1) * frames) / bucketCount)
    if (s1 <= s0) {
      s1 = Math.min(frames, s0 + 1)
      s0 = Math.max(0, s1 - 1)
    }

    const winLen = Math.min(FFT_SIZE, frames)
    const center = Math.floor((s0 + s1) / 2)
    let w0 = center - Math.floor(winLen / 2)
    if (w0 < 0) w0 = 0
    if (w0 + winLen > frames) w0 = frames - winLen

    // Mix channels to mono and compute mean, maxAbs, variance.
    let sum = 0
    for (let i = 0; i < winLen; i++) {
      const idx = w0 + i
      let sample = 0
      for (let c = 0; c < chCount; c++) {
        sample += channels[c][idx]
      }
      sample *= invCh
      monoBuf[i] = sample
      sum += sample
    }
    const mean = sum / winLen

    let maxAbs = 0
    let varSum = 0
    for (let i = 0; i < winLen; i++) {
      const centered = monoBuf[i] - mean
      monoBuf[i] = centered
      const abs = Math.abs(centered)
      if (abs > maxAbs) maxAbs = abs
      varSum += centered * centered
    }
    const variance = varSum / winLen

    if (maxAbs <= SILENCE_THRESHOLD || winLen < 4) {
      dominant[b] = 0
      subordinate[b] = 0
      subRatio[b] = 0
      continue
    }

    const win = hannWindow(winLen)
    for (let i = 0; i < winLen; i++) {
      fftReal[i] = monoBuf[i] * win[i]
      fftImag[i] = 0
    }
    for (let i = winLen; i < FFT_SIZE; i++) {
      fftReal[i] = 0
      fftImag[i] = 0
    }

    runFftInPlace()

    // Peak magnitude per band (matching FindSounds `band_metric = "peak"`).
    let domIdx = 0
    let domScore = -1
    let subIdx = 1
    let subScore = -1

    for (let band = 0; band < NUM_BANDS; band++) {
      const [lo, hi] = ranges[band]
      let peak = 0
      if (lo <= hi) {
        for (let k = lo; k <= hi; k++) {
          const re = fftReal[k]
          const im = fftImag[k]
          const mag = Math.sqrt(re * re + im * im)
          if (mag > peak) peak = mag
        }
      }
      bandScores[band] = peak
      if (peak > domScore) {
        subScore = domScore
        subIdx = domIdx
        domScore = peak
        domIdx = band
      } else if (peak > subScore) {
        subScore = peak
        subIdx = band
      }
    }

    if (domScore <= 1e-12) {
      dominant[b] = 0
      subordinate[b] = 0
      subRatio[b] = 0
      continue
    }

    const domBand = domIdx + 1
    const subBand = subScore >= 0 ? subIdx + 1 : domBand
    const totalPair = domScore + Math.max(0, subScore)
    const ratio = totalPair > 1e-12 ? Math.max(0, Math.min(0.5, Math.max(0, subScore) / totalPair)) : 0

    dominant[b] = domBand
    subordinate[b] = subBand
    subRatio[b] = Math.round(ratio * 256)
    bandWeights[domIdx] += Math.max(variance, 1e-6)
  }

  let overallBand = 1
  let bestWeight = 0
  for (let band = 0; band < NUM_BANDS; band++) {
    if (bandWeights[band] > bestWeight) {
      bestWeight = bandWeights[band]
      overallBand = band + 1
    }
  }

  return { dominant, subordinate, subRatio, overallBand }
}

const bufferCache = new WeakMap<AudioBuffer, ColorwaveSignature | null>()

/**
 * Memoized wrapper around `analyzeColorwave` for Web Audio `AudioBuffer` objects.
 * Returns `null` safely if `buffer` is missing or mocked without `getChannelData`.
 */
export function analyzeAudioBufferColorwave(
  buffer: AudioBuffer | null | undefined,
  bucketCount: number = DEFAULT_COLORWAVE_BUCKETS,
): ColorwaveSignature | null {
  if (
    !buffer ||
    typeof buffer.getChannelData !== 'function' ||
    !(buffer.length > 0) ||
    !(buffer.sampleRate > 0) ||
    !(buffer.numberOfChannels > 0)
  ) {
    return null
  }
  if (bucketCount === DEFAULT_COLORWAVE_BUCKETS && bufferCache.has(buffer)) {
    return bufferCache.get(buffer) ?? null
  }
  const channels: Float32Array[] = []
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    channels.push(buffer.getChannelData(c))
  }
  const sig = analyzeColorwave(channels, buffer.sampleRate, bucketCount)
  if (bucketCount === DEFAULT_COLORWAVE_BUCKETS) {
    bufferCache.set(buffer, sig)
  }
  return sig
}

/**
 * Slices a `ColorwaveSignature` to the time window `[fromSec, fromSec + lengthSec]`
 * within `[0, sourceDurationSec]`, matching `slicePeaks`'s clamping behaviour.
 */
export function sliceColorwave(
  sig: ColorwaveSignature,
  fromSec: number,
  lengthSec: number,
  sourceDurationSec: number,
): ColorwaveSignature {
  const len = sig.dominant.length
  if (len === 0 || !(sourceDurationSec > 0) || !(lengthSec > 0)) {
    return {
      dominant: new Uint8Array(0),
      subordinate: new Uint8Array(0),
      subRatio: new Uint8Array(0),
      overallBand: sig.overallBand,
    }
  }
  const startFrac = Math.max(0, Math.min(1, fromSec / sourceDurationSec))
  const endFrac = Math.max(startFrac, Math.min(1, (fromSec + lengthSec) / sourceDurationSec))
  const i0 = Math.max(0, Math.min(len, Math.floor(startFrac * len)))
  const i1 = Math.max(i0, Math.min(len, Math.ceil(endFrac * len)))
  if (i1 <= i0) {
    return {
      dominant: new Uint8Array(0),
      subordinate: new Uint8Array(0),
      subRatio: new Uint8Array(0),
      overallBand: sig.overallBand,
    }
  }
  return {
    dominant: sig.dominant.subarray(i0, i1),
    subordinate: sig.subordinate.subarray(i0, i1),
    subRatio: sig.subRatio.subarray(i0, i1),
    overallBand: sig.overallBand,
  }
}
