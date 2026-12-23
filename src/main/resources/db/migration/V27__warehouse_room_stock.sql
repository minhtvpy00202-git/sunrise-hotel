ALTER TABLE warehouse_documents
    ADD COLUMN room_id bigint REFERENCES rooms(id) ON DELETE SET NULL,
    ADD COLUMN room_name varchar(40);

CREATE TABLE warehouse_room_lots (
    room_id bigint NOT NULL REFERENCES rooms(id),
    lot_id bigint NOT NULL REFERENCES warehouse_lots(id),
    item_id bigint NOT NULL REFERENCES sale_catalog(id),
    remaining numeric(12,3) NOT NULL CHECK (remaining>=0),
    PRIMARY KEY (room_id,lot_id)
);
CREATE INDEX warehouse_room_lots_item ON warehouse_room_lots(item_id,room_id,lot_id) WHERE remaining>0;
CREATE INDEX warehouse_room_lots_location ON warehouse_room_lots(room_id,item_id) WHERE remaining>0;
