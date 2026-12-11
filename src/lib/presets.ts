import type { SettingId, StoryPreset, StoryProject } from '../types/studio';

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
    id: 'lon-cuoi-ao-moi',
    title: 'Lợn cưới áo mới',
    era: 'Truyện cười khoe của',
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
    id: 'tam-dai-con-ga',
    title: 'Tam đại con gà',
    era: 'Truyện cười học trò',
    summary: 'Thầy đồ dốt dạy học trò chữ "kê" thành "con dủ dỉ".',
    content: 'Tam đại con gà',
  },
  {
    id: 'noi-doi-gap-nhau',
    title: 'Nói dối gặp nhau',
    era: 'Truyện cười dân gian',
    summary: 'Hai anh hay nói khoác gặp nhau ở quán nước đầu làng, đấu khẩu xem ai phét lác tài hơn.',
    content: 'Nói dối gặp nhau',
  },
  {
    id: 'chet-vi-an-tham',
    title: 'Nhưng nó phải bằng hai mày',
    era: 'Truyện Trạng / Lý trưởng',
    summary: 'Thầy Lý xử kiện vụ Cải và Ngô với đòn cân nặng nhẹ cực hài.',
    content: 'Nhưng nó phải bằng hai mày',
  },
];

export const VOICE_PRESETS = [
  { id: 'Charon', label: 'Cụ Đồ Bắc (Trầm ấm, dí dỏm)' },
  { id: 'Puck', label: 'Anh Tễu (Nhanh nhẹn, hóm hỉnh)' },
  { id: 'Fenrir', label: 'Phú Ông (Bệ vệ, hài hước)' },
  { id: 'Kore', label: 'Chị Dậu / Cô Tấm (Dịu dàng, sắc sảo)' },
  { id: 'Zephyr', label: 'Bà Hàng Xóm (Tươi vui, lanh lợi)' },
] as const;

