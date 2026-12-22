package com.minhtv.sunrise_hotel.identity;

import java.sql.SQLException;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/customers")
public class CustomerController {
    private final JdbcTemplate jdbc;

    public CustomerController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public record Customer(String id, String name, List<String> phones, List<String> accounts, String kind,
        String birthDate, String gender, String document, String nationality, String address,
        long bookings, long stays, boolean walkIn, boolean bookedStay, Instant lastBooking, Instant lastCheckIn) {}

    @GetMapping
    public List<Customer> list() {
        return jdbc.query("""
            with guest_rows as (
                select s.id as stay_id, s.checked_in, rr.booking_id, guest,
                    lower(regexp_replace(trim(guest->>'name'), '\\s+', ' ', 'g')) as name_key,
                    nullif(regexp_replace(upper(guest->>'document'), '[[:space:]-]+', '', 'g'), '') as document_key,
                    nullif(lower(trim(guest->>'nationality')), '') as nationality_key,
                    ordinal
                from stays s left join room_reservations rr on rr.id=s.reservation_id
                cross join lateral jsonb_array_elements(s.guests) with ordinality as g(guest, ordinal)
            ), guests as (
                select *, case
                    when document_key is not null and guest->>'kind'='VN_ADULT' then 'VN:' || document_key
                    when document_key is not null and nationality_key is not null and guest->>'kind' like 'FOREIGN_%'
                        then 'PASS:' || nationality_key || ':' || document_key
                    else 'STAY:' || stay_id || ':' || ordinal
                end as identity
                from guest_rows
            ), bookings as (
                select b.*, lower(regexp_replace(trim(b.guest_name), '\\s+', ' ', 'g')) as name_key,
                    'BOOK:' || lower(regexp_replace(trim(b.guest_name), '\\s+', ' ', 'g')) || ':' ||
                    regexp_replace(b.phone, '[^0-9+]', '', 'g') as contact_key
                from booking_orders b
            ), booking_links as (
                select b.id, min(g.identity) as identity
                from bookings b join guests g on g.booking_id=b.id and g.name_key=b.name_key
                group by b.id having count(distinct g.identity)=1
            ), contact_links as (
                select b.contact_key, min(link.identity) as identity
                from bookings b join booking_links link on link.id=b.id
                group by b.contact_key having count(distinct link.identity)=1
            ), records as (
                select g.identity, g.checked_in as at, g.guest->>'name' as name, g.guest->>'phone' as phone,
                    null::text as account, g.guest, null::bigint as booking_id, g.stay_id,
                    g.booking_id is null as walk_in, g.booking_id is not null as booked_stay
                from guests g
                union all
                select coalesce(link.identity, contact.identity, b.contact_key), b.created_at, b.guest_name, b.phone,
                    u.username, null, b.id, null, false, false
                from bookings b left join booking_links link on link.id=b.id
                left join contact_links contact on contact.contact_key=b.contact_key
                left join app_user_roles u on u.username=b.customer_username and u.role_code='CUSTOMER'
                union all
                select 'ACCOUNT:' || u.username, null, null, null, u.username, null, null, null, false, false
                from app_user_roles u
                where u.role_code='CUSTOMER' and not exists(select 1 from bookings b where b.customer_username=u.username)
            ), customers as (
                select identity, (array_agg(name order by (stay_id is not null) desc, at desc) filter (where name is not null))[1] as name,
                    array_agg(distinct trim(phone) order by trim(phone)) filter (where nullif(trim(phone),'') is not null) as phones,
                    array_agg(distinct account order by account) filter (where account is not null) as accounts,
                    (array_agg(guest order by at desc, stay_id desc) filter (where guest is not null))[1] as guest,
                    count(distinct booking_id) as bookings, count(distinct stay_id) as stays,
                    bool_or(walk_in) as walk_in, bool_or(booked_stay) as booked_stay,
                    max(at) filter (where booking_id is not null) as last_booking,
                    max(at) filter (where stay_id is not null) as last_check_in
                from records group by identity
            )
            select identity, name, phones, accounts, guest->>'kind' as kind, guest->>'birthDate' as birth_date,
                guest->>'gender' as gender, guest->>'document' as document, guest->>'nationality' as nationality,
                guest->>'address' as address, bookings, stays, walk_in, booked_stay, last_booking, last_check_in
            from customers
            """, (row, index) -> {
                var lastBooking = row.getTimestamp("last_booking");
                var lastCheckIn = row.getTimestamp("last_check_in");
                return new Customer(row.getString("identity"), row.getString("name"),
                    strings(row.getArray("phones")), strings(row.getArray("accounts")), row.getString("kind"),
                    row.getString("birth_date"), row.getString("gender"), row.getString("document"),
                    row.getString("nationality"), row.getString("address"), row.getLong("bookings"), row.getLong("stays"),
                    row.getBoolean("walk_in"), row.getBoolean("booked_stay"),
                    lastBooking == null ? null : lastBooking.toInstant(), lastCheckIn == null ? null : lastCheckIn.toInstant());
            });
    }

    private List<String> strings(java.sql.Array array) throws SQLException {
        if (array == null) return List.of();
        try {
            return Arrays.asList((String[]) array.getArray());
        } finally {
            array.free();
        }
    }
}
