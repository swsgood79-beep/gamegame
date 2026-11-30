import type { Card, CardPattern, CardType } from './types';

export interface CardDef {
  id: string;
  type: CardType;
  name: string;
  value: number;
  durability?: number;
  spriteKey: string;
  pattern?: CardPattern;
  reward?: number;
  locked?: boolean;
  elite?: boolean;
  undead?: boolean;
  desc: string;
}

/** 카드 마스터 테이블 */
export const CARD_DEFS: Record<string, CardDef> = {
  hero: { id: 'hero', type: 'HERO', name: '용사', value: 10, spriteKey: 'hero', desc: '당신의 용사. 상하좌우로만 움직인다.' },

  slime: { id: 'slime', type: 'MONSTER', name: '슬라임', value: 2, spriteKey: 'slime', desc: '말랑말랑. 가장 약한 몬스터.' },
  bat: { id: 'bat', type: 'MONSTER', name: '동굴 박쥐', value: 3, spriteKey: 'bat', desc: '어둠 속에서 날아드는 박쥐.' },
  spider: { id: 'spider', type: 'MONSTER', name: '독거미', value: 3, spriteKey: 'spider', pattern: 'POISON', desc: '피해를 입히면 3턴간 중독(턴마다 -1). 포션으로 해독.' },
  goblin: { id: 'goblin', type: 'MONSTER', name: '고블린', value: 4, spriteKey: 'goblin', desc: '교활한 녹색 약탈자.' },
  skeleton: { id: 'skeleton', type: 'MONSTER', name: '해골 병사', value: 5, spriteKey: 'skeleton', undead: true, desc: '던전을 지키는 망자의 병사. 언데드.' },
  tomb_skeleton: { id: 'tomb_skeleton', type: 'MONSTER', name: '소환된 해골', value: 3, spriteKey: 'skeleton', undead: true, desc: '저주받은 묘비가 3턴마다 불러내는 해골. 언데드.' },

  // ── v2.0 정예 몬스터 (현상금 사냥 대상)
  elite_goblin: { id: 'elite_goblin', type: 'MONSTER', name: '정예 고블린', value: 6, spriteKey: 'elite_goblin', elite: true, desc: '현상금이 걸린 고블린 두목.' },
  skeleton_knight: { id: 'skeleton_knight', type: 'MONSTER', name: '해골 기사', value: 7, spriteKey: 'skeleton_knight', elite: true, undead: true, desc: '정예 언데드 기사. 은검·성수에 약하다.' },
  elite_mimic: { id: 'elite_mimic', type: 'MIMIC', name: '정예 미믹', value: 6, reward: 40, spriteKey: 'elite_mimic', elite: true, desc: '더 사나운 미믹. 처치하면 40G.' },
  guardian: { id: 'guardian', type: 'MONSTER', name: '용암 수호자', value: 8, spriteKey: 'guardian', elite: true, desc: '용암 성채를 지키는 정예 골렘.' },

  mimic: { id: 'mimic', type: 'MIMIC', name: '미믹', value: 4, reward: 30, spriteKey: 'mimic', desc: '보물상자로 위장한 함정 몬스터. 처치하면 30G.' },

  orc_boss: { id: 'orc_boss', type: 'BOSS', name: '오크 군주', value: 8, spriteKey: 'orc', pattern: 'NONE', desc: '던전의 주인. 처치 시 보너스 50G.' },
  lich: { id: 'lich', type: 'BOSS', name: '리치', value: 7, spriteKey: 'lich', pattern: 'POISON', undead: true, desc: '보스. 피해를 입히면 4턴간 중독시킨다. 언데드.' },
  dragon: { id: 'dragon', type: 'BOSS', name: '화염룡 이그니스', value: 9, spriteKey: 'dragon', desc: '최종 보스. 보드에 있는 동안 3턴마다 무작위 칸을 용암으로 바꾼다.' },
  golem: { id: 'golem', type: 'BOSS', name: '돌 골렘', value: 8, spriteKey: 'golem', pattern: 'BREAK', desc: '보스. 전투 후 장착한 무기를 부숴버린다.' },

  dagger: { id: 'dagger', type: 'WEAPON', name: '단검', value: 2, durability: 3, spriteKey: 'dagger', desc: '가볍고 오래 쓰는 단검.' },
  iron_sword: { id: 'iron_sword', type: 'WEAPON', name: '철 검', value: 3, durability: 3, spriteKey: 'sword', desc: '균형 잡힌 기본 검.' },
  steel_sword: { id: 'steel_sword', type: 'WEAPON', name: '강철 검', value: 5, durability: 2, spriteKey: 'steel_sword', desc: '강하지만 빨리 무뎌진다.' },
  vamp_dagger: { id: 'vamp_dagger', type: 'WEAPON', name: '흡혈 단검', value: 3, durability: 2, spriteKey: 'vamp_dagger', desc: '이 무기로 싸울 때마다 HP +1 회복.' },
  silver_sword: { id: 'silver_sword', type: 'WEAPON', name: '은검', value: 4, durability: 3, spriteKey: 'silver_sword', desc: '언데드·미믹 상대로 ATK +2.' },
  cursed_sword: { id: 'cursed_sword', type: 'WEAPON', name: '저주받은 검', value: 7, durability: 2, spriteKey: 'cursed_sword', desc: '초고화력. 단 들고 있는 동안 턴마다 HP -1.' },

  red_potion: { id: 'red_potion', type: 'POTION', name: '빨간 포션', value: 3, spriteKey: 'potion_red', desc: '체력 회복 + 중독 해독.' },
  blue_elixir: { id: 'blue_elixir', type: 'POTION', name: '파란 엘릭서', value: 5, spriteKey: 'potion_blue', desc: '강력한 회복 + 중독 해독.' },

  antidote: { id: 'antidote', type: 'POTION', name: '해독 엘릭서', value: 2, spriteKey: 'antidote', desc: 'HP +2, 중독 해독, 5턴간 중독 면역.' },
  iron_shield: { id: 'iron_shield', type: 'ARMOR', name: '철벽 방패', value: 5, spriteKey: 'iron_shield', desc: '방어막 +5, 다음 가시 피해 1회 무효.' },
  bomb: { id: 'bomb', type: 'BOMB', name: '폭탄 통', value: 3, spriteKey: 'bomb', desc: '밟으면 상하좌우 카드에 피해 3. 몬스터는 공격력이 3 깎이고, 보물은 부서진다.' },
  holy_water: { id: 'holy_water', type: 'HOLY', name: '성수', value: 5, spriteKey: 'holy_water', desc: '보드에서 가장 강한 언데드 1장에 피해 5 + 중독 해독.' },
  merchant: { id: 'merchant', type: 'MERCHANT', name: '떠돌이 상인', value: 30, spriteKey: 'merchant', desc: '30G를 내고 HP +4, 장착 무기 내구도 +2. 골드가 모자라면 그냥 지나간다.' },
  armor: { id: 'armor', type: 'ARMOR', name: '가죽 갑옷', value: 3, spriteKey: 'armor', desc: '방어막 +3. 다음 피해를 먼저 흡수한다.' },
  key: { id: 'key', type: 'KEY', name: '황동 열쇠', value: 1, spriteKey: 'key', desc: '잠긴 상자를 연다. 최대 3개 소지.' },

  spikes: { id: 'spikes', type: 'SPIKES', name: '가시 함정', value: 2, spriteKey: 'spikes', desc: '매 턴 ON/OFF. OFF일 때 안전하게 통과.' },
  big_spikes: { id: 'big_spikes', type: 'SPIKES', name: '큰 가시 함정', value: 3, spriteKey: 'spikes', desc: '더 아픈 가시. 타이밍을 노려라.' },

  chest: { id: 'chest', type: 'TREASURE', name: '나무 상자', value: 10, spriteKey: 'chest', desc: '소박한 골드.' },
  gem: { id: 'gem', type: 'TREASURE', name: '보석 주머니', value: 15, spriteKey: 'gem', desc: '반짝이는 보석.' },
  gold_chest: { id: 'gold_chest', type: 'TREASURE', name: '황금 상자', value: 25, spriteKey: 'gold_chest', desc: '두둑한 골드.' },
  locked_chest: { id: 'locked_chest', type: 'TREASURE', name: '잠긴 상자', value: 45, spriteKey: 'locked_chest', locked: true, desc: '열쇠가 있으면 45G. 없으면 빈손.' },
};

