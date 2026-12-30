// A made sound's audio taken into the page, over a stand-in for the engine
// that says what it was asked, in order.

import type { Dispatch, SetStateAction } from 'react'
import { describe, expect, it } from 'vitest'

import type { PlanarAudio } from '@kieranklaassen/live-mix'

import type { LoadedSample } from '@/audio/live-engine'

import { adoptMade, type MadeAdopter } from './adopt-made'
import { NO_FAULTS, withFault, type SampleFaults } from './sample-faults'
import type { SampleInfo } from './timeline'

const MADE = 2_000_000_001
const OTHER = 2_000_000_002
const AUDIO: PlanarAudio = { sampleRate: 48_000, channels: [new Float32Array(48_000)] }

/** A state as React keeps one: set outright, or from what it was. */
function held<T>(initial: T) {
  let value = initial
  const set: Dispatch<SetStateAction<T>> = (next) => {
    value = typeof next === 'function' ? (next as (previous: T) => T)(value) : next
  }
  return { get: () => value, set }
}

/** The page as a made sound's audio meets it, and everything it was asked, in order. */
function page(over: Partial<MadeAdopter> = {}) {
  const asked: string[] = []
  const loaded = { durationSec: 1, peaks: null, analysis: null } as unknown as LoadedSample
  const info = held<ReadonlyMap<number, SampleInfo>>(new Map())
  const faults = held<SampleFaults>(NO_FAULTS)
  const adopter: MadeAdopter = {
    engine: {
      forgetSample: (sampleId) => void asked.push(`forget ${sampleId}`),
      adoptSample: async (sampleId) => {
        asked.push(`adopt ${sampleId}`)
        return loaded
      },
      setInstrumentSample: (sampleId) => void asked.push(`instrument ${sampleId}`),
    },
    playingSampleId: null,
    stopSample: () => void asked.push('stop audition'),
    brushSampleId: null,
    resetSchedule: () => void asked.push('queue strokes'),
    setSampleInfo: info.set,
    setSampleFaults: faults.set,
    sourceLoaded: (sampleId, durationSec) => void asked.push(`length ${sampleId} ${durationSec}`),
    ...over,
  }
  return { adopter, asked, loaded, info, faults }
}

describe('a made sound’s audio taken into the page', () => {
  it('gives the engine the audio and tells the page its look and its length, and that its strokes can be queued', async () => {
    const { adopter, asked, loaded, info } = page()
    expect(await adoptMade(adopter, MADE, AUDIO, false)).toBe(loaded)
    expect(asked).toEqual([`adopt ${MADE}`, 'queue strokes', `length ${MADE} 1`])
    expect(info.get().get(MADE)).toEqual({ peaks: null, analysis: null, colorwave: null, durationSec: 1 })
  })

  it('takes nothing before audio has started', async () => {
    const { adopter, asked, info } = page({ engine: null })
    expect(await adoptMade(adopter, MADE, AUDIO, true)).toBeNull()
    expect(asked).toEqual([])
    expect(info.get().size).toBe(0)
  })

  it('lets the old audio go first when it takes its place, stops its audition, and has a sample instrument on the brush play the new', async () => {
    const { adopter, asked } = page({ playingSampleId: MADE, brushSampleId: MADE })
    await adoptMade(adopter, MADE, AUDIO, true)
    expect(asked).toEqual([
      'stop audition',
      `forget ${MADE}`,
      `adopt ${MADE}`,
      `instrument ${MADE}`,
      'queue strokes',
      `length ${MADE} 1`,
    ])

    // Another sound is auditioned and is the brush: neither is touched.
    const beside = page({ playingSampleId: OTHER, brushSampleId: OTHER })
    await adoptMade(beside.adopter, MADE, AUDIO, true)
    expect(beside.asked).toEqual([`forget ${MADE}`, `adopt ${MADE}`, 'queue strokes', `length ${MADE} 1`])
  })

  it('takes back what was said of a sound that could not be read: made again, it reads', async () => {
    const { adopter, faults } = page()
    // Made from a take this browser no longer keeps; another sound has a mark of its own.
    faults.set((marks) => withFault(marks, MADE, 'This take is no longer kept in this browser.'))
    faults.set((marks) => withFault(marks, OTHER, 'The file could not be read.'))
    await adoptMade(adopter, MADE, AUDIO, true)
    expect([...faults.get()]).toEqual([[OTHER, 'The file could not be read.']])
  })
})
