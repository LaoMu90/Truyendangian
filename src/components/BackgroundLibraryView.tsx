import { useRef, useState } from 'react';
import { Check, ImagePlus, Loader2, Sparkles, Trash2, Upload } from 'lucide-react';
import { fetchJsonSafe } from '../lib/safeFetch';
import type { SavedBackgroundItem, TimeOfDay } from '../types/studio';

interface BackgroundLibraryViewProps {
  backgrounds: SavedBackgroundItem[];
  activeSegmentLabel?: string;
  activeSegmentBgId?: string;
  onBackgroundCreated: (item: SavedBackgroundItem) => void;
  onBackgroundDeleted: (id: string) => void;
  onApplyToActiveSegment?: (item: SavedBackgroundItem) => void;
}

export function BackgroundLibraryView({
  backgrounds,
  activeSegmentLabel,
  activeSegmentBgId,
  onBackgroundCreated,
  onBackgroundDeleted,
  onApplyToActiveSegment,
}: BackgroundLibraryViewProps) {
  const [name, setName] = useState('');
  const [prompt, setPrompt] = useState('');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('morning');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleGenerateNew = async () => {
    if (!name.trim()) return;
    setIsGenerating(true);
    setErrorMsg(null);
    try {
      const res = await fetchJsonSafe<{ ok: boolean; item: SavedBackgroundItem }>('/api/backgrounds/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          description: prompt.trim() || name.trim(),
          prompt: prompt.trim() || name.trim(),
          timeOfDay,
          forceNew: true,
        }),
      });
      onBackgroundCreated(res.item);
      setName('');
      setPrompt('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể vẽ bối cảnh AI mới.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleUploadFile = async (file: File) => {
    setIsUploading(true);
    setErrorMsg(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Không thể đọc file ảnh.'));
        reader.readAsDataURL(file);
      });
      const fallbackTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      const res = await fetchJsonSafe<{ ok: boolean; item: SavedBackgroundItem }>('/api/backgrounds/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim() || fallbackTitle || 'Bối cảnh tải lên',
          description: prompt.trim() || fallbackTitle,
          timeOfDay,
          dataUrl,
        }),
      });
      onBackgroundCreated(res.item);
      setName('');
      setPrompt('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể tải ảnh bối cảnh lên.');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await fetchJsonSafe(`/api/backgrounds/${encodeURIComponent(id)}`, { method: 'DELETE' });
      onBackgroundDeleted(id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể xóa bối cảnh.');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900 font-display">Thư Viện Bối Cảnh AI Tái Sử Dụng</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Mỗi bối cảnh AI vẽ ra đều được lưu vĩnh viễn tại đây. Khi bạn tạo truyện mới có cùng địa điểm, hệ thống sẽ tự
          động ưu tiên dùng lại ảnh trong thư viện này.
        </p>
      </div>

      {/* Create / Upload Form */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
            <ImagePlus className="w-4 h-4 text-[#C81E1E]" />
            Tạo hoặc tải thêm bối cảnh 9:16 vào thư viện
          </span>
          <span className="text-[11px] text-slate-400">{backgrounds.length} bối cảnh đã lưu</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Tên bối cảnh</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ví dụ: Đảo vàng ngoài khơi, Bếp lò nhà tranh..."
              className="w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 focus:bg-white focus:border-[#C81E1E] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Mô tả chi tiết cảnh quay</label>
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Vách đá lấp lánh vàng, sóng biển xanh, trời nắng sớm..."
              className="w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 focus:bg-white focus:border-[#C81E1E] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Thời điểm ánh sáng</label>
            <select
              value={timeOfDay}
              onChange={(e) => setTimeOfDay(e.target.value as TimeOfDay)}
              className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800"
            >
              <option value="morning">Buổi sáng ấm áp</option>
              <option value="noon">Buổi trưa nắng sáng</option>
              <option value="sunset">Hoàng hôn rực rỡ</option>
              <option value="evening">Buổi tối / Đèn lồng</option>
            </select>
          </div>
        </div>

        {errorMsg && (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 px-3 py-2 rounded-md">{errorMsg}</p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isGenerating || !name.trim()}
            onClick={handleGenerateNew}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#C81E1E] rounded-lg hover:bg-[#A61717] disabled:bg-slate-300 transition-colors"
          >
            {isGenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            {isGenerating ? 'Đang vẽ bối cảnh AI...' : 'Vẽ bối cảnh AI & Lưu vào kho'}
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleUploadFile(f);
            }}
          />
          <button
            type="button"
            disabled={isUploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors"
          >
            {isUploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            Tải ảnh từ máy tính
          </button>
        </div>
      </div>

      {/* Saved Backgrounds Grid */}
      {backgrounds.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center space-y-1.5">
          <p className="text-sm font-semibold text-slate-700">Chưa có ảnh bối cảnh AI nào trong thư viện</p>
          <p className="text-xs text-slate-500">
            Hãy tạo một truyện mới hoặc bấm <strong>"Vẽ bối cảnh AI"</strong> trên từng cảnh — ảnh sẽ tự động lưu tại
            đây để tái sử dụng cho các truyện sau.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
          {backgrounds.map((bg) => {
            const isApplied = activeSegmentBgId === bg.id;
            return (
              <div
                key={bg.id}
                className={`bg-white rounded-xl border overflow-hidden flex flex-col transition-all ${
                  isApplied ? 'border-[#C81E1E] ring-2 ring-[#C81E1E]/20' : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="relative aspect-[9/16] bg-slate-100 overflow-hidden">
                  <img
                    src={bg.imageUrl}
                    alt={bg.name}
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                  <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-900/75 text-white">
                    {bg.source === 'ai-image' ? 'AI Image' : bg.source === 'ai-svg' ? 'AI Folk Art' : 'Tải lên'}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDelete(bg.id)}
                    title="Xóa khỏi thư viện"
                    className="absolute top-2 right-2 p-1 rounded-md bg-white/85 text-slate-600 hover:text-red-600 hover:bg-white transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-slate-900 line-clamp-1" title={bg.name}>
                      {bg.name}
                    </p>
                    <p className="text-[11px] text-slate-500 line-clamp-2 mt-0.5" title={bg.description}>
                      {bg.description}
                    </p>
                  </div>

                  {onApplyToActiveSegment && (
                    <button
                      type="button"
                      onClick={() => onApplyToActiveSegment(bg)}
                      className={`w-full inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold rounded-md transition-colors ${
                        isApplied
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-900 text-white hover:bg-slate-800'
                      }`}
                    >
                      {isApplied ? (
                        <>
                          <Check className="w-3 h-3" />
                          Đang dùng ở {activeSegmentLabel || 'cảnh này'}
                        </>
                      ) : (
                        <>Dùng cho {activeSegmentLabel || 'cảnh đang chọn'}</>
                      )}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
