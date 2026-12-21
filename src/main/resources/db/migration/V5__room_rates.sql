CREATE TABLE room_rates (
    room_type_id BIGINT PRIMARY KEY REFERENCES room_types(id),
    day_price NUMERIC(15,0) NOT NULL CHECK(day_price >= 0),
    night_price NUMERIC(15,0) NOT NULL CHECK(night_price >= 0),
    first_hour NUMERIC(15,0) NOT NULL CHECK(first_hour >= 0),
    next_hour NUMERIC(15,0) NOT NULL CHECK(next_hour >= 0),
    early_first NUMERIC(15,0) NOT NULL CHECK(early_first >= 0),
    early_next NUMERIC(15,0) NOT NULL CHECK(early_next >= 0),
    late_first NUMERIC(15,0) NOT NULL CHECK(late_first >= 0),
    late_next NUMERIC(15,0) NOT NULL CHECK(late_next >= 0),
    version BIGINT NOT NULL DEFAULT 0
);
