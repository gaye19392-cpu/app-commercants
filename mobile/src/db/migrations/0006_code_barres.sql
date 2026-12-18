ALTER TABLE `products` ADD `barcode` text;--> statement-breakpoint
CREATE INDEX `ix_products_barcode` ON `products` (`shop_id`,`barcode`);