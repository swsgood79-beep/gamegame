import type { TerrainType as Terr } from '../data/types';
import { STAGES as ALL_STAGES } from '../data/campaign';
import { bagCards, type BagDeckPreset, type StageConfig } from '../data/campaign';
import { BOSS_IDS, HERO_MAX_HP, makeCard } from '../data/cards';
import { MODIFIERS, modifierForDay } from '../data/modifiers';
import type { Card, ModifierId } from '../data/types';
import { fromYMD, mulberry32, shuffle, type RNG } from '../core/PRNG';
import { createInitialState } from './Rules';
import { canClear, canSurvive } from './Solver';

export interface DeckRecipe {
  monsters: string[];
  bosses: number;
  bossValue: number;
  monsterBonus: number;
  weapons: string[];
  potions: string[];
  spikes: string[];
  treasure: string[];
  extras: string[]; // 미믹, 열쇠, 잠긴 상자, 갑옷 등
  bossPool: string[];
}

function swapOne(list: string[], from: string, to: string): boolean {
  const i = list.indexOf(from);
  if (i < 0) return false;
  list[i] = to;
  return true;
}

function removeOne(list: string[], ids: string[]): boolean {
  for (const id of ids) {
    const i = list.indexOf(id);
    if (i >= 0) {
      list.splice(i, 1);
      return true;
    }
  }
  return false;
}

/** 데일리 36장 표준 구성 */
export function dailyRecipe(modifier: ModifierId): DeckRecipe {
  const r = baseDailyRecipe(modifier);
  const gentle = modifier === 'DOUBLE_DAMAGE' || modifier === 'GREED_CURSE';
  // 확장 카드 편입 (총 장수는 유지)
  swapOne(r.monsters, 'bat', 'spider');
  if (!gentle) {
    swapOne(r.monsters, 'goblin', 'spider');
    if (removeOne(r.monsters, ['slime'])) r.extras.push('mimic');
  } else if (modifier === 'DOUBLE_DAMAGE') removeOne(r.monsters, ['slime']);
  if (removeOne(r.treasure, ['chest', 'gem'])) r.extras.push('locked_chest');
  if (removeOne(r.treasure, ['chest', 'gem', 'red_potion'])) r.extras.push('key');
  if (removeOne(r.potions, ['red_potion'])) r.extras.push('armor');
  return r;
}

function baseDailyRecipe(modifier: ModifierId): DeckRecipe {
  return {
    extras: [],
    bossPool: BOSS_IDS,
    monsters: modifier === 'DOUBLE_DAMAGE' || modifier === 'GREED_CURSE'
      ? ['slime', 'slime', 'slime', 'slime', 'slime', 'slime', 'bat', 'bat', 'bat', 'goblin']
      : ['slime', 'slime', 'slime', 'slime', 'bat', 'bat', 'bat', 'goblin', 'goblin', 'goblin', 'skeleton'],
    bosses: modifier === 'BOSS_RUSH' ? 2 : 1,
    bossValue: modifier === 'BOSS_RUSH' || modifier === 'DOUBLE_DAMAGE' ? 6 : 7,
    monsterBonus: 0,
    weapons: modifier === 'DOUBLE_DAMAGE'
      ? ['dagger', 'iron_sword', 'iron_sword', 'iron_sword', 'steel_sword', 'steel_sword', 'steel_sword', 'steel_sword']
      : ['dagger', 'dagger', 'iron_sword', 'iron_sword', 'iron_sword', 'steel_sword', 'steel_sword'],
    potions: modifier === 'DOUBLE_DAMAGE'
      ? ['red_potion', 'red_potion', 'red_potion', 'red_potion', 'blue_elixir', 'blue_elixir', 'blue_elixir']
      : ['red_potion', 'red_potion', 'red_potion', 'red_potion', 'blue_elixir', 'blue_elixir'],
    spikes: modifier === 'SPIKE_MAZE' ? ['spikes', 'spikes', 'big_spikes'] : ['spikes', 'spikes', 'spikes', 'big_spikes'],
    treasure: modifier === 'BOSS_RUSH' ? ['chest', 'chest', 'gem', 'gem', 'gold_chest', 'gold_chest']
      : modifier === 'SPIKE_MAZE' ? ['chest', 'gem', 'gem', 'gold_chest', 'gold_chest']
      : modifier === 'GREED_CURSE' ? ['red_potion', 'red_potion', 'blue_elixir', 'iron_sword', 'gem', 'gem', 'gold_chest', 'gold_chest']
      : ['chest', 'chest', 'chest', 'gem', 'gem', 'gold_chest', 'gold_chest'],
  };
}

