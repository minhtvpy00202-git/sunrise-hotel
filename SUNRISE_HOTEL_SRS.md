# SUNRISE HOTEL — Đặc tả yêu cầu phần mềm (SRS)

- Phiên bản: 1.0 — dự thảo nghiệp vụ
- Ngày tổng hợp: 21/12/2026
- Chủ dự án: Anh Minh
- Mục đích: Tài liệu bối cảnh và yêu cầu để Codex thiết kế, lập trình, kiểm thử và triển khai hệ thống quản lý khách sạn.
- Ngôn ngữ giao diện: tiếng Việt; tiền tệ VND; múi giờ nghiệp vụ Asia/Ho_Chi_Minh.

## 0. Hướng dẫn dành cho Codex

Đọc toàn bộ tài liệu trước khi thay đổi mã nguồn. Đây là tài liệu nghiệp vụ, không phải thiết kế database đã được duyệt và không phải yêu cầu triển khai tất cả trong một lượt.

- **REQ**: Yêu cầu người dùng đã nêu, phải đáp ứng.
- **PROPOSED**: Đề xuất thiết kế để đáp ứng yêu cầu, có thể điều chỉnh sau khi khảo sát repository và xác nhận với chủ dự án.
- **TBD**: Chính sách chưa được quyết định; không được ngầm coi giá trị minh họa là cấu hình chính thức. Hỏi chủ dự án khi quyết định ảnh hưởng đến tiền, quyền, dữ liệu hoặc luồng nghiệp vụ.
- Không hard-code giá, khuyến mãi, loại phòng, số tầng, hạng thành viên, loại dịch vụ, danh mục hàng, khung giờ hoặc thông tin khách sạn.
- Nếu repository đã tồn tại, đọc AGENTS.md, README, cấu trúc mã nguồn, migration và tài liệu trước khi đề xuất thay đổi. Giữ nguyên chức năng đang hoạt động. Không tự ý xóa dữ liệu hoặc thay đổi production.
- Đầu tiên hãy lập kế hoạch kiến trúc, ERD, state machine, API và các giai đoạn phát triển; chỉ triển khai phạm vi được giao. Nêu các câu hỏi TBD có liên quan trước khi xây dựng những phần chưa thống nhất.
- Mọi ví dụ về số phòng, đơn giá, ảnh phòng, ngày giờ và số liệu trong tài liệu đều là dữ liệu minh họa, trừ các cấu hình đã được chỉ rõ là yêu cầu.
- Không đưa secrets, mật khẩu, khóa JWT, thông tin tài khoản ngân hàng hoặc OAuth client secret vào source control. Không tự ý tác động PersonalHub hay các ứng dụng khác trên Home Server.

## 1. Tổng quan

### REQ

Xây dựng một web app quản lý khách sạn thực tế mang tên Sunrise Hotel, gồm website đặt phòng công khai và hệ thống quản lý nội bộ. Phần mềm kết hợp PMS, booking engine, quản lý bán hàng/dịch vụ, kho, tài sản, nhân sự và khách hàng thân thiết.

| Thành phần | Yêu cầu |
|---|---|
| Backend | Java + Spring Boot |
| Frontend | React |
| Database | PostgreSQL |
| Máy chủ | Laptop chạy Ubuntu Server tại nhà, đã được chủ dự án cài đặt |
| Tên miền chính | qlks.minhtv.click (ưu tiên tên miền cuối cùng được chủ dự án xác nhận) |
| Giao diện | Tiếng Việt, responsive; máy tính cho lễ tân/quản lý, điện thoại cho buồng phòng |

Khi vào trang chủ, hiển thị 2 lựa chọn:
1. Đặt phòng — dành cho khách hàng.
2. Quản lý khách sạn — dành cho nhân viên và chủ khách sạn.

Sau khi đăng nhập trang nội bộ, điều hướng người dùng tới không gian làm việc theo quyền. Chủ khách sạn có thể chọn/chuyển không gian làm việc của các bộ phận mà không đăng nhập lại.

### PROPOSED

- Modular Monolith, REST API, React + TypeScript/Vite, Spring Security, Spring Data JPA, Flyway, OpenAPI.
- PostgreSQL DB và DB user riêng; có thể dùng cùng PostgreSQL instance với PersonalHub nhưng phải cách ly dữ liệu và quyền.
- Docker Compose, Nginx reverse proxy, Cloudflare Tunnel/HTTPS; ảnh và file trên storage máy chủ, backup riêng.
- WebSocket/STOMP cho thông báo thời gian thực; PWA/Web Push có thể bổ sung cho điện thoại.
- Không mặc định app đã được cài đặt, DNS đã được cấu hình hoặc đã có quyền vào máy chủ.

## 2. Vai trò và phân quyền

### 2.1. CUSTOMER — Khách hàng (REQ)

- Xem nội dung giới thiệu, ảnh, tiện nghi, loại phòng, giá gốc và giá khuyến mãi.
- Tìm phòng theo ngày giờ check-in/check-out và số lượng theo từng loại.
- Đặt một hoặc nhiều phòng trong cùng đơn; **mỗi phòng có thể có check-in/check-out khác nhau**.
- Thực hiện đặt cọc, nhận xác nhận và in/tải phiếu đặt phòng để đối chiếu khi tới quầy.
- Có thể đặt phòng không cần đăng nhập. Nếu có tài khoản, hỗ trợ tạo tài khoản và Google SSO.
- Hạng thành viên: thường, VIP, Super VIP. Tỷ lệ ưu đãi phải cấu hình; ví dụ lần lượt 0%, 5%, 10%.
- Ưu đãi hạng áp dụng sau khuyến mãi, trên tổng bill theo yêu cầu chủ dự án, trước khi trừ đặt cọc.
- Ví dụ giá gốc 500.000đ, giá khuyến mãi 450.000đ, Super VIP giảm thêm 10% => 405.000đ.

