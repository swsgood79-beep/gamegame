import type { ModifierId, Objective, TerrainType } from './types';

/** v2.0 캠페인: 4챕터 × 5스테이지 */

export interface StageConfig {
  id: string; // '1-1' ~ '4-5'
  chapter: 1 | 2 | 3 | 4;
  name: string;
  terrain: TerrainType[]; // length 9 (row-major 3x3)
  objective: Objective;
  dungeonDeck: Record<string, number>; // 카드 id → 장수 (스테이지 고정 적·함정·보물)
  modifier?: ModifierId;
  monsterBonus?: number; // 모든 몬스터 공격 +N
  potionBonus?: number; // 포션 회복량 +N
  overrides?: Record<string, number>; // 카드 id → 공격력/수치 덮어쓰기 (예: 보스 공격력)
  rule?: string; // 브리핑에 보여줄 특수 규칙 한 줄
  unlockReward?: string[]; // 첫 클리어 시 해금되는 가방 카드
  tip: string; // 추천 가방 덱
}

export interface ChapterDef {
  id: 1 | 2 | 3 | 4;
  name: string;
  nameEn: string;
  tint: string; // 테이블 색조
  color: string;
}

export const CHAPTERS: ChapterDef[] = [
  { id: 1, name: '고블린 동굴', nameEn: 'Goblin Cave', tint: '#5c381f', color: '#22c55e' },
  { id: 2, name: '언데드 묘지', nameEn: 'Undead Graveyard', tint: '#3b3460', color: '#a855f7' },
  { id: 3, name: '고대 석조 유적', nameEn: 'Ancient Ruins', tint: '#57534e', color: '#94a3b8' },
  { id: 4, name: '용암 성채', nameEn: 'Lava Citadel', tint: '#7c2d12', color: '#f97316' },
];

const n: TerrainType = 'normal';
const P: TerrainType = 'pillar';
const H: TerrainType = 'pit';
const F: TerrainType = 'fixed_spike';
const T: TerrainType = 'tombstone';
const C: TerrainType = 'crumble';
const L: TerrainType = 'lava';

