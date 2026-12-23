package com.minhtv.sunrise_hotel.room;

import java.math.BigDecimal;
import java.security.Principal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import com.minhtv.sunrise_hotel.report.RevenueController;
import com.minhtv.sunrise_hotel.report.DepositReportController;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@Transactional
class BookingCheckoutTest {
    @Autowired JdbcTemplate jdbc;
    @Autowired BookingController bookings;
    @Autowired StayController stays;
    @Autowired RevenueController revenueReport;
    @Autowired DepositReportController depositReport;

    @ParameterizedTest
    @CsvSource({
        "public, 100000, , 200000, 0, 0, 300000",
        "reception, 300000, , 0, 0, 0, 300000",
        "public, 500000, REFUND, 0, 200000, 0, 300000",
        "reception, 500000, KEEP, 0, 0, 200000, 500000"
    })
    void bookingQuoteDoesNotDetermineTheFinalBill(String channel, long deposit, String decision, long due, long refund, long kept, long revenue) {
        jdbc.update("insert into booking_settings values (1,true,'FIXED',?,0,null,'14:00','12:00','18:00','08:00')", deposit);
        long type = jdbc.queryForObject("insert into room_types(code,name) values ('TEST','Phòng thử') returning id", Long.class);
        long floor = jdbc.queryForObject("insert into floors(code,name) values ('TEST','Tầng thử') returning id", Long.class);
        long room = jdbc.queryForObject("""
            insert into rooms(code,number,room_type_id,floor_id,booking_published,booking_capacity)
            values ('TEST','101',?,?,true,2) returning id
            """, Long.class, type, floor);
        jdbc.update("insert into room_rates values (?,1000000,800000,300000,100000,0,0,0,0,0)", type);
        var start = Instant.now().plusSeconds(60);
        var end = start.plusSeconds(36 * 3600);
        var selection = new BookingController.Selection(1, List.of(
            new BookingController.Choice(room, new BookingController.Interval(start, end))));
        var request = new MockHttpServletRequest();
        request.setServletPath("/api/v1/" + channel + "/bookings");
        var available = bookings.availability(start, end, 1, 1, 0, request);
        assertThat(available.content()).extracting(BookingController.RoomOption::id).containsExactly(room);
        var quote = bookings.quote(selection, request);
        assertThat(quote.rooms().getFirst().price().mode()).isEqualTo("DAY");
        assertThat(quote.deposit()).isEqualByComparingTo(BigDecimal.valueOf(deposit));
        Principal bookingActor = () -> "tester";
        if (channel.equals("public")) {
            jdbc.update("insert into app_users values ('hotel-guest', 'unused', true)");
            jdbc.update("insert into app_user_roles values ('hotel-guest', 'CUSTOMER')");
            bookingActor = authenticate("hotel-guest", "ROLE_CUSTOMER");
        }
        var booking = bookings.create(new BookingController.CreateBooking(UUID.randomUUID(), selection,
            "Khách thử", "0910000000", true, quote.total(), quote.deposit()), request, bookingActor);
        assertThat(jdbc.queryForObject("select customer_username from booking_orders where id=?",
            String.class, booking.get("id"))).isEqualTo(channel.equals("public") ? "hotel-guest" : null);
        bookings.confirmDeposit((Long) booking.get("id"), new BookingController.Deposit(BigDecimal.valueOf(deposit), "TRANSFER"), () -> "tester");
        assertThat(bookings.recent("0910000000", 0).content()).singleElement()
            .satisfies(order -> assertThat((java.util.List<?>) order.get("rooms")).hasSize(1));
        var depositWindow = LocalDateTime.now(ZoneId.of("Asia/Ho_Chi_Minh"));
        var ownerAuth = authenticate("owner", "ROLE_OWNER");
        var otherCashier = authenticate("another", "ROLE_RECEPTIONIST");
        var code = booking.get("code").toString().substring(0, 8).toUpperCase();
        var depositPage = depositReport.list("Khách", code, "test", depositWindow.minusHours(1), depositWindow.plusHours(1), "AMOUNT", false, 0, ownerAuth).rows();
        assertThat(depositPage).hasSize(1);
        var received = depositPage.getFirst();
        assertThat(received.method()).isEqualTo("TRANSFER");
        assertThat(received.actor()).isEqualTo("tester");
        assertMoney(received.amount(), deposit);
        assertThat(bookings.depositBooking(received.id(), ownerAuth).get("code")).isEqualTo(received.code());
        assertThat(depositReport.list("", "", "", null, null, "TIME", true, 0, otherCashier).rows()).isEmpty();
        assertThatThrownBy(() -> bookings.depositBooking(received.id(), otherCashier))
            .isInstanceOf(org.springframework.web.server.ResponseStatusException.class);


        jdbc.update("update room_rates set first_hour=900000 where room_type_id=?", type);
        var guest = new StayController.Guest("VN_CHILD", "Khách thử", LocalDate.of(2015, 1, 1), null, null, null, "Địa chỉ thử", null);
        var checkIn = new StayController.CheckIn(end, List.of(guest), 0L, booking.get("code").toString().substring(0, 8).toUpperCase());
        var stay = stays.checkIn(room, checkIn, () -> "tester");
        jdbc.update("""
            update stays set checked_in=now()-interval '15 minutes', rate_snapshot=rate_snapshot ||
                '{"night_in":null,"night_out":null}'::jsonb where id=?
            """, stay.get("id"));

        var preview = stays.details(room);
        assertThat(preview.get("mode")).isEqualTo("HOUR");
        assertMoney(preview.get("total"), 300000);
        assertMoney(preview.get("balanceDue"), due);

        var checkout = new StayController.Checkout((Long) preview.get("version"), "CASH",
            (BigDecimal) preview.get("total"), (Long) stay.get("id"), (BigDecimal) preview.get("balanceDue"),
            (BigDecimal) preview.get("depositExcess"), null, decision);
        var receipt = stays.checkout(room, checkout, () -> "tester");
        assertMoney(receipt.get("depositRefund"), refund);
        assertMoney(receipt.get("depositRetained"), kept);
        assertMoney(receipt.get("revenue"), revenue);
        var now = LocalDateTime.now(ZoneId.of("Asia/Ho_Chi_Minh"));
        var owner = revenueReport.report(RevenueController.Period.CUSTOM, null, now.minusHours(1), now.plusHours(1),
            RevenueController.Breakdown.ROOM, authenticate("owner", "ROLE_OWNER"));
        var ownerTotal = owner.rows().stream().filter(row -> row.section().equals("TOTAL")).findFirst().orElseThrow();
        assertMoney(ownerTotal.revenue(), revenue);
        assertMoney(ownerTotal.depositsReceived(), deposit);
        assertMoney(ownerTotal.checkoutCollected(), due);
        assertMoney(ownerTotal.refunds(), refund);
        assertThat(ownerTotal.checkouts()).isEqualTo(1);
        assertThat(owner.rows()).anyMatch(row -> row.section().equals("BREAKDOWN") && row.label().equals("101"));
        var differentCashier = revenueReport.report(RevenueController.Period.CUSTOM, null, now.minusHours(1), now.plusHours(1),
            RevenueController.Breakdown.ROOM, authenticate("another", "ROLE_RECEPTIONIST"));
        assertThat(differentCashier.rows()).hasSize(1);
        assertMoney(differentCashier.rows().getFirst().revenue(), 0);
        var cashier = revenueReport.report(RevenueController.Period.CUSTOM, null, now.minusHours(1), now.plusHours(1),
            RevenueController.Breakdown.CASHIER, authenticate("tester", "ROLE_RECEPTIONIST"));
        assertMoney(cashier.rows().stream().filter(row -> row.section().equals("TOTAL")).findFirst().orElseThrow().revenue(), revenue);

    }

