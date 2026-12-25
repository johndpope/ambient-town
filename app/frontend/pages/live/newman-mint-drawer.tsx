import { useEffect, useMemo, useRef, useState } from 'react'

import { Hint } from '@kieranklaassen/live-mix/react'

import type { AgentHost } from '@/agent/host'
import { runTool } from '@/agent/run'

const DEFAULT_MINT_URL = 'http://127.0.0.1:47448'

interface MintCue {
  slug: string
  album: string
  track: string
  key: string
  bpm: number
  notes: number
  chords: number
}

interface MintOptions {
  bpm: number
  key: string
  bars_options: number[]
  albums: string[]
  cues: MintCue[]
  modes?: { id: string; label: string }[]
  instruments: { id: string; label: string; family: string }[]
  rooms: { id: string; label: string }[]
}

interface TrackEntry {
  album: string
  track: string
  path: string
}

interface TracksResponse {
  ok: boolean
  albums: string[]
  count: number
  tracks: TrackEntry[]
}

interface ArrangementPlan {
  title: string
  compat: string
  bars: number
  session: {
    bpm: number
    bars: number
    root: number
    scale: string
    scaleLock: boolean
    chords: { degrees: number[]; feel: number; rhythm: number; length: number; octave: number }
    instrument: string
    master_gain: number
  }
  effects: Array<{ channel: string; rel_path?: string; deviceId: string; preset?: string; params?: Record<string, number> }>
  markers: Array<{ marker: number; positionSec: number; name: string }>
  strokes: Array<{
    rel_path: string
    startSec: number
    durationSec: number
    row: number
    rows: number
    gainDb?: number
    chance?: number
    fadeOutSec?: number
    automation?: number[][]
  }>
  mixer: Array<{ rel_path: string; level: number; pan: number }>
  verification?: {
    all_acts_pass?: boolean
    register_ok?: boolean
    lufs_arc_ok?: boolean
    drop_contrast_db?: number
  }
}

interface AutoArrangeResult {
  ok: boolean
  plan_path?: string
  summary?: {
    title?: string
    compat?: string
    detected_key?: string
    bars?: number
    strokes?: number
    strips?: number
    all_acts_pass?: boolean
    register_ok?: boolean
    lufs_arc_ok?: boolean
    drop_contrast_db?: number
    minted_count?: number
    mint_gaps?: number
  }
  plan?: ArrangementPlan
  error?: string
}

interface MintResult {
  ok: boolean
  count?: number
  folder?: string
  rel_path?: string
  filename?: string
  filenames?: string[]
  bars?: number
  ngram4_overlap?: number
  elapsed_sec?: number
  error?: string
}

interface MintJobStatus {
  ok: boolean
  job_id?: string
  state?: 'queued' | 'running' | 'done' | 'error'
  stage?: string
  percent?: number
  elapsed_sec?: number
  result?: (MintResult & AutoArrangeResult) | null
  error?: string | null
}

interface NewmanMintDrawerProps {
  open: boolean
  onClose: () => void
  onMinted: () => void
  agentHost?: (() => AgentHost | null) | null
  mintUrl?: string
}

