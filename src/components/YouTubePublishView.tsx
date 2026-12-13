import { useEffect, useRef, useState } from 'react';
import {
  CalendarClock,
  Check,
  Copy,
  ExternalLink,
  FileVideo,
  HelpCircle,
  ImageDown,
  KeyRound,
  Loader2,
  LogOut,
  RefreshCw,
  Send,
  Upload,
  Youtube,
} from 'lucide-react';
import {
  preloadProjectCustomAssets,
  preloadSettingImages,
  renderShortsThumbnail,
} from '../lib/renderer';
import { fetchJsonSafe } from '../lib/safeFetch';
import type { StoryProject } from '../types/studio';

export interface LatestExportInfo {
  exportId: string;
  fileName: string;
  sizeBytes?: number;
  createdAt?: string;
}

interface YouTubeChannelInfo {
  id: string;
  title: string;
  customUrl?: string;
  thumbnailUrl?: string;
  subscriberCount: string;
  videoCount: string;
  viewCount: string;
}

interface YouTubeUploadRecord {
  videoId: string;
  title: string;
  privacyStatus: 'private' | 'unlisted' | 'public';
  publishAt?: string;
  shortsUrl: string;
  studioUrl: string;
  uploadedAt: string;
  commentPosted?: boolean;
  commentNote?: string;
}

interface YouTubeChannelVideoItem {
  videoId: string;
  title: string;
  thumbnailUrl?: string;
  publishedAt: string;
  privacyStatus: string;
  publishAt?: string;
  viewCount: string;
  likeCount: string;
  commentCount: string;
  shortsUrl: string;
  studioUrl: string;
}

interface YouTubeStatusResponse {
  hasClientCredentials: boolean;
  clientId: string;
  maskedClientSecret: string;
  connected: boolean;
  redirectUri: string;
  channel: YouTubeChannelInfo | null;
  recentUploads: YouTubeUploadRecord[];
  latestExport: LatestExportInfo | null;
}

interface YouTubePublishViewProps {
  project: StoryProject | null;
  latestExport: LatestExportInfo | null;
  isExporting: boolean;
  onExportForYouTube: () => Promise<LatestExportInfo | null>;
}

type PublishMode = 'private' | 'unlisted' | 'public' | 'scheduled';

function toLocalDateTimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function getDefaultScheduleValue(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(19, 0, 0, 0);
  return toLocalDateTimeInputValue(d);
}

function formatNum(val?: string): string {
  const n = Number(val);
  if (!Number.isFinite(n)) return '0';
  return n.toLocaleString('vi-VN');
}

