import { CARD_DEFS } from '../data/cards';
import type { BoardSnapshot, Objective, TerrainType } from '../data/types';

/** 승리 목표 한 줄 설명 */
export function objectiveText(o: Objective): string {
  switch (o.kind) {
    case 'clear_all':
      return '전멸전: 덱을 비우고 적을 모두 처치';
    case 'loot_chests':
      return `보물 약탈: ${CARD_DEFS[o.chestId].name} ${o.target}개 열기`;
    case 'survive_turns':
      return `생존전: ${o.targetTurns}턴 버티기`;
    case 'hunt_elite':
      return `현상금 사냥: 정예 ${o.target}마리 처치 (${o.maxTurns}턴 이내)`;
    case 'defeat_boss':
      return `보스 격파: ${CARD_DEFS[o.bossId]?.name ?? '보스'} 처치`;
  }
}

/** 게임 중 배너용 짧은 진행 상황 */
export function objectiveProgress(s: BoardSnapshot): string {
  const o = s.objective;
  switch (o.kind) {
    case 'clear_all':
      return '';
    case 'loot_chests':
      return `상자 ${s.progress.chests}/${o.target}`;
    case 'survive_turns':
      return `생존 ${s.turn}/${o.targetTurns}턴`;
    case 'hunt_elite':
      return `정예 ${s.progress.elites}/${o.target} · ${Math.max(0, o.maxTurns - s.turn)}턴 남음`;
    case 'defeat_boss':
      return s.progress.boss ? '보스 처치!' : `${CARD_DEFS[o.bossId]?.name ?? '보스'} 처치`;
  }
}

export function objectiveIcon(o: Objective): string {
  switch (o.kind) {
    case 'clear_all':
      return 'crossed';
    case 'loot_chests':
      return o.chestId === 'locked_chest' ? 'locked_chest' : 'gold_chest';
    case 'survive_turns':
      return 'shield';
    case 'hunt_elite':
      return 'elite_star';
    case 'defeat_boss':
      return o.bossId === 'orc_boss' ? 'orc' : o.bossId;
  }
}

export const TERRAIN_NAME: Record<TerrainType, string> = {
  normal: '바닥',
  pillar: '돌기둥 (이동 불가)',
  pit: '구덩이 (이동 불가)',
  fixed_spike: '고정 가시 (매 턴 ON/OFF, 피해 2)',
  tombstone: '저주받은 묘비 (3턴마다 해골 소환)',
  crumble: '붕괴 바닥 (떠난 칸 1턴 봉쇄)',
  lava: '용암 (HP -1, 그 전투 무기 ATK +2)',
};

export const TERRAIN_COLOR: Record<TerrainType, string> = {
  normal: '#8b5a2b',
  pillar: '#57534e',
  pit: '#0c0a09',
  fixed_spike: '#b91c1c',
  tombstone: '#6b21a8',
  crumble: '#78716c',
  lava: '#ea580c',
};

/**
 * 보스까지 남은 턴. 덱 순서가 결정적이라 정확히 계산된다.
 * 한 번 이동할 때마다 덱에서 1장이 보충되므로, 덱 위치 i의 카드는 (i - deckPos + 1)턴 뒤에 나온다.
 * 덱에 보스가 더 없으면 null.
 */
export function turnsUntilBoss(s: BoardSnapshot): { turns: number; bossId: string } | null {
  for (let i = s.deckPos; i < s.deck.length; i++) {
    if (s.deck[i].type === 'BOSS') return { turns: i - s.deckPos + 1, bossId: s.deck[i].id };
  }
  return null;
}
