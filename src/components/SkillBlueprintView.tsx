import { useState } from 'react';
import { Check, Copy, Download, FolderArchive } from 'lucide-react';
import { getGithubSkillFiles } from '../lib/presets';
import { createZipBlob } from '../lib/zipExport';
import type { StoryProject } from '../types/studio';

export function SkillBlueprintView({ project }: { project: StoryProject | null }) {
  const files = getGithubSkillFiles(project);
  const [activeFileId, setActiveFileId] = useState<string>(files[0].id);
  const [copied, setCopied] = useState(false);

  const activeFile = files.find((f) => f.id === activeFileId) ?? files[0];

  const handleCopy = () => {
    navigator.clipboard.writeText(activeFile.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadSingle = () => {
    const fileName = activeFile.repoPath.split('/').pop() || 'SKILL.md';
    const mime = fileName.endsWith('.json') ? 'application/json;charset=utf-8' : 'text/markdown;charset=utf-8';
    const blob = new Blob([activeFile.content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadGithubZip = () => {
    const zipBlob = createZipBlob(
      files.map((f) => ({
        path: f.repoPath,
        content: f.content,
      }))
    );
    const url = URL.createObjectURL(zipBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'vietnamese-folk-comedy-shorts-github-skill.zip';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 font-display">
            Gói Skill Chia Sẻ Lên GitHub
          </h2>
          <p className="text-xs text-slate-500">
            Đầy đủ README.md, SKILL.md, tài liệu quy chuẩn giọng Bắc và schema nhân vật sẵn sàng đẩy lên GitHub.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadGithubZip}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          <FolderArchive className="w-3.5 h-3.5" />
          Tải trọn bộ GitHub (.zip)
        </button>
      </div>

      {/* File Selector Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
        {files.map((file) => {
          const isActive = file.id === activeFile.id;
          return (
            <button
              key={file.id}
              type="button"
              onClick={() => setActiveFileId(file.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                isActive ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {file.label}
            </button>
          );
        })}
      </div>

      {/* Active File Toolbar & Preview */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-800 bg-slate-950/60">
          <span className="text-xs text-slate-300 font-mono-tabular truncate">
            {activeFile.repoPath}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-200 bg-slate-800 rounded-md hover:bg-slate-700 transition-colors whitespace-nowrap"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              {copied ? 'Đã sao chép' : 'Sao chép'}
            </button>
            <button
              type="button"
              onClick={handleDownloadSingle}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-200 bg-slate-800 rounded-md hover:bg-slate-700 transition-colors whitespace-nowrap"
            >
              <Download className="w-3 h-3" />
              Tải file này
            </button>
          </div>
        </div>

        <pre className="p-5 text-xs text-slate-100 font-mono-tabular leading-relaxed overflow-x-auto whitespace-pre-wrap max-h-[540px] overflow-y-auto">
          {activeFile.content}
        </pre>
      </div>
    </div>
  );
}
