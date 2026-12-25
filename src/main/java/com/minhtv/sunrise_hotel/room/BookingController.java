package com.minhtv.sunrise_hotel.room;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.security.Principal;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1")
public class BookingController {
    static final String HAS_RESERVATION = """
        exists (
            select 1 from room_reservations reservation
            where reservation.room_id=r.id
                and reservation.starts_at < ? and reservation.ends_at > ?
                and not exists (select 1 from stays used where used.reservation_id=reservation.id)
                and (reservation.status='CONFIRMED'
                    or (reservation.status='HELD' and reservation.hold_expires_at > statement_timestamp()))
        )
        """;
    static final String RATE_SNAPSHOT = """
        select (to_jsonb(r) || jsonb_build_object('day_in', config.day_in, 'day_out', config.day_out,
            'night_in', config.night_in, 'night_out', config.night_out))::text
        from room_rates r left join booking_settings config on config.id=1 where r.room_type_id=
        """;
    private static final BigDecimal ZERO = BigDecimal.ZERO;
    private static final String ROOM_RATES = """
        select r.id, r.number, r.booking_capacity, t.name,
            (select image.id from room_images image where image.room_id=r.id and image.position=0) as cover_id,
            rate.first_hour, rate.next_hour, rate.day_price, rate.night_price,
            rate.early_first, rate.early_next, rate.late_first, rate.late_next
        from rooms r join room_types t on t.id=r.room_type_id join room_rates rate on rate.room_type_id=t.id
        where r.active and t.active and r.operational_status='IN_SERVICE'
        """;
    private final JdbcTemplate jdbc;
    private final tools.jackson.databind.json.JsonMapper json =
        tools.jackson.databind.json.JsonMapper.builder().findAndAddModules().build();

