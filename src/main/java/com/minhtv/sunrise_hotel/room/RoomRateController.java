package com.minhtv.sunrise_hotel.room;

import java.math.BigDecimal;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

@RestController
@RequestMapping("/api/v1/room-types/{id}/rate")
public class RoomRateController {
    private final JdbcTemplate jdbc;
    public RoomRateController(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public record Rate(
        @NotNull @DecimalMin("0") @Digits(integer=15, fraction=0) BigDecimal dayPrice,
        @NotNull @DecimalMin("0") @Digits(integer=15, fraction=0) BigDecimal nightPrice,
        @NotNull @DecimalMin("0") @Digits(integer=15, fraction=0) BigDecimal firstHour,
        @NotNull @DecimalMin("0") @Digits(integer=15, fraction=0) BigDecimal nextHour,
        @NotNull @DecimalMin("0") @Digits(integer=15, fraction=0) BigDecimal earlyFirst,
        @NotNull @DecimalMin("0") @Digits(integer=15, fraction=0) BigDecimal earlyNext,
        @NotNull @DecimalMin("0") @Digits(integer=15, fraction=0) BigDecimal lateFirst,
        @NotNull @DecimalMin("0") @Digits(integer=15, fraction=0) BigDecimal lateNext,
        Long version) {}

    @GetMapping
    public Rate get(@PathVariable Long id) {
        var rates = jdbc.query("select day_price,night_price,first_hour,next_hour,early_first,early_next,late_first,late_next,version from room_rates where room_type_id = ?", (r, index) ->
            new Rate(r.getBigDecimal("day_price"), r.getBigDecimal("night_price"),
                r.getBigDecimal("first_hour"), r.getBigDecimal("next_hour"),
                r.getBigDecimal("early_first"), r.getBigDecimal("early_next"),
                r.getBigDecimal("late_first"), r.getBigDecimal("late_next"), r.getLong("version")), id);
        if (rates.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Chưa cấu hình bảng giá");
        return rates.getFirst();
    }

    @PutMapping
    @Transactional
    public Rate save(@PathVariable Long id, @Valid @RequestBody Rate rate) {
        var types = jdbc.queryForList("select id from room_types where id = ? for update", Long.class, id);
        if (types.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy loại phòng");
        var versions = jdbc.queryForList("select version from room_rates where room_type_id = ?", Long.class, id);
        if (versions.isEmpty()) {
            if (rate.version() != null) throw stale();
            jdbc.update("""
                insert into room_rates(room_type_id, day_price, night_price, first_hour, next_hour,
                    early_first, early_next, late_first, late_next) values (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, id, rate.dayPrice(), rate.nightPrice(), rate.firstHour(), rate.nextHour(),
                rate.earlyFirst(), rate.earlyNext(), rate.lateFirst(), rate.lateNext());
        } else {
            if (!versions.getFirst().equals(rate.version())) throw stale();
            jdbc.update("""
                update room_rates set day_price=?, night_price=?, first_hour=?, next_hour=?,
                    early_first=?, early_next=?, late_first=?, late_next=?, version=version+1 where room_type_id=?
                """, rate.dayPrice(), rate.nightPrice(), rate.firstHour(), rate.nextHour(),
                rate.earlyFirst(), rate.earlyNext(), rate.lateFirst(), rate.lateNext(), id);
        }
        return get(id);
    }

    private ResponseStatusException stale() {
        return new ResponseStatusException(HttpStatus.CONFLICT, "Bảng giá đã thay đổi. Hãy tải lại.");
    }
}
