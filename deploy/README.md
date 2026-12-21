# Triển khai Sunrise Hotel

Mã nguồn trên server ở `/srv/apps/qlks/source`. Secrets production nằm trong `/srv/apps/qlks/.env` với quyền 600. Database production dùng volume `sunrise-hotel_database`, tách database dev.

## Vận hành

```sh
cd /srv/apps/qlks/source
docker compose --env-file /srv/apps/qlks/.env -f deploy/compose.yaml ps
docker compose --env-file /srv/apps/qlks/.env -f deploy/compose.yaml logs --tail 100 backend
```

Cloudflare published application route dùng hostname `qlks.minhtv.click`, service `http://web:80`. Connector chạy cùng Docker network với web.

Tự triển khai dùng cron của user minh mỗi phút gọi `deploy/update.sh`, ghi log vào `/srv/apps/qlks/deploy.log`. Script khóa bằng flock, fetch nhánh main, chỉ build khi revision thay đổi, kiểm tra API trước khi ghi revision thành công. Docker restart policy giúp container chạy lại sau reboot. Các file service/timer là phương án systemd thay thế, không cần bật đồng thời với cron.

Đọc thông tin đăng nhập owner ban đầu trên server bằng `nano /srv/apps/qlks/.env`. Không đưa file này lên Git. Bootstrap giữ mật khẩu tài khoản đã có.

Chạy `git push origin main` từ máy phát triển để phát hành. Theo dõi log triển khai và endpoint sau khi push. Nếu triển khai lỗi, revision thành công không được cập nhật và lần chạy tiếp theo sẽ thử lại. Script chưa tự rollback migration/database, cần xem lỗi trước khi quyết định phục hồi.
