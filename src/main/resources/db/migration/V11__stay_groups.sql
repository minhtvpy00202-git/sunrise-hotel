ALTER TABLE stays ADD COLUMN group_id UUID;
ALTER TABLE stays ADD COLUMN group_payment_id UUID;

CREATE INDEX stays_active_group_idx ON stays(group_id) WHERE checked_out IS NULL AND group_id IS NOT NULL;
CREATE INDEX stays_group_payment_idx ON stays(group_payment_id) WHERE group_payment_id IS NOT NULL;
