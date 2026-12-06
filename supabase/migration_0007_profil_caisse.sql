BEGIN;

-- Running upgrade 0006 -> 0007

ALTER TABLE shops ADD COLUMN address VARCHAR(160);

ALTER TABLE shops ADD COLUMN email VARCHAR(120);

ALTER TABLE shops ADD COLUMN ninea VARCHAR(20);

ALTER TABLE shops ADD COLUMN rccm VARCHAR(40);

ALTER TABLE shops ADD COLUMN logo TEXT;

ALTER TABLE expenses ADD COLUMN method VARCHAR(16);

ALTER TABLE expenses ADD CONSTRAINT ck_expenses_method_valid CHECK (method IN ('cash', 'wave', 'orange_money'));

UPDATE alembic_version SET version_num='0007' WHERE alembic_version.version_num = '0006';

COMMIT;

