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
- `src/render/PixelSprites.ts` — 문자 매트릭스 스프라이트 + PNG 레이어. **OS 이모지 금지.** `src/assets/sprites/<스프라이트키>.png`가 있으면 PNG 일러스트 우선, 없으면 매트릭스로 대체. 새 PNG는 흰 배경 제거 → 여백 없이 크롭 → 긴 변 256px(비율 유지)로 넣고, `PixelSprites.ts`의 `WORLD` 표에 용사 키 1.0 기준 높이 비율을 추가한다(모든 카드가 같은 바닥선에 섬). 특수 키: `back_<스킨id>.png`(카드 뒷면, 304×364로 꽉 채움), `table.png`(배경, 비클래식 스킨은 색조만 입힘, 촛불 포함), `heart/coin/shield/drop.png`(HUD·배지 아이콘, 매트릭스 크기 상자에 맞춤), `mod_<룰>.png`(데일리 변형 룰 아이콘). 이미지 생성 프롬프트: Claude Docs 문서 "9칸 던전 — 제미나이 이미지 프롬프트"(1차), `docs/gemini_prompts_v2.pdf`(2차).
- `src/render/BoardRenderer.ts` — 보드/트윈(이동 180ms, 팝인 140ms)/파티클/흔들림/플로팅 텍스트.
- `src/render/UIManager.ts` — 캔버스 즉시모드 UI(HUD, 콘솔, 메뉴, 데일리 캘린더, 스킨, 상점, Mock 광고/결제, 결과).
- `src/core/Monetization.ts` — `MonetizationBridge` 인터페이스 + 웹 Mock. 네이티브 빌드 시 같은 인터페이스로 교체.

## 규칙 메모
- 논리 해상도 540×960 고정, 내부 해상도는 정수배, `imageSmoothingEnabled = false` (PNG 일러스트만 그릴 때 잠시 high-quality 스무딩).
- 가시 토글은 방금 보충된 카드에는 적용하지 않음(드로우 상태 유지).
- 정적 모디파이어(덱 생성 시 수치에 반영): BOSS_RUSH, DOUBLE_DAMAGE, FRAGILE_BLADE, NO_HEALING, GREED_CURSE(보물 2배), SPIKE_MAZE(가시 2배).
  런타임 모디파이어(Rules에서 처리): POISON_FLOOR, SPIKE_MAZE(+15G), GREED_CURSE(누적 공격력), NO_HEALING(방어막).
- 덱 밸런스를 바꾸면 `npm test`로 주간 데일리/스테이지 1~10이 모두 검증 통과하는지 확인.

## v1.1 추가 요소
- 카드: 독거미(중독, 포션으로 해독), 미믹(MIMIC, 처치 시 30G), 갑옷(ARMOR, 방어막), 열쇠(KEY) + 잠긴 상자, 보스 3종(오크 군주 / 리치=중독 / 골렘=무기 파괴).
- 연출: 몬스터 돌진 + 베기 이펙트 + 히트스톱, 보스 등장 컷인(입력 잠금), 카드 호버, 클리어 폭죽, 저체력 심장박동, 픽셀 디졸브 화면 전환.
- BGM: `AudioSynth.playMusic('menu' | 'dungeon' | 'boss')` 룩어헤드 시퀀서. 사운드 버튼은 전체 → 효과음만 → OFF 3단계.
- 메타(`src/data/meta.ts`, `MetaProgress`): 은행 골드(승리 전액/패배 절반), 대장간 4종, 직업 3종 — **스테이지 모드에만 적용**(데일리 공정성). 업적 12종, 카드 도감 22종.

## v1.2 직관성
- `src/engine/Preview.ts` `previewMove()` — applyMove를 그대로 돌려 "밟으면 결과"를 칩 라벨/톤/상세 줄로 요약. 렌더러가 인접 칸 위에 칩으로 표시(사망=빨강 점멸).
- 배지: 몬스터/가시 = 빨간 발톱(공격·피해), 무기 = 강철 발톱(ATK), 하트 = 용사 HP/회복.
- 카드 정보 팝업: 멀리 있는 카드 탭 · 길게 누르기 · 우클릭. HUD의 NEXT = 다음 보충 카드.

