CREATE TABLE `stock_movements` (
	`id` text PRIMARY KEY NOT NULL,
	`shop_id` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`deleted_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`device_id` text,
	`server_seq` integer,
	`product_id` text NOT NULL,
	`kind` text NOT NULL,
	`reason` text,
	`qty_delta` integer NOT NULL,
	`qty_before` integer,
	`unit_cost` integer DEFAULT 0 NOT NULL,
	`moved_at` text NOT NULL,
	`note` text
);
--> statement-breakpoint
CREATE INDEX `ix_stock_movements_shop_moved_at` ON `stock_movements` (`shop_id`,`moved_at`);--> statement-breakpoint
CREATE INDEX `ix_stock_movements_product` ON `stock_movements` (`product_id`,`moved_at`);