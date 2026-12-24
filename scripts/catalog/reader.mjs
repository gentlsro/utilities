import { existsSync, readFileSync } from 'node:fs'
import { basename, relative, resolve } from 'node:path'
import { babelParse, extractRuntimeEmits, parse, registerTS, resolveTypeElements, walk } from 'vue/compiler-sfc'
import { buildDir, paths, root, ts } from './project.mjs'
import { readDefaults } from './defaults.mjs'

// Vue also needs the host’s JavaScript compiler to resolve imported prop types.
registerTS(() => ts)

export function createReader(files) {
  const options = {
    paths,
    moduleDetection: ts.ModuleDetectionKind.Force,
    strictNullChecks: true,
    pathsBasePath: buildDir,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    types: [],
  }
  const host = ts.createCompilerHost(options)
  const readFile = host.readFile
  host.readFile = file => {
    if (!file.endsWith('.vue.ts')) {
      return readFile(file)
    }
    const filename = file.slice(0, -3)
    const source = readFile(filename)

    return source && (parse(source, { filename }).descriptor.scriptSetup?.content ?? '')
  }

  // Shared composables need Nuxt's ambient declarations to infer their
  // callable type. imports.d.ts alone only re-exports the symbols.
  const inputs = files.map(file => resolve(root, file.endsWith('.vue') ? `${file}.ts` : file))
  inputs.push(resolve(buildDir, 'types/imports.d.ts'))
  const program = ts.createProgram(inputs, options, host)
  const checker = program.getTypeChecker()

  // Print in declaration scope so a ReturnType or imported alias stays
  // readable instead of expanding a whole store or an absolute module path.
  const typeText = (type, where) => checker.typeToString(type, where, ts.TypeFormatFlags.NoTruncation)
  const signatureText = signature => checker.signatureToString(signature, signature.getDeclaration(), ts.TypeFormatFlags.NoTruncation)

  function declaredType(field) {
    // Mapped properties (Pick, Omit) may only retain the source declarations.
    return (field.valueDeclaration ?? field.declarations?.[0])?.type
  }

  function readEvents(emits) {
    const signatures = Object.create(null)
    if (!emits) {
      return signatures
    }
    const type = checker.getTypeAtLocation(emits)
    // Vue supports both named tuples and overloaded call signatures.
    for (const field of type.getProperties()) {
      const args = declaredType(field)?.getText() ?? typeText(checker.getTypeOfSymbolAtLocation(field, emits), emits)
      signatures[field.name] = [`(event: ${JSON.stringify(field.name)}, ...args: ${args}): void`]
    }
    for (const signature of type.getCallSignatures()) {
      const [event] = signature.getParameters()
      if (!event) {
        continue
      }
      const names = checker.getTypeOfSymbolAtLocation(event, emits)
      for (const name of names.isUnion() ? names.types : [names]) {
        if (name.isStringLiteral()) {
          signatures[name.value] ??= []
          signatures[name.value].push(signatureText(signature))
        }
      }
    }

    return signatures
  }

  function readProps(filename) {
    let props
    let emits
    let exposed
    function visit(node) {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
        const macro = node.expression.text
        if (macro === 'defineProps') {
          props = node.typeArguments?.[0]
        } else if (macro === 'defineEmits') {
          emits = node.typeArguments?.[0]
        } else if (macro === 'defineExpose' && node.arguments[0]) {
          exposed = checker.getTypeAtLocation(node.arguments[0]).getProperties().map(field => field.name)
        }
      }
      ts.forEachChild(node, visit)
    }

    visit(program.getSourceFile(`${filename}.ts`))

    return {
      ...props && propDetails(props),
      eventSignatures: readEvents(emits),
      exposed,
    }
  }

  function propDetails(props) {
    const type = checker.getTypeAtLocation(props)
    const details = {}
    for (const field of type.getProperties()) {
      const value = checker.getTypeOfSymbolAtLocation(field, props)
      const declared = declaredType(field)
      const description = ts.displayPartsToString(field.getDocumentationComment(checker))
      details[field.name] = {
        type: declared?.getText() ?? typeText(value, props),
        required: !(field.flags & ts.SymbolFlags.Optional),
        description: description || undefined,
      }
    }

    const ui = type.getProperty('ui')
    if (!ui) {
      return { details }
    }

    const fields = checker.getTypeOfSymbolAtLocation(ui, props).getNonNullableType().getProperties()
    const callbacks = {}
    const slots = Object.fromEntries(fields.map(field => {
      const value = checker.getTypeOfSymbolAtLocation(field, props).getNonNullableType()
      const declared = declaredType(field)
      if (value.getCallSignatures().length) {
        callbacks[field.name] = declared?.getText() ?? typeText(value, props)

        return [field.name, 'callback']
      }

      return [field.name, declared && ts.isTypeReferenceNode(declared) ? declared.getText() : typeText(value, props)]
    }))

    return { details, ui: slots, callbacks }
  }

  // Layers can publish selected contracts alongside a utility. Read the
  // exported aliases from the same compiler program as its live signature.
  function readContracts(layer, source, entry) {
    if (!source) {
      return
    }

    const file = program.getSourceFile(resolve(layer.dir, source))
    if (!file) {
      throw new Error(`Missing contract source for ${layer.name}: ${source}`)
    }

    // Start at the advertised contracts and the composable's own aliases.
    // Follow local helpers (including recursive paths), never package internals.
    const declarations = new Map()
    function add(node) {
      if (declarations.has(node.name.text)) {
        return
      }
      declarations.set(node.name.text, node.getText())
      ts.forEachChild(node, visit)
    }

    function visit(node) {
      if (ts.isTypeReferenceNode(node)) {
        let symbol = checker.getSymbolAtLocation(node.typeName)
        if (symbol && (symbol.flags & ts.SymbolFlags.Alias)) {
          symbol = checker.getAliasedSymbol(symbol)
        }
        const alias = symbol?.declarations?.find(ts.isTypeAliasDeclaration)
        if (alias) {
          const path = relative(layer.dir, alias.getSourceFile().fileName)
          if (!path.startsWith('..') && !path.includes('node_modules')) {
            add(alias)
          }
        }
      }
      ts.forEachChild(node, visit)
    }

    for (const node of [...file.statements, ...entry.statements]) {
      if (ts.isTypeAliasDeclaration(node) && node.modifiers?.some(mod => mod.kind === ts.SyntaxKind.ExportKeyword)) {
        add(node)
      }
    }

    return Object.fromEntries(declarations)
  }

  const unresolvedExports = []
  function readUtilities(source, layer, matches) {
    const file = program.getSourceFile(resolve(root, source))
    const module = checker.getSymbolAtLocation(file)
    if (!module) {
      return []
    }
    const path = relative(layer.dir, resolve(root, source)).replaceAll('\\', '/').slice(0, -3)

    return checker.getExportsOfModule(module).flatMap(symbol => {
      const autoImport = layer.imports.get(source)?.get(symbol.name)
      const name = autoImport ?? symbol.name
      const importFrom = `#layers/${layer.id}/${path}`
      const lookup = layer.id === 'utilities' ? `${path}#${name}` : `${importFrom}#${name}`
      if (!(matches(name) || matches(lookup) || layer.metadata[name]?.contracts)) {
        return []
      }
      // Nuxt may re-export a type without the type-only modifier.
      const target = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol
      if (!(target.flags & ts.SymbolFlags.Value) || symbol.declarations?.some(ts.isTypeOnlyExportDeclaration)) {
        return []
      }
      const type = checker.getTypeOfSymbolAtLocation(symbol, file)
      const signatures = [
        ...type.getCallSignatures().map(signatureText),
        ...type.getConstructSignatures().map(signature => `new ${signatureText(signature)}`),
      ]
      if (!signatures.length) {
        // A missing ambient declaration can erase the callable type of an
        // auto-import. Distinguish that case from a known non-callable value.
        if (autoImport && (type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown))) {
          unresolvedExports.push({ name, source, importFrom })
        }

        return []
      }

      return [{
        name,
        package: layer.name,
        source,
        autoImport: Boolean(autoImport),
        importFrom,
        exportName: symbol.name,
        description: ts.displayPartsToString(symbol.getDocumentationComment(checker)) || undefined,
        signatures,
        contracts: readContracts(layer, layer.metadata[name]?.contracts, file),
        usage: layer.metadata[name]?.usage,
        keywords: layer.metadata[name]?.keywords,
        lookup,
      }]
    })
  }

  return { readProps, readUtilities, unresolvedExports }
}

