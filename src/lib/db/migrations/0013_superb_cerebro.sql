ALTER TABLE `user` ADD `deletion_requested_at` integer;--> statement-breakpoint
ALTER TABLE `user` ADD `deletion_requested_by` text;--> statement-breakpoint
ALTER TABLE `jobs` ADD `user_id` text;--> statement-breakpoint
CREATE INDEX `jobs_user_id_idx` ON `jobs` (`user_id`);