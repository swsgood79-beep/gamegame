import { BOSS_GOLD_BONUS, EMPTY_CARD, GREED_CAP, isHostile, KEY_CAP, SHIELD_CAP } from '../data/cards';
import type { BoardSnapshot, Card, GameEvent, HeroStats, MoveResult, RunBonus } from '../data/types';

/** 순수 규칙 모듈 — GameEngine(실제 플레이)과 Solver(탐색)가 동일한 정산 로직을 공유한다. */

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
  weapon?: { atk: number; dur: number; name: string; sprite: string } | null;
  shield?: number;
}

export const NO_BONUS: RunBonus = { potion: 0, goldPct: 0 };

export function freshHero(maxHp: number): HeroStats {
  return { hp: maxHp, maxHp, weaponAtk: 0, weaponDur: 0, weaponName: '', weaponSprite: '', shield: 0, keys: 0, poison: 0 };
}

export function createInitialState(deck: Card[], modifier: BoardSnapshot['modifier'], start: number | StartOptions): BoardSnapshot {
  const o: StartOptions = typeof start === 'number' ? { maxHp: start } : start;
  const board: Card[] = [];
  let pos = 0;
  for (let i = 0; i < 9; i++) {
    if (i === 4) board.push(HERO_CARD);
    else board.push(deck[pos++] ?? EMPTY_CARD);
  }
  const hero = freshHero(o.maxHp);
  if (o.weapon) {
    hero.weaponAtk = o.weapon.atk;
    hero.weaponDur = o.weapon.dur;
    hero.weaponName = o.weapon.name;
    hero.weaponSprite = o.weapon.sprite;
  }
  hero.shield = Math.min(SHIELD_CAP, o.shield ?? 0);
  return {
    board,
    deck,
    deckPos: pos,
    heroIndex: 4,
    hero,
    gold: 0,
    turn: 0,
    monstersSlain: 0,
    greedStacks: 0,
    modifier,
    bonus: o.bonus ?? NO_BONUS,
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

export function isVictory(s: BoardSnapshot): boolean {
  return remainingDeck(s) <= 0 && monstersOnBoard(s) === 0;
}

/**
 * 턴 정산 파이프라인 (기획서 3.3의 4~6단계)
 * 효과 정산 → 용사 이동 → 떠난 칸 보충 → 가시 토글 → 독 장판 → 승패 판정
 */
export function applyMove(s: BoardSnapshot, to: number): MoveResult | null {
  const from = s.heroIndex;
  if (to < 0 || to > 8 || !isAdjacent(from, to)) return null;
  const target = s.board[to];
  const hero = { ...s.hero };
  let gold = s.gold;
  let greed = s.greedStacks;
  let slain = s.monstersSlain;
  const events: GameEvent[] = [];

  const hurt = (amount: number, source: 'monster' | 'boss' | 'spikes' | 'poison' | 'venom', useShield = true): number => {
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
  };

  switch (target.type) {
    case 'MONSTER':
    case 'BOSS':
    case 'MIMIC': {
      const atk = target.value + greed;
      let dmg = atk;
      const hadWeapon = hero.weaponDur > 0;
      if (hadWeapon) {
        dmg = Math.max(0, atk - hero.weaponAtk);
        const blocked = atk - dmg;
        if (blocked > 0) events.push({ kind: 'block', amount: blocked });
        hero.weaponDur -= 1;
        if (hero.weaponDur <= 0) breakWeapon();
      }
      const real = dmg > 0 ? hurt(dmg, target.type === 'BOSS' ? 'boss' : 'monster') : 0;
      if (target.pattern === 'POISON' && real > 0) {
        const turns = target.type === 'BOSS' ? 4 : 3;
        hero.poison = Math.max(hero.poison, turns);
        events.push({ kind: 'poisoned', turns });
      }
      if (target.pattern === 'BREAK' && hero.weaponDur > 0) {
        events.push({ kind: 'smash' });
        breakWeapon();
      }
      slain += 1;
      events.push({ kind: 'kill', boss: target.type === 'BOSS', mimic: target.type === 'MIMIC' });
      if (target.type === 'BOSS') gainGold(BOSS_GOLD_BONUS);
      if (target.type === 'MIMIC') gainGold(target.reward ?? 30);
      break;
    }
    case 'WEAPON':
      hero.weaponAtk = target.value;
      hero.weaponDur = target.durability ?? 1;
      hero.weaponName = target.name;
      hero.weaponSprite = target.spriteKey;
      events.push({ kind: 'equip', name: target.name });
      break;
    case 'POTION':
      if (hero.poison > 0) {
        hero.poison = 0;
        events.push({ kind: 'cure' });
      }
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
      break;
    }
    case 'KEY':
      hero.keys = Math.min(KEY_CAP, hero.keys + 1);
      events.push({ kind: 'key', keys: hero.keys });
      break;
    case 'SPIKES':
      if (target.active) hurt(target.value, 'spikes');
      else {
        events.push({ kind: 'spikesSafe' });
        if (s.modifier === 'SPIKE_MAZE') gainGold(15);
      }
      break;
    case 'TREASURE':
      if (target.locked) {
        if (hero.keys > 0) {
          hero.keys -= 1;
          events.push({ kind: 'unlock' });
          gainGold(goldWithBonus(target.value, s.bonus));
        } else events.push({ kind: 'locked' });
      } else gainGold(goldWithBonus(target.value, s.bonus));
      break;
    default:
      break;
  }

  // 이동 & 보충
  const board = s.board.slice();
  board[to] = HERO_CARD;
  let deckPos = s.deckPos;
  if (deckPos < s.deck.length) {
    board[from] = s.deck[deckPos++];
    events.push({ kind: 'spawn', index: from });
  } else {
    board[from] = EMPTY_CARD;
  }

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

  const turn = s.turn + 1;
  if (s.modifier === 'POISON_FLOOR' && turn % 3 === 0 && hero.hp > 0) hurt(1, 'poison', false);
  if (hero.poison > 0 && hero.hp > 0 && !(target.type === 'POTION')) {
    // 이번 턴에 중독된 경우는 다음 턴부터 피해
    const justPoisoned = events.some((e) => e.kind === 'poisoned');
    if (!justPoisoned) {
      hurt(1, 'venom', false);
      hero.poison -= 1;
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
  };
  const outcome = hero.hp <= 0 ? 'DEAD' : isVictory(state) ? 'VICTORY' : 'CONTINUE';
  return { state, from, to, consumed: target, events, outcome };
}

/** FinalScore = HP×100 + Gold×10 + 처치×50 − Undo×50 */
export function computeScore(s: BoardSnapshot, undoCount: number): number {
  return Math.max(0, Math.max(0, s.hero.hp) * 100 + s.gold * 10 + s.monstersSlain * 50 - undoCount * 50);
}
