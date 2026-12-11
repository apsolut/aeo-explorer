CREATE TABLE `confirmation_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text,
	`user_id` text NOT NULL,
	`action` text NOT NULL,
	`params` text NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`consumed_at` integer,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `confirmation_tokens_hash_idx` ON `confirmation_tokens` (`token_hash`);--> statement-breakpoint
CREATE INDEX `confirmation_tokens_org_idx` ON `confirmation_tokens` (`org_id`,`created_at`);