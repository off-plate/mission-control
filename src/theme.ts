import { useEffect, useState } from 'react'

/* Light, Dark or Auto, per device (never synced), like the look and HUD. The
   Jar design system has both: light is the Health cards' paper and white, dark
   is the Jar page itself. `data-theme` on <html> is what jar.css reads. On a
   phone the Nothing shell's own skin follows, so one switch changes both. */
export type Theme = 'light' | 'dark' | 'auto'
export const THEMES: { id: Theme; label: string }[] = [
  { id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }, { id: 'auto', label: 'Auto' },
]
const KEY = 'mc:theme'
const SKIN_KEY = 'mc:skin'
export const THEME_BAR = { light: '#F8F7F3', dark: '#0E0E10' }

export function readTheme(): Theme {
  try { const v = localStorage.getItem(KEY); return v === 'dark' || v === 'light' ? v : 'auto' } catch { return 'auto' }
}
const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null
export function themeIsDark(t: Theme = readTheme()): boolean {
  return t === 'dark' || (t === 'auto' && !!mq?.matches)
}

/** Writes data-theme, the colour scheme and the browser bar colour. */
export function applyTheme(): void {
  const dark = themeIsDark()
  const root = document.documentElement
  root.setAttribute('data-theme', dark ? 'dark' : 'light')
  root.style.colorScheme = dark ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? THEME_BAR.dark : THEME_BAR.light)
  // Keep the phone shell's skin in step without raising its own event twice.
  try { localStorage.setItem(SKIN_KEY, dark ? 'nothing-dark' : 'nothing-light') } catch { /* private mode */ }
}

export function setTheme(t: Theme): void {
  try { localStorage.setItem(KEY, t) } catch { /* private mode */ }
  applyTheme()
  window.dispatchEvent(new CustomEvent('mc:theme', { detail: t }))
  window.dispatchEvent(new CustomEvent('mc:skin', { detail: themeIsDark(t) ? 'nothing-dark' : 'nothing-light' }))
}

applyTheme()
mq?.addEventListener?.('change', () => { if (readTheme() === 'auto') { applyTheme(); window.dispatchEvent(new CustomEvent('mc:theme')) } })

/** The choice on this device, live, and whether it is dark right now. */
export function useTheme(): { theme: Theme; dark: boolean } {
  const [t, set] = useState<Theme>(readTheme)
  useEffect(() => {
    const on = () => set(readTheme())
    window.addEventListener('mc:theme', on)
    return () => window.removeEventListener('mc:theme', on)
  }, [])
  return { theme: t, dark: themeIsDark(t) }
}
