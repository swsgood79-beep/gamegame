import { describe, expect, it } from 'vitest';
import { STAGES, defaultPresets, presetProblem, BAG_CARDS, BAG_MAX_COPIES, bagCards } from '../src/data/campaign';
import { buildCampaignDeck } from '../src/engine/DeckGenerator';
import { createInitialState, legalMoves } from '../src/engine/Rules';
import { solve } from '../src/engine/Solver';

describe('v2 campaign data', () => {
  it('has 4 chapters x 5 stages with valid terrain', () => {
    expect(STAGES.length).toBe(20);
    for (const st of STAGES) {
      expect(st.terrain.length, st.id).toBe(9);
      const s = createInitialState(buildCampaignDeck(st, defaultPresets()[0]), st.modifier ?? 'NONE', { maxHp: 10, terrain: st.terrain, objective: st.objective });
      expect(legalMoves(s).length, st.id).toBeGreaterThan(0);
    }
  });

  it('default presets are legal bags', () => {
    for (const p of defaultPresets()) {
      expect(presetProblem(p)).toBeNull();
      for (const id of bagCards(p)) {
        expect(BAG_CARDS[id]).toBeTruthy();
        expect(bagCards(p).filter((c) => c === id).length).toBeLessThanOrEqual(BAG_MAX_COPIES);
      }
    }
  });

  it('every stage is beatable with the default balanced bag', () => {
    const bag = defaultPresets()[0];
    for (const st of STAGES) {
      const s = createInitialState(buildCampaignDeck(st, bag), st.modifier ?? 'NONE', { maxHp: 10, terrain: st.terrain, objective: st.objective });
      expect(solve(s, 300, 150000).win, st.id).toBe(true);
    }
  }, 300000);
});

import { turnsUntilBoss } from '../src/engine/ObjectiveText';
import { applyMove } from '../src/engine/Rules';
import { stageById } from '../src/data/campaign';

describe('boss countdown', () => {
  it('counts down exactly to the turn the boss is drawn', () => {
    const st = stageById('1-5')!;
    let s = createInitialState(buildCampaignDeck(st, defaultPresets()[0]), 'NONE', { maxHp: 99, terrain: st.terrain, objective: st.objective });
    const first = turnsUntilBoss(s)!.turns;
    // 보스는 덱 마지막 3장 안: (덱 길이 - 첫 보드 8장)번째 이동 전후 2턴 범위
    const last = s.deck.length - 8;
    expect(first).toBeGreaterThanOrEqual(last - 2);
    expect(first).toBeLessThanOrEqual(last);
    for (let t = 1; t <= first; t++) {
      s.hero.hp = 99;
      const r = applyMove(s, legalMoves(s)[0])!;
      s = r.state;
      if (t < first) expect(turnsUntilBoss(s)!.turns).toBe(first - t);
    }
    expect(s.board.some((c) => c.type === 'BOSS')).toBe(true);
  });
});
