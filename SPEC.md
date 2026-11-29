# 《9칸 던전 덱 퍼즐 (9-Grid Dungeon Solitaire)》
## Claude Code 전용 상세 개발 기획서 (Technical GDD & Implementation Spec)

> **문서 목적:** 본 기획서는 Claude Code가 별도의 추측 없이 **즉시 컴파일·실행 가능한 고품질 16비트 픽셀 아트 모바일 퍼즐 게임**을 구현하도록 설계된 기술 명세서입니다. 프로젝트 루트에 `SPEC.md` 또는 `CLAUDE.md`로 배치한 뒤 하단의 단계별 프롬프트를 순차 실행하세요.

---

## 1. 프로젝트 개요 및 절대 개발 원칙 (Core Directives)

* **타이틀:** 9칸 던전 덱 퍼즐 (`9-Grid Dungeon Solitaire`)
* **장르:** 데일리 룰 변형 턴제 카드 전략 퍼즐 (무서버 싱글 플레이 + 시드 기반 데일리 챌린지)
* **수익 모델:** 보상형 광고(IAA 60%: `UNDO`, `HINT`, `REVIVE`) + 인앱결제(IAP 40%: 광고 제거·무제한 Undo, 카드 스킨, 지난 날짜 아카이브)
* **기술 스택:**
  * **Core:** Vite + TypeScript (Strict Mode) + HTML5 Canvas 2D
  * **Packaging:** `@capacitor/core` + `@capacitor/android` / `@capacitor/ios` (추후 모바일 스토어 배포 대비)
  * **Audio:** WebAudio API 기반 8비트 절차적 사운드 합성기 (`AudioSynth.ts`, 외부 mp3/wav 파일 의존성 제로)

### Claude Code 필수 준수 규칙 (Anti-Slop Guidelines)
1. **OS 기본 이모지 사용 절대 금지:** 게임 보드, 카드 일러스트, 버튼 아이콘에 OS 이모지(검, 물약 등)를 사용하지 않습니다. 모든 카드 아트워크(용사, 고블린, 슬라임, 가시 함정, 포션, 보물상자, 검, 보스)와 HUD 아이콘은 **자체 16×16 / 12×12 도트 매트릭스 렌더러(`PixelSprites.ts`)**로 선명하게 그립니다.
2. **픽셀 퍼펙트 렌더링:** 논리 해상도는 `540 × 960` (9:16 세로 고정)으로 설정하고, `ctx.imageSmoothingEnabled = false` 및 CSS `image-rendering: pixelated`를 강제합니다.
3. **고정 60fps 트윈 애니메이션:** 카드 이동이 순간이동처럼 끊기면 안 됩니다. 모든 이동·드로우·공격·피격은 `160ms ~ 220ms` 길이의 Ease-Out 큐빅 트윈과 화면 흔들림(Screen Shake), 데미지 플로팅 텍스트로 손맛(Juice)을 구현합니다.
4. **억지 패배 방지(Solvability):** 데일리 퍼즐과 스테이지 덱은 반드시 **BFS 클리어 검증 솔버**를 통과한 시드만 출제합니다.

---

## 2. 디렉터리 구조 및 모듈 계약

