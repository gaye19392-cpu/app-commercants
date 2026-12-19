CREATE TABLE `campaigns` (
	`id` text PRIMARY KEY NOT NULL,
	`shop_id` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`deleted_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`device_id` text,
	`server_seq` integer,
	`template` text NOT NULL,
	`channel` text NOT NULL,
	`message` text NOT NULL,
	`greeting` integer DEFAULT true NOT NULL,
	`product_id` text,
	`recipients` text NOT NULL,
	`sent` text DEFAULT '[]' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ix_campaigns_shop` ON `campaigns` (`shop_id`,`deleted_at`);--> statement-breakpoint
ALTER TABLE `customers` ADD `promo_consent` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `customers` ADD `promo_consent_at` text;