PROPOSED: hồ sơ cá nhân, lịch sử đặt phòng, tra cứu đơn có cơ chế xác minh khách, mã QR trên phiếu, quản lý liên kết tài khoản Google an toàn.

### 2.2. RECEPTIONIST — Lễ tân (REQ)

- Đăng nhập, xem sơ đồ phòng, lịch đặt phòng dạng bảng theo thời gian.
- Tìm phòng trống theo khoảng ngày giờ và loại phòng; xử lý khách đặt trước và khách vãng lai.
- Check-in, check-out độc lập theo từng phòng; quản lý đoàn nhiều phòng; tính tiền, in phiếu và bill.
- Ghi nhận đặt cọc, hàng hóa, dịch vụ và phụ phí trong lúc lưu trú hoặc khi thanh toán.
- Xem/cập nhật tình trạng phòng, phòng bẩn/sạch, khách ra ngoài, yêu cầu dọn phòng.
- Gửi yêu cầu dọn phòng cho buồng phòng.
- Đề xuất thay đổi hạng khách hàng; quản lý phải phê duyệt trước khi đổi hạng.
- Xem doanh thu cá nhân, tổng kết doanh thu cuối ca; xem và cập nhật thông tin cá nhân.
- Quản lý nội dung website khách hàng: đăng tải thông tin/ảnh phòng, cập nhật giá khuyến mãi theo quyền, đăng bài khuyến mãi.

### 2.3. HOUSEKEEPING — Buồng phòng (REQ)

- Đăng nhập điện thoại; giao diện đơn giản, trọng tâm là sơ đồ phòng, ưu tiên phòng bẩn và yêu cầu dọn gấp.
- Nhận thông báo phòng mới bị chuyển sang bẩn và yêu cầu dọn phòng.
- Nhấn vào phòng để cập nhật đã dọn xong (sạch).
- Không được xem nghiệp vụ tài chính hoặc thông tin khách không cần thiết.
- PROPOSED: trạng thái tác vụ nhận việc/đang dọn/hoàn thành và lịch sử công việc.

### 2.4. MANAGER — Quản lý (REQ)

- Có toàn bộ chức năng của lễ tân và buồng phòng.
- Quản lý loại phòng, phòng, giá gốc/khuyến mãi theo loại.
- Cấu hình giá ngày, qua đêm, theo giờ, check-in sớm/check-out muộn.
- Phê duyệt/từ chối thay đổi hạng thành viên.
- PROPOSED: cấu hình dịch vụ, danh mục, quản lý sửa chữa, thông tin nhân viên và ca, kiểm soát quyền cập nhật khuyến mãi, báo cáo hoạt động bộ phận.

### 2.5. WAREHOUSE_KEEPER — Thủ kho (REQ)

- Quản lý tài sản, vật tư/hàng hóa, vị trí lưu trữ và cấp phát.
- Quản lý nhập, xuất, tồn kho; in chứng từ nhập/xuất; tổng hợp ngày/tháng/quý/năm và xuất báo cáo.
- PROPOSED: thu hồi, điều chuyển, kiểm kê, điều chỉnh, thanh lý, quản lý nhà cung cấp.

### 2.6. OWNER — Chủ khách sạn (REQ)

- Thực hiện toàn bộ chức năng của lễ tân, buồng phòng, quản lý, thủ kho.
- Chọn nhóm chức năng để chuyển tới giao diện tương ứng.
- Xem mọi báo cáo, thống kê doanh thu, tồn kho, đặt phòng và trạng thái phòng.

### 2.7. Ma trận phân quyền

| Nhóm chức năng | Khách | Lễ tân | Buồng phòng | Quản lý | Thủ kho | Chủ KS |
|---|---|---|---|---|---|---|
| Đặt phòng | Có | Có | Không | Có | Không | Có |
| Sơ đồ phòng | Không | Có | Hạn chế | Có | Không | Có |
| Lịch đặt phòng, check-in/out | Không | Có | Không | Có | Không | Có |
| Cập nhật vệ sinh | Không | Có | Có | Có | Không | Có |
| Thanh toán | Không | Có | Không | Có | Không | Có |
| Quản lý website | Không | Có | Không | Có | Không | Có |
| Cấu hình giá chính | Không | Không | Không | Có | Không | Có |
| Sửa khuyến mãi | Không | Có theo quyền | Không | Có | Không | Có |
| Đề xuất nâng hạng | Không | Có | Không | Có | Không | Có |
| Duyệt nâng hạng | Không | Không | Không | Có | Không | Có |
| Quản lý kho | Không | Không | Không | Không | Có | Có |
| Báo cáo toàn hệ thống | Không | Không | Không | Theo quyền | Theo kho | Có |

PROPOSED: RBAC + permissions; kiểm tra quyền ở từng endpoint và theo đối tượng dữ liệu, không chỉ ẩn menu. Nhật ký thay đổi hạng cần lưu hạng cũ/mới, lý do, người yêu cầu, người duyệt, thời gian và trạng thái.

## 3. Danh mục phòng

### REQ

CRUD loại phòng, số phòng và thông tin loại phòng. Loại phòng có tên, mô tả, diện tích, số lượng/kích thước giường, tiện nghi (WC, điều hòa, TV...), ảnh minh họa, giá gốc, giá khuyến mãi. Giá được quản lý theo loại phòng. Ví dụ: phòng đơn, đôi, VIP; không giới hạn vào các loại ví dụ.

