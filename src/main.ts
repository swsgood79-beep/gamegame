import galmuriUrl from 'galmuri/dist/Galmuri11.woff2?url';
import galmuriBoldUrl from 'galmuri/dist/Galmuri11-Bold.woff2?url';
import pressStartUrl from '@fontsource/press-start-2p/files/press-start-2p-latin-400-normal.woff2?url';

import { audio } from './core/AudioSynth';
import { MockMonetization } from './core/Monetization';
import { toYMD } from './core/PRNG';
import { MetaProgress, SaveManager, type RunSummary } from './core/SaveManager';
import { buildShareText, copyText } from './core/Share';
import { modifierById } from './data/modifiers';
import { classById } from './data/meta';
import { skinById, type SkinDef } from './data/skins';
import type { BoardSnapshot, GameMode, MoveResult } from './data/types';
import type { IAPProduct } from './core/Monetization';
import { generateDaily, generateStage } from './engine/DeckGenerator';
import { GameEngine } from './engine/GameEngine';
import { BoardRenderer, BOARD_H, BOARD_W, BOARD_X, BOARD_Y, cellAt } from './render/BoardRenderer';
import { H, W } from './render/Draw';
import { loadPngSprites } from './render/PixelSprites';
import { UIManager, type UIActions, type UIContext } from './render/UIManager';
import type { Dir } from './engine/Rules';
import { isAdjacent } from './engine/Rules';

class App implements UIContext, UIActions {
  scene: UIContext['scene'] = 'LOADING';
  save = new SaveManager();
  monet: MockMonetization;
  engine: GameEngine | null = null;
  mode: GameMode = 'STAGE';
  stage = 1;
  dateYMD = toYMD(new Date());
  today = toYMD(new Date());
  loadingText = '폰트 로딩';
  lastScoreWasBest = false;
  lastBanked = 0;
  meta: MetaProgress;
  actions: UIActions = this;
  private runClosed = false;
  private transition: { t: number; dur: number; mid: (() => void) | null } | null = null;

  private canvas: HTMLCanvasElement;
  private c: CanvasRenderingContext2D;
  private renderer = new BoardRenderer();
  private ui: UIManager;
  private res = 2;
  private last = performance.now();
  private swipeStart: { x: number; y: number; inBoard: boolean } | null = null;
  private longPressTimer: number | null = null;
  private longPressed = false;
  private queuedDir: Dir | null = null;

