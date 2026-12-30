// Where a browser keeps the folders of `.ambient` pieces added under Pieces,
// so they are listed again on the next visit: its own IndexedDB database,
// separate from the audio folders in `folder-store.ts`.

import { MemoryFolderStore, type FolderStore, type KeptFolder } from './folder-store'

export type { FolderStore, KeptFolder }
export { MemoryFolderStore }

export const PIECE_FOLDER_DATABASE = 'ambient-live-piece-folders'
export const PIECE_FOLDER_DATABASE_VERSION = 1
const FOLDERS = 'folders'

function firstAddedFirst(folders: KeptFolder[]): KeptFolder[] {
  return folders.sort((a, b) => a.addedAt - b.addedAt || (a.id < b.id ? -1 : 1))
}

function settled<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('The piece folder store refused a request'))
  })
}

function finished(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error ?? new Error('The piece folder store dropped a change'))
    transaction.onerror = () => reject(transaction.error ?? new Error('The piece folder store dropped a change'))
  })
}

export class IndexedDbPieceFolderStore implements FolderStore {
  readonly persistent = true
  private readonly database: IDBDatabase

  constructor(database: IDBDatabase) {
    this.database = database
  }

  static async open(factory: IDBFactory): Promise<IndexedDbPieceFolderStore> {
    const request = factory.open(PIECE_FOLDER_DATABASE, PIECE_FOLDER_DATABASE_VERSION)
    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains(FOLDERS)) database.createObjectStore(FOLDERS, { keyPath: 'id' })
    }
    return new IndexedDbPieceFolderStore(await settled(request))
  }

  async list(): Promise<KeptFolder[]> {
    const store = this.database.transaction(FOLDERS, 'readonly').objectStore(FOLDERS)
    return firstAddedFirst((await settled(store.getAll())) as KeptFolder[])
  }

  async put(folder: KeptFolder): Promise<void> {
    const transaction = this.database.transaction(FOLDERS, 'readwrite')
    transaction.objectStore(FOLDERS).put(folder)
    await finished(transaction)
  }

  async delete(id: string): Promise<void> {
    const transaction = this.database.transaction(FOLDERS, 'readwrite')
    transaction.objectStore(FOLDERS).delete(id)
    await finished(transaction)
  }
}

function browserDatabases(): IDBFactory | null {
  try {
    return typeof indexedDB === 'undefined' ? null : indexedDB
  } catch {
    return null
  }
}

/** The browser's piece folder store, or one in memory when IndexedDB is unavailable. */
export async function openPieceFolderStore(factory: IDBFactory | null = browserDatabases()): Promise<FolderStore> {
  if (!factory) return new MemoryFolderStore()
  try {
    return await IndexedDbPieceFolderStore.open(factory)
  } catch {
    return new MemoryFolderStore()
  }
}