PROPOSED: floors, room_types, rooms, room_images, amenities; số phòng duy nhất, loại phòng ngừng sử dụng không xóa lịch sử; sức chứa tiêu chuẩn/tối đa; ảnh có thứ tự và ảnh đại diện. Giữ snapshot đơn giá tại giao dịch để thay đổi bảng giá không sửa đơn đã xác nhận, trừ khi có nghiệp vụ điều chỉnh được cho phép.

## 4. Trạng thái phòng (REQ)

Không gộp tất cả vào một cột trạng thái cố định.

### 4.1. Trạng thái theo thời gian

- AVAILABLE: còn trống trong khoảng thời gian được hỏi, là trạng thái suy ra từ lịch.
- HELD: đang giữ chỗ trong khoảng thời gian yêu cầu (5 phút để thanh toán).
- RESERVED: đã có đặt phòng được xác nhận trong khoảng thời gian.
- OCCUPIED: đã check-in, chưa check-out; phòng đang có khách.

Ví dụ phòng 101 trống từ 01/12 12:00 đến 03/12 12:00; đã đặt từ 03/12 12:00 đến 04/12 12:00; sau đó trống nếu không còn booking khác. Không thể để người khác giữ/đặt hoặc check-in trùng khoảng đã được đặt.

### 4.2. Trạng thái vật lý hiện tại

- CLEAN: sạch.
- DIRTY: bẩn.
- MAINTENANCE: đang sửa chữa, không được đặt hoặc check-in vãng lai.

Một phòng đã đặt vẫn có thể đang sạch hoặc bẩn. Phòng sạch không đồng nghĩa phòng còn trống. Trên sơ đồ cần hiển thị đồng thời hai nhóm trạng thái.

### 4.3. Trạng thái phục vụ bổ sung

Khách đang ra ngoài, yêu cầu dọn phòng; có thể bổ sung dọn gấp, đang dọn, không làm phiền (PROPOSED). Khách ra ngoài vẫn tính là đang lưu trú. Yêu cầu dọn khi có khách không được làm mất trạng thái lưu trú.

Sau check-out, phòng tự chuyển DIRTY, gửi thông báo cho buồng phòng; sau khi dọn xong thì CLEAN. Không được hủy/mất các booking tương lai.

## 5. Sơ đồ phòng và lịch đặt phòng

### 5.1. Sơ đồ phòng (REQ)

Hiển thị thẻ phòng theo tầng: số phòng, loại, trạng thái sử dụng theo thời gian xét, tình trạng vật lý, dấu hiệu khách ra ngoài/yêu cầu dọn. Nhấn phòng để xem chi tiết và các thao tác được phép: check-in/out, cập nhật trạng thái, thêm hàng hóa/dịch vụ, yêu cầu buồng phòng.

Giao diện buồng phòng tinh giản, dễ bấm trên điện thoại.

### 5.2. Booking Calendar (REQ)

Dạng bảng giống Excel/room timeline:
- Hàng dọc là các phòng, cột ngang là ngày/giờ.
- Mỗi khoảng đặt phòng hiển thị một khối màu chạy theo thời gian, phân biệt giữ chỗ, đã đặt và đang lưu trú.
- Tìm theo mã đặt phòng, tên khách, số phòng; kết hợp lọc ngày giờ, loại phòng, trạng thái.
- Nhấn vào khối để xem đơn và thao tác check-in hoặc check-out nếu đang lưu trú.

PROPOSED: cố định hàng tiêu đề và cột phòng; cuộn ngang/dọc, zoom ngày/giờ, xem ngày/tuần/tháng; thêm tìm theo số điện thoại, mã đơn chung.

### 5.3. Kiểm tra xung đột đặt phòng

Biểu diễn khoảng thời gian theo nguyên tắc [start, end) (PROPOSED); hai khoảng trùng nếu:

```java
existingStart.isBefore(requestedEnd)
    && existingEnd.isAfter(requestedStart)
```

- Check-out phải sau check-in.
- Kiểm tra tất cả giữ chỗ còn hiệu lực, đặt trước hợp lệ và lưu trú thực tế có liên quan.
- Giữ chỗ, phân bổ phòng và xác nhận booking phải kiểm tra ở backend. Tìm phòng và ghi booking phải an toàn trước concurrent requests.
- Hết hạn giữ chỗ không được tiếp tục chặn lịch; xử lý hết hạn nguyên tử khi giao dịch mới kiểm tra lịch.
- Không coi thời gian kết thúc dự kiến là khách đã rời phòng; nếu khách đang ở quá giờ phải ngăn check-in chồng thực tế và cảnh báo lễ tân.
- Có thể dùng transaction + row lock theo thứ tự cố định và PostgreSQL exclusion constraint trên khoảng thời gian các phân bổ đang chặn (PROPOSED). Thiết kế cụ thể phải xử lý hold hết hạn, hủy, thay phòng và sửa lịch.
- Hai lượt sát nhau về mặt lịch có thể không trùng nhưng vẫn phải kiểm tra vệ sinh/bàn giao; khoảng đệm dọn phòng là TBD.

## 6. Đặt phòng trực tuyến

### REQ