    @Test
    void cashierCanSkipTheFirstRoomAndAllocatePartOfTheDepositToTheSecondRoom() {
        long type = jdbc.queryForObject("insert into room_types(code,name) values ('TEST','Phòng thử') returning id", Long.class);
        long floor = jdbc.queryForObject("insert into floors(code,name) values ('TEST','Tầng thử') returning id", Long.class);
        long booking = jdbc.queryForObject("""
            insert into booking_orders(code,request_id,channel,guest_name,phone,guests,total,deposit_due,deposit_paid,confirmed_at)
            values (?,?,'RECEPTION','Khách thử','0910000000',3,900000,500000,500000,now()) returning id
            """, Long.class, UUID.randomUUID(), UUID.randomUUID());
        var roomIds = new java.util.ArrayList<Long>();
        for (var number : List.of("A", "B", "C")) {
            var room = jdbc.queryForObject("""
                insert into rooms(code,number,room_type_id,floor_id,presence)
                values (?, ?, ?, ?, 'OCCUPIED') returning id
                """, Long.class, number, number, type, floor);
            roomIds.add(room);
            var reservation = jdbc.queryForObject("""
                insert into room_reservations(room_id,booking_id,starts_at,ends_at,status)
                values (?,?,now()-interval '10 minutes', now()+interval '1 hour','CONFIRMED') returning id
                """, Long.class, room, booking);
            jdbc.update("""
                insert into stays(room_id,reservation_id,checked_in,expected_out,rental_mode,guests,rate_snapshot,actor)
                values (?,?,now()-interval '10 minutes',now()+interval '1 hour','HOUR','[]',
                    '{"first_hour":300000,"next_hour":0,"day_in":null,"night_in":null}', 'tester')
                """, room, reservation);
        }
        var first = settleWithDeposit(roomIds.get(0), 0, 0, null);
        assertMoney(first.get("depositApplied"), 0);
        assertMoney(first.get("balanceDue"), 300000);
        var second = settleWithDeposit(roomIds.get(1), 150000, 0, null);
        assertMoney(second.get("depositApplied"), 150000);
        assertMoney(second.get("balanceDue"), 150000);
        var last = settleWithDeposit(roomIds.get(2), 300000, 50000, "REFUND");
        assertMoney(last.get("depositApplied"), 300000);
        assertMoney(last.get("depositRefund"), 50000);
    }

