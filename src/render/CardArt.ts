import { TYPE_COLOR, TYPE_LABEL } from '../data/cards';
import type { Card, HeroStats, ModifierId } from '../data/types';
import type { SkinDef } from '../data/skins';
import { cutRect, OUTLINE, text } from './Draw';
import { drawPngFill, drawSprite, drawSpriteCentered, drawSpriteSized, hasPng } from './PixelSprites';

export const CARD_W = 152;
export const CARD_H = 182;

/**
 * 'card' = 카드 프레임 (데일리·캠페인), 'room' = 던전 원정의 방 바닥 위에 선 모습 (프레임 없음)
 */
export type CardStyle = 'card' | 'room';
let cardStyle: CardStyle = 'card';
export function setCardStyle(s: CardStyle): void {
  cardStyle = s;
}
export function getCardStyle(): CardStyle {
  return cardStyle;
}

/** 방 바닥 돌 타일 (위치 기반 고정 무늬) */
function stoneFloor(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = '#1a1310';
  ctx.fillRect(x, y, w, h);
  const cols = ['#4a423c', '#544b44', '#5d544c', '#463e38'];
  const bw = w / 4;
  const bh = h / 5;
  for (let r = 0; r < 5; r++) {
    const off = r % 2 ? bw / 2 : 0;
    for (let k = -1; k < 4; k++) {
      const bx = x + off + k * bw;
      const x0 = Math.max(x, bx);
      const x1 = Math.min(x + w, bx + bw);
      if (x1 - x0 < 4) continue;
      const hsh = (Math.floor(x * 7 + y * 3 + r * 31 + k * 17) >>> 0) % 4;
      ctx.fillStyle = cols[hsh];
      ctx.fillRect(Math.round(x0 + 2), Math.round(y + r * bh + 2), Math.round(x1 - x0 - 4), Math.round(bh - 4));
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(Math.round(x0 + 2), Math.round(y + r * bh + 2), Math.round(x1 - x0 - 4), 2);
    }
  }
  // 가장자리 어둡게 (방 조명)
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(x, y + h - 8, w, 8);
}

export interface CardDrawOpts {
  hero?: HeroStats;
  effValue?: number;
  modifier?: ModifierId;
  flash?: number; // 0~1 흰색/빨간 히트 플래시
  flashColor?: string;
  dim?: boolean;
  heroSprite?: string;
}

function artBackground(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, base: string): void {
  ctx.fillStyle = base;
  ctx.fillRect(x, y, w, h);
  // 은은한 디더 줄무늬로 16비트 질감
  ctx.fillStyle = 'rgba(0,0,0,0.10)';
  for (let yy = y + 2; yy < y + h; yy += 4) ctx.fillRect(x, yy, w, 2);
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fillRect(x, y, w, 3);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(x, y + h - 10, w, 10);
}

/** 우하단 수치 배지 (하트 / 코인 / 방패) */
function badge(ctx: CanvasRenderingContext2D, kind: string, label: string, cx: number, cy: number, color = '#ffffff'): void {
  drawSpriteCentered(ctx, kind, cx, cy, 5);
  const dy = kind.startsWith('heart') ? -4 : 0;
  text(ctx, label, cx + 1, cy + dy, { size: label.length > 2 ? 11 : 14, color, font: 'en', align: 'center', outlineW: 2 });
}

function heroSprite(c: Card): string {
  return c.spriteKey === 'spikes' ? (c.active ? 'spikes_on' : 'spikes_off') : c.spriteKey;
}

