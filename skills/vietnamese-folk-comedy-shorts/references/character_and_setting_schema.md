# Quy Chuẩn Đồng Nhất Nhân Vật & Bối Cảnh

## 1. Danh Sách 5 Bối Cảnh Làng Quê Bắc Bộ (`SettingId`)

| ID | Tên Bối Cảnh | Ứng Dụng Phù Hợp |
| :--- | :--- | :--- |
| `banyan_yard` | Sân đình cây đa & giếng nước | Cảnh tụ tập dân làng, thầy bói xem voi, xử kiện sân đình |
| `country_road` | Đường làng lũy tre & đồng lúa | Cảnh gặp gỡ dọc đường (Lợn cưới áo mới), đi chợ, đi thi |
| `thatched_house` | Nhà tranh vách đất & sân gạch | Sinh hoạt gia đình, chuyện vợ chồng, nhà thầy đồ nghèo |
| `village_market` | Chợ quê & quán nước chè | Cảnh buôn bán (Treo biển), nói khoác ở quán nước đầu ngõ |
| `mandarin_hall` | Nhà gỗ phú ông & công đường | Cảnh hầu quan, nhà giàu khoe của, chuyện Trạng đối đáp phú ông |

## 2. Cấu Trúc Hồ Sơ Nhân Vật (`CharacterDNA`)

```json
{
  "id": "char_1",
  "name": "Thầy Bói Cả",
  "role": "Thầy sờ vòi",
  "gender": "male",
  "ageGroup": "elder",
  "skinTone": "#EDC39C",
  "outfitStyle": "thay_boi_kinh_den",
  "outfitColor": "#3F2E26",
  "accentColor": "#B91C1C",
  "hatStyle": "khan_xep",
  "beardStyle": "goatee",
  "hasDarkGlasses": true,
  "prop": "bamboo_cane",
  "heightScale": 1.0,
  "personality": "Hay cãi cùn, tự tin thái quá",
  "northernTrait": "Tưởng thế nào, hóa ra...",
  "voiceName": "Puck"
}
```

### Giá Trị Hợp Lệ
- **`outfitStyle`**: `ao_dai_khan_dong` | `ao_nau_nong_dan` | `ao_tu_than_yem` | `quan_ao_phu_ong` | `thay_boi_kinh_den`
- **`hatStyle`**: `khan_xep` | `non_la` | `mu_canh_chuon` | `khan_mo_qua` | `none`
- **`beardStyle`**: `none` | `goatee` | `long_elder` | `mustache`
- **`prop`**: `none` | `bamboo_cane` | `paper_fan` | `scroll` | `water_pipe` | `coin_pouch`
- **`sceneProp`**: `none` | `elephant` | `pig` | `rooster` | `wooden_sign` | `tea_set` | `gold_bowl` | `stone_well`
- **`cameraMotion`**: `zoom-in` | `pan-left` | `pan-right` | `static-shake`
