// The surface of a theme: a little grit over the whole shell, so a pane reads
// as paper, a sprayed case or a wash, not as a flat fill. One still picture
// per theme, drawn by an SVG filter into a small tile that the browser draws
// once and repeats. Nothing in it moves, and it is laid over with plain
// transparency, so it costs nothing while the piece plays.

import { type CSSProperties } from 'react'

import { type Scheme } from './scheme-switch'

const tile = (size: number, filter: string): string =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'>` +
      `<filter id='g' x='0' y='0' width='100%' height='100%' color-interpolation-filters='sRGB'>${filter}</filter>` +
      `<rect width='100%' height='100%' filter='url(#g)'/></svg>`,
  )}")`

/** Black or white, as see-through as `rule` says: `rule` is the alpha row of a colour matrix. */
const ink = (white: boolean, rule: string, from = '', to = ''): string => {
  const level = white ? 1 : 0
  return `<feColorMatrix${from && ` in='${from}'`}${to && ` result='${to}'`} type='matrix' values='0 0 0 0 ${level} 0 0 0 0 ${level} 0 0 0 0 ${level} ${rule}'/>`
}

/** A surface lit from the upper left; `frequency` is how broad its folds are. */
const relief = (frequency: string, octaves: number, scale: number, seed: number): string =>
  `<feTurbulence type='fractalNoise' baseFrequency='${frequency}' numOctaves='${octaves}' seed='${seed}' stitchTiles='stitch'/>` +
  `<feDiffuseLighting surfaceScale='${scale}' diffuseConstant='1' lighting-color='#fff' result='lit'>` +
  `<feDistantLight azimuth='225' elevation='58'/></feDiffuseLighting>`

/** Fine grain, even all over: light specks from one channel of the noise, dark ones from another. */
const GRAIN =
  `<feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' seed='3' stitchTiles='stitch' result='n'/>` +
  ink(true, '2 0 0 0 -1', 'n', 'light') +
  ink(false, '0 -2 0 0 1', 'n', 'dark') +
  `<feMerge><feMergeNode in='light'/><feMergeNode in='dark'/></feMerge>`

/** A sheet of paper: the shade of soft crumples, and fibres that run across it. */
const PAPER =
  relief('0.035', 4, 2.2, 7) +
  ink(false, '-2.5 0 0 0 2.15', 'lit', 'folds') +
  `<feTurbulence type='fractalNoise' baseFrequency='0.012 0.9' numOctaves='2' seed='11' stitchTiles='stitch' result='f'/>` +
  ink(false, '0 0 0 0.9 -0.36', 'f', 'fibres') +
  `<feMerge><feMergeNode in='folds'/><feMergeNode in='fibres'/></feMerge>`

/** A case with a sprayed coat: the same soft relief, as light catching it. */
const COAT = relief('0.035', 4, 2.2, 7) + ink(true, '2.5 0 0 0 -2.05', 'lit')

/** A wash, broad and soft, as its shade or as its light. */
const WASH_SHADE = relief('0.008 0.02', 3, 3, 5) + ink(false, '-2.5 0 0 0 2.22', 'lit')
const WASH_LIGHT = relief('0.008 0.02', 3, 3, 5) + ink(true, '2.5 0 0 0 -2.12', 'lit')

const GRAIN_TILE = tile(200, GRAIN)
const PAPER_TILE = tile(320, PAPER)
const COAT_TILE = tile(320, COAT)

interface Surface {
  /** The broad layer and how strong it is; none where the theme is bare. */
  sheet?: { image: string; size: number; strength: number }
  /** How strong the fine grain over it is. */
  grain: number
}

/** Each theme's surface. Night is nearly bare, so its black stays black. */
export const SURFACES: Record<Scheme, Surface> = {
  graphite: { sheet: { image: COAT_TILE, size: 320, strength: 0.05 }, grain: 0.06 },
  paper: { sheet: { image: PAPER_TILE, size: 320, strength: 0.09 }, grain: 0.04 },
  water: { sheet: { image: tile(480, WASH_LIGHT), size: 480, strength: 0.06 }, grain: 0.05 },
  dusk: { sheet: { image: COAT_TILE, size: 320, strength: 0.05 }, grain: 0.06 },
  night: { grain: 0.04 },
  sand: { sheet: { image: PAPER_TILE, size: 400, strength: 0.11 }, grain: 0.06 },
  groovebox: { sheet: { image: PAPER_TILE, size: 320, strength: 0.07 }, grain: 0.09 },
  chalk: { sheet: { image: PAPER_TILE, size: 320, strength: 0.06 }, grain: 0.03 },
  mist: { sheet: { image: tile(480, WASH_SHADE), size: 480, strength: 0.07 }, grain: 0.035 },
  iris: { grain: 0.04 },
}

/** The grit of a theme, over everything in the shell and under no pointer. */
export default function Grit({ scheme }: { scheme: Scheme }) {
  const { sheet, grain } = SURFACES[scheme]
  const layer = (image: string, size: number, opacity: number): CSSProperties => ({
    backgroundImage: image,
    backgroundSize: `${size}px ${size}px`,
    opacity,
  })
  return (
    <div className="al-grit" aria-hidden="true" data-testid="grit" data-scheme={scheme}>
      {sheet && <i style={layer(sheet.image, sheet.size, sheet.strength)} />}
      <i style={layer(GRAIN_TILE, 200, grain)} />
    </div>
  )
}
