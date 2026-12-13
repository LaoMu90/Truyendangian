export type SettingId =
  | 'banyan_yard'
  | 'country_road'
  | 'thatched_house'
  | 'village_market'
  | 'mandarin_hall'
  | 'garden_well'
  | 'rice_paddy'
  | 'river_dock'
  | 'bamboo_forest'
  | 'royal_palace'
  | 'heaven_clouds'
  | 'village_festival';

export type TimeOfDay = 'morning' | 'noon' | 'sunset' | 'evening';

export type CharacterForm =
  | 'human'
  | 'ong_but'
  | 'co_tien'
  | 'coconut_shell'
  | 'animal_cat'
  | 'animal_dog'
  | 'animal_frog'
  | 'custom_svg';

export type OutfitStyle =
  | 'ao_dai_khan_dong'
  | 'ao_nau_nong_dan'
  | 'ao_tu_than_yem'
  | 'quan_ao_phu_ong'
  | 'thay_boi_kinh_den'
  | 'trang_nguyen_ao_mao'
  | 'co_tam_ao_yem'
  | 'linh_le_trai';

export type HatStyle =
  | 'khan_xep'
  | 'non_la'
  | 'mu_canh_chuon'
  | 'khan_mo_qua'
  | 'none';

export type BeardStyle = 'none' | 'goatee' | 'long_elder' | 'mustache';

export type CharacterProp =
  | 'none'
  | 'bamboo_cane'
  | 'paper_fan'
  | 'scroll'
  | 'water_pipe'
  | 'coin_pouch'
  | 'paint_brush'
  | 'carrying_pole';

export type ScenePropId =
  | 'none'
  | 'elephant'
  | 'pig'
  | 'rooster'
  | 'wooden_sign'
  | 'tea_set'
  | 'gold_bowl'
  | 'stone_well'
  | 'well_goby_fish'
  | 'cat'
  | 'coconut_shell'
  | 'royal_feast'
  | 'bamboo_flute'
  | 'magic_carambola'
  | 'ox_cart'
  | 'painting_scroll'
  | 'gold_bag'
  | 'magic_axe'
  | 'bamboo_tree'
  | 'rice_mortar'
  | 'royal_shoe'
  | 'fishing_basket'
  | 'custom_svg';

export type VoiceName = 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr';

export type EmotionType = 'funny' | 'proud' | 'shocked' | 'angry' | 'whisper' | 'laugh';

export type ActionType =
  | 'talking'
  | 'pointing'
  | 'walking'
  | 'laughing'
  | 'thinking'
  | 'bowing'
  | 'using_prop'
  | 'fanning'
  | 'swinging_cane'
  | 'reading_scroll'
  | 'smoking_pipe'
  | 'counting_coins'
  | 'carrying_load'
  | 'painting'
  | 'reaching_prop'
  | 'cheering'
  | 'kneeling'
  | 'running';

export type CameraMotion = 'zoom-in' | 'pan-left' | 'pan-right' | 'static-shake';

export type PacingMode =
  | 'fast_shorts'
  | 'classic_folk'
  | 'extended_shorts'
  | 'long_story'
  | 'full_3min';

export interface CharacterDNA {
  id: string;
  name: string;
  role: string;
  characterForm: CharacterForm;
  customSvgMarkup?: string;
  customSpriteId?: string;
  customSpriteUrl?: string;
  spriteStatus?: 'idle' | 'generating' | 'ready' | 'error';
  spriteError?: string;
  isAutoCreated?: boolean;
  gender: 'male' | 'female';
  ageGroup: 'child' | 'young' | 'adult' | 'elder';
  skinTone: string;
  outfitStyle: OutfitStyle;
  outfitColor: string;
  accentColor: string;
  hatStyle: HatStyle;
  beardStyle: BeardStyle;
  hasDarkGlasses: boolean;
  prop: CharacterProp;
  heightScale: number;
  personality: string;
  northernTrait: string;
  voiceName: VoiceName;
  voiceStylePrompt: string;
}

export interface SavedCharacterSprite {
  id: string;
  name: string;
  role: string;
  prompt: string;
  gender: 'male' | 'female';
  ageGroup: 'child' | 'young' | 'adult' | 'elder';
  source: 'ai-image' | 'ai-svg' | 'upload';
  mimeType: string;
  fileName: string;
  imageUrl: string;
  createdAt: string;
}

export interface CustomAssetItem {
  id: string;
  kind: 'character' | 'prop';
  name: string;
  description: string;
  svgMarkup: string;
  characterTemplate?: Partial<CharacterDNA>;
  createdAt: string;
}

export interface SavedBackgroundItem {
  id: string;
  name: string;
  description: string;
  prompt: string;
  tags: string[];
  settingId: SettingId;
  timeOfDay: TimeOfDay;
  source: 'ai-image' | 'ai-svg' | 'upload';
  mimeType: string;
  fileName: string;
  imageUrl: string;
  createdAt: string;
}

export type TransitionType = 'page_flip' | 'fade' | 'slide' | 'none';

export interface SavedProjectSummary {
  id: string;
  storyTitle: string;
  hookBanner: string;
  segmentCount: number;
  characterCount: number;
  primarySettingId: SettingId;
  previewBgUrl?: string;
  transitionStyle?: TransitionType;
  createdAt: string;
  updatedAt: string;
}

export interface NarrationLine {
  id: string;
  speakerId: string; // 'narrator' or character id
  speakerName: string;
  text: string;
  subtitleText: string;
  emotion: EmotionType;
  action: ActionType;
  comicStamp?: string;
  characterIdsOnScreen: string[];
}

export interface StorySegment {
  id: string;
  index: number;
  beatLabel: string;
  settingId: SettingId;
  customBackgroundId?: string;
  customBackgroundUrl?: string;
  customBackgroundName?: string;
  backgroundPrompt?: string;
  bgStatus?: 'idle' | 'generating' | 'ready' | 'error';
  bgError?: string;
  timeOfDay: TimeOfDay;
  sceneProp: ScenePropId;
  customPropName?: string;
  customPropDescription?: string;
  customPropSvg?: string;
  cameraMotion: CameraMotion;
  transition?: TransitionType;
  lines: NarrationLine[];
  audioBase64?: string;
  audioDurationSec?: number;
  audioMimeType?: string;
  ttsStatus?: 'idle' | 'generating' | 'ready' | 'error';
  ttsError?: string;
}

export interface YouTubeShortsMeta {
  title: string;
  description: string;
  hashtags: string[];
  pinnedComment: string;
}

export interface StoryProject {
  id: string;
  sourceTitle: string;
  sourceInput: string;
  storyTitle: string;
  hookBanner: string;
  visualThemeName: string;
  narratorVoiceName: VoiceName;
  narratorStyle: string;
  targetDurationSec?: number;
  includeFolkMusic: boolean;
  folkMusicVolume: number;
  transitionStyle?: TransitionType;
  characters: CharacterDNA[];
  primarySettingId: SettingId;
  segments: StorySegment[];
  youtubeMeta: YouTubeShortsMeta;
  createdAt: string;
  updatedAt?: string;
}

export interface StoryPreset {
  id: string;
  title: string;
  summary: string;
  era: string;
  content: string;
}
