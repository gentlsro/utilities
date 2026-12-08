#!/usr/bin/env node
// Moves app code from dayjs to the Temporal-backed `$date` of @gentl/utilities.
//
//   node packages/Utilities/scripts/dayjs-to-temporal.mjs <dir>...          dry run: lists the changes
//   node packages/Utilities/scripts/dayjs-to-temporal.mjs --write <dir>...  applies them
//
// `$date(...)` calls need no change. This rewrites what still says dayjs:
// - dayjs imports (also plugins and locales) and `dayjs.extend(...)` are dropped
// - `dayjs(...)` becomes `$date(...)`; `dayjs.utc`, `dayjs.tz` and `dayjs.unix` become `$date.utc`, `$date.tz`
//   and `$date.unix`; `dayjs.isDayjs` becomes `isDateValue`, `dayjs.duration` `$duration`
// - the `Dayjs` type (also `dayjs.Dayjs`) becomes `DateValue`, `ConfigType` becomes `Datetime` and `OptionType`
//   becomes `DateOptionType`; `ManipulateType`, `OpUnitType`, `QUnitType` and `UnitType` keep their names
// Inside a Nuxt layer (specs too) these names are auto-imported. Files outside a layer get an import from
// `@gentl/utilities/shared/utils/$date`. In Vue files only the scripts change. Files that set dayjs up (old `$date.ts` copies) are left alone and
// reported for deletion. It also lists what needs a person: plugins the apps never loaded, dayjs internals,
// aliased imports, a local variable named `dayjs` and global settings.

import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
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
const UTILITIES_DATE = '@gentl/utilities/shared/utils/$date'

const TYPE_RENAMES = {
  Dayjs: 'DateValue',
  ConfigType: 'Datetime',
  OptionType: 'DateOptionType',
}

