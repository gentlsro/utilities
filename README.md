# Utilities

Nuxt layer with shared app helpers: value format/parse, data types, filter/search/sort/group, files, i18n, and related composables/models.

Install it with `bun add @gentl/nuxt-utilities@next` and set `extends: ['@gentl/nuxt-utilities']`. UI and ExtendedUI
already bring it. See [UI's install notes](https://github.com/gentlsro/ui/tree/3.0#install-from-npm) for what the app
lists itself. The catalog below is then at `node_modules/@gentl/nuxt-utilities/scripts/catalog.mjs`.

To use a checkout instead, add it to `extends` in `nuxt.config.ts` and install the dependencies from
this layer's manifest alongside Vue and either Nuxt 4.7 or Nuxt 5. When extending UI or ExtendedUI, use that
layer's manifest instead. The host chooses whether to register `@nuxt/scripts`
or `@nuxt/eslint`. Add them to the host's `modules` if you rely on their features.

Nuxt 5 hosts install `nitro` 3 alongside Nuxt. Nuxt 4.7 hosts can keep Nitro 2.
The layer no longer sets `future.compatibilityVersion` or disables server utility scanning.
On Nuxt 4.7, apps that previously inherited version 5 defaults (including typed route fetches)
can keep them by setting `future: { compatibilityVersion: 5 }` in the app. Set
`experimental: { nitroAutoImports: true }` too if the app relies on Nitro auto-imports in that mode.

## Type checking

Run `bun run typecheck` from the layer checkout. Nuxt adds the [Vue content mapper](https://github.com/vuejs/language-tools/pull/6170)
to the generated app config only when this layer is the root. TypeScript 7.1 checks all four Nuxt projects.
The API catalog uses the TypeScript 6 JavaScript API under the `typescript-browser` alias.

## API catalog

Run the catalog from the consuming Nuxt app with Bun and Vue installed.
It uses the host's JavaScript TypeScript compiler. If the host only has
a native compiler, install the alias with
`bun add -d typescript-browser@npm:typescript@6`.

```sh
bunx nuxt prepare
bun libs/Utilities/scripts/catalog.mjs useSearching
bun libs/Utilities/scripts/catalog.mjs useTheme useSearching GroupItem
bun libs/Utilities/scripts/catalog.mjs --search "file upload"
bun libs/Utilities/scripts/catalog.mjs --recipes "local search"
bun libs/Utilities/scripts/catalog.mjs --recipe utilities/indexed-search
bun libs/Utilities/scripts/catalog.mjs --recipe utilities/indexed-search --code
```

Adjust `libs/Utilities` to this layer's location. Add
`"catalog": "bun libs/Utilities/scripts/catalog.mjs"` to the host's scripts
for `bun run catalog Btn`. The command discovers the active Gentl layers
through `.nuxt/tsconfig.app.json` and checks auto-imports in
`.nuxt/imports.d.ts`. Rerun prepare when changing layers or auto-imports.

One name returns a JSON object. Multiple names return an ordered array with
one compiler run. Lookups include source paths, signatures or component contracts,
and selected usage examples. For ambiguous exports use the `lookup` from
search, such as `'shared/utils/$t#$t'`. Without arguments the command writes
`generated/components.json` in the host. It includes internal components.
Default expressions describe the layer before host overrides. Components
include event payloads in `eventSignatures` and exposed methods in `exposed`.
The CLI reads layers with a matching `gentl.nuxtLayer.name` in their package
manifest and follows `gentl.nuxtLayer.extends` for inherited defaults.

Use `--recipes` to list tested Vue workflows in the installed layers.
Pass a recipe ID to `--recipe` for the source, integration notes and API names.
Append `--code` for just the Vue file. Each participating layer can contribute
`recipes/<slug>.vue` and an entry in [recipes/index.json](recipes/index.json).
Use a kebab-case slug with a description, an array of API names in `apis`
and optional `keywords` and `notes` arrays. The layer name scopes each ID.

## Extending config

Create `app/utilities-config.ts` and export a default via `extendUtilitiesConfig`.
Layer configs are _merged_ at build time.

```ts
export default extendUtilitiesConfig({
  general: {
    domain: import.meta.dev ? undefined : '.example.com',
  },
  files: {
    uploadHandler: async ({ file, /* ... */ }) => {
      // custom upload
    },
  },
})

export type DataType = 'enum'

export enum ComparatorEnum {
  HAS_SOME = 'hasSome',
}
```

You can also extend `ComparatorEnum` and `DataType` in the same file.

Declare `DataType` as a self-contained union of string literals and use literal
values for `ComparatorEnum` members. Nuxt copies these declarations into generated
modules shared by the app and server. References to local imports and variables
are outside those modules’ scope.

See [search and indexing](docs/en-US/reference/api.md#createsearchindex) for
repeated queries over reactive rows.
