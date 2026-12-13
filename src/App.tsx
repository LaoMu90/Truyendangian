import { useEffect, useState } from 'react';
import { ApiSettingsModal, type ApiConfigState } from './components/ApiSettingsModal';
import { BackgroundLibraryView } from './components/BackgroundLibraryView';
import { CharacterBibleView } from './components/CharacterBibleView';
import { Header, type StudioTab } from './components/Header';
import { ProjectsLibraryView } from './components/ProjectsLibraryView';
import { ShortsPreviewPlayer } from './components/ShortsPreviewPlayer';
import { SkillBlueprintView } from './components/SkillBlueprintView';
import { StoryboardEditor } from './components/StoryboardEditor';
import { StoryInputPanel } from './components/StoryInputPanel';
import { YouTubePublishView, type LatestExportInfo } from './components/YouTubePublishView';
import { exportProjectToMp4, type ExportProgressState } from './lib/exporter';
import { fetchJsonSafe } from './lib/safeFetch';
import type {
  CharacterDNA,
  CustomAssetItem,
  PacingMode,
  SavedBackgroundItem,
  SavedCharacterSprite,
  SavedProjectSummary,
  StoryProject,
  StorySegment,
  VoiceName,
} from './types/studio';

const INITIAL_DEMO_PROJECT: StoryProject = {
  id: 'demo-thay-boi-xem-voi',
  sourceTitle: 'Thầy bói xem voi',
  sourceInput: 'Thầy bói xem voi',
  storyTitle: 'Thầy Bói Xem Voi',
  hookBanner: '5 THẦY BÓI MÙ & CON VOI',
  visualThemeName: 'Hoạt Hình Dân Gian Bắc Bộ',
  narratorVoiceName: 'Charon',
  narratorStyle: 'Giọng kể chuyện Hà Nội ấm áp, nhấn nhá hài hước',
  includeFolkMusic: true,
  folkMusicVolume: 0.22,
  transitionStyle: 'page_flip',
  primarySettingId: 'banyan_yard',
  characters: [
    {
      id: 'char_1',
      name: 'Thầy Bói Cả',
      role: 'Thầy sờ vòi',
      characterForm: 'human',
      gender: 'male',
      ageGroup: 'elder',
      skinTone: '#EDC39C',
      outfitStyle: 'thay_boi_kinh_den',
      outfitColor: '#3F2E26',
      accentColor: '#B91C1C',
      hatStyle: 'khan_xep',
      beardStyle: 'goatee',
      hasDarkGlasses: true,
      prop: 'bamboo_cane',
      heightScale: 1.0,
      personality: 'Hay cãi cùn, tự tin thái quá',
      northernTrait: 'Tưởng thế nào, hóa ra...',
      voiceName: 'Puck',
      voiceStylePrompt: 'Stubborn elderly Northern Vietnamese fortune teller, comic argumentative tone',
    },
    {
      id: 'char_2',
      name: 'Thầy Bói Hai',
      role: 'Thầy sờ ngà',
      characterForm: 'human',
      gender: 'male',
      ageGroup: 'adult',
      skinTone: '#E8B88C',
      outfitStyle: 'ao_dai_khan_dong',
      outfitColor: '#1E3A5F',
      accentColor: '#D97706',
      hatStyle: 'khan_xep',
      beardStyle: 'mustache',
      hasDarkGlasses: true,
      prop: 'paper_fan',
      heightScale: 0.96,
      personality: 'Nóng nảy, hay gân cổ cãi',
      northernTrait: 'Nói có sách, mách có chứng nhá!',
      voiceName: 'Fenrir',
      voiceStylePrompt: 'Loud boastful Northern Vietnamese comic character voice',
    },
    {
      id: 'char_3',
      name: 'Thầy Bói Ba',
      role: 'Thầy sờ tai',
      characterForm: 'human',
      gender: 'male',
      ageGroup: 'adult',
      skinTone: '#EDC6A2',
      outfitStyle: 'ao_nau_nong_dan',
      outfitColor: '#7C4A2D',
      accentColor: '#047857',
      hatStyle: 'khan_xep',
      beardStyle: 'none',
      hasDarkGlasses: true,
      prop: 'coin_pouch',
      heightScale: 0.94,
      personality: 'Chắc mẩm mình đúng nhất',
      northernTrait: 'Bậy nào! Cái quạt thóc sờ sờ ra đây!',
      voiceName: 'Puck',
      voiceStylePrompt: 'Assertive Northern Vietnamese villager voice, comical certainty',
    },
    {
      id: 'char_4',
      name: 'Thầy Bói Tư',
      role: 'Thầy sờ chân',
      characterForm: 'human',
      gender: 'male',
      ageGroup: 'elder',
      skinTone: '#E5B285',
      outfitStyle: 'quan_ao_phu_ong',
      outfitColor: '#854D0E',
      accentColor: '#991B1B',
      hatStyle: 'khan_xep',
      beardStyle: 'long_elder',
      hasDarkGlasses: true,
      prop: 'bamboo_cane',
      heightScale: 1.05,
      personality: 'Bệ vệ, nói năng oang oang',
      northernTrait: 'Các bác nhầm to! Nó như cái cột đình!',
      voiceName: 'Fenrir',
      voiceStylePrompt: 'Booming elderly Northern Vietnamese comic character voice',
    },
    {
      id: 'char_5',
      name: 'Thầy Bói Út',
      role: 'Thầy sờ đuôi',
      characterForm: 'human',
      gender: 'male',
      ageGroup: 'young',
      skinTone: '#F1C9A5',
      outfitStyle: 'ao_nau_nong_dan',
      outfitColor: '#4D7C0F',
      accentColor: '#D97706',
      hatStyle: 'none',
      beardStyle: 'none',
      hasDarkGlasses: true,
      prop: 'bamboo_cane',
      heightScale: 0.9,
      personality: 'Lém lỉnh, hay xen ngang',
      northernTrait: 'Các bác nói sai bét cả rồi!',
      voiceName: 'Zephyr',
      voiceStylePrompt: 'Cheeky quick-talking Northern Vietnamese villager voice',
    },
  ],
  segments: [
    {
      id: 'seg_1',
      index: 1,
      beatLabel: 'Mở màn (5 thầy tụ họp)',
      settingId: 'banyan_yard',
      customBackgroundName: 'Sân đình cây đa đầu làng',
      backgroundPrompt: 'Sân đình làng Bắc Bộ cổ kính lát gạch đỏ, gốc cây đa cổ thụ râm mát, mái đình cong rêu phong, nắng sớm vàng ấm, khoảng sân rộng phía trước',
      bgStatus: 'idle',
      timeOfDay: 'morning',
      sceneProp: 'elephant',
      cameraMotion: 'zoom-in',
      ttsStatus: 'idle',
      lines: [
        {
          id: 'l_1_1',
          speakerId: 'narrator',
          speakerName: 'Dẫn truyện',
          text: 'Chả là nhân buổi ế hàng, năm ông thầy bói rủ nhau đi xem voi ở sân đình.',
          subtitleText: 'Nhân buổi ế hàng, năm ông thầy bói rủ nhau đi xem voi.',
          emotion: 'funny',
          action: 'walking',
          characterIdsOnScreen: ['char_1', 'char_2', 'char_3', 'char_4', 'char_5'],
        },
      ],
    },
    {
      id: 'seg_2',
      index: 2,
      beatLabel: 'Sờ vòi & Sờ ngà',
      settingId: 'banyan_yard',
      customBackgroundName: 'Sân đình cây đa đầu làng',
      backgroundPrompt: 'Sân đình làng Bắc Bộ cổ kính lát gạch đỏ, gốc cây đa cổ thụ râm mát, mái đình cong rêu phong, nắng sớm vàng ấm, khoảng sân rộng phía trước',
      bgStatus: 'idle',
      timeOfDay: 'morning',
      sceneProp: 'elephant',
      cameraMotion: 'pan-left',
      ttsStatus: 'idle',
      lines: [
        {
          id: 'l_2_1',
          speakerId: 'char_1',
          speakerName: 'Thầy Bói Cả',
          text: 'Tưởng con voi thế nào! Hóa ra nó sun sun như con đỉa ấy các bác ạ!',
          subtitleText: 'Tưởng thế nào! Nó sun sun như con đỉa ấy!',
          emotion: 'proud',
          action: 'reaching_prop',
          characterIdsOnScreen: ['char_1', 'char_2'],
        },
        {
          id: 'l_2_2',
          speakerId: 'char_2',
          speakerName: 'Thầy Bói Hai',
          text: 'Không phải! Tôi sờ tận tay, nó chần chẫn như cái đòn càn cơ mà!',
          subtitleText: 'Không phải! Nó chần chẫn như cái đòn càn cơ mà!',
          emotion: 'angry',
          action: 'fanning',
          characterIdsOnScreen: ['char_1', 'char_2'],
        },
      ],
    },
    {
      id: 'seg_3',
      index: 3,
      beatLabel: 'Sờ tai & Sờ chân',
      settingId: 'country_road',
      customBackgroundName: 'Đường đất lũy tre làng',
      backgroundPrompt: 'Con đường đất đỏ uốn lượn bên lũy tre xanh rì và cánh đồng lúa chín vàng ở làng quê Bắc Bộ giữa trưa nắng trong',
      bgStatus: 'idle',
      timeOfDay: 'noon',
      sceneProp: 'elephant',
      cameraMotion: 'pan-right',
      ttsStatus: 'idle',
      lines: [
        {
          id: 'l_3_1',
          speakerId: 'char_3',
          speakerName: 'Thầy Bói Ba',
          text: 'Bậy nào! Con voi nó bè bè như cái quạt thóc sờ sờ ra đây này!',
          subtitleText: 'Bậy nào! Nó bè bè như cái quạt thóc đây này!',
          emotion: 'proud',
          action: 'reaching_prop',
          characterIdsOnScreen: ['char_3', 'char_4'],
        },
        {
          id: 'l_3_2',
          speakerId: 'char_4',
          speakerName: 'Thầy Bói Tư',
          text: 'Các bác nhầm to! Bốn chân nó sừng sững như cái cột đình ấy chứ!',
          subtitleText: 'Nhầm to! Nó sừng sững như cái cột đình ấy chứ!',
          emotion: 'angry',
          action: 'swinging_cane',
          characterIdsOnScreen: ['char_3', 'char_4'],
        },
      ],
    },
    {
      id: 'seg_4',
      index: 4,
      beatLabel: 'Chốt hạ (5 thầy hỗn chiến)',
      settingId: 'banyan_yard',
      customBackgroundName: 'Sân đình cây đa đầu làng',
      backgroundPrompt: 'Sân đình làng Bắc Bộ cổ kính lát gạch đỏ, gốc cây đa cổ thụ râm mát, mái đình cong rêu phong, nắng trưa rực rỡ',
      bgStatus: 'idle',
      timeOfDay: 'noon',
      sceneProp: 'elephant',
      cameraMotion: 'static-shake',
      ttsStatus: 'idle',
      lines: [
        {
          id: 'l_4_1',
          speakerId: 'char_5',
          speakerName: 'Thầy Bói Út',
          text: 'Các bác nói sai bét cả rồi! Nó tun tủn như cái chổi sể cùn đây này!',
          subtitleText: 'Sai bét! Nó tun tủn như cái chổi sể cùn đây này!',
          emotion: 'shocked',
          action: 'pointing',
          characterIdsOnScreen: ['char_1', 'char_2', 'char_3', 'char_4', 'char_5'],
        },
        {
          id: 'l_4_2',
          speakerId: 'narrator',
          speakerName: 'Dẫn truyện',
          text: 'Thế là năm thầy cãi nhau to, rút gậy phang nhau toạc đầu chảy máu, rõ khổ!',
          subtitleText: 'Thế là năm thầy phang nhau toạc đầu, rõ khổ!',
          emotion: 'laugh',
          action: 'swinging_cane',
          characterIdsOnScreen: ['char_1', 'char_2', 'char_3', 'char_4', 'char_5'],
        },
      ],
    },
  ],
  youtubeMeta: {
    title: 'Thầy Bói Xem Voi phiên bản Hoạt Hình Dân Gian 😂 #Shorts',
    description:
      'Câu chuyện dân gian Việt Nam kinh điển với giọng kể miền Bắc dí dỏm. Hãy đăng ký kênh để xem thêm nhiều truyện dân gian làng quê!',
    hashtags: ['#TruyenDanGian', '#ThayBoiXemVoi', '#HoatHinhVietNam', '#Shorts'],
    pinnedComment: 'Các bác thấy ông thầy bói nào cãi cùn nhất?',
  },
  createdAt: new Date().toISOString(),
};

