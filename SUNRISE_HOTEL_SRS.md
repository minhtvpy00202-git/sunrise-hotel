# SUNRISE HOTEL — Đặc tả yêu cầu phần mềm (SRS)

- Phiên bản: 1.1 — bổ sung quyết định nghiệp vụ ngày 21/12/2026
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

Phiếu đặt phòng có mã, thông tin khách, từng phòng, từng ngày giờ đến/rời, số lượng và đơn giá theo báo giá đã lưu, giá dự kiến, tổng đơn, tiền cọc, số còn lại dự kiến, trạng thái. Có thể tải PDF và in giấy.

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

### 12.2. Quản lý kho hàng bán

- Thủ kho và chủ khách sạn truy cập Quản lý kho. Danh mục kho bán hàng nằm trong phân hệ này và dùng chung với danh sách hàng hóa, dịch vụ của lễ tân.
- Quản lý đơn vị tính, nhà cung cấp, nhãn hiệu và loại hàng. Hàng hóa và dịch vụ có thể bật/tắt bán. Chỉ xóa hàng hóa khỏi danh mục sau khi đã xuất hết tồn. Phiếu cũ giữ thông tin tại thời điểm lập.
- Tab Hàng hóa cho khai báo tên, loại hàng, nhãn hiệu và đơn vị tính trước, với tồn bằng 0 và chưa mở bán. Tab Phiếu nhập / xuất dùng để lập chứng từ cho các mặt hàng đã khai báo. Mỗi phiếu nhập hoặc xuất ghi một hoặc nhiều dòng hàng, số lượng từng dòng, thời điểm và tài khoản lập phiếu. Toàn bộ dòng hàng được lưu và cập nhật tồn trong cùng một giao dịch. Phiếu nhập ghi nhà cung cấp, đơn giá sau thuế và thuế suất nếu có. Phiếu xuất chọn người nhận từ tài khoản đang hoạt động của lễ tân, buồng phòng, quản lý hoặc chủ. Với hàng bán theo phòng, nút Xuất đủ ngưỡng điền số lượng bằng ngưỡng trừ tồn thực tế, tối thiểu 0, và kiểm tra lại khi lưu. Phiếu bắt buộc chọn phòng nhận với hàng bán theo phòng và chặn số lượng vượt tồn kho chính. Vật tư vận hành xuất để sử dụng nội bộ. Hàng sản xuất có danh sách riêng. Khi lập phiếu, hàng chuyển từ kho chính sang tồn của phòng theo FIFO. Khi lễ tân ghi nhận khách sử dụng, hàng được trừ từ tồn phòng theo FIFO và tính vào bảng kê lưu trú. Nhập thêm dùng dòng hàng hiện có.
- Nhà cung cấp có địa chỉ và điện thoại. Điện thoại bắt đầu bằng 0 và tối đa 11 chữ số. Lọc danh mục hàng theo nhà cung cấp từng nhập, nhãn hiệu và loại hàng.
- Giá nhập lấy từ chứng từ nhập. Giá bán hàng hóa do chủ khách sạn đặt, được chụp tại lúc ghi nhận hàng khách sử dụng để tính tiền và ghi nhận doanh thu.
- Lễ tân và chủ khách sạn có bảng kiểm hàng theo phòng. Mỗi mặt hàng bán theo phòng có thể thiết lập ngưỡng tồn trong đơn vị tồn cơ sở. Hàng dưới ngưỡng được đánh dấu, kể cả khi tồn bằng 0.
- Phiếu tồn kho chụp lại số lượng của mọi mặt hàng còn tồn tại thời điểm bấm in hoặc lưu PDF. Phiếu ghi thời điểm và tài khoản xuất phiếu. Có thể xem và in tồn kho chính, toàn bộ phòng hoặc một phòng cụ thể. Phiếu nhập, xuất dùng cùng bố cục chứng từ khi lập, xem và in.

### 12.3. PROPOSED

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
- Phiên đăng nhập có thời hạn tối đa 12 giờ từ lúc đăng nhập. Nếu phiên không còn hợp lệ, hiển thị thông báo và đưa người dùng về trang chủ khi bấm OK.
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


## 22. Quyết định nghiệp vụ bổ sung ngày 21/12/2026 (REQ)

Các quyết định tại mục này cập nhật và được ưu tiên khi có khác biệt với REQ, PROPOSED hoặc TBD ở các mục trước. Những chính sách chưa được quyết định rõ vẫn là TBD. Chỉ cập nhật tài liệu; thiết kế và kế hoạch cần được chủ dự án thống nhất trước khi viết code.

### 22.1. Chính sách cọc và payOS

- Chủ khách sạn cấu hình bật/tắt bắt buộc cọc và phương thức tính: tổng giá một đêm của tất cả phòng trong đơn (không phụ thuộc số đêm); phần trăm tổng bill có mức tối thiểu/tối đa; hoặc số tiền cố định tùy nhập.
- Cơ sở tính cọc dùng giá sau giảm. Ví dụ phòng 500.000 giảm 50.000 còn 450.000, hai đêm 900.000, Super VIP giảm 10% còn 810.000, cọc 10% là 81.000 nhưng min 100.000 thì yêu cầu cọc 100.000.
- Tích hợp payOS tạo QR, đối chiếu đơn và số tiền thực nhận. Với bắt buộc cọc, nhận tổng tiền >= mức yêu cầu thì xác nhận ngay nếu phân bổ phòng còn hợp lệ.
- Hold 5 phút. Hết hạn, giao diện tự chuyển sang trang hết thời gian, bỏ QR; backend giải phóng hold. Không xác nhận trùng phòng khi tiền đến muộn.
- Chuyển thiếu: tạo QR cho số còn thiếu. Nếu phòng đã được khách khác cọc hợp lệ trước khi khách chuyển đủ, thông báo do chậm thanh toán và cung cấp số điện thoại khách sạn để nhận lại tiền.
- Chuyển sau hạn 5 phút: hiển thị số điện thoại liên hệ nhận lại tiền. Chuyển dư: ghi nhận cọc bằng toàn bộ tiền thực nhận.
- Các lần chuyển bổ sung phải đối chiếu tổng tiền, không ghi trùng callback.
- TBD: thời hạn giữ chỗ khi chuyển thiếu, booking khi tắt bắt buộc cọc, cơ sở một đêm cho thuê giờ/ngày, trường hợp min cọc vượt tổng bill và việc hoàn tiền tự động/thủ công.

### 22.2. Hủy, no-show và hoàn cọc

