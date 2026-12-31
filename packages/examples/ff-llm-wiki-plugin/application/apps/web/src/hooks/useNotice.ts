import { useCallback, useEffect, useState } from 'react'

export interface Notice {
  kind: 'success' | 'error'
  text: string
}

/**
 * Manages a transient notice with auto-dismiss after 4.2 seconds.
 * Returns the current notice and a showNotice callback.
 */
export function useNotice(autoDismissMs = 4200) {
  const [notice, setNotice] = useState<Notice | null>(null)

  const showNotice = useCallback((kind: 'success' | 'error', text: string) => {
    setNotice({ kind, text })
  }, [])

  const dismissNotice = useCallback(() => setNotice(null), [])

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), autoDismissMs)
    return () => clearTimeout(t)
  }, [notice, autoDismissMs])

  return { notice, showNotice, dismissNotice }
}