/** 스테이지 모드: 단계가 오를수록 덱이 길어지고 몬스터가 강해진다 */
export function stageRecipe(stage: number, rng: RNG): DeckRecipe {
  const s = Math.max(1, stage);
  if (s >= 6) {
    const r = dailyRecipe(stageModifier(s));
    r.monsterBonus = s >= 15 ? 1 : 0;
    return r;
  }
  const extras: string[] = [];
  if (s >= 2) extras.push('key', 'locked_chest', 'armor');
  if (s >= 4) extras.push('mimic');
  const tiers = ['slime', 'bat', 'goblin', 'skeleton'];
  const tierMax = Math.min(3, 1 + Math.floor(s / 2));
  const monsterCount = Math.min(12, 5 + s);
  const monsters: string[] = [];
  for (let i = 0; i < monsterCount; i++) monsters.push(tiers[Math.floor(rng() * (tierMax + 1))]);
  if (s >= 3) monsters[0] = 'spider';
  const weaponPool = s < 3 ? ['dagger', 'iron_sword'] : ['dagger', 'iron_sword', 'iron_sword', 'steel_sword'];
  const weapons: string[] = [];
  for (let i = 0; i < Math.min(5, 3 + Math.floor(s / 3)); i++) weapons.push(weaponPool[Math.floor(rng() * weaponPool.length)]);
  const potions: string[] = [];
  for (let i = 0; i < Math.min(6, 4 + Math.floor(s / 3)); i++) potions.push(rng() < 0.7 ? 'red_potion' : 'blue_elixir');
  const spikes: string[] = [];
  for (let i = 0; i < Math.min(5, 2 + Math.floor(s / 2)); i++) spikes.push(rng() < 0.65 ? 'spikes' : 'big_spikes');
  const tpool = ['chest', 'chest', 'gem', 'gold_chest'];
  const treasure: string[] = [];
  for (let i = 0; i < Math.min(7, 4 + Math.floor(s / 2)); i++) treasure.push(tpool[Math.floor(rng() * tpool.length)]);
  return {
    monsters,
    bosses: 1,
    bossValue: Math.min(10, 5 + Math.ceil(s / 2)),
    monsterBonus: s > 6 ? Math.floor((s - 6) / 3) : 0,
    weapons,
    potions,
    spikes,
    treasure,
    extras,
    bossPool: s < 3 ? ['orc_boss'] : BOSS_IDS,
  };
}

/** 스테이지 4부터는 변형 룰이 순환 적용된다 */
export function stageModifier(stage: number): ModifierId {
  return stage < 4 ? 'NONE' : MODIFIERS[stage % 7].id;
}

export function dailyModifier(ymd: string): ModifierId {
  return modifierForDay(fromYMD(ymd).getDay()).id;
}

/** 레시피 + 시드 → 셔플된 덱. 보스는 항상 덱의 마지막 3장 안에 배치된다. */
export function buildDeck(seed: number, recipe: DeckRecipe, modifier: ModifierId): Card[] {
  const rng = mulberry32(seed);
  const ids: string[] = [...recipe.monsters, ...recipe.weapons, ...recipe.potions, ...recipe.treasure, ...recipe.extras];
  const spikeIds = modifier === 'SPIKE_MAZE' ? [...recipe.spikes, ...recipe.spikes] : recipe.spikes;
  ids.push(...spikeIds);
  shuffle(rng, ids);

  let uidN = 0;
  const cards: Card[] = ids.map((id) => {
    const c = makeCard(id, `c${uidN++}`);
    if (c.type === 'MONSTER') c.value += recipe.monsterBonus;
    if (c.type === 'SPIKES') c.active = rng() < 0.5;
    return c;
  });

  // 보스: 마지막 3장 이내의 서로 다른 위치에 삽입
  const total = cards.length + recipe.bosses;
  const slots = shuffle(rng, [total - 1, total - 2, total - 3]).slice(0, recipe.bosses).sort((a, b) => a - b);
  const pool = shuffle(rng, recipe.bossPool.slice());
  for (const [k, slot] of slots.entries()) {
    const bossId = pool[k % pool.length];
    const boss = makeCard(bossId, `c${uidN++}`);
    boss.value = recipe.bossValue - (bossId === 'lich' ? 1 : 0);
    cards.splice(slot, 0, boss);
  }

  applyStaticModifiers(cards, modifier);
  return cards;
}

