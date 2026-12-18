CREATE TABLE `cash_closings` (
	`id` text PRIMARY KEY NOT NULL,
	`shop_id` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`deleted_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`device_id` text,
	`server_seq` integer,
	`period_start` text NOT NULL,
	`closed_at` text NOT NULL,
	`opening_cash` integer NOT NULL,
	`cash_in` integer NOT NULL,
	`cash_out` integer NOT NULL,
	`expected_cash` integer NOT NULL,
	`counted_cash` integer NOT NULL,
	`withdrawn` integer DEFAULT 0 NOT NULL,
	`note` text,
	`replaces_id` text
);
--> statement-breakpoint
CREATE INDEX `ix_cash_closings_shop_closed_at` ON `cash_closings` (`shop_id`,`closed_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_cash_closings_replaces` ON `cash_closings` (`replaces_id`);