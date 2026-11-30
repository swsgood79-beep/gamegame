import {
  BOMB_DAMAGE, BOSS_GOLD_BONUS, EMPTY_CARD, GREED_CAP, isHostile, KEY_CAP, makeCard, MERCHANT_COST, POISON_IMMUNE_TURNS, SHIELD_CAP,
} from '../data/cards';
import type {
  BoardSnapshot, Card, GameEvent, HeroStats, MoveResult, Objective, ObjectiveProgress, RunBonus, TerrainType,
} from '../data/types';

/** 순수 규칙 모듈 — GameEngine(실제 플레이), Solver(탐색), Preview(미리보기)가 동일한 정산 로직을 공유한다. */

export const HERO_CARD: Card = { uid: 'hero', type: 'HERO', id: 'hero', name: '용사', value: 10, spriteKey: 'hero' };

export const rowOf = (i: number): number => Math.floor(i / 3);
export const colOf = (i: number): number => i % 3;

export function isAdjacent(a: number, b: number): boolean {
  return Math.abs(rowOf(a) - rowOf(b)) + Math.abs(colOf(a) - colOf(b)) === 1;
}

/** 인덱스별 상하좌우 인접 칸 (맨해튼 거리 1) */
export const ADJ: number[][] = Array.from({ length: 9 }, (_, i) =>
  Array.from({ length: 9 }, (_, j) => j).filter((j) => isAdjacent(i, j)),
);

export type Dir = 'up' | 'down' | 'left' | 'right';

export function neighborInDir(i: number, dir: Dir): number {
  const r = rowOf(i);
  const c = colOf(i);
  if (dir === 'up') return r > 0 ? i - 3 : -1;
  if (dir === 'down') return r < 2 ? i + 3 : -1;
  if (dir === 'left') return c > 0 ? i - 1 : -1;
  return c < 2 ? i + 1 : -1;
}

export const ALL_NORMAL: TerrainType[] = Array(9).fill('normal');
export const CLEAR_ALL: Objective = { kind: 'clear_all' };

/** 돌기둥·구덩이는 들어갈 수 없다 */
export function isWalkable(t: TerrainType): boolean {
  return t !== 'pillar' && t !== 'pit';
}

/**
 * 이번 턴에 이동할 수 있는 칸. 붕괴 바닥으로 막힌 칸은 제외하되,
 * 그 때문에 갈 곳이 하나도 없으면(막다른 길) 예외로 허용한다.
 */
export function legalMoves(s: BoardSnapshot): number[] {
  const open = ADJ[s.heroIndex].filter((j) => isWalkable(s.terrain[j]));
  const free = open.filter((j) => j !== s.blocked);
  return free.length ? free : open;
}

export function isLegalMove(s: BoardSnapshot, to: number): boolean {
  return legalMoves(s).includes(to);
}

/** 런타임 모디파이어(탐욕의 저주 누적치)까지 반영한 카드의 실제 수치 */
export function effectiveValue(card: Card, s: BoardSnapshot): number {
  if (isHostile(card.type)) return card.value + s.greedStacks;
  if (card.type === 'POTION' && s.modifier !== 'NO_HEALING') return card.value + s.bonus.potion;
  if (card.type === 'TREASURE') return goldWithBonus(card.value, s.bonus);
  return card.value;
}

export function goldWithBonus(v: number, b: RunBonus): number {
  return b.goldPct ? Math.floor((v * (100 + b.goldPct)) / 100) : v;
}

export interface StartOptions {
  maxHp: number;
  bonus?: RunBonus;
  weapon?: { atk: number; dur: number; name: string; sprite: string; id?: string } | null;
  shield?: number;
  /** v2.0 캠페인: 지형과 승리 목표 (없으면 기본 9칸 + 전멸전) */
  terrain?: TerrainType[];
  objective?: Objective;
  /** 무한 심연: 이전 층에서 이어지는 체력·열쇠 */
  hp?: number;
  keys?: number;
}