- Được hủy từ đúng 24 giờ trước giờ check-in trở về trước. Hủy từ đúng 24 giờ đến dưới 48 giờ trước check-in mất cọc. Hủy từ đúng 48 giờ trở về trước được hoàn cọc.
- Hủy riêng phòng: được hủy từ đúng 24 giờ trước check-in trở về trước, giữ nguyên cọc của đơn.
- Sau giờ check-in hẹn + 2 giờ, hệ thống cảnh báo lễ tân. Lễ tân liên hệ khách để gia hạn giờ đến hoặc hủy khi không liên lạc được/khách xác nhận hủy; ghi vào danh sách phòng hủy, lý do khách không đến.
- Khi hủy do no-show, chọn không hoàn hoặc hoàn số tiền nhập với điều kiện > 0 và <= tiền cọc. Phần cọc không hoàn ghi nhận doanh thu. Ví dụ cọc 500.000, hoàn 300.000 thì doanh thu 200.000.
- Quyền hủy/đổi phòng: lễ tân, quản lý, chủ. Quyền thực hiện hoàn tiền: quản lý/chủ; luồng lễ tân đề nghị hoàn cần tuân thủ quyền này.
- TBD: mốc áp dụng khi hủy toàn đơn có các phòng khác lịch.

### 22.3. Sửa lịch và đổi phòng

- Lễ tân/quản lý/chủ được gia hạn, rút ngắn. Nếu phòng hiện tại trống thì gia hạn; nếu vướng booking khác thì gợi ý phòng trống phù hợp, ưu tiên cùng loại/cùng giá. Rút ngắn không tính phí rút ngắn.
- Sửa do lễ tân cần quản lý/chủ duyệt. Lịch mới vẫn được giữ trong thời gian chờ duyệt, lễ tân có thể bàn giao phòng ngay. Phần tài chính thay đổi chưa ghi nhận doanh thu cho đến khi duyệt, kể cả đã thu tiền; vẫn lưu giao dịch tiền thực tế để đối chiếu.
- Mục đích duyệt là kiểm soát doanh thu và gian lận; cần giữ dữ liệu trước/sau và người thực hiện.
- Đổi phòng yêu cầu phòng mới sạch, trống, không xung đột booking. Tính phòng cũ, không tính checkout muộn, rồi check-in phòng mới. Bill ghi riêng giá từng chặng phòng.
- Mỗi lần đổi: dưới 30 phút miễn tiền phòng cũ; đúng 30 phút đến dưới 5 giờ tính giá giờ; từ 5 giờ áp dụng ngưỡng chuyển giá ngày/đêm do chủ cấu hình toàn khách sạn. Thời gian miễn phí xét riêng từng lần đổi.
- Khách checkout thông thường sau khi đã check-in phải trả ít nhất một giờ, kể cả chỉ ở 10 phút. Miễn phí phòng cũ khi đổi dưới 30 phút là quy tắc riêng của đổi phòng.
- Chủ cấu hình giờ check-in/out chuẩn, ngưỡng giờ/ngày/đêm toàn khách sạn; ngoài giờ chuẩn tính phụ thu theo cấu hình.
- Không có khoảng đệm giữa lượt; được đặt phòng bẩn online nhưng bàn giao thực tế vẫn cần sạch. Không yêu cầu lịch bảo trì tương lai.

### 22.4. Giá, giảm giá, VAT và bill

- Giá có thể khai báo đã/chưa VAT. Chủ/quản lý cấu hình VAT theo loại hàng hóa; bill thể hiện VAT. Ví dụ cấu hình giá phòng có lựa chọn đã/chưa thuế. Không tích hợp hóa đơn điện tử.
- Mọi giảm giá tính trên giá sau thuế. Ví dụ giá 500.000 + VAT 10% = 550.000, giảm 10% là 55.000.
- Tổng tiền sau giảm đợt là cơ sở giảm theo hạng. Giảm đợt và giảm hạng đều hỗ trợ số tiền cố định hoặc phần trăm; giới hạn giảm tối đa bằng tổng bill.
- Chủ cấu hình ưu đãi hạng và giảm đợt. Giảm đợt do lễ tân/quản lý cài cần chủ duyệt.
- Tiền hiển thị dấu chấm phân cách nghìn, không phần thập phân, làm tròn đến đồng, ví dụ 1.052.269 đồng. TBD: xử lý đúng nửa đồng và phân bổ giảm/VAT giữa các dòng.
- Bill linh hoạt tách/gộp. Gộp tạo bill loại GỘP, cộng cọc và quyết toán bình thường. Bill nguồn được giữ đối chiếu, không ghi nhận doanh thu lần nữa.
- Tách tạo bill loại TÁCH; cọc giữ ở bill gốc. Nếu cọc bill gốc vượt tiền phòng, ghi nhận hoàn tiền/doanh thu âm theo yêu cầu. Giữ các bill cũ để xem/đối chiếu, bảo đảm không ghi nhận trùng.
- Bill đã chốt sửa sai phải quản lý/chủ duyệt. Trong lúc chờ, báo cáo dùng bill cũ đã duyệt; bản sửa treo chờ duyệt.
- Doanh thu cá nhân theo phòng do tài khoản checkout. Đoàn trả riêng từng phòng thì ghi cho từng người checkout tương ứng. Điều chỉnh được duyệt dòng/phòng nào cập nhật doanh thu của nhân viên checkout phòng đó.
- Báo cáo doanh thu theo ngày, tuần, tháng, quý, năm; phân biệt doanh thu, thu tiền, cọc và hoàn tiền.

### 22.5. Khách lưu trú và quyền

- Mỗi phòng phải có ít nhất một khách lưu trú. Điện thoại không bắt buộc.
- Bốn loại check-in: khách Việt Nam, trẻ em Việt Nam, khách nước ngoài, trẻ em nước ngoài.
- Khách VN: họ tên, giới tính, CCCD, ngày sinh, địa chỉ thường trú.
- Trẻ em VN: tên, ngày sinh, nơi ở.
- Khách nước ngoài: số hộ chiếu, full name, giới tính, ngày sinh, quốc tịch. Trẻ em nước ngoài cũng phải có hộ chiếu. TBD: xác nhận đầy đủ các trường còn lại của trẻ em nước ngoài.
- Các tài khoản trừ buồng phòng/thủ kho được xem thông tin khách theo phạm vi dữ liệu được phép; TBD quyền khách hàng chỉ truy cập dữ liệu của mình.
- Thủ kho sửa kho. Xóa hàng/tài sản cần chủ duyệt; bảo toàn lịch sử giao dịch. Hư hỏng chuyển trạng thái hư hỏng và thông báo các tài khoản khác.

### 22.6. Chấm công và lương