```text
9grid-dungeon-solitaire/
├── index.html                    # 9:16 세로 모바일 셸, Galmuri11 / Press Start 2P 픽셀 폰트
├── package.json                  # vite, typescript
├── CLAUDE.md                     # 본 기획서 요약 및 빌드/테스트 명령어
├── docs/
│   └── references/               # 아래 5.1절 레퍼런스 목업 이미지 저장 폴더
│       ├── ref_board_3x3.jpg     # 메인 3x3 보드 플레이 화면 레퍼런스
│       └── ref_daily_ui.jpg      # 데일리 캘린더 & 스킨 갤러리 레퍼런스
└── src/
    ├── main.ts                   # 60fps 루프, 터치/스와이프/키보드(WASD/방향키) 입력 라우터
    ├── core/
    │   ├── PRNG.ts               # 날짜 문자열(YYYYMMDD) -> Mulberry32 결정론적 난수 생성기
    │   ├── SaveManager.ts        # localStorage 저장 (연속 출석, 해금 스킨, 아카이브, 최고 점수)
    │   ├── Monetization.ts       # IAA(보상형 광고) / IAP(인앱결제) 추상화 및 웹 Mock 모달
    │   └── AudioSynth.ts         # 카드 슬라이드, 피격, 포션 회복, 함정, 클리어 8비트 효과음
    ├── data/
    │   ├── cards.ts              # 카드 마스터 테이블 (몬스터, 무기, 포션, 함정, 보물, 보스)
    │   ├── modifiers.ts          # 요일별 7종 데일리 변형 룰 정의
    │   └── skins.ts              # 카드 뒷면 및 테이블 테마 스킨 데이터
    ├── engine/
    │   ├── GameEngine.ts         # 3x3 보드 상태 머신, 턴 정산, 스냅샷 히스토리(Undo)
    │   ├── DeckGenerator.ts      # 스테이지/데일리 덱 구성 및 시드 셔플
    │   └── Solver.ts             # 경량 BFS 솔버 (초기 시드 검증 + HINT 최적 수 계산)
    └── render/
        ├── PixelSprites.ts       # 16비트 도트 팔레트 및 스프라이트 매트릭스 렌더러
        ├── BoardRenderer.ts      # 3x3 카드 보드, 트윈 애니메이션, 파티클, 데미지 텍스트 렌더링
        └── UIManager.ts          # HUD, 데일리 캘린더 모달, 스킨 갤러리, 결과 공유 모달
```

---

## 3. 핵심 게임 메커니즘 및 상태 머신

### 3.1 3×3 보드 불변식 (Board Invariants)
* 보드는 인덱스 `0`부터 `8`까지의 1차원 배열(`3 × 3` 격자)로 표현됩니다.
  * 좌표 변환: $r = \lfloor i / 3 \rfloor$, $c = i \bmod 3$
* 보드 위에는 항상 **정확히 1장의 용사(`HERO`) 카드**가 존재합니다. 시작 시 용사는 정중앙(인덱스 `4`)에 배치됩니다.
* 플레이어는 용사와 **상하좌우 맨해튼 거리 $1$**인 인접 카드($|r_1 - r_2| + |c_1 - c_2| = 1$)로만 이동할 수 있습니다. (대각선 이동 불가)
* 용사가 인접 카드 위치로 이동하면:
  1. 목표 카드의 효과를 정산합니다.
  2. 용사가 목표 칸으로 이동합니다.
  3. 용사가 방금 떠난 직전 칸에는 **남은 덱(`deck`)에서 최상단 카드 1장이 즉시 보충(Draw)**됩니다.
  4. 덱이 비어있으면 빈 칸(`EMPTY`)으로 남으며, 보드 위 모든 몬스터와 보스가 제거되고 덱이 소진되면 **스테이지 클리어(VICTORY)** 판정됩니다.

### 3.2 카드 6종 상세 규칙 및 정산 수식
용사의 기본 최대 체력은 $HP_{\max} = 10$, 시작 체력은 $HP = 10$, 무기 슬롯은 1개(공격력 $W_{\text{atk}}$, 내구도 $W_{\text{dur}}$)입니다.

| 카드 타입 | 역할 및 상호작용 규칙 | 정산 수식 |
| :--- | :--- | :--- |
| **`MONSTER`** | 전투 후 제거. 무기가 있으면 무기 공격력만큼 피해를 상쇄하고 무기 내구도 $1$ 감소. | $\text{Dmg} = \max(0, M_{\text{atk}} - W_{\text{atk}})$<br>$HP' = HP - \text{Dmg}$ |
| **`BOSS`** | 덱의 마지막 3장 내에 등장하는 대형 몬스터. 처치 시 보너스 골드 및 스테이지 클리어 트리거. | 일반 몬스터와 동일 (특수 패턴: 독/반격 등 모디파이어 연동) |
| **`WEAPON`** | 용사가 장착. 기존 무기가 있으면 즉시 교체(더 높은 공격력이 아니더라도 교체되므로 전략적 판단 필요). | $W_{\text{atk}} \leftarrow C_{\text{val}},\quad W_{\text{dur}} \leftarrow C_{\text{dur}}$ |
| **`POTION`** | 용사의 체력을 회복. 최대 체력을 초과할 수 없음. | $HP' = \min(HP_{\max}, HP + C_{\text{val}})$ |
| **`SPIKES`** | **매 턴마다 활성(`ON`) $\leftrightarrow$ 비활성(`OFF`)이 토글되는 가시 함정.** 비활성 시 피해 $0$으로 안전하게 통과 가능. | 활성 시: $HP' = HP - C_{\text{val}}$<br>비활성 시: 피해 $0$ |
| **`TREASURE`** | 골드 및 점수 획득. 일부 스테이지에서는 열쇠/보너스 버프 제공. | $\text{Gold}' = \text{Gold} + C_{\text{val}}$ |

