// Server: the requests (one Nuxt app each) whose HTML already carries the theme class
const appsWithThemeHead = new WeakSet<object>()

function useThemeState() {
  const prefersDark = usePreferredDark()
  const themeCookie = useCookie<'dark' | 'light' | undefined>('theme', {
    domain: usePreferenceCookieDomain(),
  })
  const nuxtApp = useNuxtApp()

  // Without a cookie the server cannot see the OS preference and renders light: hydration keeps that value, and the
  // first mount stores the preference in the cookie (see `onMounted`), which re-renders in the preferred theme
  const color = computed(() => {
    return themeCookie.value ?? (nuxtApp.isHydrating ? 'light' : getPreferredColor())
  })

  // The `dark` class must be in the server HTML, otherwise a dark page paints light until it mounts. On the server
  // every caller gets its own state (no shared composable), so only the request's first caller adds the head entry
  if (import.meta.server && !appsWithThemeHead.has(nuxtApp)) {
    appsWithThemeHead.add(nuxtApp)
    useHead({ htmlAttrs: { class: color } })
  }

  const isDark = computed(() => {
    return color.value === 'dark'
  })

  // Utils
  function getPreferredColor(): 'dark' | 'light' {
    return prefersDark.value ? 'dark' : 'light'
  }

  function applyColor(theme: 'dark' | 'light') {
    if (!import.meta.client) {
      return
    }

    document.documentElement.classList.remove('dark', 'light')
    document.documentElement.classList.add(theme)
  }

  function toggleDark(val?: boolean) {
    const theme = val === undefined
      ? color.value === 'dark' ? 'light' : 'dark'
      : val ? 'dark' : 'light'

    themeCookie.value = theme
  }

  function reset() {
    themeCookie.value = getPreferredColor()
  }

  // Communication across tabs
  const { data, post } = useBroadcastChannel<string, string>({ name: 'theme' })

  watch(themeCookie, theme => {
    if (theme) {
      applyColor(theme)
      post(theme)
    }
  }, { flush: 'sync' })

  watch(data, theme => {
    if (theme === themeCookie.value) {
      return
    }

    toggleDark(theme === 'dark')
  })

  onMounted(() => {
    if (!themeCookie.value) {
      themeCookie.value = getPreferredColor()
    } else {
      applyColor(themeCookie.value)
    }
  })

  return { color, isDark, toggleDark, reset }
}

export const useTheme = createSharedComposable(useThemeState)
