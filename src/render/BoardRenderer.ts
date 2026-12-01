import type { BoardSnapshot, Card, GameEvent, MoveResult, TerrainType } from '../data/types';
import type { SkinDef } from '../data/skins';
import { audio } from '../core/AudioSynth';
import { mulberry32 } from '../core/PRNG';
import { effectiveValue, HERO_CARD, legalMoves } from '../engine/Rules';
import { previewMove, TONE_COLORS, type MovePreview } from '../engine/Preview';
import { isTargetCard } from '../engine/ObjectiveText';
import { CARD_H, CARD_W, drawCardBack, drawCardFace, drawEmptySlot } from './CardArt';
import { clamp01, cutRect, easeInCubic, easeOutBack, easeOutCubic, H, lerp, text, W } from './Draw';
import { drawPngFill, drawSprite, drawSpriteCentered, drawSpriteSized, getPng, hasPng } from './PixelSprites';

export const BOARD_X = 30;
export const BOARD_Y = 190;
export const GAP = 12;
export const BOARD_W = CARD_W * 3 + GAP * 2;
export const BOARD_H = CARD_H * 3 + GAP * 2;

/** 이동 슬라이드 180ms, 팝인 140ms (기획서 3.3) */
export const MOVE_MS = 180;
export const SPAWN_MS = 140;
export const TURN_MS = MOVE_MS + SPAWN_MS + 20;
const IMPACT_MS = 110;

export function cellPos(i: number): { x: number; y: number } {
  return { x: BOARD_X + (i % 3) * (CARD_W + GAP), y: BOARD_Y + Math.floor(i / 3) * (CARD_H + GAP) };
}

export function cellAt(px: number, py: number): number {
  for (let i = 0; i < 9; i++) {
    const p = cellPos(i);
    if (px >= p.x && px < p.x + CARD_W && py >= p.y && py < p.y + CARD_H) return i;
  }
  return -1;
}

interface Floater {
  x: number;
  y: number;
  text: string;
  color: string;
  size: number;
  t: number;
  life: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  g: number;
  t: number;
  life: number;
  color: string;
  size: number;
}

interface Slash {
  x: number;
  y: number;
  t: number;
  life: number;
  big: boolean;
}

interface CutIn {
  t: number;
  card: Card;
}

interface MoveAnim {
  t: number;
  result: MoveResult;
  prev: BoardSnapshot;
  fired: Set<string>;
}

/** 3x3 카드 보드 + 트윈 애니메이션 + 파티클 + 데미지 텍스트 + 화면 흔들림 */
export class BoardRenderer {
  private anim: MoveAnim | null = null;
  private floaters: Floater[] = [];
  private particles: Particle[] = [];
  private shakeMag = 0;
  private heroFlash = 0;
  private heroFlashColor = '#ffffff';
  private hint: { idx: number; t: number } | null = null;
  private tableCache = new Map<string, HTMLCanvasElement>();
  /** 배경 일러스트에서 잘라낸 촛불 불꽃 (애니메이션용) */
  private flame: { cv: HTMLCanvasElement; ax: number; ay: number; w: number; h: number } | null = null;
  private embers: { x: number; y: number; vx: number; vy: number; t: number; life: number }[] = [];
  private time = 0;
  private intro = 0; // 딜 인 연출 (0 → 1)
  private slashes: Slash[] = [];
  private hitStop = 0;
  private cutIn: CutIn | null = null;
  private celebrateT = 0;
  private heartbeatT = 0;
  hoverCell = -1;
  private pvState: BoardSnapshot | null = null;
  private pv = new Map<number, MovePreview>();

  /** 인접 칸별 결과 미리보기 (상태가 바뀔 때만 재계산) */
  previews(s: BoardSnapshot): Map<number, MovePreview> {
    if (this.pvState !== s) {
      this.pvState = s;
      this.pv.clear();
      for (const j of legalMoves(s)) {
        const p = previewMove(s, j);
        if (p) this.pv.set(j, p);
      }
    }
    return this.pv;
  }

  /** 보스 등장 컷인 동안은 입력을 막는다 */
  get blocking(): boolean {
    return this.cutIn !== null && this.cutIn.t < 1100;
  }

  celebrate(): void {
    this.celebrateT = 2600;
  }

  get animating(): boolean {
    return this.anim !== null;
  }

  reset(): void {
    this.anim = null;
    this.hint = null;
    this.floaters = [];
    this.particles = [];
    this.slashes = [];
    this.heroFlash = 0;
    this.cutIn = null;
    this.celebrateT = 0;
    this.hitStop = 0;
  }

  dealIn(): void {
    this.reset();
    this.intro = 0.0001;
  }

  startMove(result: MoveResult, prev: BoardSnapshot): void {
    this.anim = { t: 0, result, prev, fired: new Set() };
    this.hint = null;
    audio.play('slide');
  }

  setHint(idx: number, ms = 3000): void {
    if (idx >= 0) this.hint = { idx, t: ms };
  }

  shake(mag: number): void {
    this.shakeMag = Math.max(this.shakeMag, mag);
  }

  floatText(str: string, x: number, y: number, color: string, size = 20): void {
    // 같은 위치 텍스트는 위로 쌓기
    const stack = this.floaters.filter((f) => Math.abs(f.x - x) < 40 && f.t < 250).length;
    this.floaters.push({ x, y: y - stack * 26, text: str, color, size, t: 0, life: 950 });
  }