### 3.3 턴 실행 파이프라인 (Turn Pipeline)
1. **입력 수신:** 인접 카드 탭(클릭), 보드 위 4방향 스와이프, 또는 키보드 방향키/WASD.
2. **상태 잠금:** `state.phase = 'ANIMATING'` (트윈 종료 전 중복 입력 차단).
3. **Undo 스냅샷 저장:** 이동 전 보드, 덱, 용사 HP/무기, 골드, 턴 수를 깊은 복사하여 `historyStack.push(snapshot)`에 기록.
4. **이동 & 효과 정산:**
   * 카드 슬라이드 트윈(`180ms`) 실행.
   * 목표 카드 효과 적용 및 사운드/파티클 재생.
   * **데일리 모디파이어 적용** (예: `POISON_FLOOR`일 경우 이동마다 추가 피해 $1$).
5. **보충 & 환경 갱신:**
   * 용사가 떠난 칸에 `deck.shift()`로 새 카드 스폰(팝인 트윈 `140ms`).
   * 보드 위의 모든 `SPIKES` 카드의 `active` 상태를 반전(`!active`).
6. **승패 판정:**
   * $HP \le 0$ 이면 `state.phase = 'GAME_OVER'` (1회 부활 광고 또는 Undo 제안 모달 표시).
   * 남은 덱이 $0$장이고 보드에 남은 `MONSTER` / `BOSS`가 $0$장이면 `state.phase = 'VICTORY'`.
   * 그 외에는 `state.phase = 'PLAYER_TURN'` 복귀.

### 3.4 점수 계산 공식
$$\text{FinalScore} = (HP_{\text{rem}} \times 100) + (\text{Gold} \times 10) + (\text{MonstersSlain} \times 50) - (\text{UndoCount} \times 50)$$

---

## 4. 시드 기반 데일리 챌린지 & BFS 클리어 보장 솔버

### 4.1 결정론적 PRNG (`Mulberry32`)
* 데일리 모드 진입 시 오늘 날짜(`YYYYMMDD`, 예: `20261129`)를 정수로 변환해 시드로 사용합니다.
* 전 세계 모든 플레이어가 **같은 날짜에 동일한 36장 덱 순서와 동일한 변형 룰**을 플레이합니다.

### 4.2 요일별 데일리 룰 모디파이어 (7종)
| 요일 | ID | 표시명 | 룰 변형 효과 |
| :--- | :--- | :--- | :--- |
| 일(0) | `BOSS_RUSH` | 보스 러시 | 보스 카드 2장 등장, 모든 무기 내구도 $+1$ |
| 월(1) | `POISON_FLOOR` | 독 장판 | 매 3턴마다 용사에게 독 피해 $1$ 적용 |
| 화(2) | `DOUBLE_DAMAGE` | 치명적 던전 | 모든 몬스터 공격력 $+2$, 포션 회복량 $+2$ |
| 수(3) | `FRAGILE_BLADE` | 유리 검 | 모든 무기 공격력 $+2$, 대신 내구도 $1$ 고정 |
| 목(4) | `SPIKE_MAZE` | 가시 미로 | 가시 함정 카드 수량 $2$배, 비활성 함정 통과 시 골드 $+15$ |
| 금(5) | `NO_HEALING` | 회복 금지 | 포션이 체력 회복 대신 임시 방어막($+2$)으로 변환 |
| 토(6) | `GREED_CURSE` | 탐욕의 저주 | 보물상자 골드 $2$배, 골드 획득 시 몬스터 공격력 $+1$ 누적 |

### 4.3 경량 BFS 클리어 보장 솔버 (`src/engine/Solver.ts`)
덱이 무작위로 섞였을 때 초반에 고공격력 몬스터만 몰려 절대 클리어할 수 없는 시드를 방지하고, `HINT` 광고 보상에 최적 수를 제공하기 위해 BFS 탐색기를 구현합니다.

