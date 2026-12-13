import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, FolderArchive, ImageDown } from 'lucide-react';
import { getGithubSkillFiles } from '../lib/presets';
import {
  preloadProjectCustomAssets,
  preloadSettingImages,
  renderShortsThumbnail,
} from '../lib/renderer';
import { createZipBlob } from '../lib/zipExport';
import type { StoryProject } from '../types/studio';

export function YouTubePublishView({ project }: { project: StoryProject | null }) {
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const thumbCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!project) return;
    let cancelled = false;
    Promise.all([preloadSettingImages(), preloadProjectCustomAssets(project)]).then(() => {
      if (!cancelled && thumbCanvasRef.current) {
        renderShortsThumbnail(thumbCanvasRef.current, project);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [project]);

  if (!project) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <h3 className="text-base font-bold text-slate-900 font-display">Chưa có thông tin đăng tải</h3>
        <p className="mt-2 text-sm text-slate-500">
          Hãy tạo một truyện dân gian để nhận ảnh bìa Shorts, tiêu đề, mô tả, hashtag và câu ghim bình luận tối ưu.
        </p>
      </div>
    );
  }

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(key);
    setTimeout(() => setCopiedField(null), 1800);
  };

  const handleDownloadThumbnail = () => {
    if (!thumbCanvasRef.current) return;
    renderShortsThumbnail(thumbCanvasRef.current, project);
    const dataUrl = thumbCanvasRef.current.toDataURL('image/png');
    const slug = project.storyTitle
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${slug || 'truyen_dan_gian'}_thumbnail_shorts.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const fullDescription = `${project.youtubeMeta.description}\n\n${project.youtubeMeta.hashtags.join(' ')}`;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-slate-900 font-display">
          Ảnh Bìa &amp; Thông Tin Đăng YouTube Shorts / TikTok
        </h2>
        <p className="text-xs text-slate-500">
          Tải ảnh bìa 9:16 tạo tự động (1080×1920 PNG) và sao chép mô tả chuẩn SEO trực tiếp vào YouTube Studio.
        </p>
      </div>

      {/* Live 9:16 Thumbnail Generator Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row items-center gap-5">
        <div className="w-[156px] aspect-[9/16] rounded-xl overflow-hidden border border-amber-300 shadow-sm bg-slate-950 shrink-0">
          <canvas
            ref={thumbCanvasRef}
            width={1080}
            height={1920}
            className="w-full h-full object-contain block"
          />
        </div>
        <div className="flex-1 space-y-2.5 text-center sm:text-left">
          <h3 className="text-sm font-bold text-slate-900">
            Ảnh bìa Shorts / TikTok tự động (1080×1920)
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Tự động ghép nền cảnh truyện, đạo cụ nổi bật, nhân vật Chibi biểu cảm cao trào và tiêu đề 3D viền vàng/đỏ rực rỡ — sẵn sàng đăng kênh ngay không cần qua Canva.
          </p>
          <button
            type="button"
            onClick={handleDownloadThumbnail}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#C81E1E] hover:bg-[#A61717] rounded-lg transition-colors"
          >
            <ImageDown className="w-4 h-4" />
            Tải ảnh bìa (.png) ngay
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
        <div className="p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">Tiêu đề Shorts</span>
            <button
              type="button"
              onClick={() => copyText('title', project.youtubeMeta.title)}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              {copiedField === 'title' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedField === 'title' ? 'Đã chép' : 'Sao chép'}
            </button>
          </div>
          <p className="text-sm font-semibold text-slate-900">{project.youtubeMeta.title}</p>
        </div>

        <div className="p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">Mô tả &amp; Hashtags</span>
            <button
              type="button"
              onClick={() => copyText('desc', fullDescription)}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              {copiedField === 'desc' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedField === 'desc' ? 'Đã chép' : 'Sao chép'}
            </button>
          </div>
          <p className="text-sm text-slate-700 whitespace-pre-line">{fullDescription}</p>
        </div>

        <div className="p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">Bình luận ghim gợi ý</span>
            <button
              type="button"
              onClick={() => copyText('pin', project.youtubeMeta.pinnedComment)}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              {copiedField === 'pin' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedField === 'pin' ? 'Đã chép' : 'Sao chép'}
            </button>
          </div>
          <p className="text-sm text-slate-700">{project.youtubeMeta.pinnedComment}</p>
        </div>
      </div>
    </div>
  );
}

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
