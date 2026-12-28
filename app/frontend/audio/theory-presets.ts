// Bundled raw Astra direction_*.json album presets for the Theory-First Generative DAW.
// Each file is copied verbatim from /run/media/johndpope/2TB/album_instrument_priors/.

import americanBeautyRaw from './theory-presets/american-beauty.json'
import findingNemoRaw from './theory-presets/finding-nemo.json'
import greenMileRaw from './theory-presets/green-mile.json'
import roadToPerditionRaw from './theory-presets/road-to-perdition.json'
import shawshankRedemptionRaw from './theory-presets/shawshank-redemption.json'
import wallERaw from './theory-presets/wall-e.json'

export interface TheoryPreset {
  readonly id: string
  readonly label: string
  readonly album: string
  readonly raw: unknown
}

export const THEORY_PRESETS: readonly TheoryPreset[] = [
  {
    id: 'road-to-perdition',
    label: 'Road to Perdition',
    album: 'Road To Perdition - Thomas Newman',
    raw: roadToPerditionRaw,
  },
  {
    id: 'finding-nemo',
    label: 'Finding Nemo',
    album: 'Finding Nemo - Thomas Newman',
    raw: findingNemoRaw,
  },
  {
    id: 'green-mile',
    label: 'The Green Mile',
    album: 'Green Mile - Thomas Newman',
    raw: greenMileRaw,
  },
  {
    id: 'american-beauty',
    label: 'American Beauty',
    album: 'American Beauty OST',
    raw: americanBeautyRaw,
  },
  {
    id: 'shawshank-redemption',
    label: 'The Shawshank Redemption',
    album: 'Shawshank Redemption - Thomas Newman',
    raw: shawshankRedemptionRaw,
  },
  {
    id: 'wall-e',
    label: 'WALL-E',
    album: 'WALL-E - Thomas Newman',
    raw: wallERaw,
  },
] as const

export function findTheoryPreset(idOrAlbum: string): TheoryPreset | undefined {
  const key = idOrAlbum.trim().toLowerCase()
  if (!key) return undefined
  return THEORY_PRESETS.find(
    (preset) =>
      preset.id.toLowerCase() === key ||
      preset.label.toLowerCase() === key ||
      preset.album.toLowerCase() === key ||
      preset.album.toLowerCase().includes(key) ||
      preset.label.toLowerCase().includes(key),
  )
}
