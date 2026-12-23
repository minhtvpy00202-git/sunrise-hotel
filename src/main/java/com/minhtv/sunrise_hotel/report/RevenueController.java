package com.minhtv.sunrise_hotel.report;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.*;
import java.time.temporal.TemporalAdjusters;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/revenue")
public class RevenueController {
    private static final ZoneId HOTEL_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private final JdbcTemplate jdbc;

    public RevenueController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public enum Period { DAY, WEEK, MONTH, QUARTER, YEAR, CUSTOM }
    public enum Breakdown { ROOM, ROOM_TYPE, RENTAL_MODE, PAYMENT, CASHIER }

    public record Row(String section, String label, long checkouts, BigDecimal room, BigDecimal products,
        BigDecimal services, BigDecimal unclassified, BigDecimal retained, BigDecimal revenue,
        BigDecimal checkoutCollected, BigDecimal depositsReceived, BigDecimal depositsApplied, BigDecimal refunds) {}
    public record Report(LocalDateTime from, LocalDateTime to, boolean personal, List<Row> rows) {}

    @GetMapping
    public Report report(@RequestParam(defaultValue="MONTH") Period period,
            @RequestParam(required=false) LocalDate date, @RequestParam(required=false) LocalDateTime from,
            @RequestParam(required=false) LocalDateTime to, @RequestParam(defaultValue="ROOM") Breakdown breakdown,
            Authentication actor) {
        if (period != Period.CUSTOM) {
            var day = date == null ? LocalDate.now(HOTEL_ZONE) : date;
            var start = switch (period) {
                case WEEK -> day.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
                case MONTH -> day.withDayOfMonth(1);
                case QUARTER -> LocalDate.of(day.getYear(), ((day.getMonthValue() - 1) / 3) * 3 + 1, 1);
                case YEAR -> day.withDayOfYear(1);
                default -> day;
            };
            from = start.atStartOfDay();
            to = switch (period) {
                case WEEK -> from.plusWeeks(1);
                case MONTH -> from.plusMonths(1);
                case QUARTER -> from.plusMonths(3);
                case YEAR -> from.plusYears(1);
                default -> from.plusDays(1);
            };
        }
        if (from == null || to == null || !from.isBefore(to) || to.isAfter(from.plusYears(1))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Chọn khoảng báo cáo hợp lệ, tối đa một năm.");
        }

        boolean personal = actor.getAuthorities().stream().noneMatch(role -> role.getAuthority().equals("ROLE_OWNER"));
        var rows = jdbc.query("""
            with params as (
                select ?::timestamptz as starts_at, ?::timestamptz as ends_at,
                    ?::text as cashier, ?::text as breakdown, ?::text as bucket
            ), bills as (
                select date_trunc(p.bucket, s.checked_out at time zone 'Asia/Ho_Chi_Minh')::date as period,
                    case p.breakdown
                        when 'ROOM' then coalesce(s.receipt->>'roomNumber', r.number)
                        when 'ROOM_TYPE' then coalesce(s.receipt->>'roomType', t.name)
                        when 'RENTAL_MODE' then coalesce(s.receipt->>'mode', s.rental_mode)
                        when 'PAYMENT' then case when coalesce((s.receipt->>'balanceDue')::numeric, s.total)=0
                            then 'NO_COLLECTION' else coalesce(s.payment_method, 'UNKNOWN') end
                        when 'CASHIER' then coalesce(s.checkout_actor, 'UNKNOWN')
                    end as label,
                    1 as checkouts, coalesce((s.receipt->>'roomFee')::numeric, s.total) as room,
                    charges.products, charges.services,
                    s.total - coalesce((s.receipt->>'roomFee')::numeric, s.total) - charges.products - charges.services as unclassified,
                    coalesce((s.receipt->>'depositRetained')::numeric, 0) as retained,
                    coalesce((s.receipt->>'revenue')::numeric, s.total) as revenue,
                    coalesce((s.receipt->>'balanceDue')::numeric, s.total) as checkout_collected,
                    0::numeric as deposits_received,
                    coalesce((s.receipt->>'depositApplied')::numeric, 0) as deposits_applied,
                    coalesce((s.receipt->>'depositRefund')::numeric, 0) as refunds
                from params p join stays s on s.checked_out >= p.starts_at and s.checked_out < p.ends_at
                join rooms r on r.id=s.room_id join room_types t on t.id=r.room_type_id
                cross join lateral (
                    select coalesce(sum(round(c.quantity * c.unit_price, 0)) filter (where item.kind='PRODUCT'), 0) as products,
                        coalesce(sum(round(c.quantity * c.unit_price, 0)) filter (where item.kind='SERVICE'), 0) as services
                    from stay_charges c left join sale_catalog item on item.id=c.catalog_id where c.stay_id=s.id
                ) charges
                where s.total is not null and (p.cashier is null or s.checkout_actor=p.cashier)
            ), events as (
                select period, label, checkouts, room, products, services, unclassified, retained, revenue,
                    checkout_collected, deposits_received, deposits_applied, refunds from bills
                union all
                select date_trunc(p.bucket, b.deposit_at at time zone 'Asia/Ho_Chi_Minh')::date,
                    null, 0, 0, 0, 0, 0, 0, 0, 0, b.deposit_paid, 0, 0
                from params p join booking_orders b on b.deposit_at >= p.starts_at and b.deposit_at < p.ends_at
                where b.deposit_paid>0 and (p.cashier is null or b.deposit_actor=p.cashier)
            )
            select case when grouping(period)=0 then 'PERIOD' when grouping(label)=0 then 'BREAKDOWN' else 'TOTAL' end as section,
                coalesce(period::text,label,'') as label,
                coalesce(sum(checkouts),0) as checkouts,
                coalesce(sum(room),0) as room, coalesce(sum(products),0) as products, coalesce(sum(services),0) as services,
                coalesce(sum(unclassified),0) as unclassified, coalesce(sum(retained),0) as retained, coalesce(sum(revenue),0) as revenue,
                coalesce(sum(checkout_collected),0) as checkout_collected, coalesce(sum(deposits_received),0) as deposits_received,
                coalesce(sum(deposits_applied),0) as deposits_applied, coalesce(sum(refunds),0) as refunds
            from events group by grouping sets ((), (period), (label))
            having grouping(label)=1 or label is not null
            order by section, label
            """, (row, index) -> new Row(row.getString("section"), row.getString("label"), row.getLong("checkouts"),
                row.getBigDecimal("room"), row.getBigDecimal("products"), row.getBigDecimal("services"),
                row.getBigDecimal("unclassified"), row.getBigDecimal("retained"), row.getBigDecimal("revenue"),
                row.getBigDecimal("checkout_collected"), row.getBigDecimal("deposits_received"),
                row.getBigDecimal("deposits_applied"), row.getBigDecimal("refunds")),
            Timestamp.from(from.atZone(HOTEL_ZONE).toInstant()), Timestamp.from(to.atZone(HOTEL_ZONE).toInstant()),
            personal ? actor.getName() : null, breakdown.name(),
            period == Period.QUARTER || period == Period.YEAR ? "month" : "day");
        return new Report(from, to, personal, rows);
    }
}
