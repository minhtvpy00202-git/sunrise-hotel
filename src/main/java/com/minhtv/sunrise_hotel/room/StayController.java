package com.minhtv.sunrise_hotel.room;

import java.math.*;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.sql.Timestamp;
import java.util.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/reception")
public class StayController {
    private static final String ROOM_STAY = "/rooms/{roomId}/stay";
    private static final ZoneId HOTEL_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private final tools.jackson.databind.json.JsonMapper guestJsonMapper =
        tools.jackson.databind.json.JsonMapper.builder().findAndAddModules().build();
    private final JdbcTemplate jdbc;
    private final HotelRoomRepository rooms;
    public StayController(JdbcTemplate jdbc, HotelRoomRepository rooms) { this.jdbc = jdbc; this.rooms = rooms; }
    public record Guest(@NotBlank String kind, @NotBlank @Size(max=200) String name,
        @NotNull LocalDate birthDate, String gender, String document, String nationality, String address,
        @jakarta.validation.constraints.Pattern(regexp="(?:0[0-9]{0,10})?", message="Số điện thoại phải bắt đầu bằng 0 và tối đa 11 chữ số.") String phone) {}
    public record CheckIn(@NotNull Instant expectedOut,
        @Size(max=100) List<@NotNull @Valid Guest> guests, @NotNull Long version,
        @Pattern(regexp="(?i)[0-9a-f]{8}(?:-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?") String bookingCode,
        Boolean deferGuests) {
        public CheckIn(Instant expectedOut, List<Guest> guests, Long version, String bookingCode) {
            this(expectedOut, guests, version, bookingCode, false);
        }
    }
    public record GuestDetails(@NotEmpty @Size(max=100) List<@NotNull @Valid Guest> guests) {}
    public record BookedArrival(long reservationId, String number, Instant startsAt, Instant endsAt,
        boolean canCheckIn, String status) {}
    public record Charge(Long catalogId, @NotBlank @Size(max=200) String name, @NotBlank @Size(max=40) String unit,
        @NotNull @DecimalMin("0.001") @Digits(integer=9,fraction=3) BigDecimal quantity,
        @NotNull @DecimalMin("0") @Digits(integer=15,fraction=0) BigDecimal unitPrice,
        @NotNull UUID requestId, Long stayId) {}
    public record ChargeBatch(@NotNull Long stayId, @NotEmpty List<@NotNull @Valid Charge> charges) {}
    public record Checkout(@NotNull Long version, @NotNull @Pattern(regexp="CASH|TRANSFER") String method,
        @NotNull BigDecimal expectedTotal, Long stayId,
        BigDecimal expectedBalance, BigDecimal expectedDepositExcess,
        @DecimalMin("0") @Digits(integer=18, fraction=0) BigDecimal depositToApply,
        @Pattern(regexp="REFUND|KEEP") String depositDecision) {}

    public record RoomCheckIn(@NotNull Long roomId, @NotNull Long version, Instant expectedOut,
        @Size(max=100) List<@NotNull @Valid Guest> guests) {}
    public record GroupCheckIn(@NotNull Instant expectedIn, @NotNull Instant expectedOut,
        @NotNull @Size(min=2, max=100) List<@NotNull @Valid RoomCheckIn> rooms, Boolean deferGuests) {
        public GroupCheckIn(Instant expectedIn, Instant expectedOut, List<RoomCheckIn> rooms) {
            this(expectedIn, expectedOut, rooms, false);
        }
    }
    public record AvailableRoom(Long id, String number, Long version, String floor, String roomType, String cleanliness) {}
    public record GroupAvailability(boolean canCheckInNow, List<AvailableRoom> rooms) {}
    public record RoomCheckout(@NotNull Long roomId, @NotNull Long stayId,
        @NotNull Long version, @NotNull BigDecimal expectedTotal) {}
    public record GroupCheckout(@NotNull @Pattern(regexp="CASH|TRANSFER") String method,
        @NotEmpty List<@NotNull @Valid RoomCheckout> rooms) {}