- Chủ cấu hình nhiều ca cho từng nhân viên và công chuẩn tháng riêng từng người. Ví dụ 22 công hoặc 30 công; lương thực tế = lương tháng / công chuẩn tháng * công thực tế.
- Lễ tân/quản lý/buồng phòng bấm chấm công để ghi giờ vào/ra. Chỉ chấp nhận thiết bị dùng mạng công ty; wifi nhà/4G/5G không được chấm công. Cách xác minh mạng cần thiết kế và nghiệm thu thực tế với Cloudflare Tunnel.
- Cho phép đi muộn đúng 10 phút và về sớm đúng 10 phút; đồng thời chủ mô tả quỹ linh hoạt tổng 20 phút/ngày, có thể đi trễ 20 phút thì không còn về sớm. Hai cách diễn đạt cần xác nhận quy tắc ưu tiên trước triển khai.
- Công ngày = giờ thực tế / tổng giờ làm chuẩn đã trừ dung sai, tối đa 1 công/ngày. Hai ca sáng/chiều: mẫu số = giờ ca sáng - 10 phút + giờ ca chiều - 10 phút. Một ca: mẫu số = giờ ca - 20 phút.
- Giờ thập phân làm tròn 3 chữ số, ví dụ 7 giờ 50 phút = 7,833 giờ. TBD: làm tròn công, ca qua đêm, thiếu chấm công và cách xử lý các ca khác hai ca/ngày.

### 22.7. Bàn giao

- Người giao chọn người nhận, nhập tiền mặt, ghi chú, giấy tờ và tài sản bằng nội dung linh hoạt. Khi người nhận đăng nhập thấy giao diện nhận bàn giao; có thể tạm đóng để làm việc tiếp.
- Người nhận kiểm tra và nhận hoặc sửa phiếu, gửi lại người giao xem xét. Không có thao tác từ chối bàn giao; hai bên sửa qua lại đến khi thống nhất.
- Lưu phiếu đầu tiên và phiếu cuối đã thống nhất nếu khác nhau; không yêu cầu lưu các phiên bản trung gian. Dữ liệu đang thương lượng phải tồn tại để tiếp tục quy trình.
- Người giao, người nhận, quản lý và chủ được truy xuất lịch sử. TBD: quyền xử lý khi hai bên chưa thống nhất kéo dài.

### 22.8. Kho, đơn vị, FIFO và kiểm kê

- Không cho âm tồn hàng hóa hoặc tài sản. Nhập kho ghi tên hàng, giá sau thuế và tỷ lệ VAT. Xuất theo FIFO, kể cả khi hàng được chuyển qua các vị trí.
- Có module CRUD đơn vị do thủ kho quản lý. Mã đơn vị duy nhất, tên được trùng, hỗ trợ cha/con và giá trị quy đổi.
- Ví dụ DVT01 chai thuộc DVT02 thùng 24 (giá trị quy đổi 24); DVT03 chai thuộc DVT04 thùng 20 (giá trị quy đổi 20). Khi chọn chai hiển thị rõ thuộc quy cách nào. Hệ số trên đơn vị con là số đơn vị con trong một đơn vị cha. Quan hệ gồm một cấp cha/con. Với hàng mới, tồn và giá bán theo đơn vị lẻ hoặc đơn vị độc lập. Phiếu nhập/xuất có thể chọn đơn vị tồn hoặc đơn vị liên kết trực tiếp và lưu cả số lượng chứng từ lẫn số lượng quy đổi. Báo cáo đổi đơn vị hiển thị theo từng dòng.
- Chai thuộc thùng 20 và thùng 24 tính tồn riêng, không gộp. Hiển thị được chai và thùng + chai lẻ; ví dụ 121 chai loại thùng 20 = 6 thùng + 1 chai.
- Kiểm kê theo phòng, khu vực và tổng. Chênh lệch báo chủ, chỉ cập nhật tồn sau chủ duyệt. Ghi +/- chênh lệch vào báo cáo và sổ nhập xuất bằng giao dịch điều chỉnh.
- Ví dụ nhập 20, bán 10, sổ còn 10 nhưng đếm 9: sau duyệt tồn 9, nhật ký ghi xuất điều chỉnh kiểm kê 1 chai.

### 22.9. Nhà cung cấp và công nợ

- Thủ kho CRUD nhà cung cấp. Một phiếu nhập có thể chứa nhiều hóa đơn của nhiều nhà cung cấp; từng hóa đơn ghi số hóa đơn, ngày, nhà cung cấp, số tiền và các dòng hàng tương ứng.
- Khi nhập chọn chưa thanh toán để tạo công nợ. Thống kê theo nhà cung cấp, tổng tiền và chi tiết từng hóa đơn/ngày/số tiền/số còn nợ.
- Hỗ trợ trả từng phần. Thủ kho ghi số tiền trả, ngày trả, phương thức; chuyển khoản đính kèm ảnh chụp giao dịch. Bảo đảm đối chiếu thanh toán với hóa đơn và số dư.

### 22.10. Triển khai và nghiệm thu bổ sung

- Tên miền xác nhận qlks.minhtv.click thuộc minhtv.click, dùng chung tên miền gốc với các ứng dụng khác qua subdomain riêng.
- Backend Spring Boot, frontend React, PostgreSQL trên laptop Ubuntu Home Server; media trên ổ đĩa máy chủ; Docker Compose; Cloudflare Tunnel; backup database/media định kỳ. Không tác động ứng dụng khác.
- Bổ sung nghiệm thu cho các mốc hủy đúng 24/48 giờ; no-show và hoàn một phần; cọc thiếu/dư/muộn; đổi phòng đúng 30 phút; doanh thu chờ duyệt; tách/gộp bill và cọc; VAT/giảm sau thuế; doanh thu nhân viên theo phòng; chấm công mạng công ty; bàn giao thương lượng; tồn riêng quy cách; FIFO; công nợ nhiều nhà cung cấp và kiểm kê có duyệt.


## 23. Tiến độ cấu hình bên ngoài và triển khai

### 23.1. DNS — đang chờ kích hoạt (21/12/2026)

- Đã thêm minhtv.click vào Cloudflare.
- Đã đổi nameserver tại Tenten sang jaxson.ns.cloudflare.com và melany.ns.cloudflare.com.
- Đang chờ Cloudflare chuyển sang Active; giao diện thông báo thường 1–2 giờ, có thể đến 24 giờ. Chưa xác nhận Active.
- DNS sẽ quản lý tại Cloudflare. Các bước tiếp theo là kiểm tra Active, cấu hình Tunnel và route qlks.minhtv.click tới Home Server. Chưa ghi nhận đã hoàn tất các bước này.

### 23.2. Bắt đầu phát triển

- Chủ dự án cho phép bắt đầu code trong lúc chờ DNS Active.
- Phạm vi đầu tiên: nền tảng backend/frontend và cấu hình môi trường phát triển theo kiến trúc đã đề xuất. Các TBD ở mục 22 vẫn cần xác nhận trước khi triển khai logic liên quan.


### 23.3. Phát triển trên MacBook, dữ liệu trên Home Server (REQ)

