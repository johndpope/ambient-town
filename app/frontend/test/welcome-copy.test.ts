// The landing page is written by hand, so it can fall behind the app. Each number and each
// list of names it prints is held here against the code, both ways: a number on the page is
// the app's own, and a list has every name the app has and no other. So an effect, a preset or
// a chain that comes with a newer engine fails here until the page says so, in
// pages/welcome/copy.ts: a name goes into its list, a number into COUNTS.

import { describe, expect, it } from 'vitest'

import { CONVOLVER_REVERB_DESCRIPTOR, NODE_DEVICES } from '@kieranklaassen/live-mix'
import { STOCK_WASM_DEVICES } from '@kieranklaassen/live-mix/dsp'
import { PLATE_FACES, isInsertDevice } from '@kieranklaassen/live-mix/react'

import { coverageCounts } from '@/agent/coverage'
import { AGENT_TOOLS } from '@/agent/tools'
import { CHAINS, PRESETS } from '@/audio/factory'
import { PACKS as APP_PACKS, PACK_CHAIN_COUNT, PACK_PRESET_COUNT } from '@/audio/factory-packs'
import { FACTORY_SAMPLES } from '@/audio/factory-sounds'
import { SCALES as APP_SCALES } from '@/audio/play-tools'
import { VIBES as APP_VIBES } from '@/audio/vibes'
import { PLACE } from '@/lib/place'
import { instrumentChoices } from '@/pages/live/instrument-rack'
import { SCHEMES } from '@/pages/live/scheme-switch'
import {
  COUNTS,
  EFFECTS,
  FIGURES,
  HOW,
  INSTRUMENTS,
  MAC_APP,
  MARKS,
  OWN_PACKS,
  PACKS,
  SCALES,
  SECTIONS,
  THEMES,
  VIBES,
  meaning,
  type Mark,
} from '@/pages/welcome/copy'
import { DRY, HEARD, plate } from '@/pages/welcome/effects'
import { ICON_NAMES } from '@/pages/welcome/icons'
import { PICTURE_NAMES, picture } from '@/pages/welcome/pictures'
import { FIELD, LOOP, PIECES, pieceAt, shot } from '@/pages/welcome/pieces'

const SCHEMES_SHOWN = THEMES.map((theme) => theme.scheme)

/** The figure the page prints for something, as a number: "2,600" and "150+" alike. */
function figure(of: string): number {
  const found = FIGURES.find((entry) => entry.of === of)
  if (!found) throw new Error(`the page has no figure for ${of}`)
  return Number(found.figure.replace(/[,+]/g, ''))
}

/**
 * Every effect the app can put on a channel, each once: the library's basic ones, its reverb
 * from a recorded room, and the ones it compiles. The rack that holds other devices is not one.
 */
const APP_EFFECTS = [
  ...new Map(
    [...NODE_DEVICES, CONVOLVER_REVERB_DESCRIPTOR, ...STOCK_WASM_DEVICES.filter(isInsertDevice)].map((device) => [device.id, device]),
  ).values(),
].filter((device) => device.id !== 'rack')

const listedEffects = EFFECTS.flatMap((list) => list.names)

/** Where a number that fails here is changed. */
const where = (count: string) => `COUNTS.${count} in pages/welcome/copy.ts`

/** The names of `app` the page leaves out, and the names of `page` the app does not have. */
function apart(page: readonly string[], app: readonly string[]): { missing: string[]; gone: string[] } {
  return { missing: app.filter((name) => !page.includes(name)), gone: page.filter((name) => !app.includes(name)) }
}

