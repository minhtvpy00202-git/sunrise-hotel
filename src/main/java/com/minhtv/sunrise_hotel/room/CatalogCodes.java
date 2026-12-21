package com.minhtv.sunrise_hotel.room;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
public class CatalogCodes {
    private final JdbcTemplate jdbc;

    public CatalogCodes(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public String roomType() {
        // The database sequence is shared across concurrent requests and application instances.
        return "LP-" + jdbc.queryForObject("select nextval('catalog_code_seq')", Long.class);
    }

    public String floor() {
        return "T-" + jdbc.queryForObject("select nextval('catalog_code_seq')", Long.class);
    }

    public String room() {
        return "P-" + jdbc.queryForObject("select nextval('catalog_code_seq')", Long.class);
    }
}
