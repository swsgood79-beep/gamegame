import { CARD_DEFS, isHostile, KEY_CAP, makeCard, SHIELD_CAP, EMPTY_CARD } from '../data/cards';
import { eventById, EVENTS, FLOOR_THEMES, RELICS, type EventChoice, type EventDef, type FloorTheme, type RoomKind } from '../data/run';
import type { BoardSnapshot, Card, HeroStats, RunBonus, TerrainType } from '../data/types';
import { mulberry32, shuffle, type RNG } from '../core/PRNG';
import { CLEAR_ALL, emptyProgress, freshHero, heroStartIndex, isWalkable, monstersOnBoard, type StartOptions } from './Rules';
import { solve } from './Solver';

/**
 * 로그라이크 "던전 원정".
 * 층(지하 1~4층)마다 갈림길 지도가 무작위로 생성되고, 플레이어가 다음 방을 직접 고른다.
 * 전투방은 3x3 고정 배치(덱 보충 없음) — 적을 모두 쓰러뜨리면 문이 열린다.
 * 체력·무기·열쇠·골드·유물은 방과 층을 넘어 이어지고, 쓰러지면 원정이 끝난다.
 */

export const MAP_ROWS = 6; // 일반 방 줄 수 (그 아래 보스방 1개)
export const MAP_COLS = 4;

export interface MapNode {
  id: number;
  row: number; // 0..MAP_ROWS (MAP_ROWS = 보스)
  col: number; // 0..3 (보스는 1.5)
  kind: RoomKind;
  next: number[];
}

export interface ShopItem {
  reward: Reward;
  price: number;
  sold: boolean;
}

export interface RunState {
  seed: number;
  depth: number; // 1..4
  nodes: MapNode[];
  at: number; // 현재 방 id (-1 = 층 입구)
  visited: number[];
  hero: HeroStats;
  gold: number;
  bonus: RunBonus;
  relics: string[];
  rooms: number; // 지금까지 들어간 방 수
  kills: number;
  shop: { node: number; items: ShopItem[] } | null;
  /** 방에 들어갔지만 아직 끝내지 않음 (이어하기 시 그 방부터) */
  inside: boolean;
  over: 'win' | 'dead' | null;
}

export type Reward =
  | { kind: 'weapon'; id: string }
  | { kind: 'heal'; amount: number }
  | { kind: 'maxHp'; amount: number }
  | { kind: 'gold'; amount: number }
  | { kind: 'shield'; amount: number }
  | { kind: 'key' }
  | { kind: 'repair'; amount: number }
  | { kind: 'relic'; id: string };

// ───────────────────────── 난수 ─────────────────────────

function mix(...ns: number[]): number {
  let h = 0x811c9dc5;
  for (const n of ns) {
    h = Math.imul(h ^ (n | 0), 0x01000193);
    h ^= h >>> 13;
  }
  return h >>> 0;
}

export function runRng(run: RunState, ...salt: number[]): RNG {
  return mulberry32(mix(run.seed, run.depth, ...salt));
}

function pick<T>(rng: RNG, arr: T[]): T {
  return arr[Math.floor(rng() * arr.length)];
}

function weighted<T extends string>(rng: RNG, table: [T, number][]): T {
  const total = table.reduce((a, [, w]) => a + w, 0);
  let r = rng() * total;
  for (const [k, w] of table) {
    r -= w;
    if (r < 0) return k;
  }
  return table[table.length - 1][0];
}

export function theme(run: RunState): FloorTheme {
  return FLOOR_THEMES[Math.min(FLOOR_THEMES.length, run.depth) - 1];
}

// ───────────────────────── 시작 / 지도 ─────────────────────────

export function newRun(seed: number, start: StartOptions): RunState {
  const hero = freshHero(start.maxHp);
  if (start.weapon) {
    hero.weaponAtk = start.weapon.atk;
    hero.weaponDur = start.weapon.dur;
    hero.weaponName = start.weapon.name;
    hero.weaponSprite = start.weapon.sprite;
    hero.weaponId = start.weapon.id ?? '';
  }
  hero.shield = Math.min(SHIELD_CAP, start.shield ?? 0);
  const run: RunState = {
    seed: seed >>> 0, depth: 1, nodes: [], at: -1, visited: [], hero, gold: 0,
    bonus: start.bonus ?? { potion: 0, goldPct: 0 }, relics: [], rooms: 0, kills: 0, shop: null, inside: false, over: null,
  };
  run.nodes = generateFloor(run.seed, 1);
  return run;
}

