import { BESTIARY_ORDER, CARD_DEFS, isHostile } from '../data/cards';
import { ACHIEVEMENTS, FORGE, HERO_CLASSES, classById, type AchievementDef } from '../data/meta';
import type { MetaProgress } from '../core/SaveManager';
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
import { bevel, clamp01, cutRect, darkInset, easeOutBack, fmtNum, H, OUTLINE, parchmentPanel, text, W, woodPanel, wrapText } from './Draw';
import { CARD_H, CARD_W } from './CardArt';
import { previewMove, TONE_COLORS } from '../engine/Preview';
import { effectiveValue, isLegalMove } from '../engine/Rules';
import { TYPE_COLOR, TYPE_LABEL } from '../data/cards';
import type { BoardSnapshot, Card, TerrainType } from '../data/types';
import {
  BAG_CARDS, BAG_MAX_COPIES, BAG_SIZE, BAG_SLOT_NAME, CHAPTER_STAR_REWARDS, CHAPTERS, STAGES, bagCards, countIn, defaultPresets,
  presetProblem, slotAccepts, stageById, type BagSlot,
} from '../data/campaign';
import { objectiveGuide, objectiveIcon, objectiveProgress, objectiveText, objectiveUrgency, TERRAIN_COLOR, TERRAIN_NAME, turnsUntilBoss } from '../engine/ObjectiveText';
import { heroStartIndex } from '../engine/Rules';
import { drawPngFill, drawSilhouetteCentered, drawSprite, drawSpriteCentered, drawSpriteSized, getPng, hasPng } from './PixelSprites';
import { HERO_CARD } from '../engine/Rules';
import { makeCard } from '../data/cards';
import { FLOOR_THEMES, relicById, ROOM_INFO, type EventDef, type FloorTheme, type RoomKind } from '../data/run';
import { choiceEnabled, restHeal, rewardText, type MapNode, type RestChoice, type Reward, type RunState } from '../engine/Run';
import { monstersOnBoard } from '../engine/Rules';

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
  startCampaign(stageId: string): void;
  startAbyss(): void;
  abyssPick(choice: number): void;
  startRun(): void;
  continueRun(): void;
  pickRoom(id: number): void;
  exitRoom(): void;
  runReward(r: Reward | null): void;
  runBuy(i: number): void;
  runLeave(): void;
  runRest(c: RestChoice): void;
  runEvent(i: number): string;
  runTreasure(): void;
  endRun(): void;
}

export interface UIContext {
  scene: 'LOADING' | 'MENU' | 'GAME' | 'MAP';
  run: RunState | null;
  runReachable(): number[];
  savedRun(): RunState | null;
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
  lastBanked: number;
  meta: MetaProgress;
  stageId: string;
  abyssFloor: number;
  lastClear: { stars: number; unlocked: string[]; rewardGold: number; best: boolean } | null;
  actions: UIActions;
}