- Chạy backend và frontend trực tiếp trên MacBook để kiểm thử trước khi push GitHub. Dữ liệu kiểm thử lưu bền vững trong PostgreSQL trên Home Server.
- DBeaver trên MacBook kết nối PostgreSQL Home Server để quản trị dữ liệu.
- Đề xuất database và tài khoản riêng sunrise_hotel_dev, cách ly production và PersonalHub. Tên này là cấu hình dev đề xuất.
- Kết nối qua SSH tunnel; cổng local đề xuất 15432 trỏ tới cổng PostgreSQL phía server. Không công khai cổng PostgreSQL ra Internet.
- Cần xác nhận SSH host/user/port và PostgreSQL chạy native hay Docker, cổng truy cập từ server trước khi cấu hình kết nối thực tế.
- Nghiệm thu: app local ghi dữ liệu, DBeaver đọc cùng dữ liệu, restart app vẫn giữ dữ liệu trên server. Chưa xác minh kết nối thực tế.


### 23.4. Kết nối dev đã xác nhận

- Home Server Tailscale 100.90.109.67, SSH alias home, user minh. PostgreSQL 17 trong container postgres-server, Compose /srv/databases/postgresql/compose.yaml, dữ liệu /srv/databases/postgresql/data.
- Đã publish 127.0.0.1:15432 tới container:5432. MacBook dùng SSH tunnel local 15432 tới server 15432. Chủ dự án xác nhận DBeaver kết nối thành công.
- Bắt đầu triển khai auth session/CSRF, phân quyền và danh mục loại phòng. Các phân hệ còn lại tiếp tục theo kế hoạch và SRS.


### 23.5. Quy tắc mật khẩu được chủ dự án xác nhận

- Mật khẩu tối thiểu 6 ký tự; không yêu cầu chữ hoa, chữ số hoặc ký tự đặc biệt. Áp dụng khi tạo/đổi mật khẩu.
- Bootstrap không thay đổi mật khẩu tài khoản đã tồn tại.


### 23.6. Mã tự sinh và quản lý phòng

- Chủ dự án yêu cầu mọi ID/mã nghiệp vụ tự sinh ở backend, bao gồm mã loại phòng; người dùng không phải nhập mã. Mã đã cấp giữ ổn định, giữ nguyên mã dữ liệu cũ.
- Quy ước triển khai danh mục: LP-<số> cho loại phòng, T-<số> cho tầng, P-<số> cho phòng, dùng sequence database để an toàn khi tạo đồng thời. Đây là định dạng kỹ thuật đã chọn, có thể điều chỉnh theo yêu cầu chủ dự án. Số phòng như 101/201 là nhãn thực tế do người dùng nhập, tách khỏi ID và mã tự sinh.
- Tab Phòng hiển thị sơ đồ thẻ theo tầng, lọc tầng/loại/tình trạng và tìm số phòng/mã/tên loại. Nhấn phòng để chỉnh sửa. Sạch/bẩn tách khỏi đang phục vụ/sửa chữa/ngừng sử dụng. Lịch trống/giữ chỗ/đặt/đang ở được tích hợp khi triển khai lõi booking.
- Bổ sung sửa tầng, sửa phòng, ngừng sử dụng, diện tích/giường/tiện nghi loại phòng. Kiểm soát version khi sửa và lưu snapshot lịch sử chỉnh sửa phòng. Ảnh và bảng giá vẫn thuộc phạm vi SRS và tiếp tục triển khai.

## 24. Quyết định nghiệp vụ bổ sung tiếp theo ngày 21/12/2026 (REQ)

Mục này được ưu tiên khi khác với các mục trước. Các điểm ghi TBD vẫn cần chủ dự án xác nhận trước khi triển khai logic liên quan.

### 24.1. Cọc và hỗ trợ hoàn tiền

- Khi tắt bắt buộc cọc, khách được lựa chọn cọc hoặc không cọc. TBD thời điểm xác nhận booking không cọc và thời điểm bắt đầu chặn lịch chính thức.
- Khi khách chuyển thiếu, thời hạn giữ phòng để chuyển nốt là 15 phút. Giao diện phải báo rõ khách còn 15 phút để chuyển phần thiếu và hiển thị thời gian còn lại.
- Hết thời hạn chuyển thiếu, hiển thị số điện thoại chủ khách sạn để khách liên hệ nhận lại cọc hoặc được hỗ trợ. Không xác nhận trùng phòng khi khách chuyển muộn.
- TBD mốc bắt đầu 15 phút (lần nhận tiền thiếu đầu tiên hay mốc khác); chuyển bổ sung nhưng vẫn thiếu có làm mới thời hạn hay không. Chưa mặc định tự gia hạn sau mỗi lần chuyển.
- Số tiền cọc yêu cầu tối đa bằng tổng bill. Nếu kết quả sau áp dụng mức tối thiểu vượt tổng bill thì cọc yêu cầu bằng tổng bill.
- Hoàn tiền được thực hiện thủ công ngoài phần mềm. Khách gọi chủ khách sạn; chủ tự chuyển khoản trả khách. Không yêu cầu chức năng thực hiện chuyển khoản hoàn tiền trong phần mềm.
- TBD cách ghi nhận khoản đã hoàn thủ công để báo cáo cọc/hoàn tiền đối chiếu đúng theo mục 22.4.
- Cơ sở tính phương thức cọc một đêm đối với lượt thuê giờ vẫn TBD, chủ dự án yêu cầu giải thích trước khi quyết định.

### 24.2. Gói giá, VAT và giảm giá

- Cho phép chuyển gói theo lựa chọn của người dùng có quyền, không bắt buộc quy tắc tự động chuyển gói theo ngưỡng thời lượng. Yêu cầu này thay thế phần ngưỡng tự động chuyển gói ở các mục trước.
- TBD cách xác định số tiền khi chuyển gói, phạm vi thời gian áp dụng và thẩm quyền/luồng duyệt nếu thay đổi tài chính.
- Cách tính lượt nhiều ngày và lượt giao giữa các khung ngày/đêm vẫn TBD, cần giải thích ví dụ để chủ dự án quyết định.
- Tiền làm tròn đến đồng, phần lẻ đúng 0,5 đồng làm tròn lên. Quy tắc với khoản âm cần xác nhận nếu nghiệp vụ phát sinh.
- VAT tính riêng theo hàng hóa/dịch vụ/phòng tương ứng. Giảm giá thuộc đối tượng nào áp dụng riêng cho đối tượng đó; không phân bổ giữa các dòng.
- TBD cách thể hiện giảm đợt/giảm hạng trên tổng bill đã yêu cầu ở mục 22.4 cùng với quy tắc giảm riêng từng đối tượng mới xác nhận.
- Mốc hủy toàn đơn có nhiều phòng khác lịch vẫn TBD, cần giải thích trước khi quyết định.

### 24.3. Thông tin khách nước ngoài

- Trẻ em và người lớn nước ngoài sử dụng cùng bộ thông tin. Chủ dự án xác nhận số passport, quốc tịch, giới tính, ngày tháng năm sinh.
- TBD họ tên/full name đã yêu cầu ở mục 22.5 có tiếp tục bắt buộc không, vì danh sách mới chưa nhắc lại trường này.

### 24.4. Chấm công và xét bổ sung công

