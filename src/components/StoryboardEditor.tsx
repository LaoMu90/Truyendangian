import { Image as ImageIcon, Loader2, RefreshCw, Sparkles, Volume2, Wand2 } from 'lucide-react';
import { ACTION_CATALOG, EMOTION_CATALOG, SCENE_PROP_CATALOG, SETTING_ASSETS } from '../lib/presets';
import { getSegmentDurationSec } from '../lib/srt';
import type {
  ActionType,
  CameraMotion,
  EmotionType,
  SavedBackgroundItem,
  ScenePropId,
  SettingId,
  StoryProject,
  StorySegment,
} from '../types/studio';

interface StoryboardEditorProps {
  project: StoryProject;
  savedBackgrounds: SavedBackgroundItem[];
  activeSegmentId: string | null;
  onSelectSegment: (segId: string) => void;
  onUpdateSegment: (segId: string, patch: Partial<StorySegment>) => void;
  onUpdateLine: (
    segId: string,
    lineId: string,
    field: 'text' | 'subtitleText' | 'action' | 'emotion' | 'comicStamp',
    value: string
  ) => void;
  onRegenerateTts: (segId: string) => void;
  onGenerateAllTts: () => void;
  isGeneratingAnyTts: boolean;
  onGenerateBackground: (segId: string, forceNew?: boolean) => void;
  onGenerateAllBackgrounds: () => void;
  isGeneratingAnyBg: boolean;
  onRegenerateCustomProp: (segId: string) => void;
  regeneratingPropSegId: string | null;
}

