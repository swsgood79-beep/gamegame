class_name Brawler
extends CharacterBody3D
## 전투 개체. 플레이어 입력 또는 AI로 움직이고, 공격 전조 → 판정, 회피 무적, 피격/넉백, KO/리스폰을 처리한다.
##
## 노드 계층(코드로 생성):
##   CollisionShape3D (Capsule)
##   Rig                ← 회전·외형 루트. 모델/스프라이트 교체는 여기만 바꾸면 된다.
##     BodyMesh / HeadMesh / CrestMesh
##     WeaponNode       ← 무기 메시 + 휘두르기 Tween
##     TelegraphZone    ← 공격 직전 바닥 위험 범위
##   AuraRing           ← 발밑 오라(야간·연속 처치 시 발광 강화)
##   HPBar / NameLabel / LeaderMarker

signal knocked_out(victim: Brawler, attacker: Brawler)
signal damaged(victim: Brawler, attacker: Brawler, amount: float)
signal leveled_up(b: Brawler)
## 막기·패링·잡기 결과 연출용: kind = "block" / "parry" / "guard_break" / "throw" / "whiff"
signal clash(b: Brawler, other: Brawler, kind: String)

const BODY_RADIUS := 0.45
const RESPAWN_DELAY := 2.0
const RESPAWN_INVULN := 1.6
const KO_HEAL_RATIO := 0.25
const SKILL_DASH_TIME := 0.2
const WINDUP_MOVE_MULT := 0.3
const KNOCKBACK_DECAY := 28.0
const OUTLINE_W := 0.022
const CHIBI_SKIN := Color(1.0, 0.84, 0.72)

static var _outline_mat: StandardMaterial3D
static var _rbox_cache: Dictionary = {}

enum Action { NONE, ATTACK, SKILL, SPECIAL, GRAB }

## 공방 상성: 공격 → 잡기를 이긴다(잡기 선딜 중 맞으면 끊김), 잡기 → 막기를 이긴다(가드 브레이크),
## 막기(누른 직후 패링) → 공격을 이긴다.
const PARRY_WINDOW := 0.18
const GUARD_SPEED := 0.4
const GUARD_ARC_DEG := 150.0
const GRAB_WINDUP := 0.12
const GRAB_REACH := 1.5
const GRAB_COOLDOWN := 1.2
## 판 중 성장: 레벨 n → n+1 에 필요한 누적 경험치
const XP_NEXT := [0, 60, 150, 270, 420]
const MAX_LEVEL := 5
## 강화 목록 [이름, 설명, 여러 번 가능]
const UPGRADES := {
	"hp": ["강철 근육", "최대 체력 +20%", true],
	"dmg": ["날 선 무기", "공격력 +15%", true],
	"spd": ["바람 걸음", "이동 속도 +12% · 회피 쿨타임 -20%", true],
	"spcd": ["기공 수련", "특수기 쿨타임 -25%", true],
	"range": ["넓은 칼바람", "공격·특수기 범위 +15%", true],
	"steal": ["흡혈", "준 피해의 12%만큼 회복", true],
	"combo4": ["4단 콤보", "마무리 일격 전에 한 타 더", false],
	"parry": ["반격의 달인", "패링 판정 2배 · 반격 피해 +50%", false],
	"wall": ["철벽", "막는 동안 피해 0 · 덜 밀림", false],
	"revive": ["질긴 목숨", "부활 시간 -40% · 부활 무적 +1초", false],
}

## 기본 공격 3단 콤보: 단계별 피해·넉백 배율. 1·2타는 제자리 경직, 3타(마무리)는 띄워 날린다.
const COMBO_DMG := [1.0, 1.15, 1.8]
const COMBO_KB := [0.3, 0.4, 1.6]
const COMBO_STUN := [0.32, 0.36, 0.75]
const COMBO_GRACE := 0.45
## 무기별 특수기 [이름, 쿨타임, 선딜, 지속]
const SPECIALS := {
	"greatsword": ["회전베기", 7.0, 0.3, 0.75],
	"spear": ["연환 찌르기", 6.5, 0.22, 0.62],
	"twin_blade": ["칼바람 난무", 7.0, 0.18, 0.75],
	"fan": ["회오리", 7.5, 0.25, 0.35],
}

@export var data: FighterData
@export var is_player := false

var arena: ArenaController
## 0 = 청팀(플레이어 팀), 1 = 홍팀. 같은 팀끼리는 맞지 않는다.
var team := 0

# 전투 상태
var hp := 100.0
var alive := true
var score := 0
var streak := 0
var ko_count := 0
var is_leader := false
var facing := Vector3.FORWARD

var _pending: Action = Action.NONE
var _windup_timer := 0.0
var _windup_total := 0.0
var _attack_cd := 0.0
var _skill_cd := 0.0
var _dash_cd := 0.0
var _dash_timer := 0.0
var _dash_dir := Vector3.ZERO
var _skill_timer := 0.0
var _skill_hit: Array[Brawler] = []
var _knockback := Vector3.ZERO
var _invuln := 0.0
var _blink_timer := 0.0
var _respawn_timer := 0.0
var _attack_buffer := 0.0
var _night := false
var _aura_boost := 0.0
var _flash := 0.0
var _strike_flash := 0.0

# 타격감 / 콤보 / 특수기
var _combo := 0
var _combo_window := 0.0
var _cur_step := 0
var _swing_dir := 1.0
var _stun := 0.0
var _freeze := 0.0
var _special_cd := 0.0
var _special_timer := 0.0
var _special_tick := 0.0
var _special_count := 0
## 마지막으로 맞은 공격이 띄우기(마무리 일격)였는지: 데미지 숫자 연출용
var last_hit_big := false

# 막기 / 패링 / 잡기
var guarding := false
var _guard_age := 0.0
var _parry_ok := false
var _parry_lock := 0.0
var _counter := 0.0
var _grab_cd := 0.0
var _guard_fx: MeshInstance3D
var _guard_mat: StandardMaterial3D
var _guard_flash := 0.0
var _combo_idx := 0

# 판 중 성장
var level := 1
var xp := 0.0
var mods := {"hp": 1.0, "dmg": 1.0, "spd": 1.0, "dash": 1.0, "spcd": 1.0, "range": 1.0, "steal": 0.0,
	"respawn": 1.0, "parry": 1.0, "counter": 1.6, "wall": false, "combo4": false}
var picks: Array[String] = []

# AI 목표(점령할 깃발 위치)
var _ai_goal := Vector3.ZERO
var _ai_has_goal := false
var _ai_guard_hold := 0.0
var _ai_guard_delay := -1.0
## 공격을 시작할 때마다 1씩 오른다(AI가 같은 전조에 한 번만 반응하도록)
var act_serial := 0
var _ai_seen := {}

# AI
var _ai_target: Brawler
var _ai_think := 0.0
var _ai_strafe := 1.0

# 노드
var rig: Node3D
var weapon_node: Node3D
var telegraph_zone: Node3D
var aura_ring: MeshInstance3D
var hp_bar: Node3D
var name_label: Label3D
var leader_marker: Node3D

var _tele_sector: MeshInstance3D
var _tele_line: MeshInstance3D
var _tele_mat: StandardMaterial3D
var _aura_mat: StandardMaterial3D
var _hp_fill: MeshInstance3D
var _flash_mats: Array[StandardMaterial3D] = []
var _weapon_mats: Array[StandardMaterial3D] = []
var _visual_roots: Array[Node] = []
var _weapon_base_pos := Vector3.ZERO
var _swing_tween: Tween
var _ko_tween: Tween

# 복셀 몸 애니메이션
var _body_root: Node3D
var _leg_l: Node3D
var _leg_r: Node3D
var _arm_l: Node3D
var _arm_r: Node3D
var _anim_phase := 0.0
var _cape: Node3D
var _pose_tween: Tween
var _react_tween: Tween


func _ready() -> void:
	motion_mode = CharacterBody3D.MOTION_MODE_FLOATING
	if data == null:
		data = FighterData.new()
	var col := CollisionShape3D.new()
	col.name = "CollisionShape3D"
	var cap := CapsuleShape3D.new()
	cap.radius = BODY_RADIUS
	cap.height = 1.5
	col.shape = cap
	col.position.y = 0.75
	add_child(col)
	_build_visuals()
	hp = max_hp()
	_update_hp_bar()


## 로비 등에서 데이터를 바꾼 뒤 호출하면 외형·스탯을 다시 만든다.
func apply_data(new_data: FighterData) -> void:
	data = new_data
	hp = minf(hp, max_hp())
	_build_visuals()
	_update_hp_bar()


# ---------------------------------------------------------------------------
# 물리 / 입력
# ---------------------------------------------------------------------------

func _physics_process(delta: float) -> void:
	if arena == null:
		return
	# 히트 프리즈: 맞힌 쪽·맞은 쪽이 잠깐 멈칫한다
	if _freeze > 0.0:
		_freeze -= delta
		return
	_attack_cd = maxf(_attack_cd - delta, 0.0)
	_special_cd = maxf(_special_cd - delta, 0.0)
	_combo_window = maxf(_combo_window - delta, 0.0)
	_stun = maxf(_stun - delta, 0.0)
	_skill_cd = maxf(_skill_cd - delta, 0.0)
	_dash_cd = maxf(_dash_cd - delta, 0.0)
	_invuln = maxf(_invuln - delta, 0.0)
	_blink_timer = maxf(_blink_timer - delta, 0.0)

	if not alive:
		if arena.match_running:
			_respawn_timer -= delta
			if _respawn_timer <= 0.0:
				respawn(arena.respawn_position(team))
		return

	if not arena.match_running:
		velocity = Vector3.ZERO
		_cancel_action()
		return

	var move_dir: Vector3 = _player_input(delta) if is_player else _ai_update(delta)
	if _stun > 0.0:
		move_dir = Vector3.ZERO
	_update_guard(Input.is_action_pressed("guard") if is_player else _ai_wants_guard(delta), delta)

	var vel := Vector3.ZERO
	if _dash_timer > 0.0:
		vel = _dash_dir * data.dash_speed
		_dash_timer -= delta
	elif _skill_timer > 0.0:
		vel = facing * (data.skill_range / SKILL_DASH_TIME)
		_skill_timer -= delta
		_skill_sweep()
	elif _special_timer > 0.0:
		vel = _special_update(delta, move_dir)
	else:
		var spd := data.move_speed * (mods["spd"] as float)
		if _pending != Action.NONE:
			spd *= WINDUP_MOVE_MULT
		vel = move_dir * spd
		# 전조 중에는 방향 고정(표시된 범위 그대로 맞도록)
		if _stun > 0.0:
			spd = 0.0
		if guarding:
			spd *= GUARD_SPEED
		if is_player and _pending == Action.NONE and not guarding and move_dir.length_squared() > 0.01:
			facing = _turn_toward(facing, move_dir.normalized(), delta, 30.0)

	vel += _knockback
	_knockback = _knockback.move_toward(Vector3.ZERO, KNOCKBACK_DECAY * delta)
	velocity = vel
	move_and_slide()
	_clamp_to_arena()

	if _pending != Action.NONE:
		_windup_timer -= delta
		if _windup_timer <= 0.0:
			_release_action()

	rig.rotation.y = atan2(-facing.x, -facing.z)
	if _special_timer > 0.0 and data.weapon_kind == "greatsword":
		_body_root.rotation.y += delta * TAU * 2.6  # 회전베기: 팽이처럼


