/**
 * 16비트 도트 팔레트 & 스프라이트 매트릭스 렌더러.
 * OS 이모지를 쓰지 않고 모든 카드 아트·HUD 아이콘을 문자 매트릭스로 정의해 캔버스에 픽셀 단위로 그린다.
 * '.' = 투명, 그 외 문자는 PALETTE 키.
 */

export const PALETTE: Record<string, string> = {
  K: '#140d09', // 외곽선
  W: '#ffffff',
  w: '#cbd5e1',
  g: '#94a3b8',
  G: '#475569',
  D: '#1e293b',
  R: '#ef4444',
  r: '#991b1b',
  P: '#fca5a5',
  O: '#f97316',
  Y: '#facc15',
  y: '#b45309',
  U: '#fde68a',
  N: '#92400e',
  n: '#5c381f',
  S: '#fcd9b6',
  s: '#e0a27a',
  L: '#86efac',
  E: '#22c55e',
  e: '#15803d',
  B: '#38bdf8',
  b: '#1d4ed8',
  C: '#a5f3fc',
  V: '#a855f7',
  v: '#6b21a8',
  M: '#d8b4fe',
  T: '#d6b48a',
  Z: '#84cc16',
  z: '#3f6212',
};

type Matrix = string[];

const SPRITES: Record<string, Matrix> = {
  hero: [
    '.......RR.......',
    '......RRrR......',
    '.....KKKRKK.....',
    '....KwwwwwwK....',
    '...KwwKKKKwgK...',
    '.K.KwKSKKSKgK...',
    'KwKKwKSSSSKgK...',
    'KwK.KgKKKKgK....',
    'KwK..KKbbKK.KKK.',
    'KwK.KbBBBBbKYYYK',
    'KwK.KbBBBBbKYRYK',
    'KyyKSKbBBbKKYRYK',
    '.KSKKKyYYyKKYYYK',
    '..K..KbbbbK.KYK.',
    '....KnK..KnK.K..',
    '....KKK..KKK....',
  ],
  slime: [
    '................',
    '................',
    '................',
    '................',
    '.......KK.......',
    '.....KKLLKK.....',
    '....KLWWLEEK....',
    '...KLWLEEEEEK...',
    '..KLLEEEEEEEEK..',
    '..KEEEKEEEKEEK..',
    '.KEEEEKEEEKEEeK.',
    '.KEPPEEEEEEPPeK.',
    '.KEEEEEKKKEEEeK.',
    '.KeEEEEEEEEEEeK.',
    '..KKeeeeeeeeKK..',
    '....KKKKKKKK....',
  ],
  goblin: [
    '................',
    '.....KKKKKK.....',
    'KK..KEEEEEEK..KK',
    'KEKKEEEEEEEEKKEK',
    '.KEEEEEEEEEEEEK.',
    '..KEEKKEEKKEEK..',
    '..KEEYKEEKYEEK..',
    '...KEEEssEEEK...',
    '...KEEKWWKEEK...',
    '....KKEEEEKK....',
    '...KEeKKKKeEK...',
    '..KEKeEEEEeKEK..',
    '..KK.KNNNNK.KK..',
    '.....KNnnNK.....',
    '.....KEKKEK.....',
    '....KKK..KKK....',
  ],
  bat: [
    '................',
    '................',
    '................',
    '.K....K..K....K.',
    'KvK...KKKK...KvK',
    'KvvK.KvvvvK.KvvK',
    'KvVvKvvvvvvKvVvK',
    'KvVVvvRvvRvvVVvK',
    'KvVVvvvvvvvvVVvK',
    '.KvVvvvWWvvvVvK.',
    '..KvKKvvvvKKvK..',
    '...K..KvvK..K...',
    '.......KK.......',
    '................',
    '................',
    '................',
  ],
  skeleton: [
    '................',
    '.....KKKKKK.....',
    '....KWWWWWWK....',
    '...KWWWWWWWwK...',
    '...KWKKWWKKwK...',
    '...KWKRWWRKwK...',
    '...KWWWKKWWwK...',
    '....KWWWWWwK....',
    '....KWKWKWKK....',
    '.....KKKKKK.....',
    '...KK.KWWK.KK...',
    '..KWKKWKKWKKWK..',
    '..KK.KWWWWK.KK..',
    '.....KWKKWK.....',
    '....KWWK.KWWK...',
    '....KKK...KKK...',
  ],
  orc: [
    '.K............K.',
    '.KwK........KwK.',
    '..KwKKKKKKKKwK..',
    '..KKGGGGGGGGKK..',
    '..KGgggggggggK..',
    '..KeeeeeeeeeeK..',
    '.KeEKRKEEKRKEeK.',
    '.KeEEEEEEEEEEeK.',
    '.KeEKWEEEEWKEeK.',
    '..KeKWKKKKWKeK..',
    '...KeEEEEEEeK...',
    '..KrKKKKKKKKrK..',
    '.KrRrRrRRrRrRrK.',
    '.KEKrRRRRRRrKEK.',
    '.KK.KnK..KnK.KK.',
    '....KKK..KKK....',
  ],
  spikes_on: [
    '................',
    '................',
    '..K....K....K...',
    '..K....K....K...',
    '.KWK..KWK..KWK..',
    '.KWK..KWK..KWK..',
    '.KWgK.KWgK.KWgK.',
    'KWwgKKWwgKKWwgK.',
    'KWwgKKWwgKKWwgK.',
    'KwwggKwwggKwwggK',
    'KwwggKwwggKwwggK',
    'KKKKKKKKKKKKKKKK',
    'KNnNNnNNnNNnNNnK',
    'KnnnnnnnnnnnnnnK',
    'KKKKKKKKKKKKKKKK',
    '................',
  ],
  spikes_off: [
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '..K....K....K...',
    '.KgK..KgK..KgK..',
    'KKKKKKKKKKKKKKKK',
    'KNDNNnDNnNDnNNnK',
    'KnnnnnnnnnnnnnnK',
    'KKKKKKKKKKKKKKKK',
    '................',
  ],
  potion_red: [
    '................',
    '......KKKK......',
    '......KNNK......',
    '......KnnK......',
    '.....KKwwKK.....',
    '......KWwK......',
    '.....KWRRwK.....',
    '....KWRRRRRK....',
    '...KWRPRRRRrK...',
    '...KRPRRRRRrK...',
    '...KRRRRRRRrK...',
    '...KRRRRRRrrK...',
    '....KrRRRrrK....',
    '.....KKKKKK.....',
    '................',
    '................',
  ],
  sword: [
    '..............KK',
    '.............KWK',
    '............KWwK',
    '...........KWwK.',
    '..........KWwK..',
    '.........KWwK...',
    '........KWwK....',
    '.......KWwK.....',
    '..KK..KWwK......',
    '..KyKKWwK.......',
    '...KyKwK........',
    '....KyyK........',
    '...KNKKyK.......',
    '..KNK..KyK......',
    '.KYK....KK......',
    '.KK.............',
  ],
  dagger: [
    '................',
    '................',
    '................',
    '..........KK....',
    '.........KWK....',
    '........KWwK....',
    '.......KWwK.....',
    '......KWwK......',
    '..KK.KWwK.......',
    '..KyKWwK........',
    '...KyyK.........',
    '...KNKyK........',
    '..KNK.KK........',
    '.KYK............',
    '.KK.............',
    '................',
  ],
  chest: [
    '................',
    '................',
    '................',
    '...KKKKKKKKKK...',
    '..KNNNNNNNNNNK..',
    '.KNyNNNNNNNNyNK.',
    '.KNyNNNNNNNNyNK.',
    '.KKKKKKYYKKKKKK.',
    '.KYyyyyKYYKyyyYK',
    '.KNNNNNKYKNNNNNK',
    '.KNnNNNNKNNNNnNK',
    '.KNnNNNNNNNNNnNK',
    '.KYyyyyyyyyyyyYK',
    '.KKKKKKKKKKKKKKK',
    '................',
    '................',
  ],
  gem: [
    '................',
    '................',
    '.......KK.......',
    '......KNNK......',
    '.....KKyyKK.....',
    '....KTTTTTTK....',
    '...KTTKKKKTTK...',
    '..KTTKCBBbKTTK..',
    '..KTKCWBBBbKTK..',
    '..KTKBBBBbbKTK..',
    '..KTTKBbbbKTTK..',
    '..KTTTKbbKTTTK..',
    '...KTTTKKTTTK...',
    '....KKKKKKKK....',
    '................',
    '................',
  ],
  heart: [
    '.KKK.KKK.',
    'KRRRKRRRK',
    'KRWRRRRrK',
    'KRRRRRRrK',
    '.KRRRRrK.',
    '..KRRrK..',
    '...KrK...',
    '....K....',
  ],
  coin: [
    '..KKKK..',
    '.KYYYYK.',
    'KYUYYyyK',
    'KYUYyYyK',
    'KYYYyYyK',
    'KYYyyyyK',
    '.KyyyyK.',
    '..KKKK..',
  ],
  shield: [
    'KKKKKKKK',
    'KBBBBBbK',
    'KBWBBBbK',
    'KBBBBBbK',
    'KBBBBbbK',
    '.KBBbbK.',
    '..KbbK..',
    '...KK...',
  ],
  skull: [
    '..KKKKKK..',
    '.KWWWWWWK.',
    'KWWWWWWWwK',
    'KWKKWWKKwK',
    'KWKKWWKKwK',
    'KWWWKKWWwK',
    '.KWWWWWwK.',
    '..KWKWKK..',
    '..KKKKKK..',
  ],
  star: [
    '....KK....',
    '....KK....',
    '...KYYK...',
    'KKKKYYKKKK',
    'KYYYYYYYyK',
    '.KYYYYYyK.',
    '..KYYYyK..',
    '.KYYKKyyK.',
    '.KYK..KyK.',
    '.KK....KK.',
  ],
  crown: [
    'K...KK...K',
    'KK.KYYK.KK',
    'KYKYYYYKYK',
    'KYYYRYYYYK',
    'KYYRRRYYyK',
    'KYYYRYYYyK',
    'KUUUUUUUUK',
    'KyyyyyyyyK',
    'KKKKKKKKKK',
  ],
  check: [
    '.......KK',
    '......KWK',
    '.....KWK.',
    'KK..KWK..',
    'KWKKWK...',
    '.KWWK....',
    '..KK.....',
  ],
  lock: [
    '..KKKK..',
    '.KgKKgK.',
    '.Kg..gK.',
    'KKKKKKKK',
    'KYYYYYyK',
    'KYYKKYyK',
    'KYYKKYyK',
    'KyyyyyyK',
    'KKKKKKKK',
  ],
  candle: [
    '....Y....',
    '...YOY...',
    '...YOY...',
    '....Y....',
    '...KKK...',
    '..KUUUK..',
    '..KUWUK..',
    '..KUUTK..',
    '..KUUTK..',
    '..KUUTK..',
    'KKKKKKKKK',
    'KgwwwwgGK',
    '.KKKKKKK.',
  ],
  dice: [
    'KKKKKKKK',
    'KWWWWWwK',
    'KWKWWWwK',
    'KWWWWWwK',
    'KWWWKWwK',
    'KWwwwwgK',
    'KKKKKKKK',
  ],
  torch: [
    '...Y....',
    '..YOY...',
    '.YORRY..',
    '.YORRY..',
    '..YOY...',
    '.KKKKK..',
    '.KNNNK..',
    '..KNK...',
    '..KNK...',
    '..KnK...',
    '..KnK...',
    '..KKK...',
  ],
  trophy: [
    'KKKKKKKKKKKK',
    'KYUUUUUUYYyK',
    'KYUYYYYYYYyK',
    '.KYYYYYYYyK.',
    'KKYYYYYYYyKK',
    'KYKYYYYYyKyK',
    '.KKYYYYyyKK.',
    '...KYYyyK...',
    '....KYyK....',
    '....KyyK....',
    '...KKKKKK...',
    '..KNNNNNNK..',
    '..KKKKKKKK..',
  ],
  arrow_down: [
    '...KKKK...',
    '...KYYK...',
    '...KYYK...',
    '...KYYK...',
    'KKKKYYKKKK',
    'KUYYYYYYyK',
    '.KUYYYYyK.',
    '..KUYYyK..',
    '...KUyK...',
    '....KK....',
  ],
  undo: [
    '...KK.....',
    '..KWK.....',
    '.KWWKKKKK.',
    'KWWWWWWWWK',
    '.KWWKKKKWK',
    '..KWK..KWK',
    '...KK..KWK',
    '.....KKWWK',
    '....KWWWK.',
    '....KKKK..',
  ],
  bulb: [
    '..KKKK..',
    '.KUUUYK.',
    'KUWUUYYK',
    'KUWUUYYK',
    'KUUUYYyK',
    '.KUYYyK.',
    '..KYyK..',
    '..KgwK..',
    '..KwgK..',
    '...KK...',
  ],
  cards: [
    '..KKKKKK..',
    '..KVVVVK..',
    'KKKKKKKVK.',
    'KBBBBBKVK.',
    'KBWBBBKVK.',
    'KBBYBBKVK.',
    'KBBBBBKKK.',
    'KBBBBbK...',
    'KKKKKKK...',
  ],
  retry: [
    '..KKKKK...',
    '.KWWWWWK..',
    'KWKKKKWWK.',
    'KWK...KKKK',
    'KWK..KWWWK',
    'KWK...KWK.',
    'KWWK...K..',
    '.KWWKKKK..',
    '..KWWWWK..',
    '...KKKK...',
  ],
  calendar: [
    '.K.K..K.K.',
    'KKKKKKKKKK',
    'KRRRRRRRRK',
    'KKKKKKKKKK',
    'KWWWWWWWwK',
    'KWKWKWKWwK',
    'KWWWWWWWwK',
    'KWKWKWKWwK',
    'KwwwwwwwwK',
    'KKKKKKKKKK',
  ],
  speaker: [
    '....KK...',
    '...KWK...',
    'KKKWWK...',
    'KWWWWK.W.',
    'KWWWWK..W',
    'KWWWWK.W.',
    'KKKWWK...',
    '...KWK...',
    '....KK...',
  ],
  mute: [
    '....KK...',
    '...KWK...',
    'KKKWWK...',
    'KWWWWKR.R',
    'KWWWWK.R.',
    'KWWWWKR.R',
    'KKKWWK...',
    '...KWK...',
    '....KK...',
  ],
  home: [
    '....KK....',
    '...KWWK...',
    '..KWWWWK..',
    '.KWWWWWWK.',
    'KWWWWWWWwK',
    '.KWWKKWwK.',
    '.KWWKNWwK.',
    '.KWWKNWwK.',
    '.KKKKKKKK.',
  ],
  poison: [
    '................',
    '.......KK.......',
    '......KZZK......',
    '.....KZLZzK.....',
    '......KZZK......',
    '.......KK.......',
    '....KKKKKKKK....',
    '..KKggGgggGgKK..',
    '.KgggGgggGgggGK.',
    'KGgZZZgGgZZZgGGK',
    'KGZLZZZZZZZZZZGK',
    'KGZZZZLZZZzZZzGK',
    '.KGzZZZZZZZZzGK.',
    '..KKGGGGGGGGKK..',
    '....KKKKKKKK....',
    '................',
  ],
  crossed: [
    'KK............KK',
    'KWK..........KWK',
    '.KWK........KWK.',
    '..KWK......KWK..',
    '...KWK....KWK...',
    '....KWK..KWK....',
    '.....KWKKWK.....',
    '......KWWK......',
    '......KWWK......',
    '.....KWKKWK.....',
    '..KKKWK..KWKKK..',
    '..KyKK....KKyK..',
    '...KyK....KyK...',
    '..KNKyK..KyKNK..',
    '.KYK.KK..KK.KYK.',
    '.KK..........KK.',
  ],
  no_heal: [
    '................',
    '....KKKKKKKK....',
    '...KRRKKKKRRK...',
    '..KRRK....KRRK..',
    '.KRRKK.KK..KRRK.',
    '.KRK.KKRRK..KRK.',
    'KRRK..KRRRK.KRRK',
    'KRK.KKRRRRRKKKRK',
    'KRK.KRRRRRRRKKRK',
    'KRRK.KRRRKKRKRRK',
    '.KRK..KRKK.KKRK.',
    '.KRRK..KK.KKRRK.',
    '..KRRK...KKRRK..',
    '...KRRKKKKRRK...',
    '....KKKKKKKK....',
    '................',
  ],
};

