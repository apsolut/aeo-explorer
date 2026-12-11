ALTER TABLE `notes` ADD `category` text DEFAULT 'general' NOT NULL;--> statement-breakpoint
ALTER TABLE `notes` ADD `tags` text DEFAULT '[]' NOT NULL;