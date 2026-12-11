/**
 * Re-export of the shared CSV serialiser (src/lib/csv.ts). Kept so existing
 * feature imports stay stable; the implementation lives in lib/ because
 * lib/lifecycle consumes it too and lib must not import features.
 */
export { csvCell, exportFilename, toCsv, withBom } from "@/lib/csv";
