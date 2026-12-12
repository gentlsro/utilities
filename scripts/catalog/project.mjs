import { existsSync, globSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { relative, resolve } from 'node:path'
import process from 'node:process'

export const root = process.cwd()
const require = createRequire(resolve(root, 'package.json'))
// Hosts with a native TypeScript bridge may install the JS compiler under an alias.
function compiler() {
  for (const id of ['typescript-browser', 'typescript']) {
    try {
      const ts = require(id)
      if (ts.createProgram && ts.createCompilerHost) {
        return ts
      }
    } catch (error) {
      if (error.code !== 'MODULE_NOT_FOUND') {
        throw error
      }
    }
  }
  throw new Error('Install the TypeScript compiler in the host with bun add -d typescript-browser@npm:typescript@6')
}

export const ts = compiler()
export const buildDir = resolve(root, '.nuxt')
const { config } = ts.readConfigFile(resolve(buildDir, 'tsconfig.app.json'), ts.sys.readFile)
if (!config || ['imports.d.ts', 'types/imports.d.ts'].some(file => !existsSync(resolve(buildDir, file)))) {
  throw new Error('Run bunx nuxt prepare from the host project before using the catalog.')
}
export const paths = config.compilerOptions.paths

function sourcePath(path) {
  return relative(root, path).replaceAll('\\', '/')
}

// Only participating Nuxt layers have a Gentl manifest. Hosts can also have
// unrelated layers with no package.json or catalog.
function readLayer(alias) {
  const id = /^#layers\/([^/]+)$/.exec(alias)?.[1]
  if (!id || !paths[alias]?.[0]) {
    return
  }
  const dir = resolve(buildDir, paths[alias][0])
  const manifest = resolve(dir, 'package.json')
  if (!existsSync(manifest)) {
    return
  }
  const { name, gentl } = JSON.parse(readFileSync(manifest, 'utf8'))
  const layer = gentl?.nuxtLayer
  if (layer?.name !== id) {
    return
  }
  const metadata = resolve(dir, 'catalog.json')

  return {
    id,
    dir,
    name,
    imports: new Map(),
    parents: layer.extends ?? [],
    configFile: layer.configFile ?? 'app/ui-config.ts',
    metadata: existsSync(metadata) ? JSON.parse(readFileSync(metadata, 'utf8')) : {},
  }
}

export const layers = Object.keys(paths).map(readLayer).filter(Boolean)
if (!layers.some(layer => layer.id === 'utilities')) {
  throw new Error('Missing #layers/utilities. Check the host Nuxt layers and rerun bunx nuxt prepare.')
}

// Recipes live outside app/ so Nuxt never registers the examples as components.
export function readRecipes(layer) {
  const index = resolve(layer.dir, 'recipes/index.json')
  if (!existsSync(index)) {
    return []
  }
  const entries = JSON.parse(readFileSync(index, 'utf8'))

  return Object.entries(entries).map(([slug, { description, apis, keywords = [], notes = [] }]) => {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || !description || !Array.isArray(apis) || !apis.length) {
      throw new Error(`Invalid recipe "${slug}" in ${index}. Use a kebab-case name, description and non-empty apis array.`)
    }
    const source = sourcePath(resolve(layer.dir, 'recipes', `${slug}.vue`))
    if (!existsSync(source)) {
      throw new Error(`Missing recipe source ${source} referenced by ${index}.`)
    }

    return { id: `${layer.id}/${slug}`, package: layer.name, description, apis, keywords, notes, source }
  })
}

export function componentFiles(layer) {
  const cwd = resolve(layer.dir, 'app/components')
  if (!existsSync(cwd)) {
    return []
  }

  return globSync('**/*.vue', { cwd }).sort().map(file => sourcePath(resolve(cwd, file)))
}

export function utilityFiles(layer) {
  const pattern = '{app/composables,app/functions,app/utils,shared/utils}/**/*.ts'

  const files = globSync(pattern, { cwd: layer.dir })
    .filter(file => !/\.(?:test|spec|bench|d)\.ts$/.test(file))
    .map(file => sourcePath(resolve(layer.dir, file)))

  // Explicit Nuxt registrations can live outside the conventional directories.
  return [...new Set([...files, ...layer.imports.keys()])].sort()
}

// A consumer or another module may shadow an export (for example useAsyncQueue).
function autoImports() {
  const declarations = resolve(buildDir, 'imports.d.ts')
  const imports = ts.createSourceFile(declarations, readFileSync(declarations, 'utf8'), ts.ScriptTarget.Latest)
  const entries = new Map()
  for (const statement of imports.statements) {
    if (!ts.isExportDeclaration(statement) || statement.isTypeOnly || !statement.moduleSpecifier
      || !statement.exportClause || !ts.isNamedExports(statement.exportClause)) {
      continue
    }
    const filename = resolve(buildDir, statement.moduleSpecifier.text)
    const file = filename.endsWith('.ts') ? filename : `${filename}.ts`
    if (!existsSync(file)) {
      continue
    }
    const source = sourcePath(file)
    const names = entries.get(source) ?? new Map()
    entries.set(source, names)
    for (const item of statement.exportClause.elements) {
      if (!item.isTypeOnly) {
        names.set(item.propertyName?.text ?? item.name.text, item.name.text)
      }
    }
  }

  return entries
}

// A Git fallback downloads its parent inside the child layer. Assign each
// registration to the closest layer so a nested source has only one owner.
const owners = layers
  .map(layer => ({ layer, prefix: `${sourcePath(layer.dir)}/` }))
  .sort((a, b) => b.prefix.length - a.prefix.length)
for (const [source, names] of autoImports()) {
  const owner = owners.find(({ prefix }) => source.startsWith(prefix))
  owner?.layer.imports.set(source, names)
}
