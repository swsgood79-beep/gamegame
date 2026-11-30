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
  spider: [
    '................',
    '..K..........K..',
    '.K.K..KKKK..K.K.',
    'K...KKvvvvKK...K',
    'K..KvvvvvvvvK..K',
    '.KKvvRvvvvRvvKK.',
    'K..KvvvvvvvvK..K',
    'K.KKvvVVVVvvKK.K',
    '.K.KvVVVVVVvK.K.',
    '.K.KvVZVVZVvK.K.',
    'K..KKvVVVVvKK..K',
    'K...KKvvvvKK...K',
    '.....KKZZKK.....',
    '.......KK.......',
    '................',
    '................',
  ],
  mimic: [
    '................',
    '...KKKKKKKKKK...',
    '..KvvvvvvvvvvK..',
    '.KvVYvvvvvvYVvK.',
    '.KvVKRvvvvRKVvK.',
    '.KKWKWKWKWKWKKK.',
    '.KRRRRRRRRRRRRK.',
    '.KRrrrPPPPrrrRK.',
    '.KKWKWKWKWKWKKK.',
    '.KvvvvvYYvvvvvK.',
    '.KVvvvvKYKvvvVK.',
    '.KVvvvvvvvvvvVK.',
    '.KYyyyyyyyyyyYK.',
    '.KKKKKKKKKKKKKK.',
    '................',
    '................',
  ],
  lich: [
    '...KK.KKKK.KK...',
    '...KYKYYYYKYK...',
    '...KYYYYYYYYK...',
    '..KvKKKKKKKKvK..',
    '.KvKWWWWWWWWKvK.',
    '.KvKWKKWWKKWKvK.',
    '.KvKWKLWWLKWKvK.',
    '.KvKWWWKKWWWKvK.',
    '.KvvKWKWKWKKvvK.',
    '.KvvvKKKKKKvvvK.',
    'KvVvvvvvvvvvvVvK',
    'KvVvvvvLLvvvvVvK',
    'KvVvvvLZZLvvvVvK',
    '.KvvvvvLLvvvvvK.',
    '..KvvvvvvvvvvK..',
    '...KKKKKKKKKK...',
  ],
  golem: [
    '................',
    '....KKKKKKKK....',
    '...KgggggggGK...',
    '...KgCKggKCgK...',
    '...KgggggggGK...',
    '..KKKgGGGgKKKK..',
    '.KggKKKKKKKKggK.',
    'KgggGgggggggGggK',
    'KgEgGggggzggGgEK',
    'KgggKgggggggKggK',
    '.KKKKgggggggKKK.',
    '....KgGKKGggK...',
    '....KggK.KggK...',
    '...KggGK.KGggK..',
    '...KKKKK.KKKKK..',
    '................',
  ],
  armor: [
    '................',
    '..KKK......KKK..',
    '.KNNNKKKKKKNNNK.',
    '.KNnNNNNNNNNnNK.',
    '.KNnNNKKKKNNnNK.',
    '..KKNNNNNNNNKK..',
    '...KNNyNNyNNK...',
    '...KNNNNNNNNK...',
    '...KNNyNNyNNK...',
    '...KNNNNNNNNK...',
    '...KnNNNNNNnK...',
    '...KYYYYYYYYK...',
    '...KnnnnnnnnK...',
    '....KKKKKKKK....',
    '................',
    '................',
  ],
  key: [
    '................',
    '................',
    '.....KKKK.......',
    '....KYYYYK......',
    '...KYUKKYyK.....',
    '...KYK..KyK.....',
    '...KYK..KyK.....',
    '...KYyKKyyK.....',
    '....KyyyyK......',
    '.....KYyK.......',
    '.....KYyK.......',
    '.....KYyKKK.....',
    '.....KYyYYK.....',
    '.....KYyKK......',
    '.....KYyYK......',
    '.....KKKK.......',
  ],
  claw: [
    '....K....',
    'K..KRK..K',
    'KRKKRKKRK',
    '.KRRRRRK.',
    'KKRRWRRKK',
    'KRRRRRRrK',
    '.KRRRRrK.',
    'KRKKrKKrK',
    'K..KrK..K',
    '....K....',
  ],
  bomb: [
    '..........KK....',
    '.........KYOK...',
    '........KKOK....',
    '.......KnK......',
    '......KnK.......',
    '...KKKKKKKKKK...',
    '..KNNNNNNNNNNK..',
    '.KNyNNNNNNNNyNK.',
    '.KGGGGGGGGGGGGK.',
    '.KNNNRRRRRRNNNK.',
    '.KNNRWRRRRRRNNK.',
    '.KNNRRRRRRRRNNK.',
    '.KGGGGGGGGGGGGK.',
    '.KNyNNNNNNNNyNK.',
    '..KNNNNNNNNNNK..',
    '...KKKKKKKKKK...',
  ],
  iron_shield: [
    '................',
    '..KKKKKKKKKKKK..',
    '..KwWWWWWWWWgK..',
    '..KwWgggggggGK..',
    '..KwgGGGGGGgGK..',
    '..KwgGYYYYGgGK..',
    '..KwgGYUUYGgGK..',
    '..KwgGYUUYGgGK..',
    '..KwgGYYYYGgGK..',
    '..KwgGGGGGGgGK..',
    '...KwgGGGGgGK...',
    '...KwggggggGK...',
    '....KwggggGK....',
    '.....KwgggK.....',
    '......KKKK......',
    '................',
  ],
  tomb: [
    '...KKKKKK...',
    '..KwwwwwgK..',
    '.KwwgggwwgK.',
    '.KwwgKKgwgK.',
    '.KwgKKKKggK.',
    '.KwwgKKgwgK.',
    '.KwwgKKgwgK.',
    '.KwwwwwwwgK.',
    '.KwgwwwgwgK.',
    'KKKKKKKKKKKK',
    'KzZzZZzZZzZK',
    'KKKKKKKKKKKK',
  ],
  flame_px: [
    '...K....',
    '..KYK...',
    '..KYOK..',
    '.KYORK..',
    '.KYOROK.',
    'KYUYORK.',
    'KYUUYOK.',
    '.KYUYK..',
    '..KKK...',
  ],
  crack_px: [
    'KK....K.',
    '.KK..K..',
    '..KKK...',
    '..K.KK..',
    '.K...KK.',
    'K.....K.',
  ],
  elite_star: [
    '...KK...',
    '..KYYK..',
    'KKKYYKKK',
    'KYYUYYYK',
    '.KYYYYK.',
    '.KYKKYK.',
    'KYK..KYK',
    'KK....KK',
  ],
  drop: [
    '...K...',
    '..KZK..',
    '.KZLZK.',
    'KZLZZzK',
    'KZZZZzK',
    'KzZZzzK',
    '.KzzzK.',
    '..KKK..',
  ],
  key_small: [
    '.KKK....',
    'KYUYK...',
    'KY.YKKKK',
    'KYYYYYYK',
    '.KKK.KYK',
    '.....KK.',
  ],
  note: [
    '....KKKK',
    '....KWWK',
    '....KWKK',
    '....KK..',
    '....KK..',
    '.KKKKK..',
    'KWWWWK..',
    'KWWWWK..',
    '.KKKK...',
  ],
  anvil: [
    'KKKKKKKKKK..',
    'KwwwwwwwwgKK',
    '.KggggggggGK',
    '..KKgggGKKK.',
    '....KggK....',
    '...KgggGK...',
    '..KGGGGGGK..',
    '..KKKKKKKK..',
  ],
  book: [
    'KKKKKKKKKK',
    'KrRRRRRRRK',
    'KrRYYYYRRK',
    'KrRRRRRRRK',
    'KrRRYYRRRK',
    'KrRRRRRRRK',
    'KrRRRRRRRK',
    'KrWWWWWWWK',
    'KKKKKKKKKK',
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
// 변형 룰 아이콘: PNG(mod_*.png)가 없을 때 쓰는 도트 대체 그림
SPRITES.mod_boss_rush = SPRITES.orc;
/** 아주 작게 쓸 때 일러스트 대신 쓰는 도트 오크 (PNG 키와 겹치지 않음) */
SPRITES.orc_px = SPRITES.orc;
SPRITES.mod_poison_floor = SPRITES.poison;
SPRITES.mod_double_damage = SPRITES.crossed;
SPRITES.mod_fragile_blade = SPRITES.glass_sword;
SPRITES.mod_spike_maze = SPRITES.spikes_on;
SPRITES.mod_no_healing = SPRITES.no_heal;
SPRITES.mod_greed_curse = SPRITES.gem;
SPRITES.star_off = recolor('star', { Y: 'G', y: 'D' });
SPRITES.claw_grey = recolor('claw', { R: 'g', r: 'G', W: 'w' });
SPRITES.claw_steel = recolor('claw', { R: 'g', r: 'G', W: 'W' });
SPRITES.locked_chest = recolor('chest', { y: 'G', Y: 'w', N: 'n', n: 'D' });
// v2.0 신규 카드 임시 도트 (제미나이 PNG가 들어오면 자동으로 교체됨)
SPRITES.vamp_dagger = recolor('dagger', { W: 'P', w: 'R', y: 'r', Y: 'R', N: 'r' });
SPRITES.silver_sword = recolor('sword', { W: 'W', w: 'C', y: 'w', Y: 'B', N: 'G' });
SPRITES.cursed_sword = recolor('sword', { W: 'M', w: 'V', y: 'v', Y: 'Z', N: 'v' });
SPRITES.antidote = recolor('potion_red', { R: 'E', r: 'e', P: 'L' });
SPRITES.holy_water = recolor('potion_red', { R: 'C', r: 'B', P: 'W', N: 'Y', n: 'y' });
SPRITES.merchant = recolor('chest', { N: 'T', n: 'N', y: 'Y', Y: 'U' });
SPRITES.thief_goblin = recolor('goblin', { E: 'b', e: 'D', N: 'G', n: 'D' });
SPRITES.gel_cube = recolor('slime', { L: 'C', E: 'B', e: 'b' });
SPRITES.ghoul = recolor('skeleton', { W: 'L', w: 'Z', R: 'Y' });
SPRITES.wraith = recolor('lich', { v: 'b', V: 'B', Y: 'w', L: 'C', Z: 'B' });
SPRITES.gargoyle = recolor('golem', { g: 'v', G: 'D', C: 'R', E: 'V' });
SPRITES.imp = recolor('bat', { v: 'r', V: 'R', R: 'Y' });
SPRITES.regen_potion = recolor('potion_red', { R: 'P', r: 'R', P: 'W' });
SPRITES.shield_bash = recolor('iron_shield', { w: 'C', W: 'W', g: 'B', G: 'b', Y: 'w', U: 'W' });
SPRITES.merchant_call = recolor('chest', { N: 'Y', n: 'y', y: 'R', Y: 'P' });
SPRITES.elite_goblin = SPRITES.goblin;
SPRITES.skeleton_knight = SPRITES.skeleton;
SPRITES.elite_mimic = SPRITES.mimic;
SPRITES.guardian = SPRITES.golem;
SPRITES.dragon = recolor('orc', { e: 'r', E: 'R', G: 'r', g: 'O', w: 'Y', R: 'Y', r: 'O' });
SPRITES.hero_rogue = recolor('hero', { R: 'e', r: 'z', w: 'G', g: 'D', b: 'n', B: 'N', Y: 'g', y: 'G' });
SPRITES.hero_cleric = recolor('hero', { R: 'Y', r: 'y', b: 'w', B: 'W', Y: 'B', y: 'b' });

const cache = new Map<string, HTMLCanvasElement>();

function bake(key: string, silhouette = false): HTMLCanvasElement | null {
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
      c.fillStyle = silhouette ? (ch === 'K' ? '#0b0705' : '#2a1810') : PALETTE[ch] ?? '#ff00ff';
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

// ───────── 일러스트 PNG 스프라이트 (src/assets/sprites/<키>.png) ─────────
// 파일이 있으면 도트 매트릭스 대신 PNG를 쓰고, 없으면 기존 매트릭스로 그린다.

const pngs = new Map<string, HTMLImageElement>();
/** PNG는 여백 없이 꽉 차게 잘려 있어 매트릭스(16칸, 여백 포함)보다 살짝 크게 그린다 */
const PNG_BOOST = 1.2;

/**
 * 월드 크기 비율: 용사 키 = 1.0 기준으로 각 그림의 "키(높이)"를 정한다.
 * 그림 파일마다 꽉 차게 잘려 있으므로, 이 표가 없으면 슬라임이 골렘만큼 커 보인다.
 * float = 바닥에서 떠 있는 정도 (기준 크기 대비 비율, 날아다니는 몬스터용)
 */
const WORLD: Record<string, { h: number; float?: number }> = {
  hero: { h: 1.0 },
  hero_rogue: { h: 0.97 },
  hero_cleric: { h: 0.97 },
  goblin: { h: 0.9 },
  skeleton: { h: 0.98 },
  slime: { h: 0.55 },
  bat: { h: 0.5, float: 0.12 },
  spider: { h: 0.6 },
  mimic: { h: 0.72 },
  orc: { h: 1.18 },
  lich: { h: 1.18, float: 0.04 },
  golem: { h: 1.18 },
  potion_red: { h: 0.7 },
  potion_blue: { h: 0.7 },
  dagger: { h: 0.62 },
  sword: { h: 0.8 },
  steel_sword: { h: 0.86 },
  armor: { h: 0.72 },
  key: { h: 0.74 },
  spikes_on: { h: 0.72 },
  spikes_off: { h: 0.52 },
  chest: { h: 0.62 },
  gem: { h: 0.64 },
  gold_chest: { h: 0.7 },
  locked_chest: { h: 0.68 },
  // v2.0
  dragon: { h: 1.25 },
  elite_goblin: { h: 0.98 },
  skeleton_knight: { h: 1.05 },
  elite_mimic: { h: 0.85 },
  guardian: { h: 1.08 },
  bomb: { h: 0.7 },
  vamp_dagger: { h: 0.62 },
  holy_water: { h: 0.7 },
  antidote: { h: 0.7 },
  silver_sword: { h: 0.82 },
  iron_shield: { h: 0.76 },
  merchant: { h: 0.95 },
  cursed_sword: { h: 0.86 },
  thief_goblin: { h: 0.82 },
  gel_cube: { h: 0.6 },
  ghoul: { h: 0.95 },
  wraith: { h: 1.0, float: 0.06 },
  gargoyle: { h: 0.9 },
  imp: { h: 0.5, float: 0.14 },
  regen_potion: { h: 0.7 },
  torch: { h: 0.8 },
  shield_bash: { h: 0.72 },
  merchant_call: { h: 0.7 },
};

/** 전용 PNG가 아직 없을 때 대신 쓸 일러스트 (정예 → 기본 몬스터) */
const PNG_FALLBACK: Record<string, string> = {
  elite_goblin: 'goblin',
  skeleton_knight: 'skeleton',
  elite_mimic: 'mimic',
  guardian: 'golem',
  // v2.1 신규 몬스터: 전용 그림이 오기 전까지 기본 일러스트를 색만 바꿔 사용
  thief_goblin: 'goblin',
  gel_cube: 'slime',
  ghoul: 'skeleton',
  wraith: 'lich',
  gargoyle: 'golem',
  imp: 'bat',
};
/** 대체 일러스트에 입히는 색 필터 (원본과 구분되도록) */
const FALLBACK_FILTER: Record<string, string> = {
  thief_goblin: 'hue-rotate(200deg) saturate(1.3)',
  gel_cube: 'hue-rotate(140deg) saturate(1.4)',
  ghoul: 'sepia(0.6) hue-rotate(50deg) saturate(2.2) brightness(0.85)',
  wraith: 'hue-rotate(170deg) brightness(1.15)',
  gargoyle: 'hue-rotate(230deg) saturate(1.8) brightness(0.9)',
  imp: 'hue-rotate(100deg) saturate(2)',
};

function png(key: string): HTMLImageElement | undefined {
  return pngs.get(key) ?? (PNG_FALLBACK[key] ? pngs.get(PNG_FALLBACK[key]) : undefined);
}
/** 너비 상한 (기준 크기 대비). 날개 넓은 박쥐 등이 카드 밖으로 나가지 않게 */
const MAX_W = 1.3;

export async function loadPngSprites(): Promise<number> {
  const urls = import.meta.glob('../assets/sprites/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
  await Promise.all(
    Object.entries(urls).map(
      ([path, url]) =>
        new Promise<void>((resolve) => {
          const key = path.split('/').pop()!.replace(/\.png$/, '');
          const img = new Image();
          img.onload = () => {
            pngs.set(key, img);
            resolve();
          };
          img.onerror = () => resolve(); // 실패하면 매트릭스로 대체
          img.src = url;
        }),
    ),
  );
  return pngs.size;
}

export function hasPng(key: string): boolean {
  return png(key) !== undefined;
}

export function getPng(key: string): HTMLImageElement | undefined {
  return pngs.get(key);
}

/** 매트릭스 기준 크기(작은 아이콘은 8~10칸)를 PNG 그릴 상자 크기로 사용 */
function matrixBox(key: string, scale: number): { box: number; m: number } {
  const { w, h } = spriteSize(key);
  const m = Math.max(w, h) || 16;
  return { box: m * scale, m };
}

/** 그림을 사각형에 꽉 채워 그리기 (카드 뒷면, 배경) */
export function drawPngFill(ctx: CanvasRenderingContext2D, key: string, x: number, y: number, w: number, h: number): boolean {
  const img = pngs.get(key);
  if (!img) return false;
  drawPngRect(ctx, img, x, y, w, h);
  return true;
}

function drawPngRect(ctx: CanvasRenderingContext2D, img: CanvasImageSource, x: number, y: number, w: number, h: number, filter?: string): void {
  // 고해상도 일러스트는 부드럽게 축소해야 선명하다 (도트 매트릭스는 계속 nearest)
  const prev = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const prevFilter = ctx.filter;
  if (filter && 'filter' in ctx) ctx.filter = filter;
  ctx.drawImage(img, Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  if (filter && 'filter' in ctx) ctx.filter = prevFilter;
  ctx.imageSmoothingEnabled = prev;
}

/** 기준 크기(용사 키) 안에서 월드 비율대로 그릴 실제 너비/높이 */
function worldBox(key: string, img: HTMLImageElement, size: number): { w: number; h: number; float: number } {
  const meta = WORLD[key] ?? { h: 1 };
  let h = size * meta.h;
  let w = h * (img.naturalWidth / img.naturalHeight);
  if (w > size * MAX_W) {
    const k = (size * MAX_W) / w;
    w *= k;
    h *= k;
  }
  return { w, h, float: (meta.float ?? 0) * size };
}

/** 중심 기준, size = 용사 키에 해당하는 기준 크기 (PNG 우선) */
export function drawSpriteSized(ctx: CanvasRenderingContext2D, key: string, cx: number, cy: number, size: number, src?: CanvasImageSource): void {
  const img = png(key);
  if (img) {
    const b = worldBox(key, img, size);
    // 높이가 작은 몬스터도 같은 바닥선에 서도록 아래쪽 기준으로 맞춘 뒤 중심 정렬
    const floor = cy + size / 2;
    drawPngRect(ctx, src ?? img, cx - b.w / 2, floor - b.h - b.float, b.w, b.h, !src && !pngs.has(key) ? FALLBACK_FILTER[key] : undefined);
    return;
  }
  const { w, h } = spriteSize(key);
  const scale = Math.max(1, Math.round(size / Math.max(w, h)));
  drawSprite(ctx, key, cx - (w * scale) / 2, cy - (h * scale) / 2, scale);
}

/** (x, y) 좌상단 기준으로 정수 배율 픽셀 퍼펙트 렌더링 */
export function drawSprite(ctx: CanvasRenderingContext2D, key: string, x: number, y: number, scale: number): void {
  if (hasPng(key)) {
    const { box } = matrixBox(key, scale);
    drawSpriteSized(ctx, key, x + box / 2, y + box / 2, box);
    return;
  }
  const cv = spriteCanvas(key);
  if (!cv) return;
  ctx.drawImage(cv, Math.round(x), Math.round(y), cv.width * scale, cv.height * scale);
}

/** 미발견 도감용 실루엣 */
export function drawSilhouetteCentered(ctx: CanvasRenderingContext2D, key: string, cx: number, cy: number, scale: number): void {
  const ck = `__sil_${key}`;
  let cv = cache.get(ck);
  const img = png(key);
  if (!cv) {
    if (img) {
      const c2 = document.createElement('canvas');
      c2.width = img.naturalWidth;
      c2.height = img.naturalHeight;
      const g = c2.getContext('2d')!;
      g.drawImage(img, 0, 0);
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = '#2a1810';
      g.fillRect(0, 0, c2.width, c2.height);
      cv = c2;
    } else {
      const baked = bake(key, true);
      if (!baked) return;
      cv = baked;
    }
    cache.set(ck, cv);
  }
  if (img) {
    const { box, m } = matrixBox(key, scale);
    drawSpriteSized(ctx, key, cx, cy, box * (m >= 16 ? PNG_BOOST : 1), cv);
    return;
  }
  ctx.drawImage(cv, Math.round(cx - (cv.width * scale) / 2), Math.round(cy - (cv.height * scale) / 2), cv.width * scale, cv.height * scale);
}

/** 중심 좌표 기준 렌더링 */
export function drawSpriteCentered(ctx: CanvasRenderingContext2D, key: string, cx: number, cy: number, scale: number): void {
  if (hasPng(key)) {
    const { box, m } = matrixBox(key, scale);
    drawSpriteSized(ctx, key, cx, cy, box * (m >= 16 ? PNG_BOOST : 1));
    return;
  }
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
