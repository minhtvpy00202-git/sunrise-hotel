package com.minhtv.sunrise_hotel.identity;

import java.sql.SQLException;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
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

    public record Page(List<Customer> rows, boolean hasNext) {}

    private static final List<String> SORTS = List.of("name", "phones", "accounts", "customer_group", "guest->>'kind'",
        "guest->>'birthDate'", "guest->>'gender'", "guest->>'document'", "guest->>'nationality'",
        "guest->>'address'", "bookings", "stays", "last_booking", "last_check_in");

    @GetMapping
    public Page list(@RequestParam(defaultValue="") String search, @RequestParam(defaultValue="ALL") String group,
            @RequestParam(defaultValue="") String account, @RequestParam(defaultValue="") String kind,
            @RequestParam(defaultValue="0") int sort, @RequestParam(defaultValue="false") boolean descending,
            @RequestParam(defaultValue="0") int page,
            @RequestParam(defaultValue="30") int size) {
        if (sort < 0 || sort >= SORTS.size() || page < 0 || size < 1 || size > 200) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cột sắp xếp hoặc trang không hợp lệ.");
        }
        var rows = jdbc.query("""
            with guest_rows as (
                select s.id as stay_id, s.checked_in, rr.booking_id, guest,
                    lower(regexp_replace(trim(guest->>'name'), '\\s+', ' ', 'g')) as name_key,
                    nullif(regexp_replace(upper(guest->>'document'), '[[:space:]-]+', '', 'g'), '') as document_key,
                    nullif(lower(trim(guest->>'nationality')), '') as nationality_key,
                    ordinal
                from stays s left join room_reservations rr on rr.id=s.reservation_id
                cross join lateral jsonb_array_elements(s.guests) with ordinality as g(guest, ordinal)
            ), guests as (
                select stay_id, checked_in, booking_id, guest, name_key, case
                    when document_key is not null and guest->>'kind'='VN_ADULT' then 'VN:' || document_key
                    when document_key is not null and nationality_key is not null and guest->>'kind' like 'FOREIGN_%'
                        then 'PASS:' || nationality_key || ':' || document_key
                    else 'STAY:' || stay_id || ':' || ordinal
                end as identity
                from guest_rows
            ), bookings as (
                select b.id, b.customer_username, b.created_at, b.guest_name, b.phone, lower(regexp_replace(trim(b.guest_name), '\\s+', ' ', 'g')) as name_key,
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
            ), filtered as (
                select identity, name, phones, accounts, guest, bookings, stays, walk_in, booked_stay, last_booking, last_check_in,
                    concat_ws(' ', case when walk_in then 'Khách vãng lai đã check-in' end,
                        case when bookings>0 and stays=0 then 'Đã đặt, chưa lưu trú' end,
                        case when bookings>0 and stays>0 then 'Đã đặt và đã lưu trú' end,
                        case when accounts is not null and stays=0 then 'Có tài khoản, chưa từng ở' end,
                        case when booked_stay and bookings=0 then 'Khách lưu trú theo đơn đặt' end) as customer_group
                from customers
                where case ? when 'WALK_IN' then walk_in when 'NOT_STAYED' then bookings>0 and stays=0
                    when 'BOOKED_STAY' then bookings>0 and stays>0 when 'ACCOUNT_ONLY' then accounts is not null and stays=0
                    when 'COMPANION' then booked_stay and bookings=0 else true end
                  and case ? when 'yes' then accounts is not null when 'no' then accounts is null else true end
                  and case ? when '' then true when 'UNKNOWN' then guest->>'kind' is null else guest->>'kind'=? end
            )
            select identity, name, phones, accounts, guest->>'kind' as kind, guest->>'birthDate' as birth_date,
                guest->>'gender' as gender, guest->>'document' as document, guest->>'nationality' as nationality,
                guest->>'address' as address, bookings, stays, walk_in, booked_stay, last_booking, last_check_in
            from filtered
            where exists (
                select 1
                from unnest(array[coalesce(name, ''), coalesce(guest->>'document', '')]
                    || coalesce(phones, array[]::text[])) as searchable(value)
                where strpos(employee_search_normalize(searchable.value), ?) > 0
            )
            """ + " order by " + "(" + SORTS.get(sort) + ")" + (descending ? " desc" : " asc")
                + " nulls last, identity limit ? offset ?", (row, index) -> {
                var lastBooking = row.getTimestamp("last_booking");
                var lastCheckIn = row.getTimestamp("last_check_in");
                return new Customer(row.getString("identity"), row.getString("name"),
                    strings(row.getArray("phones")), strings(row.getArray("accounts")), row.getString("kind"),
                    row.getString("birth_date"), row.getString("gender"), row.getString("document"),
                    row.getString("nationality"), row.getString("address"), row.getLong("bookings"), row.getLong("stays"),
                    row.getBoolean("walk_in"), row.getBoolean("booked_stay"),
                    lastBooking == null ? null : lastBooking.toInstant(), lastCheckIn == null ? null : lastCheckIn.toInstant());
            }, group, account, kind, kind, java.text.Normalizer.normalize(search.strip().toLowerCase(java.util.Locale.ROOT),
                java.text.Normalizer.Form.NFD).replaceAll("\\p{M}", "").replace('đ', 'd'), size + 1, (long) page * size);
        return new Page(rows.size() > size ? rows.subList(0, size) : rows, rows.size() > size);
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
