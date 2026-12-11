import { useEffect, useRef, useState } from 'react';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { CHARACTER_FORM_CATALOG, VOICE_PRESETS } from '../lib/presets';
import { renderCharacterPortrait } from '../lib/renderer';
import { fetchJsonSafe } from '../lib/safeFetch';
import type {
  CharacterDNA,
  CharacterForm,
  CharacterProp,
  CustomAssetItem,
  HatStyle,
  OutfitStyle,
  VoiceName,
} from '../types/studio';

interface CharacterBibleViewProps {
  characters: CharacterDNA[];
  customAssets: CustomAssetItem[];
  onUpdateCharacter: (charId: string, patch: Partial<CharacterDNA>) => void;
  onAddCustomAsset: (asset: CustomAssetItem) => void;
  onRemoveCustomAsset: (assetId: string) => void;
  onApplyCustomAssetToCharacter?: (asset: CustomAssetItem) => void;
}

function CharacterPortraitCanvas({ character }: { character: CharacterDNA }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    renderCharacterPortrait(canvas, character, 0.5);
    if (character.customSvgMarkup) {
      const timer = window.setTimeout(() => {
        if (canvasRef.current) renderCharacterPortrait(canvasRef.current, character, 0.5);
      }, 180);
      return () => window.clearTimeout(timer);
    }
  }, [character]);

  return (
    <canvas
      ref={canvasRef}
      width={180}
      height={240}
      className="w-[120px] h-[160px] rounded-lg border border-slate-200 shrink-0 bg-slate-50"
    />
  );
}