const ROW_TABLE: [RoomKind, number][][] = [
  [['fight', 1]],
  [['fight', 55], ['event', 30], ['treasure', 15]],
  [['fight', 40], ['event', 20], ['elite', 15], ['shop', 15], ['rest', 10]],
  [['treasure', 30], ['fight', 30], ['event', 20], ['shop', 20]],
  [['fight', 35], ['elite', 25], ['event', 15], ['shop', 15], ['rest', 10]],
  [['rest', 50], ['shop', 25], ['fight', 25]],
];

/** 갈림길 지도: 6줄 × 2~3방 + 보스방. 가까운 칸끼리 통로로 잇고, 모든 방에 들어오는 길이 있게 한다 */
export function generateFloor(seed: number, depth: number): MapNode[] {
  const rng = mulberry32(mix(seed, depth, 0x3a9));
  const nodes: MapNode[] = [];
  const rows: MapNode[][] = [];
  for (let r = 0; r < MAP_ROWS; r++) {
    const count = r === 0 ? 2 + (rng() < 0.4 ? 1 : 0) : rng() < 0.5 ? 2 : 3;
    const cols = shuffle(rng, [0, 1, 2, 3]).slice(0, count).sort((a, b) => a - b);
    const row = cols.map((col) => {
      const n: MapNode = { id: nodes.length, row: r, col, kind: weighted(rng, ROW_TABLE[r]), next: [] };
      nodes.push(n);
      return n;
    });
    // 줄마다 최소 보장: 3번째 줄 보물, 마지막 줄 휴식
    if (r === 3 && !row.some((n) => n.kind === 'treasure')) pick(rng, row).kind = 'treasure';
    if (r === MAP_ROWS - 1 && !row.some((n) => n.kind === 'rest')) pick(rng, row).kind = 'rest';
    // 같은 줄이 전부 같은 종류면 하나를 전투로 (선택하는 재미)
    if (r > 0 && row.every((n) => n.kind === row[0].kind)) row[row.length - 1].kind = row[0].kind === 'fight' ? 'event' : 'fight';
    rows.push(row);
  }
  const boss: MapNode = { id: nodes.length, row: MAP_ROWS, col: 1.5, kind: 'boss', next: [] };
  nodes.push(boss);
  for (let r = 0; r < MAP_ROWS - 1; r++) {
    const cur = rows[r];
    const nxt = rows[r + 1];
    for (const a of cur) {
      const near = nxt.filter((b) => Math.abs(b.col - a.col) <= 1).sort((x, y) => Math.abs(x.col - a.col) - Math.abs(y.col - a.col));
      const links = near.length ? near.slice(0, 2) : [nxt.reduce((p, q) => (Math.abs(q.col - a.col) < Math.abs(p.col - a.col) ? q : p))];
      a.next = links.map((b) => b.id);
    }
    for (const b of nxt) {
      if (cur.some((a) => a.next.includes(b.id))) continue;
      const a = cur.reduce((p, q) => (Math.abs(q.col - b.col) < Math.abs(p.col - b.col) ? q : p));
      a.next.push(b.id);
    }
  }
  for (const a of rows[MAP_ROWS - 1]) a.next = [boss.id];
  return nodes;
}

/** 지금 고를 수 있는 다음 방 */
export function reachable(run: RunState): number[] {
  if (run.at < 0) return run.nodes.filter((n) => n.row === 0).map((n) => n.id);
  return run.nodes[run.at].next.slice();
}

export function currentRow(run: RunState): number {
  return run.at < 0 ? -1 : run.nodes[run.at].row;
}

export function enterNode(run: RunState, id: number): MapNode | null {
  if (!reachable(run).includes(id)) return null;
  run.at = id;
  run.visited.push(id);
  run.rooms += 1;
  run.inside = true;
  return run.nodes[id];
}

// ───────────────────────── 방 생성 ─────────────────────────

