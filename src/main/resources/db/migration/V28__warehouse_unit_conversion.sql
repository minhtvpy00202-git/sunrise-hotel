CREATE SEQUENCE warehouse_unit_code_seq;
ALTER TABLE warehouse_references
    ADD COLUMN code varchar(40),
    ADD COLUMN parent_id bigint REFERENCES warehouse_references(id),
    ADD COLUMN conversion numeric(15,6);

UPDATE warehouse_references SET code='DVT' || nextval('warehouse_unit_code_seq') WHERE kind='units';

ALTER TABLE warehouse_references ADD CHECK (
    (kind='units' AND code IS NOT NULL AND (
        (parent_id IS NULL AND conversion IS NULL) OR
        (parent_id IS NOT NULL AND parent_id<>id AND conversion IS NOT NULL AND conversion>0)
    )) OR (kind<>'units' AND code IS NULL AND parent_id IS NULL AND conversion IS NULL)
);
DROP INDEX warehouse_reference_name;
CREATE UNIQUE INDEX warehouse_reference_name ON warehouse_references(kind,lower(name)) WHERE kind<>'units';
CREATE UNIQUE INDEX warehouse_unit_code ON warehouse_references(lower(code)) WHERE kind='units';
CREATE INDEX warehouse_unit_parent ON warehouse_references(parent_id) WHERE parent_id IS NOT NULL;

ALTER TABLE warehouse_documents ADD COLUMN stock_quantity numeric(12,3), ADD COLUMN stock_unit varchar(40);
