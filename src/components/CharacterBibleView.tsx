import { useEffect, useRef } from 'react';
import { renderCharacterPortrait } from '../lib/renderer';
import { VOICE_PRESETS } from '../lib/presets';
import type { CharacterDNA, CharacterProp, HatStyle, OutfitStyle, VoiceName } from '../types/studio';

interface CharacterBibleViewProps {
  characters: CharacterDNA[];
  onUpdateCharacter: (charId: string, patch: Partial<CharacterDNA>) => void;
}

function CharacterPortraitCanvas({ character }: { character: CharacterDNA }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    renderCharacterPortrait(canvas, character, 0.5);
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

export function CharacterBibleView({ characters, onUpdateCharacter }: CharacterBibleViewProps) {
  if (characters.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <h3 className="text-base font-bold text-slate-900 font-display">Chưa có hồ sơ nhân vật</h3>
        <p className="mt-2 text-sm text-slate-500 max-w-md mx-auto">
          Hãy nhập tên truyện cười dân gian ở cột bên trái để AI tự động thiết kế dàn nhân vật đồng nhất.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-slate-900 font-display">
            Hồ Sơ Nhân Vật Đồng Nhất
          </h2>
          <p className="text-xs text-slate-500">
            Trang phục, mũ nón, đạo cụ và giọng miền Bắc được khóa xuyên suốt tất cả phân đoạn.
          </p>
        </div>
        <span className="text-xs text-slate-500 font-mono-tabular">
          {characters.length} nhân vật chính
        </span>
      </div>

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
                  </div>
                </div>
                <span className="text-xs text-slate-600 italic">“{char.northernTrait}”</span>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Trang phục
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
                    <option value="quan_ao_phu_ong">Áo gấm phú ông</option>
                    <option value="thay_boi_kinh_den">Áo thầy bói</option>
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
                    <option value="coin_pouch">Túi tiền</option>
                  </select>
                </div>

                <div>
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
                  <span>Màu áo:</span>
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
    </div>
  );
}