const n: TerrainType = 'normal';
const TERRAINS: Record<number, TerrainType[][]> = {
  1: [
    ['pillar', n, 'pillar', n, n, n, n, n, n],
    [n, n, n, n, n, n, 'fixed_spike', 'fixed_spike', 'fixed_spike'],
  ],
  2: [
    [n, n, n, 'pillar', n, 'pillar', n, n, n],
    [n, n, n, n, 'crumble', n, n, n, n],
    [n, n, n, n, n, n, 'pillar', n, 'pillar'],
  ],
  3: [
    ['pillar', n, n, n, n, n, n, n, 'pillar'],
    [n, n, n, n, 'pit', n, n, n, n],
    [n, n, n, 'crumble', n, 'crumble', n, n, n],
  ],
  4: [
    [n, n, n, 'lava', n, 'lava', n, n, n],
    [n, n, n, n, 'lava', n, n, n, n],
    ['pillar', n, 'pillar', n, n, n, 'lava', n, 'lava'],
  ],
};

/** 방에 들어갈 때의 용사 상태 (유물 효과 적용) */
export function roomHero(run: RunState): HeroStats {
  const h: HeroStats = { ...run.hero, poison: 0, immune: 0, regen: 0, torch: 0, spikeGuard: false };
  const has = (id: string) => run.relics.includes(id);
  if (has('boots')) h.spikeGuard = true;
  if (has('amulet')) h.shield = Math.min(SHIELD_CAP, h.shield + 2);
  if (has('charm')) h.immune = 4;
  if (has('moss')) h.regen = 2;
  if (has('whetstone') && h.weaponDur > 0) h.weaponDur += 1;
  if (has('spirit') && h.weaponDur <= 0) equip(h, 'dagger', 2, 2);
  return h;
}

function equip(h: HeroStats, id: string, atk?: number, dur?: number): void {
  const d = CARD_DEFS[id];
  h.weaponAtk = atk ?? d.value;
  h.weaponDur = dur ?? d.durability ?? 1;
  h.weaponName = d.name;
  h.weaponSprite = d.spriteKey;
  h.weaponId = d.id;
}

export function runBonus(run: RunState): RunBonus {
  return {
    potion: run.bonus.potion + (run.relics.includes('herb') ? 1 : 0),
    goldPct: run.bonus.goldPct + (run.relics.includes('idol') ? 30 : 0),
  };
}

/** 방 구성 (카드 id 목록). attempt가 오를수록 무기·포션을 더 넣어 쉬워진다 */
function composeRoom(run: RunState, node: MapNode, rng: RNG, attempt: number, slots: number): string[] {
  const th = theme(run);
  const ids: string[] = [];
  const hero = run.hero;
  // 몬스터
  if (node.kind === 'boss') {
    ids.push(th.boss, pick(rng, th.monsters), pick(rng, th.monsters));
  } else if (node.kind === 'elite') {
    ids.push(th.elite, pick(rng, th.monsters));
    if (run.depth >= 2 && rng() < 0.5) ids.push(pick(rng, th.weak));
  } else {
    const first = node.row === 0 && run.depth === 1;
    let m = node.row <= 1 ? 2 : 3;
    if (run.depth >= 3 && node.row >= 4 && rng() < 0.4) m += 1;
    for (let i = 0; i < m; i++) ids.push(pick(rng, first || (i === 0 && node.row <= 1) ? th.weak : th.monsters));
  }
  // 무기
  const big = node.kind === 'boss' || node.kind === 'elite';
  if (attempt >= 2 || big || rng() < (hero.weaponDur > 0 ? 0.35 : 0.7)) ids.push(pick(rng, th.weapons));
  // 포션
  if (big || rng() < 0.55) ids.push(pick(rng, th.potions));
  for (let i = 0; i < Math.floor(attempt / 3); i++) ids.push(pick(rng, th.potions));
  if (attempt >= 6) ids.push('armor');
  // 보물·함정·도구
  const extra: string[] = [];
  if (rng() < 0.5) extra.push(weighted(rng, [['chest', 5], ['gem', 3], ['gold_chest', 2]]));
  if (hero.keys > 0 && rng() < (run.relics.includes('keyring') ? 0.55 : 0.3)) extra.push('locked_chest');
  else if (rng() < 0.15) extra.push('key');
  if (rng() < 0.35) extra.push(run.depth >= 3 && rng() < 0.5 ? 'big_spikes' : 'spikes');
  if (rng() < 0.2) extra.push('armor');
  if (rng() < 0.25) {
    const x = pick(rng, th.extras);
    if (x !== 'merchant' || run.gold >= 30) extra.push(x);
  }
  ids.push(...extra);
  // 빈칸을 최소 1칸 남긴다 (몬스터 → 무기 → 포션 순으로 우선)
  return ids.slice(0, Math.max(1, slots - 1));
}

