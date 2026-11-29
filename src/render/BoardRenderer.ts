import type { BoardSnapshot, Card, GameEvent, MoveResult } from '../data/types';
import type { SkinDef } from '../data/skins';
import { audio } from '../core/AudioSynth';
import { mulberry32 } from '../core/PRNG';
import { ADJ, effectiveValue, HERO_CARD } from '../engine/Rules';
import { CARD_H, CARD_W, drawCardBack, drawCardFace, drawEmptySlot } from './CardArt';
import { clamp01, cutRect, easeInCubic, easeOutBack, easeOutCubic, H, lerp, text, W } from './Draw';
import { drawSprite, drawSpriteCentered } from './PixelSprites';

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
  private time = 0;
  private intro = 0; // 딜 인 연출 (0 → 1)

  get animating(): boolean {
    return this.anim !== null;
  }

  reset(): void {
    this.anim = null;
    this.hint = null;
    this.floaters = [];
    this.particles = [];
    this.heroFlash = 0;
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

    if (!this.anim) return false;
    const a = this.anim;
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
    for (const e of r.events) this.fireEvent(e, c, consumed, false);
  }

  /** 턴 종료(보충·독) 연출 */
  private fireLate(r: MoveResult): void {
    const c = this.center(r.to);
    for (const e of r.events) this.fireEvent(e, c, r.consumed, true);
  }

  private fireEvent(e: GameEvent, c: { x: number; y: number }, consumed: Card, late: boolean): void {
    const isLate = e.kind === 'spawn' || e.kind === 'toggleSpikes' || (e.kind === 'damage' && e.source === 'poison');
    if (isLate !== late) return;
    switch (e.kind) {
      case 'damage': {
        if (e.source === 'poison') {
          this.floatText(`-${e.amount} 독`, c.x, c.y - 30, '#a3e635', 18);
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
      default:
        break;
    }
  }

  // ───────────────────────── 렌더링 ─────────────────────────

  private tableCanvas(skin: SkinDef): HTMLCanvasElement {
    let cv = this.tableCache.get(skin.id);
    if (cv) return cv;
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
    this.tableCache.set(skin.id, cv);
    return cv;
  }

  drawTable(ctx: CanvasRenderingContext2D, skin: SkinDef, withCandle = true): void {
    ctx.drawImage(this.tableCanvas(skin), 0, 0);
    if (withCandle) this.drawCandle(ctx, 4, 116);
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

  render(ctx: CanvasRenderingContext2D, state: BoardSnapshot, opts: { interactive: boolean; skin: SkinDef }): void {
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

    for (let i = 0; i < 9; i++) {
      const pos = cellPos(i);
      drawEmptySlot(ctx, pos.x, pos.y);
    }

    for (let i = 0; i < 9; i++) {
      const pos = cellPos(i);
      let card = view.board[i];
      if (a && i === a.result.to) {
        // 소비되는 목표 카드: 축소 + 페이드
        const k = easeInCubic(p);
        if (k < 1) {
          ctx.save();
          ctx.globalAlpha = 1 - k;
          this.drawCardTransformed(ctx, a.result.consumed, pos.x, pos.y, 1 - k * 0.3, 1 - k * 0.3, view);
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
      this.drawCardTransformed(ctx, card, pos.x, pos.y, 1, 1, view);
    }

    // 인접 이동 가능 카드 황금 펄스 테두리
    if (opts.interactive && !a) {
      const pulse = 0.5 + 0.5 * Math.sin(this.time / 160);
      for (const j of ADJ[view.heroIndex]) {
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
        flash: this.heroFlash,
        flashColor: this.heroFlashColor,
      });
      ctx.restore();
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
