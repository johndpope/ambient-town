import { loadVisualPresets } from '@kieranklaassen/live-mix/visuals'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { CHAINS, PRESETS } from '@/audio/factory'
import { FACTORY_SAMPLES } from '@/audio/factory-sounds'
import { LOOP_LENGTH_SEC, type LiveEngine } from '@/audio/live-engine'
import type { AppPrivacyStatus } from '@/pages/live/app-privacy'
import type { AppUpdateStatus } from '@/pages/live/app-update'
import { presetKey } from '@/pages/live/pick-prefs'
import { ServerError } from '@/pages/live/saved-sessions'
import { readSessionFile } from '@/pages/live/session-file'
import type { SessionFiles } from '@/pages/live/session-files'
import { SNAP_SEC, createSampleRegion } from '@/pages/live/timeline-model'

import type { AgentKeyStatus } from '../desktop'
import { agentGuide } from '../guide'
import { runTool } from '../run'
import { createTestHost, type TestHost } from '../testing'
import { createAudioTestHost, registerStandIn } from '../testing-engine'
import { agentTool } from './index'
import { START_AUDIO_TIMEOUT_MS } from './session'
import { AUDIO_HELD, AUDIO_OFF } from './shared'

// Enough of an engine for start_audio, which reads only its sample rate.
const engine = { context: { sampleRate: 44_100 } } as unknown as LiveEngine

const STATIC_BUILD = /^This is the static build/
const NO_ACCOUNT = /^There is no account to save to here/

async function call(host: TestHost, name: string, args: unknown = {}) {
  const outcome = await runTool(host, name, args, 'script')
  if (!outcome.ok) throw new Error(`${name} was refused: ${outcome.error}`)
  return outcome.result as Record<string, any>
}

async function refusal(host: TestHost, name: string, args: unknown = {}): Promise<string> {
  const outcome = await runTool(host, name, args, 'script')
  if (outcome.ok) throw new Error(`${name} was not refused`)
  return outcome.error
}

afterEach(() => {
  vi.useRealTimers()
})

