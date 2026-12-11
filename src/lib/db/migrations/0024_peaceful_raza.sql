-- NOTE: drizzle-kit also generated ADD COLUMN statements for
-- aeo_competitors.match_case_sensitive, aeo_llm_responses.provider_model,
-- aeo_llm_responses.provider_route, and organization.brand_voice — those
-- columns ALREADY EXIST in the remote database (applied via drizzle-kit push
-- before this migration file existed; all four back live production
-- features). They are trimmed here so the migration applies cleanly; the 0024
-- snapshot still records them, which re-syncs the journal with reality.
ALTER TABLE `aeo_ai_configs` ADD `default_answer_style` text;
