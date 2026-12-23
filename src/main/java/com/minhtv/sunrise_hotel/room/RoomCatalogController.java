package com.minhtv.sunrise_hotel.room;

import java.security.Principal;
import java.util.List;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.http.MediaType;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.data.domain.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1")
public class RoomCatalogController {
    private final FloorRepository floors;
    private final HotelRoomRepository rooms;
    private final RoomTypeRepository types;
    private final CatalogCodes codes;
    private final JdbcTemplate jdbc;
    private final RoomPhotos photos;

    public RoomCatalogController(FloorRepository floors, HotelRoomRepository rooms,
            RoomTypeRepository types, CatalogCodes codes, JdbcTemplate jdbc, RoomPhotos photos) {
        this.floors = floors;
        this.rooms = rooms;
        this.types = types;
        this.codes = codes;
        this.jdbc = jdbc;
        this.photos = photos;
    }

    public record FloorInput(@NotBlank @Size(max = 100) String name, int sortOrder, Long version) {}
    public record RoomInput(@NotBlank @Size(max = 40) String number, @NotNull Long floorId,
            @NotNull Long roomTypeId,
            @Pattern(regexp = "CLEAN|DIRTY") String cleanliness,
            @Pattern(regexp = "IN_SERVICE|MAINTENANCE") String operationalStatus,
            Boolean active, Long version) {}

    @GetMapping("/floors")
    public Page<Floor> floors(Pageable pageable) { return floors.findAll(pageable); }

    @PostMapping("/floors")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Floor addFloor(@Valid @RequestBody FloorInput input) {
        var floor = new Floor();
        floor.code = codes.floor();
        floor.name = input.name().trim();
        floor.sortOrder = input.sortOrder();
        return floors.saveAndFlush(floor);
    }

