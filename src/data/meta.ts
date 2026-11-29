import type { SaveData } from './types';

/** 직업 (스테이지 모드 전용) */
export interface HeroClassDef {
  id: string;
  name: string;
  sprite: string;
  cost: number;
  hpDelta: number;
  potion: number;
  goldPct: number;
  shield: number;
  weapon: { atk: number; dur: number; name: string; sprite: string } | null;
  desc: string;
}

export const HERO_CLASSES: HeroClassDef[] = [
  { id: 'knight', name: '기사', sprite: 'hero', cost: 0, hpDelta: 0, potion: 0, goldPct: 0, shield: 0, weapon: null, desc: '균형 잡힌 기본 영웅' },
  { id: 'rogue', name: '도적', sprite: 'hero_rogue', cost: 300, hpDelta: -2, potion: 0, goldPct: 50, shield: 0, weapon: { atk: 2, dur: 2, name: '도적 단검', sprite: 'dagger' }, desc: 'HP -2 · 골드 +50% · 단검 시작' },
  { id: 'cleric', name: '성직자', sprite: 'hero_cleric', cost: 500, hpDelta: -1, potion: 2, goldPct: 0, shield: 2, weapon: null, desc: 'HP -1 · 포션 +2 · 방어막 2 시작' },
];

export function classById(id: string): HeroClassDef {
  return HERO_CLASSES.find((c) => c.id === id) ?? HERO_CLASSES[0];
}

/** 대장간 영구 강화 (스테이지 모드 전용) */
export interface ForgeDef {
  id: string;
  name: string;
  icon: string;
  costs: number[];
  desc: (lv: number) => string;
}

export const FORGE: ForgeDef[] = [
  { id: 'vitality', name: '생명의 심장', icon: 'heart', costs: [150, 350, 700], desc: (lv) => `최대 HP +${lv}` },
  { id: 'whetstone', name: '숫돌', icon: 'sword', costs: [250, 600], desc: (lv) => (lv === 0 ? '시작 무기 없음' : lv === 1 ? '단검(2/2)으로 시작' : '철 검(3/2)으로 시작') },
  { id: 'plating', name: '철판 덧대기', icon: 'shield', costs: [200, 500], desc: (lv) => `시작 방어막 +${lv}` },
  { id: 'fortune', name: '행운의 동전', icon: 'coin', costs: [150, 300, 600], desc: (lv) => `골드 획득 +${lv * 10}%` },
];

/** 업적 */
export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
  reward: number;
  icon: string;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_clear', name: '첫 정복', desc: '던전을 처음 클리어', reward: 100, icon: 'trophy' },
  { id: 'stage5', name: '중층 돌파', desc: '스테이지 5 도달', reward: 200, icon: 'arrow_down' },
  { id: 'stage10', name: '심층 탐험가', desc: '스테이지 10 도달', reward: 500, icon: 'arrow_down' },
  { id: 'boss10', name: '보스 사냥꾼', desc: '보스 누적 10마리 처치', reward: 300, icon: 'orc' },
  { id: 'slayer100', name: '학살자', desc: '몬스터 누적 100마리 처치', reward: 300, icon: 'skull' },
  { id: 'mimic', name: '속지 않아!', desc: '미믹 처치', reward: 100, icon: 'mimic' },
  { id: 'flawless', name: '무결점', desc: 'HP 가득 찬 채로 클리어', reward: 300, icon: 'heart' },
  { id: 'rich', name: '벼락부자', desc: '한 판에 골드 300 이상', reward: 200, icon: 'coin' },
  { id: 'no_undo', name: '정면 돌파', desc: 'UNDO 없이 데일리 클리어', reward: 200, icon: 'undo' },
  { id: 'streak3', name: '꾸준함', desc: '데일리 3일 연속', reward: 150, icon: 'calendar' },
  { id: 'streak7', name: '던전 중독', desc: '데일리 7일 연속', reward: 500, icon: 'calendar' },
  { id: 'collector', name: '수집가', desc: '카드 도감 완성', reward: 500, icon: 'cards' },
];

export function forgeLevel(save: SaveData, id: string): number {
  return save.forge[id] ?? 0;
}
