# Sunrise Hotel — chỉ dẫn phát triển

## Tài liệu và knowledge graph

- Đọc SUNRISE_HOTEL_SRS.md trước khi thay đổi nghiệp vụ.
- Sau mỗi đợt viết hoặc sửa code, chạy `graphify update .` tại thư mục gốc dự án trước khi kết thúc công việc. Kiểm tra kết quả và xử lý lỗi; nếu không thể cập nhật, báo rõ trạng thái.
- `graphify-out/` là dữ liệu sinh tự động, được bỏ qua trong Git.
- Graph từ CLI update phản ánh cấu trúc code; các yêu cầu nghiệp vụ phải đối chiếu trực tiếp với SRS.

## Nhập và hiển thị số

- Các trường tiền/số lượng có phân cách nghìn phải định dạng ngay trong lúc nhập bằng dấu chấm theo tiếng Việt (ví dụ 300.000), kể cả khi mở form sửa. Không chờ blur hoặc lưu mới định dạng.
- Tái sử dụng component nhập số dùng chung; tiền VND nguyên không âm hiện dùng frontend/src/MoneyInput.tsx. Giá trị gửi API là số thuần, không chứa dấu phân cách. Giữ thao tác chỉnh sửa/caret và trạng thái rỗng để validation hoạt động.
- Khi thêm trường số thập phân, phần trăm hoặc số âm, mở rộng component phù hợp độ chính xác và miền giá trị; không dùng bộ lọc tiền nguyên làm mất phần thập phân/dấu âm. Các mã định danh, số điện thoại và số phòng giữ cách nhập theo nghiệp vụ.