export function generateSkillMarkdown(project?: StoryProject | null): string {
  const customSection = project
    ? `\n## Hồ Sơ Dự Án Đang Áp Dụng: "${project.storyTitle}"\n\n### Nhân vật đồng nhất\n${project.characters
        .map(
          (c) =>
            `- **${c.name}** (${c.role}): Trang phục \`${c.outfitStyle}\` (${c.outfitColor}), mũ \`${c.hatStyle}\`, đạo cụ \`${c.prop}\`, câu cửa miệng "${c.northernTrait}", giọng \`${c.voiceName}\`.`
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
  tiêu đề hoặc nội dung truyện cười dân gian Việt Nam, đảm bảo đồng nhất nhân vật,
  bối cảnh làng quê Bắc Bộ, lồng tiếng giọng miền Bắc và phụ đề tự động.
---

# Quy Trình Sản Xuất Video Hoạt Hình Truyện Cười Dân Gian (YouTube Shorts)

## 1. Nguyên Tắc Cốt Lõi
- **Định dạng**: Dọc 9:16 (1080x1920), thời lượng tối ưu 35–55 giây (4–6 phân đoạn).
- **Ngôn ngữ & Giọng điệu**: 100% giọng điệu miền Bắc chuẩn mực, sử dụng khẩu khí dân gian Bắc Bộ (*"thưa các bác"*, *"ấy thế mà"*, *"chả là"*, *"cơ mà"*, *"rõ khổ"*, *"nhá"*).
- **Đồng nhất tuyệt đối**: Thiết lập Character Bible cố định (trang phục truyền thống, màu sắc, mũ/khăn xếp, râu, đạo cụ) và Setting Bible cố định trước khi dựng cảnh.

## 2. Bước 1 — Xây Dựng Character Bible & Storyboard
1. Nhận đầu vào: Chỉ cần **Tên truyện** (AI tự tái hiện cốt truyện chuẩn) hoặc **Nội dung truyện thô**.
2. Khóa danh sách nhân vật (1–4 nhân vật) kèm mã màu trang phục, kiểu áo (*áo dài khăn đóng, áo nâu nông dân, áo tứ thân, áo gấm phú ông, thầy bói kính đen*) và phân vai giọng đọc.
3. Khóa bối cảnh Bắc Bộ (*Sân đình cây đa, Đường làng lũy tre, Nhà tranh sân gạch, Chợ quê quán nước, Nhà gỗ phú ông*).
4. Chia 4–6 nhịp: **Hook (0–4s) -> Mở đầu -> Leo thang -> Cao trào -> Chốt hạ gây cười**.

## 3. Bước 2 — Lồng Tiếng Giọng Miền Bắc & Căn Thời Gian Thực
- Tạo audio WAV cho từng phân đoạn với chỉ dẫn phong cách *"Authentic Northern Vietnamese (Hanoi accent) folk storyteller"*.
- Hỗ trợ đối thoại đa nhân vật (Người kể chuyện + Nhân vật) để tạo nhịp tung hứng tự nhiên.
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
  const readmeContent = `# Làng Cười Shorts — Skill & Studio Hoạt Hình Truyện Cười Dân Gian

Bộ công cụ và **AI Skill chuẩn hóa** giúp tự động chuyển thể **tên truyện** hoặc **nội dung truyện cười dân gian Việt Nam** thành video hoạt hình dọc **1080×1920 (YouTube Shorts)** có đồng nhất nhân vật, bối cảnh Bắc Bộ, lồng tiếng giọng miền Bắc và phụ đề tự động.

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

## Cách Cài Đặt & Sử Dụng Cho AI Agent

1. Đẩy thư mục \`skills/vietnamese-folk-comedy-shorts/\` cùng \`README.md\` lên repository GitHub của bạn.
2. Người dùng chỉ cần chép thư mục skill vào dự án (tương thích Gemini CLI, Claude Code, Cursor, Codex, AI Studio).
3. Gõ tên truyện (ví dụ: *"Thầy bói xem voi"*, *"Lợn cưới áo mới"*) hoặc dán nội dung truyện để AI tự xây dựng kịch bản, nhân vật đồng nhất và lời lồng tiếng miền Bắc.
`;

  const northernDialectRef = `# Quy Chuẩn Giọng Điệu Miền Bắc & Phân Vai Lồng Tiếng

## 1. Từ Vựng & Khẩu Khí Miền Bắc Bắt Buộc
- **Từ mở đầu / dẫn chuyện**: "Chả là...", "Thưa các bác...", "Ấy thế mà...", "Cơ mà...", "Rõ khổ..."
- **Từ đệm cuối câu**: "nhá", "đấy", "chứ lị", "cơ", "ạ", "đây này"
- **Thán từ dân gian Bắc Bộ**: "Ối giời ơi!", "Gớm thật!", "Khiếp!", "Úi chà!", "Bẩm cụ..."
- **Cấm dùng từ lệch vùng miền**: "hông", "nha", "dzậy", "mắc cười quá trời", "răng rứa".

## 2. Bảng Phân Vai Giọng Đọc (Gemini 3.8 TTS)
- **Charon**: Cụ Đồ / Người kể chuyện chính (trầm ấm, nhấn nhá duyên dáng)
- **Puck**: Anh Tễu / Anh nông dân lém lỉnh (nhanh nhẹn, tinh nghịch)
- **Fenrir**: Phú Ông / Quan Huyện / Thầy Bói Cả (dày, bệ vệ, hài hước)
- **Kore**: Chị Hàng Cá / Cô Tấm (sắc sảo, rõ lời)
- **Zephyr**: Bà Hàng Xóm / Học Trò (tươi sáng, lanh lợi)

## 3. Mẫu Prompt speechMetadata.style
\`\`\`text
Authentic Northern Vietnamese (Hanoi accent) folk storyteller, warm and witty comedic timing, crisp Northern Vietnamese pronunciation and tones, engaging YouTube Shorts pacing.
\`\`\`
`;

  const schemaRef = `# Quy Chuẩn Đồng Nhất Nhân Vật & Bối Cảnh

## 1. 5 Bối Cảnh Làng Quê Bắc Bộ (SettingId)
- \`banyan_yard\`: Sân đình cây đa & giếng nước
- \`country_road\`: Đường làng lũy tre & đồng lúa
- \`thatched_house\`: Nhà tranh vách đất & sân gạch
- \`village_market\`: Chợ quê & quán nước chè
- \`mandarin_hall\`: Nhà gỗ phú ông & công đường

## 2. Trường Khóa Nhân Vật (CharacterDNA)
- \`outfitStyle\`: \`ao_dai_khan_dong\` | \`ao_nau_nong_dan\` | \`ao_tu_than_yem\` | \`quan_ao_phu_ong\` | \`thay_boi_kinh_den\`
- \`hatStyle\`: \`khan_xep\` | \`non_la\` | \`mu_canh_chuon\` | \`khan_mo_qua\` | \`none\`
- \`beardStyle\`: \`none\` | \`goatee\` | \`long_elder\` | \`mustache\`
- \`prop\`: \`none\` | \`bamboo_cane\` | \`paper_fan\` | \`scroll\` | \`water_pipe\` | \`coin_pouch\`
- \`sceneProp\`: \`none\` | \`elephant\` | \`pig\` | \`rooster\` | \`wooden_sign\` | \`tea_set\` | \`gold_bowl\` | \`stone_well\`
- \`cameraMotion\`: \`zoom-in\` | \`pan-left\` | \`pan-right\` | \`static-shake\`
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
      label: 'Schema Nhân Vật',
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