export const STAGES: StageConfig[] = [
  // ── Ch.1 고블린 동굴
  {
    id: '1-1', chapter: 1, name: '동굴 입구', terrain: [n, n, n, n, n, n, n, n, n], objective: { kind: 'clear_all' },
    dungeonDeck: { slime: 4, bat: 3, goblin: 2, skeleton: 1, spikes: 2, chest: 2, gem: 1, gold_chest: 1 },
    rule: '기본 규칙 · 덱 편성 입문', tip: '표준 무기 + 포션 밸런스 덱',
  },
  {
    id: '1-2', chapter: 1, name: '좁은 갱도', terrain: [P, n, P, n, n, n, n, n, n], objective: { kind: 'loot_chests', target: 2, chestId: 'locked_chest' },
    dungeonDeck: { mimic: 2, slime: 2, thief_goblin: 1, bat: 2, goblin: 2, locked_chest: 3, key: 1, chest: 1, spikes: 2, gem: 1 },
    rule: '모서리 돌기둥 · 미믹 2장 혼재', tip: '황동 열쇠 2~3장 + 회복 위주', unlockReward: ['torch'],
  },
  {
    id: '1-3', chapter: 1, name: '고리 동굴', terrain: [n, n, n, n, H, n, n, n, n], objective: { kind: 'survive_turns', targetTurns: 18 },
    dungeonDeck: { goblin: 3, bat: 3, slime: 2, gel_cube: 2, spikes: 2, chest: 2, skeleton: 1 },
    rule: '가운데 구덩이 · 테두리 8칸 순환 · 적이 계속 보충됨', tip: '포션·가죽 갑옷 올인 생존 덱', unlockReward: ['regen_potion'],
  },
  {
    id: '1-4', chapter: 1, name: '가시 회랑', terrain: [F, F, F, n, n, n, n, n, n], objective: { kind: 'hunt_elite', target: 2, maxTurns: 22 },
    dungeonDeck: { elite_goblin: 2, goblin: 2, thief_goblin: 1, slime: 4, bat: 3, gel_cube: 1, chest: 2, gem: 1, skeleton: 1, spikes: 1 },
    modifier: 'FRAGILE_BLADE', rule: '윗줄 고정 가시 · 유리 검 (무기 ATK+2, 내구 1)', tip: '고화력 무기 중심 속공 덱',
  },
  {
    id: '1-5', chapter: 1, name: '오크 군주의 옥좌', terrain: [n, n, n, n, n, n, n, n, n], objective: { kind: 'defeat_boss', bossId: 'orc_boss' },
    dungeonDeck: { orc_boss: 1, goblin: 3, slime: 2, gel_cube: 1, thief_goblin: 1, bat: 3, skeleton: 2, spikes: 4, chest: 2, gold_chest: 1 },
    overrides: { orc_boss: 7 }, rule: '챕터 보스: 오크 군주 (공격 7) · 가시 4장', tip: '강철 검 + 엘릭서 + 방어막', unlockReward: ['bomb', 'vamp_dagger'],
  },
  // ── Ch.2 언데드 묘지
  {
    id: '2-1', chapter: 2, name: '묘지 입구', terrain: [T, n, n, n, n, n, n, n, n], objective: { kind: 'clear_all' },
    dungeonDeck: { spider: 2, skeleton: 2, ghoul: 1, slime: 3, bat: 2, goblin: 2, spikes: 2, chest: 2, gem: 1 },
    rule: '묘비: 3턴마다 해골 소환 · 독거미 등장', tip: '폭탄 통 + 흡혈 단검 덱', unlockReward: ['shield_bash'],
  },
  {
    id: '2-2', chapter: 2, name: '독 늪 회랑', terrain: [n, n, n, P, n, P, n, n, n], objective: { kind: 'loot_chests', target: 3, chestId: 'gold_chest' },
    dungeonDeck: { gold_chest: 4, spider: 1, ghoul: 1, skeleton: 2, bat: 3, slime: 3, chest: 1, spikes: 2 },
    modifier: 'POISON_FLOOR', rule: 'H자 통로 · 3턴마다 독 피해 1', tip: '포션·갑옷으로 독 버티기', unlockReward: ['holy_water'],
  },
  {
    id: '2-3', chapter: 2, name: '망자의 행렬', terrain: [T, n, n, n, n, n, n, n, T], objective: { kind: 'survive_turns', targetTurns: 20 },
    dungeonDeck: { skeleton: 2, ghoul: 1, wraith: 1, bat: 3, spider: 2, slime: 3, goblin: 2, chest: 2, spikes: 1 },
    potionBonus: 1, rule: '대각선 묘비 2개 · 포션 회복 +1', tip: '성수 + 폭탄 통 광역 처리',
  },
  {
    id: '2-4', chapter: 2, name: '기사단 무덤', terrain: [n, n, T, n, H, n, n, n, n], objective: { kind: 'hunt_elite', target: 2, maxTurns: 24 },
    dungeonDeck: { skeleton_knight: 2, skeleton: 1, wraith: 1, spider: 2, bat: 3, slime: 3, goblin: 2, chest: 2, spikes: 2 },
    modifier: 'NO_HEALING', rule: '구덩이 + 묘비 · 회복 금지 (포션 → 방어막 +2, 해독 유지)', tip: '은검 + 갑옷·성수 조합',
  },
  {
    id: '2-5', chapter: 2, name: '리치의 지하 성소', terrain: [n, T, n, n, n, n, n, n, n], objective: { kind: 'defeat_boss', bossId: 'lich' },
    dungeonDeck: { lich: 1, skeleton: 2, ghoul: 1, wraith: 1, spider: 2, bat: 3, slime: 3, goblin: 2, spikes: 2, chest: 2, gold_chest: 1 },
    rule: '챕터 보스: 리치 (공격 7, 4턴 중독) + 해골 호위', tip: '해독 엘릭서 + 은검 + 성수', unlockReward: ['antidote', 'silver_sword'],
  },
  // ── Ch.3 고대 석조 유적
  {
    id: '3-1', chapter: 3, name: '무너지는 회랑', terrain: [C, C, C, C, C, C, C, C, C], objective: { kind: 'clear_all' },
    dungeonDeck: { goblin: 3, skeleton: 2, gargoyle: 1, bat: 3, slime: 4, spider: 1, mimic: 1, gel_cube: 1, spikes: 2, chest: 3, gem: 1, red_potion: 1 },
    rule: '붕괴 바닥: 떠난 칸은 1턴간 되돌아갈 수 없음', tip: '내구도 긴 무기 + 포션', unlockReward: ['merchant_call'],
  },
  {
    id: '3-2', chapter: 3, name: '봉인된 보고', terrain: [C, C, C, C, C, C, C, C, P], objective: { kind: 'loot_chests', target: 3, chestId: 'locked_chest' },
    dungeonDeck: { locked_chest: 4, key: 2, spikes: 2, goblin: 2, skeleton: 1, gargoyle: 1, bat: 2, slime: 4, mimic: 1, red_potion: 1, chest: 1, thief_goblin: 1 },
    modifier: 'SPIKE_MAZE', rule: '붕괴 바닥 + 모서리 기둥 · 가시 2배, 꺼진 가시 통과 +15G', tip: '열쇠 3장 + 철벽 방패', unlockReward: ['iron_shield'],
  },
  {
    id: '3-3', chapter: 3, name: '십자 함정실', terrain: [n, F, n, F, F, F, n, F, n], objective: { kind: 'survive_turns', targetTurns: 22 },
    dungeonDeck: { slime: 4, bat: 3, goblin: 3, skeleton: 1, spider: 1, gargoyle: 1, chest: 2, spikes: 1 },
    modifier: 'DOUBLE_DAMAGE', rule: '십자 고정 가시 · 치명적 던전 (몬스터 +2, 포션 +2)', tip: '철벽 방패 + 엘릭서 방어 덱',
  },
  {
    id: '3-4', chapter: 3, name: '미믹의 보물창고', terrain: [C, C, C, C, H, C, C, C, C], objective: { kind: 'hunt_elite', target: 2, maxTurns: 26 },
    dungeonDeck: { elite_mimic: 2, mimic: 2, chest: 3, gem: 1, goblin: 3, skeleton: 2, gargoyle: 1, bat: 3, slime: 3, spikes: 1, red_potion: 1 },
    rule: '붕괴 바닥 + 가운데 구덩이 · 보물 절반이 미믹', tip: '은검 + 폭탄 통 + 흡혈 단검',
  },
  {
    id: '3-5', chapter: 3, name: '골렘의 심장부', terrain: [C, C, C, C, C, C, C, C, C], objective: { kind: 'defeat_boss', bossId: 'golem' },
    dungeonDeck: { golem: 1, goblin: 3, skeleton: 3, gargoyle: 1, bat: 3, slime: 4, spider: 1, mimic: 1, spikes: 2, chest: 2, gold_chest: 1, red_potion: 1 },
    rule: '챕터 보스: 돌 골렘 (공격 8, 전투 후 무기 파괴)', tip: '폭탄 통 + 단발 고화력 무기', unlockReward: ['merchant', 'cursed_sword'],
  },
  // ── Ch.4 용암 성채
  {
    id: '4-1', chapter: 4, name: '불타는 성문', terrain: [L, n, L, n, n, n, L, n, L], objective: { kind: 'clear_all' },
    dungeonDeck: { goblin: 3, skeleton: 2, imp: 1, bat: 3, slime: 4, spider: 2, mimic: 1, spikes: 2, chest: 3, gold_chest: 1, red_potion: 2, iron_sword: 1 },
    rule: '모서리 용암: 밟으면 HP -1, 그 전투 무기 ATK +2', tip: '철벽 방패 + 흡혈 단검',
  },
  {
    id: '4-2', chapter: 4, name: '황금 제련소', terrain: [n, n, n, L, L, L, n, n, n], objective: { kind: 'loot_chests', target: 3, chestId: 'gold_chest' },
    dungeonDeck: { gold_chest: 4, goblin: 3, skeleton: 2, imp: 2, bat: 3, slime: 4, spider: 1, spikes: 2, chest: 1, red_potion: 1, gem: 1 },
    modifier: 'GREED_CURSE', rule: '가운데 줄 용암 · 탐욕의 저주 (보물 2배, 골드마다 몬스터 +1, 최대 +5)', tip: '상인 카드 + 방어막 덱',
  },
  {
    id: '4-3', chapter: 4, name: '불길의 포위', terrain: [L, n, P, n, n, n, P, n, L], objective: { kind: 'survive_turns', targetTurns: 24 },
    dungeonDeck: { orc_boss: 1, lich: 1, goblin: 3, skeleton: 3, imp: 2, bat: 3, slime: 3, spider: 2, chest: 2 },
    rule: '용암 2 + 돌기둥 2 · 오크·리치가 중간에 난입', tip: '해독 엘릭서 + 철벽 방패',
  },
  {
    id: '4-4', chapter: 4, name: '수호자의 체스판', terrain: [n, L, n, L, n, L, n, L, n], objective: { kind: 'hunt_elite', target: 2, maxTurns: 25 },
    dungeonDeck: { guardian: 2, goblin: 3, skeleton: 3, imp: 2, bat: 2, slime: 4, spider: 2, mimic: 1, gargoyle: 1, chest: 3, spikes: 1, red_potion: 1 },
    monsterBonus: 1, rule: '체스판 용암 · 모든 몬스터 공격 +1', tip: '저주받은 검 + 상인 카드',
  },
  {
    id: '4-5', chapter: 4, name: '이그니스의 둥지', terrain: [n, L, n, n, n, n, n, L, n], objective: { kind: 'defeat_boss', bossId: 'dragon' },
    dungeonDeck: { dragon: 1, skeleton: 3, goblin: 3, imp: 2, gargoyle: 1, bat: 3, slime: 3, spider: 2, mimic: 1, spikes: 2, chest: 2, gold_chest: 1, red_potion: 1 },
    rule: '최종 보스: 화염룡 이그니스 (공격 9, 3턴마다 무작위 칸 용암화)', tip: '저주받은 검 + 철벽 방패 + 상인',
  },
];