async function loadArrangementIntoField(host: AgentHost, plan: ArrangementPlan): Promise<number> {
  const exec = (name: string, args: unknown) => runTool(host, name, args, 'window')

  await exec('list_local_folders', { lookAgain: true })
  const listed = await exec('list_sounds', { source: 'local', limit: 200 })
  const sounds: Array<{ soundId: number; name: string }> =
    listed.ok && listed.result && typeof listed.result === 'object' && 'sounds' in listed.result
      ? ((listed.result as { sounds: Array<{ soundId: number; name: string }> }).sounds ?? [])
      : []

  const idByRel = new Map<string, number>()
  for (const s of sounds) {
    idByRel.set(s.name, s.soundId)
    const parts = s.name.split('/')
    if (parts.length > 0) idByRel.set(parts[parts.length - 1], s.soundId)
  }
  const resolveId = (rel: string): number | undefined => {
    const direct = idByRel.get(rel)
    if (direct !== undefined) return direct
    const base = rel.split('/').pop() ?? rel
    return idByRel.get(base)
  }

  await exec('set_transport', { state: 'stopped' })
  await exec('clear_strokes', {})
  await exec('remove_marker', { all: true })
  await exec('set_tempo', { bpm: plan.session.bpm })
  await exec('set_length', { bars: plan.session.bars })
  await exec('set_play_tools', { root: plan.session.root, scale: plan.session.scale, scaleLock: plan.session.scaleLock })
  await exec('set_instrument', { deviceId: plan.session.instrument })
  await exec('set_chords', { ...plan.session.chords, playing: false })
  await exec('set_control', { controlId: 'master.gain', value: plan.session.master_gain })

  const mappedStrokes = plan.strokes
    .map((st) => {
      const soundId = resolveId(st.rel_path)
      if (soundId === undefined) return null
      return {
        soundId,
        startSec: st.startSec,
        durationSec: st.durationSec,
        row: st.row,
        rows: st.rows,
        ...(st.gainDb !== undefined ? { gainDb: st.gainDb } : {}),
        ...(st.chance !== undefined ? { chance: st.chance } : {}),
        ...(st.fadeOutSec !== undefined ? { fadeOutSec: st.fadeOutSec } : {}),
        ...(st.automation !== undefined ? { automation: st.automation } : {}),
      }
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)

  if (mappedStrokes.length > 0) {
    await exec('add_strokes', { snap: true, strokes: mappedStrokes })
  }

  for (const m of plan.markers) {
    await exec('set_marker', { positionSec: m.positionSec })
  }
  for (const m of plan.markers) {
    await exec('set_marker', { marker: m.marker, positionSec: m.positionSec, name: m.name })
  }

  for (const strip of plan.mixer) {
    const soundId = resolveId(strip.rel_path)
    if (soundId !== undefined) {
      await exec('set_sound_mix', { soundId, level: strip.level, pan: strip.pan })
    }
  }

  // Add lightweight Ambient Town DSP effects (skip duplicate master tape)
  const masterCh = await exec('get_channel', { channel: 'master' })
  const masterHasTape =
    masterCh.ok &&
    masterCh.result &&
    typeof masterCh.result === 'object' &&
    JSON.stringify(masterCh.result).includes('"tape"')

  for (const fx of plan.effects) {
    if (fx.channel === 'master') {
      if (fx.deviceId === 'tape' && masterHasTape) continue
      await exec('add_effect', { channel: 'master', deviceId: fx.deviceId, preset: fx.preset, params: fx.params })
    } else if (fx.channel === 'instrument') {
      await exec('add_effect', { channel: 'instrument', deviceId: fx.deviceId, preset: fx.preset, params: fx.params })
    } else if (fx.channel === 'sound' && fx.rel_path) {
      const soundId = resolveId(fx.rel_path)
      if (soundId !== undefined) {
        await exec('add_effect', { channel: 'sound', soundId, deviceId: fx.deviceId, preset: fx.preset, params: fx.params })
      }
    }
  }

  await exec('seek', { positionSec: 0 })
  await exec('set_transport', { state: 'playing', from: 'start' })
  return mappedStrokes.length
}

export default function NewmanMintDrawer({ open, onClose, onMinted, agentHost = null, mintUrl = DEFAULT_MINT_URL }: NewmanMintDrawerProps) {
  const [tab, setTab] = useState<'mint' | 'arrange'>('mint')
  const [options, setOptions] = useState<MintOptions | null>(null)
  const [tracksData, setTracksData] = useState<TracksResponse | null>(null)
  const [loadErr, setLoadErr] = useState<string | null>(null)
  const [album, setAlbum] = useState('')
  const [cueSlug, setCueSlug] = useState('')
  const [mode, setMode] = useState('single')
  const [instrument, setInstrument] = useState('solo_oboe')
  const [room, setRoom] = useState('classic')
  const [bars, setBars] = useState(4)
  const [seed, setSeed] = useState(505)

  // Auto-Arrange tab state
  const [aaAlbum, setAaAlbum] = useState('')
  const [aaTrackPath, setAaTrackPath] = useState('')
  const [aaCompat, setAaCompat] = useState('auto')
  const [aaBars, setAaBars] = useState(96)
  const [aaMintMissing, setAaMintMissing] = useState(true)

  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [progressPct, setProgressPct] = useState(0)
  const [progressStage, setProgressStage] = useState('')
  const [elapsedSec, setElapsedSec] = useState(0)
  const [showProgress, setShowProgress] = useState(false)
  const pollRef = useRef<number | null>(null)

  const clearPoll = () => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current)
      pollRef.current = null
    }
  }

  useEffect(() => () => clearPoll(), [])

  useEffect(() => {
    if (!open || options) return
    let cancelled = false
    setLoadErr(null)
    fetch(`${mintUrl}/api/options`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json() as Promise<MintOptions>
      })
      .then((data) => {
        if (cancelled) return
        setOptions(data)
        const shaw = data.albums.find((a) => a.toLowerCase().includes('shawshank')) ?? data.albums[0] ?? ''
        setAlbum(shaw)
        const firstCue = data.cues.find((c) => c.album === shaw) ?? data.cues[0]
        if (firstCue) setCueSlug(firstCue.slug)
      })
      .catch(() => {
        if (!cancelled) setLoadErr(`Start newman_mint_server.py on ${mintUrl}`)
      })
    return () => {
      cancelled = true
    }
  }, [open, options, mintUrl])

  useEffect(() => {
    if (!open || tab !== 'arrange' || tracksData) return
    let cancelled = false
    fetch(`${mintUrl}/api/tracks`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json() as Promise<TracksResponse>
      })
      .then((data) => {
        if (cancelled) return
        setTracksData(data)
        const pref = data.albums.find((a) => a.toLowerCase().includes('wall-e')) ?? data.albums[0] ?? ''
        setAaAlbum(pref)
        const firstTrk = data.tracks.find((t) => t.album === pref) ?? data.tracks[0]
        if (firstTrk) setAaTrackPath(firstTrk.path)
      })
      .catch(() => {
        if (!cancelled) setLoadErr(`Could not load /api/tracks from ${mintUrl}`)
      })
    return () => {
      cancelled = true
    }
  }, [open, tab, tracksData, mintUrl])

  const filteredCues = useMemo(
    () => (options ? options.cues.filter((c) => !album || c.album === album) : []),
    [options, album],
  )
  const filteredTracks = useMemo(
    () => (tracksData ? tracksData.tracks.filter((t) => !aaAlbum || t.album === aaAlbum) : []),
    [tracksData, aaAlbum],
  )

  useEffect(() => {
    if (!filteredCues.length) return
    if (!filteredCues.some((c) => c.slug === cueSlug)) setCueSlug(filteredCues[0].slug)
  }, [filteredCues, cueSlug])

  useEffect(() => {
    if (!filteredTracks.length) return
    if (!filteredTracks.some((t) => t.path === aaTrackPath)) setAaTrackPath(filteredTracks[0].path)
  }, [filteredTracks, aaTrackPath])

  if (!open) return null

  const runJob = async (
    endpoint: string,
    body: Record<string, unknown>,
    startMsg: string,
    onDone: (res: MintResult & AutoArrangeResult) => Promise<void> | void,
  ) => {
    if (busy) return
    clearPoll()
    setBusy(true)
    setErr(null)
    setStatus(null)
    setShowProgress(true)
    setProgressPct(3)
    setProgressStage(startMsg)
    setElapsedSec(0)
    try {
      const res = await fetch(`${mintUrl}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const startData = (await res.json()) as { ok?: boolean; job_id?: string; error?: string }
      if (!res.ok || !startData.ok || !startData.job_id) {
        setErr(startData.error ?? `Job failed (HTTP ${res.status})`)
        setBusy(false)
        setShowProgress(false)
        return
      }
      const jobId = startData.job_id
      let inFlight = false
      const pollOnce = async () => {
        if (inFlight) return
        inFlight = true
        try {
          const sr = await fetch(`${mintUrl}/api/mint/status?job_id=${encodeURIComponent(jobId)}`)
          const sdata = (await sr.json()) as MintJobStatus
          if (!sr.ok || !sdata.ok) {
            clearPoll()
            setErr(sdata.error ?? `Lost job status (HTTP ${sr.status})`)
            setBusy(false)
            setShowProgress(false)
            return
          }
          const elapsed = Number(sdata.elapsed_sec ?? 0)
          const rawPct = Number(sdata.percent ?? 0)
          const smoothPct =
            sdata.state === 'running' && rawPct >= 30 && rawPct < 72
              ? Math.min(70, Math.max(rawPct, Math.round(rawPct + elapsed * 1.1)))
              : rawPct
          setElapsedSec(elapsed)
          setProgressStage(sdata.stage ?? 'Working…')
          setProgressPct(smoothPct)

          if (sdata.state === 'done') {
            clearPoll()
            setProgressPct(100)
            setProgressStage('Complete')
            if (sdata.result) await onDone(sdata.result)
            setBusy(false)
          } else if (sdata.state === 'error') {
            clearPoll()
            setBusy(false)
            setShowProgress(false)
            setErr(sdata.error ?? 'Job failed')
          }
        } catch (e) {
          clearPoll()
          setBusy(false)
          setShowProgress(false)
          setErr(e instanceof Error ? e.message : 'Lost connection to mint server')
        } finally {
          inFlight = false
        }
      }
      pollRef.current = window.setInterval(() => {
        void pollOnce()
      }, 350)
      void pollOnce()
    } catch (e) {
      clearPoll()
      setBusy(false)
      setShowProgress(false)
      setErr(e instanceof Error ? e.message : 'Could not reach mint server')
    }
  }

  const mint = async () => {
    if (!cueSlug) return
    await runJob(
      '/api/mint/start',
      { mode, cue_slug: cueSlug, instrument, room, bars, seed },
      'Starting mint job…',
      (data) => {
        if (data.count && data.count > 1 && data.folder) {
          setStatus(`✓ Minted ${data.count} stems → ${data.folder} · 4-gram ${Number(data.ngram4_overlap ?? 0).toFixed(2)} · ${data.elapsed_sec}s`)
        } else {
          setStatus(`✓ Minted ${data.filename} · 4-gram ${Number(data.ngram4_overlap ?? 0).toFixed(2)} · ${data.elapsed_sec}s`)
        }
        onMinted()
      },
    )
  }

  const autoArrange = async () => {
    if (!aaTrackPath) return
    await runJob(
      '/api/auto-arrange/start',
      { track_dir: aaTrackPath, compat: aaCompat, bars: aaBars, mint_missing: aaMintMissing },
      'Starting 6-act Auto-Arrange…',
      async (data) => {
        onMinted()
        const sm = data.summary
        let loadedNote = ''
        const hostNow = agentHost ? agentHost() : null
        if (hostNow && data.plan) {
          setProgressStage('Loading verified 6-act suite onto timeline…')
          const painted = await loadArrangementIntoField(hostNow, data.plan)
          loadedNote = ` · loaded ${painted} strokes & playing`
        }
        setStatus(
          `✓ ${sm?.compat ?? '?'} (${sm?.detected_key ?? '?'}) · ${sm?.strokes ?? 0} strokes` +
            ` · drop ${Number(sm?.drop_contrast_db ?? 0).toFixed(1)} dB` +
            (sm?.minted_count ? ` · minted ${sm.minted_count} A/A'/B` : '') +
            ` · gates=${sm?.all_acts_pass ? 'PASS' : 'WARN'}${loadedNote}`,
        )
      },
    )
  }

  return (
    <div
      className="mt-1.5 flex flex-col gap-1 border border-al-border bg-al-panel p-1.5 text-[10px]"
      data-testid="newman-mint-drawer"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setTab('mint')}
            className={`al-cell h-4 px-1.5 text-[9px] uppercase ${tab === 'mint' ? 'al-cell--on' : ''}`}
          >
            Mint Stem
          </button>
          <button
            type="button"
            onClick={() => setTab('arrange')}
            data-testid="auto-arrange-tab"
            className={`al-cell h-4 px-1.5 text-[9px] uppercase ${tab === 'arrange' ? 'al-cell--on' : ''}`}
          >
            Auto-Arrange
          </button>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="al-cell h-4 w-4 border-0 px-0 leading-none"
          aria-label="Close Mint stem"
        >
          ×
        </button>
      </div>

      {loadErr && (
        <Hint className="text-al-danger" role="alert">
          {loadErr}
        </Hint>
      )}

      {tab === 'mint' && options && (
        <>
          <select className="al-field h-5 w-full px-1 text-[10px]" aria-label="Mint mode" value={mode} onChange={(e) => setMode(e.target.value)}>
            {(options.modes ?? [
              { id: 'single', label: 'Single stem' },
              { id: 'track_takes', label: 'Fan-out: 4× takes (this track)' },
              { id: 'album_inst', label: 'Fan-out: Whole album (this inst)' },
              { id: 'all_instruments', label: 'Fan-out: All 10 instruments' },
            ]).map((m) => (
              <option key={m.id} value={m.id}>{m.label}</option>
            ))}
          </select>

          <select className="al-field h-5 w-full px-1 text-[10px]" aria-label="Album" value={album} onChange={(e) => setAlbum(e.target.value)}>
            {options.albums.map((a) => (
              <option key={a} value={a}>{a.replace(' - Thomas Newman', '').replace('Thomas.Newman.-.', '')}</option>
            ))}
          </select>

          <select className="al-field h-5 w-full px-1 text-[10px] disabled:opacity-50" aria-label="Source cue" disabled={mode === 'album_inst'} value={cueSlug} onChange={(e) => setCueSlug(e.target.value)}>
            {filteredCues.map((c) => (
              <option key={c.slug} value={c.slug}>{c.track} ({c.key} · {Math.round(c.bpm)} bpm)</option>
            ))}
          </select>

          <div className="flex gap-1">
            <select className="al-field h-5 min-w-0 flex-1 px-1 text-[10px] disabled:opacity-50" aria-label="Instrument" disabled={mode === 'all_instruments'} value={instrument} onChange={(e) => setInstrument(e.target.value)}>
              {options.instruments.map((inst) => (
                <option key={inst.id} value={inst.id}>{inst.label}</option>
              ))}
            </select>
            <select className="al-field h-5 w-[108px] shrink-0 px-1 text-[10px]" aria-label="VSL Room Mixer" value={room} onChange={(e) => setRoom(e.target.value)}>
              {options.rooms.map((r) => (
                <option key={r.id} value={r.id}>{r.label}</option>
              ))}
            </select>
          </div>

          <div className="al-bar flex h-5 items-center">
            <select className="al-field h-5 w-14 border-r border-al-border px-1 text-[10px]" aria-label="Bars" value={bars} onChange={(e) => setBars(Number(e.target.value))}>
              {options.bars_options.map((b) => (
                <option key={b} value={b}>{b} bars</option>
              ))}
            </select>
            <input type="number" className="al-field h-5 min-w-0 flex-1 border-r border-al-border px-1 text-[10px]" aria-label="Seed" value={seed} onChange={(e) => setSeed(Number(e.target.value) || 0)} />
            <button type="button" className="al-cell h-5 w-6 border-r border-al-border px-0" title="Random seed" onClick={() => setSeed(Math.floor(Math.random() * 9999) + 1)}>🎲</button>
            <button type="button" disabled={busy || !cueSlug} onClick={() => void mint()} data-testid="mint-stem-submit" className={`al-cell h-5 border-r-0 px-2 font-medium ${busy ? '' : 'al-cell--on'}`}>
              {busy ? 'Minting…' : mode === 'track_takes' ? 'Mint 4× → Local' : mode === 'album_inst' ? 'Mint Album → Local' : mode === 'all_instruments' ? 'Mint 10 → Local' : 'Mint → Local'}
            </button>
          </div>
        </>
      )}

      {tab === 'arrange' && tracksData && (
        <>
          <select className="al-field h-5 w-full px-1 text-[10px]" aria-label="Reference Album" value={aaAlbum} onChange={(e) => setAaAlbum(e.target.value)}>
            {tracksData.albums.map((a) => (
              <option key={a} value={a}>{a.replace(' - Thomas Newman', '').replace(' (Promo Complete Score)', '')}</option>
            ))}
          </select>

          <select className="al-field h-5 w-full px-1 text-[10px]" aria-label="Reference Track" value={aaTrackPath} onChange={(e) => setAaTrackPath(e.target.value)}>
            {filteredTracks.map((t) => (
              <option key={t.path} value={t.path}>{t.track}</option>
            ))}
          </select>

          <div className="flex gap-1">
            <select className="al-field h-5 min-w-0 flex-1 px-1 text-[10px]" aria-label="Harmony Chart" value={aaCompat} onChange={(e) => setAaCompat(e.target.value)}>
              <option value="auto">Auto (song_map chords)</option>
              <option value="Wonder">Wonder (F→C→B♭→Dm)</option>
              <option value="Tide">Tide (Dm→F→B♭→Gm)</option>
              <option value="Beauty">Beauty (Dm→Gm)</option>
              <option value="ProgA">ProgA (Dm→B♭→C→Dm)</option>
            </select>
            <select className="al-field h-5 w-16 shrink-0 px-1 text-[10px]" aria-label="Song Bars" value={aaBars} onChange={(e) => setAaBars(Number(e.target.value))}>
              <option value={80}>80 bars</option>
              <option value={96}>96 bars</option>
            </select>
          </div>

          <label className="flex items-center gap-1.5 text-[9px] text-al-muted">
            <input type="checkbox" checked={aaMintMissing} onChange={(e) => setAaMintMissing(e.target.checked)} />
            <span>Mint bespoke ABC-Remixer A/A'/B + gaps (VSL + UAD)</span>
          </label>

          <button
            type="button"
            disabled={busy || !aaTrackPath}
            onClick={() => void autoArrange()}
            data-testid="auto-arrange-submit"
            className={`al-cell h-5 w-full px-2 font-medium ${busy ? '' : 'al-cell--on'}`}
          >
            {busy ? 'Arranging…' : agentHost ? 'Auto-Arrange & Load → Play' : 'Auto-Arrange Blueprint'}
          </button>
        </>
      )}

      {(busy || showProgress) && (
        <div className="flex flex-col gap-0.5 pt-0.5" data-testid="mint-stem-progress">
          <div className="flex items-center justify-between gap-2 text-[9px] text-al-muted">
            <span className="truncate">{progressStage || 'Working…'}</span>
            <span className="shrink-0 font-mono text-al-ink">{progressPct}% · {elapsedSec.toFixed(1)}s</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden bg-al-border" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPct} aria-label="Job progress">
            <div className="h-full bg-al-ink transition-all duration-300" style={{ width: `${Math.max(2, Math.min(100, progressPct))}%` }} />
          </div>
        </div>
      )}

      {status && <Hint className="text-al-ink">{status}</Hint>}
      {err && <Hint className="text-al-danger" role="alert">{err}</Hint>}
    </div>
  )
}
