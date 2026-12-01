import type { BoardSnapshot, CardType } from '../data/types';
import { formatYMD } from './PRNG';

const CELL: Record<CardType, string> = {
  HERO: '👑',
  MONSTER: '🟩',
  BOSS: '🟪',
  MIMIC: '🟪',
  ARMOR: '🟦',
  KEY: '🟨',
  BOMB: '🟧',
  HOLY: '⬜',
  MERCHANT: '🟨',
  TOOL: '🟦',
  SPIKES: '🟥',
  POTION: '🟦',
  TREASURE: '🟨',
  WEAPON: '⬜',
  EMPTY: '⬛',
};

/** Wordle 스타일 결과 텍스트 (공유 텍스트 전용 — 게임 화면에는 이모지를 쓰지 않음) */
export function buildShareText(o: {
  mode: 'DAILY' | 'STAGE' | 'ABYSS' | 'RUN';
  dateYMD: string;
  stage: number;
  modifierName: string;
  win: boolean;
  state: BoardSnapshot;
  score: number;
  streak: number;
}): string {
  const head = o.mode === 'DAILY' ? `${formatYMD(o.dateYMD)} (${o.modifierName})` : `STAGE ${o.stage} (${o.modifierName})`;
  const hp = Math.max(0, o.state.hero.hp);
  const tail = o.mode === 'DAILY' ? ` | ${o.streak}일 연속` : '';
  const lines = [
    `[9-Grid Dungeon] ${head}`,
    `${o.win ? 'CLEAR!' : 'FAILED'} HP ${hp}/${o.state.hero.maxHp} | SCORE ${o.score.toLocaleString('en-US')}${tail}`,
  ];
  for (let r = 0; r < 3; r++) {
    let row = '';
    for (let c = 0; c < 3; c++) {
      const card = o.state.board[r * 3 + c];
      row += card.type === 'HERO' && !o.win ? '💀' : CELL[card.type];
    }
    lines.push(row);
  }
  return lines.join('\n');
}

export async function copyText(str: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(str);
      return true;
    }
  } catch {
    /* fallback */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = str;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}
