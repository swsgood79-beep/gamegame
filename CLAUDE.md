# 9칸 던전 덱 퍼즐 (9-Grid Dungeon Solitaire)

전체 기획서: `SPEC.md` · 비주얼 레퍼런스: `docs/references/ref_board_3x3.jpg`, `docs/references/ref_daily_ui.jpg`

## 명령어
- `npm run dev` — Vite 개발 서버
- `npm run build` — `tsc --noEmit` 타입 검사 + 프로덕션 빌드 (`dist/`)
- `npm test` — Vitest (규칙 엔진, 덱 생성, BFS 솔버 검증)
- 디버그 URL: `?daily=today`, `?daily=20261129`, `?stage=5` 로 바로 진입. `window.gridApp` 로 앱 핸들 접근.

## 구조
- `src/engine/Rules.ts` — **순수** 턴 정산 함수 `applyMove()`. GameEngine과 Solver가 공유하므로 규칙 변경은 여기서만.
- `src/engine/GameEngine.ts` — 상태 머신(PLAYER_TURN/ANIMATING/GAME_OVER/VICTORY), Undo 스냅샷, 부활.
- `src/engine/DeckGenerator.ts` — 데일리/스테이지 레시피, Mulberry32 셔플, 보스는 마지막 3장, 정적 모디파이어 적용, 시드 검증 루프(최대 20회).
- `src/engine/Solver.ts` — 레벨 BFS + 상태 해시 중복 제거 + 프런티어 폭 제한. `canClear`(시드 검증), `findBestFirstMove`(HINT, MAX_NODES=5000, ~5-10ms).
- `src/render/PixelSprites.ts` — 문자 매트릭스 스프라이트. **OS 이모지 금지** — 새 아트는 여기 매트릭스로 추가.
- `src/render/BoardRenderer.ts` — 보드/트윈(이동 180ms, 팝인 140ms)/파티클/흔들림/플로팅 텍스트.
- `src/render/UIManager.ts` — 캔버스 즉시모드 UI(HUD, 콘솔, 메뉴, 데일리 캘린더, 스킨, 상점, Mock 광고/결제, 결과).
- `src/core/Monetization.ts` — `MonetizationBridge` 인터페이스 + 웹 Mock. 네이티브 빌드 시 같은 인터페이스로 교체.

## 규칙 메모
- 논리 해상도 540×960 고정, 내부 해상도는 정수배, `imageSmoothingEnabled = false`.
- 가시 토글은 방금 보충된 카드에는 적용하지 않음(드로우 상태 유지).
- 정적 모디파이어(덱 생성 시 수치에 반영): BOSS_RUSH, DOUBLE_DAMAGE, FRAGILE_BLADE, NO_HEALING, GREED_CURSE(보물 2배), SPIKE_MAZE(가시 2배).
  런타임 모디파이어(Rules에서 처리): POISON_FLOOR, SPIKE_MAZE(+15G), GREED_CURSE(누적 공격력), NO_HEALING(방어막).
- 덱 밸런스를 바꾸면 `npm test`로 주간 데일리/스테이지 1~10이 모두 검증 통과하는지 확인.

## 모바일 패키징 (Capacitor)
```
npm run build
npx cap add android   # 또는 ios (Android SDK / Xcode 필요)
npx cap sync
```
