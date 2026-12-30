// Audio rendered in the page, taken as a made sound's audio: a sound an agent
// has just made, one made again from a changed recipe, and a generated one
// made again where the key of the piece has moved. The loader is not asked
// (use-sample-loader.ts): the audio is in hand, and the engine is given it.
// What the loader tells the page of a sound it has read, the page is told
// here: its look, that its strokes can be queued, and that it reads after
// all where it was said not to.

import type { Dispatch, SetStateAction } from 'react'

import type { PlanarAudio } from '@kieranklaassen/live-mix'

import { analyzeAudioBufferColorwave } from '@/audio/colorwave'
import type { LiveEngine, LoadedSample } from '@/audio/live-engine'

import { withoutFaults, type SampleFaults } from './sample-faults'
import type { SampleInfo } from './timeline'

/** What of the page a made sound's audio is taken into, as the page is when it is asked. */
export interface MadeAdopter {
  /** Null before audio has started: there is nothing to give the audio to. */
  engine: Pick<LiveEngine, 'forgetSample' | 'adoptSample' | 'setInstrumentSample'> | null
  /** The sample the browser is auditioning, and the way to stop it. */
  playingSampleId: number | null
  stopSample: () => void
  brushSampleId: number | null
  /** Strokes of the sound were skipped while it had no audio: queue them now. */
  resetSchedule: () => void
  setSampleInfo: Dispatch<SetStateAction<ReadonlyMap<number, SampleInfo>>>
  /** Why each sound that could not be read has no audio (sample-faults.ts). */
  setSampleFaults: Dispatch<SetStateAction<SampleFaults>>
  /** Tells the arrangement the sound's real length; its strokes then take it. */
  sourceLoaded: (sampleId: number, durationSec: number) => void
}

/** Takes audio rendered in the page as a made sound's audio; `replacing` swaps what its strokes play. */
export async function adoptMade(
  page: MadeAdopter,
  sampleId: number,
  audio: PlanarAudio,
  replacing: boolean,
): Promise<LoadedSample | null> {
  const { engine } = page
  if (!engine) return null
  if (replacing) {
    if (page.playingSampleId === sampleId) page.stopSample()
    engine.forgetSample(sampleId)
  }
  const loaded = await engine.adoptSample(sampleId, audio)
  // It could not be read before (what it was made from had gone) and has audio now: its row no longer says so.
  page.setSampleFaults((faults) => withoutFaults(faults, [sampleId]))
  // A sample instrument that was playing the old audio plays the new.
  if (page.brushSampleId === sampleId) engine.setInstrumentSample(sampleId)
  page.resetSchedule()
  page.setSampleInfo((previous) =>
    new Map(previous).set(sampleId, {
      peaks: loaded.peaks,
      analysis: loaded.analysis,
      durationSec: loaded.durationSec,
      colorwave: analyzeAudioBufferColorwave(loaded.buffer),
    }),
  )
  page.sourceLoaded(sampleId, loaded.durationSec)
  return loaded
}