describe('get_state', () => {
  it('describes a fresh session: no audio yet, a stopped transport, an empty timeline', async () => {
    const state = await call(createTestHost(), 'get_state')
    expect(state.audio).toBe('starting')
    expect(state.transport).toEqual({
      state: 'stopped',
      positionSec: 0,
      placedSec: 0,
      tapeSpeed: 1,
      loop: true,
      loopBrace: null,
      bpm: 120,
      bars: 16,
      loopLengthSec: LOOP_LENGTH_SEC,
      pass: 1,
      seed: 1,
      snapSec: SNAP_SEC,
      // Read by time, as every piece starts: four four underneath, and a grid that is not drawn.
      time: {
        by: 'time',
        signature: '4/4',
        barBeats: 4,
        bars: 16,
        mostBars: 256,
        bpm: 120,
        grid: { step: '1/4', triplets: false, snap: true, label: '1/4', drawn: false },
        click: false,
        snapSec: SNAP_SEC,
        landsOn: true,
      },
      follow: 'on',
      zoom: 1,
      markers: [],
    })
    expect(state.timeline).toEqual({
      strokes: 0,
      strokesLeftToChance: 0,
      proposals: 0,
      sketches: 0,
      fieldRows: 24,
      depth: 1,
      ageRows: 0,
      vibe: { id: 'clean', name: 'Clean', amount: 0.7, heard: false, medium: null },
      start: null,
      sounds: [],
      canUndo: false,
      canRedo: false,
      save: 'saved',
      revision: expect.stringMatching(/^[0-9a-f]{8}$/),
    })
    expect(state.painting).toEqual({
      tool: 'select',
      pencil: { on: false, penSeen: false },
      brush: null,
      brushRows: 2,
      vary: { chords: 0, speed: 0, pattern: 0, touch: 0 },
      selectedStrokeId: null,
    })
    expect(state.devices.effects).toBeNull()
    expect(state.devices.instrument).toMatchObject({ deviceId: 'sine', loading: null, error: null })
    expect(state.made).toEqual({ sounds: 0, presets: 0, chains: 0 })
    expect(state.export).toEqual({
      format: 'wav',
      shape: 'one-shot',
      passes: 1,
      fadeSec: 20,
      fadeIn: 'off',
      fadeInSec: 30,
      maxPasses: 40,
      rendering: false,
      last: null,
    })
    expect(state.view).toEqual({
      theme: 'graphite',
      plates: 'studio',
      browser: { mode: 'samples', tab: 'factory' },
      previewMode: true,
      previewVolumeDb: 0,
      infoView: true,
      stripView: 'chain',
      mixer: false,
      agentPane: 'docked',
      agentCols: 19,
      agentOpen: false,
      browserShown: true,
      barOpen: true,
      randomizeOpen: true,
      focus: false,
      focusBar: 'hand',
      fullScreen: false,
      shortcutsOpen: false,
      browserCols: 12,
      // A chain is as tall as the mix.
      deviceRows: 18,
    })
  })

  it('counts what is on the timeline, sound by sound', async () => {
    const host = createTestHost()
    const [drone, other] = FACTORY_SAMPLES
    await call(host, 'add_strokes', {
      strokes: [
        { soundId: drone.id, startSec: 0 },
        { soundId: drone.id, startSec: 16 },
        { soundId: other.id, startSec: 4 },
      ],
    })
    const { timeline } = await call(host, 'get_state')
    expect(timeline.strokes).toBe(3)
    expect(timeline.sounds).toEqual([
      { soundId: drone.id, name: drone.name, strokes: 2 },
      { soundId: other.id, name: other.name, strokes: 1 },
    ])
    expect(timeline.canUndo).toBe(true)
    expect(timeline.canRedo).toBe(false)
  })

  it('follows the transport, the playhead and the loop switch', async () => {
    const host = createTestHost()
    host.page.transport = 'playing'
    host.page.playheadSec = 7.126
    host.arrangement.setLoopEnabled(false)
    const { transport } = await call(host, 'get_state')
    expect(transport).toMatchObject({ state: 'playing', positionSec: 7.13, loop: false })
  })

  it('says after how many passes a loop export comes round, only while lanes have lengths of their own', async () => {
    const host = createTestHost()
    expect((await call(host, 'get_state')).export).not.toHaveProperty('meetsAfterPasses')
    host.page.exportMeetsAfterPasses = 19
    expect((await call(host, 'get_state')).export).toMatchObject({ passes: 1, meetsAfterPasses: 19 })
    // Lanes that do not meet within what an export holds.
    host.page.exportMeetsAfterPasses = null
    expect((await call(host, 'get_state')).export).toMatchObject({ meetsAfterPasses: null })
  })

  it('says how fast the tape runs while a hand pushes it', async () => {
    const host = createTestHost()
    host.page.tapeSpeed = 1.03449
    expect((await call(host, 'get_state')).transport.tapeSpeed).toBe(1.034)
  })

  it('shows the tool, the brush and the selection the person has', async () => {
    const host = createTestHost()
    const [sound] = FACTORY_SAMPLES
    await call(host, 'set_brush', { soundId: sound.id, rows: 3, vary: { chords: 30, touch: 40 } })
    host.page.selectedId = 'region-1'
    const { painting } = await call(host, 'get_state')
    expect(painting).toEqual({
      tool: 'paint',
      pencil: { on: false, penSeen: false },
      brush: { soundId: sound.id, name: sound.name },
      brushRows: 3,
      vary: { chords: 30, speed: 0, pattern: 0, touch: 40 },
      selectedStrokeId: 'region-1',
    })
  })

  it('hints that audio has not started while there is no engine', async () => {
    const { hints, audio } = await call(createTestHost({ server: true }), 'get_state')
    expect(audio).toBe('starting')
    expect(hints).toEqual([AUDIO_OFF])
  })

  it('hints at the static build when there is no server', async () => {
    const withServer = await call(createTestHost({ server: true }), 'get_state')
    expect(withServer.server).toBe(true)
    expect(withServer.hints.some((hint: string) => STATIC_BUILD.test(hint))).toBe(false)

    const without = await call(createTestHost({ server: false }), 'get_state')
    expect(without.server).toBe(false)
    expect(without.hints.filter((hint: string) => STATIC_BUILD.test(hint))).toHaveLength(1)
  })

  it('says why audio failed', async () => {
    const host = createTestHost({ server: true })
    host.page.audio = { started: false, status: 'failed', error: 'The device is in use.' }
    const { audio, hints } = await call(host, 'get_state')
    expect(audio).toBe('failed')
    expect(hints).toEqual([AUDIO_OFF, 'Audio: The device is in use.'])
  })

  it('says the browser is holding sound back when audio is held', async () => {
    const host = createTestHost({ server: true })
    host.page.audio = { started: false, status: 'held', error: null }
    const { audio, hints } = await call(host, 'get_state')
    expect(audio).toBe('held')
    expect(hints).toContain(AUDIO_HELD)
  })

  it('says so when what was made could not be stored', async () => {
    const host = createTestHost({ server: true })
    host.made.saved = false
    const { hints } = await call(host, 'get_state')
    expect(hints.some((hint: string) => hint.includes('lasts for this visit only'))).toBe(true)
  })

  it('says where the Mac app is downloaded only where the site has one', async () => {
    const host = createTestHost({ server: true })
    // The static build, the desktop app and a site with nothing to download: the key is not there at all.
    expect(await call(host, 'get_state')).not.toHaveProperty('desktopApp')

    // With no page to read it against, the address is as the site gave it; one that is whole stays whole.
    host.page.desktopApp = { url: '/download' }
    expect((await call(host, 'get_state')).desktopApp).toEqual({ url: '/download' })
    host.page.desktopApp = { url: 'https://ambient.example/download' }
    expect((await call(host, 'get_state')).desktopApp).toEqual({ url: 'https://ambient.example/download' })

    // On the page it is given in full, so it can be handed to the person as it is.
    vi.stubGlobal('location', { href: 'https://ambient.example/live?tab=1' })
    try {
      host.page.desktopApp = { url: '/download' }
      expect((await call(host, 'get_state')).desktopApp).toEqual({ url: 'https://ambient.example/download' })
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('says how the app’s update stands only in a desktop app that updates itself', async () => {
    const host = createTestHost()
    // A browser, and an app with no updater: the key is not there at all.
    expect(await call(host, 'get_state')).not.toHaveProperty('appUpdate')

    host.page.appUpdate = 'asking'
    expect((await call(host, 'get_state')).appUpdate).toEqual({ updater: true, asking: true })

    host.page.appUpdate = {
      current: { version: '0.1.0', commit: '975fef5', builtAt: '2026-10-12T12:00:00.000Z' },
      canInstall: false,
      automatic: true,
      state: 'available',
      update: { version: '0.1.0', commit: 'a1b2c3d', publishedAt: '2026-10-14T12:00:00.000Z', page: 'https://ambient.town/download', needed: false },
      error: null,
      checkedAt: '2026-10-14T12:30:00.000Z',
    }
    const { appUpdate } = await call(host, 'get_state')
    // The state, this copy, the newer build and its page, and whether it can be put in from here.
    expect(appUpdate).toMatchObject({
      updater: true,
      state: 'available',
      thisCopy: { name: 'Ambient Town 0.1.0 (975fef5)' },
      newer: { name: 'Ambient Town 0.1.0 (a1b2c3d)', page: 'https://ambient.town/download' },
      canInstall: false,
    })
    expect(agentTool('get_state')!.description).toContain('restarting to put one in is the person\'s')
  })

  it('says what the Mac allows the app only in the Mac app', async () => {
    const host = createTestHost()
    // A browser, and the app anywhere but on a Mac: the key is not there at all.
    expect(await call(host, 'get_state')).not.toHaveProperty('appPermissions')

    host.page.appPermissions = 'asking'
    expect((await call(host, 'get_state')).appPermissions).toEqual({ mac: true, asking: true })

    host.page.appPermissions = { microphone: 'refused', files: 'refused', error: null }
    const { appPermissions } = await call(host, 'get_state')
    // How each stands, what the tool's press for it would do, and that reopening is the person's.
    expect(appPermissions).toMatchObject({
      mac: true,
      microphone: { state: 'refused', press: 'opens System Settings' },
      fullDiskAccess: { state: 'refused', press: 'opens System Settings' },
    })
    expect(appPermissions.reopen).toContain('the person\'s alone')
    // Reading the state asks the app for nothing.
    expect(host.log).toEqual([])
    // The answer itself names the tool that asks: get_state's own words go out with every turn and say nothing of it.
    expect(appPermissions.microphone.note).toContain('ask_app_permission with permission "microphone"')
    expect(appPermissions.fullDiskAccess.note).toContain('ask_app_permission with permission "files"')
    expect(agentTool('get_state')!.description).not.toContain('appPermissions')
  })

  it('changes nothing', async () => {
    const host = createTestHost()
    const before = JSON.stringify(host.page)
    await call(host, 'get_state')
    expect(JSON.stringify(host.page)).toBe(before)
    expect(host.log).toEqual([])
    expect(host.arrangement.snapshot.canUndo).toBe(false)
  })
})

describe('get_guide', () => {
  it('hands over the guide', async () => {
    expect(await call(createTestHost(), 'get_guide')).toEqual({ guide: agentGuide() })
  })
})

describe('start_audio', () => {
  it('answers with the engine that is there', async () => {
    const host = createTestHost({ engine })
    expect(await call(host, 'start_audio')).toEqual({ audio: 'live', sampleRate: 44_100 })
    expect(host.log).toEqual([])
  })

  it('says sound is held until the person uses the page', async () => {
    const host = createTestHost({ engine })
    host.page.audio = { started: true, status: 'held', error: null }
    expect(await call(host, 'start_audio')).toEqual({ audio: 'held', sampleRate: 44_100, note: AUDIO_HELD })
  })

  it('tries again after a start that failed, and fails with the reason when that fails too', async () => {
    const host = createTestHost()
    host.page.audio = { started: false, status: 'failed', error: 'An earlier reason.' }
    const error = await refusal(host, 'start_audio')
    expect(host.log).toEqual(['start audio'])
    expect(error).toBe('Audio did not start: No audio here.')
  })

  it('says no reason was given when a failed start has none', async () => {
    const host = createTestHost()
    host.page.audio = { started: false, status: 'failed', error: null }
    host.startAudio = async () => {}
    expect(await refusal(host, 'start_audio')).toBe('Audio did not start: no reason was given')
  })

  it('reports live audio when the second try works', async () => {
    const host = createTestHost()
    host.page.audio = { started: false, status: 'failed', error: 'An earlier reason.' }
    host.startAudio = async () => host.attach(engine)
    expect(await call(host, 'start_audio')).toEqual({ audio: 'live', sampleRate: 44_100 })
  })

  it('waits for an engine that is still being built', async () => {
    vi.useFakeTimers()
    const host = createTestHost()
    const outcome = runTool(host, 'start_audio', {}, 'script')
    await vi.advanceTimersByTimeAsync(1_000)
    host.attach(engine)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(await outcome).toEqual({ ok: true, result: { audio: 'live', sampleRate: 44_100 } })
    // It only waited: starting again is for a start that failed.
    expect(host.log).toEqual([])
  })

  it('stops waiting when the start fails meanwhile', async () => {
    vi.useFakeTimers()
    const host = createTestHost()
    const outcome = runTool(host, 'start_audio', {}, 'script')
    await vi.advanceTimersByTimeAsync(500)
    host.page.audio = { started: false, status: 'failed', error: 'No output device.' }
    await vi.advanceTimersByTimeAsync(500)
    expect(await outcome).toEqual({ ok: false, error: 'Audio did not start: No output device.' })
  })

  it('gives up after its timeout and says to try again', async () => {
    vi.useFakeTimers()
    const host = createTestHost()
    let settled = false
    const outcome = runTool(host, 'start_audio', {}, 'script').then((value) => {
      settled = true
      return value
    })
    await vi.advanceTimersByTimeAsync(START_AUDIO_TIMEOUT_MS - 1_000)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(2_000)
    expect(await outcome).toEqual({
      ok: false,
      error: 'The audio engine is still starting. Try again in a moment.',
    })
  })
})

describe('set_theme', () => {
  it('switches to each colour scheme', async () => {
    const host = createTestHost()
    for (const theme of ['paper', 'water', 'dusk', 'night', 'sand', 'groovebox', 'chalk', 'mist', 'iris', 'graphite']) {
      expect(await call(host, 'set_theme', { theme })).toEqual({ theme })
      expect(host.page.scheme).toBe(theme)
    }
  })

  it('refuses a scheme the app does not have', async () => {
    const host = createTestHost()
    expect(await refusal(host, 'set_theme', { theme: 'neon' })).toContain('theme')
    expect(host.page.scheme).toBe('graphite')
  })
})

describe('set_plate_look', () => {
  it('switches between the studio look and the flat one, and says which is in use', async () => {
    const host = createTestHost()
    expect(host.page.plateLook).toBe('studio')
    expect(await call(host, 'set_plate_look', { look: 'flat' })).toEqual({ look: 'flat' })
    expect(host.page.plateLook).toBe('flat')
    expect(await call(host, 'set_plate_look', { look: 'studio' })).toEqual({ look: 'studio' })
    expect(host.page.plateLook).toBe('studio')
  })

  it('refuses a look the app does not have', async () => {
    const host = createTestHost()
    expect(await refusal(host, 'set_plate_look', { look: 'glass' })).toContain('look')
    expect(host.page.plateLook).toBe('studio')
  })

  it('says the plates are flat where studio is picked and the browser has no WebGL to draw it with', async () => {
    const host = createTestHost({ studioDrawn: false })
    const before = (await call(host, 'get_state')) as { view: { plates: string; platesDrawn?: string } }
    expect(before.view.plates).toBe('studio')
    expect(before.view.platesDrawn).toBe('flat')
    const flat = await call(host, 'set_plate_look', { look: 'flat' })
    expect(flat).toEqual({ look: 'flat' })
    expect(((await call(host, 'get_state')) as typeof before).view.platesDrawn).toBeUndefined()
    const studio = (await call(host, 'set_plate_look', { look: 'studio' })) as { look: string; drawn?: string; note?: string }
    expect(studio.look).toBe('studio')
    expect(studio.drawn).toBe('flat')
    expect(studio.note).toContain('WebGL')
  })

  it('leaves platesDrawn out where the plates are drawn as picked', async () => {
    const host = createTestHost()
    const state = (await call(host, 'get_state')) as { view: Record<string, unknown> }
    expect(state.view.plates).toBe('studio')
    expect('platesDrawn' in state.view).toBe(false)
  })
})

describe('set_layout', () => {
  it('shows another list in the browser and keeps the tab', async () => {
    const host = createTestHost()
    const view = await call(host, 'set_layout', { browserMode: 'presets' })
    expect(view.browser).toEqual({ mode: 'presets', tab: 'factory' })
    expect(host.page.browser).toEqual({ mode: 'presets', tab: 'factory' })
  })

  it('shows a samples tab, back on the samples list if another was showing', async () => {
    const host = createTestHost()
    await call(host, 'set_layout', { browserMode: 'chains' })
    const view = await call(host, 'set_layout', { browserTab: 'made' })
    expect(view.browser).toEqual({ mode: 'samples', tab: 'made' })
  })

  it('takes a tab to mean the samples list even when another list is named with it', async () => {
    const host = createTestHost()
    const view = await call(host, 'set_layout', { browserMode: 'presets', browserTab: 'library' })
    expect(view.browser).toEqual({ mode: 'samples', tab: 'library' })
  })

  it('sizes one pane and leaves the other as it was', async () => {
    const host = createTestHost()
    expect(await call(host, 'set_layout', { browserCols: 20 })).toMatchObject({ browserCols: 20, deviceRows: 18 })
    expect(await call(host, 'set_layout', { deviceRows: 10 })).toMatchObject({ browserCols: 20, deviceRows: 10 })
    expect(host.page.panes).toEqual({ browserCols: 20, deviceRows: 10 })
  })

  it('sizes both panes at once, to the ends of their ranges', async () => {
    const host = createTestHost()
    expect(await call(host, 'set_layout', { browserCols: 6, deviceRows: 40 })).toMatchObject({
      browserCols: 6,
      deviceRows: 40,
    })
    expect(await call(host, 'set_layout', { browserCols: 60, deviceRows: 2 })).toMatchObject({
      browserCols: 60,
      deviceRows: 2,
    })
  })

  it('refuses a pane size out of range or between cells', async () => {
    const host = createTestHost()
    for (const args of [
      { browserCols: 5 },
      { browserCols: 61 },
      { deviceRows: 1 },
      { deviceRows: 41 },
      { browserCols: 12.5 },
      { deviceRows: -3 },
    ]) {
      expect(await refusal(host, 'set_layout', args)).toContain('do not fit set_layout')
    }
    expect(host.page.panes).toEqual({ browserCols: 12, deviceRows: 18 })
  })

  it('refuses a list or a tab the browser does not have', async () => {
    const host = createTestHost()
    expect(await refusal(host, 'set_layout', { browserMode: 'plugins' })).toContain('browserMode')
    expect(await refusal(host, 'set_layout', { browserTab: 'cloud' })).toContain('browserTab')
    expect(host.page.browser).toEqual({ mode: 'samples', tab: 'factory' })
  })

  it('switches the bottom bar between the chain and the mix', async () => {
    const host = createTestHost()
    expect((await call(host, 'set_layout', { stripView: 'mix' })).stripView).toBe('mix')
    expect(host.page.stripView).toBe('mix')
    expect((await call(host, 'set_layout', { stripView: 'chain' })).stripView).toBe('chain')
    expect(host.page.stripView).toBe('chain')
    expect(await refusal(host, 'set_layout', { stripView: 'grid' })).toContain('stripView')
    expect(await refusal(host, 'set_layout', { mixerOpen: true })).toContain('do not fit set_layout')
    expect(host.page.stripView).toBe('chain')
  })

  it('jumps to the mixer and puts the bar back as it was, as the M key does', async () => {
    const host = createTestHost()
    // From a chain: the mixer, and then the chain again.
    expect((await call(host, 'get_state')).view).toMatchObject({ stripView: 'chain', mixer: false })
    expect(await call(host, 'set_layout', { mixer: true })).toMatchObject({ stripView: 'mix', mixer: true, barOpen: true })
    expect(await call(host, 'set_layout', { mixer: true })).toMatchObject({ stripView: 'mix', mixer: true })
    expect(await call(host, 'set_layout', { mixer: false })).toMatchObject({ stripView: 'chain', mixer: false, barOpen: true })
    // Put away twice is put away once.
    expect(await call(host, 'set_layout', { mixer: false })).toMatchObject({ stripView: 'chain', barOpen: true })

    // From a folded bar it opens, and folds again.
    await call(host, 'set_layout', { barOpen: false })
    expect(await call(host, 'set_layout', { mixer: true })).toMatchObject({ mixer: true, barOpen: true })
    expect(await call(host, 'set_layout', { mixer: false })).toMatchObject({ mixer: false, barOpen: false, stripView: 'chain' })

    // From the perform deck it comes back to the deck.
    await call(host, 'set_layout', { stripView: 'perform' })
    expect(await call(host, 'set_layout', { mixer: true })).toMatchObject({ stripView: 'mix', mixer: true })
    expect(await call(host, 'set_layout', { mixer: false })).toMatchObject({ stripView: 'perform', mixer: false })

    // A mixer that was there all along has nothing to go back to: it is folded away.
    await call(host, 'set_layout', { stripView: 'mix' })
    expect(await call(host, 'set_layout', { mixer: false })).toMatchObject({ stripView: 'mix', mixer: false, barOpen: false })
    expect(await refusal(host, 'set_layout', { mixer: 'on' })).toContain('do not fit set_layout')
  })

  it('brings the mixer up in focus mode and leaves the mode as it was', async () => {
    const host = createTestHost()
    // Asked for with the mode in one call: the mode first, then the mixer under the field.
    expect(await call(host, 'set_layout', { focus: true, mixer: true })).toMatchObject({ focus: true, mixer: true, stripView: 'mix' })
    expect(await call(host, 'set_layout', { mixer: false })).toMatchObject({ focus: true, mixer: false, stripView: 'chain' })
    // Left with the mixer up, the bar is on what it showed before, and the next focus mode is the field alone.
    await call(host, 'set_layout', { mixer: true })
    expect(await call(host, 'set_layout', { focus: false })).toMatchObject({ focus: false, mixer: false, stripView: 'chain' })
    expect(await call(host, 'set_layout', { focus: true })).toMatchObject({ focus: true, mixer: false })
  })

  it('keeps one height for the chain and the mix of the bottom bar, and another for the perform deck', async () => {
    const host = createTestHost()
    // The chain is as tall as the mix, so the bar does not jump from one to the other.
    expect(await call(host, 'get_state')).toMatchObject({ view: { stripView: 'chain', deviceRows: 18 } })
    expect(await call(host, 'set_layout', { stripView: 'mix' })).toMatchObject({ stripView: 'mix', deviceRows: 18 })
    // A height set on the mix is the chain's too,
    expect(await call(host, 'set_layout', { deviceRows: 16 })).toMatchObject({ stripView: 'mix', deviceRows: 16 })
    expect(await call(host, 'set_layout', { stripView: 'chain' })).toMatchObject({ stripView: 'chain', deviceRows: 16 })
    // and one given with the chain is the mix's.
    expect(await call(host, 'set_layout', { stripView: 'chain', deviceRows: 9 })).toMatchObject({ deviceRows: 9 })
    expect(await call(host, 'set_layout', { stripView: 'mix' })).toMatchObject({ stripView: 'mix', deviceRows: 9 })
    // The perform deck has its own: it starts at its twenty, and a height given with it is the deck's alone.
    expect(await call(host, 'set_layout', { stripView: 'perform' })).toMatchObject({ stripView: 'perform', deviceRows: 20 })
    expect(await call(host, 'set_layout', { stripView: 'perform', deviceRows: 12 })).toMatchObject({ deviceRows: 12 })
    expect(await call(host, 'set_layout', { stripView: 'chain' })).toMatchObject({ stripView: 'chain', deviceRows: 9 })
    expect(await call(host, 'set_layout', { stripView: 'mix' })).toMatchObject({ stripView: 'mix', deviceRows: 9 })
    expect(await call(host, 'set_layout', { stripView: 'perform' })).toMatchObject({ deviceRows: 12 })
  })

  it('opens and closes the shortcut sheet', async () => {
    const host = createTestHost()
    expect((await call(host, 'set_layout', { shortcutsOpen: true })).shortcutsOpen).toBe(true)
    expect(host.page.shortcutsOpen).toBe(true)
    expect((await call(host, 'set_layout', { shortcutsOpen: false })).shortcutsOpen).toBe(false)
  })

  it('turns the browser\u2019s Preview mode off and on, and leaves it alone when not named', async () => {
    const host = createTestHost()
    expect((await call(host, 'get_state')).view.previewMode).toBe(true)
    expect((await call(host, 'set_layout', { previewMode: false })).previewMode).toBe(false)
    expect(host.page.previewMode).toBe(false)
    expect((await call(host, 'set_layout', { browserMode: 'presets' })).previewMode).toBe(false)
    expect((await call(host, 'set_layout', { previewMode: true })).previewMode).toBe(true)
  })

  it('sets the browser\u2019s preview volume, inside the fader\u2019s travel, and leaves it alone when not named', async () => {
    const host = createTestHost()
    expect((await call(host, 'get_state')).view.previewVolumeDb).toBe(0)
    expect((await call(host, 'set_layout', { previewVolumeDb: -12.5 })).previewVolumeDb).toBe(-12.5)
    expect(host.page.previewVolumeDb).toBe(-12.5)
    expect((await call(host, 'set_layout', { browserMode: 'presets' })).previewVolumeDb).toBe(-12.5)
    // The foot of the fader is silence, the head 6 dB over the sound as it was made.
    expect((await call(host, 'set_layout', { previewVolumeDb: -60 })).previewVolumeDb).toBe(-60)
    expect((await call(host, 'set_layout', { previewVolumeDb: 6 })).previewVolumeDb).toBe(6)
    expect(await refusal(host, 'set_layout', { previewVolumeDb: 12 })).toContain('do not fit set_layout')
    expect(await refusal(host, 'set_layout', { previewVolumeDb: -61 })).toContain('do not fit set_layout')
    expect(await refusal(host, 'set_layout', { previewVolumeDb: 'loud' })).toContain('do not fit set_layout')
    expect(host.page.previewVolumeDb).toBe(6)
  })

  it('hides and shows the info view, and leaves it alone when not named', async () => {
    const host = createTestHost()
    expect((await call(host, 'get_state')).view.infoView).toBe(true)
    expect((await call(host, 'set_layout', { infoView: false })).infoView).toBe(false)
    expect(host.page.infoView).toBe(false)
    expect((await call(host, 'set_layout', { stripView: 'mix' })).infoView).toBe(false)
    expect((await call(host, 'set_layout', { infoView: true })).infoView).toBe(true)
    expect(await refusal(host, 'set_layout', { infoView: 'on' })).toContain('do not fit set_layout')
  })

  it('changes several things in one call and answers with the whole view', async () => {
    const host = createTestHost()
    host.page.scheme = 'water'
    const view = await call(host, 'set_layout', {
      browserTab: 'local',
      browserCols: 18,
      stripView: 'mix',
      shortcutsOpen: true,
    })
    expect(view).toEqual({
      theme: 'water',
      plates: 'studio',
      browser: { mode: 'samples', tab: 'local' },
      previewMode: true,
      previewVolumeDb: 0,
      infoView: true,
      stripView: 'mix',
      mixer: true,
      agentPane: 'docked',
      agentCols: 19,
      agentOpen: false,
      browserShown: true,
      barOpen: true,
      randomizeOpen: true,
      focus: false,
      focusBar: 'hand',
      fullScreen: false,
      shortcutsOpen: true,
      browserCols: 18,
      deviceRows: 18,
    })
  })

  it('enters focus mode and leaves it, and says so in what get_state hints', async () => {
    const host = createTestHost()
    expect((await call(host, 'get_state')).view).toMatchObject({ focus: false, fullScreen: false })
    expect(await call(host, 'set_layout', { focus: true })).toMatchObject({ focus: true, fullScreen: false })
    expect(host.page.focus.on).toBe(true)
    // Entering it is picking up the brush.
    expect(host.page.tool).toBe('paint')
    const state = await call(host, 'get_state')
    expect(state.hints.some((hint: string) => hint.includes('Focus mode is on') && hint.includes('get_hand'))).toBe(true)
    // Not named, it stays.
    expect((await call(host, 'set_layout', { infoView: false })).focus).toBe(true)
    expect((await call(host, 'set_layout', { focus: false })).focus).toBe(false)
    expect((await call(host, 'get_state')).hints.some((hint: string) => hint.includes('Focus mode'))).toBe(false)
  })

  it('takes the whole screen and gives it back, and says when the browser will not', async () => {
    const host = createTestHost()
    expect(await call(host, 'set_layout', { fullScreen: true })).toMatchObject({ fullScreen: true })
    expect((await call(host, 'set_layout', { fullScreen: false })).fullScreen).toBe(false)

    // A browser that wants a press of the person's own: the rest of the call still happens.
    host.setFullScreen = async () => false
    const refused = await call(host, 'set_layout', { fullScreen: true, focus: true })
    expect(refused).toMatchObject({ fullScreen: false, focus: true })
    expect(refused.fullScreenRefused).toContain('Shift+F')
    // Asked for what it already is, nothing is asked of the browser.
    expect((await call(host, 'set_layout', { fullScreen: false })).fullScreenRefused).toBeUndefined()

    // Inside another page, or on a phone: refused before anything is changed.
    host.page.focus = { on: false, fullScreen: false, canFullScreen: false }
    const error = await refusal(host, 'set_layout', { fullScreen: true, infoView: false })
    expect(error).toContain('cannot have the whole screen')
    expect(error).toContain('Nothing was changed')
    expect(host.page.infoView).toBe(true)
  })

  it('puts the browser away and folds the bottom bar, and leaves them alone when not named', async () => {
    const host = createTestHost()
    expect(await call(host, 'set_layout', { browserShown: false })).toMatchObject({ browserShown: false, barOpen: true })
    expect(host.page.browserShown).toBe(false)
    expect(await call(host, 'set_layout', { barOpen: false })).toMatchObject({ browserShown: false, barOpen: false })
    expect(host.page.barOpen).toBe(false)
    // Their sizes are kept for when they come back.
    expect(host.page.panes).toEqual({ browserCols: 12, deviceRows: 18 })
    expect(await call(host, 'set_layout', { stripView: 'mix' })).toMatchObject({ browserShown: false, barOpen: false })
    expect(await call(host, 'set_layout', { browserShown: true, barOpen: true })).toMatchObject({
      browserShown: true,
      barOpen: true,
    })
    for (const args of [{ browserShown: 'yes' }, { barOpen: 1 }]) {
      expect(await refusal(host, 'set_layout', args)).toContain('do not fit set_layout')
    }
  })

  it('folds Randomize at the head of a sound\'s chain and opens it again, and leaves the bar as it is', async () => {
    const host = createTestHost()
    expect(await call(host, 'set_layout', { randomizeOpen: false })).toMatchObject({ randomizeOpen: false, barOpen: true, stripView: 'chain' })
    expect(host.page.randomizeOpen).toBe(false)
    // Not named, it stays folded.
    expect(await call(host, 'set_layout', { stripView: 'mix' })).toMatchObject({ randomizeOpen: false })
    expect(await call(host, 'set_layout', { randomizeOpen: true })).toMatchObject({ randomizeOpen: true, stripView: 'mix' })
    expect(await refusal(host, 'set_layout', { randomizeOpen: 'folded' })).toContain('do not fit set_layout')
  })

  it('draws the page larger on a touch screen, and refuses where the page cannot be scaled', async () => {
    const host = createTestHost()
    // A desktop: the view does not speak of a size, and asking for one changes nothing.
    expect((await call(host, 'get_state')).view).not.toHaveProperty('displaySize')
    expect(await refusal(host, 'set_layout', { displaySize: 125, barOpen: false })).toContain('only on a touch screen')
    expect(host.page.barOpen).toBe(true)
    expect(host.page.displaySize.size).toBe(100)

    host.page.displaySize = { size: 125, applies: true }
    expect((await call(host, 'get_state')).view.displaySize).toBe(125)
    expect((await call(host, 'set_layout', { displaySize: 150 })).displaySize).toBe(150)
    expect(host.page.displaySize).toEqual({ size: 150, applies: true })
    expect((await call(host, 'set_layout', { stripView: 'mix' })).displaySize).toBe(150)
    for (const args of [{ displaySize: 110 }, { displaySize: '125' }]) {
      expect(await refusal(host, 'set_layout', args)).toContain('do not fit set_layout')
    }
  })

  it('leaves a size that would start the page again to the person', async () => {
    const host = createTestHost()
    // Inside another page, before the app has been started again in the frame that is scaled.
    host.page.displaySize = { size: 100, applies: true, restarts: true }
    expect(await refusal(host, 'set_layout', { displaySize: 125, barOpen: false })).toContain('would end this conversation')
    expect(host.page.barOpen).toBe(true)
    expect(host.page.displaySize.size).toBe(100)
    // Its own size starts nothing again.
    expect((await call(host, 'set_layout', { displaySize: 100 })).displaySize).toBe(100)

    // In the frame every size is a change of scale.
    host.page.displaySize = { size: 125, applies: true, restarts: false }
    expect((await call(host, 'set_layout', { displaySize: 150 })).displaySize).toBe(150)
  })

  it('docks and floats the agent, and sizes its pane, without opening or closing it', async () => {
    const host = createTestHost()
    expect(await call(host, 'set_layout', { agentPane: 'floating' })).toMatchObject({ agentPane: 'floating', agentOpen: false })
    expect(host.page.agentPane).toBe('floating')
    expect(await call(host, 'set_layout', { agentPane: 'docked', agentCols: 24 })).toMatchObject({
      agentPane: 'docked',
      agentCols: 24,
      agentOpen: false,
    })
    // Only the pane that was named: the browser and the bottom bar keep their sizes.
    expect(host.page.panes).toEqual({ browserCols: 12, deviceRows: 18 })
    host.page.agentOpen = true
    expect((await call(host, 'set_layout', { agentCols: 12 })).agentOpen).toBe(true)

    for (const args of [{ agentPane: 'left' }, { agentCols: 11 }, { agentCols: 61 }, { agentCols: 19.5 }]) {
      expect(await refusal(host, 'set_layout', args)).toContain('do not fit set_layout')
    }
    expect(host.page.agentCols).toBe(12)
  })

  it('with nothing to change, answers with the view as it is', async () => {
    const host = createTestHost()
    const before = JSON.stringify(host.page)
    expect(await call(host, 'set_layout')).toEqual((await call(host, 'get_state')).view)
    expect(JSON.stringify(host.page)).toBe(before)
  })

  it('never touches the music', async () => {
    const host = createTestHost()
    await call(host, 'set_layout', { browserTab: 'made', browserCols: 30, deviceRows: 12, stripView: 'mix' })
    expect(host.arrangement.snapshot.strokes).toEqual([])
    expect(host.arrangement.snapshot.canUndo).toBe(false)
  })
})

describe('get_picks and set_starred', () => {
  it('start with nothing starred and nothing picked lately', async () => {
    expect(await call(createTestHost(), 'get_picks')).toEqual({ starred: [], recent: [] })
  })

  it('star an effect, an instrument and a preset, and take a star off again', async () => {
    const host = createTestHost()
    expect(await call(host, 'set_starred', { key: 'device:shimmer', on: true })).toEqual({
      starred: ['device:shimmer'],
      recent: [],
    })
    await call(host, 'set_starred', { key: 'device:string-machine', on: true })
    await call(host, 'set_starred', { key: 'preset:tape-echo:Three heads', on: true })
    expect((await call(host, 'get_picks')).starred).toEqual([
      'device:shimmer',
      'device:string-machine',
      'preset:tape-echo:Three heads',
    ])
    // The store the pickers read is the one that changed.
    expect(host.picks.getSnapshot().starred.has('device:shimmer')).toBe(true)
    expect((await call(host, 'set_starred', { key: 'device:shimmer', on: false })).starred).toEqual([
      'device:string-machine',
      'preset:tape-echo:Three heads',
    ])
    // Starring twice is one star.
    expect((await call(host, 'set_starred', { key: 'device:string-machine', on: true })).starred).toHaveLength(2)
  })

  it('star a sample, a local file, a preset and a chain of the browser, under the keys its lists use', async () => {
    const host = createTestHost({ library: [{ id: 7, name: 'Rain', url: '/rain.wav' }] })
    const preset = PRESETS[0].id
    const chain = CHAINS[0].id
    for (const key of ['sample:7', 'sample:local:rain.wav', `sound:${preset}`, `chain:${chain}`]) {
      expect((await call(host, 'set_starred', { key, on: true })).starred).toContain(key)
    }
    expect(await refusal(host, 'set_starred', { key: `sound:${chain}`, on: true })).toBe(`"${chain}" is a chain, not a preset.`)
    expect(await refusal(host, 'set_starred', { key: 'sample:local:', on: true })).toMatch(/is not a key/)
  })

  it('star a visual style, a bend, a preset of a style and a saved look', async () => {
    const host = createTestHost()
    const [preset] = await loadVisualPresets('melt')
    const look = host.made.saveLook('melt', 'Copper dusk', { variation: 0, world: { light: 0.4 } })
    for (const key of ['visual:melt', 'visual:trails', `visual-preset:melt/${preset.id}`, `visual-look:${look.id}`]) {
      expect((await call(host, 'set_starred', { key, on: true })).starred).toContain(key)
    }
    expect(await refusal(host, 'set_starred', { key: 'visual:nope', on: true })).toMatch(/no visual style or bend/)
    expect(await refusal(host, 'set_starred', { key: 'visual-preset:melt/nope', on: true })).toMatch(/names no preset of a visual style/)
    expect(await refusal(host, 'set_starred', { key: 'visual-preset:trails/nope', on: true })).toMatch(/names no preset of a visual style/)
    expect(await refusal(host, 'set_starred', { key: 'visual-look:look-nope', on: true })).toMatch(/no look the person saved/)
  })

  it('refuse a sample\'s number written another way than its row has it, where the star went on nothing', async () => {
    const host = createTestHost({ library: [{ id: 7, name: 'Rain', url: '/rain.wav' }] })
    // The row of sound 7 looks for its star under "sample:7" and no other spelling of the number.
    for (const key of ['sample:007', 'sample:07', 'sample:00000000000000000007']) {
      expect(await refusal(host, 'set_starred', { key, on: true }), key).toBe(
        `"${key}" is not the key of a sample: sound 7 is "sample:7".`,
      )
    }
    expect((await call(host, 'get_picks')).starred).toEqual([])
    expect((await call(host, 'set_starred', { key: 'sample:7', on: true })).starred).toEqual(['sample:7'])
  })

  it('report what a picker noted as picked, newest first', async () => {
    const host = createTestHost()
    host.picks.noteRecent('device:shimmer')
    host.picks.noteRecent('preset:tape-echo:Three heads')
    expect((await call(host, 'get_picks')).recent).toEqual(['preset:tape-echo:Three heads', 'device:shimmer'])
  })

  it('refuse to star what is not there, and say what a key looks like', async () => {
    const host = createTestHost()
    expect(await refusal(host, 'set_starred', { key: 'device:nope', on: true })).toBe(
      'There is no device "nope". Call list_devices for the ids there are.',
    )
    expect(await refusal(host, 'set_starred', { key: 'preset:tape-echo:Nope', on: true })).toBe(
      '"preset:tape-echo:Nope" names no preset of a device. See get_device for a device\'s presets.',
    )
    expect(await refusal(host, 'set_starred', { key: 'sample:99', on: true })).toBe(
      'There is no sound 99. Call list_sounds for the ids there are.',
    )
    expect(await refusal(host, 'set_starred', { key: 'shimmer', on: true })).toMatch(
      /^"shimmer" is not a key\. A key is "device:<deviceId>" for an effect or an instrument, /,
    )
    expect(await call(host, 'get_picks')).toEqual({ starred: [], recent: [] })
  })

  it('take a star off something that has since gone', async () => {
    const host = createTestHost()
    host.picks.setStarred('sample:99', true)
    expect((await call(host, 'set_starred', { key: 'sample:99', on: false })).starred).toEqual([])
  })

  it('star a preset the person saved for an effect, under the key its row has', async () => {
    const host = createTestHost()
    host.made.saveEffectPreset({ name: 'Page one', deviceId: 'tape-echo', deviceVersion: 1, params: { mix: 0.4 } })
    const key = presetKey('tape-echo', 'Page one')
    expect(key).toBe('preset:tape-echo:Page one')
    expect((await call(host, 'set_starred', { key, on: true })).starred).toEqual([key])
    expect((await call(host, 'set_starred', { key, on: false })).starred).toEqual([])
    // It is a preset of that effect and of no other.
    expect(await refusal(host, 'set_starred', { key: 'preset:chorus:Page one', on: true })).toBe(
      '"preset:chorus:Page one" names no preset of a device. See get_device for a device\'s presets.',
    )
    // Once it is deleted there is nothing left to star.
    host.made.removeEffectPreset('tape-echo', 'Page one')
    expect(await refusal(host, 'set_starred', { key, on: true })).toMatch(/names no preset of a device/)
  })

  it('refuse a preset by a name every object answers to, which no device has', async () => {
    const host = createTestHost()
    for (const name of ['constructor', 'toString', 'hasOwnProperty', '__proto__']) {
      expect(await refusal(host, 'set_starred', { key: `preset:tape-echo:${name}`, on: true }), name).toBe(
        `"preset:tape-echo:${name}" names no preset of a device. See get_device for a device's presets.`,
      )
    }
    expect(await call(host, 'get_picks')).toEqual({ starred: [], recent: [] })
  })

  it('star a preset of a hosted plug-in, whose id has colons of its own: one it came with and one saved for it', async () => {
    const { host, engine, context } = await createAudioTestHost()
    const plugin = 'native:test:Far Room'
    registerStandIn(engine, context, {
      id: plugin,
      name: 'Far Room',
      kind: 'native',
      category: 'plugin',
      description: 'A plug-in the host found.',
      version: 1,
      params: { mix: { min: 0, max: 1, default: 0.5 } },
      presets: { Big: { mix: 0.8 } },
    })
    host.made.saveEffectPreset({ name: 'My hall', deviceId: plugin, deviceVersion: 1, params: { mix: 0.3 } })
    const keys = [presetKey(plugin, 'Big'), presetKey(plugin, 'My hall')]
    for (const key of keys) await call(host, 'set_starred', { key, on: true })
    expect((await call(host, 'get_picks')).starred).toEqual(keys)
    expect(await refusal(host, 'set_starred', { key: presetKey(plugin, 'Small'), on: true })).toMatch(
      /names no preset of a device/,
    )
  })
})

describe('set_app_update', () => {
  // A copy that has not looked yet, on a Mac that can put a newer build in; then the places the update can stand.
  const idle: AppUpdateStatus = {
    current: { version: '0.1.0', commit: '975fef5', builtAt: '2026-10-12T12:00:00.000Z' },
    canInstall: true,
    automatic: true,
    state: 'idle',
    update: null,
    error: null,
    checkedAt: null,
  }
  const newer = { version: '0.1.0', commit: 'a1b2c3d', publishedAt: '2026-10-14T12:00:00.000Z', page: 'https://ambient.town/download', needed: false }
  const at = (state: AppUpdateStatus['state'], extra: Partial<AppUpdateStatus> = {}): AppUpdateStatus => ({
    ...idle,
    state,
    update: state === 'available' || state === 'downloading' || state === 'ready' ? newer : null,
    ...extra,
  })

  it('says in a browser, and in an app with no updater, that nothing updates itself there, and changes nothing', async () => {
    const host = createTestHost()
    const report = await call(host, 'set_app_update')
    expect(report.updater).toBe(false)
    expect(report.note).toMatch(/^Only the desktop app updates itself/)
    expect(await refusal(host, 'set_app_update', { check: true })).toMatch(/^Only the desktop app updates itself.* Nothing was changed\.$/)
    expect(await refusal(host, 'set_app_update', { automatic: false })).toMatch(/Nothing was changed\.$/)
    expect(host.page.appUpdate).toBeNull()
    expect(host.log).toEqual([])
  })

  it('says so while the app has not answered yet', async () => {
    const host = createTestHost()
    host.page.appUpdate = 'asking'
    expect(await call(host, 'set_app_update')).toEqual({ updater: true, asking: true })
  })

  it('reports this copy and that it has not looked, with nothing given', async () => {
    const host = createTestHost()
    host.page.appUpdate = idle
    expect(await call(host, 'set_app_update')).toEqual({
      updater: true,
      state: 'idle',
      thisCopy: { name: 'Ambient Town 0.1.0 (975fef5)', version: '0.1.0', commit: '975fef5', builtAt: '2026-10-12T12:00:00.000Z' },
      canInstall: true,
      automatic: true,
      note: 'The app has not asked the site for a newer version yet. check asks now.',
    })
    // Reporting alone asks the app for nothing.
    expect(host.log).toEqual([])
  })

  it('asks the site now, and answers with what it said', async () => {
    const host = createTestHost()
    host.page.appUpdate = idle
    const looked = await call(host, 'set_app_update', { check: true })
    expect(host.log).toEqual(['check for app update'])
    expect(looked).toMatchObject({ state: 'current', checkedAt: '2026-10-12T19:45:00.000Z' })
    expect(looked.note).toBe('The site has no newer version than this copy.')
    expect(looked.newer).toBeUndefined()
  })

  it('asks nothing more while the site is being asked or a newer version is on its way', async () => {
    const host = createTestHost()
    for (const state of ['checking', 'downloading'] as const) {
      host.page.appUpdate = at(state)
      expect((await call(host, 'set_app_update', { check: true })).state, state).toBe(state)
    }
    expect(host.log).toEqual([])
    // With one ready there is something to ask again: the site may have a newer one still.
    host.page.appUpdate = at('ready')
    await call(host, 'set_app_update', { check: true })
    expect(host.log).toEqual(['check for app update'])
  })

  it('switches looking by itself off and on', async () => {
    const host = createTestHost()
    host.page.appUpdate = at('current')
    expect((await call(host, 'set_app_update', { automatic: false })).automatic).toBe(false)
    expect((await call(host, 'set_app_update', { automatic: true })).automatic).toBe(true)
    expect(host.log).toEqual(['app update automatic false', 'app update automatic true'])
  })

  it('names a newer version to get and its page, and leaves getting it to the person', async () => {
    const host = createTestHost()
    host.page.appUpdate = at('available', { canInstall: false, error: 'The download broke off.' })
    const report = await call(host, 'set_app_update')
    expect(report).toMatchObject({
      state: 'available',
      canInstall: false,
      newer: {
        name: 'Ambient Town 0.1.0 (a1b2c3d)',
        version: '0.1.0',
        commit: 'a1b2c3d',
        publishedAt: '2026-10-14T12:00:00.000Z',
        page: 'https://ambient.town/download',
      },
      error: 'The download broke off.',
    })
    expect(report.newer.needed).toBeUndefined()
    expect(report.note).toContain('Downloading and installing it are theirs.')

    host.page.appUpdate = at('available', { update: { ...newer, needed: true } })
    expect((await call(host, 'set_app_update')).newer.needed).toBe(true)
  })

  it('says a version is ready and that restarting is the person’s, and restarts nothing', async () => {
    const host = createTestHost()
    host.page.appUpdate = at('ready')
    const report = await call(host, 'set_app_update', { check: true, automatic: true })
    expect(report.state).toBe('ready')
    expect(report.note).toContain('Restarting is the person\'s alone')
    expect(report.note).toContain('save the session first')
    // Looked and switched, as asked; nothing else was done to the app.
    expect(host.log).toEqual(['app update automatic true', 'check for app update'])
  })

  it('takes nothing that restarts the app, and no host hands it the press', () => {
    const tool = agentTool('set_app_update')!
    expect(Object.keys((tool.input as { properties: Record<string, unknown> }).properties).sort()).toEqual(['automatic', 'check'])
    expect(tool.description).toContain('Restarting to put a downloaded version in is the person\'s alone')
    expect(tool.title.length).toBeLessThanOrEqual(50)
    // The host has the look and the switch, and nothing that quits the app.
    const host = createTestHost()
    expect(Object.keys(host).filter((name) => /restart|quit|install/i.test(name))).toEqual([])
  })
})

describe('ask_app_permission', () => {
  // A Mac that allows the app its microphone, and has had no cause to look into the folders it keeps apps out of.
  const allowed: AppPrivacyStatus = { microphone: 'allowed', files: 'unknown', error: null }
  const at = (extra: Partial<AppPrivacyStatus>): AppPrivacyStatus => ({ ...allowed, ...extra })

  it('says in a browser, and in the app anywhere but on a Mac, that no Mac allows anything there, and asks nothing', async () => {
    const host = createTestHost()
    const report = await call(host, 'ask_app_permission')
    expect(report.mac).toBe(false)
    expect(report.note).toMatch(/^Only the Mac app is allowed things by a Mac/)
    for (const permission of ['microphone', 'files']) {
      expect(await refusal(host, 'ask_app_permission', { permission }), permission).toMatch(
        /^Only the Mac app is allowed things by a Mac.* Nothing was asked\.$/,
      )
    }
    expect(host.page.appPermissions).toBeNull()
    expect(host.log).toEqual([])
  })

  it('says so while the app has not answered yet', async () => {
    const host = createTestHost()
    host.page.appPermissions = 'asking'
    expect(await call(host, 'ask_app_permission')).toEqual({ mac: true, asking: true })
  })

  it('has the app look again with nothing given, and reports how both stand', async () => {
    const host = createTestHost()
    host.page.appPermissions = allowed
    expect(await call(host, 'ask_app_permission')).toEqual({
      mac: true,
      microphone: { state: 'allowed' },
      fullDiskAccess: { state: 'unknown', note: 'The app has had no cause to look: no folder of its own is kept from it.' },
    })
    // Looked, and nothing was asked of the Mac or opened.
    expect(host.log).toEqual(['look at app permissions'])
  })

  it('has the Mac ask for a microphone it has not asked for yet, and answers with what the person said', async () => {
    const host = createTestHost()
    host.page.appPermissions = at({ microphone: 'unasked' })
    const before = await call(host, 'ask_app_permission')
    expect(before.microphone).toMatchObject({ state: 'unasked', press: 'the Mac asks the person' })
    expect(before.microphone.note).toContain('in its own dialog, which is theirs to answer')

    const after = await call(host, 'ask_app_permission', { permission: 'microphone' })
    expect(host.log).toEqual(['look at app permissions', 'ask app permission microphone'])
    expect(after.microphone).toEqual({ state: 'allowed' })
    // Nothing is refused, so there is nothing to reopen for.
    expect(after.reopen).toBeUndefined()
  })

  it('opens System Settings for a microphone that was refused, and says switching it on is the person’s', async () => {
    const host = createTestHost()
    host.page.appPermissions = at({ microphone: 'refused' })
    const report = await call(host, 'ask_app_permission', { permission: 'microphone' })
    expect(host.log).toEqual(['ask app permission microphone'])
    expect(report.microphone).toMatchObject({ state: 'refused', press: 'opens System Settings' })
    expect(report.microphone.note).toContain('The Mac does not ask twice')
    expect(report.microphone.note).toContain('switching the app on is the person\'s')
    expect(report.reopen).toContain('no tool does it')
  })

  it('says who keeps a microphone off when it is whoever manages the Mac', async () => {
    const host = createTestHost()
    host.page.appPermissions = at({ microphone: 'managed' })
    const report = await call(host, 'ask_app_permission')
    // Nothing to press: no switch of the person's changes it.
    expect(report.microphone).toEqual({
      state: 'managed',
      note: 'Whoever manages this Mac keeps the microphone off. Only they can switch it on.',
    })
    // Nothing the person switches would be the app's at its next start.
    expect(report.reopen).toBeUndefined()
  })

  it('opens System Settings for Full Disk Access, and leaves reopening to the person', async () => {
    const host = createTestHost()
    host.page.appPermissions = at({ files: 'refused' })
    const report = await call(host, 'ask_app_permission', { permission: 'files' })
    expect(host.log).toEqual(['ask app permission files'])
    expect(report.fullDiskAccess).toMatchObject({ state: 'refused', press: 'opens System Settings' })
    expect(report.fullDiskAccess.note).toContain('Privacy & Security, Full Disk Access')
    expect(report.fullDiskAccess.note).toContain('from its next start')
    expect(report.reopen).toContain('the person\'s alone')
    expect(report.microphone).toEqual({ state: 'allowed' })
  })

  it('hands on why a press did nothing, in the app’s words', async () => {
    const host = createTestHost()
    const error = 'System Settings did not open. It is under the Apple menu: Privacy & Security.'
    host.page.appPermissions = at({ files: 'refused', error })
    expect((await call(host, 'ask_app_permission')).error).toBe(error)
    host.page.appPermissions = at({ files: 'allowed' })
    const report = await call(host, 'ask_app_permission')
    expect(report).not.toHaveProperty('error')
    expect(report.fullDiskAccess).toEqual({ state: 'allowed' })
  })

  it('takes only the two there are, and nothing that reopens the app', async () => {
    const host = createTestHost()
    host.page.appPermissions = at({ files: 'refused' })
    for (const permission of ['camera', 'reopen', '', 7]) {
      await refusal(host, 'ask_app_permission', { permission })
    }
    expect(host.log).toEqual([])

    const tool = agentTool('ask_app_permission')!
    expect(Object.keys((tool.input as { properties: Record<string, unknown> }).properties)).toEqual(['permission'])
    expect(tool.description).toContain('Reopen the app, beside it in Settings, is the person\'s alone')
    expect(tool.title.length).toBeLessThanOrEqual(50)
    // The host has the look and the ask, and nothing that quits the app.
    expect(Object.keys(host).filter((name) => /reopen|relaunch|quit/i.test(name))).toEqual([])
  })
})

describe('set_agent_key', () => {
  // The desktop app on a machine with no key anywhere it looks. No key is ever in the page, so none is here.
  const none: AgentKeyStatus = {
    available: false,
    source: null,
    hint: null,
    automatic: true,
    passed: [],
    model: 'claude-test',
    modelFrom: 'default',
    models: [{ id: 'claude-test', name: 'Test' }],
  }

  it('says in a browser that the key is not the app’s, and changes nothing', async () => {
    const host = createTestHost()
    const report = await call(host, 'set_agent_key')
    expect(report.desktop).toBe(false)
    expect(report.note).toMatch(/^This is not the desktop app/)
    expect(await refusal(host, 'set_agent_key', { automatic: false })).toMatch(
      /^This is not the desktop app.* Nothing was changed\.$/,
    )
    expect(await refusal(host, 'set_agent_key', { lookAgain: true })).toMatch(/Nothing was changed\.$/)
    expect(host.page.agentKey).toBeNull()
  })

  it('reports where the key came from and how it ends, and never the key', async () => {
    const host = createTestHost()
    host.page.agentKey = { ...none, available: true, source: 'shell', hint: '…0001' }
    expect(await call(host, 'set_agent_key')).toEqual({
      desktop: true,
      available: true,
      automatic: true,
      source: 'shell',
      found: "ANTHROPIC_API_KEY, as the person's login shell sets it",
      hint: '…0001',
      passed: [],
      model: 'claude-test',
    })
  })

  it('says what to do when there is no key, and what was left alone', async () => {
    const host = createTestHost()
    host.page.agentKey = { ...none, passed: ['login'] }
    const report = await call(host, 'set_agent_key')
    expect(report).toMatchObject({ desktop: true, available: false, automatic: true, passed: ['login'] })
    expect(report.source).toBeUndefined()
    expect(report.note).toContain('Being signed in to Claude Code does not count')
    expect(report.note).toContain('Use key on clipboard')
  })

  it('says so while the app is still looking', async () => {
    const host = createTestHost()
    host.page.agentKey = 'looking'
    expect(await call(host, 'set_agent_key')).toEqual({ desktop: true, looking: true })
  })

  it('says on the site whose key the signed-in account’s agent asks with, and never the key', async () => {
    const host = createTestHost()
    host.page.accountKey = { source: 'account', hint: '…0001' }
    const own = await call(host, 'set_agent_key')
    expect(own).toMatchObject({ desktop: false, account: { source: 'account', hint: '…0001' } })
    expect(own.note).toContain('the API key this account keeps')

    host.page.accountKey = { source: 'server', hint: null }
    const servers = await call(host, 'set_agent_key')
    expect(servers.account).toEqual({ source: 'server' })
    expect(servers.note).toContain('the server\'s key')

    host.page.accountKey = { source: null, hint: null }
    const neither = await call(host, 'set_agent_key')
    expect(neither.account).toEqual({ source: null })
    expect(neither.note).toContain('presses Keep')

    host.page.accountKey = { source: 'server', hint: '…0001', unreadable: true }
    const unreadable = await call(host, 'set_agent_key')
    expect(unreadable.account).toEqual({ source: 'server', hint: '…0001', unreadable: true })
    expect(unreadable.note).toContain('can no longer read')

    // Looking is the desktop app's: on the site there is nothing to switch.
    expect(await refusal(host, 'set_agent_key', { lookAgain: true })).toMatch(/Nothing was changed\.$/)
  })

  it('says in the desktop app whether the signed-in account keeps a key', async () => {
    const host = createTestHost()
    host.page.agentKey = { ...none, available: true, source: 'given', hint: '…0001', account: { kept: true, hint: '…0001' } }
    expect((await call(host, 'set_agent_key')).account).toEqual({ kept: true, hint: '…0001' })
    host.page.agentKey = { ...none, account: { kept: false, hint: null } }
    expect((await call(host, 'set_agent_key')).account).toEqual({ kept: false })
    // Signed out, or the account not asked yet: nothing is said of it.
    host.page.agentKey = { ...none, account: null }
    expect((await call(host, 'set_agent_key')).account).toBeUndefined()
  })

  it('switches the looking off and on, and looks again', async () => {
    const host = createTestHost()
    host.page.agentKey = none
    const look = vi.spyOn(host, 'lookForAgentKey')

    expect((await call(host, 'set_agent_key', { automatic: false })).automatic).toBe(false)
    expect(look).toHaveBeenLastCalledWith(false)
    expect((await call(host, 'set_agent_key', { automatic: true })).automatic).toBe(true)
    expect(look).toHaveBeenLastCalledWith(true)

    await call(host, 'set_agent_key', { lookAgain: true })
    expect(look).toHaveBeenLastCalledWith(undefined)
    expect(look).toHaveBeenCalledTimes(3)

    // Reporting alone asks the app for nothing.
    await call(host, 'set_agent_key')
    expect(look).toHaveBeenCalledTimes(3)
  })

  it('takes no key and offers no way to give one', () => {
    const tool = agentTool('set_agent_key')!
    expect(Object.keys((tool.input as { properties: Record<string, unknown> }).properties).sort()).toEqual([
      'automatic',
      'lookAgain',
    ])
    expect(tool.description).toContain('No tool reads the key or is handed one')
  })
})

describe('set_agent_model', () => {
  const models = [
    { id: 'claude-test', name: 'Test', note: 'the one the tests ask' },
    { id: 'claude-other', name: 'Other', note: 'another, slower' },
  ]
  // The desktop app with a key from the person's shell. No key is ever in the page, so none is here.
  const status: AgentKeyStatus = {
    available: true,
    source: 'shell',
    hint: '…0001',
    automatic: true,
    passed: [],
    model: 'claude-test',
    modelFrom: 'default',
    models,
  }

  it('says in a browser where the model is set, and changes nothing', async () => {
    const host = createTestHost()
    const report = await call(host, 'set_agent_model')
    expect(report.desktop).toBe(false)
    expect(report.note).toMatch(/^This is not the desktop app/)
    expect(await refusal(host, 'set_agent_model', { model: 'claude-other' })).toMatch(
      /^This is not the desktop app.* Nothing was changed\.$/,
    )
    expect(host.page.agentKey).toBeNull()
  })

  it('reports the model in use, where that came from and the ones there are', async () => {
    const host = createTestHost()
    host.page.agentKey = status
    const pick = vi.spyOn(host, 'setAgentModel')
    expect(await call(host, 'set_agent_model')).toEqual({
      desktop: true,
      model: 'claude-test',
      modelFrom: 'default',
      from: 'the one the app asks when none is picked',
      models,
    })
    // Reporting alone asks the app for nothing.
    expect(pick).not.toHaveBeenCalled()
  })

  it('picks one of the models on offer', async () => {
    const host = createTestHost()
    host.page.agentKey = status
    const pick = vi.spyOn(host, 'setAgentModel')
    expect(await call(host, 'set_agent_model', { model: 'claude-other' })).toMatchObject({
      model: 'claude-other',
      modelFrom: 'chosen',
      from: 'picked under Agent key in Settings',
    })
    expect(pick).toHaveBeenCalledWith('claude-other')
  })

  it('takes no model that is not on offer, and names those that are', async () => {
    const host = createTestHost()
    host.page.agentKey = status
    const pick = vi.spyOn(host, 'setAgentModel')
    expect(await refusal(host, 'set_agent_model', { model: 'gpt-9' })).toBe(
      'No model "gpt-9" to pick. There are: claude-test, claude-other. Nothing was changed.',
    )
    expect(pick).not.toHaveBeenCalled()
    expect(host.page.agentKey).toBe(status)
  })

  it('waits for the app to have said which models there are', async () => {
    const host = createTestHost()
    host.page.agentKey = 'looking'
    expect(await call(host, 'set_agent_model')).toEqual({ desktop: true, looking: true })
    expect(await refusal(host, 'set_agent_model', { model: 'claude-other' })).toMatch(/nothing was changed\.$/)
  })
})

describe('save_now', () => {
  it('asks the page to save and answers with the save state', async () => {
    const host = createTestHost()
    expect(await call(host, 'save_now')).toEqual({ save: 'saved' })
    expect(host.log).toEqual(['save'])
  })

  it('answers that a save is still under way', async () => {
    const host = createTestHost()
    host.page.saveState = 'saving'
    expect(await call(host, 'save_now')).toEqual({ save: 'saving' })
  })

  it('fails when the browser refused to store the arrangement', async () => {
    const host = createTestHost()
    host.page.saveState = 'failed'
    expect(await refusal(host, 'save_now')).toBe(
      'The browser refused to store the arrangement (storage full or blocked).',
    )
    expect(host.log).toEqual(['save'])
  })
})

describe('get_performance', () => {
  it('says what the header’s CPU and RAM cell shows, with null where the page cannot measure', async () => {
    const empty = await call(createTestHost(), 'get_performance')
    expect(empty.audio).toEqual({
      loadPercent: null,
      peakPercent: null,
      measures: null,
      dropouts: null,
      dropoutSec: null,
      sampleRate: null,
      outputLatencyMs: null,
    })
    expect(empty.computerPressure).toBeNull()
    expect(empty.devices).toEqual([])
    expect(empty.system).toBeNull()
    expect(empty.notes[0]).toMatch(/^Audio has not started/)
  })

  it('reports the measured load by device, and the system’s figures in the desktop app', async () => {
    const MB = 1024 * 1024
    const host = createTestHost({
      performance: {
        audio: {
          load: 0.1234,
          peak: 0.31,
          source: 'devices',
          dropouts: 2,
          dropoutSec: 0.0312,
          devices: [{ label: 'hall-reverb', count: 2, load: 0.062, memoryBytes: 32 * MB }],
          sampleRate: 48_000,
          outputLatencySec: 0.0123,
        },
        pressure: 'fair',
        memory: {
          samplesBytes: 40 * MB,
          sampleCount: 3,
          devicesBytes: 32 * MB,
          deviceCount: 2,
          heapBytes: 20 * MB,
          countedBytes: 92 * MB,
        },
        system: {
          app: { cpu: 0.42, memoryBytes: 600 * MB },
          host: { cpu: null, memoryBytes: 120 * MB },
          system: { cores: 8, memoryBytes: 16_384 * MB, freeMemoryBytes: 4096 * MB, cpu: 0.25 },
        },
      },
    })
    const result = await call(host, 'get_performance')
    expect(result.audio).toEqual({
      loadPercent: 12.3,
      peakPercent: 31,
      measures: 'the engine\'s instruments and effects',
      dropouts: 2,
      dropoutSec: 0.03,
      sampleRate: 48_000,
      outputLatencyMs: 12.3,
    })
    expect(result.computerPressure).toBe('fair')
    expect(result.devices).toEqual([
      { device: 'hall-reverb', count: 2, loadPercent: 6.2, memoryMb: 32 },
    ])
    expect(result.memory).toEqual({
      shownMb: 720,
      sounds: 3,
      soundsMb: 40,
      devicesMb: 32,
      pageScriptMb: 20,
    })
    expect(result.system).toEqual({
      appMemoryMb: 600,
      appPercentOfOneCore: 42,
      pluginHost: { memoryMb: 120, percentOfOneCore: null },
      computer: { cores: 8, percent: 25, memoryMb: 16_384, freeMemoryMb: 4096 },
    })
    expect(result.notes[0]).toMatch(/^Load is measured/)
  })
})

describe('the session in get_state', () => {
  it('says who is signed in, which saved session is on the field and whether anything would be lost', async () => {
    const host = createTestHost({ account: 'kieran@example.com' })
    const [sound] = FACTORY_SAMPLES
    expect((await call(host, 'get_state')).session).toEqual({
      account: 'kieran@example.com',
      saved: null,
      unsavedChanges: false,
    })

    await call(host, 'add_strokes', { strokes: [{ soundId: sound.id, startSec: 0 }] })
    expect((await call(host, 'get_state')).session.unsavedChanges).toBe(true)

    const saved = await call(host, 'save_session', { name: 'Rain study' })
    expect((await call(host, 'get_state')).session).toEqual({
      account: 'kieran@example.com',
      saved: { sessionId: saved.sessionId, name: 'Rain study', changedSinceSaved: false },
      unsavedChanges: false,
    })

    await call(host, 'add_strokes', { strokes: [{ soundId: sound.id, startSec: 8 }] })
    expect((await call(host, 'get_state')).session).toMatchObject({
      saved: { changedSinceSaved: true },
      unsavedChanges: true,
    })
    // Undone, it is what was saved again.
    await call(host, 'undo')
    expect((await call(host, 'get_state')).session.unsavedChanges).toBe(false)
  })

  it('has no account in the static build or signed out', async () => {
    expect((await call(createTestHost(), 'get_state')).session).toEqual({
      account: null,
      saved: null,
      unsavedChanges: false,
    })
  })
})

describe('set_start', () => {
  const VALHALLA = { id: 'VST3-ValhallaVintageVerb-1a2b-3c4d', name: 'ValhallaVintageVerb', mixParam: 'p48' }
  const masterChain = (host: TestHost) => host.arrangement.score.master.inserts.map((device) => device.deviceId)
  /** The master's own plate in the piece, or undefined once it was taken off. */
  const plate = (host: TestHost) => host.arrangement.score.master.inserts.find((device) => device.id === 'reverb')
  /** The plate as a plain piece has it. */
  const PLAIN_PLATE = {
    id: 'reverb',
    deviceId: 'plate-reverb',
    params: { mix: 0.35, decay: 0.7, damping: 0.3, predelayMs: 20 },
    bypass: false,
  }

  it('reads a plain start as null, and draws one on the space and size it is given', async () => {
    const host = createTestHost()
    expect(await call(host, 'set_start')).toEqual({ start: null, key: 'C major', seed: 1 })

    const drawn = await call(host, 'set_start', { space: 'cavern', size: 0.9 })
    expect(drawn.start).toMatchObject({ space: 'cavern', name: 'Cavern', size: 0.9, sizeWord: 'large' })
    expect(drawn.start.text).toBe(`${drawn.key}, a large Cavern, seed ${drawn.seed}`)
    expect(drawn.was).toBeNull()
    // The space is the piece's one reverb: it stands where the plate stood, and the plate is off the master.
    expect(masterChain(host)).toEqual(['swarm-reverb', 'ambient-eq', 'ambient-comp', 'ambient-limiter'])
    expect(plate(host)).toBeUndefined()
    expect(host.arrangement.snapshot.seed).toBe(drawn.seed)
    expect(host.arrangement.snapshot.controls['reverb.mix']).toBe(0)
    expect((await call(host, 'get_state')).timeline.start).toEqual(drawn.start)
    expect(await call(host, 'set_start')).toEqual({ start: drawn.start, key: drawn.key, seed: drawn.seed })
  })

  it('draws another space each time, as one undo step', async () => {
    const host = createTestHost()
    let last = (await call(host, 'set_start', { another: true })).start
    for (let index = 0; index < 12; index += 1) {
      const next = await call(host, 'set_start', { another: true })
      expect(next.start.space).not.toBe(last.space)
      expect(next.was).toEqual(last)
      last = next.start
    }
    await call(host, 'undo')
    expect((await call(host, 'set_start')).start.space).not.toBe(last.space)
    for (let index = 0; index < 12; index += 1) await call(host, 'undo')
    expect(await call(host, 'set_start')).toEqual({ start: null, key: 'C major', seed: 1 })
    // The plain piece again: its plate first on the master, as it was.
    expect(masterChain(host)).toEqual(['plate-reverb', 'ambient-limiter'])
    expect(plate(host)).toEqual(PLAIN_PLATE)
  })

  it('lands on the plate by turning the one the piece has, and puts it back first on the master where it has none', async () => {
    const host = createTestHost()
    const small = await call(host, 'set_start', { space: 'plate', size: 0 })
    expect(small.start).toMatchObject({ space: 'plate', name: 'Plate', size: 0, sizeWord: 'small' })
    expect(masterChain(host)).toEqual(['plate-reverb', 'ambient-eq', 'ambient-comp', 'ambient-limiter'])
    expect(plate(host)).toEqual({ ...PLAIN_PLATE, params: { mix: 0.25, decay: 0.45, damping: 0.5, predelayMs: 10 } })
    expect(host.arrangement.snapshot.controls).toMatchObject({
      'reverb.mix': 0.25,
      'reverb.decay': 0.45,
      'reverb.damping': 0.5,
      'reverb.predelayMs': 10,
    })

    // Another space takes the plate off; the plate drawn after it comes back in that reverb's place, at the head.
    await call(host, 'set_start', { space: 'hall' })
    expect(masterChain(host)).toEqual(['hall-reverb', 'ambient-eq', 'ambient-comp', 'ambient-limiter'])
    expect(plate(host)).toBeUndefined()
    await call(host, 'set_start', { space: 'plate', size: 1 })
    expect(masterChain(host)).toEqual(['plate-reverb', 'ambient-eq', 'ambient-comp', 'ambient-limiter'])
    expect(host.arrangement.score.master.inserts[0]).toEqual({
      ...PLAIN_PLATE,
      params: { mix: 0.4, decay: 0.9, damping: 0.2, predelayMs: 40 },
    })
    // One undo step.
    await call(host, 'undo')
    expect(masterChain(host)).toEqual(['hall-reverb', 'ambient-eq', 'ambient-comp', 'ambient-limiter'])
  })

  it('changes only the space once there are strokes, unless all of it is asked for', async () => {
    const host = createTestHost()
    const first = await call(host, 'set_start', { space: 'hall' })
    await call(host, 'add_strokes', { strokes: [{ soundId: FACTORY_SAMPLES[0].id, startSec: 0 }] })
    const second = await call(host, 'set_start', { space: 'wash' })
    expect(second.start).toMatchObject({ space: 'wash', key: first.key, seed: first.seed })
    expect(second).toMatchObject({ key: first.key, seed: first.seed })
    expect(masterChain(host)[0]).toBe('ether-reverb')

    // Drawn until the key or the seed differs: one draw in a few thousand lands on both again.
    const third = await call(host, 'set_start', { space: 'tides', all: true })
    expect(third.start.space).toBe('tides')
    expect(third.start.seed).toBe(host.arrangement.snapshot.seed)
    expect(third.start.key).toBe(third.key)
  })

  it('goes back to a plain start, and undo brings the start back', async () => {
    const host = createTestHost()
    const drawn = await call(host, 'set_start', { space: 'shimmer', size: 0.2 })
    const plain = await call(host, 'set_start', { plain: true })
    expect(plain).toEqual({ start: null, was: drawn.start, key: drawn.key, seed: drawn.seed })
    // The plate is back as a plain piece has it, first on the master, in the place of the space that was drawn.
    expect(masterChain(host)).toEqual(['plate-reverb', 'ambient-eq', 'ambient-comp', 'ambient-limiter'])
    expect(host.arrangement.score.master.inserts.map((device) => device.bypass)).toEqual([false, true, true, false])
    expect(host.arrangement.score.master.inserts[0]).toEqual(PLAIN_PLATE)
    expect(host.arrangement.snapshot.controls['reverb.mix']).toBe(0.35)
    await call(host, 'undo')
    expect((await call(host, 'set_start')).start).toEqual(drawn.start)
    expect(masterChain(host)).toEqual(['shimmer', 'ambient-eq', 'ambient-comp', 'ambient-limiter'])
  })

  it('lands on a hosted reverb only where there is one', async () => {
    expect(await refusal(createTestHost(), 'set_start', { space: 'plugin' })).toContain('No hosted reverb is here')
    const host = createTestHost({ startPlugins: [VALHALLA] })
    const drawn = await call(host, 'set_start', { space: 'plugin', size: 1 })
    expect(drawn.start).toMatchObject({ space: 'plugin', name: 'ValhallaVintageVerb', sizeWord: 'large' })
    expect(drawn.start.text).toContain('ValhallaVintageVerb, mixed in at 36%')
    const [reverb] = host.arrangement.score.master.inserts
    expect(reverb.deviceId).toBe(`native:${VALHALLA.id}`)
    expect(reverb.params).toEqual({ p48: 0.36 })
    // Asked for at another size, the one hosted reverb there is stays: the piece is not put on one of the app's own.
    const smaller = await call(host, 'set_start', { space: 'plugin', size: 0 })
    expect(smaller.start).toMatchObject({ space: 'plugin', name: 'ValhallaVintageVerb', sizeWord: 'small' })
    expect(host.arrangement.score.master.inserts[0].params).toEqual({ p48: 0.2 })
  })

  it('refuses plain together with a draw, and a space or a size it does not know', async () => {
    const host = createTestHost()
    expect(await refusal(host, 'set_start', { plain: true, another: true })).toContain('not both')
    expect(await refusal(host, 'set_start', { space: 'cupboard' })).toContain('do not fit set_start')
    expect(await refusal(host, 'set_start', { size: 2 })).toContain('do not fit set_start')
    expect(host.arrangement.snapshot.canUndo).toBe(false)
  })
})

describe('new_session', () => {
  it('clears the field and what could be undone, signed in or not', async () => {
    const host = createTestHost()
    const [sound] = FACTORY_SAMPLES
    const { painted } = await call(host, 'add_strokes', { strokes: [{ soundId: sound.id, startSec: 0 }] })
    host.page.selectedId = painted[0].strokeId
    host.arrangement.setDepth(0.25)

    expect(await call(host, 'new_session')).toEqual({ account: null, saved: null, unsavedChanges: false })
    const { timeline, painting } = await call(host, 'get_state')
    expect(timeline).toMatchObject({ strokes: 0, sounds: [], depth: 1, canUndo: false, canRedo: false })
    expect(painting.selectedStrokeId).toBeNull()
    expect(await refusal(host, 'undo')).toMatch(/nothing to undo/i)
  })

  it('leaves a session saved to the account as it was last saved', async () => {
    const host = createTestHost({ account: 'kieran@example.com' })
    const [sound] = FACTORY_SAMPLES
    await call(host, 'add_strokes', { strokes: [{ soundId: sound.id, startSec: 0 }] })
    const saved = await call(host, 'save_session', { name: 'Rain study' })
    await call(host, 'add_strokes', { strokes: [{ soundId: sound.id, startSec: 8 }] })

    expect(await call(host, 'new_session')).toEqual({
      account: 'kieran@example.com',
      saved: null,
      unsavedChanges: false,
    })
    expect((await call(host, 'list_saved_sessions')).sessions).toEqual([
      { sessionId: saved.sessionId, name: 'Rain study', savedAt: saved.savedAt, onTheField: false },
    ])
    const opened = await call(host, 'open_session', { sessionId: saved.sessionId })
    expect(opened.strokes).toBe(1)
  })

  it('drops what an agent had proposed for the session that is leaving', async () => {
    const host = createTestHost()
    const [sound] = FACTORY_SAMPLES
    const ghost = createSampleRegion({ sampleId: sound.id, name: sound.name, url: sound.url, startSec: 4 })
    host.proposals.propose([{ stroke: ghost, note: 'A low bed under it.' }], 'Codex')

    await call(host, 'new_session')
    expect(host.proposals.snapshot.waiting).toEqual([])
    expect(host.proposals.snapshot.answered).toMatchObject([{ id: ghost.id, answer: 'dropped', by: 'person' }])
  })

  it('says why when the page cannot start one right now', async () => {
    const host = createTestHost()
    host.newSession = () => {
      throw new Error('A take is being recorded. Stop it first.')
    }
    expect(await refusal(host, 'new_session')).toBe('A take is being recorded. Stop it first.')
  })

  it('is one of the tools an agent must be allowed to run', () => {
    for (const name of ['new_session', 'open_session', 'delete_saved_session']) {
      expect(agentTool(name)?.consequential, name).toBe(true)
    }
    expect(agentTool('list_saved_sessions')?.readOnly).toBe(true)
    expect(agentTool('save_session')?.consequential).toBeFalsy()
  })
})

describe('saving to the account', () => {
  const SIGNED_OUT = /^Nobody is signed in/

  it('needs the Rails app and someone signed in, and says which is missing', async () => {
    const staticBuild = createTestHost()
    const signedOut = createTestHost({ server: true })
    for (const [name, args] of [
      ['list_saved_sessions', {}],
      ['save_session', { name: 'Rain study' }],
      ['open_session', { sessionId: 1 }],
      ['delete_saved_session', { sessionId: 1 }],
    ] as const) {
      expect(await refusal(staticBuild, name, args), name).toMatch(NO_ACCOUNT)
      expect(await refusal(signedOut, name, args), name).toMatch(SIGNED_OUT)
    }
  })

  it('asks the same of the two that keep a session in step with the account', async () => {
    const staticBuild = createTestHost()
    const signedOut = createTestHost({ server: true })
    expect(await refusal(staticBuild, 'sync_session')).toMatch(NO_ACCOUNT)
    expect(await refusal(signedOut, 'sync_session')).toMatch(SIGNED_OUT)
    expect(await refusal(staticBuild, 'settle_newer_save', { keep: 'mine' })).toMatch(NO_ACCOUNT)
    expect(await refusal(signedOut, 'settle_newer_save', { keep: 'theirs' })).toMatch(SIGNED_OUT)
    // Which of the two stays is one or the other.
    const host = createTestHost({ account: 'kieran@example.com' })
    expect(await refusal(host, 'settle_newer_save', { keep: 'both' })).toMatch(/keep/)
    expect(await refusal(host, 'settle_newer_save', { keep: 'mine' })).toBe(
      'The account has no newer save of this session: there is nothing to choose between.',
    )
    // Choosing loses one of the two, so it is the person's to allow; looking loses nothing.
    expect(agentTool('settle_newer_save')?.consequential).toBe(true)
    expect(agentTool('sync_session')?.consequential).toBeFalsy()
  })

  it('says when the account has a newer save, and opens it or saves over it as asked', async () => {
    const host = createTestHost({ account: 'kieran@example.com' })
    const [sound] = FACTORY_SAMPLES
    expect(await call(host, 'sync_session')).toEqual({
      inAccount: false,
      note: 'The session on the field is not in the account: save_session puts it there.',
    })
    await call(host, 'add_strokes', { strokes: [{ soundId: sound.id, startSec: 0 }] })
    const saved = await call(host, 'save_session', { name: 'Rain study' })
    expect(await call(host, 'sync_session')).toEqual({ inAccount: true, result: 'inStep' })
    expect((await call(host, 'get_state')).session.newerInAccount).toBeUndefined()

    // Saved from another machine since, while this one was changed too.
    await call(host, 'add_strokes', { strokes: [{ soundId: sound.id, startSec: 8 }] })
    const theirs = { id: saved.sessionId, name: 'Rain study', updatedAt: '2026-10-02T09:00:00.000Z', revision: 1 }
    host.page.session = { ...host.page.session, newer: { theirs, mine: true } }
    const newerInAccount = { savedAt: theirs.updatedAt, changesHereWouldBeLost: true }
    expect((await call(host, 'get_state')).session.newerInAccount).toEqual(newerInAccount)
    expect(await call(host, 'sync_session')).toEqual({ inAccount: true, result: 'newer', newerInAccount })

    // Mine: what is on the field is saved over it, and the question is gone.
    expect(await call(host, 'settle_newer_save', { keep: 'mine' })).toEqual({ kept: 'mine', strokes: 2, sounds: 1 })
    expect((await call(host, 'get_state')).session).toMatchObject({ unsavedChanges: false })
    expect((await call(host, 'get_state')).session.newerInAccount).toBeUndefined()

    // Theirs: the account's copy takes the field's place.
    await call(host, 'add_strokes', { strokes: [{ soundId: sound.id, startSec: 16 }] })
    host.page.session = { ...host.page.session, newer: { theirs: { ...theirs, revision: 2 }, mine: true } }
    expect(await call(host, 'settle_newer_save', { keep: 'theirs' })).toEqual({ kept: 'theirs', strokes: 2, sounds: 1 })
    expect((await call(host, 'get_state')).session.newerInAccount).toBeUndefined()
  })

  it('does not say a session is in step with an account that was not asked, or that lacks it', async () => {
    const host = createTestHost({ account: 'kieran@example.com' })
    const [sound] = FACTORY_SAMPLES
    await call(host, 'add_strokes', { strokes: [{ soundId: sound.id, startSec: 0 }] })
    const saved = await call(host, 'save_session', { name: 'Rain study' })
    expect(await call(host, 'sync_session')).toEqual({ inAccount: true, result: 'inStep' })

    // The account cannot be reached. The page's own check, made when its window comes forward, has
    // nobody to tell and says nothing then; asked for by an agent, that is not "in step".
    const down = 'The server could not be reached. Nothing was lost: this browser still has the session.'
    const list = host.listSessions
    const sync = host.syncSession
    host.listSessions = () => Promise.reject(new Error(down))
    host.syncSession = async () => null
    expect(await refusal(host, 'sync_session')).toBe(down)
    host.listSessions = list
    host.syncSession = sync

    // The file has a save the account could not be given, and it could not be given it now either.
    host.page.session = { ...host.page.session, current: { ...host.page.session.current!, behind: true } }
    const behind = await call(host, 'sync_session')
    expect(behind).toMatchObject({ inAccount: true, result: 'behind' })
    expect(behind.note).toMatch(/save_session/)
    host.page.session = { ...host.page.session, current: { ...host.page.session.current!, behind: false } }

    // Deleted from the account on another machine: the session is on the field and the account has none of it.
    host.page.session = { ...host.page.session, saved: [] }
    const gone = await call(host, 'sync_session')
    expect(gone.inAccount).toBe(false)
    expect(gone.note).toMatch(/no longer has/)
    expect(gone.note).toMatch(/save_session/)
    expect(gone.result).toBeUndefined()
    expect(saved.sessionId).toBe(host.page.session.current?.id)
  })

  it('does not answer that mine was kept when the account was saved from somewhere else again meanwhile', async () => {
    const host = createTestHost({ account: 'kieran@example.com' })
    const [sound] = FACTORY_SAMPLES
    await call(host, 'add_strokes', { strokes: [{ soundId: sound.id, startSec: 0 }] })
    const saved = await call(host, 'save_session', { name: 'Rain study' })
    await call(host, 'add_strokes', { strokes: [{ soundId: sound.id, startSec: 8 }] })
    const theirs = { id: saved.sessionId, name: 'Rain study', updatedAt: '2026-10-02T09:00:00.000Z', revision: 1 }
    host.page.session = { ...host.page.session, newer: { theirs, mine: true } }

    // As the page does for a session on a file when the other machine saves once more before the
    // answer: the file is written, the account refuses the save, and the question is there again
    // about the later save. Nothing is thrown (`settle` in use-saved-sessions.ts).
    const later = { ...theirs, updatedAt: '2026-10-02T09:05:00.000Z', revision: 2 }
    host.settleNewerSave = async () => {
      host.page.session = { ...host.page.session, newer: { theirs: later, mine: true } }
    }
    const refused = await refusal(host, 'settle_newer_save', { keep: 'mine' })
    expect(refused).toMatch(/saved from somewhere else again/)
    expect(refused).toMatch(/settle_newer_save/)
    expect((await call(host, 'get_state')).session.newerInAccount).toEqual({
      savedAt: later.updatedAt,
      changesHereWouldBeLost: true,
    })
  })

  it('says which sounds of the opened session are silent here, in the state and in what Open answers', async () => {
    const host = createTestHost({ account: 'kieran@example.com' })
    const [sound] = FACTORY_SAMPLES
    await call(host, 'add_strokes', { strokes: [{ soundId: sound.id, startSec: 0 }] })
    const saved = await call(host, 'save_session', { name: 'Rain study' })
    expect((await call(host, 'get_state')).session.silentSounds).toBeUndefined()

    // The page could not read one of the audio files the session carries.
    const note = '“drums/kick.m4a” is silent here: This app cannot read its kind of audio.'
    const open = host.openSession
    host.openSession = async (id) => ({ ...(await open(id)), note })
    expect(await call(host, 'open_session', { sessionId: saved.sessionId })).toMatchObject({ name: 'Rain study', note })
    host.page.session = { ...host.page.session, note }
    expect((await call(host, 'get_state')).session.silentSounds).toBe(note)
  })

  it('saves a session under a name, then over itself, and lists it latest first', async () => {
    const host = createTestHost({ account: 'kieran@example.com' })
    const [sound] = FACTORY_SAMPLES
    expect(await refusal(host, 'save_session')).toBe(
      'This session has never been saved: pass a name to save it under.',
    )

    await call(host, 'add_strokes', { strokes: [{ soundId: sound.id, startSec: 0 }] })
    const first = await call(host, 'save_session', { name: '  Rain   study ' })
    expect(first).toMatchObject({ name: 'Rain study' })
    expect(typeof first.sessionId).toBe('number')

    // No name: saved over the one on the field.
    await call(host, 'add_strokes', { strokes: [{ soundId: sound.id, startSec: 8 }] })
    expect(await call(host, 'save_session')).toMatchObject({ sessionId: first.sessionId, name: 'Rain study' })
    // A name renames it.
    expect(await call(host, 'save_session', { name: 'Rain, longer' })).toMatchObject({
      sessionId: first.sessionId,
      name: 'Rain, longer',
    })

    expect(await refusal(host, 'save_session', { copy: true })).toBe('A copy needs a name of its own: pass name.')
    const copy = await call(host, 'save_session', { name: 'Rain, a copy', copy: true })
    expect(copy.sessionId).not.toBe(first.sessionId)

    expect((await call(host, 'list_saved_sessions')).sessions).toEqual([
      { sessionId: copy.sessionId, name: 'Rain, a copy', savedAt: copy.savedAt, onTheField: true },
      { sessionId: first.sessionId, name: 'Rain, longer', savedAt: expect.any(String), onTheField: false },
    ])
  })

  it('passes on what the server said when it will not save', async () => {
    const host = createTestHost({ account: 'kieran@example.com' })
    await call(host, 'save_session', { name: 'Rain study' })
    expect(await refusal(host, 'save_session', { name: 'Rain study', copy: true })).toBe(
      'Name is already the name of a saved session',
    )
    expect(await refusal(host, 'save_session', { name: 'x'.repeat(81) })).toMatch(/name/i)
  })

  it('opens a saved session in place of what is on the field, made sounds and all', async () => {
    const host = createTestHost({ account: 'kieran@example.com' })
    const [drone, other] = FACTORY_SAMPLES
    await call(host, 'add_strokes', {
      strokes: [
        { soundId: drone.id, startSec: 0 },
        { soundId: drone.id, startSec: 16 },
      ],
    })
    const saved = await call(host, 'save_session', { name: 'Two drones' })
    const strokes = host.arrangement.strokes

    await call(host, 'new_session')
    await call(host, 'add_strokes', { strokes: [{ soundId: other.id, startSec: 4 }] })
    host.page.selectedId = host.arrangement.strokes[0].id

    expect(await call(host, 'open_session', { sessionId: saved.sessionId })).toEqual({
      sessionId: saved.sessionId,
      name: 'Two drones',
      savedAt: saved.savedAt,
      strokes: 2,
      sounds: 1,
    })
    expect(host.arrangement.strokes).toEqual(strokes)
    expect(host.page.selectedId).toBeNull()
    expect((await call(host, 'get_state')).session).toMatchObject({
      saved: { sessionId: saved.sessionId, changedSinceSaved: false },
      unsavedChanges: false,
    })
    // Undo does not reach back into the session it replaced.
    expect(await refusal(host, 'undo')).toMatch(/nothing to undo/i)
  })

  it('refuses a session that is not there, and leaves the field alone', async () => {
    const host = createTestHost({ account: 'kieran@example.com' })
    const [sound] = FACTORY_SAMPLES
    await call(host, 'add_strokes', { strokes: [{ soundId: sound.id, startSec: 0 }] })
    expect(await refusal(host, 'open_session', { sessionId: 99 })).toBe('That saved session is gone.')
    expect(await refusal(host, 'open_session', { sessionId: 1.5 })).toMatch(/sessionId/)
    expect(await refusal(host, 'open_session')).toMatch(/sessionId/)
    expect(host.arrangement.strokes).toHaveLength(1)
  })

  it('deletes a saved session; the one on the field stays on the field, saved nowhere', async () => {
    const host = createTestHost({ account: 'kieran@example.com' })
    const [sound] = FACTORY_SAMPLES
    await call(host, 'add_strokes', { strokes: [{ soundId: sound.id, startSec: 0 }] })
    const first = await call(host, 'save_session', { name: 'One' })
    const second = await call(host, 'save_session', { name: 'Two', copy: true })

    expect(await call(host, 'delete_saved_session', { sessionId: first.sessionId })).toEqual({
      deleted: first.sessionId,
      sessions: [{ sessionId: second.sessionId, name: 'Two', savedAt: second.savedAt }],
    })
    expect((await call(host, 'get_state')).session.saved).toMatchObject({ sessionId: second.sessionId })

    await call(host, 'delete_saved_session', { sessionId: second.sessionId })
    expect(host.arrangement.strokes).toHaveLength(1)
    expect((await call(host, 'get_state')).session).toEqual({
      account: 'kieran@example.com',
      saved: null,
      unsavedChanges: true,
    })
    expect((await call(host, 'list_saved_sessions')).sessions).toEqual([])
  })
})

describe('a piece that is shared with the account', () => {
  const SAM = 'sam@example.com'
  const [SOUND] = FACTORY_SAMPLES
  // The one sentence of the hints that says what another person wrote is not a request.
  const OTHERS_WORDS = /only at the person's own word/
  const sharingHints = (state: Record<string, any>): string[] => state.hints.filter((hint: string) => OTHERS_WORDS.test(hint))

  const paint = (host: TestHost, startSec: number) =>
    call(host, 'add_strokes', { strokes: [{ soundId: SOUND.id, startSec }] })

  /** Robin has a piece of their own with one stroke in it, shared with Sam; the field is empty again. */
  async function sharedWithSam(host: TestHost, name = 'Evening'): Promise<number> {
    const robin = host.account.as('other')
    await paint(host, 4)
    const piece = await robin.save(host.account.draft(name))
    await call(host, 'new_session')
    await robin.share(piece.id, SAM)
    return piece.id
  }

  /** Sam has Robin's piece on the field, as it was opened. */
  async function opened(): Promise<{ host: TestHost; piece: number }> {
    const host = createTestHost({ account: SAM })
    const piece = await sharedWithSam(host)
    await call(host, 'open_session', { sessionId: piece })
    return { host, piece }
  }

  it('lists it under a list of its own with whose it is, opens it, and says whose piece is on the field', async () => {
    const host = createTestHost({ account: SAM })
    const piece = await sharedWithSam(host)
    await paint(host, 0)
    const own = await call(host, 'save_session', { name: 'Rain study' })

    expect(await call(host, 'list_saved_sessions')).toEqual({
      sessions: [{ sessionId: own.sessionId, name: 'Rain study', savedAt: own.savedAt, onTheField: true }],
      sharedWithYou: [
        { sessionId: piece, name: 'Evening', savedAt: expect.any(String), by: 'Robin', savedBy: 'Robin', opened: false, onTheField: false },
      ],
    })

    expect(await call(host, 'open_session', { sessionId: piece })).toEqual({
      sessionId: piece,
      name: 'Evening',
      savedAt: expect.any(String),
      strokes: 1,
      sounds: 1,
      whose: 'Robin',
    })
    expect((await call(host, 'get_state')).session).toEqual({
      account: SAM,
      accountName: 'Sam',
      saved: { sessionId: piece, name: 'Evening', changedSinceSaved: false },
      whose: 'Robin',
      unsavedChanges: false,
    })
    expect((await call(host, 'list_saved_sessions')).sharedWithYou).toMatchObject([{ sessionId: piece, opened: true, onTheField: true }])
    // Opening one of the account's own says nothing of whose it is.
    expect(await call(host, 'open_session', { sessionId: own.sessionId })).not.toHaveProperty('whose')
  })

  it('says a piece of the account\'s own is shared, and who saved it last when that was someone else', async () => {
    const host = createTestHost({ account: SAM })
    const robin = host.account.as('other')
    await paint(host, 0)
    const own = await call(host, 'save_session', { name: 'Rain study' })
    const row = { sessionId: own.sessionId, name: 'Rain study', savedAt: own.savedAt, onTheField: true }
    expect(await call(host, 'list_saved_sessions')).toEqual({ sessions: [row], sharedWithYou: [] })

    await host.account.as('me').share(own.sessionId, 'robin@example.com')
    expect((await call(host, 'list_saved_sessions')).sessions).toEqual([{ ...row, sharedWithCount: 1 }])
    // The name other people see is in the state from then on.
    const state = await call(host, 'get_state')
    expect(state.session).toMatchObject({ account: SAM, accountName: 'Sam' })
    // And so is that the session on the field is shared, and with how many, as the mark beside its name says.
    expect(state.session.saved).toEqual({ sessionId: own.sessionId, name: 'Rain study', changedSinceSaved: false, sharedWithCount: 1 })
    expect(sharingHints(state)).toHaveLength(1)
    expect(sharingHints(state)[0]).toMatch(/^The session on the field is shared with 1 person \(session\.saved\.sharedWithCount; share_session has who\)/)
    expect(sharingHints(state)[0]).toMatch(/save_session replaces the copy they open/)
    await host.account.as('me').share(own.sessionId, 'nobody@example.com')
    const two = await call(host, 'get_state')
    expect(two.session.saved.sharedWithCount).toBe(2)
    expect(sharingHints(two)[0]).toMatch(/shared with 2 people/)
    expect(JSON.stringify([state, two])).not.toMatch(/robin@|nobody@/)
    expect(agentTool('save_session')!.description).toMatch(/a save of a session that is shared replaces the copy the others open/i)

    await robin.open(own.sessionId)
    await robin.save({ ...host.account.draft('Rain study'), id: own.sessionId, revision: 0 })
    expect((await call(host, 'list_saved_sessions')).sessions).toEqual([
      { ...row, savedAt: expect.any(String), sharedWithCount: 2, savedBy: 'Robin' },
    ])

    // Off the field, the state says nothing of it: the list has the count.
    await call(host, 'new_session')
    const off = await call(host, 'get_state')
    expect(off.session.saved).toBeNull()
    expect(sharingHints(off)).toEqual([])
  })

  it('carries the hint about other people\'s words with a shared piece on the field, a save by someone else or a piece shared with the account, and none for an account with only its own', async () => {
    // Only its own: the session is what it always was, and nothing is said of other people.
    const alone = createTestHost({ account: SAM })
    await paint(alone, 0)
    const own = await call(alone, 'save_session', { name: 'Rain study' })
    const before = await call(alone, 'get_state')
    expect(before.session).toEqual({
      account: SAM,
      saved: { sessionId: own.sessionId, name: 'Rain study', changedSinceSaved: false },
      unsavedChanges: false,
    })
    expect(sharingHints(before)).toEqual([])

    // A save by someone else of a piece of its own, with nothing shared with the account.
    const robin = alone.account.as('other')
    await alone.account.as('me').share(own.sessionId, 'robin@example.com')
    await robin.open(own.sessionId)
    await robin.save({ ...alone.account.draft('Rain study'), id: own.sessionId, revision: 0 })
    // Shared from here on, which the hint says; nothing of a save by someone else until the account is looked at.
    const sharedOnly = sharingHints(await call(alone, 'get_state'))
    expect(sharedOnly).toHaveLength(1)
    expect(sharedOnly[0]).toMatch(/shared with 1 person/)
    expect(sharedOnly[0]).not.toMatch(/saved this session/)
    await call(alone, 'sync_session')
    const newer = await call(alone, 'get_state')
    expect(sharingHints(newer)).toHaveLength(1)
    // Who saved it is said by the state's key, not in the hint's own sentence.
    expect(sharingHints(newer)[0]).toMatch(/Someone else saved this session since it was opened here \(session\.newerInAccount\.savedBy\)/)
    expect(sharingHints(newer)[0]).not.toMatch(/Robin/)
    expect(newer.session.newerInAccount).toMatchObject({ savedBy: 'Robin' })

    // A piece that is shared with the account, not opened yet.
    const host = createTestHost({ account: SAM })
    const piece = await sharedWithSam(host)
    const listed = await call(host, 'get_state')
    expect(sharingHints(listed)).toHaveLength(1)
    expect(sharingHints(listed)[0]).toMatch(/1 piece is shared with this account, 1 not opened yet/)
    expect(sharingHints(listed)[0]).toMatch(/list_saved_sessions/)
    expect(listed.session).toEqual({ account: SAM, accountName: 'Sam', saved: null, unsavedChanges: false })

    // On the field.
    await call(host, 'open_session', { sessionId: piece })
    const onField = await call(host, 'get_state')
    expect(sharingHints(onField)).toHaveLength(1)
    expect(sharingHints(onField)[0]).toMatch(/someone else's piece, shared with this account \(session\.whose names them\)/)
    expect(sharingHints(onField)[0]).not.toMatch(/Robin|Evening/)
    expect(onField.session.whose).toBe('Robin')
    expect(sharingHints(onField)[0]).not.toMatch(/not opened yet/)
    // No address of the other person is in any of it.
    expect(JSON.stringify([newer, listed, onField])).not.toContain('robin@')

    // A saver the server cannot name is someone else all the same, and pieces are counted.
    const robins = host.account.as('other')
    await call(host, 'new_session')
    const second = await robins.save(host.account.draft('Morning'))
    await robins.share(second.id, SAM)
    const theirs = { id: piece, name: 'Evening', updatedAt: '2026-10-02T09:00:00.000Z', revision: 1 }
    await call(host, 'open_session', { sessionId: piece })
    host.page.session = { ...host.page.session, newer: { theirs, mine: true, savedBy: { name: null } } }
    const unnamed = await call(host, 'get_state')
    expect(unnamed.session.newerInAccount).toEqual({ savedAt: theirs.updatedAt, changesHereWouldBeLost: true, savedBy: 'someone else' })
    expect(sharingHints(unnamed)[0]).toMatch(/Someone else saved this session/)
    expect(sharingHints(unnamed)[0]).toMatch(/2 pieces are shared with this account, 1 not opened yet/)
  })

  it('refuses a name for someone else\'s piece unless it is for a copy, and saves over it without one', async () => {
    const { host, piece } = await opened()
    const robin = host.account.as('other')
    await paint(host, 8)

    const said = await refusal(host, 'save_session', { name: 'Mine now' })
    expect(said).toMatch(/Robin's piece/)
    expect(said).toMatch(/the name Robin gave it/)
    expect(said).toMatch(/copy/)
    expect((await robin.list()).own).toMatchObject([{ id: piece, name: 'Evening', revision: 0 }])
    expect((await call(host, 'get_state')).session.unsavedChanges).toBe(true)

    // Without a name it is saved over: the one copy for everyone.
    expect(await call(host, 'save_session')).toMatchObject({ sessionId: piece, name: 'Evening' })
    expect((await robin.list()).own).toMatchObject([{ id: piece, name: 'Evening', revision: 1, savedBy: { name: 'Sam', you: false } }])
    // The list says the last save was from here.
    expect((await call(host, 'list_saved_sessions')).sharedWithYou).toMatchObject([{ sessionId: piece, by: 'Robin', savedBy: 'this account' }])

    // A copy under a name is a session of the account's own, and Robin's is left as it was.
    const copy = await call(host, 'save_session', { name: 'Evening, mine', copy: true })
    expect(copy.sessionId).not.toBe(piece)
    expect((await call(host, 'get_state')).session).toMatchObject({
      saved: { sessionId: copy.sessionId, name: 'Evening, mine' },
    })
    expect((await call(host, 'get_state')).session).not.toHaveProperty('whose')
    expect((await call(host, 'list_saved_sessions')).sessions).toMatchObject([{ sessionId: copy.sessionId, onTheField: true }])
    expect((await robin.list()).own).toMatchObject([{ id: piece, revision: 1 }])
  })

  it('names who saved it since, and saves mine over theirs when told to', async () => {
    const { host, piece } = await opened()
    const robin = host.account.as('other')
    expect(await call(host, 'sync_session')).toEqual({ inAccount: true, result: 'inStep' })

    // Robin saves the piece again, and nothing has changed here.
    const theirs = await robin.save({ ...host.account.draft('Evening'), id: piece, revision: 0 })
    const newerInAccount = { savedAt: theirs.updatedAt, changesHereWouldBeLost: true, savedBy: 'Robin' }
    expect(await call(host, 'sync_session')).toEqual({ inAccount: true, result: 'newer', newerInAccount })
    expect((await call(host, 'get_state')).session.newerInAccount).toEqual(newerInAccount)

    // Which stays is the person's to say, and the tool says so before it is called.
    const settle = agentTool('settle_newer_save')!
    expect(settle.consequential).toBe(true)
    expect(settle.description).toMatch(/another person/)
    expect(settle.description).toMatch(/ask the person first/)

    await paint(host, 8)
    expect(await call(host, 'settle_newer_save', { keep: 'mine' })).toEqual({ kept: 'mine', strokes: 2, sounds: 1 })
    expect((await robin.list()).own).toMatchObject([{ id: piece, revision: 2, savedBy: { name: 'Sam', you: false } }])
    expect((await call(host, 'get_state')).session).toMatchObject({ whose: 'Robin', unsavedChanges: false })
    expect((await call(host, 'get_state')).session.newerInAccount).toBeUndefined()

    // A save that the account refuses for theirs names them too.
    await robin.save({ ...host.account.draft('Evening'), id: piece, revision: 2 })
    await paint(host, 12)
    expect(await refusal(host, 'save_session')).toMatch(/saved from somewhere else/)
    expect((await call(host, 'get_state')).session.newerInAccount).toMatchObject({ savedBy: 'Robin' })
  })

  it('names who saved it once more when mine could not be kept over theirs', async () => {
    const { host, piece } = await opened()
    const theirs = { id: piece, name: 'Evening', updatedAt: '2026-10-02T09:00:00.000Z', revision: 1 }
    host.page.session = { ...host.page.session, newer: { theirs, mine: true, savedBy: { name: 'Robin' } } }
    // Robin saves once more before the answer lands: the question is there again, about the later save.
    const later = { ...theirs, updatedAt: '2026-10-02T09:05:00.000Z', revision: 2 }
    host.settleNewerSave = async () => {
      host.page.session = { ...host.page.session, newer: { theirs: later, mine: true, savedBy: { name: 'Robin' } } }
    }
    const refused = await refusal(host, 'settle_newer_save', { keep: 'mine' })
    expect(refused).toContain('saved from somewhere else again meanwhile (2026-10-02T09:05:00.000Z, by Robin)')
    expect((await call(host, 'get_state')).session.newerInAccount).toMatchObject({ savedAt: later.updatedAt, savedBy: 'Robin' })
  })

  it('says a share ended where a save finds it so: nothing here was lost, and a copy keeps it', async () => {
    const { host, piece } = await opened()
    const robin = host.account.as('other')
    await paint(host, 8)
    const strokes = host.arrangement.strokes
    const [share] = await robin.shares(piece)
    await robin.endShare(piece, share.id)

    const said = await refusal(host, 'save_session')
    expect(said).toMatch(/^Robin no longer shares "Evening" with this account\./)
    expect(said).toMatch(/Nothing here was lost/)
    expect(said).toMatch(/save_session with copy/)
    expect(host.arrangement.strokes).toEqual(strokes)

    const state = await call(host, 'get_state')
    expect(state.session).toEqual({
      account: SAM,
      accountName: 'Sam',
      saved: null,
      ended: { by: 'Robin', name: 'Evening' },
      unsavedChanges: true,
    })
    expect(sharingHints(state)).toHaveLength(1)
    // Whose it was and what it was called are said by the state's key, not in the hint's own sentence.
    expect(sharingHints(state)[0]).toMatch(/^The share of the piece that was on the field has ended \(session\.ended says whose and which\)/)
    expect(sharingHints(state)[0]).toMatch(/save_session with copy and a name keeps it/)
    expect(sharingHints(state)[0]).not.toMatch(/Robin|Evening/)
    // Asked again with nothing but the save, the answer is the same and not that the session was never saved.
    expect(await refusal(host, 'save_session')).toBe(said)

    // The copy is a session of the account's own, and nothing more is said of the share.
    const copy = await call(host, 'save_session', { name: 'Evening', copy: true })
    expect(copy.sessionId).not.toBe(piece)
    const after = await call(host, 'get_state')
    expect(after.session).toEqual({
      account: SAM,
      saved: { sessionId: copy.sessionId, name: 'Evening', changedSinceSaved: false },
      unsavedChanges: false,
    })
    expect(sharingHints(after)).toEqual([])
    expect(host.arrangement.strokes).toEqual(strokes)
  })

  it('says a share ended where a look at the account finds it so', async () => {
    const { host, piece } = await opened()
    const robin = host.account.as('other')
    const [share] = await robin.shares(piece)
    await robin.endShare(piece, share.id)

    const looked = await call(host, 'sync_session')
    expect(looked).toMatchObject({ inAccount: false, shareEnded: true })
    expect(looked.note).toMatch(/^Robin no longer shares "Evening" with this account\./)
    expect(looked.note).toMatch(/save_session with copy/)
    expect(host.arrangement.strokes).toHaveLength(1)
    expect((await call(host, 'get_state')).session.ended).toEqual({ by: 'Robin', name: 'Evening' })
  })

  it('says a piece its owner deleted is gone where it was never opened from this account, and that the share ended where it was', async () => {
    // Never opened: the share went with the piece, and the account is told what it is told of any piece that is gone.
    const host = createTestHost({ account: SAM })
    const unopened = await sharedWithSam(host)
    await host.account.as('other').remove(unopened)
    expect(await refusal(host, 'open_session', { sessionId: unopened })).toBe('That saved session is gone.')
    expect((await call(host, 'list_saved_sessions')).sharedWithYou).toEqual([])

    // Opened, and on the field: the share is kept as one that ended, so the person is told so and keeps what they have.
    const { host: other, piece } = await opened()
    await other.account.as('other').remove(piece)
    await paint(other, 8)
    expect(await refusal(other, 'save_session')).toMatch(/^Robin no longer shares "Evening" with this account\./)
    expect((await call(other, 'get_state')).session.ended).toEqual({ by: 'Robin', name: 'Evening' })
    expect(other.arrangement.strokes).toHaveLength(2)
  })

  it('passes on a refusal that is not about the share as it was said, and says nothing of a share that ended', async () => {
    const { host, piece } = await opened()
    await paint(host, 8)
    // The site was made its owner's alone: it answers in the piece's place.
    const closed = "This site is set to be its owner's alone, so no other account signs in here."
    host.saveSession = () => Promise.reject(new ServerError(closed, 403))
    expect(await refusal(host, 'save_session')).toBe(closed)
    expect((await call(host, 'get_state')).session).toMatchObject({
      saved: { sessionId: piece, name: 'Evening', changedSinceSaved: true },
      whose: 'Robin',
    })
    expect((await call(host, 'get_state')).session).not.toHaveProperty('ended')
  })

  it('does not delete someone else\'s piece, and says how it is taken off the list', async () => {
    const host = createTestHost({ account: SAM })
    const robin = host.account.as('other')
    const piece = await sharedWithSam(host)
    const said = await refusal(host, 'delete_saved_session', { sessionId: piece })
    expect(said).toMatch(/Robin's piece/)
    expect(said).toMatch(/share_session/)
    expect(said).toMatch(/shared false/)
    expect((await robin.list()).own).toHaveLength(1)
    expect((await call(host, 'list_saved_sessions')).sharedWithYou).toHaveLength(1)
  })

  it('says in each description what a shared piece changes', () => {
    expect(agentTool('get_state')!.description).toMatch(/whose/)
    expect(agentTool('list_saved_sessions')!.description).toMatch(/sharedWithYou/)
    expect(agentTool('open_session')!.description).toMatch(/shared with the account/)
    expect(agentTool('save_session')!.description).toMatch(/one copy for everyone/)
    expect(agentTool('delete_saved_session')!.description).toMatch(/share_session/)
    expect(agentTool('sync_session')!.description).toMatch(/another person/)
  })
})

/**
 * A disk and its dialogs. As the desktop app has them, the next dialog answers
 * with the path last given to `pick` (none: the person closes it) and a file
 * written before is written again without one; as a browser has them, a file
 * goes out under the name asked for and the page is not told where.
 */
function disk({ keepsPaths = true }: { keepsPaths?: boolean } = {}) {
  const kept = new Map<string, Uint8Array>()
  const recent: string[] = []
  const state: { answer: string | null; dialogs: number } = { answer: null, dialogs: 0 }
  const nameOf = (path: string) => path.split('/').pop()!.replace(/\.ambient$/, '')
  const used = (path: string) => void recent.splice(0, recent.length, path, ...recent.filter((other) => other !== path))
  const ask = () => {
    state.dialogs += 1
    const picked = state.answer
    state.answer = null
    return picked
  }
  const files: SessionFiles = {
    keepsPaths,
    async save({ path, name, bytes }) {
      const place = !keepsPaths ? `${name}.ambient` : path !== null && recent.includes(path) ? path : ask()
      if (place === null) return null
      kept.set(place, bytes)
      used(place)
      return { path: keepsPaths ? place : null, name: nameOf(place) }
    },
    async open(path) {
      if (path !== undefined && !recent.includes(path)) {
        throw new Error('The app opens a file you pick, or one you had open before. Use Open to pick this one.')
      }
      const place = path ?? ask()
      if (place === null) return null
      const bytes = kept.get(place)
      if (!bytes) throw new Error(`“${place.split('/').pop()}” could not be read: it is no longer there.`)
      used(place)
      return { path: keepsPaths ? place : null, name: nameOf(place), bytes }
    },
    recent: async () => (keepsPaths ? recent.map((path) => ({ path, name: nameOf(path) })) : []),
  }
  return { files, kept, state, pick: (path: string) => void (state.answer = path) }
}

describe('a session in a file', () => {
  const PLACE = '/music/Rain study.ambient'
  const OTHER = '/music/Rain, longer.ambient'
  const NO_FILES = /^This build cannot write or read a session file/

  it('is refused where the build has no way to a file', async () => {
    const host = createTestHost()
    expect(await refusal(host, 'save_session_file')).toMatch(NO_FILES)
    expect(await refusal(host, 'open_session_file')).toMatch(NO_FILES)
    expect((await call(host, 'get_state')).session).toEqual({ account: null, saved: null, unsavedChanges: false })
  })

  it('asks the person where the first time, saves over that file after, and says so in get_state', async () => {
    const { files, kept, state, pick } = disk()
    const host = createTestHost({ files })
    const [sound] = FACTORY_SAMPLES
    await call(host, 'add_strokes', { strokes: [{ soundId: sound.id, startSec: 0 }] })
    expect((await call(host, 'get_state')).session.unsavedChanges).toBe(true)

    // The person closes the dialog: nothing is written and nothing changes.
    expect(await call(host, 'save_session_file')).toEqual({ cancelled: true })
    expect(kept.size).toBe(0)

    pick(PLACE)
    const written = await call(host, 'save_session_file')
    expect(written).toMatchObject({ name: 'Rain study', file: PLACE })
    expect(written.megabytes).toBeGreaterThan(0)
    expect(state.dialogs).toBe(2)
    expect((await call(host, 'get_state')).session).toEqual({
      account: null,
      saved: { name: 'Rain study', changedSinceSaved: false, file: PLACE },
      unsavedChanges: false,
      recentFiles: [PLACE],
    })

    await call(host, 'add_strokes', { strokes: [{ soundId: sound.id, startSec: 8 }] })
    expect((await call(host, 'get_state')).session).toMatchObject({
      saved: { changedSinceSaved: true },
      unsavedChanges: true,
    })
    expect(await call(host, 'save_session_file')).toMatchObject({ file: PLACE })
    // Over its own file: no dialog.
    expect(state.dialogs).toBe(2)
    expect((await call(host, 'get_state')).session.unsavedChanges).toBe(false)
    const file = await readSessionFile(kept.get(PLACE)!)
    expect(file.name).toBe('Rain study')
    expect(JSON.stringify(file.score)).toContain(sound.name)
  })

  it('saves as another file and is on that one from then on', async () => {
    const { files, kept, state, pick } = disk()
    const host = createTestHost({ files })
    const [sound] = FACTORY_SAMPLES
    await call(host, 'add_strokes', { strokes: [{ soundId: sound.id, startSec: 0 }] })
    pick(PLACE)
    await call(host, 'save_session_file')

    pick(OTHER)
    expect(await call(host, 'save_session_file', { saveAs: true })).toMatchObject({ name: 'Rain, longer', file: OTHER })
    expect(state.dialogs).toBe(2)
    expect([...kept.keys()]).toEqual([PLACE, OTHER])
    const { session } = await call(host, 'get_state')
    expect(session.saved).toEqual({ name: 'Rain, longer', changedSinceSaved: false, file: OTHER })
    expect(session.recentFiles).toEqual([OTHER, PLACE])
  })

  it('opens the file the person picks, or one that was open before by its path, and no other', async () => {
    const { files, state, pick } = disk()
    const host = createTestHost({ files })
    const [sound] = FACTORY_SAMPLES
    await call(host, 'add_strokes', {
      strokes: [
        { soundId: sound.id, startSec: 0 },
        { soundId: sound.id, startSec: 8 },
      ],
    })
    pick(PLACE)
    await call(host, 'save_session_file')
    await call(host, 'new_session')
    expect((await call(host, 'get_state')).timeline.strokes).toBe(0)

    // By its path, from the list in get_state: no dialog.
    const dialogs = state.dialogs
    const opened = await call(host, 'open_session_file', { path: PLACE })
    expect(opened).toMatchObject({ name: 'Rain study', file: PLACE, strokes: 2, sounds: 1 })
    expect(state.dialogs).toBe(dialogs)
    expect((await call(host, 'get_state')).session.saved).toEqual({
      name: 'Rain study',
      changedSinceSaved: false,
      file: PLACE,
    })
    expect(await refusal(host, 'undo')).toMatch(/nothing to undo/i)

    // Picked in the dialog, or the dialog closed.
    await call(host, 'new_session')
    pick(PLACE)
    expect(await call(host, 'open_session_file')).toMatchObject({ strokes: 2 })
    expect(await call(host, 'open_session_file')).toEqual({ cancelled: true })
    expect((await call(host, 'get_state')).timeline.strokes).toBe(2)

    expect(await refusal(host, 'open_session_file', { path: '/etc/passwd' })).toMatch(
      /^The app opens a file you pick, or one you had open before/,
    )
    expect(await refusal(host, 'open_session_file', { path: 7 })).toMatch(/path/)
  })

  it('hands a browser a copy and leaves the session where it was', async () => {
    const { files, kept } = disk({ keepsPaths: false })
    const host = createTestHost({ files, account: 'kieran@example.com' })
    const [sound] = FACTORY_SAMPLES
    await call(host, 'add_strokes', { strokes: [{ soundId: sound.id, startSec: 0 }] })
    const saved = await call(host, 'save_session', { name: 'Rain study' })

    const written = await call(host, 'save_session_file')
    // No path: a browser is not told where the file went.
    expect(Object.keys(written).sort()).toEqual(['megabytes', 'name'])
    expect(written.name).toBe('Rain study')
    expect([...kept.keys()]).toEqual(['Rain study.ambient'])
    expect((await call(host, 'get_state')).session).toEqual({
      account: 'kieran@example.com',
      saved: { sessionId: saved.sessionId, name: 'Rain study', changedSinceSaved: false },
      unsavedChanges: false,
    })
  })

  it('refuses in a browser what only the desktop app does with a file, and does something else for neither', async () => {
    const { files, kept, state, pick } = disk({ keepsPaths: false })
    // As a browser's Open is: it is given no path to read, and shows its dialog whatever it was asked with.
    const browser: SessionFiles = { ...files, open: () => files.open() }
    const host = createTestHost({ files: browser, account: 'kieran@example.com' })
    const [sound] = FACTORY_SAMPLES
    await call(host, 'add_strokes', { strokes: [{ soundId: sound.id, startSec: 0 }] })
    await call(host, 'save_session_file')
    expect([...kept.keys()]).toEqual(['Untitled.ambient'])
    await call(host, 'add_strokes', { strokes: [{ soundId: sound.id, startSec: 8 }] })

    // A path names no file here. The dialog is not shown in its place, for the person to pick some
    // other file that would then be answered as the one asked for.
    pick('Untitled.ambient')
    const refused = await refusal(host, 'open_session_file', { path: PLACE })
    expect(refused).toMatch(/desktop app/)
    expect(refused).toMatch(/Nothing was changed/)
    expect(state.dialogs).toBe(0)
    expect((await call(host, 'get_state')).timeline.strokes).toBe(2)

    // Without one the dialog shows, as before.
    expect(await call(host, 'open_session_file')).toMatchObject({ name: 'Untitled', strokes: 1 })
    expect(state.dialogs).toBe(1)

    // A copy handed over is not a file the session stays on: there is nothing to keep in the account
    // with it, and an answer without the account in it would pass for a yes.
    kept.clear()
    const account = await refusal(host, 'save_session_file', { account: true })
    expect(account).toMatch(/desktop app/)
    expect(account).toMatch(/save_session /)
    expect([...kept.keys()]).toEqual([])
    expect((await call(host, 'get_state')).session.saved).toBeNull()
  })

  it('keeps a session on a file in the account too when asked, and says how the account stands', async () => {
    const { files, pick } = disk()
    const [sound] = FACTORY_SAMPLES
    // With nobody signed in there is no account to keep it in.
    const signedOut = createTestHost({ files, server: true })
    expect(await refusal(signedOut, 'save_session_file', { account: true })).toMatch(/^Nobody is signed in/)

    const host = createTestHost({ files, account: 'kieran@example.com' })
    await call(host, 'add_strokes', { strokes: [{ soundId: sound.id, startSec: 0 }] })
    pick(PLACE)
    // To the file alone unless asked: the account is not named in the answer.
    expect(Object.keys(await call(host, 'save_session_file')).sort()).toEqual(['file', 'megabytes', 'name'])
    expect(await call(host, 'save_session_file', { account: true })).toMatchObject({
      file: PLACE,
      account: 'saved there too',
    })
    const { saved } = (await call(host, 'get_state')).session
    expect(saved).toMatchObject({ name: 'Rain study', file: PLACE, changedSinceSaved: false })
    expect(typeof saved.sessionId).toBe('number')
    // From then on every save to the file goes to the account as well.
    await call(host, 'add_strokes', { strokes: [{ soundId: sound.id, startSec: 8 }] })
    expect(await call(host, 'save_session_file')).toMatchObject({ account: 'saved there too' })
    expect(await call(host, 'list_saved_sessions')).toMatchObject({ sessions: [{ name: 'Rain study', onTheField: true }] })
  })

  it('opening is one of the tools an agent must be allowed to run, and saving is not', () => {
    expect(agentTool('open_session_file')?.consequential).toBe(true)
    expect(agentTool('save_session_file')?.consequential).toBeFalsy()
  })

  it('is in the guide', () => {
    expect(agentGuide()).toContain('save_session_file')
    expect(agentGuide()).toContain('open_session_file')
  })
})
