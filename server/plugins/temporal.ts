import { install } from 'temporal-polyfill/shim'

// A cold API request can use date helpers before Vue runs. The installer preserves native Temporal.
export default install
