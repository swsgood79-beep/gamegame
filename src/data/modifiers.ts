import type { ModifierId } from './types';

export interface ModifierDef {
  id: ModifierId;
  day: number; // 0 = 일요일
  name: string; // 표시명
  nameEn: string;
  desc: string;
  icon: string; // PixelSprites 키
  color: string;
}

/** 요일별 7종 데일리 변형 룰 (기획서 4.2) */
export const MODIFIERS: ModifierDef[] = [
  { id: 'BOSS_RUSH', day: 0, name: '보스 러시', nameEn: 'Boss Rush', desc: '보스 2장 등장 · 무기 내구도 +1', icon: 'mod_boss_rush', color: '#a855f7' },
  { id: 'POISON_FLOOR', day: 1, name: '독 장판', nameEn: 'Poison Floor', desc: '3턴마다 독 피해 1', icon: 'mod_poison_floor', color: '#84cc16' },
  { id: 'DOUBLE_DAMAGE', day: 2, name: '치명적 던전', nameEn: 'Double Damage', desc: '몬스터 공격 +2 · 포션 +2', icon: 'mod_double_damage', color: '#ef4444' },
  { id: 'FRAGILE_BLADE', day: 3, name: '유리 검', nameEn: 'Fragile Blade', desc: '무기 공격 +2 · 내구도 1 고정', icon: 'mod_fragile_blade', color: '#67e8f9' },
  { id: 'SPIKE_MAZE', day: 4, name: '가시 미로', nameEn: 'Spike Maze', desc: '가시 2배 · 꺼진 가시 통과 시 +15G', icon: 'mod_spike_maze', color: '#f97316' },
  { id: 'NO_HEALING', day: 5, name: '회복 금지', nameEn: 'No Healing', desc: '포션이 회복 대신 방어막 +2 (해독은 유지)', icon: 'mod_no_healing', color: '#38bdf8' },
  { id: 'GREED_CURSE', day: 6, name: '탐욕의 저주', nameEn: 'Greed Curse', desc: '보물 골드 2배 · 획득마다 몬스터 공격 +1 (최대 +5)', icon: 'mod_greed_curse', color: '#facc15' },
];

export const NO_MODIFIER: ModifierDef = {
  id: 'NONE', day: -1, name: '표준 던전', nameEn: 'Standard', desc: '변형 룰 없음', icon: 'chest', color: '#d6b48a',
};

export function modifierById(id: ModifierId): ModifierDef {
  return MODIFIERS.find((m) => m.id === id) ?? NO_MODIFIER;
}

export function modifierForDay(day: number): ModifierDef {
  return MODIFIERS[((day % 7) + 7) % 7];
}
