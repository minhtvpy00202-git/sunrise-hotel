ALTER TABLE warehouse_references ADD COLUMN phone varchar(11)
    CHECK (phone IS NULL OR (kind='suppliers' AND phone ~ '^0[0-9]{0,10}$'));

ALTER TABLE sale_catalog ADD COLUMN sold_in_room boolean NOT NULL DEFAULT false,
    ADD COLUMN production_output boolean NOT NULL DEFAULT false,
    ADD COLUMN room_stock_threshold numeric(12,3) NOT NULL DEFAULT 0 CHECK (room_stock_threshold>=0),
    ADD CHECK (NOT (sold_in_room AND production_output)),
    ADD CHECK (sold_in_room OR room_stock_threshold=0);

UPDATE sale_catalog i SET sold_in_room=true
WHERE i.kind='PRODUCT' AND (i.for_sale OR EXISTS (
    SELECT 1 FROM warehouse_room_lots l WHERE l.item_id=i.id AND l.remaining>0
));

CREATE INDEX warehouse_documents_item_supplier_idx ON warehouse_documents(item_id,supplier_id)
    WHERE kind='IN' AND supplier_id IS NOT NULL;
