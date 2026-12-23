package com.minhtv.sunrise_hotel.media;

import java.awt.Color;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Locale;
import java.util.Set;
import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;
import org.springframework.http.HttpStatus;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

public final class ImageUpload {
    private ImageUpload() {}

    public static byte[] normalize(MultipartFile upload, int maxEdge) {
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
                int subsample = Math.max(1, Math.max(width, height) / maxEdge);
                params.setSourceSubsampling(subsample, subsample, 0, 0);
                var source = reader.read(0, params);
                double scale = Math.min(1, (double) maxEdge / Math.max(source.getWidth(), source.getHeight()));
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

    private static ResponseStatusException bad(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}
