/** Mulberry32 결정론적 난수 생성기 — 같은 시드는 전 세계 어디서나 같은 수열을 만든다. */
export type RNG = () => number;

export function mulberry32(seed: number): RNG {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 'YYYYMMDD' 문자열 -> 정수 시드 */
export function dateSeed(ymd: string): number {
  return parseInt(ymd, 10) >>> 0;
}

export function randInt(rng: RNG, min: number, maxInclusive: number): number {
  return min + Math.floor(rng() * (maxInclusive - min + 1));
}

export function shuffle<T>(rng: RNG, arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Date -> 'YYYYMMDD' (로컬 시간 기준) */
export function toYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

export function fromYMD(ymd: string): Date {
  return new Date(parseInt(ymd.slice(0, 4), 10), parseInt(ymd.slice(4, 6), 10) - 1, parseInt(ymd.slice(6, 8), 10));
}

export function formatYMD(ymd: string, sep = '-'): string {
  return `${ymd.slice(0, 4)}${sep}${ymd.slice(4, 6)}${sep}${ymd.slice(6, 8)}`;
}
