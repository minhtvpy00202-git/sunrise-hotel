# Triển khai Sunrise Hotel

Mã nguồn trên server ở `/srv/apps/qlks/source`. Secrets production nằm trong `/srv/apps/qlks/.env` với quyền 600. App trên server và MacBook dùng chung database `sunrise_hotel_dev` trong container `postgres-server`. Backend kết nối qua Docker external network `shared-network`; MacBook tiếp tục dùng SSH tunnel cổng 15432.

## Vận hành

```sh
cd /srv/apps/qlks/source
docker compose --env-file /srv/apps/qlks/.env -f deploy/compose.yaml ps
docker compose --env-file /srv/apps/qlks/.env -f deploy/compose.yaml logs --tail 100 backend
```

Cloudflare published application route dùng hostname `qlks.minhtv.click`, service `http://web:80`. Connector chạy cùng Docker network với web.

Tự triển khai dùng cron của user minh mỗi phút gọi `deploy/update.sh`, ghi log vào `/srv/apps/qlks/deploy.log`. Script khóa bằng flock, fetch nhánh main, chỉ build khi revision thay đổi, kiểm tra API trước khi ghi revision thành công. Docker restart policy giúp container chạy lại sau reboot. Các file service/timer là phương án systemd thay thế, không cần bật đồng thời với cron.

Đăng nhập bằng các tài khoản đã có trong database chung, gồm minhtv, letan và các tài khoản bộ phận. Bootstrap owner được tắt trong Compose. Secrets database và tunnel lưu trong /srv/apps/qlks/.env. Không đưa file này lên Git.

Chạy `git push origin main` từ máy phát triển để phát hành. Theo dõi log triển khai và endpoint sau khi push. Nếu triển khai lỗi, revision thành công không được cập nhật và lần chạy tiếp theo sẽ thử lại. Script chưa tự rollback migration/database, cần xem lỗi trước khi quyết định phục hồi.
