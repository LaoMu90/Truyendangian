import type {
  ActionType,
  CharacterForm,
  EmotionType,
  PacingMode,
  ScenePropId,
  SettingId,
  StoryPreset,
  StoryProject,
} from '../types/studio';

export const SETTING_ASSETS: Record<
  SettingId,
  { label: string; description: string; imageSrc: string }
> = {
  banyan_yard: {
    label: 'Sân đình cây đa',
    description: 'Mái đình cong, giếng đá và gốc đa đầu làng Bắc Bộ',
    imageSrc: '/src/assets/images/bg_village_banyan_1796997461130.jpg',
  },
  country_road: {
    label: 'Đường làng lũy tre',
    description: 'Con đường đất quanh co bên lũy tre xanh và đồng lúa chín',
    imageSrc: '/src/assets/images/bg_country_road_1796997460938.jpg',
  },
  thatched_house: {
    label: 'Nhà tranh sân gạch',
    description: 'Nếp nhà tranh vách đất, sân gạch đỏ và chum nước mưa',
    imageSrc: '/src/assets/images/bg_thatched_house_1796997462961.jpg',
  },
  village_market: {
    label: 'Chợ quê quán nước',
    description: 'Quán nước chè đầu ngõ và sạp hàng chợ quê tấp nập',
    imageSrc: '/src/assets/images/bg_village_market_1796997462903.jpg',
  },
  mandarin_hall: {
    label: 'Nhà gỗ phú ông',
    description: 'Gian nhà gỗ lim, sập gụ tủ chè và đèn lồng ấm áp',
    imageSrc: '/src/assets/images/bg_mandarin_hall_1796997464354.jpg',
  },
  garden_well: {
    label: 'Vườn nhà & Bờ giếng',
    description: 'Sân vườn gạch rêu, bụi chuối, giàn cây và góc giếng sau nhà',
    imageSrc: '/src/assets/images/bg_garden_well_1797007638102.jpg',
  },
  rice_paddy: {
    label: 'Cánh đồng lúa & Bờ đê',
    description: 'Đồng lúa chín vàng, bờ đê uốn lượn và dãy núi xa xa',
    imageSrc: '/src/assets/images/bg_rice_paddy_1797007639400.jpg',
  },
  river_dock: {
    label: 'Bến sông & Con đò',
    description: 'Cầu tre bên bến nước, con đò nhỏ và hàng liễu rủ',
    imageSrc: '/src/assets/images/bg_river_dock_1797007640204.jpg',
  },
  bamboo_forest: {
    label: 'Rừng trúc & Núi đá',
    description: 'Rừng trúc xanh thẳm, lối mòn xuyên núi và nắng sớm',
    imageSrc: '/src/assets/images/bg_bamboo_forest_1797007639561.jpg',
  },
  royal_palace: {
    label: 'Hoàng cung & Điện rồng',
    description: 'Sân rồng uy nghi, cột son chạm rồng và đèn lồng cung đình',
    imageSrc: '/src/assets/images/bg_royal_palace_1797007654990.jpg',
  },
  heaven_clouds: {
    label: 'Thiên đình & Mây trời',
    description: 'Cổng trời giữa biển mây ngũ sắc của Ngọc Hoàng, Ông Bụt, Cô Tiên',
    imageSrc: '/src/assets/images/bg_heaven_clouds_1797007654582.jpg',
  },
  village_festival: {
    label: 'Hội làng & Trống hội',
    description: 'Cờ ngũ sắc tung bay, trống hội và sân đình náo nhiệt ngày lễ',
    imageSrc: '/src/assets/images/bg_village_festival_1797007656484.jpg',
  },
};

export const CHARACTER_FORM_CATALOG: Record<
  CharacterForm,
  { label: string; description: string }