- Ca đêm do chủ cấu hình giờ bắt đầu/kết thúc. Hoàn thành một ca đêm được tính một công; ví dụ minh họa 18 giờ đến 6 giờ hôm sau là một công. Không cố định khung giờ ví dụ trong code.
- Thiếu chấm công thì không tính công. Nhân viên có thể lập đơn xét ngày công, chọn ca thiếu, bổ sung giờ vào/ra và gửi duyệt.
- Chủ hoặc quản lý được duyệt đơn xét ngày công; chỉ cần một người trong hai vai trò duyệt.
- Công làm tròn đến 3 chữ số thập phân.
- Phải xác minh thiết bị dùng mạng công ty khi chấm công trong mô hình Cloudflare Tunnel. Chủ được cấu hình thay đổi mạng được phép khi đổi nhà mạng hoặc địa chỉ công ty, không cần sửa code.
- Cách nhận diện mạng, xác minh cấu hình mạng mới và nghiệm thu qua Tunnel cần thiết kế trước triển khai.
- Dung sai cố định theo đầu/cuối ca hay quỹ linh hoạt 20 phút vẫn TBD, chủ dự án yêu cầu giải thích.
- TBD tính công ca đêm không đủ giờ, quan hệ với giới hạn một công/ngày khi có nhiều ca và ngày ghi nhận công của ca qua đêm.

### 24.5. Bàn giao

- Cách xử lý phiếu bàn giao kéo dài chưa thống nhất vẫn TBD, cần giải thích tình huống cho chủ dự án. Quy trình hai bên sửa qua lại ở mục 22.7 tiếp tục áp dụng.

## 25. Xác nhận giá chốt, cọc, chấm công và ngày lễ (REQ)

Các quyết định tại mục này được ưu tiên khi khác với nội dung trước.

### 25.1. Phương thức thuê và tiền cọc

- Khách chọn phương thức thuê giờ, qua đêm hoặc theo ngày.
- Với phương thức cọc tương đương một đêm/lượt tại mục 22.1, lượt thuê giờ yêu cầu cọc bằng giá giờ đầu tiên. Không dùng giá một đêm để tính cọc lượt thuê giờ.
- Giao diện phải giải thích rõ cơ sở tính cọc tương ứng phương thức thuê giờ/đêm/ngày, hiển thị số tiền cọc yêu cầu để khách hiểu trước khi thanh toán.
- Các phương thức cọc phần trăm, cố định và giới hạn cọc tối đa bằng tổng bill tiếp tục theo mục 22 và 24. Trường hợp ngày/đêm tiếp tục dùng chính sách tổng giá một đêm của các phòng đã chốt; cách thể hiện trên giao diện phải tương ứng cấu hình được chọn.

### 25.2. Hủy toàn đơn có các phòng khác lịch

- Khi hủy toàn đơn, mốc xác định chính sách hủy/hoàn cọc là ngày giờ nhận phòng sớm nhất của các phòng trong đơn. Dùng mốc này để áp dụng ngưỡng 24/48 giờ đã chốt.

### 25.3. Giá chốt theo từng ngày và phụ thu

- Lượt vãng lai lấy giá tại thời điểm check-in. Lượt đặt trước lấy giá tại thời điểm đặt cọc để làm cơ sở tính bill và doanh thu.
- Phải lưu snapshot các mức giá áp dụng cho từng ngày/đêm trong lượt đặt, bao gồm giá theo ngày đặc biệt đã được cấu hình tại thời điểm chốt. Không chỉ lưu một giá chung cho toàn bộ lượt.
- Ví dụ minh họa bốn đêm có giá tại thời điểm đặt lần lượt 200.000, 300.000, 200.000, 200.000 đồng; đêm ngày 1/1 được cấu hình hệ số 1,5. Tổng giá phòng snapshot là 900.000 đồng. Sau khi đơn được đặt thành công, nếu chủ đổi giá đêm 1/1 thành 400.000 đồng, đơn cũ vẫn giữ 300.000 đồng cho đêm đó.
- Chủ dự án xác nhận chuỗi bốn đêm minh họa là 31/12, 1/1, 2/1, 3/1; giá snapshot tương ứng 200.000, 300.000, 200.000, 200.000 đồng. Ngày 21/1 ở ví dụ trước là lỗi nhập liệu và được thay bằng 2/1.
- Cần hỗ trợ chủ cấu hình giá theo ngày đặc biệt, bao gồm trường hợp hệ số 1,5 như ví dụ. Giá cấu hình mới chỉ ảnh hưởng các lượt chốt giá sau đó.
- Nhận sớm và trả trễ áp dụng phụ thu riêng theo mục 9.2 và cấu hình giờ chuẩn/giá phụ thu. Không đặt thêm một quy tắc chung thay thế cách tính phụ thu đã chốt.
- Ví dụ nhận 22 giờ, trả 15 giờ hôm sau phải đối chiếu phương thức thuê đã chọn và giờ chuẩn của phương thức đó; phần trả trễ tính theo cấu hình tương ứng. Không tự động đổi gói vì vượt giờ.
- TBD thời điểm snapshot cho booking không cọc và khi chuyển thiếu chưa đủ cọc; giá áp dụng cho ngày/đêm bổ sung khi gia hạn hoặc đổi phòng chưa nằm trong snapshot cũ.

### 25.4. Công ngày và ca qua đêm

- Quỹ dung sai là tổng 20 phút/ngày, không chia hạn mức riêng cho đi trễ và về sớm. Mẫu số tính công là tổng giờ làm chuẩn trong ngày trừ 20 phút.
- Ví dụ ngày làm chuẩn 8 giờ thì mẫu số là 7 giờ 40 phút; công = giờ thực tế / 7 giờ 40 phút, tối đa 1 công/ngày. Làm đủ 8 giờ vẫn là 1 công.
- Công làm tròn 3 chữ số thập phân theo mục 24.4. Khi tính phải giữ độ chính xác thời lượng, tránh làm tròn giờ trung gian gây sai số công.
- Ca qua đêm vẫn theo cấu hình chủ và nguyên tắc hoàn thành một ca được một công tại mục 24.4. TBD ngày nghiệp vụ ghi nhận công khi ca bắt đầu/kết thúc khác ngày; chưa tự chọn ngày bắt đầu hoặc ngày kết thúc để áp dụng lễ.
- Thiếu chấm công và đơn xét bổ sung công tiếp tục theo mục 24.4.

### 25.5. Lịch ngày lễ và hệ số lương

- Bổ sung màn hình lịch ngày lễ dành cho chủ khách sạn. Chủ chọn một ngày trên lịch, đánh dấu ngày lễ và cấu hình hệ số nhân công/lương ngày đó.
- Hệ số áp dụng cho toàn bộ nhân viên đi làm ngày được cấu hình. Ví dụ minh họa ngày 1/1 hệ số 3 thì lương của công thực tế ngày đó được nhân 3.
- Giới hạn công thực tế vẫn tối đa 1 công/ngày; hệ số ngày lễ được lưu riêng để tính lương, tránh nhầm với số công thực tế vượt giới hạn.
- Ví dụ hoàn thành 1 công vào ngày hệ số 3 thì tiền lương ngày đó bằng đơn giá một công của nhân viên nhân 3. Đơn giá một công dựa trên lương tháng và công chuẩn riêng đã quy định ở mục 22.6.
- Cần phân biệt hệ số lương ngày lễ với hệ số giá phòng ngày đặc biệt; chủ cấu hình theo từng nghiệp vụ.

