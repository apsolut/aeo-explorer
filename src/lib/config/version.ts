import packageJson from "../../../package.json";

/** App version, read from package.json "version" (single source of truth). Used by the MCP serverInfo. */
export const APP_VERSION: string = packageJson.version;
