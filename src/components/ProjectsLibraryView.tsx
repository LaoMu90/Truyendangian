import { Check, Copy, FolderOpen, Loader2, Save, Trash2 } from 'lucide-react';
import { SETTING_ASSETS } from '../lib/presets';
import type { SavedProjectSummary, StoryProject } from '../types/studio';

interface ProjectsLibraryViewProps {
  currentProject: StoryProject | null;
  savedProjects: SavedProjectSummary[];
  isSavingProject: boolean;
  lastSavedMessage: string | null;
  loadingProjectId: string | null;
  onSaveCurrentProject: () => void;
  onOpenProject: (id: string) => void;
  onDuplicateProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
}

function formatDateTime(iso?: string): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

export function ProjectsLibraryView({
  currentProject,
  savedProjects,
  isSavingProject,
  lastSavedMessage,
  loadingProjectId,
  onSaveCurrentProject,
  onOpenProject,
  onDuplicateProject,
  onDeleteProject,
}: ProjectsLibraryViewProps) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 font-display">
            Quản Lý Dự Án Trên Ổ Cứng
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Lưu trữ nhiều kịch bản truyện dân gian trên máy để mở lại chỉnh sửa, nhân bản làm tập mới hoặc xuất lại MP4 bất cứ lúc nào.
          </p>
        </div>

        <button
          type="button"
          disabled={!currentProject || isSavingProject}
          onClick={onSaveCurrentProject}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#C81E1E] rounded-lg hover:bg-[#A61717] disabled:bg-slate-300 transition-colors whitespace-nowrap"
        >
          {isSavingProject ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Save className="w-3.5 h-3.5" />
          )}
          {isSavingProject ? 'Đang lưu...' : 'Lưu dự án đang mở'}
        </button>
      </div>

      {lastSavedMessage && (
        <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
          <Check className="w-4 h-4 shrink-0 text-emerald-600" />
          <span>{lastSavedMessage}</span>
        </div>
      )}

      {currentProject && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-amber-800 bg-amber-200/70 px-2 py-0.5 rounded-full">
              Đang mở trong xưởng
            </span>
            <h3 className="text-sm font-bold text-slate-900 mt-1 truncate">
              {currentProject.storyTitle}
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              {currentProject.segments.length} phân đoạn · {currentProject.characters.length} nhân vật · Banner: “{currentProject.hookBanner}”
            </p>
          </div>
          <span className="text-[11px] font-mono-tabular text-slate-500">
            ID: {currentProject.id.slice(0, 14)}
          </span>
        </div>
      )}

      {savedProjects.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <FolderOpen className="w-8 h-8 text-slate-300 mx-auto" />
          <h3 className="text-sm font-bold text-slate-800">Chưa có dự án nào được lưu trên ổ cứng</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Bấm <strong>Lưu dự án đang mở</strong> ở góc trên hoặc tạo một truyện mới — phần mềm sẽ tự động lưu vào thư mục dự án trên máy bạn.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {savedProjects.map((item) => {
            const isCurrent = currentProject?.id === item.id;
            const isLoading = loadingProjectId === item.id;
            const thumbSrc =
              item.previewBgUrl ||
              SETTING_ASSETS[item.primarySettingId]?.imageSrc ||
              SETTING_ASSETS.banyan_yard.imageSrc;

            return (
              <div
                key={item.id}
                className={`bg-white border rounded-xl overflow-hidden flex transition-all ${
                  isCurrent ? 'border-[#C81E1E] ring-1 ring-[#C81E1E]/20' : 'border-slate-200'
                }`}
              >
                <div className="w-24 shrink-0 bg-slate-900 relative overflow-hidden">
                  <img
                    src={thumbSrc}
                    alt={item.storyTitle}
                    className="w-full h-full object-cover"
                  />
                  {isCurrent && (
                    <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[#C81E1E] text-white text-[9px] font-bold">
                      Đang mở
                    </span>
                  )}
                </div>

                <div className="flex-1 min-w-0 p-3.5 flex flex-col justify-between gap-2.5">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 truncate" title={item.storyTitle}>
                      {item.storyTitle}
                    </h3>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">
                      {item.hookBanner}
                    </p>
                    <div className="text-[11px] text-slate-500 mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>{item.segmentCount} phân đoạn</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.characterCount} nhân vật</span>
                      <span aria-hidden="true">·</span>
                      <span>Lưu lúc {formatDateTime(item.updatedAt)}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => onOpenProject(item.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors"
                    >
                      {isLoading ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <FolderOpen className="w-3 h-3" />
                      )}
                      {isCurrent ? 'Mở lại' : 'Mở chỉnh sửa'}
                    </button>

                    <button
                      type="button"
                      onClick={() => onDuplicateProject(item.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
                      title="Tạo bản sao để chỉnh sửa thành tập mới"
                    >
                      <Copy className="w-3 h-3" />
                      Nhân bản
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteProject(item.id)}
                      aria-label="Xóa dự án"
                      className="ml-auto p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                      title="Xóa dự án khỏi ổ cứng"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
