/**
 * Static feature flags: build-time switches for incomplete or experimental surfaces.
 */
export const flags = {
  /** "New organization" flow — hidden while orgs are personal-mode only (Phase 3). */
  newOrganization: false,
} as const;

export type FlagName = keyof typeof flags;
