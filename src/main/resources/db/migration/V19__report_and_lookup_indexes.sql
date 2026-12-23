CREATE INDEX stays_checkout_report_idx ON stays (checked_out) WHERE total IS NOT NULL;
CREATE INDEX stays_cashier_checkout_idx ON stays (checkout_actor, checked_out) WHERE total IS NOT NULL;
CREATE INDEX stays_latest_receipt_idx ON stays (room_id, checked_out DESC, id DESC) WHERE receipt IS NOT NULL;
CREATE INDEX stay_charges_stay_idx ON stay_charges (stay_id);
CREATE INDEX booking_orders_deposit_actor_idx ON booking_orders (deposit_actor, deposit_at DESC, id DESC)
    WHERE deposit_paid > 0 AND deposit_at IS NOT NULL;
CREATE INDEX booking_orders_customer_idx ON booking_orders (customer_username) WHERE customer_username IS NOT NULL;
CREATE INDEX room_reservations_room_idx ON room_reservations (room_id);
