import { useEffect, useState } from 'react'

/**
 * Synces light/dark theme state from the document's `data-theme` attribute.
 * Observes attribute changes via MutationObserver.
 */
export function useThemeSync(): boolean {
  const [isLight, setIsLight] = useState(true)

  useEffect(() => {
    const syncTheme = () => setIsLight(document.documentElement.dataset.theme !== 'dark')
    syncTheme()
    const observer = new MutationObserver(syncTheme)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    })
    return () => observer.disconnect()
  }, [])

  return isLight
}
