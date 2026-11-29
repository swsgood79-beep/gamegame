import { HERO_MAX_HP } from '../data/cards';
import { MODIFIERS, modifierById, modifierForDay, type ModifierDef } from '../data/modifiers';
import { SKINS, skinById, type SkinDef } from '../data/skins';
import type { GameMode } from '../data/types';
import { audio } from '../core/AudioSynth';
import { IAA_INFO, IAP_INFO, type IAAPlacement, type IAPProduct, type MockMonetization, type MonetizationPresenter } from '../core/Monetization';
import { formatYMD, fromYMD, toYMD } from '../core/PRNG';
import type { SaveManager } from '../core/SaveManager';
import type { GameEngine } from '../engine/GameEngine';
import { remainingDeck } from '../engine/Rules';
import { drawCardBack, drawCardFace } from './CardArt';
import { bevel, clamp01, cutRect, darkInset, easeOutBack, fmtNum, H, OUTLINE, parchmentPanel, text, W, woodPanel } from './Draw';
import { drawSprite, drawSpriteCentered } from './PixelSprites';
import { HERO_CARD } from '../engine/Rules';
import { makeCard } from '../data/cards';

export interface UIActions {
  undo(): void;
  hint(): void;
  retry(): void;
  goMenu(): void;
  toggleMute(): void;
  startDaily(ymd: string): void;
  startStage(stage: number): void;
  nextStage(): void;
  revive(): void;
  share(): void;
  equipSkin(id: string): void;
  purchase(sku: IAPProduct): void;
}

export interface UIContext {
  scene: 'LOADING' | 'MENU' | 'GAME';
  save: SaveManager;
  monet: MockMonetization;
  engine: GameEngine | null;
  mode: GameMode;
  stage: number;
  dateYMD: string;
  today: string;
  skin: SkinDef;
  loadingText: string;
  lastScoreWasBest: boolean;
  actions: UIActions;
}

type Modal =
  | { kind: 'daily'; t: number; year: number; month: number; selected: string; skinPage: number }
  | { kind: 'skins'; t: number }
  | { kind: 'shop'; t: number }
  | { kind: 'help'; t: number }
  | { kind: 'ad'; t: number; placement: IAAPlacement; dur: number; resolve: (ok: boolean) => void; done: boolean }
  | { kind: 'iap'; t: number; sku: IAPProduct; resolve: (ok: boolean) => void }
  | { kind: 'result'; t: number; win: boolean };

interface Hit {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  enabled: boolean;
  onClick: () => void;
}

type BtnColor = 'green' | 'red' | 'blue' | 'gold' | 'purple' | 'wood' | 'grey' | 'teal';

const BTN: Record<BtnColor, { fill: string; light: string; dark: string; text: string }> = {
  green: { fill: '#22c55e', light: '#86efac', dark: '#15803d', text: '#ffffff' },
  red: { fill: '#ef4444', light: '#fca5a5', dark: '#991b1b', text: '#ffffff' },
  blue: { fill: '#3b82f6', light: '#93c5fd', dark: '#1d4ed8', text: '#ffffff' },
  teal: { fill: '#14b8a6', light: '#5eead4', dark: '#0f766e', text: '#ffffff' },
  gold: { fill: '#f59e0b', light: '#fde68a', dark: '#b45309', text: '#ffffff' },
  purple: { fill: '#a855f7', light: '#d8b4fe', dark: '#6b21a8', text: '#ffffff' },
  wood: { fill: '#8b5a2b', light: '#c08a4f', dark: '#5c381f', text: '#fff7e6' },
  grey: { fill: '#6b7280', light: '#9ca3af', dark: '#374151', text: '#d1d5db' },
};

interface BtnOpts {
  label: string;
  sub?: string;
  icon?: string;
  iconScale?: number;
  color?: BtnColor;
  enabled?: boolean;
  size?: number;
  badge?: string;
}

const DAY_NAMES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

/** HUD · 하단 콘솔 · 메뉴 · 데일리 캘린더 · 스킨 갤러리 · 수익화 Mock · 결과 모달 */
export class UIManager implements MonetizationPresenter {
  private hits: Hit[] = [];
  private modals: Modal[] = [];
  private layer = 0;
  private toastMsg: { text: string; t: number } | null = null;
  private time = 0;
  pointer = { x: 0, y: 0, down: false };
  private pressedId: string | null = null;

  constructor(private ctx: UIContext) {}

  // ───────────────────────── 코어 ─────────────────────────

  get modalOpen(): boolean {
    return this.modals.length > 0;
  }

  get topModalKind(): Modal['kind'] | null {
    return this.modals.length ? this.modals[this.modals.length - 1].kind : null;
  }

  update(dt: number): void {
    this.time += dt;
    for (const m of this.modals) m.t += dt;
    if (this.toastMsg) {
      this.toastMsg.t += dt;
      if (this.toastMsg.t > 2200) this.toastMsg = null;
    }
    const top = this.modals[this.modals.length - 1];
    if (top && top.kind === 'ad' && !top.done && top.t >= top.dur) {
      top.done = true;
      audio.play('reward');
      setTimeout(() => {
        this.closeModal(top);
        top.resolve(true);
      }, 250);
    }
  }

  toast(msg: string): void {
    this.toastMsg = { text: msg, t: 0 };
  }

  open(m: Modal): void {
    this.modals.push(m);
  }

  closeModal(m?: Modal): void {
    if (!m) this.modals.pop();
    else this.modals = this.modals.filter((x) => x !== m);
  }

  closeAll(): void {
    for (const m of this.modals) {
      if (m.kind === 'ad' || m.kind === 'iap') m.resolve(false);
    }
    this.modals = [];
  }

  /** ESC / 뒤로가기 */
  back(): boolean {
    const top = this.modals[this.modals.length - 1];
    if (!top) return false;
    if (top.kind === 'ad') return true;
    if (top.kind === 'iap') top.resolve(false);
    if (top.kind === 'result') return true;
    this.closeModal(top);
    return true;
  }