1. Khách chọn ngày giờ check-in/check-out, loại phòng và số lượng. Cho phép nhiều nhóm thời gian hoặc thời gian riêng từng phòng trong cùng đơn.
2. Hệ thống tìm các phòng thực tế phù hợp, còn trống trong từng khoảng, không sửa chữa.
3. Khách nhập thông tin hoặc dùng tài khoản đang đăng nhập.
4. Khi vào bước thanh toán, tạo giữ chỗ 5 phút cho toàn bộ các phòng đã phân bổ.
5. Trong 5 phút, phòng không thể bị khách khác giữ/đặt trùng khoảng lưu trú.
6. Thực hiện chuyển tiền cọc theo chính sách của khách sạn; khi đủ điều kiện thì xác nhận đơn và phát hành phiếu đặt phòng.
7. Hết hạn chưa hoàn tất xác nhận theo chính sách: giải phóng giữ chỗ; muốn đặt lại phải kiểm tra phòng lại.

Phiếu đặt phòng có mã, thông tin khách, từng phòng, từng ngày giờ đến/rời, giá dự kiến, tổng đơn, tiền cọc, số còn lại dự kiến, trạng thái. Có thể tải PDF và in giấy.

### Mã đặt phòng

REQ: có thể tìm theo mã dễ đọc theo ngày giờ đặt và số phòng, ví dụ `20200103_1200_202` (2020-01-03 12:00, phòng 202).

PROPOSED:
- Mã booking chung, ví dụ BK20200103_120000_A01.
- Mã chi tiết theo từng phòng, ví dụ 20200103_1200_101.
- Có PK nội bộ và UNIQUE cho mã; thêm hậu tố nếu cần tránh trùng. Mã không thay thế xác thực khi tra cứu thông tin khách.
- Booking và booking_room có trạng thái độc lập; các trạng thái có thể là HELD, PENDING_DEPOSIT, CONFIRMED, CHECKED_IN, CHECKED_OUT, CANCELLED, EXPIRED, NO_SHOW.
- Trạng thái booking chung suy ra/tổng hợp từ các phòng thành phần; lưu riêng trạng thái tài chính. Không coi booking chung là đã check-out nếu còn phòng đang ở.

TBD: tỷ lệ cọc, cách xác minh, thời hạn giữ phòng khi khách không đến, hoàn cọc, callback đến sau 5 phút. Không xác nhận trùng phòng chỉ vì nhận tiền muộn; lưu giao dịch và chuyển xử lý ngoại lệ/hoàn tiền theo chính sách được duyệt.

## 7. Check-in

### 7.1. Khách đã đặt (REQ)

Lễ tân tra cứu booking, đối chiếu khách/cọc, kiểm tra phòng và tình trạng sử dụng thực tế, ghi nhận giờ check-in thực tế. Check-in từng phòng trong đơn độc lập. Nếu giờ đến khác lịch, kiểm tra lịch trước khi mở rộng khoảng sử dụng và áp dụng giá/phụ phí phù hợp.

### 7.2. Khách vãng lai (REQ)

- Chọn check-in vãng lai; check-in dự kiến mặc định là thời điểm hiện tại, có thể chỉnh nhưng không được chọn quá khứ; nhập check-out.
- Lọc theo loại và số lượng phòng, không trùng lịch, không có khách đang ở, không sửa chữa.
- Nếu check-in dự kiến cách hiện tại dưới 30 phút: chỉ chấp nhận CLEAN.
- Nếu check-in dự kiến từ 30 phút trở lên: có thể chọn CLEAN hoặc DIRTY; chọn DIRTY phải gửi yêu cầu dọn gấp kèm giờ dự kiến khách đến.
- Không thực hiện bàn giao/check-in thực tế vào phòng bẩn hoặc còn khách.
- Mốc đúng 30 phút được xếp vào nhóm từ 30 phút trở lên theo cách diễn đạt của yêu cầu.
- Tách giờ check-in/out dự kiến và giờ thực tế; không ghi đè lịch sử.

## 8. Check-out và hóa đơn (REQ)

Hỗ trợ check-out theo phòng hoặc nhiều phòng trong cùng đoàn; từng phòng có thể check-out khác giờ. Cho phép tính tiền theo phòng và tổng hợp bill đoàn.

Màn hình checkout hai vùng:
- Trái: danh sách các phòng của đơn/đoàn.
- Phải: khoản phí phòng đang chọn; thêm hàng hóa, dịch vụ, phụ phí, hiển thị số lượng, đơn giá, thành tiền.
- Khi in bill, từng phòng là dòng chính; hàng hóa/dịch vụ tương ứng hiển thị bên dưới, thụt lề và chữ nghiêng.
- Ghi nhận check-out thực tế, giải phóng lượt lưu trú, tự chuyển DIRTY, tạo thông báo dọn.
- Kết toán tiền phòng, check-in sớm, check-out trễ, hàng hóa, dịch vụ, khuyến mãi và ưu đãi thành viên; trừ tiền đã cọc/trả trước.

Ví dụ đoàn 101, 102, 201:
- Phòng 101: tiền phòng 450.000; nước suối x2 20.000; giặt áo thun x3 15.000.
- Phòng 102: tiền phòng 650.000; Coca-Cola x2 30.000.
- Phòng 201: tiền phòng 450.000; mì gói x1 20.000.
- Tạm tính 1.635.000; Super VIP giảm 163.500; tổng 1.471.500; đã cọc 500.000; còn 971.500.

PROPOSED: thanh toán tiền mặt/chuyển khoản/QR, nhiều giao dịch trên một hóa đơn, hỗ trợ chia/gộp hóa đơn có đối chiếu tiền cọc, in PDF. Lưu từng payment/refund độc lập, idempotency key, reference bên thanh toán, người tiếp nhận. Phân biệt bill nội bộ với hóa đơn điện tử chính thức (tích hợp nếu được yêu cầu). Khoản đã quyết toán không sửa/xóa tùy tiện; điều chỉnh có vết kiểm toán.

