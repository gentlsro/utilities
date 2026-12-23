import { addTemplate, createResolver, defineNuxtModule } from 'nuxt/kit'
import type { Nuxt } from 'nuxt/schema'
import { parseSync } from 'oxc-parser'
import { existsSync, readFileSync } from 'node:fs'

const { resolve } = createResolver(import.meta.url)
const currentDir = resolve('..')

// Keep each layer's type expression intact. A pipe or brace inside a literal belongs to its value.
function readExtensions(path: string) {
  const source = readFileSync(path, 'utf8')
  const { program, errors } = parseSync(path, source)

  if (errors.length) {
    throw new Error(`Invalid utilities configuration in ${path}: ${errors[0]?.message}`)
  }

  const comparators: string[] = []
  const dataTypes: string[] = []
  for (const statement of program.body) {
    const node = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement

    if (node?.type === 'TSEnumDeclaration' && node.id.name === 'ComparatorEnum') {
      comparators.push(`export enum ComparatorEnum ${source.slice(node.body.start, node.body.end)}`)
    }

    if (node?.type === 'TSTypeAliasDeclaration' && node.id.name === 'DataType') {
      const { start, end } = node.typeAnnotation
      dataTypes.push(`| (${source.slice(start, end)})`)
    }
  }

  return { comparators, dataTypes }
}

function setAliasPaths(
  nuxt: Nuxt,
  alias: string,
  options: {
    path: string
    server?: boolean
  },
) {
  nuxt.options.typescript.tsConfig ??= {}
  nuxt.options.typescript.tsConfig.compilerOptions ??= {}
  nuxt.options.typescript.tsConfig.compilerOptions.paths ??= {}
  nuxt.options.typescript.tsConfig.compilerOptions.paths[alias] = [options.path]

  if (options.server === false) {
    return
  }

  nuxt.options.nitro.typescript ??= {}
  nuxt.options.nitro.typescript.tsConfig ??= {}
  nuxt.options.nitro.typescript.tsConfig.compilerOptions ??= {}
  nuxt.options.nitro.typescript.tsConfig.compilerOptions.paths ??= {}
  nuxt.options.nitro.typescript.tsConfig.compilerOptions.paths[alias] = [options.path]
}

function generateUtilityConfigCode(configPaths: string[]) {
  const imports = configPaths.map((path, idx) => `import config${idx} from ${JSON.stringify(path)}`)

  return `import { customDefu } from ${JSON.stringify(resolve('../shared/config/custom-defu'))}
${imports.join('\n')}

export { customDefu }
export const utilsConfig = customDefu(${configPaths.map((_, idx) => `config${idx}`).join(', ')})

export type IIUtilitiesConfig = typeof utilsConfig
export default utilsConfig
`
}

export default defineNuxtModule({
  setup: async (_, nuxt) => {
    console.log('✔ Process Utilities...')

    // Absolute, as worker builds do not resolve `#build` for an installed layer
    const aliases = {
      $comparatorEnum: resolve(nuxt.options.buildDir, 'comparator-enum.ts'),
      $dataType: resolve(nuxt.options.buildDir, 'data-type.type.ts'),
    }

    const configPaths = nuxt.options._layers
      .map(layer => resolve(layer.cwd, 'app', layer.cwd === currentDir ? 'config' : 'utilities-config'))
      .filter(path => existsSync(`${path}.ts`))

    const configCode = generateUtilityConfigCode(configPaths)
    for (const filename of ['client-utilsConfig.ts', 'server-utilsConfig.ts']) {
      addTemplate({ filename, write: true, getContents: () => configCode })
    }

    setAliasPaths(nuxt, '$utilsConfig', {
      path: './client-utilsConfig.ts',
      server: false,
    })

    const extensions = configPaths.map(path => readExtensions(`${path}.ts`))
    const configContents = extensions.flatMap(layer => layer.comparators).join('\n')

    addTemplate({
      filename: 'comparator-enum.ts',
      write: true,
      getContents: () => configContents,
    })

    setAliasPaths(nuxt, '$comparatorEnum', {
      path: './comparator-enum.ts',
    })

    const dataTypes = `
export type DataType =
${extensions.flatMap(layer => layer.dataTypes).join('\n')}

type SimpleDataType = \`\${DataType}Simple\`

export type ExtendedDataType = DataType | SimpleDataType`

    addTemplate({
      filename: 'data-type.type.ts',
      write: true,
      getContents: () => dataTypes,
    })

    setAliasPaths(nuxt, '$dataType', {
      path: './data-type.type.ts',
    })

    nuxt.hook('prepare:types', ({ sharedTsConfig }) => {
      sharedTsConfig.compilerOptions ??= {}
      sharedTsConfig.compilerOptions.paths ??= {}
      sharedTsConfig.compilerOptions.paths.$comparatorEnum = ['./comparator-enum.ts']
      sharedTsConfig.compilerOptions.paths.$dataType = ['./data-type.type.ts']
    })

    nuxt.hook('vite:extendConfig', config => {
      if (config.resolve) {
        config.resolve.alias = {
          ...config.resolve.alias,
          ...aliases,
          $utilsConfig: resolve(nuxt.options.buildDir, 'client-utilsConfig.ts'),
        }
      }
    })

    nuxt.hook('nitro:config', nitroConfig => {
      nitroConfig.alias = {
        ...nitroConfig.alias,
        ...aliases,
      }
    })
  },
})
