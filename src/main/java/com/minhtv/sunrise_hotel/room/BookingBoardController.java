package com.minhtv.sunrise_hotel.room;

import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/reception/booking-board")
public class BookingBoardController {
    private static final ZoneId HOTEL_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private final JdbcTemplate jdbc;

    public BookingBoardController(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public record Board(List<Map<String,Object>> rooms, List<Map<String,Object>> events) {}

    @GetMapping
    @Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
    public Board board(@RequestParam LocalDate from, @RequestParam LocalDate to) {
        long days = ChronoUnit.DAYS.between(from, to);
        if (days < 1 || days > 31) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Chọn khoảng lịch từ 1 đến 31 ngày.");
        }
        var start = Timestamp.from(from.atStartOfDay(HOTEL_ZONE).toInstant());
        var end = Timestamp.from(to.atStartOfDay(HOTEL_ZONE).toInstant());
        var rooms = jdbc.queryForList("""
            select r.id,r.number,t.name as type,r.cleanliness,r.operational_status,
                r.presence,r.active and t.active as active,
                exists(select 1 from stays s where s.room_id=r.id and s.checked_out is null) as occupied
            from rooms r join floors f on f.id=r.floor_id join room_types t on t.id=r.room_type_id
            order by f.sort_order,f.id,r.number,r.id
            """);
        var events = jdbc.queryForList("""
            with bounds as (select ?::timestamptz as start_at, ?::timestamptz as end_at)
            select 'R-'||rr.id as id,rr.room_id,rr.booking_id,b.code,b.guest_name,
                rr.starts_at as starts_at,rr.ends_at as ends_at,rr.ends_at as displayed_end,
                case when rr.status='HELD' then 'HELD' else 'BOOKED' end as status,
                coalesce(b.deposit_paid,0)>0 as deposit_received,
                null::bigint as stay_id,false as overdue
            from room_reservations rr join rooms r on r.id=rr.room_id
                left join booking_orders b on b.id=rr.booking_id cross join bounds
            where rr.starts_at<bounds.end_at and rr.ends_at>bounds.start_at
                and (rr.status='CONFIRMED' or (rr.status='HELD' and rr.hold_expires_at>now()))
                and not exists(select 1 from stays s where s.reservation_id=rr.id)
            union all
            select 'S-'||s.id,s.room_id,rr.booking_id,b.code,
                coalesce(nullif(s.guests->0->>'name',''),b.guest_name,'Khách vãng lai'),
                s.checked_in,coalesce(s.checked_out,s.expected_out),
                coalesce(s.checked_out,greatest(s.expected_out,now())),
                case when s.checked_out is null then 'CHECKED_IN' else 'CHECKED_OUT' end,
                coalesce(b.deposit_paid,0)>0,s.id,s.checked_out is null and s.expected_out<now()
            from stays s join rooms r on r.id=s.room_id
                left join room_reservations rr on rr.id=s.reservation_id
                left join booking_orders b on b.id=rr.booking_id cross join bounds
            where s.checked_in<bounds.end_at and coalesce(s.checked_out,greatest(s.expected_out,now()))>bounds.start_at
            order by room_id,starts_at,id
            """, start, end);
        return new Board(rooms, events);
    }
}
