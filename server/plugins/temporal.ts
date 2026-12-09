// Date helpers run on Temporal, which Node has natively only from version 26; the servers run Node 20 and 24.
// The import runs before any plugin or request handler and installs the polyfill only where Temporal is missing.
import 'temporal-polyfill/global'

export default defineNitroPlugin(() => {})
