import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export type YouTubePrivacyStatus = 'private' | 'unlisted' | 'public';

export interface YouTubeChannelInfo {
  id: string;
  title: string;
  customUrl?: string;
  thumbnailUrl?: string;
  subscriberCount: string;
  videoCount: string;
  viewCount: string;
  uploadsPlaylistId?: string;
}

export interface YouTubeUploadRecord {
  videoId: string;
  title: string;
  privacyStatus: YouTubePrivacyStatus;
  publishAt?: string;
  shortsUrl: string;
  studioUrl: string;
  uploadedAt: string;
  commentPosted?: boolean;
  commentNote?: string;
}

export interface YouTubeChannelVideoItem {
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

interface StoredYouTubeConfig {
  clientId?: string;
  clientSecret?: string;
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: number;
  channel?: YouTubeChannelInfo;
  recentUploads?: YouTubeUploadRecord[];
  updatedAt?: string;
}

const pendingOAuthStates = new Map<string, { redirectUri: string; createdAt: number }>();

function getGoogleTokenUrl(): string {
  return process.env.GOOGLE_OAUTH_TOKEN_URL?.trim() || 'https://oauth2.googleapis.com/token';
}

function getYouTubeApiBase(): string {
  return process.env.YOUTUBE_API_BASE_URL?.trim() || 'https://www.googleapis.com/youtube/v3';
}

function getYouTubeUploadBase(): string {
  return process.env.YOUTUBE_UPLOAD_BASE_URL?.trim() || 'https://www.googleapis.com/upload/youtube/v3';
}

export function getYouTubeConfigPath(): string {
  const dataDir = process.env.APP_DATA_DIR?.trim();
  const baseDir = dataDir ? path.resolve(dataDir) : path.resolve(process.cwd(), '.lang-cuoi-data');
  return path.join(baseDir, 'youtube-config.json');
}

export function getExportsCacheDir(): string {
  const dataDir = process.env.APP_DATA_DIR?.trim();
  const baseDir = dataDir ? path.resolve(dataDir) : path.resolve(process.cwd(), '.lang-cuoi-data');
  return path.join(baseDir, 'exports');
}

export function saveExportedMp4Copy(sourcePath: string, originalFileName: string): {
  exportId: string;
  fileName: string;
  sizeBytes: number;
} {
  const dir = getExportsCacheDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const exportId = `exp_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const safeBase = originalFileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const destPath = path.join(dir, `${exportId}.mp4`);
  fs.copyFileSync(sourcePath, destPath);
  const stat = fs.statSync(destPath);

  const metaPath = path.join(dir, 'latest.json');
  const entry = {
    exportId,
    fileName: safeBase.endsWith('.mp4') ? safeBase : `${safeBase}.mp4`,
    sizeBytes: stat.size,
    createdAt: new Date().toISOString(),
  };

  let history: typeof entry[] = [];
  if (fs.existsSync(metaPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      if (Array.isArray(parsed)) history = parsed;
    } catch {
      // ignore
    }
  }
  history.unshift(entry);
  const kept = history.slice(0, 5);
  const removed = history.slice(5);
  for (const old of removed) {
    try {
      const oldMp4 = path.join(dir, `${path.basename(old.exportId)}.mp4`);
      if (fs.existsSync(oldMp4)) fs.unlinkSync(oldMp4);
    } catch {
      // ignore
    }
  }
  fs.writeFileSync(metaPath, JSON.stringify(kept, null, 2), 'utf8');
  return { exportId, fileName: entry.fileName, sizeBytes: entry.sizeBytes };
}

export function getLatestExportInfo(): {
  exportId: string;
  fileName: string;
  sizeBytes: number;
  createdAt: string;
} | null {
  const dir = getExportsCacheDir();
  const metaPath = path.join(dir, 'latest.json');
  if (!fs.existsSync(metaPath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    if (!Array.isArray(parsed)) return null;
    for (const item of parsed) {
      if (item?.exportId && fs.existsSync(path.join(dir, `${path.basename(item.exportId)}.mp4`))) {
        return item;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

export function resolveExportedMp4Path(exportId: string): string | null {
  const safeId = path.basename(exportId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId) return null;
  const fullPath = path.join(getExportsCacheDir(), `${safeId}.mp4`);
  return fs.existsSync(fullPath) ? fullPath : null;
}

function readConfig(): StoredYouTubeConfig {
  const fp = getYouTubeConfigPath();
  if (!fs.existsSync(fp)) return {};
  try {
    return JSON.parse(fs.readFileSync(fp, 'utf8')) as StoredYouTubeConfig;
  } catch {
    return {};
  }
}

function writeConfig(cfg: StoredYouTubeConfig) {
  const fp = getYouTubeConfigPath();
  const dir = path.dirname(fp);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(fp, JSON.stringify({ ...cfg, updatedAt: new Date().toISOString() }, null, 2), 'utf8');
}

function maskSecret(secret?: string): string {
  if (!secret || secret.length < 6) return secret ? '••••••' : '';
  return `${secret.slice(0, 4)}••••${secret.slice(-4)}`;
}

export function parseGoogleClientCredentials(input: {
  clientId?: string;
  clientSecret?: string;
  rawJson?: string;
}): { clientId: string; clientSecret: string } {
  if (typeof input.rawJson === 'string' && input.rawJson.trim()) {
    let parsed: any;
    try {
      parsed = JSON.parse(input.rawJson.trim());
    } catch {
      throw new Error('Nội dung JSON tải từ Google Cloud không hợp lệ.');
    }
    const block = parsed?.web || parsed?.installed || parsed;
    const cid = String(block?.client_id || '').trim();
    const csec = String(block?.client_secret || '').trim();
    if (!cid || !csec) {
      throw new Error('Không tìm thấy client_id và client_secret trong file JSON Google Cloud.');
    }
    return { clientId: cid, clientSecret: csec };
  }

  const cid = String(input.clientId || '').trim();
  const csec = String(input.clientSecret || '').trim();
  if (!cid || !csec) {
    throw new Error('Vui lòng nhập đầy đủ Client ID và Client Secret từ Google Cloud Console.');
  }
  return { clientId: cid, clientSecret: csec };
}

export function saveYouTubeCredentials(input: {
  clientId?: string;
  clientSecret?: string;
  rawJson?: string;
}) {
  const existing = readConfig();
  // Allow updating only clientId if clientSecret already exists and omitted
  if (!input.rawJson && input.clientId && !input.clientSecret && existing.clientSecret) {
    writeConfig({ ...existing, clientId: input.clientId.trim() });
    return;
  }
  const { clientId, clientSecret } = parseGoogleClientCredentials(input);
  writeConfig({
    ...existing,
    clientId,
    clientSecret,
  });
}

export function disconnectYouTubeAccount(clearCredentials = false) {
  const existing = readConfig();
  if (clearCredentials) {
    writeConfig({ recentUploads: existing.recentUploads ?? [] });
    return;
  }
  writeConfig({
    clientId: existing.clientId,
    clientSecret: existing.clientSecret,
    recentUploads: existing.recentUploads ?? [],
  });
}

export function getYouTubePublicStatus(redirectUri: string) {
  const cfg = readConfig();
  return {
    hasClientCredentials: Boolean(cfg.clientId && cfg.clientSecret),
    clientId: cfg.clientId || '',
    maskedClientSecret: maskSecret(cfg.clientSecret),
    connected: Boolean(cfg.refreshToken || cfg.accessToken),
    redirectUri,
    channel: cfg.channel || null,
    recentUploads: cfg.recentUploads ?? [],
    latestExport: getLatestExportInfo(),
    updatedAt: cfg.updatedAt || null,
  };
}

export function createYouTubeAuthUrl(redirectUri: string): string {
  const cfg = readConfig();
  if (!cfg.clientId || !cfg.clientSecret) {
    throw new Error('Chưa nhập Google OAuth Client ID và Client Secret.');
  }

  // Prune stale states (> 15 min)
  const now = Date.now();
  for (const [key, val] of pendingOAuthStates.entries()) {
    if (now - val.createdAt > 15 * 60 * 1000) pendingOAuthStates.delete(key);
  }

  const state = crypto.randomBytes(16).toString('hex');
  pendingOAuthStates.set(state, { redirectUri, createdAt: now });

  const scopes = [
    'https://www.googleapis.com/auth/youtube.upload',
    'https://www.googleapis.com/auth/youtube.readonly',
    'https://www.googleapis.com/auth/youtube.force-ssl',
  ];

  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: scopes.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
  });

  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function completeYouTubeOAuthCallback(code: string, state: string): Promise<YouTubeChannelInfo | null> {
  const pending = pendingOAuthStates.get(state);
  if (!pending) {
    throw new Error('Phiên đăng nhập Google đã hết hạn hoặc không hợp lệ. Vui lòng bấm Kết nối lại.');
  }
  pendingOAuthStates.delete(state);

  const cfg = readConfig();
  if (!cfg.clientId || !cfg.clientSecret) {
    throw new Error('Thiếu Client ID / Client Secret trên máy chủ.');
  }

  const tokenResp = await fetch(getGoogleTokenUrl(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: pending.redirectUri,
      grant_type: 'authorization_code',
    }),
  });

  const tokenJson: any = await tokenResp.json().catch(() => ({}));
  if (!tokenResp.ok || !tokenJson.access_token) {
    throw new Error(
      `Không thể đổi mã xác thực Google (${tokenResp.status}): ${tokenJson.error_description || tokenJson.error || 'Unknown error'}`
    );
  }

  const expiresInSec = Number(tokenJson.expires_in) || 3500;
  const nextCfg: StoredYouTubeConfig = {
    ...cfg,
    accessToken: tokenJson.access_token,
    refreshToken: tokenJson.refresh_token || cfg.refreshToken,
    expiresAt: Date.now() + expiresInSec * 1000,
  };
  writeConfig(nextCfg);

  const channel = await fetchAndSaveChannelProfile(tokenJson.access_token);
  return channel;
}

export async function getValidYouTubeAccessToken(): Promise<string> {
  const cfg = readConfig();
  if (!cfg.accessToken && !cfg.refreshToken) {
    throw new Error('Chưa kết nối kênh YouTube. Vui lòng đăng nhập Google OAuth trước.');
  }

  if (cfg.accessToken && cfg.expiresAt && Date.now() < cfg.expiresAt - 60_000) {
    return cfg.accessToken;
  }

  if (!cfg.refreshToken) {
    if (cfg.accessToken) return cfg.accessToken;
    throw new Error('Phiên đăng nhập YouTube đã hết hạn. Vui lòng kết nối lại kênh YouTube.');
  }

  if (!cfg.clientId || !cfg.clientSecret) {
    throw new Error('Thiếu Google OAuth Client ID / Client Secret để làm mới phiên đăng nhập.');
  }

  const resp = await fetch(getGoogleTokenUrl(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      refresh_token: cfg.refreshToken,
      grant_type: 'refresh_token',
    }),
  });

  const json: any = await resp.json().catch(() => ({}));
  if (!resp.ok || !json.access_token) {
    throw new Error(
      `Không thể làm mới token YouTube (${resp.status}). Vui lòng bấm Kết nối lại kênh YouTube. Chi tiết: ${json.error_description || json.error || ''}`
    );
  }

  const expiresInSec = Number(json.expires_in) || 3500;
  writeConfig({
    ...cfg,
    accessToken: json.access_token,
    expiresAt: Date.now() + expiresInSec * 1000,
  });

  return json.access_token;
}

export async function fetchAndSaveChannelProfile(explicitAccessToken?: string): Promise<YouTubeChannelInfo | null> {
  const accessToken = explicitAccessToken || (await getValidYouTubeAccessToken());
  const url = `${getYouTubeApiBase()}/channels?part=snippet,statistics,contentDetails&mine=true`;
  const resp = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const json: any = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(
      `Không thể lấy thông tin kênh YouTube (${resp.status}): ${json?.error?.message || 'Lỗi YouTube API'}`
    );
  }

  const ch = json?.items?.[0];
  if (!ch) return null;

  const info: YouTubeChannelInfo = {
    id: String(ch.id || ''),
    title: String(ch.snippet?.title || 'Kênh YouTube'),
    customUrl: ch.snippet?.customUrl ? String(ch.snippet.customUrl) : undefined,
    thumbnailUrl:
      ch.snippet?.thumbnails?.medium?.url ||
      ch.snippet?.thumbnails?.default?.url ||
      undefined,
    subscriberCount: String(ch.statistics?.subscriberCount ?? '0'),
    videoCount: String(ch.statistics?.videoCount ?? '0'),
    viewCount: String(ch.statistics?.viewCount ?? '0'),
    uploadsPlaylistId: ch.contentDetails?.relatedPlaylists?.uploads
      ? String(ch.contentDetails.relatedPlaylists.uploads)
      : undefined,
  };

  const cfg = readConfig();
  writeConfig({ ...cfg, channel: info });
  return info;
}

export async function fetchYouTubeChannelDashboard(): Promise<{
  channel: YouTubeChannelInfo | null;
  videos: YouTubeChannelVideoItem[];
}> {
  const accessToken = await getValidYouTubeAccessToken();
  const channel = await fetchAndSaveChannelProfile(accessToken);
  if (!channel?.uploadsPlaylistId) {
    return { channel, videos: [] };
  }

  const listUrl = `${getYouTubeApiBase()}/playlistItems?part=contentDetails&maxResults=12&playlistId=${encodeURIComponent(channel.uploadsPlaylistId)}`;
  const listResp = await fetch(listUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const listJson: any = await listResp.json().catch(() => ({}));
  if (!listResp.ok) {
    return { channel, videos: [] };
  }

  const ids: string[] = (listJson?.items ?? [])
    .map((it: any) => String(it?.contentDetails?.videoId || ''))
    .filter(Boolean);

  if (ids.length === 0) {
    return { channel, videos: [] };
  }

  const vidsUrl = `${getYouTubeApiBase()}/videos?part=snippet,status,statistics&id=${encodeURIComponent(ids.join(','))}`;
  const vidsResp = await fetch(vidsUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const vidsJson: any = await vidsResp.json().catch(() => ({}));
  if (!vidsResp.ok) {
    return { channel, videos: [] };
  }

  const videos: YouTubeChannelVideoItem[] = (vidsJson?.items ?? []).map((v: any) => {
    const vid = String(v.id || '');
    return {
      videoId: vid,
      title: String(v.snippet?.title || ''),
      thumbnailUrl:
        v.snippet?.thumbnails?.medium?.url ||
        v.snippet?.thumbnails?.default?.url ||
        undefined,
      publishedAt: String(v.snippet?.publishedAt || ''),
      privacyStatus: String(v.status?.privacyStatus || 'private'),
      publishAt: v.status?.publishAt ? String(v.status.publishAt) : undefined,
      viewCount: String(v.statistics?.viewCount ?? '0'),
      likeCount: String(v.statistics?.likeCount ?? '0'),
      commentCount: String(v.statistics?.commentCount ?? '0'),
      shortsUrl: `https://www.youtube.com/shorts/${vid}`,
      studioUrl: `https://studio.youtube.com/video/${vid}/edit`,
    };
  });

  return { channel, videos };
}

