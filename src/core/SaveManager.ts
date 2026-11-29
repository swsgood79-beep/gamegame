import type { SaveData } from '../data/types';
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
        this.data = { ...defaults(), ...parsed, perks: { ...defaults().perks, ...(parsed.perks ?? {}) } };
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

  recordStage(stage: number, score: number, gold: number): void {
    this.data.highestStage = Math.max(this.data.highestStage, stage + 1);
    this.data.bestScore = Math.max(this.data.bestScore, score);
    this.data.totalGold += gold;
    this.save();
  }

  unlockBundle(): void {
    this.data.perks.retroSkinBundle = true;
    for (const s of SKINS) if (!this.data.unlockedSkins.includes(s.id)) this.data.unlockedSkins.push(s.id);
    this.save();
  }
}