function formatDateTimeVi(iso?: string): string {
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

export function YouTubePublishView({
  project,
  latestExport,
  isExporting,
  onExportForYouTube,
}: YouTubePublishViewProps) {
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const thumbCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mp4FileInputRef = useRef<HTMLInputElement | null>(null);
  const jsonFileInputRef = useRef<HTMLInputElement | null>(null);

  // YouTube connection state
  const [ytStatus, setYtStatus] = useState<YouTubeStatusResponse | null>(null);
  const [channelVideos, setChannelVideos] = useState<YouTubeChannelVideoItem[]>([]);
  const [isLoadingDashboard, setIsLoadingDashboard] = useState(false);
  const [showSetupGuide, setShowSetupGuide] = useState(false);
  const [showCredForm, setShowCredForm] = useState(false);

  // Credentials form
  const [rawJsonInput, setRawJsonInput] = useState('');
  const [clientIdInput, setClientIdInput] = useState('');
  const [clientSecretInput, setClientSecretInput] = useState('');
  const [isSavingCreds, setIsSavingCreds] = useState(false);
  const [authMessage, setAuthMessage] = useState<{ ok: boolean; text: string } | null>(null);

  // Publish form
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [firstComment, setFirstComment] = useState('');
  const [postFirstComment, setPostFirstComment] = useState(true);
  const [publishMode, setPublishMode] = useState<PublishMode>('scheduled');
  const [scheduleLocal, setScheduleLocal] = useState<string>(getDefaultScheduleValue);
  const [madeForKids, setMadeForKids] = useState(false);
  const [pickedLocalMp4, setPickedLocalMp4] = useState<{ name: string; sizeBytes: number; base64: string } | null>(
    null
  );
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStageText, setUploadStageText] = useState('');
  const [uploadResult, setUploadResult] = useState<YouTubeUploadRecord | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Sync metadata fields when active project changes
  useEffect(() => {
    if (!project) return;
    setTitle(project.youtubeMeta.title);
    setDescription(
      `${project.youtubeMeta.description}\n\n${project.youtubeMeta.hashtags.join(' ')}`
    );
    setFirstComment(project.youtubeMeta.pinnedComment || '');
  }, [project?.id, project?.storyTitle]);

  // Render live 9:16 Thumbnail preview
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

  const loadYouTubeStatus = async (alsoFetchVideos = false) => {
    try {
      const status = await fetchJsonSafe<YouTubeStatusResponse>('/api/youtube/status');
      setYtStatus(status);
      if (status.clientId && !clientIdInput) {
        setClientIdInput(status.clientId);
      }
      if (alsoFetchVideos && status.connected) {
        await refreshChannelDashboard();
      }
    } catch {
      // ignore initial error
    }
  };

  const refreshChannelDashboard = async () => {
    setIsLoadingDashboard(true);
    try {
      const res = await fetchJsonSafe<{
        ok: boolean;
        channel: YouTubeChannelInfo | null;
        videos: YouTubeChannelVideoItem[];
      }>('/api/youtube/channel-videos');
      if (res.channel) {
        setYtStatus((prev) => (prev ? { ...prev, channel: res.channel } : prev));
      }
      setChannelVideos(Array.isArray(res.videos) ? res.videos : []);
    } catch (err) {
      setAuthMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Không thể làm mới danh sách video từ kênh YouTube.',
      });
    } finally {
      setIsLoadingDashboard(false);
    }
  };

  useEffect(() => {
    loadYouTubeStatus(true);
    const onMsg = (ev: MessageEvent) => {
      if (ev.data?.type === 'langcuoi:youtube-oauth') {
        setAuthMessage({
          ok: Boolean(ev.data.ok),
          text: String(ev.data.message || (ev.data.ok ? 'Kết nối kênh YouTube thành công!' : 'Kết nối thất bại.')),
        });
        loadYouTubeStatus(true);
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(key);
    setTimeout(() => setCopiedField(null), 1800);
  };

  const handleSaveCredentials = async () => {
    setIsSavingCreds(true);
    setAuthMessage(null);
    try {
      const res = await fetchJsonSafe<YouTubeStatusResponse & { ok: boolean }>(
        '/api/youtube/credentials',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            rawJson: rawJsonInput.trim() || undefined,
            clientId: clientIdInput.trim() || undefined,
            clientSecret: clientSecretInput.trim() || undefined,
          }),
        }
      );
      setYtStatus(res);
      setRawJsonInput('');
      setClientSecretInput('');
      setShowCredForm(false);
      setAuthMessage({
        ok: true,
        text: 'Đã lưu Google OAuth Client! Bây giờ hãy bấm "Đăng nhập & Kết nối Kênh YouTube".',
      });
    } catch (err) {
      setAuthMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Không thể lưu cấu hình Google OAuth.',
      });
    } finally {
      setIsSavingCreds(false);
    }
  };

  const handleConnectYouTube = async () => {
    setAuthMessage(null);
    try {
      const res = await fetchJsonSafe<{ ok: boolean; authUrl: string }>('/api/youtube/auth-url');
      const w = 540;
      const h = 680;
      const left = window.screenX + (window.outerWidth - w) / 2;
      const top = window.screenY + (window.outerHeight - h) / 2;
      const popup = window.open(
        res.authUrl,
        'langcuoi_youtube_oauth',
        `width=${w},height=${h},left=${left},top=${top},resizable=yes,scrollbars=yes`
      );
      if (!popup) {
        setAuthMessage({
          ok: false,
          text: 'Trình duyệt đang chặn cửa sổ bật lên (popup). Hãy cho phép popup rồi bấm lại.',
        });
      }
    } catch (err) {
      setAuthMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Không thể mở trang đăng nhập Google.',
      });
    }
  };

  const handleDisconnect = async () => {
    try {
      const res = await fetchJsonSafe<YouTubeStatusResponse & { ok: boolean }>(
        '/api/youtube/disconnect',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clearCredentials: false }),
        }
      );
      setYtStatus(res);
      setChannelVideos([]);
      setAuthMessage({ ok: true, text: 'Đã ngắt kết nối tài khoản YouTube (vẫn giữ Client ID để đăng nhập lại nhanh).' });
    } catch (err) {
      setAuthMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Không thể ngắt kết nối.',
      });
    }
  };

  const handlePickMp4File = async (file: File) => {
    setUploadError(null);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Không thể đọc file MP4 từ máy tính.'));
        reader.readAsDataURL(file);
      });
      setPickedLocalMp4({ name: file.name, sizeBytes: file.size, base64 });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Lỗi đọc file MP4.');
    }
  };

  const handlePickJsonFile = async (file: File) => {
    try {
      const txt = await file.text();
      setRawJsonInput(txt);
    } catch {
      setAuthMessage({ ok: false, text: 'Không thể đọc file JSON từ máy tính.' });
    }
  };

  const applySchedulePreset = (daysOffset: number, hour: number, minute = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + daysOffset);
    d.setHours(hour, minute, 0, 0);
    if (d.getTime() < Date.now() + 5 * 60_000) {
      d.setDate(d.getDate() + 1);
    }
    setPublishMode('scheduled');
    setScheduleLocal(toLocalDateTimeInputValue(d));
  };

  const activeExportInfo = latestExport ?? ytStatus?.latestExport ?? null;

  const handleUploadOrExportAndUpload = async (forceFreshExport = false) => {
    setUploadError(null);
    setUploadResult(null);

    if (!ytStatus?.connected) {
      setUploadError('Bạn chưa kết nối kênh YouTube. Hãy hoàn tất bước "Kết nối Kênh YouTube" ở phía trên trước.');
      return;
    }

    let publishAtIso = '';
    if (publishMode === 'scheduled') {
      const parsed = new Date(scheduleLocal);
      if (Number.isNaN(parsed.getTime()) || parsed.getTime() < Date.now() + 60_000) {
        setUploadError('Giờ hẹn đăng phải nằm trong tương lai (ít nhất sau hiện tại 1 phút).');
        return;
      }
      publishAtIso = parsed.toISOString();
    }

    setIsUploading(true);
    try {
      let useExportId = !pickedLocalMp4 ? activeExportInfo?.exportId || null : null;
      let useVideoBase64 = pickedLocalMp4?.base64 || null;

      if (forceFreshExport || (!useExportId && !useVideoBase64)) {
        if (!project) {
          throw new Error('Chưa có truyện nào đang mở để xuất MP4.');
        }
        setUploadStageText('Bước 1/2: Đang xuất video MP4 chuẩn 1080×1920...');
        const exported = await onExportForYouTube();
        if (!exported?.exportId) {
          throw new Error('Xuất MP4 chưa trả về mã video. Hãy thử xuất lại hoặc chọn file .mp4 từ máy.');
        }
        useExportId = exported.exportId;
        useVideoBase64 = null;
      }

      setUploadStageText(
        publishMode === 'scheduled'
          ? 'Bước 2/2: Đang tải MP4 lên YouTube & hẹn lịch tự đăng...'
          : 'Bước 2/2: Đang tải MP4 lên kênh YouTube Shorts...'
      );

      const tags = (project?.youtubeMeta.hashtags ?? ['#TruyenDanGian', '#Shorts']).map((t) =>
        t.replace(/^#/, '')
      );

      const res = await fetchJsonSafe<{
        ok: boolean;
        record: YouTubeUploadRecord;
        status: YouTubeStatusResponse;
      }>('/api/youtube/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          exportId: useExportId || undefined,
          videoBase64: useVideoBase64 || undefined,
          title: title.trim() || project?.youtubeMeta.title || 'Truyện Dân Gian #Shorts',
          description: description.trim(),
          tags,
          privacyStatus: publishMode === 'scheduled' ? 'private' : publishMode,
          publishAt: publishAtIso || undefined,
          madeForKids,
          postFirstComment,
          firstCommentText: firstComment.trim(),
        }),
      });

      setUploadResult(res.record);
      if (res.status) setYtStatus(res.status);
      setPickedLocalMp4(null);
      refreshChannelDashboard();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Lỗi tải video lên YouTube.');
    } finally {
      setIsUploading(false);
      setUploadStageText('');
    }
  };

  const handleDownloadThumbnail = () => {
    if (!thumbCanvasRef.current || !project) return;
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

  const redirectUri =
    ytStatus?.redirectUri || `${window.location.origin}/api/youtube/oauth/callback`;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900 font-display flex items-center gap-2">
          <Youtube className="w-5 h-5 text-[#C81E1E]" />
          Đăng YouTube Shorts &amp; Lên Lịch Tự Động
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Kết nối trực tiếp kênh YouTube qua Google OAuth 2.0 ngay trên máy bạn — đăng video 1 bấm, hẹn giờ tự lên sóng cả tuần và theo dõi số liệu kênh.
        </p>
      </div>

      {/* 1. YouTube Channel Connection Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                ytStatus?.connected ? 'bg-emerald-500' : 'bg-amber-400'
              }`}
            />
            <h3 className="text-sm font-bold text-slate-900">
              {ytStatus?.connected ? 'Đã kết nối kênh YouTube' : 'Kết nối Kênh YouTube (OAuth 2.0)'}
            </h3>
          </div>

          <div className="flex items-center gap-2">
            {!ytStatus?.connected && (
              <button
                type="button"
                onClick={() => setShowSetupGuide((s) => !s)}
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:text-indigo-900"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                {showSetupGuide ? 'Ẩn hướng dẫn' : 'Hướng dẫn lấy Key OAuth (3 phút)'}
              </button>
            )}
            {ytStatus?.connected && (
              <>
                <button
                  type="button"
                  disabled={isLoadingDashboard}
                  onClick={refreshChannelDashboard}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingDashboard ? 'animate-spin' : ''}`} />
                  Làm mới
                </button>
                <button
                  type="button"
                  onClick={handleDisconnect}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-md transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Ngắt kết nối
                </button>
              </>
            )}
          </div>
        </div>

        {/* Connected Channel Profile Strip */}
        {ytStatus?.connected && ytStatus.channel && (
          <div className="flex flex-wrap items-center justify-between gap-4 p-3 rounded-lg bg-emerald-50/70 border border-emerald-200">
            <div className="flex items-center gap-3 min-w-0">
              {ytStatus.channel.thumbnailUrl && (
                <img
                  src={ytStatus.channel.thumbnailUrl}
                  alt={ytStatus.channel.title}
                  className="w-11 h-11 rounded-full border border-emerald-300 object-cover shrink-0"
                />
              )}
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 truncate">{ytStatus.channel.title}</p>
                {ytStatus.channel.customUrl && (
                  <p className="text-[11px] text-emerald-800">{ytStatus.channel.customUrl}</p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-4 text-center">
              <div>
                <p className="text-xs font-bold text-slate-900 font-mono-tabular">
                  {formatNum(ytStatus.channel.subscriberCount)}
                </p>
                <p className="text-[10px] text-slate-500">Đăng ký</p>
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900 font-mono-tabular">
                  {formatNum(ytStatus.channel.viewCount)}
                </p>
                <p className="text-[10px] text-slate-500">Lượt xem</p>
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900 font-mono-tabular">
                  {formatNum(ytStatus.channel.videoCount)}
                </p>
                <p className="text-[10px] text-slate-500">Video</p>
              </div>
            </div>
          </div>
        )}

        {/* Setup Guide Accordion */}
        {showSetupGuide && !ytStatus?.connected && (
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-2 leading-relaxed">
            <p className="font-bold text-slate-900">Cách lấy Google OAuth Client miễn phí (chỉ làm 1 lần):</p>
            <ol className="list-decimal list-inside space-y-1">
              <li>
                Vào <strong>console.cloud.google.com</strong> → tạo Project mới → vào <strong>APIs &amp; Services → Library</strong> → tìm và bật <strong>YouTube Data API v3</strong>.
              </li>
              <li>
                Vào <strong>OAuth consent screen</strong> → chọn <strong>External</strong> → điền tên app &amp; thêm email Gmail kênh YouTube của bạn vào mục <strong>Test users</strong>.
              </li>
              <li>
                Vào <strong>Credentials → Create Credentials → OAuth client ID</strong> → chọn <strong>Web application</strong> → dán dòng <strong>Authorized redirect URI</strong> bên dưới:
              </li>
            </ol>
            <div className="flex items-center gap-2 bg-white border border-slate-300 rounded-md px-2.5 py-1.5">
              <code className="text-[11px] text-indigo-800 flex-1 truncate">{redirectUri}</code>
              <button
                type="button"
                onClick={() => copyText('redirectUri', redirectUri)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 hover:text-slate-900 shrink-0"
              >
                {copiedField === 'redirectUri' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedField === 'redirectUri' ? 'Đã chép' : 'Chép URI'}
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              Sau khi tạo xong, bấm <strong>Download JSON</strong> và tải file đó lên (hoặc dán Client ID &amp; Client Secret) ngay bên dưới.
            </p>
          </div>
        )}

        {/* Credentials Input or Connect Button */}
        {!ytStatus?.connected && (
          <div className="space-y-3">
            {(!ytStatus?.hasClientCredentials || showCredForm) ? (
              <div className="space-y-2.5 p-3 rounded-lg bg-amber-50/50 border border-amber-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-amber-700" />
                    Nhập file JSON hoặc Client ID / Secret từ Google Cloud
                  </span>
                  <input
                    ref={jsonFileInputRef}
                    type="file"
                    accept="application/json,.json"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handlePickJsonFile(f);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => jsonFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 rounded-md"
                  >
                    <Upload className="w-3 h-3" />
                    Chọn file client_secret.json
                  </button>
                </div>

                <textarea
                  rows={2}
                  value={rawJsonInput}
                  onChange={(e) => setRawJsonInput(e.target.value)}
                  placeholder='Dán nhanh toàn bộ nội dung file client_secret_*.json vào đây (hoặc điền 2 ô bên dưới)...'
                  className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono text-slate-800 focus:border-[#C81E1E] focus:outline-none"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={clientIdInput}
                    onChange={(e) => setClientIdInput(e.target.value)}
                    placeholder="Google OAuth Client ID (...apps.googleusercontent.com)"
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#C81E1E] focus:outline-none"
                  />
                  <input
                    type="password"
                    value={clientSecretInput}
                    onChange={(e) => setClientSecretInput(e.target.value)}
                    placeholder={
                      ytStatus?.maskedClientSecret
                        ? `Client Secret đã lưu (${ytStatus.maskedClientSecret})`
                        : 'Google OAuth Client Secret (GOCSPX-...)'
                    }
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#C81E1E] focus:outline-none"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isSavingCreds || (!rawJsonInput.trim() && !clientIdInput.trim())}
                    onClick={handleSaveCredentials}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 rounded-md"
                  >
                    {isSavingCreds && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Lưu cấu hình Google OAuth
                  </button>
                  {ytStatus?.hasClientCredentials && (
                    <button
                      type="button"
                      onClick={() => setShowCredForm(false)}
                      className="text-xs text-slate-500 hover:text-slate-800"
                    >
                      Hủy
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-xs text-slate-600 min-w-0">
                  <span className="font-semibold text-slate-800">Đã cấu hình Google OAuth:</span>{' '}
                  <span className="font-mono text-[11px]">{ytStatus.clientId.slice(0, 26)}…</span>
                  <button
                    type="button"
                    onClick={() => setShowCredForm(true)}
                    className="ml-2 text-indigo-700 underline hover:text-indigo-900"
                  >
                    Đổi Key
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleConnectYouTube}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#C81E1E] hover:bg-[#A61717] rounded-lg transition-colors"
                >
                  <Youtube className="w-4 h-4" />
                  Đăng nhập &amp; Kết nối Kênh YouTube
                </button>
              </div>
            )}
          </div>
        )}

        {authMessage && (
          <div
            className={`text-xs px-3 py-2 rounded-md border ${
              authMessage.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {authMessage.text}
          </div>
        )}
      </div>

      {/* 2. Upload & Schedule Shorts Panel */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <CalendarClock className="w-4 h-4 text-[#C81E1E]" />
            Đăng Video &amp; Lên Lịch Đăng YouTube Shorts
          </h3>
          <div className="flex items-center gap-2">
            <input
              ref={mp4FileInputRef}
              type="file"
              accept="video/mp4"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handlePickMp4File(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => mp4FileInputRef.current?.click()}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
            >
              <FileVideo className="w-3.5 h-3.5" />
              Chọn file .MP4 có sẵn
            </button>
          </div>
        </div>

        {/* Selected Video Source Pill */}
        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          {pickedLocalMp4 ? (
            <>
              <span className="text-indigo-800 font-medium truncate">
                Video từ máy tính: <strong>{pickedLocalMp4.name}</strong> ({(pickedLocalMp4.sizeBytes / (1024 * 1024)).toFixed(1)} MB)
              </span>
              <button
                type="button"
                onClick={() => setPickedLocalMp4(null)}
                className="text-[11px] text-slate-500 hover:text-red-600 underline"
              >
                Bỏ chọn
              </button>
            </>
          ) : activeExportInfo ? (
            <span className="text-emerald-800 font-medium truncate">
              Đã sẵn sàng MP4 vừa xuất: <strong>{activeExportInfo.fileName}</strong>
              {activeExportInfo.sizeBytes
                ? ` (${(activeExportInfo.sizeBytes / (1024 * 1024)).toFixed(1)} MB)`
                : ''}
            </span>
          ) : (
            <span className="text-slate-600">
              Chưa xuất MP4 cho truyện này — bấm nút đỏ bên dưới phần mềm sẽ tự động <strong>Xuất MP4 &amp; Đăng lên YouTube</strong> liền mạch!
            </span>
          )}
        </div>

        {/* Editable Title, Description, First Comment */}
        <div className="space-y-3">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-700">Tiêu đề Shorts (tối đa 100 ký tự)</label>
              <button
                type="button"
                onClick={() => copyText('title', title)}
                className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-900"
              >
                {copiedField === 'title' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                {copiedField === 'title' ? 'Đã chép' : 'Chép'}
              </button>
            </div>
            <input
              type="text"
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="VD: Thầy Bói Xem Voi phiên bản Chibi Dân Gian 😂 #Shorts"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 focus:bg-white focus:border-[#C81E1E] focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-700">Mô tả &amp; Hashtags</label>
              <button
                type="button"
                onClick={() => copyText('desc', description)}
                className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-900"
              >
                {copiedField === 'desc' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                {copiedField === 'desc' ? 'Đã chép' : 'Chép'}
              </button>
            </div>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:bg-white focus:border-[#C81E1E] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={postFirstComment}
                  onChange={(e) => setPostFirstComment(e.target.checked)}
                  className="rounded border-slate-300 text-[#C81E1E] focus:ring-[#C81E1E]"
                />
                Tự đăng bình luận tương tác đầu tiên (khi Công khai)
              </label>
              <button
                type="button"
                onClick={() => copyText('pin', firstComment)}
                className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-900"
              >
                {copiedField === 'pin' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                {copiedField === 'pin' ? 'Đã chép' : 'Chép'}
              </button>
            </div>
            <input
              type="text"
              value={firstComment}
              onChange={(e) => setFirstComment(e.target.value)}
              placeholder="Câu hỏi kích thích người xem bình luận..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-800 focus:bg-white focus:border-[#C81E1E] focus:outline-none"
            />
          </div>
        </div>

        {/* Privacy Mode & Schedule Picker */}
        <div className="space-y-2.5 pt-2 border-t border-slate-100">
          <label className="block text-xs font-semibold text-slate-700">Chế độ đăng &amp; Hẹn giờ lên sóng</label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(
              [
                ['scheduled', 'Lên lịch hẹn giờ'],
                ['private', 'Riêng tư (Private)'],
                ['unlisted', 'Không công khai'],
                ['public', 'Công khai ngay'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setPublishMode(mode)}
                className={`px-2.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                  publishMode === mode
                    ? 'border-[#C81E1E] bg-red-50 text-[#C81E1E]'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {publishMode === 'scheduled' && (
            <div className="p-3 rounded-lg bg-amber-50/70 border border-amber-200 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-amber-950">Chọn ngày &amp; giờ đăng (giờ máy bạn):</span>
                <input
                  type="datetime-local"
                  value={scheduleLocal}
                  onChange={(e) => setScheduleLocal(e.target.value)}
                  className="rounded-md border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-[#C81E1E] focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-amber-900">Khung giờ vàng nhanh:</span>
                <button
                  type="button"
                  onClick={() => applySchedulePreset(0, 19, 0)}
                  className="px-2 py-1 text-[11px] font-medium bg-white border border-amber-200 rounded hover:bg-amber-100 text-amber-950"
                >
                  19:00 Hôm nay
                </button>
                <button
                  type="button"
                  onClick={() => applySchedulePreset(1, 11, 30)}
                  className="px-2 py-1 text-[11px] font-medium bg-white border border-amber-200 rounded hover:bg-amber-100 text-amber-950"
                >
                  11:30 Trưa mai
                </button>
                <button
                  type="button"
                  onClick={() => applySchedulePreset(1, 19, 0)}
                  className="px-2 py-1 text-[11px] font-medium bg-white border border-amber-200 rounded hover:bg-amber-100 text-amber-950"
                >
                  19:00 Tối mai
                </button>
                <button
                  type="button"
                  onClick={() => applySchedulePreset(2, 19, 0)}
                  className="px-2 py-1 text-[11px] font-medium bg-white border border-amber-200 rounded hover:bg-amber-100 text-amber-950"
                >
                  19:00 Ngày kia
                </button>
              </div>
            </div>
          )}

          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={madeForKids}
              onChange={(e) => setMadeForKids(e.target.checked)}
              className="rounded border-slate-300 text-[#C81E1E] focus:ring-[#C81E1E]"
            />
            Nội dung dành riêng cho trẻ em (bỏ chọn để bật bình luận &amp; đề xuất tốt hơn)
          </label>
        </div>

        {/* Upload CTA Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            disabled={isUploading || isExporting || !ytStatus?.connected}
            onClick={() => handleUploadOrExportAndUpload(false)}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#C81E1E] hover:bg-[#A61717] disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors"
          >
            {isUploading || isExporting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : publishMode === 'scheduled' ? (
              <CalendarClock className="w-4 h-4" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            {isUploading || isExporting
              ? uploadStageText || 'Đang xử lý...'
              : !pickedLocalMp4 && !activeExportInfo
              ? publishMode === 'scheduled'
                ? 'Xuất MP4 & Lên lịch đăng YouTube'
                : 'Xuất MP4 & Đăng lên YouTube ngay'
              : publishMode === 'scheduled'
              ? 'Lên lịch đăng YouTube Shorts'
              : 'Đăng lên YouTube Shorts ngay'}
          </button>

          {activeExportInfo && !pickedLocalMp4 && project && (
            <button
              type="button"
              disabled={isUploading || isExporting || !ytStatus?.connected}
              onClick={() => handleUploadOrExportAndUpload(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors"
            >
              Xuất MP4 mới &amp; Đăng
            </button>
          )}
        </div>

        <p className="text-[11px] text-slate-500">
          Lưu ý của YouTube: nếu Google Cloud Project cá nhân mới tạo chưa xác minh công khai (audit), YouTube có thể giữ video ở chế độ Riêng tư cho tới khi bạn bấm Công khai trên app YouTube Studio.
        </p>

        {uploadError && (
          <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2.5">
            {uploadError}
          </div>
        )}

        {uploadResult && (
          <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-2">
            <div className="font-bold flex items-center gap-1.5">
              <Check className="w-4 h-4 text-emerald-600" />
              {uploadResult.publishAt
                ? `Đã tải lên & lên lịch tự động đăng lúc ${formatDateTimeVi(uploadResult.publishAt)}!`
                : 'Đã đăng video lên kênh YouTube Shorts thành công!'}
            </div>
            {uploadResult.commentNote && (
              <p className="text-[11px] text-amber-800">{uploadResult.commentNote}</p>
            )}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <a
                href={uploadResult.shortsUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md font-semibold bg-emerald-700 text-white hover:bg-emerald-800"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Xem trên YouTube Shorts
              </a>
              <a
                href={uploadResult.studioUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md font-semibold bg-white border border-emerald-300 text-emerald-900 hover:bg-emerald-100"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Mở YouTube Studio
              </a>
            </div>
          </div>
        )}
      </div>

      {/* 3. Live 9:16 Thumbnail Generator Card */}
      {project && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row items-center gap-5">
          <div className="w-[152px] aspect-[9/16] rounded-xl overflow-hidden border border-amber-300 shadow-sm bg-slate-950 shrink-0">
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
              Tự động ghép nền cảnh truyện, đạo cụ nổi bật, nhân vật Chibi biểu cảm cao trào và tiêu đề 3D viền vàng/đỏ rực rỡ — sẵn sàng tải lên ngay.
            </p>
            <button
              type="button"
              onClick={handleDownloadThumbnail}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-amber-950 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-lg transition-colors"
            >
              <ImageDown className="w-4 h-4 text-amber-800" />
              Tải ảnh bìa (.png) ngay
            </button>
          </div>
        </div>
      )}

      {/* 4. Channel Videos & Local Upload History */}
      {(channelVideos.length > 0 || (ytStatus?.recentUploads?.length ?? 0) > 0) && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">
            {channelVideos.length > 0 ? 'Video mới nhất trên Kênh YouTube của bạn' : 'Lịch sử vừa tải lên từ phần mềm'}
          </h3>

          {channelVideos.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {channelVideos.map((v) => (
                <div key={v.videoId} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {v.thumbnailUrl && (
                      <img
                        src={v.thumbnailUrl}
                        alt={v.title}
                        className="w-16 h-10 rounded object-cover border border-slate-200 shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">{v.title}</p>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 mt-0.5">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                            v.publishAt
                              ? 'bg-amber-100 text-amber-800'
                              : v.privacyStatus === 'public'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {v.publishAt
                            ? `Hẹn giờ: ${formatDateTimeVi(v.publishAt)}`
                            : v.privacyStatus === 'public'
                            ? 'Công khai'
                            : v.privacyStatus === 'unlisted'
                            ? 'Không công khai'
                            : 'Riêng tư'}
                        </span>
                        <span>{formatNum(v.viewCount)} lượt xem</span>
                        <span>·</span>
                        <span>{formatNum(v.likeCount)} thích</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <a
                      href={v.studioUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                    >
                      Studio
                    </a>
                    <a
                      href={v.shortsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2 py-1 text-[11px] font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded"
                    >
                      Xem
                    </a>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {(ytStatus?.recentUploads ?? []).map((u) => (
                <div key={u.videoId} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">{u.title}</p>
                    <p className="text-[11px] text-slate-500">
                      {u.publishAt
                        ? `Hẹn đăng: ${formatDateTimeVi(u.publishAt)}`
                        : `Trạng thái: ${u.privacyStatus}`}{' '}
                      · Tải lên lúc {formatDateTimeVi(u.uploadedAt)}
                    </p>
                  </div>
                  <a
                    href={u.studioUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded shrink-0"
                  >
                    <ExternalLink className="w-3 h-3" />
                    Studio
                  </a>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
