---
name: vietnamese-folk-comedy-shorts
description: >
  Skill sản xuất trọn gói video hoạt hình YouTube Shorts (9:16, 1080x1920) từ
  tiêu đề hoặc nội dung truyện dân gian Việt Nam, đảm bảo đồng nhất nhân vật,
  12 bối cảnh phù hợp hoàn cảnh truyện, lồng tiếng giọng miền Bắc, tự động mở rộng kho nhân vật/đạo cụ
  khi phát hiện nhân vật mới và xuất phụ đề tự động.
---

# Vietnamese Folk Tales YouTube Shorts Production Skill

Skill này biến đầu vào cực ngắn (**chỉ tên truyện** hoặc **đoạn truyện thô**) thành một gói sản xuất video hoạt hình dọc **9:16 (1080×1920)** hoàn chỉnh sẵn sàng đăng lên YouTube Shorts.

## 1. Quy Tắc Bắt Buộc Khi Áp Dụng

1. **Đầu vào linh hoạt**:
   - Nếu người dùng chỉ đưa **tiêu đề** (ví dụ: *"Thầy bói xem voi"*, *"Sọ Dưa đi chăn bò"*, *"Trạng Quỳnh lấy mèo của chúa"*, *"Lợn cưới áo mới"*, *"Treo biển"*): tái hiện đầy đủ cốt truyện dân gian kinh điển, giữ nguyên thông điệp và cú twist gây cười.
   - Nếu người dùng dán **nội dung truyện**: chuyển thể trung thành các tình tiết đắt giá nhất thành 4–6 phân đoạn Shorts.
2. **Giọng điệu miền Bắc đồng nhất**:
   - Đọc kỹ [`references/northern_dialect_and_voices.md`](references/northern_dialect_and_voices.md) trước khi viết lời thoại.
   - Sử dụng khẩu khí, từ đệm và cách xưng hô đặc trưng đồng bằng Bắc Bộ.
3. **Đồng nhất nhân vật, bối cảnh & Tự mở rộng kho tài nguyên**:
   - Đọc kỹ [`references/character_and_setting_schema.md`](references/character_and_setting_schema.md).
   - Chọn hình thái nhân vật (`characterForm`) phù hợp từ kho có sẵn (`human`, `ong_but`, `co_tien`, `coconut_shell` cho Sọ Dưa, `animal_cat` cho Mèo Trạng Quỳnh, `animal_dog`, `animal_frog`) và đạo cụ phù hợp (như `well_goby_fish` cho cảnh Tấm nuôi cá bống dưới giếng).
   - **Quy tắc tự tạo bổ sung**: Nếu truyện xuất hiện nhân vật hoặc đạo cụ **chưa có trong kho tài nguyên** (ví dụ: Con Cọp, Chim Thần, Cây Tre trăm đốt...), chuyển sang `custom_svg`, tự động sinh vector 2D nét mực dân gian (`#1E1B18`) đồng nhất phong cách và lưu vào kho tài nguyên để tái sử dụng.

---

## 2. Quy Trình 4 Bước Sản Xuất Shorts

### Bước 1 — Phân Tích Nhịp Truyện & Thời Lượng (35–180 giây)
Tùy độ dài truyện gốc, chọn thời lượng mục tiêu (35s nhanh gọn, 55s chuẩn, 90s truyện vừa, 120s–180s cho truyện dài tối đa 3 phút trên YouTube Shorts) và chia thành **4–15 phân đoạn (segments)** theo cấu trúc giữ chân người xem:
1. **Hook (0–4s)**: Đặt tình huống trớ trêu hoặc câu hỏi gây tò mò ngay câu đầu tiên.
2. **Mở màn**: Giới thiệu nhân vật đồng nhất trong bối cảnh làng quê.
3. **Leo thang**: Các màn đối đáp tung hứng hài hước (tăng số hồi/cảnh với truyện dài để không bị cắt xén tình tiết).
4. **Cao trào**: Hành động hoặc lời nói đẩy mâu thuẫn lên đỉnh điểm (`cameraMotion: "static-shake"`).
5. **Chốt hạ**: Cú twist gây cười cuối truyện kèm lời bình hóm hỉnh của Người kể chuyện.

### Bước 2 — Khóa Character Bible & Phân Vai Giọng Đọc
- Tạo đầy đủ dàn nhân vật theo đúng cốt truyện (tối đa 1–6 nhân vật chính + 1 `narrator` dẫn truyện trực tiếp; ví dụ truyện *Thầy bói xem voi* bắt buộc tạo đủ 5 ông thầy bói, không gộp bớt).
- Bố cục khung hình linh hoạt 1–5 nhân vật/cảnh: cảnh tụ họp hoặc cao trào đưa đủ cả nhóm nhân vật (tự động xếp 2 hàng so le); cảnh đối đáp chi tiết chỉ đưa 1–2 nhân vật đang tương tác để hình to rõ.
- Phân giọng đọc cố định cho từng nhân vật (`Charon`, `Puck`, `Fenrir`, `Kore`, `Zephyr`) để người xem nhận diện ngay khi đối thoại.
- Tách riêng 2 trường cho mỗi câu thoại:
  - `text`: Lời đọc cho AI TTS (cho phép nhịp cảm xúc như `<laugh>` hoặc `<breath>`, không chứa nhãn vai).
  - `subtitleText`: Phụ đề sạch hiển thị trên video (≤ 12 từ mỗi câu, không chứa thẻ XML hay chữ "Người kể").

### Bước 3 — Lồng Tiếng Giọng Miền Bắc & Đồng Bộ Phụ Đề
- Thiết lập chỉ dẫn phong cách TTS:
  `"Authentic Northern Vietnamese (Hanoi accent) folk storyteller, crisp Northern tones, lively comedic timing for YouTube Shorts."`
- Hỗ trợ đối thoại 2 nhân vật (`multiSpeakerVoiceConfig` với đúng 2 `speakerVoiceConfigs`) hoặc đơn thoại (`voiceConfig`).
- Đo chính xác thời lượng file WAV đầu ra (24kHz mono 16-bit) để tính mốc thời gian cho từng dòng phụ đề và file `.srt`.

### Bước 4 — Dựng Khung Hình 9:16 & Xuất MP4 Chuẩn YouTube Shorts
- Độ phân giải xuất: `1080×1920`, tốc độ khung hình `24fps`.
- Vùng an toàn hiển thị: Hook Banner phía trên (`y ≈ 128px`), phụ đề tự động ở khoảng `y ≈ 1300–1450px`.
- Trộn giọng lồng tiếng miền Bắc với nhạc nền ngũ cung (đàn tranh/sáo trúc nhẹ ở mức `15%–25%`), nén `libx264 (yuv420p)` + `aac (48kHz, 192kbps)` với `+faststart`.
