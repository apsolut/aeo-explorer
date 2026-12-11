CREATE TABLE `aeo_ai_configs` (
	`org_id` text PRIMARY KEY NOT NULL,
	`enabled_models` text DEFAULT '[]' NOT NULL,
	`openrouter_key` text,
	`anthropic_key` text,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `aeo_competitors` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`entity_id` text NOT NULL,
	`name` text NOT NULL,
	`aliases` text DEFAULT '[]' NOT NULL,
	`website` text,
	`favicon_url` text,
	`is_owned` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `aeo_comp_org_entity_idx` ON `aeo_competitors` (`org_id`,`entity_id`);--> statement-breakpoint
CREATE INDEX `aeo_comp_org_idx` ON `aeo_competitors` (`org_id`);--> statement-breakpoint
CREATE INDEX `aeo_comp_entity_idx` ON `aeo_competitors` (`entity_id`);