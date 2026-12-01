import { ACHIEVEMENTS, FORGE, HERO_CLASSES, classById, type AchievementDef } from '../data/meta';
import { BASE_BAG_CARDS, CHAPTER_STAR_REWARDS, STAGES, defaultPresets, stageById, starsFor } from '../data/campaign';
import { BESTIARY_ORDER, HERO_MAX_HP, isHostile } from '../data/cards';
import type { Card, RunBonus, SaveData } from '../data/types';
import type { StartOptions } from '../engine/Rules';
import { DEFAULT_SKIN, SKINS } from '../data/skins';
import { fromYMD, toYMD } from './PRNG';

const KEY = 'grid9_dungeon_save_v1';

function defaults(): SaveData {
  return {
    bestScore: 0,
    highestStage: 1,
    totalGold: 0,
    dailyStreak: 0,
    completedDates: [],
    dailyScores: {},
    equippedSkin: DEFAULT_SKIN,
    unlockedSkins: SKINS.filter((s) => !s.bundle).map((s) => s.id),
    muted: false,
    musicOn: true,
    heroClass: 'knight',
    unlockedClasses: ['knight'],
    forge: {},
    achievements: [],
    bestiary: {},
    stats: { kills: 0, bossKills: 0, mimicKills: 0, clears: 0, runs: 0 },
    campaign: { stars: {}, unlockedCards: BASE_BAG_CARDS.slice(), presets: defaultPresets(), activePreset: 0, claimed: [], abyssBest: { floor: 0, score: 0 } },
    runBest: { depth: 0, rooms: 0, score: 0, wins: 0, runs: 0 },
    perks: { noAdsUnlimitedUndo: false, retroSkinBundle: false, archivePass: false },
  };
}

/** localStorage 저장 (연속 출석, 해금 스킨, 아카이브, 최고 점수) */
export class SaveManager {
  data: SaveData;

  constructor() {
    this.data = defaults();
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SaveData>;
        this.data = { ...defaults(), ...parsed, perks: { ...defaults().perks, ...(parsed.perks ?? {}) }, stats: { ...defaults().stats, ...(parsed.stats ?? {}) }, campaign: { ...defaults().campaign, ...(parsed.campaign ?? {}) }, runBest: { ...defaults().runBest, ...(parsed.runBest ?? {}) } };
      }
    } catch {
      /* 저장소 접근 불가(사생활 보호 모드 등) — 기본값으로 진행 */
    }
    this.data.dailyStreak = this.computeStreak(toYMD(new Date()));
  }

  save(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch {
      /* ignore */
    }
  }

  isCompleted(ymd: string): boolean {
    return this.data.completedDates.includes(ymd);
  }

  /** 오늘(또는 어제)까지 끊기지 않고 이어진 클리어 일수 */
  computeStreak(todayYMD: string): number {
    const set = new Set(this.data.completedDates);
    const d = fromYMD(todayYMD);
    if (!set.has(todayYMD)) d.setDate(d.getDate() - 1);
    let n = 0;
    while (set.has(toYMD(d))) {
      n++;
      d.setDate(d.getDate() - 1);
    }
    return n;
  }

  recordDaily(ymd: string, score: number): void {
    if (!this.isCompleted(ymd)) this.data.completedDates.push(ymd);
    this.data.dailyScores[ymd] = Math.max(this.data.dailyScores[ymd] ?? 0, score);
    this.data.dailyStreak = this.computeStreak(toYMD(new Date()));
    this.data.bestScore = Math.max(this.data.bestScore, score);
    this.save();
  }

  recordStage(stage: number, score: number): void {
    this.data.highestStage = Math.max(this.data.highestStage, stage + 1);
    this.data.bestScore = Math.max(this.data.bestScore, score);
    this.save();
  }

  unlockBundle(): void {
    this.data.perks.retroSkinBundle = true;
    for (const s of SKINS) if (!this.data.unlockedSkins.includes(s.id)) this.data.unlockedSkins.push(s.id);
    this.save();
  }
}

// ───────── 메타 진행 (도감 / 업적 / 대장간 / 직업) ─────────

export interface RunSummary {
  win: boolean;
  mode: 'DAILY' | 'STAGE' | 'ABYSS' | 'RUN';
  gold: number;
  hp: number;
  maxHp: number;
  undoCount: number;
  stage: number;
}

export class MetaProgress {
  constructor(private sm: SaveManager) {}

  private get d(): SaveData {
    return this.sm.data;
  }

  markSeen(cards: Card[]): void {
    for (const c of cards) {
      if (c.type === 'HERO' || c.type === 'EMPTY') continue;
      const e = (this.d.bestiary[c.id] ??= { seen: 0, slain: 0 });
      if (e.seen === 0) e.seen = 1;
    }
  }

  recordKill(c: Card): void {
    if (!isHostile(c.type)) return;
    const e = (this.d.bestiary[c.id] ??= { seen: 1, slain: 0 });
    e.slain += 1;
    this.d.stats.kills += 1;
    if (c.type === 'BOSS') this.d.stats.bossKills += 1;
    if (c.type === 'MIMIC') this.d.stats.mimicKills += 1;
  }

  seenCount(): number {
    return BESTIARY_ORDER.filter((id) => (this.d.bestiary[id]?.seen ?? 0) > 0).length;
  }

  /** 판 종료: 승리 시 골드 전액, 패배 시 절반을 은행에 적립. 적립액 반환 */
  finishRun(r: RunSummary): number {
    const banked = r.win ? r.gold : Math.floor(r.gold / 2);
    this.d.totalGold += banked;
    this.d.stats.runs += 1;
    if (r.win) this.d.stats.clears += 1;
    this.sm.save();
    return banked;
  }