## 9. Bộ máy tính giá (REQ)

### 9.1. Cấu hình bảng giá theo loại phòng

- Giá gốc và khuyến mãi cho từng hình thức lưu trú.
- Giá ngày: có giờ check-in tiêu chuẩn và giờ check-out tiêu chuẩn, ví dụ 14:00 ngày đến – 12:00 ngày rời.
- Giá qua đêm: cấu hình khung giờ và đơn giá riêng; có tùy chọn tính qua đêm như giá ngày.
- Giá theo giờ, phụ phí in sớm, phụ phí out muộn.
- Với giá theo giờ và mỗi loại phụ phí: nhập đơn giá giờ đầu và giá mỗi giờ tiếp theo.
- Không viết cứng ví dụ 14:00, 12:00 hay 50.000 vào logic.
- PROPOSED: bộ giá có hiệu lực theo thời gian, lịch sử phiên bản, snapshot giá trên booking/bill, breakdown nguồn giá và khuyến mãi.

### 9.2. Làm tròn và tính phụ phí

Làm tròn số giờ tới số nguyên gần nhất; đúng 30 phút làm tròn lên (quy ước triển khai). Cho thời lượng không âm:

```text
roundedHours = floor((durationMinutes + 30) / 60)
fee = roundedHours == 0 ? 0 : firstHourPrice + (roundedHours - 1) * nextHourPrice
```

Hoặc tính chính xác theo giây nếu hệ thống lưu timestamp đến giây. Không dùng sai số floating-point cho tiền.

Ví dụ: giờ đầu 50.000, giờ tiếp theo 10.000:
- 2h10 => 2 giờ => 60.000.
- 2h40 => 3 giờ => 70.000.
- 3h => 70.000.
- 20 phút => 0 giờ => 0đ theo quy tắc làm tròn hiện tại.

Tính hai khoản riêng biệt:
- earlyMinutes = max(0, giờ nhận phòng tiêu chuẩn theo ngày liên quan - giờ check-in thực tế).
- lateMinutes = max(0, giờ check-out thực tế - giờ trả phòng tiêu chuẩn theo ngày liên quan).
- earlyFee = tính theo cấu hình in sớm; lateFee = tính theo cấu hình out trễ.
- Ví dụ in sớm 1 giờ, out trễ 1 giờ, cùng giá giờ đầu 50.000 => 100.000, KHÔNG cộng thành 2 giờ rồi tính 60.000.

Giá ở giờ có cấu trúc firstHourPrice/nextHourPrice tương tự; ví dụ 80.000 giờ đầu, 30.000 mỗi giờ tiếp => 3 giờ 140.000. Mức tối thiểu, ngưỡng giá ngày và lựa chọn gói là TBD.

### 9.3. Trình tự tính tiền

1. Tiền thuê phòng theo loại/gói/đơn giá áp dụng, đã tính khuyến mãi phòng.
2. Cộng phụ phí check-in sớm và check-out muộn độc lập.
3. Cộng hàng hóa, dịch vụ và các khoản phí đã được cấu hình.
4. Giảm tổng bill theo hạng thành viên (ví dụ Super VIP 10%).
5. Trừ các khoản đã cọc/thanh toán trước hợp lệ.
6. Xác định còn phải thu/hoàn theo chính sách.

Ví dụ phòng 500.000 giảm còn 450.000, Super VIP giảm thêm 45.000 => 405.000.

TBD: phân loại thuê giờ/ngày/đêm khi vượt khung, qua nhiều ngày, vượt giá ngày, thay đổi thời gian và giá, làm tròn tiền, chính sách thuế/giảm giá ngoại lệ. Không tự chọn một thuật toán tính số ngày/đêm cho mọi tình huống khi chưa được xác nhận.

## 10. Dịch vụ linh hoạt (REQ)

CRUD loại dịch vụ. Mỗi dịch vụ chọn một trong hai cách tính:
- Đơn giá chung: nhập đơn giá + đơn vị (kg, ngày, giờ, lượt...), ví dụ giặt ủi 20.000/kg.
- Đơn giá theo danh mục con: cấu hình từng mục, đơn vị, đơn giá. Ví dụ áo thun 5.000/cái, sơ mi 10.000/cái, sơ mi trắng 15.000/cái.

Ví dụ thuê xe: cùng giá cho mọi xe hoặc theo xe số/xe ga/xe điện, với đơn vị thuê được cấu hình. Không giới hạn vào hai loại dịch vụ này.

Lễ tân nhấn phòng -> thêm dịch vụ -> chọn dịch vụ -> mục con nếu cần -> nhập số lượng/khối lượng -> tính và lưu cho lượt lưu trú. Có thể nhập từ trước lúc checkout (vd giặt đồ tối, lấy sáng hôm sau). Khi checkout tự tổng hợp. Lưu tên, đơn vị, số lượng, đơn giá snapshot, người ghi nhận, thời điểm. Hỗ trợ số lượng thập phân nếu tính theo kg.

## 11. Hàng hóa bán cho khách (REQ)

CRUD danh mục hàng hóa như nước suối, bia, nước ngọt, mì gói, bao cao su, thuốc lá, bút, giấy... (tùy khách sạn). Quản lý mã, tên, đơn vị, đơn giá và liên kết với kho. Lễ tân thêm vào từng phòng trong thời gian lưu trú hoặc lúc kiểm tra checkout; tự đưa vào bill.