  constructor() {
    this.canvas = document.getElementById('game') as HTMLCanvasElement;
    this.c = this.canvas.getContext('2d')!;
    this.meta = new MetaProgress(this.save);
    this.ui = new UIManager(this);
    this.monet = new MockMonetization(this.ui, this.save);
    audio.muted = this.save.data.muted;
    audio.musicOn = this.save.data.musicOn;
    this.resize();
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      audio.setBackground(document.hidden);
      if (document.hidden) this.save.save();
    });
    this.bindInput();
    requestAnimationFrame((t) => this.frame(t));
    void this.boot();
  }

  get skin(): SkinDef {
    return skinById(this.save.data.equippedSkin);
  }

  private async boot(): Promise<void> {
    const faces = [
      new FontFace('Galmuri11', `url(${galmuriUrl})`),
      new FontFace('Galmuri11 Bold', `url(${galmuriBoldUrl})`),
      new FontFace('Press Start 2P', `url(${pressStartUrl})`),
    ];
    const spritesLoaded = loadPngSprites().catch(() => 0);
    await Promise.all(
      faces.map((f) =>
        f
          .load()
          .then((ff) => document.fonts.add(ff))
          .catch(() => undefined),
      ),
    );
    console.info(`[sprites] ${await spritesLoaded} PNG loaded`);
    const params = new URLSearchParams(location.search);
    if (params.get('daily')) this.startDaily(params.get('daily') === 'today' ? this.today : params.get('daily')!);
    else if (params.get('stage')) this.startStage(parseInt(params.get('stage')!, 10) || 1);
    else {
      this.scene = 'MENU';
      audio.playMusic('menu');
    }
  }

  /** 픽셀 디졸브 화면 전환: 덮기 → mid 실행 → 걷기 */
  private wipe(mid: () => void): void {
    if (this.transition) {
      mid();
      return;
    }
    audio.play('whoosh');
    this.transition = { t: 0, dur: 520, mid };
  }

  private drawTransition(c: CanvasRenderingContext2D, dt: number): void {
    const tr = this.transition;
    if (!tr) return;
    tr.t += dt;
    const half = tr.dur / 2;
    if (tr.t >= half && tr.mid) {
      const fn = tr.mid;
      tr.mid = null;
      fn();
    }
    const k = tr.t < half ? tr.t / half : 1 - (tr.t - half) / half;
    const bs = 36;
    c.fillStyle = '#0b0705';
    for (let y = 0; y < H; y += bs) {
      for (let x = 0; x < W; x += bs) {
        const n = (((x * 7 + y * 13) % 97) / 97) * 0.6 + (y / H) * 0.4;
        if (n < k * 1.05) c.fillRect(x, y, bs, bs);
      }
    }
    if (tr.t >= tr.dur) this.transition = null;
  }

  // ───────── 화면 크기: 540x960 논리 해상도, 정수배 내부 해상도 ─────────
  private resize(): void {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const scale = Math.min(vw / W, vh / H);
    const cssW = Math.floor(W * scale);
    const cssH = Math.floor(H * scale);
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
    this.res = Math.max(1, Math.min(3, Math.round(scale * (window.devicePixelRatio || 1))));
    this.canvas.width = W * this.res;
    this.canvas.height = H * this.res;
  }

  private toLogical(ev: PointerEvent): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    return { x: ((ev.clientX - r.left) / r.width) * W, y: ((ev.clientY - r.top) / r.height) * H };
  }

  // ───────── 입력 라우터: 탭 / 스와이프 / 키보드 ─────────
  private bindInput(): void {
    this.canvas.addEventListener('pointerdown', (ev) => {
      audio.unlock();
      const p = this.toLogical(ev);
      this.ui.pointerDown(p.x, p.y);
      const inBoard = p.x >= BOARD_X - 10 && p.x <= BOARD_X + BOARD_W + 10 && p.y >= BOARD_Y - 10 && p.y <= BOARD_Y + BOARD_H + 10;
      this.swipeStart = { x: p.x, y: p.y, inBoard };
      this.canvas.setPointerCapture(ev.pointerId);
      // 길게 누르기 → 카드 정보
      this.longPressed = false;
      if (this.longPressTimer) clearTimeout(this.longPressTimer);
      if (inBoard && this.scene === 'GAME' && !this.ui.modalOpen && ev.button === 0) {
        this.longPressTimer = window.setTimeout(() => {
          const st = this.swipeStart;
          const cur = this.ui.pointer;
          if (st && cur.down && Math.hypot(cur.x - st.x, cur.y - st.y) < 14) {
            this.longPressed = true;
            this.showCardInfo(cellAt(st.x, st.y));
          }
        }, 420);
      }
    });
    this.canvas.addEventListener('pointermove', (ev) => {
      const p = this.toLogical(ev);
      this.ui.pointerMove(p.x, p.y);
      this.renderer.hoverCell = ev.pointerType === 'mouse' ? cellAt(p.x, p.y) : -1;
    });
    this.canvas.addEventListener('pointerleave', () => (this.renderer.hoverCell = -1));
    this.canvas.addEventListener('pointerup', (ev) => {
      const p = this.toLogical(ev);
      if (this.longPressTimer) clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
      if (this.longPressed) {
        this.longPressed = false;
        this.swipeStart = null;
        this.ui.pointer.down = false;
        return;
      }
      const consumed = this.ui.pointerUp(p.x, p.y);
      const st = this.swipeStart;
      this.swipeStart = null;
      if (consumed || !st || !st.inBoard || this.scene !== 'GAME' || this.ui.modalOpen) return;
      const dx = p.x - st.x;
      const dy = p.y - st.y;
      if (Math.hypot(dx, dy) > 36) {
        const dir: Dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
        this.tryDir(dir);
      } else {
        const cell = cellAt(p.x, p.y);
        if (cell >= 0) this.tryMove(cell);
      }
    });
    this.canvas.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      if (this.scene !== 'GAME' || this.ui.modalOpen) return;
      const p = this.toLogical(ev as PointerEvent);
      this.showCardInfo(cellAt(p.x, p.y));
    });
    this.canvas.addEventListener('pointercancel', () => {
      this.swipeStart = null;
      this.ui.pointer.down = false;
    });
    window.addEventListener('keydown', (ev) => {
      audio.unlock();
      const k = ev.key.toLowerCase();
      if (k === 'escape') {
        this.ui.back();
        return;
      }
      if (this.scene !== 'GAME' || this.ui.modalOpen) return;
      const map: Record<string, Dir> = { arrowup: 'up', w: 'up', arrowdown: 'down', s: 'down', arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right' };
      if (map[k]) {
        ev.preventDefault();
        this.tryDir(map[k]);
      } else if (k === 'z' || k === 'u') this.undo();
      else if (k === 'h') this.hint();
      else if (k === 'r') this.retry();
    });
  }

  private inputLocked(): boolean {
    return this.renderer.blocking || this.transition !== null;
  }

  private tryDir(dir: Dir): void {
    if (!this.engine || this.inputLocked()) return;
    if (this.engine.phase === 'ANIMATING') {
      this.queuedDir = dir; // 연타 입력은 1개까지 버퍼링
      return;
    }
    const prev = this.engine.state;
    const r = this.engine.moveDir(dir);
    if (r) this.onMoved(r, prev);
  }

  private tryMove(cell: number): void {
    const e = this.engine;
    if (!e || !e.canMove() || this.inputLocked()) return;
    if (!isAdjacent(e.state.heroIndex, cell)) {
      // 멀리 있는 카드나 용사를 탭하면 정보 팝업
      this.showCardInfo(cell);
      return;
    }
    const prev = e.state;
    const r = e.move(cell);
    if (r) this.onMoved(r, prev);
  }

  private showCardInfo(cell: number): void {
    const e = this.engine;
    if (!e || cell < 0 || e.phase === 'ANIMATING') return;
    const heroSprite = e.config.mode === 'STAGE' ? classById(this.save.data.heroClass).sprite : 'hero';
    this.ui.openCardInfo(e.state.board[cell], e.state, cell, heroSprite);
  }

  private onMoved(r: MoveResult, prev: BoardSnapshot): void {
    this.renderer.startMove(r, prev);
    this.meta.recordKill(r.consumed);
    this.meta.markSeen(r.state.board);
    this.save.save();
  }

  // ───────── 게임 시작 ─────────
  private begin(mode: GameMode, label: string, gen: () => ReturnType<typeof generateDaily>): void {
    this.ui.closeAll();
    this.wipe(() => this.loadGame(mode, label, gen));
  }

  private loadGame(mode: GameMode, label: string, gen: () => ReturnType<typeof generateDaily>): void {
    this.scene = 'LOADING';
    this.loadingText = label;
    // 로딩 오버레이를 한 프레임 그린 뒤 BFS 검증 실행
    setTimeout(() => {
      const t0 = performance.now();
      const g = gen();
      const start = mode === 'STAGE' ? this.meta.stageStart() : undefined;
      this.engine = new GameEngine({ mode, stage: this.stage, dateYMD: this.dateYMD, deck: g.deck, modifier: g.modifier, verified: g.verified, start });
      this.mode = mode;
      this.scene = 'GAME';
      this.runClosed = false;
      this.lastBanked = 0;
      this.meta.markSeen(this.engine.state.board);
      this.renderer.dealIn();
      audio.playMusic('dungeon');
      const ms = Math.round(performance.now() - t0);
      console.info(`[deck] seed=${g.seed} attempts=${g.attempts} verified=${g.verified} ${ms}ms`);
      const mod = modifierById(g.modifier);
      this.ui.toast(g.modifier === 'NONE' ? '던전 입장! 인접 카드를 탭하세요' : `오늘의 룰: ${mod.name}`);
    }, 50);
  }

  startDaily(ymd: string): void {
    this.dateYMD = ymd;
    this.begin('DAILY', 'BFS 솔버로 클리어 가능성 검증 중', () => generateDaily(ymd));
  }

  startStage(stage: number): void {
    this.stage = Math.max(1, stage);
    this.begin('STAGE', `STAGE ${this.stage} · BFS 검증 중`, () => generateStage(this.stage));
  }

  nextStage(): void {
    this.startStage(this.stage + 1);
  }

  retry(): void {
    if (!this.engine) return;
    const cfg = this.engine.config;
    this.ui.closeAll();
    this.closeRun(false);
    this.wipe(() => {
      // 스테이지 모드는 최신 강화/직업을 반영
      const start = cfg.mode === 'STAGE' ? this.meta.stageStart() : cfg.start;
      this.engine = new GameEngine({ ...cfg, start });
      this.runClosed = false;
      this.lastBanked = 0;
      this.renderer.dealIn();
      this.ui.toast('다시 도전!');
    });
  }

  goMenu(): void {
    this.ui.closeAll();
    this.closeRun(false);
    this.wipe(() => {
      this.renderer.reset();
      this.scene = 'MENU';
      audio.playMusic('menu');
    });
  }

  /** 사운드 3단계: 전체 ON → 효과음만 → 전체 OFF */
  toggleMute(): void {
    const d = this.save.data;
    if (!d.muted && d.musicOn) d.musicOn = false;
    else if (!d.muted) d.muted = true;
    else {
      d.muted = false;
      d.musicOn = true;
    }
    audio.muted = d.muted;
    audio.musicOn = d.musicOn;
    audio.refreshMusic();
    this.save.save();
    this.ui.toast(d.muted ? '사운드 OFF' : d.musicOn ? '음악 + 효과음 ON' : '효과음만 ON');
  }

  /** 판이 끝나거나 중도 이탈할 때 골드 적립 + 업적 체크 (판당 1회) */
  private closeRun(win: boolean): void {
    const e = this.engine;
    if (!e || this.runClosed || this.scene !== 'GAME') return;
    if (!win && e.state.turn === 0) return;
    this.runClosed = true;
    const s = e.state;
    const sum: RunSummary = { win, mode: this.mode, gold: s.gold, hp: s.hero.hp, maxHp: s.hero.maxHp, undoCount: e.undoCount, stage: this.stage };
    this.lastBanked = this.meta.finishRun(sum);
    for (const a of this.meta.checkAchievements(sum)) this.ui.achievement(a);
  }

  equipSkin(id: string): void {
    this.save.data.equippedSkin = id;
    this.save.save();
  }

  purchase(sku: IAPProduct): void {
    void this.monet.purchaseIAP(sku);
  }

  // ───────── 수익화 연동 액션 ─────────
  undo(): void {
    const e = this.engine;
    if (!e || !e.canUndo() || this.renderer.animating) {
      this.ui.toast('되돌릴 턴이 없어요');
      return;
    }
    const apply = (free: boolean) => {
      if (e !== this.engine || !e.canUndo()) return;
      e.undo();
      this.runClosed = false;
      this.renderer.reset();
      this.ui.closeAll();
      this.ui.toast(free ? '무료 UNDO 사용! (판당 1회, -50점)' : 'UNDO! 직전 턴 복원 (-50점)');
    };
    if (e.freeUndos > 0 && !this.monet.adFree) {
      e.freeUndos -= 1;
      apply(true);
      return;
    }
    void this.monet.showRewardedAd('undo_last_move', () => apply(false));
  }

  hint(): void {
    const e = this.engine;
    if (!e || e.phase !== 'PLAYER_TURN') return;
    void this.monet.showRewardedAd('hint_best_step', () => {
      if (e !== this.engine) return;
      const t0 = performance.now();
      const idx = e.hint();
      console.info(`[hint] best=${idx} ${(performance.now() - t0).toFixed(1)}ms`);
      this.renderer.setHint(idx, 3000);
      audio.play('hint');
    });
  }

  revive(): void {
    const e = this.engine;
    if (!e || !e.canRevive()) return;
    void this.monet.showRewardedAd('revive_once', () => {
      if (e !== this.engine || !e.revive()) return;
      this.runClosed = false;
      this.renderer.reset();
      this.ui.closeAll();
      this.ui.toast('부활! HP 5 회복');
      audio.play('heal');
    });
  }

  share(): void {
    const e = this.engine;
    if (!e) return;
    const txt = buildShareText({
      mode: this.mode,
      dateYMD: this.dateYMD,
      stage: this.stage,
      modifierName: modifierById(e.state.modifier).name,
      win: e.phase === 'VICTORY',
      state: e.state,
      score: e.score,
      streak: this.save.data.dailyStreak,
    });
    console.info(txt);
    void copyText(txt).then((ok) => this.ui.toast(ok ? '결과가 클립보드에 복사됐어요!' : '복사 실패: 콘솔을 확인하세요'));
  }

  private onTurnFinished(): void {
    const e = this.engine;
    if (!e) return;
    const phase = e.finishTurn();
    if (phase === 'GAME_OVER') {
      audio.play('gameover');
      audio.stopMusic(false);
      // 패배 골드는 결과창을 떠날 때(재시도/메뉴) 적립 — 부활/UNDO 기회를 남겨둔다
      this.lastBanked = Math.floor(e.state.gold / 2);
      this.renderer.shake(10);
      setTimeout(() => e === this.engine && e.phase === 'GAME_OVER' && this.ui.openResult(false), 650);
    } else if (phase === 'VICTORY') {
      const score = e.score;
      this.lastScoreWasBest = score > this.save.data.bestScore;
      if (this.mode === 'DAILY') this.save.recordDaily(this.dateYMD, score);
      else this.save.recordStage(this.stage, score);
      this.closeRun(true);
      audio.stopMusic(false);
      audio.play('victory');
      this.renderer.burst(W / 2, 400, ['#facc15', '#fde68a', '#22c55e', '#38bdf8', '#ef4444'], 80, 0.5);
      this.renderer.celebrate();
      setTimeout(() => e === this.engine && this.ui.openResult(true), 700);
    } else if (this.queuedDir) {
      const d = this.queuedDir;
      this.queuedDir = null;
      this.tryDir(d);
    }
  }

  // ───────── 60fps 루프 ─────────
  private frame(now: number): void {
    const dt = Math.min(50, now - this.last);
    this.last = now;
    if (this.renderer.update(dt)) this.onTurnFinished();
    this.ui.update(dt);

    const c = this.c;
    c.setTransform(this.res, 0, 0, this.res, 0, 0);
    c.imageSmoothingEnabled = false;
    c.fillStyle = '#1a0f08';
    c.fillRect(0, 0, W, H);
    this.renderer.drawTable(c, this.skin);

    this.ui.beginFrame();
    if (this.scene === 'GAME' && this.engine) {
      const e = this.engine;
      this.renderer.render(c, e.state, {
        interactive: e.phase === 'PLAYER_TURN' && !this.ui.modalOpen && !this.inputLocked(),
        skin: this.skin,
        heroSprite: e.config.mode === 'STAGE' ? classById(this.save.data.heroClass).sprite : 'hero',
      });
      if (e.phase === 'PLAYER_TURN' || e.phase === 'ANIMATING') {
        audio.playMusic(e.state.board.some((card) => card.type === 'BOSS') ? 'boss' : 'dungeon');
      }
    }
    this.ui.drawScene(c);
    this.ui.drawOverlays(c);
    this.drawTransition(c, dt);
    requestAnimationFrame((t) => this.frame(t));
  }
}

// 디버그/자동화 테스트용 핸들
(window as unknown as { gridApp: App }).gridApp = new App();
