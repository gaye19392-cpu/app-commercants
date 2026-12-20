CREATE TABLE `product_lots` (
	`id` text PRIMARY KEY NOT NULL,
	`shop_id` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`deleted_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`device_id` text,
	`server_seq` integer,
	`product_id` text NOT NULL,
	`qty` integer NOT NULL,
	`expires_on` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ix_product_lots_product` ON `product_lots` (`product_id`,`expires_on`);--> statement-breakpoint
CREATE INDEX `ix_product_lots_shop` ON `product_lots` (`shop_id`,`deleted_at`);