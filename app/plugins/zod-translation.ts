import type { $ZodConfig } from 'zod/v4/core'

import { translateZodIssue } from '../functions/translate-zod-issue'

// The error map for every schema. Zod reads its config from `globalThis`, where all its copies share it. Importing
// Zod's `config` to set it would put 19 KB of Zod on every page (its core brings its utilities since 4.5), published
// pages included. The name is not part of Zod's API: `test/validation-translators.test.ts` fails if an update moves it.
export default defineNuxtPlugin(() => {
  const scope = globalThis as { __zod_globalConfig?: $ZodConfig }

  scope.__zod_globalConfig ??= {}
  scope.__zod_globalConfig.customError = translateZodIssue
})
