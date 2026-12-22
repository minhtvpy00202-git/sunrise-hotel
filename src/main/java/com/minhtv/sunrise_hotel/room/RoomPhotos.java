package com.minhtv.sunrise_hotel.room;

import java.awt.Color;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.*;
import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;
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
                    roomId, position, normalize(uploads.get(file++)));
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

    private byte[] normalize(MultipartFile upload) {
        if (upload.isEmpty() || upload.getSize() > 5 * 1024 * 1024) {
            throw bad("Mỗi ảnh phải có dung lượng từ 1 byte đến 5 MB.");
        }
        try (var stream = upload.getInputStream(); var image = new MemoryCacheImageInputStream(stream)) {
            var readers = ImageIO.getImageReaders(image);
            if (!readers.hasNext()) throw bad("Chỉ hỗ trợ ảnh JPEG và PNG.");
            var reader = readers.next();
            try {
                if (!Set.of("jpeg", "png").contains(reader.getFormatName().toLowerCase(Locale.ROOT))) {
                    throw bad("Chỉ hỗ trợ ảnh JPEG và PNG.");
                }
                reader.setInput(image, true, true);
                int width = reader.getWidth(0);
                int height = reader.getHeight(0);
                if (width < 1 || height < 1 || (long)width * height > 30_000_000L) {
                    throw bad("Kích thước ảnh vượt giới hạn 30 megapixel.");
                }
                var params = reader.getDefaultReadParam();
                int subsample = Math.max(1, Math.max(width, height) / 1600);
                params.setSourceSubsampling(subsample, subsample, 0, 0);
                var source = reader.read(0, params);
                double scale = Math.min(1, 1600.0 / Math.max(source.getWidth(), source.getHeight()));
                var rendered = new BufferedImage(Math.max(1, (int)Math.round(source.getWidth() * scale)),
                    Math.max(1, (int)Math.round(source.getHeight() * scale)), BufferedImage.TYPE_INT_RGB);
                var graphics = rendered.createGraphics();
                try {
                    graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
                    graphics.drawImage(source, 0, 0, rendered.getWidth(), rendered.getHeight(), Color.WHITE, null);
                } finally {
                    graphics.dispose();
                }
                var output = new ByteArrayOutputStream();
                ImageIO.write(rendered, "jpeg", output);
                return output.toByteArray();
            } finally {
                reader.dispose();
            }
        } catch (IOException | IllegalArgumentException failure) {
            throw bad("Không đọc được ảnh. Hãy chọn tệp JPEG hoặc PNG hợp lệ.");
        }
    }

    private ResponseStatusException bad(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}
