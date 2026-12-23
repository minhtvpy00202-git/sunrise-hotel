ALTER TABLE stays ADD COLUMN guests_pending boolean NOT NULL DEFAULT false;

CREATE INDEX stays_guests_pending_idx ON stays (checked_in DESC, id DESC)
    WHERE guests_pending;