  openDaily(): void {
    const d = fromYMD(this.ctx.today);
    this.open({ kind: 'daily', t: 0, year: d.getFullYear(), month: d.getMonth(), selected: this.ctx.today, skinPage: 0 });
  }
  openSkins(): void {
    this.open({ kind: 'skins', t: 0 });
  }
  openShop(): void {
    this.open({ kind: 'shop', t: 0 });
  }
  openHelp(): void {
    this.open({ kind: 'help', t: 0 });
  }
  openResult(win: boolean): void {
    this.modals = this.modals.filter((m) => m.kind !== 'result');
    this.open({ kind: 'result', t: 0, win });
  }

  presentAd(placement: IAAPlacement, durationMs: number): Promise<boolean> {
    return new Promise((resolve) => this.open({ kind: 'ad', t: 0, placement, dur: durationMs, resolve, done: false }));
  }

  presentPurchase(sku: IAPProduct): Promise<boolean> {
    return new Promise((resolve) => this.open({ kind: 'iap', t: 0, sku, resolve }));
  }

  beginFrame(): void {
    this.hits = [];
    this.layer = 0;
  }

  pointerDown(x: number, y: number): void {
    this.pointer = { x, y, down: true };
    const h = this.hitAt(x, y);
    this.pressedId = h ? h.id : null;
  }

  pointerMove(x: number, y: number): void {
    this.pointer.x = x;
    this.pointer.y = y;
  }

  /** 버튼이 클릭을 소비하면 true */
  pointerUp(x: number, y: number): boolean {
    this.pointer = { x, y, down: false };
    const h = this.hitAt(x, y);
    const pressed = this.pressedId;
    this.pressedId = null;
    if (h && h.id === pressed) {
      if (h.enabled) {
        audio.play('click');
        h.onClick();
      } else audio.play('denied');
      return true;
    }
    return this.modalOpen || (pressed !== null);
  }

