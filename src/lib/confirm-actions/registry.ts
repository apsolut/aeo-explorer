import type { ConfirmActionKey, ConfirmRegistration } from "./types";

/**
 * Confirm-action registry (mirrors lib/jobs/handlers). lib never imports
 * features — a feature registers what its action does on confirm from its own
 * confirm.ts, and the /confirm route imports that module for the side effect.
 */
const registry = new Map<ConfirmActionKey, ConfirmRegistration<ConfirmActionKey>>();

export function registerConfirmAction<K extends ConfirmActionKey>(
  key: K,
  registration: ConfirmRegistration<K>,
): void {
  // The map erases per-key param linkage; getConfirmRegistration restores it.
  registry.set(key, registration as unknown as ConfirmRegistration<ConfirmActionKey>);
}

export function getConfirmRegistration<K extends ConfirmActionKey>(key: K): ConfirmRegistration<K> {
  const registration = registry.get(key);
  if (!registration) throw new Error(`No confirm action registered: ${key}`);
  return registration as unknown as ConfirmRegistration<K>;
}

// ── Kit actions ──────────────────────────────────────────────────────
registerConfirmAction("test.echo", {
  describe: (p) => ({ headline: "Echo a test message", detail: p.message }),
  handler: async (p) => ({ redirectTo: `echo:${p.message}` }),
});

registerConfirmAction("test.throw", {
  describe: (p) => ({ headline: "Throwing test action", detail: p.message }),
  handler: async () => {
    throw new Error("intentional confirm-handler failure");
  },
});