const STORAGE_KEY = 'lang_cuoi_shorts_draft_v1';
const CUSTOM_ASSETS_KEY = 'lang_cuoi_custom_assets_v1';

export default function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>('storyboard');
  const [titleOrText, setTitleOrText] = useState('Thầy bói xem voi');
  const [narratorVoice, setNarratorVoice] = useState<VoiceName>('Charon');
  const [pacingMode, setPacingMode] = useState<PacingMode>('fast_shorts');
  const [targetDurationSec, setTargetDurationSec] = useState<number>(35);

  const [customAssets, setCustomAssets] = useState<CustomAssetItem[]>(() => {
    try {
      const saved = localStorage.getItem(CUSTOM_ASSETS_KEY);
      if (saved) return JSON.parse(saved) as CustomAssetItem[];
    } catch {
      // Ignore storage errors
    }
    return [];
  });

  const [project, setProject] = useState<StoryProject | null>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as StoryProject;
        if (parsed.id === 'demo-thay-boi-xem-voi' && (parsed.characters?.length ?? 0) < 5) {
          return INITIAL_DEMO_PROJECT;
        }
        return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return INITIAL_DEMO_PROJECT;
  });

  const [activeSegmentId, setActiveSegmentId] = useState<string | null>(
    () => project?.segments[0]?.id ?? null
  );
  const [isGeneratingStory, setIsGeneratingStory] = useState(false);
  const [isGeneratingAudio, setIsGeneratingAudio] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exportState, setExportState] = useState<ExportProgressState>({
    phase: 'idle',
    percent: 0,
    message: '',
  });
  const [apiConfig, setApiConfig] = useState<ApiConfigState | null>(null);
  const [isApiModalOpen, setIsApiModalOpen] = useState(false);
  const [savedBackgrounds, setSavedBackgrounds] = useState<SavedBackgroundItem[]>([]);
  const [savedSprites, setSavedSprites] = useState<SavedCharacterSprite[]>([]);
  const [savedProjects, setSavedProjects] = useState<SavedProjectSummary[]>([]);
  const [isSavingProject, setIsSavingProject] = useState(false);
  const [lastSavedMessage, setLastSavedMessage] = useState<string | null>(null);
  const [loadingProjectId, setLoadingProjectId] = useState<string | null>(null);
  const [isGeneratingBackgrounds, setIsGeneratingBackgrounds] = useState(false);
  const [regeneratingPropSegId, setRegeneratingPropSegId] = useState<string | null>(null);
  const [latestExport, setLatestExport] = useState<LatestExportInfo | null>(null);

  const refreshSavedProjects = () => {
    fetchJsonSafe<{ items: SavedProjectSummary[] }>('/api/projects')
      .then((res) => setSavedProjects(Array.isArray(res.items) ? res.items : []))
      .catch(() => {
        // Ignore load error
      });
  };

  useEffect(() => {
    fetchJsonSafe<ApiConfigState>('/api/settings/api-config')
      .then((cfg) => setApiConfig(cfg))
      .catch(() => {
        // Ignore initial load error
      });
    fetchJsonSafe<{ items: SavedBackgroundItem[] }>('/api/backgrounds')
      .then((res) => setSavedBackgrounds(Array.isArray(res.items) ? res.items : []))
      .catch(() => {
        // Ignore initial load error
      });
    fetchJsonSafe<{ items: SavedCharacterSprite[] }>('/api/characters/library')
      .then((res) => setSavedSprites(Array.isArray(res.items) ? res.items : []))
      .catch(() => {
        // Ignore initial load error
      });
    fetchJsonSafe<{ ok: boolean; latestExport: LatestExportInfo | null }>('/api/exports/latest')
      .then((res) => {
        if (res.latestExport) setLatestExport(res.latestExport);
      })
      .catch(() => {
        // Ignore initial load error
      });
    refreshSavedProjects();
  }, []);

  const handleSaveCurrentProject = async () => {
    if (!project) return;
    setIsSavingProject(true);
    setErrorMsg(null);
    try {
      const res = await fetchJsonSafe<{ ok: boolean; item: SavedProjectSummary }>('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project }),
      });
      setSavedProjects((prev) => [res.item, ...prev.filter((p) => p.id !== res.item.id)]);
      setLastSavedMessage(`Đã lưu dự án "${res.item.storyTitle}" lên ổ cứng.`);
      window.setTimeout(() => setLastSavedMessage(null), 4000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể lưu dự án lên ổ cứng.');
    } finally {
      setIsSavingProject(false);
    }
  };

  const handleOpenSavedProject = async (id: string) => {
    setLoadingProjectId(id);
    setErrorMsg(null);
    try {
      const res = await fetchJsonSafe<{ ok: boolean; project: StoryProject }>(
        `/api/projects/${encodeURIComponent(id)}`
      );
      setProject(res.project);
      setTitleOrText(res.project.sourceInput || res.project.storyTitle);
      setActiveSegmentId(res.project.segments[0]?.id ?? null);
      setExportState({ phase: 'idle', percent: 0, message: '' });
      setActiveTab('storyboard');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể mở dự án đã lưu.');
    } finally {
      setLoadingProjectId(null);
    }
  };

  const handleDuplicateSavedProject = async (id: string) => {
    setErrorMsg(null);
    try {
      const res = await fetchJsonSafe<{
        ok: boolean;
        item: SavedProjectSummary;
        project: StoryProject;
      }>(`/api/projects/${encodeURIComponent(id)}/duplicate`, {
        method: 'POST',
      });
      setSavedProjects((prev) => [res.item, ...prev.filter((p) => p.id !== res.item.id)]);
      setLastSavedMessage(`Đã nhân bản thành "${res.item.storyTitle}".`);
      window.setTimeout(() => setLastSavedMessage(null), 4000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể nhân bản dự án.');
    }
  };

  const handleDeleteSavedProject = async (id: string) => {
    setErrorMsg(null);
    try {
      await fetchJsonSafe(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' });
      setSavedProjects((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể xóa dự án.');
    }
  };

  // Save custom asset library to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_ASSETS_KEY, JSON.stringify(customAssets));
    } catch {
      // Ignore quota errors
    }
  }, [customAssets]);

  // Save lightweight draft metadata to localStorage (omitting bulky audio blobs if needed)
  useEffect(() => {
    if (!project) return;
    try {
      const stripped: StoryProject = {
        ...project,
        characters: project.characters.map((c) => ({
          ...c,
          spriteStatus: c.spriteStatus === 'generating' ? 'idle' : c.spriteStatus,
        })),
        segments: project.segments.map((s) => ({
          ...s,
          audioBase64: undefined,
          ttsStatus: s.audioBase64 ? 'idle' : s.ttsStatus,
          bgStatus: s.bgStatus === 'generating' ? 'idle' : s.bgStatus,
        })),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stripped));
    } catch {
      // Ignore quota errors
    }
  }, [project]);

  const upsertSavedBackground = (item: SavedBackgroundItem) => {
    setSavedBackgrounds((prev) => [item, ...prev.filter((b) => b.id !== item.id)]);
  };

  const upsertSavedSprite = (item: SavedCharacterSprite) => {
    setSavedSprites((prev) => [item, ...prev.filter((s) => s.id !== item.id)]);
  };

  const handleGenerateCharacterSprite = async (charId: string, forceNew = false) => {
    if (!project) return;
    const ch = project.characters.find((c) => c.id === charId);
    if (!ch) return;

    setProject((prev) =>
      prev
        ? {
            ...prev,
            characters: prev.characters.map((c) =>
              c.id === charId ? { ...c, spriteStatus: 'generating', spriteError: undefined } : c
            ),
          }
        : prev
    );

    try {
      const promptDesc = [
        ch.role,
        ch.personality,
        `trang phục ${ch.outfitStyle}`,
        ch.hatStyle !== 'none' ? `đội ${ch.hatStyle}` : '',
        ch.hasDarkGlasses ? 'đeo kính râm tròn gọng vàng' : '',
        ch.prop !== 'none' ? `cầm ${ch.prop}` : '',
      ]
        .filter(Boolean)
        .join(', ');

      const data = await fetchJsonSafe<{ ok: boolean; item: SavedCharacterSprite }>(
        '/api/characters/generate',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            spriteId: forceNew ? undefined : ch.customSpriteId,
            name: ch.name,
            role: ch.role,
            prompt: promptDesc,
            gender: ch.gender,
            ageGroup: ch.ageGroup,
            forceNew,
          }),
        }
      );

      upsertSavedSprite(data.item);
      setProject((prev) =>
        prev
          ? {
              ...prev,
              characters: prev.characters.map((c) =>
                c.id === charId
                  ? {
                      ...c,
                      customSpriteId: data.item.id,
                      customSpriteUrl: data.item.imageUrl,
                      spriteStatus: 'ready',
                      spriteError: undefined,
                    }
                  : c
              ),
            }
          : prev
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Không thể vẽ nhân vật AI Chibi.';
      setProject((prev) =>
        prev
          ? {
              ...prev,
              characters: prev.characters.map((c) =>
                c.id === charId ? { ...c, spriteStatus: 'error', spriteError: message } : c
              ),
            }
          : prev
      );
    }
  };

  const generateSegmentBackground = async (
    targetProject: StoryProject,
    segId: string,
    forceNew = false
  ): Promise<SavedBackgroundItem | null> => {
    const seg = targetProject.segments.find((s) => s.id === segId);
    if (!seg) return null;

    setProject((prev) =>
      prev
        ? {
            ...prev,
            segments: prev.segments.map((s) =>
              s.id === segId ? { ...s, bgStatus: 'generating', bgError: undefined } : s
            ),
          }
        : prev
    );

    try {
      const cleanName =
        seg.customBackgroundName?.trim() ||
        `${targetProject.storyTitle} - ${seg.beatLabel || `Cảnh ${seg.index}`}`;
      const cleanPrompt =
        seg.backgroundPrompt?.trim() ||
        `${cleanName}, bối cảnh truyện dân gian Việt Nam "${targetProject.storyTitle}", ${seg.beatLabel}`;

      const data = await fetchJsonSafe<{
        ok: boolean;
        item: SavedBackgroundItem;
        reused?: boolean;
      }>('/api/backgrounds/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          backgroundId: forceNew ? undefined : seg.customBackgroundId,
          name: cleanName,
          description: seg.beatLabel || cleanName,
          prompt: cleanPrompt,
          settingId: seg.settingId,
          timeOfDay: seg.timeOfDay,
          tags: [targetProject.storyTitle, seg.beatLabel, seg.settingId].filter(Boolean),
          forceNew,
        }),
      });

      upsertSavedBackground(data.item);

      setProject((prev) =>
        prev
          ? {
              ...prev,
              segments: prev.segments.map((s) =>
                s.id === segId
                  ? {
                      ...s,
                      customBackgroundId: data.item.id,
                      customBackgroundUrl: data.item.imageUrl,
                      customBackgroundName: data.item.name,
                      bgStatus: 'ready',
                      bgError: undefined,
                    }
                  : s
              ),
            }
          : prev
      );
      return data.item;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Không thể vẽ bối cảnh AI.';
      setProject((prev) =>
        prev
          ? {
              ...prev,
              segments: prev.segments.map((s) =>
                s.id === segId ? { ...s, bgStatus: 'error', bgError: message } : s
              ),
            }
          : prev
      );
      return null;
    }
  };

  const generateAllBackgroundsForProject = async (targetProject: StoryProject) => {
    setIsGeneratingBackgrounds(true);
    try {
      const generatedByName = new Map<string, SavedBackgroundItem>();
      for (const seg of targetProject.segments) {
        if (seg.customBackgroundUrl) continue;
        const nameKey = (seg.customBackgroundName || '').trim().toLowerCase();
        if (nameKey && generatedByName.has(nameKey)) {
          const cached = generatedByName.get(nameKey)!;
          setProject((prev) =>
            prev
              ? {
                  ...prev,
                  segments: prev.segments.map((s) =>
                    s.id === seg.id
                      ? {
                          ...s,
                          customBackgroundId: cached.id,
                          customBackgroundUrl: cached.imageUrl,
                          customBackgroundName: cached.name,
                          bgStatus: 'ready',
                          bgError: undefined,
                        }
                      : s
                  ),
                }
              : prev
          );
          continue;
        }
        const item = await generateSegmentBackground(targetProject, seg.id, false);
        if (item && nameKey) {
          generatedByName.set(nameKey, item);
        }
      }
    } finally {
      setIsGeneratingBackgrounds(false);
    }
  };

  const handleRegenerateCustomProp = async (segId: string) => {
    if (!project) return;
    const seg = project.segments.find((s) => s.id === segId);
    if (!seg) return;
    const propName = seg.customPropName?.trim() || `Đạo cụ cảnh ${seg.index}`;
    const propDesc =
      seg.customPropDescription?.trim() ||
      `${propName} trong cảnh "${seg.beatLabel}" của truyện dân gian "${project.storyTitle}"`;

    setRegeneratingPropSegId(segId);
    setErrorMsg(null);
    try {
      const data = await fetchJsonSafe<{ svgMarkup: string }>('/api/assets/generate-custom', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'prop',
          name: propName,
          description: propDesc,
        }),
      });
      if (data.svgMarkup) {
        setProject((prev) =>
          prev
            ? {
                ...prev,
                segments: prev.segments.map((s) =>
                  s.id === segId
                    ? {
                        ...s,
                        sceneProp: 'custom_svg',
                        customPropName: propName,
                        customPropDescription: propDesc,
                        customPropSvg: data.svgMarkup,
                      }
                    : s
                ),
              }
            : prev
        );
        setCustomAssets((prev) => {
          const filtered = prev.filter(
            (a) => !(a.kind === 'prop' && a.name.toLowerCase().trim() === propName.toLowerCase())
          );
          return [
            {
              id: `asset_prop_${Date.now()}_${segId}`,
              kind: 'prop',
              name: propName,
              description: propDesc,
              svgMarkup: data.svgMarkup,
              createdAt: new Date().toISOString(),
            },
            ...filtered,
          ];
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể vẽ lại đạo cụ AI.');
    } finally {
      setRegeneratingPropSegId(null);
    }
  };

  const generateSegmentAudio = async (
    targetProject: StoryProject,
    segId: string
  ): Promise<void> => {
    const seg = targetProject.segments.find((s) => s.id === segId);
    if (!seg) return;

    setProject((prev) =>
      prev
        ? {
            ...prev,
            segments: prev.segments.map((s) =>
              s.id === segId ? { ...s, ttsStatus: 'generating', ttsError: undefined } : s
            ),
          }
        : prev
    );

    try {
      const data = await fetchJsonSafe<{
        audioBase64: string;
        audioMimeType: string;
        durationSec: number;
      }>('/api/tts/segment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lines: seg.lines,
          narratorVoiceName: targetProject.narratorVoiceName,
          narratorStyle: targetProject.narratorStyle,
          characters: targetProject.characters,
        }),
      });

      setProject((prev) =>
        prev
          ? {
              ...prev,
              segments: prev.segments.map((s) =>
                s.id === segId
                  ? {
                      ...s,
                      audioBase64: data.audioBase64,
                      audioMimeType: data.audioMimeType,
                      audioDurationSec: data.durationSec,
                      ttsStatus: 'ready',
                      ttsError: undefined,
                    }
                  : s
              ),
            }
          : prev
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Không thể tạo âm thanh.';
      setProject((prev) =>
        prev
          ? {
              ...prev,
              segments: prev.segments.map((s) =>
                s.id === segId ? { ...s, ttsStatus: 'error', ttsError: message } : s
              ),
            }
          : prev
      );
    }
  };

  const generateAllAudioForProject = async (targetProject: StoryProject) => {
    setIsGeneratingAudio(true);
    try {
      for (const seg of targetProject.segments) {
        await generateSegmentAudio(targetProject, seg.id);
      }
    } finally {
      setIsGeneratingAudio(false);
    }
  };

  const handleProduceFull = async () => {
    if (!titleOrText.trim()) return;
    setErrorMsg(null);
    setExportState({ phase: 'idle', percent: 0, message: '' });
    setIsGeneratingStory(true);

    try {
      const data = await fetchJsonSafe<{ project: StoryProject }>('/api/story/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          titleOrText: titleOrText.trim(),
          narratorVoiceName: narratorVoice,
          pacingMode,
          targetDurationSec,
          savedAssets: customAssets.map((a) => ({
            kind: a.kind,
            name: a.name,
            svgMarkup: a.svgMarkup,
          })),
        }),
      });

      const generatedProject: StoryProject = data.project;

      // Automatically save any newly synthesized custom characters/props into the persistent library
      const newlyDiscovered: CustomAssetItem[] = [];
      for (const ch of generatedProject.characters) {
        if (ch.isAutoCreated && ch.customSvgMarkup) {
          const exists = customAssets.some(
            (a) => a.kind === 'character' && a.name.toLowerCase().trim() === ch.name.toLowerCase().trim()
          );
          if (!exists) {
            newlyDiscovered.push({
              id: `asset_char_${Date.now()}_${ch.id}`,
              kind: 'character',
              name: ch.name,
              description: ch.role,
              svgMarkup: ch.customSvgMarkup,
              createdAt: new Date().toISOString(),
            });
          }
        }
      }
      for (const seg of generatedProject.segments) {
        if (seg.sceneProp === 'custom_svg' && seg.customPropSvg && seg.customPropName) {
          const propName = seg.customPropName.trim();
          const exists =
            customAssets.some((a) => a.kind === 'prop' && a.name.toLowerCase().trim() === propName.toLowerCase()) ||
            newlyDiscovered.some((a) => a.kind === 'prop' && a.name.toLowerCase().trim() === propName.toLowerCase());
          if (!exists) {
            newlyDiscovered.push({
              id: `asset_prop_${Date.now()}_${seg.id}`,
              kind: 'prop',
              name: propName,
              description: seg.customPropDescription || `Đạo cụ truyện ${generatedProject.storyTitle}`,
              svgMarkup: seg.customPropSvg,
              createdAt: new Date().toISOString(),
            });
          }
        }
      }
      if (newlyDiscovered.length > 0) {
        setCustomAssets((prev) => [...newlyDiscovered, ...prev]);
      }

      setProject(generatedProject);
      setActiveSegmentId(generatedProject.segments[0]?.id ?? null);
      setActiveTab('storyboard');
      setIsGeneratingStory(false);
      refreshSavedProjects();

      // Immediately generate/reuse AI backgrounds and Northern Vietnamese voiceover in parallel
      await Promise.all([
        generateAllBackgroundsForProject(generatedProject),
        generateAllAudioForProject(generatedProject),
      ]);
    } catch (err) {
      setIsGeneratingStory(false);
      setErrorMsg(err instanceof Error ? err.message : 'Đã có lỗi xảy ra khi tạo truyện.');
    }
  };

  const handleUpdateCharacter = (charId: string, patch: Partial<CharacterDNA>) => {
    setProject((prev) =>
      prev
        ? {
            ...prev,
            characters: prev.characters.map((c) => (c.id === charId ? { ...c, ...patch } : c)),
          }
        : prev
    );
  };

  const handleUpdateSegment = (segId: string, patch: Partial<StorySegment>) => {
    setProject((prev) =>
      prev
        ? {
            ...prev,
            segments: prev.segments.map((s) => (s.id === segId ? { ...s, ...patch } : s)),
          }
        : prev
    );
  };

  const handleUpdateLine = (
    segId: string,
    lineId: string,
    field: 'text' | 'subtitleText' | 'action' | 'emotion' | 'comicStamp',
    value: string
  ) => {
    setProject((prev) =>
      prev
        ? {
            ...prev,
            segments: prev.segments.map((s) =>
              s.id === segId
                ? {
                    ...s,
                    lines: s.lines.map((l) => (l.id === lineId ? { ...l, [field]: value } : l)),
                  }
                : s
            ),
          }
        : prev
    );
  };

  const runMp4Export = async (skipBrowserDownload = false): Promise<LatestExportInfo | null> => {
    if (!project) return null;
    setErrorMsg(null);
    try {
      const needsAudio = project.segments.some((s) => !s.audioBase64);
      let readyProject = project;
      if (needsAudio) {
        setExportState({
          phase: 'preparing',
          percent: 2,
          message: 'Đang tự động thu âm giọng miền Bắc cho các cảnh còn thiếu...',
        });
        setIsGeneratingAudio(true);
        const updatedSegs = [...project.segments];
        for (let i = 0; i < updatedSegs.length; i++) {
          const seg = updatedSegs[i];
          if (!seg.audioBase64) {
            try {
              const d = await fetchJsonSafe<{
                audioBase64: string;
                audioMimeType: string;
                durationSec: number;
              }>('/api/tts/segment', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  lines: seg.lines,
                  narratorVoiceName: project.narratorVoiceName,
                  narratorStyle: project.narratorStyle,
                  characters: project.characters,
                }),
              });
              updatedSegs[i] = {
                ...seg,
                audioBase64: d.audioBase64,
                audioMimeType: d.audioMimeType,
                audioDurationSec: d.durationSec,
                ttsStatus: 'ready',
                ttsError: undefined,
              };
            } catch {
              // Keep segment unvoiced if TTS fails here; export still proceeds with fallback duration
            }
          }
        }
        setIsGeneratingAudio(false);
        readyProject = { ...project, segments: updatedSegs };
        setProject(readyProject);
      }

      const exported = await exportProjectToMp4(readyProject, setExportState, {
        skipBrowserDownload,
      });
      if (exported.exportId) {
        const info: LatestExportInfo = {
          exportId: exported.exportId,
          fileName: exported.fileName,
          createdAt: new Date().toISOString(),
        };
        setLatestExport(info);
        return info;
      }
      return null;
    } catch (err) {
      setIsGeneratingAudio(false);
      setExportState({
        phase: 'error',
        percent: 0,
        message: err instanceof Error ? err.message : 'Lỗi xuất video MP4.',
      });
      return null;
    }
  };

  const handleExportClick = async () => {
    await runMp4Export(false);
  };

  const isExporting =
    exportState.phase === 'preparing' ||
    exportState.phase === 'rendering' ||
    exportState.phase === 'encoding';

  const isGeneratingAnyTts =
    isGeneratingAudio || Boolean(project?.segments.some((s) => s.ttsStatus === 'generating'));

  const isGeneratingAnyBg =
    isGeneratingBackgrounds || Boolean(project?.segments.some((s) => s.bgStatus === 'generating'));

  const activeSegment =
    project?.segments.find((s) => s.id === activeSegmentId) ?? project?.segments[0] ?? null;

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F5F7] text-slate-900">
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        canExport={Boolean(project && project.segments.length > 0)}
        isExporting={isExporting}
        onExportClick={handleExportClick}
        apiConfigured={Boolean(apiConfig?.configured)}
        activeModelLabel={apiConfig?.effectivePrimaryModel || apiConfig?.model || 'Gemini'}
        onOpenApiSettings={() => setIsApiModalOpen(true)}
        savedProjectCount={savedProjects.length}
        isSavingProject={isSavingProject}
        onSaveProjectClick={handleSaveCurrentProject}
      />

      {apiConfig && !apiConfig.configured && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2.5">
          <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
            <span>
              Chưa có <strong>API Key</strong>. Nhấn nút bên phải để nhập Google Gemini API Key hoặc Proxy bên thứ 3
              (OpenAI /v1 như starimg) trước khi tạo truyện và giọng đọc.
            </span>
            <button
              type="button"
              onClick={() => setIsApiModalOpen(true)}
              className="px-3 py-1.5 rounded-lg font-semibold bg-amber-600 text-white hover:bg-amber-700 transition-colors"
            >
              Cài đặt API Key ngay
            </button>
          </div>
        </div>
      )}

      {lastSavedMessage && activeTab !== 'projects' && (
        <div className="bg-emerald-50 border-b border-emerald-200 px-4 sm:px-6 py-2 text-xs text-emerald-900">
          <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-2">
            <span>{lastSavedMessage}</span>
            <button
              type="button"
              onClick={() => setActiveTab('projects')}
              className="font-semibold underline hover:text-emerald-950"
            >
              Xem kho dự án
            </button>
          </div>
        </div>
      )}

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-6">
        <div className="grid grid-cols-1 lg:grid-cols-[330px_1fr_340px] gap-6 items-start">
          {/* Column 1: Story Input & Production Controls */}
          <StoryInputPanel
            titleOrText={titleOrText}
            onTitleOrTextChange={setTitleOrText}
            narratorVoice={narratorVoice}
            onNarratorVoiceChange={setNarratorVoice}
            pacingMode={pacingMode}
            targetDurationSec={targetDurationSec}
            onSelectDurationPreset={(mode, sec) => {
              setPacingMode(mode);
              setTargetDurationSec(sec);
            }}
            onTargetDurationChange={(sec) => {
              setTargetDurationSec(sec);
              setPacingMode(
                sec <= 42
                  ? 'fast_shorts'
                  : sec <= 65
                  ? 'classic_folk'
                  : sec <= 100
                  ? 'extended_shorts'
                  : sec <= 140
                  ? 'long_story'
                  : 'full_3min'
              );
            }}
            isGeneratingStory={isGeneratingStory}
            isGeneratingAudio={isGeneratingAudio}
            onProduceFull={handleProduceFull}
            onSelectPreset={(title) => setTitleOrText(title)}
            errorMsg={errorMsg}
          />

          {/* Column 2: Active Workspace View */}
          <section className="min-w-0">
            {activeTab === 'storyboard' && project && (
              <StoryboardEditor
                project={project}
                savedBackgrounds={savedBackgrounds}
                activeSegmentId={activeSegmentId}
                onSelectSegment={setActiveSegmentId}
                onUpdateSegment={handleUpdateSegment}
                onUpdateLine={handleUpdateLine}
                onRegenerateTts={(segId) => generateSegmentAudio(project, segId)}
                onGenerateAllTts={() => generateAllAudioForProject(project)}
                isGeneratingAnyTts={isGeneratingAnyTts}
                onGenerateBackground={(segId, forceNew) =>
                  generateSegmentBackground(project, segId, Boolean(forceNew))
                }
                onGenerateAllBackgrounds={() => generateAllBackgroundsForProject(project)}
                isGeneratingAnyBg={isGeneratingAnyBg}
                onRegenerateCustomProp={handleRegenerateCustomProp}
                regeneratingPropSegId={regeneratingPropSegId}
              />
            )}

            {activeTab === 'projects' && (
              <ProjectsLibraryView
                currentProject={project}
                savedProjects={savedProjects}
                isSavingProject={isSavingProject}
                lastSavedMessage={lastSavedMessage}
                loadingProjectId={loadingProjectId}
                onSaveCurrentProject={handleSaveCurrentProject}
                onOpenProject={handleOpenSavedProject}
                onDuplicateProject={handleDuplicateSavedProject}
                onDeleteProject={handleDeleteSavedProject}
              />
            )}

            {activeTab === 'backgrounds' && (
              <BackgroundLibraryView
                backgrounds={savedBackgrounds}
                activeSegmentLabel={
                  activeSegment
                    ? `Cảnh ${activeSegment.index}: ${activeSegment.beatLabel}`
                    : undefined
                }
                activeSegmentBgId={activeSegment?.customBackgroundId}
                onBackgroundCreated={upsertSavedBackground}
                onBackgroundDeleted={(id) => {
                  setSavedBackgrounds((prev) => prev.filter((b) => b.id !== id));
                  setProject((prev) =>
                    prev
                      ? {
                          ...prev,
                          segments: prev.segments.map((s) =>
                            s.customBackgroundId === id
                              ? {
                                  ...s,
                                  customBackgroundId: undefined,
                                  customBackgroundUrl: undefined,
                                  bgStatus: 'idle',
                                }
                              : s
                          ),
                        }
                      : prev
                  );
                }}
                onApplyToActiveSegment={
                  activeSegment
                    ? (item) => {
                        handleUpdateSegment(activeSegment.id, {
                          customBackgroundId: item.id,
                          customBackgroundUrl: item.imageUrl,
                          customBackgroundName: item.name,
                          backgroundPrompt: item.prompt || activeSegment.backgroundPrompt,
                          bgStatus: 'ready',
                          bgError: undefined,
                        });
                        setActiveSegmentId(activeSegment.id);
                      }
                    : undefined
                }
              />
            )}

            {activeTab === 'characters' && (
              <CharacterBibleView
                characters={project?.characters ?? []}
                savedSprites={savedSprites}
                customAssets={customAssets}
                onUpdateCharacter={handleUpdateCharacter}
                onGenerateCharacterSprite={handleGenerateCharacterSprite}
                onSpriteCreated={upsertSavedSprite}
                onSpriteDeleted={(id) => {
                  setSavedSprites((prev) => prev.filter((s) => s.id !== id));
                  setProject((prev) =>
                    prev
                      ? {
                          ...prev,
                          characters: prev.characters.map((c) =>
                            c.customSpriteId === id
                              ? {
                                  ...c,
                                  customSpriteId: undefined,
                                  customSpriteUrl: undefined,
                                  spriteStatus: 'idle',
                                }
                              : c
                          ),
                        }
                      : prev
                  );
                }}
                onAddCustomAsset={(asset) => setCustomAssets((prev) => [asset, ...prev])}
                onRemoveCustomAsset={(assetId) =>
                  setCustomAssets((prev) => prev.filter((a) => a.id !== assetId))
                }
              />
            )}

            {activeTab === 'youtube' && (
              <YouTubePublishView
                project={project}
                latestExport={latestExport}
                isExporting={isExporting}
                onExportForYouTube={() => runMp4Export(true)}
              />
            )}

            {activeTab === 'skill' && <SkillBlueprintView project={project} />}
          </section>

          {/* Column 3: Sticky 9:16 Shorts Preview & Export Stage */}
          <ShortsPreviewPlayer
            project={project}
            activeSegmentId={activeSegmentId}
            onToggleMusic={(enabled) =>
              setProject((p) => (p ? { ...p, includeFolkMusic: enabled } : p))
            }
            onMusicVolumeChange={(vol) =>
              setProject((p) => (p ? { ...p, folkMusicVolume: vol } : p))
            }
            onTransitionChange={(transitionStyle) =>
              setProject((p) => (p ? { ...p, transitionStyle } : p))
            }
            exportState={exportState}
          />
        </div>
      </main>

      <ApiSettingsModal
        isOpen={isApiModalOpen}
        onClose={() => setIsApiModalOpen(false)}
        config={apiConfig}
        onConfigUpdated={(next) => {
          setApiConfig(next);
          if (next.configured && errorMsg?.includes('API Key')) {
            setErrorMsg(null);
          }
        }}
      />
    </div>
  );
}
