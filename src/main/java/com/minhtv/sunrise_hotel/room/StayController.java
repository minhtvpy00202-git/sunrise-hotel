package com.minhtv.sunrise_hotel.room;

import java.math.*;
import java.time.*;
import java.util.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/reception/rooms/{roomId}/stay")
public class StayController {
    private final JdbcTemplate jdbc;
    private final HotelRoomRepository rooms;
    public StayController(JdbcTemplate jdbc, HotelRoomRepository rooms) { this.jdbc = jdbc; this.rooms = rooms; }
    public record Guest(@NotBlank String kind, @NotBlank @Size(max=200) String name,
        @NotNull LocalDate birthDate, String gender, String document, String nationality, String address) {}
    public record CheckIn(@NotNull Instant expectedOut, @NotNull @Pattern(regexp="HOUR|DAY|NIGHT") String mode,
        @NotEmpty List<@Valid Guest> guests, @NotNull Long version) {}
    public record Charge(Long catalogId, @NotBlank @Size(max=200) String name, @NotBlank @Size(max=40) String unit,
        @NotNull @DecimalMin("0.001") @Digits(integer=9,fraction=3) BigDecimal quantity,
        @NotNull @DecimalMin("0") @Digits(integer=15,fraction=0) BigDecimal unitPrice,
        @NotNull UUID requestId) {}
    public record Checkout(@NotNull Long version, @NotNull @Pattern(regexp="CASH|TRANSFER") String method,
        @NotNull BigDecimal expectedTotal) {}

