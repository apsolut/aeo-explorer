CREATE TABLE `aeo_citations` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`run_id` text NOT NULL,
	`query_id` text,
	`model` text NOT NULL,
	`entity_id` text NOT NULL,
	`is_owned` integer DEFAULT false NOT NULL,
	`citation_url` text,
	`snippet` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `aeo_cit_org_idx` ON `aeo_citations` (`org_id`);--> statement-breakpoint
CREATE INDEX `aeo_cit_run_idx` ON `aeo_citations` (`run_id`);--> statement-breakpoint
CREATE INDEX `aeo_cit_entity_idx` ON `aeo_citations` (`entity_id`);