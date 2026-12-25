import type { StorageLike } from '@kieranklaassen/live-mix'
import { infoProps } from '@kieranklaassen/live-mix/react'

/** The colour schemes, each a grid theme of the live-mix kit (`data-lm-theme`). */
export const SCHEMES = [
  { scheme: 'graphite', label: 'Graphite' },
  { scheme: 'paper', label: 'Paper' },
  { scheme: 'water', label: 'Water' },
  { scheme: 'dusk', label: 'Dusk' },
  { scheme: 'night', label: 'Night' },
  { scheme: 'sand', label: 'Sand' },
  { scheme: 'groovebox', label: 'Groovebox' },
  { scheme: 'chalk', label: 'Chalk' },
  { scheme: 'mist', label: 'Mist' },
  { scheme: 'iris', label: 'Iris' },
] as const

export type Scheme = (typeof SCHEMES)[number]['scheme']

export const DEFAULT_SCHEME: Scheme = 'graphite'

/** What the info view says each scheme looks like. */
const SCHEME_INFO: Record<Scheme, string> = {
  graphite: 'Draws the whole page dark, in neutral greys.',
  paper: 'Draws the whole page light: dark ink on off-white, for a bright room.',
  water: 'Draws the whole page dark, in deep sea greens.',
  dusk: 'Draws the whole page dark, in indigo greys with a peach accent, like the sky after sunset.',
  night: 'Draws the whole page near black with a dim amber accent, for a dark room late at night.',
  sand: 'Draws the whole page light and warm: brown ink on oat, with a terracotta accent.',
  groovebox: 'Draws the whole page like a hardware groovebox: a warm grey body, black ink and an orange accent.',
  chalk: 'Draws the whole page white, with black ink and one blue accent.',
  mist: 'Draws the whole page light and cool: slate ink on off-white, with a lavender accent.',
  iris: 'Draws the whole page near black, in blue-black charcoal with hairline borders and a lavender accent.',
}
export const SCHEME_STORAGE_KEY = 'ambient-live.scheme'

export function isScheme(value: unknown): value is Scheme {
  return SCHEMES.some((entry) => entry.scheme === value)
}

export function readStoredScheme(storage: StorageLike | null): Scheme {
  try {
    const stored = storage?.getItem(SCHEME_STORAGE_KEY)
    return isScheme(stored) ? stored : DEFAULT_SCHEME
  } catch {
    return DEFAULT_SCHEME
  }
}

export function storeScheme(storage: StorageLike | null, scheme: Scheme): void {
  try {
    storage?.setItem(SCHEME_STORAGE_KEY, scheme)
  } catch {
    // Storage full or blocked: the scheme holds for this visit only.
  }
}

interface SchemeSwitchProps {
  scheme: Scheme
  onSchemeChange: (scheme: Scheme) => void
  className?: string
}

/** The schemes as rows of three cells, each cell one row high and a third of the row wide; it sits in the Look section of the settings. */
export default function SchemeSwitch({ scheme, onSchemeChange, className = '' }: SchemeSwitchProps) {
  return (
    <div
      className={`grid grid-cols-3 ${className}`}
      role="radiogroup"
      aria-label="Colour scheme"
      {...infoProps('Colour scheme', 'Ten sets of colours for the whole page, five dark and five light. The lit one is in use.')}
    >
      {SCHEMES.map((entry) => (
        <button
          key={entry.scheme}
          type="button"
          role="radio"
          aria-checked={scheme === entry.scheme}
          onClick={() => onSchemeChange(entry.scheme)}
          className={`al-cell h-5 border-b border-al-border nth-[3n]:border-r-0 ${scheme === entry.scheme ? 'al-cell--on' : ''}`}
          data-testid={`scheme-${entry.scheme}`}
          {...infoProps(
            entry.label,
            `${SCHEME_INFO[entry.scheme]}${scheme === entry.scheme ? ' In use now.' : ''}`,
          )}
        >
          {entry.label}
        </button>
      ))}
    </div>
  )
}
