import type { SaveManager } from './SaveManager';

export type IAAPlacement = 'undo_last_move' | 'hint_best_step' | 'revive_once';
export type IAPProduct = 'grid_noads_unlimited_undo' | 'grid_retro_skin_bundle' | 'grid_archive_pass';

export interface MonetizationBridge {
  showRewardedAd(placement: IAAPlacement, onReward: () => void): Promise<boolean>;
  purchaseIAP(sku: IAPProduct): Promise<boolean>;
}

export const IAA_INFO: Record<IAAPlacement, { title: string; reward: string }> = {
  undo_last_move: { title: 'UNDO', reward: '직전 턴 완벽 복원' },
  hint_best_step: { title: 'HINT', reward: '최적의 다음 수 3초 표시' },
  revive_once: { title: 'REVIVE', reward: 'HP 5로 부활 + 직전 턴 복귀' },
};

export const IAP_INFO: Record<IAPProduct, { title: string; price: string; desc: string }> = {
  grid_noads_unlimited_undo: { title: '광고 제거 + 무제한 UNDO', price: '$3.99', desc: '모든 광고 제거, UNDO 무료 무제한' },
  grid_retro_skin_bundle: { title: '레트로 스킨 번들', price: '$1.99', desc: '카드 뒷면 & 테이블 스킨 4종 즉시 해금' },
  grid_archive_pass: { title: '아카이브 패스', price: '$2.99', desc: '지난 날짜 데일리 퍼즐 무제한 플레이' },
};

/** 웹 Mock 화면 표시 담당 (UIManager가 구현) */
export interface MonetizationPresenter {
  presentAd(placement: IAAPlacement, durationMs: number): Promise<boolean>;
  presentPurchase(sku: IAPProduct): Promise<boolean>;
}

/**
 * 웹 테스트용 Mock 브릿지.
 * Capacitor 네이티브 빌드에서는 같은 인터페이스로 AdMob / StoreKit / Play Billing 플러그인을 감싸 교체한다.
 */
export class MockMonetization implements MonetizationBridge {
  constructor(private presenter: MonetizationPresenter, private save: SaveManager) {}

  get adFree(): boolean {
    return this.save.data.perks.noAdsUnlimitedUndo;
  }

  async showRewardedAd(placement: IAAPlacement, onReward: () => void): Promise<boolean> {
    // 패스 보유 시 광고 없이 즉시 보상
    if (this.adFree) {
      onReward();
      return true;
    }
    const ok = await this.presenter.presentAd(placement, 1500);
    if (ok) onReward();
    return ok;
  }

  async purchaseIAP(sku: IAPProduct): Promise<boolean> {
    if (this.owns(sku)) return true;
    const ok = await this.presenter.presentPurchase(sku);
    if (!ok) return false;
    const p = this.save.data.perks;
    if (sku === 'grid_noads_unlimited_undo') p.noAdsUnlimitedUndo = true;
    if (sku === 'grid_archive_pass') p.archivePass = true;
    if (sku === 'grid_retro_skin_bundle') this.save.unlockBundle();
    this.save.save();
    return true;
  }

  owns(sku: IAPProduct): boolean {
    const p = this.save.data.perks;
    if (sku === 'grid_noads_unlimited_undo') return p.noAdsUnlimitedUndo;
    if (sku === 'grid_retro_skin_bundle') return p.retroSkinBundle;
    return p.archivePass;
  }
}
