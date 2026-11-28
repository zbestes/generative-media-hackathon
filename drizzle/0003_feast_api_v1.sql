DROP INDEX `products_project_feast_uq`;--> statement-breakpoint
ALTER TABLE `products` ADD `feast_menu_id` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `products` ADD `badges` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `products` ADD `allergens` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `products_project_menu_feast_uq` ON `products` (`project_id`,`feast_menu_id`,`feast_product_id`);--> statement-breakpoint
ALTER TABLE `campaigns` ADD `feast_image_url` text;--> statement-breakpoint
CREATE UNIQUE INDEX `campaigns_project_feast_uq` ON `campaigns` (`project_id`,`feast_campaign_id`);--> statement-breakpoint
ALTER TABLE `generations` ADD `attempts` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `projects` ADD `feast_account_id` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `projects` ADD `feast_access` text DEFAULT 'read_write' NOT NULL;