function makeRoomState(run: RunState, node: MapNode, rng: RNG, attempt: number, weaken: number): BoardSnapshot {
  let terrain: TerrainType[] = Array(9).fill('normal');
  if ((node.kind === 'fight' || node.kind === 'elite') && rng() < 0.4) terrain = pick(rng, TERRAINS[Math.min(4, run.depth)]).slice();
  const entry = isWalkable(terrain[1]) ? 1 : heroStartIndex(terrain);
  const cells = shuffle(rng, [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((i) => i !== entry && isWalkable(terrain[i])));
  const ids = composeRoom(run, node, rng, attempt, cells.length);
  const board: Card[] = Array(9).fill(EMPTY_CARD);
  board[entry] = { uid: 'hero', type: 'HERO', id: 'hero', name: '용사', value: 10, spriteKey: 'hero' };
  // 몬스터는 입구 바로 옆을 조금 피한다 (첫 수에 바로 맞지 않게)
  const order = cells.slice().sort((a, b) => Number(isNextTo(a, entry)) - Number(isNextTo(b, entry)) + (rng() - 0.5) * 0.9);
  const hostileIds = ids.filter((id) => isHostile(CARD_DEFS[id].type));
  const otherIds = ids.filter((id) => !isHostile(CARD_DEFS[id].type));
  const slots = order.slice();
  const place = (id: string, k: number, fromEnd: boolean) => {
    const cell = fromEnd ? slots.pop() : slots.shift();
    if (cell === undefined) return;
    const c = makeCard(id, `r${run.depth}_${node.id}_${k}`);
    if (c.type === 'SPIKES') c.active = rng() < 0.5;
    if (isHostile(c.type)) {
      c.value = Math.max(1, c.value - weaken);
    }
    board[cell] = c;
  };
  hostileIds.forEach((id, k) => place(id, k, true));
  otherIds.forEach((id, k) => place(id, 20 + k, false));
  return {
    board, deck: [], deckPos: 0, heroIndex: entry, hero: roomHero(run), gold: run.gold, turn: 0, monstersSlain: 0, greedStacks: 0,
    modifier: 'NONE', bonus: runBonus(run), terrain, blocked: -1, fixedOn: true, objective: CLEAR_ALL, progress: emptyProgress(),
  };
}

function isNextTo(a: number, b: number): boolean {
  return Math.abs(Math.floor(a / 3) - Math.floor(b / 3)) + Math.abs((a % 3) - (b % 3)) === 1;
}

/**
 * 전투방 생성 + 솔버 검증: 지금 용사 상태로 클리어 경로가 있고, 체력이 너무 바닥나지 않는 배치만 쓴다.
 * 실패하면 무기·포션을 더 넣어 다시, 그래도 안 되면 몬스터를 약하게 만든다.
 */
export function buildRoom(run: RunState, node: MapNode): { state: BoardSnapshot; attempts: number } {
  const keep = Math.min(3, Math.max(1, run.hero.hp - 1));
  let last: BoardSnapshot | null = null;
  for (let attempt = 0; attempt < 10; attempt++) {
    const s = makeRoomState(run, node, runRng(run, node.id, attempt, 0x51), attempt, 0);
    last = s;
    const r = solve(s, 48, 9000);
    if (r.win && r.final && r.final.hero.hp >= keep) return { state: s, attempts: attempt + 1 };
  }
  for (let weaken = 1; weaken <= 6; weaken++) {
    const s = makeRoomState(run, node, runRng(run, node.id, 99, 0x51), 9, weaken);
    last = s;
    const r = solve(s, 64, 12000);
    if (r.win) return { state: s, attempts: 10 + weaken };
  }
  return { state: last!, attempts: 99 };
}

export function isCombat(kind: RoomKind): boolean {
  return kind === 'fight' || kind === 'elite' || kind === 'boss';
}

export function roomCleared(s: BoardSnapshot): boolean {
  return monstersOnBoard(s) === 0;
}

/** 방을 나설 때: 상태를 원정으로 되돌리고 방 정리 유물 효과. 알림 문구 반환 */
export function finishRoom(run: RunState, s: BoardSnapshot): string[] {
  const notes: string[] = [];
  run.hero = { ...s.hero, poison: 0, immune: 0, regen: 0, torch: 0, spikeGuard: false };
  run.gold = s.gold;
  run.kills += s.monstersSlain;
  if (run.relics.includes('chalice')) {
    const before = run.hero.hp;
    run.hero.hp = Math.min(run.hero.maxHp, run.hero.hp + 2);
    if (run.hero.hp > before) notes.push(`피의 성배 HP +${run.hero.hp - before}`);
  }
  if (run.relics.includes('sack')) {
    run.gold += 10;
    notes.push('도둑 자루 +10G');
  }
  return notes;
}

// ───────────────────────── 보상 ─────────────────────────

function unownedRelics(run: RunState): string[] {
  return RELICS.map((r) => r.id).filter((id) => !run.relics.includes(id));
}

export function relicChoices(run: RunState, rng: RNG, count: number): Reward[] {
  return shuffle(rng, unownedRelics(run)).slice(0, count).map((id) => ({ kind: 'relic', id }) as Reward);
}

/** 방 정리 보상 선택지. 정예·보스는 유물 3택 */
export function rewardOptions(run: RunState, node: MapNode): Reward[] {
  const rng = runRng(run, node.id, 0x7e);
  if (node.kind === 'elite' || node.kind === 'boss') return relicChoices(run, rng, 3);
  const th = theme(run);
  const pool: Reward[] = [
    { kind: 'weapon', id: pick(rng, th.weapons) },
    { kind: 'heal', amount: 3 + Math.floor(run.depth / 2) },
    { kind: 'maxHp', amount: 1 },
    { kind: 'gold', amount: 15 + run.depth * 10 },
    { kind: 'shield', amount: 3 },
    { kind: 'key' },
  ];
  if (run.hero.weaponDur > 0) pool.push({ kind: 'repair', amount: 2 });
  if (run.hero.hp <= Math.ceil(run.hero.maxHp / 2)) pool.push({ kind: 'heal', amount: 4 + Math.floor(run.depth / 2) });
  const count = run.relics.includes('clover') ? 4 : 3;
  const out: Reward[] = [];
  for (const r of shuffle(rng, pool)) {
    if (out.some((o) => o.kind === r.kind)) continue;
    out.push(r);
    if (out.length >= count) break;
  }
  return out;
}

export function addRelic(run: RunState, id: string): void {
  if (run.relics.includes(id)) return;
  run.relics.push(id);
  if (id === 'ring') {
    run.hero.maxHp += 3;
    run.hero.hp += 3;
  }
  if (id === 'keyring') run.hero.keys = Math.min(KEY_CAP, run.hero.keys + 2);
}

export function applyReward(run: RunState, r: Reward): void {
  const h = run.hero;
  switch (r.kind) {
    case 'weapon':
      equip(h, r.id);
      break;
    case 'heal':
      h.hp = Math.min(h.maxHp, h.hp + r.amount);
      break;
    case 'maxHp':
      h.maxHp += r.amount;
      h.hp += r.amount;
      break;
    case 'gold':
      run.gold += r.amount;
      break;
    case 'shield':
      h.shield = Math.min(SHIELD_CAP, h.shield + r.amount);
      break;
    case 'key':
      h.keys = Math.min(KEY_CAP, h.keys + 1);
      break;
    case 'repair':
      if (h.weaponDur > 0) h.weaponDur += r.amount;
      break;
    case 'relic':
      addRelic(run, r.id);
      break;
  }
}

export function rewardText(r: Reward): { label: string; sub: string; icon: string } {
  switch (r.kind) {
    case 'weapon': {
      const d = CARD_DEFS[r.id];
      return { label: d.name, sub: `무기 ATK ${d.value} · 내구 ${d.durability ?? 1} (지금 무기와 교체)`, icon: d.spriteKey };
    }
    case 'heal':
      return { label: `회복 +${r.amount}`, sub: `HP를 ${r.amount} 회복`, icon: 'potion_red' };
    case 'maxHp':
      return { label: `최대 HP +${r.amount}`, sub: '최대 HP와 현재 HP가 함께 오른다', icon: 'heart' };
    case 'gold':
      return { label: `+${r.amount}G`, sub: '상점·떠돌이 상인에게 쓸 골드', icon: 'coin' };
    case 'shield':
      return { label: `방어막 +${r.amount}`, sub: '다음 방까지 들고 가는 방어막', icon: 'shield' };
    case 'key':
      return { label: '열쇠 +1', sub: '잠긴 상자 45G를 연다', icon: 'key' };
    case 'repair':
      return { label: `무기 수리 +${r.amount}`, sub: '지금 무기의 내구도 +2', icon: 'anvil' };
    case 'relic': {
      const d = RELICS.find((x) => x.id === r.id)!;
      return { label: d.name, sub: d.desc, icon: d.icon };
    }
  }
}

// ───────────────────────── 상점 / 휴식 / 보물 / 이벤트 ─────────────────────────

export function openShop(run: RunState, node: MapNode): ShopItem[] {
  if (run.shop && run.shop.node === node.id) return run.shop.items;
  const rng = runRng(run, node.id, 0x5b);
  const th = theme(run);
  const disc = run.relics.includes('coupon') ? 0.75 : 1;
  const price = (p: number) => Math.max(1, Math.round(p * disc * (1 + (run.depth - 1) * 0.15)));
  const items: ShopItem[] = [
    { reward: { kind: 'heal', amount: 4 }, price: price(15), sold: false },
    { reward: { kind: 'weapon', id: pick(rng, th.weapons) }, price: price(30), sold: false },
    { reward: { kind: 'shield', amount: 3 }, price: price(18), sold: false },
    { reward: { kind: 'key' }, price: price(12), sold: false },
    { reward: { kind: 'maxHp', amount: 2 }, price: price(40), sold: false },
  ];
  const relic = relicChoices(run, rng, 1)[0];
  if (relic) items.push({ reward: relic, price: price(55), sold: false });
  run.shop = { node: node.id, items };
  return items;
}

export function buy(run: RunState, item: ShopItem): boolean {
  if (item.sold || run.gold < item.price) return false;
  run.gold -= item.price;
  item.sold = true;
  applyReward(run, item.reward);
  return true;
}

export type RestChoice = 'heal' | 'sharpen' | 'meditate';

export function restHeal(run: RunState): number {
  return Math.max(3, Math.ceil(run.hero.maxHp * 0.4));
}

export function applyRest(run: RunState, c: RestChoice): string {
  const h = run.hero;
  if (c === 'heal') {
    const before = h.hp;
    h.hp = Math.min(h.maxHp, h.hp + restHeal(run));
    return `모닥불에서 쉬었다 · HP +${h.hp - before}`;
  }
  if (c === 'sharpen' && h.weaponDur > 0) {
    h.weaponAtk += 1;
    h.weaponDur += 1;
    return `${h.weaponName} 손질 · ATK ${h.weaponAtk} · 내구 ${h.weaponDur}`;
  }
  h.maxHp += 1;
  h.hp += 1;
  return '명상 · 최대 HP +1';
}

/** 보물방: 유물 1개 + 골드 */
export function openTreasure(run: RunState, node: MapNode): { relic: string | null; gold: number } {
  const rng = runRng(run, node.id, 0x7c);
  const relic = relicChoices(run, rng, 1)[0];
  const gold = 20 + run.depth * 10 + Math.floor(rng() * 15);
  return { relic: relic && relic.kind === 'relic' ? relic.id : null, gold };
}

export function claimTreasure(run: RunState, t: { relic: string | null; gold: number }): void {
  if (t.relic) addRelic(run, t.relic);
  run.gold += t.gold;
}

export function eventFor(run: RunState, node: MapNode): EventDef {
  const rng = runRng(run, node.id, 0xe7);
  return eventById(pick(rng, EVENTS).id);
}

export function choiceEnabled(run: RunState, ch: EventChoice): boolean {
  const need = ch.need;
  if (!need) return true;
  if (need.gold && run.gold < need.gold) return false;
  if (need.hp && run.hero.hp < need.hp) return false;
  if (need.weapon && run.hero.weaponDur <= 0) return false;
  return true;
}

/** 이벤트 선택 결과 적용 → 결과 문구 */
export function applyEvent(run: RunState, node: MapNode, ch: EventChoice): string {
  const h = run.hero;
  const rng = runRng(run, node.id, 0xe8);
  const e = ch.effect;
  switch (e.kind) {
    case 'none':
      return '조용히 발걸음을 옮겼다.';
    case 'hpForRelic': {
      h.hp -= e.hp;
      const r = relicChoices(run, rng, 1)[0];
      if (r && r.kind === 'relic') {
        addRelic(run, r.id);
        return `HP -${e.hp} · 유물 「${RELICS.find((x) => x.id === r.id)!.name}」 획득!`;
      }
      return `HP -${e.hp} · 제단은 이미 비어 있었다…`;
    }
    case 'goldForWeapon':
      run.gold -= e.gold;
      h.weaponAtk += 1;
      h.weaponDur += 1;
      return `${h.weaponName} 강화 · ATK ${h.weaponAtk} · 내구 ${h.weaponDur}`;
    case 'heal': {
      const before = h.hp;
      h.hp = Math.min(h.maxHp, h.hp + e.hp);
      return `상쾌하다! HP +${h.hp - before}`;
    }
    case 'maxHp':
      h.maxHp += e.amount;
      h.hp += e.amount;
      return `몸이 단단해졌다 · 최대 HP +${e.amount}`;
    case 'gamble':
      run.gold -= e.gold;
      if (rng() < 0.5) {
        run.gold += e.win;
        return `이겼다! +${e.win}G`;
      }
      return `졌다… -${e.gold}G`;
    case 'loot': {
      run.gold += e.gold;
      h.keys = Math.min(KEY_CAP, h.keys + e.keys);
      if (rng() < e.poisonChance) {
        h.hp = Math.max(1, h.hp - 2);
        return `열쇠 +${e.keys} · +${e.gold}G · 독거미에게 물렸다! HP -2`;
      }
      return `열쇠 +${e.keys} · +${e.gold}G`;
    }
    case 'hpForGold':
      h.hp -= e.hp;
      run.gold += e.gold;
      return `HP -${e.hp} · +${e.gold}G`;
    case 'weaponCard':
      h.hp -= e.hp;
      equip(h, e.id);
      return `HP -${e.hp} · ${CARD_DEFS[e.id].name}을(를) 받았다`;
    case 'gold':
      run.gold += e.gold;
      return `+${e.gold}G`;
  }
}

/** 방 하나를 끝내고 지도로 (보스방이면 다음 층 또는 원정 완료) */
export function afterRoom(run: RunState, node: MapNode): 'map' | 'descend' | 'win' {
  run.shop = null;
  run.inside = false;
  if (node.kind !== 'boss') return 'map';
  if (run.depth >= FLOOR_THEMES.length) {
    run.over = 'win';
    return 'win';
  }
  return 'descend';
}

/** 다음 층으로: 체력 절반 회복 + 새 지도 */
export function descend(run: RunState): number {
  const before = run.hero.hp;
  run.hero.hp = Math.min(run.hero.maxHp, run.hero.hp + Math.ceil(run.hero.maxHp / 2));
  run.depth += 1;
  run.nodes = generateFloor(run.seed, run.depth);
  run.at = -1;
  run.visited = [];
  return run.hero.hp - before;
}

/** 원정 점수 = 층×1000 + 방×100 + 처치×20 + 골드 */
export function runScore(run: RunState): number {
  return (run.depth - 1) * 1000 + (run.over === 'win' ? 1000 : 0) + run.rooms * 100 + run.kills * 20 + run.gold;
}

// ───────────────────────── 저장 (방과 방 사이) ─────────────────────────

const RUN_KEY = 'grid9_dungeon_run_v1';

export function saveRun(run: RunState | null): void {
  try {
    if (run && !run.over) localStorage.setItem(RUN_KEY, JSON.stringify(run));
    else localStorage.removeItem(RUN_KEY);
  } catch {
    /* ignore */
  }
}

export function loadRun(): RunState | null {
  try {
    const raw = localStorage.getItem(RUN_KEY);
    if (!raw) return null;
    const r = JSON.parse(raw) as RunState;
    return r && Array.isArray(r.nodes) && r.hero ? r : null;
  } catch {
    return null;
  }
}
