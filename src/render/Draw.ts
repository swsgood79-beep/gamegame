/** 공용 16비트 UI 드로잉 헬퍼 (텍스트 외곽선, 베벨 박스, 패널) */

export const W = 540;
export const H = 960;
export const OUTLINE = '#140d09';
export const FONT_EN = '"Press Start 2P", "Galmuri11", monospace';
export const FONT_KO = '"Galmuri11", "Press Start 2P", monospace';
export const FONT_KO_BOLD = '"Galmuri11 Bold", "Galmuri11", monospace';

const HANGUL = /[ㄱ-힝]/;

export interface TextOpts {
  size?: number;
  color?: string;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  outline?: string | null;
  outlineW?: number;
  font?: 'en' | 'ko' | 'koBold' | 'auto';
  shadow?: string | null;
  maxWidth?: number;
}

function fontFamily(str: string, f: TextOpts['font']): string {
  if (f === 'en') return FONT_EN;
  if (f === 'ko') return FONT_KO;
  if (f === 'koBold') return FONT_KO_BOLD;
  return HANGUL.test(str) ? FONT_KO_BOLD : FONT_EN;
}

export function setFont(ctx: CanvasRenderingContext2D, str: string, size: number, font: TextOpts['font'] = 'auto'): void {
  ctx.font = `${size}px ${fontFamily(str, font)}`;
}

export function measure(ctx: CanvasRenderingContext2D, str: string, size: number, font: TextOpts['font'] = 'auto'): number {
  setFont(ctx, str, size, font);
  return ctx.measureText(str).width;
}

/** 픽셀 외곽선 텍스트 (8방향 오프셋 스탬프) */
export function text(ctx: CanvasRenderingContext2D, str: string, x: number, y: number, o: TextOpts = {}): void {
  const size = o.size ?? 12;
  setFont(ctx, str, size, o.font ?? 'auto');
  ctx.textAlign = o.align ?? 'left';
  ctx.textBaseline = o.baseline ?? 'middle';
  let sx = 1;
  if (o.maxWidth) {
    const w = ctx.measureText(str).width;
    if (w > o.maxWidth) sx = o.maxWidth / w;
  }
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  if (sx !== 1) ctx.scale(sx, 1);
  const ow = o.outlineW ?? Math.max(2, Math.round(size / 7));
  if (o.shadow) {
    ctx.fillStyle = o.shadow;
    ctx.fillText(str, 0, ow + 1);
  }
  if (o.outline !== null) {
    ctx.fillStyle = o.outline ?? OUTLINE;
    for (let dx = -ow; dx <= ow; dx += ow) {
      for (let dy = -ow; dy <= ow; dy += ow) {
        if (dx || dy) ctx.fillText(str, dx, dy);
      }
    }
  }
  ctx.fillStyle = o.color ?? '#ffffff';
  ctx.fillText(str, 0, 0);
  ctx.restore();
}

/** 모서리가 깎인 픽셀 사각형 */
export function cutRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, cut = 3): void {
  ctx.fillStyle = color;
  ctx.fillRect(x + cut, y, w - cut * 2, h);
  ctx.fillRect(x, y + cut, w, h - cut * 2);
  if (cut >= 3) {
    ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
  }
}

export interface BevelOpts {
  fill: string;
  light: string;
  dark: string;
  outline?: string;
  border?: number;
  cut?: number;
}

/** 16비트 베벨 박스: 검은 외곽선 + 밝은 상단/좌측 + 어두운 하단/우측 */
export function bevel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, o: BevelOpts): void {
  const b = o.border ?? 4;
  const cut = o.cut ?? 4;
  cutRect(ctx, x, y, w, h, o.outline ?? OUTLINE, cut);
  cutRect(ctx, x + 3, y + 3, w - 6, h - 6, o.dark, Math.max(1, cut - 2));
  ctx.fillStyle = o.light;
  ctx.fillRect(x + 4, y + 3, w - 8, b);
  ctx.fillRect(x + 3, y + 4, b - 1, h - 8 - b);
  ctx.fillStyle = o.fill;
  ctx.fillRect(x + 3 + b - 1, y + 3 + b, w - 6 - (b - 1) * 2, h - 6 - b * 2);
}

export function woodPanel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, inner = '#3b2214'): void {
  bevel(ctx, x, y, w, h, { fill: '#7a4b26', light: '#a8703c', dark: '#4a2c18', border: 5 });
  cutRect(ctx, x + 10, y + 10, w - 20, h - 20, OUTLINE, 2);
  ctx.fillStyle = inner;
  ctx.fillRect(x + 12, y + 12, w - 24, h - 24);
  // 리벳
  for (const [rx, ry] of [[x + 4, y + 4], [x + w - 10, y + 4], [x + 4, y + h - 10], [x + w - 10, y + h - 10]]) {
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(rx, ry, 6, 6);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(rx + 1, ry + 1, 4, 4);
    ctx.fillStyle = '#fff7cc';
    ctx.fillRect(rx + 1, ry + 1, 2, 2);
  }
}

/** 리벳 박힌 석재 외곽선 + 양피지 배경 (데일리 모달) */
export function parchmentPanel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  bevel(ctx, x, y, w, h, { fill: '#8b8f9a', light: '#c4c8d0', dark: '#5a5e68', border: 6, cut: 6 });
  cutRect(ctx, x + 12, y + 12, w - 24, h - 24, OUTLINE, 3);
  ctx.fillStyle = '#f5ebd6';
  ctx.fillRect(x + 14, y + 14, w - 28, h - 28);
  ctx.fillStyle = '#e8d9b8';
  ctx.fillRect(x + 14, y + h - 22, w - 28, 8);
  ctx.fillRect(x + w - 22, y + 14, 8, h - 28);
  for (let i = 0; i < 4; i++) {
    const rx = i % 2 === 0 ? x + 3 : x + w - 11;
    const ry = i < 2 ? y + 3 : y + h - 11;
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(rx, ry, 8, 8);
    ctx.fillStyle = '#d1d5db';
    ctx.fillRect(rx + 1, ry + 1, 6, 6);
    ctx.fillStyle = '#6b7280';
    ctx.fillRect(rx + 4, ry + 4, 3, 3);
  }
}

export function darkInset(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill = '#3a2530', border = '#2a1820'): void {
  cutRect(ctx, x, y, w, h, OUTLINE, 4);
  cutRect(ctx, x + 3, y + 3, w - 6, h - 6, border, 3);
  ctx.fillStyle = fill;
  ctx.fillRect(x + 6, y + 6, w - 12, h - 12);
}

export const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);
export const easeInCubic = (t: number): number => t * t * t;
export const easeOutBack = (t: number): number => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
export const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export function fmtNum(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

/** 한글/영문 혼합 줄바꿈 (글자 단위) */
export function wrapText(ctx: CanvasRenderingContext2D, str: string, maxW: number, size: number, font: TextOpts['font'] = 'ko'): string[] {
  setFont(ctx, str, size, font);
  const out: string[] = [];
  let line = '';
  for (const ch of str) {
    const test = line + ch;
    if (ctx.measureText(test).width > maxW && line) {
      // 가능하면 공백에서 끊기
      const sp = line.lastIndexOf(' ');
      if (sp > line.length * 0.5) {
        out.push(line.slice(0, sp));
        line = line.slice(sp + 1) + ch;
      } else {
        out.push(line);
        line = ch;
      }
    } else line = test;
  }
  if (line) out.push(line);
  return out;
}
