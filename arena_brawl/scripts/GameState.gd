class_name GameState
extends RefCounted
## 씬이 바뀌어도 남는 값(정적 변수): 플레이어 선택, 설정, 기록. user://profile.cfg 에 저장한다.

const SAVE_PATH := "user://profile.cfg"
const WEAPONS := ["greatsword", "spear", "twin_blade", "fan"]
const WEAPON_NAMES := ["대검", "창", "쌍검", "부채"]
const WEAPON_DESC := [
	"넓게 베는 묵직한 한 방 · 체력 높음 · 느림",
	"멀리 찌르는 직선 공격 · 좁은 범위",
	"빠른 연타와 짧은 회피 쿨타임 · 체력 낮음",
	"거의 반원을 휩쓸며 멀리 밀쳐냄 · 피해 낮음",
]
const DIFFICULTY_NAMES := ["쉬움", "보통", "어려움"]
## 직업 = 무기 + 특수기 + 성격. WEAPONS 와 같은 순서.
const CLASS_NAMES := ["장군", "창술사", "자객", "도사"]
const CLASS_ROLES := ["돌격 · 버티기", "견제 · 긴 사거리", "기습 · 연타", "제압 · 밀쳐내기"]
const CLASS_DESC := [
	"대검을 든 장군. 맞아도 공격이 끊기지 않는다.\n특수기 [회전베기] 팽이처럼 돌며 주변을 세 번 베고 마지막에 날려 버린다.",
	"창을 쓰는 무관. 멀리서 찌르고 빠지기.\n특수기 [연환 찌르기] 다섯 번 연속 찌르고 마지막 일격으로 꿰뚫어 날린다.",
	"쌍검 자객. 빠르고 회피가 자주 돌아온다. 체력은 낮다.\n특수기 [칼바람 난무] 파고들어 주변을 여섯 번 난도질, 무적.",
	"부채 도사. 넓게 휩쓸어 밀쳐낸다.\n특수기 [회오리] 앞으로 나아가며 적을 빨아들이다 터뜨린다.",
]

static var player_name := "플레이어"
static var weapon := "greatsword"
static var look: Dictionary = {}
static var difficulty := 1
static var music_volume := 0.7
static var sfx_volume := 0.9
static var matches := 0
static var wins := 0
static var best_score := 0
static var _loaded := false


static func ensure_loaded() -> void:
	if _loaded:
		return
	_loaded = true
	look = Appearance.default_look()
	var cfg := ConfigFile.new()
	if cfg.load(SAVE_PATH) != OK:
		return
	player_name = str(cfg.get_value("player", "name", player_name)).substr(0, 12)
	var w := str(cfg.get_value("player", "weapon", weapon))
	if WEAPONS.has(w):
		weapon = w
	var saved: Variant = cfg.get_value("player", "look", {})
	if saved is Dictionary:
		look = Appearance.from_save(saved)
	difficulty = clampi(int(cfg.get_value("settings", "difficulty", difficulty)), 0, 2)
	music_volume = clampf(float(cfg.get_value("settings", "music", music_volume)), 0.0, 1.0)
	sfx_volume = clampf(float(cfg.get_value("settings", "sfx", sfx_volume)), 0.0, 1.0)
	matches = int(cfg.get_value("record", "matches", 0))
	wins = int(cfg.get_value("record", "wins", 0))
	best_score = int(cfg.get_value("record", "best", 0))


static func save() -> void:
	var cfg := ConfigFile.new()
	cfg.set_value("player", "name", player_name)
	cfg.set_value("player", "weapon", weapon)
	cfg.set_value("player", "look", Appearance.to_save(look))
	cfg.set_value("settings", "difficulty", difficulty)
	cfg.set_value("settings", "music", music_volume)
	cfg.set_value("settings", "sfx", sfx_volume)
	cfg.set_value("record", "matches", matches)
	cfg.set_value("record", "wins", wins)
	cfg.set_value("record", "best", best_score)
	cfg.save(SAVE_PATH)


## 플레이어 캐릭터 데이터(무기 스탯 + 외형).
static func player_data() -> FighterData:
	ensure_loaded()
	var d := FighterData.make_preset(weapon, player_name, look["outfit"], look["trim"], Color(0.35, 0.85, 1.0))
	d.look = look.duplicate()
	return d


static func record_match(won: bool, score: int) -> void:
	matches += 1
	if won:
		wins += 1
	best_score = maxi(best_score, score)
	save()


## AI 난이도 배율: [공격 빈도, 회피 확률, 반응 간격]
## AI 방어 성향: [막기 확률, 패링 확률] (공격 전조를 봤을 때)
static func ai_guard() -> Vector2:
	match difficulty:
		0:
			return Vector2(0.2, 0.05)
		2:
			return Vector2(0.45, 0.4)
	return Vector2(0.35, 0.15)


static func ai_tuning() -> Vector3:
	match difficulty:
		0:
			return Vector3(0.55, 0.15, 1.5)
		2:
			return Vector3(1.4, 0.75, 0.7)
	return Vector3(1.0, 0.45, 1.0)
