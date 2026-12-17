CREATE TABLE `sale_payments` (
	`id` text PRIMARY KEY NOT NULL,
	`shop_id` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`deleted_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`device_id` text,
	`server_seq` integer,
	`sale_id` text NOT NULL,
	`method` text NOT NULL,
	`amount` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ix_sale_payments_sale` ON `sale_payments` (`sale_id`);