package com.minhtv.sunrise_hotel.identity;

import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@Transactional
class CustomerDirectoryTest {
    @Autowired JdbcTemplate jdbc;
    @Autowired CustomerController customers;

    @Test
    void includesEverySourceAndOnlyLinksMatchingGuestsToTheReservation() {
        for (var username : new String[] { "account-only", "booked-account", "future-account", "staff" }) {
            jdbc.update("insert into app_users values (?, 'unused', true)", username);
            jdbc.update("insert into app_user_roles values (?,?)", username,
                username.equals("staff") ? "RECEPTIONIST" : "CUSTOMER");
        }
        long floor = jdbc.queryForObject("insert into floors(code,name) values ('CUST','Tầng thử') returning id", Long.class);
        long type = jdbc.queryForObject("insert into room_types(code,name) values ('CUST','Phòng thử') returning id", Long.class);
        long room = jdbc.queryForObject("""
            insert into rooms(code,number,floor_id,room_type_id) values ('CUST','101',?,?) returning id
            """, Long.class, floor, type);

        book("Khách chưa ở", "0910000001", null);
        book("Khách có tài khoản chưa ở", "0910000005", "future-account");
        var booking = book("Khách đã ở", "0910000002", "booked-account");
        long reservation = jdbc.queryForObject("""
            insert into room_reservations(room_id,booking_id,starts_at,ends_at,status)
            values (?,?,now()-interval '1 day',now(),'CONFIRMED') returning id
            """, Long.class, room, booking);
        jdbc.update("""
            insert into stays(room_id,reservation_id,expected_out,checked_out,rental_mode,guests,rate_snapshot,actor)
            values (?,?,now(),now(),'HOUR',
                '[{"name":"Khách đã ở","kind":"VN_ADULT","document":"123","birthDate":"1990-01-01","gender":"Nam","address":"Địa chỉ thử"},
                  {"name":"Khách đi cùng","kind":"VN_CHILD","birthDate":"2015-01-01"}]', '{}','staff')
            """, room, reservation);
        jdbc.update("""
            insert into stays(room_id,expected_out,checked_out,rental_mode,guests,rate_snapshot,actor)
            values (?,now(),now(),'HOUR',
                '[{"name":"Khách vãng lai","kind":"VN_ADULT","document":"456","phone":"0910000003"},
                  {"name":"Khách đã ở","kind":"VN_ADULT","document":"123"}]', '{}','staff')
            """, room);
        book("Khách đã ở", "0910000002", null);

        var rows = customers.list("", "ALL", "", "", 0, false, 0, 30).rows();
        assertThat(rows).anyMatch(row -> row.accounts().contains("account-only") && row.stays() == 0 && row.bookings() == 0);
        assertThat(rows).anyMatch(row -> row.accounts().contains("future-account") && row.stays() == 0 && row.bookings() == 1);
        assertThat(rows).anyMatch(row -> "Khách chưa ở".equals(row.name()) && row.stays() == 0 && row.accounts().isEmpty());
        assertThat(rows).anyMatch(row -> "Khách vãng lai".equals(row.name()) && row.walkIn() && row.phones().contains("0910000003"));
        assertThat(rows).anyMatch(row -> "Khách đi cùng".equals(row.name()) && row.bookedStay() && row.accounts().isEmpty());
        assertThat(rows).filteredOn(row -> "123".equals(row.document())).singleElement().satisfies(row -> {
            assertThat(row.bookings()).isEqualTo(2);
            assertThat(row.stays()).isEqualTo(2);
            assertThat(row.accounts()).containsExactly("booked-account");
            assertThat(row.phones()).containsExactly("0910000002");
        });
        assertThat(customers.list("khach da o", "BOOKED_STAY", "yes", "VN_ADULT", 3, true, 0, 30).rows())
            .extracting(CustomerController.Customer::document).containsExactly("123");
        for (var keyword : List.of("0910000002", "123")) {
            assertThat(customers.list(keyword, "ALL", "", "", 0, false, 0, 30).rows())
                .extracting(CustomerController.Customer::document).containsExactly("123");
        }
        for (var keyword : List.of("booked-account", "Địa chỉ thử", "Khách vãng lai đã check-in", "Nam")) {
            assertThat(customers.list(keyword, "ALL", "", "", 0, false, 0, 30).rows()).isEmpty();
        }
        assertThat(rows).noneMatch(row -> row.accounts().contains("staff"));
    }

    private Long book(String name, String phone, String username) {
        return jdbc.queryForObject("""
            insert into booking_orders(code,request_id,channel,guest_name,phone,guests,total,deposit_due,customer_username)
            values (?,?,'ONLINE',?,?,1,200000,0,?) returning id
            """, Long.class, UUID.randomUUID(), UUID.randomUUID(), name, phone, username);
    }
}
