ALTER TABLE room_reservations ADD COLUMN rate_snapshot jsonb;
ALTER TABLE stays ADD COLUMN reservation_id bigint UNIQUE REFERENCES room_reservations(id);