describe('the numbers on the landing page', () => {
  it('counts the sounds there are to paint with: a bank, and as many again in each pack that has them', () => {
    expect(COUNTS.bankSounds, where('bankSounds')).toBe(FACTORY_SAMPLES.length)
    expect(APP_PACKS.filter((pack) => pack.sounds !== COUNTS.inAPack && pack.sounds !== 0).map((pack) => pack.name), where('inAPack')).toEqual([])
    expect(COUNTS.wholePacks, where('wholePacks')).toBe(APP_PACKS.filter((pack) => pack.sounds > 0).length)
    expect(figure('sounds to paint with')).toBe(FACTORY_SAMPLES.length + APP_PACKS.reduce((sum, pack) => sum + pack.sounds, 0))
  })

  it('counts the presets the Presets list holds, in the bank and in each pack', () => {
    expect(COUNTS.bankPresets, where('bankPresets')).toBe(PRESETS.length)
    expect(APP_PACKS.filter((pack) => !pack.instrument && pack.count !== COUNTS.inAPack).map((pack) => pack.name), where('inAPack')).toEqual([])
    expect(APP_PACKS.filter((pack) => pack.instrument && pack.count !== COUNTS.inAnOwnPack).map((pack) => pack.name), where('inAnOwnPack')).toEqual([])
    expect(figure('presets')).toBe(PRESETS.length + PACK_PRESET_COUNT)
  })

  it('counts the chains the Chains list holds, in the bank and in each pack that has them', () => {
    expect(COUNTS.bankChains, where('bankChains')).toBe(CHAINS.length)
    expect(APP_PACKS.filter((pack) => pack.chains !== COUNTS.inAPack && pack.chains !== 0).map((pack) => pack.name), where('inAPack')).toEqual([])
    expect(COUNTS.wholePacks, where('wholePacks')).toBe(APP_PACKS.filter((pack) => pack.chains > 0).length)
    expect(figure('effect chains')).toBe(CHAINS.length + PACK_CHAIN_COUNT)
  })

  it('counts the instruments, the effects and the packs the app lists', () => {
    expect(figure('instruments')).toBe(instrumentChoices().length)
    expect(figure('effects')).toBe(APP_EFFECTS.length)
    expect(figure('packs')).toBe(APP_PACKS.length)
  })

  it('counts the presets the effects have between them, and the displays with points to drag', () => {
    const presets = APP_EFFECTS.reduce((sum, device) => sum + Object.keys(device.presets ?? {}).length, 0)
    expect(COUNTS.effectPresets, where('effectPresets')).toBe(presets)
    expect(COUNTS.dragged, where('dragged')).toBe(APP_EFFECTS.filter((device) => PLATE_FACES[device.id]?.display?.handles).length)
  })

  // A tool comes with nearly every change to the app, so the page counts them in tens and
  // says "more than": it is true until the next ten, and then this says which ten to write.
  it('says an agent has more tools than the ten under what it is given', () => {
    expect(COUNTS.toolsOver, where('toolsOver')).toBe((Math.ceil(AGENT_TOOLS.length / 10) - 1) * 10)
    expect(figure('tools for an agent')).toBe(COUNTS.toolsOver)
  })

  it('says an agent can do nearly everything, and that a few things stay the person\'s', () => {
    const { actions, personOnly } = coverageCounts()
    expect(personOnly).toBeGreaterThan(1)
    expect(personOnly / actions).toBeLessThan(0.06)
  })
})

describe('the names on the landing page', () => {
  it('names every pack the app has, and no other', () => {
    expect(apart(PACKS, APP_PACKS.filter((pack) => !pack.instrument).map((pack) => pack.name))).toEqual({ missing: [], gone: [] })
    expect(apart(OWN_PACKS, APP_PACKS.filter((pack) => pack.instrument).map((pack) => pack.name))).toEqual({ missing: [], gone: [] })
  })

  it('names every instrument the keys can play, and no other', () => {
    expect(apart(INSTRUMENTS, instrumentChoices().map((choice) => choice.name))).toEqual({ missing: [], gone: [] })
  })

  it('names every effect the picker lists, each once, and no other', () => {
    expect(apart(listedEffects, APP_EFFECTS.map((device) => device.name))).toEqual({ missing: [], gone: [] })
    expect(new Set(listedEffects).size).toBe(listedEffects.length)
  })

  it('names the scales and the vibes as the app does', () => {
    expect(SCALES).toEqual(APP_SCALES.map((scale) => scale.label))
    expect(VIBES).toEqual(APP_VIBES.map((vibe) => vibe.name))
  })

  it('offers themes the app has, by the same names', () => {
    expect(SCHEMES.slice(0, THEMES.length)).toEqual(THEMES)
  })
})

