import { useEffect, useMemo, useRef, useState } from 'react'

import { Chevron, Hint, PlainAction, Tally, infoProps, infoText } from '@kieranklaassen/live-mix/react'

import {
  FooterNote,
  FooterTitle,
  GroupHeader,
  ListFooter,
  LOADED_ROW,
  SearchRow,
  useFolds,
  useListKeys,
} from './browser-list'
import { formatPieceSize, pieceTree, type AddedPieceFolder, type PieceFileItem } from './piece-folders'
import { savedWhen, type SavedSummary } from './saved-sessions'
import type { RecentFile } from './session-files'
import { switchedOffInfo, switchedOffLine } from './station-words'
import type { PieceFolders } from './use-piece-folders'
import type { SavedSessions } from './use-saved-sessions'

/** A navigable item in the Pieces list (recent file, saved account session, or folder `.ambient` file). */
type FlatPieceItem =
  | { kind: 'recent'; key: string; label: string; sub: string; path: string }
  | { kind: 'saved'; key: string; label: string; sub: string; saved: SavedSummary }
  | { kind: 'file'; key: string; label: string; sub: string; file: PieceFileItem; folder: AddedPieceFolder }

export interface PieceBrowserProps {
  sessions: SavedSessions
  pieceFolders: PieceFolders
  /** Key of the piece file last opened from this browser (highlights it when no disk path is available). */
  activePieceKey?: string | null
  onOpenPiece: (piece: PieceFileItem) => Promise<void>
  onOpenRecent: (path: string) => void
  onOpenSaved: (id: number) => void
  onOpenFileDialog: () => void
  remote?: { main: string | null } | null
}

const matchesQuery = (q: string, ...parts: Array<string | null | undefined>): boolean => {
  if (!q) return true
  const needle = q.toLowerCase()
  return parts.some((part) => (part ?? '').toLowerCase().includes(needle))
}

const pieceErrText = (error: unknown): string =>
  error instanceof Error ? error.message : typeof error === 'string' ? error : 'The piece could not be opened.'

