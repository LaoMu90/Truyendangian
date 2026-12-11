# Làng Cười Shorts — Skill & Studio Làm Video Hoạt Hình Truyện Cười Dân Gian Việt Nam

Bộ công cụ và **AI Skill chuẩn hóa** giúp tự động chuyển thể **tên truyện** hoặc **nội dung truyện cười dân gian Việt Nam** thành video hoạt hình dọc **1080×1920 (YouTube Shorts)** có:

- **Đồng nhất nhân vật & bối cảnh**: Khóa tạo hình trang phục truyền thống Bắc Bộ (áo dài khăn đóng, áo nâu sòng, áo tứ thân yếm đào, mũ cánh chuồn, gậy trúc, quạt giấy...) và 5 bối cảnh làng quê Bắc Bộ xuyên suốt toàn bộ video.
- **Lồng tiếng giọng miền Bắc chuẩn mực**: Tự động biên kịch theo khẩu khí dân gian Bắc Bộ và tạo giọng đọc AI với sắc thái hóm hỉnh, biểu cảm.
- **Phụ đề tự động căn chuẩn âm thanh**: Burn-in phụ đề karaoke nổi bật ở vùng an toàn YouTube Shorts và xuất file `.srt` đồng bộ mili-giây.
- **Xuất file MP4 hoàn chỉnh**: Trộn giọng đọc, nhạc nền ngũ cung (đàn tranh / sáo trúc) và xuất file H.264/AAC `.mp4` sẵn sàng đăng tải.

---

## Cấu Trúc Thư Mục Chia Sẻ Trên GitHub

```text
├── README.md
├── skills/
│   └── vietnamese-folk-comedy-shorts/
│       ├── SKILL.md
│       └── references/
│           ├── northern_dialect_and_voices.md
│           └── character_and_setting_schema.md
├── server.ts
└── src/
```

---

## Cách Sử Dụng Bản Skill Cho AI Agent

1. Sao chép thư mục `skills/vietnamese-folk-comedy-shorts/` vào dự án hoặc kho Skill của bạn (hỗ trợ Gemini CLI, Claude Code, Cursor, Codex, AI Studio).
2. Khi làm việc với AI, chỉ cần gửi **Tên truyện** (ví dụ: *"Thầy bói xem voi"*, *"Lợn cưới áo mới"*, *"Tam đại con gà"*) hoặc **Nội dung truyện thô**.
3. AI sẽ đọc `SKILL.md` cùng hai tài liệu tham chiếu trong `references/` để xuất ra Character Bible, Setting Bible, phân đoạn Shorts 9:16, lời lồng tiếng miền Bắc và metadata YouTube Shorts.

---

## Chạy Ứng Dụng Studio Cục Bộ

### Yêu cầu môi trường
- Node.js `>= 20`
- `ffmpeg` đã cài đặt trong PATH hệ thống
- `GEMINI_API_KEY` (đặt trong file `.env`)

### Cài đặt & Khởi chạy

```bash
npm install
cp .env.example .env
# Điền GEMINI_API_KEY vào file .env
npm run dev
```

Truy cập `http://localhost:3000` để nhập truyện, xem trước hoạt hình 9:16, chỉnh sửa lời thoại và xuất file `.mp4` + `.srt`.

## Giấy phép

Apache-2.0