PROPOSED: các dòng bán phải có snapshot giá; ghi nhận hàng đã tiêu thụ vào tồn kho đúng vị trí, khi sửa/hủy tạo giao dịch đảo/điều chỉnh có lịch sử thay vì trừ kho nhiều lần.

## 12. Kho và tài sản

### 12.1. REQ

- Tài sản: TV, remote, tủ lạnh, máy lạnh, bàn ghế, giường, chăn ga nệm...; quản lý danh mục và vị trí.
- Hàng hóa/vật tư: nước suối, bia, nước ngọt, mì, bao cao su, thuốc lá, bút, giấy...; quản lý tồn và vị trí.
- Quản lý nhập kho, xuất kho/cấp phát; in phiếu nhập/xuất.
- Tổng kết xuất nhập theo ngày/tháng/quý/năm, báo cáo tồn kho, xuất báo cáo.

### 12.2. PROPOSED

- Phân biệt tài sản quản lý riêng theo mã/serial và tài sản số lượng (như chăn, ga).
- Theo dõi tình trạng, ngày nhập, giá trị, vị trí hiện tại, lịch sử điều chuyển, bảo trì, thanh lý.
- Kho, phòng và bộ phận là các vị trí có thể quản lý.
- Mã hàng, đơn vị, giá nhập/bán, hạn sử dụng nếu có, tồn tối thiểu, nhà cung cấp.
- Các chứng từ nhập, xuất, điều chuyển, thu hồi, tiêu thụ, kiểm kê, điều chỉnh; lưu actor, thời gian, lý do, các dòng và nguồn/đích.
- Không âm kho nếu chưa có chính sách cho phép; kiểm soát concurrency.
- Ví dụ: kho 100 chai -> cấp 10 chai phòng 101 => kho 90, phòng 10, tổng 100. Khách dùng 2 chai => kho 90, phòng 8, tổng 98; bill thêm 2 chai. Không trừ kho chính lần nữa.
- Báo cáo theo loại, vị trí, thời gian; tài sản theo phòng/tình trạng; hàng sắp hết/hết hạn; chênh lệch kiểm kê; xuất Excel/PDF.

## 13. Nhân viên, ca làm việc, doanh thu

### REQ

Lễ tân xem/cập nhật thông tin cá nhân, xem doanh thu cá nhân, tổng kết doanh thu cuối ca. Chủ khách sạn xem thống kê toàn bộ.

### PROPOSED

- Hồ sơ: mã, tên, liên hệ, bộ phận, chức vụ, ngày vào làm, tài khoản, trạng thái. Không cho nhân viên tự sửa role/hạng hoặc thông tin cần phê duyệt.
- Ca: loại ca, lịch phân công, mở ca/kết ca, người tiếp nhận, bàn giao và chênh lệch.
- Sổ giao dịch ca: tiền mặt/chuyển khoản, đặt cọc, thanh toán, hoàn tiền, người thực hiện. Phân biệt doanh thu với tiền thực thu; cọc không được tính lại như doanh thu khi quyết toán.
- Thống kê số giao dịch, số lượt check-in/out, phòng đã dọn, lịch sử công việc.
- TBD: chấm công, lương, chi phí/lợi nhuận có thuộc phạm vi không.

## 14. Website và thông báo

REQ: lễ tân quản lý bài viết, nội dung, hình ảnh phòng và khuyến mãi theo quyền. Website public chỉ công bố dữ liệu được phép.

REQ: buồng phòng nhận thông báo realtime khi phòng bẩn mới hoặc cần dọn theo yêu cầu.
PROPOSED: thông báo đơn/cọc mới, sắp check-in/out, phòng đã dọn, yêu cầu nâng hạng, hàng tồn thấp, sự cố. Lưu thông báo, người nhận, đã đọc/chưa đọc; phân quyền theo bộ phận; cập nhật qua WebSocket, cân nhắc Web Push nếu cần nhận khi đóng trang.

## 15. Dashboard, thống kê

REQ: chủ khách sạn xem đầy đủ doanh thu, đặt phòng, tình trạng phòng, kho; báo cáo xuất nhập tồn theo kỳ.
PROPOSED:
- Doanh thu phòng, dịch vụ, hàng hóa; theo phòng/loại/phương thức/ca/hạng thành viên; giảm giá, cọc, hoàn tiền, phải thu.
- Lượt đặt, check-in/out, hủy, no-show, khách vãng lai, khách quay lại.
- Công suất sử dụng theo khoảng thời gian, có định nghĩa rõ mẫu số và cách xử lý phòng sửa chữa; khi đếm hiện tại không cộng chồng trạng thái vệ sinh và trạng thái thời gian.
- Thời gian lưu trú trung bình, mức độ phổ biến loại phòng, thời điểm nhu cầu cao.
- Dashboard chọn thời gian, biểu đồ, lọc theo bộ phận, export Excel/PDF theo quyền.

## 16. Mô hình dữ liệu sơ bộ (PROPOSED)

Chỉ là nhóm entity để thiết kế ERD; không yêu cầu tạo đúng mọi tên bảng trước khi khảo sát/thiết kế.