## v1.5 검토 반영 (제미나이 검토서 1차)
- 판당 무료 UNDO 1회(`GameEngine.freeUndos`, 버튼에 FREE 배지), 탐욕의 저주 누적 상한 +5(`GREED_CAP`).
- 회복 금지 날도 포션은 중독을 해독함(규칙은 원래 그랬고 설명 문구를 보강).
- 용사 카드의 장착 무기는 왼쪽 아래 띠에 표시(얼굴 가림 방지), 카드 이름 14px 굵게.
- 앱이 백그라운드로 가면 오디오 suspend, 복귀 시 resume + BGM 재개(`audio.setBackground`).
- 아주 작은 크기(16px)에서는 일러스트 대신 도트를 쓴다: `orc_px` 같은 `*_px` 키.

## v2.0 볼륨 확장 (기획서: 제미나이 v2.0 볼륨 확장 기획서)
- 데일리는 그대로(전 칸 normal 지형 + 전멸전). 스테이지 모드 = **캠페인 4챕터×5 = 20스테이지** (`src/data/campaign.ts`의 `STAGES`).
- `BoardSnapshot`에 `terrain`(9칸), `blocked`(붕괴로 막힌 칸), `fixedOn`, `objective`, `progress` 추가. 이동 가능 칸은 반드시 `legalMoves(s)` / `isLegalMove` 사용(ADJ 직접 사용 금지).
- 지형 6종: pillar·pit(이동 불가, 보충 없음), fixed_spike(매 턴 토글, 피해 2), tombstone(3턴마다 인접 칸에 해골), crumble(떠난 칸 1턴 봉쇄), lava(HP-1, 그 전투 무기 ATK+2).
- 목표 5종: clear_all · loot_chests · survive_turns · hunt_elite(턴 제한 초과 시 failReason 'turns') · defeat_boss. 목표 불가능해지면 failReason 'stuck'.
- 신규 카드: 타입 BOMB/HOLY/MERCHANT 추가, 무기 효과는 `hero.weaponId`로 판정(vamp_dagger 흡혈, silver_sword 언데드·미믹 +2, cursed_sword 턴마다 HP-1). 정예(`elite`), 언데드(`undead`) 플래그. 보스 dragon(3턴마다 무작위 칸 용암화).
- 가방 덱: 무기 5 / 회복·방어 5 / 도구 4, 같은 카드 3장까지, 프리셋 3개(`save.campaign.presets`). 도구 슬롯은 회복·방어 카드로도 채울 수 있음. 캠페인 덱 = `buildCampaignDeck(stage, preset)`(BFS 강제 검증 없음).
- 별: ★클리어 ★★HP5+ ★★★UNDO 0. 챕터 별 5/10/15 → 150/300/500G. 첫 클리어 해금: 1-5 폭탄·흡혈, 2-2 성수, 2-5 해독·은검, 3-2 철벽, 3-5 상인·저주검.
- 무한 심연: 4-5 클리어 후. 층마다 몬스터 +1, 3층마다 캠페인 지형 + 보스. 층 클리어 시 보상 3택(완전 회복/최대 HP+2/방어막+4), 체력·무기·열쇠 유지. 최고 기록은 `campaign.abyssBest`.
- 보스 등장: 보스는 덱 마지막 3장 안의 카드(캠페인 보스전 23~25턴째, 데일리 26~28턴째), 용사가 방금 떠난 칸에 나온다. 데일리 외 모드에서는 배너에 `turnsUntilBoss()`로 "보스까지 N턴" 표시, 3턴 이하면 붉게 점멸 + 경고음, 1턴 전 토스트.
- 목표 안내: 캠페인 시작 시 목표 카드 모달(`ui.openObjective`, 배너 탭으로 다시 열기), 대상 카드(정예·목표 상자·목표 보스)에 금색 '목표' 리본(`isTargetCard`), 현상금 사냥은 `objectiveUrgency`로 남은 턴 6 이하 주황·3 이하/도달 불가 빨강 점멸. 실패 칩은 '턴 초과!' / '목표 불가!'.
- 밸런스 테스트: `tests/campaign.test.ts`가 20스테이지 모두 기본 "균형형" 가방으로 솔버 클리어 가능한지 확인.
- 신규 그림 프롬프트: `docs/gemini_prompts_v4_expansion.pdf`. 정예는 전용 PNG가 없으면 기본 몬스터 일러스트로 대체(`PNG_FALLBACK`).

