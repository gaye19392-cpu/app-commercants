BEGIN;

-- Running upgrade 0011 -> 0012

ALTER TABLE products ADD COLUMN barcode VARCHAR(32);

ALTER TABLE products ADD CONSTRAINT ck_products_barcode_not_empty CHECK (barcode <> '');

CREATE INDEX ix_products_shop_barcode ON products (shop_id, barcode);

UPDATE alembic_version SET version_num='0012' WHERE alembic_version.version_num = '0011';

COMMIT;

