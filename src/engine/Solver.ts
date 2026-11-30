import type { BoardSnapshot } from '../data/types';
import { applyMove, legalMoves, monstersOnBoard, remainingDeck } from './Rules';

/**
 * 경량 BFS 솔버.
 * 덱 순서와 가시 토글이 모두 결정론적이므로 미래 상태를 정확히 시뮬레이션할 수 있다.
 * 레벨(턴) 단위 BFS + 상태 해시 중복 제거 + 프런티어 폭 제한(빔)으로 노드 수를 MAX_NODES 안에 묶는다.
 */
export const MAX_NODES = 5000;
export const MAX_DEPTH = 14;
/** 시드 검증은 로딩 시 1회만 수행하므로 전체 클리어 경로까지 탐색하도록 예산을 넉넉히 준다. */
export const VERIFY_NODES = 24000;

interface Node {
  s: BoardSnapshot;
  path: number[];
}

/** 탐색 상태 해시: (heroIdx, hp, shield, weaponAtk, weaponDur, deckCursor, greed, boardSignature) */
export function stateKey(s: BoardSnapshot): string {
  let sig = '';
  for (const c of s.board) sig += c.uid + (c.active ? '+' : '') + c.value + ',';
  const h = s.hero;
  const p = s.progress;
  return `${s.heroIndex}|${h.hp}|${h.shield}|${h.weaponId}${h.weaponAtk}|${h.weaponDur}|${h.keys}|${h.poison}|${h.immune}|${h.spikeGuard ? 1 : 0}|${h.regen}|${s.deckPos}|${s.greedStacks}|${s.blocked}|${s.fixedOn ? 1 : 0}|${p.chests}${p.elites}${p.boss ? 1 : 0}|${s.terrain.join('')}|${sig}`;
}

/** 휴리스틱 평가: 체력·방어막·남은 무기 가치 우선, 덱 소진 후에는 남은 몬스터 처치를 유도 */
export function evaluate(s: BoardSnapshot): number {
  const h = s.hero;
  let v = h.hp * 12 + h.shield * 9 - h.poison * 7 + h.keys * 3;
  if (h.weaponDur > 0) v += Math.min(h.weaponAtk, 6) * Math.min(h.weaponDur, 3) * 2.5;
  v += s.gold * 0.02 + s.monstersSlain * 1.5 - s.greedStacks * 6;
  if (h.spikeGuard) v += 4;
  v += h.regen * 8;
  if (h.weaponId === 'cursed_sword' && h.weaponDur > 0) v -= 6;
  // v2.0 승리 목표 진척도
  const o = s.objective;
  if (o.kind === 'clear_all') {
    if (remainingDeck(s) <= 0) v -= monstersOnBoard(s) * 90;
  } else if (o.kind === 'loot_chests') {
    v += s.progress.chests * 40 + h.keys * 6;
  } else if (o.kind === 'hunt_elite') {
    v += s.progress.elites * 45;
  } else if (o.kind === 'defeat_boss') {
    v += s.progress.boss ? 200 : 0;
  }
  return v;
}

export interface SolveResult {
  win: boolean;
  path: number[];
  nodes: number;
  final: BoardSnapshot | null;
}

export function solve(start: BoardSnapshot, width: number, maxNodes: number, maxDepth = Infinity): SolveResult {
  let frontier: Node[] = [{ s: start, path: [] }];
  let nodes = 0;
  let bestAlive: Node | null = null;
  const depthLimit = Math.min(maxDepth, remainingDeck(start) + 24);

  for (let depth = 0; depth < depthLimit && frontier.length && nodes < maxNodes; depth++) {
    const next = new Map<string, Node>();
    let win: Node | null = null;
    for (const node of frontier) {
      for (const to of legalMoves(node.s)) {
        const r = applyMove(node.s, to);
        if (!r) continue;
        nodes++;
        if (r.outcome === 'DEAD') continue;
        const child: Node = { s: r.state, path: node.path.concat(to) };
        if (r.outcome === 'VICTORY') {
          if (!win || r.state.hero.hp > win.s.hero.hp) win = child;
          continue;
        }
        const key = stateKey(r.state);
        if (!next.has(key)) next.set(key, child);
      }
    }
    if (win) return { win: true, path: win.path, nodes, final: win.s };
    const arr = Array.from(next.values());
    if (arr.length > width) {
      arr.sort((a, b) => evaluate(b.s) - evaluate(a.s));
      arr.length = width;
    }
    frontier = arr;
    if (arr.length) bestAlive = arr.reduce((a, b) => (evaluate(b.s) > evaluate(a.s) ? b : a));
  }
  return { win: false, path: bestAlive?.path ?? [], nodes, final: bestAlive?.s ?? null };
}

/** depth 턴 동안 살아남는 경로가 하나라도 있는지 (초기 시드 1차 검증) */
export function canSurvive(start: BoardSnapshot, depth = 12): boolean {
  const width = Math.ceil(MAX_NODES / Math.max(1, depth) / 3);
  let frontier: BoardSnapshot[] = [start];
  let nodes = 0;
  for (let d = 0; d < depth; d++) {
    const next = new Map<string, BoardSnapshot>();
    for (const s of frontier) {
      for (const to of legalMoves(s)) {
        const r = applyMove(s, to);
        if (!r) continue;
        nodes++;
        if (r.outcome === 'VICTORY') return true;
        if (r.outcome === 'DEAD') continue;
        next.set(stateKey(r.state), r.state);
      }
    }
    if (next.size === 0) return false;
    let arr = Array.from(next.values());
    if (arr.length > width) arr = arr.sort((a, b) => evaluate(b) - evaluate(a)).slice(0, width);
    frontier = arr;
    if (nodes > MAX_NODES) return true; // 예산 초과 시 생존 경로가 남아 있으면 통과
  }
  return frontier.length > 0;
}

/** 덱 끝까지 클리어 가능한 경로(증거)를 찾으면 true */
export function canClear(start: BoardSnapshot): boolean {
  return solve(start, 96, VERIFY_NODES).win || solve(start, 240, VERIFY_NODES * 3).win;
}

/**
 * HINT: 현재 상태에서 최선의 첫 이동 칸(0~8)을 반환. 없으면 -1.
 * 클리어 경로가 보이면 그 첫 수, 아니면 가장 오래·건강하게 살아남는 경로의 첫 수.
 */
export function findBestFirstMove(s: BoardSnapshot): number {
  const r = solve(s, 40, MAX_NODES);
  if (r.path.length) return r.path[0];
  // 모든 수가 즉사라면 그나마 덜 아픈 수
  let best = -1;
  let bestHp = -Infinity;
  for (const to of legalMoves(s)) {
    const m = applyMove(s, to);
    if (m && m.state.hero.hp > bestHp) {
      bestHp = m.state.hero.hp;
      best = to;
    }
  }
  return best;
}