export async function uploadShortToYouTube(input: {
  videoBuffer: Buffer;
  title: string;
  description: string;
  tags: string[];
  privacyStatus: YouTubePrivacyStatus;
  publishAt?: string;
  madeForKids?: boolean;
  postFirstComment?: boolean;
  firstCommentText?: string;
}): Promise<YouTubeUploadRecord> {
  const accessToken = await getValidYouTubeAccessToken();

  // Ensure #Shorts is present for Shorts shelf discovery
  const cleanTitle = input.title.trim().slice(0, 100) || 'Truyện Dân Gian #Shorts';
  let cleanDescription = input.description.trim();
  if (!/#shorts\b/i.test(cleanTitle) && !/#shorts\b/i.test(cleanDescription)) {
    cleanDescription = `${cleanDescription}\n\n#Shorts`.trim();
  }

  const cleanTags = input.tags
    .map((t) => t.replace(/^#/, '').trim())
    .filter(Boolean)
    .slice(0, 20);

  // YouTube Data API v3 rule: scheduled publishAt MUST have privacyStatus = 'private'
  let normalizedPublishAt: string | undefined;
  let effectivePrivacy: YouTubePrivacyStatus = input.privacyStatus;
  if (input.publishAt && input.publishAt.trim()) {
    const parsedDate = new Date(input.publishAt.trim());
    if (Number.isNaN(parsedDate.getTime())) {
      throw new Error('Thời gian lên lịch đăng không hợp lệ.');
    }
    if (parsedDate.getTime() < Date.now() + 60_000) {
      throw new Error('Thời gian lên lịch đăng phải nằm trong tương lai (ít nhất sau hiện tại 1 phút).');
    }
    normalizedPublishAt = parsedDate.toISOString();
    effectivePrivacy = 'private';
  }

  const metadata = {
    snippet: {
      title: cleanTitle,
      description: cleanDescription,
      tags: cleanTags,
      categoryId: '24', // Entertainment
      defaultLanguage: 'vi',
      defaultAudioLanguage: 'vi',
    },
    status: {
      privacyStatus: effectivePrivacy,
      ...(normalizedPublishAt ? { publishAt: normalizedPublishAt } : {}),
      selfDeclaredMadeForKids: Boolean(input.madeForKids),
    },
  };

  // Step 1: Initiate YouTube Resumable Upload session
  const initUrl = `${getYouTubeUploadBase()}/videos?uploadType=resumable&part=snippet,status`;
  const initResp = await fetch(initUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Length': String(input.videoBuffer.length),
      'X-Upload-Content-Type': 'video/mp4',
    },
    body: JSON.stringify(metadata),
  });

  if (!initResp.ok) {
    const errText = await initResp.text().catch(() => '');
    throw new Error(`Không thể khởi tạo phiên tải lên YouTube (${initResp.status}): ${errText.slice(0, 350)}`);
  }

  const uploadLocation = initResp.headers.get('location');
  if (!uploadLocation) {
    throw new Error('YouTube API không trả về đường dẫn resumable upload (Location header).');
  }

  // Step 2: Upload the MP4 bytes
  const putResp = await fetch(uploadLocation, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'video/mp4',
      'Content-Length': String(input.videoBuffer.length),
    },
    body: new Uint8Array(input.videoBuffer),
  });

  const uploadedJson: any = await putResp.json().catch(() => ({}));
  if (!putResp.ok || !uploadedJson.id) {
    throw new Error(
      `Lỗi khi tải file MP4 lên YouTube (${putResp.status}): ${uploadedJson?.error?.message || JSON.stringify(uploadedJson).slice(0, 300)}`
    );
  }

  const videoId = String(uploadedJson.id);
  let commentPosted = false;
  let commentNote: string | undefined;

  // Step 3 (Optional): Post first interactive comment if video is public/unlisted
  if (input.postFirstComment && input.firstCommentText?.trim()) {
    if (effectivePrivacy === 'private') {
      commentNote =
        'YouTube chưa cho đăng bình luận khi video đang ở chế độ Riêng tư / Chờ hẹn giờ (hãy đăng bình luận sau khi video công khai).';
    } else {
      try {
        const cResp = await fetch(`${getYouTubeApiBase()}/commentThreads?part=snippet`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            snippet: {
              videoId,
              topLevelComment: {
                snippet: {
                  textOriginal: input.firstCommentText.trim(),
                },
              },
            },
          }),
        });
        if (cResp.ok) {
          commentPosted = true;
        } else {
          const cErr = await cResp.text().catch(() => '');
          commentNote = `Video đã đăng thành công nhưng chưa tự đăng được bình luận (${cResp.status}): ${cErr.slice(0, 120)}`;
        }
      } catch {
        commentNote = 'Video đã đăng thành công nhưng không thể tự đăng bình luận đầu tiên.';
      }
    }
  }

  const record: YouTubeUploadRecord = {
    videoId,
    title: cleanTitle,
    privacyStatus: effectivePrivacy,
    publishAt: normalizedPublishAt,
    shortsUrl: `https://www.youtube.com/shorts/${videoId}`,
    studioUrl: `https://studio.youtube.com/video/${videoId}/edit`,
    uploadedAt: new Date().toISOString(),
    commentPosted,
    commentNote,
  };

  const cfg = readConfig();
  const nextUploads = [record, ...(cfg.recentUploads ?? []).filter((r) => r.videoId !== videoId)].slice(0, 20);
  writeConfig({ ...cfg, recentUploads: nextUploads });

  return record;
}
