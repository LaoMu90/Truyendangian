import type { NarrationLine, StoryProject, StorySegment } from '../types/studio';

export interface TimedLine {
  segmentIndex: number;
  segment: StorySegment;
  line: NarrationLine;
  startSec: number;
  endSec: number;
}

export interface TimelinePlan {
  totalDurationSec: number;
  segmentRanges: { segment: StorySegment; startSec: number; endSec: number }[];
  timedLines: TimedLine[];
}

export const SEGMENT_GAP_SEC = 0.22;

export function getSegmentDurationSec(seg: StorySegment): number {
  if (seg.audioDurationSec && seg.audioDurationSec > 0.4) {
    return seg.audioDurationSec;
  }
  const totalChars = seg.lines.reduce((acc, l) => acc + l.subtitleText.length, 0);
  return Math.max(2.6, Math.min(12, totalChars * 0.068 + 0.9));
}

export function buildTimeline(project: StoryProject): TimelinePlan {
  let cursor = 0;
  const segmentRanges: { segment: StorySegment; startSec: number; endSec: number }[] = [];
  const timedLines: TimedLine[] = [];

  project.segments.forEach((seg, idx) => {
    const dur = getSegmentDurationSec(seg);
    const segStart = cursor;
    const segEnd = cursor + dur;
    segmentRanges.push({ segment: seg, startSec: segStart, endSec: segEnd });

    const lines = seg.lines.length > 0 ? seg.lines : [];
    const totalWeight = lines.reduce((sum, l) => sum + Math.max(8, l.subtitleText.length), 0) || 1;
    let lineCursor = segStart;

    lines.forEach((line, lIdx) => {
      const weight = Math.max(8, line.subtitleText.length);
      const lineDur = lIdx === lines.length - 1 ? segEnd - lineCursor : (dur * weight) / totalWeight;
      timedLines.push({
        segmentIndex: idx,
        segment: seg,
        line,
        startSec: lineCursor,
        endSec: lineCursor + lineDur,
      });
      lineCursor += lineDur;
    });

    cursor = segEnd + (idx < project.segments.length - 1 ? SEGMENT_GAP_SEC : 0);
  });

  return {
    totalDurationSec: Math.max(1, cursor),
    segmentRanges,
    timedLines,
  };
}

function formatSrtTime(sec: number): string {
  const msTotal = Math.max(0, Math.round(sec * 1000));
  const hours = Math.floor(msTotal / 3600000);
  const minutes = Math.floor((msTotal % 3600000) / 60000);
  const seconds = Math.floor((msTotal % 60000) / 1000);
  const ms = msTotal % 1000;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function generateSrtContent(project: StoryProject): string {
  const { timedLines } = buildTimeline(project);
  return timedLines
    .map((item, idx) => {
      const prefix = item.line.speakerId === 'narrator' ? '' : `${item.line.speakerName}: `;
      return `${idx + 1}\n${formatSrtTime(item.startSec)} --> ${formatSrtTime(item.endSec)}\n${prefix}${item.line.subtitleText}\n`;
    })
    .join('\n');
}
