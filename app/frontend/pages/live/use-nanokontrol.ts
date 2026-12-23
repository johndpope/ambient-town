import { useEffect, useState, useSyncExternalStore, type RefObject } from 'react'

import type { StorageLike } from '@kieranklaassen/live-mix'

import type { AgentHost } from '@/agent/host'
import { NanokontrolConnection, type NanokontrolStatus } from '@/nanokontrol/connection'

export interface UseNanokontrolOptions {
  /** The page as the agent's tools hold it: the nanoKONTROL Studio acts through the same functions. */
  pageRef: RefObject<AgentHost | null>
  storage: StorageLike | null
}

export interface NanokontrolHandle {
  connection: NanokontrolConnection
  status: NanokontrolStatus
}

/**
 * A KORG nanoKONTROL Studio on the page: one connection for the life of the
 * page, reading the page as it stands on every frame. One connected on an
 * earlier visit is taken up again when the browser allows MIDI without asking.
 */
export function useNanokontrol({ pageRef, storage }: UseNanokontrolOptions): NanokontrolHandle {
  const [connection] = useState(
    () =>
      new NanokontrolConnection({
        host: {
          page: () => pageRef.current,
        },
        storage,
      }),
  )
  useEffect(() => {
    void connection.resume()
    const leave = () => void connection.dispose()
    const back = (event: PageTransitionEvent) => {
      if (event.persisted) void connection.resume()
    }
    window.addEventListener('pagehide', leave)
    window.addEventListener('pageshow', back)
    return () => {
      window.removeEventListener('pagehide', leave)
      window.removeEventListener('pageshow', back)
      void connection.dispose()
    }
  }, [connection])
  const status = useSyncExternalStore(connection.onChange, connection.status)
  return { connection, status }
}