> = {
  human: { label: 'Nhân vật người dân gian', description: 'Đa dạng nam/nữ, trẻ em (cậu bé/cô bé), người lớn, cụ già' },
  ong_but: { label: 'Ông Bụt (Cưỡi mây, phất trần)', description: 'Râu tóc bạc phơ, hào quang ấm áp, áo đạo bào và cây phất trần' },
  co_tien: { label: 'Cô Tiên (Bay lụa, hoa sen)', description: 'Tóc tiên cài trâm hoa, dải lụa đào thướt tha và đũa/sen phép' },
  coconut_shell: { label: 'Sọ Dưa (Quả dừa biết nói)', description: 'Nhân vật hình sọ dừa tròn trĩnh biết lăn và nói cười' },
  animal_cat: { label: 'Con Mèo (Mèo Trạng Quỳnh)', description: 'Mèo tam thể / mèo mướp lanh lợi cho truyện Trạng' },
  animal_dog: { label: 'Con Chó vàng làng quê', description: 'Chú chó mực / chó vàng đứng bằng hai chân hoặc ngồi' },
  animal_frog: { label: 'Cóc / Ếch dân gian', description: 'Nhân vật Cóc cậu ông Trời đội mũ hoặc cầm gậy' },
  custom_svg: { label: 'Nhân vật tự tạo (AI Vector)', description: 'Tự động vẽ thêm khi truyện có nhân vật chưa có trong kho' },
};

export const SCENE_PROP_CATALOG: Record<ScenePropId, string> = {
  none: 'Không có',
  elephant: 'Con voi',
  pig: 'Con lợn',
  rooster: 'Con gà trống',
  cat: 'Con mèo',
  coconut_shell: 'Gáo dừa / Quả dừa',
  royal_feast: 'Mâm cỗ / Bát chả',
  bamboo_flute: 'Ống sáo trúc',
  magic_carambola: 'Cây khế chín vàng',
  gold_bag: 'Túi ba gang đựng vàng',
  magic_axe: 'Rìu vàng & Rìu bạc',
  bamboo_tree: 'Cây tre trăm đốt',
  rice_mortar: 'Cối giã gạo / Thúng thóc',
  royal_shoe: 'Chiếc hài gấm thêu vàng',
  fishing_basket: 'Giỏ tre bắt cua cá',
  ox_cart: 'Con trâu cày',
  painting_scroll: 'Cuộn tranh vẽ',
  wooden_sign: 'Biển gỗ bán cá',
  tea_set: 'Bộ ấm chén nước chè',
  gold_bowl: 'Bát vàng',
  stone_well: 'Giếng nước đá làng quê',
  well_goby_fish: 'Giếng nước & Cá bống (Tấm Cám)',
  custom_svg: 'Đạo cụ tự tạo (AI)',
};

export const ACTION_CATALOG: Record<ActionType, string> = {
  talking: 'Nói chuyện',
  pointing: 'Chỉ trỏ',
  walking: 'Bước đi',
  running: 'Chạy hớt hải',
  laughing: 'Cười nghiêng ngả',
  thinking: 'Gãi đầu suy nghĩ',
  bowing: 'Cúi chào lễ phép',
  kneeling: 'Quỳ lạy / Bẩm báo',
  cheering: 'Giơ tay reo mừng',
  using_prop: 'Dùng đạo cụ đang cầm',
  reaching_prop: 'Vươn tay sờ / chạm đạo cụ cảnh',
  fanning: 'Phẩy quạt giấy',
  swinging_cane: 'Vung gậy trúc',
  reading_scroll: 'Mở chiếu chỉ / Cuộn giấy đọc',
  smoking_pipe: 'Rít điếu cày phả khói',
  counting_coins: 'Đếm / tung túi tiền vàng',
  carrying_load: 'Gánh đòn gánh quang gánh',
  painting: 'Múa bút lông vẽ chữ',
};

export const EMOTION_CATALOG: Record<EmotionType, string> = {
  funny: 'Hóm hỉnh',
  proud: 'Hãnh diện',
  shocked: 'Ngỡ ngàng',
  angry: 'Tức giận',
  whisper: 'Thì thầm',
  laugh: 'Cười sảng khoái',
};

