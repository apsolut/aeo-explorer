ALTER TABLE `aeo_llm_responses` ADD `simulated` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `jobs_status_org_idx` ON `jobs` (`status`,`org_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `aeo_run_org_completed_query_idx` ON `aeo_visibility_runs` (`org_id`,`completed_at`,`query_id`);