func _player_input(delta: float) -> Vector3:
	var v := Input.get_vector("move_left", "move_right", "move_up", "move_down")
	var dir := Vector3(v.x, 0.0, v.y)
	if Input.is_action_just_pressed("dash"):
		start_dash(dir)
	if Input.is_action_just_pressed("skill"):
		start_skill()
	if Input.is_action_just_pressed("special"):
		start_special()
	if Input.is_action_just_pressed("grab"):
		start_grab()
	if Input.is_action_just_pressed("attack"):
		_attack_buffer = 0.18
	if _attack_buffer > 0.0:
		_attack_buffer -= delta
		if start_attack():
			_attack_buffer = 0.0
	return dir


func _can_act() -> bool:
	return alive and _pending == Action.NONE and _dash_timer <= 0.0 and _skill_timer <= 0.0 \
			and _special_timer <= 0.0 and _stun <= 0.0


func start_attack() -> bool:
	if not _can_act() or _attack_cd > 0.0:
		return false
	_aim_assist(data.attack_range + 1.0)
	_pending = Action.ATTACK
	act_serial += 1
	# 콤보 이어 치기: 직전 타격 뒤 짧은 시간 안에 누르면 다음 단계(선딜 짧아짐)
	guarding = false
	var seq := _combo_seq()
	_combo_idx = _combo if _combo_window > 0.0 and _combo < seq.size() else 0
	_cur_step = seq[_combo_idx]
	_swing_dir = -1.0 if _combo_idx % 2 == 1 else 1.0
	_windup_total = data.windup_time * ([1.0, 0.55, 0.85][_cur_step] as float)
	_windup_timer = _windup_total
	_show_telegraph(false)
	telegraph_zone.scale = Vector3.ONE * (1.15 if _cur_step == 2 else 1.0) * rng_mult()
	_weapon_windup(_windup_total)
	return true


## 무기별 특수기(L/E). 쿨타임이 길고, 쓰는 동안은 맞아도 밀리지 않는다(슈퍼아머).
func start_special() -> bool:
	if not _can_act() or _special_cd > 0.0:
		return false
	var info: Array = SPECIALS[data.weapon_kind]
	_aim_assist(4.5)
	guarding = false
	_pending = Action.SPECIAL
	act_serial += 1
	_windup_total = info[2]
	_windup_timer = _windup_total
	_aura_boost = 1.0
	_weapon_windup(_windup_total)
	if arena:
		arena.show_skill_name(self, info[0])
	Sfx.play("charge", global_position, -3.0)
	return true


func special_name() -> String:
	return SPECIALS[data.weapon_kind][0]


func special_cd_left() -> float:
	return _special_cd


func start_skill() -> bool:
	if not _can_act() or _skill_cd > 0.0:
		return false
	_aim_assist(data.skill_range + 1.0)
	telegraph_zone.scale = Vector3.ONE * rng_mult()
	guarding = false
	_pending = Action.SKILL
	act_serial += 1
	_windup_total = data.skill_windup
	_windup_timer = _windup_total
	_show_telegraph(true)
	_weapon_windup(_windup_total)
	return true


func start_dash(dir: Vector3) -> bool:
	if not alive or _dash_cd > 0.0 or _dash_timer > 0.0 or _skill_timer > 0.0 or _special_timer > 0.0 or _stun > 0.0:
		return false
	if dir.length_squared() < 0.01:
		dir = facing
	_cancel_action()
	_dash_dir = dir.normalized()
	facing = _dash_dir
	_dash_timer = data.dash_time
	_dash_cd = data.dash_cooldown * (mods["dash"] as float)
	_invuln = maxf(_invuln, data.dash_time + 0.05)
	Sfx.play("dash", global_position, -4.0)
	if arena:
		arena.spawn_dust(global_position)
	return true


func _cancel_action() -> void:
	if _pending != Action.NONE:
		_pending = Action.NONE
		_weapon_reset()
	if telegraph_zone and _strike_flash <= 0.0:
		telegraph_zone.visible = false


func _release_action() -> void:
	var act := _pending
	_pending = Action.NONE
	if act == Action.ATTACK:
		if _combo_idx < _combo_seq().size() - 1:
			_attack_cd = data.attack_interval * 0.5
			_combo = _combo_idx + 1
			_combo_window = _attack_cd + COMBO_GRACE
		else:
			_attack_cd = data.attack_interval * 1.25
			_combo = 0
			_combo_window = 0.0
		_perform_strike(_cur_step)
	elif act == Action.SPECIAL:
		_begin_special()
	elif act == Action.GRAB:
		_perform_grab()
	elif act == Action.SKILL:
		_skill_cd = data.skill_cooldown
		_skill_timer = SKILL_DASH_TIME
		_skill_hit.clear()
		_invuln = maxf(_invuln, SKILL_DASH_TIME * 0.5)
		telegraph_zone.visible = false
		_weapon_swing()
		Sfx.play("skill", global_position)


## 전방 부채꼴(거리 attack_range, 각도 attack_arc_deg) 안의 적에게 apply_hit.
## step: 콤보 단계(0·1 = 경직 타격, 2 = 마무리 띄우기).
func _perform_strike(step: int = 0) -> void:
	var counter := _counter > 0.0
	_counter = 0.0
	var finisher := step == 2 or counter
	_weapon_swing()
	Sfx.play("swing_heavy" if data.weapon_kind == "greatsword" or finisher else "swing", global_position, -2.0)
	# 내딛기: 공격 방향으로 반 걸음(마무리는 크게)
	_knockback += facing * (4.0 if data.weapon_kind == "spear" else 2.5) * (1.8 if finisher else 1.0)
	_strike_flash = 0.1
	_tele_sector.visible = true
	_tele_line.visible = false
	telegraph_zone.visible = true
	var reach := data.attack_range * (1.15 if finisher else 1.0) * rng_mult()
	var arc := data.attack_arc_deg + (20.0 if finisher else 0.0)
	arena.spawn_slash(global_position, facing, reach + 0.2, arc, data.aura_color, _swing_dir, finisher)
	var half := deg_to_rad(arc) * 0.5
	var hits := 0
	for other: Brawler in arena.fighters:
		if other == self or not other.alive or other.team == team:
			continue
		var to: Vector3 = other.global_position - global_position
		to.y = 0.0
		var dist := to.length()
		if dist > reach + BODY_RADIUS:
			continue
		# 몸통 반지름만큼 각도 여유
		var tolerance := atan2(BODY_RADIUS, maxf(dist, 0.5))
		if dist > 0.35 and facing.angle_to(to) > half + tolerance:
			continue
		var dir: Vector3 = to.normalized() if dist > 0.01 else facing
		var dm := dmg() * (COMBO_DMG[step] as float) * ((mods["counter"] as float) if counter else 1.0)
		var kbm := data.knockback_power * (COMBO_KB[2 if counter else step] as float)
		if other.apply_hit(self, dm, dir, kbm, COMBO_STUN[2 if counter else step], finisher):
			hits += 1
	if hits > 0:
		_on_strike_landed(finisher)
		if counter:
			clash.emit(self, null, "counter")


## 맞혔을 때 타격감: 플레이어가 관여하면 화면 전체 히트스톱·흔들림, 아니면 그 캐릭터만 멈칫.
func _on_strike_landed(big: bool) -> void:
	if is_player:
		arena.hit_stop(0.11 if big else 0.055, 0.05)
		arena.shake(0.45 if big else 0.18)
		if big:
			arena.screen_flash(0.18)
	else:
		_freeze = 0.09 if big else 0.05


# --- 능력치(판 중 강화 반영) ---

func max_hp() -> float:
	return data.max_hp * (mods["hp"] as float)


func dmg() -> float:
	return data.base_damage * (mods["dmg"] as float)


func rng_mult() -> float:
	return mods["range"] as float


func heal(v: float) -> void:
	if alive:
		hp = minf(max_hp(), hp + v)
		_update_hp_bar()


func xp_ratio() -> float:
	if level >= MAX_LEVEL:
		return 1.0
	var lo: float = XP_NEXT[level - 1]
	var hi: float = XP_NEXT[level]
	return clampf((xp - lo) / maxf(hi - lo, 1.0), 0.0, 1.0)


func gain_xp(v: float) -> void:
	if level >= MAX_LEVEL or v <= 0.0:
		return
	xp += v
	while level < MAX_LEVEL and xp >= (XP_NEXT[level] as float):
		level += 1
		_refresh_name()
		leveled_up.emit(self)


## 아직 고를 수 있는 강화 중 n개를 무작위로.
func upgrade_options(n: int) -> Array:
	var pool: Array = []
	for id: String in UPGRADES.keys():
		if (UPGRADES[id][2] as bool) or not picks.has(id):
			pool.append(id)
	pool.shuffle()
	return pool.slice(0, n)


