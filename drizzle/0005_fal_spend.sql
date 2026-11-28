CREATE TABLE `fal_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`generation_id` text,
	`endpoint_id` text NOT NULL,
	`purpose` text NOT NULL,
	`cost_nano_usd` integer,
	`cost_checked_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`generation_id`) REFERENCES `generations`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `fal_requests_project_idx` ON `fal_requests` (`project_id`);--> statement-breakpoint
CREATE INDEX `fal_requests_cost_idx` ON `fal_requests` (`cost_nano_usd`);