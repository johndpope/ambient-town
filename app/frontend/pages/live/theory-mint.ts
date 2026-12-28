// Lightweight bridge client for syncing Ambient Town's Theory-First state
// into song-harness and minting real KONTRA stems on demand
// (http://127.0.0.1:8799/api/theory_direction & /api/theory_mint).

import type {
  AstraDirectionDocument,
  TheoryDensity,
  TheoryMood,
  TheoryMotion,
  TheoryRole,
} from '@/audio/theory-direction'

export const KONTRA_MINT_URL_KEY = 'ambient-live.kontra-mint-url'
export const DEFAULT_KONTRA_MINT_URL = 'http://127.0.0.1:8799/api/theory_mint'

export interface TheorySyncPayload {
  album: string
  mode: string
  pedal: string
  density?: TheoryDensity
  mood?: TheoryMood
  motion?: TheoryMotion
  progression?: readonly string[]
  bpm?: number
  seed?: number
  direction?: AstraDirectionDocument
  endpoint?: string
}

export interface KontraMintRequest extends TheorySyncPayload {
  role: TheoryRole
  nBars?: number
  saveOverride?: boolean
  onProgress?: (status: string) => void
}

export interface KontraMintResult {
  ok: boolean
  message: string
  path?: string
  status?: string
  jobId?: string
  wavUrl?: string
  midiUrl?: string
  nkiLabel?: string
  noteCount?: number
  voiceLeadingJump?: number
}

export function readKontraMintUrl(): string {
  try {
    const saved = globalThis.localStorage?.getItem(KONTRA_MINT_URL_KEY)
    if (saved && /^https?:\/\//.test(saved)) return saved
  } catch {
    // storage unavailable
  }
  const host = globalThis.location?.hostname
  if (host && host !== 'localhost' && host !== '127.0.0.1' && host !== '::1') {
    return `http://${host}:8799/api/theory_mint`
  }
  return DEFAULT_KONTRA_MINT_URL
}

function originOf(url: string): string {
  try {
    return new URL(url).origin
  } catch {
    return 'http://127.0.0.1:8799'
  }
}

export async function syncTheoryDirectionToHarness(req: TheorySyncPayload): Promise<KontraMintResult> {
  const mintUrl = req.endpoint ?? readKontraMintUrl()
  const endpoint = `${originOf(mintUrl)}/api/theory_direction`
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        album: req.album,
        mode: req.mode,
        pedal: req.pedal,
        density: req.density,
        mood: req.mood,
        motion: req.motion,
        progression: req.progression,
        bpm: req.bpm,
        seed: req.seed,
        direction: req.direction,
      }),
    })
    const data = (await response.json().catch(() => ({}))) as {
      ok?: boolean
      message?: string
      error?: string
      path?: string
      status?: string
    }
    if (!response.ok || data.ok === false) {
      return {
        ok: false,
        message: data.error ?? data.message ?? `Sync failed (HTTP ${response.status}).`,
      }
    }
    return {
      ok: true,
      message: data.message ?? `Synced live theory direction for ${req.album}.`,
      path: data.path,
      status: data.status ?? 'synced',
    }
  } catch {
    return {
      ok: false,
      message: 'Start song-harness server (:8799) to sync theory direction.',
    }
  }
}

export async function requestKontraRoleMint(req: KontraMintRequest): Promise<KontraMintResult> {
  const endpoint = req.endpoint ?? readKontraMintUrl()
  const origin = originOf(endpoint)
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        album: req.album,
        role: req.role,
        mode: req.mode,
        pedal: req.pedal,
        density: req.density,
        mood: req.mood,
        motion: req.motion,
        progression: req.progression,
        bpm: req.bpm,
        n_bars: req.nBars ?? 4,
        seed: req.seed ?? 0,
        unique: true,
        direction: req.direction,
        save_override: req.saveOverride ?? true,
      }),
    })
    const data = (await response.json().catch(() => ({}))) as {
      ok?: boolean
      message?: string
      error?: string
      path?: string
      status?: string
      job_id?: string
      poll_url?: string
      wav_url?: string
      midi_url?: string
      nki_label?: string
      note_count?: number
      voice_leading_jump?: number
    }
    if (!response.ok || data.ok === false) {
      return {
        ok: false,
        message: data.error ?? data.message ?? `Mint failed (HTTP ${response.status}).`,
      }
    }

    if (data.status === 'rendering' && data.job_id) {
      const pollUrl = data.poll_url?.startsWith('http')
        ? data.poll_url
        : `${origin}${data.poll_url ?? `/api/theory_mint/${data.job_id}`}`
      req.onProgress?.(data.message ?? `Rendering ${req.role} via KONTRA…`)
      for (let attempt = 0; attempt < 60; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 1500))
        const pollResp = await fetch(pollUrl)
        const job = (await pollResp.json().catch(() => ({}))) as typeof data
        if (!pollResp.ok || job.ok === false || job.status === 'error') {
          return {
            ok: false,
            jobId: data.job_id,
            status: 'error',
            message: job.error ?? job.message ?? 'KONTRA render failed.',
          }
        }
        if (job.status === 'done') {
          return {
            ok: true,
            jobId: data.job_id,
            status: 'done',
            message: job.message ?? `Rendered ${req.role} via KONTRA (${req.mode}).`,
            wavUrl: job.wav_url,
            midiUrl: job.midi_url,
            nkiLabel: job.nki_label,
            noteCount: job.note_count,
            voiceLeadingJump: job.voice_leading_jump,
          }
        }
        req.onProgress?.(job.message ?? `Rendering ${req.role} via KONTRA…`)
      }
      return {
        ok: true,
        jobId: data.job_id,
        status: 'rendering',
        message: `Still rendering ${req.role} (job ${data.job_id}).`,
      }
    }

    return {
      ok: true,
      message: data.message ?? `Queued KONTRA mint for ${req.role} (${req.mode}).`,
      path: data.path,
      status: data.status,
      jobId: data.job_id,
      wavUrl: data.wav_url,
      midiUrl: data.midi_url,
      nkiLabel: data.nki_label,
      noteCount: data.note_count,
      voiceLeadingJump: data.voice_leading_jump,
    }
  } catch {
    return {
      ok: false,
      message: 'Start song-harness server (:8799) to mint KONTRA stems.',
    }
  }
}
