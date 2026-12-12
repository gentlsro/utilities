import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { ts } from './project.mjs'

// Read declarations only. Never import or execute a consumer's config.
export function layerDefaults(layer) {
  const file = resolve(layer.dir, layer.configFile)
  if (!existsSync(file)) {
    return {}
  }

  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
  const sections = {}
  function visit(node) {
    if (ts.isPropertyAssignment(node) && !ts.isComputedPropertyName(node.name) && ts.isObjectLiteralExpression(node.initializer)) {
      const props = node.initializer.properties.find(child => child.name?.text === 'props')
      if (props && ts.isPropertyAssignment(props) && ts.isObjectLiteralExpression(props.initializer)) {
        sections[node.name.text] = Object.fromEntries(props.initializer.properties
          .filter(prop => ts.isPropertyAssignment(prop) && !ts.isComputedPropertyName(prop.name))
          .map(prop => [prop.name.text, prop.initializer.getText()]))

        return
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)

  return sections
}

// A component sees defaults from its own layer and declared parents only.
// Keep each expression intact instead of evaluating a host configuration.
export function resolveDefaults(layers) {
  const byId = new Map(layers.map(layer => [layer.id, layer]))
  const visiting = new Set()

  function collect(layer) {
    if (layer.defaults) {
      return layer.defaults
    }
    if (visiting.has(layer)) {
      throw new Error(`Circular catalog inheritance at ${layer.id}`)
    }
    visiting.add(layer)
    const parents = layer.parents.map(id => byId.get(id)).filter(Boolean)
    const defaults = Object.create(null)
    for (const sections of [...parents.reverse().map(collect), layerDefaults(layer)]) {
      for (const [name, props] of Object.entries(sections)) {
        defaults[name] = { ...defaults[name], ...props }
      }
    }
    visiting.delete(layer)
    layer.defaults = defaults

    return defaults
  }
  layers.forEach(collect)
}

export function readDefaults(node, context) {
  const result = {}
  if (node?.type !== 'ObjectExpression') {
    context.unresolved.add('defaults')

    return result
  }

  for (const field of node.properties) {
    const call = field.argument
    if (field.type === 'ObjectProperty' && !field.computed) {
      result[field.key.name ?? field.key.value] = context.source.slice(field.value.start, field.value.end)
    } else if (call?.callee?.name === 'getComponentProps') {
      const [name, keys] = call.arguments
      const defaults = context.defaults[name.value]
      if (!defaults || (keys && (keys.type !== 'ArrayExpression'
        || keys.elements.some(item => item?.type !== 'StringLiteral')))) {
        context.unresolved.add('defaults')
        continue
      }
      for (const key of keys ? keys.elements.map(item => item.value) : Object.keys(defaults)) {
        result[key] = defaults[key]
      }
    } else {
      context.unresolved.add('defaults')
    }
  }

  return result
}