/** 팔레트 치환으로 만드는 파생 스프라이트 */
function recolor(src: string, map: Record<string, string>): Matrix {
  return SPRITES[src].map((row) => row.replace(/./g, (ch) => map[ch] ?? ch));
}

SPRITES.potion_blue = recolor('potion_red', { R: 'B', r: 'b', P: 'C' });
SPRITES.steel_sword = recolor('sword', { W: 'C', w: 'B', y: 'G', Y: 'R' });
SPRITES.glass_sword = recolor('sword', { W: 'C', w: 'C', y: 'B', N: 'b' });
SPRITES.gold_chest = recolor('chest', { N: 'Y', n: 'y', y: 'O', Y: 'W' });
SPRITES.spikes = SPRITES.spikes_on;
SPRITES.heart_blue = recolor('heart', { R: 'B', r: 'b' });
SPRITES.heart_grey = recolor('heart', { R: 'g', r: 'G', W: 'w' });
SPRITES.heart_gold = recolor('heart', { R: 'Y', r: 'y', W: 'U' });
SPRITES.skull_small = SPRITES.skull;

const cache = new Map<string, HTMLCanvasElement>();

function bake(key: string): HTMLCanvasElement | null {
  const m = SPRITES[key];
  if (!m) return null;
  const h = m.length;
  const w = Math.max(...m.map((r) => r.length));
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const c = cv.getContext('2d')!;
  for (let y = 0; y < h; y++) {
    const row = m[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.' || ch === ' ') continue;
      c.fillStyle = PALETTE[ch] ?? '#ff00ff';
      c.fillRect(x, y, 1, 1);
    }
  }
  return cv;
}

