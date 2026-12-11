# Quy Chuẩn Đồng Nhất Nhân Vật, Đạo Cụ & Mở Rộng Kho Tài Nguyên

## 1. Danh Sách 12 Bối Cảnh Đa Dạng (`SettingId`)

| ID | Tên Bối Cảnh | Ứng Dụng Phù Hợp |
| :--- | :--- | :--- |
| `banyan_yard` | Sân đình cây đa & giếng nước | Cảnh tụ tập dân làng, thầy bói xem voi, xử kiện sân đình |
| `country_road` | Đường làng lũy tre & đồng lúa | Cảnh gặp gỡ dọc đường (Lợn cưới áo mới), đi chơi làng |
| `thatched_house` | Nhà tranh vách đất & sân gạch | Sinh hoạt gia đình, chuyện vợ chồng, nhà thầy đồ nghèo |
| `village_market` | Chợ quê & quán nước chè | Cảnh buôn bán (Treo biển), nói khoác ở quán nước đầu ngõ |
| `mandarin_hall` | Nhà gỗ phú ông & phủ chúa | Cảnh hầu quan, phủ chúa Trịnh (Trạng Quỳnh lấy mèo), nhà phú ông |
| `garden_well` | Vườn nhà & bờ giếng rêu phong | Cảnh sau vườn nhà, Tấm nuôi cá bống dưới giếng |
| `rice_paddy` | Cánh đồng lúa & bờ đê | Cảnh chăn trâu, Sọ Dưa chăn bò thổi sáo, đi cày |
| `river_dock` | Bến sông, cầu tre & con đò | Cảnh qua đò, bắt cá tép, bến nước, nhìn ra biển |
| `bamboo_forest` | Rừng trúc & núi đá thâm u | Cảnh đốn củi, gặp thú rừng, Cây Tre Trăm Đốt |
| `royal_palace` | Hoàng cung & điện rồng | Cảnh triều đình, gặp vua, thử hài, vinh quy |
| `heaven_clouds` | Thiên đình & mây trời | Cảnh Cóc kiện trời, Ngọc Hoàng, Ông Bụt / Cô Tiên giáng trần |
| `village_festival` | Hội làng & trống hội | Cảnh cờ ngũ sắc, lễ hội đầu xuân, đông vui náo nhiệt |

## 2. Hình Thái Nhân Vật (`CharacterForm`) & Phân Biệt Giới Tính / Độ Tuổi

- `human`: Nhân vật người dân gian phân tách rõ nét giới tính & lứa tuổi:
  - **Nam (`male`)**: Tóc ngắn/búi củ tỏi, áo dài nam / áo nâu / áo gấm dáng thẳng, quần ống rộng.
  - **Nữ (`female`)**: Tóc dài mượt rẽ ngôi cài trâm (hoặc búi cao với bà lão), hàng mi cong, yếm đào / áo tứ thân / váy đụp / tà áo dài thắt eo mềm mại.
  - **Trẻ em (`ageGroup: "child"` — Cậu bé / Cô bé)**: Tỷ lệ nhỏ hơn rõ rệt (`heightScale: 0.66–0.72`), cậu bé tóc chỏm ba vá tinh nghịch, cô bé buộc hai chỏm nơ xinh xắn.
- `ong_but`: **Ông Bụt** hiền từ với râu tóc bạc phơ, vầng hào quang nhẹ, cưỡi mây ngũ sắc, áo đạo bào và cầm cây phất trần.
- `co_tien`: **Cô Tiên** duyên dáng tóc tiên cài trâm hoa, dải lụa đào bay phấp phới trên nền mây hồng lấp lánh, tay cầm hoa sen phép.
- `coconut_shell`: Nhân vật **Sọ Dưa** (quả dừa tròn biết lăn, chớp mắt và nói cười)
- `animal_cat`: **Con Mèo** (truyện Trạng Quỳnh lấy mèo của chúa, mèo ăn vụng)
- `animal_dog`: **Con Chó vàng** làng quê
- `animal_frog`: **Cóc / Ếch** dân gian (Cóc kiện trời)
- `custom_svg`: Tự động tạo vector 2D đồng bộ nét mực `#1E1B18` khi truyện xuất hiện nhân vật đặc biệt khác chưa có trong kho (ví dụ: Con Cọp, Cá Bống, Chú Cuội...)

## 3. Trang Phục & Đạo Cụ Mở Rộng

- **`outfitStyle`**: `ao_dai_khan_dong` | `ao_nau_nong_dan` | `ao_tu_than_yem` | `quan_ao_phu_ong` | `thay_boi_kinh_den` | `trang_nguyen_ao_mao` | `co_tam_ao_yem` | `linh_le_trai`
- **`hatStyle`**: `khan_xep` | `non_la` | `mu_canh_chuon` | `khan_mo_qua` | `none`
- **`beardStyle`**: `none` | `goatee` | `long_elder` | `mustache`
- **`prop` (cầm tay)**: `none` | `bamboo_cane` | `paper_fan` | `scroll` | `water_pipe` | `coin_pouch` | `paint_brush` | `carrying_pole`
- **`sceneProp` (sân khấu)**: `none` | `elephant` | `pig` | `rooster` | `cat` | `coconut_shell` | `royal_feast` | `bamboo_flute` | `magic_carambola` | `ox_cart` | `painting_scroll` | `wooden_sign` | `tea_set` | `gold_bowl` | `stone_well` | `well_goby_fish` | `custom_svg`
- **`cameraMotion`**: `zoom-in` | `pan-left` | `pan-right` | `static-shake`
