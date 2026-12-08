#!/usr/bin/env node
// Moves app code from direct dayjs imports to the Temporal-backed `$date` of @gentl/utilities.
//
//   node packages/Utilities/scripts/dayjs-to-temporal.mjs <dir>...          dry run: lists the changes
//   node packages/Utilities/scripts/dayjs-to-temporal.mjs --write <dir>...  applies them
//
// `$date(...)` calls need no change. This only rewrites what bypassed `$date`:
// - `import dayjs from 'dayjs'` (or 'dayjs/esm') is dropped: Nuxt auto-imports the `dayjs` stand-in
//   from Utilities, which keeps `dayjs(...)`, `dayjs.utc`, `dayjs.tz`, `dayjs.isDayjs` and `dayjs.duration`
// - dayjs plugin and locale imports and `dayjs.extend(...)` calls are dropped
// - dayjs types become the Utilities ones: `Dayjs`, `ManipulateType`, `OpUnitType`, `QUnitType` and
//   `UnitType` keep their names (auto-imported), `ConfigType` becomes `Datetime`, `OptionType`
//   becomes `DateOptionType`, `dayjs.Dayjs` becomes `Dayjs`
// - specs and files outside a Nuxt layer (no auto-imports) get `import { dayjs } from '@gentl/utilities/shared/utils/$date'`
// Files that set dayjs up (old `$date.ts` copies) are left alone and reported for deletion. It also lists
// what needs a person: plugins the apps never loaded, dayjs internals, aliased imports and global settings.

import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import process from 'node:process'

const args = process.argv.slice(2)
const write = args.includes('--write')
const roots = args.filter(arg => arg !== '--write')

if (!roots.length) {
  console.error('Usage: dayjs-to-temporal.mjs [--write] <dir>...')
  process.exit(1)
}

const SKIP_DIRS = new Set(['node_modules', 'dist'])
const EXTENSIONS = /\.(?:ts|tsx|vue|js|mjs)$/

const TYPE_RENAMES = {
  ConfigType: 'Datetime',
  OptionType: 'DateOptionType',
}

