BEGIN;

-- Running upgrade 0010 -> 0011

ALTER TABLE products ADD COLUMN wholesale_price BIGINT;

ALTER TABLE products ADD COLUMN wholesale_min_qty INTEGER;

ALTER TABLE products ADD CONSTRAINT ck_products_wholesale_pair CHECK ((wholesale_price IS NULL) = (wholesale_min_qty IS NULL));

ALTER TABLE products ADD CONSTRAINT ck_products_wholesale_valid CHECK (wholesale_price IS NULL OR (wholesale_price >= 0 AND wholesale_min_qty >= 2));

UPDATE alembic_version SET version_num='0011' WHERE alembic_version.version_num = '0010';

COMMIT;