export function stageById(id: string): StageConfig | undefined {
  return STAGES.find((s) => s.id === id);
}

export function nextStageId(id: string): string | undefined {
  const i = STAGES.findIndex((s) => s.id === id);
  return i >= 0 && i + 1 < STAGES.length ? STAGES[i + 1].id : undefined;
}

// ───────────────────────── 가방 덱 ─────────────────────────

export type BagSlot = 'weapons' | 'survival' | 'utility';

export const BAG_SIZE: Record<BagSlot, number> = { weapons: 5, survival: 5, utility: 4 };
export const BAG_MAX_COPIES = 3;
export const BAG_SLOT_NAME: Record<BagSlot, string> = { weapons: '무기', survival: '회복·방어', utility: '도구·특수' };

/** 카드가 들어갈 수 있는 슬롯. 도구 슬롯은 도구가 모자라면 회복·방어 카드로도 채울 수 있다 */
export const BAG_CARDS: Record<string, BagSlot> = {
  dagger: 'weapons', iron_sword: 'weapons', steel_sword: 'weapons', vamp_dagger: 'weapons', silver_sword: 'weapons', cursed_sword: 'weapons',
  red_potion: 'survival', blue_elixir: 'survival', armor: 'survival', antidote: 'survival', iron_shield: 'survival',
  key: 'utility', bomb: 'utility', holy_water: 'utility', merchant: 'utility',
  regen_potion: 'survival', torch: 'utility', shield_bash: 'utility', merchant_call: 'utility',
};

