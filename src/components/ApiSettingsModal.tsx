import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { fetchJsonSafe } from '../lib/safeFetch';

export type ApiProtocol = 'auto' | 'gemini' | 'openai';

export interface ApiConfigState {
  configured: boolean;
  source: 'ui' | 'env' | 'none';
  apiProtocol: ApiProtocol;
  hasApiKey: boolean;
  maskedApiKey: string;
  backupKeyCount: number;
  hasTtsApiKey: boolean;
  maskedTtsApiKey: string;
  baseUrl: string;
  model: string;
  fallbackModel: string;
  ttsBaseUrl: string;
  ttsModel: string;
  ttsFallbackModel: string;
  disableThinking: boolean;
  updatedAt: string | null;
  configPath: string;
  effectivePrimaryModel?: string;
  effectiveFallbackModel?: string;
  effectiveTtsModel?: string;
  effectiveTtsFallbackModel?: string;
}

interface ProviderModelItem {
  id: string;
  name?: string;
  ownedBy?: string;
}

interface ApiSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: ApiConfigState | null;
  onConfigUpdated: (next: ApiConfigState) => void;
}

interface TestResultState {
  ok: boolean;
  mode: 'text' | 'tts';
  model?: string;
  protocolUsed?: 'gemini' | 'openai';
  baseUrl?: string;
  latencyMs?: number;
  replyPreview?: string;
  error?: string;
}