    public BookingController(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public record Settings(boolean depositRequired,
        @NotNull @Pattern(regexp="FIRST_UNIT|PERCENT|FIXED") String depositMethod,
        @NotNull @DecimalMin("0") @Digits(integer=13, fraction=2) BigDecimal depositValue,
        @NotNull @DecimalMin("0") @Digits(integer=15, fraction=0) BigDecimal depositMin,
        @DecimalMin("0") @Digits(integer=15, fraction=0) BigDecimal depositMax,
        LocalTime dayIn, LocalTime dayOut, LocalTime nightIn, LocalTime nightOut,
        @NotNull @Min(0) @Max(8784) Integer changeCutoffHours) {}
    public record Publication(boolean published, @Min(1) @Max(100) Integer capacity) {}
    public record RoomPublication(@NotNull Long roomId, @NotNull @Valid Publication publication) {}
    public record PublicationBatch(@NotEmpty List<@NotNull @Valid RoomPublication> rooms) {}
    public record Interval(@NotNull Instant startsAt, @NotNull Instant endsAt) {}
    public record Choice(@NotNull Long roomId, @NotNull @Valid Interval interval) {}
    public record Selection(@NotNull @Min(1) @Max(1000) Integer guests,
        @NotEmpty @Size(max=100) List<@NotNull @Valid Choice> rooms) {}
    public record CreateBooking(@NotNull UUID requestId, @NotNull @Valid Selection selection,
        @NotBlank @Size(max=200) String guestName, @NotBlank @jakarta.validation.constraints.Pattern(regexp="0[0-9]{0,10}", message="Số điện thoại phải bắt đầu bằng 0 và tối đa 11 chữ số.") String phone,
        boolean requestDeposit, @NotNull BigDecimal expectedTotal, @NotNull BigDecimal expectedDeposit) {}
    public record ChangeQuote(@NotNull @Min(0) Long revision, @NotNull @Valid Selection selection) {}
    public record ChangeBooking(@NotNull @Valid ChangeQuote draft, @NotNull BigDecimal expectedTotal,
        @NotNull @Size(min=1, max=100) List<@NotNull BigDecimal> expectedRoomTotals) {}
    public record Deposit(@NotNull @DecimalMin("1") @Digits(integer=18, fraction=0) BigDecimal amount,
        @NotNull @Pattern(regexp="CASH|TRANSFER") String paymentMethod) {}
    public record RoomOption(Long id, String number, String type, String description, Integer capacity, Long coverId, RentalPricing.Price price) {}
    public record Quote(List<RoomOption> rooms, BigDecimal total, BigDecimal deposit, boolean depositRequired,
        String depositMethod, int capacity) {}
    public record SettingsStatus(boolean configured, List<String> modes) {}

    @ExceptionHandler(ResponseStatusException.class)
    public ProblemDetail problem(ResponseStatusException exception) { return exception.getBody(); }

    private ResponseStatusException bad(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    private ResponseStatusException conflict(String message) {
        return new ResponseStatusException(HttpStatus.CONFLICT, message);
    }

    @GetMapping("/owner/booking-settings")
    public Settings getSettings() { return settings(); }

    @PutMapping("/owner/booking-settings")
    public Settings updateSettings(@Valid @RequestBody Settings input) {
        if ((input.depositMethod().equals("PERCENT") && input.depositValue().compareTo(BigDecimal.valueOf(100)) > 0)
                || (input.depositMethod().equals("FIXED") && input.depositValue().stripTrailingZeros().scale() > 0)
                || (input.depositMax() != null && input.depositMax().compareTo(input.depositMin()) < 0)) {
            throw bad("Cấu hình tiền cọc không hợp lệ.");
        }
        if ((input.dayIn() == null) != (input.dayOut() == null)
                || (input.nightIn() == null) != (input.nightOut() == null)
                || (input.nightIn() != null && input.nightIn().equals(input.nightOut()))) {
            throw bad("Nhập đủ giờ bắt đầu và kết thúc của từng gói.");
        }
        jdbc.update("""
            insert into booking_settings (id,deposit_required,deposit_method,deposit_value,deposit_min,deposit_max,
                day_in,day_out,night_in,night_out,change_cutoff_hours) values (1,?,?,?,?,?,?,?,?,?,?)
            on conflict (id) do update set deposit_required=excluded.deposit_required, deposit_method=excluded.deposit_method,
                 deposit_value=excluded.deposit_value, deposit_min=excluded.deposit_min, deposit_max=excluded.deposit_max,
                 day_in=excluded.day_in, day_out=excluded.day_out, night_in=excluded.night_in, night_out=excluded.night_out,
                 change_cutoff_hours=excluded.change_cutoff_hours
            """, input.depositRequired(), input.depositMethod(), input.depositValue(), input.depositMin(), input.depositMax(),
            input.dayIn(), input.dayOut(), input.nightIn(), input.nightOut(), input.changeCutoffHours());
        return input;
    }

    private Settings settings() {
        return jdbc.query("select deposit_required, deposit_method, deposit_value, deposit_min, deposit_max, day_in, day_out, night_in, night_out, change_cutoff_hours from booking_settings where id=1", (r, i) -> new Settings(
            r.getBoolean("deposit_required"), r.getString("deposit_method"), r.getBigDecimal("deposit_value"),
            r.getBigDecimal("deposit_min"), r.getBigDecimal("deposit_max"), r.getObject("day_in", LocalTime.class),
            r.getObject("day_out", LocalTime.class), r.getObject("night_in", LocalTime.class),
            r.getObject("night_out", LocalTime.class), r.getInt("change_cutoff_hours"))).stream().findFirst().orElse(null);
    }

    @GetMapping("/public/bookings/settings")
    public SettingsStatus settingsStatus() {
        var config = settings();
        var modes = new ArrayList<>(List.of("HOUR"));
        if (config != null && config.dayIn() != null) modes.add("DAY");
        if (config != null && config.nightIn() != null && config.dayIn() != null) modes.add("NIGHT");
        return new SettingsStatus(config != null, modes);
    }

    @GetMapping("/reception/booking-publication")
    public List<Map<String,Object>> publications() {
        return jdbc.queryForList("""
            select r.id,r.number,r.booking_published as published,r.booking_capacity as capacity,t.name as type,
                (r.active and t.active and r.operational_status='IN_SERVICE'
                 and exists(select 1 from room_rates rate where rate.room_type_id=t.id)) as eligible
            from rooms r join room_types t on t.id=r.room_type_id order by r.number,r.id
            """);
    }

    @PutMapping("/reception/booking-publication/{roomId}")
    public void publish(@PathVariable Long roomId, @Valid @RequestBody Publication input) {
        if (input.published() && input.capacity() == null) throw bad("Nhập sức chứa trước khi đăng phòng.");
        int updated = jdbc.update("""
            update rooms r set booking_published=?,booking_capacity=? where r.id=? and
            (not ? or (r.active and r.operational_status='IN_SERVICE' and exists
               (select 1 from room_types t join room_rates rate on rate.room_type_id=t.id where t.id=r.room_type_id and t.active)))
            """, input.published(), input.capacity(), roomId, input.published());
        if (updated == 0) throw conflict("Phòng không còn đủ điều kiện đăng.");
    }

    @PutMapping("/reception/booking-publication")
    @Transactional
    public void publishAll(@Valid @RequestBody PublicationBatch input) {
        if (input.rooms().stream().map(RoomPublication::roomId).distinct().count() != input.rooms().size()) {
            throw bad("Danh sách lưu có phòng bị trùng.");
        }
        for (var room : input.rooms().stream().sorted(Comparator.comparing(RoomPublication::roomId)).toList()) {
            publish(room.roomId(), room.publication());
        }
    }

    @GetMapping({"/reception/bookings/availability", "/public/bookings/availability"})
    public RoomCatalogController.CatalogPage<RoomOption> availability(@RequestParam Instant startsAt,
            @RequestParam Instant endsAt, @RequestParam(defaultValue="1") int guests,
            @RequestParam(defaultValue="1") int count, @RequestParam(defaultValue="0") int page,
            jakarta.servlet.http.HttpServletRequest request) {
        return availability(startsAt, endsAt, guests, count, page, isOnline(request), null, requireSettings());
    }

    private RoomCatalogController.CatalogPage<RoomOption> availability(Instant startsAt, Instant endsAt,
            int guests, int count, int page, boolean online, Long bookingId, Settings config) {
        var interval = new Interval(startsAt, endsAt);
        validateInterval(interval, Instant.now());
        if (guests < 1 || guests > 1000 || count < 1 || count > 100 || page < 0) {
            throw bad("Số khách, số phòng hoặc trang không hợp lệ.");
        }
        var available = ROOM_RATES + availabilitySql(online, bookingId != null);
        var args = new ArrayList<Object>(List.of(Timestamp.from(endsAt), Timestamp.from(startsAt), Timestamp.from(startsAt)));
        if (bookingId != null) args.add(2, bookingId);
        if (online) {
            available = "with available as (" + available + """
                ), largest as (
                    select booking_capacity, row_number() over(order by booking_capacity desc,id) as rank
                    from available order by booking_capacity desc,id limit ?
                ), capacity as (
                    select coalesce(sum(booking_capacity) filter(where rank<?),0) as preceding,
                        max(booking_capacity) filter(where rank=?) as tail from largest
                )
                select a.* from available a cross join capacity c
                where c.preceding + least(c.tail,a.booking_capacity)>=? and c.tail is not null
                """;
            args.add(count);
            args.add(count);
            args.add(count);
            args.add(guests);
        }
        args.add((long) page * 30);
        var rows = jdbc.queryForList(available + " order by number,id limit 31 offset ?", args.toArray());
        return new RoomCatalogController.CatalogPage<>(
            rows.stream().limit(30).map(row -> option(row, interval, config)).toList(), rows.size() > 30);
    }

    @PostMapping({"/reception/bookings/quote", "/public/bookings/quote"})
    @Transactional(readOnly=true)
    public Quote quote(@Valid @RequestBody Selection input, jakarta.servlet.http.HttpServletRequest request) {
        return quote(input, requireSettings(), isOnline(request), Instant.now(), null);
    }

    @PostMapping({"/reception/bookings", "/public/bookings"})
    @Transactional
    public Map<String,Object> create(@Valid @RequestBody CreateBooking input,
            jakarta.servlet.http.HttpServletRequest request, Principal actor) {
        boolean online = isOnline(request);
        validateDistinctRooms(input.selection());
        for (var id : input.selection().rooms().stream().map(Choice::roomId).sorted().toList()) {
            lockRoom(id);
        }
        var requestId = input.requestId();
        jdbc.query("select pg_advisory_xact_lock(hashtextextended(cast(? as text), 0))", rs -> {}, requestId);
        var previous = jdbc.queryForList("select id, channel, guest_name, phone from booking_orders where request_id=?", requestId);
        var channel = online ? "ONLINE" : "RECEPTION";
        if (!previous.isEmpty()) {
            var existing = previous.getFirst();
            if (!channel.equals(existing.get("channel")) || !input.guestName().trim().equals(existing.get("guest_name"))
                    || !input.phone().trim().equals(existing.get("phone"))) {
                throw conflict("Yêu cầu đặt phòng đã được xử lý với thông tin khác.");
            }
            return receipt((Long)existing.get("id"));
        }
        var now = Instant.now();
        var bill = quote(input.selection(), requireSettings(), online, now, null);
        if (bill.total().compareTo(input.expectedTotal()) != 0 || bill.deposit().compareTo(input.expectedDeposit()) != 0) {
            throw conflict("Giá hoặc chính sách cọc đã thay đổi. Hãy kiểm tra lại bảng giá.");
        }
        boolean hold = bill.deposit().signum() > 0 && (bill.depositRequired() || input.requestDeposit());
        var holdUntil = hold ? now.plus(Duration.ofMinutes(5)) : null;
        if (holdUntil != null) {
            var arrival = input.selection().rooms().stream().map(choice -> choice.interval().startsAt()).min(Instant::compareTo).orElseThrow();
            if (arrival.isAfter(now) && arrival.isBefore(holdUntil)) holdUntil = arrival;
        }
        String customer = online && actor instanceof org.springframework.security.core.Authentication authentication
                && authentication.getAuthorities().stream().anyMatch(role -> role.getAuthority().equals("ROLE_CUSTOMER"))
            ? actor.getName() : null;
        var bookingId = jdbc.queryForObject("""
            insert into booking_orders(code,request_id,channel,guest_name,phone,guests,total,deposit_due,created_by,confirmed_at,customer_username)
            values (?,?,?,?,?,?,?,?,?,?,?) returning id
            """, Long.class, UUID.randomUUID(), requestId, channel, input.guestName().trim(), input.phone().trim(),
            input.selection().guests(), bill.total(), hold ? bill.deposit() : ZERO,
            online || actor == null ? null : actor.getName(), hold ? null : Timestamp.from(now), customer);
        insertReservations(bookingId, input.selection(), bill, holdUntil);
        return receipt(bookingId);
    }

    private void insertReservations(Long bookingId, Selection selection, Quote bill, Instant holdUntil) {
        for (int i = 0; i < bill.rooms().size(); i++) {
            var room = bill.rooms().get(i);
            var interval = selection.rooms().get(i).interval();
            jdbc.update("""
                insert into room_reservations(room_id,starts_at,ends_at,status,hold_expires_at,booking_id,price_snapshot,rate_snapshot)
                values (?,?,?,?,?,?,cast(? as jsonb),cast((""" + RATE_SNAPSHOT + "(select room_type_id from rooms where id=?)) as jsonb))", room.id(), Timestamp.from(interval.startsAt()), Timestamp.from(interval.endsAt()), holdUntil != null ? "HELD" : "CONFIRMED",
                holdUntil != null ? Timestamp.from(holdUntil) : null, bookingId, json.writeValueAsString(room.price()), room.id());
        }
    }

    @GetMapping("/customer/bookings")
    @Transactional(readOnly=true)
    public RoomCatalogController.CatalogPage<Map<String,Object>> customerBookings(
            @RequestParam(defaultValue="0") int page,
            @RequestParam(defaultValue="30") @Min(1) @Max(200) int size, Principal actor) {
        return orderPage(bookingRows("where b.customer_username=? order by b.id desc limit ? offset ?",
            actor.getName(), size + 1, Math.max(0L, (long) page * size)), size);
    }

    @GetMapping("/reception/bookings")
    @Transactional(readOnly=true, isolation=org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public RoomCatalogController.CatalogPage<Map<String,Object>> recent(@RequestParam(defaultValue="") String query,
            @RequestParam(defaultValue="0") int page,
            @RequestParam(defaultValue="30") @Min(1) @Max(200) int size,
            @RequestParam(required=false) Boolean receivedAll) {
        var sql = """
            where (strpos(lower(concat_ws(' ',b.code,b.guest_name,b.phone)),lower(?))>0
                or exists(select 1 from room_reservations rr join rooms r on r.id=rr.room_id
                    where rr.booking_id=b.id and strpos(lower(r.number),lower(?))>0))
            """;
        var args = new ArrayList<Object>(List.of(query, query));
        if (receivedAll != null) {
            sql += """
                and (exists(select 1 from room_reservations rr where rr.booking_id=b.id)
                    and not exists (
                        select 1 from room_reservations rr where rr.booking_id=b.id
                            and not exists(select 1 from stays s where s.reservation_id=rr.id)
                    )) = ?
                """;
            args.add(receivedAll);
        }
        args.add(size + 1);
        args.add(Math.max(0L, (long) page * size));
        return orderPage(bookingRows(sql + " order by b.id desc limit ? offset ?", args.toArray()), size);
    }

    private RoomCatalogController.CatalogPage<Map<String,Object>> orderPage(List<Map<String,Object>> orders, int size) {
        boolean hasNext = orders.size() > size;
        if (hasNext) orders = orders.subList(0, size);
        attachBookingRooms(orders);
        return new RoomCatalogController.CatalogPage<>(orders, hasNext);
    }

    @GetMapping({"/reception/bookings/{id}/change/availability", "/customer/bookings/{id}/change/availability"})
    @Transactional(readOnly=true)
    public RoomCatalogController.CatalogPage<RoomOption> changeAvailability(@PathVariable Long id,
            @RequestParam Instant startsAt, @RequestParam Instant endsAt, @RequestParam(defaultValue="1") int guests,
            @RequestParam(defaultValue="1") int count, @RequestParam(defaultValue="0") int page,
            jakarta.servlet.http.HttpServletRequest request, Principal actor) {
        boolean customer = isCustomerPath(request);
        var config = requireSettings();
        requireChangeable(id, customer, actor, config, null, Instant.now());
        return availability(startsAt, endsAt, guests, count, page, customer, id, config);
    }

    @PostMapping({"/reception/bookings/{id}/change/quote", "/customer/bookings/{id}/change/quote"})
    @Transactional(readOnly=true)
    public Quote changeQuote(@PathVariable Long id, @Valid @RequestBody ChangeQuote input,
            jakarta.servlet.http.HttpServletRequest request, Principal actor) {
        boolean customer = isCustomerPath(request);
        var now = Instant.now();
        var config = requireSettings();
        requireChangeable(id, customer, actor, config, input.revision(), now);
        return quoteChange(id, input.selection(), config, customer, now);
    }

    @PutMapping({"/reception/bookings/{id}/change", "/customer/bookings/{id}/change"})
    @Transactional
    public Map<String,Object> change(@PathVariable Long id, @Valid @RequestBody ChangeBooking input,
            jakarta.servlet.http.HttpServletRequest request, Principal actor) {
        boolean customer = isCustomerPath(request);
        var draft = input.draft();
        requireChangeable(id, customer, actor, requireSettings(), draft.revision(), Instant.now());
        validateDistinctRooms(draft.selection());
        var roomIds = new TreeSet<>(jdbc.queryForList(
            "select room_id from room_reservations where booking_id=?", Long.class, id));
        draft.selection().rooms().forEach(choice -> roomIds.add(choice.roomId()));
        roomIds.forEach(this::lockRoom);
        jdbc.queryForObject("select id from booking_orders where id=? for update", Long.class, id);
        // Keep the confirmed quote and the rate snapshot on each replacement reservation consistent.
        jdbc.queryForList("select id from booking_settings where id=1 for share", Integer.class);
        jdbc.queryForList("""
            select rate.room_type_id from room_rates rate
            where rate.room_type_id in (select room_type_id from rooms where id=any(?))
            order by rate.room_type_id for share
            """, Long.class, new org.springframework.jdbc.support.SqlArrayValue("bigint", roomIds.toArray()));
        var now = Instant.now();
        var config = requireSettings();
        var previous = requireChangeable(id, customer, actor, config, draft.revision(), now);
        var bill = quoteChange(id, draft.selection(), config, customer, now);
        if (bill.total().compareTo(input.expectedTotal()) != 0 || bill.rooms().size() != input.expectedRoomTotals().size()) {
            throw conflict("Báo giá đã thay đổi. Hãy tính lại giá trước khi lưu.");
        }
        for (int i = 0; i < bill.rooms().size(); i++) {
            if (bill.rooms().get(i).price().total().compareTo(input.expectedRoomTotals().get(i)) != 0) {
                throw conflict("Báo giá đã thay đổi. Hãy tính lại giá trước khi lưu.");
            }
        }
        jdbc.update("delete from room_reservations where booking_id=?", id);
        insertReservations(id, draft.selection(), bill, null);
        jdbc.update("update booking_orders set guests=?,total=?,revision=revision+1 where id=?",
            draft.selection().guests(), bill.total(), id);
        var updated = receipt(id);
        jdbc.update("""
            insert into booking_changes (booking_id,revision,actor,previous_booking,updated_booking)
            values (?,?,?,cast(? as jsonb),cast(? as jsonb))
            """, id, updated.get("revision"), actor.getName(), json.writeValueAsString(previous),
            json.writeValueAsString(updated));
        return updated;
    }

    private Quote quoteChange(Long id, Selection selection, Settings config, boolean customer, Instant now) {
        if (selection.rooms().stream().anyMatch(choice -> !choice.interval().startsAt().isAfter(now))) {
            throw bad("Giờ nhận phòng mới phải sau thời điểm hiện tại.");
        }
        return quote(selection, config, customer, now, id);
    }

    private Map<String,Object> requireChangeable(Long id, boolean customer, Principal actor, Settings config,
            Long revision, Instant now) {
        var rows = bookingRows("where b.id=? and (not ? or b.customer_username=?)", id, customer, actor.getName());
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy phiếu đặt phòng.");
        var booking = rows.getFirst();
        if (revision != null && !revision.equals(booking.get("revision"))) {
            throw conflict("Phiếu đã được cập nhật. Hãy mở lại phiếu để thay đổi.");
        }
        var arrival = (Timestamp) booking.get("change_arrival");
        if (!"CONFIRMED".equals(booking.get("status")) || arrival == null) {
            throw conflict("Chỉ phiếu đã xác nhận mới được thay đổi.");
        }
        if (Boolean.TRUE.equals(booking.get("has_stay"))) {
            throw conflict("Phiếu đã có phòng check-in.");
        }
        if (!now.isBefore(arrival.toInstant())
                || now.isAfter(arrival.toInstant().minus(Duration.ofHours(config.changeCutoffHours())))) {
            throw conflict("Phiếu đã qua hạn thay đổi. Hạn đổi là " + config.changeCutoffHours()
                + " giờ trước giờ nhận phòng sớm nhất.");
        }
        attachBookingRooms(rows);
        return booking;
    }

    private boolean isCustomerPath(jakarta.servlet.http.HttpServletRequest request) {
        return request.getServletPath().startsWith("/api/v1/customer/");
    }

    @PostMapping("/reception/bookings/{id}/deposit")
    @Transactional
    public Map<String,Object> confirmDeposit(@PathVariable Long id, @Valid @RequestBody Deposit input, Principal actor) {
        for (var room : jdbc.queryForList("select room_id from room_reservations where booking_id=? order by room_id", Long.class, id)) {
            lockRoom(room);
        }
        var booking = receipt(id);
        if (!booking.get("status").equals("HELD")) throw conflict("Phiếu giữ phòng đã hết hạn hoặc đã xác nhận.");
        if (input.amount().compareTo((BigDecimal)booking.get("deposit_due")) < 0) {
            throw bad("Số tiền thực nhận phải đạt mức cọc yêu cầu.");
        }
        int confirmed = jdbc.update("""
            update room_reservations set status='CONFIRMED',hold_expires_at=null
            where booking_id=? and status='HELD' and hold_expires_at > statement_timestamp()
            """, id);
        if (confirmed == 0) throw conflict("Phiếu giữ phòng đã hết hạn.");
        jdbc.update("update booking_orders set deposit_paid=?,deposit_payment_method=?,deposit_actor=?,deposit_at=now(),confirmed_at=now() where id=?",
            input.amount(), input.paymentMethod(), actor.getName(), id);
        return receipt(id);
    }

    @GetMapping("/revenue/deposits/{id}")
    @Transactional(readOnly=true)
    public Map<String,Object> depositBooking(@PathVariable Long id,
            org.springframework.security.core.Authentication actor) {
        boolean owner = actor.getAuthorities().stream().anyMatch(role -> role.getAuthority().equals("ROLE_OWNER"));
        boolean visible = Boolean.TRUE.equals(jdbc.queryForObject("""
            select exists(select 1 from booking_orders where id=? and deposit_paid>0
                and deposit_at is not null and (? or deposit_actor=?))
            """, Boolean.class, id, owner, actor.getName()));
        if (!visible) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy phiếu đã nhận cọc.");
        return receipt(id);
    }

    @GetMapping("/reception/bookings/{id}")
    @Transactional(readOnly=true, isolation=org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public Map<String,Object> receptionReceipt(@PathVariable Long id) {
        return receipt(id);
    }

    private Map<String,Object> receipt(Long id) {
        var rows = bookingRows("where id=?", id);
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy phiếu đặt phòng.");
        attachBookingRooms(rows);
        return rows.getFirst();
    }

    private List<Map<String,Object>> bookingRows(String suffix, Object... parameters) {
        return jdbc.queryForList("""
            select id,code,channel,guest_name,phone,guests,total,deposit_due,deposit_paid,created_at,revision,
              (select min(rr.starts_at) from room_reservations rr where rr.booking_id=b.id
                  and rr.status='CONFIRMED') as change_arrival,
              exists(select 1 from room_reservations rr join stays s on s.reservation_id=rr.id
                  where rr.booking_id=b.id) as has_stay,
              coalesce((select change_cutoff_hours from booking_settings where id=1),24) as change_cutoff_hours,
              case when confirmed_at is not null then 'CONFIRMED'
                when exists(select 1 from room_reservations rr where rr.booking_id=b.id and rr.hold_expires_at>statement_timestamp())
                then 'HELD' else 'EXPIRED' end as status,
              (select min(hold_expires_at) from room_reservations rr where rr.booking_id=b.id) as expires_at
            from booking_orders b
            """ + " " + suffix, parameters);
    }

    private void attachBookingRooms(List<Map<String,Object>> orders) {
        if (orders.isEmpty()) return;
        var ids = orders.stream().map(order -> (Long) order.get("id")).toArray(Long[]::new);
        var roomsByOrder = new HashMap<Long, List<Map<String,Object>>>();
        var details = jdbc.queryForList("""
            select rr.booking_id, rr.room_id, r.number,t.name as type, rr.starts_at,rr.ends_at,rr.price_snapshot->>'mode' as mode,
                (rr.price_snapshot->>'total')::numeric as total,
                (select jsonb_agg(jsonb_build_object('label', price.label, 'quantity', price.quantity,
                    'unitPrice', price.unit_price) order by price.position)::text
                 from (
                    select part->>'label' as label, (part->>'unitPrice')::numeric as unit_price,
                        sum((part->>'quantity')::bigint) as quantity, min(position) as position
                    from jsonb_array_elements(coalesce(rr.price_snapshot->'parts', '[]'::jsonb)) with ordinality as line(part, position)
                    group by 1, 2
                 ) price) as price_breakdown,
                exists(select 1 from stays used where used.reservation_id=rr.id) as checked_in
            from room_reservations rr join rooms r on r.id=rr.room_id join room_types t on t.id=r.room_type_id
            where rr.booking_id=any(?) order by rr.id
            """, new org.springframework.jdbc.support.SqlArrayValue("bigint", (Object[]) ids));
        for (var room : details) {
            var bookingId = (Long) room.remove("booking_id");
            var breakdown = (String) room.remove("price_breakdown");
            if (breakdown != null) room.put("price_breakdown", json.readTree(breakdown));
            roomsByOrder.computeIfAbsent(bookingId, ignored -> new ArrayList<>()).add(room);
        }
        orders.forEach(order -> order.put("rooms", roomsByOrder.getOrDefault(order.get("id"), List.of())));
    }

    private Quote quote(Selection input, Settings config, boolean online, Instant now, Long bookingId) {
        validateDistinctRooms(input);
        var ids = new ArrayList<Long>();
        var starts = new ArrayList<String>();
        var ends = new ArrayList<String>();
        for (var choice : input.rooms()) {
            validateInterval(choice.interval(), now);
            ids.add(choice.roomId());
            starts.add(choice.interval().startsAt().toString());
            ends.add(choice.interval().endsAt().toString());
        }
        var args = new ArrayList<Object>(List.of(
            new org.springframework.jdbc.support.SqlArrayValue("bigint", ids.toArray()),
            new org.springframework.jdbc.support.SqlArrayValue("timestamptz", starts.toArray()),
            new org.springframework.jdbc.support.SqlArrayValue("timestamptz", ends.toArray())));
        if (bookingId != null) args.add(bookingId);
        var available = jdbc.queryForList("""
            select candidate.* from unnest(?::bigint[], ?::timestamptz[], ?::timestamptz[]) with ordinality
                as chosen(room_id,starts_at,ends_at,position)
            cross join lateral (
            """ + ROOM_RATES + availabilitySql(online, bookingId != null)
                .replace("reservation.starts_at < ?", "reservation.starts_at < chosen.ends_at")
                .replace("reservation.ends_at > ?", "reservation.ends_at > chosen.starts_at")
                .replace("s.expected_out > ?", "s.expected_out > chosen.starts_at")
                + " and r.id=chosen.room_id) candidate order by chosen.position",
            args.toArray());
        if (available.size() != input.rooms().size()) {
            throw conflict("Một phòng không còn trống trong khoảng đã chọn. Hãy tìm lại phòng.");
        }
        var options = new ArrayList<RoomOption>();
        for (int index = 0; index < available.size(); index++) {
            options.add(option(available.get(index), input.rooms().get(index).interval(), config));
        }
        if (online && bookingId == null && input.rooms().stream().map(Choice::interval).distinct().count() != 1) {
            throw bad("Các phòng đặt trực tuyến phải có cùng thời gian lưu trú.");
        }
        var capacity = options.stream().map(RoomOption::capacity).filter(Objects::nonNull).mapToInt(Integer::intValue).sum();
        if (online && capacity < input.guests()) throw bad("Các phòng đã chọn không đủ sức chứa.");
        var total = options.stream().map(room -> room.price().total()).reduce(ZERO, BigDecimal::add);
        var deposit = switch (config.depositMethod()) {
            case "FIXED" -> config.depositValue();
            case "PERCENT" -> {
                var proportional = total.multiply(config.depositValue()).movePointLeft(2).max(config.depositMin());
                yield config.depositMax() == null ? proportional : proportional.min(config.depositMax());
            }
            default -> options.stream().map(room -> room.price().depositBase()).reduce(ZERO, BigDecimal::add);
        };
        deposit = deposit.min(total).setScale(0, RoundingMode.HALF_UP);
        return new Quote(options, total, deposit, config.depositRequired(), config.depositMethod(), capacity);
    }

    private String availabilitySql(boolean online, boolean changing) {
        var reservations = changing ? HAS_RESERVATION.replace("reservation.ends_at > ?",
            "reservation.ends_at > ? and reservation.booking_id is distinct from ?") : HAS_RESERVATION;
        return (online ? " and r.booking_published and r.booking_capacity is not null " : "") +
            " and not " + reservations + """
            and not exists (select 1 from stays s where s.room_id=r.id and s.checked_out is null
                and (s.expected_out > ? or s.expected_out <= statement_timestamp()))
            """;
    }

    private void validateDistinctRooms(Selection input) {
        if (input.rooms().stream().map(Choice::roomId).distinct().count() != input.rooms().size()) {
            throw bad("Mỗi phòng chỉ được chọn một lần trong phiếu.");
        }
    }

    private void lockRoom(Long roomId) {
        if (jdbc.queryForList("select id from rooms where id=? for update", Long.class, roomId).isEmpty())
            throw conflict("Không tìm thấy phòng.");
    }

    private void validateInterval(Interval interval, Instant now) {
        if (interval.startsAt().isBefore(now.truncatedTo(java.time.temporal.ChronoUnit.MINUTES))
                || !interval.endsAt().isAfter(interval.startsAt()) || !interval.endsAt().isAfter(now)
                || Duration.between(interval.startsAt(), interval.endsAt()).compareTo(Duration.ofDays(366)) > 0) {
            throw bad("Chọn giờ đến từ hiện tại, giờ đi sau giờ đến và thời gian lưu trú tối đa 366 ngày.");
        }
    }

    private boolean isOnline(jakarta.servlet.http.HttpServletRequest request) {
        return request.getServletPath().startsWith("/api/v1/public/");
    }

    private Settings requireSettings() {
        var config = settings();
        if (config == null) throw conflict("Khách sạn chưa hoàn tất cấu hình đặt phòng.");
        return config;
    }

    private RoomOption option(Map<String,Object> room, Interval interval, Settings config) {
        return new RoomOption((Long)room.get("id"), (String)room.get("number"),
            (String)room.get("name"), null, (Integer)room.get("booking_capacity"), (Long)room.get("cover_id"),
            RentalPricing.price(room, interval.startsAt(), interval.endsAt(),
                config.dayIn(), config.dayOut(), config.nightIn(), config.nightOut()));
    }

}