export const STORY_PRESETS: StoryPreset[] = [
  {
    id: 'thay-boi-xem-voi',
    title: 'Thầy bói xem voi',
    era: 'Dân gian Bắc Bộ',
    summary: 'Năm ông thầy bói mù mỗi ông sờ một bộ phận con voi rồi cãi nhau to.',
    content: 'Thầy bói xem voi',
  },
  {
    id: 'tam-nuoi-ca-bong',
    title: 'Tấm Cám - Nuôi cá bống',
    era: 'Cổ tích Việt Nam',
    summary: 'Cô Tấm gọi "Bống bống bang bang" bên giếng nước và được Ông Bụt giúp đỡ.',
    content: 'Tấm Cám - Nuôi cá bống dưới giếng',
  },
  {
    id: 'so-dua',
    title: 'Sọ Dưa đi chăn bò',
    era: 'Cổ tích dân gian',
    summary: 'Chàng Sọ Dưa tròn lăn lóc thổi sáo chăn bò khiến cô út nhà phú ông đem lòng thương.',
    content: 'Sọ Dưa đi chăn bò',
  },
  {
    id: 'trang-quynh-nuoi-meo',
    title: 'Trạng Quỳnh lấy mèo của chúa',
    era: 'Truyện Trạng Quỳnh',
    summary: 'Trạng Quỳnh dạy mèo ăn cơm hẩm để trêu chọc thói xa hoa nơi phủ chúa.',
    content: 'Trạng Quỳnh lấy mèo của chúa',
  },
  {
    id: 'lon-cuoi-ao-moi',
    title: 'Lợn cưới áo mới',
    era: 'Truyện dân gian khoe của',
    summary: 'Hai anh chàng thích khoe của gặp nhau giữa đường làng.',
    content: 'Lợn cưới áo mới',
  },
  {
    id: 'treo-bien',
    title: 'Treo biển',
    era: 'Dân gian trào phúng',
    summary: 'Anh hàng cá treo tấm biển "Ở đây có bán cá tươi" và nghe lời góp ý của mọi người.',
    content: 'Treo biển',
  },
  {
    id: 'coc-kien-troi',
    title: 'Cóc kiện trời',
    era: 'Dân gian Bắc Bộ',
    summary: 'Cậu Cóc dũng cảm dẫn Cua, Gấu, Cọp lên thiên đình đòi mưa cho dân làng.',
    content: 'Cóc kiện trời',
  },
  {
    id: 'cay-khe',
    title: 'Ăn khế trả vàng',
    era: 'Cổ tích dân gian',
    summary: 'Người em hiền lành chăm cây khế được chim thần chở ra đảo vàng bằng túi ba gang.',
    content: 'Ăn khế trả vàng',
  },
];

export const VOICE_PRESETS = [
  { id: 'Charon', label: 'Cụ Đồ Bắc (Trầm ấm, dí dỏm)' },
  { id: 'Puck', label: 'Anh Tễu (Nhanh nhẹn, hóm hỉnh)' },
  { id: 'Fenrir', label: 'Phú Ông (Bệ vệ, hài hước)' },
  { id: 'Kore', label: 'Chị Dậu / Cô Tấm (Dịu dàng, sắc sảo)' },
  { id: 'Zephyr', label: 'Bà Hàng Xóm (Tươi vui, lanh lợi)' },
] as const;

export interface ShortsDurationPreset {
  id: PacingMode;
  durationSec: number;
  shortLabel: string;
  title: string;
  segmentsHint: string;
  description: string;
}

export const SHORTS_DURATION_PRESETS: ShortsDurationPreset[] = [
  {
    id: 'fast_shorts',
    durationSec: 35,
    shortLabel: '35s',
    title: 'Nhanh gọn',
    segmentsHint: '4–5 cảnh',
    description: 'Nhịp dồn dập cho truyện ngắn 1 cú twist.',
  },
  {
    id: 'classic_folk',
    durationSec: 55,
    shortLabel: '55s',
    title: 'Chuẩn Shorts',
    segmentsHint: '5–7 cảnh',
    description: 'Cân đối lời kể và đối đáp dân gian.',
  },
  {
    id: 'extended_shorts',
    durationSec: 90,
    shortLabel: '90s',
    title: 'Truyện vừa',
    segmentsHint: '7–10 cảnh',
    description: 'Phù hợp truyện nhiều lời thoại tung hứng.',
  },
  {
    id: 'long_story',
    durationSec: 120,
    shortLabel: '120s',
    title: 'Truyện dài',
    segmentsHint: '9–12 cảnh',
    description: 'Giữ trọn tình tiết truyện cổ tích, Trạng Quỳnh.',
  },
  {
    id: 'full_3min',
    durationSec: 180,
    shortLabel: '180s',
    title: 'Tối đa 3p',
    segmentsHint: '12–15 cảnh',
    description: 'Chuyển thể đầy đủ truyện dài chuẩn Shorts 3 phút.',
  },
];

