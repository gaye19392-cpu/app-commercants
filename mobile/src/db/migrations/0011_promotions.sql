ALTER TABLE `products` ADD `promo_price` integer;--> statement-breakpoint
ALTER TABLE `products` ADD `promo_until` text;--> statement-breakpoint
ALTER TABLE `sale_items` ADD `original_price` integer;--> statement-breakpoint
ALTER TABLE `sales` ADD `discount` integer DEFAULT 0 NOT NULL;