/** 덱 생성 시점에 확정되는(표시 수치에 반영되는) 데일리 룰 */
export function applyStaticModifiers(cards: Card[], modifier: ModifierId): void {
  for (const c of cards) {
    switch (modifier) {
      case 'BOSS_RUSH':
        if (c.type === 'WEAPON') c.durability = (c.durability ?? 1) + 1;
        break;
      case 'DOUBLE_DAMAGE':
        if (c.type === 'MONSTER' || c.type === 'BOSS') c.value += 2;
        if (c.type === 'POTION') c.value += 2;
        break;
      case 'FRAGILE_BLADE':
        if (c.type === 'WEAPON') {
          c.value += 2;
          c.durability = 1;
        }
        break;
      case 'NO_HEALING':
        if (c.type === 'POTION') c.value = 2;
        break;
      case 'GREED_CURSE':
        if (c.type === 'TREASURE') c.value *= 2;
        break;
      default:
        break;
    }
  }
}

export interface GeneratedDeck {
  deck: Card[];
  seed: number;
  attempts: number;
  verified: boolean;
}

/** 시드 검증 루프: 클리어 경로가 없는 덱은 seed+1로 재셔플 (최대 20회) */
export function generateVerifiedDeck(seed: number, makeRecipe: (rng: RNG) => DeckRecipe, modifier: ModifierId): GeneratedDeck {
  let fallback: GeneratedDeck | null = null;
  for (let attempt = 0; attempt < 20; attempt++) {
    const s = (seed + attempt) >>> 0;
    const recipe = makeRecipe(mulberry32(s ^ 0x9e3779b9));
    const deck = buildDeck(s, recipe, modifier);
    const init = createInitialState(deck, modifier, HERO_MAX_HP);
    if (!canSurvive(init, 12)) continue;
    if (!fallback) fallback = { deck, seed: s, attempts: attempt + 1, verified: false };
    if (canClear(init)) return { deck, seed: s, attempts: attempt + 1, verified: true };
  }
  if (fallback) return fallback;
  const recipe = makeRecipe(mulberry32(seed ^ 0x9e3779b9));
  return { deck: buildDeck(seed, recipe, modifier), seed, attempts: 20, verified: false };
}

export function generateDaily(ymd: string): GeneratedDeck & { modifier: ModifierId } {
  const modifier = dailyModifier(ymd);
  const g = generateVerifiedDeck(parseInt(ymd, 10) >>> 0, () => dailyRecipe(modifier), modifier);
  return { ...g, modifier };
}

export function generateStage(stage: number): GeneratedDeck & { modifier: ModifierId } {
  const modifier = stageModifier(stage);
  const g = generateVerifiedDeck((0x51a9e000 + stage * 7919) >>> 0, (rng) => stageRecipe(stage, rng), modifier);
  return { ...g, modifier };
}

// ───────────────────────── v2.0 캠페인 덱 ─────────────────────────

/** 스테이지별 고정 시드 (같은 스테이지 + 같은 가방이면 항상 같은 순서) */
export function stageSeed(id: string): number {
  let h = 0x2f6b1d3;
  for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 0x5bd1e995) >>> 0;
  return h >>> 0;
}

/**
 * 던전 덱(스테이지 고정) + 가방 덱(플레이어 편성)을 섞는다.
 * - 보스전: 보스는 마지막 3장 안
 * - 현상금 사냥: 정예는 제한 턴 안에 반드시 등장하도록 배치
 * - 생존전: 덱이 목표 턴보다 길도록 던전 카드를 계속 보충
 * 커스텀 덱은 플레이어의 선택이므로 BFS 강제 검증은 하지 않는다(기획서 6장).
 */
