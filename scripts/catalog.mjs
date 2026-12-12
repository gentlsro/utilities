import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import process from 'node:process'
import { componentFiles, layers, readRecipes, root, utilityFiles } from './catalog/project.mjs'
import { createReader, readComponent } from './catalog/reader.mjs'
import { resolveDefaults } from './catalog/defaults.mjs'

function matchesTerms(query, fields) {
  const text = fields.join(' ').toLowerCase()

  return query.toLowerCase().split(/\s+/).every(term => text.includes(term))
}

function recipeMatches(recipe, query) {
  return matchesTerms(query, [recipe.id, recipe.description, ...recipe.keywords, ...recipe.apis])
}

function search(entries, query, recipes) {
  // Explicit task keywords outrank incidental matches in prop lists and
  // shared recipes. Keep the existing order within each group.
  const primary = []
  const related = []
  for (const { name, package: pkg, description, keywords, source, props, signatures, lookup } of entries) {
    const direct = matchesTerms(query, [name, ...keywords ?? []])
    const matches = direct || matchesTerms(query, [name, description, ...keywords ?? [], ...props ?? [], ...signatures ?? []])
    const examples = recipes.filter(recipe => recipe.apis.includes(name))
    if (!matches && !examples.some(recipe => recipeMatches(recipe, query))) {
      continue
    }

    const entry = { name, package: pkg, description, source, lookup: lookup ?? source }
    const group = direct ? primary : related
    group.push(examples.length ? { ...entry, recipes: examples.map(recipe => recipe.id) } : entry)
  }

  return [...primary, ...related]
}

function lookup(entries, name) {
  const key = name.toLowerCase()
  const candidates = entries.filter(entry => entry.name.toLowerCase() === key
    || (entry.lookup ?? entry.source).toLowerCase() === key)
  if (candidates.length === 1) {
    return candidates[0]
  }
  if (!candidates.length) {
    const declarations = new Set(entries.flatMap(entry => Object.entries(entry.contracts ?? {})
      .filter(([type]) => type.toLowerCase() === key)
      .map(([, declaration]) => declaration)))
    if (declarations.size === 1) {
      return { name, declaration: [...declarations][0] }
    }
  }

  // Prefer a Nuxt auto-import only for a conflict between helpers. Component
  // names can be disambiguated using the source path returned by search.
  const preferred = candidates.filter(entry => entry.autoImport)
  if (preferred.length === 1 && candidates.every(entry => entry.lookup)) {
    return preferred[0]
  }
  throw new Error(`Expected one API named ${name}, found ${candidates.length}. Try --search "${name}".`)
}

export function runCatalog(pages = new Map()) {
  const args = process.argv.slice(2)
  const [arg, text] = args
  // Reading a recipe needs neither the component ASTs nor a TypeScript program.
  if (arg === '--recipes' || arg === '--recipe') {
    const codeOnly = arg === '--recipe' && args[2] === '--code'
    if (args.length > (codeOnly ? 3 : 2) || (arg === '--recipe' && !text?.trim()) || text?.startsWith('-')) {
      throw new Error('Usage: catalog --recipes [keywords] | --recipe <layer/name> [--code]')
    }
    const recipes = layers.flatMap(readRecipes)
    if (arg === '--recipes') {
      const results = recipes.filter(recipe => recipeMatches(recipe, text ?? ''))
        .map(({ id, description, apis }) => ({ id, description, apis }))
      console.log(JSON.stringify(results, null, 2))

      return
    }
    const recipe = recipes.find(entry => entry.id === text.toLowerCase())
    if (!recipe) {
      throw new Error(`Unknown recipe "${text}". Run catalog --recipes to list available recipes.`)
    }
    const usage = readFileSync(recipe.source, 'utf8')
    process.stdout.write(codeOnly ? usage : `${JSON.stringify({ ...recipe, usage }, null, 2)}\n`)

    return
  }
  const searching = arg === '--search'
  if (searching ? args.length !== 2 || !text?.trim() : args.some(name => !name.trim() || name.startsWith('-'))) {
    throw new Error('Usage: catalog [name ... | --search "keywords" | --recipes [keywords] | --recipe <layer/name>]')
  }
  const names = new Set(args.map(name => name.toLowerCase()))
  const matches = name => !arg || searching || names.has(name.toLowerCase())
  resolveDefaults(layers)
  const sources = layers.flatMap(layer => utilityFiles(layer).map(file => ({ file, layer })))
  const files = layers.flatMap(layer => componentFiles(layer)
    .filter(file => matches(basename(file, '.vue')) || matches(file))
    .map(file => ({ file, layer })))
  const reader = createReader([...files, ...sources].map(item => item.file))
  const components = files.map(({ file, layer }) => readComponent(file, layer, { pages, readProps: reader.readProps }))
  const utilities = sources.flatMap(({ file, layer }) => reader.readUtilities(file, layer, matches))
  const entries = [...components, ...utilities]
  const { unresolvedExports } = reader
  for (const { name, source } of unresolvedExports) {
    console.warn(`Cannot resolve the type of auto-import ${name} in ${source}. Check Nuxt declarations and imports.`)
  }

  if (searching) {
    console.log(JSON.stringify(search(entries, text, layers.flatMap(readRecipes)), null, 2))
  } else if (arg) {
    const selected = args.map(name => lookup(entries, name))
    console.log(JSON.stringify(selected.length === 1 ? selected[0] : selected, null, 2))
  } else {
    mkdirSync(resolve(root, 'generated'), { recursive: true })
    const recipes = layers.flatMap(readRecipes)
    const catalog = { version: 2, components, utilities, recipes, unresolvedExports }
    writeFileSync(resolve(root, 'generated/components.json'), `${JSON.stringify(catalog, null, 2)}\n`)
    console.log(`Wrote ${components.length} components and ${utilities.length} utilities to generated/components.json`)
  }
}

if (import.meta.main) {
  runCatalog()
}
