import { createResolver } from 'nuxt/kit'
import { prepareLocalNuxtLayers } from './prepare-layers.ts'

const { resolve } = createResolver(import.meta.url)

export default defineNuxtConfig({
  modules: [
    '@vueuse/nuxt',
    '@nuxtjs/i18n',
  ],

  $meta: {
    name: 'utilities',
  },

  imports: {
    imports: [
      { name: 'z', from: 'zod' },
      // Shared `utils/$t` also scans into the Vue app; higher priority keeps the real i18n `$t`.
      // Nitro still uses shared `$t` via `nitro.imports` below.
      { name: '$t', from: resolve('./app/utils/$t'), priority: 100 },
    ],
    dirs: [
      resolve('./app/constants'),
      resolve('./app/enums'),
      resolve('./app/functions'),
      resolve('./app/models'),
      resolve('./app/types'),

      // Shared
      resolve('./shared/regex'),
    ],
  },

  runtimeConfig: {
    public: {
      env: '',
      filesHost: '/api/files',
      transliterate: true,
      useUtc: false,
      domain: '',
    },
  },
  future: {
    compatibilityVersion: 5,
  },

  // These layers and Nuxt Image use Nitro's server autoimports under compatibility version 5.
  experimental: { nitroAutoImports: true },

  nitro: {
    imports: {
      dirsScanOptions: { fileFilter: () => false },

      imports: [
        // Types
        { name: 'Datetime', from: resolve('./shared/types/datetime.type.ts'), type: true },
        { name: 'DatetimeStrict', from: resolve('./shared/types/datetime.type.ts'), type: true },
        { name: 'TemporalDate', from: resolve('./shared/types/datetime.type.ts'), type: true },
        { name: 'IItem', from: resolve('./shared/types/item.type.ts'), type: true },
        { name: 'ObjectKey', from: resolve('./shared/types/object-key.type.ts'), type: true },

        // Utils
        { name: 'z', from: 'zod' },
        ...[
          'localTimeZone',
          'isTemporalDate',
          'isPlainDate',
          'isPlainDateTime',
          'isPlainYearMonth',
          'isZonedDateTime',
          'isInstant',
          'nowInstant',
          'now',
          'today',
          'toZonedDateTime',
          'toPlainDate',
          'toInstant',
          'startOf',
          'endOf',
          'isSameDay',
          'isBetweenDates',
          'formatDatePattern',
          'parseDatePattern',
        ].map(name => ({
          name,
          from: resolve('./shared/utils/date.ts'),
        })),
        { name: '$t', from: resolve('./shared/utils/$t.ts') },
        { name: 'generateUUID', from: resolve('./shared/utils/generate-uuid.ts') },

        // Object helpers (native)
        ...['get', 'set', 'has', 'toPath', 'pick', 'omit', 'isNil', 'isEmpty', 'isPlainObject'].map(name => ({
          name,
          from: resolve('./shared/utils/object-path.ts'),
        })),
        { name: 'isEqual', from: resolve('./shared/utils/is-equal.ts') },
        { name: 'merge', from: resolve('./shared/utils/merge.ts') },
      ],
    },

  },

  hooks: {
    ready(nuxt) {
      // Consuming apps choose their own compiler and mapper.
      if (nuxt.options.rootDir === resolve('.')) {
        const appTsConfig = {
          ...nuxt.options.typescript.appTsConfig,
          contentMappers: [
            { package: '@vue/content-mapper', include: ['../app/**/*', '../test/**/*', '../recipes/**/*'] },
          ],
        }

        nuxt.options.typescript.appTsConfig = appTsConfig
      }

      return prepareLocalNuxtLayers(nuxt)
    },
  },

  i18n: {
    autoDeclare: false,
    langDir: '../i18n',
    // Like `langDir`, relative to the module's `i18n/` directory; the file is at the layer's root
    vueI18n: '../i18n.config.ts',
    defaultLocale: 'en-US',
    compilation: {
      strictMessage: false,
      escapeHtml: false,
    },
    locales: [
      {
        code: 'en-US',
        file: 'en-US_utilities.json',
        dateFormat: 'MM/DD/YYYY',
        currency: 'USD',
        // (the browser language it matches, as the i18n module detects it; `name` is what a switcher shows)
        language: 'en-US',
        name: 'English',
        icon: 'i-emojione:flag-for-united-kingdom',
      },
      {
        code: 'cs-CZ',
        file: 'cs-CZ_utilities.json',
        dateFormat: 'DD.MM.YYYY',
        currency: 'CZK',
        language: 'cs-CZ',
        name: 'Česky',
        icon: 'i-emojione:flag-for-czechia',
      },
    ],
  },
})
