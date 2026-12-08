/**
 * The IANA time zone local (non-UTC) dates are displayed in; `undefined` is
 * the zone the code runs in.
 *
 * The server renders in its own zone and passes that zone to the client. A
 * component hydrating the server HTML formats in the server's zone first, so
 * its first render matches the server text, and switches to the browser's
 * zone once mounted. A component created after hydration starts in the
 * browser's zone.
 *
 * The zone applies to serialized instants only (see `isSerializedInstant`):
 * timestamps and date strings with a zone, the same instant on the server and
 * in the browser. Everything else is shown in the zone the code runs in:
 * - a date string without a zone (see `isWallClockDate`) is shown as written
 *   in every zone, so moving it to the server's zone would shift it;
 * - a `Date` or `DateValue` object is often built on each side in its own zone,
 *   such as `$date().startOf('day')`, so moving the browser's object to the
 *   server's zone would show another day. A `Date` revived from the payload
 *   is read the same way.
 * A value that must hydrate as the same instant in every zone is therefore
 * passed to SSR as a timestamp or as a string with a zone.
 */
export function useDisplayTimeZone() {
  const timeZone = shallowRef<string>()
  const nuxtApp = tryUseNuxtApp()

  // Unit tests may mount a component without a Nuxt app
  if (!nuxtApp) {
    return readonly(timeZone)
  }

  const serverTimeZone = useState('utilities-server-time-zone', getCurrentTimeZone)
  const isHydratingOtherZone = import.meta.client
    && nuxtApp.isHydrating
    && serverTimeZone.value !== getCurrentTimeZone()

  if (isHydratingOtherZone) {
    timeZone.value = serverTimeZone.value
    onMounted(() => timeZone.value = undefined)
  }

  return readonly(timeZone)
}

function getCurrentTimeZone() {
  return new Intl.DateTimeFormat().resolvedOptions().timeZone
}
