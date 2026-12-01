import { describe, expect, it } from 'vitest';
import { applyMove } from '../src/engine/Rules';
import { solve } from '../src/engine/Solver';
import {
  afterRoom, applyReward, buildRoom, descend, enterNode, finishRoom, generateFloor, isCombat, MAP_ROWS, newRun, reachable, rewardOptions,
  applyRest, openTreasure, claimTreasure, type RunState,
} from '../src/engine/Run';

describe('roguelike map', () => {
  it('every room is reachable and leads to the boss', () => {
    for (let seed = 1; seed <= 40; seed++) {
      for (let depth = 1; depth <= 4; depth++) {
        const nodes = generateFloor(seed, depth);
        const boss = nodes.find((n) => n.kind === 'boss')!;
        expect(boss.row).toBe(MAP_ROWS);
        for (const n of nodes) {
          if (n.row > 0) expect(nodes.some((a) => a.next.includes(n.id))).toBe(true);
          if (n.kind !== 'boss') expect(n.next.length).toBeGreaterThan(0);
        }
      }
    }
  });
});

/** 솔버로 원정 한 판을 자동 진행: 첫 번째 갈림길, 첫 번째 보상 */
function autoplay(seed: number): { run: RunState; depthReached: number; rooms: number; maxAttempts: number } {
  const run = newRun(seed, { maxHp: 10 });
  let maxAttempts = 0;
  for (let guard = 0; guard < 60 && !run.over; guard++) {
    const opts = reachable(run);
    // 전투 위주로 고르되 체력이 낮으면 휴식 우선
    const pickId = opts.find((id) => run.nodes[id].kind === 'rest' && run.hero.hp < run.hero.maxHp / 2) ?? opts[guard % opts.length];
    const node = enterNode(run, pickId)!;
    if (isCombat(node.kind)) {
      const { state, attempts } = buildRoom(run, node);
      maxAttempts = Math.max(maxAttempts, attempts);
      const r = solve(state, 48, 9000);
      if (!r.win) {
        run.over = 'dead';
        break;
      }
      let s = state;
      for (const to of r.path) s = applyMove(s, to)!.state;
      finishRoom(run, s);
      applyReward(run, rewardOptions(run, node)[0]);
    } else if (node.kind === 'rest') applyRest(run, 'heal');
    else if (node.kind === 'treasure') claimTreasure(run, openTreasure(run, node));
    const next = afterRoom(run, node);
    if (next === 'descend') descend(run);
  }
  return { run, depthReached: run.depth, rooms: run.rooms, maxAttempts };
}

describe('roguelike rooms', () => {
  it('generated combat rooms are always clearable for the current hero', () => {
    for (const seed of [11, 22, 33, 44, 55]) {
      const res = autoplay(seed);
      expect(res.run.over).toBe('win');
    }
  }, 60000);
});
