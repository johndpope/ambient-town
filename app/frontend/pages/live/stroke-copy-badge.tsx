import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'

import { strokeSize } from './timeline-clip'
import type { SampleRegion } from './timeline-model'

/** Compact `#xxxx` identifier from the last 4 alphanumeric characters of a stroke UUID. */
export function shortStrokeCode(id: string): string {
  const alnum = id.replace(/[^a-zA-Z0-9]/g, '').toLowerCase()
  const tail = alnum.slice(-4) || '0000'
  return `#${tail}`
}

/** Compact single-line MCP context snippet ready to paste into chat for targeted fixes. */
export function formatStrokeMcpContext(clip: SampleRegion): string {
  const code = shortStrokeCode(clip.id)
  const endSec = clip.startSec + clip.durationSec
  const parts = [
    code,
    `strokeId="${clip.id}"`,
    `soundId=${clip.sampleId}`,
    `"${clip.name}"`,
    `${clip.startSec.toFixed(2)}s-${endSec.toFixed(2)}s (${clip.durationSec.toFixed(2)}s)`,
    `row=${clip.row} rows=${clip.rows} gainDb=${Number(clip.gainDb.toFixed(2))}`,
  ]
  if (clip.muted) parts.push('muted=true')
  if (clip.chance < 1) parts.push(`chance=${Number(clip.chance.toFixed(2))}`)
  return parts.join(' · ')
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

interface StrokeCopyBadgeProps {
  clip: SampleRegion
  pxPerSec: number
  rowPx: number
}

/** Hover-only `#xxxx` context-code pill with a 1-click copy icon anchored top-right of a stroke cell. */
export function StrokeCopyBadge({ clip, pxPerSec, rowPx }: StrokeCopyBadgeProps) {
  const { width, height } = strokeSize(clip, pxPerSec, rowPx)
  const code = shortStrokeCode(clip.id)
  const [copied, setCopied] = useState(false)
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    setCopied(false)
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    }
  }, [clip.id])

  async function handleCopy(event: ReactMouseEvent<HTMLButtonElement>) {
    event.stopPropagation()
    event.preventDefault()
    const ok = await copyText(formatStrokeMcpContext(clip))
    if (ok) {
      setCopied(true)
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
      timerRef.current = window.setTimeout(() => setCopied(false), 1400)
    }
  }

  return (
    <div
      className="pointer-events-none absolute z-[6]"
      style={{ left: clip.startSec * pxPerSec, top: clip.row * rowPx, width, height }}
      data-testid="stroke-copy-badge-wrap"
      data-for={clip.id}
    >
      <button
        type="button"
        data-region={clip.id}
        data-testid="stroke-copy-badge"
        className={`al-stroke-copy-badge pointer-events-auto${copied ? ' is-copied' : ''}`}
        title={`Copy MCP target context for ${code}`}
        aria-label={`Copy MCP target context for ${code}`}
        onPointerDown={(event) => event.stopPropagation()}
        onPointerUp={(event) => event.stopPropagation()}
        onMouseDown={(event) => event.stopPropagation()}
        onDoubleClick={(event) => event.stopPropagation()}
        onClick={handleCopy}
      >
        <span className="al-stroke-copy-code">{copied ? `✓ ${code}` : code}</span>
        {!copied && (
          <svg
            aria-hidden="true"
            width="10"
            height="10"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
            <path d="M10.5 5.5V4A1.5 1.5 0 0 0 9 2.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5" />
          </svg>
        )}
      </button>
    </div>
  )
}