describe('the sections of the landing page', () => {
  const features = SECTIONS.flatMap((section) => section.groups.flatMap((group) => group.features))

  it('gives each section its own place on the page and its own word in the bar', () => {
    expect(new Set(SECTIONS.map((section) => section.id)).size).toBe(SECTIONS.length)
    expect(new Set(SECTIONS.map((section) => section.nav)).size).toBe(SECTIONS.length)
  })

  it('names each feature once within its section, so a row is told from the next', () => {
    for (const section of SECTIONS) {
      for (const group of section.groups) {
        const names = group.features.map((feature) => feature.name)
        expect(new Set(names).size, `${section.id}: ${group.title}`).toBe(names.length)
      }
    }
  })

  it('marks a feature only with a mark the page explains', () => {
    const explained = Object.keys(MARKS) as Mark[]
    for (const feature of features) {
      for (const mark of feature.marks ?? []) expect(explained).toContain(mark)
    }
  })

  // Whether there is a Mac app to download is the server's to say (WelcomesController). The
  // page says there is none until it is told otherwise, and of no other mark does that change a word.
  it('says the Mac app has no public download only to a visitor who cannot have it', () => {
    expect(meaning('mac', false)).toBe('In the Mac app, which has no public download yet.')
    expect(meaning('mac', true)).toBe(MAC_APP.means)
    expect(MAC_APP.means).not.toContain('download')
    for (const mark of Object.keys(MARKS) as Mark[]) {
      expect(meaning(mark, false), mark).toBe(MARKS[mark].means)
      if (mark !== 'mac') expect(meaning(mark, true), mark).toBe(MARKS[mark].means)
    }
  })

  // The public place for published pieces has a name of its own, written once for the page's
  // side (lib/place.ts). The landing page reads it from there, so a new name is a new name here.
  it('names the public place for published pieces once among its features, as needing an account and untried', () => {
    const named = features.filter((feature) => feature.name.includes(PLACE.name))
    expect(named.map((feature) => feature.marks)).toEqual([['account', 'untried']])
  })

  it('shows a picture only where there is one, and says what it shows', () => {
    for (const section of SECTIONS) {
      for (const { name, caption } of section.pictures ?? []) {
        expect(PICTURE_NAMES, name).toContain(name)
        expect(picture(name, 'graphite').alt.length, name).toBeGreaterThan(20)
        expect(caption.length, name).toBeGreaterThan(10)
      }
    }
  })

  it('says a few things first in each part, each under an icon the page draws, and marks them as it marks a feature', () => {
    const explained = Object.keys(MARKS) as Mark[]
    for (const section of SECTIONS) {
      expect(section.highlights.length, section.id).toBeGreaterThanOrEqual(4)
      expect(section.highlights.length, section.id).toBeLessThanOrEqual(8)
      expect(new Set(section.highlights.map((highlight) => highlight.name)).size, section.id).toBe(section.highlights.length)
      for (const highlight of section.highlights) {
        expect(ICON_NAMES, highlight.name).toContain(highlight.icon)
        expect(highlight.text.length, highlight.name).toBeLessThanOrEqual(120)
        for (const mark of highlight.marks ?? []) expect(explained).toContain(mark)
      }
    }
    for (const step of HOW.steps) expect(ICON_NAMES, step.name).toContain(step.icon)
  })

  it('names nobody: no maker, artist or product a sound was modelled on', () => {
    const said = JSON.stringify([SECTIONS, HOW, HEARD, DRY])
    for (const name of ['Pärt', 'Valhalla', 'Leslie', 'brownface', 'Freeverb', 'Eno', 'Mellotron', 'Moog', 'Buchla', 'Rhodes']) {
      expect(said, name).not.toContain(name)
    }
  })
})