/** Patterns that need a person, with the reason shown in the report */
const MANUAL = [
  [/\.week\(/, '`.week()` came from dayjs\' weekOfYear plugin, which Utilities never loaded: use `.isoWeek()`'],
  [/\.(?:fromNow|toNow|from|to)\(\s*\$date|humanize\(/, 'relative time (`fromNow`, `humanize`) is not part of `$date`: use `Intl.RelativeTimeFormat`'],
  [/\.\$(?:[dyMDWHmsLux]|offset)\b/, 'dayjs internals (`$d`, `$y`...) do not exist on `$date`: use the public getters'],
  [/dayjs\.(?:locale|Ls|tz\.setDefault|updateLocale)\(/, 'global dayjs locale or zone settings have no `$date` equivalent: pass the zone with `.tz()`'],
  [/\.locale\(\s*['"](?!en)/, '`.locale()` names come from `Intl`; check month and weekday forms (Czech genitive) where they are shown'],
]

function* files(dir) {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry) || entry.startsWith('.')) {
      continue
    }

    const path = join(dir, entry)

    if (statSync(path).isDirectory()) {
      yield* files(path)
    } else if (EXTENSIONS.test(entry)) {
      yield path
    }
  }
}

/** Whether the file sits in a Nuxt app or layer, where `dayjs`, `Dayjs` and friends are auto-imported */
function hasAutoImports(path) {
  let dir = path

  while (dir.includes('/')) {
    dir = dir.slice(0, dir.lastIndexOf('/'))

    try {
      if (readdirSync(dir).some(entry => /^nuxt\.config\.[mc]?[jt]s$/.test(entry))) {
        return true
      }
    } catch {
      return false
    }
  }

  return false
}

const DAYJS_SOURCE = String.raw`['"]dayjs(?:\/esm)?(?:\/index\.js)?['"]`
const NAMED_IMPORT = new RegExp(String.raw`^import\s+(?:type\s+)?(?:(\w+)\s*,\s*)?\{([^}]*)\}\s+from\s+${DAYJS_SOURCE};?[ \t]*\n`, 'gm')
const DEFAULT_IMPORT = new RegExp(String.raw`^import\s+(?:\*\s+as\s+)?(\w+)\s+from\s+${DAYJS_SOURCE};?[ \t]*\n`, 'gm')

/** Files that set dayjs up (old `$date.ts` copies, the parity reference): delete them instead of migrating */
const SETUP_FILE = /(?:^|\/)(?:\$date|dayjs|reference-dayjs)\.[mc]?[jt]s$/

/**
 * @param {string} source
 * @param {boolean} explicit import from Utilities instead of relying on Nuxt auto-imports
 * @param {string[]} notes
 */
function migrate(source, explicit, notes) {
  const names = new Set()
  let text = source

  text = text.replace(NAMED_IMPORT, (_, defaultName, list) => {
    if (defaultName) {
      names.add('dayjs')
    }

    for (const item of list.split(',')) {
      const [imported, local] = item.trim().replace(/^type\s+/, '').split(/\s+as\s+/)

      if (!imported) {
        continue
      }

      if (local && local !== imported) {
        notes.push(`imports \`${imported} as ${local}\` from dayjs: rename \`${local}\` by hand`)
      }

      names.add(TYPE_RENAMES[imported] ?? imported)
    }

    return ''
  })

  // Rename what the file imported from dayjs, and `dayjs.X` everywhere
  for (const [from, to] of Object.entries(TYPE_RENAMES)) {
    if (names.has(to)) {
      text = text.replace(new RegExp(String.raw`(?<![.\w])${from}\b`, 'g'), to)
    }

    const qualified = new RegExp(String.raw`\bdayjs\.${from}\b`, 'g')

    if (qualified.test(text)) {
      text = text.replace(qualified, to)
      names.add(to)
    }
  }

  text = text.replace(DEFAULT_IMPORT, (_, local) => {
    names.add('dayjs')

    if (local !== 'dayjs') {
      notes.push(`imports dayjs as \`${local}\`: rename it to \`dayjs\` or \`$date\``)
    }

    return ''
  })

  text = text
    // Plugin and locale imports: `import utc from 'dayjs/plugin/utc'`, `import 'dayjs/esm/locale/cs'`
    .replace(/^import\s+(?:\w+\s+from\s+)?['"]dayjs\/(?:esm\/)?(?:plugin|locale)\/[^'"]+['"];?[ \t]*\n/gm, '')
    // `dayjs.extend(utc)`
    .replace(/^[ \t]*dayjs\.extend\([^)]*\);?[ \t]*\n/gm, '')

  if (text !== source) {
    // Blank lines left where imports were
    text = text.replace(/^\n+/, '').replace(/\n{3,}/g, '\n\n')
  }

  if (/\bdayjs\.Dayjs\b/.test(text)) {
    text = text.replace(/\bdayjs\.Dayjs\b/g, 'Dayjs')
    names.add('Dayjs')
  }

  if (explicit && names.size && text !== source) {
    const values = [...names].filter(name => name === 'dayjs')
    const types = [...names].filter(name => name !== 'dayjs').map(name => `type ${name}`)
    const line = `import { ${[...values, ...types].join(', ')} } from '@gentl/utilities/shared/utils/$date'\n`

    text = line + (text.startsWith('import') ? '' : '\n') + text
  }

  return text
}

let changed = 0
const notes = []

for (const root of roots) {
  for (const path of files(root)) {
    const source = readFileSync(path, 'utf8')
    const name = relative(process.cwd(), path)

    // Skips the new `$date` itself (and this script)
    if (!/dayjs|Dayjs/.test(source) || /\bGentl(?:Date|Duration)\b|dayjs-to-temporal/.test(source)) {
      continue
    }

    if (SETUP_FILE.test(path) && /dayjs\.extend\(/.test(source)) {
      notes.push(`${name}: sets dayjs up; delete it once the app uses the Utilities layer's \`$date\``)
      continue
    }

    const fileNotes = []
    // Specs and code outside a Nuxt layer get an explicit import
    const explicit = !hasAutoImports(path) || /\.(?:spec|test)\.[jt]s$/.test(path)
    const result = migrate(source, explicit, fileNotes)

    fileNotes.forEach(note => notes.push(`${name}: ${note}`))

    if (result !== source) {
      changed++
      console.log(`${write ? 'updated' : 'would update'} ${name}`)

      if (write) {
        writeFileSync(path, result)
      }
    }

    result.split('\n').forEach((line, index) => {
      for (const [pattern, reason] of MANUAL) {
        if (pattern.test(line)) {
          notes.push(`${name}:${index + 1}: ${reason}`)
        }
      }
    })
  }
}

console.log(`\n${changed} file(s) ${write ? 'updated' : 'to update'}`)

if (notes.length) {
  console.log(`\nNeeds a person (${notes.length}):`)
  notes.forEach(note => console.log(`- ${note}`))
}
