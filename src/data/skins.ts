export interface SkinDef {
  id: string;
  name: string;
  emblem: string; // PixelSprites 키 (카드 뒷면 문양)
  back: string; // 카드 뒷면 바탕
  backDark: string;
  trim: string; // 테두리
  table: [string, string, string]; // 테이블 나무 (밝음, 기본, 어두움)
  bundle: boolean; // 레트로 스킨 번들(IAP) 포함 여부
}

/** 카드 뒷면 & 테이블 테마 스킨 */
export const SKINS: SkinDef[] = [
  { id: 'classic_wood', name: '클래식 우드', emblem: 'skull', back: '#3a2a2a', backDark: '#241818', trim: '#9ca3af', table: ['#6b4226', '#5c381f', '#472a15'], bundle: false },
  { id: 'skull_crypt', name: '해골 지하실', emblem: 'skull', back: '#1f2937', backDark: '#111827', trim: '#22c55e', table: ['#4b4b55', '#3a3a44', '#2a2a32'], bundle: false },
  { id: 'star_mystic', name: '별빛 비전', emblem: 'star', back: '#1d4ed8', backDark: '#1e3a8a', trim: '#facc15', table: ['#3b3460', '#2e284f', '#221d3c'], bundle: true },
  { id: 'royal_gold', name: '왕실 황금', emblem: 'crown', back: '#d97706', backDark: '#92400e', trim: '#fde68a', table: ['#7a4b22', '#69401c', '#552f12'], bundle: true },
  { id: 'crimson_crown', name: '진홍 왕관', emblem: 'crown', back: '#b91c1c', backDark: '#7f1d1d', trim: '#fbbf24', table: ['#5e2626', '#4c1d1d', '#3a1414'], bundle: true },
  { id: 'emerald_skull', name: '에메랄드 해골', emblem: 'skull', back: '#15803d', backDark: '#14532d', trim: '#a3e635', table: ['#2f4a33', '#263d29', '#1b2e1e'], bundle: true },
];

export const DEFAULT_SKIN = 'classic_wood';

export function skinById(id: string): SkinDef {
  return SKINS.find((s) => s.id === id) ?? SKINS[0];
}
