import type { StoryProject } from '../types/studio';
import {
  preloadProjectCustomAssets,
  preloadSettingImages,
  renderShortsFrame,
  SHORTS_HEIGHT,
  SHORTS_WIDTH,
} from './renderer';
import { fetchJsonSafe } from './safeFetch';
import { buildTimeline, getSegmentDurationSec } from './srt';

export interface ExportProgressState {
  phase: 'idle' | 'preparing' | 'rendering' | 'encoding' | 'done' | 'error';
  percent: number;
  message: string;
}

export interface ExportResult {
  exportId: string | null;
  fileName: string;
}

export async function exportProjectToMp4(
  project: StoryProject,
  onProgress: (state: ExportProgressState) => void,
  options?: { skipBrowserDownload?: boolean }
): Promise<ExportResult> {
  const fps = 24;
  onProgress({ phase: 'preparing', percent: 4, message: 'Đang chuẩn bị hình nền, nhân vật và âm thanh...' });

  await Promise.all([preloadSettingImages(), preloadProjectCustomAssets(project)]);
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const timeline = buildTimeline(project);
  const slug = project.storyTitle
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  const outFileName = `${slug || 'truyen_cuoi'}_shorts.mp4`;

  const { jobId, totalFrames, totalDurationSec } = await fetchJsonSafe<{
    jobId: string;
    totalFrames: number;
    totalDurationSec: number;
  }>('/api/export/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fps,
      includeFolkMusic: project.includeFolkMusic,
      folkMusicVolume: project.folkMusicVolume,
      fileName: outFileName,
      segments: project.segments.map((s) => ({
        id: s.id,
        audioBase64: s.audioBase64 || null,
        fallbackDurationSec: getSegmentDurationSec(s),
      })),
    }),
  });

  const canvas = document.createElement('canvas');
  canvas.width = SHORTS_WIDTH;
  canvas.height = SHORTS_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không thể khởi tạo Canvas 1080x1920.');

  const batchSize = 20;
  let frameBuffer: string[] = [];
  let batchStartIndex = 0;

  for (let i = 0; i < totalFrames; i++) {
    const timeSec = Math.min(totalDurationSec, i / fps);
    renderShortsFrame(ctx, project, timeline, timeSec, { showSafeZone: false });
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    frameBuffer.push(dataUrl);

    if (frameBuffer.length >= batchSize || i === totalFrames - 1) {
      await fetchJsonSafe('/api/export/chunk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobId,
          startIndex: batchStartIndex,
          frames: frameBuffer,
        }),
      });
      batchStartIndex += frameBuffer.length;
      frameBuffer = [];

      const renderPct = 8 + Math.round(((i + 1) / totalFrames) * 78);
      onProgress({
        phase: 'rendering',
        percent: renderPct,
        message: `Đang kết xuất khung hình ${i + 1}/${totalFrames} (1080×1920)...`,
      });
      // Yield to browser UI thread smoothly
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  onProgress({
    phase: 'encoding',
    percent: 90,
    message: 'Đang ghép lồng tiếng Bắc Bộ, nhạc ngũ cung và nén MP4 chuẩn Shorts...',
  });

  const finalizeRes = await fetch('/api/export/finalize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jobId }),
  });

  const contentType = finalizeRes.headers.get('content-type') || '';
  if (!finalizeRes.ok || contentType.includes('text/html') || contentType.includes('application/json')) {
    const rawText = await finalizeRes.text().catch(() => '');
    if (rawText.trim().startsWith('<')) {
      throw new Error(`Máy chủ tạm thời gián đoạn khi xuất MP4 (${finalizeRes.status}). Vui lòng thử lại.`);
    }
    try {
      const parsed = rawText ? JSON.parse(rawText) : {};
      throw new Error(parsed.error || 'Không thể hoàn tất file MP4.');
    } catch (e) {
      if (e instanceof Error && e.message) throw e;
      throw new Error('Không thể hoàn tất file MP4.');
    }
  }

  const exportId = finalizeRes.headers.get('x-export-id');
  const mp4Blob = await finalizeRes.blob();

  if (!options?.skipBrowserDownload) {
    const downloadUrl = URL.createObjectURL(mp4Blob);
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = outFileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(downloadUrl);
  }

  onProgress({
    phase: 'done',
    percent: 100,
    message: options?.skipBrowserDownload
      ? 'Đã xuất xong MP4 — chuẩn bị đăng lên YouTube Shorts!'
      : 'Đã tải xuống file MP4 chuẩn YouTube Shorts!',
  });

  return { exportId, fileName: outFileName };
}