export const NO_BONUS: RunBonus = { potion: 0, goldPct: 0 };

export function freshHero(maxHp: number): HeroStats {
  return {
    hp: maxHp, maxHp, weaponAtk: 0, weaponDur: 0, weaponName: '', weaponSprite: '', shield: 0, keys: 0, poison: 0,
    weaponId: '', immune: 0, spikeGuard: false, regen: 0, torch: 0,
  };
}

export function emptyProgress(): ObjectiveProgress {
  return { chests: 0, elites: 0, boss: false };
}

/** 용사 시작 칸: 가운데가 막혀 있으면 가까운 칸부터 */
export function heroStartIndex(terrain: TerrainType[]): number {
  for (const i of [4, 1, 3, 5, 7, 0, 2, 6, 8]) if (isWalkable(terrain[i])) return i;
  return 4;
}

export function createInitialState(deck: Card[], modifier: BoardSnapshot['modifier'], start: number | StartOptions): BoardSnapshot {
  const o: StartOptions = typeof start === 'number' ? { maxHp: start } : start;
  const terrain = o.terrain ? o.terrain.slice() : ALL_NORMAL.slice();
  const heroIndex = heroStartIndex(terrain);
  const board: Card[] = [];
  let pos = 0;
  for (let i = 0; i < 9; i++) {
    if (i === heroIndex) board.push(HERO_CARD);
    else if (!isWalkable(terrain[i])) board.push(EMPTY_CARD);
    else board.push(deck[pos++] ?? EMPTY_CARD);
  }
  const hero = freshHero(o.maxHp);
  if (o.hp !== undefined) hero.hp = Math.min(o.maxHp, o.hp);
  if (o.keys) hero.keys = o.keys;
  if (o.weapon) {
    hero.weaponAtk = o.weapon.atk;
    hero.weaponDur = o.weapon.dur;
    hero.weaponName = o.weapon.name;
    hero.weaponSprite = o.weapon.sprite;
    hero.weaponId = o.weapon.id ?? '';
  }
  hero.shield = Math.min(SHIELD_CAP, o.shield ?? 0);
  return {
    board,
    deck,
    deckPos: pos,
    heroIndex,
    hero,
    gold: 0,
    turn: 0,
    monstersSlain: 0,
    greedStacks: 0,
    modifier,
    bonus: o.bonus ?? NO_BONUS,
    terrain,
    blocked: -1,
    fixedOn: true,
    objective: o.objective ?? CLEAR_ALL,
    progress: emptyProgress(),
  };
}

export function remainingDeck(s: BoardSnapshot): number {
  return s.deck.length - s.deckPos;
}

export function monstersOnBoard(s: BoardSnapshot): number {
  let n = 0;
  for (const c of s.board) if (isHostile(c.type)) n++;
  return n;
}

/** 전멸전 승리 조건 (데일리와 v1 스테이지의 기본 규칙) */
export function isVictory(s: BoardSnapshot): boolean {
  return remainingDeck(s) <= 0 && monstersOnBoard(s) === 0;
}

export function objectiveMet(s: BoardSnapshot): boolean {
  const o = s.objective;
  switch (o.kind) {
    case 'clear_all':
      return isVictory(s);
    case 'loot_chests':
      return s.progress.chests >= o.target;
    case 'survive_turns':
      return s.turn >= o.targetTurns;
    case 'hunt_elite':
      return s.progress.elites >= o.target;
    case 'defeat_boss':
      return s.progress.boss;
  }
}

/** 목표를 더 이상 이룰 수 없는지 (턴 초과 · 덱 소진 후 대상 없음) */
function objectiveFailed(s: BoardSnapshot): 'turns' | 'stuck' | undefined {
  const o = s.objective;
  if (o.kind === 'hunt_elite' && s.turn >= o.maxTurns) return 'turns';
  if (remainingDeck(s) > 0) return undefined;
  if (o.kind === 'loot_chests' && !s.board.some((c) => c.id === o.chestId)) return 'stuck';
  if (o.kind === 'hunt_elite' && !s.board.some((c) => c.elite)) return 'stuck';
  if (o.kind === 'defeat_boss' && !s.board.some((c) => c.type === 'BOSS')) return 'stuck';
  return undefined;
}

