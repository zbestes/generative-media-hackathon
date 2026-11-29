CREATE TABLE `hook_signals` (
	`id` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`external_id` text NOT NULL,
	`url` text,
	`media_url` text,
	`thumbnail_url` text,
	`caption` text,
	`advertiser` text,
	`country` text,
	`format` text,
	`started_at` integer,
	`last_seen_at` integer,
	`metrics` text DEFAULT '{}' NOT NULL,
	`hook_type` text,
	`hook_description` text,
	`analysis` text,
	`analyzed_at` integer,
	`analysis_error` text,
	`score` real DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `hook_signals_source_external_idx` ON `hook_signals` (`source`,`external_id`);--> statement-breakpoint
CREATE INDEX `hook_signals_hook_idx` ON `hook_signals` (`hook_type`);--> statement-breakpoint
CREATE INDEX `hook_signals_analyzed_idx` ON `hook_signals` (`analyzed_at`);