func apply_upgrade(id: String) -> void:
	picks.append(id)
	match id:
		"hp":
			var before := max_hp()
			mods["hp"] = (mods["hp"] as float) + 0.2
			heal(max_hp() - before)
		"dmg":
			mods["dmg"] = (mods["dmg"] as float) + 0.15
		"spd":
			mods["spd"] = (mods["spd"] as float) + 0.12
			mods["dash"] = (mods["dash"] as float) * 0.8
		"spcd":
			mods["spcd"] = (mods["spcd"] as float) * 0.75
		"range":
			mods["range"] = (mods["range"] as float) + 0.15
			telegraph_zone.scale = Vector3.ONE * rng_mult()
		"steal":
			mods["steal"] = (mods["steal"] as float) + 0.12
		"combo4":
			mods["combo4"] = true
		"parry":
			mods["parry"] = 2.0
			mods["counter"] = 2.4
		"wall":
			mods["wall"] = true
		"revive":
			mods["respawn"] = 0.6
	_update_hp_bar()


func _refresh_name() -> void:
	if name_label:
		name_label.text = "Lv%d %s" % [level, data.display_name] if level > 1 else data.display_name


func _combo_seq() -> Array:
	return [0, 1, 1, 2] if (mods["combo4"] as bool) else [0, 1, 2]


# --- 막기 / 패링 / 잡기 ---

## 막기 버튼 상태를 반영. 막기를 새로 누른 직후 PARRY_WINDOW 동안 맞으면 패링.
func _update_guard(want: bool, delta: float) -> void:
	_parry_lock = maxf(_parry_lock - delta, 0.0)
	_counter = maxf(_counter - delta, 0.0)
	_grab_cd = maxf(_grab_cd - delta, 0.0)
	var can := alive and _pending == Action.NONE and _dash_timer <= 0.0 and _skill_timer <= 0.0 \
			and _special_timer <= 0.0 and _stun <= 0.0
	if want and can:
		if not guarding:
			guarding = true
			_guard_age = 0.0
			_parry_ok = _parry_lock <= 0.0  # 연타로 패링만 노리는 것 방지
			_parry_lock = 0.45
		else:
			_guard_age += delta
	else:
		guarding = false
	if _guard_fx:
		_guard_fx.visible = guarding
		_guard_flash = maxf(_guard_flash - delta * 5.0, 0.0)
		var c := team_color().lerp(Color.WHITE, 0.3 + 0.6 * _guard_flash)
		c.a = 0.35 + 0.5 * _guard_flash + (0.25 if _guard_age <= PARRY_WINDOW and _parry_ok else 0.0)
		_guard_mat.albedo_color = c


func start_grab() -> bool:
	if not _can_act() or _grab_cd > 0.0:
		return false
	guarding = false
	_aim_assist(GRAB_REACH + 1.0)
	_pending = Action.GRAB
	act_serial += 1
	_windup_total = GRAB_WINDUP
	_windup_timer = GRAB_WINDUP
	return true


## 잡기 판정: 앞의 적을 붙잡아 던진다. 막고 있던 적은 가드 브레이크(피해 1.5배).
func _perform_grab() -> void:
	_grab_cd = GRAB_COOLDOWN
	var best: Brawler = null
	var best_d := GRAB_REACH + BODY_RADIUS
	for other: Brawler in arena.fighters:
		if other == self or not other.alive or other.team == team or other._invuln > 0.0:
			continue
		var to: Vector3 = other.global_position - global_position
		to.y = 0.0
		var d := to.length()
		if d < best_d and (d < 0.4 or facing.angle_to(to) < deg_to_rad(70.0)):
			best_d = d
			best = other
	if best == null:
		_stun = 0.45  # 헛잡기: 빈틈
		clash.emit(self, null, "whiff")
		return
	var broke := best.guarding
	_weapon_swing()
	clash.emit(self, best, "guard_break" if broke else "throw")
	best.apply_hit(self, dmg() * (1.35 if broke else 0.9), facing, 11.0, 0.9, true, true)
	_on_strike_landed(true)


## 패링 성공: 공격자는 크게 휘청, 나는 반격 일격 준비.
func _parry(attacker: Brawler) -> void:
	_parry_ok = false
	_counter = 1.2
	_guard_flash = 1.0
	gain_xp(10.0)
	clash.emit(self, attacker, "parry")
	var to: Vector3 = attacker.global_position - global_position
	to.y = 0.0
	if to.length() < 4.5:
		attacker._cancel_action()
		if attacker._special_timer > 0.0:
			attacker._special_timer = 0.0
			attacker._body_root.rotation.y = 0.0
			attacker._weapon_reset()
		attacker._stun = maxf(attacker._stun, 0.95)
		attacker._flash = 1.0
		attacker._knockback = to.normalized() * 5.0 if to.length() > 0.05 else Vector3.ZERO


# --- 특수기 ---

func _begin_special() -> void:
	var info: Array = SPECIALS[data.weapon_kind]
	_special_cd = (info[1] as float) * (mods["spcd"] as float)
	_special_timer = info[3]
	_special_tick = 0.0
	_special_count = 0
	telegraph_zone.visible = false
	match data.weapon_kind:
		"greatsword":
			if _pose_tween:
				_pose_tween.kill()
			_kill_swing()
			weapon_node.rotation.y = 1.3  # 칼을 옆으로 펼치고 돈다
			Sfx.play("whirl", global_position)
		"twin_blade":
			_invuln = maxf(_invuln, info[3])
			Sfx.play("dash", global_position, -2.0)
		"fan":
			_weapon_swing()
			Sfx.play("whirl", global_position)
			var tor := Tornado.new()
			tor.owner_brawler = self
			tor.dir = facing
			tor.color = data.aura_color
			tor.process_mode = Node.PROCESS_MODE_PAUSABLE
			arena.add_child(tor)
			tor.global_position = global_position + facing * 1.0
		_:
			pass


## 특수기 진행: 이번 프레임 이동 속도를 돌려준다.
func _special_update(delta: float, move_dir: Vector3) -> Vector3:
	_special_timer -= delta
	_special_tick -= delta
	var vel := Vector3.ZERO
	match data.weapon_kind:
		"greatsword":
			# 회전베기: 천천히 움직이며 0.25초마다 주변 전체를 벤다. 마지막 바퀴는 크게 날린다.
			vel = move_dir * data.move_speed * 0.45
			if _special_tick <= 0.0 and _special_count < 3:
				_special_tick = 0.25
				_special_count += 1
				var last := _special_count == 3
				arena.spawn_slash(global_position, facing, 2.9 * rng_mult(), 360.0, data.aura_color, 1.0, last)
				Sfx.play("swing_heavy", global_position, -4.0)
				_hit_circle(2.9 * rng_mult(), dmg() * (0.75 if last else 0.45), data.knockback_power * (1.4 if last else 0.25), 0.4, last, false)
				if last:
					arena.spawn_shockwave(global_position, 3.2, data.aura_color)
		"spear":
			# 연환 찌르기: 제자리에서 다섯 번 빠르게 찌르고, 마지막 한 번은 꿰뚫어 날린다.
			vel = facing * 0.8
			if _special_tick <= 0.0 and _special_count < 5:
				_special_tick = 0.12
				_special_count += 1
				var last2 := _special_count == 5
				_weapon_swing()
				Sfx.play("swing", global_position, -4.0)
				arena.spawn_thrust(global_position, facing, data.attack_range * rng_mult() + 0.8, data.aura_color, last2)
				_hit_line(data.attack_range * rng_mult() + 0.8, 0.9, dmg() * (0.9 if last2 else 0.4), data.knockback_power * (1.7 if last2 else 0.15), 0.35, last2)
		"twin_blade":
			# 칼바람 난무: 앞으로 짧게 파고든 뒤 주변을 여섯 번 난도질, 마지막에 띄운다.
			if _special_count == 0 and _special_timer > 0.55:
				vel = facing * 13.0
			if _special_timer <= 0.55 and _special_tick <= 0.0 and _special_count < 6:
				_special_tick = 0.08
				_special_count += 1
				var last3 := _special_count == 6
				_swing_dir = -_swing_dir
				_weapon_swing()
				Sfx.play("swing", global_position, -6.0)
				arena.spawn_slash(global_position, facing.rotated(Vector3.UP, randf_range(-1.2, 1.2)), 2.2, 160.0, data.aura_color, _swing_dir, last3)
				_hit_circle(2.3 * rng_mult(), dmg() * (1.1 if last3 else 0.45), data.knockback_power * (1.5 if last3 else -0.2), 0.3, last3, true)
		_:
			pass
	if _special_timer <= 0.0:
		_special_timer = 0.0
		_body_root.rotation.y = 0.0
		_weapon_reset()
	return vel


## 반경 안 모든 적 타격. pull_in = 넉백을 바깥이 아니라 안쪽(음수 kb)으로 받을 때.
func _hit_circle(radius: float, amount: float, kb: float, stun: float, launch: bool, _pull_in: bool) -> void:
	var hits := 0
	for other: Brawler in arena.fighters:
		if other == self or not other.alive or other.team == team:
			continue
		var to: Vector3 = other.global_position - global_position
		to.y = 0.0
		if to.length() > radius + BODY_RADIUS:
			continue
		var dir: Vector3 = to.normalized() if to.length() > 0.05 else facing
		if kb < 0.0:
			dir = -dir
		if other.apply_hit(self, amount, dir, absf(kb), stun, launch):
			hits += 1
	if hits > 0:
		_on_strike_landed(launch)


## 앞으로 뻗은 직선(길이 length, 폭 width) 안의 적 타격.
func _hit_line(length: float, width: float, amount: float, kb: float, stun: float, launch: bool) -> void:
	var hits := 0
	for other: Brawler in arena.fighters:
		if other == self or not other.alive or other.team == team:
			continue
		var to: Vector3 = other.global_position - global_position
		to.y = 0.0
		var along := to.dot(facing)
		if along < -0.3 or along > length + BODY_RADIUS:
			continue
		if (to - facing * along).length() > width * 0.5 + BODY_RADIUS:
			continue
		if other.apply_hit(self, amount, facing, kb, stun, launch):
			hits += 1
	if hits > 0:
		_on_strike_landed(launch)


