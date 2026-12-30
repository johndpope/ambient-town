// @vitest-environment jsdom
//
// The Pieces browser tab: browsing, searching, stepping through (Prev/Next),
// refreshing, removing, and opening `.ambient` session files from added folders,
// recent files, and account sessions.

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import PieceBrowser from '@/pages/live/piece-browser'
import type { AddedPieceFolder, PieceFileItem } from '@/pages/live/piece-folders'
import SampleBrowser from '@/pages/live/sample-browser'
import type { PieceFolders } from '@/pages/live/use-piece-folders'
import type { SavedSessions } from '@/pages/live/use-saved-sessions'

import { undescribedControls } from './info-coverage'

afterEach(() => {
  cleanup()
})

function makePieceFile(key: string, name: string, displayName: string, folder: string, size: number, path: string | null): PieceFileItem {
  return {
    key,
    name,
    displayName,
    folder,
    path,
    size,
    modified: 1700000000000,
    read: vi.fn(async () => ({ path, name: displayName, bytes: new Uint8Array([1, 2, 3]) })),
  }
}

function makeSessions(overrides: Partial<SavedSessions> = {}): SavedSessions {
  return {
    available: false,
    reachable: true,
    account: null,
    serverName: null,
    sessions: [],
    shared: null,
    sharedUnopened: 0,
    current: null,
    whose: null,
    cannotSave: false,
    ended: null,
    unsaved: false,
    busy: null,
    signIn: vi.fn(),
    signOut: vi.fn(),
    refresh: vi.fn(async () => []),
    save: vi.fn(),
    newer: null,
    sync: vi.fn(async () => null),
    settle: vi.fn(async () => {}),
    open: vi.fn(),
    silent: [],
    note: null,
    remove: vi.fn(async () => {}),
    shares: vi.fn(async () => []),
    share: vi.fn(async () => ''),
    endShare: vi.fn(async () => {}),
    leaveShared: vi.fn(async () => {}),
    copyShared: vi.fn(),
    saveFile: vi.fn(async () => null),
    pieceFile: vi.fn(),
    openFile: vi.fn(async () => null),
    openFileBytes: vi.fn(async (file) => ({ name: file.name, path: file.path, bytes: file.bytes.length })),
    recentFiles: [],
    startNew: vi.fn(),
    settled: true,
    marks: { current: null, edited: false, unsaved: false },
    ...overrides,
  } as SavedSessions
}

function makePieceFolders(overrides: Partial<PieceFolders> = {}): PieceFolders {
  const folders = overrides.folders ?? []
  return {
    way: 'app',
    kept: true,
    folders,
    busy: false,
    note: null,
    add: vi.fn(async () => {}),
    addFiles: vi.fn(),
    remove: vi.fn(async () => {}),
    allow: vi.fn(async () => {}),
    look: vi.fn(async () => {}),
    findPiece: (key) => {
      for (const folder of folders) {
        const hit = folder.files.find((f) => f.key === key)
        if (hit) return hit
      }
      return null
    },
    readPiece: vi.fn(async () => ({ path: null, name: 'stub', bytes: new Uint8Array() })),
    ...overrides,
  }
}