    @GetMapping("/stay-groups/availability")
    @Transactional(readOnly=true)
    public GroupAvailability groupAvailability(@RequestParam Instant expectedIn, @RequestParam Instant expectedOut) {
        var now = Instant.now();
        if (expectedIn.isBefore(now.truncatedTo(ChronoUnit.MINUTES))
                || !expectedOut.isAfter(expectedIn) || !expectedOut.isAfter(now)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                "Giờ nhận dự kiến phải từ hiện tại và giờ trả phải sau giờ nhận.");
        }
        boolean checkInNow = !expectedIn.isAfter(now);
        boolean allowDirty = !expectedIn.isBefore(now.plus(Duration.ofMinutes(30)));
        var available = jdbc.query("""
            select r.id, r.number, r.version, f.name as floor, t.name as room_type, r.cleanliness
            from rooms r join floors f on f.id=r.floor_id join room_types t on t.id=r.room_type_id
            where r.active and t.active and r.operational_status='IN_SERVICE' and r.presence='VACANT'
                and (? or r.cleanliness='CLEAN')
                and exists (select 1 from room_rates rate where rate.room_type_id=t.id)
                and not exists (select 1 from stays s where s.room_id=r.id and s.checked_out is null)
                and not
            """ + BookingController.HAS_RESERVATION + " order by f.sort_order, r.number, r.id",
            (row, index) -> new AvailableRoom(row.getLong("id"), row.getString("number"), row.getLong("version"),
                row.getString("floor"), row.getString("room_type"), row.getString("cleanliness")),
            allowDirty, Timestamp.from(expectedOut), Timestamp.from(expectedIn));
        return new GroupAvailability(checkInNow, available);
    }

    @PostMapping("/stay-groups")
    @Transactional
    public void checkInGroup(@Valid @RequestBody GroupCheckIn input, java.security.Principal actor) {
        if (input.expectedIn().isAfter(Instant.now())) {
            throw error("Chưa đến giờ nhận phòng đã chọn.");
        }
        var groupId = UUID.randomUUID();
        requireDistinctRooms(input.rooms().stream().map(RoomCheckIn::roomId).toList());
        // Every operation that locks several rooms acquires locks in room ID order.
        for (var entry : input.rooms().stream().sorted(Comparator.comparing(RoomCheckIn::roomId)).toList()) {
            var room = lock(entry.roomId());
            try {
                var roomEnd = entry.expectedOut() == null ? input.expectedOut() : entry.expectedOut();
                if (roomEnd.isAfter(input.expectedOut())) throw error("Giờ trả phòng vượt khoảng đã tra.");
                openStay(room, new CheckIn(roomEnd, entry.guests(), entry.version(), null, input.deferGuests()),
                    actor, groupId, input.expectedIn(), input.expectedOut());
            } catch (ResponseStatusException e) {
                throw error("Phòng " + room.number + ": " + e.getReason());
            }
        }
    }

    @GetMapping("/stay-groups/{groupId}/bills")
    @Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
    public List<Map<String,Object>> groupBills(@PathVariable UUID groupId) {
        var at = Instant.now();
        var group = jdbc.queryForList("""
            select s.id,s.room_id,s.version,s.checked_in,s.expected_out,s.reservation_id,r.number
            from stays s join rooms r on r.id=s.room_id
            where s.group_id=? and s.checked_out is null order by r.number, r.id
            """, groupId);
        if (group.isEmpty()) return List.of();
        var ids = group.stream().map(stay -> (Long) stay.get("id")).toArray(Long[]::new);
        var charges = new HashMap<Long,List<Map<String,Object>>>();
        for (var line : billCharges(ids)) {
            var stayId = (Long) line.remove("stay_id");
            charges.computeIfAbsent(stayId, ignored -> new ArrayList<>()).add(line);
        }
        var rates = new HashMap<Long,Map<String,Object>>();
        for (var rate : billRates(ids)) rates.put((Long) rate.get("stay_id"), rate);
        return group.stream().map(stay -> {
            var id = (Long) stay.get("id");
            return details((Long) stay.get("room_id"), (String) stay.get("number"), stay, at,
                charges.getOrDefault(id, List.of()), rates.get(id));
        }).toList();
    }

    @PostMapping("/stay-groups/{groupId}/checkout")
    @Transactional
    public List<Map<String,Object>> checkoutGroup(@PathVariable UUID groupId,
            @Valid @RequestBody GroupCheckout input, java.security.Principal actor) {
        requireDistinctRooms(input.rooms().stream().map(RoomCheckout::roomId).toList());
        var entries = input.rooms().stream().sorted(Comparator.comparing(RoomCheckout::roomId)).toList();
        var lockedRooms = new HashMap<Long, HotelRoom>();
        for (var entry : entries) {
            lockedRooms.put(entry.roomId(), lock(entry.roomId()));
        }
        var paymentId = UUID.randomUUID();
        var now = Instant.now();
        var bills = new ArrayList<Map<String,Object>>();
        for (var entry : entries) {
            var room = lockedRooms.get(entry.roomId());
            var stay = active(entry.roomId());
            if (!groupId.equals(stay.get("group_id"))) {
                throw error("Lượt lưu trú phòng " + room.number + " đã thay đổi. Hãy tải lại bảng kê.");
            }
            bills.add(settle(room, stay, new Checkout(entry.version(), input.method(), entry.expectedTotal(), entry.stayId(), null, null, null, null),
                actor, now, paymentId));
        }
        return bills;
    }

    private void requireDistinctRooms(List<Long> roomIds) {
        if (new HashSet<>(roomIds).size() != roomIds.size()) throw error("Danh sách có phòng bị trùng.");
    }

    private HotelRoom lock(Long id) {
        if (jdbc.queryForList("select id from rooms where id=? for update", Long.class, id).isEmpty()) throw error("Không tìm thấy phòng");
        return rooms.findById(id).orElseThrow();
    }
    @ExceptionHandler(ResponseStatusException.class)
    public ProblemDetail stayProblem(ResponseStatusException exception) {
        return exception.getBody();
    }

    private ResponseStatusException error(String message) { return new ResponseStatusException(HttpStatus.CONFLICT, message); }
    private Map<String,Object> active(Long id) {
        var list = jdbc.queryForList("select id,version,checked_in,expected_out,group_id,reservation_id from stays where room_id=? and checked_out is null", id);
        if (list.isEmpty()) throw error("Phòng chưa có lượt check-in");
        return list.getFirst();
    }
    @PostMapping(ROOM_STAY)
    @Transactional
    public Map<String,Object> checkIn(@PathVariable Long roomId, @Valid @RequestBody CheckIn input, java.security.Principal actor) {
        openStay(lock(roomId), input, actor, null, null, input.expectedOut());
        return details(roomId);
    }

    @GetMapping("/bookings/{bookingId}/arrivals")
    @Transactional(readOnly=true)
    public List<BookedArrival> bookingArrivals(@PathVariable long bookingId) {
        if (!Boolean.TRUE.equals(jdbc.queryForObject("select exists(select 1 from booking_orders where id=?)",
                Boolean.class, bookingId))) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy phiếu đặt phòng.");
        return arrivalRows(bookingId, null).stream().map(row -> new BookedArrival(
            (Long) row.get("id"), (String) row.get("number"), ((Timestamp) row.get("starts_at")).toInstant(),
            ((Timestamp) row.get("ends_at")).toInstant(), "READY".equals(row.get("status")),
            (String) row.get("status"))).toList();
    }

    @PostMapping("/bookings/{bookingId}/arrivals/{reservationId}")
    @Transactional
    public void checkInBookingRoom(@PathVariable long bookingId, @PathVariable long reservationId,
            java.security.Principal actor) {
        var ids = jdbc.queryForList("select room_id from room_reservations where booking_id=? and id=?",
            Long.class, bookingId, reservationId);
        if (ids.isEmpty() || ids.getFirst() == null) throw error("Phòng đặt không còn trên phiếu.");
        var room = lock(ids.getFirst());
        var entries = arrivalRows(bookingId, reservationId);
        if (entries.isEmpty() || !"READY".equals(entries.getFirst().get("status"))) {
            throw error("Phòng hiện chưa thể check in. Hãy kiểm tra lại danh sách.");
        }
        var entry = entries.getFirst();
        openStay(room, new CheckIn(((Timestamp) entry.get("ends_at")).toInstant(), List.of(), room.version,
            entry.get("code").toString(), true), actor, null, null, ((Timestamp) entry.get("ends_at")).toInstant());
    }

    private List<Map<String,Object>> arrivalRows(long bookingId, Long reservationId) {
        var overlap = BookingController.HAS_RESERVATION
            .replace("reservation.room_id=r.id", "reservation.room_id=r.id and reservation.id<>rr.id")
            .replace("reservation.starts_at < ?", "reservation.starts_at < rr.ends_at")
            .replace("reservation.ends_at > ?", "reservation.ends_at > statement_timestamp()");
        return jdbc.queryForList("""
            select rr.id,r.number,rr.starts_at,rr.ends_at,b.code,
                case when used.id is not null then 'CHECKED_IN'
                    when rr.status<>'CONFIRMED' or b.confirmed_at is null then 'UNCONFIRMED'
                    when (rr.starts_at at time zone 'Asia/Ho_Chi_Minh')::date
                        <> (statement_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date
                        or rr.ends_at<=statement_timestamp() then 'OUTSIDE_DATE'
                    when not r.active or not t.active or r.operational_status<>'IN_SERVICE' then 'UNAVAILABLE'
                    when r.presence<>'VACANT' or exists(select 1 from stays active_stay
                        where active_stay.room_id=r.id and active_stay.checked_out is null) then 'OCCUPIED'
                    when r.cleanliness<>'CLEAN' then 'DIRTY'
                    when
            """ + overlap + """
                then 'CONFLICT' else 'READY' end as status
            from room_reservations rr join booking_orders b on b.id=rr.booking_id
                join rooms r on r.id=rr.room_id join room_types t on t.id=r.room_type_id
                left join stays used on used.reservation_id=rr.id
            where rr.booking_id=?
            """ + (reservationId == null ? " order by rr.id" : " and rr.id=?"),
            reservationId == null ? new Object[]{bookingId} : new Object[]{bookingId, reservationId});
    }

    @GetMapping("/pending-guest-details")
    @Transactional(readOnly=true)
    public List<Map<String,Object>> pendingGuests(@RequestParam(defaultValue="0") @Min(0) int offset) {
        return jdbc.queryForList("""
            select s.id as stay_id,s.room_id,s.checked_in,s.checked_out,r.number,b.code as booking_code,b.guest_name
            from stays s left join rooms r on r.id=s.room_id
                left join room_reservations rr on rr.id=s.reservation_id left join booking_orders b on b.id=rr.booking_id
            where s.guests_pending order by s.checked_in desc,s.id desc limit 51 offset ?
            """, offset);
    }

    @PostMapping("/pending-guest-details/{stayId}")
    @Transactional
    public void completeGuests(@PathVariable long stayId, @Valid @RequestBody GuestDetails input) {
        validateGuests(input.guests());
        jdbc.queryForList("""
            select r.id from rooms r join stays s on s.room_id=r.id
            where s.id=? and s.guests_pending for update of r
            """, Long.class, stayId);
        int changed = jdbc.update("""
            update stays set guests=cast(? as jsonb),guests_pending=false,version=version+1
            where id=? and guests_pending
            """, guestJson(input.guests()), stayId);
        if (changed == 0) throw error("Hồ sơ đã được bổ sung hoặc lượt lưu trú không còn tồn tại.");
    }

    private void openStay(HotelRoom room, CheckIn input, java.security.Principal actor, UUID groupId, Instant expectedIn, Instant availabilityEnd) {
        if (!room.version.equals(input.version()) || !room.presence.equals("VACANT") || !room.active
                || !room.roomType.active || !room.cleanliness.equals("CLEAN") || !room.operationalStatus.equals("IN_SERVICE")) throw error("Phòng phải sạch, đang phục vụ và chưa có khách. Hãy tải lại sơ đồ.");
        var now = Instant.now();
        var start = expectedIn == null ? now : expectedIn;
        if (!input.expectedOut().isAfter(now)) throw error("Giờ trả dự kiến phải sau hiện tại");
        var reservations = input.bookingCode() == null ? List.<Map<String,Object>>of() : jdbc.queryForList("""
            select rr.id, rr.rate_snapshot::text as snapshot
            from room_reservations rr join booking_orders b on b.id=rr.booking_id
            where (b.code::text=lower(?) or left(b.code::text, 8)=lower(?))
                and rr.room_id=? and rr.status='CONFIRMED' and rr.ends_at>? and rr.starts_at<?
                and not exists(select 1 from stays used where used.reservation_id=rr.id)
            """, input.bookingCode(), input.bookingCode(), room.id, Timestamp.from(now), Timestamp.from(input.expectedOut()));
        if (input.bookingCode() != null && reservations.isEmpty()) {
            throw error("Mã đặt phòng không có lượt đặt đã xác nhận còn hiệu lực cho phòng này.");
        }
        if (reservations.size() > 1) throw error("Mã đặt phòng bị trùng. Hãy nhập mã đầy đủ.");
        var reservation = reservations.isEmpty() ? Map.<String,Object>of() : reservations.getFirst();
        var reservationId = (Long) reservation.get("id");
        if (Boolean.TRUE.equals(jdbc.queryForObject("""
            select exists(select 1 from stays s where s.room_id=r.id and s.checked_out is null) or
            """ + BookingController.HAS_RESERVATION.replace("reservation.room_id=r.id",
                "reservation.room_id=r.id and reservation.id is distinct from ?") + " from rooms r where r.id=?", Boolean.class,
            reservationId, Timestamp.from(availabilityEnd), Timestamp.from(start), room.id))) {
            throw error("Phòng đang có khách hoặc trùng lịch đặt. Hãy tìm lại phòng.");
        }
        boolean pending = Boolean.TRUE.equals(input.deferGuests());
        var guests = pending ? List.<Guest>of() : input.guests();
        if (!pending) validateGuests(guests);
        var rateSnapshot = (String) reservation.get("snapshot");
        if (rateSnapshot == null) {
            var rates = jdbc.queryForList(BookingController.RATE_SNAPSHOT + "?", String.class, room.roomType.id);
            if (rates.isEmpty()) throw error("Loại phòng chưa có bảng giá");
            rateSnapshot = rates.getFirst();
        }
        jdbc.update("""
            insert into stays(room_id,checked_in,expected_out,rental_mode,guests,rate_snapshot,actor,group_id,
                expected_in,reservation_id,guests_pending)
            values (?,?,?,'HOUR',cast(? as jsonb),cast(? as jsonb),?,?,?,?,?)
            """, room.id, Timestamp.from(now), Timestamp.from(input.expectedOut()), guestJson(guests),
            rateSnapshot, actor.getName(), groupId, expectedIn == null ? null : Timestamp.from(expectedIn), reservationId, pending);
        room.presence = "OCCUPIED";
        rooms.saveAndFlush(room);
    }
    private void validateGuests(List<Guest> guests) {
        if (guests == null || guests.isEmpty()) throw error("Nhập thông tin khách hoặc chọn bổ sung sau.");
        for (var guest : guests) {
            if (!Set.of("VN_ADULT","VN_CHILD","FOREIGN_ADULT","FOREIGN_CHILD").contains(guest.kind())) throw error("Loại khách không hợp lệ");
            if (guest.birthDate().isAfter(LocalDate.now(HOTEL_ZONE))) throw error("Ngày sinh không hợp lệ");
            if (guest.kind().startsWith("FOREIGN") && (blank(guest.document()) || blank(guest.nationality()) || blank(guest.gender()))) throw error("Khách nước ngoài cần passport, quốc tịch, giới tính");
            if (guest.kind().equals("VN_ADULT") && (blank(guest.document()) || blank(guest.gender()) || blank(guest.address()))) throw error("Khách Việt Nam cần CCCD, giới tính, địa chỉ");
            if (guest.kind().equals("VN_CHILD") && blank(guest.address())) throw error("Trẻ em Việt Nam cần nơi ở");
        }
    }

    private String guestJson(List<Guest> guests) {
        return guestJsonMapper.writeValueAsString(guests);
    }

    private boolean blank(String value) { return value == null || value.isBlank(); }
    @GetMapping(ROOM_STAY)
    @Transactional(readOnly=true)
    public Map<String,Object> details(@PathVariable Long roomId) {
        return details(roomId, active(roomId), Instant.now());
    }

    private Map<String,Object> details(Long roomId, Map<String,Object> stay, Instant at) {
        var id = (Long) stay.get("id");
        var number = jdbc.queryForObject("select number from rooms where id=?", String.class, roomId);
        var charges = billCharges(id);
        charges.forEach(charge -> charge.remove("stay_id"));
        return details(roomId, number, stay, at, charges, billRates(id).getFirst());
    }

    private List<Map<String,Object>> billCharges(Long... ids) {
        return jdbc.queryForList("""
            select stay_id, min(id) as id, name, unit, sum(quantity) as quantity, unit_price,
                sum(round(quantity * unit_price, 0)) as amount
            from stay_charges where stay_id=any(?)
            group by stay_id, catalog_id, name, unit, unit_price order by min(id)
            """, new org.springframework.jdbc.support.SqlArrayValue("bigint", (Object[]) ids));
    }

    private Map<String,Object> details(Long roomId, String number, Map<String,Object> stay, Instant at,
            List<Map<String,Object>> charges, Map<String,Object> rate) {
        var result = new LinkedHashMap<String,Object>();
        result.put("roomId", roomId);
        result.put("roomNumber", number);
        result.put("id", stay.get("id")); result.put("version", stay.get("version"));
        result.put("checkedIn", stay.get("checked_in")); result.put("expectedOut", stay.get("expected_out"));
        result.put("charges", charges);
        var roomCharge = roomCharge(stay, at, rate);
        var services = charges.stream().map(row -> ((BigDecimal)row.get("amount"))).reduce(BigDecimal.ZERO, BigDecimal::add);
        result.put("mode", roomCharge.mode());
        result.put("roomFee", roomCharge.total());
        result.put("roomParts", roomCharge.parts());
        var total = roomCharge.total().add(services);
        result.put("total", total);
        if (stay.get("reservation_id") != null) {
            var deposit = depositForStay((Long) stay.get("reservation_id"));
            result.put("depositRemaining", deposit.remaining());
            result.put("lastDepositRoom", deposit.lastRoom());
            result.put("refundExcessRequired", deposit.refundExcessRequired());
            applyDeposit(result, total, deposit, null);
        }
        return result;
    }

    private void applyDeposit(Map<String,Object> bill, BigDecimal total, DepositBalance deposit, BigDecimal selected) {
        var maximum = deposit.remaining().min(total);
        if (selected != null && (selected.signum() < 0 || selected.stripTrailingZeros().scale() > 0
                || selected.compareTo(maximum) > 0 || (deposit.lastRoom() && selected.compareTo(maximum) != 0))) {
            throw error("Số tiền cọc có thể đối trừ đã thay đổi. Hãy xem lại bảng kê.");
        }
        var applied = deposit.lastRoom() ? maximum : Objects.requireNonNullElse(selected, BigDecimal.ZERO);
        bill.put("depositApplied", applied);
        bill.put("depositExcess", deposit.lastRoom() ? deposit.remaining().subtract(applied) : BigDecimal.ZERO);
        bill.put("balanceDue", total.subtract(applied));
    }

    record DepositBalance(BigDecimal remaining, boolean lastRoom, boolean refundExcessRequired) {}

    private DepositBalance depositForStay(long reservationId) {
        return jdbc.queryForObject("""
            select b.deposit_paid - coalesce(sum((s.receipt->>'depositApplied')::numeric), 0) as remaining,
                count(*) filter (where other.id <> current.id and other.status='CONFIRMED'
                    and s.checked_out is null) = 0 as last_room, b.revision>0 as refund_excess_required
            from room_reservations current join booking_orders b on b.id=current.booking_id
            join room_reservations other on other.booking_id=b.id
            left join stays s on s.reservation_id=other.id
            where current.id=? group by b.id
            """, (row, index) -> new DepositBalance(row.getBigDecimal("remaining").max(BigDecimal.ZERO),
                row.getBoolean("last_room"), row.getBoolean("refund_excess_required")), reservationId);
    }

    private List<Map<String,Object>> billRates(Long... ids) {
        return jdbc.queryForList("""
            select stays.id as stay_id, prices.first_hour, prices.next_hour, prices.day_price, prices.night_price,
                   prices.early_first, prices.early_next, prices.late_first, prices.late_next, coalesce(prices.day_in, config.day_in) as effective_day_in,
                   coalesce(prices.day_out, config.day_out) as effective_day_out,
                   coalesce(prices.night_in, config.night_in) as effective_night_in,
                   coalesce(prices.night_out, config.night_out) as effective_night_out
            from stays cross join lateral jsonb_to_record(rate_snapshot) as prices(
                first_hour numeric, next_hour numeric, day_price numeric, night_price numeric,
                early_first numeric, early_next numeric, late_first numeric, late_next numeric,
                day_in time, day_out time, night_in time, night_out time)
            left join booking_settings config on config.id=1 and not jsonb_exists(rate_snapshot, 'day_in')
            where stays.id=any(?)
            """, new org.springframework.jdbc.support.SqlArrayValue("bigint", (Object[]) ids));
    }

    private RentalPricing.Price roomCharge(Map<String,Object> stay, Instant at, Map<String,Object> rate) {
        var checkedIn = ((Timestamp)stay.get("checked_in")).toInstant();
        return RentalPricing.price(rate, checkedIn, at,
            time(rate, "effective_day_in"), time(rate, "effective_day_out"),
            time(rate, "effective_night_in"), time(rate, "effective_night_out"));
    }

    private LocalTime time(Map<String,Object> rate, String field) {
        var time = (java.sql.Time) rate.get(field);
        return time == null ? null : time.toLocalTime();
    }

    @PostMapping(ROOM_STAY + "/charges")
    @Transactional
    public void charge(@PathVariable Long roomId, @Valid @RequestBody Charge input, java.security.Principal actor) {
        lock(roomId);
        var stay = active(roomId);
        validateChargeStay(stay, input.stayId());
        insertCharge(roomId, stay, input, actor);
    }

    @PostMapping(ROOM_STAY + "/charges/batch")
    @Transactional
    public void chargeBatch(@PathVariable Long roomId, @Valid @RequestBody ChargeBatch input, java.security.Principal actor) {
        lock(roomId);
        var stay = active(roomId);
        validateChargeStay(stay, input.stayId());
        var catalogIds = new HashSet<Long>();
        var requestIds = new HashSet<UUID>();
        for (var charge : input.charges()) {
            if (charge.catalogId() == null || !catalogIds.add(charge.catalogId()) || !requestIds.add(charge.requestId())) {
                throw error("Danh sách khoản thu có mặt hàng bị trùng hoặc không hợp lệ.");
            }
        }
        for (var charge : input.charges().stream().sorted(Comparator.comparing(Charge::catalogId)).toList()) {
            insertCharge(roomId, stay, charge, actor);
        }
    }

    private void validateChargeStay(Map<String,Object> stay, Long stayId) {
        if (stayId != null && !stayId.equals(stay.get("id"))) {
            throw error("Lượt lưu trú đã thay đổi. Hãy tải lại bảng kê.");
        }
    }

    private void insertCharge(long roomId, Map<String,Object> stay, Charge input, java.security.Principal actor) {
        if (input.catalogId() == null) throw error("Chọn hàng hóa/dịch vụ từ danh mục kho");
        var existing = jdbc.queryForList("select stay_id, catalog_id, quantity from stay_charges where request_id=?", input.requestId());
        if (!existing.isEmpty()) {
            var charge = existing.getFirst();
            if (!stay.get("id").equals(charge.get("stay_id")) || !input.catalogId().equals(charge.get("catalog_id"))
                    || input.quantity().compareTo((BigDecimal)charge.get("quantity")) != 0) {
                throw error("Khoản thu đã được lưu với nội dung khác. Hãy tải lại bảng kê.");
            }
            return;
        }
        var items = jdbc.queryForList("select i.name,coalesce(u.name,i.unit) as unit,i.kind,i.price from sale_catalog i left join warehouse_references u on u.id=i.unit_id where i.id=? and i.for_sale and not i.archived and (i.kind='SERVICE' or i.sold_in_room) for update of i", input.catalogId());
        if (items.isEmpty()) throw error("Mặt hàng không còn được bán");
        var item = items.getFirst();
        if (item.get("kind").equals("PRODUCT")) {
            var available = jdbc.queryForObject("""
                select coalesce(sum(remaining),0) from warehouse_room_lots where room_id=? and item_id=? and remaining>0
                """, BigDecimal.class, roomId, input.catalogId());
            if (available.compareTo(input.quantity()) < 0) throw error("Phòng không đủ hàng để ghi nhận sử dụng.");
            jdbc.update("""
                with slices as (
                    select lot_id,least(remaining,? - coalesce(sum(remaining) over (
                        order by lot_id rows between unbounded preceding and 1 preceding),0)) as amount
                    from warehouse_room_lots where room_id=? and item_id=? and remaining>0
                )
                update warehouse_room_lots l set remaining=l.remaining-s.amount
                from slices s where l.room_id=? and l.lot_id=s.lot_id and s.amount>0
                """, input.quantity(), roomId, input.catalogId(), roomId);
            jdbc.update("delete from warehouse_room_lots where room_id=? and item_id=? and remaining=0", roomId, input.catalogId());
        }
        jdbc.update("""
            insert into stay_charges(stay_id,name,unit,quantity,unit_price,actor,request_id,catalog_id)
            values (?,?,?,?,?,?,?,?)
            """, stay.get("id"), item.get("name"), item.get("unit"), input.quantity(), item.get("price"), actor.getName(), input.requestId(), input.catalogId());
        jdbc.update("update stays set version=version+1 where id=?", stay.get("id"));
    }
    @PostMapping(ROOM_STAY + "/checkout")
    @Transactional
    public Map<String,Object> checkout(@PathVariable Long roomId, @Valid @RequestBody Checkout input, java.security.Principal actor) {
        var room = lock(roomId);
        return settle(room, active(roomId), input, actor, Instant.now(), null);
    }

    private Map<String,Object> settle(HotelRoom room, Map<String,Object> stay, Checkout input,
            java.security.Principal actor, Instant at, UUID paymentId) {
        if (input.stayId() != null && !input.stayId().equals(stay.get("id"))) {
            throw error("Lượt lưu trú phòng " + room.number + " đã thay đổi. Hãy tải lại bảng kê.");
        }
        var reservationId = (Long) stay.get("reservation_id");
        if (reservationId != null) {
            jdbc.queryForObject("""
                select b.id from booking_orders b join room_reservations rr on rr.booking_id=b.id
                where rr.id=? for update of b
                """, Long.class, reservationId);
        }
        var bill = details(room.id, stay, at);
        if (((Number)stay.get("version")).longValue() != input.version() || ((BigDecimal)bill.get("total")).compareTo(input.expectedTotal()) != 0) throw error("Bill phòng " + room.number + " đã thay đổi. Hãy xem lại trước khi thanh toán.");
        var total = (BigDecimal) bill.get("total");
        if (reservationId != null) {
            var deposit = new DepositBalance((BigDecimal) bill.get("depositRemaining"), (Boolean) bill.get("lastDepositRoom"),
                (Boolean) bill.get("refundExcessRequired"));
            applyDeposit(bill, total, deposit, input.depositToApply());
            var balance = (BigDecimal) bill.get("balanceDue");
            var excess = (BigDecimal) bill.get("depositExcess");
            if (input.expectedBalance() == null || balance.compareTo(input.expectedBalance()) != 0
                    || input.expectedDepositExcess() == null || excess.compareTo(input.expectedDepositExcess()) != 0) {
                throw error("Phần đối trừ cọc đã thay đổi. Hãy xem lại bảng kê.");
            }
            boolean refund = "REFUND".equals(input.depositDecision());
            if (excess.signum() > 0) {
                if (deposit.refundExcessRequired() && !refund) {
                    throw error("Xác nhận đã hoàn phần cọc dư của phiếu đã thay đổi trước khi checkout.");
                }
                if (input.depositDecision() == null) {
                    throw error("Chọn hoàn hoặc giữ phần cọc dư trước khi checkout.");
                }
            }
            var retained = refund ? BigDecimal.ZERO : excess;
            bill.put("depositRefund", refund ? excess : BigDecimal.ZERO);
            bill.put("depositRetained", retained);
            bill.put("revenue", total.add(retained));
        }
        jdbc.update("update stays set checked_out=?,total=?,rental_mode=?,payment_method=?,checkout_actor=?,version=version+1,group_payment_id=? where id=?",
            java.sql.Timestamp.from(at), total, bill.get("mode"), input.method(), actor.getName(), paymentId, stay.get("id"));
        bill.put("roomType", room.roomType.name);
        bill.put("paid", true);
        bill.put("paymentMethod", input.method());
        bill.put("checkoutActor", actor.getName());
        bill.put("checkedOut", at.toString());
        if (paymentId != null) bill.put("groupPaymentId", paymentId);
        jdbc.update("update stays set receipt=cast(? as jsonb) where id=?",
            tools.jackson.databind.json.JsonMapper.builder().findAndAddModules().build().writeValueAsString(bill), stay.get("id"));
        room.presence="VACANT"; room.cleanliness="DIRTY"; rooms.saveAndFlush(room);
        return bill;
    }
    @GetMapping("/stay-group-payments/{paymentId}")
    public List<tools.jackson.databind.JsonNode> groupReceipt(@PathVariable UUID paymentId) {
        var mapper = tools.jackson.databind.json.JsonMapper.builder().build();
        var receipts = jdbc.queryForList("""
            select receipt::text from stays where group_payment_id=? order by receipt->>'roomNumber', id
            """, String.class, paymentId);
        if (receipts.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Chưa có bill đã thanh toán");
        return receipts.stream().map(mapper::readTree).toList();
    }

    @GetMapping(ROOM_STAY + "/receipt")
    public org.springframework.http.ResponseEntity<String> receipt(@PathVariable Long roomId) {
        var receipts = jdbc.queryForList("select receipt::text from stays where room_id=? and receipt is not null order by checked_out desc,id desc limit 1", String.class, roomId);
        if (receipts.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Chưa có bill đã thanh toán");
        return org.springframework.http.ResponseEntity.ok().contentType(org.springframework.http.MediaType.APPLICATION_JSON).body(receipts.getFirst());
    }

}
