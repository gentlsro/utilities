import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const SCRIPT = resolve(__dirname, '../../scripts/dayjs-to-temporal.mjs')

let root: string

function project(files: Record<string, string>, { nuxt = true } = {}) {
  root = mkdtempSync(join(tmpdir(), 'dayjs-to-temporal-'))

  if (nuxt) {
    writeFileSync(join(root, 'nuxt.config.ts'), 'export default {}\n')
  }

  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true })
    writeFileSync(join(root, path), text)
  }
}

function run(...args: string[]) {
  return execFileSync(process.execPath, [SCRIPT, ...args, root], { cwd: root, encoding: 'utf8' })
}

const read = (path: string) => readFileSync(join(root, path), 'utf8')

afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('dayjs-to-temporal codemod', () => {
  // Regression: `\b` never matches before `$`, so files with only `$date(` were skipped
  it('finds files that use the auto-imported `$date`', () => {
    project({ 'app/a.ts': 'export const x = () => $date().toDate()\n' })

    const out = run()

    expect(out).toContain('WOULD UPDATE app/a.ts')
    expect(out).toContain('app/a.ts:1')
    expect(read('app/a.ts')).toContain('$date()')
  })

  it('rewrites the unambiguous patterns and keeps `undefined`-means-now visible', () => {
    project({
      'app/a.ts': [
        'export const a = (x: string) => $date(x).format(\'YYYY-MM-DD\')',
        'export const b = $date(undefined).startOf(\'day\')',
        'export const c = (x?: string) => $date(x ?? undefined).format(\'YYYY-MM-DD\')',
        'export const d = $date().subtract(1, \'week\')',
        '',
      ].join('\n'),
    })

    const out = run('--write')
    const text = read('app/a.ts')

    expect(text).toContain('toPlainDate(x)?.toString()')
    expect(text).toContain('now().startOf(\'day\')')
    expect(text).toContain('$date(x ?? undefined).format(\'YYYY-MM-DD\')')
    expect(text).toContain('now().subtract({ weeks: 1 })')
    expect(out).toContain('app/a.ts:3  `undefined` argument')
    expect(out).toContain('app/a.ts:2  `.startOf()`')
  })

  it('does not rewrite to a helper the file already uses as a variable name', () => {
    project({ 'app/a.ts': 'const now = $date()\nexport const later = now.add(1, \'day\')\n' })

    run('--write')

    expect(read('app/a.ts')).toContain('const now = $date()')
    expect(read('app/a.ts')).toContain('now.add({ days: 1 })')
  })

  it('rewrites and reports template sites with auto-imports', () => {
    project({
      'app/A.vue': [
        '<script setup lang="ts">',
        'const props = defineProps<{ at: string }>()',
        '</script>',
        '',
        '<template>',
        '  <time :datetime="$date(props.at).toISOString()">{{ $date(props.at).format(\'D. M.\') }}</time>',
        '</template>',
        '',
      ].join('\n'),
    })

    const out = run('--write')

    expect(read('app/A.vue')).toContain(':datetime="toInstant(props.at)?.toString()"')
    expect(out).toContain('app/A.vue:6  remaining `dayjs(...)` / `$date(...)` call')
  })

  it('imports the helpers where there are no auto-imports', () => {
    project({
      'src/a.ts': 'import dayjs from \'dayjs\'\n\nexport const day = (x: string) => dayjs(x).format(\'YYYY-MM-DD\')\n',
    }, { nuxt: false })

    run('--write')

    expect(read('src/a.ts')).toBe([
      'import { toPlainDate } from \'@gentl/utilities/shared/utils/date\'',
      '',
      'export const day = (x: string) => toPlainDate(x)?.toString()',
      '',
    ].join('\n'))
  })
})

describe('dayjs-to-temporal codemod, second run', () => {
  it('still reports what is left in a file it already gave imports', () => {
    project({
      'src/a.ts': 'import dayjs from \'dayjs\'\n\nexport const d = (x: string) => [dayjs(x).format(\'YYYY-MM-DD\'), dayjs(x).startOf(\'day\')]\n',
    }, { nuxt: false })

    run('--write')

    expect(read('src/a.ts')).toContain('import { toPlainDate')
    const second = run()

    expect(second).not.toContain('WOULD UPDATE')
    expect(second).toContain('src/a.ts:3  `.startOf()`')
  })
})