## 돌진 베기: 돌진 경로에 닿은 적을 한 번씩 타격.
func _skill_sweep() -> void:
	for other: Brawler in arena.fighters:
		if other == self or not other.alive or other.team == team or _skill_hit.has(other):
			continue
		var to: Vector3 = other.global_position - global_position
		to.y = 0.0
		if to.length() > BODY_RADIUS * 2.0 + 0.5:
			continue
		_skill_hit.append(other)
		var side := facing.cross(Vector3.UP)
		if side.dot(to) < 0.0:
			side = -side
		var dir := (facing + side * 0.8).normalized()
		if other.apply_hit(self, dmg() * data.skill_damage_mult, dir, data.knockback_power * 1.3):
			_on_strike_landed(true)


## stun: 경직 시간(이동·공격 불가). launch: 공중에 띄워 날리는 강타.
func apply_hit(attacker: Brawler, amount: float, dir: Vector3, kb: float, stun: float = 0.3, launch: bool = false, unblockable: bool = false) -> bool:
	if not alive or _invuln > 0.0:
		return false
	# 막기: 앞에서 온 공격만. 막 누른 직후면 패링.
	if guarding and attacker != null and not unblockable:
		var to_att: Vector3 = attacker.global_position - global_position
		to_att.y = 0.0
		if to_att.length() < 0.2 or facing.angle_to(to_att) < deg_to_rad(GUARD_ARC_DEG * 0.5):
			if _parry_ok and _guard_age <= PARRY_WINDOW * (mods["parry"] as float):
				_parry(attacker)
				return false
			var piercing := attacker._special_timer > 0.0
			amount *= 0.5 if piercing else (0.0 if (mods["wall"] as bool) else 0.15)
			kb *= 0.15 if (mods["wall"] as bool) else 0.35
			stun = 0.0
			launch = false
			_guard_flash = 1.0
			clash.emit(self, attacker, "block")
	hp = maxf(hp - amount, 0.0)
	if attacker != null and attacker != self:
		attacker.gain_xp(amount * 0.5)
		if (attacker.mods["steal"] as float) > 0.0:
			attacker.heal(amount * (attacker.mods["steal"] as float))
	var armor := _special_timer > 0.0  # 특수기 중: 밀리지도 멈추지도 않는다
	if not armor:
		_knockback = dir.normalized() * kb
		# 대검 전조 중엔 버티기(경직 없음), 그 밖엔 경직
		if amount_interrupts() or _pending == Action.NONE or launch:
			if stun > 0.0:
				_stun = maxf(_stun, stun)
				guarding = false
	_flash = 1.0
	_freeze = 0.12 if launch else 0.06
	last_hit_big = launch
	_update_hp_bar()
	Sfx.play("smash" if launch else ("hit_heavy" if amount >= 20.0 else "hit"), global_position)
	damaged.emit(self, attacker, amount)
	if hp <= 0.0:
		_knock_out(attacker)
	elif launch and not armor:
		_launch()
	else:
		_hit_react()
	return true


## 띄우기: 붕 떠올랐다가 쿵 떨어져 한 번 튕긴다(그동안 경직).
func _launch() -> void:
	_cancel_action()
	if _react_tween:
		_react_tween.kill()
	rig.position.y = 0.0
	_react_tween = create_tween()
	_react_tween.tween_property(rig, "position:y", 1.1, 0.2).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
	_react_tween.parallel().tween_property(rig, "rotation:x", 1.1, 0.35)
	_react_tween.tween_property(rig, "position:y", 0.0, 0.2).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN)
	_react_tween.tween_callback(_land_fx)
	_react_tween.tween_property(rig, "position:y", 0.25, 0.1).set_ease(Tween.EASE_OUT)
	_react_tween.tween_property(rig, "position:y", 0.0, 0.1).set_ease(Tween.EASE_IN)
	_react_tween.tween_property(rig, "rotation:x", 0.0, 0.18).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)


func _land_fx() -> void:
	if arena and alive:
		arena.spawn_dust(global_position)
		Sfx.play("hit", global_position, -8.0)


## 맞았을 때: 뒤로 휘청 + 몸이 찌그러졌다 돌아온다. 전조 중이던 공격은 끊긴다.
func _hit_react() -> void:
	if amount_interrupts():
		_cancel_action()
	if _react_tween:
		_react_tween.kill()
	rig.rotation.x = 0.0
	_react_tween = create_tween().set_parallel(true)
	_react_tween.tween_property(rig, "rotation:x", 0.35, 0.06)
	_react_tween.tween_property(rig, "rotation:x", 0.0, 0.22).set_delay(0.06).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	if _body_root:
		_body_root.scale = Vector3(1.15, 0.85, 1.15)
		_react_tween.tween_property(_body_root, "scale", Vector3.ONE, 0.2).set_trans(Tween.TRANS_ELASTIC).set_ease(Tween.EASE_OUT)


## 큰 무기(대검)는 맞아도 공격이 끊기지 않는 '버티기'.
func amount_interrupts() -> bool:
	return data.weapon_kind != "greatsword"


func _knock_out(attacker: Brawler) -> void:
	alive = false
	_pending = Action.NONE
	_dash_timer = 0.0
	_skill_timer = 0.0
	_special_timer = 0.0
	_stun = 0.0
	guarding = false
	if _guard_fx:
		_guard_fx.visible = false
	_strike_flash = 0.0
	telegraph_zone.visible = false
	_weapon_reset()
	collision_layer = 0
	collision_mask = 0
	velocity = Vector3.ZERO
	_respawn_timer = RESPAWN_DELAY * (mods["respawn"] as float)
	hp_bar.visible = false
	name_label.visible = false
	if _react_tween:
		_react_tween.kill()
	if _body_root:
		_body_root.scale = Vector3.ONE
	Sfx.play("ko", global_position, 2.0)
	if _ko_tween:
		_ko_tween.kill()
	_ko_tween = create_tween().set_parallel(true)
	_ko_tween.tween_property(rig, "rotation:x", PI * 0.5, 0.25).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_IN)
	_ko_tween.tween_property(rig, "position:y", -0.25, 0.3)
	knocked_out.emit(self, attacker)


func respawn(pos: Vector3) -> void:
	global_position = pos
	facing = (-Vector3(pos.x, 0.0, pos.z)).normalized() if pos.length() > 0.1 else Vector3.FORWARD
	hp = max_hp()
	alive = true
	collision_layer = 1
	collision_mask = 1
	_knockback = Vector3.ZERO
	_attack_cd = 0.0
	_stun = 0.0
	_freeze = 0.0
	_combo = 0
	var inv := RESPAWN_INVULN + (1.0 if (mods["respawn"] as float) < 1.0 else 0.0)
	_invuln = inv
	_blink_timer = inv
	guarding = false
	if _ko_tween:
		_ko_tween.kill()
	rig.rotation = Vector3(0.0, atan2(-facing.x, -facing.z), 0.0)
	rig.position = Vector3.ZERO
	hp_bar.visible = true
	name_label.visible = true
	_update_hp_bar()
	Sfx.play("respawn", global_position, -6.0)
	if arena:
		arena.spawn_dust(global_position)


## 처치 보상: 체력 25% 회복 + 오라 펄스.
func on_ko_reward() -> void:
	hp = minf(max_hp(), hp + max_hp() * KO_HEAL_RATIO)
	_aura_boost = 1.0
	_update_hp_bar()


func set_night(on: bool) -> void:
	_night = on


func attack_ready_ratio() -> float:
	return 1.0 - clampf(_attack_cd / maxf(data.attack_interval, 0.01), 0.0, 1.0)


func skill_cd_left() -> float:
	return _skill_cd


func dash_cd_left() -> float:
	return _dash_cd


## 이 개체가 지금 target을 노린 공격 전조 중인지(AI 회피 판단용).
func is_threatening(target: Brawler) -> bool:
	if _pending == Action.NONE or not alive:
		return false
	var to: Vector3 = target.global_position - global_position
	to.y = 0.0
	var reach := data.skill_range if _pending == Action.SKILL else (3.5 if _pending == Action.SPECIAL else data.attack_range)
	if to.length() > reach + 0.8:
		return false
	return facing.angle_to(to) < deg_to_rad(maxf(data.attack_arc_deg, 40.0)) * 0.6


func _aim_assist(max_dist: float) -> void:
	if not is_player:
		return
	var best: Brawler = null
	var best_d := max_dist
	for other: Brawler in arena.fighters:
		if other == self or not other.alive or other.team == team:
			continue
		var to: Vector3 = other.global_position - global_position
		to.y = 0.0
		var d := to.length()
		if d < best_d and facing.angle_to(to) < deg_to_rad(70.0):
			best_d = d
			best = other
	if best:
		var to2: Vector3 = best.global_position - global_position
		to2.y = 0.0
		if to2.length() > 0.05:
			facing = to2.normalized()


## 사각 광장 경계 안으로 붙잡는다.
func _clamp_to_arena() -> void:
	var h := ArenaController.ARENA_HALF - Vector2(BODY_RADIUS, BODY_RADIUS)
	var x := clampf(global_position.x, -h.x, h.x)
	var z := clampf(global_position.z, -h.y, h.y)
	if x != global_position.x or z != global_position.z:
		_knockback *= 0.3
	global_position = Vector3(x, 0.0, z)


static func _turn_toward(from: Vector3, to: Vector3, delta: float, speed: float) -> Vector3:
	var a := atan2(from.x, from.z)
	var b := atan2(to.x, to.z)
	var diff := wrapf(b - a, -PI, PI)
	var step := speed * delta
	a += clampf(diff, -step, step)
	return Vector3(sin(a), 0.0, cos(a))


# ---------------------------------------------------------------------------
# AI 봇
# ---------------------------------------------------------------------------

