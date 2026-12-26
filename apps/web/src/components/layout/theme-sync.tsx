'use client'

import { useEffect } from 'react'
import { useThemeStore } from '@/stores/theme-store'

/**
 * Keeps the theme store in sync with the system, other tabs and `<html>`. Mounted once in the root
 * layout, because the theme toggle is not always on the page (the phone sidebar unmounts it).
 */
export function ThemeSync() {
  const initThemeSync = useThemeStore((s) => s.initThemeSync)
  useEffect(() => initThemeSync(), [initThemeSync])
  return null
}