  /** 새로 달성한 업적을 반환하고 보상 골드 지급 */
  checkAchievements(last?: RunSummary): AchievementDef[] {
    const d = this.d;
    const has = (id: string) => d.achievements.includes(id);
    const cond: Record<string, boolean> = {
      first_clear: d.stats.clears >= 1,
      stage5: d.highestStage >= 5,
      stage10: d.highestStage >= 10,
      boss10: d.stats.bossKills >= 10,
      slayer100: d.stats.kills >= 100,
      mimic: d.stats.mimicKills >= 1,
      flawless: !!last && last.win && last.hp >= last.maxHp,
      rich: !!last && last.gold >= 300,
      no_undo: !!last && last.win && last.mode === 'DAILY' && last.undoCount === 0,
      streak3: d.dailyStreak >= 3,
      streak7: d.dailyStreak >= 7,
      collector: this.seenCount() >= BESTIARY_ORDER.length,
    };
    const fresh = ACHIEVEMENTS.filter((a) => !has(a.id) && cond[a.id]);
    for (const a of fresh) {
      d.achievements.push(a.id);
      d.totalGold += a.reward;
    }
    if (fresh.length) this.sm.save();
    return fresh;
  }

  buyForge(id: string): boolean {
    const f = FORGE.find((x) => x.id === id);
    if (!f) return false;
    const lv = this.d.forge[id] ?? 0;
    if (lv >= f.costs.length) return false;
    const cost = f.costs[lv];
    if (this.d.totalGold < cost) return false;
    this.d.totalGold -= cost;
    this.d.forge[id] = lv + 1;
    this.sm.save();
    return true;
  }

  buyOrSelectClass(id: string): 'selected' | 'bought' | 'poor' {
    const c = HERO_CLASSES.find((x) => x.id === id);
    if (!c) return 'poor';
    if (!this.d.unlockedClasses.includes(id)) {
      if (this.d.totalGold < c.cost) return 'poor';
      this.d.totalGold -= c.cost;
      this.d.unlockedClasses.push(id);
      this.d.heroClass = id;
      this.sm.save();
      return 'bought';
    }
    this.d.heroClass = id;
    this.sm.save();
    return 'selected';
  }

  // ───────── v2.0 캠페인 ─────────

  get camp(): SaveData['campaign'] {
    return this.d.campaign;
  }

  stageCleared(id: string): boolean {
    return (this.camp.stars[id] ?? 0) > 0;
  }

  /** 앞 스테이지를 깨야 열린다 */
  stageUnlocked(id: string): boolean {
    const i = STAGES.findIndex((s) => s.id === id);
    return i <= 0 || this.stageCleared(STAGES[i - 1].id);
  }

  chapterUnlocked(ch: number): boolean {
    return ch === 1 || this.stageCleared(`${ch - 1}-5`);
  }

  chapterStars(ch: number): number {
    return STAGES.filter((s) => s.chapter === ch).reduce((a, s) => a + (this.camp.stars[s.id] ?? 0), 0);
  }

  clearedCount(): number {
    return STAGES.filter((s) => this.stageCleared(s.id)).length;
  }

  abyssUnlocked(): boolean {
    return this.stageCleared('4-5');
  }

  /** 스테이지 클리어 기록 → { 별, 새로 해금된 카드, 받은 챕터 보상 골드 } */
  recordStageClear(id: string, hp: number, undoCount: number): { stars: number; best: boolean; unlocked: string[]; rewardGold: number } {
    const stars = starsFor(hp, undoCount);
    const prev = this.camp.stars[id] ?? 0;
    const first = prev === 0;
    this.camp.stars[id] = Math.max(prev, stars);
    const unlocked: string[] = [];
    const st = stageById(id);
    if (first && st?.unlockReward) {
      for (const c of st.unlockReward) if (!this.camp.unlockedCards.includes(c)) {
        this.camp.unlockedCards.push(c);
        unlocked.push(c);
      }
    }
    let rewardGold = 0;
    if (st) {
      const total = this.chapterStars(st.chapter);
      for (const r of CHAPTER_STAR_REWARDS) {
        const key = `${st.chapter}:${r.stars}`;
        if (total >= r.stars && !this.camp.claimed.includes(key)) {
          this.camp.claimed.push(key);
          this.d.totalGold += r.gold;
          rewardGold += r.gold;
        }
      }
    }
    this.d.highestStage = Math.max(this.d.highestStage, this.clearedCount() + 1);
    this.sm.save();
    return { stars, best: stars > prev, unlocked, rewardGold };
  }

  recordAbyss(floor: number, score: number): boolean {
    const b = this.camp.abyssBest;
    const best = floor > b.floor || (floor === b.floor && score > b.score);
    if (best) this.camp.abyssBest = { floor, score };
    this.sm.save();
    return best;
  }

  /** 스테이지 모드 시작 옵션: 직업 + 대장간 강화 */
  stageStart(): StartOptions {
    const cls = classById(this.d.heroClass);
    const lv = (id: string) => this.d.forge[id] ?? 0;
    const whet = lv('whetstone');
    const forgeWeapon = whet >= 2 ? { atk: 3, dur: 2, name: '철 검', sprite: 'sword' } : whet === 1 ? { atk: 2, dur: 2, name: '단검', sprite: 'dagger' } : null;
    const weapon = forgeWeapon && (!cls.weapon || forgeWeapon.atk >= cls.weapon.atk) ? forgeWeapon : cls.weapon;
    const bonus: RunBonus = { potion: cls.potion, goldPct: cls.goldPct + lv('fortune') * 10 };
    return {
      maxHp: HERO_MAX_HP + cls.hpDelta + lv('vitality'),
      bonus,
      weapon,
      shield: cls.shield + lv('plating'),
    };
  }
}
