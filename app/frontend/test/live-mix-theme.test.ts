// The live-mix React kit is themed through `--lm-*` custom properties, and its
// stylesheet sets every one per grid theme on `[data-lm-theme]`. The
// workstation shell carries that attribute (one of the nine schemes) and
// `.workstation-shell` maps the app's own `al-*` palette FROM those tokens, so
// the shell's chrome follows whichever kit theme is active. The `@theme`
// defaults are graphite, for the pages outside the shell.

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

import { LM_TOKENS, themes, type LiveMixToken } from '@kieranklaassen/live-mix/react'

import { DEFAULT_SCHEME, SCHEMES } from '../pages/live/scheme-switch'

const here = dirname(fileURLToPath(import.meta.url))
const css = readFileSync(join(here, '../entrypoints/application.css'), 'utf8')
const kitCss = readFileSync(
  join(here, '../../../node_modules/@kieranklaassen/live-mix/dist/react/styles.css'),
  'utf8',
)

function block(selector: string, source: string = css): string {
  const escaped = selector.replace(/[.@[\]'=]/g, '\\$&')
  const match = new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(source)
  if (!match) throw new Error(`no ${selector} block`)
  return match[1]
}

function declarations(body: string): Map<string, string> {
  const found = new Map<string, string>()
  for (const [, name, value] of body.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)) {
    found.set(name, value.trim())
  }
  return found
}

const isToken = (name: string): name is LiveMixToken =>
  (LM_TOKENS as readonly string[]).includes(name)

/**
 * The kit also derives tokens from a theme's own (`--lm-bar`, `--lm-pane`,
 * `--lm-edge` and the rest of its grounds and shades): one formula in its
 * stylesheet for every theme, so they are not in `LM_TOKENS`.
 */
const kitDeclares = new Set([...kitCss.matchAll(/--lm-([a-z0-9-]+)\s*:/g)].map(([, token]) => token))

const palette = declarations(block('@theme'))
const shell = declarations(block('.workstation-shell'))
const alNames = [...palette.keys()].filter((name) => name.startsWith('--color-al-'))

/** The kit token each shell declaration reads, or undefined when it is not a plain `var(--lm-…)`. */
const tokenOf = (value: string): string | undefined => /^var\(--lm-([a-z0-9-]+)\)$/.exec(value)?.[1]

/**
 * `al-*` names the shell block leaves alone: the piano keys are the one colour
 * pair the kit has no token for, so each theme sets them in its own block.
 */
const PER_THEME = ['--color-al-key-white', '--color-al-key-black']

describe('application.css live-mix theme', () => {
  it('imports the kit stylesheet', () => {
    expect(css).toMatch(/@import '@kieranklaassen\/live-mix\/react\/styles\.css';/)
  })

  it('maps every al-* colour on the shell from a kit token that exists', () => {
    expect(shell.size).toBeGreaterThan(0)
    for (const [name, value] of shell) {
      expect(name, `${name} should be an al-* colour`).toMatch(/^--color-al-[a-z-]+$/)
      const token = tokenOf(value)
      expect(token, `${name} should read a kit token, got ${value}`).toBeDefined()
      expect(isToken(token!), `--lm-${token} read by ${name}`).toBe(true)
    }
  })

  it('declares no --lm-* token itself: the kit stylesheet owns them', () => {
    // Bar the one size the kit leaves to its host: how wide a plate's tool cell is, larger under a finger.
    expect(css).not.toMatch(/--lm-(?!plate-tool\s*:)[a-z0-9-]+\s*:/)
    // Every token the app reads anywhere in the sheet is one the kit defines.
    const read = [...css.matchAll(/var\(--lm-([a-z0-9-]+)\)/g)].map(([, token]) => token)
    expect(read.length).toBeGreaterThan(shell.size)
    expect(read.filter((token) => !isToken(token) && !kitDeclares.has(token))).toEqual([])
  })

  it('remaps every al-* colour of the palette, bar the per-theme piano keys', () => {
    expect(alNames).toHaveLength(20)
    expect(alNames.filter((name) => !shell.has(name))).toEqual(PER_THEME)
    // And nothing on the shell that the palette does not define.
    expect([...shell.keys()].filter((name) => !palette.has(name))).toEqual([])
  })

  it('sets the piano keys in a block per scheme', () => {
    for (const { scheme } of SCHEMES) {
      const keys = declarations(block(`.workstation-shell[data-lm-theme='${scheme}']`))
      expect([...keys.keys()], scheme).toEqual(PER_THEME)
      for (const value of keys.values()) expect(value, scheme).toMatch(/^#[0-9a-f]{6}$/)
    }
    const graphite = declarations(block(`.workstation-shell[data-lm-theme='${DEFAULT_SCHEME}']`))
    for (const name of PER_THEME) expect(palette.get(name), name).toBe(graphite.get(name))
  })

  it('defaults the palette to graphite outside the shell', () => {
    expect(DEFAULT_SCHEME).toBe('graphite')
    const differing = [...shell].filter(([name, value]) => {
      const token = tokenOf(value) as LiveMixToken
      return palette.get(name)!.toLowerCase() !== themes.graphite[token].toLowerCase()
    })
    expect(differing.map(([name]) => name)).toEqual([])
  })
})

describe('kit themes behind the schemes', () => {
  const GRID_THEMES = [
    'graphite',
    'paper',
    'water',
    'dusk',
    'night',
    'sand',
    'groovebox',
    'chalk',
    'mist',
    'iris',
  ] as const

  it('exports a theme per scheme, each setting every token', () => {
    for (const name of GRID_THEMES) {
      expect(themes, name).toHaveProperty(name)
      expect(LM_TOKENS.filter((token) => !themes[name][token])).toEqual([])
    }
  })

  it('has a theme for every scheme the switch offers', () => {
    expect(SCHEMES.map((entry) => entry.scheme)).toEqual(GRID_THEMES)
    for (const { scheme } of SCHEMES) {
      expect(Object.keys(themes), scheme).toContain(scheme)
      // The stylesheet is what applies it: `data-lm-theme` on the shell.
      expect(() => block(`[data-lm-theme='${scheme}']`, kitCss), scheme).not.toThrow()
    }
  })

  it('says how a plate looks while its swap or save cell is open outside the layers, where the kit hides and inks the tools', () => {
    // The kit's stylesheet has no layers, so a layered rule of the app's loses to it whatever it names.
    expect(kitCss).not.toMatch(/@layer/)
    expect(block('.lm-plate__tools', kitCss)).toMatch(/display: none;/)
    const open = ":is(.al-swap, .al-save)[aria-expanded='true']"
    // A rule outside the layers starts its line: one inside `@layer` is indented.
    const unlayered = (selector: string) =>
      new RegExp(`\\n${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`).exec(css)?.[1]
    expect(unlayered(`.workstation-shell .lm-plate:has(${open}) .lm-plate__tools`)).toMatch(/display: flex;/)
    // A plate with a display stands its tools two abreast, and keeps them so while they are held in sight.
    expect(unlayered(`.workstation-shell .lm-plate--display:has(${open}) .lm-plate__tools--above`)).toMatch(
      /display: grid;/,
    )
    const lit = unlayered(`.workstation-shell .lm-plate__tools ${open}:hover`)
    expect(lit).toMatch(/background: var\(--lm-accent\);/)
    expect(lit).toMatch(/color: var\(--lm-bg\);/)
  })

  it('holds the name of what is loaded to what leaves its channel room, and no shorter', () => {
    // "on Strokes" is 40px at its 9px and the line has two gaps of 4px between the name and it.
    expect(/\n {2}\.al-row__line--yields > \.al-list__name \{([^}]*)\}/.exec(css)?.[1]).toMatch(
      /max-inline-size: min\(70%, 100% - 48px\);/,
    )
  })

  it('sets the names of the browser head as they are, each in a cell of its own width, where the shell is as narrow as a phone of 320', () => {
    // Spaced, the four names are as wide as the drawer there (180px) and lay over each other and its edge.
    const narrow = /@container \(max-width: 279px\) \{\n {2}\.al-browser > \.al-bar:first-child > \[role='tab'\] \{([^}]*)\}/.exec(css)?.[1]
    expect(narrow).toMatch(/flex-basis: auto;/)
    expect(narrow).toMatch(/padding-inline: 0;/)
    expect(narrow).toMatch(/letter-spacing: 0;/)
  })

  it('keeps a cell with a word, in the second row of the hand, no narrower than its word where the bar is as narrow as on a phone of 320', () => {
    // The row is 256px there and its cells give what it lacks by their share: Leave was 25.7px for a word of 26.2px.
    const narrow = /@container hand \(240px <= width < 280px\) \{\n {2}\.al-hand\[data-compact\] \.al-hand__act \{([^}]*)\}/.exec(css)?.[1]
    expect(narrow).toMatch(/min-inline-size: max-content;/)
  })
})
