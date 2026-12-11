ALTER TABLE `user` ADD `last_active_organization_id` text;--> statement-breakpoint
ALTER TABLE `user` ADD `onboarding_complete` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `user` ADD `locale` text;