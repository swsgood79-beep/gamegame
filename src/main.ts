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
import { buildAbyssFloor, buildCampaignDeck, generateDaily, generateStage } from './engine/DeckGenerator';
import { nextStageId, stageById } from './data/campaign';
import { turnsUntilBoss } from './engine/ObjectiveText';
import { GameEngine } from './engine/GameEngine';
import { BoardRenderer, BOARD_H, BOARD_W, BOARD_X, BOARD_Y, cellAt } from './render/BoardRenderer';
import { H, W } from './render/Draw';
import { loadPngSprites } from './render/PixelSprites';
import { UIManager, type UIActions, type UIContext } from './render/UIManager';
import type { Dir } from './engine/Rules';
import { CLEAR_ALL, isLegalMove, type StartOptions } from './engine/Rules';
import {
  afterRoom, applyEvent, applyReward, applyRest, buildRoom, buy, claimTreasure, descend, enterNode, eventFor, finishRoom, isCombat,
  loadRun, newRun, openShop, openTreasure, reachable, rewardOptions, roomCleared, runScore, saveRun, type MapNode, type Reward, type RestChoice, type RunState,
} from './engine/Run';
import { FLOOR_THEMES, relicById } from './data/run';
import { setCardStyle } from './render/CardArt';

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
  stageId = '';
  abyssFloor = 0;
  lastClear: UIContext['lastClear'] = null;
  /** 무한 심연 진행 상태 (층 사이에 이어지는 체력·무기 등) */
  private abyssRun: { seed: number; start: StartOptions; score: number } | null = null;
  meta: MetaProgress;
  actions: UIActions = this;
  /** 로그라이크 던전 원정 */
  run: RunState | null = null;
  private runNode: MapNode | null = null;
  private treasureLoot: { relic: string | null; gold: number } | null = null;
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
    else if (params.get('run')) this.startRun();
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
      if (!consumed && this.scene === 'GAME' && this.mode === 'RUN' && !this.ui.modalOpen && p.y > BOARD_Y + BOARD_H + 2 && p.y < BOARD_Y + BOARD_H + 26 && Math.abs(p.x - W / 2) < 60) {
        if (this.engine && roomCleared(this.engine.state)) this.exitRoom();
        return;
      }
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
    // 원정: 정리된 방에서 아랫줄에서 아래로 → 다음 방
    if (this.mode === 'RUN' && dir === 'down' && this.engine.phase === 'PLAYER_TURN' && this.engine.state.heroIndex >= 6 && roomCleared(this.engine.state)) {
      this.exitRoom();
      return;
    }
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
    if (!isLegalMove(e.state, cell)) {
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
  private begin(mode: GameMode, label: string, gen: () => ReturnType<typeof generateDaily>, extra?: Partial<StartOptions>): void {
    this.ui.closeAll();
    this.wipe(() => this.loadGame(mode, label, gen, extra));
  }

  private loadGame(mode: GameMode, label: string, gen: () => ReturnType<typeof generateDaily>, extra?: Partial<StartOptions>): void {
    this.scene = 'LOADING';
    this.loadingText = label;
    // 로딩 오버레이를 한 프레임 그린 뒤 BFS 검증 실행
    setTimeout(() => {
      const t0 = performance.now();
      const g = gen();
      const start: StartOptions | undefined =
        mode === 'STAGE' ? { ...this.meta.stageStart(), ...extra } : mode === 'ABYSS' ? (extra as StartOptions) : undefined;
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
      const st = this.stageId ? stageById(this.stageId) : undefined;
      if (st) this.ui.openObjective();
      else if (mode === 'ABYSS') this.ui.toast(`심연 ${this.abyssFloor}층 · 몬스터 공격 +${this.abyssFloor - 1}`);
      else this.ui.toast(g.modifier === 'NONE' ? '던전 입장! 인접 카드를 탭하세요' : `오늘의 룰: ${mod.name}`);
    }, 50);
  }

  startDaily(ymd: string): void {
    this.dateYMD = ymd;
    this.stageId = '';
    this.abyssRun = null;
    this.begin('DAILY', 'BFS 솔버로 클리어 가능성 검증 중', () => generateDaily(ymd));
  }

  startStage(stage: number): void {
    this.stage = Math.max(1, stage);
    this.stageId = '';
    this.abyssRun = null;
    this.begin('STAGE', `STAGE ${this.stage} · BFS 검증 중`, () => generateStage(this.stage));
  }

  nextStage(): void {
    if (!this.stageId) {
      this.startStage(this.stage + 1);
      return;
    }
    const next = nextStageId(this.stageId);
    if (next) this.ui.openBriefing(next);
    else this.ui.openCampaign(4);
  }

  // ───────── v2.0 캠페인 / 무한 심연 ─────────
  startCampaign(id: string): void {
    const st = stageById(id);
    if (!st) return;
    const camp = this.save.data.campaign;
    const preset = camp.presets[camp.activePreset];
    this.stageId = id;
    this.abyssRun = null;
    this.lastClear = null;
    this.begin('STAGE', `STAGE ${id} · ${st.name}`, () => ({ deck: buildCampaignDeck(st, preset), modifier: st.modifier ?? 'NONE', seed: 0, attempts: 1, verified: false }), {
      terrain: st.terrain,
      objective: st.objective,
    });
  }

  startAbyss(): void {
    const base = this.meta.stageStart();
    this.abyssRun = { seed: (Date.now() ^ 0x5eed) >>> 0, start: { ...base, hp: base.maxHp }, score: 0 };
    this.startAbyssFloor(1);
  }

  private startAbyssFloor(floor: number): void {
    const run = this.abyssRun;
    if (!run) return;
    const camp = this.save.data.campaign;
    const f = buildAbyssFloor(floor, camp.presets[camp.activePreset], run.seed);
    this.stageId = '';
    this.abyssFloor = floor;
    this.begin('ABYSS', `무한 심연 ${floor}층${f.boss ? ' · 보스 층' : ''}`, () => ({ deck: f.deck, modifier: 'NONE', seed: run.seed, attempts: 1, verified: false }), {
      ...run.start,
      terrain: f.terrain,
      objective: CLEAR_ALL,
    });
  }

  /** 심연 층 보상 선택 (−1 = 기록하고 나가기) */
  abyssPick(choice: number): void {
    const run = this.abyssRun;
    const e = this.engine;
    if (!run || !e) return;
    if (choice < 0) {
      this.meta.recordAbyss(this.abyssFloor, run.score);
      this.abyssRun = null;
      this.goMenu();
      return;
    }
    const h = e.state.hero;
    const next: StartOptions = {
      ...run.start,
      maxHp: h.maxHp,
      hp: Math.max(1, h.hp),
      keys: h.keys,
      shield: 0,
      weapon: h.weaponDur > 0 ? { atk: h.weaponAtk, dur: h.weaponDur, name: h.weaponName, sprite: h.weaponSprite, id: h.weaponId } : null,
    };
    if (choice === 0) next.hp = next.maxHp;
    if (choice === 1) {
      next.maxHp += 2;
      next.hp = (next.hp ?? 0) + 2;
    }
    if (choice === 2) next.shield = 4;
    run.start = next;
    this.startAbyssFloor(this.abyssFloor + 1);
  }

  // ───────── 로그라이크: 던전 원정 ─────────
  private roomOpened = false;

  runReachable(): number[] {
    return this.run ? reachable(this.run) : [];
  }

  savedRun(): RunState | null {
    return this.run && !this.run.over ? this.run : loadRun();
  }

  private runSkin(): SkinDef {
    const th = FLOOR_THEMES[(this.run?.depth ?? 1) - 1];
    return { ...this.skin, id: `run${th.depth}`, table: [th.tint, th.tint, th.tint] };
  }

  startRun(): void {
    const base = this.meta.stageStart();
    this.run = newRun((Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0, base);
    this.save.data.runBest.runs += 1;
    this.save.save();
    saveRun(this.run);
    this.ui.closeAll();
    this.wipe(() => this.showMap(`지하 1층 · ${FLOOR_THEMES[0].name} — 첫 방을 고르세요`));
  }

  continueRun(): void {
    const r = this.savedRun();
    if (!r) return;
    this.run = r;
    this.ui.closeAll();
    this.wipe(() => {
      if (r.inside && r.at >= 0) this.enterRoom(r.nodes[r.at]);
      else this.showMap('원정을 이어갑니다');
    });
  }

  private showMap(msg?: string): void {
    this.engine = null;
    this.renderer.reset();
    this.renderer.room = null;
    setCardStyle('card');
    this.mode = 'RUN';
    this.scene = 'MAP';
    audio.playMusic('dungeon');
    if (msg) this.ui.toast(msg);
  }

  pickRoom(id: number): void {
    const run = this.run;
    if (!run || this.transition) return;
    const node = enterNode(run, id);
    if (!node) return;
    saveRun(run);
    if (isCombat(node.kind)) this.wipe(() => this.enterRoom(node));
    else this.enterRoom(node);
  }

  /** 방 열기: 전투방은 3x3 방 화면, 나머지는 모달 */
  private enterRoom(node: MapNode): void {
    const run = this.run;
    if (!run) return;
    this.runNode = node;
    this.mode = 'RUN';
    if (!isCombat(node.kind)) {
      this.scene = 'MAP';
      if (node.kind === 'shop') {
        openShop(run, node);
        this.ui.openRunShop();
      } else if (node.kind === 'rest') this.ui.openRunRest();
      else if (node.kind === 'event') this.ui.openRunEvent(eventFor(run, node));
      else if (node.kind === 'treasure') {
        this.treasureLoot = openTreasure(run, node);
        audio.play('coin');
        this.ui.openRunTreasure(this.treasureLoot);
      }
      return;
    }
    this.scene = 'LOADING';
    this.loadingText = node.kind === 'boss' ? '보스방 문을 여는 중' : '방을 살피는 중';
    setTimeout(() => {
      const t0 = performance.now();
      const { state, attempts } = buildRoom(run, node);
      console.info(`[room] depth=${run.depth} node=${node.id} ${node.kind} attempts=${attempts} ${Math.round(performance.now() - t0)}ms`);
      this.engine = new GameEngine({ mode: 'RUN', stage: run.depth, dateYMD: this.dateYMD, deck: [], modifier: 'NONE', verified: true, initial: state });
      this.roomOpened = false;
      this.scene = 'GAME';
      setCardStyle('room');
      this.renderer.room = { open: false, label: '들어온 문', exitLabel: '다음 방' };
      this.meta.markSeen(state.board);
      this.renderer.dealIn();
      const boss = state.board.find((c) => c.type === 'BOSS');
      audio.playMusic(boss ? 'boss' : 'dungeon');
      this.ui.toast(boss ? `보스 ${boss.name}!` : node.kind === 'elite' ? '정예 몬스터의 방!' : '적을 모두 쓰러뜨리면 문이 열린다');
    }, 40);
  }

  exitRoom(): void {
    const e = this.engine;
    const run = this.run;
    const node = this.runNode;
    if (!e || !run || !node || this.mode !== 'RUN' || !roomCleared(e.state) || e.phase !== 'PLAYER_TURN' || this.ui.modalOpen) return;
    const notes = finishRoom(run, e.state);
    saveRun(run);
    audio.play('whoosh');
    if (notes.length) this.ui.toast(notes.join(' · '));
    const opts = rewardOptions(run, node);
    const big = node.kind === 'elite' || node.kind === 'boss';
    if (!opts.length) {
      this.runReward(null);
      return;
    }
    this.ui.openRunReward(opts, node.kind === 'boss' ? '보스 격파!' : big ? '정예 처치!' : '방 정리!', big ? '유물을 하나 고르세요 (원정 내내 효과 유지)' : '보상을 하나 고르세요');
  }

  runReward(r: Reward | null): void {
    const run = this.run;
    if (!run) return;
    if (r) {
      applyReward(run, r);
      audio.play(r.kind === 'relic' ? 'achievement' : 'coin');
      if (r.kind === 'relic') this.ui.toast(`유물 획득: ${relicById(r.id).name}`);
    }
    this.runLeave();
  }

  runBuy(i: number): void {
    const run = this.run;
    const it = run?.shop?.items[i];
    if (!run || !it) return;
    if (buy(run, it)) {
      audio.play('coin');
      saveRun(run);
    } else audio.play('denied');
  }

  runRest(c: RestChoice): void {
    if (!this.run) return;
    this.ui.toast(applyRest(this.run, c));
    audio.play('heal');
    this.runLeave();
  }

  runEvent(i: number): string {
    const run = this.run;
    const node = this.runNode;
    if (!run || !node) return '';
    const ev = eventFor(run, node);
    const msg = applyEvent(run, node, ev.choices[i]);
    saveRun(run);
    audio.play('click');
    if (run.hero.hp <= 0) {
      setTimeout(() => this.endRun(), 300);
    }
    return msg;
  }

  runTreasure(): void {
    if (!this.run || !this.treasureLoot) return;
    claimTreasure(this.run, this.treasureLoot);
    if (this.treasureLoot.relic) this.ui.toast(`유물 획득: ${relicById(this.treasureLoot.relic).name}`);
    this.treasureLoot = null;
    audio.play('achievement');
    this.runLeave();
  }

  /** 방(또는 상점·휴식·이벤트)을 끝내고 지도 / 다음 층 / 완주 */
  runLeave(): void {
    const run = this.run;
    const node = this.runNode;
    if (!run || !node || run.over) return;
    const next = afterRoom(run, node);
    this.runNode = null;
    if (next === 'win') {
      this.endRun();
      return;
    }
    if (next === 'descend') {
      const healed = descend(run);
      saveRun(run);
      const th = FLOOR_THEMES[run.depth - 1];
      this.wipe(() => this.showMap(`지하 ${run.depth}층 · ${th.name} (HP +${healed})`));
      return;
    }
    saveRun(run);
    if (this.scene === 'GAME') this.wipe(() => this.showMap());
  }

  /** 원정 종료 (사망·포기·완주): 기록 + 골드 적립 */
  endRun(): void {
    const run = this.run;
    if (!run) return;
    const e = this.engine;
    if (!run.over) {
      if (e && this.scene === 'GAME') {
        run.gold = e.state.gold;
        run.kills += e.state.monstersSlain;
      }
      run.over = 'dead';
    }
    const win = run.over === 'win';
    const score = runScore(run);
    const b = this.save.data.runBest;
    const best = score > b.score;
    if (best) b.score = score;
    b.depth = Math.max(b.depth, run.depth);
    b.rooms = Math.max(b.rooms, run.rooms);
    if (win) b.wins += 1;
    const banked = this.meta.finishRun({ win, mode: 'RUN', gold: run.gold, hp: run.hero.hp, maxHp: run.hero.maxHp, undoCount: e?.undoCount ?? 0, stage: run.depth });
    for (const a of this.meta.checkAchievements()) this.ui.achievement(a);
    saveRun(null);
    this.ui.closeAll();
    audio.stopMusic(false);
    audio.play(win ? 'victory' : 'gameover');
    if (win) this.renderer.celebrate();
    this.ui.openRunEnd(win, score, best, banked);
  }

  retry(): void {
    if (!this.engine || this.mode === 'RUN') return;
    const cfg = this.engine.config;
    this.ui.closeAll();
    this.closeRun(false);
    this.wipe(() => {
      // 스테이지 모드는 최신 강화/직업을 반영
      const start = cfg.mode === 'STAGE' ? { ...this.meta.stageStart(), terrain: cfg.start?.terrain, objective: cfg.start?.objective } : cfg.start;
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
    if (this.run && !this.run.over) saveRun(this.run);
    this.wipe(() => {
      this.renderer.reset();
      this.renderer.room = null;
      setCardStyle('card');
      this.engine = null;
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
    if (!e || this.runClosed || this.scene !== 'GAME' || this.mode === 'RUN') return;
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
    if (this.mode === 'RUN' && phase === 'VICTORY') {
      // 방 정리: 계속 걸어 다니며 남은 아이템을 챙기고, 아래 문으로 나간다
      e.phase = 'PLAYER_TURN';
      if (!this.roomOpened) {
        this.roomOpened = true;
        audio.play('victory');
        this.renderer.burst(W / 2, BOARD_Y + BOARD_H, ['#facc15', '#86efac', '#22c55e'], 40, 0.4);
        this.ui.toast(this.runNode?.kind === 'boss' ? '보스 격파! 아래 문이 열렸다 ▼' : '방 정리! 아래 문이 열렸다 ▼');
      }
      if (this.queuedDir) this.flushQueued();
      return;
    }
    if (phase === 'GAME_OVER') {
      audio.play('gameover');
      audio.stopMusic(false);
      // 패배 골드는 결과창을 떠날 때(재시도/메뉴) 적립 — 부활/UNDO 기회를 남겨둔다
      this.lastBanked = Math.floor(e.state.gold / 2);
      if (this.mode === 'ABYSS' && this.abyssRun) this.meta.recordAbyss(this.abyssFloor - 1, this.abyssRun.score + e.score);
      this.renderer.shake(10);
      setTimeout(() => e === this.engine && e.phase === 'GAME_OVER' && this.ui.openResult(false), 650);
      return;
    } else if (phase === 'VICTORY') {
      const score = e.score;
      this.lastScoreWasBest = score > this.save.data.bestScore;
      if (this.mode === 'DAILY') this.save.recordDaily(this.dateYMD, score);
      else if (this.stageId) this.lastClear = this.meta.recordStageClear(this.stageId, e.state.hero.hp, e.undoCount);
      else if (this.mode === 'STAGE') this.save.recordStage(this.stage, score);
      if (this.mode === 'ABYSS' && this.abyssRun) {
        this.abyssRun.score += score;
        this.meta.recordAbyss(this.abyssFloor, this.abyssRun.score);
      }
      this.closeRun(true);
      audio.stopMusic(false);
      audio.play('victory');
      this.renderer.burst(W / 2, 400, ['#facc15', '#fde68a', '#22c55e', '#38bdf8', '#ef4444'], 80, 0.5);
      this.renderer.celebrate();
      const floor = this.abyssFloor;
      setTimeout(() => e === this.engine && (this.mode === 'ABYSS' ? this.ui.openAbyssReward(floor) : this.ui.openResult(true)), 700);
    } else {
      this.bossWarning(e);
      if (this.queuedDir) this.flushQueued();
    }
  }

  /** 보스 접근 경고: 3턴 전부터 경고음, 1턴 전엔 안내 */
  private bossWarning(e: GameEngine): void {
    if (this.mode === 'DAILY' || e.state.board.some((c) => c.type === 'BOSS')) return;
    const b = turnsUntilBoss(e.state);
    if (!b || b.turns > 3) return;
    audio.play('curse');
    if (b.turns === 1) this.ui.toast('다음 턴에 보스가 나타납니다!');
  }

  private flushQueued(): void {
    if (this.queuedDir) {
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
    const inRun = this.mode === 'RUN' && (this.scene === 'GAME' || this.scene === 'MAP');
    this.renderer.drawTable(c, inRun ? this.runSkin() : this.skin);
    if (this.renderer.room && this.engine) this.renderer.room.open = this.mode === 'RUN' && roomCleared(this.engine.state);

    this.ui.beginFrame();
    if (this.scene === 'GAME' && this.engine) {
      const e = this.engine;
      this.renderer.render(c, e.state, {
        interactive: e.phase === 'PLAYER_TURN' && !this.ui.modalOpen && !this.inputLocked(),
        skin: this.skin,
        heroSprite: e.config.mode !== 'DAILY' ? classById(this.save.data.heroClass).sprite : 'hero',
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
