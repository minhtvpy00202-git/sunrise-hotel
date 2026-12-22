package com.minhtv.sunrise_hotel.room;

import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.web.bind.annotation.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.NotNull;

@RestController
@RequestMapping("/api/v1/reception")
public class ReceptionController {
    private final HotelRoomRepository rooms;
    private final JdbcTemplate jdbc;
    public ReceptionController(HotelRoomRepository rooms, JdbcTemplate jdbc) {
        this.rooms = rooms;
        this.jdbc = jdbc;
    }
    public record RoomState(HotelRoom room, String bookingStatus, boolean hasActiveStay, UUID stayGroupId) {}
    private record ActiveStay(Long roomId, UUID groupId) {}
    public record Cleanliness(@NotNull @Pattern(regexp="CLEAN|DIRTY") String cleanliness,
        @NotNull Long version) {}

    @GetMapping("/rooms")
    @Transactional(readOnly=true)
    public List<RoomState> board() {
        var activeStays = jdbc.query("select room_id, group_id from stays where checked_out is null",
            (rs, rowNum) -> new ActiveStay(rs.getLong("room_id"), rs.getObject("group_id", UUID.class)))
            .stream().collect(Collectors.toMap(ActiveStay::roomId, stay -> stay));
        return rooms.findForReceptionBoard().stream().map(room -> new RoomState(room,
            !room.active || !room.roomType.active || !room.operationalStatus.equals("IN_SERVICE")
                ? "UNAVAILABLE" : "AVAILABLE",
            activeStays.containsKey(room.id), activeStays.getOrDefault(room.id, new ActiveStay(room.id, null)).groupId())).toList();
    }

    public record BoardFloor(long id, String name, int sortOrder) {}
    public record BoardRoomType(String name) {}
    public record BoardRoom(long id, String number, long version, boolean active, String cleanliness,
        String operationalStatus, String presence, BoardFloor floor, BoardRoomType roomType) {}
    public record BoardRoomState(BoardRoom room, String bookingStatus, boolean hasActiveStay, UUID stayGroupId) {}

    @GetMapping("/board")
    @Transactional(readOnly=true)
    public List<BoardRoomState> receptionBoard() {
        return jdbc.query("""
            select r.id, r.number, r.version, r.active, r.cleanliness, r.operational_status, r.presence,
                f.id as floor_id, f.name as floor_name, f.sort_order, t.name as type_name,
                (r.active and t.active and r.operational_status='IN_SERVICE') as available,
                (s.id is not null) as has_active_stay, s.group_id
            from rooms r
            join floors f on f.id=r.floor_id
            join room_types t on t.id=r.room_type_id
            left join stays s on s.room_id=r.id and s.checked_out is null
            """, (row, index) -> new BoardRoomState(
                new BoardRoom(row.getLong("id"), row.getString("number"), row.getLong("version"),
                    row.getBoolean("active"), row.getString("cleanliness"), row.getString("operational_status"),
                    row.getString("presence"), new BoardFloor(row.getLong("floor_id"), row.getString("floor_name"),
                        row.getInt("sort_order")), new BoardRoomType(row.getString("type_name"))),
                row.getBoolean("available") ? "AVAILABLE" : "UNAVAILABLE",
                row.getBoolean("has_active_stay"), row.getObject("group_id", UUID.class)));
    }

    @PutMapping("/rooms/{id}/cleanliness")
    @Transactional
    public void cleanliness(@PathVariable Long id, @Valid @RequestBody Cleanliness input,
            java.security.Principal actor) {
        status(id, new StatusInput(input.cleanliness(), input.version()), actor);
    }
    public record StatusInput(@NotNull @Pattern(regexp="CLEAN|DIRTY|MAINTENANCE|IN_SERVICE|VACANT|OCCUPIED|OUT") String status,
        @NotNull Long version) {}

    public record UpdatedStatus(String cleanliness, String presence, String operationalStatus, long version, String bookingStatus) {}

    @PutMapping("/rooms/{id}/status")
    @Transactional
    public UpdatedStatus status(@PathVariable Long id, @Valid @RequestBody StatusInput input,
            java.security.Principal actor) {
        var room = rooms.findById(id).orElseThrow(() ->
            new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy phòng"));
        if (!room.version.equals(input.version())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Phòng đã thay đổi. Hãy tải lại.");
        }
        String next = input.status();
        boolean occupied = !room.presence.equals("VACANT");
        switch (next) {
            case "VACANT" -> throw new ResponseStatusException(HttpStatus.CONFLICT, "Trả phòng phải qua checkout và thanh toán");
            case "OCCUPIED", "OUT" -> {
                if (!occupied) throw new ResponseStatusException(HttpStatus.CONFLICT, "Nhận phòng phải qua check-in");
                if (room.presence.equals("OCCUPIED") && room.cleanliness.equals("DIRTY") && next.equals("OUT")) {
                    throw new ResponseStatusException(HttpStatus.CONFLICT, "Cần cập nhật phòng sạch trước khi đổi khách ra ngoài");
                }
                room.presence = next;
            }
            case "MAINTENANCE" -> {
                if (occupied || !room.cleanliness.equals("CLEAN")) {
                    throw new ResponseStatusException(HttpStatus.CONFLICT, "Chỉ phòng sạch không có khách được chuyển sửa chữa");
                }
                room.operationalStatus = next;
            }
            case "IN_SERVICE" -> throw new ResponseStatusException(HttpStatus.CONFLICT, "Chọn phòng sạch hoặc phòng cần dọn để kết thúc sửa chữa");
            case "CLEAN", "DIRTY" -> {
                room.cleanliness = next;
                if (room.operationalStatus.equals("MAINTENANCE")) room.operationalStatus = "IN_SERVICE";
            }
        }
        rooms.saveAndFlush(room);
        jdbc.update("""
            insert into room_catalog_history(room_id, actor, snapshot)
            values (?, ?, jsonb_build_object('cleanliness', cast(? as text), 'presence', cast(? as text),
                'operationalStatus', cast(? as text), 'version', cast(? as bigint)))
            """, room.id, actor.getName(), room.cleanliness, room.presence, room.operationalStatus, room.version);
        return new UpdatedStatus(room.cleanliness, room.presence, room.operationalStatus, room.version,
            room.active && room.roomType.active && room.operationalStatus.equals("IN_SERVICE") ? "AVAILABLE" : "UNAVAILABLE");
    }

}
