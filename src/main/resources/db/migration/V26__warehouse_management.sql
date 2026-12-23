CREATE TABLE warehouse_references (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    kind varchar(12) NOT NULL CHECK (kind IN ('units','suppliers','brands','categories')),
    name varchar(200) NOT NULL,
    contact varchar(200)
);
CREATE UNIQUE INDEX warehouse_reference_name ON warehouse_references(kind, lower(name));

INSERT INTO warehouse_references(kind,name)
SELECT 'units',min(unit) FROM sale_catalog GROUP BY lower(unit);

ALTER TABLE sale_catalog
    ADD COLUMN unit_id bigint REFERENCES warehouse_references(id),
    ADD COLUMN category_id bigint REFERENCES warehouse_references(id),
    ADD COLUMN brand_id bigint REFERENCES warehouse_references(id),
    ADD COLUMN archived boolean NOT NULL DEFAULT false;

UPDATE sale_catalog i SET unit_id=r.id
FROM warehouse_references r WHERE r.kind='units' AND lower(i.unit)=lower(r.name);

CREATE TABLE warehouse_documents (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    kind varchar(3) NOT NULL CHECK (kind IN ('IN','OUT')),
    item_id bigint NOT NULL REFERENCES sale_catalog(id),
    item_name varchar(200) NOT NULL,
    unit varchar(40) NOT NULL,
    category varchar(200),
    brand varchar(200),
    quantity numeric(12,3) NOT NULL CHECK (quantity>0),
    unit_price numeric(15,0) CHECK (unit_price>=0),
    vat_percent numeric(5,2) CHECK (vat_percent BETWEEN 0 AND 100),
    supplier_id bigint REFERENCES warehouse_references(id),
    supplier varchar(200),
    recipient varchar(200),
    actor varchar(100) NOT NULL,
    recorded_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    CHECK ((kind='IN' AND unit_price IS NOT NULL) OR (kind='OUT' AND recipient IS NOT NULL))
);
CREATE INDEX warehouse_documents_item_idx ON warehouse_documents(item_id,id DESC);
CREATE INDEX warehouse_documents_kind_idx ON warehouse_documents(kind,id DESC);

CREATE TABLE warehouse_lots (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    item_id bigint NOT NULL REFERENCES sale_catalog(id),
    document_id bigint UNIQUE REFERENCES warehouse_documents(id),
    remaining numeric(12,3) NOT NULL CHECK (remaining>=0)
);
CREATE INDEX warehouse_lots_fifo_idx ON warehouse_lots(item_id,id) WHERE remaining>0;
INSERT INTO warehouse_lots(item_id,remaining)
SELECT id,stock FROM sale_catalog WHERE kind='PRODUCT' AND stock>0;

CREATE FUNCTION maintain_warehouse_lots() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    lot record;
    outstanding numeric;
    used numeric;
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.kind = 'PRODUCT' AND NEW.stock > 0 THEN
            INSERT INTO warehouse_lots(item_id,remaining) VALUES (NEW.id,NEW.stock);
        END IF;
        RETURN NEW;
    END IF;
    IF NEW.stock >= OLD.stock THEN
        RETURN NEW;
    END IF;

    outstanding := OLD.stock - NEW.stock;
    FOR lot IN SELECT id,remaining FROM warehouse_lots
        WHERE item_id=NEW.id AND remaining>0 ORDER BY id FOR UPDATE
    LOOP
        used := least(outstanding,lot.remaining);
        UPDATE warehouse_lots SET remaining=remaining-used WHERE id=lot.id;
        outstanding := outstanding-used;
        EXIT WHEN outstanding=0;
    END LOOP;
    IF outstanding<>0 THEN
        RAISE EXCEPTION 'Warehouse lots do not match stock for item %', NEW.id;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER warehouse_stock_lots AFTER INSERT OR UPDATE OF stock ON sale_catalog
FOR EACH ROW EXECUTE FUNCTION maintain_warehouse_lots();