/** 결정적 의사난수 (화염룡의 용암화 칸 선택용) */
function hash(n: number): number {
  let x = n | 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return (x ^ (x >>> 16)) >>> 0;
}

/**
 * 턴 정산 파이프라인
 * 지형(용암·고정 가시) → 목표 카드 효과 → 용사 이동 → 떠난 칸 보충 → 가시 토글 →
 * 독 장판·중독·저주받은 검 → 묘비 소환 · 화염룡 용암화 → 승패(목표) 판정
 */
export function applyMove(s: BoardSnapshot, to: number): MoveResult | null {
  const from = s.heroIndex;
  if (to < 0 || to > 8 || !isLegalMove(s, to)) return null;
  const target = s.board[to];
  const hero = { ...s.hero };
  const board = s.board.slice();
  let terrain = s.terrain;
  const progress = { ...s.progress };
  let gold = s.gold;
  let greed = s.greedStacks;
  let slain = s.monstersSlain;
  const events: GameEvent[] = [];

  const hurt = (amount: number, source: 'monster' | 'boss' | 'spikes' | 'poison' | 'venom' | 'lava' | 'curse', useShield = true): number => {
    let absorbed = 0;
    if (useShield && hero.shield > 0) {
      absorbed = Math.min(hero.shield, amount);
      hero.shield -= absorbed;
    }
    const real = amount - absorbed;
    hero.hp -= real;
    events.push({ kind: 'damage', amount: real, source, absorbed });
    return real;
  };
  const spikeHit = (amount: number) => {
    if (hero.spikeGuard) {
      hero.spikeGuard = false;
      events.push({ kind: 'guard' });
    } else hurt(amount, 'spikes');
  };
  const gainGold = (amount: number) => {
    gold += amount;
    events.push({ kind: 'gold', amount });
    if (s.modifier === 'GREED_CURSE' && greed < GREED_CAP) {
      greed += 1;
      events.push({ kind: 'curse', stacks: greed });
    }
  };
  const breakWeapon = () => {
    events.push({ kind: 'weaponBreak', name: hero.weaponName });
    hero.weaponAtk = 0;
    hero.weaponDur = 0;
    hero.weaponName = '';
    hero.weaponSprite = '';
    hero.weaponId = '';
  };
  /** 처치 공통 처리 (전투·폭탄·성수) */
  const onKill = (c: Card) => {
    slain += 1;
    if (c.elite) progress.elites += 1;
    if (c.type === 'BOSS' && (s.objective.kind !== 'defeat_boss' || s.objective.bossId === c.id)) progress.boss = true;
    events.push({ kind: 'kill', boss: c.type === 'BOSS', mimic: c.type === 'MIMIC' });
    if (c.type === 'BOSS') gainGold(BOSS_GOLD_BONUS);
    if (c.type === 'MIMIC') gainGold(c.reward ?? 30);
  };
  /** 카드 효과로 보드의 적에게 피해: 공격력이 그만큼 깎이고 0 이하면 처치 */
  const damageCard = (k: number, amount: number): boolean => {
    const c = board[k];
    if (c.value + greed <= amount) {
      onKill(c);
      board[k] = EMPTY_CARD;
      return true;
    }
    board[k] = { ...c, value: c.value - amount };
    return false;
  };

  // ── 지형: 들어가는 칸의 바닥 효과
  let lavaBoost = 0;
  let usedTorch = false;
  if (terrain[to] === 'lava') {
    hurt(1, 'lava');
    lavaBoost = 2;
    events.push({ kind: 'lavaBoost' });
  }
  if (terrain[to] === 'fixed_spike' && s.fixedOn) spikeHit(2);

  // ── 카드 효과
  switch (target.type) {
    case 'MONSTER':
    case 'BOSS':
    case 'MIMIC': {
      const atk = target.value + greed;
      let dmg = atk;
      const hadWeapon = hero.weaponDur > 0;
      const weaponId = hero.weaponId;
      if (hadWeapon) {
        const bonus = weaponId === 'silver_sword' && (target.undead || target.type === 'MIMIC') ? 2 : 0;
        let watk = hero.weaponAtk + bonus + lavaBoost;
        if (target.pattern === 'PIERCE') watk = Math.floor(watk / 2);
        if (target.pattern === 'ARMORED') watk = Math.max(0, watk - 2);
        dmg = Math.max(0, atk - watk);
        const blocked = atk - dmg;
        if (blocked > 0) events.push({ kind: 'block', amount: blocked });
        hero.weaponDur -= 1;
        if (hero.weaponDur <= 0) breakWeapon();
      }
      const real = dmg > 0 ? hurt(dmg, target.type === 'BOSS' ? 'boss' : 'monster') : 0;
      if (target.pattern === 'POISON' && real > 0) {
        const turns = target.type === 'BOSS' ? 4 : 3;
        if (hero.immune > 0) events.push({ kind: 'immune', turns: hero.immune });
        else {
          hero.poison = Math.max(hero.poison, turns);
          events.push({ kind: 'poisoned', turns });
        }
      }
      if (target.pattern === 'BREAK' && hero.weaponDur > 0) {
        events.push({ kind: 'smash' });
        breakWeapon();
      }
      if (target.pattern === 'CORRODE' && hero.weaponDur > 0) {
        hero.weaponDur -= 1;
        events.push({ kind: 'corrode' });
        if (hero.weaponDur <= 0) breakWeapon();
      }
      if (target.pattern === 'STEAL' && real > 0 && gold > 0) {
        const amount = Math.min(10, gold);
        gold -= amount;
        events.push({ kind: 'steal', amount });
      }
      if (target.pattern === 'BURN' && hero.shield > 0) {
        hero.shield = 0;
        events.push({ kind: 'burn' });
      }
      if (hadWeapon && weaponId === 'vamp_dagger' && hero.hp > 0 && hero.hp < hero.maxHp) {
        hero.hp += 1;
        events.push({ kind: 'lifesteal', amount: 1 });
      }
      onKill(target);
      break;
    }
    case 'WEAPON':
      hero.weaponAtk = target.value;
      hero.weaponDur = target.durability ?? 1;
      hero.weaponName = target.name;
      hero.weaponSprite = target.spriteKey;
      hero.weaponId = target.id;
      events.push({ kind: 'equip', name: target.name });
      break;
    case 'POTION':
      if (hero.poison > 0) {
        hero.poison = 0;
        events.push({ kind: 'cure' });
      }
      if (target.id === 'antidote') {
        hero.immune = POISON_IMMUNE_TURNS;
        events.push({ kind: 'immune', turns: POISON_IMMUNE_TURNS });
      }
      if (target.id === 'regen_potion' && s.modifier !== 'NO_HEALING') hero.regen = 3;
      if (s.modifier === 'NO_HEALING') {
        const before = hero.shield;
        hero.shield = Math.min(SHIELD_CAP, hero.shield + target.value);
        events.push({ kind: 'shield', amount: hero.shield - before });
      } else {
        const before = hero.hp;
        hero.hp = Math.min(hero.maxHp, hero.hp + target.value + s.bonus.potion);
        events.push({ kind: 'heal', amount: hero.hp - before });
      }
      break;
    case 'ARMOR': {
      const before = hero.shield;
      hero.shield = Math.min(SHIELD_CAP, hero.shield + target.value);
      events.push({ kind: 'armor', amount: hero.shield - before });
      if (target.id === 'iron_shield') hero.spikeGuard = true;
      break;
    }
    case 'KEY':
      hero.keys = Math.min(KEY_CAP, hero.keys + 1);
      events.push({ kind: 'key', keys: hero.keys });
      break;
    case 'SPIKES':
      if (target.active) spikeHit(target.value);
      else {
        events.push({ kind: 'spikesSafe' });
        if (s.modifier === 'SPIKE_MAZE') gainGold(15);
      }
      break;
    case 'TREASURE': {
      let opened = false;
      if (target.locked) {
        if (hero.keys > 0) {
          hero.keys -= 1;
          events.push({ kind: 'unlock' });
          gainGold(goldWithBonus(target.value, s.bonus));
          opened = true;
        } else events.push({ kind: 'locked' });
      } else {
        gainGold(goldWithBonus(target.value, s.bonus));
        opened = true;
      }
      if (opened && s.objective.kind === 'loot_chests' && s.objective.chestId === target.id) progress.chests += 1;
      break;
    }
    case 'BOMB': {
      const cells: number[] = [];
      const killed: number[] = [];
      for (const k of ADJ[to]) {
        if (k === from || !isWalkable(terrain[k])) continue;
        const c = board[k];
        if (isHostile(c.type)) {
          cells.push(k);
          if (damageCard(k, BOMB_DAMAGE)) killed.push(k);
        } else if (c.type === 'TREASURE') {
          cells.push(k);
          board[k] = EMPTY_CARD;
        }
      }
      events.push({ kind: 'bomb', cells, killed });
      break;
    }
    case 'HOLY': {
      if (hero.poison > 0) {
        hero.poison = 0;
        events.push({ kind: 'cure' });
      }
      let best = -1;
      for (let k = 0; k < 9; k++) {
        if (k === to || !board[k].undead) continue;
        if (best < 0 || board[k].value > board[best].value) best = k;
      }
      if (best >= 0) events.push({ kind: 'holy', index: best, killed: damageCard(best, target.value) });
      else events.push({ kind: 'holy', index: -1, killed: false });
      break;
    }
    case 'TOOL':
      if (target.id === 'torch') {
        hero.torch = 5;
        usedTorch = true;
        events.push({ kind: 'torch' });
      } else if (target.id === 'shield_bash') {
        hero.shield = Math.min(SHIELD_CAP, hero.shield + target.value);
        events.push({ kind: 'armor', amount: target.value });
        let best = -1;
        for (const k of ADJ[to]) {
          if (k === from || !isHostile(board[k].type)) continue;
          if (best < 0 || board[k].value > board[best].value) best = k;
        }
        if (best >= 0 && hero.shield > 0) {
          const amount = hero.shield;
          events.push({ kind: 'bash', index: best, amount, killed: damageCard(best, amount) });
        } else events.push({ kind: 'bash', index: -1, amount: 0, killed: false });
      } else if (target.id === 'merchant_call') {
        const hp = Math.min(5, Math.floor(gold / target.value), hero.maxHp - hero.hp);
        gold -= hp * target.value;
        hero.hp += hp;
        events.push({ kind: 'trade', hp, gold: hp * target.value });
      }
      break;
    case 'MERCHANT':
      if (gold >= MERCHANT_COST) {
        gold -= MERCHANT_COST;
        const before = hero.hp;
        hero.hp = Math.min(hero.maxHp, hero.hp + 4);
        if (hero.weaponDur > 0) hero.weaponDur += 2;
        events.push({ kind: 'merchant', ok: true });
        events.push({ kind: 'heal', amount: hero.hp - before });
      } else events.push({ kind: 'merchant', ok: false });
      break;
    default:
      break;
  }

  // ── 이동 & 보충
  board[to] = HERO_CARD;
  let deckPos = s.deckPos;
  if (deckPos < s.deck.length) {
    board[from] = s.deck[deckPos++];
    events.push({ kind: 'spawn', index: from });
  } else {
    board[from] = EMPTY_CARD;
  }
  const blocked = terrain[from] === 'crumble' ? from : -1;

  // 가시 토글 (방금 보충된 카드는 드로우된 상태 그대로 유지)
  const toggled: number[] = [];
  for (let i = 0; i < 9; i++) {
    const c = board[i];
    if (i !== from && c.type === 'SPIKES') {
      board[i] = { ...c, active: !c.active };
      toggled.push(i);
    }
  }
  if (toggled.length) events.push({ kind: 'toggleSpikes', indices: toggled });
  if (usedTorch) {
    // 횃불: 토글 뒤에도 보드의 가시는 모두 꺼진 상태
    for (let i = 0; i < 9; i++) if (board[i].type === 'SPIKES' && board[i].active) board[i] = { ...board[i], active: false };
  }

  // ── 턴 종료 효과
  const turn = s.turn + 1;
  if (s.modifier === 'POISON_FLOOR' && turn % 3 === 0 && hero.hp > 0) hurt(1, 'poison', false);
  if (hero.poison > 0 && hero.hp > 0 && target.type !== 'POTION') {
    // 이번 턴에 중독된 경우는 다음 턴부터 피해
    if (!events.some((e) => e.kind === 'poisoned')) {
      hurt(1, 'venom', false);
      hero.poison -= 1;
    }
  }
  if (hero.weaponId === 'cursed_sword' && hero.weaponDur > 0 && hero.hp > 0) hurt(1, 'curse', false);
  if (hero.immune > 0 && target.id !== 'antidote') hero.immune -= 1;
  if (hero.regen > 0 && hero.hp > 0 && target.id !== 'regen_potion') {
    hero.regen -= 1;
    if (hero.hp < hero.maxHp) {
      hero.hp += 1;
      events.push({ kind: 'regen', amount: 1 });
    }
  }
  if (hero.torch > 0 && target.id !== 'torch') hero.torch -= 1;

  // 저주받은 묘비: 3턴마다 인접 칸에 해골 소환 (빈 칸 우선, 없으면 적이 아닌 카드 자리)
  if (turn % 3 === 0) {
    for (let t = 0; t < 9; t++) {
      if (terrain[t] !== 'tombstone') continue;
      const around = ADJ[t].filter((k) => k !== to && isWalkable(terrain[k]));
      const spot = around.find((k) => board[k].type === 'EMPTY') ?? around.find((k) => !isHostile(board[k].type));
      if (spot === undefined) continue;
      board[spot] = makeCard('tomb_skeleton', `tomb${turn}_${t}`);
      events.push({ kind: 'summon', index: spot });
    }
  }
  // 화염룡: 보드에 있는 동안 3턴마다 무작위 칸 하나를 용암으로
  if (turn % 3 === 0 && board.some((c) => c.id === 'dragon')) {
    const cand = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((k) => k !== to && terrain[k] === 'normal');
    if (cand.length) {
      const k = cand[hash(turn * 131 + s.deck.length * 7 + deckPos) % cand.length];
      terrain = terrain.slice();
      terrain[k] = 'lava';
      events.push({ kind: 'lavaSpread', index: k });
    }
  }

  const state: BoardSnapshot = {
    board,
    deck: s.deck,
    deckPos,
    heroIndex: to,
    hero,
    gold,
    turn,
    monstersSlain: slain,
    greedStacks: greed,
    modifier: s.modifier,
    bonus: s.bonus,
    terrain,
    blocked,
    fixedOn: !s.fixedOn,
    objective: s.objective,
    progress,
  };
  let outcome: MoveResult['outcome'] = 'CONTINUE';
  if (hero.hp <= 0) outcome = 'DEAD';
  else if (objectiveMet(state)) {
    outcome = 'VICTORY';
    if (s.objective.kind !== 'clear_all') events.push({ kind: 'objective' });
  } else {
    const fail = objectiveFailed(state);
    if (fail) {
      state.failReason = fail;
      outcome = 'DEAD';
    }
  }
  return { state, from, to, consumed: target, events, outcome };
}

/** FinalScore = HP×100 + Gold×10 + 처치×50 − Undo×50 */
export function computeScore(s: BoardSnapshot, undoCount: number): number {
  return Math.max(0, Math.max(0, s.hero.hp) * 100 + s.gold * 10 + s.monstersSlain * 50 - undoCount * 50);
}
