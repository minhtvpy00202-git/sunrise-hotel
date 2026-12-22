ALTER TABLE rooms ADD COLUMN photo_revision bigint NOT NULL DEFAULT 0;

CREATE TABLE room_images (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    room_id bigint NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    position integer NOT NULL,
    content bytea NOT NULL,
    UNIQUE (room_id, position)
);
