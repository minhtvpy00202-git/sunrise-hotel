package com.minhtv.sunrise_hotel.room;

import java.util.List;
import java.util.Map;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1")
class RoomPhotoController {
    private final RoomPhotos photos;
    private final JdbcTemplate jdbc;

    RoomPhotoController(RoomPhotos photos, JdbcTemplate jdbc) { this.photos = photos; this.jdbc = jdbc; }

    @GetMapping("/owner/room-photos/rooms/{roomId}")
    List<RoomPhotos.Photo> gallery(@PathVariable long roomId) { return photos.list(roomId); }

    @GetMapping("/owner/room-photos/rooms/{roomId}/{photoId}")
    ResponseEntity<byte[]> privateImage(@PathVariable long roomId, @PathVariable long photoId) {
        return image(roomId, photoId, false);
    }

    @GetMapping("/public/room-photos/{roomId}")
    @Transactional(readOnly=true)
    Map<String,Object> publicRoom(@PathVariable long roomId) {
        var rooms = jdbc.queryForList("""
            select r.number, r.booking_capacity as capacity, t.name as type, t.description, t.beds, t.amenities, t.area
            from rooms r join room_types t on t.id=r.room_type_id where r.id=? and
            """ + RoomPhotos.PUBLIC_ROOM, roomId);
        if (rooms.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Phòng hiện không mở đặt trực tuyến.");
        var room = rooms.getFirst();
        room.put("photos", photos.list(roomId));
        return room;
    }

    @GetMapping("/public/room-photos/{roomId}/{photoId}")
    ResponseEntity<byte[]> publicImage(@PathVariable long roomId, @PathVariable long photoId) {
        return image(roomId, photoId, true);
    }

    private ResponseEntity<byte[]> image(long roomId, long photoId, boolean online) {
        return photos.content(roomId, photoId, online)
            .map(bytes -> ResponseEntity.ok().cacheControl(CacheControl.noCache().cachePrivate())
                .contentType(MediaType.IMAGE_JPEG).body(bytes))
            .orElseGet(() -> ResponseEntity.notFound().build());
    }
}