/** 카드 앞면 (x, y 좌상단). 레퍼런스: 두꺼운 검은 외곽선 + 타입 컬러 프레임 + 상단 타이틀 + 1등신 스프라이트 + 우하단 배지 */
export function drawCardFace(ctx: CanvasRenderingContext2D, card: Card, x: number, y: number, o: CardDrawOpts = {}): void {
  const w = CARD_W;
  const h = CARD_H;
  const spikesOff = card.type === 'SPIKES' && !card.active;
  const col = spikesOff
    ? { border: '#8a5a5a', light: '#b38686', dark: '#5a3434', inner: '#3b2a28' }
    : TYPE_COLOR[card.type];

  const room = cardStyle === 'room';
  const ax = x + 11;
  const ay = y + 38;
  const aw = w - 22;
  const ah = h - 50;
  if (room) {
    // 방 바닥 위에 선 실루엣 그림자
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + h - 32, 44, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    if (card.elite || card.type === 'BOSS') {
      ctx.fillStyle = card.type === 'BOSS' ? 'rgba(225,29,72,0.28)' : 'rgba(250,204,21,0.25)';
      ctx.beginPath();
      ctx.ellipse(x + w / 2, y + h - 32, 60, 14, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
  // 그림자
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(x + 6, y + 8, w, h);

  cutRect(ctx, x, y, w, h, OUTLINE, 6);
  cutRect(ctx, x + 4, y + 4, w - 8, h - 8, col.dark, 4);
  cutRect(ctx, x + 4, y + 4, w - 12, h - 12, col.border, 4);
  ctx.fillStyle = col.light;
  ctx.fillRect(x + 8, y + 6, w - 20, 3);
  ctx.fillRect(x + 6, y + 8, 3, h - 22);

  // 타이틀
  const title = TYPE_LABEL[card.type];
  text(ctx, title, x + w / 2, y + 22, { size: title.length > 7 ? 11 : 13, color: '#ffffff', font: 'en', align: 'center', outlineW: 3 });

  // 아트 패널
  cutRect(ctx, ax - 2, ay - 2, aw + 4, ah + 4, OUTLINE, 3);
  artBackground(ctx, ax, ay, aw, ah, col.inner);
  }

  const cx = x + w / 2;
  if (card.type === 'HERO' && !room) {
    // 용사 바닥 그림자 + 스프라이트
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(cx - 30, ay + 96, 60, 6);
  }
  const sprite = card.type === 'HERO' && o.heroSprite ? o.heroSprite : heroSprite(card);
  const sScale = card.type === 'BOSS' ? 6 : 5;
  if (room && hasPng(sprite)) {
    // 방 모드: 더 크게, 바닥선(y+h-32)에 발을 딛고 선다
    drawSpriteSized(ctx, sprite, cx, y + h - 32 - 60, 120);
  } else if (room) drawSpriteCentered(ctx, sprite, cx, y + h - 32 - 50, sScale + 1);
  else if (hasPng(sprite)) {
    // 일러스트: 아트 패널(약 130x132)을 꽉 채우되 이름 줄은 비워 둔다
    // 모든 카드가 같은 바닥선(ay+110)·같은 기준 키(94px)를 공유 → 몬스터/용사 크기 비율 일치
    drawSpriteSized(ctx, sprite, cx, ay + 110 - 47, 94);
  } else drawSpriteCentered(ctx, sprite, cx, ay + 50, sScale);
  if (card.locked && !hasPng(sprite)) drawSpriteCentered(ctx, 'lock', cx, ay + 64, 3);
  if (card.elite && room) drawSpriteCentered(ctx, 'elite_star', ax + 8, ay - 10, 3);
  else if (card.elite) {
    // 정예: 금색 별 + 금빛 테두리
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 3;
    ctx.strokeRect(ax + 1, ay + 1, aw - 2, ah - 2);
    drawSpriteCentered(ctx, 'elite_star', ax + 16, ay + 16, 3);
  }
  if (card.pattern === 'POISON') {
    drawSpriteCentered(ctx, 'drop', ax + aw - 14, ay + 16, 3);
  } else if (card.pattern === 'BREAK') {
    drawSpriteCentered(ctx, 'dagger', ax + aw - 18, ay + 18, 2);
    ctx.fillStyle = '#ef4444';
    for (let k = 0; k < 6; k++) {
      ctx.fillRect(ax + aw - 30 + k * 4, ay + 6 + k * 4, 4, 4);
      ctx.fillRect(ax + aw - 30 + k * 4, ay + 26 - k * 4, 4, 4);
    }
  }

  if (card.type === 'POTION' || card.type === 'TREASURE') {
    // 반짝이 픽셀
    const tw = (Math.floor(performance.now() / 300) + x) % 4;
    ctx.fillStyle = card.type === 'POTION' ? '#fca5a5' : '#fde68a';
    ctx.fillRect(ax + 18 + tw * 4, ay + 18, 4, 4);
    ctx.fillRect(ax + aw - 24, ay + 30 + tw * 2, 3, 3);
  }

  // 이름
  if (card.name && card.type !== 'HERO' && room) {
    const nm = card.type === 'WEAPON' ? `${card.name} 내구${card.durability ?? 1}` : card.name;
    text(ctx, nm, x + 8, y + h - 12, { size: 12, color: '#fff7e6', font: 'koBold', align: 'left', outlineW: 3, maxWidth: 100 });
  } else if (card.name && card.type !== 'HERO') {
    text(ctx, card.name, ax + 5, ay + ah - 12, { size: 14, color: '#ffffff', font: 'koBold', align: 'left', outlineW: 3, maxWidth: 80 });
  }

  // 배지
  const bx = x + w - 26;
  const by = y + h - 26;
  switch (card.type) {
    case 'HERO': {
      const hs = o.hero;
      badge(ctx, 'heart', String(Math.max(0, hs?.hp ?? card.value)), bx, by);
      // 장착 무기: 얼굴을 가리지 않도록 카드 왼쪽 아래 띠에 [무기 그림 · ATK · 내구 칸]
      if (hs && hs.weaponDur > 0 && hs.weaponSprite) {
        const wx = ax + 2;
        const wy = ay + ah - 26;
        const pips = Math.min(hs.weaponDur, 5);
        const ww = 46 + pips * 7;
        cutRect(ctx, wx, wy, ww, 24, OUTLINE, 3);
        cutRect(ctx, wx + 2, wy + 2, ww - 4, 20, '#3b4252', 2);
        drawSpriteSized(ctx, hs.weaponSprite, wx + 13, wy + 12, 24);
        text(ctx, String(hs.weaponAtk), wx + 31, wy + 12, { size: 11, font: 'en', align: 'center', color: '#fde68a', outlineW: 2 });
        for (let i = 0; i < pips; i++) {
          ctx.fillStyle = '#e2e8f0';
          ctx.fillRect(wx + 42 + i * 7, wy + 9, 5, 6);
        }
      }
      if (hs && hs.poison > 0) {
        drawSpriteCentered(ctx, 'drop', ax + 14, ay + 18, 3);
        text(ctx, String(hs.poison), ax + 28, ay + 22, { size: 10, font: 'en', color: '#bef264' });
      }
      if (hs && hs.regen > 0) {
        drawSpriteCentered(ctx, 'heart_blue', ax + 14, ay + 46, 2);
        text(ctx, `+${hs.regen}`, ax + 30, ay + 47, { size: 10, font: 'en', color: '#86efac' });
      }
      if (hs && hs.keys > 0) {
        for (let k = 0; k < hs.keys; k++) drawSprite(ctx, 'key_small', ax + aw - 30, ay + 40 + k * 16, 3);
      }
      if (hs && hs.shield > 0) {
        drawSpriteCentered(ctx, 'shield', ax + aw - 18, ay + 20, 3);
        text(ctx, String(hs.shield), ax + aw - 18, ay + 19, { size: 10, font: 'en', align: 'center' });
      }
      break;
    }
    case 'MONSTER':
    case 'MIMIC':
    case 'BOSS': {
      const v = o.effValue ?? card.value;
      badge(ctx, 'claw', String(v), bx, by, v > card.value ? '#fdba74' : '#ffffff');
      break;
    }
    case 'SPIKES':
      badge(ctx, card.active ? 'claw' : 'claw_grey', card.active ? `-${card.value}` : '0', bx, by);
      text(ctx, card.active ? 'ON' : 'OFF', ax + aw - 4, ay + 12, { size: 10, font: 'en', align: 'right', color: card.active ? '#fca5a5' : '#cbd5e1' });
      break;
    case 'POTION':
      if (o.modifier === 'NO_HEALING') badge(ctx, 'shield', `+${card.value}`, bx, by);
      else badge(ctx, 'heart_blue', `+${o.effValue ?? card.value}`, bx, by);
      break;
    case 'TREASURE':
      badge(ctx, 'coin', String(o.effValue ?? card.value), bx, by, card.locked ? '#cbd5e1' : '#ffffff');
      break;
    case 'ARMOR':
      badge(ctx, 'shield', `+${card.value}`, bx, by);
      break;
    case 'BOMB':
      badge(ctx, 'claw', String(card.value), bx, by);
      break;
    case 'HOLY':
      badge(ctx, 'claw_steel', String(card.value), bx, by);
      break;
    case 'MERCHANT':
      badge(ctx, 'coin', `-${card.value}`, bx, by);
      break;
    case 'TOOL':
      if (card.id === 'shield_bash') badge(ctx, 'shield', `+${card.value}`, bx, by);
      else if (card.id === 'merchant_call') badge(ctx, 'coin', 'HP', bx, by);
      else badge(ctx, 'heart_gold', `${card.value}`, bx, by);
      break;
    case 'KEY':
      drawSpriteCentered(ctx, 'key_small', bx, by, 5);
      break;
    case 'WEAPON': {
      badge(ctx, 'claw_steel', String(card.value), bx, by);
      const dur = room ? 0 : card.durability ?? 1;
      for (let i = 0; i < Math.min(dur, 5); i++) {
        ctx.fillStyle = OUTLINE;
        ctx.fillRect(ax + 4 + i * 9, ay + 4, 8, 8);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(ax + 5 + i * 9, ay + 5, 6, 6);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(ax + 8 + i * 9, ay + 8, 3, 3);
      }
      break;
    }
    default:
      break;
  }

  if (room) {
    if (o.flash && o.flash > 0) {
      ctx.globalAlpha = Math.min(1, o.flash) * 0.35;
      ctx.fillStyle = o.flashColor ?? '#ffffff';
      ctx.fillRect(x + 6, y + 6, w - 12, h - 12);
      ctx.globalAlpha = 1;
    }
    return;
  }
  if (o.dim) {
    ctx.fillStyle = 'rgba(20,13,9,0.45)';
    cutRect(ctx, x, y, w, h, 'rgba(20,13,9,0.45)', 6);
  }
  if (o.flash && o.flash > 0) {
    ctx.globalAlpha = Math.min(1, o.flash) * 0.5;
    cutRect(ctx, x + 2, y + 2, w - 4, h - 4, o.flashColor ?? '#ffffff', 5);
    ctx.globalAlpha = 1;
  }
}

/** 카드 뒷면 스킨 */
export function drawCardBack(ctx: CanvasRenderingContext2D, skin: SkinDef, x: number, y: number, w = CARD_W, h = CARD_H): void {
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(x + Math.round(w * 0.04), y + Math.round(h * 0.045), w, h);
  if (drawPngFill(ctx, `back_${skin.id}`, x, y, w, h)) return;
  cutRect(ctx, x, y, w, h, OUTLINE, Math.max(2, Math.round(w / 25)));
  const b = Math.max(3, Math.round(w / 20));
  cutRect(ctx, x + 3, y + 3, w - 6, h - 6, skin.trim, 3);
  ctx.fillStyle = skin.backDark;
  ctx.fillRect(x + 3 + b, y + 3 + b, w - 6 - b * 2, h - 6 - b * 2);
  ctx.fillStyle = skin.back;
  const step = Math.max(8, Math.round(w / 8));
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 3 + b, y + 3 + b, w - 6 - b * 2, h - 6 - b * 2);
  ctx.clip();
  for (let yy = y; yy < y + h; yy += step) {
    for (let xx = x + (((yy - y) / step) % 2) * (step / 2); xx < x + w; xx += step) {
      ctx.fillRect(Math.round(xx), Math.round(yy), Math.round(step / 2), Math.round(step / 2));
    }
  }
  ctx.restore();
  const scale = Math.max(1, Math.round(w / 30));
  const sz = 10 * scale + 10;
  cutRect(ctx, x + w / 2 - sz / 2, y + h / 2 - sz / 2, sz, sz, OUTLINE, 3);
  cutRect(ctx, x + w / 2 - sz / 2 + 2, y + h / 2 - sz / 2 + 2, sz - 4, sz - 4, skin.trim, 2);
  ctx.fillStyle = skin.backDark;
  ctx.fillRect(x + w / 2 - sz / 2 + 4, y + h / 2 - sz / 2 + 4, sz - 8, sz - 8);
  drawSpriteCentered(ctx, skin.emblem, x + w / 2, y + h / 2, scale);
}

/** 빈 칸 슬롯 (보드 바닥) */
export function drawEmptySlot(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  if (cardStyle === 'room') {
    stoneFloor(ctx, x - 6, y - 6, CARD_W + 12, CARD_H + 12);
    return;
  }
  ctx.fillStyle = 'rgba(20,13,9,0.35)';
  cutRect(ctx, x, y, CARD_W, CARD_H, 'rgba(20,13,9,0.35)', 6);
  ctx.fillStyle = 'rgba(255,220,160,0.08)';
  ctx.fillRect(x + 8, y + 8, CARD_W - 16, 3);
  ctx.strokeStyle = 'rgba(255,220,160,0.15)';
  ctx.setLineDash([6, 6]);
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 10, y + 10, CARD_W - 20, CARD_H - 20);
  ctx.setLineDash([]);
}