  private hitAt(x: number, y: number): Hit | null {
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const h = this.hits[i];
      if (x >= h.x && x < h.x + h.w && y >= h.y && y < h.y + h.h) return h;
    }
    return null;
  }

  private region(id: string, x: number, y: number, w: number, h: number, onClick: () => void, enabled = true): void {
    if (this.layer !== this.modals.length) return;
    this.hits.push({ id, x, y, w, h, enabled, onClick });
  }

  private isPressed(id: string, x: number, y: number, w: number, h: number): boolean {
    const p = this.pointer;
    return p.down && this.pressedId === id && p.x >= x && p.x < x + w && p.y >= y && p.y < y + h;
  }

  /** 16비트 픽셀 버튼 */
  btn(c: CanvasRenderingContext2D, id: string, x: number, y: number, w: number, h: number, o: BtnOpts, onClick: () => void): void {
    const enabled = o.enabled ?? true;
    const col = BTN[enabled ? o.color ?? 'wood' : 'grey'];
    const pressed = this.isPressed(id, x, y, w, h);
    const dy = pressed ? 3 : 0;
    cutRect(c, x, y + 4, w, h - 4, OUTLINE, 5);
    bevel(c, x, y + dy, w, h - 4, { fill: col.fill, light: col.light, dark: col.dark, border: 4, cut: 5 });
    const cx = x + w / 2;
    let ty = y + dy + (h - 4) / 2;
    if (o.icon) {
      const sc = o.iconScale ?? 3;
      if (o.label) {
        drawSpriteCentered(c, o.icon, cx, y + dy + (h - 4) / 2 - 12, sc);
        ty = y + dy + h - 22;
      } else drawSpriteCentered(c, o.icon, cx, ty, sc);
    }
    if (o.label) {
      if (o.sub) {
        text(c, o.label, cx, ty - 9, { size: o.size ?? 14, color: col.text, align: 'center', maxWidth: w - 16 });
        text(c, o.sub, cx, ty + 13, { size: 11, color: '#fff7cc', align: 'center', font: 'ko', maxWidth: w - 16 });
      } else {
        text(c, o.label, cx, ty, { size: o.size ?? 14, color: col.text, align: 'center', maxWidth: w - 16 });
      }
    }
    if (o.badge) {
      const bw = 30;
      cutRect(c, x + w - bw + 4, y - 6 + dy, bw, 18, OUTLINE, 3);
      cutRect(c, x + w - bw + 6, y - 4 + dy, bw - 4, 14, '#ef4444', 2);
      text(c, o.badge, x + w - bw / 2 + 4, y + 3 + dy, { size: 8, font: 'en', align: 'center', outlineW: 1 });
    }
    this.region(id, x, y, w, h, onClick, enabled);
  }

  // ───────────────────────── 메인 진입점 ─────────────────────────

  drawScene(c: CanvasRenderingContext2D): void {
    if (this.ctx.scene === 'GAME') {
      this.drawHUD(c);
      this.drawBanner(c);
      this.drawConsole(c);
    } else if (this.ctx.scene === 'MENU') {
      this.drawMenu(c);
    }
  }

  drawOverlays(c: CanvasRenderingContext2D): void {
    for (let i = 0; i < this.modals.length; i++) {
      this.layer = i + 1;
      const m = this.modals[i];
      c.fillStyle = 'rgba(10,6,4,0.62)';
      c.fillRect(0, 0, W, H);
      const s = m.kind === 'ad' ? 1 : 0.9 + 0.1 * easeOutBack(clamp01(m.t / 220));
      c.save();
      c.translate(W / 2, H / 2);
      c.scale(s, s);
      c.translate(-W / 2, -H / 2);
      switch (m.kind) {
        case 'daily':
          this.drawDaily(c, m);
          break;
        case 'skins':
          this.drawSkins(c);
          break;
        case 'shop':
          this.drawShop(c);
          break;
        case 'help':
          this.drawHelp(c);
          break;
        case 'ad':
          this.drawAd(c, m);
          break;
        case 'iap':
          this.drawIAP(c, m);
          break;
        case 'result':
          this.drawResult(c, m);
          break;
      }
      c.restore();
    }
    this.layer = this.modals.length;
    if (this.ctx.scene === 'LOADING') this.drawLoading(c);
    this.drawToast(c);
  }

  private drawToast(c: CanvasRenderingContext2D): void {
    if (!this.toastMsg) return;
    const t = this.toastMsg.t;
    const a = t < 150 ? t / 150 : t > 1900 ? 1 - (t - 1900) / 300 : 1;
    c.globalAlpha = Math.max(0, a);
    const baseY = this.modalOpen ? H - 34 : 178;
    const y = baseY - (t < 150 ? (1 - t / 150) * 12 : 0);
    const w = Math.min(500, Math.max(200, this.toastMsg.text.length * 15 + 40));
    cutRect(c, W / 2 - w / 2, y - 22, w, 44, OUTLINE, 5);
    cutRect(c, W / 2 - w / 2 + 3, y - 19, w - 6, 38, '#2e1b0f', 4);
    c.fillStyle = '#facc15';
    c.fillRect(W / 2 - w / 2 + 8, y - 17, w - 16, 2);
    text(c, this.toastMsg.text, W / 2, y + 1, { size: 15, color: '#fff7e6', align: 'center', maxWidth: w - 24 });
    c.globalAlpha = 1;
  }

  private drawLoading(c: CanvasRenderingContext2D): void {
    c.fillStyle = 'rgba(10,6,4,0.75)';
    c.fillRect(0, 0, W, H);
    woodPanel(c, 70, 380, 400, 180);
    drawSpriteCentered(c, 'hero', W / 2, 432, 3);
    const dots = '.'.repeat(1 + (Math.floor(this.time / 300) % 3));
    text(c, `던전 생성 중${dots}`, W / 2, 486, { size: 18, align: 'center', color: '#fde68a' });
    text(c, this.ctx.loadingText, W / 2, 518, { size: 12, align: 'center', color: '#d6b48a', font: 'ko' });
  }

  // ───────────────────────── 게임 HUD ─────────────────────────

  private hudPanel(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
    bevel(c, x, y, w, h, { fill: '#3b2214', light: '#7a4b26', dark: '#24140a', border: 3, cut: 5 });
  }

  private drawHUD(c: CanvasRenderingContext2D): void {
    const e = this.ctx.engine;
    if (!e) return;
    const s = e.state;
    c.fillStyle = '#2e1b0f';
    c.fillRect(0, 0, W, 124);
    c.fillStyle = '#4a2c18';
    c.fillRect(0, 118, W, 3);
    c.fillStyle = OUTLINE;
    c.fillRect(0, 121, W, 4);

    // 좌: STAGE / DAILY
    this.hudPanel(c, 8, 8, 156, 52);
    if (this.ctx.mode === 'DAILY') {
      text(c, 'DAILY', 86, 26, { size: 15, align: 'center', color: '#fde68a', font: 'en' });
      text(c, formatYMD(this.ctx.dateYMD, '.'), 86, 45, { size: 10, align: 'center', color: '#d6b48a', font: 'en' });
    } else {
      text(c, `STAGE ${this.ctx.stage}`, 86, 35, { size: 15, align: 'center', color: '#ffffff', font: 'en', maxWidth: 140 });
    }
    // 중: 골드
    this.hudPanel(c, 172, 8, 196, 52);
    drawSprite(c, 'coin', 186, 22, 3);
    text(c, `${fmtNum(s.gold)}g`, 286, 35, { size: 17, align: 'center', color: '#facc15', font: 'en', maxWidth: 140 });
    // 우: SCORE
    this.hudPanel(c, 376, 8, 156, 52);
    text(c, 'SCORE', 454, 24, { size: 9, align: 'center', color: '#d6b48a', font: 'en' });
    text(c, fmtNum(e.score), 454, 44, { size: 15, align: 'center', color: '#ffffff', font: 'en', maxWidth: 140 });

    // HP 바
    drawSprite(c, 'heart', 10, 76, 3);
    const bx = 44;
    const by = 78;
    const segW = 15;
    cutRect(c, bx - 3, by - 3, segW * 10 + 2 * 9 + 6, 26, OUTLINE, 3);
    for (let i = 0; i < HERO_MAX_HP; i++) {
      const x = bx + i * (segW + 2);
      const filled = i < s.hero.hp;
      c.fillStyle = filled ? (s.hero.hp <= 3 && Math.floor(this.time / 250) % 2 ? '#fca5a5' : '#ef4444') : '#3b1a1a';
      c.fillRect(x, by, segW, 20);
      if (filled) {
        c.fillStyle = '#fca5a5';
        c.fillRect(x, by, segW, 4);
        c.fillStyle = '#991b1b';
        c.fillRect(x, by + 16, segW, 4);
      }
    }
    text(c, `${Math.max(0, s.hero.hp)}/${s.hero.maxHp}`, bx + 85, by + 10, { size: 11, align: 'center', font: 'en', outlineW: 2 });
    for (let i = 0; i < s.hero.shield; i++) {
      drawSprite(c, 'shield', bx + i * 20, by + 26, 2);
    }

    // 남은 덱
    drawCardBack(c, this.ctx.skin, 236, 72, 26, 34);
    text(c, `x${remainingDeck(s)}`, 268, 90, { size: 12, font: 'en', color: '#fff7e6' });

    // 아이콘 버튼
    this.btn(c, 'hud-cal', 320, 68, 66, 46, { label: '', icon: 'calendar', iconScale: 3, color: 'wood' }, () => this.openDaily());
    this.btn(c, 'hud-snd', 392, 68, 66, 46, { label: '', icon: this.ctx.save.data.muted ? 'mute' : 'speaker', iconScale: 3, color: 'wood' }, () => this.ctx.actions.toggleMute());
    this.btn(c, 'hud-home', 464, 68, 66, 46, { label: '', icon: 'home', iconScale: 3, color: 'wood' }, () => this.ctx.actions.goMenu());
  }

  private drawBanner(c: CanvasRenderingContext2D): void {
    const e = this.ctx.engine;
    if (!e) return;
    const s = e.state;
    const mod = modifierById(s.modifier);
    const x = 40;
    const y = 128;
    const w = 460;
    const h = 36;
    cutRect(c, x, y, w, h, OUTLINE, 5);
    cutRect(c, x + 3, y + 3, w - 6, h - 6, '#3b2214', 4);
    c.fillStyle = '#fde047';
    c.fillRect(x + 8, y + 5, w - 16, 2);
    drawSpriteCentered(c, mod.icon, x + 24, y + h / 2, 2);
    text(c, mod.name, x + 44, y + h / 2 + 1, { size: 14, color: mod.color, font: 'koBold' });
    if (s.modifier === 'GREED_CURSE' && s.greedStacks > 0) {
      text(c, `+${s.greedStacks}`, x + 150, y + h / 2 + 1, { size: 12, color: '#fdba74', font: 'en' });
    }
    if (s.modifier === 'POISON_FLOOR') {
      const left = 3 - (s.turn % 3);
      text(c, `독 ${left}턴`, x + 140, y + h / 2 + 1, { size: 12, color: '#a3e635', font: 'ko' });
    }
    const wpn = s.hero.weaponDur > 0 ? `${s.hero.weaponName} ATK ${s.hero.weaponAtk} · 내구 ${s.hero.weaponDur}` : '맨손 · 무기 없음';
    text(c, wpn, x + w - 12, y + h / 2 + 1, { size: 13, color: s.hero.weaponDur > 0 ? '#fff7e6' : '#a8a29e', align: 'right', font: 'ko', maxWidth: 240 });
    this.region('banner', x, y, w, h, () => this.toast(`${mod.name}: ${mod.desc}`));
  }

  private drawConsole(c: CanvasRenderingContext2D): void {
    const e = this.ctx.engine;
    if (!e) return;
    woodPanel(c, 8, 786, 524, 168, '#3b2214');
    const free = this.ctx.monet.adFree;
    const canAct = e.phase === 'PLAYER_TURN';
    const bw = 117;
    const xs = [22, 22 + 125, 22 + 250, 22 + 375];
    const y = 804;
    const bh = 92;
    this.btn(c, 'undo', xs[0], y, bw, bh, { label: 'UNDO', icon: 'undo', color: 'blue', enabled: e.canUndo(), badge: free ? undefined : 'AD' }, () => this.ctx.actions.undo());
    this.btn(c, 'hint', xs[1], y, bw, bh, { label: 'HINT', icon: 'bulb', color: 'gold', enabled: canAct, badge: free ? undefined : 'AD' }, () => this.ctx.actions.hint());
    this.btn(c, 'skins', xs[2], y, bw, bh, { label: 'SKINS', icon: 'cards', color: 'purple' }, () => this.openSkins());
    this.btn(c, 'retry', xs[3], y, bw, bh, { label: 'RETRY', icon: 'retry', color: 'green' }, () => this.ctx.actions.retry());
    const s = e.state;
    text(c, `턴 ${s.turn} · 처치 ${s.monstersSlain} · 남은 덱 ${remainingDeck(s)} · UNDO ${e.undoCount}`, W / 2, 922, { size: 13, color: '#fde68a', align: 'center', font: 'ko' });
  }

  // ───────────────────────── 메뉴 ─────────────────────────

  private drawMenu(c: CanvasRenderingContext2D): void {
    const save = this.ctx.save.data;
    const bob = Math.sin(this.time / 300) * 4;
    // 타이틀
    woodPanel(c, 30, 40, 480, 200, '#2e1b0f');
    text(c, '9-GRID', W / 2, 96, { size: 44, color: '#facc15', align: 'center', font: 'en', outlineW: 4, shadow: '#7a4b26' });
    text(c, 'DUNGEON', W / 2, 152, { size: 32, color: '#fde68a', align: 'center', font: 'en', outlineW: 4 });
    text(c, '9칸 던전 덱 퍼즐', W / 2, 204, { size: 22, color: '#fff7e6', align: 'center', font: 'koBold' });

    // 카드 팬
    const sc = 0.78;
    const drawSmall = (fn: () => void, x: number, y: number) => {
      c.save();
      c.translate(x, y);
      c.scale(sc, sc);
      fn();
      c.restore();
    };
    drawSmall(() => drawCardFace(c, makeCard('goblin', 'm1'), 0, 0), 40, 286);
    drawSmall(() => drawCardFace(c, makeCard('red_potion', 'm2'), 0, 0), 382, 286);
    drawSmall(() => drawCardFace(c, HERO_CARD, 0, 0, { hero: { hp: 10, maxHp: 10, weaponAtk: 0, weaponDur: 0, weaponName: '', weaponSprite: '', shield: 0 } }), 211, 262 + bob);

    // 연속 출석 & 최고 점수
    drawSprite(c, 'trophy', 120, 438, 3);
    text(c, `${save.dailyStreak}일 연속`, 166, 452, { size: 16, color: '#facc15', font: 'koBold' });
    text(c, `BEST ${fmtNum(save.bestScore)}`, 166, 474, { size: 11, color: '#fde68a', font: 'en' });
    text(c, `STAGE ${save.highestStage}`, 420, 462, { size: 11, color: '#d6b48a', font: 'en', align: 'center' });

    const today = this.ctx.today;
    const mod = modifierForDay(fromYMD(today).getDay());
    const done = this.ctx.save.isCompleted(today);
    this.btn(c, 'm-daily', 50, 510, 440, 84, { label: 'DAILY CHALLENGE', sub: `${formatYMD(today, '.')} · ${mod.name}${done ? ' · 클리어!' : ''}`, color: 'green', size: 18 }, () => this.openDaily());
    this.btn(c, 'm-stage', 50, 606, 440, 84, { label: 'STAGE MODE', sub: `STAGE ${save.highestStage} 도전`, color: 'blue', size: 18 }, () => this.ctx.actions.startStage(save.highestStage));
    this.btn(c, 'm-skins', 50, 702, 214, 70, { label: 'SKINS', color: 'purple', size: 16 }, () => this.openSkins());
    this.btn(c, 'm-shop', 276, 702, 214, 70, { label: 'SHOP', color: 'gold', size: 16 }, () => this.openShop());
    this.btn(c, 'm-help', 50, 784, 344, 62, { label: '게임 방법', color: 'wood', size: 16 }, () => this.openHelp());
    this.btn(c, 'm-snd', 406, 784, 84, 62, { label: '', icon: save.muted ? 'mute' : 'speaker', color: 'wood' }, () => this.ctx.actions.toggleMute());
    text(c, 'WASD/방향키 · 탭 · 스와이프로 이동', W / 2, 880, { size: 12, color: '#d6b48a', align: 'center', font: 'ko' });
    text(c, 'v1.0 · OFFLINE · NO EMOJI ART', W / 2, 906, { size: 8, color: '#8b6a4a', align: 'center', font: 'en' });
  }

  // ───────────────────────── 데일리 캘린더 모달 ─────────────────────────

  private drawDaily(c: CanvasRenderingContext2D, m: Extract<Modal, { kind: 'daily' }>): void {
    const save = this.ctx.save;
    parchmentPanel(c, 10, 14, 520, 932);

    // 헤더: 횃불 + 타이틀 + 트로피
    for (const tx of [36, 354]) {
      drawSprite(c, 'torch', tx, 40, 4);
      const f = Math.floor(this.time / 110 + tx) % 3;
      c.fillStyle = ['#fde047', '#f97316', '#fff7cc'][f];
      c.fillRect(tx + 12 + (f - 1) * 4, 34 - f * 2, 4, 4);
    }
    text(c, 'DAILY', 210, 66, { size: 30, color: '#facc15', align: 'center', font: 'en', outlineW: 4, shadow: '#b45309' });
    text(c, 'CHALLENGE', 210, 108, { size: 21, color: '#fb923c', align: 'center', font: 'en', outlineW: 4, maxWidth: 240 });
    drawSprite(c, 'trophy', 430, 32, 5);
    text(c, String(save.data.dailyStreak), 460, 54, { size: 16, align: 'center', color: '#fff7cc', font: 'en' });
    text(c, `${save.data.dailyStreak} DAY STREAK!`, 460, 112, { size: 8, align: 'center', color: '#facc15', font: 'en', outlineW: 2 });

    // 캘린더
    darkInset(c, 26, 128, 488, 312);
    text(c, 'Dungeon Calendar', W / 2, 152, { size: 13, align: 'center', font: 'en' });
    text(c, `${m.year}.${String(m.month + 1).padStart(2, '0')}`, W / 2, 174, { size: 10, align: 'center', font: 'en', color: '#d6b48a' });
    const todayD = fromYMD(this.ctx.today);
    const canNext = m.year < todayD.getFullYear() || (m.year === todayD.getFullYear() && m.month < todayD.getMonth());
    this.btn(c, 'cal-prev', 40, 140, 44, 38, { label: '<', color: 'wood', size: 14 }, () => {
      m.month -= 1;
      if (m.month < 0) {
        m.month = 11;
        m.year -= 1;
      }
    });
    this.btn(c, 'cal-next', 456, 140, 44, 38, { label: '>', color: 'wood', size: 14, enabled: canNext }, () => {
      m.month += 1;
      if (m.month > 11) {
        m.month = 0;
        m.year += 1;
      }
    });
    const gx = 38;
    const cw = 62;
    const gap = 4;
    for (let d = 0; d < 7; d++) {
      text(c, DAY_NAMES[d], gx + d * (cw + gap) + cw / 2, 194, { size: 9, align: 'center', font: 'en', color: d === 0 ? '#fca5a5' : '#e7d7bd' });
    }
    const first = new Date(m.year, m.month, 1);
    const days = new Date(m.year, m.month + 1, 0).getDate();
    const offset = first.getDay();
    const ch = 34;
    for (let day = 1; day <= days; day++) {
      const slot = offset + day - 1;
      const col = slot % 7;
      const row = Math.floor(slot / 7);
      const x = gx + col * (cw + gap);
      const y = 206 + row * (ch + 4);
      const ymd = toYMD(new Date(m.year, m.month, day));
      const isToday = ymd === this.ctx.today;
      const future = ymd > this.ctx.today;
      const done = save.isCompleted(ymd);
      const sel = ymd === m.selected;
      cutRect(c, x, y, cw, ch, OUTLINE, 3);
      const fill = done ? '#22c55e' : future ? '#3f2329' : isToday ? '#4c3a66' : '#6b3a3f';
      cutRect(c, x + 2, y + 2, cw - 4, ch - 4, fill, 2);
      if (done) {
        c.fillStyle = '#15803d';
        c.fillRect(x + 2, y + ch - 7, cw - 4, 5);
        drawSpriteCentered(c, 'check', x + cw / 2 + 6, y + ch / 2 + 1, 3);
      }
      if (col === 0 && !done) drawSprite(c, 'orc', x + cw - 20, y + ch - 19, 1);
      text(c, String(day), x + 5, y + 10, { size: 8, font: 'en', color: future ? '#a8a29e' : '#ffffff', outlineW: 1 });
      if (isToday) {
        const glow = 0.5 + 0.5 * Math.sin(this.time / 200);
        c.strokeStyle = glow > 0.5 ? '#5eead4' : '#a855f7';
        c.lineWidth = 3;
        c.strokeRect(x - 1, y - 1, cw + 2, ch + 2);
      }
      if (sel) {
        c.strokeStyle = '#facc15';
        c.lineWidth = 3;
        c.strokeRect(x + 3, y + 3, cw - 6, ch - 6);
      }
      if (!future) this.region(`cal-${ymd}`, x, y, cw, ch, () => (m.selected = ymd));
    }

    // 모디파이어
    const selMod = modifierForDay(fromYMD(m.selected).getDay());
    darkInset(c, 26, 448, 488, 200);
    const isTodaySel = m.selected === this.ctx.today;
    text(c, isTodaySel ? "TODAY'S RULE MODIFIERS" : `RULE · ${formatYMD(m.selected, '.')}`, W / 2, 466, { size: 12, align: 'center', font: 'en' });
    const others = MODIFIERS.filter((x) => x.id !== selMod.id);
    const smallX = [40, 98, 156, 326, 384, 442];
    others.forEach((mod, i) => this.modTile(c, mod, smallX[i], 510, 54, 84, false));
    this.modTile(c, selMod, 216, 498, 108, 116, true);
    text(c, selMod.desc, W / 2, 632, { size: 13, align: 'center', font: 'ko', color: '#fde68a', maxWidth: 460 });

    // 스킨 갤러리
    darkInset(c, 26, 656, 488, 196, '#4a2c18', '#3b2214');
    text(c, 'CARD BACK SKIN GALLERY', W / 2, 678, { size: 12, align: 'center', font: 'en' });
    const perPage = 4;
    const pages = Math.ceil(SKINS.length / perPage);
    const list = SKINS.slice(m.skinPage * perPage, m.skinPage * perPage + perPage);
    list.forEach((sk, i) => this.skinSlot(c, sk, 66 + i * 106, 694, 72, 96, `dsk-${sk.id}`));
    this.btn(c, 'sk-prev', 40, 804, 180, 40, { label: '< PREVIOUS', color: 'teal', size: 11, enabled: m.skinPage > 0 }, () => (m.skinPage -= 1));
    this.btn(c, 'sk-next', 320, 804, 180, 40, { label: 'NEXT >', color: 'green', size: 11, enabled: m.skinPage < pages - 1 }, () => (m.skinPage += 1));

    // 하단 버튼
    const selDone = save.isCompleted(m.selected);
    const past = m.selected < this.ctx.today;
    const locked = past && !save.data.perks.archivePass;
    const label = locked ? 'ARCHIVE PASS' : selDone ? 'REPLAY' : 'START CHALLENGE';
    this.btn(c, 'd-start', 36, 864, 296, 62, { label, color: locked ? 'gold' : 'green', size: 14 }, () => {
      if (locked) {
        void this.ctx.monet.purchaseIAP('grid_archive_pass').then((ok) => ok && this.toast('아카이브 패스 해금!'));
        return;
      }
      this.closeModal(m);
      this.ctx.actions.startDaily(m.selected);
    });
    this.btn(c, 'd-close', 344, 864, 160, 62, { label: 'CLOSE', color: 'red', size: 14 }, () => this.closeModal(m));
  }

  private modTile(c: CanvasRenderingContext2D, mod: ModifierDef, x: number, y: number, w: number, h: number, big: boolean): void {
    bevel(c, x, y, w, h, { fill: big ? '#f5ebd6' : '#e7d7bd', light: '#fff7e6', dark: mod.color, border: big ? 4 : 3, cut: 4 });
    const iy = y + (big ? 50 : 30);
    cutRect(c, x + 6, iy - (big ? 30 : 20), w - 12, big ? 60 : 40, '#4a3a4a', 3);
    drawSpriteCentered(c, mod.icon, x + w / 2, iy, big ? 3 : 2);
    text(c, big ? mod.nameEn : mod.name, x + w / 2, y + h - (big ? 18 : 14), { size: big ? 11 : 10, align: 'center', font: big ? 'en' : 'ko', color: '#2e1b0f', outline: null, maxWidth: w - 8 });
    if (big) {
      // 해골 리본
      cutRect(c, x - 10, y - 14, w + 20, 26, OUTLINE, 3);
      cutRect(c, x - 8, y - 12, w + 16, 22, '#b91c1c', 2);
      c.fillStyle = '#ef4444';
      c.fillRect(x - 8, y - 12, w + 16, 4);
      drawSpriteCentered(c, 'skull', x + w / 2, y - 1, 2);
    }
    this.region(`mod-${mod.id}-${big}`, x, y, w, h, () => this.toast(`${mod.name}: ${mod.desc}`));
  }

  private skinSlot(c: CanvasRenderingContext2D, sk: SkinDef, x: number, y: number, w: number, h: number, id: string): void {
    const save = this.ctx.save.data;
    const unlocked = save.unlockedSkins.includes(sk.id);
    const equipped = save.equippedSkin === sk.id;
    drawCardBack(c, sk, x, y, w, h);
    if (equipped) {
      c.strokeStyle = '#4ade80';
      c.lineWidth = 4;
      c.strokeRect(x - 4, y - 4, w + 8, h + 8);
    }
    if (!unlocked) {
      c.fillStyle = 'rgba(20,13,9,0.45)';
      c.fillRect(x, y, w, h);
      drawSprite(c, 'lock', x + w - 26, y + h - 30, 3);
    }
    if (equipped) {
      cutRect(c, x - 6, y + h - 4, w + 12, 16, OUTLINE, 2);
      cutRect(c, x - 4, y + h - 2, w + 8, 12, '#15803d', 2);
      text(c, 'EQUIPPED', x + w / 2, y + h + 4, { size: 7, align: 'center', font: 'en', outlineW: 1 });
    }
    this.region(id, x - 6, y - 6, w + 12, h + 12, () => {
      if (unlocked) {
        this.ctx.actions.equipSkin(sk.id);
        this.toast(`${sk.name} 장착!`);
      } else {
        void this.ctx.monet.purchaseIAP('grid_retro_skin_bundle').then((ok) => ok && this.toast('레트로 스킨 4종 해금!'));
      }
    });
  }

  // ───────────────────────── 스킨 / 상점 / 도움말 ─────────────────────────

  private modalTitle(c: CanvasRenderingContext2D, en: string, ko: string, y: number): void {
    text(c, en, W / 2, y, { size: 24, color: '#facc15', align: 'center', font: 'en', outlineW: 3 });
    text(c, ko, W / 2, y + 34, { size: 14, color: '#fde68a', align: 'center', font: 'ko' });
  }

  private drawSkins(c: CanvasRenderingContext2D): void {
    woodPanel(c, 24, 110, 492, 740, '#2e1b0f');
    this.modalTitle(c, 'SKINS', '카드 뒷면 & 테이블 테마', 156);
    SKINS.forEach((sk, i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const x = 64 + col * 148;
      const y = 230 + row * 230;
      // 테이블 색 스와치
      cutRect(c, x - 10, y - 10, 120, 186, OUTLINE, 4);
      c.fillStyle = sk.table[1];
      c.fillRect(x - 7, y - 7, 114, 180);
      c.fillStyle = sk.table[2];
      for (let k = 0; k < 4; k++) c.fillRect(x - 7, y + 30 + k * 40, 114, 3);
      this.skinSlot(c, sk, x + 4, y + 4, 92, 124, `sk-${sk.id}`);
      text(c, sk.name, x + 50, y + 156, { size: 12, align: 'center', font: 'ko', color: '#fff7e6', maxWidth: 110 });
    });
    const owned = this.ctx.save.data.perks.retroSkinBundle;
    this.btn(c, 'sk-bundle', 60, 712, 420, 60, { label: owned ? '번들 보유 중' : `레트로 스킨 번들 ${IAP_INFO.grid_retro_skin_bundle.price}`, color: owned ? 'grey' : 'gold', enabled: !owned, size: 16 }, () => {
      void this.ctx.monet.purchaseIAP('grid_retro_skin_bundle').then((ok) => ok && this.toast('레트로 스킨 4종 해금!'));
    });
    this.btn(c, 'sk-close', 170, 782, 200, 56, { label: 'CLOSE', color: 'red' }, () => this.closeModal());
  }

  private drawShop(c: CanvasRenderingContext2D): void {
    woodPanel(c, 24, 170, 492, 620, '#2e1b0f');
    this.modalTitle(c, 'SHOP', '인앱 결제 (웹 Mock)', 216);
    const items: { sku: IAPProduct; icon: string }[] = [
      { sku: 'grid_noads_unlimited_undo', icon: 'undo' },
      { sku: 'grid_retro_skin_bundle', icon: 'cards' },
      { sku: 'grid_archive_pass', icon: 'calendar' },
    ];
    items.forEach((it, i) => {
      const y = 290 + i * 140;
      const info = IAP_INFO[it.sku];
      const owned = this.ctx.monet.owns(it.sku);
      darkInset(c, 44, y, 452, 124, '#4a2c18', '#3b2214');
      cutRect(c, 60, y + 22, 76, 76, OUTLINE, 4);
      c.fillStyle = '#2e1b0f';
      c.fillRect(63, y + 25, 70, 70);
      drawSpriteCentered(c, it.icon, 98, y + 60, 4);
      text(c, info.title, 150, y + 34, { size: 15, font: 'koBold', color: '#fde68a', maxWidth: 330 });
      text(c, info.desc, 150, y + 60, { size: 12, font: 'ko', color: '#e7d7bd', maxWidth: 330 });
      this.btn(c, `buy-${it.sku}`, 340, y + 74, 140, 42, { label: owned ? 'OWNED' : info.price, color: owned ? 'grey' : 'green', enabled: !owned, size: 13 }, () => {
        void this.ctx.monet.purchaseIAP(it.sku).then((ok) => ok && this.toast(`${info.title} 구매 완료!`));
      });
    });
    this.btn(c, 'shop-close', 170, 716, 200, 56, { label: 'CLOSE', color: 'red' }, () => this.closeModal());
  }

  private drawHelp(c: CanvasRenderingContext2D): void {
    woodPanel(c, 20, 80, 500, 800, '#2e1b0f');
    this.modalTitle(c, 'HOW TO PLAY', '게임 방법', 126);
    const lines: [string, string][] = [
      ['hero', '용사는 상하좌우 인접 카드로만 이동 (대각선 X)'],
      ['goblin', '몬스터: 무기 공격력만큼 피해 상쇄, 내구도 -1'],
      ['sword', '무기: 밟으면 즉시 교체 (약한 무기여도 교체!)'],
      ['potion_red', '포션: 체력 회복 (최대 10)'],
      ['spikes_on', '가시: 매 턴 ON/OFF 토글. OFF일 때 안전'],
      ['chest', '보물: 골드 획득 → 점수 x10'],
      ['orc', '보스: 덱 마지막 3장 안에 등장'],
    ];
    lines.forEach(([ic, l], i) => {
      const y = 214 + i * 70;
      cutRect(c, 40, y - 26, 60, 56, OUTLINE, 3);
      c.fillStyle = '#4a2c18';
      c.fillRect(42, y - 24, 56, 52);
      drawSpriteCentered(c, ic, 70, y + 2, 3);
      text(c, l, 112, y + 2, { size: 13, font: 'ko', color: '#fff7e6', maxWidth: 390 });
    });
    text(c, '용사가 떠난 칸엔 덱에서 새 카드가 보충됩니다.', W / 2, 712, { size: 13, align: 'center', font: 'ko', color: '#fde68a' });
    text(c, '덱을 모두 소진하고 몬스터를 전멸시키면 CLEAR!', W / 2, 740, { size: 13, align: 'center', font: 'ko', color: '#fde68a' });
    text(c, '모든 퍼즐은 BFS 솔버로 클리어 가능성이 검증됨', W / 2, 768, { size: 12, align: 'center', font: 'ko', color: '#86efac' });
    this.btn(c, 'help-close', 170, 800, 200, 56, { label: 'OK', color: 'green' }, () => this.closeModal());
  }

  // ───────────────────────── 수익화 Mock ─────────────────────────

  private drawAd(c: CanvasRenderingContext2D, m: Extract<Modal, { kind: 'ad' }>): void {
    c.fillStyle = 'rgba(0,0,0,0.6)';
    c.fillRect(0, 0, W, H);
    parchmentPanel(c, 50, 250, 440, 430);
    text(c, 'REWARDED AD · MOCK', W / 2, 290, { size: 12, align: 'center', font: 'en', color: '#b45309', outline: null });
    // 가짜 광고 아트
    darkInset(c, 80, 310, 380, 200, '#1d4ed8', '#1e3a8a');
    for (let i = 0; i < 6; i++) {
      const sx = 100 + ((i * 70 + this.time / 8) % 360);
      drawSprite(c, 'star', sx, 330 + (i % 2) * 120, 2);
    }
    drawSpriteCentered(c, 'hero', W / 2, 400 + Math.sin(this.time / 120) * 8, 5);
    text(c, '9-GRID PREMIUM', W / 2, 478, { size: 16, align: 'center', font: 'en', color: '#facc15' });
    const info = IAA_INFO[m.placement];
    text(c, `보상: ${info.reward}`, W / 2, 540, { size: 15, align: 'center', font: 'koBold', color: '#2e1b0f', outline: null });
    const k = clamp01(m.t / m.dur);
    cutRect(c, 90, 570, 360, 28, OUTLINE, 3);
    c.fillStyle = '#3b2214';
    c.fillRect(93, 573, 354, 22);
    c.fillStyle = '#22c55e';
    c.fillRect(93, 573, Math.round(354 * k), 22);
    c.fillStyle = '#86efac';
    c.fillRect(93, 573, Math.round(354 * k), 5);
    const left = Math.max(0, (m.dur - m.t) / 1000);
    text(c, m.done ? 'REWARD!' : `${left.toFixed(1)}s`, W / 2, 585, { size: 12, align: 'center', font: 'en' });
    this.btn(c, 'ad-x', 430, 262, 44, 36, { label: 'X', color: 'grey', size: 12 }, () => {
      if (m.done) return;
      this.closeModal(m);
      m.resolve(false);
      this.toast('광고를 끝까지 봐야 보상을 받아요');
    });
    text(c, `${info.title} 보상형 광고`, W / 2, 640, { size: 12, align: 'center', font: 'ko', color: '#7a4b26', outline: null });
  }

  private drawIAP(c: CanvasRenderingContext2D, m: Extract<Modal, { kind: 'iap' }>): void {
    const info = IAP_INFO[m.sku];
    woodPanel(c, 50, 300, 440, 340, '#2e1b0f');
    text(c, 'IN-APP PURCHASE', W / 2, 346, { size: 15, align: 'center', font: 'en', color: '#facc15' });
    text(c, '웹 테스트용 Mock 결제', W / 2, 372, { size: 12, align: 'center', font: 'ko', color: '#d6b48a' });
    text(c, info.title, W / 2, 420, { size: 18, align: 'center', font: 'koBold', color: '#fff7e6', maxWidth: 400 });
    text(c, info.desc, W / 2, 452, { size: 13, align: 'center', font: 'ko', color: '#e7d7bd', maxWidth: 400 });
    text(c, info.price, W / 2, 498, { size: 26, align: 'center', font: 'en', color: '#4ade80' });
    this.btn(c, 'iap-buy', 76, 548, 200, 62, { label: '구매하기', color: 'green', size: 16 }, () => {
      this.closeModal(m);
      audio.play('reward');
      m.resolve(true);
    });
    this.btn(c, 'iap-cancel', 288, 548, 176, 62, { label: '취소', color: 'red', size: 16 }, () => {
      this.closeModal(m);
      m.resolve(false);
    });
  }

  // ───────────────────────── 결과 ─────────────────────────

  private drawResult(c: CanvasRenderingContext2D, m: Extract<Modal, { kind: 'result' }>): void {
    const e = this.ctx.engine;
    if (!e) return;
    const s = e.state;
    woodPanel(c, 34, 190, 472, 600, '#2e1b0f');
    if (m.win) {
      const pulse = 1 + Math.sin(this.time / 180) * 0.04;
      c.save();
      c.translate(W / 2, 250);
      c.scale(pulse, pulse);
      text(c, 'CLEAR!', 0, 0, { size: 42, align: 'center', font: 'en', color: '#facc15', outlineW: 4, shadow: '#b45309' });
      c.restore();
      text(c, this.ctx.mode === 'DAILY' ? `${formatYMD(this.ctx.dateYMD, '.')} 던전 정복!` : `STAGE ${this.ctx.stage} 정복!`, W / 2, 300, { size: 16, align: 'center', font: 'koBold', color: '#fff7e6' });
    } else {
      text(c, 'GAME OVER', W / 2, 250, { size: 34, align: 'center', font: 'en', color: '#ef4444', outlineW: 4 });
      drawSpriteCentered(c, 'skull', W / 2, 300, 3);
    }
    // 점수 내역
    const rows: [string, string, number][] = [
      ['HP', `${Math.max(0, s.hero.hp)} x 100`, Math.max(0, s.hero.hp) * 100],
      ['골드', `${s.gold} x 10`, s.gold * 10],
      ['처치', `${s.monstersSlain} x 50`, s.monstersSlain * 50],
      ['UNDO', `${e.undoCount} x -50`, -e.undoCount * 50],
    ];
    darkInset(c, 60, 330, 420, 196, '#3b2214', '#2a1810');
    rows.forEach(([k, v, n], i) => {
      const y = 356 + i * 32;
      text(c, k, 84, y, { size: 13, font: 'ko', color: '#d6b48a' });
      text(c, v, 260, y, { size: 11, font: 'en', color: '#e7d7bd', align: 'center' });
      text(c, n === 0 ? '0' : fmtNum(n), 456, y, { size: 12, font: 'en', align: 'right', color: n < 0 ? '#fca5a5' : '#ffffff' });
    });
    c.fillStyle = '#7a4b26';
    c.fillRect(76, 480, 388, 3);
    text(c, 'SCORE', 84, 504, { size: 14, font: 'en', color: '#facc15' });
    text(c, fmtNum(e.score), 456, 504, { size: 18, font: 'en', align: 'right', color: '#facc15' });
    if (m.win && this.ctx.lastScoreWasBest) text(c, 'NEW BEST!', W / 2, 545, { size: 12, font: 'en', align: 'center', color: Math.floor(this.time / 200) % 2 ? '#4ade80' : '#facc15' });

    if (m.win) {
      this.btn(c, 'r-share', 60, 566, 420, 58, { label: '결과 공유', color: 'blue', size: 16 }, () => this.ctx.actions.share());
      if (this.ctx.mode === 'STAGE') {
        this.btn(c, 'r-next', 60, 634, 260, 62, { label: 'NEXT STAGE', color: 'green', size: 14 }, () => {
          this.closeModal(m);
          this.ctx.actions.nextStage();
        });
      } else {
        this.btn(c, 'r-cal', 60, 634, 260, 62, { label: 'CALENDAR', color: 'green', size: 14 }, () => {
          this.closeModal(m);
          this.openDaily();
        });
      }
      this.btn(c, 'r-menu', 330, 634, 150, 62, { label: 'MENU', color: 'wood', size: 14 }, () => {
        this.closeModal(m);
        this.ctx.actions.goMenu();
      });
      this.btn(c, 'r-retry', 60, 706, 420, 56, { label: 'RETRY', color: 'wood', size: 13 }, () => {
        this.closeModal(m);
        this.ctx.actions.retry();
      });
    } else {
      const free = this.ctx.monet.adFree;
      this.btn(c, 'r-revive', 60, 548, 420, 66, { label: 'REVIVE', sub: e.canRevive() ? 'HP 5 부활 + 직전 턴 복귀 (판당 1회)' : '이미 부활을 사용했어요', color: 'green', enabled: e.canRevive(), badge: free ? undefined : 'AD', size: 16 }, () => this.ctx.actions.revive());
      this.btn(c, 'r-undo', 60, 624, 205, 60, { label: 'UNDO', color: 'blue', enabled: e.canUndo(), badge: free ? undefined : 'AD' }, () => this.ctx.actions.undo());
      this.btn(c, 'r-retry', 275, 624, 205, 60, { label: 'RETRY', color: 'gold' }, () => {
        this.closeModal(m);
        this.ctx.actions.retry();
      });
      this.btn(c, 'r-share', 60, 694, 205, 60, { label: '공유', color: 'purple', size: 15 }, () => this.ctx.actions.share());
      this.btn(c, 'r-menu', 275, 694, 205, 60, { label: 'MENU', color: 'wood' }, () => {
        this.closeModal(m);
        this.ctx.actions.goMenu();
      });
    }
  }

  get skin(): SkinDef {
    return skinById(this.ctx.save.data.equippedSkin);
  }
}
