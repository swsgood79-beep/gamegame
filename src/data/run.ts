/** 로그라이크 "던전 원정" 데이터: 층 테마 · 유물 · 이벤트 */

export type RoomKind = 'fight' | 'elite' | 'treasure' | 'shop' | 'rest' | 'event' | 'boss';

export interface FloorTheme {
  depth: number;
  name: string;
  color: string;
  tint: string;
  monsters: string[]; // 일반 전투 출현 몬스터 (가중치 = 등장 횟수)
  weak: string[]; // 첫 방 전용 약한 몬스터
  elite: string;
  boss: string;
  weapons: string[];
  potions: string[];
  extras: string[]; // 가끔 섞이는 도구·특수 카드
}

export const FLOOR_THEMES: FloorTheme[] = [
  {
    depth: 1, name: '고블린 동굴', color: '#22c55e', tint: '#5c381f',
    monsters: ['slime', 'slime', 'bat', 'bat', 'goblin', 'goblin', 'thief_goblin', 'gel_cube', 'spider'],
    weak: ['slime', 'bat'], elite: 'elite_goblin', boss: 'orc_boss',
    weapons: ['dagger', 'iron_sword', 'iron_sword'], potions: ['red_potion', 'red_potion', 'regen_potion'], extras: ['bomb', 'shield_bash', 'merchant'],
  },
  {
    depth: 2, name: '언데드 묘지', color: '#a855f7', tint: '#3b3460',
    monsters: ['skeleton', 'skeleton', 'spider', 'ghoul', 'ghoul', 'wraith', 'bat', 'slime'],
    weak: ['bat', 'slime', 'spider'], elite: 'skeleton_knight', boss: 'lich',
    weapons: ['iron_sword', 'silver_sword', 'silver_sword', 'vamp_dagger'], potions: ['red_potion', 'antidote', 'regen_potion'], extras: ['holy_water', 'holy_water', 'bomb', 'merchant'],
  },
  {
    depth: 3, name: '고대 석조 유적', color: '#94a3b8', tint: '#57534e',
    monsters: ['gargoyle', 'gargoyle', 'skeleton', 'goblin', 'gel_cube', 'gel_cube', 'mimic', 'thief_goblin'],
    weak: ['goblin', 'thief_goblin', 'gel_cube'], elite: 'elite_mimic', boss: 'golem',
    weapons: ['steel_sword', 'iron_sword', 'silver_sword', 'vamp_dagger'], potions: ['red_potion', 'blue_elixir', 'regen_potion'], extras: ['bomb', 'shield_bash', 'iron_shield', 'merchant'],
  },
  {
    depth: 4, name: '용암 성채', color: '#f97316', tint: '#7c2d12',
    monsters: ['imp', 'imp', 'gargoyle', 'wraith', 'skeleton', 'ghoul', 'gel_cube'],
    weak: ['imp', 'skeleton', 'gel_cube'], elite: 'guardian', boss: 'dragon',
    weapons: ['steel_sword', 'steel_sword', 'silver_sword', 'cursed_sword'], potions: ['red_potion', 'blue_elixir', 'blue_elixir'], extras: ['bomb', 'iron_shield', 'shield_bash', 'merchant'],
  },
];

export const RUN_DEPTHS = FLOOR_THEMES.length;

export const ROOM_INFO: Record<RoomKind, { name: string; desc: string; color: string }> = {
  fight: { name: '전투', desc: '몬스터를 모두 쓰러뜨리면 문이 열린다. 끝나면 보상 3택.', color: '#7f1d1d' },
  elite: { name: '정예', desc: '강한 정예 몬스터. 쓰러뜨리면 유물을 고른다.', color: '#9a3412' },
  treasure: { name: '보물', desc: '보물 상자: 유물 1개와 골드.', color: '#92400e' },
  shop: { name: '상점', desc: '골드로 물약·무기·유물을 산다.', color: '#713f12' },
  rest: { name: '휴식', desc: '모닥불: 회복하거나 무기를 손질한다.', color: '#14532d' },
  event: { name: '???', desc: '무슨 일이 생길지 모른다. 선택이 결과를 바꾼다.', color: '#3730a3' },
  boss: { name: '보스', desc: '이 층의 주인. 쓰러뜨리면 다음 층으로 내려간다.', color: '#581c87' },
};

// ───────────────────────── 유물 ─────────────────────────

export interface RelicDef {
  id: string;
  name: string;
  desc: string;
  icon: string;
}

export const RELICS: RelicDef[] = [
  { id: 'boots', name: '철갑 장화', desc: '방에 들어갈 때마다 가시 피해 1회 무효.', icon: 'spikes_off' },
  { id: 'amulet', name: '수호의 부적', desc: '방에 들어갈 때마다 방어막 +2.', icon: 'shield' },
  { id: 'herb', name: '약초 주머니', desc: '포션 회복량 +1.', icon: 'potion_blue' },
  { id: 'idol', name: '황금 우상', desc: '보물 상자 골드 +30%.', icon: 'crown' },
  { id: 'whetstone', name: '여행용 숫돌', desc: '방에 들어갈 때 무기가 있으면 내구도 +1.', icon: 'anvil' },
  { id: 'chalice', name: '피의 성배', desc: '전투방을 정리하면 HP +2.', icon: 'heart' },
  { id: 'ring', name: '생명의 반지', desc: '얻는 즉시 최대 HP +3.', icon: 'star' },
  { id: 'charm', name: '해독 부적', desc: '방에 들어갈 때마다 4턴간 중독 면역.', icon: 'antidote' },
  { id: 'keyring', name: '열쇠 꾸러미', desc: '얻는 즉시 열쇠 +2. 잠긴 상자가 더 자주 보인다.', icon: 'key' },
  { id: 'coupon', name: '상인의 증표', desc: '상점 가격 25% 할인.', icon: 'coin' },
  { id: 'spirit', name: '전사의 혼', desc: '맨손으로 방에 들어가면 단검(ATK 2, 내구 2)을 쥔다.', icon: 'dagger' },
  { id: 'moss', name: '재생 이끼', desc: '방에 들어갈 때마다 2턴간 재생(턴마다 HP +1).', icon: 'regen_potion' },
  { id: 'clover', name: '네잎클로버', desc: '전투 보상 선택지가 4개가 된다.', icon: 'dice' },
  { id: 'sack', name: '도둑 자루', desc: '전투방을 정리하면 +10G.', icon: 'gem' },
];

