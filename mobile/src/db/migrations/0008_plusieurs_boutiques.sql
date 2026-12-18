ALTER TABLE `outbox` ADD `shop_id` text;--> statement-breakpoint
CREATE INDEX `ix_outbox_shop` ON `outbox` (`shop_id`);--> statement-breakpoint
UPDATE `outbox` SET `shop_id` = (SELECT `id` FROM `shops` ORDER BY rowid LIMIT 1) WHERE `shop_id` IS NULL;
