import { addImports, createResolver, defineNuxtModule } from 'nuxt/kit'
import * as lodash from 'lodash-es'

const { resolve } = createResolver(import.meta.url)
const lodashImportSource = resolve('./runtime/lodash')

const EXCLUDED_KEYS = [
  'wrapperValue',
  'wrapperToIterator',
  'wrapperReverse',
  'wrapperPlant',
  'wrapperNext',
  'wrapperLodash',
  'wrapperCommit',
  'wrapperChain',
  'wrapperAt',
  'templateSettings',
  'toIterator',
  'VERSION',
  'lodash',
  'value',
  'valueOf',
  'toJSON',
  'thru',
  'plant',
  'next',
  'default',
  'commit',
  'head',
  'mergeWith',

  // Native helpers in `shared/utils` (lodash is being removed)
  'get',
  'set',
  'toPath',
  'pick',
  'omit',
  'isNil',
  'isEmpty',
  'isEqual',
  'isPlainObject',
  'has',
  'merge',
]

export default defineNuxtModule({
  setup: () => {
    console.log('✔ Lodash module setup')
    for (const name of Object.keys(lodash)) {
      if (EXCLUDED_KEYS.includes(name)) {
        continue
      }

      addImports({ name, as: name, from: lodashImportSource })
    }
  },
})
