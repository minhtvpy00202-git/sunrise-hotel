ALTER TABLE room_catalog_history ALTER COLUMN room_id DROP NOT NULL;
ALTER TABLE room_catalog_history DROP CONSTRAINT room_catalog_history_room_id_fkey;
ALTER TABLE room_catalog_history ADD CONSTRAINT room_catalog_history_room_id_fkey
    FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE SET NULL;
