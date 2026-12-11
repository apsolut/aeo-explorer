CREATE TABLE `audit_events` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`actor_member_id` text,
	`action` text NOT NULL,
	`target` text,
	`meta` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `audit_events_org_created_idx` ON `audit_events` (`org_id`,`created_at`);--> statement-breakpoint
ALTER TABLE `organization` ADD `deleted_at` integer;--> statement-breakpoint
ALTER TABLE `organization` ADD `deletion_requested_by` text;