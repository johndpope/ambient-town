import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, it } from 'node:test'

import { SESSION_FOLDERS_FILE, SessionFolders } from '../session-folders.mjs'

const temps = []
function makeTemp(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  temps.push(dir)
  return dir
}

afterEach(() => {
  while (temps.length > 0) rmSync(temps.pop(), { recursive: true, force: true })
})

describe('SessionFolders', () => {
  it('lists only .ambient files, ignores .wav and dotfiles, persists, reads by key, and removes without deleting', async () => {
    const dataDir = makeTemp('at-sf-data-')
    const albumDir = makeTemp('at-sf-album-')
    const subDir = join(albumDir, 'Act 2')
    mkdirSync(subDir, { recursive: true })
    const cue1 = join(albumDir, '01_Intro.ambient')
    const cue2 = join(subDir, '02_Finale.ambient')
    const wav = join(albumDir, 'ignore.wav')
    const hidden = join(albumDir, '.hidden.ambient')
    writeFileSync(cue1, Buffer.from('PK-intro'))
    writeFileSync(cue2, Buffer.from('PK-finale'))
    writeFileSync(wav, Buffer.from('RIFF'))
    writeFileSync(hidden, Buffer.from('PK-hidden'))

    const changes = []
    const folders = new SessionFolders({
      dir: dataDir,
      home: () => albumDir,
      dialogs: { pick: async () => albumDir },
      onChange: (status) => changes.push(status),
      watching: { settleMs: 0, quietMs: 0, pollMs: 60_000 },
    })

    const added = await folders.add()
    assert.ok(added?.added)
    assert.equal(added.folders.length, 1)
    assert.deepEqual(
      added.folders[0].files.map((f) => f.name).sort(),
      ['01_Intro.ambient', 'Act 2/02_Finale.ambient'],
    )
    assert.equal(existsSync(join(dataDir, SESSION_FOLDERS_FILE)), true)
    const saved = JSON.parse(readFileSync(join(dataDir, SESSION_FOLDERS_FILE), 'utf8'))
    assert.equal(saved.folders.length, 1)
    assert.ok(changes.length >= 1)

    const intro = added.folders[0].files.find((f) => f.name === '01_Intro.ambient')
    const read = await folders.read(intro.key)
    assert.equal(read.path, cue1)
    assert.equal(read.name, '01_Intro')
    assert.equal(Buffer.from(read.bytes).toString('utf8'), 'PK-intro')

    const unknown = await folders.read('deadbeef')
    assert.match(unknown.error, /no longer listed/i)

    // Reopening from persisted session-folders.json restores the folder
    const restored = new SessionFolders({
      dir: dataDir,
      home: () => albumDir,
      dialogs: { pick: async () => null },
      watching: { settleMs: 0, quietMs: 0, pollMs: 60_000 },
    })
    await restored.start()
    assert.equal(restored.status().folders.length, 1)
    assert.equal(restored.status().folders[0].files.length, 2)
    restored.close()

    // Removing forgets the folder without deleting files on disk
    const afterRemove = await folders.remove(added.added)
    assert.equal(afterRemove.folders.length, 0)
    assert.equal(existsSync(cue1), true)
    assert.equal(existsSync(cue2), true)
    folders.close()
  })

  it('returns null when the folder dialog is cancelled', async () => {
    const dataDir = makeTemp('at-sf-cancel-')
    const folders = new SessionFolders({
      dir: dataDir,
      home: () => dataDir,
      dialogs: { pick: async () => null },
    })
    assert.equal(await folders.add(), null)
    assert.deepEqual(folders.status(), { folders: [] })
    folders.close()
  })
})
