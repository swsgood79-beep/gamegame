export type CardType =
  | 'HERO' | 'MONSTER' | 'BOSS' | 'MIMIC' | 'WEAPON' | 'POTION' | 'ARMOR' | 'KEY' | 'SPIKES' | 'TREASURE'
  | 'BOMB' | 'HOLY' | 'MERCHANT' | 'TOOL' | 'EMPTY';

/** v2.0 보드 지형 (row-major 9칸). pillar/pit 은 이동 불가·보충 없음 */
export type TerrainType = 'normal' | 'pillar' | 'pit' | 'fixed_spike' | 'tombstone' | 'crumble' | 'lava';

/** v2.0 승리 목표 */
export type Objective =
  | { kind: 'clear_all' }
  | { kind: 'loot_chests'; target: number; chestId: 'locked_chest' | 'gold_chest' }
  | { kind: 'survive_turns'; targetTurns: number }
  | { kind: 'hunt_elite'; target: number; maxTurns: number }
  | { kind: 'defeat_boss'; bossId: string };

export interface ObjectiveProgress {
  chests: number;
  elites: number;
  boss: boolean;
}

/** 몬스터/보스 특수 패턴: POISON = 피격 시 중독, BREAK = 전투 후 무기 파괴 */
export type CardPattern =
  | 'NONE' | 'POISON' | 'BREAK'
  | 'STEAL' // 피해를 주면 골드 10 훔침
  | 'CORRODE' // 전투 후 무기 내구도 1 더 깎음
  | 'PIERCE' // 무기 ATK 절반만 통함
  | 'ARMORED' // 무기 ATK -2
  | 'BURN'; // 전투 후 방어막을 태워 없앰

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
  pattern?: CardPattern;
  reward?: number; // MIMIC 처치 골드
  locked?: boolean; // 잠긴 상자 (열쇠 필요)
  elite?: boolean; // 정예 몬스터 (현상금 사냥 대상)
  undead?: boolean; // 언데드 (은검 특효, 성수 대상)
}

export interface HeroStats {
  hp: number;
  maxHp: number;
  weaponAtk: number;
  weaponDur: number;
  weaponName: string;
  weaponSprite: string;
  shield: number;
  keys: number;
  poison: number; // 남은 중독 턴
  weaponId: string; // 장착 무기 카드 id (흡혈·은검·저주받은 검 효과 판정)
  immune: number; // 중독 면역 남은 턴 (해독 엘릭서)
  spikeGuard: boolean; // 다음 가시 피해 1회 무효 (철벽 방패)
  regen: number; // 재생: 남은 턴 동안 턴마다 HP +1
  torch: number; // 횃불: 남은 턴 동안 다음 카드 3장 미리보기
}

/** 스테이지 모드 전용 영구 보너스 (직업 + 대장간). 데일리는 항상 0 */
export interface RunBonus {
  potion: number;
  goldPct: number;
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
  bonus: RunBonus;
  terrain: TerrainType[]; // length 9
  blocked: number; // 붕괴 바닥: 이번 턴에 돌아갈 수 없는 칸 (-1 = 없음)
  fixedOn: boolean; // 고정 가시 지형의 현재 ON/OFF
  objective: Objective;
  progress: ObjectiveProgress;
  failReason?: 'turns' | 'stuck';
}

export type GamePhase = 'PLAYER_TURN' | 'ANIMATING' | 'GAME_OVER' | 'VICTORY';

export type GameMode = 'STAGE' | 'DAILY' | 'ABYSS' | 'RUN';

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
  musicOn: boolean;
  heroClass: string;
  unlockedClasses: string[];
  forge: Record<string, number>;
  achievements: string[];
  bestiary: Record<string, { seen: number; slain: number }>;
  stats: { kills: number; bossKills: number; mimicKills: number; clears: number; runs: number };
  campaign: {
    stars: Record<string, number>; // 스테이지 id → 최고 별 (0~3)
    unlockedCards: string[]; // 가방 덱에 넣을 수 있는 카드
    presets: { name: string; weapons: string[]; survival: string[]; utility: string[] }[];
    activePreset: number;
    claimed: string[]; // 받은 챕터 별 보상 ('1:5' 형식)
    abyssBest: { floor: number; score: number };
  };
  /** 로그라이크 던전 원정 기록 */
  runBest: { depth: number; rooms: number; score: number; wins: number; runs: number };
  perks: {
    noAdsUnlimitedUndo: boolean;
    retroSkinBundle: boolean;
    archivePass: boolean;
  };
}

/** 한 턴 정산 중 발생한 이벤트 — 렌더러가 연출(트윈/파티클/사운드)에 사용 */
export type GameEvent =
  | { kind: 'damage'; amount: number; source: 'monster' | 'boss' | 'spikes' | 'poison' | 'venom' | 'lava' | 'curse'; absorbed: number }
  | { kind: 'bomb'; cells: number[]; killed: number[] }
  | { kind: 'holy'; index: number; killed: boolean }
  | { kind: 'merchant'; ok: boolean }
  | { kind: 'lavaBoost' }
  | { kind: 'guard' }
  | { kind: 'immune'; turns: number }
  | { kind: 'lifesteal'; amount: number }
  | { kind: 'summon'; index: number }
  | { kind: 'lavaSpread'; index: number }
  | { kind: 'objective' }
  | { kind: 'bash'; index: number; killed: boolean; amount: number }
  | { kind: 'trade'; hp: number; gold: number }
  | { kind: 'torch' }
  | { kind: 'steal'; amount: number }
  | { kind: 'corrode' }
  | { kind: 'burn' }
  | { kind: 'regen'; amount: number }
  | { kind: 'poisoned'; turns: number }
  | { kind: 'cure' }
  | { kind: 'key'; keys: number }
  | { kind: 'locked' }
  | { kind: 'unlock' }
  | { kind: 'armor'; amount: number }
  | { kind: 'smash' }
  | { kind: 'block'; amount: number }
  | { kind: 'kill'; boss: boolean; mimic: boolean }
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