| Nhóm | Bảng/Entity gợi ý |
|---|---|
| Auth/RBAC | users, roles, permissions, user_roles, role_permissions |
| Nhân viên | employees, shifts, work_schedules, shift_sessions |
| Khách | customers, membership_levels, membership_requests |
| Danh mục phòng | floors, room_types, rooms, room_images, amenities, room_amenities |
| Phòng vật lý | room_status_history, housekeeping_tasks, maintenance_records |
| Đặt phòng | bookings, booking_rooms, booking_holds, booking_guests |
| Lưu trú | stays, stay_guests, stay_status_history |
| Định giá | rate_plans, room_rates, pricing_rules, promotions |
| Dịch vụ | services, service_items, service_prices, stay_services |
| Hàng hóa | products, product_categories, stay_products |
| Tài chính | invoices, invoice_items, payments, refunds, payment_allocations |
| Tài sản | assets, asset_categories, asset_movements |
| Kho | warehouses, locations, stock_balances, stock_transactions, stock_transaction_details |
| CMS | posts, banners, media_files |
| Hệ thống | notifications, system_settings, audit_logs |

Quan hệ cốt lõi:
- Customer (có thể không liên kết User) 1:N Booking. Booking cần lưu thông tin liên hệ tại thời điểm đặt.
- Booking 1:N BookingRoom; BookingRoom N:1 Room, N:1 RoomType (snapshot theo thiết kế).
- BookingRoom có scheduled_check_in/out riêng; Stay có actual_check_in/out riêng.
- Stay 1:N hàng hóa/dịch vụ/phụ phí; hóa đơn có thể gộp nhiều Stay hoặc thanh toán riêng, bảo đảm mỗi khoản không bị tính hai lần.
- Booking/Hóa đơn có thể có nhiều giao dịch tài chính; có cơ chế phân bổ/đối chiếu cọc.
- Tách lịch đặt phòng khỏi trạng thái vật lý và tác vụ buồng phòng.

## 17. Yêu cầu kỹ thuật, bảo mật và vận hành (PROPOSED)

- Mọi ghi tiền dùng BigDecimal (Java), NUMERIC (PostgreSQL) với scale phù hợp; không dùng float/double để cộng tiền. Định nghĩa quy tắc làm tròn.
- Lưu timestamp có múi giờ nhất quán (UTC tại storage nếu phù hợp), hiển thị/định giá theo Asia/Ho_Chi_Minh.
- Transaction và ràng buộc DB cho phân bổ phòng, tài chính, kho. Khóa đồng thời hoặc versioning ở những nơi cần thiết.
- Xác thực server-side, hash mật khẩu, kiểm soát session/token, Google OIDC chính thống, rate limit, chống SQL injection/XSS/CSRF tùy cơ chế xác thực, CORS có giới hạn.
- Bảo vệ thông tin khách lưu trú; audit log cho giao dịch quan trọng, hạn chế truy cập logs.
- Truy vấn có phân trang/indices, ảnh tối ưu. Kiểm tra upload file và quyền đọc.
- Backup PostgreSQL và ảnh/file định kỳ sang vị trí khác, thử restore; tự khởi động lại dịch vụ khi server restart; không mở DB trực tiếp ra Internet.
- Home Server RAM 8GB, Intel gen 8 theo thông tin đã có; khảo sát CPU/RAM/dung lượng thực tế trước khi cấu hình. Đảm bảo không chiếm tài nguyên hoặc làm gián đoạn dự án PersonalHub.
- Có môi trường dev/test riêng, migration an toàn, seed giả lập; không seed vào production. Phương án vận hành tạm khi mất điện/mạng cần được chủ dự án thống nhất.

## 18. Tiêu chí nghiệm thu trọng yếu

| ID | Kịch bản | Kết quả mong muốn |
|---|---|---|
| AC-01 | Guest không đăng nhập đặt 3 phòng có ngày giờ khác nhau | Một booking chung, 3 chi tiết độc lập, có phiếu |
| AC-02 | Hai khách đồng thời đặt cùng phòng và khoảng | Chỉ một lượt giữ/đặt hợp lệ; không overbooking |
| AC-03 | Hai khoảng [A,B), [B,C) không chồng nhau | Không xung đột lịch; vẫn kiểm tra dọn phòng/bàn giao |
| AC-04 | Giữ chỗ chưa thanh toán quá 5 phút | Giữ chỗ hết hiệu lực và có thể đặt lại; không tự xác nhận muộn gây trùng |
| AC-05 | Phòng bẩn, khách vãng lai check-in sau 20 phút | Không được chọn |
| AC-06 | Phòng bẩn, khách vãng lai check-in sau đúng 30 phút | Có thể chọn nếu đủ điều kiện khác; thông báo dọn gấp |
| AC-07 | Phòng sạch đang sửa chữa/không phục vụ | Không thể đặt hoặc check-in; trạng thái sửa chữa ưu tiên chặn |
| AC-08 | Khách đang ra ngoài | Phòng vẫn occupied |
| AC-09 | Checkout phòng 101 trong đoàn 3 phòng | 101 chuyển bẩn, 2 phòng còn lại không thay đổi; thông báo cho buồng phòng |
| AC-10 | Phí sớm 2h10; giờ đầu 50k, tiếp theo 10k | 60k |
| AC-11 | Phí sớm 2h40 với cấu hình trên | 70k |
| AC-12 | In sớm 1 giờ, out trễ 1 giờ | 100k, không phải 60k |
| AC-13 | Giá gốc 500k, KM 450k, Super VIP 10% | 405k trước cọc |
| AC-14 | Giặt 3 áo thun 5k và 2 sơ mi 10k | 35k, gắn vào đúng lượt lưu trú |
| AC-15 | Checkout đoàn 101/102/201 | Tổng hợp đúng; in hàng/dịch vụ thụt lề, nghiêng dưới phòng tương ứng |
| AC-16 | Lễ tân gửi nâng hạng, chưa được duyệt | Hạng và mức ưu đãi chưa đổi |
| AC-17 | Quản lý duyệt nâng hạng hợp lệ | Cập nhật hạng và audit |
| AC-18 | Kho 100 chai, chuyển 10 cho phòng, khách dùng 2 | Tổng tồn 98; bill 2 chai; không trừ kép |
| AC-19 | Sửa bảng giá sau booking xác nhận | Booking đã chốt giữ giá snapshot theo chính sách |
| AC-20 | Chủ KS đổi sang màn hình thủ kho | Không đăng nhập lại, vẫn xác thực đúng quyền |
| AC-21 | Nhân viên buồng phòng gọi API thanh toán/kho | Từ chối truy cập trái quyền |
| AC-22 | Callback thanh toán lặp | Không ghi nhận tiền trùng |
| AC-23 | Khách đã check-in, quá giờ dự kiến vẫn chưa trả phòng | Không cho khách mới check-in vào phòng thực tế còn khách |

