import type { BoardSnapshot } from '../data/types';
import { applyMove, isVictory } from './Rules';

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
  // 이미 정리된 방(던전 원정)에서 걷는 것은 '승리'로 표시하지 않는다
  const won = r.outcome === 'VICTORY' && !(s.objective.kind === 'clear_all' && isVictory(s));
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
        else if (e.source === 'lava') lines.push(e.amount > 0 ? `용암 바닥 HP -${e.amount}` : '용암 피해를 방어막이 흡수');
        else if (e.source === 'curse') lines.push(`저주받은 검 HP -${e.amount}`);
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
      case 'bomb':
        lines.push(e.cells.length ? `폭발: 주변 ${e.cells.length}칸 피해 3 (처치 ${e.killed.length})` : '폭발했지만 주변에 맞을 카드가 없음');
        break;
      case 'holy':
        lines.push(e.index < 0 ? '정화할 언데드가 없음' : e.killed ? '언데드 1장 정화(처치)' : '언데드 1장에 피해 5');
        break;
      case 'merchant':
        lines.push(e.ok ? '상인에게 30G 지불: HP +4, 무기 내구 +2' : '골드가 30G 미만이라 거래 불가');
        break;
      case 'lavaBoost':
        lines.push('용암의 열기: 이번 전투 무기 ATK +2');
        break;
      case 'guard':
        lines.push('철벽 방패가 가시 피해를 막음');
        break;
      case 'immune':
        lines.push(`중독 면역 (${e.turns}턴)`);
        break;
      case 'lifesteal':
        lines.push(`흡혈 HP +${e.amount}`);
        break;
      case 'summon':
        lines.push('묘비에서 해골이 깨어남');
        break;
      case 'lavaSpread':
        lines.push('화염룡의 숨결: 바닥 한 칸이 용암으로');
        break;
      case 'objective':
        lines.push('목표 달성!');
        break;
      case 'bash':
        lines.push(e.index < 0 ? '방패로 칠 적이 옆에 없음' : `방패 강타: 적에게 피해 ${e.amount}${e.killed ? ' (처치)' : ''}`);
        break;
      case 'trade':
        lines.push(e.hp > 0 ? `골드 ${e.gold}G → HP +${e.hp}` : '바꿀 골드가 없거나 HP가 가득');
        break;
      case 'torch':
        lines.push('가시를 모두 끄고 5턴간 다음 카드 3장 미리보기');
        break;
      case 'steal':
        lines.push(`골드 ${e.amount}G 도둑맞음`);
        break;
      case 'corrode':
        lines.push('산성에 무기 내구도 -1 추가');
        break;
      case 'burn':
        lines.push('방어막이 불타 사라짐');
        break;
      case 'regen':
        lines.push(`재생 HP +${e.amount}`);
        break;
      default:
        break;
    }
  }

  if (r.outcome === 'DEAD') {
    if (h1.hp > 0) {
      lines.push(r.state.failReason === 'turns' ? '제한 턴이 끝나 실패합니다' : '목표를 더 이상 이룰 수 없게 됩니다');
      return { label: r.state.failReason === 'turns' ? '턴 초과!' : '목표 불가!', tone: 'deadly', lines };
    }
    lines.push('이 수를 두면 쓰러집니다!');
    return { label: '사망!', tone: 'deadly', lines };
  }
  if (won) parts.push(s.objective.kind === 'clear_all' ? 'CLEAR!' : '목표 달성!');
  if (hp < 0) parts.push(`HP ${hp}`);
  else if (hp > 0) parts.push(`HP +${hp}`);
  if (shield > 0) parts.push(`방어 +${shield}`);
  else if (shield < 0 && hp === 0) parts.push(`방어 ${shield}`);
  if (r.events.some((e) => e.kind === 'equip')) parts.push(`ATK ${h1.weaponAtk}`);
  if (gold > 0) parts.push(`+${gold}G`);
  if (r.events.some((e) => e.kind === 'key')) parts.push('열쇠');
  if (r.events.some((e) => e.kind === 'locked')) parts.push('잠김');
  if (r.events.some((e) => e.kind === 'poisoned')) parts.push('중독');
  const bomb = r.events.find((e) => e.kind === 'bomb');
  if (bomb && bomb.kind === 'bomb' && bomb.cells.length) parts.push(`폭발 ${bomb.cells.length}`);
  const holy = r.events.find((e) => e.kind === 'holy');
  if (holy && holy.kind === 'holy' && holy.index >= 0) parts.push('정화');
  const merch = r.events.find((e) => e.kind === 'merchant');
  if (merch && merch.kind === 'merchant') parts.push(merch.ok ? '-30G' : '거래 불가');
  if (r.events.some((e) => e.kind === 'guard')) parts.push('가시 막음');
  const bash = r.events.find((e) => e.kind === 'bash');
  if (bash && bash.kind === 'bash' && bash.index >= 0) parts.push(`강타 ${bash.amount}`);
  if (r.events.some((e) => e.kind === 'torch')) parts.push('횃불');
  const steal = r.events.find((e) => e.kind === 'steal');
  if (steal && steal.kind === 'steal') parts.push(`-${steal.amount}G`);
  if (r.events.some((e) => e.kind === 'burn')) parts.push('방어막X');
  if (r.events.some((e) => e.kind === 'weaponBreak' || e.kind === 'smash') && !r.events.some((e) => e.kind === 'equip')) parts.push('무기X');
  if (!parts.length) parts.push(r.consumed.type === 'EMPTY' ? '이동' : '안전');

  let tone: PreviewTone = 'neutral';
  if (won) tone = 'win';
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