## v2.1 카드·몬스터 확장
- 신규 몬스터 6종(패턴): 도둑 고블린 STEAL(피해 시 골드 -10), 산성 젤리 CORRODE(무기 내구 -1 추가), 구울 POISON·언데드, 망령 PIERCE(무기 ATK 절반)·언데드, 가고일 ARMORED(무기 ATK -2), 불꽃 임프 BURN(방어막 소각). 챕터 1~4에 배치.
- 신규 가방 카드 4장: 재생의 물약(POTION, HP+1 후 3턴간 +1, `hero.regen`), 횃불(TOOL, 가시 전부 OFF + 5턴간 배너에 다음 3장, `hero.torch`), 방패 강타(TOOL, 방어막+2 후 인접 최강 적에 방어막만큼 피해), 상인 호출(TOOL, 10G당 HP+1 최대 5). 해금: 1-2 횃불, 1-3 재생, 2-1 강타, 3-1 상인 호출.
- 덱 장수: 3챕터 +4, 4챕터 +6장(보스 등장 턴도 그만큼 늦어짐). 3-4 제한 26턴, 4-1은 무기·포션 보급 추가.
- 신규 몬스터·카드 10종 전용 PNG 적용 완료(색 필터 대체는 PNG가 없을 때만). 몸통 사이로 흰 배경이 비치는 그림은 내부 흰 영역 제거, 횃불처럼 후광이 있는 그림은 후광 제거 후 넣는다. 그림 프롬프트: `docs/gemini_prompts_v5_cards.pdf`.
- 솔버 평가: 덱 소진 후 남은 몬스터 페널티 90(마지막 적을 피하지 않게). 도감은 20장씩 페이지.

## 앱 아이콘 · 스플래시 · 로고
- `src/assets/sprites/logo.png` 가 있으면 메뉴 타이틀을 로고 일러스트로 표시(없으면 글자 타이틀).
- `resources/icon.png`(1024), `resources/splash.png`(세로 원본), `resources/splash-square.png`(2732 정사각형, Capacitor assets용). 웹 파비콘·홈 화면 아이콘은 `public/`.
- 제미나이 이미지는 오른쪽 아래에 반짝이(✦) 워터마크가 들어 있다. 흰 배경 그림은 배경 제거 때 사라지지만, 배경째 쓰는 그림(테이블·카드 뒷면·아이콘·스플래시)은 지워서 넣을 것.

## 모바일 패키징 (Capacitor)
```
npm run build
npx cap add android   # 또는 ios (Android SDK / Xcode 필요)
npx @capacitor/assets generate --iconBackgroundColor '#2e1b0f' --splashBackgroundColor '#0e070f'   # resources/ 로 아이콘·스플래시 생성
npx cap sync
```

