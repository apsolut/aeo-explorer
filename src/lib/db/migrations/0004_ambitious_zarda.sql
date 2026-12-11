CREATE TABLE `external_batches` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`provider` text NOT NULL,
	`provider_batch_id` text NOT NULL,
	`purpose` text NOT NULL,
	`status` text DEFAULT 'submitted' NOT NULL,
	`counts` text,
	`submitted_at` integer DEFAULT (unixepoch()) NOT NULL,
	`completed_at` integer,
	`results_processed_at` integer,
	`results_cursor` text,
	`error` text
);
--> statement-breakpoint
CREATE INDEX `external_batches_org_id_idx` ON `external_batches` (`org_id`,`provider`);