type Modal =
  | { kind: 'daily'; t: number; year: number; month: number; selected: string; skinPage: number }
  | { kind: 'skins'; t: number }
  | { kind: 'shop'; t: number }
  | { kind: 'help'; t: number }
  | { kind: 'ad'; t: number; placement: IAAPlacement; dur: number; resolve: (ok: boolean) => void; done: boolean }
  | { kind: 'iap'; t: number; sku: IAPProduct; resolve: (ok: boolean) => void }
  | { kind: 'result'; t: number; win: boolean }
  | { kind: 'forge'; t: number; tab: 'upgrade' | 'hero' }
  | { kind: 'codex'; t: number; tab: 'cards' | 'ach'; page: number }
  | { kind: 'cardinfo'; t: number; card: Card; state: BoardSnapshot; idx: number; heroSprite: string }
  | { kind: 'campaign'; t: number; chapter: number }
  | { kind: 'briefing'; t: number; stageId: string }
  | { kind: 'deck'; t: number; slot: BagSlot; focus: string }
  | { kind: 'abyssReward'; t: number; floor: number }
  | { kind: 'objective'; t: number }
  | { kind: 'runStart'; t: number }
  | { kind: 'runReward'; t: number; options: Reward[]; title: string; sub: string }
  | { kind: 'runShop'; t: number }
  | { kind: 'runRest'; t: number }
  | { kind: 'runEvent'; t: number; ev: EventDef; result: string | null }
  | { kind: 'runTreasure'; t: number; loot: { relic: string | null; gold: number } }
  | { kind: 'runEnd'; t: number; win: boolean; score: number; best: boolean; banked: number }
  | { kind: 'relics'; t: number };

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
  private achQueue: { def: AchievementDef; t: number }[] = [];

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
    if (this.achQueue.length) {
      const a = this.achQueue[0];
      if (a.t === 0) audio.play('achievement');
      a.t += dt;
      if (a.t > 2800) this.achQueue.shift();
    }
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

  achievement(def: AchievementDef): void {
    this.achQueue.push({ def, t: 0 });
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
    if (top.kind === 'result' || top.kind === 'runReward' || top.kind === 'runEvent' || top.kind === 'runTreasure' || top.kind === 'runRest' || top.kind === 'runEnd') return true;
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
  openForge(): void {
    this.open({ kind: 'forge', t: 0, tab: 'upgrade' });
  }
  openCodex(): void {
    this.open({ kind: 'codex', t: 0, tab: 'cards', page: 0 });
  }
  /** 카드 상세 정보 팝업. idx = 보드 칸 (-1 이면 다음 덱 카드) */
  openCardInfo(card: Card, state: BoardSnapshot, idx: number, heroSprite: string): void {
    if (card.type === 'EMPTY') return;
    audio.play('click');
    this.open({ kind: 'cardinfo', t: 0, card, state, idx, heroSprite });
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
      const bw = o.badge.length > 2 ? 40 : 30;
      cutRect(c, x + w - bw + 4, y - 6 + dy, bw, 18, OUTLINE, 3);
      cutRect(c, x + w - bw + 6, y - 4 + dy, bw - 4, 14, o.badge === 'FREE' ? '#16a34a' : '#ef4444', 2);
      text(c, o.badge, x + w - bw / 2 + 4, y + 3 + dy, { size: 8, font: 'en', align: 'center', outlineW: 1 });
    }
    this.region(id, x, y, w, h, onClick, enabled);
  }

  // ───────────────────────── 메인 진입점 ─────────────────────────

  drawScene(c: CanvasRenderingContext2D): void {
    if (this.ctx.scene === 'GAME' && this.ctx.mode === 'RUN') {
      this.drawHUD(c);
      this.drawRunRoomBanner(c);
      this.drawRunConsole(c);
    } else if (this.ctx.scene === 'GAME') {
      this.drawHUD(c);
      this.drawBanner(c);
      this.drawConsole(c);
    } else if (this.ctx.scene === 'MAP') {
      this.drawRunMap(c);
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
        case 'forge':
          this.drawForge(c, m);
          break;
        case 'codex':
          this.drawCodex(c, m);
          break;
        case 'cardinfo':
          this.drawCardInfo(c, m);
          break;
        case 'campaign':
          this.drawCampaign(c, m);
          break;
        case 'briefing':
          this.drawBriefing(c, m);
          break;
        case 'deck':
          this.drawDeck(c, m);
          break;
        case 'abyssReward':
          this.drawAbyssReward(c, m);
          break;
        case 'objective':
          this.drawObjective(c, m);
          break;
        case 'runStart':
          this.drawRunStart(c, m);
          break;
        case 'runReward':
          this.drawRunReward(c, m);
          break;
        case 'runShop':
          this.drawRunShop(c, m);
          break;
        case 'runRest':
          this.drawRunRest(c, m);
          break;
        case 'runEvent':
          this.drawRunEvent(c, m);
          break;
        case 'runTreasure':
          this.drawRunTreasure(c, m);
          break;
        case 'runEnd':
          this.drawRunEnd(c, m);
          break;
        case 'relics':
          this.drawRelics(c, m);
          break;
      }
      c.restore();
    }
    this.layer = this.modals.length;
    if (this.ctx.scene === 'LOADING') this.drawLoading(c);
    this.drawToast(c);
    this.drawAchievement(c);
  }

  private drawAchievement(c: CanvasRenderingContext2D): void {
    const a = this.achQueue[0];
    if (!a) return;
    const t = a.t;
    const k = t < 300 ? easeOutBack(t / 300) : t > 2450 ? 1 - clamp01((t - 2450) / 350) : 1;
    const y = -90 + 104 * k;
    cutRect(c, 30, y, 480, 82, OUTLINE, 6);
    bevel(c, 33, y + 3, 474, 76, { fill: '#3b2214', light: '#facc15', dark: '#b45309', border: 4, cut: 5 });
    drawSpriteCentered(c, a.def.icon, 76, y + 42, 3);
    text(c, 'ACHIEVEMENT!', 116, y + 22, { size: 11, color: '#facc15', font: 'en' });
    text(c, a.def.name, 116, y + 46, { size: 17, color: '#ffffff', font: 'koBold', maxWidth: 270 });
    text(c, a.def.desc, 116, y + 66, { size: 11, color: '#d6b48a', font: 'ko', maxWidth: 270 });
    drawSprite(c, 'coin', 410, y + 30, 3);
    text(c, `+${a.def.reward}`, 440, y + 42, { size: 14, color: '#fde68a', font: 'en' });
  }

  private drawToast(c: CanvasRenderingContext2D): void {
    if (!this.toastMsg) return;
    const t = this.toastMsg.t;
    const a = t < 150 ? t / 150 : t > 1900 ? 1 - (t - 1900) / 300 : 1;
    c.globalAlpha = Math.max(0, a);
    const baseY = this.modalOpen ? H - 24 : 178;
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
    } else if (this.ctx.mode === 'RUN' && this.ctx.run) {
      text(c, `B${this.ctx.run.depth}F`, 86, 26, { size: 15, align: 'center', color: '#fca5a5', font: 'en' });
      const nd = this.ctx.run.at >= 0 ? this.ctx.run.nodes[this.ctx.run.at] : null;
      text(c, nd ? `${ROOM_INFO[nd.kind].name}방` : '', 86, 46, { size: 12, align: 'center', color: '#fde68a', font: 'koBold' });
    } else if (this.ctx.mode === 'ABYSS') {
      text(c, 'ABYSS', 86, 26, { size: 15, align: 'center', color: '#fca5a5', font: 'en' });
      text(c, `${this.ctx.abyssFloor}층`, 86, 46, { size: 12, align: 'center', color: '#fde68a', font: 'koBold' });
    } else if (this.ctx.stageId) {
      text(c, `STAGE ${this.ctx.stageId}`, 86, 35, { size: 15, align: 'center', color: '#ffffff', font: 'en', maxWidth: 140 });
    } else {
      text(c, `STAGE ${this.ctx.stage}`, 86, 35, { size: 15, align: 'center', color: '#ffffff', font: 'en', maxWidth: 140 });
    }
    // 중: 골드
    this.hudPanel(c, 172, 8, 196, 52);
    drawSprite(c, 'coin', 186, 22, 3);
    text(c, `${fmtNum(s.gold)}g`, 286, 35, { size: 17, align: 'center', color: '#facc15', font: 'en', maxWidth: 140 });
    // 우: SCORE
    this.hudPanel(c, 376, 8, 156, 52);
    if (this.ctx.mode === 'RUN' && this.ctx.run) {
      text(c, 'ROOM', 454, 24, { size: 9, align: 'center', color: '#d6b48a', font: 'en' });
      text(c, `${this.ctx.run.rooms}`, 454, 44, { size: 15, align: 'center', color: '#ffffff', font: 'en' });
    } else {
      text(c, 'SCORE', 454, 24, { size: 9, align: 'center', color: '#d6b48a', font: 'en' });
      text(c, fmtNum(e.score), 454, 44, { size: 15, align: 'center', color: '#ffffff', font: 'en', maxWidth: 140 });
    }

    // HP 바
    drawSprite(c, 'heart', 10, 76, 3);
    const bx = 44;
    const by = 78;
    const maxHp = s.hero.maxHp;
    const segW = Math.floor((168 - 2 * (maxHp - 1)) / maxHp);
    cutRect(c, bx - 3, by - 3, segW * maxHp + 2 * (maxHp - 1) + 6, 26, OUTLINE, 3);
    for (let i = 0; i < maxHp; i++) {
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
    text(c, `${Math.max(0, s.hero.hp)}/${s.hero.maxHp}`, bx + 84, by + 10, { size: 11, align: 'center', font: 'en', outlineW: 2 });
    for (let i = 0; i < s.hero.shield; i++) drawSprite(c, 'shield', bx + i * 18, by + 26, 2);
    if (s.hero.poison > 0) {
      drawSprite(c, 'drop', bx + 120, by + 25, 2);
      text(c, String(s.hero.poison), bx + 140, by + 33, { size: 9, font: 'en', color: '#bef264' });
    }
    for (let i = 0; i < s.hero.keys; i++) drawSprite(c, 'key_small', bx + 150 + i * 18, by + 27, 2);

    // 다음 카드 미리보기 + 남은 덱
    const next = s.deck[s.deckPos];
    if (this.ctx.mode === 'RUN') {
      drawSpriteSized(c, 'skull', 248, 90, 34);
      text(c, `x${monstersOnBoard(s)}`, 276, 92, { size: 11, font: 'en', color: '#fca5a5' });
    } else if (next) {
      const col = TYPE_COLOR[next.type];
      cutRect(c, 228, 66, 42, 50, OUTLINE, 4);
      cutRect(c, 231, 69, 36, 44, col.border, 3);
      c.fillStyle = col.inner;
      c.fillRect(235, 80, 28, 29);
      text(c, 'NEXT', 249, 75, { size: 6, font: 'en', align: 'center', outlineW: 1 });
      const sk = next.type === 'SPIKES' ? (next.active ? 'spikes_on' : 'spikes_off') : next.spriteKey;
      drawSpriteCentered(c, sk, 249, 95, 2);
      this.region('hud-next', 228, 66, 42, 50, () => this.openCardInfo(next, s, -1, 'hero'));
    } else {
      drawCardBack(c, this.ctx.skin, 232, 72, 34, 42);
    }
    if (this.ctx.mode !== 'RUN') text(c, `x${remainingDeck(s)}`, 276, 92, { size: 11, font: 'en', color: '#fff7e6' });

    // 아이콘 버튼
    if (this.ctx.mode === 'RUN') this.btn(c, 'hud-cal', 320, 68, 66, 46, { label: '', icon: 'star', iconScale: 3, color: 'purple' }, () => this.openRelics());
    else this.btn(c, 'hud-cal', 320, 68, 66, 46, { label: '', icon: 'calendar', iconScale: 3, color: 'wood' }, () => this.openDaily());
    this.btn(c, 'hud-snd', 392, 68, 66, 46, { label: '', icon: this.soundIcon(), iconScale: 3, color: 'wood' }, () => this.ctx.actions.toggleMute());
    this.btn(c, 'hud-home', 464, 68, 66, 46, { label: '', icon: 'home', iconScale: 3, color: 'wood' }, () => this.ctx.actions.goMenu());
  }

  private soundIcon(): string {
    const d = this.ctx.save.data;
    return d.muted ? 'mute' : d.musicOn ? 'note' : 'speaker';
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
    const prog = objectiveProgress(s);
    // 보스 카운트다운: 보스전(캠페인)과 심연 보스 층에서, 보스가 아직 덱 안에 있을 때
    const boss = this.ctx.mode !== 'DAILY' && !s.board.some((card) => card.type === 'BOSS') ? turnsUntilBoss(s) : null;
    if (boss) {
      const near = boss.turns <= 3;
      const blink = near && Math.floor(this.time / 260) % 2 === 0;
      if (near) {
        cutRect(c, x + 3, y + 3, w - 6, h - 6, blink ? '#b91c1c' : '#7f1d1d', 4);
        c.fillStyle = '#fca5a5';
        c.fillRect(x + 8, y + 5, w - 16, 2);
      }
      drawSpriteSized(c, CARD_DEFS[boss.bossId]?.spriteKey ?? 'orc', x + 24, y + h / 2, 28);
      const label = boss.turns === 1 ? '다음 턴 보스 등장!' : `보스까지 ${boss.turns}턴`;
      text(c, label, x + 44, y + h / 2 + 1, { size: 15, color: near ? '#ffffff' : '#fca5a5', font: 'koBold', maxWidth: 200 });
    } else if (prog) {
      // 목표 배너: [목표] 칩 + 진행 상황. 턴 제한이 가까우면 주황/빨강 점멸
      const urg = objectiveUrgency(s);
      const blink = urg.level === 'danger' && Math.floor(this.time / 260) % 2 === 0;
      if (urg.level !== 'ok') cutRect(c, x + 3, y + 3, w - 6, h - 6, urg.level === 'danger' ? (blink ? '#b91c1c' : '#7f1d1d') : '#9a3412', 4);
      cutRect(c, x + 8, y + 7, 46, 22, '#140d09', 3);
      cutRect(c, x + 10, y + 9, 42, 18, '#facc15', 2);
      text(c, '목표', x + 31, y + 18, { size: 12, align: 'center', font: 'koBold', color: '#140d09', outline: null });
      drawSpriteSized(c, objectiveIcon(s.objective), x + 72, y + h / 2, 26);
      const label = urg.note || prog;
      text(c, label, x + 90, y + h / 2 + 1, { size: 14, color: urg.level === 'ok' ? '#fde68a' : '#ffffff', font: 'koBold', maxWidth: urg.note ? 350 : 190 });
    } else {
      drawSpriteCentered(c, mod.icon, x + 24, y + h / 2, 2);
      text(c, mod.name, x + 44, y + h / 2 + 1, { size: 14, color: mod.color, font: 'koBold' });
    }
    if (s.modifier === 'GREED_CURSE' && s.greedStacks > 0) {
      text(c, `+${s.greedStacks}`, x + 150, y + h / 2 + 1, { size: 12, color: '#fdba74', font: 'en' });
    }
    if (s.modifier === 'POISON_FLOOR') {
      const left = 3 - (s.turn % 3);
      text(c, `독 ${left}턴`, x + 140, y + h / 2 + 1, { size: 12, color: '#a3e635', font: 'ko' });
    }
    if (s.hero.torch > 0) {
      // 횃불: 다음에 나올 카드 3장 (왼쪽이 가장 먼저)
      const nexts = s.deck.slice(s.deckPos, s.deckPos + 3);
      text(c, `횃불 ${s.hero.torch}`, x + w - 12 - nexts.length * 34 - 6, y + h / 2 + 1, { size: 11, color: '#fdba74', align: 'right', font: 'koBold' });
      nexts.forEach((card, k) => {
        const bx = x + w - 12 - (nexts.length - k) * 34;
        cutRect(c, bx, y + 4, 30, 28, OUTLINE, 3);
        cutRect(c, bx + 2, y + 6, 26, 24, TYPE_COLOR[card.type].border, 2);
        drawSpriteSized(c, card.type === 'SPIKES' ? (card.active ? 'spikes_on' : 'spikes_off') : card.spriteKey, bx + 15, y + 18, 20);
      });
    } else {
      const wpn = s.hero.weaponDur > 0 ? `${s.hero.weaponName} ATK ${s.hero.weaponAtk} · 내구 ${s.hero.weaponDur}` : '맨손 · 무기 없음';
      text(c, wpn, x + w - 12, y + h / 2 + 1, { size: 13, color: s.hero.weaponDur > 0 ? '#fff7e6' : '#a8a29e', align: 'right', font: 'ko', maxWidth: 240 });
    }
    this.region('banner', x, y, w, h, () => (prog || boss ? this.openObjective() : this.toast(`${mod.name}: ${mod.desc}`)));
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
    this.btn(c, 'undo', xs[0], y, bw, bh, { label: 'UNDO', icon: 'undo', color: 'blue', enabled: e.canUndo(), badge: free ? undefined : e.freeUndos > 0 ? 'FREE' : 'AD' }, () => this.ctx.actions.undo());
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
    // 타이틀: 로고 일러스트가 있으면 로고, 없으면 글자 타이틀
    const logo = getPng('logo');
    if (logo) {
      const lh = 168;
      const lw = (lh * logo.naturalWidth) / logo.naturalHeight;
      const glow = c.createRadialGradient(W / 2, 100, 20, W / 2, 100, 230);
      glow.addColorStop(0, 'rgba(20,13,9,0.55)');
      glow.addColorStop(1, 'rgba(20,13,9,0)');
      c.fillStyle = glow;
      c.fillRect(0, 0, W, 220);
      drawPngFill(c, 'logo', W / 2 - lw / 2, 14 + Math.sin(this.time / 900) * 2, lw, lh);
      text(c, '9칸 던전 덱 퍼즐', W / 2, 196, { size: 17, color: '#fff7e6', align: 'center', font: 'koBold', outlineW: 3 });
    } else {
      woodPanel(c, 30, 26, 480, 172, '#2e1b0f');
      text(c, '9-GRID', W / 2, 76, { size: 40, color: '#facc15', align: 'center', font: 'en', outlineW: 4, shadow: '#7a4b26' });
      text(c, 'DUNGEON', W / 2, 124, { size: 28, color: '#fde68a', align: 'center', font: 'en', outlineW: 4 });
      text(c, '9칸 던전 덱 퍼즐', W / 2, 166, { size: 20, color: '#fff7e6', align: 'center', font: 'koBold' });
    }

    // 카드 팬
    const sc = 0.66;
    const drawSmall = (fn: () => void, x: number, y: number) => {
      c.save();
      c.translate(x, y);
      c.scale(sc, sc);
      fn();
      c.restore();
    };
    const cls = classById(save.heroClass);
    drawSmall(() => drawCardFace(c, makeCard('goblin', 'm1'), 0, 0), 64, 222);
    drawSmall(() => drawCardFace(c, makeCard('red_potion', 'm2'), 0, 0), 376, 222);
    drawSmall(() => drawCardFace(c, HERO_CARD, 0, 0, { heroSprite: cls.sprite, hero: { hp: 10, maxHp: 10, weaponAtk: 0, weaponDur: 0, weaponName: '', weaponSprite: '', shield: 0, keys: 0, poison: 0, weaponId: '', immune: 0, spikeGuard: false, regen: 0, torch: 0 } }), 220, 210 + bob);

    // 연속 출석 & 은행 골드
    drawSprite(c, 'trophy', 40, 352, 3);
    text(c, `${save.dailyStreak}일 연속`, 84, 364, { size: 14, color: '#facc15', font: 'koBold' });
    text(c, `BEST ${fmtNum(save.bestScore)}`, 84, 386, { size: 9, color: '#fde68a', font: 'en' });
    drawSprite(c, 'coin', 330, 358, 3);
    text(c, `${fmtNum(save.totalGold)}G`, 362, 370, { size: 16, color: '#facc15', font: 'en' });

    const today = this.ctx.today;
    const mod = modifierForDay(fromYMD(today).getDay());
    const done = this.ctx.save.isCompleted(today);
    const saved = this.ctx.savedRun();
    const rb = save.runBest;
    this.btn(c, 'm-run', 40, 408, 460, 78, { label: '던전 원정', sub: saved ? `이어하기 · 지하 ${saved.depth}층 · 방 ${saved.rooms}` : `로그라이크 · 최고 지하 ${rb.depth || '-'}층 · 완주 ${rb.wins}회`, color: 'red', size: 20 }, () => this.openRunStart());
    this.btn(c, 'm-daily', 40, 494, 225, 78, { label: 'DAILY', sub: `${mod.name}${done ? ' · 클리어' : ''}`, color: 'green', size: 16 }, () => this.openDaily());
    const cleared = this.ctx.meta.clearedCount();
    this.btn(c, 'm-stage', 275, 494, 225, 78, { label: 'CAMPAIGN', sub: `클리어 ${cleared}/20`, color: 'blue', size: 16 }, () => this.openCampaign());
    this.btn(c, 'm-forge', 40, 580, 225, 66, { label: '대장간', icon: 'anvil', iconScale: 2, color: 'red', size: 14 }, () => this.openForge());
    this.btn(c, 'm-codex', 275, 580, 225, 66, { label: '도감·업적', icon: 'book', iconScale: 2, color: 'teal', size: 14 }, () => this.openCodex());
    this.btn(c, 'm-skins', 40, 654, 225, 60, { label: 'SKINS', color: 'purple', size: 15 }, () => this.openSkins());
    this.btn(c, 'm-shop', 275, 654, 225, 60, { label: 'SHOP', color: 'gold', size: 15 }, () => this.openShop());
    this.btn(c, 'm-help', 40, 722, 366, 58, { label: '게임 방법', color: 'wood', size: 15 }, () => this.openHelp());
    this.btn(c, 'm-snd', 416, 722, 84, 58, { label: '', icon: this.soundIcon(), color: 'wood' }, () => this.ctx.actions.toggleMute());
    text(c, 'WASD/방향키 · 탭 · 스와이프로 이동', W / 2, 816, { size: 12, color: '#d6b48a', align: 'center', font: 'ko' });
    text(c, `업적 ${save.achievements.length}/${ACHIEVEMENTS.length} · 도감 ${this.ctx.meta.seenCount()}/${BESTIARY_ORDER.length}`, W / 2, 842, { size: 12, color: '#a8a29e', align: 'center', font: 'ko' });
    text(c, 'v1.5 · OFFLINE · NO EMOJI ART', W / 2, 870, { size: 8, color: '#8b6a4a', align: 'center', font: 'en' });
  }

  // ───────────────────────── 카드 정보 ─────────────────────────

  private drawCardInfo(c: CanvasRenderingContext2D, m: Extract<Modal, { kind: 'cardinfo' }>): void {
    const { card, state, idx } = m;
    const def = CARD_DEFS[card.id];
    woodPanel(c, 30, 110, 480, 760, '#2e1b0f');
    // 큰 카드
    const sc = 1.25;
    c.save();
    c.translate(W / 2 - (CARD_W * sc) / 2, 136);
    c.scale(sc, sc);
    drawCardFace(c, card, 0, 0, {
      hero: card.type === 'HERO' ? state.hero : undefined,
      heroSprite: m.heroSprite,
      effValue: effectiveValue(card, state),
      modifier: state.modifier,
    });
    c.restore();
    let y = 136 + CARD_H * sc + 34;
    const col = TYPE_COLOR[card.type];
    text(c, card.name || TYPE_LABEL[card.type], W / 2, y, { size: 22, align: 'center', font: 'koBold', color: '#fff7e6' });
    y += 26;
    text(c, TYPE_LABEL[card.type], W / 2, y, { size: 10, align: 'center', font: 'en', color: col.light });
    y += 28;

    const body: string[] = [];
    if (card.type === 'HERO') {
      const h = state.hero;
      body.push(`HP ${h.hp}/${h.maxHp} · 방어막 ${h.shield}`);
      body.push(h.weaponDur > 0 ? `무기: ${h.weaponName} (ATK ${h.weaponAtk} · 내구 ${h.weaponDur})` : '무기 없음 — 몬스터 공격을 그대로 받아요');
      if (h.keys) body.push(`열쇠 ${h.keys}개`);
      if (h.poison) body.push(`중독 ${h.poison}턴 남음 (포션으로 해독)`);
    } else {
      body.push(...this.typeRule(card, state));
      if (def?.desc) body.push(def.desc);
    }
    for (const line of body) {
      for (const l of wrapText(c, line, 410, 14)) {
        text(c, l, W / 2, y, { size: 14, align: 'center', font: 'ko', color: '#e7d7bd' });
        y += 22;
      }
    }

    // 밟으면?
    y += 8;
    if (idx >= 0 && card.type !== 'HERO') {
      if (isLegalMove(state, idx)) {
        const pv = previewMove(state, idx);
        if (pv) {
          const tc = TONE_COLORS[pv.tone];
          darkInset(c, 60, y, 420, Math.max(70, 34 + pv.lines.length * 22), tc.bg, tc.edge);
          text(c, `지금 밟으면 → ${pv.label}`, W / 2, y + 22, { size: 15, align: 'center', font: 'koBold', color: tc.fg });
          pv.lines.slice(0, 6).forEach((l, i) => text(c, `· ${l}`, 84, y + 48 + i * 22, { size: 12, font: 'ko', color: '#fff7e6', maxWidth: 380 }));
        }
      } else {
        text(c, '용사와 붙어 있지 않아 아직 이동할 수 없어요', W / 2, y + 16, { size: 13, align: 'center', font: 'ko', color: '#a8a29e' });
      }
    } else if (idx === -1) {
      text(c, '용사가 칸을 떠나면 이 카드가 그 자리에 나와요', W / 2, y + 16, { size: 13, align: 'center', font: 'ko', color: '#fde68a' });
    }
    this.btn(c, 'info-close', 170, 796, 200, 56, { label: '닫기', color: 'red', size: 16 }, () => this.closeModal(m));
  }

  /** 카드 타입별 한 줄 규칙 설명 (현재 수치 반영) */
  private typeRule(card: Card, s: BoardSnapshot): string[] {
    const v = effectiveValue(card, s);
    switch (card.type) {
      case 'MONSTER':
      case 'MIMIC':
      case 'BOSS':
        return [`공격력 ${v} — 받는 피해 = 공격력 − 무기 ATK`, '싸우면 무기 내구도가 1 줄어요'];
      case 'WEAPON':
        return [`ATK ${card.value} · 내구 ${card.durability ?? 1} — 밟으면 지금 무기와 교체`];
      case 'POTION':
        return s.modifier === 'NO_HEALING' ? [`오늘은 회복 대신 방어막 +${card.value}`, '중독 해독은 그대로 돼요'] : [`HP +${v} 회복 (최대 HP까지) + 중독 해독`];
      case 'ARMOR':
        return [`방어막 +${card.value} (최대 6)`];
      case 'KEY':
        return ['열쇠 +1 (최대 3)'];
      case 'SPIKES':
        return [card.active ? `지금 ON — 밟으면 HP -${card.value}` : '지금 OFF — 안전하게 통과', '매 턴 ON/OFF가 바뀌어요'];
      case 'TREASURE':
        return [card.locked ? `열쇠가 있으면 +${v}G` : `골드 +${v}`];
      default:
        return [];
    }
  }

  // ───────────────────────── v2.0 캠페인 ─────────────────────────

  openCampaign(chapter?: number): void {
    const meta = this.ctx.meta;
    let ch = chapter ?? 1;
    if (chapter === undefined) for (let k = 4; k >= 1; k--) if (meta.chapterUnlocked(k)) { ch = k; break; }
    this.open({ kind: 'campaign', t: 0, chapter: ch });
  }

  openBriefing(stageId: string): void {
    this.modals = this.modals.filter((m) => m.kind !== 'briefing');
    this.open({ kind: 'briefing', t: 0, stageId });
  }

  openDeck(): void {
    this.open({ kind: 'deck', t: 0, slot: 'weapons', focus: '' });
  }

  openAbyssReward(floor: number): void {
    this.modals = this.modals.filter((m) => m.kind !== 'result');
    this.open({ kind: 'abyssReward', t: 0, floor });
  }

  private starRow(c: CanvasRenderingContext2D, n: number, x: number, y: number, scale: number): void {
    for (let i = 0; i < 3; i++) drawSprite(c, i < n ? 'star' : 'star_off', x + i * (10 * scale + 2), y, scale);
  }

  private drawCampaign(c: CanvasRenderingContext2D, m: Extract<Modal, { kind: 'campaign' }>): void {
    const meta = this.ctx.meta;
    const camp = this.ctx.save.data.campaign;
    woodPanel(c, 16, 30, 508, 900, '#2e1b0f');
    text(c, 'CAMPAIGN', W / 2, 72, { size: 24, color: '#facc15', align: 'center', font: 'en', outlineW: 3 });
    text(c, '4챕터 · 20스테이지', W / 2, 102, { size: 13, color: '#d6b48a', align: 'center', font: 'ko' });
    CHAPTERS.forEach((ch, i) => {
      const unlocked = meta.chapterUnlocked(ch.id);
      this.btn(c, `ch-${ch.id}`, 32 + i * 120, 124, 112, 52, { label: unlocked ? `${ch.id}장` : '잠김', sub: `★${meta.chapterStars(ch.id)}`, color: m.chapter === ch.id ? 'gold' : unlocked ? 'wood' : 'grey', enabled: unlocked, size: 14 }, () => (m.chapter = ch.id));
    });
    const chd = CHAPTERS[m.chapter - 1];
    text(c, chd.name, W / 2, 204, { size: 20, color: chd.color, align: 'center', font: 'koBold', outlineW: 3 });
    text(c, chd.nameEn, W / 2, 226, { size: 9, color: '#a8a29e', align: 'center', font: 'en' });

    const stages = STAGES.filter((s) => s.chapter === m.chapter);
    const pos = stages.map((_, i) => ({ x: i % 2 ? 300 : 40, y: 248 + i * 84 }));
    c.strokeStyle = '#b45309';
    c.lineWidth = 4;
    c.setLineDash([8, 8]);
    c.beginPath();
    pos.forEach((p, i) => (i ? c.lineTo(p.x + 100, p.y + 34) : c.moveTo(p.x + 100, p.y + 34)));
    c.stroke();
    c.setLineDash([]);
    stages.forEach((st, i) => {
      const p = pos[i];
      const open = meta.stageUnlocked(st.id);
      const stars = camp.stars[st.id] ?? 0;
      const boss = st.objective.kind === 'defeat_boss';
      this.btn(c, `st-${st.id}`, p.x, p.y, 200, 72, { label: '', color: !open ? 'grey' : boss ? 'red' : stars ? 'green' : 'blue', enabled: open }, () => this.openBriefing(st.id));
      text(c, st.id, p.x + 14, p.y + 20, { size: 13, font: 'en', color: '#ffffff' });
      text(c, st.name, p.x + 14, p.y + 44, { size: 13, font: 'koBold', color: '#fff7e6', maxWidth: 120 });
      if (open) {
        drawSpriteSized(c, objectiveIcon(st.objective), p.x + 168, p.y + 26, 30);
        this.starRow(c, stars, p.x + 128, p.y + 46, 2);
      } else drawSprite(c, 'lock', p.x + 160, p.y + 16, 3);
    });

    // 챕터 별 게이지
    const total = meta.chapterStars(m.chapter);
    darkInset(c, 36, 680, 468, 64, '#3b2214', '#2a1810');
    text(c, `챕터 별 ${total}/15`, 52, 698, { size: 12, font: 'koBold', color: '#fde68a' });
    const gx = 52;
    const gw = 436;
    cutRect(c, gx, 712, gw, 16, OUTLINE, 3);
    c.fillStyle = '#facc15';
    c.fillRect(gx + 2, 714, Math.round((gw - 4) * Math.min(1, total / 15)), 12);
    for (const r of CHAPTER_STAR_REWARDS) {
      const x = gx + (gw * r.stars) / 15;
      const got = camp.claimed.includes(`${m.chapter}:${r.stars}`);
      drawSprite(c, 'coin', x - 22, 694, 2);
      text(c, `${r.gold}`, x - 4, 702, { size: 8, font: 'en', align: 'right', color: got ? '#86efac' : '#fde68a' });
    }

    const abyss = meta.abyssUnlocked();
    this.btn(c, 'camp-deck', 36, 760, 228, 62, { label: '가방 덱 편성', color: 'purple', size: 14 }, () => this.openDeck());
    this.btn(c, 'camp-abyss', 276, 760, 228, 62, { label: abyss ? '무한 심연' : '심연 (4-5 후)', sub: abyss ? `최고 ${camp.abyssBest.floor}층` : undefined, color: abyss ? 'red' : 'grey', enabled: abyss, size: 14 }, () => this.ctx.actions.startAbyss());
    this.btn(c, 'camp-close', 170, 840, 200, 56, { label: 'CLOSE', color: 'wood' }, () => this.closeModal(m));
  }

  private miniMap(c: CanvasRenderingContext2D, terrain: TerrainType[], x: number, y: number, cell: number): void {
    cutRect(c, x - 4, y - 4, cell * 3 + 12, cell * 3 + 12, OUTLINE, 4);
    for (let i = 0; i < 9; i++) {
      const cx = x + (i % 3) * (cell + 2);
      const cy = y + Math.floor(i / 3) * (cell + 2);
      cutRect(c, cx, cy, cell, cell, TERRAIN_COLOR[terrain[i]], 3);
      const t = terrain[i];
      if (t === 'pillar') {
        c.fillStyle = '#44403c';
        for (let k = 1; k < 4; k++) c.fillRect(cx + 3, cy + k * (cell / 4), cell - 6, 2);
        c.fillRect(cx + cell / 2 - 1, cy + 3, 2, cell / 4);
      }
      const icon = t === 'lava' ? 'flame_px' : t === 'tombstone' ? 'tomb' : t === 'crumble' ? 'crack_px' : t === 'fixed_spike' ? 'spikes_on' : '';
      if (icon === 'spikes_on') drawSpriteSized(c, icon, cx + cell / 2, cy + cell / 2, cell * 0.7);
      else if (icon) drawSpriteCentered(c, icon, cx + cell / 2, cy + cell / 2, 2);
      if (i === heroStartIndex(terrain)) drawSpriteSized(c, 'hero', cx + cell / 2, cy + cell / 2, cell * 0.8);
    }
  }

  private presetStrip(c: CanvasRenderingContext2D, ids: string[], x: number, y: number): void {
    ids.forEach((id, i) => {
      const cx = x + (i % 7) * 62;
      const cy = y + Math.floor(i / 7) * 62;
      const def = CARD_DEFS[id];
      cutRect(c, cx, cy, 56, 56, OUTLINE, 3);
      cutRect(c, cx + 2, cy + 2, 52, 52, TYPE_COLOR[def.type].dark, 2);
      drawSpriteSized(c, def.spriteKey, cx + 28, cy + 28, 40);
    });
  }

  private drawBriefing(c: CanvasRenderingContext2D, m: Extract<Modal, { kind: 'briefing' }>): void {
    const st = stageById(m.stageId);
    if (!st) return;
    const camp = this.ctx.save.data.campaign;
    woodPanel(c, 20, 40, 500, 880, '#2e1b0f');
    text(c, `STAGE ${st.id}`, W / 2, 80, { size: 22, color: '#facc15', align: 'center', font: 'en', outlineW: 3 });
    text(c, st.name, W / 2, 112, { size: 18, color: '#fff7e6', align: 'center', font: 'koBold' });
    this.starRow(c, camp.stars[st.id] ?? 0, W / 2 - 33, 128, 2);

    this.miniMap(c, st.terrain, 50, 168, 42);
    const tx = 210;
    let ty = 172;
    const line = (str: string, col: string, size = 13, font: 'ko' | 'koBold' = 'ko') => {
      for (const l of wrapText(c, str, 280, size, font)) {
        text(c, l, tx, ty, { size, font, color: col });
        ty += size + 8;
      }
    };
    line(objectiveText(st.objective), '#fde68a', 15, 'koBold');
    ty += 4;
    if (st.rule) line(st.rule, '#e7d7bd');
    const special = [...new Set(st.terrain.filter((t) => t !== 'normal'))];
    for (const t of special) line(`· ${TERRAIN_NAME[t]}`, '#d6b48a', 12);
    line(`추천: ${st.tip}`, '#86efac', 12);
    if (st.unlockReward && !(camp.stars[st.id] > 0)) line(`첫 클리어 보상: ${st.unlockReward.map((id) => CARD_DEFS[id].name).join(', ')}`, '#f9a8d4', 12);

    // 등장 카드 (던전 덱)
    text(c, '등장하는 던전 카드', 40, 350, { size: 13, font: 'koBold', color: '#fde68a' });
    const shown = Object.entries(st.dungeonDeck).sort((a, b) => b[1] - a[1]).slice(0, 7);
    shown.forEach(([id, cnt], i) => {
      const x = 40 + i * 64;
      this.miniCard(c, id, x, 364, 58, 70);
      text(c, `x${cnt}`, x + 54, 374, { size: 9, font: 'en', align: 'right', color: '#ffffff', outlineW: 2 });
    });

    // 가방 덱 프리셋
    const py = 470;
    text(c, '가방 덱 (14장)', 40, py, { size: 15, font: 'koBold', color: '#fde68a' });
    camp.presets.forEach((p, i) => {
      this.btn(c, `bp-${i}`, 40 + i * 156, py + 16, 148, 48, { label: p.name, color: camp.activePreset === i ? 'gold' : 'wood', size: 13 }, () => {
        camp.activePreset = i;
        this.ctx.save.save();
      });
    });
    const preset = camp.presets[camp.activePreset];
    this.presetStrip(c, bagCards(preset), 40, py + 80);
    const problem = presetProblem(preset);
    if (problem) text(c, `편성 미완료: ${problem}`, W / 2, py + 214, { size: 13, align: 'center', font: 'koBold', color: '#fca5a5' });

    this.btn(c, 'brief-deck', 40, 720, 200, 66, { label: '덱 편집', color: 'purple', size: 15 }, () => this.openDeck());
    this.btn(c, 'brief-go', 252, 720, 248, 66, { label: '출격!', color: 'green', size: 18, enabled: !problem }, () => {
      this.modals = [];
      this.ctx.actions.startCampaign(st.id);
    });
    this.btn(c, 'brief-close', 170, 810, 200, 56, { label: 'CLOSE', color: 'wood' }, () => this.closeModal(m));
  }

  private drawDeck(c: CanvasRenderingContext2D, m: Extract<Modal, { kind: 'deck' }>): void {
    const camp = this.ctx.save.data.campaign;
    const preset = camp.presets[camp.activePreset];
    woodPanel(c, 12, 24, 516, 912, '#2e1b0f');
    text(c, 'BAG DECK', W / 2, 62, { size: 22, color: '#facc15', align: 'center', font: 'en', outlineW: 3 });
    text(c, '무기 5 · 회복·방어 5 · 도구 4 · 같은 카드 최대 3장', W / 2, 90, { size: 12, color: '#d6b48a', align: 'center', font: 'ko' });
    camp.presets.forEach((p, i) => {
      this.btn(c, `dp-${i}`, 28 + i * 164, 106, 156, 46, { label: p.name, color: camp.activePreset === i ? 'gold' : 'wood', size: 13 }, () => {
        camp.activePreset = i;
        this.ctx.save.save();
      });
    });
    const slots: BagSlot[] = ['weapons', 'survival', 'utility'];
    slots.forEach((sl, i) => {
      const full = preset[sl].length === BAG_SIZE[sl];
      this.btn(c, `ds-${sl}`, 28 + i * 164, 162, 156, 50, { label: `${BAG_SLOT_NAME[sl]} ${preset[sl].length}/${BAG_SIZE[sl]}`, color: m.slot === sl ? (full ? 'green' : 'red') : 'wood', size: 12 }, () => (m.slot = sl));
    });

    // 현재 슬롯에 든 카드 (탭하면 빼기)
    darkInset(c, 24, 222, 492, 132, '#3b2214', '#2a1810');
    text(c, '탭하면 빼기', 40, 238, { size: 10, font: 'ko', color: '#a8a29e' });
    const cur = preset[m.slot];
    for (let i = 0; i < BAG_SIZE[m.slot]; i++) {
      const x = 40 + i * 94;
      const y = 250;
      const id = cur[i];
      if (!id) {
        cutRect(c, x, y, 84, 96, 'rgba(255,255,255,0.08)', 4);
        text(c, '+', x + 42, y + 48, { size: 22, align: 'center', font: 'en', color: '#78716c' });
        continue;
      }
      this.miniCard(c, id, x, y, 84, 96);
      this.region(`dcur-${i}`, x, y, 84, 96, () => {
        cur.splice(i, 1);
        m.focus = id;
        audio.play('click');
        this.ctx.save.save();
      });
    }

    // 보유 카드 (탭하면 넣기)
    text(c, '보유 카드 · 탭하면 넣기', 40, 376, { size: 13, font: 'koBold', color: '#fde68a' });
    const pool = Object.keys(BAG_CARDS).filter((id) => slotAccepts(m.slot, id));
    pool.forEach((id, i) => {
      const x = 28 + (i % 5) * 98;
      const y = 390 + Math.floor(i / 5) * 118;
      const owned = camp.unlockedCards.includes(id);
      const n = countIn(preset, id);
      this.miniCard(c, id, x, y, 92, 110, !owned);
      if (!owned) {
        drawSprite(c, 'lock', x + 34, y + 34, 3);
        const from = STAGES.find((s) => s.unlockReward?.includes(id));
        text(c, from ? `${from.id} 클리어` : '잠김', x + 46, y + 100, { size: 10, align: 'center', font: 'koBold', color: '#fca5a5' });
      } else text(c, `${n}/${BAG_MAX_COPIES}`, x + 86, y + 14, { size: 10, align: 'right', font: 'en', color: n >= BAG_MAX_COPIES ? '#fca5a5' : '#ffffff' });
      this.region(`dpool-${id}`, x, y, 92, 110, () => {
        m.focus = id;
        if (!owned) {
          this.toast('아직 해금되지 않은 카드예요');
          return;
        }
        if (cur.length >= BAG_SIZE[m.slot]) this.toast(`${BAG_SLOT_NAME[m.slot]} 슬롯이 가득 찼어요`);
        else if (n >= BAG_MAX_COPIES) this.toast('같은 카드는 3장까지');
        else {
          cur.push(id);
          audio.play('equip');
          this.ctx.save.save();
        }
      });
    });
    if (m.focus) {
      const d = CARD_DEFS[m.focus];
      darkInset(c, 24, 748, 492, 74, '#3b2214', '#2a1810');
      text(c, d.name, 40, 768, { size: 14, font: 'koBold', color: '#fde68a' });
      wrapText(c, d.desc, 456, 12).slice(0, 2).forEach((l, i) => text(c, l, 40, 790 + i * 18, { size: 12, font: 'ko', color: '#e7d7bd' }));
    }
    this.btn(c, 'deck-reset', 28, 834, 230, 56, { label: '기본으로 되돌리기', color: 'wood', size: 13 }, () => {
      camp.presets[camp.activePreset] = defaultPresets()[camp.activePreset];
      this.ctx.save.save();
    });
    const problem = presetProblem(preset);
    this.btn(c, 'deck-done', 270, 834, 242, 56, { label: problem ? `완료 (${problem})` : '완료', color: problem ? 'gold' : 'green', size: problem ? 11 : 15 }, () => this.closeModal(m));
  }

  private miniCard(c: CanvasRenderingContext2D, id: string, x: number, y: number, w: number, h: number, dim = false): void {
    const def = CARD_DEFS[id];
    const col = TYPE_COLOR[def.type];
    cutRect(c, x, y, w, h, OUTLINE, 4);
    cutRect(c, x + 3, y + 3, w - 6, h - 6, dim ? '#57534e' : col.border, 3);
    c.fillStyle = dim ? '#292524' : col.inner;
    c.fillRect(x + 7, y + 7, w - 14, h - 30);
    drawSpriteSized(c, def.spriteKey, x + w / 2, y + 7 + (h - 30) / 2, Math.min(w, h - 24) * 0.62);
    text(c, def.name, x + w / 2, y + h - 12, { size: 11, align: 'center', font: 'koBold', color: '#ffffff', maxWidth: w - 8 });
    if (dim) {
      c.fillStyle = 'rgba(20,13,9,0.45)';
      c.fillRect(x, y, w, h);
    }
  }

  /** 스테이지 시작 시 / 배너 탭 시: 이번 스테이지 목표 안내 카드 */
  openObjective(): void {
    if (this.modals.some((m) => m.kind === 'objective')) return;
    this.open({ kind: 'objective', t: 0 });
  }

  private drawObjective(c: CanvasRenderingContext2D, m: Extract<Modal, { kind: 'objective' }>): void {
    const e = this.ctx.engine;
    if (!e) return;
    const s = e.state;
    const st = this.ctx.stageId ? stageById(this.ctx.stageId) : undefined;
    woodPanel(c, 40, 230, 460, 470, '#2e1b0f');
    text(c, st ? `STAGE ${st.id}` : this.ctx.mode === 'ABYSS' ? `ABYSS ${this.ctx.abyssFloor}F` : 'GOAL', W / 2, 270, { size: 18, align: 'center', font: 'en', color: '#facc15' });
    if (st) text(c, st.name, W / 2, 298, { size: 15, align: 'center', font: 'koBold', color: '#fff7e6' });
    cutRect(c, W / 2 - 50, 314, 100, 22, '#140d09', 3);
    cutRect(c, W / 2 - 48, 316, 96, 18, '#facc15', 2);
    text(c, '이번 목표', W / 2, 325, { size: 12, align: 'center', font: 'koBold', color: '#140d09', outline: null });
    drawSpriteSized(c, objectiveIcon(s.objective), W / 2, 392, 84);
    let y = 460;
    for (const l of wrapText(c, objectiveText(s.objective), 400, 17, 'koBold')) {
      text(c, l, W / 2, y, { size: 17, align: 'center', font: 'koBold', color: '#fde68a' });
      y += 26;
    }
    y += 4;
    const lines = [...objectiveGuide(s.objective), ...(st?.rule ? [`특수 규칙: ${st.rule}`] : [])];
    for (const g of lines) {
      for (const l of wrapText(c, g, 400, 13)) {
        text(c, l, W / 2, y, { size: 13, align: 'center', font: 'ko', color: '#e7d7bd' });
        y += 20;
      }
      y += 4;
    }
    this.btn(c, 'obj-ok', 170, 624, 200, 58, { label: '시작!', color: 'green', size: 16 }, () => this.closeModal(m));
  }

  private drawAbyssReward(c: CanvasRenderingContext2D, m: Extract<Modal, { kind: 'abyssReward' }>): void {
    woodPanel(c, 34, 200, 472, 560, '#2e1b0f');
    text(c, `심연 ${m.floor}층 돌파!`, W / 2, 252, { size: 24, color: '#facc15', align: 'center', font: 'koBold', outlineW: 3 });
    text(c, `다음 층부터 몬스터 공격 +${m.floor}`, W / 2, 286, { size: 13, color: '#fca5a5', align: 'center', font: 'ko' });
    text(c, '보상을 하나 고르세요', W / 2, 316, { size: 14, color: '#fde68a', align: 'center', font: 'ko' });
    const opts: [string, string, BtnColor][] = [
      ['완전 회복', 'HP를 최대치까지', 'green'],
      ['최대 HP +2', '최대 HP와 현재 HP +2', 'red'],
      ['방어막 +4', '다음 층을 방어막과 함께', 'blue'],
    ];
    opts.forEach(([label, sub, col], i) => {
      this.btn(c, `ar-${i}`, 70, 340 + i * 92, 400, 78, { label, sub, color: col, size: 16 }, () => {
        this.closeModal(m);
        this.ctx.actions.abyssPick(i);
      });
    });
    this.btn(c, 'ar-quit', 150, 640, 240, 56, { label: '여기서 기록하고 나가기', color: 'wood', size: 12 }, () => {
      this.closeModal(m);
      this.ctx.actions.abyssPick(-1);
    });
  }

  // ───────────────────────── 대장간 ─────────────────────────

  private tabs(c: CanvasRenderingContext2D, y: number, items: [string, string][], active: string, onPick: (id: string) => void): void {
    const w = 200;
    const x0 = W / 2 - w - 6;
    items.forEach(([id, label], i) => {
      this.btn(c, `tab-${id}`, x0 + i * (w + 12), y, w, 50, { label, color: active === id ? 'gold' : 'wood', size: 14 }, () => onPick(id));
    });
  }

  private drawForge(c: CanvasRenderingContext2D, m: Extract<Modal, { kind: 'forge' }>): void {
    const save = this.ctx.save.data;
    woodPanel(c, 16, 60, 508, 840, '#2e1b0f');
    drawSpriteCentered(c, 'anvil', 90, 110, 4);
    text(c, 'FORGE', W / 2, 104, { size: 26, color: '#facc15', align: 'center', font: 'en', outlineW: 3 });
    text(c, '대장간 · 스테이지 모드 전용 영구 강화', W / 2, 138, { size: 12, color: '#d6b48a', align: 'center', font: 'ko' });
    drawSprite(c, 'coin', 176, 160, 3);
    text(c, `보유 ${fmtNum(save.totalGold)}G`, 208, 172, { size: 16, color: '#fde68a', font: 'koBold' });
    this.tabs(c, 196, [['upgrade', '강화'], ['hero', '영웅']], m.tab, (id) => (m.tab = id as 'upgrade' | 'hero'));

    if (m.tab === 'upgrade') {
      FORGE.forEach((f, i) => {
        const y = 266 + i * 128;
        const lv = save.forge[f.id] ?? 0;
        const max = lv >= f.costs.length;
        darkInset(c, 36, y, 468, 116, '#4a2c18', '#3b2214');
        cutRect(c, 52, y + 20, 76, 76, OUTLINE, 4);
        c.fillStyle = '#2e1b0f';
        c.fillRect(55, y + 23, 70, 70);
        drawSpriteCentered(c, f.icon, 90, y + 58, f.icon === 'sword' ? 3 : 5);
        text(c, f.name, 144, y + 30, { size: 16, font: 'koBold', color: '#fde68a' });
        for (let k = 0; k < f.costs.length; k++) {
          cutRect(c, 144 + k * 24, y + 46, 20, 14, OUTLINE, 2);
          c.fillStyle = k < lv ? '#facc15' : '#3b2214';
          c.fillRect(146 + k * 24, y + 48, 16, 10);
        }
        text(c, f.desc(lv), 144, y + 76, { size: 12, font: 'ko', color: '#e7d7bd', maxWidth: 190 });
        if (!max) text(c, `→ ${f.desc(lv + 1)}`, 144, y + 96, { size: 11, font: 'ko', color: '#86efac', maxWidth: 190 });
        const cost = max ? 0 : f.costs[lv];
        const can = !max && save.totalGold >= cost;
        this.btn(c, `forge-${f.id}`, 348, y + 30, 140, 58, { label: max ? 'MAX' : `${cost}G`, color: max ? 'grey' : can ? 'green' : 'grey', enabled: !max, size: 14 }, () => {
          if (this.ctx.meta.buyForge(f.id)) {
            audio.play('equip');
            this.toast(`${f.name} Lv.${lv + 1}!`);
          } else this.toast('골드가 부족해요');
        });
      });
    } else {
      HERO_CLASSES.forEach((h, i) => {
        const y = 266 + i * 168;
        const owned = save.unlockedClasses.includes(h.id);
        const sel = save.heroClass === h.id;
        darkInset(c, 36, y, 468, 154, sel ? '#4a3a18' : '#4a2c18', sel ? '#facc15' : '#3b2214');
        cutRect(c, 52, y + 18, 110, 118, OUTLINE, 4);
        c.fillStyle = '#f3dcae';
        c.fillRect(55, y + 21, 104, 112);
        drawSpriteCentered(c, h.sprite, 107, y + 77, 6);
        text(c, h.name, 180, y + 36, { size: 20, font: 'koBold', color: '#fde68a' });
        text(c, h.desc, 180, y + 66, { size: 12, font: 'ko', color: '#e7d7bd', maxWidth: 310 });
        const label = sel ? '선택됨' : owned ? '선택' : `${h.cost}G 해금`;
        this.btn(c, `cls-${h.id}`, 180, y + 88, 200, 50, { label, color: sel ? 'grey' : owned ? 'green' : save.totalGold >= h.cost ? 'gold' : 'grey', enabled: !sel, size: 14 }, () => {
          const r = this.ctx.meta.buyOrSelectClass(h.id);
          if (r === 'poor') this.toast('골드가 부족해요');
          else {
            audio.play(r === 'bought' ? 'reward' : 'equip');
            this.toast(r === 'bought' ? `${h.name} 해금!` : `${h.name} 선택`);
          }
        });
      });
    }
    text(c, '데일리 챌린지는 공정성을 위해 강화가 적용되지 않아요', W / 2, 790, { size: 11, color: '#a8a29e', align: 'center', font: 'ko' });
    this.btn(c, 'forge-close', 170, 816, 200, 56, { label: 'CLOSE', color: 'red' }, () => this.closeModal(m));
  }

  // ───────────────────────── 도감 · 업적 ─────────────────────────

  private drawCodex(c: CanvasRenderingContext2D, m: Extract<Modal, { kind: 'codex' }>): void {
    const save = this.ctx.save.data;
    woodPanel(c, 16, 40, 508, 880, '#2e1b0f');
    drawSpriteCentered(c, 'book', 80, 90, 4);
    text(c, m.tab === 'cards' ? 'BESTIARY' : 'ACHIEVEMENTS', W / 2 + 20, 86, { size: 20, color: '#facc15', align: 'center', font: 'en', outlineW: 3 });
    const prog = m.tab === 'cards' ? `카드 도감 ${this.ctx.meta.seenCount()}/${BESTIARY_ORDER.length}` : `업적 ${save.achievements.length}/${ACHIEVEMENTS.length}`;
    text(c, prog, W / 2 + 20, 116, { size: 13, color: '#d6b48a', align: 'center', font: 'ko' });
    this.tabs(c, 138, [['cards', '도감'], ['ach', '업적']], m.tab, (id) => (m.tab = id as 'cards' | 'ach'));

    if (m.tab === 'cards') {
      const tw = 108;
      const th = 96;
      const PER = 20;
      const pages = Math.ceil(BESTIARY_ORDER.length / PER);
      m.page = Math.min(m.page, pages - 1);
      this.btn(c, 'codex-prev', 40, 726, 140, 46, { label: '< 이전', color: 'wood', size: 13, enabled: m.page > 0 }, () => (m.page -= 1));
      text(c, `${m.page + 1} / ${pages}`, W / 2, 750, { size: 13, align: 'center', font: 'en', color: '#fde68a' });
      this.btn(c, 'codex-next', 360, 726, 140, 46, { label: '다음 >', color: 'wood', size: 13, enabled: m.page < pages - 1 }, () => (m.page += 1));
      BESTIARY_ORDER.slice(m.page * PER, m.page * PER + PER).forEach((id, i) => {
        const def = CARD_DEFS[id];
        const col = i % 4;
        const row = Math.floor(i / 4);
        const x = 40 + col * (tw + 8);
        const y = 202 + row * (th + 6);
        const entry = save.bestiary[id];
        const seen = (entry?.seen ?? 0) > 0;
        darkInset(c, x, y, tw, th, seen ? '#4a2c18' : '#24140a', seen ? '#7a4b26' : '#2e1b0f');
        const key = id === 'spikes' || id === 'big_spikes' ? 'spikes_on' : def.spriteKey;
        if (seen) drawSpriteCentered(c, key, x + tw / 2, y + 40, 3);
        else drawSilhouetteCentered(c, key, x + tw / 2, y + 40, 3);
        text(c, seen ? def.name : '???', x + tw / 2, y + 78, { size: 11, align: 'center', font: 'ko', color: seen ? '#fff7e6' : '#6b5a4a', maxWidth: tw - 10 });
        if (seen && isHostile(def.type)) text(c, `x${entry?.slain ?? 0}`, x + tw - 10, y + 16, { size: 8, align: 'right', font: 'en', color: '#fca5a5' });
        this.region(`codex-${id}`, x, y, tw, th, () => this.toast(seen ? `${def.name}: ${def.desc}` : '아직 만나지 못한 카드'));
      });
    } else {
      ACHIEVEMENTS.forEach((a, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const x = 36 + col * 238;
        const y = 202 + row * 98;
        const got = save.achievements.includes(a.id);
        darkInset(c, x, y, 230, 90, got ? '#4a3a18' : '#24140a', got ? '#b45309' : '#2e1b0f');
        if (got) drawSpriteCentered(c, a.icon, x + 34, y + 45, 3);
        else drawSprite(c, 'lock', x + 22, y + 32, 3);
        text(c, a.name, x + 64, y + 26, { size: 13, font: 'koBold', color: got ? '#fde68a' : '#8b7a6a', maxWidth: 156 });
        text(c, a.desc, x + 64, y + 50, { size: 10, font: 'ko', color: got ? '#e7d7bd' : '#6b5a4a', maxWidth: 156 });
        text(c, `+${a.reward}G`, x + 64, y + 72, { size: 9, font: 'en', color: got ? '#4ade80' : '#6b5a4a' });
      });
    }
    this.btn(c, 'codex-close', 170, 850, 200, 56, { label: 'CLOSE', color: 'red' }, () => this.closeModal(m));
  }

  // ───────────────────────── 데일리 캘린더 모달 ─────────────────────────

  private drawDaily(c: CanvasRenderingContext2D, m: Extract<Modal, { kind: 'daily' }>): void {
    const save = this.ctx.save;
    parchmentPanel(c, 10, 14, 520, 932);

    // 헤더: 횃불 + 타이틀 + 트로피
    for (const tx of [36, 354]) {
      if (hasPng('torch')) {
        drawSpriteSized(c, 'torch', tx + 16, 66, 64);
      } else {
        drawSprite(c, 'torch', tx, 40, 4);
        const f = Math.floor(this.time / 110 + tx) % 3;
        c.fillStyle = ['#fde047', '#f97316', '#fff7cc'][f];
        c.fillRect(tx + 12 + (f - 1) * 4, 34 - f * 2, 4, 4);
      }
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
      if (col === 0 && !done) drawSprite(c, 'orc_px', x + cw - 20, y + ch - 19, 1);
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
      ['goblin', '몬스터: 발톱 숫자 = 공격력. 무기 ATK만큼 상쇄'],
      ['sword', '무기: 밟으면 즉시 교체 (약한 무기여도 교체!)'],
      ['potion_red', '포션: 체력 회복 + 중독 해독'],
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
    text(c, '카드 위 칩 = 밟았을 때 결과 미리보기 (빨강 = 위험)', W / 2, 684, { size: 13, align: 'center', font: 'ko', color: '#86efac' });
    text(c, '카드를 길게 누르거나 우클릭하면 상세 정보', W / 2, 708, { size: 13, align: 'center', font: 'ko', color: '#86efac' });
    text(c, '용사가 떠난 칸엔 덱에서 새 카드가 보충됩니다.', W / 2, 736, { size: 13, align: 'center', font: 'ko', color: '#fde68a' });
    text(c, '덱을 모두 소진하고 몬스터를 전멸시키면 CLEAR!', W / 2, 760, { size: 13, align: 'center', font: 'ko', color: '#fde68a' });
    text(c, '모든 퍼즐은 BFS 솔버로 클리어 가능성이 검증됨', W / 2, 784, { size: 12, align: 'center', font: 'ko', color: '#86efac' });
    this.btn(c, 'help-close', 170, 806, 200, 56, { label: 'OK', color: 'green' }, () => this.closeModal());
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
      const lc = this.ctx.lastClear;
      if (this.ctx.stageId && lc) {
        this.starRow(c, lc.stars, W / 2 - 48, 280, 3);
        const extra = [lc.unlocked.length ? `새 카드: ${lc.unlocked.map((id) => CARD_DEFS[id].name).join(', ')}` : '', lc.rewardGold ? `챕터 별 보상 +${lc.rewardGold}G` : ''].filter(Boolean).join(' · ');
        if (extra) text(c, extra, W / 2, 318, { size: 12, align: 'center', font: 'koBold', color: '#f9a8d4', maxWidth: 420 });
      } else text(c, this.ctx.mode === 'DAILY' ? `${formatYMD(this.ctx.dateYMD, '.')} 던전 정복!` : `STAGE ${this.ctx.stage} 정복!`, W / 2, 300, { size: 16, align: 'center', font: 'koBold', color: '#fff7e6' });
    } else {
      const fr = s.failReason;
      text(c, fr ? 'FAILED' : 'GAME OVER', W / 2, 250, { size: 34, align: 'center', font: 'en', color: '#ef4444', outlineW: 4 });
      if (fr) text(c, fr === 'turns' ? '제한 턴 안에 목표를 이루지 못했어요' : '목표를 더 이상 이룰 수 없어요', W / 2, 296, { size: 14, align: 'center', font: 'koBold', color: '#fecaca' });
      else if (this.ctx.mode === 'ABYSS') text(c, `심연 ${this.ctx.abyssFloor}층에서 쓰러졌다`, W / 2, 296, { size: 15, align: 'center', font: 'koBold', color: '#fecaca' });
      else drawSpriteCentered(c, 'skull', W / 2, 300, 3);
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
    if (this.ctx.lastBanked > 0) text(c, `+${this.ctx.lastBanked}G 은행 적립`, 84, 545, { size: 11, font: 'ko', color: '#fde68a' });
    if (m.win && this.ctx.lastScoreWasBest) text(c, 'NEW BEST!', 456, 545, { size: 12, font: 'en', align: 'right', color: Math.floor(this.time / 200) % 2 ? '#4ade80' : '#facc15' });

    if (m.win) {
      this.btn(c, 'r-share', 60, 566, 420, 58, { label: '결과 공유', color: 'blue', size: 16 }, () => this.ctx.actions.share());
      if (this.ctx.mode === 'STAGE') {
        this.btn(c, 'r-next', 60, 634, 260, 62, { label: 'NEXT STAGE', color: 'green', size: 14 }, () => {
          this.closeModal(m);
          this.ctx.actions.nextStage();
        });
      } else if (this.ctx.mode === 'ABYSS') {
        this.btn(c, 'r-next', 60, 634, 260, 62, { label: 'CAMPAIGN', color: 'green', size: 14 }, () => {
          this.closeModal(m);
          this.ctx.actions.goMenu();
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
    } else if (this.ctx.mode === 'RUN') {
      const free = this.ctx.monet.adFree;
      this.btn(c, 'r-revive', 60, 548, 420, 66, { label: 'REVIVE', sub: e.canRevive() ? 'HP 절반으로 부활 + 직전 턴 복귀 (방당 1회)' : '이미 부활을 사용했어요', color: 'green', enabled: e.canRevive(), badge: free ? undefined : 'AD', size: 16 }, () => this.ctx.actions.revive());
      this.btn(c, 'r-undo', 60, 624, 420, 60, { label: 'UNDO', sub: '한 턴 되돌리기', color: 'blue', enabled: e.canUndo(), badge: free ? undefined : e.freeUndos > 0 ? 'FREE' : 'AD' }, () => this.ctx.actions.undo());
      this.btn(c, 'r-end', 60, 694, 420, 60, { label: '원정 끝내기', color: 'red', size: 15 }, () => {
        this.closeModal(m);
        this.ctx.actions.endRun();
      });
    } else {
      const free = this.ctx.monet.adFree;
      this.btn(c, 'r-revive', 60, 548, 420, 66, { label: 'REVIVE', sub: e.canRevive() ? 'HP 5 부활 + 직전 턴 복귀 (판당 1회)' : '이미 부활을 사용했어요', color: 'green', enabled: e.canRevive(), badge: free ? undefined : 'AD', size: 16 }, () => this.ctx.actions.revive());
      this.btn(c, 'r-undo', 60, 624, 205, 60, { label: 'UNDO', color: 'blue', enabled: e.canUndo(), badge: free ? undefined : e.freeUndos > 0 ? 'FREE' : 'AD' }, () => this.ctx.actions.undo());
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

  // ───────────────────────── 던전 원정 (로그라이크) ─────────────────────────

  openRunStart(): void {
    this.open({ kind: 'runStart', t: 0 });
  }
  openRunReward(options: Reward[], title: string, sub: string): void {
    this.open({ kind: 'runReward', t: 0, options, title, sub });
  }
  openRunShop(): void {
    this.open({ kind: 'runShop', t: 0 });
  }
  openRunRest(): void {
    this.open({ kind: 'runRest', t: 0 });
  }
  openRunEvent(ev: EventDef): void {
    this.open({ kind: 'runEvent', t: 0, ev, result: null });
  }
  openRunTreasure(loot: { relic: string | null; gold: number }): void {
    this.open({ kind: 'runTreasure', t: 0, loot });
  }
  openRunEnd(win: boolean, score: number, best: boolean, banked: number): void {
    this.open({ kind: 'runEnd', t: 0, win, score, best, banked });
  }
  openRelics(): void {
    this.open({ kind: 'relics', t: 0 });
  }

  private roomIcon(kind: RoomKind, th: FloorTheme): string {
    switch (kind) {
      case 'fight':
        return ['goblin', 'skeleton', 'gargoyle', 'imp'][th.depth - 1] ?? 'goblin';
      case 'elite':
        return CARD_DEFS[th.elite].spriteKey;
      case 'boss':
        return CARD_DEFS[th.boss].spriteKey;
      case 'treasure':
        return 'gold_chest';
      case 'shop':
        return 'merchant';
      case 'rest':
        return 'torch';
      case 'event':
        return '';
    }
  }

  /** 원정 상단 바: 층 · HP · 골드 · 열쇠 · 무기 · 유물 */
  private runHeader(c: CanvasRenderingContext2D, run: RunState): void {
    const th = FLOOR_THEMES[run.depth - 1];
    c.fillStyle = '#2e1b0f';
    c.fillRect(0, 0, W, 132);
    c.fillStyle = OUTLINE;
    c.fillRect(0, 128, W, 4);
    text(c, `지하 ${run.depth}층 · ${th.name}`, 16, 26, { size: 20, color: '#fde68a', font: 'koBold' });
    this.btn(c, 'rm-home', 464, 8, 66, 42, { label: '', icon: 'home', iconScale: 3, color: 'wood' }, () => this.ctx.actions.goMenu());
    this.btn(c, 'rm-snd', 392, 8, 66, 42, { label: '', icon: this.soundIcon(), iconScale: 3, color: 'wood' }, () => this.ctx.actions.toggleMute());
    const h = run.hero;
    drawSprite(c, 'heart', 12, 54, 3);
    const segs = h.maxHp;
    const segW = Math.max(6, Math.floor((150 - 2 * (segs - 1)) / segs));
    cutRect(c, 45, 53, segW * segs + 2 * (segs - 1) + 6, 26, OUTLINE, 3);
    for (let i = 0; i < segs; i++) {
      c.fillStyle = i < h.hp ? '#ef4444' : '#3b1a1a';
      c.fillRect(48 + i * (segW + 2), 56, segW, 20);
    }
    text(c, `${h.hp}/${h.maxHp}`, 48 + (segW * segs + 2 * (segs - 1)) / 2, 66, { size: 11, align: 'center', font: 'en', outlineW: 2 });
    drawSprite(c, 'coin', 222, 54, 3);
    text(c, `${run.gold}G`, 254, 66, { size: 14, color: '#facc15', font: 'en' });
    for (let i = 0; i < h.keys; i++) drawSprite(c, 'key_small', 330 + i * 18, 58, 2);
    if (h.shield > 0) {
      drawSprite(c, 'shield', 390, 56, 2);
      text(c, `${h.shield}`, 418, 66, { size: 11, font: 'en' });
    }
    const wpn = h.weaponDur > 0 ? `${h.weaponName} ATK ${h.weaponAtk} · 내구 ${h.weaponDur}` : '맨손';
    if (h.weaponDur > 0 && h.weaponSprite) drawSpriteSized(c, h.weaponSprite, 26, 104, 26);
    text(c, wpn, 44, 104, { size: 13, color: h.weaponDur > 0 ? '#fff7e6' : '#a8a29e', font: 'ko', maxWidth: 220 });
    // 유물 아이콘 줄
    const rx0 = 286;
    run.relics.slice(0, 8).forEach((id, k) => {
      const r = relicById(id);
      const x = rx0 + k * 30;
      cutRect(c, x, 90, 28, 28, OUTLINE, 3);
      cutRect(c, x + 2, 92, 24, 24, '#4a2c18', 2);
      drawSpriteSized(c, r.icon, x + 14, 104, 20);
    });
    if (run.relics.length > 8) text(c, `+${run.relics.length - 8}`, rx0 + 8 * 30 + 2, 104, { size: 10, font: 'en' });
    if (!run.relics.length) text(c, '유물 없음', rx0 + 4, 104, { size: 12, color: '#8b6a4a', font: 'ko' });
    this.region('rm-relics', rx0, 88, 250, 32, () => this.openRelics());
  }

  /** 지도 화면: 줄마다 2~3개의 방, 통로, 안개. 빛나는 방을 탭하면 들어간다 */
  drawRunMap(c: CanvasRenderingContext2D): void {
    const run = this.ctx.run;
    if (!run) return;
    const th = FLOOR_THEMES[run.depth - 1];
    // 어두운 동굴 바탕 + 층 테마 색 안개
    c.fillStyle = '#0d0907';
    c.fillRect(0, 0, W, H);
    for (let k = 0; k < 140; k++) {
      const x = (k * 97) % W;
      const y = 140 + ((k * 61) % 660);
      c.fillStyle = k % 3 ? 'rgba(255,240,220,0.025)' : 'rgba(0,0,0,0.35)';
      c.fillRect(x, y, 30 + (k % 5) * 10, 14);
    }
    const fog = c.createRadialGradient(W / 2, 480, 40, W / 2, 480, 420);
    fog.addColorStop(0, `${th.tint}55`);
    fog.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = fog;
    c.fillRect(0, 130, W, 680);
    this.runHeader(c, run);
    const reach = new Set(this.ctx.runReachable());
    const curRow = run.at < 0 ? -1 : run.nodes[run.at].row;
    const top = 212;
    const rowH = 84;
    const pos = (nd: MapNode) => ({ x: 78 + nd.col * 128, y: top + nd.row * rowH });
    const visible = (nd: MapNode) => nd.kind === 'boss' || nd.row <= curRow + 2;
    // 입구 표시
    text(c, '▼ 입구', W / 2, top - 22, { size: 12, align: 'center', color: '#d6b48a', font: 'koBold' });
    // 통로
    for (const a of run.nodes) {
      const pa = pos(a);
      for (const id of a.next) {
        const b = run.nodes[id];
        const pb = pos(b);
        const walked = run.visited.includes(a.id) && run.visited.includes(b.id);
        const live = a.id === run.at && reach.has(b.id);
        c.strokeStyle = walked ? '#c08a4f' : live ? '#facc15' : visible(a) && visible(b) ? '#5c381f' : '#2a211b';
        c.lineWidth = walked || live ? 7 : 5;
        c.beginPath();
        c.moveTo(pa.x, pa.y + 30);
        c.lineTo(pb.x, pb.y - 30);
        c.stroke();
      }
    }
    if (run.at < 0) {
      for (const id of reach) {
        const p = pos(run.nodes[id]);
        c.strokeStyle = '#facc15';
        c.lineWidth = 5;
        c.beginPath();
        c.moveTo(W / 2, top - 12);
        c.lineTo(p.x, p.y - 30);
        c.stroke();
      }
    }
    const pulse = 0.5 + 0.5 * Math.sin(this.time / 170);
    for (const nd of run.nodes) {
      const p = pos(nd);
      const boss = nd.kind === 'boss';
      const w = boss ? 150 : 96;
      const h = boss ? 70 : 62;
      const x = p.x - w / 2;
      const y = p.y - h / 2;
      const done = run.visited.includes(nd.id) && nd.id !== run.at;
      const here = nd.id === run.at;
      const can = reach.has(nd.id);
      const passed = !done && !here && nd.row <= curRow;
      const info = ROOM_INFO[nd.kind];
      cutRect(c, x, y, w, h, OUTLINE, 5);
      if (!visible(nd)) {
        cutRect(c, x + 3, y + 3, w - 6, h - 6, '#1c1714', 4);
        text(c, '?', p.x, p.y, { size: 22, align: 'center', font: 'en', color: '#4a403a' });
        continue;
      }
      cutRect(c, x + 3, y + 3, w - 6, h - 6, done || passed ? '#2a2420' : info.color, 4);
      c.fillStyle = 'rgba(255,255,255,0.08)';
      c.fillRect(x + 6, y + 5, w - 12, 3);
      const ic = this.roomIcon(nd.kind, th);
      c.globalAlpha = passed ? 0.35 : done ? 0.55 : 1;
      if (ic) drawSpriteSized(c, ic, p.x, p.y - 7, boss ? 52 : 40);
      else text(c, '?', p.x, p.y - 7, { size: 24, align: 'center', font: 'en', color: '#c7d2fe' });
      text(c, boss ? `보스 · ${CARD_DEFS[th.boss].name}` : info.name, p.x, y + h - 10, { size: 11, align: 'center', font: 'koBold', outlineW: 2, maxWidth: w - 8 });
      c.globalAlpha = 1;
      if (done) {
        c.strokeStyle = '#22c55e';
        c.lineWidth = 4;
        c.beginPath();
        c.moveTo(x + w - 26, y + 14);
        c.lineTo(x + w - 18, y + 22);
        c.lineTo(x + w - 6, y + 6);
        c.stroke();
      }
      if (here) {
        c.strokeStyle = '#facc15';
        c.lineWidth = 4;
        c.strokeRect(x - 4, y - 4, w + 8, h + 8);
      }
      if (can) {
        c.globalAlpha = 0.5 + pulse * 0.5;
        c.strokeStyle = '#fde68a';
        c.lineWidth = 3;
        c.setLineDash([7, 5]);
        c.strokeRect(x - 5 - pulse * 2, y - 5 - pulse * 2, w + 10 + pulse * 4, h + 10 + pulse * 4);
        c.setLineDash([]);
        c.globalAlpha = 1;
        this.region(`node-${nd.id}`, x - 8, y - 8, w + 16, h + 16, () => this.ctx.actions.pickRoom(nd.id));
      }
    }
    // 용사 말
    const hp = run.at < 0 ? { x: W / 2 - 60, y: top - 24 } : pos(run.nodes[run.at]);
    const bob = Math.sin(this.time / 260) * 3;
    drawSpriteSized(c, classById(this.ctx.save.data.heroClass).sprite, hp.x + (run.at < 0 ? 46 : 54), hp.y - 6 + bob, 44);
    // 하단 안내
    woodPanel(c, 8, 806, 524, 146, '#2e1b0f');
    text(c, '다음 방을 고르세요', 26, 830, { size: 16, color: '#fde68a', font: 'koBold' });
    text(c, '빛나는 방을 탭 · 지나간 줄로는 돌아갈 수 없다', 26, 856, { size: 12, color: '#d6b48a', font: 'ko' });
    const legend: [RoomKind, string][] = [['fight', '전투'], ['elite', '정예·유물'], ['event', '?'], ['shop', '상점'], ['rest', '휴식'], ['treasure', '보물']];
    legend.forEach(([k, label], i) => {
      const lx = 26 + i * 84;
      const ic = this.roomIcon(k, th);
      cutRect(c, lx, 872, 26, 26, OUTLINE, 3);
      cutRect(c, lx + 2, 874, 22, 22, ROOM_INFO[k].color, 2);
      if (ic) drawSpriteSized(c, ic, lx + 13, 885, 20);
      else text(c, '?', lx + 13, 886, { size: 12, align: 'center', font: 'en' });
      text(c, label, lx + 32, 886, { size: 11, color: '#e7d7bd', font: 'ko', maxWidth: 52 });
    });
    text(c, `방 ${run.rooms} · 처치 ${run.kills} · 유물 ${run.relics.length}`, 26, 926, { size: 12, color: '#a8a29e', font: 'ko' });
    this.btn(c, 'rm-relic-btn', 380, 902, 140, 42, { label: '유물 보기', color: 'purple', size: 13 }, () => this.openRelics());
  }

  /** 방 안 HUD 변형 (원정) */
  private drawRunRoomBanner(c: CanvasRenderingContext2D): void {
    const e = this.ctx.engine;
    const run = this.ctx.run;
    if (!e || !run) return;
    const s = e.state;
    const x = 40;
    const y = 128;
    const w = 460;
    const h = 36;
    const left = monstersOnBoard(s);
    const open = left === 0;
    const blink = Math.floor(this.time / 300) % 2 === 0;
    cutRect(c, x, y, w, h, OUTLINE, 5);
    cutRect(c, x + 3, y + 3, w - 6, h - 6, open ? (blink ? '#15803d' : '#166534') : '#3b2214', 4);
    if (open) {
      text(c, '문이 열렸다! 아래 문으로 ▼', x + 14, y + h / 2 + 1, { size: 15, color: '#ffffff', font: 'koBold' });
      text(c, '남은 아이템은 챙겨가세요', x + w - 12, y + h / 2 + 1, { size: 12, color: '#bbf7d0', align: 'right', font: 'ko' });
      this.region('banner', x, y, w, h, () => this.ctx.actions.exitRoom());
    } else {
      drawSpriteSized(c, 'skull', x + 22, y + h / 2, 22);
      text(c, `남은 적 ${left}`, x + 40, y + h / 2 + 1, { size: 15, color: '#fca5a5', font: 'koBold' });
      text(c, '모두 쓰러뜨리면 문이 열린다', x + w - 12, y + h / 2 + 1, { size: 12, color: '#e7d7bd', align: 'right', font: 'ko' });
    }
  }

  private drawRunConsole(c: CanvasRenderingContext2D): void {
    const e = this.ctx.engine;
    const run = this.ctx.run;
    if (!e || !run) return;
    woodPanel(c, 8, 786, 524, 168, '#3b2214');
    const free = this.ctx.monet.adFree;
    const canAct = e.phase === 'PLAYER_TURN';
    const open = monstersOnBoard(e.state) === 0;
    const y = 804;
    const bh = 92;
    this.btn(c, 'undo', 22, y, 117, bh, { label: 'UNDO', icon: 'undo', color: 'blue', enabled: e.canUndo(), badge: free ? undefined : e.freeUndos > 0 ? 'FREE' : 'AD' }, () => this.ctx.actions.undo());
    this.btn(c, 'hint', 147, y, 117, bh, { label: 'HINT', icon: 'bulb', color: 'gold', enabled: canAct && !open, badge: free ? undefined : 'AD' }, () => this.ctx.actions.hint());
    this.btn(c, 'relics', 272, y, 117, bh, { label: '유물', icon: 'star', color: 'purple', badge: run.relics.length ? String(run.relics.length) : undefined }, () => this.openRelics());
    this.btn(c, 'exit', 397, y, 121, bh, { label: '다음 방', icon: 'arrow_down', color: open ? 'green' : 'grey', enabled: open }, () => this.ctx.actions.exitRoom());
    const th = FLOOR_THEMES[run.depth - 1];
    text(c, `${th.name} · 방 ${run.rooms} · 턴 ${e.state.turn} · 처치 ${run.kills + e.state.monstersSlain}`, W / 2, 922, { size: 13, color: '#fde68a', align: 'center', font: 'ko' });
  }

  private drawRunStart(c: CanvasRenderingContext2D, m: Extract<Modal, { kind: 'runStart' }>): void {
    const saved = this.ctx.savedRun();
    woodPanel(c, 30, 150, 480, 660, '#2e1b0f');
    text(c, '던전 원정', W / 2, 196, { size: 28, align: 'center', font: 'koBold', color: '#facc15', outlineW: 3 });
    text(c, 'ROGUELIKE', W / 2, 228, { size: 12, align: 'center', font: 'en', color: '#fca5a5' });
    const lines = [
      '· 지하 4층 던전을 방에서 방으로 뚫고 내려간다',
      '· 갈림길 지도에서 다음 방을 직접 고른다 (전투·정예·상점·휴식·보물·???)',
      '· 방 안 카드는 고정 — 적을 모두 쓰러뜨리면 문이 열린다',
      '· 체력·무기·열쇠·골드·유물은 방을 넘어 이어진다',
      '· 쓰러지면 원정 끝 · 매번 지도와 방이 새로 만들어진다',
    ];
    let y = 270;
    for (const l of lines) {
      for (const w of wrapText(c, l, 420, 14)) {
        text(c, w, 56, y, { size: 14, color: '#e7d7bd', font: 'ko' });
        y += 24;
      }
      y += 4;
    }
    const b = this.ctx.save.data.runBest;
    text(c, `최고 기록: 지하 ${b.depth || '-'}층 · ${fmtNum(b.score)}점 · 완주 ${b.wins}회`, W / 2, y + 14, { size: 13, align: 'center', color: '#fde68a', font: 'koBold' });
    text(c, `직업·대장간 강화가 적용됩니다 (${classById(this.ctx.save.data.heroClass).name})`, W / 2, y + 40, { size: 12, align: 'center', color: '#a8a29e', font: 'ko' });
    if (saved) {
      this.btn(c, 'rs-cont', 60, 598, 420, 70, { label: '이어하기', sub: `지하 ${saved.depth}층 · 방 ${saved.rooms} · HP ${saved.hero.hp}/${saved.hero.maxHp}`, color: 'green', size: 18 }, () => {
        this.closeModal(m);
        this.ctx.actions.continueRun();
      });
      this.btn(c, 'rs-new', 60, 678, 205, 58, { label: '새 원정', sub: '지금 원정 포기', color: 'red', size: 15 }, () => {
        this.closeModal(m);
        this.ctx.actions.startRun();
      });
      this.btn(c, 'rs-close', 275, 678, 205, 58, { label: '닫기', color: 'wood', size: 15 }, () => this.closeModal(m));
    } else {
      this.btn(c, 'rs-new', 60, 620, 420, 76, { label: '원정 시작!', color: 'red', size: 20 }, () => {
        this.closeModal(m);
        this.ctx.actions.startRun();
      });
      this.btn(c, 'rs-close', 170, 710, 200, 54, { label: '닫기', color: 'wood', size: 15 }, () => this.closeModal(m));
    }
  }

  private rewardCard(c: CanvasRenderingContext2D, id: string, r: Reward, x: number, y: number, w: number, h: number, onPick: () => void, price?: number, enabled = true): void {
    const t = rewardText(r);
    const pressed = this.isPressed(id, x, y, w, h);
    const dy = pressed ? 3 : 0;
    cutRect(c, x, y + dy, w, h, OUTLINE, 6);
    const relic = r.kind === 'relic';
    cutRect(c, x + 3, y + 3 + dy, w - 6, h - 6, enabled ? (relic ? '#4c1d95' : '#5c381f') : '#3f3f46', 5);
    c.fillStyle = relic ? '#c4b5fd' : '#c08a4f';
    c.fillRect(x + 8, y + 6 + dy, w - 16, 3);
    cutRect(c, x + 12, y + 12 + dy, h - 24, h - 24, OUTLINE, 4);
    cutRect(c, x + 14, y + 14 + dy, h - 28, h - 28, relic ? '#2e1065' : '#2e1b0f', 3);
    drawSpriteSized(c, t.icon, x + h / 2, y + h / 2 + dy, h - 40);
    const tx = x + h + 2;
    text(c, t.label, tx, y + 26 + dy, { size: 16, font: 'koBold', color: enabled ? '#fff7e6' : '#a1a1aa', maxWidth: w - h - (price !== undefined ? 70 : 12) });
    const lines = wrapText(c, t.sub, w - h - 14, 12);
    lines.slice(0, 2).forEach((l, i) => text(c, l, tx, y + 50 + i * 18 + dy, { size: 12, font: 'ko', color: enabled ? '#e7d7bd' : '#a1a1aa' }));
    if (price !== undefined) {
      drawSprite(c, 'coin', x + w - 66, y + 14 + dy, 2);
      text(c, `${price}`, x + w - 12, y + 24 + dy, { size: 13, font: 'en', align: 'right', color: enabled ? '#facc15' : '#a1a1aa' });
    }
    this.region(id, x, y, w, h, onPick, enabled);
  }

  private drawRunReward(c: CanvasRenderingContext2D, m: Extract<Modal, { kind: 'runReward' }>): void {
    const n = m.options.length;
    const ch = 92;
    const top = 290 - (n - 3) * 46;
    woodPanel(c, 24, top - 120, 492, 120 + n * (ch + 10) + 100, '#2e1b0f');
    text(c, m.title, W / 2, top - 82, { size: 24, align: 'center', font: 'koBold', color: '#facc15', outlineW: 3 });
    text(c, m.sub, W / 2, top - 48, { size: 13, align: 'center', font: 'ko', color: '#fde68a', maxWidth: 440 });
    m.options.forEach((r, i) => {
      this.rewardCard(c, `rw-${i}`, r, 44, top + i * (ch + 10), 452, ch, () => {
        this.closeModal(m);
        this.ctx.actions.runReward(r);
      });
    });
    this.btn(c, 'rw-skip', 170, top + n * (ch + 10) + 16, 200, 50, { label: '건너뛰기', color: 'wood', size: 13 }, () => {
      this.closeModal(m);
      this.ctx.actions.runReward(null);
    });
  }

  private drawRunShop(c: CanvasRenderingContext2D, m: Extract<Modal, { kind: 'runShop' }>): void {
    const run = this.ctx.run;
    if (!run || !run.shop) return;
    woodPanel(c, 16, 70, 508, 840, '#2e1b0f');
    drawSpriteSized(c, 'merchant', 76, 132, 84);
    text(c, '떠돌이 상점', 130, 116, { size: 24, font: 'koBold', color: '#facc15', outlineW: 3 });
    text(c, '"골드만 있으면 뭐든 팔지."', 130, 148, { size: 13, font: 'ko', color: '#e7d7bd' });
    drawSprite(c, 'coin', 366, 104, 3);
    text(c, `${run.gold}G`, 400, 116, { size: 18, font: 'en', color: '#facc15' });
    run.shop.items.forEach((it, i) => {
      const y = 190 + i * 104;
      const can = !it.sold && run.gold >= it.price;
      if (it.sold) {
        cutRect(c, 36, y, 468, 94, OUTLINE, 6);
        cutRect(c, 39, y + 3, 462, 88, '#27201c', 5);
        text(c, `${rewardText(it.reward).label} · 판매 완료`, W / 2, y + 47, { size: 14, align: 'center', font: 'koBold', color: '#78716c' });
        return;
      }
      this.rewardCard(c, `shop-${i}`, it.reward, 36, y, 468, 94, () => this.ctx.actions.runBuy(i), it.price, can);
    });
    this.btn(c, 'shop-leave', 140, 832, 260, 60, { label: '상점 나가기', color: 'green', size: 16 }, () => {
      this.closeModal(m);
      this.ctx.actions.runLeave();
    });
  }

  private drawRunRest(c: CanvasRenderingContext2D, m: Extract<Modal, { kind: 'runRest' }>): void {
    const run = this.ctx.run;
    if (!run) return;
    woodPanel(c, 34, 200, 472, 540, '#2e1b0f');
    const fl = Math.sin(this.time / 120) * 2;
    drawSpriteSized(c, 'torch', W / 2, 270 + fl, 70);
    text(c, '모닥불', W / 2, 330, { size: 24, align: 'center', font: 'koBold', color: '#facc15', outlineW: 3 });
    text(c, '잠시 쉬어 갈 수 있다. 하나만 고르세요', W / 2, 362, { size: 13, align: 'center', font: 'ko', color: '#fde68a' });
    const h = run.hero;
    const opts: [RestChoice, string, string, BtnColor, boolean][] = [
      ['heal', '휴식', `HP +${restHeal(run)} (현재 ${h.hp}/${h.maxHp})`, 'green', h.hp < h.maxHp],
      ['sharpen', '무기 손질', h.weaponDur > 0 ? `${h.weaponName} ATK +1 · 내구 +1` : '무기가 없어요', 'blue', h.weaponDur > 0],
      ['meditate', '명상', '최대 HP +1', 'purple', true],
    ];
    opts.forEach(([id, label, sub, col, en], i) => {
      this.btn(c, `rest-${id}`, 70, 390 + i * 96, 400, 82, { label, sub, color: col, enabled: en, size: 17 }, () => {
        this.closeModal(m);
        this.ctx.actions.runRest(id);
      });
    });
  }

  private drawRunEvent(c: CanvasRenderingContext2D, m: Extract<Modal, { kind: 'runEvent' }>): void {
    const run = this.ctx.run;
    if (!run) return;
    woodPanel(c, 30, 170, 480, 620, '#2e1b0f');
    cutRect(c, W / 2 - 54, 196, 108, 108, OUTLINE, 6);
    cutRect(c, W / 2 - 51, 199, 102, 102, '#312e81', 5);
    drawSpriteSized(c, m.ev.icon, W / 2, 250, 76);
    text(c, m.ev.title, W / 2, 336, { size: 22, align: 'center', font: 'koBold', color: '#facc15', outlineW: 3 });
    let y = 372;
    for (const l of wrapText(c, m.result ?? m.ev.text, 420, 15)) {
      text(c, l, W / 2, y, { size: 15, align: 'center', font: 'ko', color: m.result ? '#bbf7d0' : '#e7d7bd' });
      y += 24;
    }
    if (m.result) {
      this.btn(c, 'ev-ok', 150, 680, 240, 62, { label: '계속', color: 'green', size: 16 }, () => {
        this.closeModal(m);
        this.ctx.actions.runLeave();
      });
      return;
    }
    m.ev.choices.forEach((ch, i) => {
      const en = choiceEnabled(run, ch);
      this.btn(c, `ev-${i}`, 60, 500 + i * 92, 420, 80, { label: ch.label, sub: ch.sub, color: i === 0 ? 'gold' : 'wood', enabled: en, size: 17 }, () => {
        m.result = this.ctx.actions.runEvent(i);
        m.t = 0;
      });
    });
  }

  private drawRunTreasure(c: CanvasRenderingContext2D, m: Extract<Modal, { kind: 'runTreasure' }>): void {
    woodPanel(c, 34, 220, 472, 500, '#2e1b0f');
    const pop = easeOutBack(clamp01(m.t / 400));
    drawSpriteSized(c, 'gold_chest', W / 2, 300, 90 * pop);
    text(c, '보물 상자를 열었다!', W / 2, 380, { size: 22, align: 'center', font: 'koBold', color: '#facc15', outlineW: 3 });
    if (m.loot.relic) {
      this.rewardCard(c, 'tr-relic', { kind: 'relic', id: m.loot.relic }, 50, 410, 440, 96, () => undefined);
    }
    drawSprite(c, 'coin', W / 2 - 50, 532, 3);
    text(c, `+${m.loot.gold}G`, W / 2 - 14, 544, { size: 20, font: 'en', color: '#facc15' });
    this.btn(c, 'tr-ok', 140, 610, 260, 66, { label: '챙기기', color: 'green', size: 18 }, () => {
      this.closeModal(m);
      this.ctx.actions.runTreasure();
    });
  }

  private drawRelics(c: CanvasRenderingContext2D, m: Extract<Modal, { kind: 'relics' }>): void {
    const run = this.ctx.run;
    woodPanel(c, 24, 120, 492, 720, '#2e1b0f');
    this.modalTitle(c, 'RELICS', '이번 원정의 유물 (원정 내내 효과 유지)', 160);
    const list = run?.relics ?? [];
    if (!list.length) text(c, '아직 유물이 없어요. 정예·보물·상점에서 얻을 수 있어요', W / 2, 300, { size: 13, align: 'center', font: 'ko', color: '#a8a29e', maxWidth: 440 });
    list.forEach((id, i) => {
      const r = relicById(id);
      const y = 222 + i * 58;
      if (y > 740) return;
      cutRect(c, 44, y, 452, 52, OUTLINE, 4);
      cutRect(c, 46, y + 2, 448, 48, '#3b2214', 3);
      drawSpriteSized(c, r.icon, 72, y + 26, 34);
      text(c, r.name, 98, y + 16, { size: 14, font: 'koBold', color: '#fde68a' });
      text(c, r.desc, 98, y + 36, { size: 11, font: 'ko', color: '#e7d7bd', maxWidth: 390 });
    });
    this.btn(c, 'rl-close', 170, 768, 200, 54, { label: '닫기', color: 'wood', size: 15 }, () => this.closeModal(m));
  }

  private drawRunEnd(c: CanvasRenderingContext2D, m: Extract<Modal, { kind: 'runEnd' }>): void {
    const run = this.ctx.run;
    woodPanel(c, 34, 200, 472, 560, '#2e1b0f');
    if (m.win) text(c, '원정 완주!', W / 2, 256, { size: 34, align: 'center', font: 'koBold', color: '#facc15', outlineW: 4, shadow: '#b45309' });
    else text(c, '원정 실패', W / 2, 256, { size: 34, align: 'center', font: 'koBold', color: '#ef4444', outlineW: 4 });
    if (run) {
      const th = FLOOR_THEMES[run.depth - 1];
      text(c, m.win ? '화염룡을 쓰러뜨리고 던전을 정복했다!' : `지하 ${run.depth}층 ${th.name}에서 쓰러졌다`, W / 2, 298, { size: 15, align: 'center', font: 'koBold', color: m.win ? '#fde68a' : '#fecaca' });
      darkInset(c, 60, 326, 420, 200, '#3b2214', '#2a1810');
      const rows: [string, string][] = [
        ['도달한 층', `지하 ${run.depth}층`],
        ['지나온 방', `${run.rooms}개`],
        ['처치', `${run.kills}마리`],
        ['유물', `${run.relics.length}개`],
        ['골드', `${run.gold}G`],
      ];
      rows.forEach(([k, v], i) => {
        text(c, k, 84, 352 + i * 34, { size: 14, font: 'ko', color: '#d6b48a' });
        text(c, v, 456, 352 + i * 34, { size: 14, font: 'koBold', align: 'right', color: '#ffffff' });
      });
    }
    text(c, 'SCORE', 84, 556, { size: 14, font: 'en', color: '#facc15' });
    text(c, fmtNum(m.score), 456, 556, { size: 20, font: 'en', align: 'right', color: '#facc15' });
    if (m.best) text(c, 'NEW BEST!', W / 2, 590, { size: 13, font: 'en', align: 'center', color: Math.floor(this.time / 200) % 2 ? '#4ade80' : '#facc15' });
    if (m.banked > 0) text(c, `+${m.banked}G 은행 적립 (대장간에서 사용)`, W / 2, 616, { size: 12, font: 'ko', align: 'center', color: '#fde68a' });
    this.btn(c, 're-again', 60, 650, 205, 62, { label: '새 원정', color: 'red', size: 16 }, () => {
      this.closeModal(m);
      this.ctx.actions.startRun();
    });
    this.btn(c, 're-menu', 275, 650, 205, 62, { label: 'MENU', color: 'wood', size: 16 }, () => {
      this.closeModal(m);
      this.ctx.actions.goMenu();
    });
  }

  get skin(): SkinDef {
    return skinById(this.ctx.save.data.equippedSkin);
  }
}
