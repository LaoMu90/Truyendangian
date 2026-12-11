import { Loader2, Mic, PlayCircle, Wand2 } from 'lucide-react';
import { STORY_PRESETS, VOICE_PRESETS } from '../lib/presets';
import type { VoiceName } from '../types/studio';

interface StoryInputPanelProps {
  titleOrText: string;
  onTitleOrTextChange: (val: string) => void;
  narratorVoice: VoiceName;
  onNarratorVoiceChange: (voice: VoiceName) => void;
  pacingMode: 'fast_shorts' | 'classic_folk';
  onPacingModeChange: (mode: 'fast_shorts' | 'classic_folk') => void;
  isGeneratingStory: boolean;
  isGeneratingAudio: boolean;
  onProduceFull: () => void;
  onSelectPreset: (title: string) => void;
  errorMsg: string | null;
}

export function StoryInputPanel({
  titleOrText,
  onTitleOrTextChange,
  narratorVoice,
  onNarratorVoiceChange,
  pacingMode,
  onPacingModeChange,
  isGeneratingStory,
  isGeneratingAudio,
  onProduceFull,
  onSelectPreset,
  errorMsg,
}: StoryInputPanelProps) {
  const busy = isGeneratingStory || isGeneratingAudio;

  return (
    <aside className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
      <div>
        <h2 className="text-base font-bold text-slate-900 font-display">
          01. Nhập Truyện Cười Dân Gian
        </h2>
        <p className="mt-1 text-xs text-slate-500 leading-relaxed">
          Chỉ cần gõ tên truyện hoặc dán nội dung. Hệ thống tự dựng nhân vật, bối cảnh Bắc Bộ, lồng tiếng và phụ đề.
        </p>
      </div>

      <div className="space-y-2">
        <label htmlFor="story-input" className="block text-xs font-semibold text-slate-700">
          Tên truyện hoặc nội dung gốc
        </label>
        <textarea
          id="story-input"
          rows={5}
          value={titleOrText}
          onChange={(e) => onTitleOrTextChange(e.target.value)}
          placeholder="Ví dụ: Thầy bói xem voi&#10;Hoặc dán toàn bộ câu chuyện cười bạn muốn chuyển thể..."
          className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#C81E1E] focus:outline-none transition-colors resize-y"
        />
      </div>

      <div className="space-y-2">
        <span className="block text-xs font-semibold text-slate-700">Kho truyện mẫu kinh điển</span>
        <div className="grid grid-cols-2 gap-2">
          {STORY_PRESETS.map((preset) => {
            const selected = titleOrText.trim() === preset.title;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset.title)}
                className={`text-left px-2.5 py-2 rounded-lg border text-xs transition-colors truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C81E1E] ${
                  selected
                    ? 'border-[#C81E1E] bg-[#C81E1E]/5 text-[#991B1B] font-semibold'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
                title={preset.summary}
              >
                {preset.title}
              </button>
            );
          })}
        </div>
      </div>

      <div className="pt-3 border-t border-slate-100 space-y-3">
        <div>
          <label htmlFor="narrator-voice" className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5">
            <Mic className="w-3.5 h-3.5 text-slate-500" />
            Giọng kể chủ đạo (Miền Bắc)
          </label>
          <select
            id="narrator-voice"
            value={narratorVoice}
            onChange={(e) => onNarratorVoiceChange(e.target.value as VoiceName)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-[#C81E1E] focus:outline-none"
          >
            {VOICE_PRESETS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <span className="block text-xs font-semibold text-slate-700 mb-1.5">Nhịp dựng YouTube Shorts</span>
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => onPacingModeChange('fast_shorts')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                pacingMode === 'fast_shorts'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Nhịp nhanh 35s
            </button>
            <button
              type="button"
              onClick={() => onPacingModeChange('classic_folk')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                pacingMode === 'classic_folk'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Kể chi tiết 50s
            </button>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 leading-relaxed">
          {errorMsg}
        </div>
      )}

      <button
        type="button"
        disabled={busy || !titleOrText.trim()}
        onClick={onProduceFull}
        className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-white bg-[#C81E1E] rounded-lg hover:bg-[#A61717] disabled:bg-slate-300 disabled:cursor-not-allowed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#C81E1E]"
      >
        {busy ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            {isGeneratingStory ? 'Đang dựng kịch bản & nhân vật...' : 'Đang thu âm giọng miền Bắc...'}
          </>
        ) : (
          <>
            <Wand2 className="w-4 h-4" />
            Tạo Phim & Lồng Tiếng Tự Động
          </>
        )}
      </button>

      <div className="flex items-center gap-2 text-[11px] text-slate-500">
        <PlayCircle className="w-3.5 h-3.5 shrink-0 text-slate-400" />
        <span>Khung hình dọc 1080×1920 · Phụ đề tự động</span>
      </div>
    </aside>
  );
}
