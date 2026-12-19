CREATE TABLE `invoices` (
	`id` text PRIMARY KEY NOT NULL,
	`shop_id` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`deleted_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`device_id` text,
	`server_seq` integer,
	`kind` text NOT NULL,
	`number` text NOT NULL,
	`customer_id` text,
	`customer_name` text NOT NULL,
	`customer_phone` text,
	`items` text NOT NULL,
	`discount` integer DEFAULT 0 NOT NULL,
	`total` integer NOT NULL,
	`issued_on` text NOT NULL,
	`due_on` text,
	`note` text,
	`status` text DEFAULT 'open' NOT NULL,
	`sale_id` text
);
--> statement-breakpoint
CREATE INDEX `ix_invoices_shop` ON `invoices` (`shop_id`,`kind`,`deleted_at`);