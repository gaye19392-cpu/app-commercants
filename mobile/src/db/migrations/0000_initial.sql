CREATE TABLE `contributions` (
	`id` text PRIMARY KEY NOT NULL,
	`shop_id` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`deleted_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`device_id` text,
	`server_seq` integer,
	`member_id` text NOT NULL,
	`round_no` integer NOT NULL,
	`amount` integer NOT NULL,
	`due_date` text NOT NULL,
	`paid_at` text,
	`status` text DEFAULT 'due' NOT NULL
);
--> statement-breakpoint
CREATE TABLE `customers` (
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
	`sms_consent` integer DEFAULT false NOT NULL,
	`sms_consent_at` text,
	`notes` text
);
--> statement-breakpoint
CREATE INDEX `ix_customers_shop` ON `customers` (`shop_id`,`deleted_at`);--> statement-breakpoint
CREATE TABLE `debts` (
	`id` text PRIMARY KEY NOT NULL,
	`shop_id` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`deleted_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`device_id` text,
	`server_seq` integer,
	`customer_id` text NOT NULL,
	`sale_id` text,
	`amount_initial` integer NOT NULL,
	`amount_remaining` integer NOT NULL,
	`due_date` text,
	`status` text DEFAULT 'open' NOT NULL,
	`last_reminder_at` text
);
--> statement-breakpoint
CREATE INDEX `ix_debts_customer` ON `debts` (`customer_id`);--> statement-breakpoint
CREATE INDEX `ix_debts_shop_status_due` ON `debts` (`shop_id`,`status`,`due_date`);--> statement-breakpoint
CREATE TABLE `expenses` (
	`id` text PRIMARY KEY NOT NULL,
	`shop_id` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`deleted_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`device_id` text,
	`server_seq` integer,
	`amount` integer NOT NULL,
	`category` text NOT NULL,
	`wallet` text DEFAULT 'business' NOT NULL,
	`spent_at` text NOT NULL,
	`note` text,
	`reverses_id` text
);
--> statement-breakpoint
CREATE INDEX `ix_expenses_shop_spent_at` ON `expenses` (`shop_id`,`spent_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_expenses_reverses` ON `expenses` (`reverses_id`);--> statement-breakpoint
CREATE TABLE `goals` (
	`id` text PRIMARY KEY NOT NULL,
	`shop_id` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`deleted_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`device_id` text,
	`server_seq` integer,
	`type` text NOT NULL,
	`target` integer NOT NULL,
	`period` text NOT NULL,
	`progress` integer DEFAULT 0 NOT NULL,
	`note` text
);
--> statement-breakpoint
CREATE TABLE `outbox` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`table_name` text NOT NULL,
	`row_id` text NOT NULL,
	`op` text NOT NULL,
	`payload` text NOT NULL,
	`base_version` integer,
	`fields` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`batch_id` text,
	`attempts` integer DEFAULT 0 NOT NULL,
	`last_error` text
);
--> statement-breakpoint
CREATE INDEX `ix_outbox_batch` ON `outbox` (`batch_id`);--> statement-breakpoint
CREATE INDEX `ix_outbox_created` ON `outbox` (`created_at`);--> statement-breakpoint
CREATE TABLE `payments` (
	`id` text PRIMARY KEY NOT NULL,
	`shop_id` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`deleted_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`device_id` text,
	`server_seq` integer,
	`debt_id` text NOT NULL,
	`amount` integer NOT NULL,
	`method` text NOT NULL,
	`paid_at` text NOT NULL,
	`reverses_id` text
);
--> statement-breakpoint
CREATE INDEX `ix_payments_debt` ON `payments` (`debt_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_payments_reverses` ON `payments` (`reverses_id`);--> statement-breakpoint
CREATE TABLE `products` (
	`id` text PRIMARY KEY NOT NULL,
	`shop_id` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`deleted_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`device_id` text,
	`server_seq` integer,
	`name` text NOT NULL,
	`category` text,
	`buy_price` integer DEFAULT 0 NOT NULL,
	`sell_price` integer NOT NULL,
	`stock_qty` integer DEFAULT 0 NOT NULL,
	`low_stock_threshold` integer DEFAULT 0 NOT NULL,
	`unit` text,
	`photo_url` text,
	`local_photo_uri` text
);
--> statement-breakpoint
CREATE INDEX `ix_products_shop` ON `products` (`shop_id`,`deleted_at`);--> statement-breakpoint
CREATE TABLE `profile` (
	`id` text PRIMARY KEY NOT NULL,
	`auth_user_id` text NOT NULL,
	`phone` text,
	`email` text,
	`full_name` text,
	`avatar_url` text,
	`auth_providers` text DEFAULT '[]' NOT NULL,
	`language` text DEFAULT 'fr' NOT NULL,
	`usage_mode` text DEFAULT 'icons' NOT NULL,
	`main_difficulty` text,
	`consent_version` text,
	`consent_at` text
);
--> statement-breakpoint
CREATE TABLE `receipts` (
	`id` text PRIMARY KEY NOT NULL,
	`shop_id` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`deleted_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`device_id` text,
	`server_seq` integer,
	`sale_id` text NOT NULL,
	`number` text NOT NULL,
	`pdf_path` text
);
--> statement-breakpoint
CREATE INDEX `ix_receipts_sale` ON `receipts` (`sale_id`);--> statement-breakpoint
CREATE TABLE `reminders` (
	`id` text PRIMARY KEY NOT NULL,
	`shop_id` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`deleted_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`device_id` text,
	`server_seq` integer,
	`debt_id` text NOT NULL,
	`channel` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`sent_at` text,
	`provider_ref` text
);
--> statement-breakpoint
CREATE INDEX `ix_reminders_debt` ON `reminders` (`debt_id`);--> statement-breakpoint
CREATE TABLE `sale_items` (
	`id` text PRIMARY KEY NOT NULL,
	`shop_id` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`deleted_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`device_id` text,
	`server_seq` integer,
	`sale_id` text NOT NULL,
	`product_id` text,
	`label` text NOT NULL,
	`qty` integer NOT NULL,
	`unit_price` integer NOT NULL,
	`unit_cost` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ix_sale_items_sale` ON `sale_items` (`sale_id`);--> statement-breakpoint
CREATE TABLE `sales` (
	`id` text PRIMARY KEY NOT NULL,
	`shop_id` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`deleted_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`device_id` text,
	`server_seq` integer,
	`customer_id` text,
	`total` integer NOT NULL,
	`payment_method` text NOT NULL,
	`sold_at` text NOT NULL,
	`note` text,
	`reverses_id` text
);
--> statement-breakpoint
CREATE INDEX `ix_sales_shop_sold_at` ON `sales` (`shop_id`,`sold_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_sales_reverses` ON `sales` (`reverses_id`);--> statement-breakpoint
CREATE TABLE `shops` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`name` text NOT NULL,
	`activity_type` text NOT NULL,
	`zone` text,
	`city` text,
	`phone` text,
	`is_public` integer DEFAULT false NOT NULL,
	`slug` text,
	`currency` text DEFAULT 'XOF' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`server_synced` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sync_state` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tontine_members` (
	`id` text PRIMARY KEY NOT NULL,
	`shop_id` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`deleted_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`device_id` text,
	`server_seq` integer,
	`tontine_id` text NOT NULL,
	`name` text NOT NULL,
	`phone` text,
	`turn_order` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tontines` (
	`id` text PRIMARY KEY NOT NULL,
	`shop_id` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`deleted_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	`device_id` text,
	`server_seq` integer,
	`name` text NOT NULL,
	`contribution_amount` integer NOT NULL,
	`frequency` text NOT NULL,
	`start_date` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL
);