function tryParseEnvSnippet(raw: string): {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  apiProtocol?: ApiProtocol;
  notice?: string;
} | null {
  if (!raw.includes('=') || (!raw.includes('\n') && !/(?:GEMINI_API_KEY|GOOGLE_GEMINI_BASE_URL|OPENAI_API_KEY)/i.test(raw))) {
    return null;
  }

  const kv: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const match = trimmed.match(/^(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.+)$/);
    if (!match) continue;
    const key = match[1];
    const value = match[2].trim().replace(/^['"]+|['"]+$/g, '').trim();
    if (value) kv[key] = value;
  }

  const apiKey = kv.GEMINI_API_KEY || kv.OPENAI_API_KEY || kv.API_KEY;
  let baseUrl = kv.GOOGLE_GEMINI_BASE_URL || kv.GEMINI_BASE_URL || kv.OPENAI_BASE_URL || kv.BASE_URL;
  const model = kv.GEMINI_MODEL || kv.OPENAI_MODEL || kv.MODEL;

  if (!apiKey && !baseUrl && !model) return null;

  let apiProtocol: ApiProtocol | undefined;
  let notice = 'Đã tự động tách thông tin từ đoạn cấu hình .env!';

  if (baseUrl && /ai\.starimg\.ru\/gemini\/?$/i.test(baseUrl)) {
    baseUrl = 'https://ai.starimg.ru/v1';
    apiProtocol = 'openai';
    notice =
      'Đã tách .env và tự chuyển endpoint starimg sang https://ai.starimg.ru/v1 (OpenAI-compatible). Hãy bấm "Tải danh sách model" nếu model cũ đang tạm ngưng.';
  } else if (baseUrl && /\/v1(?:\/chat\/completions)?$/i.test(baseUrl)) {
    apiProtocol = 'openai';
  }

  return { apiKey, baseUrl, model, apiProtocol, notice };
}

export function ApiSettingsModal({
  isOpen,
  onClose,
  config,
  onConfigUpdated,
}: ApiSettingsModalProps) {
  const [apiProtocol, setApiProtocol] = useState<ApiProtocol>('auto');
  const [apiKey, setApiKey] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [clearApiKey, setClearApiKey] = useState(false);
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const [fallbackModel, setFallbackModel] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [backupKeys, setBackupKeys] = useState('');
  const [clearBackupKeys, setClearBackupKeys] = useState(false);
  const [ttsApiKey, setTtsApiKey] = useState('');
  const [showTtsApiKey, setShowTtsApiKey] = useState(false);
  const [clearTtsApiKey, setClearTtsApiKey] = useState(false);
  const [ttsBaseUrl, setTtsBaseUrl] = useState('');
  const [ttsModel, setTtsModel] = useState('');
  const [ttsFallbackModel, setTtsFallbackModel] = useState('');
  const [disableThinking, setDisableThinking] = useState(false);

  const [isSaving, setIsSaving] = useState(false);
  const [testingMode, setTestingMode] = useState<'text' | 'tts' | null>(null);
  const [isLoadingModels, setIsLoadingModels] = useState(false);
  const [availableModels, setAvailableModels] = useState<ProviderModelItem[]>([]);
  const [modelsInfo, setModelsInfo] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [testResult, setTestResult] = useState<TestResultState | null>(null);

  // Sync form fields only when the modal opens (not when saving updates `config`, so status banners stay visible)
  const wasOpenRef = useRef(false);
  const hydrateFromConfig = (cfg: ApiConfigState) => {
    setApiProtocol(cfg.apiProtocol || 'auto');
    setApiKey('');
    setClearApiKey(false);
    setBackupKeys('');
    setClearBackupKeys(false);
    setTtsApiKey('');
    setClearTtsApiKey(false);
    setBaseUrl(cfg.baseUrl || '');
    setModel(cfg.model || '');
    setFallbackModel(cfg.fallbackModel || '');
    setTtsBaseUrl(cfg.ttsBaseUrl || '');
    setTtsModel(cfg.ttsModel || '');
    setTtsFallbackModel(cfg.ttsFallbackModel || '');
    setDisableThinking(Boolean(cfg.disableThinking));
  };

  useEffect(() => {
    if (isOpen && !wasOpenRef.current && config) {
      hydrateFromConfig(config);
      setSaveStatus(null);
      setTestResult(null);
      setAvailableModels([]);
      setModelsInfo(null);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, config]);

  if (!isOpen) return null;

  const applyGooglePreset = () => {
    setApiProtocol('gemini');
    setBaseUrl('');
    setModel('gemini-4-hydrogen');
    setFallbackModel('gemini-3.5-flash-lite');
    setDisableThinking(false);
    setSaveStatus(null);
    setTestResult(null);
  };

  const applyStarimgPreset = () => {
    setApiProtocol('openai');
    setBaseUrl('https://ai.starimg.ru/v1');
    setModel('gemini-4-hydrogen');
    setFallbackModel('gemini-3.8-flash');
    setDisableThinking(true);
    setSaveStatus({
      type: 'info',
      text: 'Đã chọn cấu hình starimg chuẩn OpenAI (/v1) với model gemini-4-hydrogen. Dán API Key sk-star-... rồi bấm "Test kết nối AI" hoặc "Tải danh sách model".',
    });
    setTestResult(null);
  };

  const applyGenericOpenAiPreset = () => {
    setApiProtocol('openai');
    if (!baseUrl.trim()) {
      setBaseUrl('https://openrouter.ai/api/v1');
    }
    setDisableThinking(true);
    setSaveStatus(null);
    setTestResult(null);
  };

  const handleApiKeyChange = (value: string) => {
    const parsed = tryParseEnvSnippet(value);
    if (parsed) {
      if (parsed.apiKey) setApiKey(parsed.apiKey);
      if (parsed.baseUrl) setBaseUrl(parsed.baseUrl);
      if (parsed.model) setModel(parsed.model);
      if (parsed.apiProtocol) setApiProtocol(parsed.apiProtocol);
      setDisableThinking(true);
      if (clearApiKey) setClearApiKey(false);
      if (parsed.notice) {
        setSaveStatus({ type: 'info', text: parsed.notice });
      }
      return;
    }
    setApiKey(value);
    if (clearApiKey) setClearApiKey(false);
  };

  const handleSave = async () => {
    setIsSaving(true);
    setSaveStatus(null);
    try {
      const updated = await fetchJsonSafe<ApiConfigState>('/api/settings/api-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiProtocol,
          geminiApiKey: apiKey.trim() || undefined,
          clearApiKey,
          geminiApiKeys: backupKeys.trim() || undefined,
          clearBackupKeys,
          baseUrl: baseUrl.trim(),
          model: model.trim(),
          fallbackModel: fallbackModel.trim(),
          ttsApiKey: ttsApiKey.trim() || undefined,
          clearTtsApiKey,
          ttsBaseUrl: ttsBaseUrl.trim(),
          ttsModel: ttsModel.trim(),
          ttsFallbackModel: ttsFallbackModel.trim(),
          disableThinking,
        }),
      });
      onConfigUpdated(updated);
      setApiKey('');
      setClearApiKey(false);
      setBackupKeys('');
      setClearBackupKeys(false);
      setTtsApiKey('');
      setClearTtsApiKey(false);
      setSaveStatus({
        type: 'success',
        text: 'Đã lưu cấu hình API và áp dụng ngay lập tức!',
      });
    } catch (err) {
      setSaveStatus({
        type: 'error',
        text: err instanceof Error ? err.message : 'Không thể lưu cấu hình API.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = async () => {
    setIsSaving(true);
    setSaveStatus(null);
    setTestResult(null);
    try {
      const updated = await fetchJsonSafe<ApiConfigState>('/api/settings/api-config', {
        method: 'DELETE',
      });
      onConfigUpdated(updated);
      hydrateFromConfig(updated);
      setSaveStatus({
        type: 'success',
        text: 'Đã xóa cấu hình lưu trên giao diện và quay về biến môi trường (.env).',
      });
    } catch (err) {
      setSaveStatus({
        type: 'error',
        text: err instanceof Error ? err.message : 'Không thể đặt lại cấu hình.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleLoadModels = async () => {
    setIsLoadingModels(true);
    setModelsInfo(null);
    try {
      const data = await fetchJsonSafe<{
        ok: boolean;
        models: ProviderModelItem[];
        protocolUsed: 'gemini' | 'openai';
        endpointUsed: string;
      }>('/api/settings/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiProtocol,
          geminiApiKey: apiKey.trim() || undefined,
          baseUrl: baseUrl.trim(),
        }),
      });
      setAvailableModels(data.models ?? []);
      setModelsInfo(
        `Tìm thấy ${data.models?.length ?? 0} model đang hoạt động (${data.protocolUsed === 'openai' ? 'OpenAI-compatible' : 'Gemini'}). Nhấn vào model bên dưới để chọn.`
      );
      if (data.protocolUsed === 'openai' && apiProtocol === 'auto') {
        setApiProtocol('openai');
      }
      if (data.models?.length && model.trim() && !data.models.some((m) => m.id === model.trim())) {
        setSaveStatus({
          type: 'info',
          text: `Lưu ý: Model "${model.trim()}" không có trong danh sách đang hoạt động của nhà cung cấp. Hãy chọn một model có sẵn bên dưới (ví dụ: gemini-4-hydrogen hoặc gemini-3.8-flash).`,
        });
      }
    } catch (err) {
      setModelsInfo(null);
      setSaveStatus({
        type: 'error',
        text: err instanceof Error ? err.message : 'Không thể tải danh sách model.',
      });
    } finally {
      setIsLoadingModels(false);
    }
  };

  const handleTestConnection = async (mode: 'text' | 'tts') => {
    setTestingMode(mode);
    setTestResult(null);
    try {
      const res = await fetch('/api/settings/test-connection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          apiProtocol,
          geminiApiKey: apiKey.trim() || undefined,
          baseUrl: baseUrl.trim(),
          model: model.trim(),
          ttsApiKey: ttsApiKey.trim() || undefined,
          ttsBaseUrl: ttsBaseUrl.trim(),
          ttsModel: ttsModel.trim(),
        }),
      });
      const text = await res.text();
      let data: any = {};
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        throw new Error(`Máy chủ phản hồi không hợp lệ (HTTP ${res.status}).`);
      }
      setTestResult({
        ok: Boolean(data.ok),
        mode,
        model: data.model,
        protocolUsed: data.protocolUsed,
        baseUrl: data.baseUrl,
        latencyMs: data.latencyMs,
        replyPreview: data.replyPreview,
        error: data.error,
      });
    } catch (err) {
      setTestResult({
        ok: false,
        mode,
        error: err instanceof Error ? err.message : 'Lỗi kết nối máy chủ.',
      });
    } finally {
      setTestingMode(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#C81E1E]/10 text-[#C81E1E] flex items-center justify-center">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Cấu hình API Key &amp; Mô hình AI</h2>
              <p className="text-xs text-slate-500">
                Hỗ trợ Google Gemini chính chủ &amp; Proxy bên thứ 3 (chuẩn OpenAI /v1 và Gemini)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Quick Presets */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-500 mr-1">Chọn nhanh:</span>
            <button
              type="button"
              onClick={applyGooglePreset}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              Google Gemini chính chủ
            </button>
            <button
              type="button"
              onClick={applyStarimgPreset}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100/70 text-indigo-800 transition-colors"
            >
              <Globe className="w-3.5 h-3.5 text-indigo-600" />
              Starimg (ai.starimg.ru/v1)
            </button>
            <button
              type="button"
              onClick={applyGenericOpenAiPreset}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition-colors"
            >
              <Globe className="w-3.5 h-3.5 text-slate-500" />
              OpenAI Proxy khác (/v1)
            </button>
          </div>

          {/* Primary API Key */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700">
                API Key chính <span className="font-mono text-slate-400">(GEMINI_API_KEY / sk-...)</span>
              </label>
              {config?.hasApiKey && !clearApiKey && (
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <CheckCircle2 className="w-3 h-3" />
                    Đã lưu: {config.maskedApiKey}
                  </span>
                  <button
                    type="button"
                    onClick={() => setClearApiKey(true)}
                    className="text-[11px] text-rose-600 hover:underline"
                  >
                    Xóa key
                  </button>
                </div>
              )}
              {clearApiKey && <span className="text-[11px] font-medium text-rose-600">Sẽ xóa key khi lưu</span>}
            </div>
            <div className="relative">
              <input
                type={showApiKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => handleApiKeyChange(e.target.value)}
                placeholder={
                  config?.hasApiKey && !clearApiKey
                    ? 'Để trống để giữ nguyên key đã lưu, hoặc dán key mới / đoạn .env...'
                    : 'Dán API Key (AIza... / sk-star-...) hoặc dán nguyên đoạn .env'
                }
                className="w-full pr-10 pl-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#C81E1E]/30 focus:border-[#C81E1E] font-mono"
              />
              <button
                type="button"
                onClick={() => setShowApiKey((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                title={showApiKey ? 'Ẩn API Key' : 'Hiện API Key'}
              >
                {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              Mẹo: Bạn có thể dán thẳng cả đoạn <code className="bg-slate-100 px-1 rounded">.env</code> vào ô trên — app sẽ tự tách Key, Base URL và Model.
            </p>
          </div>

          {/* Protocol + Base URL */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Giao thức kết nối</label>
              <select
                value={apiProtocol}
                onChange={(e) => setApiProtocol(e.target.value as ApiProtocol)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#C81E1E]/30 focus:border-[#C81E1E]"
              >
                <option value="auto">Tự động (Khuyên dùng)</option>
                <option value="openai">OpenAI-compatible (/v1)</option>
                <option value="gemini">Google Gemini (/v1beta)</option>
              </select>
              <p className="text-[11px] text-slate-500">
                Tự động fallback sang <code className="bg-slate-100 px-1 rounded">/v1</code> nếu proxy báo 404.
              </p>
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">
                Base URL <span className="font-mono text-slate-400">(GOOGLE_GEMINI_BASE_URL)</span>
              </label>
              <input
                type="url"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="Để trống = Google mặc định"
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#C81E1E]/30 focus:border-[#C81E1E] font-mono"
              />
              <p className="text-[11px] text-slate-500">
                Starimg: <code className="bg-slate-100 px-1 rounded">https://ai.starimg.ru/v1</code> (dán <code className="bg-slate-100 px-1 rounded">/gemini</code> app cũng tự chuyển)
              </p>
            </div>
          </div>

          {/* Model + Fetch Live Models */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700">
                Mô hình chính <span className="font-mono text-slate-400">(GEMINI_MODEL)</span>
              </label>
              <button
                type="button"
                disabled={isLoadingModels || testingMode !== null}
                onClick={handleLoadModels}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors"
              >
                {isLoadingModels ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <RefreshCw className="w-3 h-3 text-indigo-600" />
                )}
                Tải danh sách model
              </button>
            </div>
            <input
              type="text"
              list="gemini-model-suggestions"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="Mặc định: gemini-4-hydrogen"
              className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#C81E1E]/30 focus:border-[#C81E1E] font-mono"
            />
            <datalist id="gemini-model-suggestions">
              <option value="gemini-4-hydrogen" />
              <option value="gemini-3.8-flash" />
              <option value="gemini-3.1-pro" />
              <option value="gemini-3.5-flash-lite" />
              <option value="gemini-2.5-flash" />
              <option value="gpt-6.3-astra" />
              <option value="gpt-6.1-terra" />
              <option value="claude-sonnet-5-5" />
            </datalist>
            <p className="text-[11px] text-slate-500">
              Đang áp dụng:{' '}
              <code className="bg-slate-100 px-1 rounded">
                {model.trim() || config?.effectivePrimaryModel || 'gemini-4-hydrogen'}
              </code>
            </p>

            {modelsInfo && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <p className="text-[11px] font-medium text-slate-700">{modelsInfo}</p>
                {availableModels.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1">
                    {availableModels.map((item) => {
                      const selected = model.trim() === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setModel(item.id)}
                          title={item.name || item.id}
                          className={`px-2 py-1 rounded-md text-[11px] font-mono border transition-colors ${
                            selected
                              ? 'bg-[#C81E1E] text-white border-[#C81E1E]'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                          }`}
                        >
                          {item.id}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Advanced Settings */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/50 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowAdvanced((prev) => !prev)}
              className="w-full flex items-center justify-between px-4 py-3 text-xs font-semibold text-slate-700 hover:bg-slate-100/70 transition-colors"
            >
              <span>Cài đặt nâng cao (Model dự phòng, Key xoay vòng &amp; Giọng đọc TTS riêng)</span>
              {showAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {showAdvanced && (
              <div className="px-4 pb-4 pt-1 space-y-4 border-t border-slate-200 bg-white">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700">
                      Mô hình dự phòng <span className="font-mono text-slate-400">(GEMINI_FALLBACK_MODEL)</span>
                    </label>
                    <input
                      type="text"
                      value={fallbackModel}
                      onChange={(e) => setFallbackModel(e.target.value)}
                      placeholder="Tùy chọn (vd: gemini-3.8-flash)"
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 font-mono"
                    />
                  </div>
                  <div className="space-y-1.5 flex flex-col justify-end">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none py-2">
                      <input
                        type="checkbox"
                        checked={disableThinking}
                        onChange={(e) => setDisableThinking(e.target.checked)}
                        className="rounded border-slate-300 text-[#C81E1E] focus:ring-[#C81E1E]"
                      />
                      Tắt Thinking Config (dùng cho proxy không hỗ trợ thinking)
                    </label>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700">
                      API Key dự phòng xoay vòng <span className="font-mono text-slate-400">(GEMINI_API_KEYS)</span>
                    </label>
                    {Boolean(config?.backupKeyCount) && !clearBackupKeys && (
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-emerald-700 font-medium">
                          Đang có {config?.backupKeyCount} key dự phòng
                        </span>
                        <button
                          type="button"
                          onClick={() => setClearBackupKeys(true)}
                          className="text-[11px] text-rose-600 hover:underline"
                        >
                          Xóa
                        </button>
                      </div>
                    )}
                  </div>
                  <textarea
                    rows={2}
                    value={backupKeys}
                    onChange={(e) => {
                      setBackupKeys(e.target.value);
                      if (clearBackupKeys) setClearBackupKeys(false);
                    }}
                    placeholder="Nhập thêm nhiều key cách nhau bởi dấu phẩy hoặc xuống dòng (tự đổi key khi gặp lỗi 429)"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 font-mono"
                  />
                </div>

                <div className="pt-2 border-t border-slate-100 space-y-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <Volume2 className="w-3.5 h-3.5 text-[#C81E1E]" />
                    Cấu hình riêng cho giọng đọc AI (TTS)
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Các proxy bên thứ 3 (như starimg) thường chỉ hỗ trợ tạo văn bản/kịch bản. Để lồng tiếng giọng miền
                    Bắc tự động, hãy dán thêm một <strong>Google AI Studio API Key</strong> vào đây — app sẽ tự gọi thẳng
                    Google cho phần đọc thoại, còn kịch bản vẫn chạy qua bên thứ 3.
                  </p>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-slate-700">
                        TTS API Key riêng <span className="font-mono text-slate-400">(GEMINI_TTS_API_KEY)</span>
                      </label>
                      {config?.hasTtsApiKey && !clearTtsApiKey && (
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-emerald-700 font-medium">
                            Đã lưu: {config.maskedTtsApiKey}
                          </span>
                          <button
                            type="button"
                            onClick={() => setClearTtsApiKey(true)}
                            className="text-[11px] text-rose-600 hover:underline"
                          >
                            Xóa
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        type={showTtsApiKey ? 'text' : 'password'}
                        value={ttsApiKey}
                        onChange={(e) => {
                          setTtsApiKey(e.target.value);
                          if (clearTtsApiKey) setClearTtsApiKey(false);
                        }}
                        placeholder="Để trống = dùng chung API Key chính"
                        className="w-full pr-9 pl-3 py-2 text-xs rounded-lg border border-slate-300 font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowTtsApiKey((prev) => !prev)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                      >
                        {showTtsApiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-700">TTS Base URL</label>
                      <input
                        type="url"
                        value={ttsBaseUrl}
                        onChange={(e) => setTtsBaseUrl(e.target.value)}
                        placeholder="Mặc định Google"
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-700">Model TTS chính</label>
                      <input
                        type="text"
                        value={ttsModel}
                        onChange={(e) => setTtsModel(e.target.value)}
                        placeholder="gemini-3.8-flash-tts"
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-700">Model TTS dự phòng</label>
                      <input
                        type="text"
                        value={ttsFallbackModel}
                        onChange={(e) => setTtsFallbackModel(e.target.value)}
                        placeholder="gemini-3.8-flash-lite-tts"
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 font-mono"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Save / Info Status */}
          {saveStatus && (
            <div
              className={`flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl text-xs border ${
                saveStatus.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : saveStatus.type === 'info'
                  ? 'bg-sky-50 border-sky-200 text-sky-900'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {saveStatus.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              ) : (
                <AlertCircle
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    saveStatus.type === 'info' ? 'text-sky-600' : 'text-rose-600'
                  }`}
                />
              )}
              <span>{saveStatus.text}</span>
            </div>
          )}

          {/* Test Result */}
          {testResult && (
            <div
              className={`flex items-start gap-2.5 px-3.5 py-3 rounded-xl text-xs border ${
                testResult.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              )}
              <div className="space-y-1 min-w-0">
                <div className="font-semibold">
                  {testResult.ok
                    ? `Kết nối ${testResult.mode === 'tts' ? 'Giọng đọc TTS' : 'Mô hình AI'} thành công (${testResult.latencyMs}ms)`
                    : `Kiểm tra ${testResult.mode === 'tts' ? 'Giọng đọc TTS' : 'Mô hình AI'} thất bại`}
                </div>
                {testResult.ok ? (
                  <div className="text-[11px] text-emerald-800 space-y-0.5">
                    <div>
                      Model: <code className="bg-emerald-100/80 px-1 rounded">{testResult.model}</code>
                      {testResult.protocolUsed && (
                        <span className="ml-2 text-emerald-700">
                          ({testResult.protocolUsed === 'openai' ? 'OpenAI-compatible' : 'Gemini'})
                        </span>
                      )}
                    </div>
                    <div className="truncate">Endpoint: {testResult.baseUrl}</div>
                    <div>Phản hồi: “{testResult.replyPreview}”</div>
                  </div>
                ) : (
                  <div className="text-[11px] text-rose-800 break-words">{testResult.error}</div>
                )}
              </div>
            </div>
          )}

          {config?.configPath && (
            <p className="text-[11px] text-slate-400 truncate">
              Lưu cục bộ tại: <span className="font-mono">{config.configPath}</span>
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-4 border-t border-slate-200 bg-slate-50/70">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={testingMode !== null || isSaving}
              onClick={() => handleTestConnection('text')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-50 transition-colors"
            >
              {testingMode === 'text' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              )}
              Test kết nối AI
            </button>
            <button
              type="button"
              disabled={testingMode !== null || isSaving}
              onClick={() => handleTestConnection('tts')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-50 transition-colors"
            >
              {testingMode === 'tts' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-[#C81E1E]" />
              )}
              Test TTS
            </button>
            {config?.source === 'ui' && (
              <button
                type="button"
                disabled={isSaving || testingMode !== null}
                onClick={handleReset}
                className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                title="Xóa cấu hình lưu trên giao diện và quay về .env"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Đặt lại
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-semibold rounded-lg text-slate-600 hover:bg-slate-200/70 transition-colors"
            >
              Đóng
            </button>
            <button
              type="button"
              disabled={isSaving || testingMode !== null}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg text-white bg-[#C81E1E] hover:bg-[#A61717] disabled:bg-slate-300 transition-colors"
            >
              {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              Lưu cấu hình
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
