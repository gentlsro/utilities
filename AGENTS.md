# Working on Utilities

Utilities is the base Nuxt layer. Keep it independent of UI and application policy.

- Look in `shared/utils` for helpers usable on the server and client. Use explicit imports inside shared code. Put Vue or Nuxt context access in `app/composables` and capture it during setup.
- Check the consuming app's generated imports before adding a global name. For example, VueUse also exports `useAsyncQueue`. Import the intended implementation explicitly when names overlap.
- Apps extend defaults in `app/utilities-config.ts`. See [README](README.md) for the merged type and comparator declarations. Keep generated aliases usable by both Nuxt and Nitro.
- One-off searches use `useSearching().searchDataSync`. For repeated queries on reactive data, see [createSearchIndex](docs/en-US/reference/api.md#createsearchindex). All built-in queries run synchronously.
- Components currently use VDOM. Prefer explicit refs and emit callbacks so new helpers also work with Vapor. Avoid introducing component instance dependencies.
- Run the host's typecheck and focused tests from its root. In app-playground use `bun run test:run packages/Utilities/app/composables/synchronous-data.spec.ts` for search and sort, and `bun run test:consumers` for layer integration.

<!-- gentl-catalog:start -->
## API lookup

From a prepared Nuxt host, run `bun run catalog generateUUID` or `bun run catalog --search "keywords"`.
If the host has no catalog script, run `bun <Utilities directory>/scripts/catalog.mjs` with the same arguments.
Read `signatures` and check `autoImport` before using a helper. When names overlap, use `exportName` and `importFrom` for an explicit import.

This layer has 138 callable or constructable exports. Pass several names in one command to share compiler work.

- `generateUUID` ([source](shared/utils/generate-uuid.ts))
- `useSearching` ([source](app/composables/useSearching.ts))

- `bun run catalog --recipe utilities/indexed-search` — Filter local rows as the query changes without rebuilding the search index on every keystroke.

<!-- API digest 96e7726b82410cee5c84b550e63fa283ac36eb1b6e2f0afb1b709f0648cc4cb4 -->
<!-- gentl-catalog:end -->
