import { Loader2, RefreshCw, Volume2 } from 'lucide-react';
import { SETTING_ASSETS } from '../lib/presets';
import { getSegmentDurationSec } from '../lib/srt';
import type {
  CameraMotion,
  ScenePropId,
  SettingId,
  StoryProject,
  StorySegment,
} from '../types/studio';

interface StoryboardEditorProps {
  project: StoryProject;
  activeSegmentId: string | null;
  onSelectSegment: (segId: string) => void;
  onUpdateSegment: (segId: string, patch: Partial<StorySegment>) => void;
  onUpdateLine: (segId: string, lineId: string, field: 'text' | 'subtitleText', value: string) => void;
  onRegenerateTts: (segId: string) => void;
  onGenerateAllTts: () => void;
  isGeneratingAnyTts: boolean;
}

export function StoryboardEditor({
  project,
  activeSegmentId,
  onSelectSegment,
  onUpdateSegment,
  onUpdateLine,
  onRegenerateTts,
  onGenerateAllTts,
  isGeneratingAnyTts,
}: StoryboardEditorProps) {
  const readyAudioCount = project.segments.filter((s) => Boolean(s.audioBase64)).length;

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
              {readyAudioCount}/{project.segments.length} đã lồng tiếng
            </span>
          </div>
        </div>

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

      <div className="space-y-3">
        {project.segments.map((seg) => {
          const isSelected = activeSegmentId === seg.id;
          const dur = getSegmentDurationSec(seg);

          return (
            <div
              key={seg.id}
              onClick={() => onSelectSegment(seg.id)}
              className={`bg-white rounded-xl border transition-colors p-4 space-y-3 cursor-pointer ${
                isSelected ? 'border-[#C81E1E] ring-1 ring-[#C81E1E]/20' : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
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
                <p className="text-xs text-red-700 bg-red-50 px-2.5 py-1.5 rounded-md">
                  {seg.ttsError}
                </p>
              )}

              {/* Setting, Camera & Prop Controls */}
              <div
                className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1"
                onClick={(e) => e.stopPropagation()}
              >
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Bối cảnh
                  </label>
                  <select
                    value={seg.settingId}
                    onChange={(e) =>
                      onUpdateSegment(seg.id, { settingId: e.target.value as SettingId })
                    }
                    className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800"
                  >
                    {Object.entries(SETTING_ASSETS).map(([id, info]) => (
                      <option key={id} value={id}>
                        {info.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Chuyển động máy quay
                  </label>
                  <select
                    value={seg.cameraMotion}
                    onChange={(e) =>
                      onUpdateSegment(seg.id, { cameraMotion: e.target.value as CameraMotion })
                    }
                    className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800"
                  >
                    <option value="zoom-in">Đẩy cận cảnh (Zoom in)</option>
                    <option value="pan-left">Lia sang trái</option>
                    <option value="pan-right">Lia sang phải</option>
                    <option value="static-shake">Rung nhấn hài hước</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Đạo cụ sân khấu
                  </label>
                  <select
                    value={seg.sceneProp}
                    onChange={(e) =>
                      onUpdateSegment(seg.id, { sceneProp: e.target.value as ScenePropId })
                    }
                    className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800"
                  >
                    <option value="none">Không có</option>
                    <option value="elephant">Con voi</option>
                    <option value="pig">Con lợn</option>
                    <option value="rooster">Con gà trống</option>
                    <option value="wooden_sign">Biển gỗ bán cá</option>
                    <option value="tea_set">Bộ ấm chén nước chè</option>
                    <option value="gold_bowl">Bát vàng</option>
                    <option value="stone_well">Giếng đá</option>
                  </select>
                </div>
              </div>

              {/* Lines & Subtitle Editor */}
              <div className="space-y-2.5 pt-2 border-t border-slate-100" onClick={(e) => e.stopPropagation()}>
                {seg.lines.map((line) => (
                  <div key={line.id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-700">
                        {line.speakerName}
                      </span>
                      <span className="text-slate-400">
                        {line.action} · {line.emotion}
                      </span>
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
