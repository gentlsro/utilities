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
})
