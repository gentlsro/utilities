// `$date` runs on Temporal, native in current Chrome, Firefox and Node 26. Elsewhere the polyfill loads
// here, before other plugins and components can call `$date`. Code that calls `$date()` while modules
// load, before plugins run, does not get this guarantee.
export default defineNuxtPlugin({
  name: 'utilities:temporal',
  enforce: 'pre',
  async setup() {
    if (typeof Temporal === 'undefined') {
      await import('temporal-polyfill/global')
    }
  },
})
