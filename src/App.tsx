import { useEffect, useState } from 'react';
import { CharacterBibleView } from './components/CharacterBibleView';
import { Header, type StudioTab } from './components/Header';
import { ShortsPreviewPlayer } from './components/ShortsPreviewPlayer';
import { SkillBlueprintView, YouTubePublishView } from './components/SkillBlueprintView';
import { StoryboardEditor } from './components/StoryboardEditor';
import { StoryInputPanel } from './components/StoryInputPanel';
import { exportProjectToMp4, type ExportProgressState } from './lib/exporter';
import type { CharacterDNA, StoryProject, StorySegment, VoiceName } from './types/studio';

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
  primarySettingId: 'banyan_yard',
  characters: [
    {
      id: 'char_1',
      name: 'Thầy Bói Cả',
      role: 'Thầy sờ vòi',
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
      name: 'Thầy Bói Út',
      role: 'Thầy sờ đuôi',
      gender: 'male',
      ageGroup: 'young',
      skinTone: '#F1C9A5',
      outfitStyle: 'ao_nau_nong_dan',
      outfitColor: '#6B4226',
      accentColor: '#047857',
      hatStyle: 'none',
      beardStyle: 'none',
      hasDarkGlasses: true,
      prop: 'bamboo_cane',
      heightScale: 0.92,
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
      beatLabel: 'Mở màn',
      settingId: 'banyan_yard',
      timeOfDay: 'morning',
      sceneProp: 'elephant',
      cameraMotion: 'zoom-in',
      ttsStatus: 'idle',
      lines: [
        {
          id: 'l_1_1',
          speakerId: 'narrator',
          speakerName: 'Người Kể Chuyện',
          text: 'Chả là nhân buổi ế hàng, năm ông thầy bói rủ nhau đi xem voi ở sân đình.',
          subtitleText: 'Nhân buổi ế hàng, năm ông thầy bói rủ nhau đi xem voi.',
          emotion: 'funny',
          action: 'walking',
          characterIdsOnScreen: ['char_1', 'char_2'],
        },
      ],
    },
    {
      id: 'seg_2',
      index: 2,
      beatLabel: 'Sờ vòi & Sờ ngà',
      settingId: 'banyan_yard',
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
          action: 'pointing',
          characterIdsOnScreen: ['char_1', 'char_2'],
        },
        {
          id: 'l_2_2',
          speakerId: 'char_2',
          speakerName: 'Thầy Bói Hai',
          text: 'Không phải! Tôi sờ tận tay, nó chần chẫn như cái đòn càn cơ mà!',
          subtitleText: 'Không phải! Nó chần chẫn như cái đòn càn cơ mà!',
          emotion: 'angry',
          action: 'talking',
          characterIdsOnScreen: ['char_1', 'char_2'],
        },
      ],
    },
    {
      id: 'seg_3',
      index: 3,
      beatLabel: 'Chốt hạ',
      settingId: 'banyan_yard',
      timeOfDay: 'noon',
      sceneProp: 'elephant',
      cameraMotion: 'static-shake',
      ttsStatus: 'idle',
      lines: [
        {
          id: 'l_3_1',
          speakerId: 'char_3',
          speakerName: 'Thầy Bói Út',
          text: 'Các bác nói sai bét cả rồi! Nó tun tủn như cái chổi sể cùn đây này!',
          subtitleText: 'Sai bét! Nó tun tủn như cái chổi sể cùn đây này!',
          emotion: 'shocked',
          action: 'pointing',
          characterIdsOnScreen: ['char_1', 'char_2', 'char_3'],
        },
        {
          id: 'l_3_2',
          speakerId: 'narrator',
          speakerName: 'Người Kể Chuyện',
          text: 'Thế là năm thầy cãi nhau to, rút gậy phang nhau toạc đầu chảy máu, rõ khổ!',
          subtitleText: 'Thế là năm thầy phang nhau toạc đầu, rõ khổ!',
          emotion: 'laugh',
          action: 'laughing',
          characterIdsOnScreen: ['char_1', 'char_2', 'char_3'],
        },
      ],
    },
  ],
  youtubeMeta: {
    title: 'Thầy Bói Xem Voi phiên bản Hoạt Hình Dân Gian 😂 #Shorts',
    description:
      'Câu chuyện cười dân gian Việt Nam kinh điển với giọng kể miền Bắc dí dỏm. Hãy đăng ký kênh để xem thêm nhiều truyện cười làng quê!',
    hashtags: ['#TruyenCuoiDanGian', '#ThayBoiXemVoi', '#HoatHinhVietNam', '#Shorts'],
    pinnedComment: 'Các bác thấy ông thầy bói nào cãi cùn nhất?',
  },
  createdAt: new Date().toISOString(),
};

const STORAGE_KEY = 'lang_cuoi_shorts_draft_v1';