    @PutMapping("/floors/{id}")
    @Transactional
    public Floor updateFloor(@PathVariable Long id, @Valid @RequestBody FloorInput input) {
        var floor = floors.findById(id).orElseThrow(() ->
            new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy tầng"));
        checkVersion(floor.version, input.version());
        floor.name = input.name().trim();
        floor.sortOrder = input.sortOrder();
        return floors.saveAndFlush(floor);
    }

    @DeleteMapping("/floors/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void deleteFloor(@PathVariable Long id, @RequestParam Long version) {
        jdbc.queryForList("select id from floors where id=? for update", Long.class, id);
        var floor = floors.findById(id).orElseThrow(() ->
            new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy tầng."));
        checkVersion(floor.version, version);
        if (exists("select exists(select 1 from rooms where floor_id=?)", id)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Tầng " + floor.name + " đang có phòng. Hãy chuyển hoặc xóa hết phòng trên tầng này trước khi xóa tầng.");
        }
        floors.delete(floor);
    }

    @DeleteMapping("/room-types/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void deleteType(@PathVariable Long id, @RequestParam Long version) {
        jdbc.queryForList("select id from room_types where id=? for update", Long.class, id);
        var type = types.findById(id).orElseThrow(() ->
            new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy loại phòng."));
        checkVersion(type.version, version);
        if (exists("select exists(select 1 from rooms where room_type_id=?)", id)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Loại phòng " + type.name + " đang được gán cho phòng. Hãy đổi loại hoặc xóa các phòng đang dùng loại này trước.");
        }
        jdbc.update("delete from room_rates where room_type_id=?", id);
        types.delete(type);
    }

    @DeleteMapping("/rooms/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void deleteRoom(@PathVariable Long id, @RequestParam Long version, Principal actor) {
        jdbc.queryForList("select id from rooms where id=? for update", Long.class, id);
        var room = rooms.findById(id).orElseThrow(() ->
            new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy phòng."));
        checkVersion(room.version, version);
        if (!room.presence.equals("VACANT") || exists("""
                select exists(select 1 from stays where room_id=? and checked_out is null)
                """, id)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Phòng " + room.number + " đang có khách. Hãy checkout trước khi ngừng sử dụng phòng.");
        }
        if (exists("select exists(select 1 from room_reservations where room_id=?)", id)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Phòng " + room.number + " có lịch đặt hoặc lịch sử đặt phòng. Hãy giữ phòng để tra cứu các phiếu đã lập.");
        }
        if (exists("select exists(select 1 from stays where room_id=?)", id)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Phòng " + room.number + " có lịch sử lưu trú hoặc bill đã chốt. Bạn có thể ngừng sử dụng phòng để giữ lịch sử.");
        }
        recordHistory(room, actor, "DELETE");
        jdbc.update("""
            update room_catalog_history set snapshot=snapshot || jsonb_build_object('roomId', room_id)
            where room_id=?
            """, id);
        rooms.delete(room);
    }

    private boolean exists(String sql, long id) {
        return Boolean.TRUE.equals(jdbc.queryForObject(sql, Boolean.class, id));
    }

    @GetMapping("/rooms")
    @Transactional(readOnly = true)
    public Page<HotelRoom> rooms(Pageable pageable) { return rooms.findAll(pageable); }

    public record CatalogPage<T>(List<T> content, boolean hasNext) {}
    public record Option(Long id, String name, boolean active) {}
    public record Lookups(List<Option> floors, List<Option> types) {}
    public record RoomRow(long id, String code, String number, long version, boolean active,
        String cleanliness, String operationalStatus, Option floor, Option roomType) {}

    @GetMapping("/rooms/lookups")
    @Transactional(readOnly=true)
    public Lookups lookups() {
        return new Lookups(jdbc.query("select id,name from floors order by sort_order,name,id",
                (row, index) -> new Option(row.getLong("id"), row.getString("name"), true)),
            jdbc.query("select id,name,active from room_types order by name,id",
                (row, index) -> new Option(row.getLong("id"), row.getString("name"), row.getBoolean("active"))));
    }

    @GetMapping("/rooms/catalog")
    @Transactional(readOnly=true)
    public CatalogPage<RoomRow> catalog(@RequestParam(defaultValue="") String query,
            @RequestParam(required=false) Long floorId, @RequestParam(required=false) Long typeId,
            @RequestParam(defaultValue="") String state, @RequestParam(defaultValue="0") @Min(0) int page,
            @RequestParam(defaultValue="30") @Min(1) @Max(200) int size) {
        var sql = new StringBuilder("""
            select r.id,r.code,r.number,r.version,r.active,r.cleanliness,r.operational_status,
                f.id as floor_id,f.name as floor_name,t.id as type_id,t.name as type_name,t.active as type_active
            from rooms r join floors f on f.id=r.floor_id join room_types t on t.id=r.room_type_id
            where strpos(lower(concat_ws(' ',r.number,r.code,t.name)),lower(?))>0
            """);
        var args = new java.util.ArrayList<Object>();
        args.add(query);
        if (floorId != null) { sql.append(" and r.floor_id=?"); args.add(floorId); }
        if (typeId != null) { sql.append(" and r.room_type_id=?"); args.add(typeId); }
        switch (state) {
            case "INACTIVE" -> sql.append(" and not r.active");
            case "MAINTENANCE" -> sql.append(" and r.operational_status='MAINTENANCE'");
            case "CLEAN", "DIRTY" -> { sql.append(" and r.cleanliness=?"); args.add(state); }
            default -> { }
        }
        args.add(size + 1);
        args.add(Math.max(0L, (long) page * size));
        var rows = jdbc.query(sql + " order by f.sort_order,f.name,f.id,r.number,r.id limit ? offset ?",
            (r, index) -> new RoomRow(r.getLong("id"), r.getString("code"), r.getString("number"),
                r.getLong("version"), r.getBoolean("active"), r.getString("cleanliness"), r.getString("operational_status"),
                new Option(r.getLong("floor_id"), r.getString("floor_name"), true),
                new Option(r.getLong("type_id"), r.getString("type_name"), r.getBoolean("type_active"))), args.toArray());
        return new CatalogPage<>(rows.size() > size ? rows.subList(0, size) : rows, rows.size() > size);
    }

    @GetMapping("/rooms/{id}")
    @Transactional(readOnly = true)
    public HotelRoom room(@PathVariable Long id) {
        return rooms.findById(id).orElseThrow(() ->
            new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy phòng"));
    }

    public record RoomHistory(Long id, String actor, String snapshot, java.time.Instant occurredAt) {}

    @GetMapping("/rooms/{id}/history")
    @Transactional(readOnly = true)
    public Page<RoomHistory> history(@PathVariable Long id,
            @RequestParam(defaultValue = "0") @Min(0) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
        if (!rooms.existsById(id)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy phòng");
        }
        var pageable = PageRequest.of(page, size);
        var total = jdbc.queryForObject(
            "select count(*) from room_catalog_history where room_id = ?", Long.class, id);
        var entries = jdbc.query("""
            select id, actor, snapshot::text, occurred_at from room_catalog_history
            where room_id = ? order by occurred_at desc, id desc limit ? offset ?
            """, (row, index) -> new RoomHistory(row.getLong("id"), row.getString("actor"),
                row.getString("snapshot"), row.getTimestamp("occurred_at").toInstant()),
            id, size, pageable.getOffset());
        return new PageImpl<>(entries, pageable, total);
    }

    @PostMapping("/rooms")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public HotelRoom addRoom(@Valid @RequestBody RoomInput input, Principal actor) {
        return addRoom(input, null, List.of(), actor);
    }

    @PostMapping(value="/owner/room-photos/rooms", consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public HotelRoom addRoomWithPhotos(@Valid @RequestPart("room") RoomInput input,
            @RequestPart("order") List<Long> order, @RequestPart(value="photos", required=false) List<MultipartFile> uploads,
            Principal actor) {
        return addRoom(input, order, uploads == null ? List.of() : uploads, actor);
    }

    private HotelRoom addRoom(RoomInput input, List<Long> order, List<MultipartFile> uploads, Principal actor) {
        var room = new HotelRoom();
        room.code = codes.room();
        applyRoom(room, input);
        rooms.saveAndFlush(room);
        if (order != null) photos.replace(room.id, order, uploads);
        recordHistory(room, actor);
        return room;
    }

    @PutMapping("/rooms/{id}")
    @Transactional
    public HotelRoom updateRoom(@PathVariable Long id, @Valid @RequestBody RoomInput input, Principal actor) {
        return updateRoom(id, input, null, List.of(), actor);
    }

    @PutMapping(value="/owner/room-photos/rooms/{id}", consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    @Transactional
    public HotelRoom updateRoomWithPhotos(@PathVariable Long id, @Valid @RequestPart("room") RoomInput input,
            @RequestPart("order") List<Long> order, @RequestPart(value="photos", required=false) List<MultipartFile> uploads,
            Principal actor) {
        return updateRoom(id, input, order, uploads == null ? List.of() : uploads, actor);
    }

    private HotelRoom updateRoom(Long id, RoomInput input, List<Long> order, List<MultipartFile> uploads, Principal actor) {
        // Serialize gallery replacement with room edits and other uploads.
        jdbc.queryForList("select id from rooms where id=? for update", Long.class, id);
        var room = rooms.findById(id).orElseThrow(() ->
            new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy phòng"));
        checkVersion(room.version, input.version());
        applyRoom(room, input);
        if (order != null) {
            photos.replace(id, order, uploads);
            room.photoRevision++;
        }
        rooms.saveAndFlush(room);
        recordHistory(room, actor);
        return room;
    }

    @ExceptionHandler(ResponseStatusException.class)
    public org.springframework.http.ProblemDetail problem(ResponseStatusException exception) {
        return exception.getBody();
    }

    private void applyRoom(HotelRoom room, RoomInput input) {
        if (!room.presence.equals("VACANT") && (Boolean.FALSE.equals(input.active())
                || "MAINTENANCE".equals(input.operationalStatus()))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Phòng đang có khách, cần checkout trước khi ngừng phục vụ");
        }
        var type = types.findById(input.roomTypeId()).orElseThrow(() ->
            new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy loại phòng"));
        boolean keepingType = room.roomType != null && room.roomType.id.equals(type.id);
        if (!type.active && !keepingType) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Loại phòng đã ngừng sử dụng");
        }
        room.floor = floors.findById(input.floorId()).orElseThrow(() ->
            new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy tầng"));
        room.number = input.number().trim();
        room.roomType = type;
        if (input.cleanliness() != null) room.cleanliness = input.cleanliness();
        if (input.operationalStatus() != null) room.operationalStatus = input.operationalStatus();
        if (input.active() != null) room.active = input.active();
    }

    private void checkVersion(Long current, Long requested) {
        if (requested == null || !current.equals(requested)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Dữ liệu đã thay đổi. Hãy tải lại danh sách.");
        }
    }

    private void recordHistory(HotelRoom room, Principal actor) {
        recordHistory(room, actor, "SAVE");
    }

    private void recordHistory(HotelRoom room, Principal actor, String action) {
        jdbc.update("""
            insert into room_catalog_history(room_id, actor, snapshot)
            values (?, ?, jsonb_build_object('number', cast(? as text), 'floorId', cast(? as bigint),
                'roomTypeId', cast(? as bigint), 'cleanliness', cast(? as text),
                'operationalStatus', cast(? as text), 'active', cast(? as boolean),
                'code', cast(? as text), 'version', cast(? as bigint),
                'floorName', cast(? as text), 'roomTypeName', cast(? as text), 'action', cast(? as text)))
            """, room.id, actor.getName(), room.number, room.floor.id, room.roomType.id,
            room.cleanliness, room.operationalStatus, room.active, room.code, room.version,
            room.floor.name, room.roomType.name, action);
    }
}
