package com.minhtv.sunrise_hotel.report;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.*;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/revenue/deposits")
public class DepositReportController {
    private static final ZoneId HOTEL_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private final JdbcTemplate jdbc;

    public DepositReportController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public record DepositRow(long id, UUID code, String guest, BigDecimal amount, Instant at, String method, String actor) {}

    public record Page(List<DepositRow> rows, boolean hasNext) {}

    private static final java.util.Map<String,String> SORTS = java.util.Map.of(
        "GUEST", "lower(guest_name)", "AMOUNT", "deposit_paid", "TIME", "deposit_at",
        "METHOD", "deposit_payment_method", "ACTOR", "lower(deposit_actor)", "CODE", "code");

    @GetMapping
    @Transactional(readOnly=true)
    public Page list(@RequestParam(defaultValue="") String guest, @RequestParam(defaultValue="") String code,
            @RequestParam(defaultValue="") String confirmedBy, @RequestParam(required=false) LocalDateTime from,
            @RequestParam(required=false) LocalDateTime to,
            @RequestParam(defaultValue="TIME") String sort,
            @RequestParam(defaultValue="true") boolean descending,
            @RequestParam(defaultValue="0") long page, @RequestParam(defaultValue="30") int size, Authentication actor) {
        var order = SORTS.get(sort);
        if (order == null || page < 0 || page > Integer.MAX_VALUE || size < 1 || size > 200) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cột sắp xếp hoặc trang không hợp lệ.");
        }
        if (from != null && to != null && !from.isBefore(to)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Khoảng thời gian nhận cọc không hợp lệ.");
        }

        var filters = new StringBuilder("""
            from booking_orders where deposit_paid>0 and deposit_at is not null
                and strpos(lower(guest_name), lower(?))>0
                and strpos(code::text, lower(?))>0
                and strpos(lower(coalesce(deposit_actor, '')), lower(?))>0
            """);
        var parameters = new ArrayList<Object>(List.of(guest.trim(), code.trim(), confirmedBy.trim()));
        boolean owner = actor.getAuthorities().stream().anyMatch(role -> role.getAuthority().equals("ROLE_OWNER"));
        if (!owner) {
            filters.append(" and deposit_actor=?");
            parameters.add(actor.getName());
        }
        if (from != null) {
            filters.append(" and deposit_at>=?");
            parameters.add(Timestamp.from(from.atZone(HOTEL_ZONE).toInstant()));
        }
        if (to != null) {
            filters.append(" and deposit_at<?");
            parameters.add(Timestamp.from(to.atZone(HOTEL_ZONE).toInstant()));
        }
        parameters.add(size + 1);
        parameters.add(page * size);
        var rows = jdbc.query("""
            select id,code,guest_name,deposit_paid,deposit_at,deposit_payment_method,deposit_actor
            """ + filters + " order by " + order + (descending ? " desc" : " asc")
                + " nulls last, id desc limit ? offset ?",
            (row, index) -> new DepositRow(row.getLong("id"), row.getObject("code", UUID.class),
                row.getString("guest_name"), row.getBigDecimal("deposit_paid"), row.getTimestamp("deposit_at").toInstant(),
                row.getString("deposit_payment_method"), row.getString("deposit_actor")), parameters.toArray());
        return new Page(rows.size() > size ? rows.subList(0, size) : rows, rows.size() > size);
    }
}
