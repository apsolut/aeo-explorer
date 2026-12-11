/**
 * Seed stub (blueprint Phase 1). Grows per phase: demo org + sample content
 * arrives with scripts/seed-demo.ts in Phase 10.
 *
 * To seed rich dashboard demo data (notes, chat for UI showcase):
 *   bun db:seed   # or call seedDemo() from seed-demo.ts after ensuring a demo org.
 * See scripts/seed-demo.ts for details and buyer extension path.
 */
async function seed() {
  console.info(
    "db:seed — stub. For Phase 10 demo data: import/run from seed-demo.ts (rich notes + chat for dashboard).",
  );
  // Example: await import('./seed-demo.ts'); but requires demo org from sign-up.
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