export function buildCampaignDeck(stage: StageConfig, preset: BagDeckPreset, seedSalt = 0): Card[] {
  const rng = mulberry32((stageSeed(stage.id) + seedSalt) >>> 0);
  let uidN = 0;
  const mk = (id: string): Card => {
    const c = makeCard(id, `k${uidN++}`);
    if (stage.overrides?.[id] !== undefined) c.value = stage.overrides[id];
    if ((c.type === 'MONSTER' || c.type === 'MIMIC' || c.type === 'BOSS') && stage.monsterBonus) c.value += stage.monsterBonus;
    if (c.type === 'POTION' && stage.potionBonus) c.value += stage.potionBonus;
    if (c.type === 'SPIKES') c.active = rng() < 0.5;
    return c;
  };
  const dungeonIds: string[] = [];
  for (const [id, cnt] of Object.entries(stage.dungeonDeck)) for (let i = 0; i < cnt; i++) dungeonIds.push(id);
  const spikeTimes = stage.modifier === 'SPIKE_MAZE' ? 2 : 1;
  const ids = [...dungeonIds, ...bagCards(preset)];
  if (spikeTimes > 1) ids.push(...dungeonIds.filter((id) => id === 'spikes' || id === 'big_spikes'));
  let cards = shuffle(rng, ids.map(mk));

  const o = stage.objective;
  // 보스 배치
  const bosses = cards.filter((c) => c.type === 'BOSS');
  if (o.kind === 'defeat_boss') {
    cards = cards.filter((c) => c.type !== 'BOSS');
    for (const b of bosses) cards.splice(cards.length - Math.floor(rng() * 3), 0, b);
  } else if (bosses.length) {
    // 생존전 난입 보스: 첫 보드(8장)에는 나오지 않게 중반에
    cards = cards.filter((c) => c.type !== 'BOSS');
    for (const b of bosses) cards.splice(8 + Math.floor(rng() * Math.max(1, cards.length - 12)), 0, b);
  }
  // 정예 배치: 제한 턴 안에 등장
  if (o.kind === 'hunt_elite') {
    const elites = cards.filter((c) => c.elite);
    cards = cards.filter((c) => !c.elite);
    const hi = Math.min(cards.length, o.maxTurns - 2);
    for (const e of elites) cards.splice(6 + Math.floor(rng() * Math.max(1, hi - 6)), 0, e);
  }
  // 생존전: 덱 길이 보장 (던전 카드 반복 보충, 보스·정예 제외)
  if (o.kind === 'survive_turns') {
    const refill = dungeonIds.filter((id) => !['orc_boss', 'lich', 'golem', 'dragon'].includes(id));
    while (cards.length < o.targetTurns + 14) cards.push(...shuffle(rng, refill.map(mk)));
  }
  applyStaticModifiers(cards, stage.modifier ?? 'NONE');
  return cards;
}

// ───────────────────────── v2.0 무한 심연 ─────────────────────────

export interface AbyssFloor {
  deck: Card[];
  terrain: Terr[];
  boss: boolean;
}

/**
 * 무한 심연 한 층: 가방 덱 + 무작위 던전 카드. 층마다 몬스터 공격 +1,
 * 3층마다 캠페인 지형 중 하나와 보스가 등장한다. 목표는 항상 전멸전.
 */
export function buildAbyssFloor(floor: number, preset: BagDeckPreset, runSeed: number): AbyssFloor {
  const rng = mulberry32((runSeed ^ Math.imul(floor, 0x9e3779b1)) >>> 0);
  const pick = <T>(arr: T[]): T => arr[Math.floor(rng() * arr.length)];
  const monsters = ['slime', 'bat', 'spider', 'goblin', 'skeleton', 'goblin', 'skeleton', 'mimic', 'thief_goblin', 'gel_cube'];
  if (floor >= 3) monsters.push('ghoul', 'wraith');
  if (floor >= 6) monsters.push('gargoyle', 'imp');
  const ids: string[] = [];
  for (let i = 0; i < 11; i++) ids.push(pick(monsters));
  ids.push('spikes', pick(['spikes', 'big_spikes']));
  ids.push('chest', pick(['gem', 'gold_chest']), pick(['chest', 'locked_chest']));
  ids.push(...bagCards(preset));
  let uidN = 0;
  const bonus = floor - 1;
  const cards = shuffle(rng, ids.map((id) => {
    const c = makeCard(id, `a${floor}_${uidN++}`);
    if (c.type === 'MONSTER' || c.type === 'MIMIC') c.value += bonus;
    if (c.type === 'SPIKES') c.active = rng() < 0.5;
    return c;
  }));
  const boss = floor % 3 === 0;
  let terrain: Terr[] = Array(9).fill('normal');
  if (boss) {
    const special = ALL_STAGES.filter((s) => s.terrain.some((t) => t !== 'normal'));
    terrain = pick(special).terrain.slice();
    const b = makeCard(pick(['orc_boss', 'lich', 'golem', 'dragon']), `a${floor}_boss`);
    b.value += Math.floor(bonus / 2);
    cards.splice(cards.length - Math.floor(rng() * 3), 0, b);
  }
  return { deck: cards, terrain, boss };
}
