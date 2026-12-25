import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { infoProps } from '@kieranklaassen/live-mix/react'

import type { AgentHost } from '@/agent/host'
import { runTool } from '@/agent/run'

import type { Marker } from './markers'
import type { AgentWindowModel } from './use-agent'

const DEFAULT_MINT_URL = 'http://127.0.0.1:47448'

export interface MarkerSectionContext {
  agentHost: () => AgentHost | null
  agentWindow?: Pick<AgentWindowModel, 'open' | 'setOpen' | 'server' | 'send'> | null
  outsideAgent?: { status: string; agents: readonly string[] } | null
  mintUrl?: string
}

export interface MarkerSectionPopoverProps {
  marker: Marker
  markerNumber: number
  startSec: number
  endSec: number
  anchorRect: DOMRect
  context: MarkerSectionContext
  onClose: () => void
}

interface SectionStroke {
  strokeId: string
  soundId: number
  name: string
  startSec: number
  durationSec: number
  endSec: number
  row: number
  rows: number
  gainDb: number
  chance?: number
  muted?: boolean
}

interface MixStrip {
  soundId: number
  name: string
  level: number
  pan: number
  mute: boolean
  solo: boolean
  peakDb?: number
}

interface SessionMeta {
  bpm: number
  bars: number
  loopLengthSec: number
  key: string
  loopEnabled: boolean
  loopBrace: { startSec: number; endSec: number } | null
}

interface ListenReadout {
  seconds: number
  key: string
  silent?: boolean
  lufs?: number
  peakDb?: number
  brightnessHz?: number
  widthDb?: number | null
  correlation?: number
  mostIn?: string
  topTone?: string
}

interface AuditResult {
  ok: boolean
  resolved_count: number
  unresolved: string[]
  passes_gates: boolean
  min_bar_dia: number
  mean_bar_dia: number
  low250_share: number
  peak: number
  corr: number
  register_collisions: Array<{ a: string; b: string; semitones: number }>
  roles_present: string[]
  missing_roles: string[]
  advice: string[]
  error?: string
}

interface RecommendationParts {
  newman_mlp?: number
  band_fill?: number
  role_div?: number
  tex_contrast?: number
  dm_dia?: number
  role_cooc?: number
  arc_fit?: number
  taste_adj?: number
  reg_pen?: number
}

interface RecommendationModelMeta {
  ranker_loaded?: boolean
  train_albums?: number
  train_windows?: number
  val_top1_acc?: number
  val_top3_acc?: number
  val_mrr?: number
  taste_votes?: number
  taste_likes?: number
  taste_dislikes?: number
}

interface RejectedRecommendation {
  rel_path: string
  role: string
  score: number
  rejected_reasons: string[]
  parts?: RecommendationParts
}

interface RecommendationItem {
  rel_path: string
  role: string
  compat: string
  bars: number
  score: number
  why: string
  parts?: RecommendationParts
  stack_eval?: { min_bar_dia?: number; low250_share?: number; passes_gates?: boolean }
}

interface MintJobStatus {
  ok: boolean
  job_id?: string
  state?: 'queued' | 'running' | 'done' | 'error'
  stage?: string
  percent?: number
  elapsed_sec?: number
  result?: {
    ok?: boolean
    rel_path?: string
    filename?: string
    role?: string
    bars?: number
    ngram4_overlap?: number
    fallback_patch?: string
  } | null
  error?: string | null
}

const INTENT_CHIPS = ['Deepen act', 'Fix mud', 'Counter-melody', 'Keys chords'] as const

const POPOVER_WIDTH = 420
const POPOVER_EST_HEIGHT = 440