## 19. Những chính sách cần xác nhận (TBD)

Codex không tự hard-code các câu trả lời dưới đây.

1. Tiền cọc đặt online: cố định, tỷ lệ, theo phòng hay theo booking? Giá trị/mức tối thiểu?
2. Thanh toán cọc: chuyển khoản xác minh thủ công hay callback tự động? Nếu tiền đến muộn sau hold 5 phút thì xử lý thế nào?
3. Chính sách hủy, hoàn cọc, no-show; thời hạn khách đến, xử lý hủy một phòng trong đoàn.
4. Khi khách đến sớm/rời muộn vượt lịch: thay đổi booking, phụ phí, cách tránh ảnh hưởng khách đã đặt tiếp theo.
5. Đổi phòng/đổi loại, gia hạn/rút ngắn, chênh lệch đơn giá, điều chỉnh tiền cọc.
6. Cách phân biệt thuê giờ, qua đêm và ngày; ưu tiên khi khung giờ giao nhau; tính nhiều ngày và qua giai đoạn giá khác nhau.
7. Khi phụ phí hoặc giá giờ vượt giá ngày: giữ nguyên, giới hạn hay chuyển gói? Giá tối thiểu cho lượt dưới 30 phút?
8. Khoảng đệm dọn phòng giữa các khách; lịch sửa chữa theo thời gian có cần hỗ trợ không?
9. Chính sách khuyến mãi theo ngày, voucher, phạm vi giảm thành viên (mặc định tổng bill theo yêu cầu), thứ tự giảm, làm tròn tiền, snapshot hạng thành viên.
10. Thuế/phụ thu và phạm vi hóa đơn điện tử.
11. Tách/gộp thanh toán, phân bổ cọc, hoàn tiền, xử lý bill sau checkout và sửa/hủy giao dịch.
12. Mức quyền lễ tân chỉnh giá KM, quyền chuyển phòng, quyền hủy đơn và hoàn tiền; có cần người duyệt không?
13. Thông tin khách lưu trú, giấy tờ, lưu trữ và quyền truy cập.
14. Nhân sự có bao gồm chấm công/lương? Báo cáo có bao gồm công nợ, chi phí, lợi nhuận?
15. Hạn chế tồn kho âm, cách cấp hàng cho phòng, kiểm kê, giá vốn và quyền xử lý chênh lệch.
16. Cấu hình thực tế máy chủ, DNS, tunnel, database, in ấn khổ giấy và backup.

## 20. Lộ trình phát triển (PROPOSED)

1. Khảo sát repo và Home Server; xác nhận chính sách TBD quan trọng; chốt kiến trúc, ERD, state machine, API, thiết kế giao diện.
2. Khởi tạo Spring Boot/React/PostgreSQL, migration, dev/test, auth, RBAC, hồ sơ.
3. Loại phòng, phòng/tầng, trạng thái, sơ đồ; xây bộ máy kiểm tra lịch + giữ chỗ và bộ máy tính giá, kiểm thử concurrency/giá.
4. Booking, lịch dạng Excel, check-in khách đã đặt/vãng lai, checkout và buồng phòng.
5. Dịch vụ/hàng hóa, hóa đơn, tiền cọc, thanh toán, in bill, hạng thành viên và luồng duyệt.
6. Website khách hàng, đặt trực tuyến, Google SSO, tích hợp cọc, nội dung/ảnh/khuyến mãi.
7. Kho, tài sản, vị trí, xuất/nhập/tồn và liên kết sử dụng hàng hóa.
8. Ca làm việc, bàn giao, doanh thu cá nhân, thống kê.
9. Dashboard, báo cáo, export, audit, bảo mật, kiểm thử end-to-end và triển khai sau khi được duyệt.

## 21. Kết luận

14 phân hệ nghiệp vụ: Auth/RBAC; khách hàng/hạng thành viên; phòng; giá/khuyến mãi; booking online; sơ đồ/lịch phòng; lễ tân/lưu trú; buồng phòng; dịch vụ/hàng hóa; hóa đơn/thanh toán; kho/tài sản; nhân viên/ca; CMS; dashboard/báo cáo.

Ưu tiên tính đúng của ba lõi: (1) availability theo khoảng thời gian, chống trùng và check-in thực tế; (2) tính giá có cấu hình; (3) nhiều phòng trên một booking có lịch, dịch vụ và thanh toán độc lập. Mọi phần khác phải tích hợp với ba lõi đó.

--- 
Hết tài liệu. Khi được yêu cầu bắt đầu xây dựng, hãy trình bày những gì đã hiểu, phạm vi triển khai, các câu hỏi còn mở và kế hoạch có thể kiểm thử trước khi thực hiện thay đổi có ảnh hưởng lớn.