/** `dayjs.X(` calls and what they become */
const CALL_RENAMES = [
  [/\bdayjs\.isDayjs\(/g, 'isDateValue('],
  [/\bdayjs\.isDuration\(/g, 'isDuration('],
  [/\bdayjs\.duration\(/g, '$duration('],
  [/\bdayjs\.(utc|tz|unix)\b/g, '$$date.$1'],
  [/\bdayjs\(/g, '$$date('],
]

const VALUE_NAMES = ['$date', '$duration', 'isDateValue', 'isDuration']

/** Patterns that need a person, with the reason shown in the report */
const MANUAL = [
  [/\.week\(/, '`.week()` came from dayjs\' weekOfYear plugin, which Utilities never loaded: use `.isoWeek()`'],
  [/\.(?:fromNow|toNow|from|to)\(\s*\$date|humanize\(/, 'relative time (`fromNow`, `humanize`) is not part of `$date`: use `Intl.RelativeTimeFormat`'],
  [/\.\$(?:[dyMDWHmsLux]|offset)\b/, 'dayjs internals (`$d`, `$y`...) do not exist on `$date`: use the public getters'],
  [/\bdayjs\.\w+/, 'a dayjs static that `$date` does not have (locale, extend, Ls...): replace it by hand'],
  [/\.locale\(\s*['"](?!en)/, '`.locale()` names come from `Intl`; check month and weekday forms (Czech genitive) where they are shown'],
]

const DAYJS_SOURCE = String.raw`['"]dayjs(?:\/esm)?(?:\/index\.js)?['"]`
const NAMED_IMPORT = new RegExp(String.raw`^import\s+(?:type\s+)?(?:(\w+)\s*,\s*)?\{([^}]*)\}\s+from\s+${DAYJS_SOURCE};?[ \t]*\n`, 'gm')
const DEFAULT_IMPORT = new RegExp(String.raw`^import\s+(?:\*\s+as\s+)?(\w+)\s+from\s+${DAYJS_SOURCE};?[ \t]*\n`, 'gm')
const PLUGIN_IMPORT = /^import\s+(?:\w+\s+from\s+)?['"]dayjs\/(?:esm\/)?(?:plugin|locale)\/[^'"]+['"];?[ \t]*\n/gm
const EXTEND_CALL = /^[ \t]*dayjs\.extend\([^)]*\);?[ \t]*\n/gm
const UTILITIES_IMPORT = /^(import\s+\{)([^}]*)(\}\s+from\s+['"][^'"]*\/\$date['"])/gm
const LOCAL_DAYJS = /\b(?:const|let|var|function)\s+dayjs\b|[(,]\s*dayjs\s*[:,)=]/

/** Files that set dayjs up (old `$date.ts` copies, the parity reference): delete them instead of migrating */
const SETUP_FILE = /(?:^|\/)(?:\$date|dayjs|reference-dayjs)\.[mc]?[jt]s$/

/** The new `$date` itself, its parity suite and this script */
const OWN_FILE = /\/date\/date-value'|\bclass (?:DateValue|DurationValue)\b|\.\/reference-dayjs'|dayjs-to-temporal/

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

/** Whether the file sits in a Nuxt app or layer, where `$date`, `DateValue` and friends are auto-imported */
function hasAutoImports(path) {
  let dir = resolve(path)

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

function usesName(text, name) {
  return new RegExp(String.raw`(?<![.\w$])${name.replace('$', '\\$')}\b`).test(text)
}

/**
 * @param {string} source
 * @param {boolean} explicit import from Utilities instead of relying on Nuxt auto-imports
 * @param {string[]} notes
 */
function migrate(source, explicit, notes) {
  /** Type names the file imported from dayjs */
  const importedTypes = new Set()
  let importedDayjs = false
  let text = source

  text = text.replace(NAMED_IMPORT, (_, defaultName, list) => {
    importedDayjs ||= !!defaultName

    for (const item of list.split(',')) {
      const [imported, local] = item.trim().replace(/^type\s+/, '').split(/\s+as\s+/)

      if (!imported) {
        continue
      }

      if (local && local !== imported) {
        notes.push(`imports \`${imported} as ${local}\` from dayjs: rename \`${local}\` by hand`)
      }

      importedTypes.add(imported)
    }

    return ''
  })

  text = text.replace(DEFAULT_IMPORT, (_, local) => {
    importedDayjs = true

    if (local !== 'dayjs') {
      notes.push(`imports dayjs as \`${local}\`: rename it to \`$date\``)
    }

    return ''
  })

  text = text.replace(PLUGIN_IMPORT, '').replace(EXTEND_CALL, '')

  // `dayjs(...)` calls: from a dayjs import, or from the auto-imported stand-in `$date.ts` had before
  if (LOCAL_DAYJS.test(text)) {
    notes.push('declares its own `dayjs`: its calls were left as they are')
  } else if (importedDayjs || /\bdayjs[.(]/.test(text)) {
    for (const [pattern, replacement] of CALL_RENAMES) {
      text = text.replace(pattern, replacement)
    }
  }

  // `Dayjs` and `dayjs.X` everywhere (the old stand-in auto-imported them), the other types where imported
  for (const [from, to] of Object.entries(TYPE_RENAMES)) {
    text = text.replace(new RegExp(String.raw`\bdayjs\.${from}\b`, 'g'), to)

    if (from === 'Dayjs' || importedTypes.has(from)) {
      text = text.replace(new RegExp(String.raw`(?<![.\w$])${from}\b`, 'g'), to)
    }
  }

  // `import { dayjs } from '.../$date'`: the stand-in is gone, import what replaced it
  text = text.replace(UTILITIES_IMPORT, (match, open, list, close) => {
    const specifiers = list.split(',').map(item => item.trim()).filter(Boolean)

    if (!specifiers.includes('dayjs')) {
      return match
    }

    const values = VALUE_NAMES.filter(name => usesName(text, name) && !specifiers.includes(name))
    const kept = specifiers.filter(item => item !== 'dayjs')

    return `${open} ${[...values, ...kept].join(', ')} ${close}`
  })

  if (text === source) {
    return text
  }

  // Blank lines left where imports were
  text = text.replace(/^\n+/, '').replace(/\n{3,}/g, '\n\n')

  if (explicit) {
    const values = VALUE_NAMES.filter(name => usesName(text, name) && !usesName(source, name))
    const types = [...new Set([...importedTypes].map(name => TYPE_RENAMES[name] ?? name))]

    if (usesName(text, 'DateValue') && !types.includes('DateValue')) {
      types.push('DateValue')
    }

    const specifiers = [...values, ...types.map(name => `type ${name}`)]

    if (specifiers.length) {
      const line = `import { ${specifiers.join(', ')} } from '${UTILITIES_DATE}'\n`

      text = line + (text.startsWith('import') ? '' : '\n') + text
    }
  }

  return text
}

let changed = 0
const notes = []

for (const root of roots) {
  for (const path of files(root)) {
    const source = readFileSync(path, 'utf8')
    const name = relative(process.cwd(), path)

    if (!/dayjs|Dayjs/.test(source)) {
      continue
    }

    if (SETUP_FILE.test(path) && /dayjs\.extend\(/.test(source)) {
      notes.push(`${name}: sets dayjs up; delete it once the app uses the Utilities layer's \`$date\``)
      continue
    }

    if (OWN_FILE.test(source) || /[/\\]test[/\\]date[/\\]/.test(path)) {
      continue
    }

    const fileNotes = []
    // Code outside a Nuxt layer gets an explicit import; specs run with the layer's auto-imports
    const explicit = !hasAutoImports(path)
    // In a Vue file only the scripts change; the template keeps its text
    const result = path.endsWith('.vue')
      ? source.replace(/(<script\b[^>]*>\n?)([\s\S]*?)(<\/script>)/g, (_, open, code, close) => {
          return open + migrate(code, explicit, fileNotes) + close
        })
      : migrate(source, explicit, fileNotes)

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
