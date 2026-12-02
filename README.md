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
Giọng nhắc giờ là giọng HoaiMy (Microsoft) đã thu sẵn trong `audio/voice/`, nên đọc được cả trên máy không có giọng tiếng Việt (ví dụ iPhone đời cũ). Lời nhắc tự gõ được tạo giọng một lần qua `/api/tts` (bản web) hoặc gọi thẳng (app iOS), rồi lưu lại trong máy để phát offline. Tạo lại bộ giọng: `pip install edge-tts && python scripts/gen_voice.py`.

## App iOS (IPA)

Workflow `.github/workflows/ios.yml` chạy trên máy macOS của GitHub Actions: tạo các file giọng còn thiếu, bọc web bằng Capacitor 6 (iOS 13 trở lên), bật âm thanh nền và build IPA không ký. Tải `Nhip-Gio.ipa` ở mục Artifacts của lần chạy, rồi cài bằng TrollStore hoặc AppSync Unified (máy đã jailbreak).

Trong app, đồng hồ vẫn chạy và đọc khi khóa màn hình nhờ âm thanh nền. Khi app xuống nền, các mốc còn lại cũng được đặt thành thông báo cục bộ để dự phòng.