### 25.6. Thời hạn thương lượng bàn giao

- Phiếu bàn giao được sửa qua lại không giới hạn thời gian trong khi chưa thống nhất. Không tự hết hạn và không bắt buộc chuyển quyền chốt sau một thời gian chờ.
- Tiếp tục lưu dữ liệu đang thương lượng, bản đầu và bản cuối đã thống nhất theo mục 22.7.


## 26. Khung thuê đêm, chuyển giá ngày và hệ số lễ (REQ)

Mục này được ưu tiên khi khác với quy tắc chọn/chuyển gói ở mục 24.2, 25.3 và các mục trước.

### 26.1. Phân loại thuê đêm theo khung giờ cấu hình

- Chủ khách sạn cấu hình giờ bắt đầu và giờ kết thúc khung thuê đêm. Khung có thể đi qua nửa đêm; ví dụ minh họa 19 giờ đến 7 giờ sáng hôm sau.
- Chỉ áp dụng giá đêm khi thời gian lưu trú nằm trong khung thuê đêm. Nhận sớm hơn giờ bắt đầu hoặc trả muộn hơn giờ kết thúc khung đêm thì chuyển sang giá ngày, kể cả khách ban đầu chọn thuê đêm.
- Chủ cấu hình giờ trả phòng chuẩn của gói ngày, ví dụ minh họa 12 giờ. Sau khi chuyển sang giá ngày, chỉ tính phụ thu trả trễ cho phần vượt giờ trả chuẩn của gói ngày, theo bảng phụ thu đã cấu hình.
- Ví dụ khung đêm 19 giờ–7 giờ, khách nhận lúc 15 giờ thì áp dụng thuê ngày.
- Ví dụ cùng khung đêm và giờ trả ngày 12 giờ, khách nhận 19 giờ, khai thuê đêm nhưng thực tế trả 15 giờ hôm sau thì bill gồm giá ngày cộng 3 giờ trả trễ. Không cộng thêm giá đêm cho cùng lượt đã chuyển sang giá ngày.
- Giá ngày và giá phụ thu sử dụng dữ liệu giá đã chốt của giao dịch theo mục 25.3. Khi thiết kế snapshot cần bảo đảm lưu đủ giá có thể dùng khi đổi từ đêm sang ngày và tính phụ thu; thay bảng giá sau đó không làm đổi giá của giao dịch đã chốt.
- Các giờ 19 giờ, 7 giờ, 12 giờ ở ví dụ không phải hằng số nghiệp vụ. Tất cả lấy từ cấu hình chủ khách sạn.
- Quy tắc phụ thu nhận sớm/trả trễ của thuê ngày tiếp tục theo cấu hình và mục 9.2. Trường hợp lưu trú nhiều ngày vẫn cần xác định cách đếm ngày cho các tình huống chưa được ví dụ bao phủ.

### 26.2. Hệ số lương ngày lễ

- Chủ cấu hình hệ số riêng cho từng ngày trên lịch ngày lễ. Có thể là 2, 3 hoặc giá trị khác do chủ chọn; không cố định hệ số 3.
- Hệ số áp dụng vào tiền lương của công thực tế ngày đó theo mục 25.5.

### 26.3. Xác nhận chuỗi ngày minh họa giá snapshot

- Chuỗi ngày chính xác là 31/12, 1/1, 2/1, 3/1. Giá đã chốt tương ứng 200.000, 300.000, 200.000, 200.000 đồng; thay giá ngày 1/1 sau khi chốt không ảnh hưởng giá 300.000 đồng của đơn cũ.

## 27. Thao tác sơ đồ và trạng thái đồng thời (REQ)

- Trạng thái vệ sinh, sửa chữa, lưu trú/khách ra ngoài và đặt phòng tồn tại theo các chiều riêng. Bỏ nhãn chưa có khách khỏi giao diện; dữ liệu nội bộ vẫn cần phân biệt phòng không có lượt lưu trú.
- Không được đổi thủ công từ không có khách sang có khách hoặc ngược lại. Nhận khách qua check-in; chỉ sau thanh toán checkout mới giải phóng lượt và chuyển phòng cần dọn.
- Phòng sạch không có khách chỉ được đổi cần dọn hoặc sửa chữa. Phòng sửa chữa chỉ đổi sạch hoặc cần dọn.
- Cần dọn + có khách chỉ đổi sạch + có khách. Sạch + có khách được đổi cần dọn + có khách, sạch + ra ngoài, cần dọn + ra ngoài. Sạch/cần dọn + ra ngoài được đổi sạch/cần dọn + có khách.
- Bấm chuột trái hoặc chạm thẻ phòng để mở menu Check in, Check out, Thêm dịch vụ và Đổi trạng thái phòng. Lựa chọn không hợp lệ bị vô hiệu hóa. Check out/thêm dịch vụ bị vô hiệu hóa khi phòng không có khách. Đổi trạng thái dùng checkbox phù hợp các chiều trạng thái.
- Thêm dịch vụ cần bảng ghi hàng hóa/dịch vụ theo phòng tương tự màn hình tính tiền.

## 28. Dịch vụ không nhập tồn (REQ)

- Khi khai báo danh mục dịch vụ, không nhập số lượng tồn kho. Ví dụ giặt ủi chỉ khai báo đơn vị kg và đơn giá; không nhập kho 20 kg giặt ủi.
- Số lượng/khối lượng dịch vụ trên bill là lượng khách thực tế sử dụng, vẫn cần nhập để tính tiền. Dịch vụ không bị trừ tồn.

## 29. Triển khai production ngày 22/12/2026

- Đã triển khai ứng dụng tại https://qlks.minhtv.click qua Cloudflare Tunnel và Docker Compose project sunrise-hotel.
- Mã nguồn server /srv/apps/qlks/source; secrets production /srv/apps/qlks/.env quyền 600. Tài khoản bootstrap production owner, mật khẩu sinh riêng lưu trên server.
- Database production PostgreSQL 17 riêng trong Compose với volume bền vững sunrise-hotel_database. Dữ liệu dev không tự sao chép sang production.
- Cron user minh kiểm tra main mỗi phút, chạy deploy/update.sh với flock, build và kiểm tra API trước khi ghi deployed-revision. Đã chạy thử cập nhật và lần không có revision mới.
- Đã kiểm tra trang chủ/CSRF HTTP 200, đăng nhập OWNER HTTP 204 và API reception HTTP 200 qua HTTPS.
- Connector cũ cloudflared-sunrise được dừng, tắt restart để dùng connector cùng network web trong Compose. PostgreSQL hiện có của server tiếp tục hoạt động.
- Chưa nghiệm thu reboot toàn server, backup/restore production, rollback tự động hoặc mọi luồng nghiệp vụ qua trình duyệt.

