CREATE TABLE `aeo_llm_responses` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`run_id` text NOT NULL,
	`model` text NOT NULL,
	`mention` integer DEFAULT false NOT NULL,
	`response_text` text NOT NULL,
	`latency_ms` integer
);
--> statement-breakpoint
CREATE TABLE `aeo_queries` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`prompt` text NOT NULL,
	`topic` text,
	`is_active` integer DEFAULT true NOT NULL,
	`cadence` text DEFAULT 'manual' NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `aeo_visibility_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`query_id` text NOT NULL,
	`prompt` text NOT NULL,
	`status` text DEFAULT 'done' NOT NULL,
	`avg_visibility` real,
	`completed_at` integer
);
