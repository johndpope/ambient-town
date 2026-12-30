import {
  memo,
  useLayoutEffect,
  useMemo,
  useRef,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'

import { slicePeaks, type SoundAnalysis, type WaveformPeaks } from '@kieranklaassen/live-mix'
import { Stroke, infoProps, infoText } from '@kieranklaassen/live-mix/react'

import { colorwaveBandHex, sliceColorwave, type ColorwaveSignature } from '@/audio/colorwave'
import { drawColorwaveStroke } from './colorwave-canvas'

import { levelReadout } from './paint-tools'
import {
  clipPhaseSec,
  clipRepeats,
  isClipLooping,
  levelWaveScale,
  passLengthSec,
  passSourceStartSec,
  soundingPassSec,
  strokeGainDb,
  type ClipFades,
} from './timeline-clips'
import { takesTurns } from './stroke-chords'
import { stayOf } from './stroke-passes'
import { wayMoves, wayName, waySentence } from './stroke-ways'
import { DEFAULT_STROKE_ROWS, ROW_PX, type SampleRegion } from './timeline-model'
import { shownBpm } from '@/audio/factory-sounds'
import { chanceLabel } from '@/audio/passes'

/** Hit marks closer together than this blur into a band, so the rest are dropped. */
const MIN_HIT_SPACING_PX = 4

interface TimelineClipProps {
  clip: SampleRegion
  /** Fades after overlap crossfades — what the stroke actually plays. */
  fades: ClipFades
  /** A drawn fade comes from an overlap with a neighbour on the same rows. */
  crossfade: boolean
  peaks: WaveformPeaks | null
  colorwave?: ColorwaveSignature | null
  analysis: SoundAnalysis | null
  /** Brush colour of the stroke's sample, 1 … 6. */
  brush: number
  pxPerSec: number
  /** How tall a row of the field is drawn. */
  rowPx: number
  selected: boolean
  /** Left to chance, and the pass that is playing is one it sits out: it is drawn faint. */
  sitsOut?: boolean
  /** The chord it is on in the pass that is playing, where it takes chords in turn: "F 2/4". */
  chord?: string
  /**
   * How many different passes it has, where it is played from notes: 1 for one that plays the same every pass.
   * Left out for a stroke of a recording, and for anything drawn as a stroke that is not one yet.
   */
  passes?: number
  /** Which of its different passes sounds in the pass that is playing, from 0. */
  passOn?: number
  /** The wave of its next different pass, once that audio is read. */
  nextPeaks?: WaveformPeaks | null
  /** The visuals linked to it, by name: "Dot globe", or "Dot globe, Trails". */
  visual?: string
  cursor: string
  onPointerDown: (
    event: ReactPointerEvent<HTMLElement>,
    clip: SampleRegion,
    fades: ClipFades,
  ) => void
  onPointerMove: (
    event: ReactPointerEvent<HTMLElement>,
    clip: SampleRegion,
    fades: ClipFades,
  ) => void
  onPointerUp: (event: ReactPointerEvent<HTMLElement>) => void
  /** The system took the pointer back; left out, that is the same as letting go. */
  onPointerCancel?: (event: ReactPointerEvent<HTMLElement>) => void
  onDoubleClick: (event: ReactMouseEvent<HTMLElement>, clip: SampleRegion, fades: ClipFades) => void
  /** For the info view: what a press does to the stroke with the tool in hand. */
  info?: string
  /** For the info view: the part of the stroke under the pointer, when the entry is about that part. */
  infoTitle?: string
}

/** What the info view says about a stroke that is told nothing of the tool in hand. */
const STROKE_INFO =
  'A sound painted onto the loop: its length is how long it plays, its height how loud, its row how near.'

/** A stroke's drawn size: its length is time, its height the brush size; never too thin to see. */
export function strokeSize(
  clip: SampleRegion,
  pxPerSec: number,
  rowPx: number = ROW_PX,
): { width: number; height: number } {
  return { width: Math.max(clip.durationSec * pxPerSec, 8), height: clip.rows * rowPx }
}

/** Hits of one pass of the source as fractions of that pass, thinned to what the width can show. */
export function passHits(
  onsetsSec: readonly number[],
  offsetSec: number,
  passSec: number,
  passPx: number,
): number[] {
  const hits: number[] = []
  let lastPx = -Infinity
  for (const onset of onsetsSec) {
    const into = onset - offsetSec
    if (into < 0 || into >= passSec) continue
    const px = (into / passSec) * passPx
    if (px - lastPx < MIN_HIT_SPACING_PX) continue
    hits.push(into / passSec)
    lastPx = px
  }
  return hits
}

/** How faint a stroke is drawn on a pass it sits out: still there to take hold of, plainly not sounding. */
export const SITS_OUT_OPACITY = 0.35

/**
 * What a stroke says about how loud it plays against its sample's own level:
 * its brush size and its own level together. Nothing when that is no change.
 */
export function gainTag(rows: number, gainDb = 0): string | null {
  if (rows === DEFAULT_STROKE_ROWS && gainDb === 0) return null
  // The brush sizes alone are whole dB, near enough; a level is set to the tenth.
  const total = strokeGainDb(rows) + gainDb
  const db = gainDb === 0 ? Math.round(total) : Math.round(total * 10) / 10
  if (db === 0) return null
  return `${db > 0 ? '+' : ''}${db} dB`
}

/** The part of a sound's wave one pass of a stroke shows, or null where there is none to show. */
function onePass(peaks: WaveformPeaks | null, fromSec: number, lengthSec: number, sourceDurationSec: number | null): WaveformPeaks | null {
  if (!peaks || sourceDurationSec == null) return null
  const sliced = slicePeaks(peaks, fromSec, lengthSec, sourceDurationSec)
  return sliced.min.length === 0 ? null : sliced
}

/** The part of a sound's FindSounds colour signature one pass of a stroke shows, or null where there is none. */
function onePassColorwave(
  colorwave: ColorwaveSignature | null,
  fromSec: number,
  lengthSec: number,
  sourceDurationSec: number | null,
): ColorwaveSignature | null {
  if (!colorwave || sourceDurationSec == null) return null
  const sliced = sliceColorwave(colorwave, fromSec, lengthSec, sourceDurationSec)
  return sliced.dominant.length === 0 ? null : sliced
}

/** What a stroke with one pip says of it. */
export const PLAYS_THE_SAME = 'One pip: it plays the same every pass.'

/** What a stroke with `count` different passes says of its pips and the line behind its wave. */
export function passesDiffer(count: number): string {
  return `It has ${count} different passes: the lit pip is the one sounding, the thin line the next.`
}

/**
 * What the marks on a stroke mean, for the info view: a sentence for each
 * thing it shows that not every stroke does. Empty for a plain stroke.
 */
export function strokeNotes(
  clip: SampleRegion,
  { crossfade = false, bpm = null, passes }: { crossfade?: boolean; bpm?: number | null; passes?: number } = {},
): string {
  const notes: string[] = []
  if (clip.muted) notes.push('Muted: it stays on the field and is left out of playback.')
  if (clip.reversed) notes.push('It plays backwards.')
  const stays = stayOf(clip) !== undefined
  const turns = takesTurns(clip)
  if (clip.chords) {
    notes.push(
      turns
        ? stays
          ? `It has ${clip.chords.steps.length} chords to take in turn and stays on one of them, on every pass; its tag says which. Stay in its menu (a right-click, or a finger held on it) lets it move again.`
          : `It takes ${clip.chords.steps.length} chords in turn, a new one every ${clip.chords.every === 1 ? 'pass' : `${clip.chords.every} passes`}; its tag says which it is on. A right-click, or a finger held on it, sets them.`
        : 'It is held on another chord of the key than its sound is written on. A right-click, or a finger held on it, sets it.',
    )
  }
  const ways = wayMoves(clip)
  if (stays && ways) {
    notes.push('It stays on one of the different passes of its way, on every pass; its tag says which. Stay in its menu (a right-click, or a finger held on it) lets it move again.')
  } else if (stays && !turns) {
    notes.push('It is left to chance and stays: it sounds on every pass. Stay in its menu (a right-click, or a finger held on it) lets it move again.')
  }
  if (clip.way) notes.push(`${waySentence(clip)} Way in its menu (a right-click, or a finger held on it) sets it.`)
  // Its pips, in words too: a stroke too low or too short for them still says what it is.
  if (passes !== undefined) notes.push(passes > 1 ? passesDiffer(passes) : PLAYS_THE_SAME)
  if (isClipLooping(clip)) {
    notes.push(
      clipPhaseSec(clip) > 0
        ? 'It begins partway into a repeat of its sound, and comes round to the top of it.'
        : 'It is longer than its sound, so it repeats it.',
    )
  }
  if (crossfade) notes.push('It crossfades with a stroke it overlaps.')
  if (bpm !== null) notes.push(`${bpm} bpm is the tempo found in its sound.`)
  const gain = gainTag(clip.rows, clip.gainDb)
  if (gain) notes.push(`${gain} is how loud it plays against its sample, from its size and its level.`)
  return notes.join(' ')
}

/**
 * A stroke on the field. Rendered again only when something it is given is
 * another: the field renders on every hover and every step of a zoom, and
 * most of its strokes have nothing new to show then.
 */
export default memo(function TimelineClip({
  clip,
  fades,
  crossfade,
  peaks,
  colorwave = null,
  analysis,
  brush,
  pxPerSec,
  rowPx,
  selected,
  sitsOut = false,
  chord,
  passes,
  passOn,
  nextPeaks = null,
  visual,
  cursor,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel = onPointerUp,
  onDoubleClick,
  info = STROKE_INFO,
  infoTitle,
}: TimelineClipProps) {
  const { width, height } = strokeSize(clip, pxPerSec, rowPx)
  const pass = passLengthSec(clip)
  const repeats = clipRepeats(clip)
  // Where in the source one pass lies; the stroke draws it mirrored when reversed.
  const from = passSourceStartSec(clip) ?? clip.offsetSec
  // How much of a pass it plays: all of it once it repeats, however long the stroke is.
  const audible = soundingPassSec(clip) ?? clip.durationSec
  // How far into that pass it begins, as a share of it: the piece after a cut inside a repeat.
  const phase = pass != null && isClipLooping(clip) ? clipPhaseSec(clip) / pass : 0

  // One pass of the audible slice, so a trim reveals a different part of the wave.
  const passPeaks = useMemo(() => onePass(peaks, from, audible, clip.sourceDurationSec), [peaks, from, audible, clip.sourceDurationSec])

  const passColorwave = useMemo(
    () => onePassColorwave(colorwave, from, audible, clip.sourceDurationSec),
    [colorwave, from, audible, clip.sourceDurationSec],
  )
  const hasColorwave = passColorwave !== null && passPeaks !== null
  const strokeRef = useRef<HTMLDivElement | null>(null)
  const fadeInFrac = clip.durationSec > 0 ? fades.fadeInSec / clip.durationSec : 0
  const fadeOutFrac = clip.durationSec > 0 ? fades.fadeOutSec / clip.durationSec : 0
  const waveGain = levelWaveScale(clip.gainDb)

  useLayoutEffect(() => {
    const el = strokeRef.current
    if (!el) return
    const existing = el.querySelector<HTMLCanvasElement>(':scope > canvas.al-stroke__colorwave')
    if (!hasColorwave || !passColorwave || !passPeaks) {
      existing?.remove()
      return
    }
    const canvas = existing ?? document.createElement('canvas')
    if (!existing) {
      canvas.className = 'al-stroke__colorwave'
      canvas.setAttribute('aria-hidden', 'true')
      el.insertBefore(canvas, el.firstChild)
    }
    const dpr = Math.min(typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1, 2)
    canvas.width = Math.max(1, Math.round(width * dpr))
    canvas.height = Math.max(1, Math.round(height * dpr))
    canvas.style.width = `${width}px`
    canvas.style.height = `${height}px`
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)
    drawColorwaveStroke(ctx, {
      width,
      height,
      peaks: passPeaks,
      colorwave: passColorwave,
      repeats,
      phase,
      fadeIn: fadeInFrac,
      fadeOut: fadeOutFrac,
      gain: waveGain,
      reversed: clip.reversed,
    })
  }, [hasColorwave, passColorwave, passPeaks, width, height, repeats, phase, fadeInFrac, fadeOutFrac, waveGain, clip.reversed])

  // The same slice of the next pass: every turn of a stroke is audio of its sound's length.
  const nextPass = useMemo(() => onePass(nextPeaks, from, audible, clip.sourceDurationSec), [nextPeaks, from, audible, clip.sourceDurationSec])

  const hits = useMemo(() => {
    if (!analysis || pass == null) return undefined
    return passHits(analysis.onsetsSec, from, audible, audible * pxPerSec)
  }, [analysis, from, audible, pass, pxPerSec])

  // The tempo found in its sound. A sound that keeps time says none: it is at the piece's.
  const bpm = shownBpm(clip.sampleId, analysis?.tempo)
  // Kept on one of its passes (stroke-passes.ts): it sounds on every pass, and its tag says what it stays on.
  const stays = stayOf(clip) !== undefined
  const way = clip.way ? wayName(clip.way.id) : undefined

  const tags = useMemo(() => {
    const list: string[] = []
    if (bpm !== null) list.push(`${bpm} bpm`)
    const gain = gainTag(clip.rows, clip.gainDb)
    if (gain) list.push(gain)
    // A stroke left to chance says how often it sounds, unless it stays: then it sounds on every pass.
    if (clip.chance < 1 && !stays) list.push(chanceLabel(clip.chance))
    // One that takes chords in turn says which it is on, and one that stays says that.
    if (chord) list.push(chord)
    // One played a way (stroke-ways.ts) names the way.
    if (way) list.push(way)
    // One that carries visuals names them.
    if (visual) list.push(visual)
    return list
  }, [bpm, clip.rows, clip.gainDb, clip.chance, stays, chord, way, visual])

  const automation = useMemo(
    () => (clip.automation.length > 0 ? { label: 'Level', points: clip.automation } : null),
    [clip.automation],
  )

  return (
    <Stroke
      ref={strokeRef}
      data-region={clip.id}
      data-testid="timeline-clip"
      data-sits-out={sitsOut ? 'true' : undefined}
      data-chord={chord}
      data-way={way}
      data-passes={passes}
      data-pass={passes !== undefined && passes > 1 ? (passOn ?? 0) + 1 : undefined}
      data-visual={visual}
      {...infoProps(
        infoTitle ?? 'Stroke',
        // The marks are the whole stroke's: an entry about one part of it leaves them out.
        infoText(
          info,
          infoTitle === undefined &&
            strokeNotes(clip, { crossfade, bpm, passes }),
          infoTitle === undefined && visual && `Linked to it: ${visual}. A visual linked to a stroke shows while the stroke sounds, and goes with it when it is moved, cut or removed.`,
        ),
      )}
      title={`${clip.name} @ ${clip.startSec.toFixed(2)}s · ${clip.durationSec.toFixed(2)}s${
        clip.gainDb === 0 ? '' : ` · ${levelReadout(clip.gainDb)}`
      }${
        clip.chance < 1 && !stays
          ? ` · sounds ${chanceLabel(clip.chance)}${sitsOut ? ', sits this pass out' : ''}`
          : ''
      }${chord ? (stays ? ` · ${chord}` : ` · on ${chord}`) : ''}${way ? ` · played ${way}` : ''}${visual ? ` · shows ${visual}` : ''}`}
      onPointerDown={(event) => onPointerDown(event, clip, fades)}
      onPointerMove={(event) => onPointerMove(event, clip, fades)}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onDoubleClick={(event) => onDoubleClick(event, clip, fades)}
      className={hasColorwave ? 'touch-none al-stroke--colorwave' : 'touch-none'}
      style={{
        position: 'absolute',
        left: clip.startSec * pxPerSec,
        top: clip.row * rowPx,
        cursor,
        zIndex: selected ? 2 : 1,
        ...(sitsOut ? { opacity: SITS_OUT_OPACITY } : {}),
        ...(hasColorwave && passColorwave
          ? ({ '--al-colorwave-band': colorwaveBandHex(passColorwave.overallBand) } as CSSProperties)
          : {}),
      }}
      width={width}
      height={height}
      brush={brush}
      name={width >= 72 ? clip.name : undefined}
      kind={analysis?.kind}
      peaks={passPeaks}
      repeats={repeats}
      phase={phase}
      fadeIn={fadeInFrac}
      fadeOut={fadeOutFrac}
      crossfade={crossfade}
      hits={hits}
      automation={automation}
      selected={selected}
      muted={clip.muted}
      reversed={clip.reversed}
      // The stroke's own level is how tall its wave stands.
      gain={waveGain}
      tags={tags}
      turns={passes}
      turn={passOn}
      next={nextPass}
    />
  )
})
