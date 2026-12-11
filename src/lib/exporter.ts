import type { StoryProject } from '../types/studio';
import {
  preloadSettingImages,
  renderShortsFrame,
  SHORTS_HEIGHT,
  SHORTS_WIDTH,
} from './renderer';
import { buildTimeline, getSegmentDurationSec } from './srt';

export interface ExportProgressState {
  phase: 'idle' | 'preparing' | 'rendering' | 'encoding' | 'done' | 'error';
  percent: number;
  message: string;
}

export async function exportProjectToMp4(
  project: StoryProject,
  onProgress: (state: ExportProgressState) => void
): Promise<void> {
  const fps = 24;
  onProgress({ phase: 'preparing', percent: 4, message: 'Đang chuẩn bị hình nền và âm thanh...' });

  await preloadSettingImages();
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

  const startRes = await fetch('/api/export/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fps,
      includeFolkMusic: project.includeFolkMusic,
      folkMusicVolume: project.folkMusicVolume,
      fileName: `${slug || 'truyen_cuoi'}_shorts.mp4`,
      segments: project.segments.map((s) => ({
        id: s.id,
        audioBase64: s.audioBase64 || null,
        fallbackDurationSec: getSegmentDurationSec(s),
      })),
    }),
  });

  if (!startRes.ok) {
    const err = await startRes.json().catch(() => ({}));
    throw new Error(err.error || 'Không thể bắt đầu quá trình xuất video.');
  }

  const { jobId, totalFrames, totalDurationSec } = await startRes.json();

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
      const chunkRes = await fetch('/api/export/chunk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobId,
          startIndex: batchStartIndex,
          frames: frameBuffer,
        }),
      });
      if (!chunkRes.ok) {
        const err = await chunkRes.json().catch(() => ({}));
        throw new Error(err.error || 'Lỗi truyền khung hình lên máy chủ.');
      }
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

  if (!finalizeRes.ok) {
    const err = await finalizeRes.json().catch(() => ({}));
    throw new Error(err.error || 'Không thể hoàn tất file MP4.');
  }

  const mp4Blob = await finalizeRes.blob();
  const downloadUrl = URL.createObjectURL(mp4Blob);
  const a = document.createElement('a');
  a.href = downloadUrl;
  a.download = `${slug || 'truyen_cuoi'}_shorts.mp4`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(downloadUrl);

  onProgress({
    phase: 'done',
    percent: 100,
    message: 'Đã tải xuống file MP4 chuẩn YouTube Shorts!',
  });
}