export const BASE_BAG_CARDS = ['dagger', 'iron_sword', 'steel_sword', 'red_potion', 'blue_elixir', 'armor', 'key'];

export function slotAccepts(slot: BagSlot, cardId: string): boolean {
  const home = BAG_CARDS[cardId];
  return home === slot || (slot === 'utility' && home === 'survival');
}

export interface BagDeckPreset {
  name: string;
  weapons: string[];
  survival: string[];
  utility: string[];
}

export function defaultPresets(): BagDeckPreset[] {
  return [
    { name: '균형형', weapons: ['dagger', 'dagger', 'iron_sword', 'iron_sword', 'steel_sword'], survival: ['red_potion', 'red_potion', 'red_potion', 'blue_elixir', 'armor'], utility: ['key', 'key', 'blue_elixir', 'armor'] },
    { name: '공격형', weapons: ['iron_sword', 'iron_sword', 'steel_sword', 'steel_sword', 'steel_sword'], survival: ['red_potion', 'red_potion', 'blue_elixir', 'blue_elixir', 'armor'], utility: ['key', 'key', 'key', 'red_potion'] },
    { name: '생존형', weapons: ['dagger', 'dagger', 'dagger', 'iron_sword', 'iron_sword'], survival: ['red_potion', 'red_potion', 'blue_elixir', 'blue_elixir', 'armor'], utility: ['armor', 'armor', 'blue_elixir', 'key'] },
  ];
}

export function bagCards(p: BagDeckPreset): string[] {
  return [...p.weapons, ...p.survival, ...p.utility];
}

export function countIn(p: BagDeckPreset, id: string): number {
  return bagCards(p).filter((c) => c === id).length;
}

/** 출격 가능 여부 (각 슬롯이 꽉 찼는지) */
export function presetProblem(p: BagDeckPreset): string | null {
  for (const slot of ['weapons', 'survival', 'utility'] as BagSlot[]) {
    if (p[slot].length !== BAG_SIZE[slot]) return `${BAG_SLOT_NAME[slot]} 슬롯 ${p[slot].length}/${BAG_SIZE[slot]}`;
  }
  return null;
}

/** 챕터 별 보상 (누적 별 → 골드) */
export const CHAPTER_STAR_REWARDS: { stars: number; gold: number }[] = [
  { stars: 5, gold: 150 },
  { stars: 10, gold: 300 },
  { stars: 15, gold: 500 },
];

/** ★ 클리어 · ★★ 남은 HP 5 이상 · ★★★ UNDO 0회 */
export function starsFor(hp: number, undoCount: number): number {
  return 1 + (hp >= 5 ? 1 : 0) + (undoCount === 0 ? 1 : 0);
}