* **탐색 상태 해시(State Key):** `(heroIdx, hp, weaponAtk, weaponDur, deckCursor, boardSignature)`
* **탐색 제한:** `MAX_NODES = 5000`, `MAX_DEPTH = 14` (초기 시드 검증 및 실시간 힌트 계산이 모바일 브라우저에서 `15ms` 이내로 완료되도록 제한).
* **시드 검증 루프:**
  1. `seed`로 덱 생성.
  2. `Solver.canSurvive(initialState, depth = 12)` 실행.
  3. 생존 경로가 없으면 `seed += 1` 후 재셔플(최대 20회 시도).
* **힌트(`HINT`) 동작:** 현재 상태에서 `Solver.findBestFirstMove(currentState)`를 호출하여, 향후 10턴 내 생존 확률과 잔여 체력이 가장 높은 첫 번째 인접 칸 인덱스(`0~8`)를 반환하고, 해당 카드 위에 반짝이는 황금색 화살표 프레임을 렌더링합니다.

---

## 5. 실제 구현 레퍼런스 이미지 및 UI/UX 연출 명세

> **이미지 배치 방법:** 채팅 상단에서 생성한 《9칸 던전 덱 퍼즐》 목업 이미지 2장을 각각 아래 경로에 저장하면 로컬 마크다운 미리보기와 Claude Code(`@docs/references/...`)에서 즉시 표시·참조됩니다.

### 5.1 레퍼런스 목업 이미지 (Claude Code 비주얼 기준)

#### 화면 A. 메인 3×3 던전 카드 보드 (`./docs/references/ref_board_3x3.jpg`)
![9칸 던전 덱 퍼즐 3x3 보드 플레이 화면 레퍼런스](./docs/references/ref_board_3x3.jpg)

* **비주얼 핵심 포인트:**
  * **배경 테이블:** 따뜻한 다크 우드 판자 질감(`#5c381f` / `#472a15`) 위에 촛불, 주사위, 흩어진 금화 도트 소품 배치.
  * **카드 디자인:** 두꺼운 검은색 픽셀 외곽선(`#140d09`), 카드 타입별 선명한 테두리 컬러(용사 `#facc15`, 몬스터 `#22c55e`, 가시 함정 `#ef4444`, 미믹/트랩 `#a855f7`, 포션 `#38bdf8`, 보물상자 `#f59e0b`), 상단 영문/한글 타이틀, 중앙 1등신 픽셀 스프라이트, 우하단 빨간 하트 수치 배지.
  * **하단 콘솔:** 나무 프레임 내부에 `UNDO`, `HINT`, `INVENTORY`, `RETRY / PLAY` 16비트 픽셀 버튼 배치.

#### 화면 B. 일일 도전 캘린더 · 변형 룰 · 카드 스킨 갤러리 (`./docs/references/ref_daily_ui.jpg`)
![9칸 던전 덱 퍼즐 일일 도전 캘린더 및 스킨 갤러리 레퍼런스](./docs/references/ref_daily_ui.jpg)

* **비주얼 핵심 포인트:**
  * **프레임 테마:** 크림색 양피지 배경(`#f5ebd6`)에 리벳이 박힌 석재 외곽선과 좌우 횃불이 장식된 `DAILY CHALLENGE` 헤더, 우상단 연속 출석 트로피(`7 DAY STREAK!`).
  * **던전 캘린더:** 7열(SUN~SAT) 격자 달력. 클리어한 날짜는 초록 체크 타일, 오늘 날짜는 빛나는 보라/청록 테두리, 주말은 보스 챌린지 아이콘 표시.
  * **오늘의 룰 모디파이어:** 중앙에 강조 확대된 오늘의 룰 카드(예: `Poison Floor`)와 주변 모디파이어 도감 타일.
  * **카드 뒷면 스킨 갤러리:** 하단 가로 슬롯에 해골·별·왕관 등 카드 뒷면 스킨과 `EQUIPPED` / 자물쇠 아이콘, `PREVIOUS / NEXT` 버튼 배치.

### 5.2 9:16 세로 화면 레이아웃 좌표 (`540 × 960`) 및 컬러 팔레트