func _ai_update(delta: float) -> Vector3:
	_ai_think -= delta
	if _ai_think <= 0.0:
		_ai_think = randf_range(0.2, 0.35) * GameState.ai_tuning().z
		_ai_target = _ai_pick_target()
		if randf() < 0.25:
			_ai_strafe = -_ai_strafe
		if arena.capture_enabled():
			_ai_goal = arena.ai_goal_for(self)
			_ai_has_goal = true
	_ai_consider_dodge()
	if _stun > 0.0:
		return Vector3.ZERO
	# 점령전: 가까운 적이 없으면 맡은 깃발로 간다
	var engage := 5.5
	if _ai_target == null or not _ai_target.alive \
			or (_ai_has_goal and global_position.distance_to(_ai_target.global_position) > engage):
		if not _ai_has_goal:
			return Vector3.ZERO
		var tg: Vector3 = _ai_goal - global_position
		tg.y = 0.0
		if tg.length() < 0.8:
			return Vector3.ZERO
		facing = _turn_toward(facing, tg.normalized(), delta, 9.0)
		return tg.normalized()

	var to: Vector3 = _ai_target.global_position - global_position
	to.y = 0.0
	var dist := to.length()
	var dir: Vector3 = to / maxf(dist, 0.001)
	if _pending == Action.NONE and _dash_timer <= 0.0 and _skill_timer <= 0.0:
		facing = _turn_toward(facing, dir, delta, 9.0)

	var desired := data.attack_range * 0.75
	var move := Vector3.ZERO
	if dist > desired:
		move = dir
	elif dist < desired * 0.5:
		move = -dir * 0.6
	else:
		move = dir.cross(Vector3.UP) * _ai_strafe * 0.5

	var aligned := facing.angle_to(dir)
	# 막고 있는 적에게는 잡기
	if _ai_target.guarding and _grab_cd <= 0.0 and dist < GRAB_REACH + 0.3 \
			and randf() < 4.0 * delta * GameState.ai_tuning().x:
		start_grab()
		return move
	if _attack_cd <= 0.0 and dist <= data.attack_range + 0.2 \
			and aligned < deg_to_rad(data.attack_arc_deg) * 0.4 and randf() < 6.0 * delta * GameState.ai_tuning().x:
		start_attack()
	elif _skill_cd <= 0.0 and dist > 2.5 and dist < data.skill_range \
			and aligned < 0.2 and randf() < 0.8 * delta:
		start_skill()
	elif _special_cd <= 0.0 and dist < (6.0 if data.weapon_kind == "fan" else 3.0) \
			and aligned < 0.4 and randf() < 0.7 * delta * GameState.ai_tuning().x:
		start_special()

	# 가장자리에 붙지 않도록 중앙 쪽으로 살짝
	var h := ArenaController.ARENA_HALF - Vector2(1.2, 1.2)
	if absf(global_position.x) > h.x:
		move.x -= signf(global_position.x) * 0.6
	if absf(global_position.z) > h.y:
		move.z -= signf(global_position.z) * 0.6
	return move.normalized() if move.length() > 1.0 else move


## 카운트다운 중 자기 팀 시점이 비칠 때: 무기를 한 번 휘두르며 폴짝 뛰는 기합 동작.
func battle_cry(delay: float) -> void:
	if rig == null:
		return
	var tw := create_tween()
	tw.tween_interval(delay)
	tw.tween_callback(_weapon_swing)
	tw.tween_property(rig, "position:y", 0.28, 0.12).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
	tw.tween_property(rig, "position:y", 0.0, 0.16).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN)


## "돌격!" 신호: 흙먼지를 차고 출발. AI는 반응 시간을 조금씩 엇갈리게 해 우르르 달려 나간다.
func start_charge() -> void:
	if arena:
		arena.spawn_dust(global_position)
	if not is_player:
		_ai_target = _ai_pick_target()
		_ai_think = randf_range(0.05, 0.3)


## 팀 색: 발밑 링·이름표에 쓴다(무기 빛은 개인 오라 색 유지).
func team_color() -> Color:
	return ArenaController.TEAM_COLORS[team]


func _ai_pick_target() -> Brawler:
	var best: Brawler = null
	var best_score := INF
	for other: Brawler in arena.fighters:
		if other == self or not other.alive or other.team == team:
			continue
		var s := global_position.distance_to(other.global_position)
		if other.is_leader:
			s -= 2.5  # 1위를 노린다
		if other == _ai_target:
			s -= 1.0  # 타겟 유지 경향
		if other._invuln > 0.3:
			s += 3.0
		if s < best_score:
			best_score = s
			best = other
	return best


func _ai_wants_guard(delta: float) -> bool:
	if _ai_guard_delay >= 0.0:
		_ai_guard_delay -= delta
		if _ai_guard_delay < 0.0:
			_ai_guard_hold = randf_range(0.35, 0.7)
	if _ai_guard_hold > 0.0:
		_ai_guard_hold -= delta
		return true
	return false


func _ai_consider_dodge() -> void:
	if _pending != Action.NONE or guarding or _ai_guard_delay >= 0.0:
		return
	for other: Brawler in arena.fighters:
		if other == self or other.team == team or not other.is_threatening(self):
			continue
		var key := other.get_instance_id()
		if _ai_seen.get(key, -1) == other.act_serial:
			continue  # 이 전조에는 이미 반응함
		_ai_seen[key] = other.act_serial
		var g := GameState.ai_guard()
		var r := randf()
		if r < g.y:
			# 패링: 공격이 들어오기 직전에 막기를 누른다
			_ai_guard_delay = maxf(other._windup_timer - 0.1, 0.0)
			return
		if r < g.y + g.x:
			_ai_guard_delay = 0.0
			return
		if _dash_cd <= 0.0 and randf() < GameState.ai_tuning().y * 0.6:
			var away: Vector3 = global_position - other.global_position
			away.y = 0.0
			var side := away.cross(Vector3.UP).normalized() * (1.0 if randf() < 0.5 else -1.0)
			start_dash((side + away.normalized() * 0.5).normalized())
		return


# ---------------------------------------------------------------------------
# 비주얼
# ---------------------------------------------------------------------------

func _process(delta: float) -> void:
	if rig == null:
		return
	var t := Time.get_ticks_msec() / 1000.0

	if arena and arena.camera:
		var xf := hp_bar.global_transform
		xf.basis = arena.camera.global_transform.basis
		hp_bar.global_transform = xf

	leader_marker.visible = is_leader and alive
	if leader_marker.visible:
		leader_marker.rotate_y(delta * 2.0)
		leader_marker.position.y = 2.65 + sin(t * 3.0) * 0.06

	_flash = maxf(_flash - delta * 8.0, 0.0)
	for m: StandardMaterial3D in _flash_mats:
		m.emission_energy_multiplier = _flash * 2.5

	# 오라: 기본 < 연속 처치 < 야간, 처치 직후 펄스
	_aura_boost = maxf(_aura_boost - delta * 0.6, 0.0)
	var s := float(mini(streak, 4))
	var energy := 0.7 + 0.35 * s + (1.3 if _night else 0.0) + _aura_boost * 2.5
	if is_player:
		energy += 0.4
	var ac := team_color()
	_aura_mat.albedo_color = Color(ac.r * energy, ac.g * energy, ac.b * energy, 1.0)
	var base_scale := 1.2 if is_player else 1.0
	var k := base_scale + 0.1 * s + 0.4 * _aura_boost + 0.04 * sin(t * 5.0)
	aura_ring.scale = Vector3(k, 1.0, k)
	aura_ring.visible = alive

	for m: StandardMaterial3D in _weapon_mats:
		m.emission_energy_multiplier = (1.8 if _night else 0.2) + 0.3 * s + _aura_boost

	# 리스폰 무적 깜빡임
	rig.visible = not (alive and _blink_timer > 0.0 and fmod(t, 0.16) > 0.1)

	_animate_body(delta)

	# 맞은 순간 부들부들 떨림
	if _freeze > 0.0 and _flash > 0.3:
		rig.position.x = randf_range(-0.06, 0.06)
		rig.position.z = randf_range(-0.06, 0.06)
	else:
		rig.position.x = 0.0
		rig.position.z = 0.0
	# 경직 중: 고개 숙인 채 휘청
	if _stun > 0.0 and alive and (_react_tween == null or not _react_tween.is_running()):
		rig.rotation.z = sin(t * 30.0) * 0.06
	elif alive:
		rig.rotation.z = 0.0

	# 전조 / 타격 플래시
	if _strike_flash > 0.0:
		_strike_flash -= delta
		_tele_mat.albedo_color = Color(1.0, 1.0, 0.9, 0.7 * clampf(_strike_flash / 0.1, 0.0, 1.0))
		if _strike_flash <= 0.0 and _pending == Action.NONE:
			telegraph_zone.visible = false
	elif _pending != Action.NONE:
		var p := 1.0 - clampf(_windup_timer / maxf(_windup_total, 0.001), 0.0, 1.0)
		var c := Color(1.0, 0.85, 0.35) if is_player else Color(1.0, 0.22, 0.1)
		c.a = lerpf(0.15, 0.6, p)
		_tele_mat.albedo_color = c


## 걷기: 팔다리 흔들기 + 통통 튀기. 공격 중에는 오른팔을 앞으로.
func _animate_body(delta: float) -> void:
	if _leg_l == null:
		return
	var spd := Vector2(velocity.x, velocity.z).length()
	var moving := alive and spd > 0.4
	if moving:
		_anim_phase += delta * (7.0 + spd * 0.8)
	var amp := 0.6 if moving else 0.0
	var sw := sin(_anim_phase) * amp
	var f := minf(1.0, delta * 16.0)
	_leg_l.rotation.x = lerpf(_leg_l.rotation.x, sw, f)
	_leg_r.rotation.x = lerpf(_leg_r.rotation.x, -sw, f)
	_arm_l.rotation.x = lerpf(_arm_l.rotation.x, -sw * 0.8, f)
	var arm_target := sw * 0.8
	if _pending != Action.NONE or (_swing_tween != null and _swing_tween.is_running()) or _skill_timer > 0.0 or _special_timer > 0.0:
		arm_target = 1.4
	if guarding:
		arm_target = 1.2
	_arm_r.rotation.x = lerpf(_arm_r.rotation.x, arm_target, minf(1.0, delta * 20.0))
	if _pending == Action.GRAB or guarding:
		_arm_l.rotation.x = lerpf(_arm_l.rotation.x, 1.4 if _pending == Action.GRAB else 1.0, minf(1.0, delta * 25.0))
	# 장난감처럼 뻣뻣하게 깡총깡총 + 좌우로 뒤뚱
	_body_root.position.y = absf(sin(_anim_phase)) * 0.1 if moving else 0.0
	var rock := sin(_anim_phase) * 0.05 if moving else 0.0
	_body_root.rotation.z = lerpf(_body_root.rotation.z, rock, f)
	if _cape:
		var lift := clampf(spd * 0.08, 0.0, 0.7) + sin(_anim_phase * 0.5) * 0.05
		_cape.rotation.x = lerpf(_cape.rotation.x, -lift, minf(1.0, delta * 6.0))


