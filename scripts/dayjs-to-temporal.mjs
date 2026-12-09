#!/usr/bin/env node
// Migrates app code from dayjs / legacy `$date` to native Temporal + `@gentl/utilities` date helpers.
//
//   node packages/Utilities/scripts/dayjs-to-temporal.mjs <dir>...          dry run: lists rewrites and manual items
//   node packages/Utilities/scripts/dayjs-to-temporal.mjs --write <dir>...  applies safe rewrites in place
//
// Safe mechanical rewrites (applied automatically):
// - drops dayjs imports (plugins and locales too) and `dayjs.extend(...)`
// - renames `Dayjs` / `DateValue` -> `TemporalDate`, `ConfigType` -> `Datetime`
// - rewrites unambiguous patterns (`dayjs().format('YYYY-MM-DD')` -> `today().toString()`,
//   `dayjs(x).format('YYYY-MM-DD')` -> `toPlainDate(x)?.toString()`, `dayjs(x).toISOString()` -> `toInstant(x)?.toString()`,
//   `dayjs(x).valueOf()` -> `toInstant(x)?.epochMilliseconds`, `dayjs(x).isValid()` -> `!!toZonedDateTime(x)`,
//   `dayjs.isDayjs` / `isDateValue` -> `isTemporalDate`, `dayjs.utc(x)` -> `toZonedDateTime(x, { utc: true })`,
//   `dayjs.tz(x, zone)` -> `toZonedDateTime(x, { timeZone: zone })`, `dayjs()` -> `now()`, `dayjs.utc()` -> `now('UTC')`)
//
// Ambiguous or off-by-one sites (flagged for human review, never silently guessed):
// - remaining `$date(...)` / `dayjs(...)` calls (choose `toPlainDate`, `toZonedDateTime`, or `toInstant`)
// - `.month()` (0-based in dayjs -> 1-based `.month` in Temporal)
// - `.day()` (0=Sunday in dayjs -> 1=Monday..7=Sunday `.dayOfWeek` in Temporal)
// - `.date()`, `.year()`, `.hour()`, `.add()`, `.subtract()`, `.startOf()`, `.endOf()`, `.diff()`, `.isBefore()`, `.format()`, `$duration()`

import { readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { basename, join, relative, resolve } from 'node:path'
import process from 'node:process'

const args = process.argv.slice(2)
const write = args.includes('--write')
const roots = args.filter(arg => arg !== '--write').map(arg => realpathSync(arg))

if (!roots.length) {
  console.error('Usage: dayjs-to-temporal.mjs [--write] <dir>...')
  process.exit(1)
}

const SKIP_DIRS = new Set(['node_modules', 'dist', '.nuxt', '.output'])
const EXTENSIONS = /\.(?:ts|tsx|vue|js|mjs)$/
const UTILITIES_DATE = '@gentl/utilities/shared/utils/date'
const UTILITIES_DATETIME_TYPE = '@gentl/utilities/shared/types/datetime.type'

const TYPE_RENAMES = {
  Dayjs: 'TemporalDate',
  DateValue: 'TemporalDate',
  ConfigType: 'Datetime',
}

const HELPER_NAMES = [
  'today',
  'now',
  'nowInstant',
  'toPlainDate',
  'toZonedDateTime',
  'toInstant',
  'isTemporalDate',
]

const TYPE_NAMES = ['TemporalDate', 'Datetime']

/** dayjs unit names (long, plural and short) -> Temporal duration fields */
const DURATION_FIELDS = Object.fromEntries(Object.entries({
  years: ['year', 'years', 'y'],
  months: ['month', 'months', 'M'],
  weeks: ['week', 'weeks', 'w'],
  days: ['day', 'days', 'd'],
  hours: ['hour', 'hours', 'h'],
  minutes: ['minute', 'minutes', 'm'],
  seconds: ['second', 'seconds', 's'],
  milliseconds: ['millisecond', 'milliseconds', 'ms'],
}).flatMap(([field, units]) => units.map(unit => [unit, field])))

const ADD_WITH_UNIT = new RegExp(
  String.raw`\.(add|subtract)\(([^,()\n]+(?:\([^()\n]*\)[^,()\n]*)?),\s*['"](${Object.keys(DURATION_FIELDS).join('|')})['"]\s*\)`,
  'g',
)

/** Safe mechanical rewrites (applied only where the Temporal target type is unambiguous) */
const SAFE_REWRITES = [
  // `$date(undefined)` is now, like `$date()`
  [/(?<![.\w$])(dayjs|\$date)(\.utc)?\(\s*undefined\s*\)/g, '$1$2()'],

  // No-arg calls
  [/(?<![.\w$])(?:dayjs|\$date)\(\s*\)\.format\(\s*['"]YYYY-MM-DD['"]\s*\)/g, 'today().toString()'],
  [/(?<![.\w$])(?:dayjs|\$date)\(\s*\)\.format\(\s*['"]YYYY-MM['"]\s*\)/g, 'today().toPlainYearMonth().toString()'],
  [/(?<![.\w$])(?:dayjs|\$date)\(\s*\)\.toISOString\(\s*\)/g, 'nowInstant().toString()'],
  [/(?<![.\w$])(?:dayjs|\$date)\(\s*\)\.valueOf\(\s*\)/g, 'Date.now()'],
  [/(?<![.\w$])(?:dayjs|\$date)\.utc\(\s*\)\.toISOString\(\s*\)/g, 'nowInstant().toString()'],
  [/(?<![.\w$])(?:dayjs|\$date)\.utc\(\s*\)\.format\(\s*['"]YYYY-MM-DD['"]\s*\)/g, 'today(\'UTC\').toString()'],
  [/(?<![.\w$])(?:dayjs|\$date)\.utc\(\s*\)/g, 'now(\'UTC\')'],
  [/(?<![.\w$])(?:dayjs|\$date)\(\s*\)/g, 'now()'],

  // Type guards
  [/\bdayjs\.isDayjs\(/g, 'isTemporalDate('],
  [/\bisDateValue\(/g, 'isTemporalDate('],

  // Single-argument conversions. An argument that may be `undefined` on purpose (`x ?? undefined`, `a?.b`,
  // `a || b`) is left alone: dayjs read `undefined` as now, the helpers return `undefined`
  [/(?<![.\w$])(?:dayjs|\$date)\(((?:(?!\?\?|\?\.|\|\|)[^,()\n])+)\)\.format\(\s*['"]YYYY-MM-DD['"]\s*\)/g, 'toPlainDate($1)?.toString()'],
  [/(?<![.\w$])(?:dayjs|\$date)\(((?:(?!\?\?|\?\.|\|\|)[^,()\n])+)\)\.format\(\s*['"]YYYY-MM['"]\s*\)/g, 'toPlainDate($1)?.toPlainYearMonth().toString()'],
  [/(?<![.\w$])(?:dayjs|\$date)\(((?:(?!\?\?|\?\.|\|\|)[^,()\n])+)\)\.toISOString\(\s*\)/g, 'toInstant($1)?.toString()'],
  [/(?<![.\w$])(?:dayjs|\$date)\(((?:(?!\?\?|\?\.|\|\|)[^,()\n])+)\)\.valueOf\(\s*\)/g, 'toInstant($1)?.epochMilliseconds'],
  [/(?<![.\w$])(?:dayjs|\$date)\(((?:(?!\?\?|\?\.|\|\|)[^,()\n])+)\)\.isValid\(\s*\)/g, '!!toZonedDateTime($1)'],
  [/(?<![.\w$])(?:dayjs|\$date)\.utc\(((?:(?!\?\?|\?\.|\|\|)[^,()\n])+)\)/g, 'toZonedDateTime($1, { utc: true })'],
  [/(?<![.\w$])(?:dayjs|\$date)\.tz\(([^,()\n]+),[ \t]*([^ \t,()\n][^,()\n]*)\)/g, 'toZonedDateTime($1, { timeZone: $2 })'],
  [/(?<![.\w$])(?:dayjs|\$date)\.unix\(([^,()\n]+)\)/g, 'Temporal.Instant.fromEpochMilliseconds(($1) * 1000)'],

  // `.add(n, 'day')` -> `.add({ days: n })`: the amount and a literal unit say it all, whatever the receiver
  [ADD_WITH_UNIT, (_, method, amount, unit) => `.${method}({ ${DURATION_FIELDS[unit]}: ${amount.trim()} })`],
]

/** Patterns that require human review (ambiguous Temporal type or off-by-one semantics) */
const MANUAL_CHECKS = [
  [/(?<![.\w$])(?:toZonedDateTime|toPlainDate|toInstant)\((?:[^()\n]|\([^()\n]*\))*\)\.(?!\?)/, 'a `to*()` helper returns `undefined` for an empty or invalid input: handle it before chaining (`?.`, a fallback, or `!` where the value is known)'],
  [/(?<![.\w$])(?:dayjs|\$date)\([^()\n]*(?:\?\?\s*undefined|\?\.|\|\|)/, '`undefined` argument: dayjs read it as now, the Temporal helpers return `undefined` (use `?? now()` / `?? today()` where now was meant)'],
  [/(?<![.\w$])(?:dayjs|\$date)\(/, 'remaining `dayjs(...)` / `$date(...)` call: choose `toPlainDate`, `toZonedDateTime`, or `toInstant` (note: `undefined` returns `undefined`, not now)'],
  [/(?<![.\w$])(?:dayjs\.duration|\$duration|DurationValue|isDuration)\b/, 'duration helper removed: use `Temporal.Duration`, `useDuration()`, or plain milliseconds'],
  [/\.month\(/, '`.month()` is 0-based in dayjs (0..11) and 1-based property `.month` (1..12) in Temporal (set with `.with({ month })`)'],
  [/\.day\(/, '`.day()` is 0=Sunday in dayjs; Temporal `.dayOfWeek` is 1=Monday..7=Sunday (use `dayOfWeek % 7` for Sunday=0)'],
  [/\.date\(/, '`.date()` is day-of-month in dayjs; Temporal uses `.day` (set with `.with({ day })`)'],
  [/\.(?:year|hour|minute|second|millisecond|daysInMonth)\(/, 'getter/setter method: Temporal uses readonly properties (`.year`, `.hour`, `.daysInMonth`) and `.with({ ... })`'],
  [/\.(?:startOf|endOf)\(/, '`.startOf()`/`.endOf()`: use `startOf(date, unit)` / `endOf(date, unit)` from `@gentl/utilities`'],
  [/\.(?:isSame|isBefore|isAfter|isSameOrBefore|isSameOrAfter|isBetween)\(/, 'dayjs comparison method: use `Temporal.*.compare(a, b)`, `.equals()`, `isSameDay()`, or `isBetweenDates()`'],
  [/\.diff\(/, '`.diff()`: use Temporal `.since()` / `.until()` (or epoch millisecond difference for instants)'],
  [/\.(?:add|subtract)\(\s*[^,{]/, '`.add(n, unit)`/`.subtract(n, unit)`: Temporal takes a duration object, e.g. `.add({ days: 1 })`'],
  [/\.toDate\(\s*\)/, '`.toDate()`: Temporal has none; use `new Date(x.epochMilliseconds)` (or keep the Temporal value)'],
  [/\.valueOf\(\s*\)/, '`.valueOf()` throws on Temporal values (and `<`/`>` on them too): use `.epochMilliseconds` or `compare()`'],
  [/\.(?:tz|utc|local|utcOffset|unix|locale|week|isoWeek|isoWeekday|weekday|quarter|toJSON|clone)\(/, 'dayjs method with no Temporal namesake: `.withTimeZone(zone)` for `.tz()`, `.offset` for `.utcOffset()`, `.weekOfYear` for `.isoWeek()`, `.dayOfWeek` for `.isoWeekday()`, epoch fields for `.unix()`; Temporal values are immutable, so no `.clone()`'],
  [/\.format\(/, '`.format()`: use `.toString()`, `Intl.DateTimeFormat`, `useDateUtils().formatDate`, or `formatDatePattern()`'],
  [/\.\$(?:[dyMDWHmsLux]|offset)\b/, 'dayjs internal field (`$d`, `$y`...): use public Temporal properties'],
]

const DAYJS_SOURCE = String.raw`['"]dayjs(?:\/esm)?(?:\/index\.js)?['"]`
const NAMED_IMPORT = new RegExp(String.raw`^import\s+(?:type\s+)?(?:(\w+)\s*,\s*)?\{([^}]*)\}\s+from\s+${DAYJS_SOURCE};?[ \t]*\n`, 'gm')
const DEFAULT_IMPORT = new RegExp(String.raw`^import\s+(?:\*\s+as\s+)?(\w+)\s+from\s+${DAYJS_SOURCE};?[ \t]*\n`, 'gm')
const PLUGIN_IMPORT = /^import\s+(?:\w+\s+from\s+)?['"]dayjs\/(?:esm\/)?(?:plugin|locale)\/[^'"]+['"];?[ \t]*\n/gm
const EXTEND_CALL = /^[ \t]*dayjs\.extend\([^)]*\);?[ \t]*\n/gm
const LEGACY_DATE_IMPORT = /^import\s+(?:type\s+)?\{[^}]*\}\s+from\s+['"][^'"]*\/\$date['"];?[ \t]*\n/gm

/** Files that set dayjs up (old `$date.ts` copies): delete them instead of migrating */
const SETUP_FILE = /(?:^|\/)(?:\$date|dayjs|reference-dayjs)\.[mc]?[jt]s$/

function* walk(dir) {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry) || entry.startsWith('.')) {
      continue
    }

    const fullPath = join(dir, entry)

    if (statSync(fullPath).isDirectory()) {
      yield* walk(fullPath)
    } else if (EXTENSIONS.test(entry)) {
      yield fullPath
    }
  }
}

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

function migrateScript(source, explicit, notes) {
  let text = source

  text = text.replace(NAMED_IMPORT, '')
  text = text.replace(DEFAULT_IMPORT, (_, local) => {
    if (local !== 'dayjs') {
      notes.push(`imports dayjs as \`${local}\`: migrate \`${local}\` references by hand`)
    }

    return ''
  })
  text = text.replace(PLUGIN_IMPORT, '')
  text = text.replace(EXTEND_CALL, '')
  text = text.replace(LEGACY_DATE_IMPORT, '')

  // Namespace types (`dayjs.Dayjs`, `dayjs.ConfigType`)
  for (const [from, to] of Object.entries(TYPE_RENAMES)) {
    text = text.replace(new RegExp(String.raw`\bdayjs\.${from}\b`, 'g'), to)
    text = text.replace(new RegExp(String.raw`(?<![.\w$])${from}\b`, 'g'), to)
  }

  text = applySafeRewrites(text, shadowedHelpers(source))

  if (explicit) {
    // A second run must not import twice
    const imported = new Set([...text.matchAll(/^import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+['"]@gentl\/utilities\/[^'"]+['"]/gm)]
      .flatMap(match => match[1].split(',').map(name => name.trim()).filter(Boolean)))
    const neededHelpers = HELPER_NAMES.filter(name => !imported.has(name) && usesName(text, name))
    const neededTypes = TYPE_NAMES.filter(name => !imported.has(name) && usesName(text, name))
    const imports = []

    if (neededTypes.length) {
      imports.push(`import type { ${neededTypes.join(', ')} } from '${UTILITIES_DATETIME_TYPE}'`)
    }

    if (neededHelpers.length) {
      imports.push(`import { ${neededHelpers.join(', ')} } from '${UTILITIES_DATE}'`)
    }

    if (imports.length) {
      text = `${imports.join('\n')}\n${text}`
    }
  }

  return text
}

/** Helper names the file already uses for its own variables (`const now = $date()`): rewrites to them would shadow */
function shadowedHelpers(source) {
  return HELPER_NAMES.filter(name => new RegExp(String.raw`(?:\b(?:const|let|var|function)\s+|[({,]\s*)${name}\b(?!\s*\()`).test(source))
}

function applySafeRewrites(text, shadowed = []) {
  for (const [pattern, replacement] of SAFE_REWRITES) {
    if (typeof replacement === 'string' && shadowed.some(name => replacement.startsWith(`${name}(`))) {
      continue
    }

    text = text.replace(pattern, replacement)
  }

  return text
}

function migrateVue(source, explicit, notes) {
  const migrated = source.replace(/(<script\b[^>]*>\n?)([\s\S]*?)(<\/script>)/g, (_, open, body, close) => {
    return `${open}${migrateScript(body, explicit, notes)}${close}`
  })

  // The template reaches the helpers only through auto-imports; without them its sites are reported
  return explicit
    ? migrated
    : migrated.replace(/(<template\b[^>]*>)([\s\S]*)(<\/template>)/, (_, open, body, close) => {
        return `${open}${applySafeRewrites(body, shadowedHelpers(source))}${close}`
      })
}

/** Every site left for a person, with its line */
function findManualSites(text) {
  const sites = []

  for (const [pattern, reason] of MANUAL_CHECKS) {
    const global = new RegExp(pattern.source, `${pattern.flags.replace('g', '')}g`)

    for (const match of text.matchAll(global)) {
      sites.push({ line: text.slice(0, match.index).split('\n').length, reason })
    }
  }

  return sites.sort((a, b) => a.line - b.line)
}

let changedCount = 0
let manualCount = 0
let siteCount = 0
const setupFiles = []

for (const root of roots) {
  for (const file of walk(root)) {
    const rel = relative(realpathSync(process.cwd()), file)
    const source = readFileSync(file, 'utf8')

    if (/dayjs-to-temporal/.test(basename(file)) || /(?:^|\/)shared\/utils\/date\.ts$/.test(file) || /\btype DateValue\s*=\s*Temporal\./.test(source)) {
      continue
    }

    if (SETUP_FILE.test(rel)) {
      setupFiles.push(rel)
      continue
    }

    if (!/(?<![.\w$])(?:dayjs|\$date|\$duration|DateValue|DurationValue|isDateValue|isDuration)\b/.test(source)) {
      continue
    }

    const explicit = !hasAutoImports(file)
    const notes = []
    const migrated = file.endsWith('.vue')
      ? migrateVue(source, explicit, notes)
      : migrateScript(source, explicit, notes)

    const changed = migrated !== source

    if (changed) {
      changedCount++
      if (write) {
        writeFileSync(file, migrated)
      }
      console.log(`${write ? 'UPDATED' : 'WOULD UPDATE'} ${rel}`)
    }

    const sites = findManualSites(migrated)

    if (notes.length || sites.length) {
      manualCount++
      siteCount += sites.length
      console.log(`REVIEW ${rel}`)
      for (const note of new Set(notes)) {
        console.log(`  - ${note}`)
      }
      for (const { line, reason } of sites) {
        console.log(`  ${rel}:${line}  ${reason}`)
      }
    }
  }
}

if (setupFiles.length) {
  console.log('\nDELETE obsolete dayjs setup files:')
  for (const file of setupFiles) {
    console.log(`  - ${file}`)
  }
}

console.log(`\nSummary: ${changedCount} file(s) ${write ? 'updated' : 'to update'}, ${siteCount} site(s) in ${manualCount} file(s) to review.`)
