# Sunrise Hotel

Tham chiếu nghiệp vụ: SUNRISE_HOTEL_SRS.md.

## Chạy dev trên MacBook

Mở SSH tunnel trong một Terminal và giữ cửa sổ mở:

```sh
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:15432:127.0.0.1:15432 home
```

Cấu hình biến môi trường trong IDE hoặc shell theo .env.example. Spring Boot không tự đọc .env. Dùng database sunrise_hotel_dev trên Home Server.

Lần đầu đặt SUNRISE_OWNER_USERNAME và SUNRISE_OWNER_PASSWORD (ít nhất 6 ký tự, không yêu cầu chữ hoa, chữ số hoặc ký tự đặc biệt) để tạo tài khoản OWNER. Bỏ hai biến sau khi tạo. Bootstrap chỉ tạo tài khoản mới, không đổi mật khẩu hay quyền tài khoản đã có.

```sh
./mvnw spring-boot:run
```

Trong Terminal khác:

```sh
cd frontend
npm ci
npm run dev
```

Mở URL Vite in trong Terminal. Proxy /api chuyển tới backend cổng 8080. Flyway chạy migration khi backend khởi động.

## Trạng thái

Đã triển khai nền tảng session login/logout, CSRF, quyền API OWNER/MANAGER và thêm/xem loại phòng có phân trang phía API. Chưa hoàn tất CRUD, workspace theo vai trò, audit hay các phân hệ khác. Các kiểm tra build không thay thế nghiệm thu trên database thực tế.


## Danh mục phòng

Migration V3 tạo tầng/phòng; V4 bổ sung mã tự sinh, version tầng, thông tin loại phòng và lịch sử chỉnh sửa phòng. Khởi động lại backend để Flyway áp dụng trên database dev.

- Tạo/sửa loại phòng, diện tích, giường, tiện nghi, ngừng sử dụng.
- Tạo/sửa tầng và thứ tự hiển thị.
- Tạo/sửa phòng, vệ sinh, sửa chữa/ngừng sử dụng. Tab Phòng là sơ đồ theo tầng có tìm kiếm và bộ lọc.
- Mã LP-/T-/P- tự cấp bởi sequence, giữ mã cũ. Số phòng là nhãn người dùng nhập.
- Các sửa đổi có version chống ghi đè. Chỉnh sửa phòng lưu lịch sử trong room_catalog_history.

Đã kiểm tra API và migration trên PostgreSQL tạm riêng, gồm dữ liệu cũ và cấp mã đồng thời. Đã kiểm tra UI với API giả lập ở desktop/mobile/landscape. Chưa áp dụng V4 vào Home Server trong phiên kiểm tra này. Ảnh, bảng giá và trạng thái lịch lưu trú tiếp tục theo SRS.
