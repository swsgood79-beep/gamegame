import type { Card, CardType } from './types';

export interface CardDef {
  id: string;
  type: CardType;
  name: string;
  value: number;
  durability?: number;
  spriteKey: string;
}

/** 카드 마스터 테이블 */
export const CARD_DEFS: Record<string, CardDef> = {
  hero: { id: 'hero', type: 'HERO', name: '용사', value: 10, spriteKey: 'hero' },

  slime: { id: 'slime', type: 'MONSTER', name: '슬라임', value: 2, spriteKey: 'slime' },
  bat: { id: 'bat', type: 'MONSTER', name: '동굴 박쥐', value: 3, spriteKey: 'bat' },
  goblin: { id: 'goblin', type: 'MONSTER', name: '고블린', value: 4, spriteKey: 'goblin' },
  skeleton: { id: 'skeleton', type: 'MONSTER', name: '해골 병사', value: 5, spriteKey: 'skeleton' },

  orc_boss: { id: 'orc_boss', type: 'BOSS', name: '오크 군주', value: 8, spriteKey: 'orc' },

  dagger: { id: 'dagger', type: 'WEAPON', name: '단검', value: 2, durability: 3, spriteKey: 'dagger' },
  iron_sword: { id: 'iron_sword', type: 'WEAPON', name: '철 검', value: 3, durability: 3, spriteKey: 'sword' },
  steel_sword: { id: 'steel_sword', type: 'WEAPON', name: '강철 검', value: 5, durability: 2, spriteKey: 'steel_sword' },

  red_potion: { id: 'red_potion', type: 'POTION', name: '빨간 포션', value: 3, spriteKey: 'potion_red' },
  blue_elixir: { id: 'blue_elixir', type: 'POTION', name: '파란 엘릭서', value: 5, spriteKey: 'potion_blue' },

  spikes: { id: 'spikes', type: 'SPIKES', name: '가시 함정', value: 2, spriteKey: 'spikes' },
  big_spikes: { id: 'big_spikes', type: 'SPIKES', name: '큰 가시 함정', value: 3, spriteKey: 'spikes' },

  chest: { id: 'chest', type: 'TREASURE', name: '나무 상자', value: 10, spriteKey: 'chest' },
  gem: { id: 'gem', type: 'TREASURE', name: '보석 주머니', value: 15, spriteKey: 'gem' },
  gold_chest: { id: 'gold_chest', type: 'TREASURE', name: '황금 상자', value: 25, spriteKey: 'gold_chest' },
};

export const BOSS_GOLD_BONUS = 50;
export const HERO_MAX_HP = 10;
export const SHIELD_CAP = 6;

export function makeCard(defId: string, uid: string): Card {
  const d = CARD_DEFS[defId];
  const c: Card = { uid, type: d.type, id: d.id, name: d.name, value: d.value, spriteKey: d.spriteKey };
  if (d.durability !== undefined) c.durability = d.durability;
  if (d.type === 'SPIKES') c.active = true;
  return c;
}

export const EMPTY_CARD: Card = { uid: 'empty', type: 'EMPTY', id: 'empty', name: '', value: 0, spriteKey: '' };

export const TYPE_LABEL: Record<CardType, string> = {
  HERO: 'HERO',
  MONSTER: 'MONSTER',
  BOSS: 'BOSS',
  WEAPON: 'WEAPON',
  POTION: 'POTION',
  SPIKES: 'SPIKES',
  TREASURE: 'TREASURE',
  EMPTY: '',
};

/** 카드 타입별 테두리 컬러 (기획서 5.1) */
export const TYPE_COLOR: Record<CardType, { border: string; light: string; dark: string; inner: string }> = {
  HERO: { border: '#facc15', light: '#fde68a', dark: '#a16207', inner: '#f3dcae' },
  MONSTER: { border: '#22c55e', light: '#86efac', dark: '#15803d', inner: '#6fbf5c' },
  BOSS: { border: '#a855f7', light: '#d8b4fe', dark: '#6b21a8', inner: '#4a2a3f' },
  WEAPON: { border: '#94a3b8', light: '#e2e8f0', dark: '#475569', inner: '#3b4252' },
  POTION: { border: '#38bdf8', light: '#bae6fd', dark: '#0369a1', inner: '#2a3358' },
  SPIKES: { border: '#ef4444', light: '#fca5a5', dark: '#991b1b', inner: '#4a2a24' },
  TREASURE: { border: '#f59e0b', light: '#fcd34d', dark: '#b45309', inner: '#b9772f' },
  EMPTY: { border: '#3b2214', light: '#5c381f', dark: '#2e1b0f', inner: '#2e1b0f' },
};
