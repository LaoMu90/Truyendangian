export type SettingId =
  | 'banyan_yard'
  | 'country_road'
  | 'thatched_house'
  | 'village_market'
  | 'mandarin_hall';

export type TimeOfDay = 'morning' | 'noon' | 'sunset' | 'evening';

export type OutfitStyle =
  | 'ao_dai_khan_dong'
  | 'ao_nau_nong_dan'
  | 'ao_tu_than_yem'
  | 'quan_ao_phu_ong'
  | 'thay_boi_kinh_den';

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
  | 'coin_pouch';

export type ScenePropId =
  | 'none'
  | 'elephant'
  | 'pig'
  | 'rooster'
  | 'wooden_sign'
  | 'tea_set'
  | 'gold_bowl'
  | 'stone_well';

export type VoiceName = 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr';

export type EmotionType = 'funny' | 'proud' | 'shocked' | 'angry' | 'whisper' | 'laugh';

export type ActionType = 'talking' | 'pointing' | 'walking' | 'laughing' | 'thinking' | 'bowing';

export type CameraMotion = 'zoom-in' | 'pan-left' | 'pan-right' | 'static-shake';

export interface CharacterDNA {
  id: string;
  name: string;
  role: string;
  gender: 'male' | 'female';
  ageGroup: 'young' | 'adult' | 'elder';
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

export interface NarrationLine {
  id: string;
  speakerId: string; // 'narrator' or character id
  speakerName: string;
  text: string;
  subtitleText: string;
  emotion: EmotionType;
  action: ActionType;
  characterIdsOnScreen: string[];
}

export interface StorySegment {
  id: string;
  index: number;
  beatLabel: string;
  settingId: SettingId;
  timeOfDay: TimeOfDay;
  sceneProp: ScenePropId;
  cameraMotion: CameraMotion;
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
  includeFolkMusic: boolean;
  folkMusicVolume: number;
  characters: CharacterDNA[];
  primarySettingId: SettingId;
  segments: StorySegment[];
  youtubeMeta: YouTubeShortsMeta;
  createdAt: string;
}

export interface StoryPreset {
  id: string;
  title: string;
  summary: string;
  era: string;
  content: string;
}
