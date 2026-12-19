ALTER TABLE `sales` ADD `loyalty_reward` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `shops` ADD `loyalty_every` integer;--> statement-breakpoint
ALTER TABLE `shops` ADD `loyalty_reward` integer;--> statement-breakpoint
ALTER TABLE `shops` ADD `loyalty_min_amount` integer DEFAULT 0 NOT NULL;