## v3.0 던전 원정 (로그라이크)
- 메뉴 첫 버튼. 데이터 `src/data/run.ts`(층 테마 4종·방 종류·유물 14종·이벤트 7종), 로직 `src/engine/Run.ts`(순수 함수, `RunState`는 JSON 저장 가능).
- 층마다 갈림길 지도 `generateFloor`: 6줄×2~3방 + 보스방. 줄별 방 종류 표(3번째 줄 보물, 마지막 줄 휴식 보장). 앞 2줄까지만 보이고 나머지는 안개. 지나간 줄로는 못 돌아감.
- 전투방(fight/elite/boss) = 3x3 고정 배치, `deck: []`, 목표 clear_all → 마지막 적을 잡으면 applyMove가 VICTORY. App은 RUN 모드에서 VICTORY를 받으면 `PLAYER_TURN`으로 되돌려 계속 걷게 하고, 아래 문(콘솔 '다음 방', 배너 탭, 아랫줄에서 아래 스와이프)으로 나간다.
- `buildRoom`: 지금 용사 상태로 솔버 검증(클리어 + HP 유지), 실패하면 무기·포션 추가 → 그래도 안 되면 몬스터 약화. 같은 시드·같은 상태면 같은 방(이어하기 시 재현).
- 상태 이어짐: HP·최대 HP·무기·방어막·열쇠·골드·유물. 중독 등 턴 효과는 방을 나가면 해제. 유물 효과는 `roomHero`(입장 시)·`runBonus`·`finishRoom`(정리 시)·`addRelic`(즉시)에서만 처리(Rules 변경 없음).
- 보상: 전투 3택(클로버 4택), 정예·보스 유물 3택. 보스 후 다음 층(HP 절반 회복), 4층 보스(화염룡) = 완주. 사망 → 원정 종료(부활/UNDO 광고는 방 단위).
- 렌더: `setCardStyle('room')` → 카드 프레임 없이 돌바닥 위 일러스트 + 배지, `renderer.room`이 돌벽·횃불·위/아래 문을 그린다. 지도 화면은 `scene 'MAP'`(`UIManager.drawRunMap`).
- 저장: 방과 방 사이 `localStorage grid9_dungeon_run_v1`(`saveRun/loadRun`), 기록 `save.runBest`. 직업·대장간은 원정에도 적용.
- 디버그: `?run=1` 바로 원정 시작. 테스트 `tests/run.test.ts`(지도 연결성, 솔버 자동 플레이 5시드 완주).

## 별도 프로젝트: 성문 광장 난투 (`arena_brawl/`, Godot 4.3+)
- 웹 게임과 무관한 Godot 프로젝트. 설명은 `arena_brawl/README.md`. 노드는 전부 코드로 생성.
- 흐름: `Menu.tscn`(MenuController: 제목·경기 준비·꾸미기) → `Main.tscn`(ArenaController: 맵·조명·매치·HUD·일시정지·결과) → 메뉴.
- 6 대 6 팀전: 양 끝 진형 → 항공 연출(`_intro_cut`: 청팀 훑기 → 전체 무빙샷 → 홍팀 훑기) → 5초 카운트다운 → "돌격!". `Brawler.team`(0 청팀=플레이어, 1 홍팀)으로 아군 판정 제외, 팀 점수 합으로 승패.
- 직업 4종(장군·창술사·자객·도사 = 무기) 선택 화면, 3단 콤보(경직·띄우기), 무기별 특수기 L/E(`Brawler.SPECIALS`, 부채 회오리는 `Tornado.gd`), 베기 궤적·충격파·히트스톱.
- 공방 상성: 막기(Q/Shift, 누른 순간 0.18초 = 간파 → 반격) · 잡기(F, 막는 적 가드 브레이크) · 공격. Brawler `clash` 시그널로 연출. 120초 점령전(깃발 가·나·다, `team_bonus`, 밤 2배) + 경기 중 레벨 1~5와 강화 3택(`Brawler.UPGRADES`, 1/2/3 키).
- `FighterData.gd`(Resource, `look` = 외형) · `Brawler.gd`(CharacterBody3D, 스킨 아틀라스 상자 몸) · `Appearance.gd`(꾸미기 목록) · `GameState.gd`(정적 상태 + `user://profile.cfg`) · `Sfx.gd`(코드 합성 소리) · `PixelTex.gd`(도트 텍스처, `skin(look)` 128px 아틀라스).