    private java.util.Map<String,Object> settleWithDeposit(long room, long applied, long excess, String decision) {
        var bill = stays.details(room);
        var total = (BigDecimal) bill.get("total");
        var allocation = BigDecimal.valueOf(applied);
        var checkout = new StayController.Checkout((Long) bill.get("version"), "CASH", total, (Long) bill.get("id"),
            total.subtract(allocation), BigDecimal.valueOf(excess), allocation, decision);
        return stays.checkout(room, checkout, () -> "tester");
    }

    @Test
    void dailyReportUsesVietnamMidnightAndBreaksDownSettledRoomAndSalesRevenue() {
        long type = jdbc.queryForObject("insert into room_types(code,name) values ('TEST','Phòng thử') returning id", Long.class);
        long floor = jdbc.queryForObject("insert into floors(code,name) values ('TEST','Tầng thử') returning id", Long.class);
        long room = jdbc.queryForObject("""
            insert into rooms(code,number,room_type_id,floor_id) values ('TEST','101',?,?) returning id
            """, Long.class, type, floor);
        long stay = jdbc.queryForObject("""
            insert into stays(room_id,checked_in,expected_out,checked_out,rental_mode,guests,rate_snapshot,actor,total,
                payment_method,checkout_actor,receipt)
            values (?,'2026-12-22 21:00:00+07','2026-12-22 23:59:59+07','2026-12-22 23:59:59+07',
                'HOUR','[]','{}','tester',350000,'CASH','tester','{"roomFee":300000}')
            returning id
            """, Long.class, room);
        jdbc.update("""
            insert into stays(room_id,checked_in,expected_out,checked_out,rental_mode,guests,rate_snapshot,actor,total,
                payment_method,checkout_actor)
            values (?,'2026-12-22 23:59:59+07','2026-12-23 00:00:00+07','2026-12-23 00:00:00+07',
                'HOUR','[]','{}','tester',100000,'CASH','tester')
            """, room);
        long product = jdbc.queryForObject("""
            insert into sale_catalog(name,unit,kind,price,created_by) values ('Nước','chai','PRODUCT',10000,'tester') returning id
            """, Long.class);
        long service = jdbc.queryForObject("""
            insert into sale_catalog(name,unit,kind,price,created_by) values ('Giặt','kg','SERVICE',25000,'tester') returning id
            """, Long.class);
        jdbc.update("""
            insert into stay_charges(stay_id,name,unit,quantity,unit_price,actor,request_id,catalog_id)
            values (?,'Nước','chai',1,10000,'tester',?,?), (?,'Giặt','kg',1.6,25000,'tester',?,?)
            """, stay, UUID.randomUUID(), product, stay, UUID.randomUUID(), service);
        var report = revenueReport.report(RevenueController.Period.DAY, LocalDate.of(2026, 12, 22), null, null,
            RevenueController.Breakdown.PAYMENT, authenticate("owner", "ROLE_OWNER"));
        var total = report.rows().stream().filter(row -> row.section().equals("TOTAL")).findFirst().orElseThrow();
        assertThat(total.checkouts()).isEqualTo(1);
        assertMoney(total.room(), 300000);
        assertMoney(total.products(), 10000);
        assertMoney(total.services(), 40000);
        assertMoney(total.revenue(), 350000);
    }

    private UsernamePasswordAuthenticationToken authenticate(String user, String role) {
        return new UsernamePasswordAuthenticationToken(user, "", List.of(new SimpleGrantedAuthority(role)));
    }

    private void assertMoney(Object value, long expected) {
        assertThat((BigDecimal) value).isEqualByComparingTo(BigDecimal.valueOf(expected));
    }
}