func _show_telegraph(line: bool) -> void:
	_strike_flash = 0.0
	_tele_sector.visible = not line
	_tele_line.visible = line
	telegraph_zone.visible = true


func _update_hp_bar() -> void:
	if _hp_fill == null:
		return
	var ratio := clampf(hp / maxf(max_hp(), 1.0), 0.0, 1.0)
	_hp_fill.scale = Vector3(maxf(ratio, 0.001), 1.0, 1.0)
	_hp_fill.position.x = -0.5 * (1.0 - ratio)


static func _mat(color: Color, roughness: float = 0.85) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = roughness
	return m


static func _unshaded(color: Color) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.albedo_color = color
	if color.a < 1.0:
		m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.cull_mode = BaseMaterial3D.CULL_DISABLED
	return m


## 피격 플래시용: 흰 발광을 0에서 시작
func _flashable(color: Color) -> StandardMaterial3D:
	var m := _mat(color)
	m.emission_enabled = true
	m.emission = Color.WHITE
	m.emission_energy_multiplier = 0.0
	_flash_mats.append(m)
	return m


static func _mesh(parent: Node3D, mesh: Mesh, mat: Material, pos: Vector3, node_name: String = "") -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	if node_name != "":
		mi.name = node_name
	mi.mesh = mesh
	mi.material_override = mat
	mi.position = pos
	parent.add_child(mi)
	return mi


static func _box(size: Vector3) -> BoxMesh:
	var b := BoxMesh.new()
	b.size = size
	return b


## 어깨/엉덩이를 축으로 도는 팔다리. 메시는 축 아래로 매달린다.
static func _limb(parent: Node3D, pivot_pos: Vector3, size: Vector3, mat: Material, end_mat: Material = null) -> Node3D:
	var pivot := Node3D.new()
	pivot.position = pivot_pos
	parent.add_child(pivot)
	_part(pivot, size, mat, Vector3(0.0, -size.y * 0.5 + 0.03, 0.0))
	if end_mat:
		var e := Vector3(size.x * 1.02, minf(size.x, 0.16), size.z * 1.02)
		_part(pivot, e, end_mat, Vector3(0.0, -size.y + 0.03 + e.y * 0.5, 0.0), false)
	return pivot


## 블록. outline = true면 검은 외곽선(살짝 큰 복제 박스를 뒷면만 그림)도 붙인다.
static func _part(parent: Node3D, size: Vector3, mat: Material, pos: Vector3, outline: bool = false) -> MeshInstance3D:
	var mi := _mesh(parent, _box(size), mat, pos)
	if outline:
		var o := MeshInstance3D.new()
		o.mesh = mi.mesh
		o.material_override = _outline_material()
		o.scale = Vector3((size.x + OUTLINE_W * 2.0) / size.x, (size.y + OUTLINE_W * 2.0) / size.y, (size.z + OUTLINE_W * 2.0) / size.z)
		o.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		mi.add_child(o)
	return mi


static func _outline_material() -> StandardMaterial3D:
	if _outline_mat == null:
		var m := StandardMaterial3D.new()
		m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		m.albedo_color = Color(0.07, 0.05, 0.07)
		m.cull_mode = BaseMaterial3D.CULL_FRONT
		_outline_mat = m
	return _outline_mat


## 도트 그림을 붙이는 판(얼굴·옷 앞면). -Z를 향한다.
func _decal(parent: Node3D, tex: Texture2D, size: Vector2, pos: Vector3) -> MeshInstance3D:
	var q := QuadMesh.new()
	q.size = size
	var m := StandardMaterial3D.new()
	m.albedo_texture = tex
	m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
	m.roughness = 0.85
	m.emission_enabled = true
	m.emission = Color.WHITE
	m.emission_energy_multiplier = 0.0
	_flash_mats.append(m)
	var mi := _mesh(parent, q, m, pos)
	mi.rotation.y = PI
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return mi


func _add_visual(n: Node) -> void:

	add_child(n)
	_visual_roots.append(n)


func _build_visuals() -> void:
	# 옛 부품을 움직이던 Tween은 먼저 멈춘다(꾸미기 화면에서 외형을 연달아 바꿀 때)
	for tw: Tween in [_swing_tween, _pose_tween, _react_tween]:
		if tw:
			tw.kill()
	for n: Node in _visual_roots:
		if is_instance_valid(n):
			remove_child(n)
			n.queue_free()
	_visual_roots.clear()
	_flash_mats.clear()
	_weapon_mats.clear()
	_leg_l = null
	_cape = null

	rig = Node3D.new()
	rig.name = "Rig"
	_add_visual(rig)
	if data.model_scene:
		rig.add_child(data.model_scene.instantiate())
	else:
		_build_voxel_body()

	weapon_node = _build_weapon()
	rig.add_child(weapon_node)
	_weapon_base_pos = weapon_node.position

	telegraph_zone = _build_telegraph()
	rig.add_child(telegraph_zone)

	# 막기 표시: 몸 앞의 반투명 방패막
	var gq := BoxMesh.new()
	gq.size = Vector3(1.0, 1.1, 0.06)
	_guard_mat = StandardMaterial3D.new()
	_guard_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_guard_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_guard_mat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	_guard_mat.albedo_color = Color(0.5, 0.7, 1.0, 0.4)
	_guard_fx = MeshInstance3D.new()
	_guard_fx.mesh = gq
	_guard_fx.material_override = _guard_mat
	_guard_fx.position = Vector3(0.0, 0.8, -0.62)
	_guard_fx.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_guard_fx.visible = false
	rig.add_child(_guard_fx)

	# 발밑 오라: 부드러운 빛 링(가산 합성)
	var disc := PlaneMesh.new()
	disc.size = Vector2(1.7, 1.7)
	_aura_mat = StandardMaterial3D.new()
	_aura_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_aura_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_aura_mat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	_aura_mat.albedo_texture = PixelTex.ring_glow()
	_aura_mat.albedo_color = team_color()
	aura_ring = MeshInstance3D.new()
	aura_ring.name = "AuraRing"
	aura_ring.mesh = disc
	aura_ring.material_override = _aura_mat
	aura_ring.position.y = 0.03
	aura_ring.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_add_visual(aura_ring)

	# 체력바 (카메라를 향하도록 _process에서 회전)
	hp_bar = Node3D.new()
	hp_bar.name = "HPBar"
	hp_bar.position.y = 2.0
	_add_visual(hp_bar)
	var bg_quad := QuadMesh.new()
	bg_quad.size = Vector2(1.0, 0.14)
	var bg_mat := _unshaded(Color(0.05, 0.05, 0.05, 0.85))
	bg_mat.no_depth_test = true
	bg_mat.render_priority = 1
	var hp_bg := _mesh(hp_bar, bg_quad, bg_mat, Vector3.ZERO)
	hp_bg.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var fill_quad := QuadMesh.new()
	fill_quad.size = Vector2(0.92, 0.08)
	var fill_mat := _unshaded(Color(0.35, 0.95, 0.4) if is_player else (Color(0.4, 0.75, 1.0) if team == 0 else Color(0.95, 0.35, 0.25)))
	fill_mat.no_depth_test = true
	fill_mat.render_priority = 2
	_hp_fill = _mesh(hp_bar, fill_quad, fill_mat, Vector3(0.0, 0.0, 0.002))
	_hp_fill.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

	name_label = Label3D.new()
	name_label.name = "NameLabel"
	name_label.text = data.display_name
	name_label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	name_label.no_depth_test = true
	name_label.font_size = 36
	name_label.outline_size = 10
	name_label.pixel_size = 0.006
	name_label.modulate = team_color().lerp(Color.WHITE, 0.45)
	name_label.position.y = 2.25
	_add_visual(name_label)

	# 1위 왕관 (블록)
	leader_marker = Node3D.new()
	leader_marker.name = "LeaderMarker"
	leader_marker.position.y = 2.65
	_add_visual(leader_marker)
	var gold := _mat(Color(1.0, 0.8, 0.2), 0.3)
	gold.metallic = 0.7
	gold.emission_enabled = true
	gold.emission = Color(1.0, 0.7, 0.1)
	gold.emission_energy_multiplier = 1.5
	_mesh(leader_marker, _box(Vector3(0.5, 0.14, 0.5)), gold, Vector3.ZERO)
	for i in 4:
		var a := TAU * float(i) / 4.0
		_mesh(leader_marker, _box(Vector3(0.1, 0.18, 0.1)), gold, Vector3(cos(a) * 0.2, 0.15, sin(a) * 0.2))
	leader_marker.visible = false


## 블록 캐릭터(약 3등신): 상자마다 스킨 아틀라스(PixelTex.skin) 그림을 붙인다.
## 머리 위에는 조금 큰 머리카락 덧층(투명 바탕)을 씌워 앞머리·옆머리 모양을 낸다. -Z가 앞.
func _build_voxel_body() -> void:
	var look := Appearance.sanitize(data.look)
	var tex := PixelTex.skin(look)
	var body_m := _skin_material(tex, false)
	var hair_m := _skin_material(tex, true)

	_body_root = Node3D.new()
	_body_root.name = "Body"
	rig.add_child(_body_root)

	_leg_l = _limb_pivot(Vector3(-0.125, 0.4375, 0.0))
	_skin_box(_leg_l, Vector3i(8, 14, 8), Vector2i(0, 32), body_m, Vector3(0.0, -0.21875, 0.0))
	_leg_r = _limb_pivot(Vector3(0.125, 0.4375, 0.0))
	_skin_box(_leg_r, Vector3i(8, 14, 8), Vector2i(0, 32), body_m, Vector3(0.0, -0.21875, 0.0))

	var torso := _skin_box(_body_root, Vector3i(16, 16, 8), Vector2i(32, 32), body_m, Vector3(0.0, 0.6875, 0.0))
	torso.name = "BodyMesh"

	_arm_l = _limb_pivot(Vector3(-0.34375, 0.9, 0.0))
	_skin_box(_arm_l, Vector3i(6, 16, 6), Vector2i(80, 32), body_m, Vector3(0.0, -0.22, 0.0))
	_arm_r = _limb_pivot(Vector3(0.34375, 0.9, 0.0))
	_skin_box(_arm_r, Vector3i(6, 16, 6), Vector2i(80, 32), body_m, Vector3(0.0, -0.22, 0.0))

	var head := Node3D.new()
	head.name = "HeadMesh"
	head.position.y = 1.1875
	_body_root.add_child(head)
	_skin_box(head, Vector3i(16, 16, 16), Vector2i(0, 0), body_m, Vector3.ZERO)
	var hair_over := _skin_box(head, Vector3i(16, 16, 16), Vector2i(64, 0), hair_m, Vector3.ZERO)
	hair_over.scale = Vector3.ONE * (17.0 / 16.0)
	_build_extras(head, look)


