const STORAGE_KEY = 'morse-code-theme'
const DEFAULT_THEME = 'dark'
const THEME_COLORS = {
  dark: '#0c0e14',
  light: '#f4f1e8'
}

const isValidTheme = value => value === 'dark' || value === 'light'

const readTheme = () => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return isValidTheme(saved) ? saved : null
  } catch {
    return null
  }
}

const saveTheme = theme => {
  try {
    localStorage.setItem(STORAGE_KEY, theme)
  } catch {
    /* El cambio sigue activo durante la sesión. */
  }
}

const updateThemeColor = theme => {
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', THEME_COLORS[theme])
}

const applyTheme = theme => {
  const next = isValidTheme(theme) ? theme : DEFAULT_THEME
  document.documentElement.dataset.theme = next
  updateThemeColor(next)
  return next
}

export const initTheme = () => {
  const toggle = document.querySelector('#theme-toggle')
  const initial = applyTheme(readTheme() ?? DEFAULT_THEME)

  if (!toggle) return

  toggle.checked = initial === 'light'
  toggle.addEventListener('change', () => {
    const theme = toggle.checked ? 'light' : 'dark'
    applyTheme(theme)
    saveTheme(theme)
  })
}