export default function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>('storyboard');
  const [titleOrText, setTitleOrText] = useState('Thầy bói xem voi');
  const [narratorVoice, setNarratorVoice] = useState<VoiceName>('Charon');
  const [pacingMode, setPacingMode] = useState<'fast_shorts' | 'classic_folk'>('fast_shorts');

  const [project, setProject] = useState<StoryProject | null>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        return JSON.parse(saved) as StoryProject;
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

  // Save lightweight draft metadata to localStorage (omitting bulky audio blobs if needed)
  useEffect(() => {
    if (!project) return;
    try {
      const stripped: StoryProject = {
        ...project,
        segments: project.segments.map((s) => ({
          ...s,
          audioBase64: undefined,
          ttsStatus: s.audioBase64 ? 'idle' : s.ttsStatus,
        })),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stripped));
    } catch {
      // Ignore quota errors
    }
  }, [project]);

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
      const res = await fetch('/api/tts/segment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lines: seg.lines,
          narratorVoiceName: targetProject.narratorVoiceName,
          narratorStyle: targetProject.narratorStyle,
          characters: targetProject.characters,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Lỗi tạo giọng lồng tiếng.');
      }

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
      const res = await fetch('/api/story/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          titleOrText: titleOrText.trim(),
          narratorVoiceName: narratorVoice,
          pacingMode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Không thể dựng kịch bản.');
      }

      const generatedProject: StoryProject = data.project;
      setProject(generatedProject);
      setActiveSegmentId(generatedProject.segments[0]?.id ?? null);
      setActiveTab('storyboard');
      setIsGeneratingStory(false);

      // Immediately synthesize Northern Vietnamese voiceover for every segment
      await generateAllAudioForProject(generatedProject);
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
    field: 'text' | 'subtitleText',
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

  const handleExportClick = async () => {
    if (!project) return;
    setErrorMsg(null);
    try {
      // Ensure any un-voiced segments get voiced automatically before MP4 export if none exist yet
      const needsAudio = project.segments.some((s) => !s.audioBase64);
      let latestProject = project;
      if (needsAudio) {
        setExportState({
          phase: 'preparing',
          percent: 2,
          message: 'Đang tự động thu âm giọng miền Bắc cho các cảnh còn thiếu...',
        });
        setIsGeneratingAudio(true);
        for (const seg of project.segments) {
          if (!seg.audioBase64) {
            await generateSegmentAudio(latestProject, seg.id);
          }
        }
        setIsGeneratingAudio(false);
        // Read latest state via functional setter trick or re-fetch from DOM state isn't instant,
        // so let's notify user or grab via ref? Even cleaner: compute inline!
      }
      await exportProjectToMp4(
        // Use a fresh state check via setProject callback? Let's pass current project if already voiced,
        // or fetch missing segments synchronously into a local array before calling exportProjectToMp4!
        await (async () => {
          if (!needsAudio) return project;
          const updatedSegs = [...project.segments];
          for (let i = 0; i < updatedSegs.length; i++) {
            const seg = updatedSegs[i];
            if (!seg.audioBase64) {
              const res = await fetch('/api/tts/segment', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  lines: seg.lines,
                  narratorVoiceName: project.narratorVoiceName,
                  narratorStyle: project.narratorStyle,
                  characters: project.characters,
                }),
              });
              if (res.ok) {
                const d = await res.json();
                updatedSegs[i] = {
                  ...seg,
                  audioBase64: d.audioBase64,
                  audioMimeType: d.audioMimeType,
                  audioDurationSec: d.durationSec,
                  ttsStatus: 'ready',
                };
              }
            }
          }
          const synced = { ...project, segments: updatedSegs };
          setProject(synced);
          return synced;
        })(),
        setExportState
      );
    } catch (err) {
      setExportState({
        phase: 'error',
        percent: 0,
        message: err instanceof Error ? err.message : 'Lỗi xuất video MP4.',
      });
    }
  };

  const isExporting =
    exportState.phase === 'preparing' ||
    exportState.phase === 'rendering' ||
    exportState.phase === 'encoding';

  const isGeneratingAnyTts =
    isGeneratingAudio || Boolean(project?.segments.some((s) => s.ttsStatus === 'generating'));

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F5F7] text-slate-900">
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        canExport={Boolean(project && project.segments.length > 0)}
        isExporting={isExporting}
        onExportClick={handleExportClick}
      />

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-6">
        <div className="grid grid-cols-1 lg:grid-cols-[330px_1fr_340px] gap-6 items-start">
          {/* Column 1: Story Input & Production Controls */}
          <StoryInputPanel
            titleOrText={titleOrText}
            onTitleOrTextChange={setTitleOrText}
            narratorVoice={narratorVoice}
            onNarratorVoiceChange={setNarratorVoice}
            pacingMode={pacingMode}
            onPacingModeChange={setPacingMode}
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
                activeSegmentId={activeSegmentId}
                onSelectSegment={setActiveSegmentId}
                onUpdateSegment={handleUpdateSegment}
                onUpdateLine={handleUpdateLine}
                onRegenerateTts={(segId) => generateSegmentAudio(project, segId)}
                onGenerateAllTts={() => generateAllAudioForProject(project)}
                isGeneratingAnyTts={isGeneratingAnyTts}
              />
            )}

            {activeTab === 'characters' && (
              <CharacterBibleView
                characters={project?.characters ?? []}
                onUpdateCharacter={handleUpdateCharacter}
              />
            )}

            {activeTab === 'youtube' && <YouTubePublishView project={project} />}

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
            exportState={exportState}
          />
        </div>
      </main>
    </div>
  );
}
