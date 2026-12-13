import { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, FileText, ImageDown, Layers, Music, Pause, Play, RotateCcw } from 'lucide-react';
import { FolkMusicPreview } from '../lib/audioSynth';
import type { ExportProgressState } from '../lib/exporter';
import {
  preloadProjectCustomAssets,
  preloadSettingImages,
  renderShortsFrame,
  renderShortsThumbnail,
  SHORTS_HEIGHT,
  SHORTS_WIDTH,
} from '../lib/renderer';
import { buildTimeline, generateSrtContent } from '../lib/srt';
import type { StoryProject, TransitionType } from '../types/studio';

interface ShortsPreviewPlayerProps {
  project: StoryProject | null;
  activeSegmentId: string | null;
  onToggleMusic: (enabled: boolean) => void;
  onMusicVolumeChange: (vol: number) => void;
  onTransitionChange?: (transition: TransitionType) => void;
  exportState: ExportProgressState;
}

export function ShortsPreviewPlayer({
  project,
  activeSegmentId,
  onToggleMusic,
  onMusicVolumeChange,
  onTransitionChange,
  exportState,
}: ShortsPreviewPlayerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const musicRef = useRef<FolkMusicPreview | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [showSafeZone, setShowSafeZone] = useState(false);
  const [assetsReadyTick, setAssetsReadyTick] = useState(0);

  const timeline = useMemo(() => (project ? buildTimeline(project) : null), [project]);

  // Preload all 5 Northern Vietnamese backdrop paintings on mount
  useEffect(() => {
    preloadSettingImages().then(() => setAssetsReadyTick((t) => t + 1));
  }, []);

  // Preload custom SVG character/prop assets whenever project updates
  useEffect(() => {
    if (!project) return;
    preloadProjectCustomAssets(project).then(() => setAssetsReadyTick((t) => t + 1));
  }, [project]);

  // Jump to selected segment when clicked in storyboard
  useEffect(() => {
    if (!timeline || !activeSegmentId || isPlaying) return;
    const found = timeline.segmentRanges.find((r) => r.segment.id === activeSegmentId);
    if (found) {
      setCurrentTime(found.startSec + 0.05);
    }
  }, [activeSegmentId, timeline, isPlaying]);

  // Render current frame whenever currentTime or project updates
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !project || !timeline) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderShortsFrame(ctx, project, timeline, currentTime, { showSafeZone });
  }, [project, timeline, currentTime, showSafeZone, assetsReadyTick]);

  // Real-time synchronized audio + 30fps canvas playback loop
  useEffect(() => {
    if (!isPlaying || !project || !timeline) {
      musicRef.current?.stop();
      if (audioRef.current) {
        audioRef.current.pause();
      }
      return;
    }

    if (project.includeFolkMusic) {
      if (!musicRef.current) musicRef.current = new FolkMusicPreview();
      musicRef.current.start(project.folkMusicVolume);
    }

    let rafId = 0;
    let lastTs = performance.now();
    let clock = currentTime;
    let playingSegId = '';

    const playSegmentAudio = (segId: string, offsetInSeg: number) => {
      const seg = project.segments.find((s) => s.id === segId);
      if (!seg?.audioBase64) return;
      if (!audioRef.current) {
        audioRef.current = new Audio();
      }
      const audio = audioRef.current;
      audio.src = `data:${seg.audioMimeType || 'audio/wav'};base64,${seg.audioBase64}`;
      audio.currentTime = Math.max(0, offsetInSeg);
      audio.play().catch(() => {});
    };

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      clock += dt;

      if (clock >= timeline.totalDurationSec) {
        setCurrentTime(0);
        setIsPlaying(false);
        return;
      }

      const activeRange = timeline.segmentRanges.find(
        (r) => clock >= r.startSec && clock < r.endSec
      );

      if (activeRange && activeRange.segment.id !== playingSegId) {
        playingSegId = activeRange.segment.id;
        playSegmentAudio(playingSegId, clock - activeRange.startSec);
      } else if (!activeRange && playingSegId) {
        playingSegId = '';
        audioRef.current?.pause();
      }

      setCurrentTime(clock);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      musicRef.current?.stop();
      audioRef.current?.pause();
    };
  }, [isPlaying, project, timeline]);

  // Adjust live folk music volume
  useEffect(() => {
    if (project && musicRef.current && isPlaying) {
      if (project.includeFolkMusic) {
        musicRef.current.setVolume(project.folkMusicVolume);
      } else {
        musicRef.current.stop();
      }
    }
  }, [project?.includeFolkMusic, project?.folkMusicVolume, isPlaying]);

  const handleDownloadSrt = () => {
    if (!project) return;
    const srt = generateSrtContent(project);
    const blob = new Blob([srt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.storyTitle.replace(/\s+/g, '_').toLowerCase()}_phu_de.srt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadThumbnail = async () => {
    if (!project) return;
    await Promise.all([preloadSettingImages(), preloadProjectCustomAssets(project)]);
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }
    const off = document.createElement('canvas');
    renderShortsThumbnail(off, project);
    const dataUrl = off.toDataURL('image/png');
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

  if (!project || !timeline) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col items-center justify-center text-center min-h-[520px]">
        <div className="w-[240px] aspect-[9/16] rounded-2xl border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center p-5 text-slate-400">
          <p className="text-xs font-medium text-slate-500">Khung xem trước 9:16</p>
          <p className="text-[11px] mt-1">Video hoạt hình YouTube Shorts sẽ hiển thị tại đây.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3.5 lg:sticky lg:top-20">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-slate-900">Xem trước Shorts (9:16)</span>
        <div className="flex items-center gap-2 text-xs text-slate-500 font-mono-tabular">
          <span>{currentTime.toFixed(1)}s</span>
          <span>/</span>
          <span>{timeline.totalDurationSec.toFixed(1)}s</span>
        </div>
      </div>

      {/* 9:16 Vertical Stage */}
      <div className="relative mx-auto w-full max-w-[300px] aspect-[9/16] rounded-2xl overflow-hidden border border-slate-300 bg-slate-950 shadow-sm">
        <canvas
          ref={canvasRef}
          width={SHORTS_WIDTH}
          height={SHORTS_HEIGHT}
          className="w-full h-full object-contain block"
        />
      </div>

      {/* Scrub & Playback Controls */}
      <div className="space-y-2">
        <input
          type="range"
          min={0}
          max={timeline.totalDurationSec}
          step={0.05}
          value={currentTime}
          onChange={(e) => {
            setIsPlaying(false);
            setCurrentTime(Number(e.target.value));
          }}
          aria-label="Thanh tua thời gian"
          className="w-full accent-[#C81E1E] cursor-pointer"
        />

        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {isPlaying ? 'Tạm dừng' : 'Phát thử'}
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setCurrentTime(0);
              }}
              aria-label="Phát lại từ đầu"
              className="p-1.5 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setShowSafeZone((s) => !s)}
              className={`inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium rounded-lg border transition-colors whitespace-nowrap ${
                showSafeZone
                  ? 'border-sky-500 bg-sky-50 text-sky-800'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
              title="Hiện khung giới hạn nút Like/Mô tả của YouTube Shorts"
            >
              <Eye className="w-3 h-3" />
              Khung
            </button>
            <button
              type="button"
              onClick={handleDownloadSrt}
              className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              title="Tải xuống file phụ đề SRT chuẩn thời gian"
            >
              <FileText className="w-3 h-3" />
              .SRT
            </button>
          </div>
        </div>

        {/* 1-Click Thumbnail PNG Export Button */}
        <button
          type="button"
          onClick={handleDownloadThumbnail}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-950 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-lg transition-colors"
        >
          <ImageDown className="w-3.5 h-3.5 text-amber-800" />
          Xuất ảnh bìa Shorts/TikTok (.png)
        </button>
      </div>

      {/* Transition Style Picker */}
      {onTransitionChange && (
        <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium whitespace-nowrap">
            <Layers className="w-3.5 h-3.5 text-slate-500" />
            Chuyển cảnh
          </span>
          <select
            value={project.transitionStyle || 'page_flip'}
            onChange={(e) => onTransitionChange(e.target.value as TransitionType)}
            className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-800 focus:border-[#C81E1E] focus:outline-none"
          >
            <option value="page_flip">Lật trang cổ tích</option>
            <option value="fade">Mờ nhanh</option>
            <option value="slide">Trượt cảnh</option>
            <option value="none">Cắt thẳng</option>
          </select>
        </div>
      )}

      {/* Folk Music Toggle */}
      <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-3 text-xs">
        <label className="inline-flex items-center gap-1.5 text-slate-700 font-medium cursor-pointer">
          <input
            type="checkbox"
            checked={project.includeFolkMusic}
            onChange={(e) => onToggleMusic(e.target.checked)}
            className="rounded border-slate-300 text-[#C81E1E] focus:ring-[#C81E1E]"
          />
          <Music className="w-3.5 h-3.5 text-slate-500" />
          <span>Nhạc nền ngũ cung</span>
        </label>

        {project.includeFolkMusic && (
          <input
            type="range"
            min={0.05}
            max={0.45}
            step={0.05}
            value={project.folkMusicVolume}
            onChange={(e) => onMusicVolumeChange(Number(e.target.value))}
            aria-label="Âm lượng nhạc nền"
            className="w-24 accent-[#C81E1E]"
          />
        )}
      </div>

      {/* Export Progress Feedback */}
      {exportState.phase !== 'idle' && (
        <div
          className={`p-3 rounded-lg border text-xs space-y-1.5 ${
            exportState.phase === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : exportState.phase === 'done'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-slate-50 border-slate-200 text-slate-700'
          }`}
        >
          <div className="flex items-center justify-between font-medium">
            <span>{exportState.message}</span>
            <span className="font-mono-tabular">{exportState.percent}%</span>
          </div>
          <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-200 ${
                exportState.phase === 'error'
                  ? 'bg-red-600'
                  : exportState.phase === 'done'
                  ? 'bg-emerald-600'
                  : 'bg-[#C81E1E]'
              }`}
              style={{ width: `${exportState.percent}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