describe('PieceBrowser', () => {
  it('renders empty state with every control described', () => {
    const { container } = render(
      <PieceBrowser
        sessions={makeSessions()}
        pieceFolders={makePieceFolders()}
        onOpenPiece={vi.fn(async () => {})}
        onOpenRecent={vi.fn()}
        onOpenSaved={vi.fn()}
        onOpenFileDialog={vi.fn()}
      />,
    )
    expect(screen.getByTestId('piece-browser-empty')).toBeTruthy()
    expect(screen.getByTestId('piece-prev').hasAttribute('disabled')).toBe(true)
    expect(screen.getByTestId('piece-next').hasAttribute('disabled')).toBe(true)
    expect(undescribedControls(container)).toEqual([])
  })

  it('orders files naturally, filters, folds, refreshes, removes, and steps with Prev/Next', async () => {
    const cue10 = makePieceFile('k10', '10_Finale.ambient', '10_Finale', 'Lethal Weapon', 12 * 1024 * 1024, '/album/10_Finale.ambient')
    const cue2 = makePieceFile('k2', '02_Riggs.ambient', '02_Riggs', 'Lethal Weapon', 15 * 1024 * 1024, '/album/02_Riggs.ambient')
    const cue1 = makePieceFile('k1', '01_Amanda.ambient', '01_Amanda', 'Lethal Weapon', 16 * 1024 * 1024, '/album/01_Amanda.ambient')
    const folder: AddedPieceFolder = {
      id: 'f1',
      name: 'Lethal Weapon',
      path: '/album',
      files: [cue10, cue2, cue1],
      error: null,
      more: 0,
      asks: false,
      reading: false,
      again: true,
    }
    const onOpenPiece = vi.fn(async () => {})
    const onOpenRecent = vi.fn()
    const onOpenSaved = vi.fn()
    const pieceFolders = makePieceFolders({ folders: [folder] })
    const sessions = makeSessions({
      available: true,
      account: { id: 1, email: 'a@b.c', name: 'A', invites: false },
      sessions: [{ id: 9, name: 'Saved Sketch', updatedAt: '2026-12-29T00:00:00Z' }],
      recentFiles: [{ path: '/recent/Rain.ambient', name: 'Rain' }],
      current: { id: null, file: '/album/01_Amanda.ambient', name: '01_Amanda', edited: false, revision: null, behind: false },
    })

    const { container } = render(
      <PieceBrowser
        sessions={sessions}
        pieceFolders={pieceFolders}
        onOpenPiece={onOpenPiece}
        onOpenRecent={onOpenRecent}
        onOpenSaved={onOpenSaved}
        onOpenFileDialog={vi.fn()}
      />,
    )

    // Natural numeric order inside folder: 01_Amanda, 02_Riggs, 10_Finale
    const fileRows = screen.getAllByTestId('piece-row')
    expect(fileRows.map((el) => el.textContent?.replace(/Open$/, ''))).toEqual([
      expect.stringContaining('01_Amanda'),
      expect.stringContaining('02_Riggs'),
      expect.stringContaining('10_Finale'),
    ])
    expect(fileRows[0].getAttribute('data-loaded')).toBe('true')
    expect(screen.getByTestId('piece-group-recent')).toBeTruthy()
    expect(screen.getByTestId('piece-group-saved')).toBeTruthy()
    expect(undescribedControls(container)).toEqual([])

    // Next steps from 01_Amanda (index 2) -> 02_Riggs (index 3); Prev steps -> Saved Sketch (index 1)
    fireEvent.click(screen.getByTestId('piece-next'))
    await waitFor(() => expect(onOpenPiece).toHaveBeenCalledWith(cue2))
    fireEvent.click(screen.getByTestId('piece-prev'))
    expect(onOpenSaved).toHaveBeenCalledWith(9)
    // Clicking Open on Recent row calls onOpenRecent
    fireEvent.click(within(screen.getByTestId('piece-recent-row')).getByTestId('piece-row-open'))
    expect(onOpenRecent).toHaveBeenCalledWith('/recent/Rain.ambient')

    // Search narrows rows
    fireEvent.change(screen.getByTestId('piece-filter'), { target: { value: 'finale' } })
    expect(screen.getAllByTestId('piece-row').length).toBe(1)
    expect(screen.getByTestId('piece-row').textContent).toContain('10_Finale')
    fireEvent.change(screen.getByTestId('piece-filter'), { target: { value: '' } })

    // Folder refresh and remove
    fireEvent.click(screen.getByTestId('piece-folder-refresh'))
    expect(pieceFolders.look).toHaveBeenCalledWith('f1')
    fireEvent.click(screen.getByTestId('piece-folder-remove'))
    expect(pieceFolders.remove).toHaveBeenCalledWith('f1')

    // Fold / unfold folder
    fireEvent.click(screen.getByTestId('piece-folder-toggle'))
    expect(screen.queryAllByTestId('piece-row')).toHaveLength(0)
    fireEvent.click(screen.getByTestId('piece-folder-toggle'))
    expect(screen.getAllByTestId('piece-row')).toHaveLength(3)
    expect(undescribedControls(container)).toEqual([])
  })

  it('asks before discarding unsaved changes and supports browser Allow state', async () => {
    const cue1 = makePieceFile('k1', '01_A.ambient', '01_A', 'Album', 1024, null)
    const onOpenPiece = vi.fn(async () => {})
    const pieceFolders = makePieceFolders({
      way: 'directory-picker',
      kept: true,
      folders: [
        { id: 'f1', name: 'Album', path: null, files: [cue1], error: null, more: 0, asks: false, reading: false, again: true },
        { id: 'f2', name: 'Waiting', path: null, files: [], error: null, more: 0, asks: true, reading: false, again: true },
      ],
    })
    const { container } = render(
      <PieceBrowser
        sessions={makeSessions({ unsaved: true })}
        pieceFolders={pieceFolders}
        onOpenPiece={onOpenPiece}
        onOpenRecent={vi.fn()}
        onOpenSaved={vi.fn()}
        onOpenFileDialog={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByTestId('piece-folder-allow'))
    expect(pieceFolders.allow).toHaveBeenCalledWith('f2')
    expect(undescribedControls(container)).toEqual([])

    fireEvent.click(within(screen.getByTestId('piece-row')).getByTestId('piece-row-open'))
    expect(onOpenPiece).not.toHaveBeenCalled()
    expect(screen.getByTestId('piece-unsaved-ask')).toBeTruthy()
    expect(undescribedControls(container)).toEqual([])

    fireEvent.click(screen.getByTestId('piece-unsaved-cancel'))
    expect(screen.queryByTestId('piece-unsaved-ask')).toBeNull()
    expect(onOpenPiece).not.toHaveBeenCalled()

    fireEvent.click(within(screen.getByTestId('piece-row')).getByTestId('piece-row-open'))
    fireEvent.click(screen.getByTestId('piece-unsaved-confirm'))
    await waitFor(() => expect(onOpenPiece).toHaveBeenCalledWith(cue1))
    expect(undescribedControls(container)).toEqual([])
  })

  it('disables mutations when running on a remote station', () => {
    const cue1 = makePieceFile('k1', '01_A.ambient', '01_A', 'Album', 1024, '/album/01_A.ambient')
    const { container } = render(
      <PieceBrowser
        sessions={makeSessions()}
        pieceFolders={makePieceFolders({
          folders: [{ id: 'f1', name: 'Album', path: '/album', files: [cue1], error: null, more: 0, asks: false, reading: false, again: false }],
        })}
        onOpenPiece={vi.fn(async () => {})}
        onOpenRecent={vi.fn()}
        onOpenSaved={vi.fn()}
        onOpenFileDialog={vi.fn()}
        remote={{ main: 'Studio Mac' }}
      />,
    )
    expect(screen.getByTestId('pieces-on-main')).toBeTruthy()
    expect(screen.queryByTestId('add-piece-folder')).toBeNull()
    expect(screen.queryByTestId('piece-folder-remove')).toBeNull()
    expect(screen.getByTestId('piece-row-open').hasAttribute('disabled')).toBe(true)
    expect(undescribedControls(container)).toEqual([])
  })

  it('renders inside SampleBrowser when the Pieces tab is selected', () => {
    const { container } = render(
      <SampleBrowser
        samples={[]}
        localSamples={[]}
        enabled={false}
        playingSampleId={null}
        onPlay={vi.fn()}
        onStop={vi.fn()}
        brushSampleId={null}
        onPickBrush={vi.fn()}
        brushColours={new Map()}
        sampleInfo={new Map()}
        view={{ mode: 'pieces', tab: 'factory' }}
        onViewChange={vi.fn()}
        pieces={<div data-testid="pieces-slot">Pieces pane</div>}
      />,
    )
    expect(screen.getByTestId('browser-mode-pieces').getAttribute('aria-selected')).toBe('true')
    expect(screen.getByTestId('pieces-slot')).toBeTruthy()
    expect(undescribedControls(container)).toEqual([])
  })
})