export const BESTIARY_ORDER = [
  'slime', 'bat', 'spider', 'goblin', 'skeleton', 'mimic', 'orc_boss', 'lich', 'golem',
  'dagger', 'iron_sword', 'steel_sword', 'red_potion', 'blue_elixir', 'armor', 'key',
  'spikes', 'big_spikes', 'chest', 'gem', 'gold_chest', 'locked_chest',
  // v2.0
  'elite_goblin', 'skeleton_knight', 'elite_mimic', 'guardian', 'dragon',
  'vamp_dagger', 'silver_sword', 'cursed_sword', 'antidote', 'iron_shield', 'bomb', 'holy_water', 'merchant',
];

export const BOSS_IDS = ['orc_boss', 'lich', 'golem'];
export const BOMB_DAMAGE = 3;
export const POISON_IMMUNE_TURNS = 5;
export const MERCHANT_COST = 30;
export const BOSS_GOLD_BONUS = 50;
export const HERO_MAX_HP = 10;
export const SHIELD_CAP = 6;
export const KEY_CAP = 3;
/** 탐욕의 저주 누적 공격력 상한 */
export const GREED_CAP = 5;

export function makeCard(defId: string, uid: string): Card {
  const d = CARD_DEFS[defId];
  const c: Card = { uid, type: d.type, id: d.id, name: d.name, value: d.value, spriteKey: d.spriteKey };
  if (d.durability !== undefined) c.durability = d.durability;
  if (d.pattern && d.pattern !== 'NONE') c.pattern = d.pattern;
  if (d.reward !== undefined) c.reward = d.reward;
  if (d.locked) c.locked = true;
  if (d.elite) c.elite = true;
  if (d.undead) c.undead = true;
  if (d.type === 'SPIKES') c.active = true;
  return c;
}

