export type CardType = 'HERO' | 'MONSTER' | 'BOSS' | 'WEAPON' | 'POTION' | 'SPIKES' | 'TREASURE' | 'EMPTY';

export type ModifierId =
  | 'NONE'
  | 'BOSS_RUSH'
  | 'POISON_FLOOR'
  | 'DOUBLE_DAMAGE'
  | 'FRAGILE_BLADE'
  | 'SPIKE_MAZE'
  | 'NO_HEALING'
  | 'GREED_CURSE';

export interface Card {
  uid: string;
  type: CardType;
  id: string; // e.g. 'goblin', 'red_potion', 'iron_sword'
  name: string; // 표시명 (한글)
  value: number; // 공격력, 회복량, 피해량 또는 골드
  durability?: number; // WEAPON 전용 내구도
  active?: boolean; // SPIKES 전용 (true = 가시 돌출)
  spriteKey: string; // PixelSprites.ts 키
}

export interface HeroStats {
  hp: number;
  maxHp: number;
  weaponAtk: number;
  weaponDur: number;
  weaponName: string;
  weaponSprite: string;
  shield: number;
}

export interface BoardSnapshot {
  board: Card[]; // length 9
  deck: Card[]; // 전체 덱 (불변) — deckPos 이후가 남은 카드
  deckPos: number;
  heroIndex: number;
  hero: HeroStats;
  gold: number;
  turn: number;
  monstersSlain: number;
  greedStacks: number;
  modifier: ModifierId;
}

export type GamePhase = 'PLAYER_TURN' | 'ANIMATING' | 'GAME_OVER' | 'VICTORY';

export type GameMode = 'STAGE' | 'DAILY';

export interface SaveData {
  bestScore: number;
  highestStage: number;
  totalGold: number;
  dailyStreak: number;
  completedDates: string[]; // ['20261128', '20261129']
  dailyScores: Record<string, number>;
  equippedSkin: string;
  unlockedSkins: string[];
  muted: boolean;
  perks: {
    noAdsUnlimitedUndo: boolean;
    retroSkinBundle: boolean;
    archivePass: boolean;
  };
}

/** 한 턴 정산 중 발생한 이벤트 — 렌더러가 연출(트윈/파티클/사운드)에 사용 */
export type GameEvent =
  | { kind: 'damage'; amount: number; source: 'monster' | 'boss' | 'spikes' | 'poison'; absorbed: number }
  | { kind: 'block'; amount: number }
  | { kind: 'kill'; boss: boolean }
  | { kind: 'heal'; amount: number }
  | { kind: 'shield'; amount: number }
  | { kind: 'gold'; amount: number }
  | { kind: 'equip'; name: string }
  | { kind: 'weaponBreak'; name: string }
  | { kind: 'spikesSafe' }
  | { kind: 'curse'; stacks: number }
  | { kind: 'spawn'; index: number }
  | { kind: 'toggleSpikes'; indices: number[] };

export interface MoveResult {
  state: BoardSnapshot;
  from: number;
  to: number;
  consumed: Card;
  events: GameEvent[];
  outcome: 'CONTINUE' | 'DEAD' | 'VICTORY';
}
