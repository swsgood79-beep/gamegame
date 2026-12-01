import { HERO_MAX_HP } from '../data/cards';
import type { BoardSnapshot, Card, GameMode, GamePhase, ModifierId, MoveResult } from '../data/types';
import { applyMove, computeScore, createInitialState, neighborInDir, type Dir, type StartOptions } from './Rules';
import { findBestFirstMove } from './Solver';

export interface GameConfig {
  mode: GameMode;
  stage: number;
  dateYMD: string; // DAILY 모드 날짜
  deck: Card[];
  modifier: ModifierId;
  verified: boolean;
  start?: StartOptions; // 스테이지 모드 직업/대장간 보너스
  initial?: BoardSnapshot; // 던전 원정: 미리 만든 방 배치
}

function cloneSnapshot(s: BoardSnapshot): BoardSnapshot {
  // 카드 객체는 Rules에서 불변으로 다루므로 배열/스탯만 깊은 복사하면 충분하다
  return { ...s, board: s.board.slice(), hero: { ...s.hero } };
}

/** 3x3 보드 상태 머신 + 스냅샷 히스토리(Undo) */
export class GameEngine {
  state: BoardSnapshot;
  phase: GamePhase = 'PLAYER_TURN';
  historyStack: BoardSnapshot[] = [];
  undoCount = 0;
  revived = false;
  /** 판당 무료 UNDO (첫 실수에 광고를 띄우지 않기 위해) */
  freeUndos = 1;
  lastMove: MoveResult | null = null;
  readonly config: GameConfig;

  constructor(config: GameConfig) {
    this.config = config;
    this.state = config.initial ?? createInitialState(config.deck, config.modifier, config.start ?? HERO_MAX_HP);
  }

  get score(): number {
    return computeScore(this.state, this.undoCount);
  }

  canMove(): boolean {
    return this.phase === 'PLAYER_TURN';
  }

  /** 턴 실행: 상태 잠금 → 스냅샷 저장 → 정산. 연출 종료 후 finishTurn() 호출 */
  move(to: number): MoveResult | null {
    if (!this.canMove()) return null;
    const result = applyMove(this.state, to);
    if (!result) return null;
    this.phase = 'ANIMATING';
    this.historyStack.push(cloneSnapshot(this.state));
    this.state = result.state;
    this.lastMove = result;
    return result;
  }

  moveDir(dir: Dir): MoveResult | null {
    const to = neighborInDir(this.state.heroIndex, dir);
    return to < 0 ? null : this.move(to);
  }

  finishTurn(): GamePhase {
    const outcome = this.lastMove?.outcome ?? 'CONTINUE';
    this.phase = outcome === 'DEAD' ? 'GAME_OVER' : outcome === 'VICTORY' ? 'VICTORY' : 'PLAYER_TURN';
    return this.phase;
  }

  canUndo(): boolean {
    return this.historyStack.length > 0 && (this.phase === 'PLAYER_TURN' || this.phase === 'GAME_OVER');
  }

  undo(): boolean {
    const prev = this.historyStack.pop();
    if (!prev) return false;
    this.state = prev;
    this.undoCount += 1;
    this.phase = 'PLAYER_TURN';
    this.lastMove = null;
    return true;
  }

  canRevive(): boolean {
    return this.phase === 'GAME_OVER' && !this.revived;
  }

  /** 부활: 직전 턴으로 복귀 + HP = ceil(maxHp / 2) */
  revive(): boolean {
    if (!this.canRevive()) return false;
    const prev = this.historyStack.pop() ?? this.state;
    const s = cloneSnapshot(prev);
    s.hero.hp = Math.max(s.hero.hp, Math.ceil(s.hero.maxHp / 2));
    this.state = s;
    this.revived = true;
    this.phase = 'PLAYER_TURN';
    this.lastMove = null;
    return true;
  }

  hint(): number {
    if (this.phase !== 'PLAYER_TURN') return -1;
    return findBestFirstMove(this.state);
  }
}