| 영역 | Y 좌표 범위 | 기준 컬러 (Hex) | 구성 요소 |
| :--- | :--- | :--- | :--- |
| **상단 HUD** | `0 ~ 125` | `#2e1b0f` / `#facc15` | 좌측 `STAGE / DAILY`, 중앙 골드 카운터, 우측 `SCORE` 및 캘린더 진입 버튼 |
| **모디파이어 배너** | `125 ~ 165` | `#3b2214` / `#fde047` | 데일리 변형 룰 배지 또는 장착 무기 스탯(`강철 검 ATK 4 · 내구 2`) |
| **중앙 3×3 보드** | `175 ~ 775` | `#5c381f` / `#140d09` | 카드 크기 `152 × 182px`, 간격 `12px`, 인접 이동 가능 카드 황금 펄스 테두리 |
| **하단 액션 콘솔** | `785 ~ 960` | `#4a2c18` / `#22c55e` | `[UNDO]`, `[HINT]`, `[SKINS]`, `[RETRY / DAILY]` 16비트 픽셀 버튼 |

### 5.3 바이럴 결과 공유 기능 (Wordle 스타일 텍스트 복사)
클리어 또는 게임 오버 모달에 **[결과 공유]** 버튼을 배치하여 클립보드에 아래 형식의 텍스트를 복사합니다.

```text
[9-Grid Dungeon] 2026-11-29 (독 장판)
CLEAR! HP 7/10 | SCORE 1,850 | 7일 연속
🟥🟦🟨
🟩👑🟩
🟨🟦🟥
```

---

## 6. 데이터 스키마 (TypeScript Interfaces)

```typescript
// src/data/types.ts
export type CardType = 'HERO' | 'MONSTER' | 'BOSS' | 'WEAPON' | 'POTION' | 'SPIKES' | 'TREASURE' | 'EMPTY';

export interface Card {
  uid: string;
  type: CardType;
  id: string;           // e.g., 'goblin', 'red_potion', 'iron_sword'
  name: string;         // 표시명
  value: number;        // 공격력, 회복량, 피해량 또는 골드
  durability?: number;  // WEAPON 전용 내구도
  active?: boolean;     // SPIKES 전용 (true = 가시 돌출)
  spriteKey: string;    // PixelSprites.ts 키
}

export interface HeroStats {
  hp: number;
  maxHp: number;
  weaponAtk: number;
  weaponDur: number;
  weaponName: string;
  shield: number;
}

export interface BoardSnapshot {
  board: Card[];        // length 9
  deck: Card[];
  heroIndex: number;
  hero: HeroStats;
  gold: number;
  turn: number;
  monstersSlain: number;
}

export interface SaveData {
  bestScore: number;
  highestStage: number;
  totalGold: number;
  dailyStreak: number;
  completedDates: string[];     // ['20261128', '20261129']
  equippedSkin: string;         // 'classic_wood' | 'skull_crypt' | 'royal_gold'
  unlockedSkins: string[];
  perks: {
    noAdsUnlimitedUndo: boolean;
    retroSkinBundle: boolean;
    archivePass: boolean;
  };
}
```

---

## 7. 수익화 아키텍처 (`MonetizationBridge`)

```typescript
// src/core/Monetization.ts
export type IAAPlacement = 'undo_last_move' | 'hint_best_step' | 'revive_once';
export type IAPProduct = 'grid_noads_unlimited_undo' | 'grid_retro_skin_bundle' | 'grid_archive_pass';

export interface MonetizationBridge {
  showRewardedAd(placement: IAAPlacement, onReward: () => void): Promise<boolean>;
  purchaseIAP(sku: IAPProduct): Promise<boolean>;
}
```

| 구분 | ID | 가격 / 조건 | 보상 및 게임 내 연동 로직 |
| :--- | :--- | :--- | :--- |
| **IAA** | `undo_last_move` | 보상형 광고 (패스 보유 시 무료) | `historyStack.pop()`으로 직전 턴 완벽 복원 |
| **IAA** | `hint_best_step` | 보상형 광고 | `Solver.findBestFirstMove()` 결과 칸에 3초간 황금 화살표 표시 |
| **IAA** | `revive_once` | 보상형 광고 (판당 1회) | 게임 오버 시 $HP = \lceil HP_{\max} / 2 \rceil$로 부활 + 직전 턴 복귀 |
| **IAP** | `grid_noads_unlimited_undo` | `$3.99` | 전면/보상형 광고 제거 + `UNDO` 무제한 무료 |
| **IAP** | `grid_retro_skin_bundle` | `$1.99` | 카드 뒷면 & 테이블 스킨 4종 즉시 해금 |
| **IAP** | `grid_archive_pass` | `$2.99` | 데일리 캘린더의 지난 날짜 퍼즐 무제한 플레이 해금 |