## 꾸미기 3D 부품: 올린 머리·묶은 머리, 모자, 등 장식.
func _build_extras(head: Node3D, look: Dictionary) -> void:
	var hair := _plastic(look["hair_color"])
	var trim := _plastic(look["trim"])
	var aura_m := _plastic(data.aura_color)
	var hat: String = look["hat"]
	var big_hat := hat == "gat" or hat == "helmet" or hat == "gwanmo"

	match look["hair"]:
		"bun":
			if not big_hat:
				_part(head, Vector3(0.2, 0.16, 0.2), hair, Vector3(0.0, 0.33, 0.06))
				_part(head, Vector3(0.22, 0.04, 0.22), trim, Vector3(0.0, 0.27, 0.06))
				_part(head, Vector3(0.36, 0.035, 0.035), aura_m, Vector3(0.0, 0.34, 0.06))
		"ponytail":
			_part(head, Vector3(0.1, 0.08, 0.06), trim, Vector3(0.0, 0.06, 0.29))
			var tail := _part(head, Vector3(0.14, 0.36, 0.1), hair, Vector3(0.0, -0.14, 0.32))
			tail.rotation.x = 0.15

	var crest := Node3D.new()
	crest.name = "CrestMesh"
	crest.position.y = -0.01
	crest.scale = Vector3(1.05, 1.0, 1.05)
	head.add_child(crest)
	match hat:
		"gat":
			var gat := _plastic(Color(0.08, 0.08, 0.09))
			_mesh(crest, _cyl_mesh(0.44, 0.03, 40), gat, Vector3(0.0, 0.3, 0.0))
			_mesh(crest, _cyl_mesh(0.17, 0.22, 28, 0.15), gat, Vector3(0.0, 0.41, 0.0))
			_mesh(crest, _cyl_mesh(0.175, 0.04, 28), trim, Vector3(0.0, 0.32, 0.0))
		"helmet":
			var metal := _plastic((look["trim"] as Color).lerp(Color(0.65, 0.65, 0.7), 0.5))
			metal.metallic = 0.4
			_part(crest, Vector3(0.58, 0.16, 0.56), metal, Vector3(0.0, 0.25, 0.0))
			_part(crest, Vector3(0.6, 0.05, 0.58), metal, Vector3(0.0, 0.16, 0.0))
			_part(crest, Vector3(0.06, 0.2, 0.26), aura_m, Vector3(0.0, 0.43, 0.0))
		"gwanmo":
			_part(crest, Vector3(0.36, 0.24, 0.34), trim, Vector3(0.0, 0.37, 0.04))
			_part(crest, Vector3(0.26, 0.06, 0.03), trim, Vector3(0.31, 0.37, 0.15))
			_part(crest, Vector3(0.26, 0.06, 0.03), trim, Vector3(-0.31, 0.37, 0.15))
		"band":
			_part(head, Vector3(0.555, 0.05, 0.555), trim, Vector3(0.0, 0.16, 0.0))
			var tie := _part(head, Vector3(0.05, 0.2, 0.02), trim, Vector3(0.07, 0.07, 0.29))
			tie.rotation.z = 0.3
		"flower":
			var petal := _plastic(Color(1.0, 0.6, 0.75))
			var c := Vector3(0.24, 0.17, -0.1)
			for o: Vector3 in [Vector3(0, 0.06, 0), Vector3(0, -0.06, 0), Vector3(0, 0, 0.06), Vector3(0, 0, -0.06)]:
				_part(head, Vector3(0.05, 0.07, 0.07), petal, c + o)
			_part(head, Vector3(0.06, 0.05, 0.05), _plastic(Color(1.0, 0.85, 0.3)), c + Vector3(0.01, 0.0, 0.0))

	_cape = null
	match look["back"]:
		"cape":
			_cape = Node3D.new()
			_cape.position = Vector3(0.0, 0.96, 0.15)
			_body_root.add_child(_cape)
			_part(_cape, Vector3(0.46, 0.74, 0.03), trim, Vector3(0.0, -0.37, 0.0))
			_part(_cape, Vector3(0.5, 0.06, 0.05), aura_m, Vector3(0.0, -0.02, 0.0))
		"banner":
			var wood := _plastic(Color(0.45, 0.28, 0.15))
			_part(_body_root, Vector3(0.04, 1.3, 0.04), wood, Vector3(0.16, 1.05, 0.2))
			_part(_body_root, Vector3(0.02, 0.36, 0.42), aura_m, Vector3(0.16, 1.5, 0.43))
			_part(_body_root, Vector3(0.025, 0.06, 0.42), trim, Vector3(0.16, 1.35, 0.43))


func _limb_pivot(pos: Vector3) -> Node3D:
	var p := Node3D.new()
	p.position = pos
	_body_root.add_child(p)
	return p


## 스킨 재질. overlay = 머리카락 덧층(투명 픽셀은 잘라낸다).
func _skin_material(tex: Texture2D, overlay: bool) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_texture = tex
	m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST_WITH_MIPMAPS
	m.roughness = 0.8
	if overlay:
		m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA_SCISSOR
		m.alpha_scissor_threshold = 0.5
		m.cull_mode = BaseMaterial3D.CULL_DISABLED
	m.emission_enabled = true
	m.emission = Color.WHITE
	m.emission_energy_multiplier = 0.0
	_flash_mats.append(m)
	return m


static var _skin_box_cache := {}

## 픽셀 크기 상자. 아틀라스 (origin)에 펼친 그림을 면마다 붙인다(PixelTex.box_regions 배치).
func _skin_box(parent: Node3D, px: Vector3i, origin: Vector2i, mat: Material, pos: Vector3) -> MeshInstance3D:
	var key := "%s_%s" % [px, origin]
	if not _skin_box_cache.has(key):
		var hx := px.x / 64.0
		var hy := px.y / 64.0
		var hz := px.z / 64.0
		var rg := PixelTex.box_regions(origin.x, origin.y, px.x, px.y, px.z)
		# [왼쪽 위, 오른쪽 위, 오른쪽 아래, 왼쪽 아래] (바깥에서 본 모서리), 법선, 그림 영역
		var faces := [
			[Vector3(hx, hy, -hz), Vector3(-hx, hy, -hz), Vector3(-hx, -hy, -hz), Vector3(hx, -hy, -hz), Vector3(0, 0, -1), rg["front"]],
			[Vector3(-hx, hy, hz), Vector3(hx, hy, hz), Vector3(hx, -hy, hz), Vector3(-hx, -hy, hz), Vector3(0, 0, 1), rg["back"]],
			[Vector3(hx, hy, hz), Vector3(hx, hy, -hz), Vector3(hx, -hy, -hz), Vector3(hx, -hy, hz), Vector3(1, 0, 0), rg["px"]],
			[Vector3(-hx, hy, -hz), Vector3(-hx, hy, hz), Vector3(-hx, -hy, hz), Vector3(-hx, -hy, -hz), Vector3(-1, 0, 0), rg["nx"]],
			[Vector3(hx, hy, hz), Vector3(-hx, hy, hz), Vector3(-hx, hy, -hz), Vector3(hx, hy, -hz), Vector3(0, 1, 0), rg["top"]],
			[Vector3(hx, -hy, -hz), Vector3(-hx, -hy, -hz), Vector3(-hx, -hy, hz), Vector3(hx, -hy, hz), Vector3(0, -1, 0), rg["bottom"]],
		]
		var st := SurfaceTool.new()
		st.begin(Mesh.PRIMITIVE_TRIANGLES)
		for fc: Array in faces:
			var r: Rect2i = fc[5]
			var u0 := r.position.x / 128.0
			var u1 := r.end.x / 128.0
			var v0 := r.position.y / 128.0
			var v1 := r.end.y / 128.0
			var corners := [fc[0], fc[1], fc[2], fc[3]]
			var uvs := [Vector2(u0, v0), Vector2(u1, v0), Vector2(u1, v1), Vector2(u0, v1)]
			# Godot는 시계 방향이 앞면: 왼위 → 오른위 → 오른아래, 왼위 → 오른아래 → 왼아래
			for i: int in [0, 1, 2, 0, 2, 3]:
				st.set_normal(fc[4])
				st.set_uv(uvs[i])
				st.add_vertex(corners[i])
		_skin_box_cache[key] = st.commit()
	return _mesh(parent, _skin_box_cache[key], mat, pos)