export function CharacterBibleView({
  characters,
  customAssets,
  onUpdateCharacter,
  onAddCustomAsset,
  onRemoveCustomAsset,
}: CharacterBibleViewProps) {
  const [newKind, setNewKind] = useState<'character' | 'prop'>('character');
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [isCreatingAsset, setIsCreatingAsset] = useState(false);
  const [assetError, setAssetError] = useState<string | null>(null);

  const handleCreateCustomAsset = async () => {
    if (!newName.trim()) return;
    setIsCreatingAsset(true);
    setAssetError(null);
    try {
      const data = await fetchJsonSafe<{ svgMarkup: string }>('/api/assets/generate-custom', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          description: newDesc.trim() || newName.trim(),
          kind: newKind,
        }),
      });

      onAddCustomAsset({
        id: `asset_${Date.now()}`,
        kind: newKind,
        name: newName.trim(),
        description: newDesc.trim() || newName.trim(),
        svgMarkup: data.svgMarkup,
        createdAt: new Date().toISOString(),
      });
      setNewName('');
      setNewDesc('');
    } catch (err) {
      setAssetError(err instanceof Error ? err.message : 'Lỗi tạo tài nguyên mới.');
    } finally {
      setIsCreatingAsset(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-900 font-display">
              Hồ Sơ Nhân Vật Đồng Nhất
            </h2>
            <p className="text-xs text-slate-500">
              Phân biệt rõ tạo hình nam/nữ, cậu bé/cô bé nhỏ nhắn, Ông Bụt, Cô Tiên, Sọ Dưa, thú dân gian và nhân vật tự tạo.
            </p>
          </div>
          <span className="text-xs text-slate-500 font-mono-tabular">
            {characters.length} nhân vật chính
          </span>
        </div>

        {characters.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
            <h3 className="text-base font-bold text-slate-900 font-display">Chưa có hồ sơ nhân vật</h3>
            <p className="mt-2 text-sm text-slate-500 max-w-md mx-auto">
              Hãy nhập tên truyện cười dân gian ở cột bên trái để AI tự động thiết kế dàn nhân vật đồng nhất.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {characters.map((char) => (
              <div
                key={char.id}
                className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row gap-4"
              >
                <CharacterPortraitCanvas character={char} />

                <div className="flex-1 min-w-0 space-y-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-slate-900">{char.name}</h3>
                      <div className="text-xs text-slate-500 mt-0.5">
                        <span>{char.role}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>{char.personality}</span>
                        {char.isAutoCreated && (
                          <>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            <span className="text-[#C81E1E] font-medium">Tự động tạo mới cho truyện</span>
                          </>
                        )}
                      </div>
                    </div>
                    <span className="text-xs text-slate-600 italic">“{char.northernTrait}”</span>
                  </div>

                  <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2 border-t border-slate-100">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Hình thái nhân vật
                      </label>
                      <select
                        value={char.characterForm || 'human'}
                        onChange={(e) =>
                          onUpdateCharacter(char.id, { characterForm: e.target.value as CharacterForm })
                        }
                        className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800 focus:border-[#C81E1E] focus:outline-none"
                      >
                        {Object.entries(CHARACTER_FORM_CATALOG).map(([key, info]) => (
                          <option key={key} value={key}>
                            {info.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Trang phục (nếu là người)
                      </label>
                      <select
                        value={char.outfitStyle}
                        onChange={(e) =>
                          onUpdateCharacter(char.id, { outfitStyle: e.target.value as OutfitStyle })
                        }
                        className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800 focus:border-[#C81E1E] focus:outline-none"
                      >
                        <option value="ao_dai_khan_dong">Áo dài truyền thống</option>
                        <option value="ao_nau_nong_dan">Áo nâu nông dân</option>
                        <option value="ao_tu_than_yem">Áo tứ thân yếm đào</option>
                        <option value="co_tam_ao_yem">Cô Tấm / Tiểu thư</option>
                        <option value="quan_ao_phu_ong">Áo gấm phú ông</option>
                        <option value="trang_nguyen_ao_mao">Quan Trạng / Trạng Quỳnh</option>
                        <option value="thay_boi_kinh_den">Áo thầy bói</option>
                        <option value="linh_le_trai">Lính lệ / Gia nhân</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Mũ / Khăn
                      </label>
                      <select
                        value={char.hatStyle}
                        onChange={(e) =>
                          onUpdateCharacter(char.id, { hatStyle: e.target.value as HatStyle })
                        }
                        className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800 focus:border-[#C81E1E] focus:outline-none"
                      >
                        <option value="khan_xep">Khăn xếp</option>
                        <option value="non_la">Nón lá</option>
                        <option value="mu_canh_chuon">Mũ cánh chuồn</option>
                        <option value="khan_mo_qua">Khăn mỏ quạ</option>
                        <option value="none">Đầu trần</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Đạo cụ cầm tay
                      </label>
                      <select
                        value={char.prop}
                        onChange={(e) =>
                          onUpdateCharacter(char.id, { prop: e.target.value as CharacterProp })
                        }
                        className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800 focus:border-[#C81E1E] focus:outline-none"
                      >
                        <option value="none">Không có</option>
                        <option value="bamboo_cane">Gậy trúc</option>
                        <option value="paper_fan">Quạt giấy</option>
                        <option value="scroll">Cuộn thư / Sớ</option>
                        <option value="paint_brush">Bút lông</option>
                        <option value="carrying_pole">Đòn gánh</option>
                        <option value="coin_pouch">Túi tiền</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Giới tính (Tóc &amp; Dáng áo)
                      </label>
                      <select
                        value={char.gender || 'male'}
                        onChange={(e) =>
                          onUpdateCharacter(char.id, { gender: e.target.value as 'male' | 'female' })
                        }
                        className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800 focus:border-[#C81E1E] focus:outline-none"
                      >
                        <option value="male">Nam (Tóc ngắn / Áo nam)</option>
                        <option value="female">Nữ (Tóc dài / Váy yếm)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Độ tuổi &amp; Tầm vóc
                      </label>
                      <select
                        value={char.ageGroup || 'adult'}
                        onChange={(e) => {
                          const age = e.target.value as CharacterDNA['ageGroup'];
                          onUpdateCharacter(char.id, {
                            ageGroup: age,
                            heightScale: age === 'child' ? 0.68 : age === 'young' ? 0.94 : 1.0,
                          });
                        }}
                        className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800 focus:border-[#C81E1E] focus:outline-none"
                      >
                        <option value="child">Trẻ em (Cậu bé / Cô bé — Nhỏ hơn)</option>
                        <option value="young">Thanh niên / Thiếu nữ</option>
                        <option value="adult">Trưởng thành</option>
                        <option value="elder">Người cao tuổi (Tóc bạc)</option>
                      </select>
                    </div>

                    <div className="col-span-2 lg:col-span-3">
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Giọng lồng tiếng
                      </label>
                      <select
                        value={char.voiceName}
                        onChange={(e) =>
                          onUpdateCharacter(char.id, { voiceName: e.target.value as VoiceName })
                        }
                        className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800 focus:border-[#C81E1E] focus:outline-none"
                      >
                        {VOICE_PRESETS.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-600">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <span>Màu chính:</span>
                      <input
                        type="color"
                        value={char.outfitColor}
                        onChange={(e) => onUpdateCharacter(char.id, { outfitColor: e.target.value })}
                        className="w-5 h-5 rounded border border-slate-300 cursor-pointer"
                      />
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <span>Màu nhấn:</span>
                      <input
                        type="color"
                        value={char.accentColor}
                        onChange={(e) => onUpdateCharacter(char.id, { accentColor: e.target.value })}
                        className="w-5 h-5 rounded border border-slate-300 cursor-pointer"
                      />
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={char.hasDarkGlasses}
                        onChange={(e) => onUpdateCharacter(char.id, { hasDarkGlasses: e.target.checked })}
                        className="rounded border-slate-300 text-[#C81E1E] focus:ring-[#C81E1E]"
                      />
                      <span>Đeo kính râm</span>
                    </label>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Persistent Auto-Expanded Asset Library */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900 font-display">
              Kho Tài Nguyên Tự Mở Rộng
            </h3>
            <p className="text-xs text-slate-500">
              Khi gặp nhân vật hoặc đạo cụ mới chưa có sẵn, AI tự động tạo và lưu tại đây để tái sử dụng cho các truyện sau.
            </p>
          </div>
          <span className="text-xs text-slate-500 font-mono-tabular">
            {customAssets.length} tài nguyên đã lưu
          </span>
        </div>

        {/* Manual creator form */}
        <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr_1fr_auto] gap-2 items-end pt-2 border-t border-slate-100">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Loại</label>
            <select
              value={newKind}
              onChange={(e) => setNewKind(e.target.value as 'character' | 'prop')}
              className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800"
            >
              <option value="character">Nhân vật</option>
              <option value="prop">Đạo cụ</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Tên (VD: Ông Bụt)</label>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Tên nhân vật / đạo cụ..."
              className="w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 focus:bg-white focus:border-[#C81E1E] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Mô tả ngoại hình</label>
            <input
              type="text"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Râu tóc bạc phơ, cầm phất trần..."
              className="w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 focus:bg-white focus:border-[#C81E1E] focus:outline-none"
            />
          </div>
          <button
            type="button"
            disabled={isCreatingAsset || !newName.trim()}
            onClick={handleCreateCustomAsset}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:bg-slate-300 transition-colors whitespace-nowrap"
          >
            {isCreatingAsset ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            Tạo vào kho
          </button>
        </div>

        {assetError && (
          <p className="text-xs text-red-700 bg-red-50 px-3 py-2 rounded-md">{assetError}</p>
        )}

        {customAssets.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 pt-2">
            {customAssets.map((asset) => (
              <div
                key={asset.id}
                className="border border-slate-200 rounded-lg p-2.5 bg-slate-50/70 flex flex-col justify-between gap-2"
              >
                <div
                  className="w-full h-24 flex items-center justify-center bg-white rounded border border-slate-100 overflow-hidden p-1"
                  dangerouslySetInnerHTML={{ __html: asset.svgMarkup }}
                />
                <div className="flex items-start justify-between gap-1">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">{asset.name}</p>
                    <p className="text-[10px] text-slate-500">
                      {asset.kind === 'character' ? 'Nhân vật' : 'Đạo cụ'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveCustomAsset(asset.id)}
                    aria-label="Xóa tài nguyên"
                    className="p-1 text-slate-400 hover:text-red-600 transition-colors shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
