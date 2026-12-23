package com.minhtv.sunrise_hotel.room;

import java.util.*;
import com.minhtv.sunrise_hotel.media.ImageUpload;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@Service
class RoomPhotos {
    static final String PUBLIC_ROOM = """
        r.booking_published and r.booking_capacity is not null and r.active and t.active
        and r.operational_status='IN_SERVICE'
        and exists (select 1 from room_rates rate where rate.room_type_id=t.id)
        """;
    private static final int MAX_PHOTOS = 8;
    private final JdbcTemplate jdbc;

    RoomPhotos(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    record Photo(long id) {}

    List<Photo> list(long roomId) {
        return jdbc.query("select id from room_images where room_id=? order by position",
            (row, index) -> new Photo(row.getLong("id")), roomId);
    }

    void replace(long roomId, List<Long> order, List<MultipartFile> uploads) {
        if (order.size() > MAX_PHOTOS || order.stream().filter(Objects::isNull).count() != uploads.size()) {
            throw bad("Mỗi phòng được lưu tối đa 8 ảnh. Danh sách ảnh phải khớp với tệp tải lên.");
        }
        var existing = list(roomId).stream().map(Photo::id).toList();
        var keep = order.stream().filter(Objects::nonNull).toList();
        if (new HashSet<>(keep).size() != keep.size() || !existing.containsAll(keep)) {
            throw bad("Danh sách ảnh đã thay đổi. Hãy mở lại form sửa phòng.");
        }
        for (var photo : existing) {
            if (!keep.contains(photo)) jdbc.update("delete from room_images where id=?", photo);
        }
        jdbc.update("update room_images set position=position+? where room_id=?", MAX_PHOTOS, roomId);
        int file = 0;
        for (int position = 0; position < order.size(); position++) {
            Long id = order.get(position);
            if (id == null) {
                jdbc.update("insert into room_images(room_id,position,content) values (?,?,?)",
                    roomId, position, ImageUpload.normalize(uploads.get(file++), 1600));
            } else {
                jdbc.update("update room_images set position=? where id=?", position, id);
            }
        }
    }

    Optional<byte[]> content(long roomId, long photoId, boolean online) {
        var sql = """
            select image.content from room_images image join rooms r on r.id=image.room_id
            join room_types t on t.id=r.room_type_id where image.room_id=? and image.id=?
            """ + (online ? " and " + PUBLIC_ROOM : "");
        return jdbc.query(sql, (row, i) -> row.getBytes(1), roomId, photoId).stream().findFirst();
    }

    private ResponseStatusException bad(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}