describe('the pictures on the landing page', () => {
  it('has every picture in every theme, in one shape, and no two themes share a file', () => {
    for (const name of PICTURE_NAMES) {
      const taken = SCHEMES_SHOWN.map((scheme) => picture(name, scheme))
      expect(new Set(taken.map((one) => one.src)).size, name).toBe(SCHEMES_SHOWN.length)
      for (const one of taken) {
        expect(one.width, name).toBeGreaterThan(0)
        expect(one.height, name).toBeGreaterThan(0)
      }
    }
  })
})

describe('the pieces to hear', () => {
  it('has a sound for every piece and a picture of it in every theme', () => {
    expect(PIECES.length).toBeGreaterThan(1)
    expect(PIECES.map((piece) => piece.n)).toEqual(PIECES.map((_, at) => at + 1))
    expect(new Set(PIECES.map((piece) => piece.sound)).size).toBe(PIECES.length)
    for (const piece of PIECES) {
      expect(new Set(SCHEMES_SHOWN.map((scheme) => shot(piece, scheme).src)).size, `piece ${piece.n}`).toBe(SCHEMES_SHOWN.length)
      expect(piece.strokes, `piece ${piece.n}`).toBeGreaterThan(0)
      expect(piece.key.length, `piece ${piece.n}`).toBeGreaterThan(0)
    }
  })

  it('writes the vibe of a piece as the app names it', () => {
    const names = APP_VIBES.map((vibe) => vibe.name)
    expect(PIECES.filter((piece) => !names.includes(piece.vibe)).map((piece) => piece.vibe)).toEqual([])
  })

  it('takes any whole number for a piece, and counts round', () => {
    expect(pieceAt(0)).toBe(PIECES[0])
    expect(pieceAt(PIECES.length)).toBe(PIECES[0])
    expect(pieceAt(-1)).toBe(PIECES[PIECES.length - 1])
    expect(pieceAt(PIECES.length * 3 + 1)).toBe(PIECES[1])
  })

  it('knows where time runs in the picture, and how the file goes round', () => {
    expect(FIELD.left).toBeGreaterThanOrEqual(0)
    expect(FIELD.right).toBeLessThanOrEqual(1)
    expect(FIELD.right - FIELD.left).toBeGreaterThan(0.3)
    expect(FIELD.bottom).toBeGreaterThan(FIELD.top)
    expect(LOOP.seconds).toBeGreaterThan(0)
    expect(LOOP.overlap).toBeGreaterThan(0)
    expect(LOOP.overlap).toBeLessThan(LOOP.seconds)
  })
})

describe('the effects to hear', () => {
  it('names each by the name and the kind the page lists it under, each once', () => {
    for (const effect of HEARD) {
      expect(EFFECTS.find((list) => list.title === effect.kind)?.names, effect.name).toContain(effect.name)
    }
    expect(new Set(HEARD.map((effect) => effect.id)).size).toBe(HEARD.length)
  })

  it('has a sound for each, with the phrase dry beside them, and a picture of its plate', () => {
    expect(new Set([DRY.sound, ...HEARD.map((effect) => effect.sound)]).size).toBe(HEARD.length + 1)
    expect(new Set(HEARD.map((effect) => plate(effect.id).src)).size).toBe(HEARD.length)
    for (const effect of HEARD) {
      expect(effect.says.length, effect.name).toBeLessThanOrEqual(90)
      expect(effect.seconds, effect.name).toBeGreaterThan(0)
      expect(plate(effect.id).width, effect.name).toBeGreaterThan(0)
    }
  })
})
