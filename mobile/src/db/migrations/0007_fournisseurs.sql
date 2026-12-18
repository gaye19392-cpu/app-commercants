CREATE TABLE `supplier_purchases` (
	`id` text PRIMARY KEY NOT NULL,
	`shop_id` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`deleted_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`device_id` text,
	`server_seq` integer,
	`supplier_id` text NOT NULL,
	`amount` integer NOT NULL,
	`purchased_at` text NOT NULL,
	`note` text,
	`reverses_id` text
);
--> statement-breakpoint
CREATE INDEX `ix_supplier_purchases_supplier` ON `supplier_purchases` (`supplier_id`,`purchased_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_supplier_purchases_reverses` ON `supplier_purchases` (`reverses_id`);--> statement-breakpoint
CREATE TABLE `suppliers` (
	`id` text PRIMARY KEY NOT NULL,
	`shop_id` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`deleted_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`device_id` text,
	`server_seq` integer,
	`name` text NOT NULL,
	`phone` text,
	`notes` text
);
--> statement-breakpoint
CREATE INDEX `ix_suppliers_shop` ON `suppliers` (`shop_id`,`deleted_at`);--> statement-breakpoint
ALTER TABLE `expenses` ADD `supplier_id` text;--> statement-breakpoint
CREATE INDEX `ix_expenses_supplier` ON `expenses` (`supplier_id`);