export function generateSkillMarkdown(project?: StoryProject | null): string {
  const customSection = project
    ? `\n## Hồ Sơ Dự Án Đang Áp Dụng: "${project.storyTitle}"\n\n### Nhân vật đồng nhất\n${project.characters
        .map(
          (c) =>
            `- **${c.name}** (${c.role}) [${c.characterForm}${c.isAutoCreated ? ' - Tự động tạo mới' : ''}]: Trang phục \`${c.outfitStyle}\` (${c.outfitColor}), mũ \`${c.hatStyle}\`, đạo cụ \`${c.prop}\`, câu cửa miệng "${c.northernTrait}", giọng \`${c.voiceName}\`.`
        )
        .join('\n')}\n\n### Phân đoạn kịch bản\n${project.segments
        .map(
          (s) =>
            `- **Cảnh ${s.index} (${s.beatLabel})** [${SETTING_ASSETS[s.settingId]?.label ?? s.settingId}]:\n${s.lines
              .map((l) => `  - *${l.speakerName}*: "${l.text}"`)
              .join('\n')}`
        )
        .join('\n')}\n`
    : '';

  return `---
name: vietnamese-folk-comedy-shorts
description: >
  Skill sản xuất trọn gói video hoạt hình YouTube Shorts (9:16, 1080x1920) từ
  tiêu đề hoặc nội dung truyện dân gian Việt Nam, đảm bảo đồng nhất nhân vật,
  12 bối cảnh làng quê & cổ tích Bắc Bộ, lồng tiếng giọng miền Bắc, tự động bổ sung nhân vật/đạo cụ mới
  khi chưa có trong kho tài nguyên và xuất phụ đề tự động.
---

# Quy Trình Sản Xuất Video Hoạt Hình Truyện Dân Gian (YouTube Shorts)

## 1. Nguyên Tắc Cốt Lõi
- **Định dạng**: Dọc 9:16 (1080x1920), thời lượng linh hoạt 25–180 giây (4–15 phân đoạn tùy độ dài truyện, hỗ trợ tối đa 3 phút trên YouTube Shorts).
- **Ngôn ngữ & Giọng điệu**: 100% giọng điệu miền Bắc chuẩn mực, sử dụng khẩu khí dân gian Bắc Bộ (*"thưa các bác"*, *"ấy thế mà"*, *"chả là"*, *"cơ mà"*, *"rõ khổ"*, *"nhá"*). Tuyệt đối không chèn nhãn "Người kể chuyện" vào lời đọc.
- **Đồng nhất tuyệt đối & Tự mở rộng kho tài nguyên**: Khóa Character Bible từ kho có sẵn (\`human\`, \`ong_but\`, \`co_tien\`, \`coconut_shell\`, \`animal_cat\`, \`animal_dog\`, \`animal_frog\`) và đạo cụ dân gian (bao gồm \`well_goby_fish\` giếng nước & cá bống, \`stone_well\`...); nếu truyện xuất hiện nhân vật hoặc đạo cụ chưa có trong kho, AI tự động sinh vector \`custom_svg\` đồng nhất nét vẽ và lưu vào kho tài nguyên.

## 2. Bước 1 — Xây Dựng Character Bible & Storyboard
1. Nhận đầu vào: Chỉ cần **Tên truyện** hoặc **Nội dung truyện thô**.
2. Kiểm tra kho nhân vật/đạo cụ: Tạo đủ số nhân vật theo đúng cốt truyện (tối đa 6 nhân vật chính, ví dụ 5 ông thầy bói phải đủ 5 người), dùng mẫu có sẵn (Ông Bụt, Cô Tiên, Sọ Dưa, Mèo Trạng Quỳnh, Trạng Nguyên, Cô Tấm, Cậu bé/Cô bé, Phú Ông, Thầy Bói...) hoặc tự động tạo SVG nhân vật/đạo cụ mới nếu chưa có. Phân bổ 1–5 nhân vật/cảnh hợp lý (cảnh tụ họp đưa đủ nhóm, cảnh đối thoại riêng đưa 1–2 người).
3. Thay đổi linh hoạt **12 bối cảnh** theo từng tình huống truyện (*Sân đình cây đa, Đường làng lũy tre, Nhà tranh sân gạch, Chợ quê quán nước, Nhà gỗ phú ông, Vườn nhà & Bờ giếng, Cánh đồng lúa & Bờ đê, Bến sông & Con đò, Rừng trúc & Núi đá, Hoàng cung & Điện rồng, Thiên đình & Mây trời, Hội làng & Trống hội*).
4. Chia 4–15 nhịp theo thời lượng mục tiêu (25s–180s): **Hook (0–4s) -> Mở đầu -> Leo thang (nhiều hồi với truyện dài) -> Cao trào -> Chốt hạ**.

## 3. Bước 2 — Lồng Tiếng Giọng Miền Bắc & Căn Thời Gian Thực
- Tạo audio WAV cho từng phân đoạn với chỉ dẫn phong cách *"Authentic Northern Vietnamese (Hanoi accent) folk storyteller"*.
- Hỗ trợ đối thoại đa nhân vật trực tiếp tự nhiên, không đọc thành tiếng nhãn "Người kể chuyện".
- Đo thời lượng WAV chính xác đến mili-giây để đồng bộ khẩu hình miệng (lip-sync) và phụ đề.

## 4. Bước 3 — Dựng Hoạt Hình 2D & Xuất File MP4 Hoàn Chỉnh
- Render khung hình 1080x1920 (24fps) với chuyển động camera (Ken Burns zoom/pan/shake), nhấp nháy mắt, cử chỉ tay và khẩu hình đồng bộ âm thanh.
- Burn-in phụ đề tiếng Việt to rõ ở vùng an toàn YouTube Shorts (tránh bị che bởi nút Like/Caption).
- Trộn nhạc nền ngũ cung (đàn tranh / sáo trúc nhẹ) dưới giọng đọc và nén H.264/AAC (.mp4) + xuất kèm file phụ đề (.srt) và Metadata YouTube Shorts.
${customSection}`;
}

