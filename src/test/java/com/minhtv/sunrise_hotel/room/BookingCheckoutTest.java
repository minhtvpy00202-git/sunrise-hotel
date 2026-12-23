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
        var savedRoom = (java.util.Map<?, ?>) ((List<?>) booking.get("rooms")).getFirst();
        var breakdown = (tools.jackson.databind.JsonNode) savedRoom.get("price_breakdown");
        assertThat(breakdown.get(0).get("quantity").asLong()).isPositive();
        assertThat(breakdown.get(0).get("unitPrice").asLong()).isPositive();
        assertThat(bookings.recent("0910000000", 0, 30, null).content()).singleElement()
            .satisfies(order -> assertThat((java.util.List<?>) order.get("rooms")).hasSize(1));
        var depositWindow = LocalDateTime.now(ZoneId.of("Asia/Ho_Chi_Minh"));
        var ownerAuth = authenticate("owner", "ROLE_OWNER");
        var otherCashier = authenticate("another", "ROLE_RECEPTIONIST");
        var code = booking.get("code").toString().substring(0, 8).toUpperCase();
        var depositPage = depositReport.list("Khách", code, "test", depositWindow.minusHours(1), depositWindow.plusHours(1), "AMOUNT", false, 0, 30, ownerAuth).rows();
        assertThat(depositPage).hasSize(1);
        var received = depositPage.getFirst();
        assertThat(received.method()).isEqualTo("TRANSFER");
        assertThat(received.actor()).isEqualTo("tester");
        assertMoney(received.amount(), deposit);
        assertThat(bookings.depositBooking(received.id(), ownerAuth).get("code")).isEqualTo(received.code());
        assertThat(depositReport.list("", "", "", null, null, "TIME", true, 0, 30, otherCashier).rows()).isEmpty();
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
    void changesConfirmedBookingAndRefundsRemainingDepositAtCheckout() {
        jdbc.update("insert into booking_settings values (1,true,'FIXED',500000,0,null,null,null,null,null)");
        long type = jdbc.queryForObject("insert into room_types(code,name) values ('CHANGE','Phòng thử') returning id", Long.class);
        long floor = jdbc.queryForObject("insert into floors(code,name) values ('CHANGE','Tầng thử') returning id", Long.class);
        long first = publishedRoom("CHANGE-A", "101", type, floor);
        long second = publishedRoom("CHANGE-B", "102", type, floor);
        jdbc.update("insert into room_rates values (?,1000000,800000,300000,100000,0,0,0,0,0)", type);
        jdbc.update("insert into app_users values ('change-guest','unused',true)");
        var customer = authenticate("change-guest", "ROLE_CUSTOMER");
        var other = authenticate("other-guest", "ROLE_CUSTOMER");
        var cashier = authenticate("cashier", "ROLE_RECEPTIONIST");
        var start = Instant.now().plusSeconds(48 * 3600);
        var original = new BookingController.Interval(start, start.plusSeconds(3600));
        var selection = new BookingController.Selection(3, List.of(
            new BookingController.Choice(first, original), new BookingController.Choice(second, original)));
        var publicRequest = bookingRequest("/public/bookings");
        var quote = bookings.quote(selection, publicRequest);
        var booking = bookings.create(new BookingController.CreateBooking(UUID.randomUUID(), selection,
            "Khách thử", "0910000000", true, quote.total(), quote.deposit()), publicRequest, customer);
        long id = (Long) booking.get("id");
        var customerRequest = bookingRequest("/customer/bookings/" + id + "/change");
        var deskRequest = bookingRequest("/reception/bookings/" + id + "/change");
        var shortened = new BookingController.Interval(start.plusSeconds(1800), original.endsAt());
        var draft = new BookingController.ChangeQuote(0L, new BookingController.Selection(2,
            List.of(new BookingController.Choice(second, shortened))));

        assertThatThrownBy(() -> bookings.changeQuote(id, draft, customerRequest, customer))
            .hasMessageContaining("Chỉ phiếu đã xác nhận");
        bookings.confirmDeposit(id, new BookingController.Deposit(BigDecimal.valueOf(500000), "TRANSFER"), cashier);
        assertThat(bookings.customerBookings(0, 30, customer).content()).hasSize(1);
        assertThat(bookings.customerBookings(0, 30, other).content()).isEmpty();
        assertThatThrownBy(() -> bookings.changeQuote(id, draft, customerRequest, other))
            .hasMessageContaining("404");
        assertThat(bookings.changeAvailability(id, shortened.startsAt(), shortened.endsAt(), 1, 1, 0, customerRequest, customer)
            .content()).extracting(BookingController.RoomOption::id).containsExactly(first, second);

        jdbc.update("update booking_settings set change_cutoff_hours=72");
        assertThatThrownBy(() -> bookings.changeQuote(id, draft, deskRequest, cashier))
            .hasMessageContaining("qua hạn thay đổi");
        jdbc.update("update booking_settings set change_cutoff_hours=24");
        long conflicting = jdbc.queryForObject("""
            insert into room_reservations(room_id,starts_at,ends_at,status) values (?,?,?,'CONFIRMED') returning id
            """, Long.class, second, java.sql.Timestamp.from(shortened.startsAt()), java.sql.Timestamp.from(shortened.endsAt()));
        assertThatThrownBy(() -> bookings.changeQuote(id, draft, deskRequest, cashier))
            .hasMessageContaining("không còn trống");
        jdbc.update("delete from room_reservations where id=?", conflicting);

        var newQuote = bookings.changeQuote(id, draft, customerRequest, customer);
        var change = new BookingController.ChangeBooking(draft, newQuote.total(), List.of(newQuote.total()));
        var updated = bookings.change(id, change, customerRequest, customer);
        assertThat(updated.get("code")).isEqualTo(booking.get("code"));
        assertMoney(updated.get("total"), 300000);
        assertMoney(updated.get("deposit_paid"), 500000);
        assertThat(jdbc.queryForList("select room_id from room_reservations where booking_id=?", Long.class, id))
            .containsExactly(second);
        assertThat(jdbc.queryForObject("select actor from booking_changes where booking_id=?", String.class, id))
            .isEqualTo(customer.getName());
        assertThatThrownBy(() -> bookings.changeQuote(id, draft, deskRequest, cashier))
            .hasMessageContaining("Phiếu đã được cập nhật");

        var guest = new StayController.Guest("VN_CHILD", "Khách thử", LocalDate.of(2015, 1, 1), null, null, null, "Địa chỉ thử", null);
        var checkIn = new StayController.CheckIn(original.endsAt(), List.of(guest), 0L, booking.get("code").toString());
        var stay = stays.checkIn(second, checkIn, cashier);
        jdbc.update("update stays set checked_in=now()-interval '15 minutes' where id=?", stay.get("id"));
        assertThatThrownBy(() -> bookings.changeQuote(id, new BookingController.ChangeQuote(1L, selection), deskRequest, cashier))
            .hasMessageContaining("đã có phòng check-in");

        var bill = stays.details(second);
        assertThat(bill.get("refundExcessRequired")).isEqualTo(true);
        var paid = settleWithDeposit(second, 300000, 200000, "REFUND");
        assertMoney(paid.get("balanceDue"), 0);
        assertMoney(paid.get("depositRefund"), 200000);
    }

    @Test
    void earlyArrivalChecksConflictsAndKeepsActualArrivalWhenGuestDetailsAreAdded() {
        long type = jdbc.queryForObject("insert into room_types(code,name) values ('ARR','Phòng thử') returning id", Long.class);
        long floor = jdbc.queryForObject("insert into floors(code,name) values ('ARR','Tầng thử') returning id", Long.class);
        long room = publishedRoom("ARR-A", "101", type, floor);
        long tomorrowRoom = publishedRoom("ARR-B", "102", type, floor);
        long groupA = publishedRoom("ARR-C", "103", type, floor);
        long groupB = publishedRoom("ARR-D", "104", type, floor);
        long walkIn = publishedRoom("ARR-E", "105", type, floor);
        jdbc.update("insert into room_rates values (?,1000000,800000,300000,100000,0,0,0,0,0)", type);
        var now = Instant.now();
        var zone = ZoneId.of("Asia/Ho_Chi_Minh");
        var nextDay = now.atZone(zone).toLocalDate().plusDays(1).atStartOfDay(zone).toInstant();
        var bookedIn = now.plusSeconds(600).isBefore(nextDay) ? now.plusSeconds(600) : nextDay.minusNanos(1000000);
        var bookedOut = nextDay.plusSeconds(7200);
        long order = jdbc.queryForObject("""
            insert into booking_orders(code,request_id,channel,guest_name,phone,guests,total,deposit_due,confirmed_at)
            values (?,?,'RECEPTION','Khách thử','0910000000',2,600000,0,now()) returning id
            """, Long.class, UUID.randomUUID(), UUID.randomUUID());
        long reservation = addReservation(room, order, bookedIn, bookedOut);
        long tomorrow = addReservation(tomorrowRoom, order, nextDay, bookedOut);
        long conflict = addReservation(room, null, now.minusSeconds(60), bookedOut);
        var cashier = authenticate("cashier", "ROLE_RECEPTIONIST");
        assertThat(stays.bookingArrivals(order)).extracting(StayController.BookedArrival::status)
            .containsExactly("CONFLICT", "OUTSIDE_DATE");
        assertThatThrownBy(() -> stays.checkInBookingRoom(order, tomorrow, cashier)).hasMessageContaining("chưa thể check in");
        assertThatThrownBy(() -> stays.checkInBookingRoom(order, reservation, cashier)).hasMessageContaining("chưa thể check in");
        jdbc.update("delete from room_reservations where id=?", conflict);
        jdbc.update("update rooms set cleanliness='DIRTY' where id=?", room);
        assertThat(stays.bookingArrivals(order).getFirst().status()).isEqualTo("DIRTY");
        jdbc.update("update rooms set cleanliness='CLEAN' where id=?", room);
        assertThat(stays.bookingArrivals(order).getFirst().canCheckIn()).isTrue();
        var before = Instant.now();
        stays.checkInBookingRoom(order, reservation, cashier);
        var stay = jdbc.queryForMap("select id,checked_in,guests_pending,guests::text as guests from stays where reservation_id=?", reservation);
        assertThat(((java.sql.Timestamp) stay.get("checked_in")).toInstant()).isAfterOrEqualTo(before.minusMillis(1));
        assertThat(stay.get("guests_pending")).isEqualTo(true);
        assertThat(stay.get("guests")).isEqualTo("[]");
        assertThat(jdbc.queryForObject("select presence from rooms where id=?", String.class, room)).isEqualTo("OCCUPIED");
        assertThat(stays.pendingGuests(0)).hasSize(1);
        assertThat(bookings.recent("0910000000", 0, 30, false).content()).hasSize(1);
        assertThat(bookings.recent("0910000000", 0, 30, true).content()).isEmpty();
        jdbc.update("delete from room_reservations where id=?", tomorrow);
        assertThat(bookings.recent("0910000000", 0, 30, true).content()).hasSize(1);
        assertThat(bookings.recent("0910000000", 0, 30, false).content()).isEmpty();
        addReservation(tomorrowRoom, order, nextDay, bookedOut);
        assertThatThrownBy(() -> stays.checkInBookingRoom(order, reservation, cashier)).hasMessageContaining("chưa thể check in");
        var guest = new StayController.Guest("VN_CHILD", "Khách thử", LocalDate.of(2015, 1, 1), null, null, null, "Địa chỉ thử", null);
        stays.completeGuests((Long) stay.get("id"), new StayController.GuestDetails(List.of(guest)));
        assertThat(stays.pendingGuests(0)).isEmpty();
        assertThat(jdbc.queryForObject("select checked_in from stays where id=?", java.sql.Timestamp.class, stay.get("id")))
            .isEqualTo(stay.get("checked_in"));

        stays.checkInGroup(new StayController.GroupCheckIn(now, bookedOut, List.of(
            new StayController.RoomCheckIn(groupA, 0L, null, null),
            new StayController.RoomCheckIn(groupB, 0L, null, null)), true), cashier);
        assertThat(stays.pendingGuests(0)).extracting(row -> row.get("room_id")).containsExactlyInAnyOrder(groupA, groupB);
        assertThatThrownBy(() -> stays.checkIn(walkIn, new StayController.CheckIn(bookedOut,
            List.of(), 0L, null), cashier)).hasMessageContaining("Nhập thông tin khách");
        stays.checkIn(walkIn, new StayController.CheckIn(bookedOut, List.of(), 0L, null, true), cashier);
        assertThat(stays.pendingGuests(0)).hasSize(3);
    }

    @Test
    void bookingBoardCombinesCurrentRoomStateWithBookedAndActualIntervals() {
        long type = jdbc.queryForObject("insert into room_types(code,name) values ('BOARD','Phòng thử') returning id", Long.class);
        long floor = jdbc.queryForObject("insert into floors(code,name) values ('BOARD','Tầng thử') returning id", Long.class);
        long room = publishedRoom("BOARD-A", "301", type, floor);
        var zone = ZoneId.of("Asia/Ho_Chi_Minh");
        var today = LocalDate.now(zone);
        var midnight = today.atStartOfDay(zone).toInstant();
        var order = jdbc.queryForObject("""
            insert into booking_orders(code,request_id,channel,guest_name,phone,guests,total,deposit_due,deposit_paid,confirmed_at)
            values (?,?,'RECEPTION','Khách lịch','0910000000',1,500000,100000,100000,now()) returning id
            """, Long.class, UUID.randomUUID(), UUID.randomUUID());
        long used = addReservation(room, order, midnight.minusSeconds(3600), midnight.plusSeconds(7200));
        addReservation(room, order, midnight.plusSeconds(14 * 3600), midnight.plusSeconds(86400 + 7200));
        jdbc.update("update rooms set cleanliness='DIRTY' where id=?", room);
        jdbc.update("""
            insert into stays(room_id,reservation_id,checked_in,expected_out,checked_out,rental_mode,guests,rate_snapshot,actor)
            values (?,?, ?,?,?,'HOUR','[]','{}','cashier')
            """, room, used, java.sql.Timestamp.from(midnight.minusSeconds(1800)),
            java.sql.Timestamp.from(midnight.plusSeconds(7200)), java.sql.Timestamp.from(midnight.plusSeconds(3600)));
        var board = new BookingBoardController(jdbc).board(today, today.plusDays(1));
        assertThat(board.rooms()).anySatisfy(row -> {
            assertThat(row.get("id")).isEqualTo(room);
            assertThat(row.get("cleanliness")).isEqualTo("DIRTY");
        });
        assertThat(board.events()).filteredOn(row -> room == (Long) row.get("room_id"))
            .extracting(row -> row.get("status")).containsExactly("CHECKED_OUT", "BOOKED");
        assertThat(board.events()).filteredOn(row -> room == (Long) row.get("room_id"))
            .allSatisfy(row -> assertThat(row.get("deposit_received")).isEqualTo(true));
        assertThat(bookings.receptionReceipt(order).get("guest_name")).isEqualTo("Khách lịch");
    }

    private long addReservation(long room, Long booking, Instant start, Instant end) {
        return jdbc.queryForObject("""
            insert into room_reservations(room_id,booking_id,starts_at,ends_at,status)
            values (?,?,?,?,'CONFIRMED') returning id
            """, Long.class, room, booking, java.sql.Timestamp.from(start), java.sql.Timestamp.from(end));
    }

    private long publishedRoom(String code, String number, long type, long floor) {
        return jdbc.queryForObject("""
            insert into rooms(code,number,room_type_id,floor_id,booking_published,booking_capacity)
            values (?,?,?,?,true,2) returning id
            """, Long.class, code, number, type, floor);
    }

    private MockHttpServletRequest bookingRequest(String path) {
        var request = new MockHttpServletRequest();
        request.setServletPath("/api/v1" + path);
        return request;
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
