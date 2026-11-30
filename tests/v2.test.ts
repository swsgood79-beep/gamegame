import { describe, expect, it } from 'vitest';
import { makeCard } from '../src/data/cards';
import type { BoardSnapshot, Card, Objective, TerrainType } from '../src/data/types';
import { applyMove, createInitialState, legalMoves } from '../src/engine/Rules';
import { previewMove } from '../src/engine/Preview';

const N: TerrainType = 'normal';
function st(cards: Record<number, Card>, opts: { terrain?: TerrainType[]; objective?: Objective; deck?: Card[] } = {}): BoardSnapshot {
  const filler = Array.from({ length: 8 }, (_, i) => makeCard('chest', `f${i}`));
  const s = createInitialState([...filler, ...(opts.deck ?? Array.from({ length: 10 }, (_, i) => makeCard('chest', `d${i}`)))], 'NONE', {
    maxHp: 10, terrain: opts.terrain, objective: opts.objective,
  });
  for (const [k, c] of Object.entries(cards)) s.board[Number(k)] = c;
  return s;
}

describe('v2 terrain', () => {
  it('pillar and pit cells cannot be entered and get no card', () => {
    const s = st({}, { terrain: [N, 'pillar', N, N, N, N, N, 'pit', N] });
    expect(legalMoves(s).sort()).toEqual([3, 5]);
    expect(s.board[1].type).toBe('EMPTY');
    expect(applyMove(s, 1)).toBeNull();
  });

  it('hero starts off a blocked center', () => {
    const s = st({}, { terrain: [N, N, N, N, 'pit', N, N, N, N] });
    expect(s.heroIndex).toBe(1);
  });

  it('crumble floor cannot be re-entered on the next turn', () => {
    const s = st({}, { terrain: [N, N, N, N, 'crumble', N, N, N, N] });
    const r = applyMove(s, 1)!;
    expect(r.state.blocked).toBe(4);
    expect(legalMoves(r.state)).not.toContain(4);
  });

  it('lava hurts 1 and boosts the weapon for that fight', () => {
    const s = st({ 1: makeCard('goblin', 'g') }, { terrain: [N, 'lava', N, N, N, N, N, N, N] });
    s.hero.weaponAtk = 2; s.hero.weaponDur = 2;
    const r = applyMove(s, 1)!;
    expect(r.state.hero.hp).toBe(9); // 용암 -1, 고블린 4 - (2+2) = 0
  });

  it('fixed spike floor toggles each turn; iron shield negates one hit', () => {
    const t: TerrainType[] = [N, 'fixed_spike', N, N, N, N, N, N, N];
    const r1 = applyMove(st({}, { terrain: t }), 1)!;
    expect(r1.state.hero.hp).toBe(8);
    const s2 = st({ 3: makeCard('iron_shield', 'i') }, { terrain: t });
    const a = applyMove(s2, 3)!.state; // 방패, 가시 OFF로 토글
    const b = applyMove(a, 4)!.state; // 다시 ON
    const c = applyMove(b, 1)!.state; // ON 가시를 방패가 막음
    expect(c.hero.hp).toBe(10);
  });

  it('tombstone summons a skeleton every 3 turns', () => {
    let s = st({}, { terrain: ['tombstone', N, N, N, N, N, N, N, N] });
    s = applyMove(s, 5)!.state;
    s = applyMove(s, 4)!.state;
    const r = applyMove(s, 5)!;
    expect(r.events.some((e) => e.kind === 'summon')).toBe(true);
  });
});

describe('v2 objectives', () => {
  it('loot chests wins when the target count is opened', () => {
    const s = st({ 1: makeCard('gold_chest', 'g') }, { objective: { kind: 'loot_chests', target: 1, chestId: 'gold_chest' } });
    expect(applyMove(s, 1)!.outcome).toBe('VICTORY');
  });
  it('survive wins at the target turn', () => {
    let s = st({}, { objective: { kind: 'survive_turns', targetTurns: 2 } });
    s = applyMove(s, 1)!.state;
    expect(applyMove(s, 4)!.outcome).toBe('VICTORY');
  });
  it('hunt fails when turns run out', () => {
    const s = st({}, { objective: { kind: 'hunt_elite', target: 1, maxTurns: 1 } });
    s.board[0] = makeCard('elite_goblin', 'e');
    const r = applyMove(s, 1)!;
    expect(r.outcome).toBe('DEAD');
    expect(r.state.failReason).toBe('turns');
  });
  it('defeat boss wins on the named boss', () => {
    const s = st({ 1: makeCard('orc_boss', 'b') }, { objective: { kind: 'defeat_boss', bossId: 'orc_boss' } });
    s.hero.weaponAtk = 8; s.hero.weaponDur = 1;
    expect(applyMove(s, 1)!.outcome).toBe('VICTORY');
  });
});

describe('v2 custom cards', () => {
  it('bomb damages adjacent enemies and destroys treasure', () => {
    const s = st({ 1: makeCard('bomb', 'b'), 0: makeCard('slime', 's'), 2: makeCard('skeleton', 'k') });
    const r = applyMove(s, 1)!;
    expect(r.state.board[0].type).toBe('EMPTY');
    expect(r.state.board[2].value).toBe(2);
    expect(r.state.monstersSlain).toBe(1);
  });
  it('vampire dagger heals 1 per fight', () => {
    const s = st({ 1: makeCard('goblin', 'g') });
    s.hero.hp = 5; s.hero.weaponAtk = 3; s.hero.weaponDur = 2; s.hero.weaponId = 'vamp_dagger';
    expect(applyMove(s, 1)!.state.hero.hp).toBe(5); // -1 피해 +1 흡혈
  });
  it('silver sword gets +2 against undead', () => {
    const s = st({ 1: makeCard('skeleton', 'k') });
    s.hero.weaponAtk = 4; s.hero.weaponDur = 3; s.hero.weaponId = 'silver_sword';
    expect(applyMove(s, 1)!.state.hero.hp).toBe(10);
  });
  it('holy water hits the strongest undead', () => {
    const s = st({ 1: makeCard('holy_water', 'h'), 0: makeCard('skeleton', 'k'), 8: makeCard('slime', 's') });
    const r = applyMove(s, 1)!;
    expect(r.state.board[0].type).toBe('EMPTY');
  });
  it('antidote gives poison immunity', () => {
    let s = st({ 1: makeCard('antidote', 'a'), 4: makeCard('spider', 'x') });
    s.board[4] = s.board[4];
    s = applyMove(s, 1)!.state;
    s.board[4] = makeCard('spider', 'y');
    expect(applyMove(s, 4)!.state.hero.poison).toBe(0);
  });
  it('merchant trades 30G for HP and durability', () => {
    const s = st({ 1: makeCard('merchant', 'm') });
    s.gold = 40; s.hero.hp = 3; s.hero.weaponAtk = 2; s.hero.weaponDur = 1; s.hero.weaponId = 'dagger';
    const r = applyMove(s, 1)!.state;
    expect([r.gold, r.hero.hp, r.hero.weaponDur]).toEqual([10, 7, 3]);
  });
  it('cursed sword drains 1 HP per turn', () => {
    const s = st({ 1: makeCard('cursed_sword', 'c') });
    expect(applyMove(s, 1)!.state.hero.hp).toBe(9);
  });
  it('preview handles new cards', () => {
    const s = st({ 1: makeCard('merchant', 'm') });
    expect(previewMove(s, 1)!.label).toBeTruthy();
  });
});
