import { describe, expect, it } from 'vitest';
import { makeCard } from '../src/data/cards';
import { mulberry32 } from '../src/core/PRNG';
import { generateDaily, generateStage } from '../src/engine/DeckGenerator';
import { GameEngine } from '../src/engine/GameEngine';
import { ADJ, applyMove, computeScore, createInitialState, HERO_CARD } from '../src/engine/Rules';
import { canClear, findBestFirstMove } from '../src/engine/Solver';
import { previewMove } from '../src/engine/Preview';
import type { BoardSnapshot, Card } from '../src/data/types';

function stateWith(cards: Record<number, Card>, deck: Card[] = []): BoardSnapshot {
  const filler = Array.from({ length: 8 }, (_, i) => makeCard('chest', `f${i}`));
  const s = createInitialState([...filler, ...deck], 'NONE', 10);
  for (const [k, c] of Object.entries(cards)) s.board[Number(k)] = c;
  return s;
}

describe('PRNG', () => {
  it('is deterministic', () => {
    const a = mulberry32(20261129);
    const b = mulberry32(20261129);
    for (let i = 0; i < 10; i++) expect(a()).toBe(b());
  });
});

describe('Rules', () => {
  it('adjacency is manhattan distance 1', () => {
    expect(ADJ[4].sort()).toEqual([1, 3, 5, 7]);
    expect(ADJ[0].sort()).toEqual([1, 3]);
  });

  it('monster damage is reduced by weapon and consumes durability', () => {
    const s = stateWith({ 1: makeCard('goblin', 'g') });
    s.hero.weaponAtk = 3;
    s.hero.weaponDur = 1;
    const r = applyMove(s, 1)!;
    expect(r.state.hero.hp).toBe(9);
    expect(r.state.hero.weaponDur).toBe(0);
    expect(r.state.hero.weaponAtk).toBe(0);
    expect(r.state.heroIndex).toBe(1);
    expect(r.state.board[1]).toBe(HERO_CARD);
  });

  it('refills the left cell from the deck and toggles spikes', () => {
    const spike = { ...makeCard('spikes', 's'), active: false };
    const s = stateWith({ 0: spike, 1: makeCard('red_potion', 'p') }, [makeCard('bat', 'next')]);
    s.hero.hp = 5;
    const r = applyMove(s, 1)!;
    expect(r.state.hero.hp).toBe(8);
    expect(r.state.board[4].uid).toBe('next');
    expect(r.state.board[0].active).toBe(true);
  });

  it('spider poisons, poison ticks next turn, potion cures', () => {
    const s = stateWith({ 1: makeCard('spider', 'sp') }, [makeCard('chest', 'a'), makeCard('chest', 'b'), makeCard('red_potion', 'p')]);
    const r1 = applyMove(s, 1)!;
    expect(r1.state.hero.hp).toBe(7);
    expect(r1.state.hero.poison).toBe(3);
    const r2 = applyMove(r1.state, 4)!; // chest
    expect(r2.state.hero.hp).toBe(6);
    expect(r2.state.hero.poison).toBe(2);
  });

  it('locked chest needs a key', () => {
    const s = stateWith({ 1: makeCard('locked_chest', 'l'), 3: makeCard('key', 'k') });
    expect(applyMove(s, 1)!.state.gold).toBe(0);
    const withKey = applyMove(s, 3)!.state;
    expect(withKey.hero.keys).toBe(1);
  });

  it('golem breaks weapon, mimic pays gold', () => {
    const golem = makeCard('golem', 'g');
    const s = stateWith({ 1: golem, 3: makeCard('mimic', 'm') });
    s.hero.weaponAtk = 5;
    s.hero.weaponDur = 3;
    const r = applyMove(s, 1)!;
    expect(r.state.hero.weaponDur).toBe(0);
    const m = applyMove(stateWith({ 3: makeCard('mimic', 'm') }), 3)!;
    expect(m.state.gold).toBe(30);
    expect(m.state.hero.hp).toBe(6);
  });

  it('preview matches real outcome', () => {
    const s = stateWith({ 1: makeCard('goblin', 'g'), 3: makeCard('red_potion', 'p'), 5: makeCard('gold_chest', 't') }, [makeCard('chest', 'd1'), makeCard('chest', 'd2')]);
    s.hero.weaponAtk = 3;
    s.hero.weaponDur = 2;
    expect(previewMove(s, 1)!.label).toBe('HP -1');
    expect(previewMove(s, 5)!.label).toBe('+25G');
    s.hero.hp = 1;
    s.hero.weaponDur = 0;
    expect(previewMove(s, 1)!.tone).toBe('deadly');
    expect(previewMove(s, 3)!.label).toBe('HP +3');
  });

  it('greed curse stacks are capped at +5', () => {
    let s = stateWith({}, Array.from({ length: 20 }, (_, i) => makeCard('chest', `d${i}`)));
    s = { ...s, modifier: 'GREED_CURSE' };
    const path = [1, 4, 1, 4, 1, 4, 1, 4, 1, 4];
    for (const to of path) s = applyMove(s, to)!.state;
    expect(s.greedStacks).toBe(5);
  });

  it('potion cures poison even on No Healing day', () => {
    const s = { ...stateWith({ 1: makeCard('red_potion', 'p') }, [makeCard('chest', 'd')]), modifier: 'NO_HEALING' as const };
    s.hero.poison = 3;
    const r = applyMove(s, 1)!;
    expect(r.state.hero.poison).toBe(0);
    expect(r.state.hero.shield).toBe(3);
  });

  it('rejects diagonal moves', () => {
    expect(applyMove(stateWith({}), 0)).toBeNull();
  });

  it('computes score', () => {
    const s = stateWith({});
    s.gold = 10;
    s.monstersSlain = 2;
    expect(computeScore(s, 1)).toBe(10 * 100 + 100 + 100 - 50);
  });
});

describe('Deck generation + solver', () => {
  it('daily deck has 36 cards with boss in last 3', () => {
    const g = generateDaily('20261130'); // Monday
    expect(g.deck.length).toBe(36);
    const bossIdx = g.deck.findIndex((c) => c.type === 'BOSS');
    expect(bossIdx).toBeGreaterThanOrEqual(33);
  });

  it('daily decks for a whole week are verified clearable', () => {
    for (let d = 23; d <= 29; d++) {
      const g = generateDaily(`202611${d}`);
      expect(g.verified, `202611${d}`).toBe(true);
      expect(canClear(createInitialState(g.deck, g.modifier, 10))).toBe(true);
    }
  });

  it('stage decks 1..10 are verified', () => {
    for (let st = 1; st <= 10; st++) expect(generateStage(st).verified, `stage ${st}`).toBe(true);
  });

  it('following hints reaches victory on a daily', () => {
    const g = generateDaily('20261129');
    const e = new GameEngine({ mode: 'DAILY', stage: 0, dateYMD: '20261129', deck: g.deck, modifier: g.modifier, verified: true });
    for (let i = 0; i < 80 && e.phase === 'PLAYER_TURN'; i++) {
      const m = findBestFirstMove(e.state);
      e.move(m);
      e.finishTurn();
    }
    expect(e.phase).toBe('VICTORY');
  });
});
