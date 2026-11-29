import type { BoardSnapshot } from '../data/types';
import { applyMove } from './Rules';

export type PreviewTone = 'deadly' | 'danger' | 'bad' | 'good' | 'gold' | 'neutral' | 'win';

export interface MovePreview {
  label: string; // 카드 위 칩에 표시할 짧은 결과 (예: "HP -2", "+15G")
  tone: PreviewTone;
  lines: string[]; // 카드 정보 팝업용 상세 설명
}

/**
 * 실제 규칙(applyMove)을 그대로 돌려서 "이 카드를 밟으면 어떻게 되는가"를 사람이 읽을 수 있게 요약한다.
 * 무기 상쇄·방어막·중독·가시 토글·독 장판까지 모두 반영되므로 표시와 실제 결과가 항상 일치한다.
 */
export function previewMove(s: BoardSnapshot, to: number): MovePreview | null {
  const r = applyMove(s, to);
  if (!r) return null;
  const h0 = s.hero;
  const h1 = r.state.hero;
  const hp = Math.max(0, h1.hp) - h0.hp;
  const shield = h1.shield - h0.shield;
  const gold = r.state.gold - s.gold;
  const parts: string[] = [];
  const lines: string[] = [];

  for (const e of r.events) {
    switch (e.kind) {
      case 'block':
        lines.push(`무기로 공격 ${e.amount} 막음`);
        break;
      case 'damage':
        if (e.source === 'venom') lines.push(`중독 피해 -${e.amount}`);
        else if (e.source === 'poison') lines.push(`독 장판 피해 -${e.amount}`);
        else {
          if (e.absorbed > 0) lines.push(`방어막이 ${e.absorbed} 흡수`);
          if (e.amount > 0) lines.push(`${e.source === 'spikes' ? '가시에 찔려' : '전투 피해'} HP -${e.amount}`);
          else if (e.absorbed === 0) lines.push('피해 없음');
        }
        break;
      case 'kill':
        lines.push(e.boss ? '보스 처치! (+50G)' : e.mimic ? '미믹 처치 (+30G)' : '몬스터 처치');
        break;
      case 'heal':
        lines.push(e.amount > 0 ? `HP +${e.amount} 회복` : 'HP가 이미 가득 참 (회복 낭비)');
        break;
      case 'shield':
      case 'armor':
        lines.push(e.amount > 0 ? `방어막 +${e.amount}` : '방어막이 이미 최대');
        break;
      case 'gold':
        lines.push(`골드 +${e.amount}`);
        break;
      case 'equip':
        lines.push(`${e.name} 장착 (ATK ${h1.weaponAtk} · 내구 ${h1.weaponDur})`);
        if (h0.weaponDur > 0) lines.push(`기존 ${h0.weaponName}(ATK ${h0.weaponAtk}) 버림`);
        break;
      case 'weaponBreak':
        lines.push(`${e.name || '무기'} 부서짐`);
        break;
      case 'smash':
        lines.push('골렘이 무기를 분쇄!');
        break;
      case 'spikesSafe':
        lines.push('가시가 꺼져 있어 안전 통과');
        break;
      case 'curse':
        lines.push('저주: 모든 몬스터 공격 +1');
        break;
      case 'poisoned':
        lines.push(`${e.turns}턴 중독 (턴마다 -1)`);
        break;
      case 'cure':
        lines.push('중독 해독');
        break;
      case 'key':
        lines.push(`열쇠 획득 (${e.keys}/3)`);
        break;
      case 'locked':
        lines.push('열쇠가 없어 열 수 없음 (빈손)');
        break;
      case 'unlock':
        lines.push('열쇠 1개 사용');
        break;
      default:
        break;
    }
  }

  if (r.outcome === 'DEAD') {
    lines.push('이 수를 두면 쓰러집니다!');
    return { label: '사망!', tone: 'deadly', lines };
  }
  if (r.outcome === 'VICTORY') parts.push('CLEAR!');
  if (hp < 0) parts.push(`HP ${hp}`);
  else if (hp > 0) parts.push(`HP +${hp}`);
  if (shield > 0) parts.push(`방어 +${shield}`);
  else if (shield < 0 && hp === 0) parts.push(`방어 ${shield}`);
  if (r.events.some((e) => e.kind === 'equip')) parts.push(`ATK ${h1.weaponAtk}`);
  if (gold > 0) parts.push(`+${gold}G`);
  if (r.events.some((e) => e.kind === 'key')) parts.push('열쇠');
  if (r.events.some((e) => e.kind === 'locked')) parts.push('잠김');
  if (r.events.some((e) => e.kind === 'poisoned')) parts.push('중독');
  if (r.events.some((e) => e.kind === 'weaponBreak' || e.kind === 'smash') && !r.events.some((e) => e.kind === 'equip')) parts.push('무기X');
  if (!parts.length) parts.push(r.consumed.type === 'EMPTY' ? '이동' : '안전');

  let tone: PreviewTone = 'neutral';
  if (r.outcome === 'VICTORY') tone = 'win';
  else if (hp < 0) tone = h1.hp <= 2 ? 'danger' : 'bad';
  else if (hp > 0 || shield > 0) tone = 'good';
  else if (gold > 0) tone = 'gold';
  return { label: parts.slice(0, 2).join(' '), tone, lines };
}

export const TONE_COLORS: Record<PreviewTone, { bg: string; edge: string; fg: string }> = {
  deadly: { bg: '#450a0a', edge: '#ef4444', fg: '#fecaca' },
  danger: { bg: '#7c2d12', edge: '#fb923c', fg: '#ffedd5' },
  bad: { bg: '#7f1d1d', edge: '#f87171', fg: '#ffffff' },
  good: { bg: '#14532d', edge: '#4ade80', fg: '#ffffff' },
  gold: { bg: '#78350f', edge: '#facc15', fg: '#fef3c7' },
  neutral: { bg: '#1f2937', edge: '#94a3b8', fg: '#e5e7eb' },
  win: { bg: '#713f12', edge: '#fde047', fg: '#fef9c3' },
};
