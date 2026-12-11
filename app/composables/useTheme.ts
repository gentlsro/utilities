// Server: the requests (one Nuxt app each) whose HTML already carries the theme class
const appsWithThemeHead = new WeakSet<object>()

type Theme = 'dark' | 'light'

function useThemeState() {
  const prefersDark = usePreferredDark()
  const themeCookie = useCookie<Theme | undefined>('theme', {
    domain: usePreferenceCookieDomain(),
  })
  const nuxtApp = useNuxtApp()

  // The source of truth for the theme. The cookie ref is not: `useCookie` replays every write through the async
  // `cookieStore` change events, so after rapid toggles it briefly holds stale values (see the cookie watcher below)
  const theme = ref<Theme | undefined>(themeCookie.value)

  // Without a cookie the server cannot see the OS preference and renders light: hydration keeps that value, and the
  // first mount stores the preference in the cookie (see `onMounted`), which re-renders in the preferred theme
  const color = computed(() => {
    return theme.value ?? (nuxtApp.isHydrating ? 'light' : getPreferredColor())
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
  function getPreferredColor(): Theme {
    return prefersDark.value ? 'dark' : 'light'
  }

  function readCookieTheme(): Theme | undefined {
    return document.cookie.match(/(?:^|;\s*)theme=(dark|light)(?:;|$)/)?.[1] as Theme | undefined
  }

  function applyColor(val: Theme) {
    if (!import.meta.client) {
      return
    }

    document.documentElement.classList.remove('dark', 'light')
    document.documentElement.classList.add(val)
  }

  function setTheme(val: Theme) {
    theme.value = val
    themeCookie.value = val
  }

  function toggleDark(val?: boolean) {
    const next = val === undefined
      ? color.value === 'dark' ? 'light' : 'dark'
      : val ? 'dark' : 'light'

    setTheme(next)
  }

  function reset() {
    setTheme(getPreferredColor())
  }

  watch(theme, val => {
    if (val) {
      applyColor(val)
    }
  }, { flush: 'sync' })

  // The cookie ref changes on our own writes, on writes from other tabs (`useCookie` syncs them), and on the stale
  // replays of earlier writes. Only the cookie's current value counts, so a replayed old value never wins. Feeding a
  // stale replay back into the ref keeps its next write from being skipped as "unchanged"
  watch(themeCookie, () => {
    const current = readCookieTheme()

    if (!current) {
      return
    }

    theme.value = current

    if (themeCookie.value !== current) {
      themeCookie.value = current
    }
  }, { flush: 'post' })

  onMounted(() => {
    const current = theme.value ?? getPreferredColor()

    if (!themeCookie.value) {
      setTheme(current)
    } else {
      applyColor(current)
    }
  })

  return { color, isDark, toggleDark, reset }
}

export const useTheme = createSharedComposable(useThemeState)