export interface GithubSkillFile {
  id: string;
  label: string;
  repoPath: string;
  content: string;
}

export function getGithubSkillFiles(project?: StoryProject | null): GithubSkillFile[] {
  const readmeContent = `# Làng Cười Shorts — Skill & Studio Hoạt Hình Truyện Dân Gian

Bộ công cụ và **AI Skill chuẩn hóa** giúp tự động chuyển thể **tên truyện** hoặc **nội dung truyện dân gian Việt Nam** thành video hoạt hình dọc **1080×1920 (YouTube Shorts)** có đồng nhất nhân vật, 12 bối cảnh phù hợp từng hoàn cảnh truyện, lồng tiếng giọng miền Bắc, tự động sinh thêm nhân vật/đạo cụ chưa có trong kho và xuất phụ đề tự động.

## Cấu Trúc Gói Skill Chia Sẻ Lên GitHub

\`\`\`text
├── README.md
└── skills/
    └── vietnamese-folk-comedy-shorts/
        ├── SKILL.md
        └── references/
            ├── northern_dialect_and_voices.md
            └── character_and_setting_schema.md
\`\`\`
`;

  const northernDialectRef = `# Quy Chuẩn Giọng Điệu Miền Bắc & Phân Vai Lồng Tiếng

## 1. Từ Vựng & Khẩu Khí Miền Bắc Bắt Buộc
- **Từ mở đầu / dẫn chuyện**: "Chả là...", "Thưa các bác...", "Ấy thế mà...", "Cơ mà...", "Rõ khổ..."
- **Từ đệm cuối câu**: "nhá", "đấy", "chứ lị", "cơ", "ạ", "đây này"
- **Thán từ dân gian Bắc Bộ**: "Ối giời ơi!", "Gớm thật!", "Khiếp!", "Úi chà!", "Bẩm cụ..."
- **Cấm dùng từ lệch vùng miền**: "hông", "nha", "dzậy", "mắc cười quá trời", "răng rứa".
- **Không đọc tên vai dẫn**: Không chèn "Người kể chuyện:" hay "Người kể truyện:" vào lời đọc.

## 2. Bảng Phân Vai Giọng Đọc (Gemini 3.8 TTS)
- **Charon**: Cụ Đồ / Giọng dẫn truyện chính (trầm ấm, nhấn nhá duyên dáng)
- **Puck**: Anh Tễu / Anh nông dân lém lỉnh (nhanh nhẹn, tinh nghịch)
- **Fenrir**: Phú Ông / Quan Huyện / Thầy Bói Cả (dày, bệ vệ, hài hước)
- **Kore**: Chị Hàng Cá / Cô Tấm (sắc sảo, rõ lời)
- **Zephyr**: Bà Hàng Xóm / Học Trò / Sọ Dưa (tươi sáng, lanh lợi)
`;

  const schemaRef = `# Quy Chuẩn Đồng Nhất Nhân Vật, Đạo Cụ & Mở Rộng Kho Tài Nguyên

## 1. 12 Bối Cảnh Đa Dạng Cho Từng Hoàn Cảnh Truyện (SettingId)
- \`banyan_yard\`: Sân đình cây đa & giếng nước
- \`country_road\`: Đường làng lũy tre & đồng lúa
- \`thatched_house\`: Nhà tranh vách đất & sân gạch
- \`village_market\`: Chợ quê & quán nước chè
- \`mandarin_hall\`: Nhà gỗ phú ông & công đường
- \`garden_well\`: Vườn nhà & bờ giếng rêu phong (nuôi cá bống)
- \`rice_paddy\`: Cánh đồng lúa & bờ đê chăn trâu
- \`river_dock\`: Bến sông, cầu tre & con đò
- \`bamboo_forest\`: Rừng trúc & núi đá thâm u
- \`royal_palace\`: Hoàng cung & điện rồng triều đình
- \`heaven_clouds\`: Thiên đình & mây trời ngũ sắc
- \`village_festival\`: Hội làng, cờ ngũ sắc & trống hội

## 2. Hình Thái Nhân Vật (CharacterForm)
- \`human\`: Nhân vật người dân gian (rõ nam/nữ, cậu bé/cô bé tỷ lệ nhỏ)
- \`ong_but\`: Ông Bụt cưỡi mây, hào quang, phất trần
- \`co_tien\`: Cô Tiên dải lụa đào, hoa sen phép
- \`coconut_shell\`: Sọ Dưa (quả dừa tròn biết nói)
- \`animal_cat\`: Con Mèo (truyện Trạng Quỳnh lấy mèo của chúa)
- \`animal_dog\`: Con Chó vàng làng quê
- \`animal_frog\`: Cóc / Ếch dân gian (Cóc kiện trời)
- \`custom_svg\`: Tự động tạo vector 2D đồng bộ khi truyện có nhân vật chưa có trong kho

## 3. Trang Phục & Đạo Cụ Mở Rộng
- \`outfitStyle\`: \`ao_dai_khan_dong\` | \`ao_nau_nong_dan\` | \`ao_tu_than_yem\` | \`quan_ao_phu_ong\` | \`thay_boi_kinh_den\` | \`trang_nguyen_ao_mao\` | \`co_tam_ao_yem\` | \`linh_le_trai\`
- \`sceneProp\`: \`none\` | \`elephant\` | \`pig\` | \`rooster\` | \`cat\` | \`coconut_shell\` | \`royal_feast\` | \`bamboo_flute\` | \`magic_carambola\` | \`ox_cart\` | \`painting_scroll\` | \`wooden_sign\` | \`tea_set\` | \`gold_bowl\` | \`stone_well\` | \`well_goby_fish\` | \`custom_svg\`
`;

  const files: GithubSkillFile[] = [
    {
      id: 'skill-md',
      label: 'SKILL.md',
      repoPath: 'skills/vietnamese-folk-comedy-shorts/SKILL.md',
      content: generateSkillMarkdown(project),
    },
    {
      id: 'readme-md',
      label: 'README.md',
      repoPath: 'README.md',
      content: readmeContent,
    },
    {
      id: 'dialect-ref',
      label: 'Giọng Bắc & TTS',
      repoPath: 'skills/vietnamese-folk-comedy-shorts/references/northern_dialect_and_voices.md',
      content: northernDialectRef,
    },
    {
      id: 'schema-ref',
      label: 'Schema Tài Nguyên',
      repoPath: 'skills/vietnamese-folk-comedy-shorts/references/character_and_setting_schema.md',
      content: schemaRef,
    },
  ];

  if (project) {
    const cleanProject = {
      storyTitle: project.storyTitle,
      hookBanner: project.hookBanner,
      primarySettingId: project.primarySettingId,
      characters: project.characters,
      segments: project.segments.map(({ audioBase64: _a, ...rest }) => rest),
      youtubeMeta: project.youtubeMeta,
    };
    files.push({
      id: 'example-json',
      label: 'Kịch bản mẫu JSON',
      repoPath: 'skills/vietnamese-folk-comedy-shorts/examples/sample_storyboard.json',
      content: JSON.stringify(cleanProject, null, 2),
    });
  }

  return files;
}