## 30. Dùng chung database ngày 22/12/2026 (REQ)

- Theo yêu cầu chủ dự án, app trên MacBook và qlks.minhtv.click dùng chung database sunrise_hotel_dev trong postgres-server. Quyết định này thay thế cấu hình tách database production tại mục 29.
- Backend server kết nối postgres-server:5432 qua shared-network; MacBook giữ SSH tunnel như trước. Compose không chạy thêm database riêng.
- Đã xác nhận backend khởi động với database chung và đọc được sáu tài khoản minhtv, letan, quanly, buongphong, thukho, khachhang.
- Đã gỡ container và volume database sunrise_hotel cũ sau khi sao lưu ở /srv/apps/qlks/sunrise_hotel-before-shared.dump. Database cũ chỉ có owner, không có phòng/lưu trú/danh mục hàng bán.
- Tắt bootstrap owner trên server để giữ nguyên tài khoản database chung. Dữ liệu ghi từ hai môi trường tác động lên cùng database.

## 31. Đặt phòng tại quầy và trực tuyến

- **REQ:** Lễ tân, quản lý và chủ được lập phiếu đặt phòng. Tìm theo ngày giờ đến/đi, chọn phòng cụ thể và sửa thời gian hoặc gói thuê riêng cho từng phòng trên phiếu. Kiểm tra lại lịch, đơn giá, tổng theo phòng, tổng phiếu và mức cọc trước khi lưu.
- **REQ:** Lễ tân, quản lý và chủ được đăng hoặc ẩn phòng trên trang khách và khai sức chứa tối đa. Chỉ phòng đang phục vụ có bảng giá mới được đăng. Khách tìm theo ngày giờ đến/đi, số người và số phòng. Hệ thống chỉ nhận phiếu nếu tổng sức chứa của các phòng đã chọn đủ số khách.
- **REQ:** Chỉ chủ được lưu chính sách bắt buộc cọc và công thức cọc. Áp dụng các mục 22.1, 24.1 và 25.1. Gói ngày dùng đơn giá một đêm để tính cơ sở cọc theo phương thức một đêm. Gói giờ dùng giá giờ đầu. Gói ngày/đêm chỉ mở khi đã cấu hình khung giờ cần thiết.
- Mỗi chi tiết phiếu chặn lịch theo khoảng nửa mở. Giữ chỗ hết hạn tự ngừng chặn lịch. Việc lập phiếu và check-in vãng lai dùng cùng khóa phòng để tránh ghi đè lịch khi thao tác đồng thời. Phòng đang lưu trú quá giờ dự kiến tiếp tục bị chặn.
- **Quy ước triển khai cần nghiệm thu:** Phiếu không chọn cọc trong chế độ cọc tùy chọn xác nhận và chặn lịch ngay khi lưu. Phiếu chọn hoặc bắt buộc cọc giữ tối đa 5 phút. Trong bản hiện tại lễ tân chỉ xác nhận khoản thực nhận đủ cọc qua màn hình phiếu. Giá các dòng được giữ trong thời gian hiệu lực của phiếu. Gói ngày tạm tính số đơn vị theo số lần sang ngày, tối thiểu một ngày. Nhận sớm/trả muộn đối chiếu giờ chuẩn do chủ cấu hình.
- **Phần tiếp theo theo SRS:** payOS, chuyển thiếu/dư và hoàn cọc, giá đặc biệt theo ngày, ưu đãi, check-in từ phiếu đặt và đối trừ cọc khi checkout.

## 32. Tự xác định hình thức thuê và đối trừ cọc khi checkout

- Khách tự đặt phòng và lễ tân đặt phòng nhập thời gian đến/đi dự kiến. Hệ thống tự báo giá theo từng phòng và lưu báo giá trên phiếu.
- Khi checkout, tính lại hình thức thuê và số tiền theo giờ nhận phòng thực tế và giờ chốt trả phòng. Giờ trên phiếu đặt và giờ trả dự kiến chỉ dùng để giữ lịch. Dùng bảng giá đã lưu tại giao dịch để tính các khoản theo hình thức thuê thực tế.
- Ưu tiên giá đêm khi lượt ở nằm trọn trong khung đêm. Với lượt nhận và trả cùng ngày ngoài khung đêm, đến đúng 5 giờ tính theo bảng giá giờ, trên 5 giờ và dưới 8 giờ thu một khoản bằng giá một đêm nhưng ghi hình thức thuê giờ, từ đúng 8 giờ thu giá một ngày. So các ngưỡng với thời lượng thực trước khi làm tròn. Lượt sang ngày khác ngoài khung đêm áp dụng quy tắc giá ngày và phụ thu ở mục 26.1.
- Lễ tân nhập mã phiếu đã xác nhận khi check-in để đối trừ khoản cọc thực nhận. Cọc nhỏ hơn bill thì thu phần còn lại. Cọc bằng bill thì không thu thêm. Nếu còn dư cọc, lễ tân chọn hoàn phần dư hoặc giữ phần dư. Phần giữ lại được cộng vào doanh thu, phần hoàn được ghi trên bill để đối chiếu khoản hoàn thủ công.
- Với phiếu nhiều phòng, lễ tân chọn số tiền cọc muốn đối trừ trên từng bill khi checkout, có thể để 0 và dành cọc cho phòng trả sau. Số đối trừ tối đa bằng số cọc còn lại hoặc tổng bill phòng, tùy khoản nào thấp hơn. Bill phòng cuối đối trừ phần cọc còn lại đến mức tổng bill rồi xử lý phần dư.

## 33. Thay đổi phiếu đặt phòng trước khi nhận phòng

- Khách đã đăng nhập được đổi phiếu trực tuyến gắn với tài khoản của mình. Lễ tân, quản lý và chủ đổi phiếu tại màn hình quản lý đặt phòng. Khách đặt không đăng nhập liên hệ lễ tân.
- Chủ cài số giờ tối thiểu trước khi nhận phòng để cho phép đổi, mặc định 24 giờ. Tính theo giờ nhận sớm nhất của phiếu hiện tại, áp dụng cho các vai trò. Chấp nhận tại đúng hạn nếu chưa tới giờ nhận. Phiếu phải đã xác nhận và chưa có phòng nào check-in.
- Cho phép đổi giờ đến/đi từng phòng, thêm, giảm hoặc thay phòng. Kiểm tra sức chứa khi khách tự đổi và kiểm tra lại lịch khi lưu. Báo giá theo thời gian và phòng mới, cho khách hoặc nhân viên xem tổng cũ và mới trước khi xác nhận.
- Giữ mã phiếu, lưu người đổi và dữ liệu trước/sau. Áp dụng thay đổi ngay khi xác nhận, cập nhật lịch và giá trong cùng giao dịch. Quy trình duyệt thay đổi lưu trú sau check-in thuộc mục 22.3.
- Giữ nguyên khoản cọc đã nhận để đối trừ, kể cả khi vượt tổng đặt phòng mới. Nếu còn dư sau đối trừ bill thực tế, hoàn thủ công khi checkout phòng cuối và ghi khoản hoàn trên bill.

