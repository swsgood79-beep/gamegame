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


static func record_match(rank: int, score: int) -> void:
	matches += 1
	if rank == 1:
		wins += 1
	best_score = maxi(best_score, score)
	save()


## AI 난이도 배율: [공격 빈도, 회피 확률, 반응 간격]
static func ai_tuning() -> Vector3:
	match difficulty:
		0:
			return Vector3(0.55, 0.15, 1.5)
		2:
			return Vector3(1.4, 0.75, 0.7)
	return Vector3(1.0, 0.45, 1.0)