export default function PieceBrowser({
  sessions,
  pieceFolders,
  activePieceKey = null,
  onOpenPiece,
  onOpenRecent,
  onOpenSaved,
  onOpenFileDialog,
  remote = null,
}: PieceBrowserProps) {
  const listRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [filter, setFilter] = useState('')
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [pendingOpen, setPendingOpen] = useState<FlatPieceItem | null>(null)
  const [openError, setOpenError] = useState<string | null>(null)
  const [openingKey, setOpeningKey] = useState<string | null>(null)
  const folds = useFolds()

  const trimmed = filter.trim()
  const busy = sessions.busy !== null || openingKey !== null

  const recentMatches = useMemo<readonly RecentFile[]>(
    () => sessions.recentFiles.filter((file) => matchesQuery(trimmed, file.name, file.path)),
    [sessions.recentFiles, trimmed],
  )

  const savedMatches = useMemo<readonly SavedSummary[]>(
    () =>
      sessions.available && sessions.account
        ? sessions.sessions.filter((saved) => matchesQuery(trimmed, saved.name))
        : [],
    [sessions.account, sessions.available, sessions.sessions, trimmed],
  )

  const folderEntries = useMemo(
    () =>
      pieceFolders.folders.map((folder) => {
        const files = folder.files.filter((file) => matchesQuery(trimmed, file.displayName, file.name, folder.name))
        return { folder, files, rows: pieceTree(files, folder.id) }
      }),
    [pieceFolders.folders, trimmed],
  )

  const totalCount = useMemo(
    () =>
      sessions.recentFiles.length +
      (sessions.available && sessions.account ? sessions.sessions.length : 0) +
      pieceFolders.folders.reduce((sum, folder) => sum + folder.files.length, 0),
    [pieceFolders.folders, sessions.account, sessions.available, sessions.recentFiles.length, sessions.sessions.length],
  )

  /** Flat visible list in display order for keyboard navigation and Prev/Next stepping. */
  const flatItems = useMemo<FlatPieceItem[]>(() => {
    const out: FlatPieceItem[] = []
    if (!folds.folded.has('recent') || trimmed) {
      for (const recent of recentMatches) {
        out.push({
          kind: 'recent',
          key: `recent:${recent.path}`,
          label: recent.name,
          sub: recent.path,
          path: recent.path,
        })
      }
    }
    if (!folds.folded.has('saved') || trimmed) {
      for (const saved of savedMatches) {
        out.push({
          kind: 'saved',
          key: `saved:${saved.id}`,
          label: saved.name,
          sub: savedWhen(saved.updatedAt),
          saved,
        })
      }
    }
    for (const { folder, rows } of folderEntries) {
      const folderFoldKey = `folder:${folder.id}`
      if (folds.folded.has(folderFoldKey) && !trimmed) continue
      for (const row of rows) {
        if (row.kind !== 'file') continue
        const parts = row.file.name.split('/')
        let hidden = false
        if (!trimmed) {
          let acc = ''
          for (let i = 0; i < parts.length - 1; i += 1) {
            acc = acc ? `${acc}/${parts[i]}` : parts[i]
            if (folds.folded.has(`${folder.id}/dir/${acc}`)) {
              hidden = true
              break
            }
          }
        }
        if (hidden) continue
        out.push({
          kind: 'file',
          key: `file:${row.file.key}`,
          label: row.file.displayName,
          sub: `${folder.name} · ${formatPieceSize(row.file.size)}`,
          file: row.file,
          folder,
        })
      }
    }
    return out
  }, [folds, folderEntries, recentMatches, savedMatches, trimmed])

  const isLoaded = (item: FlatPieceItem): boolean => {
    if (item.kind === 'recent') return sessions.current?.file === item.path
    if (item.kind === 'saved') return sessions.current?.id === item.saved.id
    if (item.file.path !== null && sessions.current?.file === item.file.path) return true
    if (activePieceKey !== null && item.file.key === activePieceKey) return true
    return false
  }

  const loadedIndex = flatItems.findIndex(isLoaded)
  const selectedIndex = flatItems.findIndex((item) => item.key === selectedKey)
  const activeIndex = selectedIndex >= 0 ? selectedIndex : loadedIndex
  const selectedItem = activeIndex >= 0 ? flatItems[activeIndex] : null

  useEffect(() => {
    if (pendingOpen && !flatItems.some((item) => item.key === pendingOpen.key)) {
      setPendingOpen(null)
    }
  }, [flatItems, pendingOpen])

  async function executeOpen(item: FlatPieceItem) {
    setPendingOpen(null)
    setOpenError(null)
    setSelectedKey(item.key)
    try {
      if (item.kind === 'recent') {
        onOpenRecent(item.path)
      } else if (item.kind === 'saved') {
        onOpenSaved(item.saved.id)
      } else {
        setOpeningKey(item.key)
        try {
          await onOpenPiece(item.file)
        } finally {
          setOpeningKey(null)
        }
      }
    } catch (error) {
      setOpenError(pieceErrText(error))
    }
  }

  function requestOpen(item: FlatPieceItem) {
    if (remote || busy) return
    setSelectedKey(item.key)
    if (sessions.unsaved) {
      setPendingOpen(item)
      return
    }
    void executeOpen(item)
  }

  function step(delta: -1 | 1) {
    if (remote || busy || flatItems.length < 2) return
    const base = loadedIndex >= 0 ? loadedIndex : selectedIndex >= 0 ? selectedIndex : delta > 0 ? -1 : 0
    const targetIdx = (base + delta + flatItems.length) % flatItems.length
    requestOpen(flatItems[targetIdx])
  }

  async function addFolder() {
    if (remote || pieceFolders.busy) return
    const res = await pieceFolders.add()
    if (res === 'input') fileInputRef.current?.click()
  }

  const listKeys = useListKeys({
    container: listRef,
    rows: flatItems,
    keyOf: (item) => item.key,
    current: selectedKey ?? (loadedIndex >= 0 ? flatItems[loadedIndex].key : null),
    onMove: (item) => setSelectedKey(item.key),
    onToggle: (row) => {
      if (row) requestOpen(row)
    },
    onEnter: (row) => {
      if (row) requestOpen(row)
    },
  })

  const intoList = () => {
    listRef.current?.focus()
    if (selectedKey === null && flatItems.length > 0) setSelectedKey(flatItems[0].key)
  }

  const visibleCount = recentMatches.length + savedMatches.length + folderEntries.reduce((s, e) => s + e.files.length, 0)
  const nothingYet = totalCount === 0 && pieceFolders.folders.length === 0

  const renderPieceRow = (item: FlatPieceItem, depth: number, rightText: string, testId = 'piece-row') => {
    const loaded = isLoaded(item)
    const selected = selectedItem?.key === item.key
    return (
      <div
        key={item.key}
        role="option"
        aria-selected={selected}
        data-row-key={item.key}
        data-testid={testId}
        data-loaded={loaded ? 'true' : undefined}
        className={`group flex h-5 items-stretch border-b border-al-line text-[11px] ${
          loaded ? LOADED_ROW : selected ? 'bg-al-raised' : 'hover:bg-al-raised'
        }`}
        {...infoProps(
          item.label,
          infoText(
            loaded
              ? 'The piece currently loaded on the field.'
              : 'Selects this piece. Double-click, press Enter, or click Open to load it onto the field.',
            item.sub || undefined,
          ),
        )}
      >
        <button
          type="button"
          data-row-name=""
          onClick={() => setSelectedKey(item.key)}
          onDoubleClick={() => requestOpen(item)}
          className="flex min-w-0 flex-1 items-center gap-1.5 pr-1 text-left"
          style={{ paddingLeft: `${6 + depth * 12}px` }}
          title={item.sub ? `${item.label} — ${item.sub}` : item.label}
          {...infoProps(
            item.label,
            infoText(
              loaded
                ? 'The piece currently loaded on the field.'
                : 'Selects this piece. Double-click, press Enter, or click Open to load it onto the field.',
              item.sub || undefined,
            ),
          )}
        >
          <span
            className={`size-1.5 shrink-0 ${loaded ? 'bg-al-accent' : 'bg-transparent'}`}
            aria-hidden="true"
          />
          <span className={`min-w-0 flex-1 truncate ${loaded ? 'text-al-text' : 'text-al-muted group-hover:text-al-text'}`}>
            {item.label}
          </span>
          {rightText && <span className="shrink-0 font-mono text-[9px] text-al-dim">{rightText}</span>}
        </button>
        <button
          type="button"
          disabled={remote !== null || busy}
          onClick={(event) => {
            event.stopPropagation()
            requestOpen(item)
          }}
          className="al-cell w-10 shrink-0 border-l border-r-0 text-[10px]"
          data-testid="piece-row-open"
          {...infoProps(
            `Open ${item.label}`,
            remote
              ? switchedOffInfo('session', remote.main)
              : sessions.unsaved
                ? `Asks before dropping unsaved changes and opening “${item.label}”.`
                : `Opens “${item.label}” in place of what is on the field.`,
          )}
        >
          {openingKey === item.key ? '…' : 'Open'}
        </button>
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="piece-browser">
      <div className="al-head shrink-0" data-testid="piece-head">
        <SearchRow
          value={filter}
          onChange={setFilter}
          placeholder={`Search ${totalCount} ${totalCount === 1 ? 'piece' : 'pieces'}`}
          shown={visibleCount}
          total={totalCount}
          label="Search pieces"
          testId="piece-filter"
          countTestId="piece-count"
          info="Finds .ambient pieces by name, folder, or path across recent files, saved sessions, and added piece folders. Folded groups open while searching."
          onInto={intoList}
        />
        <div className="al-head__local" data-testid="piece-folder-controls" {...infoProps('Piece folders', 'Adds folders of .ambient session files to browse, step through, and open right inside Ambient Town.')}>
          <div className="al-head__row flex flex-wrap gap-x-1">
            {remote ? (
              <Hint className="al-head__line" data-testid="pieces-on-main" {...infoProps('Pieces', switchedOffInfo('session', remote.main))}>
                {switchedOffLine('session', remote.main)}
              </Hint>
            ) : (
              <>
                <PlainAction
                  onClick={() => void addFolder()}
                  disabled={pieceFolders.busy}
                  data-testid="add-piece-folder"
                  {...infoProps(
                    pieceFolders.way === 'file-input' ? 'Add files' : 'Add folder',
                    pieceFolders.busy
                      ? 'Adding a folder of .ambient pieces.'
                      : pieceFolders.way === 'app'
                        ? 'Pick a folder of .ambient files. It stays listed under Pieces from launch to launch and watches for changes.'
                        : pieceFolders.way === 'directory-picker'
                          ? 'Pick a folder of .ambient files. It is remembered in this browser and can be allowed again on your next visit.'
                          : 'Select .ambient files or a folder of them to browse until this page closes.',
                  )}
                >
                  {pieceFolders.busy ? 'Adding…' : pieceFolders.way === 'file-input' ? 'Add files' : 'Add folder'}
                </PlainAction>
                <PlainAction
                  onClick={onOpenFileDialog}
                  disabled={busy}
                  data-testid="piece-open-file"
                  {...infoProps('Open file', 'Opens a single .ambient session file using the system file picker.')}
                >
                  Open file…
                </PlainAction>
                <div className="ml-auto flex items-center gap-0.5">
                  <PlainAction
                    onClick={() => step(-1)}
                    disabled={busy || flatItems.length < 2}
                    data-testid="piece-prev"
                    {...infoProps('Previous piece', 'Opens the previous visible piece in the list.')}
                  >
                    ‹ Prev
                  </PlainAction>
                  <PlainAction
                    onClick={() => step(1)}
                    disabled={busy || flatItems.length < 2}
                    data-testid="piece-next"
                    {...infoProps('Next piece', 'Opens the next visible piece in the list.')}
                  >
                    Next ›
                  </PlainAction>
                </div>
              </>
            )}
          </div>
          {!remote && !pieceFolders.kept && (
            <Hint
              className="al-head__line"
              data-testid="piece-folders-kept"
              {...infoProps(
                'Not kept',
                pieceFolders.way === 'file-input'
                  ? 'This browser hands over files without persistent folder access, so added pieces stay listed until the page closes.'
                  : 'Storage is unavailable in this browser, so added folders stay listed until the page closes.',
              )}
            >
              Listed until the page closes
            </Hint>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept=".ambient,.zip"
            multiple
            className="hidden"
            data-testid="piece-file-input"
            {...infoProps('Add piece files', 'The file picker for choosing .ambient session files or folders.')}
            {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
            onChange={(event) => {
              if (event.target.files && event.target.files.length > 0) {
                pieceFolders.addFiles(Array.from(event.target.files))
              }
              event.target.value = ''
            }}
          />
          {pieceFolders.note && (
            <Hint className="al-head__line al-head__line--alarm" role="alert" data-testid="piece-folders-note">
              {pieceFolders.note}
            </Hint>
          )}
        </div>
        {pendingOpen && (
          <div
            className="al-bar flex min-h-5 flex-wrap items-center justify-between gap-1 border-t border-al-border bg-al-panel px-1.5 py-0.5 text-[10px]"
            data-testid="piece-unsaved-ask"
            {...infoProps('Unsaved changes', 'Opening another piece replaces what is on the field. Confirm to discard unsaved changes or cancel to stay.')}
          >
            <span className="min-w-0 flex-1 truncate text-al-text">
              Drop unsaved changes and open “{pendingOpen.label}”?
            </span>
            <div className="flex shrink-0">
              <button
                type="button"
                onClick={() => void executeOpen(pendingOpen)}
                className="al-cell al-cell--on w-12 border-l"
                data-testid="piece-unsaved-confirm"
                {...infoProps('Open', `Discards unsaved changes on the field and opens “${pendingOpen.label}”.`)}
              >
                Open
              </button>
              <button
                type="button"
                onClick={() => setPendingOpen(null)}
                className="al-cell w-12 border-r-0"
                data-testid="piece-unsaved-cancel"
                {...infoProps('Cancel', 'Leaves the current session as it is and opens nothing.')}
              >
                Cancel
              </button>
            </div>
          </div>
        )}
        {openError && (
          <Hint className="al-head__line al-head__line--alarm" role="alert" data-testid="piece-browser-error">
            {openError}
          </Hint>
        )}
      </div>

      <div
        ref={listRef}
        {...listKeys.props}
        role="listbox"
        aria-label="Pieces"
        className="al-list min-h-0 flex-1 overflow-y-auto bg-al-sunken"
        data-testid="piece-list"
        {...infoProps(
          'Pieces list',
          'Lists recent .ambient files, account sessions, and any added piece folders. Use Up and Down to pick a row, and Enter or double-click to open it.',
        )}
      >
        {nothingYet && (
          <p className="px-2 py-3 text-[10px] leading-4 text-al-dim" data-testid="piece-browser-empty">
            Add a folder of .ambient pieces above to browse and switch between them here.
          </p>
        )}

        {recentMatches.length > 0 && (
          <div>
            <GroupHeader
              label="Recent files"
              count={recentMatches.length}
              open={!folds.folded.has('recent') || Boolean(trimmed)}
              onToggle={trimmed ? undefined : () => folds.toggle('recent')}
              testId="piece-group-recent"
              info="Files recently opened or saved in the desktop app."
            />
            {(!folds.folded.has('recent') || trimmed) &&
              recentMatches.map((recent) =>
                renderPieceRow(
                  { kind: 'recent', key: `recent:${recent.path}`, label: recent.name, sub: recent.path, path: recent.path },
                  0,
                  '',
                  'piece-recent-row',
                ),
              )}
          </div>
        )}

        {savedMatches.length > 0 && (
          <div>
            <GroupHeader
              label="Saved in account"
              count={savedMatches.length}
              open={!folds.folded.has('saved') || Boolean(trimmed)}
              onToggle={trimmed ? undefined : () => folds.toggle('saved')}
              testId="piece-group-saved"
              info="Sessions saved to your account."
            />
            {(!folds.folded.has('saved') || trimmed) &&
              savedMatches.map((saved) =>
                renderPieceRow(
                  { kind: 'saved', key: `saved:${saved.id}`, label: saved.name, sub: savedWhen(saved.updatedAt), saved },
                  0,
                  savedWhen(saved.updatedAt),
                  'piece-saved-row',
                ),
              )}
          </div>
        )}

        {folderEntries.map(({ folder, files, rows }) => {
          const folderFoldKey = `folder:${folder.id}`
          const open = !folds.folded.has(folderFoldKey) || Boolean(trimmed)
          return (
            <div key={folder.id} data-testid={`piece-folder-${folder.id}`}>
              <div
                className="sticky top-0 z-10 flex h-5 items-stretch border-b border-al-border bg-al-panel text-[10px] text-al-muted"
                data-pinned-head=""
              >
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => folds.toggle(folderFoldKey)}
                  disabled={Boolean(trimmed)}
                  className="flex min-w-0 flex-1 items-center gap-1 px-1.5 text-left hover:text-al-text"
                  data-testid="piece-folder-toggle"
                  {...infoProps(
                    folder.name,
                    trimmed
                      ? 'Folder stays open while searching.'
                      : open
                        ? `Collapses the ${folder.name} piece folder.`
                        : `Expands the ${folder.name} piece folder.`,
                  )}
                >
                  <Chevron />
                  <span className="min-w-0 flex-1 truncate">{folder.name}</span>
                  <Tally>{files.length}</Tally>
                </button>
                {folder.asks && !remote && (
                  <button
                    type="button"
                    onClick={() => void pieceFolders.allow(folder.id)}
                    className="al-cell al-cell--on border-l px-1.5"
                    data-testid="piece-folder-allow"
                    {...infoProps('Allow folder', `Asks the browser for permission to read ${folder.name} again.`)}
                  >
                    Allow
                  </button>
                )}
                {!folder.asks && !folder.reading && !remote && (pieceFolders.way === 'app' || folder.again) && (
                  <button
                    type="button"
                    onClick={() => void pieceFolders.look(folder.id)}
                    aria-label={`Refresh ${folder.name}`}
                    className="al-cell w-5 border-l px-0"
                    data-testid="piece-folder-refresh"
                    {...infoProps('Refresh folder', `Reads ${folder.name} again for added or removed .ambient files.`)}
                  >
                    ↻
                  </button>
                )}
                {!remote && (
                  <button
                    type="button"
                    onClick={() => void pieceFolders.remove(folder.id)}
                    aria-label={`Remove ${folder.name}`}
                    className="al-cell w-5 border-l border-r-0 px-0 hover:text-al-danger"
                    data-testid="piece-folder-remove"
                    {...infoProps('Remove folder', `Forgets ${folder.name} from the Pieces browser without deleting any files on disk.`)}
                  >
                    ×
                  </button>
                )}
              </div>

              {open && (
                <div>
                  {folder.reading && (
                    <p className="border-b border-al-line px-3 py-1 text-[10px] text-al-dim">Reading folder…</p>
                  )}
                  {folder.error && (
                    <p className="border-b border-al-line px-3 py-1 text-[10px] text-al-danger" role="alert">
                      {folder.error}
                    </p>
                  )}
                  {folder.asks && (
                    <p className="border-b border-al-line px-3 py-1 text-[10px] text-al-dim">
                      Press Allow to let this browser read this folder again.
                    </p>
                  )}
                  {!folder.reading && !folder.error && !folder.asks && files.length === 0 && (
                    <p className="border-b border-al-line px-3 py-1 text-[10px] text-al-dim">
                      {trimmed ? 'No matching .ambient files.' : 'No .ambient files in this folder.'}
                    </p>
                  )}
                  {rows.map((row) => {
                    if (row.kind === 'folder') {
                      const subOpen = !folds.folded.has(row.key) || Boolean(trimmed)
                      return (
                        <button
                          key={row.key}
                          type="button"
                          aria-expanded={subOpen}
                          onClick={() => folds.toggle(row.key)}
                          disabled={Boolean(trimmed)}
                          className="flex h-5 w-full items-center gap-1 border-b border-al-line bg-al-panel/60 pr-1.5 text-left text-[10px] text-al-muted hover:text-al-text"
                          style={{ paddingLeft: `${8 + row.depth * 12}px` }}
                          {...infoProps(
                            row.name,
                            subOpen ? `Collapses subfolder ${row.name}.` : `Expands subfolder ${row.name}.`,
                          )}
                        >
                          <Chevron />
                          <span className="min-w-0 flex-1 truncate">{row.name}</span>
                          <Tally>{row.count}</Tally>
                        </button>
                      )
                    }
                    const parts = row.file.name.split('/')
                    if (!trimmed) {
                      let acc = ''
                      for (let i = 0; i < parts.length - 1; i += 1) {
                        acc = acc ? `${acc}/${parts[i]}` : parts[i]
                        if (folds.folded.has(`${folder.id}/dir/${acc}`)) return null
                      }
                    }
                    return renderPieceRow(
                      {
                        kind: 'file',
                        key: `file:${row.file.key}`,
                        label: row.file.displayName,
                        sub: `${folder.name} · ${formatPieceSize(row.file.size)}`,
                        file: row.file,
                        folder,
                      },
                      row.depth,
                      formatPieceSize(row.file.size),
                    )
                  })}
                  {folder.more > 0 && (
                    <p className="border-b border-al-line px-3 py-1 text-[10px] text-al-dim">
                      {folder.more} more .ambient files not listed.
                    </p>
                  )}
                </div>
              )}
            </div>
          )
        })}

        {!nothingYet && visibleCount === 0 && trimmed && (
          <p className="px-2 py-3 text-[10px] text-al-dim" data-testid="piece-browser-no-matches">
            No pieces match “{trimmed}”.
          </p>
        )}
      </div>

      {selectedItem && (
        <ListFooter
          testId="piece-footer"
          infoTitle="Selected piece"
          info="Shows the selected piece's location and size, with an Open button to load it onto the field."
        >
          <FooterTitle
            name={selectedItem.label}
            meta={selectedItem.kind === 'file' ? formatPieceSize(selectedItem.file.size) : selectedItem.kind === 'recent' ? 'Recent' : 'Account'}
          />
          <FooterNote>
            {selectedItem.kind === 'file'
              ? selectedItem.file.path ?? `${selectedItem.folder.name}/${selectedItem.file.name}`
              : selectedItem.sub || selectedItem.label}
          </FooterNote>
          <div className="al-bar flex h-5">
            <button
              type="button"
              disabled={remote !== null || busy}
              onClick={() => requestOpen(selectedItem)}
              className="al-cell al-cell--on flex-1 border-r-0"
              data-testid="piece-footer-open"
              {...infoProps(
                'Open piece',
                remote
                  ? switchedOffInfo('session', remote.main)
                  : `Loads “${selectedItem.label}” onto the field.`,
              )}
            >
              Open
            </button>
          </div>
        </ListFooter>
      )}
    </div>
  )
}