export function StoryboardEditor({
  project,
  savedBackgrounds,
  activeSegmentId,
  onSelectSegment,
  onUpdateSegment,
  onUpdateLine,
  onRegenerateTts,
  onGenerateAllTts,
  isGeneratingAnyTts,
  onGenerateBackground,
  onGenerateAllBackgrounds,
  isGeneratingAnyBg,
  onRegenerateCustomProp,
  regeneratingPropSegId,
}: StoryboardEditorProps) {
  const readyAudioCount = project.segments.filter((s) => Boolean(s.audioBase64)).length;
  const readyAiBgCount = project.segments.filter((s) => Boolean(s.customBackgroundUrl)).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 font-display">{project.storyTitle}</h2>
          <div className="text-xs text-slate-500 mt-0.5">
            <span>{project.visualThemeName}</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span className="font-mono-tabular">{project.segments.length} phân đoạn</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span className="font-mono-tabular">
              {readyAiBgCount}/{project.segments.length} nền AI
            </span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span className="font-mono-tabular">
              {readyAudioCount}/{project.segments.length} đã lồng tiếng
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isGeneratingAnyBg}
            onClick={onGenerateAllBackgrounds}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {isGeneratingAnyBg ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
            )}
            {isGeneratingAnyBg ? 'Đang vẽ bối cảnh...' : 'Vẽ bối cảnh AI cả truyện'}
          </button>

          <button
            type="button"
            disabled={isGeneratingAnyTts}
            onClick={onGenerateAllTts}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {isGeneratingAnyTts ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 text-[#C81E1E]" />
            )}
            Tạo lại toàn bộ lồng tiếng
          </button>
        </div>
      </div>

      <div className="space-y-3">
        {project.segments.map((seg) => {
          const isSelected = activeSegmentId === seg.id;
          const dur = getSegmentDurationSec(seg);
          const previewBgUrl =
            seg.customBackgroundUrl || SETTING_ASSETS[seg.settingId]?.imageSrc || SETTING_ASSETS.banyan_yard.imageSrc;
          const bgSelectValue = seg.customBackgroundId ? `lib:${seg.customBackgroundId}` : `preset:${seg.settingId}`;
          const isRegenProp = regeneratingPropSegId === seg.id;

          return (
            <div
              key={seg.id}
              onClick={() => onSelectSegment(seg.id)}
              className={`bg-white rounded-xl border transition-colors p-4 space-y-3 cursor-pointer ${
                isSelected ? 'border-[#C81E1E] ring-1 ring-[#C81E1E]/20' : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-bold text-slate-900 font-mono-tabular">
                    Cảnh {String(seg.index).padStart(2, '0')}
                  </span>
                  <span className="text-slate-300">/</span>
                  <span className="font-semibold text-slate-700">{seg.beatLabel}</span>
                  <span className="text-slate-300">·</span>
                  <span className="font-mono-tabular text-slate-500">{dur.toFixed(1)}s</span>
                  <span className="text-slate-300">·</span>
                  <span
                    className={
                      seg.ttsStatus === 'ready'
                        ? 'text-emerald-700 font-medium'
                        : seg.ttsStatus === 'error'
                        ? 'text-red-700 font-medium'
                        : 'text-slate-500'
                    }
                  >
                    {seg.ttsStatus === 'ready'
                      ? 'Đã có giọng Bắc'
                      : seg.ttsStatus === 'generating'
                      ? 'Đang thu âm...'
                      : seg.ttsStatus === 'error'
                      ? 'Lỗi thu âm'
                      : 'Chưa thu âm'}
                  </span>
                </div>

                <button
                  type="button"
                  disabled={seg.ttsStatus === 'generating'}
                  onClick={(e) => {
                    e.stopPropagation();
                    onRegenerateTts(seg.id);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 disabled:opacity-50"
                >
                  {seg.ttsStatus === 'generating' ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3 h-3" />
                  )}
                  Thu âm lại cảnh này
                </button>
              </div>

              {seg.ttsError && (
                <p className="text-xs text-red-700 bg-red-50 px-2.5 py-1.5 rounded-md">{seg.ttsError}</p>
              )}

              {/* AI Scene Background Card & Library Reuse */}
              <div
                className="flex flex-col sm:flex-row gap-3 p-2.5 rounded-lg bg-slate-50/90 border border-slate-200/80"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="relative w-16 sm:w-14 aspect-[9/16] rounded-md overflow-hidden border border-slate-300 bg-slate-200 shrink-0 self-start">
                  <img src={previewBgUrl} alt={seg.customBackgroundName || seg.beatLabel} className="w-full h-full object-cover" />
                  {seg.customBackgroundUrl && (
                    <span className="absolute bottom-0 inset-x-0 bg-indigo-600/90 text-[9px] text-white text-center font-semibold py-0.5">
                      AI
                    </span>
                  )}
                </div>

                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
                      <ImageIcon className="w-3.5 h-3.5 text-indigo-600" />
                      <span>
                        {seg.customBackgroundUrl
                          ? `Bối cảnh AI: ${seg.customBackgroundName || 'Đã lưu kho'}`
                          : 'Bối cảnh mặc định (chưa vẽ AI riêng)'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={seg.bgStatus === 'generating'}
                        onClick={() => onGenerateBackground(seg.id, false)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-indigo-700 bg-white border border-indigo-200 rounded-md hover:bg-indigo-50 disabled:opacity-50"
                        title="Tự động tái sử dụng nếu kho đã có, hoặc vẽ mới bằng AI và lưu vào thư viện"
                      >
                        {seg.bgStatus === 'generating' ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Sparkles className="w-3 h-3" />
                        )}
                        {seg.bgStatus === 'generating'
                          ? 'Đang vẽ...'
                          : seg.customBackgroundUrl
                          ? 'Vẽ / Cập nhật AI'
                          : 'Vẽ bối cảnh AI'}
                      </button>

                      {seg.customBackgroundUrl && (
                        <button
                          type="button"
                          disabled={seg.bgStatus === 'generating'}
                          onClick={() => onGenerateBackground(seg.id, true)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-100 disabled:opacity-50"
                          title="Ép vẽ 1 phiên bản ảnh AI mới hoàn toàn và lưu thêm vào kho"
                        >
                          <RefreshCw className="w-3 h-3" />
                          Vẽ bản mới
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={seg.customBackgroundName ?? ''}
                      onChange={(e) => onUpdateSegment(seg.id, { customBackgroundName: e.target.value })}
                      placeholder="Tên bối cảnh lưu kho (vd: Đảo vàng ngoài khơi)..."
                      aria-label="Tên bối cảnh AI"
                      className="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-800 focus:border-indigo-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={seg.backgroundPrompt ?? ''}
                      onChange={(e) => onUpdateSegment(seg.id, { backgroundPrompt: e.target.value })}
                      placeholder="Mô tả chi tiết cảnh quay để AI vẽ nền 9:16..."
                      aria-label="Mô tả vẽ bối cảnh AI"
                      className="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  {seg.bgError && (
                    <p className="text-[11px] text-red-700 bg-red-50 px-2 py-1 rounded">{seg.bgError}</p>
                  )}
                </div>
              </div>

              {/* Setting (Built-in + Library), Camera & Prop Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1" onClick={(e) => e.stopPropagation()}>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Chọn bối cảnh (Kho AI / Mặc định)
                  </label>
                  <select
                    value={bgSelectValue}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val.startsWith('lib:')) {
                        const id = val.slice(4);
                        const found = savedBackgrounds.find((b) => b.id === id);
                        if (found) {
                          onUpdateSegment(seg.id, {
                            customBackgroundId: found.id,
                            customBackgroundUrl: found.imageUrl,
                            customBackgroundName: found.name,
                            bgStatus: 'ready',
                            bgError: undefined,
                          });
                        }
                      } else if (val.startsWith('preset:')) {
                        const settingId = val.slice(7) as SettingId;
                        onUpdateSegment(seg.id, {
                          settingId,
                          customBackgroundId: undefined,
                          customBackgroundUrl: undefined,
                          bgStatus: 'idle',
                          bgError: undefined,
                        });
                      }
                    }}
                    className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800"
                  >
                    {savedBackgrounds.length > 0 && (
                      <optgroup label="Thư viện bối cảnh AI đã lưu">
                        {savedBackgrounds.map((bg) => (
                          <option key={bg.id} value={`lib:${bg.id}`}>
                            ★ {bg.name}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label="12 bối cảnh chuẩn có sẵn">
                      {Object.entries(SETTING_ASSETS).map(([id, info]) => (
                        <option key={id} value={`preset:${id}`}>
                          {info.label}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Chuyển động máy quay</label>
                  <select
                    value={seg.cameraMotion}
                    onChange={(e) => onUpdateSegment(seg.id, { cameraMotion: e.target.value as CameraMotion })}
                    className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800"
                  >
                    <option value="zoom-in">Đẩy cận cảnh (Zoom in)</option>
                    <option value="pan-left">Lia sang trái</option>
                    <option value="pan-right">Lia sang phải</option>
                    <option value="static-shake">Rung nhấn hài hước</option>
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-medium text-slate-500">Đạo cụ sân khấu</label>
                    {seg.sceneProp === 'custom_svg' && (
                      <button
                        type="button"
                        disabled={isRegenProp}
                        onClick={() => onRegenerateCustomProp(seg.id)}
                        className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#C81E1E] hover:underline disabled:opacity-50"
                      >
                        {isRegenProp ? (
                          <Loader2 className="w-2.5 h-2.5 animate-spin" />
                        ) : (
                          <Wand2 className="w-2.5 h-2.5" />
                        )}
                        Vẽ lại AI
                      </button>
                    )}
                  </div>
                  <select
                    value={seg.sceneProp}
                    onChange={(e) => onUpdateSegment(seg.id, { sceneProp: e.target.value as ScenePropId })}
                    className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800"
                  >
                    {Object.entries(SCENE_PROP_CATALOG).map(([propId, propLabel]) => (
                      <option key={propId} value={propId}>
                        {propId === 'custom_svg' && seg.customPropName
                          ? `${seg.customPropName} (AI)`
                          : propLabel}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {seg.sceneProp === 'custom_svg' && (
                <div
                  className="grid grid-cols-1 sm:grid-cols-[1fr_1.4fr_auto] gap-2 bg-amber-50/60 border border-amber-200/70 rounded-lg p-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  <input
                    type="text"
                    value={seg.customPropName ?? ''}
                    onChange={(e) => onUpdateSegment(seg.id, { customPropName: e.target.value })}
                    placeholder="Tên đạo cụ (vd: Chiếc nồi đồng, Đàn thần)..."
                    className="rounded-md border border-amber-200 bg-white px-2 py-1 text-[11px] text-slate-800"
                  />
                  <input
                    type="text"
                    value={seg.customPropDescription ?? ''}
                    onChange={(e) => onUpdateSegment(seg.id, { customPropDescription: e.target.value })}
                    placeholder="Mô tả chi tiết để AI vẽ đạo cụ rõ nét..."
                    className="rounded-md border border-amber-200 bg-white px-2 py-1 text-[11px] text-slate-700"
                  />
                  <button
                    type="button"
                    disabled={isRegenProp}
                    onClick={() => onRegenerateCustomProp(seg.id)}
                    className="inline-flex items-center justify-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-amber-600 rounded-md hover:bg-amber-700 disabled:opacity-50"
                  >
                    {isRegenProp ? <Loader2 className="w-3 h-3 animate-spin" /> : <Wand2 className="w-3 h-3" />}
                    Vẽ đạo cụ AI
                  </button>
                </div>
              )}

              {/* Lines, Actions, Emotions & Subtitle Editor */}
              <div className="space-y-2.5 pt-2 border-t border-slate-100" onClick={(e) => e.stopPropagation()}>
                {seg.lines.map((line) => (
                  <div key={line.id} className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-slate-700">{line.speakerName}</span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <input
                          type="text"
                          value={line.comicStamp ?? ''}
                          onChange={(e) => onUpdateLine(seg.id, line.id, 'comicStamp', e.target.value)}
                          placeholder="Chữ nổi (VD: HẢ?!)"
                          title='Nhập chữ hiệu ứng bật lên (VD: "BẬY NÀO!", "HẢ?!", "TOANG RỒI!"). Để trống = tự động, gõ "-" để ẩn.'
                          className="w-28 rounded border border-amber-200 bg-amber-50/60 px-1.5 py-0.5 text-[11px] font-medium text-amber-900 placeholder:text-amber-700/50 focus:bg-white focus:border-[#C81E1E] focus:outline-none"
                        />
                        <select
                          value={line.action}
                          onChange={(e) => onUpdateLine(seg.id, line.id, 'action', e.target.value as ActionType)}
                          aria-label="Hành động nhân vật"
                          className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] text-slate-700 focus:border-[#C81E1E] focus:outline-none"
                        >
                          {Object.entries(ACTION_CATALOG).map(([actId, actLabel]) => (
                            <option key={actId} value={actId}>
                              {actLabel}
                            </option>
                          ))}
                        </select>
                        <select
                          value={line.emotion}
                          onChange={(e) => onUpdateLine(seg.id, line.id, 'emotion', e.target.value as EmotionType)}
                          aria-label="Cảm xúc nhân vật"
                          className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] text-slate-700 focus:border-[#C81E1E] focus:outline-none"
                        >
                          {Object.entries(EMOTION_CATALOG).map(([emoId, emoLabel]) => (
                            <option key={emoId} value={emoId}>
                              {emoLabel}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={line.text}
                      onChange={(e) => onUpdateLine(seg.id, line.id, 'text', e.target.value)}
                      aria-label="Lời lồng tiếng"
                      className="w-full rounded-md border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs text-slate-900 focus:bg-white focus:border-[#C81E1E] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={line.subtitleText}
                      onChange={(e) => onUpdateLine(seg.id, line.id, 'subtitleText', e.target.value)}
                      aria-label="Phụ đề hiển thị"
                      placeholder="Phụ đề chạy trên video..."
                      className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-600 focus:border-[#C81E1E] focus:outline-none"
                    />
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
