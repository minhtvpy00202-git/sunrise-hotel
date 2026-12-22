ALTER TABLE booking_orders ADD COLUMN deposit_payment_method varchar(8)
    CHECK (deposit_payment_method IN ('CASH', 'TRANSFER'));

CREATE INDEX booking_orders_deposit_report_idx ON booking_orders (deposit_at DESC, id DESC)
    WHERE deposit_paid > 0 AND deposit_at IS NOT NULL;
