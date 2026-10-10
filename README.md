# Nhịp Giờ

Đồng hồ đếm ngược chạy hoàn toàn trên trình duyệt, có các mốc nhắc bằng tiếng Việt và ba kiểu hiển thị. Không cần cài dependency hay build trước khi deploy.

## Chạy thử

Mở `index.html` trong trình duyệt, hoặc chạy một static server từ thư mục này.

## Deploy lên Cloudflare Pages

Tạo một Pages project rồi deploy thư mục hiện tại bằng Wrangler:

```sh
npx wrangler pages deploy . --project-name nhip-gio
```

`_worker.js` chuyển tiếp request tới Pages Assets. Không có bước build; khi deploy, dùng thư mục gốc làm thư mục asset.

## Giọng đọc

Ứng dụng dùng Speech Synthesis có sẵn trong trình duyệt và tự ưu tiên giọng tiếng Việt nữ, như HoaiMy nếu có. Danh sách giọng tùy thuộc trình duyệt và hệ điều hành; để có giọng nữ miền Nam, thiết bị cần cung cấp giọng tương ứng. Không có audio hoặc dịch vụ bên ngoài được tải lên.