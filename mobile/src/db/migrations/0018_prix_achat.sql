CREATE TABLE `price_changes` (
	`id` text PRIMARY KEY NOT NULL,
	`shop_id` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`deleted_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`device_id` text,
	`server_seq` integer,
	`product_id` text NOT NULL,
	`old_buy` integer NOT NULL,
	`new_buy` integer NOT NULL,
	`old_sell` integer NOT NULL,
	`new_sell` integer NOT NULL,
	`source` text NOT NULL,
	`supplier_id` text,
	`changed_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ix_price_changes_product` ON `price_changes` (`product_id`,`changed_at`);--> statement-breakpoint
CREATE INDEX `ix_price_changes_shop` ON `price_changes` (`shop_id`,`changed_at`);