export const EMPTY_CARD: Card = { uid: 'empty', type: 'EMPTY', id: 'empty', name: '', value: 0, spriteKey: '' };

export function isHostile(t: CardType): boolean {
  return t === 'MONSTER' || t === 'BOSS' || t === 'MIMIC';
}

export const TYPE_LABEL: Record<CardType, string> = {
  HERO: 'HERO',
  MONSTER: 'MONSTER',
  BOSS: 'BOSS',
  MIMIC: 'TRAP',
  WEAPON: 'WEAPON',
  POTION: 'POTION',
  ARMOR: 'ARMOR',
  KEY: 'KEY',
  BOMB: 'BOMB',
  HOLY: 'HOLY',
  MERCHANT: 'MERCHANT',
  SPIKES: 'SPIKES',
  TREASURE: 'TREASURE',
  EMPTY: '',
};

/** 카드 타입별 테두리 컬러 (기획서 5.1) */
export const TYPE_COLOR: Record<CardType, { border: string; light: string; dark: string; inner: string }> = {
  HERO: { border: '#facc15', light: '#fde68a', dark: '#a16207', inner: '#f3dcae' },
  MONSTER: { border: '#22c55e', light: '#86efac', dark: '#15803d', inner: '#6fbf5c' },
  BOSS: { border: '#e11d48', light: '#fda4af', dark: '#881337', inner: '#4a2a3f' },
  MIMIC: { border: '#a855f7', light: '#d8b4fe', dark: '#6b21a8', inner: '#3b2547' },
  WEAPON: { border: '#94a3b8', light: '#e2e8f0', dark: '#475569', inner: '#3b4252' },
  POTION: { border: '#38bdf8', light: '#bae6fd', dark: '#0369a1', inner: '#2a3358' },
  ARMOR: { border: '#14b8a6', light: '#5eead4', dark: '#0f766e', inner: '#23413f' },
  KEY: { border: '#f472b6', light: '#fbcfe8', dark: '#9d174d', inner: '#4a2540' },
  BOMB: { border: '#ea580c', light: '#fdba74', dark: '#7c2d12', inner: '#3a2418' },
  HOLY: { border: '#e2e8f0', light: '#ffffff', dark: '#64748b', inner: '#1e3a5f' },
  MERCHANT: { border: '#ca8a04', light: '#fde047', dark: '#713f12', inner: '#3f3a1e' },
  SPIKES: { border: '#ef4444', light: '#fca5a5', dark: '#991b1b', inner: '#4a2a24' },
  TREASURE: { border: '#f59e0b', light: '#fcd34d', dark: '#b45309', inner: '#b9772f' },
  EMPTY: { border: '#3b2214', light: '#5c381f', dark: '#2e1b0f', inner: '#2e1b0f' },
};
