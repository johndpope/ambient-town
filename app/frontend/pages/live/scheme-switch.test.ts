import { describe, expect, it } from 'vitest'

import type { StorageLike } from '@kieranklaassen/live-mix'

import {
  DEFAULT_SCHEME,
  SCHEMES,
  SCHEME_STORAGE_KEY,
  isScheme,
  readStoredScheme,
  storeScheme,
} from './scheme-switch'

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  const storage: StorageLike = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
  return { storage, data }
}

/** Storage as a browser with site data blocked presents it: every call throws. */
const blockedStorage: StorageLike = {
  getItem: () => {
    throw new Error('SecurityError')
  },
  setItem: () => {
    throw new Error('QuotaExceededError')
  },
  removeItem: () => {
    throw new Error('SecurityError')
  },
}

describe('schemes', () => {
  it('offers ten schemes, graphite, paper and water first and graphite by default', () => {
    expect(SCHEMES.map((entry) => entry.scheme)).toEqual([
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
    ])
    expect(SCHEMES.map((entry) => entry.label)).toEqual([
      'Graphite',
      'Paper',
      'Water',
      'Dusk',
      'Night',
      'Sand',
      'Groovebox',
      'Chalk',
      'Mist',
      'Iris',
    ])
    expect(DEFAULT_SCHEME).toBe('graphite')
  })

  it('recognises only its own scheme names', () => {
    for (const { scheme } of SCHEMES) expect(isScheme(scheme)).toBe(true)
    expect(isScheme('Graphite')).toBe(false)
    expect(isScheme('dark')).toBe(false)
    expect(isScheme('')).toBe(false)
    expect(isScheme(null)).toBe(false)
    expect(isScheme(undefined)).toBe(false)
    expect(isScheme(0)).toBe(false)
  })
})

describe('readStoredScheme', () => {
  it('reads the scheme stored under ambient-live.scheme', () => {
    expect(SCHEME_STORAGE_KEY).toBe('ambient-live.scheme')
    for (const { scheme } of SCHEMES) {
      const { storage } = memoryStorage({ 'ambient-live.scheme': scheme })
      expect(readStoredScheme(storage)).toBe(scheme)
    }
  })

  it('falls back to the default when storage is empty', () => {
    expect(readStoredScheme(memoryStorage().storage)).toBe(DEFAULT_SCHEME)
    // Another key is not the scheme.
    expect(readStoredScheme(memoryStorage({ scheme: 'paper' }).storage)).toBe(DEFAULT_SCHEME)
  })

  it('falls back to the default when storage holds a value it does not know', () => {
    for (const stored of ['ambient-water', 'PAPER', ' water', '', 'null', '{"scheme":"paper"}']) {
      const { storage } = memoryStorage({ [SCHEME_STORAGE_KEY]: stored })
      expect(readStoredScheme(storage), JSON.stringify(stored)).toBe(DEFAULT_SCHEME)
    }
  })

  it('falls back to the default when storage throws', () => {
    expect(readStoredScheme(blockedStorage)).toBe(DEFAULT_SCHEME)
  })

  it('falls back to the default without storage', () => {
    expect(readStoredScheme(null)).toBe(DEFAULT_SCHEME)
  })
})

describe('storeScheme', () => {
  it('writes the scheme under ambient-live.scheme and nothing else', () => {
    const { storage, data } = memoryStorage()
    storeScheme(storage, 'water')
    expect([...data]).toEqual([['ambient-live.scheme', 'water']])
    storeScheme(storage, 'paper')
    expect([...data]).toEqual([['ambient-live.scheme', 'paper']])
  })

  it('round-trips through readStoredScheme', () => {
    const { storage } = memoryStorage()
    for (const { scheme } of SCHEMES) {
      storeScheme(storage, scheme)
      expect(readStoredScheme(storage)).toBe(scheme)
    }
  })

  it('swallows a storage that is full, blocked or missing', () => {
    expect(() => storeScheme(blockedStorage, 'paper')).not.toThrow()
    expect(() => storeScheme(null, 'paper')).not.toThrow()
  })
})
