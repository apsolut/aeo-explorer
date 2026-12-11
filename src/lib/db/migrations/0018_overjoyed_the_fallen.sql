ALTER TABLE `aeo_ai_configs` ADD `openai_key` text;--> statement-breakpoint
ALTER TABLE `aeo_ai_configs` ADD `gemini_key` text;--> statement-breakpoint
ALTER TABLE `aeo_ai_configs` ADD `perplexity_key` text;--> statement-breakpoint
ALTER TABLE `aeo_ai_configs` ADD `xai_key` text;--> statement-breakpoint
ALTER TABLE `aeo_ai_configs` ADD `use_open_router_as_primary` integer DEFAULT true NOT NULL;--> statement-breakpoint
CREATE INDEX `aeo_cit_org_created_idx` ON `aeo_citations` (`org_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `aeo_cit_org_run_created_idx` ON `aeo_citations` (`org_id`,`run_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `aeo_llm_org_run_idx` ON `aeo_llm_responses` (`org_id`,`run_id`);--> statement-breakpoint
CREATE INDEX `aeo_llm_run_model_idx` ON `aeo_llm_responses` (`run_id`,`model`);--> statement-breakpoint
CREATE INDEX `aeo_llm_org_model_idx` ON `aeo_llm_responses` (`org_id`,`model`);--> statement-breakpoint
CREATE INDEX `aeo_q_org_created_idx` ON `aeo_queries` (`org_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `aeo_q_org_active_idx` ON `aeo_queries` (`org_id`,`is_active`);--> statement-breakpoint
CREATE INDEX `aeo_run_org_completed_idx` ON `aeo_visibility_runs` (`org_id`,`completed_at`);--> statement-breakpoint
CREATE INDEX `aeo_run_org_query_idx` ON `aeo_visibility_runs` (`org_id`,`query_id`);