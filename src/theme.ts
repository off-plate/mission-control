import { useEffect, useState } from 'react'

/* Light, Dark or Auto, per device (never synced), like the look and HUD. The
   Jar design system has both: light is the Health cards' paper and white, dark
   is the Jar page itself. `data-theme` on <html> is what jar.css reads. On a
   phone the Nothing shell's own skin follows, so one switch changes both. */
export type Theme = 'page' | 'light' | 'dark'
export const THEMES: { id: Theme; label: string }[] = [
  { id: 'page', label: 'Per page' }, { id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' },
]
const KEY = 'mc:theme'
const SKIN_KEY = 'mc:skin'
const FIX_KEY = 'mc:theme-v2' // clears the dark skin the first Jar build forced
export const THEME_BAR = { light: '#F8F7F3', dark: '#0E0E10' }

/* Per page (the default): every page keeps the mode it always had, light pages
   light and the dark Jar pages dark. Light or Dark forces the whole app. */
export function readTheme(): Theme {
  try { const v = localStorage.getItem(KEY); return v === 'dark' || v === 'light' ? v : 'page' } catch { return 'page' }
}
export function themeIsDark(t: Theme = readTheme()): boolean {
  return t === 'dark'
}

/** Writes data-theme, the colour scheme and the browser bar colour. */
export function applyTheme(): void {
  const dark = themeIsDark()
  const root = document.documentElement
  root.setAttribute('data-theme', dark ? 'dark' : 'light')
  root.style.colorScheme = dark ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? THEME_BAR.dark : THEME_BAR.light)
  // Keep the phone shell's skin in step without raising its own event twice.
  // Per page leaves the phone skin alone; Light or Dark pins it.
  try {
    if (readTheme() === 'page') { if (localStorage.getItem(FIX_KEY) !== '1') { localStorage.removeItem(SKIN_KEY); localStorage.setItem(FIX_KEY, '1') } }
    else localStorage.setItem(SKIN_KEY, dark ? 'nothing-dark' : 'nothing-light')
  } catch { /* private mode */ }
}

export function setTheme(t: Theme): void {
  try { localStorage.setItem(KEY, t) } catch { /* private mode */ }
  applyTheme()
  window.dispatchEvent(new CustomEvent('mc:theme', { detail: t }))
  window.dispatchEvent(new CustomEvent('mc:skin', { detail: themeIsDark(t) ? 'nothing-dark' : 'nothing-light' }))
}

applyTheme()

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