export function spriteCanvas(key: string): HTMLCanvasElement | null {
  let cv = cache.get(key);
  if (!cv) {
    const baked = bake(key);
    if (!baked) return null;
    cv = baked;
    cache.set(key, cv);
  }
  return cv;
}

export function spriteSize(key: string): { w: number; h: number } {
  const m = SPRITES[key];
  if (!m) return { w: 0, h: 0 };
  return { w: Math.max(...m.map((r) => r.length)), h: m.length };
}

/** (x, y) 좌상단 기준으로 정수 배율 픽셀 퍼펙트 렌더링 */
export function drawSprite(ctx: CanvasRenderingContext2D, key: string, x: number, y: number, scale: number): void {
  const cv = spriteCanvas(key);
  if (!cv) return;
  ctx.drawImage(cv, Math.round(x), Math.round(y), cv.width * scale, cv.height * scale);
}

/** 중심 좌표 기준 렌더링 */
export function drawSpriteCentered(ctx: CanvasRenderingContext2D, key: string, cx: number, cy: number, scale: number): void {
  const { w, h } = spriteSize(key);
  drawSprite(ctx, key, cx - (w * scale) / 2, cy - (h * scale) / 2, scale);
}

/** 개발 검증용: 행 길이 불일치 스프라이트 목록 */
export function validateSprites(): string[] {
  const bad: string[] = [];
  for (const [k, m] of Object.entries(SPRITES)) {
    const w = m[0].length;
    if (m.some((r) => r.length !== w)) bad.push(k);
  }
  return bad;
}

export const SPRITE_KEYS = (): string[] => Object.keys(SPRITES);