function formatTime(sec: number): string {
  const s = Math.max(0, Math.round(sec))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${String(r).padStart(2, '0')}`
}

function shortStemLabel(name: string): string {
  const base = name.split('/').pop() ?? name
  const noExt = base.replace(/\.wav$/i, '')
  return noExt.length > 34 ? `${noExt.slice(0, 32)}…` : noExt
}

function formatPan(pan: number): string {
  if (Math.abs(pan) < 0.03) return 'C'
  const pct = Math.round(Math.abs(pan) * 100)
  return pan < 0 ? `L${pct}` : `R${pct}`
}

function inferRoleFromName(name: string): string {
  const low = name.toLowerCase()
  if (low.includes('bed') || low.includes('pad') || low.includes('chorale') || low.includes('wash')) return 'Bed'
  if (low.includes('bass') || low.includes('pizz') || low.includes('sub')) return 'Bass'
  if (low.includes('keys') || low.includes('piano') || low.includes('rhodes') || low.includes('celesta')) return 'Keys'
  if (low.includes('pluck') || low.includes('harp') || low.includes('marimba')) return 'Pluck'
  if (low.includes('lead') || low.includes('oboe') || low.includes('flute') || low.includes('clarinet') || low.includes('violin') || low.includes('fujara')) return 'Lead'
  if (low.includes('air') || low.includes('shimmer') || low.includes('gliss') || low.includes('crotale')) return 'Air'
  return 'Other'
}

function isUpperLayer(name: string): boolean {
  const role = inferRoleFromName(name)
  return role !== 'Bed' && role !== 'Bass'
}

async function resolveCatalogSoundId(
  exec: (tool: string, args: unknown) => Promise<{ ok: boolean; result?: unknown; error?: string }>,
  relPath: string,
  allowRescan = true,
): Promise<{ soundId: number; name: string } | null> {
  const lookup = async (): Promise<{ soundId: number; name: string } | null> => {
    const listed = await exec('list_sounds', { source: 'local', limit: 200 })
    const sounds =
      listed.ok && listed.result && typeof listed.result === 'object' && 'sounds' in listed.result
        ? (((listed.result as { sounds?: Array<{ soundId: number; name: string }> }).sounds) ?? [])
        : []
    const base = relPath.split('/').pop() ?? relPath
    const direct = sounds.find((s) => s.name === relPath)
    if (direct) return direct
    const byBase = sounds.find((s) => (s.name.split('/').pop() ?? s.name) === base)
    if (byBase) return byBase
    return null
  }
  let found = await lookup()
  if (!found && allowRescan) {
    await exec('list_local_folders', { lookAgain: true })
    found = await lookup()
  }
  return found
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Fall through to textarea fallback.
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.left = '-9999px'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch {
    return false
  }
}

export function MarkerSectionPopover({
  marker,
  markerNumber,
  startSec,
  endSec,
  anchorRect,
  context,
  onClose,
}: MarkerSectionPopoverProps) {
  const mintUrl = (context.mintUrl ?? DEFAULT_MINT_URL).replace(/\/$/, '')
  const rootRef = useRef<HTMLDivElement>(null)
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)
  // Keep latest context in a ref so inline object literals from parent renders never trigger refresh loops.
  const contextRef = useRef(context)
  contextRef.current = context

  const [strokes, setStrokes] = useState<SectionStroke[]>([])
  const [mixMap, setMixMap] = useState<Map<number, MixStrip>>(() => new Map())
  const [meta, setMeta] = useState<SessionMeta>({
    bpm: 84,
    bars: 0,
    loopLengthSec: 32,
    key: 'Dm',
    loopEnabled: false,
    loopBrace: null,
  })
  const [loading, setLoading] = useState(false)
  const [ghostMode, setGhostMode] = useState(true)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)
  const [statusTone, setStatusTone] = useState<'info' | 'ok' | 'err'>('info')

  const [listenReadout, setListenReadout] = useState<ListenReadout | null>(null)
  const [audit, setAudit] = useState<AuditResult | null>(null)
  const [recs, setRecs] = useState<RecommendationItem[] | null>(null)
  const [recsCompat, setRecsCompat] = useState<string>('auto')
  const [recModelMeta, setRecModelMeta] = useState<RecommendationModelMeta | null>(null)
  const [rejectedCount, setRejectedCount] = useState(0)
  const [rejectedSample, setRejectedSample] = useState<RejectedRecommendation[]>([])
  const [showVetoed, setShowVetoed] = useState(false)
  const [votedMap, setVotedMap] = useState<Record<string, 1 | -1>>({})
  const [busyAction, setBusyAction] = useState<string | null>(null)

  const [mintJob, setMintJob] = useState<{ percent: number; stage: string } | null>(null)
  const [promptInput, setPromptInput] = useState('')
  const [copiedFlag, setCopiedFlag] = useState(false)

  const spanSec = Math.max(0.5, endSec - startSec)
  const arcPos = useMemo(() => {
    if (meta.loopLengthSec <= 0) return 0.5
    return Math.max(0, Math.min(1, Number((((startSec + endSec) * 0.5) / meta.loopLengthSec).toFixed(4))))
  }, [startSec, endSec, meta.loopLengthSec])
  const barSec = meta.bpm > 0 ? (60 / meta.bpm) * 4 : 2.857
  const spanBars = Math.max(1, Math.round(spanSec / barSec))

  const isLoopingThis = useMemo(() => {
    if (!meta.loopEnabled || !meta.loopBrace) return false
    return (
      Math.abs(meta.loopBrace.startSec - startSec) <= 0.3 &&
      Math.abs(meta.loopBrace.endSec - endSec) <= 0.3
    )
  }, [meta.loopEnabled, meta.loopBrace, startSec, endSec])

  const say = useCallback((msg: string, tone: 'info' | 'ok' | 'err' = 'info') => {
    setStatusMsg(msg)
    setStatusTone(tone)
  }, [])

  const exec = useCallback(
    async (tool: string, args: unknown): Promise<{ ok: true; result: unknown } | { ok: false; error: string }> => {
      const host = contextRef.current.agentHost()
      if (!host) return { ok: false, error: 'Ambient Town host is not ready yet.' }
      return runTool(host, tool, args, 'window')
    },
    [],
  )

  const refresh = useCallback(async () => {
    const host = contextRef.current.agentHost()
    if (!host) return
    setLoading(true)
    try {
      const [strokesRes, stateRes, mixRes, braceRes] = await Promise.all([
        exec('list_strokes', { fromSec: startSec, toSec: endSec }),
        exec('get_state', {}),
        exec('get_mix', {}),
        exec('set_loop_brace', {}),
      ])

      if (strokesRes.ok && strokesRes.result && typeof strokesRes.result === 'object') {
        const raw = (strokesRes.result as { strokes?: Array<Record<string, unknown>> }).strokes ?? []
        const parsed: SectionStroke[] = raw.map((r) => ({
          strokeId: String(r.strokeId ?? r.id ?? ''),
          soundId: Number(r.soundId ?? 0),
          name: String(r.name ?? r.soundName ?? `Sound ${r.soundId ?? '?'}`),
          startSec: Number(r.startSec ?? 0),
          durationSec: Number(r.durationSec ?? 0),
          endSec: Number(r.endSec ?? Number(r.startSec ?? 0) + Number(r.durationSec ?? 0)),
          row: Number(r.row ?? 0),
          rows: Number(r.rows ?? 1),
          gainDb: Number(r.gainDb ?? 0),
          ...(typeof r.chance === 'number' ? { chance: r.chance } : {}),
          ...(r.muted === true ? { muted: true } : {}),
        }))
        setStrokes(parsed)
      }

      const nextMix = new Map<number, MixStrip>()
      if (mixRes.ok && mixRes.result && typeof mixRes.result === 'object') {
        const rows = (mixRes.result as { sounds?: Array<Record<string, unknown>> }).sounds ?? []
        for (const r of rows) {
          const id = Number(r.soundId ?? 0)
          nextMix.set(id, {
            soundId: id,
            name: String(r.name ?? `Sample ${id}`),
            level: Number(r.level ?? 1),
            pan: Number(r.pan ?? 0),
            mute: Boolean(r.mute),
            solo: Boolean(r.solo),
            ...(typeof r.peakDb === 'number' ? { peakDb: r.peakDb } : {}),
          })
        }
      }
      setMixMap(nextMix)

      let bpm = 84
      let bars = 0
      let loopLengthSec = 32
      let key = 'Dm'
      let loopEnabled = false
      let loopBrace: { startSec: number; endSec: number } | null = null

      if (stateRes.ok && stateRes.result && typeof stateRes.result === 'object') {
        const tr = (stateRes.result as { transport?: Record<string, unknown> }).transport
        if (tr) {
          if (typeof tr.bpm === 'number') bpm = tr.bpm
          if (typeof tr.bars === 'number') bars = tr.bars
          if (typeof tr.loopLengthSec === 'number') loopLengthSec = tr.loopLengthSec
          if (typeof tr.loop === 'boolean') loopEnabled = tr.loop
          if (tr.loopBrace && typeof tr.loopBrace === 'object') {
            const lb = tr.loopBrace as Record<string, unknown>
            if (typeof lb.startSec === 'number' && typeof lb.endSec === 'number') {
              loopBrace = { startSec: lb.startSec, endSec: lb.endSec }
            }
          }
        }
        const chords = (stateRes.result as { chords?: Record<string, unknown> }).chords
        if (chords && typeof chords.key === 'string') key = chords.key
      }

      if (braceRes.ok && braceRes.result && typeof braceRes.result === 'object') {
        const br = braceRes.result as Record<string, unknown>
        if (typeof br.loop === 'boolean') loopEnabled = br.loop
        if (br.loopBrace && typeof br.loopBrace === 'object') {
          const lb = br.loopBrace as Record<string, unknown>
          if (typeof lb.startSec === 'number' && typeof lb.endSec === 'number') {
            loopBrace = { startSec: lb.startSec, endSec: lb.endSec }
          } else {
            loopBrace = null
          }
        }
      }

      setMeta({ bpm, bars, loopLengthSec, key, loopEnabled, loopBrace })
    } finally {
      setLoading(false)
    }
  }, [exec, startSec, endSec])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current)
    }
  }, [])

  // Close on Escape or outside pointerdown.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
      }
    }
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (!target) return
      if (rootRef.current?.contains(target)) return
      if ((target as Element).closest?.('[data-marker-disclosure="true"]')) return
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerdown', onDown, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('pointerdown', onDown, true)
    }
  }, [onClose])

  // Position anchored under marker, clamped inside viewport.
  const style = useMemo(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800
    const left = Math.max(12, Math.min(vw - POPOVER_WIDTH - 12, Math.round(anchorRect.left)))
    const preferredTop = Math.round(anchorRect.bottom + 6)
    const top =
      preferredTop + POPOVER_EST_HEIGHT > vh - 12
        ? Math.max(12, vh - POPOVER_EST_HEIGHT - 12)
        : preferredTop
    return { left, top, width: POPOVER_WIDTH }
  }, [anchorRect])

  const sectionStemsPayload = useMemo(() => {
    const byName = new Map<string, number>()
    for (const s of strokes) {
      const prev = byName.get(s.name)
      if (prev === undefined || s.gainDb > prev) byName.set(s.name, s.gainDb)
    }
    return [...byName.entries()].map(([rel_path, gain_db]) => ({ rel_path, gain_db }))
  }, [strokes])

  const placeStemInSection = useCallback(
    async (
      relPath: string,
      note: string,
      opts?: { asGhost?: boolean; startOffsetSec?: number; durationSec?: number; pan?: number },
    ) => {
      const found = await resolveCatalogSoundId(exec, relPath, true)
      if (!found) {
        say(`Could not find "${shortStemLabel(relPath)}" in Local sounds. Rescan Local folders.`, 'err')
        return false
      }
      const useGhost = opts?.asGhost ?? ghostMode
      const offset = opts?.startOffsetSec ?? 0
      const start = Math.min(endSec - 0.5, startSec + offset)
      const dur = Math.max(1, Math.min(endSec - start, opts?.durationSec ?? endSec - start))
      const freeRow = (() => {
        const used = new Set(strokes.map((s) => s.row))
        for (let r = 1; r <= 12; r++) {
          if (!used.has(r)) return r
        }
        return 2
      })()
      const entry = {
        soundId: found.soundId,
        startSec: Number(start.toFixed(3)),
        durationSec: Number(dur.toFixed(3)),
        row: freeRow,
        rows: 1,
      }
      if (useGhost) {
        const res = await exec('propose_strokes', {
          snap: true,
          note,
          strokes: [{ ...entry, note }],
        })
        if (!res.ok) {
          say(res.error ?? 'Failed to propose stroke.', 'err')
          return false
        }
        say(`Proposed ghost: ${shortStemLabel(relPath)}`, 'ok')
      } else {
        const res = await exec('add_strokes', {
          snap: true,
          strokes: [{ ...entry, gainDb: -1.5 }],
        })
        if (!res.ok) {
          say(res.error ?? 'Failed to paint stroke.', 'err')
          return false
        }
        if (opts?.pan !== undefined) {
          await exec('set_sound_mix', { soundId: found.soundId, pan: opts.pan })
        }
        say(`Painted: ${shortStemLabel(relPath)}`, 'ok')
      }
      await refresh()
      return true
    },
    [exec, ghostMode, startSec, endSec, strokes, refresh, say],
  )

  const handleToggleLoop = async () => {
    setBusyAction('loop')
    try {
      if (isLoopingThis) {
        await exec('set_loop_brace', { whole: true })
        say('Loop brace reset to whole piece.', 'ok')
      } else {
        await exec('set_loop_brace', { fromSec: startSec, toSec: endSec })
        await exec('seek', { positionSec: startSec })
        await exec('set_transport', { state: 'playing' })
        say(`Looping ${formatTime(startSec)}–${formatTime(endSec)}.`, 'ok')
      }
      await refresh()
    } finally {
      setBusyAction(null)
    }
  }

  const handleSelectSpan = async () => {
    setBusyAction('select')
    try {
      const res = await exec('select_span', { fromSec: startSec, toSec: endSec })
      say(res.ok ? `Selected span ${formatTime(startSec)}–${formatTime(endSec)}.` : (res.error ?? 'No strokes in span.'), res.ok ? 'ok' : 'err')
    } finally {
      setBusyAction(null)
    }
  }

  const handleListen = async () => {
    setBusyAction('listen')
    say('Listening to section…', 'info')
    try {
      const seconds = Math.min(4, Math.max(1, Number(spanSec.toFixed(1))))
      const res = await exec('listen', { fromSec: startSec, seconds, play: true })
      if (!res.ok) {
        say(res.error ?? 'Listen failed (is audio started?).', 'err')
        return
      }
      if (!res.result || typeof res.result !== 'object') {
        say('Listen failed (is audio started?).', 'err')
        return
      }
      const d = res.result as Record<string, unknown>
      const lv = (d.level ?? {}) as Record<string, unknown>
      const sp = (d.spectrum ?? {}) as Record<string, unknown>
      const st = (d.stereo ?? {}) as Record<string, unknown>
      const tones = Array.isArray(sp.tones) ? (sp.tones as Array<Record<string, unknown>>) : []
      const top = tones[0]
      setListenReadout({
        seconds: Number(d.seconds ?? seconds),
        key: String(d.key ?? meta.key),
        silent: d.silent === true,
        ...(typeof lv.lufs === 'number' ? { lufs: lv.lufs } : {}),
        ...(typeof lv.peakDb === 'number' ? { peakDb: lv.peakDb } : {}),
        ...(typeof sp.brightnessHz === 'number' ? { brightnessHz: sp.brightnessHz } : {}),
        ...(typeof st.widthDb === 'number' || st.widthDb === null ? { widthDb: st.widthDb as number | null } : {}),
        ...(typeof st.correlation === 'number' ? { correlation: st.correlation } : {}),
        ...(typeof sp.mostIn === 'string' ? { mostIn: sp.mostIn } : {}),
        ...(top && typeof top.note === 'string'
          ? { topTone: `${top.note}${top.inKey === false ? ' (out)' : ''}` }
          : {}),
      })
      say('Listen complete.', 'ok')
    } finally {
      setBusyAction(null)
    }
  }

  const handleAudit = async () => {
    setBusyAction('audit')
    try {
      const res = await fetch(`${mintUrl}/api/section/audit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          marker_name: marker.name || `Section ${markerNumber}`,
          start_sec: startSec,
          end_sec: endSec,
          stems: sectionStemsPayload,
        }),
      })
      const json = (await res.json()) as AuditResult
      if (!res.ok || !json.ok) {
        say(json.error ?? `Audit HTTP ${res.status}`, 'err')
        return
      }
      setAudit(json)
      say(json.passes_gates ? '4-Gate Audit: PASS' : '4-Gate Audit: needs attention', json.passes_gates ? 'ok' : 'info')
    } catch (err) {
      say(`Audit unreachable (${err instanceof Error ? err.message : String(err)}).`, 'err')
    } finally {
      setBusyAction(null)
    }
  }

  const sendTasteFeedback = useCallback(
    async (relPath: string, label: 1 | -1, source: 'thumbs_up' | 'thumbs_down' | 'paint' | 'ghost') => {
      try {
        const res = await fetch(`${mintUrl}/api/section/feedback`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            stems: sectionStemsPayload,
            candidate_rel_path: relPath,
            label,
            source,
            arc_pos: arcPos,
            marker_name: marker.name || `Section ${markerNumber}`,
            compat: recsCompat,
          }),
        })
        if (!res.ok) return
        const json = (await res.json()) as {
          ok?: boolean
          stats?: { n_votes?: number; n_likes?: number; n_dislikes?: number }
        }
        if (json.ok && json.stats) {
          setRecModelMeta((prev) => ({
            ...(prev ?? {}),
            taste_votes: json.stats?.n_votes ?? prev?.taste_votes ?? 0,
            taste_likes: json.stats?.n_likes ?? prev?.taste_likes ?? 0,
            taste_dislikes: json.stats?.n_dislikes ?? prev?.taste_dislikes ?? 0,
          }))
          if (source === 'thumbs_up' || source === 'thumbs_down') {
            setVotedMap((prev) => ({ ...prev, [relPath]: label }))
            say(
              label > 0
                ? `Liked ${shortStemLabel(relPath)} (${json.stats.n_votes ?? 0} taste votes).`
                : `Skipped ${shortStemLabel(relPath)} (${json.stats.n_votes ?? 0} taste votes).`,
              'ok',
            )
          }
        }
      } catch {
        // Non-blocking feedback logging
      }
    },
    [mintUrl, sectionStemsPayload, arcPos, marker.name, markerNumber, recsCompat, say],
  )

  const handleRecommend = async () => {
    setBusyAction('recommend')
    try {
      const res = await fetch(`${mintUrl}/api/section/recommend-next`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stems: sectionStemsPayload,
          compat: 'auto',
          top_k: 4,
          arc_pos: arcPos,
        }),
      })
      const json = (await res.json()) as {
        ok: boolean
        compat?: string
        recommendations?: RecommendationItem[]
        rejected_count?: number
        rejected_sample?: RejectedRecommendation[]
        model_meta?: RecommendationModelMeta
        error?: string
      }
      if (!res.ok || !json.ok) {
        say(json.error ?? `Recommend HTTP ${res.status}`, 'err')
        return
      }
      setRecsCompat(json.compat ?? 'auto')
      setRecs(json.recommendations ?? [])
      setRecModelMeta(json.model_meta ?? null)
      setRejectedCount(json.rejected_count ?? (json.rejected_sample?.length ?? 0))
      setRejectedSample(json.rejected_sample ?? [])
      say(`Found ${(json.recommendations ?? []).length} gate-verified picks (${json.compat ?? 'auto'}).`, 'ok')
    } catch (err) {
      say(`Recommender unreachable (${err instanceof Error ? err.message : String(err)}).`, 'err')
    } finally {
      setBusyAction(null)
    }
  }

  const handleMintVariation = async () => {
    setBusyAction('mint')
    setMintJob({ percent: 4, stage: 'Starting section variation…' })
    try {
      const startRes = await fetch(`${mintUrl}/api/section/mint-variation/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          marker_name: marker.name || `Section ${markerNumber}`,
          stems: sectionStemsPayload,
          bars: spanBars >= 8 ? 8 : 4,
        }),
      })
      const startJson = (await startRes.json()) as { ok: boolean; job_id?: string; error?: string }
      if (!startRes.ok || !startJson.ok || !startJson.job_id) {
        setMintJob(null)
        setBusyAction(null)
        say(startJson.error ?? 'Failed to start variation mint.', 'err')
        return
      }
      const jobId = startJson.job_id
      if (pollRef.current) clearInterval(pollRef.current)
      pollRef.current = setInterval(async () => {
        try {
          const sr = await fetch(`${mintUrl}/api/mint/status?job_id=${encodeURIComponent(jobId)}`)
          const st = (await sr.json()) as MintJobStatus
          if (!st.ok) return
          setMintJob({ percent: st.percent ?? 10, stage: st.stage ?? 'Working…' })
          if (st.state === 'done' && st.result?.rel_path) {
            if (pollRef.current) {
              clearInterval(pollRef.current)
              pollRef.current = null
            }
            setMintJob(null)
            setBusyAction(null)
            await placeStemInSection(
              st.result.rel_path,
              `Minted ${st.result.role ?? 'variation'} (${st.result.bars ?? 4} bars, 4-gram=${(st.result.ngram4_overlap ?? 0).toFixed(2)})`,
            )
          } else if (st.state === 'error') {
            if (pollRef.current) {
              clearInterval(pollRef.current)
              pollRef.current = null
            }
            setMintJob(null)
            setBusyAction(null)
            say(st.error ?? 'Variation mint failed.', 'err')
          }
        } catch {
          // Transient poll glitch; keep polling.
        }
      }, 900)
    } catch (err) {
      setMintJob(null)
      setBusyAction(null)
      say(`Mint server unreachable (${err instanceof Error ? err.message : String(err)}).`, 'err')
    }
  }

  const handleBreathDrop = async () => {
    const targets = strokes.filter((s) => isUpperLayer(s.name))
    const chosen = targets.length > 0 ? targets : strokes
    if (chosen.length === 0) {
      say('No strokes in this section to reshape.', 'err')
      return
    }
    setBusyAction('breath')
    try {
      const updates = chosen.map((s) => ({
        strokeId: s.strokeId,
        gainDb: Math.max(-24, Number((s.gainDb - 3).toFixed(1))),
        fadeInSec: Math.min(1.5, Number((s.durationSec * 0.25).toFixed(2))),
        fadeOutSec: Math.min(2.0, Number((s.durationSec * 0.3).toFixed(2))),
      }))
      const res = await exec('update_strokes', { snap: false, updates })
      say(res.ok ? `Breath Drop applied to ${updates.length} stroke(s).` : (res.error ?? 'Breath Drop failed.'), res.ok ? 'ok' : 'err')
      await refresh()
    } finally {
      setBusyAction(null)
    }
  }

  const handleLivingSwell = async () => {
    setBusyAction('swell')
    try {
      const targets = strokes.filter((s) => isUpperLayer(s.name))
      if (targets.length > 0) {
        await exec('update_strokes', {
          snap: false,
          updates: targets.map((s) => ({ strokeId: s.strokeId, chance: 0.78 })),
        })
      }
      const listed = await exec('list_sounds', { source: 'local', limit: 200 })
      const sounds =
        listed.ok && listed.result && typeof listed.result === 'object' && 'sounds' in listed.result
          ? (((listed.result as { sounds?: Array<{ soundId: number; name: string }> }).sounds) ?? [])
          : []
      const flourish = sounds.find((s) => /harpgliss|pummerinreverse|transition/i.test(s.name))
      if (flourish) {
        const dur = Math.min(spanSec, Math.max(barSec * 2, 4))
        await placeStemInSection(flourish.name, `Transition swell into next marker`, {
          startOffsetSec: Math.max(0, spanSec - dur),
          durationSec: dur,
        })
        say(`Living Swell + ${shortStemLabel(flourish.name)}`, 'ok')
      } else {
        say(targets.length > 0 ? `Set chance 0.78 on ${targets.length} upper stroke(s).` : 'No upper strokes or flourish found.', 'ok')
        await refresh()
      }
    } finally {
      setBusyAction(null)
    }
  }

  const handleAutoPan = async () => {
    const uniqueSounds = [...new Map(strokes.map((s) => [s.soundId, s.name])).entries()]
    if (uniqueSounds.length === 0) {
      say('No tracks in section to pan.', 'err')
      return
    }
    setBusyAction('pan')
    try {
      const sideSpread = [-0.5, 0.5, -0.32, 0.32, -0.68, 0.68]
      let sideIdx = 0
      for (const [soundId, name] of uniqueSounds) {
        const role = inferRoleFromName(name)
        const pan = role === 'Bed' || role === 'Bass' ? (sideIdx % 2 === 0 ? 0.0 : -0.1) : sideSpread[sideIdx++ % sideSpread.length]
        await exec('set_sound_mix', { soundId, pan })
      }
      say(`Auto-panned ${uniqueSounds.length} track(s).`, 'ok')
      await refresh()
    } finally {
      setBusyAction(null)
    }
  }

  const handleInsertBars = async () => {
    setBusyAction('insert')
    try {
      const res = await exec('insert_bars', { afterMarker: markerNumber, bars: 8, crossing: 'keep' })
      say(res.ok ? 'Inserted 8 bars after this section.' : (res.error ?? 'Insert bars failed.'), res.ok ? 'ok' : 'err')
      if (res.ok) await refresh()
    } finally {
      setBusyAction(null)
    }
  }

  const buildContextPayload = useCallback(() => {
    const label = marker.name || `Marker ${markerNumber}`
    return {
      saved_at: new Date().toISOString(),
      marker: { number: markerNumber, id: marker.id, name: label },
      span: { startSec: Number(startSec.toFixed(3)), endSec: Number(endSec.toFixed(3)), durationSec: Number(spanSec.toFixed(3)), bars: spanBars },
      session: { bpm: meta.bpm, bars: meta.bars, key: meta.key, loopLengthSec: meta.loopLengthSec },
      intent: promptInput.trim() || null,
      strokes: strokes.map((s) => {
        const strip = mixMap.get(s.soundId)
        return {
          strokeId: s.strokeId,
          soundId: s.soundId,
          rel_path: s.name,
          role: inferRoleFromName(s.name),
          startSec: s.startSec,
          durationSec: s.durationSec,
          gainDb: s.gainDb,
          ...(s.chance !== undefined ? { chance: s.chance } : {}),
          ...(strip ? { level: strip.level, pan: strip.pan, mute: strip.mute, solo: strip.solo } : {}),
        }
      }),
      listen: listenReadout,
      audit: audit
        ? {
            passes_gates: audit.passes_gates,
            min_bar_dia: audit.min_bar_dia,
            low250_share: audit.low250_share,
            corr: audit.corr,
            peak: audit.peak,
            advice: audit.advice,
          }
        : null,
    }
  }, [marker, markerNumber, startSec, endSec, spanSec, spanBars, meta, promptInput, strokes, mixMap, listenReadout, audit])

  const buildContextMarkdown = useCallback(() => {
    const payload = buildContextPayload()
    const intent = promptInput.trim() || 'Improve balance, movement, and cohesion inside this section while staying in D minor @ 84 BPM (zero brass).'
    return [
      `## Ambient Town Section Context — #${markerNumber} ${marker.name || 'Section'}`,
      `- Span: \`${payload.span.startSec}s – ${payload.span.endSec}s\` (${payload.span.bars} bars @ ${meta.bpm} BPM, key ${meta.key})`,
      `- Task: ${intent}`,
      '',
      '```json',
      JSON.stringify(payload, null, 2),
      '```',
    ].join('\n')
  }, [buildContextPayload, promptInput, markerNumber, marker.name, meta.bpm, meta.key])

  const handleCopyContext = async () => {
    const ok = await copyText(buildContextMarkdown())
    if (ok) {
      setCopiedFlag(true)
      say('Copied MCP section context to clipboard.', 'ok')
      setTimeout(() => setCopiedFlag(false), 1800)
    } else {
      say('Clipboard copy failed.', 'err')
    }
  }

  const handlePinContext = async () => {
    setBusyAction('pin')
    try {
      const res = await fetch(`${mintUrl}/api/section/context`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildContextPayload()),
      })
      const json = (await res.json()) as { ok: boolean; path?: string; error?: string }
      if (!res.ok || !json.ok) {
        say(json.error ?? `Pin HTTP ${res.status}`, 'err')
        return
      }
      say(`Pinned active_section_context.json for MCP.`, 'ok')
    } catch (err) {
      say(`Pin failed (${err instanceof Error ? err.message : String(err)}).`, 'err')
    } finally {
      setBusyAction(null)
    }
  }

  const handleAskAgent = () => {
    if (!context.agentWindow?.server?.available) return
    context.agentWindow.setOpen(true)
    context.agentWindow.send(buildContextMarkdown())
    onClose()
  }

  const mcpConnected = context.outsideAgent?.status === 'connected'
  const mcpLabel = mcpConnected
    ? `MCP: ${(context.outsideAgent?.agents ?? []).join(', ') || 'connected'}`
    : 'MCP: local'

  const node = (
    <div
      ref={rootRef}
      role="dialog"
      aria-label={`Section ${markerNumber} context`}
      className="al-marker-popover"
      style={style}
      data-testid="marker-section-popover"
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="al-mp-head">
        <div className="min-w-0 flex-1">
          <div className="truncate font-mono text-[11px] font-semibold text-al-text">
            #{markerNumber} {marker.name || 'Section'}
          </div>
          <div className="font-mono text-[9px] text-al-muted">
            {formatTime(startSec)}–{formatTime(endSec)} · {spanBars} bars · {Math.round(meta.bpm)} BPM · {meta.key}
          </div>
        </div>
        <span
          className={`shrink-0 rounded-sm border px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-wider ${
            mcpConnected ? 'border-al-accent/60 bg-al-accent/15 text-al-accent' : 'border-al-border text-al-dim'
          }`}
        >
          {mcpLabel}
        </span>
        <button
          type="button"
          className="al-mp-iconbtn"
          onClick={() => void refresh()}
          title="Refresh section tracks"
          aria-label="Refresh section tracks"
          data-testid="mp-refresh"
          {...infoProps('Refresh section', 'Re-reads strokes, mixer levels, and loop brace state inside this marker span.')}
        >
          ↻
        </button>
        <button
          type="button"
          className="al-mp-iconbtn"
          onClick={onClose}
          title="Close section popover"
          aria-label="Close section popover"
          data-testid="mp-close"
          {...infoProps('Close popover', 'Closes this marker section context panel.')}
        >
          ×
        </button>
      </div>

      {/* Active tracks list */}
      <div className="al-mp-section">
        <div className="flex items-center justify-between font-mono text-[9px] uppercase tracking-wider text-al-dim">
          <span>Active tracks ({strokes.length})</span>
          {loading && <span>Syncing…</span>}
        </div>
        {strokes.length === 0 ? (
          <div className="py-1 font-mono text-[9px] text-al-dim">
            Empty section — click + Suggest Next or Mint Variation to populate.
          </div>
        ) : (
          <div className="al-mp-tracks">
            {strokes.map((st) => {
              const strip = mixMap.get(st.soundId)
              return (
                <div key={st.strokeId} className="al-mp-track-row">
                  <span className="truncate font-mono text-[9px] text-al-text" title={st.name}>
                    {shortStemLabel(st.name)}
                  </span>
                  <span className="shrink-0 font-mono text-[8px] text-al-dim">
                    {st.gainDb !== 0 ? `${st.gainDb > 0 ? '+' : ''}${st.gainDb.toFixed(1)}dB ` : ''}
                    {strip ? formatPan(strip.pan) : 'C'}
                    {st.chance !== undefined && st.chance < 1 ? ` · ${Math.round(st.chance * 100)}%` : ''}
                  </span>
                  <button
                    type="button"
                    className="al-mp-mini"
                    onClick={() => void exec('select_stroke', { strokeId: st.strokeId })}
                    title="Select stroke"
                    {...infoProps('Select stroke', 'Selects this stroke on the timeline field.')}
                  >
                    Sel
                  </button>
                  <button
                    type="button"
                    className={`al-mp-mini ${strip?.solo ? 'al-mp-mini--on' : ''}`}
                    onClick={async () => {
                      await exec('set_sound_mix', { soundId: st.soundId, solo: !(strip?.solo ?? false) })
                      await refresh()
                    }}
                    title="Toggle solo"
                    {...infoProps('Solo sound', 'Solos or un-solos this sound channel in the mixer.')}
                  >
                    S
                  </button>
                  <button
                    type="button"
                    className={`al-mp-mini ${strip?.mute ? 'al-mp-mini--on' : ''}`}
                    onClick={async () => {
                      await exec('set_sound_mix', { soundId: st.soundId, mute: !(strip?.mute ?? false) })
                      await refresh()
                    }}
                    title="Toggle mute"
                    {...infoProps('Mute sound', 'Mutes or un-mutes this sound channel in the mixer.')}
                  >
                    M
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Row 1: Focus & Ears */}
      <div className="al-mp-section">
        <div className="al-mp-row">
          <button
            type="button"
            className={`al-mp-btn ${isLoopingThis ? 'al-mp-btn--on' : ''}`}
            disabled={busyAction !== null}
            onClick={() => void handleToggleLoop()}
            data-testid="mp-loop"
            {...infoProps('Loop section', 'Sets the loop brace around this marker span and plays from its start, or resets to the whole piece.')}
          >
            {isLoopingThis ? 'Unloop' : 'Loop Section'}
          </button>
          <button
            type="button"
            className="al-mp-btn"
            disabled={busyAction !== null}
            onClick={() => void handleSelectSpan()}
            data-testid="mp-select-span"
            {...infoProps('Select span', 'Selects the time span of every stroke inside this marker section.')}
          >
            Select Span
          </button>
          <button
            type="button"
            className="al-mp-btn"
            disabled={busyAction !== null}
            onClick={() => void handleListen()}
            data-testid="mp-listen"
            {...infoProps('Listen to section', 'Plays up to 4 seconds of this marker section and measures loudness, peak, brightness, stereo width, and top pitch.')}
          >
            {busyAction === 'listen' ? 'Listening…' : 'Listen (4s)'}
          </button>
        </div>
        {listenReadout && (
          <div className="al-mp-readout">
            {listenReadout.silent ? (
              <span>Silent stretch ({listenReadout.seconds}s)</span>
            ) : (
              <>
                <span>LUFS {listenReadout.lufs?.toFixed(1) ?? '—'}</span>
                <span>Peak {listenReadout.peakDb?.toFixed(1) ?? '—'}dB</span>
                <span>{listenReadout.brightnessHz ? `${Math.round(listenReadout.brightnessHz)}Hz` : '—'}</span>
                <span>Corr {listenReadout.correlation?.toFixed(2) ?? '—'}</span>
                {listenReadout.topTone && <span>Tone {listenReadout.topTone}</span>}
              </>
            )}
          </div>
        )}
      </div>

      {/* Row 2: Song-Harness AI & Recommender */}
      <div className="al-mp-section">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[9px] uppercase tracking-wider text-al-dim">Song-Harness</span>
          <label
            className="flex cursor-pointer items-center gap-1 font-mono text-[9px] text-al-muted"
            {...infoProps('Ghost proposals', 'When checked, suggested or minted stems appear as interactive ghost strokes you paint over to keep or erase to drop.')}
          >
            <input
              type="checkbox"
              checked={ghostMode}
              onChange={(e) => setGhostMode(e.target.checked)}
              aria-label="Ghost proposals"
            />
            Ghost proposals
          </label>
        </div>
        <div className="al-mp-row">
          <button
            type="button"
            className="al-mp-btn"
            disabled={busyAction !== null}
            onClick={() => void handleAudit()}
            data-testid="mp-audit"
            {...infoProps('4-Gate Audit', 'Checks this section’s active catalog stems for diatonic harmony, <250Hz mud, stereo correlation, peak headroom, and melodic register clashes.')}
          >
            {busyAction === 'audit' ? 'Auditing…' : '4-Gate Audit'}
          </button>
          <button
            type="button"
            className="al-mp-btn"
            disabled={busyAction !== null}
            onClick={() => void handleRecommend()}
            data-testid="mp-recommend"
            {...infoProps('Suggest next stem', 'Asks the local song-harness recommender for the top 4 gate-verified stems that complement this section.')}
          >
            {busyAction === 'recommend' ? 'Scanning…' : '+ Suggest Next'}
          </button>
          <button
            type="button"
            className="al-mp-btn al-mp-btn--accent"
            disabled={busyAction !== null}
            onClick={() => void handleMintVariation()}
            data-testid="mp-mint"
            {...infoProps('Mint variation', 'Mints a fresh ABC-Remixer (4-gram <= 0.10) non-brass counter-layer on m4.local tailored to this section’s album and harmony.')}
          >
            {busyAction === 'mint' ? 'Minting…' : 'Mint Variation'}
          </button>
        </div>

        {mintJob && (
          <div className="mt-1">
            <div className="mb-0.5 flex justify-between font-mono text-[8px] text-al-muted">
              <span className="truncate">{mintJob.stage}</span>
              <span>{Math.round(mintJob.percent)}%</span>
            </div>
            <div className="h-1 w-full overflow-hidden bg-al-sunken">
              <div className="h-full bg-al-accent transition-all" style={{ width: `${Math.min(100, Math.max(2, mintJob.percent))}%` }} />
            </div>
          </div>
        )}

        {audit && (
          <div className="al-mp-audit">
            <div className="flex flex-wrap items-center gap-1 font-mono text-[8px]">
              <span className={`px-1 py-0.5 ${audit.passes_gates ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'}`}>
                {audit.passes_gates ? 'PASS' : 'WARN'}
              </span>
              <span>Dia {(audit.min_bar_dia * 100).toFixed(0)}%</span>
              <span>&lt;250Hz {(audit.low250_share * 100).toFixed(0)}%</span>
              <span>Corr {audit.corr.toFixed(2)}</span>
              <span>Pk {audit.peak.toFixed(2)}</span>
              <span className={audit.register_collisions.length > 0 ? 'text-amber-300' : 'text-emerald-300'}>
                {audit.register_collisions.length > 0 ? `${audit.register_collisions.length} Clash` : 'Reg OK'}
              </span>
            </div>
            {audit.advice.length > 0 && (
              <div className="mt-0.5 font-mono text-[8px] leading-tight text-al-muted">
                {audit.advice[0]}
              </div>
            )}
          </div>
        )}

        {recs && (
          <div className="al-mp-recs">
            <div className="flex items-center justify-between gap-2 font-mono text-[8px] uppercase text-al-dim">
              <span>Recommendations ({recsCompat})</span>
              {recModelMeta && (
                <span className="truncate normal-case text-al-muted" data-testid="mp-model-meta">
                  {recModelMeta.ranker_loaded
                    ? `Newman MLP (${recModelMeta.train_albums ?? 0} alb · T3 ${Math.round((recModelMeta.val_top3_acc ?? 0) * 100)}%)`
                    : 'Heuristic + Physics'}
                  {` · Taste: ${recModelMeta.taste_votes ?? 0} votes`}
                </span>
              )}
            </div>
            {recs.length === 0 ? (
              <div className="font-mono text-[8px] text-al-dim">No additional gate-passing picks found.</div>
            ) : (
              recs.map((rec) => {
                const vote = votedMap[rec.rel_path]
                const p = rec.parts
                const tastePct = p?.taste_adj !== undefined ? Math.round(p.taste_adj * 100) : 0
                return (
                  <div
                    key={rec.rel_path}
                    className={`al-mp-rec-card ${vote === -1 ? 'opacity-55' : ''}`}
                    data-testid="mp-rec-card"
                  >
                    <div className="al-mp-rec-row">
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-mono text-[9px] text-al-text" title={rec.rel_path}>
                          [{rec.role}] {shortStemLabel(rec.rel_path)}
                        </div>
                        <div className="truncate font-mono text-[8px] text-al-dim" title={rec.why}>
                          {rec.why}
                        </div>
                      </div>
                      <button
                        type="button"
                        className={`al-mp-mini ${vote === 1 ? 'al-mp-mini--like' : ''}`}
                        data-testid="mp-rec-like"
                        onClick={() => void sendTasteFeedback(rec.rel_path, 1, 'thumbs_up')}
                        {...infoProps('Like suggestion', 'Upvotes this stem for similar sections to train your personal taste model.')}
                      >
                        👍
                      </button>
                      <button
                        type="button"
                        className={`al-mp-mini ${vote === -1 ? 'al-mp-mini--dislike' : ''}`}
                        data-testid="mp-rec-dislike"
                        onClick={() => void sendTasteFeedback(rec.rel_path, -1, 'thumbs_down')}
                        {...infoProps('Skip suggestion', 'Downvotes this stem for similar sections so future picks adapt to your ears.')}
                      >
                        👎
                      </button>
                      <button
                        type="button"
                        className="al-mp-mini"
                        onClick={() => void placeStemInSection(rec.rel_path, rec.why, { asGhost: true })}
                        {...infoProps('Propose as ghost', 'Drops this recommended stem as a ghost proposal inside this marker span.')}
                      >
                        Ghost
                      </button>
                      <button
                        type="button"
                        className="al-mp-mini al-mp-mini--on"
                        onClick={async () => {
                          const ok = await placeStemInSection(rec.rel_path, rec.why, { asGhost: false })
                          if (ok) void sendTasteFeedback(rec.rel_path, 1, 'paint')
                        }}
                        {...infoProps('Paint stem', 'Paints this recommended stem directly into this marker span and logs a soft keep vote.')}
                      >
                        Paint
                      </button>
                    </div>
                    {p && (
                      <div className="al-mp-pills" data-testid="mp-rec-pills">
                        {p.newman_mlp !== undefined && <span className="al-mp-pill">MLP {Math.round(p.newman_mlp * 100)}%</span>}
                        {p.band_fill !== undefined && <span className="al-mp-pill">Band {Math.round(p.band_fill * 100)}%</span>}
                        {p.arc_fit !== undefined && <span className="al-mp-pill">Arc {Math.round(p.arc_fit * 100)}%</span>}
                        {p.dm_dia !== undefined && <span className="al-mp-pill">Dia {Math.round(p.dm_dia * 100)}%</span>}
                        {Math.abs(tastePct) >= 1 && (
                          <span className={`al-mp-pill ${tastePct > 0 ? 'al-mp-pill--pos' : 'al-mp-pill--neg'}`}>
                            Taste {tastePct > 0 ? '+' : ''}{tastePct}%
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )
              })
            )}
            {rejectedSample.length > 0 && (
              <div className="mt-0.5">
                <button
                  type="button"
                  className="al-mp-veto-toggle"
                  data-testid="mp-veto-toggle"
                  onClick={() => setShowVetoed((v) => !v)}
                  {...infoProps('Toggle vetoed stems', 'Shows or hides candidate stems rejected by the 4-gate physics checks (harmony, mud, phase, headroom).')}
                >
                  {showVetoed ? 'Hide' : 'Show'} vetoed by 4-Gate Physics ({rejectedCount || rejectedSample.length})
                </button>
                {showVetoed && (
                  <div className="al-mp-veto-list" data-testid="mp-veto-list">
                    {rejectedSample.map((rj) => (
                      <div key={rj.rel_path} className="al-mp-veto-row">
                        <span className="truncate font-mono text-[8px] text-al-muted" title={rj.rel_path}>
                          [{rj.role}] {shortStemLabel(rj.rel_path)}
                        </span>
                        <span className="shrink-0 font-mono text-[8px] text-amber-300">
                          {rj.rejected_reasons.join(', ')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Row 3: Musical Section Transforms */}
      <div className="al-mp-section">
        <div className="al-mp-row">
          <button
            type="button"
            className="al-mp-btn"
            disabled={busyAction !== null}
            onClick={() => void handleBreathDrop()}
            data-testid="mp-breath"
            {...infoProps('Breath drop', 'Pulls upper non-bed strokes in this section down by 3 dB with soft 1.5s fade-in and 2.0s fade-out (one undo step).')}
          >
            Breath Drop
          </button>
          <button
            type="button"
            className="al-mp-btn"
            disabled={busyAction !== null}
            onClick={() => void handleLivingSwell()}
            data-testid="mp-swell"
            {...infoProps('Living swell', 'Adds 78% generative chance to upper layers and inserts a Harp Gliss or Reverse transition leading into the next marker.')}
          >
            Living Swell
          </button>
          <button
            type="button"
            className="al-mp-btn"
            disabled={busyAction !== null}
            onClick={() => void handleAutoPan()}
            data-testid="mp-autopan"
            {...infoProps('Auto-pan', 'Keeps beds and bass near center and fans counter-layers symmetrically across the stereo field.')}
          >
            Auto-Pan
          </button>
          <button
            type="button"
            className="al-mp-btn al-mp-btn--accent"
            disabled={busyAction !== null}
            onClick={() => void handleInsertBars()}
            data-testid="mp-insert-bars"
            {...infoProps('Insert 8 bars', 'Inserts 8 empty bars right after this marker section in one undo step, shifting later strokes and markers forward.')}
          >
            +8 Bars
          </button>
        </div>
      </div>

      {/* Row 4: MCP Agent Context Handoff */}
      <div className="al-mp-section border-b-0">
        <div className="mb-1 flex flex-wrap gap-1">
          {INTENT_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              className="al-mp-chip"
              onClick={() => setPromptInput(chip)}
              {...infoProps(`Intent: ${chip}`, `Fills the MCP section prompt with "${chip}".`)}
            >
              {chip}
            </button>
          ))}
        </div>
        <input
          type="text"
          className="al-mp-input"
          value={promptInput}
          onChange={(e) => setPromptInput(e.target.value)}
          placeholder="Ask MCP agent about this section…"
          aria-label="MCP section prompt"
          data-testid="mp-prompt-input"
          {...infoProps('MCP section prompt', 'Optional note included when copying or pinning this marker’s context packet for an MCP agent.')}
        />
        <div className="al-mp-row mt-1.5">
          <button
            type="button"
            className="al-mp-btn"
            onClick={() => void handleCopyContext()}
            data-testid="mp-copy-mcp"
            {...infoProps('Copy MCP context', 'Copies a structured Markdown and JSON snapshot of this marker span, its tracks, mix levels, listen metrics, and audit to the clipboard.')}
          >
            {copiedFlag ? 'Copied!' : 'Copy MCP Context'}
          </button>
          <button
            type="button"
            className="al-mp-btn"
            disabled={busyAction !== null}
            onClick={() => void handlePinContext()}
            data-testid="mp-pin-mcp"
            {...infoProps('Pin for MCP', 'Saves this marker’s JSON context packet to _sessions/active_section_context.json on disk for external MCP agents to read.')}
          >
            Pin for MCP
          </button>
          {context.agentWindow?.server?.available && (
            <button
              type="button"
              className="al-mp-btn al-mp-btn--accent"
              onClick={handleAskAgent}
              data-testid="mp-ask-agent"
              {...infoProps('Ask Agent', 'Opens the built-in Agent window and sends this section’s context packet as your prompt.')}
            >
              Ask Agent
            </button>
          )}
        </div>
      </div>

      {statusMsg && (
        <div
          className={`al-mp-status ${
            statusTone === 'ok' ? 'text-emerald-300' : statusTone === 'err' ? 'text-al-danger' : 'text-al-muted'
          }`}
          data-testid="mp-status"
        >
          {statusMsg}
        </div>
      )}
    </div>
  )

  const portalTarget =
    typeof document !== 'undefined'
      ? (document.querySelector('.workstation-shell') ?? document.body)
      : null
  if (!portalTarget) return null
  return createPortal(node, portalTarget)
}
