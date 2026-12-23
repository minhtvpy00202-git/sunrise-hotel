ALTER TABLE booking_settings ADD COLUMN change_cutoff_hours integer NOT NULL DEFAULT 24
    CHECK (change_cutoff_hours BETWEEN 0 AND 8784);

ALTER TABLE booking_orders ADD COLUMN revision bigint NOT NULL DEFAULT 0;

CREATE TABLE booking_changes (
    booking_id bigint NOT NULL REFERENCES booking_orders(id),
    revision bigint NOT NULL,
    actor varchar(100) NOT NULL,
    changed_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    previous_booking jsonb NOT NULL,
    updated_booking jsonb NOT NULL,
    PRIMARY KEY (booking_id, revision)
);