function readContract(filename, descriptor, { defaults, readProps }) {
  const source = descriptor.scriptSetup?.content ?? ''
  const ast = babelParse(source, { sourceType: 'module', plugins: ['typescript'] }).program
  const context = {
    filename,
    source,
    ast: ast.body,
    options: {},
    error(message) {
      throw new Error(`${filename}: ${message}`)
    },
  }

  const props = new Set()
  const models = new Set()
  const events = new Set()
  const slots = new Set()
  const exposed = new Set()
  const unresolved = new Set()
  let configKey
  const { details: propDetails = {}, ui, callbacks, eventSignatures, exposed: publicKeys } = readProps(filename)
  const values = {}

  // Resolve types after walking. Vue annotates type nodes with references to their scope.
  const calls = []
  walk(ast, {
    enter(node) {
      if (node.type === 'CallExpression' && node.callee.type === 'Identifier') {
        calls.push(node)
      }
    },
  })

  for (const call of calls) {
    const macro = call.callee.name
    const type = call.typeParameters?.params[0]
    const argument = call.arguments[0]
    if (macro === 'defineProps' || macro === 'defineSlots') {
      if (!type) {
        unresolved.add(macro)
        continue
      }
      const target = macro === 'defineProps' ? props : slots
      const fields = resolveTypeElements(context, type).props
      if (macro === 'defineProps' && fields.ui && (!ui || !Object.keys(ui).length)) {
        unresolved.add('ui')
      }
      for (const name of Object.keys(fields)) {
        target.add(name)
      }
    } else if (macro === 'withDefaults') {
      // A component may consult other configs for individual fallback values.
      const options = call.arguments[1]
      const spread = options?.properties?.find(field => field.argument?.callee?.name === 'getComponentProps')
      const key = spread?.argument.arguments[0]
      if (key?.type === 'StringLiteral') {
        configKey = key.value
      }
      Object.assign(values, readDefaults(options, { defaults, source, unresolved }))
    } else if (macro === 'defineEmits') {
      if (!type) {
        unresolved.add(macro)
        continue
      }
      context.emitsTypeDecl = type
      for (const event of extractRuntimeEmits(context)) {
        events.add(event)
      }
    } else if (macro === 'defineModel') {
      const name = argument?.type === 'StringLiteral' ? argument.value : 'modelValue'
      const options = argument?.type === 'StringLiteral' ? call.arguments[1] : argument
      const fields = options?.properties ?? []
      const required = fields.find(field => field.key?.name === 'required')?.value
      const initial = fields.find(field => field.key?.name === 'default')?.value
      // A model can share a declaration with defineProps, in either order.
      const declared = propDetails[name]
      const modelType = type ? source.slice(type.start, type.end) : undefined
      propDetails[name] = {
        ...declared,
        type: modelType && (!declared || ['any', 'unknown'].includes(declared.type))
          ? modelType
          : declared?.type ?? 'unknown',
        required: required?.value ?? declared?.required ?? false,
      }
      const event = `update:${name}`
      eventSignatures[event] ??= [`(event: ${JSON.stringify(event)}, value: ${propDetails[name].type}): void`]
      if (initial) {
        values[name] = source.slice(initial.start, initial.end)
      }
      models.add(name)
      props.add(name)
      events.add(event)
    } else if (macro === 'defineExpose') {
      const exposedObject = argument?.type === 'TSSatisfiesExpression' ? argument.expression : argument
      if (publicKeys?.length) {
        for (const name of publicKeys) {
          exposed.add(name)
        }
        continue
      }
      if (exposedObject?.type !== 'ObjectExpression') {
        unresolved.add(macro)
        continue
      }
      for (const property of exposedObject.properties) {
        const name = property.key?.name ?? property.key?.value
        if (!property.computed && name) {
          exposed.add(name)
        } else {
          unresolved.add(macro)
        }
      }
    } else if (macro === 'getComponentProps' && argument?.type === 'StringLiteral') {
      configKey ??= argument.value
    }
  }

  for (const event of events) {
    if (event.startsWith('update:') && props.has(event.slice(7))) {
      models.add(event.slice(7))
    }
  }

  function visitTemplate(node) {
    if (node.tag === 'slot') {
      const name = node.props.find(prop => prop.name === 'name' || prop.arg?.content === 'name')
      if (!name) {
        slots.add('default')
      } else if (name.value) {
        slots.add(name.value.content)
      } else {
        unresolved.add('dynamicSlot')
      }
    }
    node.children?.forEach(visitTemplate)
  }
  if (descriptor.template) {
    visitTemplate(descriptor.template.ast)
  }

  for (const name of props) {
    if (!propDetails[name]) {
      unresolved.add(`prop:${name}`)
    } else if (Object.hasOwn(values, name)) {
      propDetails[name].defaultExpression = values[name]
    }
  }

  return {
    propDetails,
    uiCallbacks: callbacks,
    configKey,
    ui,
    declarations: [...context.deps ?? []].map(file => relative(root, file).replaceAll('\\', '/')).sort(),
    props: [...props].sort(),
    models: [...models].sort(),
    events: [...events].sort(),
    eventSignatures,
    slots: [...slots].sort(),
    exposed: [...exposed].sort(),
    unresolved: [...unresolved].sort(),
  }
}

export function readComponent(file, layer, { pages, readProps }) {
  const filename = resolve(root, file)
  const { descriptor, errors } = parse(readFileSync(filename, 'utf8'), { filename })
  if (errors.length) {
    throw new AggregateError(errors, `Invalid component: ${file}`)
  }

  const name = basename(file, '.vue')
  const page = pages.get(name)
  const example = page?.example
  if (example && !existsSync(resolve(root, example))) {
    throw new Error(`Missing playground example: ${example}`)
  }

  return {
    name,
    package: layer.name,
    usage: layer.metadata[name]?.usage,
    source: file,
    category: page?.category,
    description: page?.description,
    keywords: page?.keywords ?? layer.metadata[name]?.keywords,
    example,
    ...readContract(filename, descriptor, { defaults: layer.defaults, readProps }),
  }
}