---

## 8. Claude Code 단계별 실행 로드맵 & 복사용 프롬프트

> **이미지 참조 팁:** 위 5.1절의 레퍼런스 이미지 2장을 프로젝트의 `docs/references/ref_board_3x3.jpg`와 `docs/references/ref_daily_ui.jpg`로 저장해 두면, 아래 프롬프트의 `@docs/references/...` 경로를 통해 Claude Code가 실제 목업의 색감과 구도를 직접 보면서 코딩할 수 있습니다.

### Step 1. 프로젝트 스캐폴딩 & 16비트 픽셀 렌더러 구축
> "첨부한 `9grid_dungeon_gdd.md`와 `@docs/references/ref_board_3x3.jpg`를 참고해서 Vite + TypeScript 프로젝트를 초기화해줘. `540x960` 논리 해상도의 9:16 세로 모바일 캔버스 레이아웃을 만들고, OS 이모지를 절대 쓰지 않고 `src/render/PixelSprites.ts`에 용사, 고블린, 슬라임, 보스 오크, 가시 함정(활성/비활성), 빨간 포션, 파란 엘릭서, 검, 보물상자, 하트/코인 아이콘의 16비트 도트 매트릭스 스프라이트를 구현해. 레퍼런스 이미지처럼 촛불·주사위가 놓인 다크 우드 테이블 배경 위에 3×3 카드 보드가 선명하게 렌더링되는지 확인하자."

### Step 2. 3×3 코어 게임 엔진 & 트윈 애니메이션 구현
> "이제 `src/engine/GameEngine.ts`와 `src/render/BoardRenderer.ts`를 구현해줘. 용사가 상하좌우 인접 카드를 탭/스와이프/방향키로 선택하면 180ms Ease-Out 트윈으로 이동하고, 몬스터 전투(무기 공격력 상쇄 및 내구도 차감), 포션 회복, 가시 함정 매 턴 토글, 보물상자 골드 획득, 떠난 빈칸에 덱에서 새 카드가 팝인되는 전체 턴 파이프라인을 완성해. 타격 시 화면 흔들림, 히트 플래시, 데미지 플로팅 텍스트, 그리고 `AudioSynth.ts`의 8비트 효과음도 연결해."

### Step 3. Mulberry32 데일리 시드 & BFS 클리어 보장 솔버
> "`src/core/PRNG.ts`에 Mulberry32 난수 생성기를 작성하고, `src/engine/DeckGenerator.ts`에서 날짜(`YYYYMMDD`) 시드로 36장 덱을 생성하도록 해줘. `src/engine/Solver.ts`에 `MAX_NODES = 5000` 제한의 경량 BFS 솔버를 구현해서, 초기 덱이 클리어 가능한지 검증하고 실패 시 시드를 증가시켜 재셔플하게 만들어. 또한 현재 보드 상태에서 최적의 다음 이동 칸을 반환하는 `findBestFirstMove()` 함수를 작성해."

### Step 4. Undo 스냅샷, Hint 가이드 & 수익화 브릿지 연동
> "`GameEngine`의 `historyStack` 스냅샷을 하단 `UNDO` 버튼과 연결하고, `HINT` 버튼 클릭 시 `Solver.findBestFirstMove()`가 찾은 카드 위에 반짝이는 황금 화살표를 띄워줘. `src/core/Monetization.ts`에 웹 테스트용 1.5초 카운트다운 Mock 보상형 광고 모달과 Mock 인앱결제(`grid_noads_unlimited_undo`, `grid_retro_skin_bundle`, `grid_archive_pass`)를 구현해서 `UNDO`, `HINT`, 게임 오버 시 `REVIVE` 버튼과 연결해."

### Step 5. 데일리 캘린더, 7요일 변형 룰, 스킨 갤러리 & 결과 공유
> "`@docs/references/ref_daily_ui.jpg` 목업 구도를 그대로 반영해 `UIManager.ts`에 데일리 챌린지 캘린더(연속 출석 트로피, 요일별 7종 모디파이어 적용, 지난 날짜 아카이브)와 카드 뒷면 스킨 갤러리 모달을 구현해줘. 클리어/게임오버 시 이모지 격자 요약 텍스트를 클립보드에 복사하는 결과 공유 버튼도 추가하고, 마지막으로 `npm run build`를 실행해 TypeScript 타입 에러가 0건인지 검증해줘."