    private HotelRoom lock(Long id) {
        if (jdbc.queryForList("select id from rooms where id=? for update", Long.class, id).isEmpty()) throw error("Không tìm thấy phòng");
        return rooms.findById(id).orElseThrow();
    }
    private ResponseStatusException error(String message) { return new ResponseStatusException(HttpStatus.CONFLICT, message); }
    private Map<String,Object> active(Long id) {
        var list = jdbc.queryForList("select * from stays where room_id=? and checked_out is null", id);
        if (list.isEmpty()) throw error("Phòng chưa có lượt check-in");
        return list.getFirst();
    }
    @PostMapping
    @Transactional
    public Map<String,Object> checkIn(@PathVariable Long roomId, @Valid @RequestBody CheckIn input, java.security.Principal actor) {
        var room = lock(roomId);
        if (!room.version.equals(input.version()) || !room.presence.equals("VACANT") || !room.active
                || !room.roomType.active || !room.cleanliness.equals("CLEAN") || !room.operationalStatus.equals("IN_SERVICE")) throw error("Phòng phải sạch, đang phục vụ và chưa có khách. Hãy tải lại sơ đồ.");
        if (!input.expectedOut().isAfter(Instant.now())) throw error("Giờ trả dự kiến phải sau hiện tại");
        // Day/night settlement requires the hotel-wide time configuration before it can be priced safely.
        if (!input.mode().equals("HOUR")) throw error("Chưa cấu hình khung giờ ngày/đêm. Hiện có thể nhận khách thuê giờ.");
        for (var guest : input.guests()) {
            if (!Set.of("VN_ADULT","VN_CHILD","FOREIGN_ADULT","FOREIGN_CHILD").contains(guest.kind())) throw error("Loại khách không hợp lệ");
            if (guest.birthDate().isAfter(LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh")))) throw error("Ngày sinh không hợp lệ");
            if (guest.kind().startsWith("FOREIGN") && (blank(guest.document()) || blank(guest.nationality()) || blank(guest.gender()))) throw error("Khách nước ngoài cần passport, quốc tịch, giới tính");
            if (guest.kind().equals("VN_ADULT") && (blank(guest.document()) || blank(guest.gender()) || blank(guest.address()))) throw error("Khách Việt Nam cần CCCD, giới tính, địa chỉ");
            if (guest.kind().equals("VN_CHILD") && blank(guest.address())) throw error("Trẻ em Việt Nam cần nơi ở");
        }
        var rates = jdbc.queryForList("select row_to_json(r)::text as snapshot from room_rates r where room_type_id=?", room.roomType.id);
        if (rates.isEmpty()) throw error("Loại phòng chưa có bảng giá");
        try {
            var mapper = tools.jackson.databind.json.JsonMapper.builder().findAndAddModules().build();
            jdbc.update("insert into stays(room_id,expected_out,rental_mode,guests,rate_snapshot,actor) values (?,?,?,cast(? as jsonb),cast(? as jsonb),?)",
                roomId, java.sql.Timestamp.from(input.expectedOut()), input.mode(), mapper.writeValueAsString(input.guests()), rates.getFirst().get("snapshot"), actor.getName());
        } catch (tools.jackson.core.JacksonException e) { throw new IllegalStateException(e); }
        room.presence = "OCCUPIED";
        rooms.saveAndFlush(room);
        return details(roomId);
    }
    private boolean blank(String value) { return value == null || value.isBlank(); }
    @GetMapping
    @Transactional(readOnly=true)
    public Map<String,Object> details(@PathVariable Long roomId) {
        var stay = active(roomId);
        var result = new LinkedHashMap<String,Object>();
        result.put("roomNumber", jdbc.queryForObject("select number from rooms where id=?", String.class, roomId));
        result.put("id", stay.get("id")); result.put("version", stay.get("version"));
        result.put("checkedIn", stay.get("checked_in")); result.put("expectedOut", stay.get("expected_out"));
        result.put("mode", stay.get("rental_mode"));
        var charges = jdbc.queryForList("""
            select min(id) as id, name, unit, sum(quantity) as quantity, unit_price,
                sum(round(quantity * unit_price, 0)) as amount
            from stay_charges where stay_id=?
            group by catalog_id, name, unit, unit_price order by min(id)
            """, stay.get("id"));
        result.put("charges", charges);
        var roomFee = roomFee(stay);
        var services = charges.stream().map(row -> ((BigDecimal)row.get("amount"))).reduce(BigDecimal.ZERO, BigDecimal::add);
        result.put("roomFee", roomFee); result.put("total", roomFee.add(services));
        return result;
    }
    private BigDecimal roomFee(Map<String,Object> stay) {
        long seconds = Math.max(0, Duration.between(((java.sql.Timestamp)stay.get("checked_in")).toInstant(), Instant.now()).getSeconds());
        long hours = Math.max(1, (seconds + 1800) / 3600);
        var prices = jdbc.queryForMap("select (rate_snapshot->>'first_hour')::numeric as first, (rate_snapshot->>'next_hour')::numeric as next from stays where id=?", stay.get("id"));
        return ((BigDecimal)prices.get("first")).add(((BigDecimal)prices.get("next")).multiply(BigDecimal.valueOf(hours-1)));
    }
    @PostMapping("/charges")
    @Transactional
    public void charge(@PathVariable Long roomId, @Valid @RequestBody Charge input, java.security.Principal actor) {
        lock(roomId); var stay = active(roomId);
        if (input.catalogId() == null) throw error("Chọn hàng hóa/dịch vụ từ danh mục kho");
        if (!jdbc.queryForList("select id from stay_charges where request_id=?", Long.class, input.requestId()).isEmpty()) return;
        var items = jdbc.queryForList("select * from sale_catalog where id=? and for_sale for update", input.catalogId());
        if (items.isEmpty()) throw error("Mặt hàng không còn được bán");
        var item = items.getFirst();
        if (item.get("kind").equals("PRODUCT")) {
            int changed = jdbc.update("update sale_catalog set stock=stock-? where id=? and stock>=?", input.quantity(), input.catalogId(), input.quantity());
            if (changed != 1) throw error("Không đủ tồn kho");
        }
        jdbc.update("""
            insert into stay_charges(stay_id,name,unit,quantity,unit_price,actor,request_id,catalog_id)
            values (?,?,?,?,?,?,?,?)
            """, stay.get("id"), item.get("name"), item.get("unit"), input.quantity(), item.get("price"), actor.getName(), input.requestId(), input.catalogId());
        jdbc.update("update stays set version=version+1 where id=?", stay.get("id"));
    }
    @PostMapping("/checkout")
    @Transactional
    public Map<String,Object> checkout(@PathVariable Long roomId, @Valid @RequestBody Checkout input, java.security.Principal actor) {
        var room = lock(roomId); var stay = active(roomId);
        var bill = details(roomId);
        if (((Number)stay.get("version")).longValue() != input.version() || ((BigDecimal)bill.get("total")).compareTo(input.expectedTotal()) != 0) throw error("Bill đã thay đổi. Hãy xem lại trước khi thanh toán.");
        jdbc.update("update stays set checked_out=now(),total=?,payment_method=?,checkout_actor=?,version=version+1 where id=?",
            bill.get("total"), input.method(), actor.getName(), stay.get("id"));
        bill.put("paid", true);
        bill.put("paymentMethod", input.method());
        bill.put("checkoutActor", actor.getName());
        bill.put("checkedOut", Instant.now().toString());
        jdbc.update("update stays set receipt=cast(? as jsonb) where id=?",
            tools.jackson.databind.json.JsonMapper.builder().findAndAddModules().build().writeValueAsString(bill), stay.get("id"));
        room.presence="VACANT"; room.cleanliness="DIRTY"; rooms.saveAndFlush(room);
        return bill;
    }
    @GetMapping("/receipt")
    public org.springframework.http.ResponseEntity<String> receipt(@PathVariable Long roomId) {
        var receipts = jdbc.queryForList("select receipt::text from stays where room_id=? and receipt is not null order by checked_out desc,id desc limit 1", String.class, roomId);
        if (receipts.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Chưa có bill đã thanh toán");
        return org.springframework.http.ResponseEntity.ok().contentType(org.springframework.http.MediaType.APPLICATION_JSON).body(receipts.getFirst());
    }

}
