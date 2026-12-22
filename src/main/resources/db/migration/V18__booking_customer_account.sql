ALTER TABLE booking_orders ADD COLUMN customer_username varchar(100)
    REFERENCES app_users(username) ON DELETE SET NULL;
