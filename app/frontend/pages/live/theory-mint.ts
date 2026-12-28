// Lightweight bridge client for on-demand KONTRA stem minting via the local
// song-harness server (http://127.0.0.1:8799/api/theory_mint).

import type { TheoryRole } from '@/audio/theory-direction'

export const KONTRA_MINT_URL_KEY = 'ambient-live.kontra-mint-url'
export const DEFAULT_KONTRA_MINT_URL = 'http://127.0.0.1:8799/api/theory_mint'

export interface KontraMintRequest {
  album: string
  role: TheoryRole
  mode: string
  pedal: string
  endpoint?: string
}

export interface KontraMintResult {
  ok: boolean
  message: string
  path?: string
  status?: string
}

export function readKontraMintUrl(): string {
  try {
    const saved = globalThis.localStorage?.getItem(KONTRA_MINT_URL_KEY)
    if (saved && /^https?:\/\//.test(saved)) return saved
  } catch {
    // storage unavailable
  }
  return DEFAULT_KONTRA_MINT_URL
}

export async function requestKontraRoleMint(req: KontraMintRequest): Promise<KontraMintResult> {
  const endpoint = req.endpoint ?? readKontraMintUrl()
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        album: req.album,
        role: req.role,
        mode: req.mode,
        pedal: req.pedal,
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
        message: data.error ?? data.message ?? `Mint failed (HTTP ${response.status}).`,
      }
    }
    return {
      ok: true,
      message: data.message ?? `Queued KONTRA mint for ${req.role} (${req.mode}).`,
      path: data.path,
      status: data.status,
    }
  } catch {
    return {
      ok: false,
      message: 'Start song-harness server (:8799) to mint KONTRA stems.',
    }
  }
}
