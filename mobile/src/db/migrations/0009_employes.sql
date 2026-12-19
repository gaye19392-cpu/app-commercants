ALTER TABLE `sales` ADD `created_by` text;--> statement-breakpoint
ALTER TABLE `shops` ADD `role` text DEFAULT 'owner' NOT NULL;