export function relicById(id: string): RelicDef {
  return RELICS.find((r) => r.id === id) ?? RELICS[0];
}

// ───────────────────────── 이벤트 ─────────────────────────

export interface EventChoice {
  label: string;
  sub: string;
  /** 실행 조건 (예: 골드 부족) — 안 되면 버튼 비활성 */
  need?: { gold?: number; hp?: number; weapon?: boolean };
  effect: EventEffect;
}

export type EventEffect =
  | { kind: 'none' }
  | { kind: 'hpForRelic'; hp: number }
  | { kind: 'goldForWeapon'; gold: number }
  | { kind: 'heal'; hp: number }
  | { kind: 'maxHp'; amount: number }
  | { kind: 'gamble'; gold: number; win: number }
  | { kind: 'loot'; gold: number; keys: number; poisonChance: number }
  | { kind: 'hpForGold'; hp: number; gold: number }
  | { kind: 'weaponCard'; id: string; hp: number }
  | { kind: 'gold'; gold: number };

export interface EventDef {
  id: string;
  title: string;
  icon: string;
  text: string;
  choices: EventChoice[];
}

export const EVENTS: EventDef[] = [
  {
    id: 'altar', title: '수상한 제단', icon: 'skull',
    text: '피로 얼룩진 제단 위에 무언가 반짝인다. 대가를 치르면 가져갈 수 있을 것 같다.',
    choices: [
      { label: '피를 바친다', sub: 'HP -3 · 유물 1개 획득', need: { hp: 4 }, effect: { kind: 'hpForRelic', hp: 3 } },
      { label: '지나간다', sub: '아무 일도 없다', effect: { kind: 'none' } },
    ],
  },
  {
    id: 'smith', title: '떠돌이 대장장이', icon: 'anvil',
    text: '"그 무기, 좀 손봐 줄까? 공짜는 아니고."',
    choices: [
      { label: '맡긴다', sub: '25G · 무기 ATK +1, 내구 +1', need: { gold: 25, weapon: true }, effect: { kind: 'goldForWeapon', gold: 25 } },
      { label: '거절한다', sub: '그냥 지나간다', effect: { kind: 'none' } },
    ],
  },
  {
    id: 'fountain', title: '신비한 샘', icon: 'potion_blue',
    text: '푸른빛이 도는 맑은 샘물. 마시면 기운이 돈다.',
    choices: [
      { label: '마신다', sub: 'HP +4', effect: { kind: 'heal', hp: 4 } },
      { label: '몸을 담근다', sub: '최대 HP +1', effect: { kind: 'maxHp', amount: 1 } },
    ],
  },
  {
    id: 'gambler', title: '도박꾼 고블린', icon: 'dice',
    text: '"20G 걸고 주사위 한 판? 이기면 세 배!"',
    choices: [
      { label: '건다', sub: '20G · 50% 확률로 60G', need: { gold: 20 }, effect: { kind: 'gamble', gold: 20, win: 60 } },
      { label: '무시한다', sub: '그냥 지나간다', effect: { kind: 'none' } },
    ],
  },
  {
    id: 'pack', title: '버려진 배낭', icon: 'chest',
    text: '쓰러진 모험가의 배낭이다. 안에서 뭔가 꿈틀거리는 것 같기도 하고…',
    choices: [
      { label: '뒤진다', sub: '열쇠 +1 · 15G (독거미 주의)', effect: { kind: 'loot', gold: 15, keys: 1, poisonChance: 0.4 } },
      { label: '그냥 둔다', sub: '아무 일도 없다', effect: { kind: 'none' } },
    ],
  },
  {
    id: 'cavein', title: '무너진 통로', icon: 'crack_px',
    text: '돌무더기 너머로 금화가 보인다. 힘으로 치우면 다칠 것 같다.',
    choices: [
      { label: '힘으로 치운다', sub: 'HP -2 · 35G', need: { hp: 3 }, effect: { kind: 'hpForGold', hp: 2, gold: 35 } },
      { label: '돌아간다', sub: '아무 일도 없다', effect: { kind: 'none' } },
    ],
  },
  {
    id: 'prisoner', title: '갇힌 모험가', icon: 'lock',
    text: '"꺼내 주면 내 검을 주지!" 철창 자물쇠가 녹슬어 있다.',
    choices: [
      { label: '구해 준다', sub: 'HP -1 · 철 검 획득', need: { hp: 2 }, effect: { kind: 'weaponCard', id: 'iron_sword', hp: 1 } },
      { label: '주머니만 턴다', sub: '+20G', effect: { kind: 'gold', gold: 20 } },
    ],
  },
];

export function eventById(id: string): EventDef {
  return EVENTS.find((e) => e.id === id) ?? EVENTS[0];
}