  burst(x: number, y: number, colors: string[], n: number, speed = 0.28, g = 0.0009, size = 4): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.4 + Math.random() * 0.8);
      this.particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - speed * 0.6,
        g,
        t: 0,
        life: 450 + Math.random() * 450,
        color: colors[i % colors.length],
        size: size + (Math.random() < 0.3 ? 2 : 0),
      });
    }
  }

  /** dt(ms) 업데이트. 턴 연출이 끝나면 true 반환 */
  update(dt: number): boolean {
    this.time += dt;
    if (this.intro > 0 && this.intro < 1) this.intro = Math.min(1, this.intro + dt / 700);
    this.shakeMag *= Math.pow(0.0025, dt / 1000);
    if (this.shakeMag < 0.3) this.shakeMag = 0;
    this.heroFlash = Math.max(0, this.heroFlash - dt / 260);
    this.heartbeatT -= dt;
    if (this.hint) {
      this.hint.t -= dt;
      if (this.hint.t <= 0) this.hint = null;
    }
    for (const f of this.floaters) f.t += dt;
    this.floaters = this.floaters.filter((f) => f.t < f.life);
    for (const p of this.particles) {
      p.t += dt;
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.particles = this.particles.filter((p) => p.t < p.life);

    for (const sl of this.slashes) sl.t += dt;
    this.slashes = this.slashes.filter((sl) => sl.t < sl.life);
    if (this.cutIn) {
      this.cutIn.t += dt;
      if (this.cutIn.t > 1500) this.cutIn = null;
    }
    if (this.celebrateT > 0) {
      const before = this.celebrateT;
      this.celebrateT -= dt;
      if (Math.floor(before / 280) !== Math.floor(this.celebrateT / 280)) {
        const x = 80 + Math.random() * 380;
        const y = 220 + Math.random() * 360;
        this.burst(x, y, ['#facc15', '#fde68a', '#22c55e', '#38bdf8', '#ef4444', '#a855f7'], 36, 0.42, 0.0006, 4);
        audio.play('firework');
      }
      for (let k = 0; k < 2; k++) {
        this.particles.push({ x: Math.random() * W, y: -10, vx: (Math.random() - 0.5) * 0.08, vy: 0.12 + Math.random() * 0.12, g: 0, t: 0, life: 4000, color: ['#facc15', '#ef4444', '#38bdf8', '#22c55e', '#f472b6'][Math.floor(Math.random() * 5)], size: 5 });
      }
    }

    if (!this.anim) return false;
    const a = this.anim;
    if (this.hitStop > 0) {
      this.hitStop -= dt;
      return false;
    }
    a.t += dt;
    if (a.t >= IMPACT_MS && !a.fired.has('impact')) {
      a.fired.add('impact');
      this.fireImpact(a.result);
    }
    if (a.t >= MOVE_MS + 10 && !a.fired.has('late')) {
      a.fired.add('late');
      this.fireLate(a.result);
    }
    if (a.t >= TURN_MS) {
      this.anim = null;
      return true;
    }
    return false;
  }

  private center(i: number): { x: number; y: number } {
    const p = cellPos(i);
    return { x: p.x + CARD_W / 2, y: p.y + CARD_H / 2 };
  }

  /** 목표 카드 효과 정산 순간의 손맛 연출 */
  private fireImpact(r: MoveResult): void {
    const c = this.center(r.to);
    const consumed = r.consumed;
    const hostile = consumed.type === 'MONSTER' || consumed.type === 'BOSS' || consumed.type === 'MIMIC';
    if (hostile) {
      const big = consumed.type === 'BOSS';
      this.slashes.push({ x: c.x, y: c.y, t: 0, life: big ? 300 : 200, big });
      const dmg = r.events.find((e) => e.kind === 'damage');
      this.hitStop = big ? 110 : dmg && dmg.kind === 'damage' && dmg.amount >= 3 ? 70 : 40;
      audio.play('slash');
    }
    for (const e of r.events) this.fireEvent(e, c, consumed, false);
  }

  /** 턴 종료(보충·독) 연출 */
  private fireLate(r: MoveResult): void {
    const c = this.center(r.to);
    for (const e of r.events) this.fireEvent(e, c, r.consumed, true);
    const spawned = r.state.board[r.from];
    if (spawned && spawned.type === 'BOSS') {
      this.cutIn = { t: 0, card: spawned };
      this.shake(8);
      audio.play('bossAppear');
    }
  }

  private fireEvent(e: GameEvent, c: { x: number; y: number }, consumed: Card, late: boolean): void {
    const isLate = e.kind === 'spawn' || e.kind === 'toggleSpikes' || e.kind === 'summon' || e.kind === 'lavaSpread' || e.kind === 'regen' ||
      (e.kind === 'damage' && (e.source === 'poison' || e.source === 'venom' || e.source === 'curse'));
    if (isLate !== late) return;
    switch (e.kind) {
      case 'damage': {
        if (e.source === 'poison' || e.source === 'venom' || e.source === 'curse') {
          this.floatText(`-${e.amount} ${e.source === 'venom' ? '중독' : e.source === 'curse' ? '저주' : '독'}`, c.x, c.y - 30, e.source === 'curse' ? '#c084fc' : '#a3e635', 18);
          this.burst(c.x, c.y + 40, ['#84cc16', '#3f6212', '#bef264'], 14, 0.15, -0.0002);
          this.heroFlash = 1;
          this.heroFlashColor = '#84cc16';
          this.shake(4);
          audio.play('poison');
          break;
        }
        if (e.absorbed > 0) this.floatText(`방어 ${e.absorbed}`, c.x + 34, c.y - 50, '#7dd3fc', 14);
        if (e.amount > 0) {
          this.floatText(`-${e.amount}`, c.x, c.y - 20, '#ff5a5a', e.amount >= 4 ? 30 : 24);
          this.shake(4 + e.amount * 1.6);
          this.heroFlash = 1;
          this.heroFlashColor = '#ff3b3b';
          this.burst(c.x, c.y, ['#ef4444', '#991b1b', '#fca5a5'], 10 + e.amount * 3);
        }
        audio.play(e.source === 'boss' ? 'bossHit' : e.source === 'spikes' ? 'spikes' : 'hit');
        break;
      }
      case 'poisoned':
        this.floatText(`중독! ${e.turns}턴`, c.x, c.y + 40, '#a3e635', 16);
        this.burst(c.x, c.y + 20, ['#84cc16', '#bef264'], 12, 0.2, -0.0002);
        break;
      case 'cure':
        this.floatText('해독!', c.x - 30, c.y + 40, '#bef264', 15);
        break;
      case 'armor':
        this.floatText(`방어막 +${e.amount}`, c.x, c.y - 20, '#5eead4', 18);
        this.burst(c.x, c.y, ['#14b8a6', '#5eead4', '#ffffff'], 14, 0.2, -0.0002);
        audio.play('shield');
        break;
      case 'key':
        this.floatText(`열쇠 ${e.keys}/3`, c.x, c.y - 30, '#f9a8d4', 18);
        this.burst(c.x, c.y, ['#facc15', '#f472b6'], 10, 0.25, 0.0008);
        audio.play('key');
        break;
      case 'unlock':
        this.floatText('찰칵!', c.x - 20, c.y + 30, '#fde68a', 16);
        audio.play('unlock');
        break;
      case 'locked':
        this.floatText('열쇠가 없다...', c.x, c.y - 30, '#cbd5e1', 15);
        audio.play('denied');
        break;
      case 'smash':
        this.floatText('무기 분쇄!', c.x, c.y + 50, '#fb7185', 16);
        this.shake(10);
        break;
      case 'bomb':
        for (const k of e.cells) {
          const q = this.center(k);
          this.burst(q.x, q.y, ['#f97316', '#facc15', '#ef4444', '#140d09'], 26, 0.45);
        }
        this.burst(c.x, c.y, ['#fde68a', '#f97316'], 30, 0.5);
        this.floatText('콰광!', c.x, c.y - 40, '#fb923c', 26);
        this.shake(14);
        audio.play('bossHit');
        break;
      case 'holy':
        if (e.index >= 0) {
          const q = this.center(e.index);
          this.burst(q.x, q.y, ['#ffffff', '#bae6fd', '#fde68a'], 30, 0.35, -0.0004);
          this.floatText(e.killed ? '정화!' : '-5', q.x, q.y - 30, '#e0f2fe', 20);
        }
        audio.play('heal');
        break;
      case 'merchant':
        this.floatText(e.ok ? '거래 성사 -30G' : '골드 부족', c.x, c.y - 40, e.ok ? '#fde68a' : '#cbd5e1', 16);
        audio.play(e.ok ? 'coin' : 'denied');
        break;
      case 'lavaBoost':
        this.floatText('용암 열기 ATK+2', c.x, c.y + 50, '#fb923c', 14);
        this.burst(c.x, c.y + 60, ['#f97316', '#facc15'], 12, 0.2, -0.0003);
        break;
      case 'bash':
        if (e.index >= 0) {
          const q = this.center(e.index);
          this.burst(q.x, q.y, ['#e2e8f0', '#38bdf8', '#ffffff'], 22, 0.4);
          this.floatText(e.killed ? '강타 처치!' : `강타 -${e.amount}`, q.x, q.y - 30, '#bae6fd', 18);
          this.shake(8);
          audio.play('block');
        }
        break;
      case 'trade':
        this.floatText(e.hp > 0 ? `-${e.gold}G → HP +${e.hp}` : '거래 불가', c.x, c.y - 40, e.hp > 0 ? '#fde68a' : '#cbd5e1', 16);
        audio.play(e.hp > 0 ? 'coin' : 'denied');
        break;
      case 'torch':
        this.floatText('횃불! 가시 OFF', c.x, c.y - 40, '#fdba74', 17);
        this.burst(c.x, c.y - 20, ['#f97316', '#facc15', '#fde68a'], 20, 0.25, -0.0004);
        audio.play('whoosh');
        break;
      case 'steal':
        this.floatText(`-${e.amount}G 도둑!`, c.x + 20, c.y + 30, '#fca5a5', 15);
        audio.play('denied');
        break;
      case 'corrode':
        this.floatText('무기 부식!', c.x, c.y + 50, '#a3e635', 14);
        break;
      case 'burn':
        this.floatText('방어막 소각!', c.x, c.y + 40, '#fb923c', 14);
        this.burst(c.x, c.y + 20, ['#f97316', '#ef4444'], 12, 0.2, -0.0003);
        break;
      case 'regen':
        this.floatText(`재생 +${e.amount}`, c.x - 30, c.y + 10, '#86efac', 15);
        break;
      case 'guard':
        this.floatText('방패로 막음!', c.x, c.y - 40, '#e2e8f0', 16);
        audio.play('block');
        break;
      case 'immune':
        this.floatText(`중독 면역 ${e.turns}턴`, c.x, c.y + 40, '#86efac', 14);
        break;
      case 'lifesteal':
        this.floatText(`흡혈 +${e.amount}`, c.x + 30, c.y + 20, '#f87171', 15);
        break;
      case 'objective':
        this.floatText('목표 달성!', c.x, c.y - 70, '#facc15', 22);
        break;
      case 'block':
        this.floatText(`막기 ${e.amount}`, c.x - 30, c.y - 54, '#e2e8f0', 14);
        this.burst(c.x, c.y - 10, ['#ffffff', '#cbd5e1', '#facc15'], 8, 0.35, 0.0004, 3);
        audio.play('block');
        break;
      case 'kill': {
        const cols = consumed.type === 'BOSS' ? ['#a855f7', '#22c55e', '#facc15'] : ['#22c55e', '#86efac', '#140d09'];
        this.burst(c.x, c.y, cols, e.boss ? 40 : 18, e.boss ? 0.45 : 0.3);
        if (e.boss) {
          this.shake(14);
          this.floatText('BOSS DOWN!', c.x, c.y - 70, '#facc15', 18);
        }
        if (e.mimic) this.floatText('미믹이었다!', c.x, c.y - 70, '#d8b4fe', 16);
        break;
      }
      case 'heal':
        this.floatText(`+${e.amount}`, c.x, c.y - 20, '#4ade80', 24);
        this.burst(c.x, c.y + 20, ['#4ade80', '#bbf7d0', '#fca5a5'], 16, 0.12, -0.0003);
        this.heroFlash = 0.8;
        this.heroFlashColor = '#86efac';
        audio.play('heal');
        break;
      case 'shield':
        this.floatText(`방어막 +${e.amount}`, c.x, c.y - 20, '#7dd3fc', 18);
        this.burst(c.x, c.y, ['#38bdf8', '#bae6fd'], 14, 0.18, -0.0002);
        audio.play('shield');
        break;
      case 'gold':
        this.floatText(`+${e.amount}G`, c.x, c.y - 30, '#facc15', 22);
        this.burst(c.x, c.y, ['#facc15', '#fde68a', '#b45309'], 16, 0.32, 0.0012);
        audio.play('coin');
        break;
      case 'equip':
        this.floatText('장착!', c.x, c.y - 40, '#e2e8f0', 18);
        this.burst(c.x, c.y - 20, ['#ffffff', '#cbd5e1'], 10, 0.3, 0.0005, 3);
        audio.play('equip');
        break;
      case 'weaponBreak':
        this.floatText('무기 파괴!', c.x, c.y + 30, '#fca5a5', 16);
        this.burst(c.x, c.y + 20, ['#94a3b8', '#e2e8f0', '#475569'], 14, 0.35);
        setTimeout(() => audio.play('break'), 60);
        break;
      case 'spikesSafe':
        this.floatText('안전 통과', c.x, c.y - 30, '#cbd5e1', 16);
        audio.play('safe');
        break;
      case 'curse':
        this.floatText(`저주 +1`, c.x + 20, c.y + 40, '#d8b4fe', 14);
        audio.play('curse');
        break;
      case 'spawn':
        audio.play('spawn');
        break;
      case 'summon': {
        const q = this.center(e.index);
        this.burst(q.x, q.y, ['#a855f7', '#581c87', '#e9d5ff'], 24, 0.25, -0.0003);
        this.floatText('해골 소환!', q.x, q.y - 30, '#d8b4fe', 16);
        audio.play('curse');
        break;
      }
      case 'lavaSpread': {
        const q = this.center(e.index);
        this.burst(q.x, q.y, ['#f97316', '#ef4444', '#facc15'], 30, 0.3, -0.0004);
        this.floatText('용암화!', q.x, q.y - 30, '#fb923c', 16);
        this.shake(6);
        audio.play('bossAppear');
        break;
      }
      default:
        break;
    }
  }

  // ───────────────────────── 렌더링 ─────────────────────────

  private tableCanvas(skin: SkinDef): HTMLCanvasElement {
    const usePng = hasPng('table');
    const cacheKey = `${skin.id}|${usePng}`;
    let cv = this.tableCache.get(cacheKey);
    if (cv) return cv;
    if (usePng) {
      // 일러스트 배경 (2배 해상도 캐시). 클래식 외 스킨은 테이블 색조만 스킨 색으로 물들인다
      cv = document.createElement('canvas');
      cv.width = W * 2;
      cv.height = H * 2;
      const c = cv.getContext('2d')!;
      drawPngFill(c, 'table', 0, 0, cv.width, cv.height);
      this.extractFlame(c, cv.width / (getPng('table')?.naturalWidth ?? 768));
      if (skin.id !== 'classic_wood') {
        c.globalCompositeOperation = 'color';
        c.globalAlpha = 0.55;
        c.fillStyle = skin.table[1];
        c.fillRect(0, 0, cv.width, cv.height);
        c.globalCompositeOperation = 'source-over';
        c.globalAlpha = 1;
      }
      this.tableCache.set(cacheKey, cv);
      return cv;
    }
    cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const c = cv.getContext('2d')!;
    const [light, base, dark] = skin.table;
    const rng = mulberry32(7);
    const plank = 56;
    for (let y = 0, row = 0; y < H; y += plank, row++) {
      c.fillStyle = row % 2 ? base : light;
      c.fillRect(0, y, W, plank);
      c.fillStyle = dark;
      c.fillRect(0, y + plank - 4, W, 4);
      c.fillStyle = 'rgba(255,255,255,0.06)';
      c.fillRect(0, y, W, 2);
      // 이음새
      const seam = Math.floor(rng() * 300) + 80 + (row % 2) * 120;
      c.fillStyle = dark;
      c.fillRect(seam, y, 4, plank - 4);
      c.fillRect((seam + 270) % W, y, 4, plank - 4);
      // 나뭇결
      for (let k = 0; k < 14; k++) {
        c.fillStyle = rng() < 0.5 ? 'rgba(0,0,0,0.13)' : 'rgba(255,255,255,0.05)';
        const gx = Math.floor(rng() * W);
        const gy = y + 6 + Math.floor(rng() * (plank - 14));
        c.fillRect(gx, gy, 20 + Math.floor(rng() * 70), 2);
      }
      // 못
      c.fillStyle = '#140d09';
      c.fillRect(seam + 8, y + 8, 4, 4);
      c.fillRect(seam + 8, y + plank - 16, 4, 4);
    }
    // 비네팅
    const vg = c.createRadialGradient(W / 2, H / 2, 200, W / 2, H / 2, 620);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.55)');
    c.fillStyle = vg;
    c.fillRect(0, 0, W, H);
    // 소품: 주사위, 흩어진 금화
    c.imageSmoothingEnabled = false;
    drawSprite(c, 'dice', 502, 132, 3);
    drawSprite(c, 'dice', 512, 760, 3);
    for (const [x, y] of [[6, 300], [14, 330], [508, 420], [500, 446], [8, 640], [512, 606], [10, 748], [470, 768]]) {
      drawSprite(c, 'coin', x, y, 3);
    }
    this.tableCache.set(cacheKey, cv);
    return cv;
  }

  drawTable(ctx: CanvasRenderingContext2D, skin: SkinDef, withCandle = true): void {
    ctx.drawImage(this.tableCanvas(skin), 0, 0, W, H);
    if (!withCandle) return;
    if (hasPng('table')) this.drawLiveFlame(ctx);
    else this.drawCandle(ctx, 4, 116);
  }

  /**
   * 배경 그림(768px 기준)의 촛불 불꽃 영역(x 96~160, y 22~82)에서 불꽃 픽셀만 잘라내고,
   * 배경에서는 같은 줄 왼쪽 벽 색으로 지운다. 이후 매 프레임 흔들리는 불꽃으로 다시 그린다.
   */
  private extractFlame(c: CanvasRenderingContext2D, k: number): void {
    const x0 = Math.round(96 * k);
    const y0 = Math.round(22 * k);
    const w = Math.round(64 * k);
    const h = Math.round(60 * k);
    const src = c.getImageData(x0, y0, w, h);
    const out = new ImageData(w, h);
    const d = src.data;
    const o = out.data;
    let found = 0;
    for (let y = 0; y < h; y++) {
      let wall = [d[y * w * 4], d[y * w * 4 + 1], d[y * w * 4 + 2]];
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (d[i] > 220 && d[i + 1] > 120) {
          o[i] = d[i];
          o[i + 1] = d[i + 1];
          o[i + 2] = d[i + 2];
          o[i + 3] = 255;
          d[i] = wall[0];
          d[i + 1] = wall[1];
          d[i + 2] = wall[2];
          found++;
        } else wall = [d[i], d[i + 1], d[i + 2]];
      }
    }
    if (found < 20) return; // 배경 그림이 바뀌어 불꽃을 못 찾으면 원본 그대로 둔다
    c.putImageData(src, x0, y0);
    const fc = document.createElement('canvas');
    fc.width = w;
    fc.height = h;
    fc.getContext('2d')!.putImageData(out, 0, 0);
    const toLogical = W / c.canvas.width;
    // 불꽃 밑동(심지 위) = 배경 그림 좌표 (127, 82)
    this.flame = { cv: fc, ax: 127 * k * toLogical, ay: 82 * k * toLogical, w: w * toLogical, h: h * toLogical };
  }

  private drawLiveFlame(ctx: CanvasRenderingContext2D): void {
    const f = this.flame;
    if (!f) return;
    const t = this.time / 1000;
    // 여러 주기의 사인을 섞어 불규칙하게 타오르는 느낌 + 가끔 크게 흔들리는 바람
    const n1 = Math.sin(t * 7.1) * 0.5 + Math.sin(t * 13.7) * 0.3 + Math.sin(t * 23.3) * 0.2;
    const n2 = Math.sin(t * 5.3 + 1.7) * 0.6 + Math.sin(t * 17.9) * 0.4;
    const gust = Math.max(0, Math.sin(t * 0.9)) ** 8;
    const sy = 1 + n1 * 0.1 + gust * 0.12;
    const sx = 1 - n1 * 0.05;
    const sway = n2 * 0.1 + gust * Math.sin(t * 9) * 0.18;

    // 따뜻한 빛 (가산 혼합)
    const gx = f.ax;
    const gy = f.ay - f.h * 0.45;
    const r = 70 + n1 * 6 + gust * 8;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(gx, gy, 2, gx, gy, r);
    g.addColorStop(0, `rgba(255,170,60,${0.3 + n1 * 0.05})`);
    g.addColorStop(0.4, 'rgba(255,120,30,0.10)');
    g.addColorStop(1, 'rgba(255,120,30,0)');
    ctx.fillStyle = g;
    ctx.fillRect(gx - r, gy - r, r * 2, r * 2);
    ctx.restore();

    // 불꽃: 밑동을 고정하고 위아래로 늘었다 줄었다 + 좌우로 기울어짐
    const left = ((127 - 96) / 64) * f.w;
    ctx.save();
    ctx.translate(f.ax, f.ay);
    ctx.transform(sx, 0, sway, sy, 0, 0);
    const prev = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(f.cv, -left, -f.h, f.w, f.h);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.1 + Math.max(0, n1) * 0.18;
    ctx.drawImage(f.cv, -left, -f.h, f.w, f.h);
    ctx.imageSmoothingEnabled = prev;
    ctx.restore();

    // 불티: 가끔 위로 피어오르다 사라지는 작은 불씨
    if (Math.random() < 0.035) {
      this.embers.push({ x: f.ax + (Math.random() - 0.5) * 6, y: f.ay - f.h * 0.8, vx: (Math.random() - 0.5) * 0.012, vy: -0.025 - Math.random() * 0.02, t: 0, life: 700 + Math.random() * 500 });
    }
    for (const e of this.embers) {
      e.t += 16;
      e.x += e.vx * 16 + Math.sin((e.t + e.life) / 120) * 0.15;
      e.y += e.vy * 16;
    }
    this.embers = this.embers.filter((e) => e.t < e.life);
    for (const e of this.embers) {
      ctx.globalAlpha = 1 - e.t / e.life;
      ctx.fillStyle = e.t < e.life * 0.4 ? '#fde68a' : '#f97316';
      ctx.fillRect(Math.round(e.x), Math.round(e.y), 2, 2);
    }
    ctx.globalAlpha = 1;
  }

  drawCandle(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    const flick = Math.sin(this.time / 90) + Math.sin(this.time / 37) * 0.5;
    const g = ctx.createRadialGradient(x + 14, y + 6, 2, x + 14, y + 6, 60 + flick * 4);
    g.addColorStop(0, 'rgba(255,200,90,0.35)');
    g.addColorStop(1, 'rgba(255,200,90,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 60, y - 60, 150, 150);
    drawSprite(ctx, 'candle', x, y, 3);
    ctx.fillStyle = flick > 0.6 ? '#fde68a' : '#f97316';
    ctx.fillRect(x + 12 + (flick > 0 ? 3 : 0), y - 3, 3, 3);
  }

  render(ctx: CanvasRenderingContext2D, state: BoardSnapshot, opts: { interactive: boolean; skin: SkinDef; heroSprite: string }): void {
    ctx.save();
    if (this.shakeMag > 0) {
      ctx.translate(Math.round((Math.random() * 2 - 1) * this.shakeMag), Math.round((Math.random() * 2 - 1) * this.shakeMag));
    }

    // 보드 바닥 패널
    cutRect(ctx, BOARD_X - 10, BOARD_Y - 10, BOARD_W + 20, BOARD_H + 20, 'rgba(20,13,9,0.35)', 8);

    const a = this.anim;
    const view = a ? a.result.state : state;
    const p = a ? clamp01(a.t / MOVE_MS) : 1;
    const heroStats = a && a.t < IMPACT_MS ? a.prev.hero : view.hero;

    if (this.room) this.drawRoomWalls(ctx);
    for (let i = 0; i < 9; i++) {
      const pos = cellPos(i);
      const t = view.terrain[i];
      if (this.room) {
        // 방 모드: 돌바닥 먼저, 지형은 그 위에 반투명하게
        if (t !== 'pillar' && t !== 'pit') drawEmptySlot(ctx, pos.x, pos.y);
        ctx.globalAlpha = t === 'pillar' || t === 'pit' ? 1 : 0.5;
        this.drawTerrainFloor(ctx, i, t);
        ctx.globalAlpha = 1;
        continue;
      }
      this.drawTerrainFloor(ctx, i, t);
      if (t !== 'pillar' && t !== 'pit') drawEmptySlot(ctx, pos.x, pos.y);
    }

    for (let i = 0; i < 9; i++) {
      const pos = cellPos(i);
      let card = view.board[i];
      if (a && i === a.result.to) {
        // 소비되는 목표 카드: 축소 + 페이드
        const k = easeInCubic(p);
        const cons = a.result.consumed;
        const hostile = cons.type === 'MONSTER' || cons.type === 'BOSS' || cons.type === 'MIMIC';
        if (k < 1) {
          // 몬스터는 용사 쪽으로 달려드는 돌진 모션
          let ox = 0;
          let oy = 0;
          if (hostile && a.t < IMPACT_MS) {
            const fp = cellPos(a.result.from);
            const lunge = Math.sin((a.t / IMPACT_MS) * Math.PI) * 0.18;
            ox = (fp.x - pos.x) * lunge;
            oy = (fp.y - pos.y) * lunge;
          }
          ctx.save();
          ctx.globalAlpha = hostile && a.t < IMPACT_MS ? 1 : 1 - k;
          const sc = hostile && a.t < IMPACT_MS ? 1.06 : 1 - k * 0.3;
          this.drawCardTransformed(ctx, cons, pos.x + ox, pos.y + oy, sc, sc, view);
          ctx.restore();
        }
        continue;
      }
      if (card.type === 'HERO') continue;
      if (this.intro > 0 && this.intro < 1) {
        const local = clamp01((this.intro * 700 - i * 45) / 260);
        if (local <= 0) continue;
        this.drawCardTransformed(ctx, card, pos.x, pos.y, easeOutBack(local), easeOutBack(local), view);
        continue;
      }
      if (a && i === a.result.from) {
        if (card.type === 'EMPTY') continue;
        const tp = clamp01((a.t - MOVE_MS) / SPAWN_MS);
        if (tp <= 0) continue;
        // 팝인 + 뒷면→앞면 플립
        const s = 0.55 + 0.45 * easeOutBack(tp);
        const flipX = Math.abs(Math.cos(tp * Math.PI));
        if (tp < 0.5) {
          ctx.save();
          ctx.translate(pos.x + CARD_W / 2, pos.y + CARD_H / 2);
          ctx.scale(flipX * s, s);
          drawCardBack(ctx, opts.skin, -CARD_W / 2, -CARD_H / 2);
          ctx.restore();
        } else {
          this.drawCardTransformed(ctx, card, pos.x, pos.y, flipX * s, s, view);
        }
        continue;
      }
      if (a && card.type === 'SPIKES' && a.t > MOVE_MS - 40) {
        const toggled = a.result.events.find((e) => e.kind === 'toggleSpikes');
        if (toggled && toggled.kind === 'toggleSpikes' && toggled.indices.includes(i)) {
          const tp = clamp01((a.t - (MOVE_MS - 40)) / 160);
          const sx = Math.max(0.05, Math.abs(Math.cos(tp * Math.PI)));
          if (tp < 0.5) card = { ...card, active: !card.active };
          this.drawCardTransformed(ctx, card, pos.x, pos.y, sx, 1, view);
          continue;
        }
      } else if (a && card.type === 'SPIKES') {
        card = { ...card, active: !card.active };
      }
      if (card.type === 'EMPTY') continue;
      if (!a && opts.interactive && i === this.hoverCell && legalMoves(view).includes(i)) {
        this.drawCardTransformed(ctx, card, pos.x, pos.y - 6, 1.04, 1.04, view);
        continue;
      }
      this.drawCardTransformed(ctx, card, pos.x, pos.y, 1, 1, view);
    }

    this.drawTerrainTags(ctx, view);
    this.drawTargets(ctx, view);

    // 인접 이동 가능 카드 황금 펄스 테두리
    if (opts.interactive && !a) {
      const pulse = 0.5 + 0.5 * Math.sin(this.time / 160);
      for (const j of legalMoves(view)) {
        const pos = cellPos(j);
        ctx.globalAlpha = 0.45 + pulse * 0.55;
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 4;
        ctx.strokeRect(pos.x - 5, pos.y - 5, CARD_W + 10, CARD_H + 10);
        ctx.strokeStyle = '#fff7cc';
        ctx.lineWidth = 2;
        ctx.strokeRect(pos.x - 8 - pulse * 2, pos.y - 8 - pulse * 2, CARD_W + 16 + pulse * 4, CARD_H + 16 + pulse * 4);
        ctx.globalAlpha = 1;
      }
    }

    // 용사 카드 (슬라이드 트윈)
    {
      const from = a ? cellPos(a.result.from) : cellPos(view.heroIndex);
      const to = a ? cellPos(a.result.to) : from;
      const e = easeOutCubic(p);
      const lift = a ? Math.sin(p * Math.PI) * 0.06 : 0;
      const hx = lerp(from.x, to.x, e);
      const hy = lerp(from.y, to.y, e) - lift * 60;
      const introS = this.intro > 0 && this.intro < 1 ? easeOutBack(clamp01(this.intro * 2)) : 1;
      ctx.save();
      ctx.translate(hx + CARD_W / 2, hy + CARD_H / 2);
      ctx.scale((1 + lift) * introS, (1 + lift) * introS);
      drawCardFace(ctx, HERO_CARD, -CARD_W / 2, -CARD_H / 2, {
        hero: heroStats,
        heroSprite: opts.heroSprite,
        flash: this.heroFlash,
        flashColor: this.heroFlashColor,
      });
      ctx.restore();
    }

    // 결과 미리보기 칩: "밟으면 어떻게 되는지"를 카드 위에 표시
    if (opts.interactive && !a) {
      for (const [j, pv] of this.previews(view)) {
        const pos = cellPos(j);
        const col = TONE_COLORS[pv.tone];
        const blink = pv.tone === 'deadly' && Math.floor(this.time / 220) % 2 === 0;
        ctx.font = '13px "Galmuri11 Bold", "Galmuri11", monospace';
        const tw = Math.min(CARD_W + 4, ctx.measureText(pv.label).width + 22);
        const cx = pos.x + CARD_W / 2;
        const cy = pos.y + 50;
        const lift = j === this.hoverCell ? -6 : 0;
        cutRect(ctx, cx - tw / 2 - 3, cy - 15 + lift, tw + 6, 30, '#140d09', 4);
        cutRect(ctx, cx - tw / 2, cy - 12 + lift, tw, 24, blink ? col.edge : col.bg, 3);
        ctx.fillStyle = col.edge;
        ctx.fillRect(cx - tw / 2 + 3, cy - 12 + lift, tw - 6, 2);
        text(ctx, pv.label, cx, cy + 1 + lift, { size: 13, color: blink ? '#ffffff' : col.fg, align: 'center', font: 'koBold', outlineW: 2, maxWidth: tw - 10 });
        if (pv.tone === 'deadly' || pv.tone === 'danger') {
          ctx.strokeStyle = col.edge;
          ctx.lineWidth = 3;
          ctx.globalAlpha = 0.5 + 0.5 * Math.sin(this.time / 120);
          ctx.strokeRect(pos.x + 2, pos.y + 2, CARD_W - 4, CARD_H - 4);
          ctx.globalAlpha = 1;
        }
      }
    }

    // 힌트: 황금 화살표 + 반짝이는 프레임
    if (this.hint && !a) {
      const pos = cellPos(this.hint.idx);
      const bob = Math.sin(this.time / 120) * 6;
      const blink = Math.floor(this.time / 120) % 2;
      ctx.strokeStyle = blink ? '#fde047' : '#ffffff';
      ctx.lineWidth = 6;
      ctx.strokeRect(pos.x - 3, pos.y - 3, CARD_W + 6, CARD_H + 6);
      for (let k = 0; k < 4; k++) {
        const ang = this.time / 300 + (k * Math.PI) / 2;
        ctx.fillStyle = '#fff7cc';
        ctx.fillRect(pos.x + CARD_W / 2 + Math.cos(ang) * 84 - 3, pos.y + CARD_H / 2 + Math.sin(ang) * 100 - 3, 6, 6);
      }
      drawSpriteCentered(ctx, 'arrow_down', pos.x + CARD_W / 2, pos.y - 2 + bob, 4);
    }

    // 파티클
    for (const pt of this.particles) {
      ctx.globalAlpha = 1 - pt.t / pt.life;
      ctx.fillStyle = pt.color;
      ctx.fillRect(Math.round(pt.x), Math.round(pt.y), pt.size, pt.size);
    }
    ctx.globalAlpha = 1;

    // 베기 이펙트
    for (const sl of this.slashes) {
      const k = sl.t / sl.life;
      const len = (sl.big ? 150 : 110) * easeOutCubic(Math.min(1, k * 2));
      ctx.globalAlpha = 1 - k;
      for (const [dx, col, w] of [[-14, '#fff7cc', sl.big ? 10 : 7], [8, '#ffffff', sl.big ? 6 : 4], [26, '#facc15', 3]] as const) {
        ctx.strokeStyle = col;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(sl.x - len / 2 + dx, sl.y - len / 2 - dx * 0.3);
        ctx.lineTo(sl.x + len / 2 + dx, sl.y + len / 2 - dx * 0.3);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;

    // 플로팅 데미지 텍스트
    for (const f of this.floaters) {
      const k = f.t / f.life;
      const pop = f.t < 120 ? easeOutBack(f.t / 120) : 1;
      ctx.globalAlpha = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      ctx.save();
      ctx.translate(f.x, f.y - easeOutCubic(k) * 50);
      ctx.scale(pop, pop);
      text(ctx, f.text, 0, 0, { size: f.size, color: f.color, align: 'center', outlineW: 3 });
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // 저체력 심장박동 비네팅
    const hp = view.hero.hp;
    if (hp > 0 && hp <= 3) {
      const beat = (this.time % 1000) / 1000;
      const pulse = beat < 0.15 ? beat / 0.15 : beat < 0.3 ? 1 - (beat - 0.15) / 0.15 : 0;
      const inten = (4 - hp) / 3;
      const g = ctx.createRadialGradient(W / 2, H / 2, 260, W / 2, H / 2, 560);
      g.addColorStop(0, 'rgba(180,0,0,0)');
      g.addColorStop(1, `rgba(200,10,10,${0.18 + pulse * 0.32 * inten})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      if (this.heartbeatT <= 0) {
        audio.play('heartbeat');
        this.heartbeatT = 1000;
      }
    }

    if (this.cutIn) this.drawCutIn(ctx, this.cutIn);
  }

  // ───────────────────────── 던전 원정: 방 벽 · 문 ─────────────────────────

  /** null 이면 카드 보드, 값이 있으면 돌벽으로 둘러싼 방 (open = 아래 문 열림) */
  room: { open: boolean; label: string; exitLabel: string } | null = null;

  private drawRoomWalls(ctx: CanvasRenderingContext2D): void {
    const r = this.room!;
    const x0 = BOARD_X - 22;
    const y0 = BOARD_Y - 22;
    const w = BOARD_W + 44;
    const h = BOARD_H + 44;
    // 벽돌 테두리
    ctx.fillStyle = '#140d09';
    ctx.fillRect(x0 - 4, y0 - 4, w + 8, h + 8);
    const bw = 28;
    const bh = 14;
    for (let yy = y0; yy < y0 + h; yy += bh) {
      const row = Math.round((yy - y0) / bh);
      const off = row % 2 ? bw / 2 : 0;
      for (let xx = x0 - off; xx < x0 + w; xx += bw) {
        const inner = yy >= BOARD_Y - 8 && yy < BOARD_Y + BOARD_H + 8 && xx + bw > BOARD_X - 8 && xx < BOARD_X + BOARD_W + 8;
        if (inner) continue;
        const k = ((row * 13 + Math.round(xx) * 7) >>> 0) % 3;
        ctx.fillStyle = ['#3a3330', '#433b37', '#4b423d'][k];
        const cx0 = Math.max(x0, xx);
        const cx1 = Math.min(x0 + w, xx + bw);
        ctx.fillRect(cx0 + 1, yy + 1, cx1 - cx0 - 2, Math.min(bh, y0 + h - yy) - 2);
      }
    }
    // 바닥 가장자리 그림자
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(BOARD_X - 8, BOARD_Y - 8, BOARD_W + 16, BOARD_H + 16);
    // 벽 횃불
    for (const tx of [BOARD_X + 40, BOARD_X + BOARD_W - 40]) {
      const fl = 0.8 + 0.2 * Math.sin(this.time / 90 + tx);
      const g = ctx.createRadialGradient(tx, y0 + 8, 2, tx, y0 + 8, 90 * fl);
      g.addColorStop(0, 'rgba(255,170,60,0.45)');
      g.addColorStop(1, 'rgba(255,140,40,0)');
      ctx.fillStyle = g;
      ctx.fillRect(tx - 90, y0 - 80, 180, 180);
      if (hasPng('torch')) drawSpriteSized(ctx, 'torch', tx, y0 + 6, 30);
    }
    // 위: 들어온 문 / 아래: 나가는 문
    const dx = BOARD_X + BOARD_W / 2 - 46;
    this.door(ctx, dx, y0 - 6, 92, 26, true, r.label, '#a8a29e');
    const open = r.open;
    const pulse = 0.5 + 0.5 * Math.sin(this.time / 160);
    this.door(ctx, dx, y0 + h - 20, 92, 26, open, r.exitLabel, open ? (pulse > 0.5 ? '#86efac' : '#4ade80') : '#fca5a5');
  }

  private door(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, open: boolean, label: string, col: string): void {
    cutRect(ctx, x, y, w, h, '#140d09', 4);
    cutRect(ctx, x + 3, y + 3, w - 6, h - 6, open ? '#0a0705' : '#5c381f', 3);
    if (!open) {
      ctx.fillStyle = '#3b2214';
      for (let k = 1; k < 4; k++) ctx.fillRect(x + (k * w) / 4, y + 3, 3, h - 6);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(x + w / 2 - 3, y + h / 2 - 3, 6, 6);
    }
    text(ctx, label, x + w / 2, y + h / 2 + 1, { size: 11, align: 'center', font: 'koBold', color: col, outlineW: 2 });
  }

  // ───────────────────────── v2.0 지형 ─────────────────────────

  /** 카드 아래 바닥: 돌기둥·구덩이는 칸 전체, 나머지 지형은 카드 둘레로 비치는 테두리 */
  private drawTerrainFloor(ctx: CanvasRenderingContext2D, i: number, t: TerrainType): void {
    const p = cellPos(i);
    if (t === 'pillar') {
      cutRect(ctx, p.x, p.y, CARD_W, CARD_H, '#140d09', 6);
      cutRect(ctx, p.x + 4, p.y + 4, CARD_W - 8, CARD_H - 8, '#57534e', 4);
      for (let row = 0; row < 7; row++) {
        const yy = p.y + 10 + row * 24;
        ctx.fillStyle = '#44403c';
        ctx.fillRect(p.x + 8, yy + 20, CARD_W - 16, 3);
        const off = row % 2 ? 30 : 0;
        for (let xx = p.x + 8 + off; xx < p.x + CARD_W - 12; xx += 60) ctx.fillRect(xx, yy, 3, 20);
      }
      ctx.fillStyle = '#78716c';
      ctx.fillRect(p.x + 8, p.y + 8, CARD_W - 16, 6);
      text(ctx, '돌기둥', p.x + CARD_W / 2, p.y + CARD_H / 2, { size: 15, align: 'center', font: 'koBold', color: '#d6d3d1' });
      return;
    }
    if (t === 'pit') {
      cutRect(ctx, p.x, p.y, CARD_W, CARD_H, '#140d09', 6);
      const g = ctx.createRadialGradient(p.x + CARD_W / 2, p.y + CARD_H / 2, 8, p.x + CARD_W / 2, p.y + CARD_H / 2, 100);
      g.addColorStop(0, '#000000');
      g.addColorStop(0.7, '#1c1410');
      g.addColorStop(1, '#3b2a20');
      ctx.fillStyle = g;
      ctx.fillRect(p.x + 4, p.y + 4, CARD_W - 8, CARD_H - 8);
      text(ctx, '구덩이', p.x + CARD_W / 2, p.y + CARD_H / 2, { size: 15, align: 'center', font: 'koBold', color: '#78716c' });
      return;
    }
    if (t === 'normal') return;
    const pulse = 0.5 + 0.5 * Math.sin(this.time / 220 + i);
    const col = t === 'lava' ? `rgba(249,115,22,${0.55 + pulse * 0.4})` : t === 'fixed_spike' ? 'rgba(239,68,68,0.7)' : t === 'tombstone' ? 'rgba(168,85,247,0.7)' : 'rgba(168,162,158,0.8)';
    ctx.fillStyle = col;
    ctx.fillRect(p.x - 6, p.y - 6, CARD_W + 12, CARD_H + 12);
    if (t === 'crumble') {
      ctx.fillStyle = '#44403c';
      for (let k = 0; k < 6; k++) ctx.fillRect(p.x - 6 + k * 28, p.y - 6 + ((k * 37) % 17), 14, 3);
    }
  }

  /** 승리 목표 대상 카드(정예·목표 상자·목표 보스)에 금색 테두리와 '목표' 리본 */
  private drawTargets(ctx: CanvasRenderingContext2D, s: BoardSnapshot): void {
    if (s.objective.kind === 'clear_all') return;
    const pulse = 0.5 + 0.5 * Math.sin(this.time / 180);
    for (let i = 0; i < 9; i++) {
      if (!isTargetCard(s.board[i], s.objective)) continue;
      const p = cellPos(i);
      ctx.globalAlpha = 0.6 + pulse * 0.4;
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 4;
      ctx.setLineDash([10, 6]);
      ctx.strokeRect(p.x + 2, p.y + 2, CARD_W - 4, CARD_H - 4);
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      const rx = p.x + CARD_W / 2 - 30;
      const ry = p.y - 12;
      cutRect(ctx, rx, ry, 60, 22, '#140d09', 3);
      cutRect(ctx, rx + 2, ry + 2, 56, 18, pulse > 0.5 ? '#facc15' : '#eab308', 2);
      text(ctx, '목표', rx + 30, ry + 11, { size: 12, align: 'center', font: 'koBold', color: '#140d09', outline: null });
    }
  }

  /** 카드 위에 지형 표식(오른쪽 위 원형 배지)과 붕괴로 막힌 칸 표시 */
  private drawTerrainTags(ctx: CanvasRenderingContext2D, s: BoardSnapshot): void {
    for (let i = 0; i < 9; i++) {
      const t = s.terrain[i];
      if (t === 'normal' || t === 'pillar' || t === 'pit') continue;
      const p = cellPos(i);
      const cx = p.x + CARD_W - 2;
      const cy = p.y + 2;
      const bg = t === 'lava' ? '#9a3412' : t === 'fixed_spike' ? (s.fixedOn ? '#991b1b' : '#57534e') : t === 'tombstone' ? '#581c87' : '#44403c';
      ctx.fillStyle = '#140d09';
      ctx.beginPath();
      ctx.arc(cx, cy, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(cx, cy, 14, 0, Math.PI * 2);
      ctx.fill();
      const icon = t === 'lava' ? 'flame_px' : t === 'fixed_spike' ? (s.fixedOn ? 'spikes_on' : 'spikes_off') : t === 'tombstone' ? 'tomb' : 'crack_px';
      if (icon.startsWith('spikes')) drawSpriteSized(ctx, icon, cx, cy, 22);
      else drawSpriteCentered(ctx, icon, cx, cy, 2);
      if (t === 'tombstone') {
        const left = 3 - (s.turn % 3);
        text(ctx, String(left), cx + 12, cy + 12, { size: 9, font: 'en', color: '#e9d5ff', outlineW: 2 });
      }
    }
    if (s.blocked >= 0) {
      const p = cellPos(s.blocked);
      ctx.fillStyle = 'rgba(20,13,9,0.55)';
      ctx.fillRect(p.x, p.y, CARD_W, CARD_H);
      ctx.strokeStyle = '#a8a29e';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(p.x + 30, p.y + 40);
      ctx.lineTo(p.x + 70, p.y + 90);
      ctx.lineTo(p.x + 60, p.y + 120);
      ctx.lineTo(p.x + 120, p.y + 150);
      ctx.stroke();
      text(ctx, '붕괴 중', p.x + CARD_W / 2, p.y + CARD_H / 2, { size: 15, align: 'center', font: 'koBold', color: '#e7e5e4' });
    }
  }

  private drawCutIn(ctx: CanvasRenderingContext2D, ci: CutIn): void {
    const t = ci.t;
    const inK = easeOutCubic(clamp01(t / 260));
    const outK = t > 1150 ? easeInCubic(clamp01((t - 1150) / 350)) : 0;
    const bandH = 220 * inK * (1 - outK);
    const cy = 480;
    ctx.fillStyle = `rgba(0,0,0,${0.5 * (1 - outK)})`;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#140d09';
    ctx.fillRect(0, cy - bandH / 2 - 6, W, bandH + 12);
    ctx.fillStyle = '#881337';
    ctx.fillRect(0, cy - bandH / 2, W, bandH);
    ctx.fillStyle = '#e11d48';
    ctx.fillRect(0, cy - bandH / 2, W, 6);
    // 경고 줄무늬
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    for (let x = -40 + ((t / 4) % 40); x < W; x += 40) ctx.fillRect(x, cy - bandH / 2 + 10, 18, bandH - 20);
    if (bandH < 120) return;
    const slide = (1 - inK) * -300 + outK * 600;
    drawSpriteCentered(ctx, ci.card.spriteKey, 130 + slide, cy, 9);
    const def = ci.card;
    text(ctx, 'BOSS 등장!', 330 - slide * 0.5, cy - 54, { size: 26, color: '#facc15', align: 'center', outlineW: 4 });
    text(ctx, def.name, 330 - slide * 0.5, cy - 6, { size: 24, color: '#ffffff', align: 'center', font: 'koBold' });
    const pat = def.pattern === 'POISON' ? '피격 시 중독' : def.pattern === 'BREAK' ? '전투 후 무기 파괴' : '처치 시 +50G';
    text(ctx, `ATK ${def.value} · ${pat}`, 330 - slide * 0.5, cy + 36, { size: 14, color: '#fecdd3', align: 'center', font: 'ko' });
  }

  private drawCardTransformed(ctx: CanvasRenderingContext2D, card: Card, x: number, y: number, sx: number, sy: number, s: BoardSnapshot): void {
    const opts = { effValue: effectiveValue(card, s), modifier: s.modifier };
    if (sx === 1 && sy === 1) {
      drawCardFace(ctx, card, x, y, opts);
      return;
    }
    ctx.save();
    ctx.translate(x + CARD_W / 2, y + CARD_H / 2);
    ctx.scale(sx, sy);
    drawCardFace(ctx, card, -CARD_W / 2, -CARD_H / 2, opts);
    ctx.restore();
  }
}