## 34. Hồ sơ cá nhân và quản lý nhân viên

- Mọi tài khoản đang hoạt động được xem và tự chỉnh sửa họ tên, số điện thoại, email liên hệ, giới tính, địa chỉ, ngày sinh, trình độ văn hóa và ảnh đại diện. Thông tin cá nhân lưu riêng khỏi thông tin đăng nhập và vai trò. Email liên hệ không dùng làm tên đăng nhập.
- Góc trên bên phải hiển thị ảnh đại diện và lời chào theo họ tên. Bấm lời chào để mở hồ sơ. Nếu chưa nhập họ tên, hiển thị lời chào chung để tài khoản cũ có thể tiếp tục sử dụng.
- Chủ khách sạn có danh sách nhân viên theo tài khoản có vai trò nghiệp vụ hoặc vai trò chủ, gồm cả tài khoản đã khóa. Chủ được tạo tài khoản nhân viên, quản lý quyền truy cập, xem và chỉnh sửa hồ sơ nhân viên, bộ phận, chức vụ và ngày vào làm. Nhân viên được xem thông tin công việc của mình.
- Ảnh hồ sơ chỉ được xem bởi chính tài khoản hoặc chủ khi quản lý hồ sơ nhân viên. Ảnh JPEG hoặc PNG tối đa 5 MB được chuẩn hóa trước khi lưu.
- Chủ khách sạn quản lý danh mục bộ phận và chức vụ, gồm thêm, đổi tên và xóa mục chưa được dùng. Hồ sơ nhân viên chọn từ danh mục hoặc thêm nhanh bằng nút dấu cộng. Đổi tên danh mục cập nhật tên hiển thị trên các hồ sơ đang dùng mục đó. Dữ liệu bộ phận và chức vụ đã nhập được chuyển thành các mục danh mục khi nâng cấp.
- Bảng nhân viên hỗ trợ lọc đồng thời theo bộ phận và chức vụ, tìm kiếm không phân biệt dấu theo họ tên, tên tài khoản, mã nhân viên, số điện thoại, email và địa chỉ. Với tối đa 500 nhân viên, trình duyệt tải danh sách khi vào màn hình và lọc, phân trang ngay trong bộ nhớ. Danh sách lớn hơn được lọc và phân trang tại máy chủ.
- Hệ thống tự cấp mã nhân viên duy nhất dạng NV-000001 khi tài khoản nhận vai trò nhân viên hoặc chủ. Mã hiển thị chỉ đọc, giữ nguyên khi đổi bộ phận, chức vụ hoặc vai trò. Khi nâng cấp, giữ mã đã có và cấp mã cho tài khoản nhân viên còn thiếu.

## 35. Tìm và lọc danh sách trong trình duyệt

- Sơ đồ lễ tân và buồng phòng lọc trên dữ liệu sơ đồ đã tải. Danh mục phòng, danh sách khách hàng, phiếu đặt phòng, tiền cọc và bộ chọn hàng hóa/dịch vụ lọc, phân trang trong trình duyệt nếu danh sách đầy đủ có tối đa 200 dòng.
- Với danh sách lớn hơn, dùng tìm kiếm, lọc và phân trang ở máy chủ để trả kết quả trên toàn bộ dữ liệu. Kiểm tra phòng trống theo lịch và tổng hợp báo cáo doanh thu theo kỳ tiếp tục chạy ở máy chủ.
- Ô từ khóa trong Quản lý khách hàng tìm theo họ tên, số điện thoại và số giấy tờ (CCCD hoặc hộ chiếu).

## 36. Giao phòng trước và bổ sung hồ sơ khách sau

- Lễ tân được check-in từng phòng từ phiếu đã xác nhận vào đúng ngày nhận theo giờ Việt Nam, kể cả trước giờ hẹn. Nút check-in của từng phòng chỉ khả dụng khi phòng sạch, đang phục vụ, chưa có khách và khoảng từ hiện tại đến giờ trả dự kiến không trùng đặt phòng khác hoặc giữ chỗ còn hiệu lực. Máy chủ kiểm tra lại trong giao dịch khóa phòng.
- Check-in từ phiếu ghi nhận giờ nhận thực tế, chuyển phòng sang đang có khách và liên kết phiếu để quyết toán cọc. Giá checkout tính từ thời gian lưu trú thực tế theo mục 32.
- Check-in từ phiếu không yêu cầu nhập hồ sơ trước khi giao phòng. Check-in từng phòng và check-in đoàn trên sơ đồ có lựa chọn nhập thông tin khách sau. Luồng này giảm thời gian chờ khi nhiều khách nhận phòng cùng lúc.
- Lễ tân dùng mục Thông tin khách còn thiếu trên sơ đồ để bổ sung hồ sơ theo lượt lưu trú, kể cả khi phòng đã trả. Lưu hồ sơ không thay đổi giờ nhận thực tế hoặc lịch sử thanh toán.
- Danh sách phiếu tại quầy tách nhóm chưa nhận đủ phòng và đã nhận đủ phòng. Phiếu chỉ vào nhóm đã nhận đủ khi mọi phòng trên phiếu đã có lượt check-in, kể cả các phòng đã checkout.

## 37. Bảng đặt phòng theo ngày

- Lễ tân, quản lý và chủ xem bảng phòng theo ngày với cột phòng cố định, khoảng xem tối đa 31 ngày và dải màu theo giờ nhận/trả. Các lượt giữ chỗ còn hiệu lực, đã đặt, đang ở và đã trả có màu riêng. Lượt đang ở quá giờ tiếp tục xuất hiện trên lịch đến thời điểm tải.
- Tìm theo phòng, loại phòng, tên khách hoặc mã phiếu. Lọc tình trạng đặt, tiền cọc và vệ sinh. Số liệu phòng tổng hợp theo trạng thái hiện tại, độc lập với ngày đang xem. Phòng trống là phòng đang phục vụ và chưa có khách.
- Đánh dấu đổi khách trong ngày nếu lượt trước trả và lượt sau nhận trong cùng ngày Việt Nam theo thời gian thực tế khi có, hoặc thời gian dự kiến. Chọn dải lịch để mở chi tiết phiếu và thực hiện nhận hoặc trả phòng theo quy tắc hiện hành.
- Bảng có bộ lọc nhanh Đã nhận hôm nay, Sẽ nhận hôm nay và Sẽ nhận ngày mai theo ngày Việt Nam. Lượt đã nhận dùng giờ thực tế, lượt sắp nhận dùng lịch đã xác nhận.