## 모서리가 둥근 상자. 각 면을 격자로 나눈 뒤 안쪽 상자 + 반지름으로 밀어낸다(같은 크기는 캐시).
static func _rbox(size: Vector3, r: float, seg: int = 4) -> ArrayMesh:
	var key := "%s_%s_%d" % [size, r, seg]
	if _rbox_cache.has(key):
		return _rbox_cache[key]
	var half := size * 0.5
	var inner := half - Vector3(r, r, r)
	var n := seg * 2 + 2
	# [법선, U, V]  (U x V = 법선)
	var faces := [
		[Vector3.RIGHT, Vector3(0, 0, -1), Vector3.UP], [Vector3.LEFT, Vector3(0, 0, 1), Vector3.UP],
		[Vector3.UP, Vector3.RIGHT, Vector3(0, 0, -1)], [Vector3.DOWN, Vector3.RIGHT, Vector3(0, 0, 1)],
		[Vector3.BACK, Vector3.RIGHT, Vector3.UP], [Vector3.FORWARD, Vector3.LEFT, Vector3.UP],
	]
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for f: Array in faces:
		var fn: Vector3 = f[0]
		var fu: Vector3 = f[1]
		var fv: Vector3 = f[2]
		var pos := []
		var nor := []
		for j in n:
			for i in n:
				var a := -1.0 + 2.0 * float(i) / float(n - 1)
				var b := -1.0 + 2.0 * float(j) / float(n - 1)
				var q: Vector3 = (fn + fu * a + fv * b) * half
				var c: Vector3 = q.clamp(-inner, inner)
				var d: Vector3 = q - c
				var nn: Vector3 = d.normalized() if d.length() > 0.00001 else fn
				pos.append(c + nn * r)
				nor.append(nn)
		for j in n - 1:
			for i in n - 1:
				var i00 := j * n + i
				var i10 := i00 + 1
				var i01 := i00 + n
				var i11 := i01 + 1
				# Godot 앞면 = 시계 방향
				for k: int in [i00, i11, i10, i00, i01, i11]:
					st.set_normal(nor[k])
					st.add_vertex(pos[k])
	var mesh := st.commit()
	_rbox_cache[key] = mesh
	return mesh


func _plastic(c: Color, flash: bool = false) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.roughness = 0.75
	# 직접 만든 메시(둥근 상자)의 감김 방향과 상관없이 보이도록
	m.cull_mode = BaseMaterial3D.CULL_DISABLED
	if flash:
		m.emission_enabled = true
		m.emission = Color.WHITE
		m.emission_energy_multiplier = 0.0
		_flash_mats.append(m)
	return m


static func _cyl_mesh(r: float, h: float, segs: int = 24, top_r: float = -1.0) -> CylinderMesh:
	var c := CylinderMesh.new()
	c.bottom_radius = r
	c.top_radius = r if top_r < 0.0 else top_r
	c.height = h
	c.radial_segments = segs
	c.rings = 1
	return c


## 원통 앞쪽(-Z 중심)을 감싸는 호 모양 판: 몸통 옷 인쇄용.
static func _arc_mesh(r: float, h: float, arc: float, segs: int) -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for i in segs:
		var t0 := PI - arc * 0.5 + arc * float(i) / float(segs)
		var t1 := PI - arc * 0.5 + arc * float(i + 1) / float(segs)
		var u0 := float(i) / float(segs)
		var u1 := float(i + 1) / float(segs)
		var n0 := Vector3(sin(t0), 0.0, cos(t0))
		var n1 := Vector3(sin(t1), 0.0, cos(t1))
		var quad := [[n0, u0, 0.0], [n1, u1, 0.0], [n1, u1, 1.0], [n0, u0, 0.0], [n1, u1, 1.0], [n0, u0, 1.0]]
		for q: Array in quad:
			var n: Vector3 = q[0]
			var v: float = q[2]
			st.set_normal(n)
			st.set_uv(Vector2(q[1], v))
			st.add_vertex(n * r + Vector3(0.0, h * 0.5 - v * h, 0.0))
	return st.commit()


## 무기 길이 = 사거리. -Z가 앞. 오른손 위치에 붙는다.
func _build_weapon() -> Node3D:
	var pivot := Node3D.new()
	pivot.name = "WeaponNode"
	pivot.position = Vector3(0.34, 0.48, -0.12)
	var blade := _mat(Color(0.85, 0.87, 0.9), 0.25)
	blade.metallic = 0.7
	blade.emission_enabled = true
	blade.emission = data.aura_color
	_weapon_mats.append(blade)
	var grip := _mat(data.trim_color.darkened(0.2))
	var wood_m := _mat(Color(0.45, 0.28, 0.15))
	match data.weapon_kind:
		"spear":
			pivot.position = Vector3(0.34, 0.56, 0.3)
			_part(pivot, Vector3(0.07, 0.07, 2.6), wood_m, Vector3(0.0, 0.0, -0.9))
			var tip := _part(pivot, Vector3(0.2, 0.04, 0.2), blade, Vector3(0.0, 0.0, -2.28))
			tip.rotation.y = PI * 0.25
			_part(pivot, Vector3(0.06, 0.04, 0.3), blade, Vector3(0.0, 0.0, -2.45))
			_part(pivot, Vector3(0.14, 0.14, 0.1), _mat(Color(0.85, 0.1, 0.1)), Vector3(0.0, 0.0, -2.1))  # 붉은 술
		"twin_blade":
			_part(pivot, Vector3(0.06, 0.06, 0.22), grip, Vector3(0.0, 0.0, 0.05))
			_part(pivot, Vector3(0.1, 0.04, 0.8), blade, Vector3(0.0, 0.0, -0.45))
			_part(pivot, Vector3(0.06, 0.06, 0.22), grip, Vector3(-0.84, 0.0, 0.05))
			_part(pivot, Vector3(0.1, 0.04, 0.8), blade, Vector3(-0.84, 0.0, -0.45))
		"fan":
			# 펼친 부채: 살 7개가 앞으로 반원을 이룬다
			var paper := _mat(data.aura_color.lerp(Color(0.95, 0.93, 0.85), 0.55))
			paper.emission_enabled = true
			paper.emission = data.aura_color
			_weapon_mats.append(paper)
			_part(pivot, Vector3(0.08, 0.08, 0.2), wood_m, Vector3(0.0, 0.0, 0.05))
			for i in 7:
				var a := lerpf(-1.1, 1.1, float(i) / 6.0)
				var slat := _part(pivot, Vector3(0.16, 0.03, 0.75), paper, Vector3(sin(a) * 0.42, 0.0, -cos(a) * 0.42))
				slat.rotation.y = -a
		_:  # greatsword
			_part(pivot, Vector3(0.08, 0.08, 0.34), grip, Vector3(0.0, 0.0, 0.08))
			_part(pivot, Vector3(0.38, 0.08, 0.08), _mat(Color(0.75, 0.6, 0.2)), Vector3(0.0, 0.0, -0.1))
			_part(pivot, Vector3(0.24, 0.06, 1.5), blade, Vector3(0.0, 0.0, -0.88))
			_part(pivot, Vector3(0.12, 0.065, 0.2), blade, Vector3(0.0, 0.0, -1.7))
	return pivot


func _build_telegraph() -> Node3D:
	var zone := Node3D.new()
	zone.name = "TelegraphZone"
	zone.position.y = 0.04
	_tele_mat = _unshaded(Color(1.0, 0.2, 0.1, 0.3))
	_tele_sector = _mesh(zone, _sector_mesh(data.attack_range + BODY_RADIUS, data.attack_arc_deg), _tele_mat, Vector3.ZERO)
	_tele_sector.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var plane := PlaneMesh.new()
	plane.size = Vector2(BODY_RADIUS * 2.5, data.skill_range)
	_tele_line = _mesh(zone, plane, _tele_mat, Vector3(0.0, 0.0, -data.skill_range * 0.5))
	_tele_line.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	zone.visible = false
	return zone


## XZ 평면 부채꼴, -Z 방향 중심.
static func _sector_mesh(radius: float, arc_deg: float, segs: int = 28) -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var half := deg_to_rad(arc_deg) * 0.5
	for i in segs:
		var a0 := -half + 2.0 * half * float(i) / float(segs)
		var a1 := -half + 2.0 * half * float(i + 1) / float(segs)
		st.set_normal(Vector3.UP)
		st.add_vertex(Vector3.ZERO)
		st.add_vertex(Vector3(sin(a0) * radius, 0.0, -cos(a0) * radius))
		st.add_vertex(Vector3(sin(a1) * radius, 0.0, -cos(a1) * radius))
	return st.commit()


# --- 무기 휘두르기 Tween ---

func _kill_swing() -> void:
	if _swing_tween and _swing_tween.is_valid():
		_swing_tween.kill()


## 몸 비틀기: 전조 때 뒤로 젖혔다가 휘두를 때 반대로.
func _pose(twist: float, t: float, back_after: float = -1.0) -> void:
	if _body_root == null:
		return
	if _pose_tween:
		_pose_tween.kill()
	_pose_tween = create_tween()
	_pose_tween.tween_property(_body_root, "rotation:y", twist, t).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
	if back_after >= 0.0:
		_pose_tween.tween_property(_body_root, "rotation:y", 0.0, back_after)


func _weapon_windup(t: float) -> void:
	_kill_swing()
	_pose((0.5 if data.weapon_kind != "spear" else 0.25) * _swing_dir, t)
	_swing_tween = create_tween()
	match data.weapon_kind:
		"spear":
			_swing_tween.tween_property(weapon_node, "position:z", _weapon_base_pos.z + 0.45, t)
		"greatsword":
			_swing_tween.tween_property(weapon_node, "rotation:y", -1.3 * _swing_dir, t)
		_:
			_swing_tween.tween_property(weapon_node, "rotation:y", -1.0 * _swing_dir, t)


func _weapon_swing() -> void:
	_kill_swing()
	if data.weapon_kind == "spear":
		_pose(-0.2, 0.06, 0.2)
	else:
		_pose(-0.6 * _swing_dir, 0.09, 0.25)
	_swing_tween = create_tween()
	match data.weapon_kind:
		"spear":
			_swing_tween.tween_property(weapon_node, "position:z", _weapon_base_pos.z - 1.0, 0.07)
			_swing_tween.tween_property(weapon_node, "position:z", _weapon_base_pos.z, 0.18)
		"greatsword":
			_swing_tween.tween_property(weapon_node, "rotation:y", 1.4 * _swing_dir, 0.11).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
			_swing_tween.tween_property(weapon_node, "rotation:y", 0.0, 0.25)
		_:
			_swing_tween.tween_property(weapon_node, "rotation:y", 1.1 * _swing_dir, 0.07)
			_swing_tween.tween_property(weapon_node, "rotation:y", 0.0, 0.14)


func _weapon_reset() -> void:
	_kill_swing()
	_pose(0.0, 0.1)
	if weapon_node:
		weapon_node.position = _weapon_base_pos
		weapon_node.rotation = Vector3.ZERO
