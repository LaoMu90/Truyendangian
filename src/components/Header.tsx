import { Download } from 'lucide-react';

export type StudioTab = 'storyboard' | 'characters' | 'youtube' | 'skill';

interface HeaderProps {
  activeTab: StudioTab;
  onTabChange: (tab: StudioTab) => void;
  canExport: boolean;
  isExporting: boolean;
  onExportClick: () => void;
}

export function Header({
  activeTab,
  onTabChange,
  canExport,
  isExporting,
  onExportClick,
}: HeaderProps) {
  const navItems: { id: StudioTab; label: string }[] = [
    { id: 'storyboard', label: 'Kịch bản' },
    { id: 'characters', label: 'Nhân vật' },
    { id: 'youtube', label: 'Đăng Shorts' },
    { id: 'skill', label: 'Skill Prompt' },
  ];

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-6 py-3.5">
      <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-8">
        <button
          type="button"
          onClick={() => onTabChange('storyboard')}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display hover:text-[#C81E1E] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C81E1E]"
        >
          Làng Cười Shorts
        </button>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C81E1E] ${
                  active
                    ? 'border-[#C81E1E] text-slate-900 font-semibold'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            disabled={!canExport || isExporting}
            onClick={onExportClick}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#C81E1E] rounded-lg hover:bg-[#A61717] disabled:bg-slate-300 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#C81E1E]"
          >
            <Download className="w-3.5 h-3.5" />
            {isExporting ? 'Đang xuất MP4...' : 'Xuất MP4 Shorts'}
          </button>
        </div>
      </div>

      {/* Mobile navigation strip */}
      <nav className="flex md:hidden items-center gap-4 mt-2 pt-2 border-t border-slate-100 overflow-x-auto text-xs font-medium">
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onTabChange(item.id)}
              className={`py-1 border-b-2 whitespace-nowrap shrink-0 ${
                active ? 'border-[#C81E1E] text-slate-900 font-semibold' : 'border-transparent text-slate-600'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
