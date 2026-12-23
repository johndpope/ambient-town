// @vitest-environment jsdom

import { useSyncExternalStore } from 'react'

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { NanokontrolConnection } from '@/nanokontrol/connection'
import { createNanokontrolConnectionRig, type NanokontrolConnectionRig } from '@/nanokontrol/testing'
import NanokontrolPanel from '@/pages/live/nanokontrol-panel'

import { undescribedControls } from './info-coverage'

const rigs: NanokontrolConnectionRig[] = []

async function rig(options: Parameters<typeof createNanokontrolConnectionRig>[0] = {}): Promise<NanokontrolConnectionRig> {
  const made = await createNanokontrolConnectionRig(options)
  rigs.push(made)
  return made
}

afterEach(async () => {
  cleanup()
  for (const r of rigs.splice(0)) {
    await r.connection.dispose()
    await r.engine.close()
  }
})

function Panel({ connection, enabled = true }: { connection: NanokontrolConnection; enabled?: boolean }) {
  const status = useSyncExternalStore(connection.onChange, connection.status)
  return <NanokontrolPanel enabled={enabled} connection={connection} status={status} />
}

describe('NanokontrolPanel', () => {
  it('connects, switches mode and bank, toggles options, and disconnects with full info coverage', async () => {
    const { connection } = await rig({ sysex: false })
    const { container } = render(<Panel connection={connection} />)

    expect(screen.getByTestId('nanokontrol-connect').textContent).toBe('Connect nanoKONTROL')
    expect(undescribedControls(container)).toEqual([])

    fireEvent.click(screen.getByTestId('nanokontrol-connect'))
    await waitFor(() => expect(screen.getByTestId('nanokontrol-status').textContent).toMatch(/Scene 1 · Stems 1–8/))
    expect(undescribedControls(container)).toEqual([])

    fireEvent.click(screen.getByTestId('nanokontrol-bank-1'))
    expect(screen.getByTestId('nanokontrol-status').textContent).toMatch(/Stems 9–16/)
    expect(undescribedControls(container)).toEqual([])

    fireEvent.click(screen.getByTestId('nanokontrol-bank-7'))
    expect(screen.getByTestId('nanokontrol-status').textContent).toMatch(/Main/)
    expect(undescribedControls(container)).toEqual([])

    fireEvent.click(screen.getByTestId('nanokontrol-mode-perform'))
    expect(screen.getByTestId('nanokontrol-status').textContent).toMatch(/Perform/)
    expect(undescribedControls(container)).toEqual([])

    fireEvent.click(screen.getByTestId('nanokontrol-auto-mixer'))
    fireEvent.click(screen.getByTestId('nanokontrol-unity-cap'))
    fireEvent.click(screen.getByTestId('nanokontrol-toggle-buttons'))
    expect(connection.status().settings).toMatchObject({
      autoShowMixer: false,
      unityCap: false,
      toggleButtons: false,
    })

    fireEvent.click(screen.getByTestId('nanokontrol-disconnect'))
    await waitFor(() => expect(screen.getByTestId('nanokontrol-connect')).toBeTruthy())
    expect(undescribedControls(container)).toEqual([])
  })

  it('shows error when no device is found', async () => {
    const { connection } = await rig({ plugged: false })
    const { container } = render(<Panel connection={connection} />)
    fireEvent.click(screen.getByTestId('nanokontrol-connect'))
    await waitFor(() => expect(screen.getByTestId('nanokontrol-status').textContent).toMatch(/No KORG nanoKONTROL Studio/))
    expect(undescribedControls(container)).toEqual([])
  })

  it('explains when Web MIDI is unsupported', () => {
    const connection = new NanokontrolConnection({ host: { page: () => null }, storage: null })
    const { container } = render(<Panel connection={connection} />)
    expect(screen.getByTestId('nanokontrol-status').textContent).toMatch(/No MIDI in this browser/)
    expect(undescribedControls(container)).toEqual([])
  })
})
