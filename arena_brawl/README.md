# 성문 광장 난투 (Gate Plaza Brawl) — Godot 4.3+

전통 성문·광장 배경, 한 화면 직접조작 KO 아레나 난투. **1단계 [코어 프로토타입]** 구현본.
외부 에셋 없이 내장 메시 + 코드로 만든 도트 텍스처(`PixelTex.gd`)만 사용한다.
비주얼 방향: 작은 둥근 정육면체 머리·점 눈 얼굴·긴 통 몸통·네모 다리·둥근 주먹의 반짝이는 3.5등신 오리지널 플라스틱 피규어(머리 돌기·노란 피부·사다리꼴 몸통은 쓰지 않음), 대각선에서 플레이어를 따라가는 낮은 쿼터뷰 카메라, 높인 사각 돌 광장, 벽돌 성벽과 붉은 창살 문루, 목조 건물·가로등·허수아비,
밤에는 푸른 안개 + 등불 빛 웅덩이 + 반딧불.

## 실행
Godot 4.3 이상 → `Import` → 이 폴더의 `project.godot` → F5. (메인 씬: `scenes/Main.tscn`)

| 조작 | 키 |
|---|---|
| 이동 | WASD / 방향키 |
| 기본 공격 | J / 마우스 좌클릭 (짧은 전조 후 전방 부채꼴 판정, 근처 적 자동 조준) |
| 특수 스킬: 돌진 베기 | K / 마우스 우클릭 (직선 전조 → 돌진, 경로상 적 1회씩 타격) |
| 회피 대시 | Space / Shift (짧은 무적, 전조 취소 가능) |
| 재시작 | R |

입력 매핑은 `ArenaController._setup_input()`에서 코드로 등록한다(project.godot 수정 불필요).

## 구조
- `scripts/FighterData.gd` — Resource. 이름·무기·머리 장식·색상·스탯. `make_preset(kind, ...)`가 무기별 기본 스탯을 채운다.
  `model_scene`을 지정하면 임시 도형 대신 그 씬을 `Rig` 아래에 붙인다.
- `scripts/Brawler.gd` — CharacterBody3D. 플레이어 입력/AI, 전조(`TelegraphZone`) → `_perform_strike()`(거리 + 각도 판정) → `apply_hit()`(피해·넉백·피격 플래시) → KO → 2초 뒤 `respawn()`(1.6초 무적, 깜빡임).
  노드: `CollisionShape3D`, `Rig`(BodyMesh/HeadMesh/CrestMesh/WeaponNode/TelegraphZone), `AuraRing`, `HPBar`, `NameLabel`, `LeaderMarker`. 모두 `_build_visuals()`가 코드로 만들고, `apply_data()`로 다시 만들 수 있다.
- `scripts/PixelTex.gd` — 돌 타일·벽돌·나무·기와·흙·잔디·창살·오라 링 텍스처를 Image로 생성(nearest 필터, 월드 트라이플래너).
- `scripts/ArenaController.gd` — 맵(사각 광장 `ARENA_HALF`, 벽돌 성벽·여장, 성문 + 문루, 목조 건물, 가로등 10개·석등 4기·홍등 2개, 소품), 조명/카메라, 12인 스폰, 99초 타이머, 25초 이하 밤 전환 Tween(안개·반딧불 포함), 점수·왕관·HUD, 히트스톱(`Engine.time_scale`), 카메라 흔들림, 데미지 숫자.

## 규칙 (현재 수치)
- KO +100, 연속 처치 시 직전 연속 수 × 25 추가(2연속 125, 3연속 150 …), 1위(왕관) KO 시 +50.
- 처치하면 최대 체력 25% 회복 + 오라 펄스. 연속 처치 수만큼 오라가 커지고 밝아짐.
- 남은 시간 25초 → 하늘·태양 어두워지고 석등이 순서대로 점등, 오라·무기 발광 강화.
- 무기 프리셋: 대검(넓은 140° 부채꼴, 느림, 큰 넉백) / 창(사거리 3.3, 34° 직선) / 쌍검(짧고 빠름, 회피 쿨 0.7초) / 부채(170° 반원, 약하지만 크게 밀어냄).

## 다음 단계
2단계 무기별 고유 기본기·스킬 → 3단계 로비 UI(`FighterData` 편집 + `apply_data`) → 4단계 파티클·사운드·멀티플레이.
