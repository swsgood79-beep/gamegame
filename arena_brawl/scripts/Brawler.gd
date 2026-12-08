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

const BODY_RADIUS := 0.45
const RESPAWN_DELAY := 2.0
const RESPAWN_INVULN := 1.6
const KO_HEAL_RATIO := 0.25
const SKILL_DASH_TIME := 0.2
const WINDUP_MOVE_MULT := 0.3
const KNOCKBACK_DECAY := 28.0

enum Action { NONE, ATTACK, SKILL }

@export var data: FighterData
@export var is_player := false

var arena: ArenaController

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
	hp = data.max_hp
	_update_hp_bar()


## 로비 등에서 데이터를 바꾼 뒤 호출하면 외형·스탯을 다시 만든다.
func apply_data(new_data: FighterData) -> void:
	data = new_data
	hp = minf(hp, data.max_hp)
	_build_visuals()
	_update_hp_bar()


# ---------------------------------------------------------------------------
# 물리 / 입력
# ---------------------------------------------------------------------------

func _physics_process(delta: float) -> void:
	if arena == null:
		return
	_attack_cd = maxf(_attack_cd - delta, 0.0)
	_skill_cd = maxf(_skill_cd - delta, 0.0)
	_dash_cd = maxf(_dash_cd - delta, 0.0)
	_invuln = maxf(_invuln - delta, 0.0)
	_blink_timer = maxf(_blink_timer - delta, 0.0)

	if not alive:
		if arena.match_running:
			_respawn_timer -= delta
			if _respawn_timer <= 0.0:
				respawn(arena.respawn_position())
		return

	if not arena.match_running:
		velocity = Vector3.ZERO
		_cancel_action()
		return

	var move_dir: Vector3 = _player_input(delta) if is_player else _ai_update(delta)

	var vel := Vector3.ZERO
	if _dash_timer > 0.0:
		vel = _dash_dir * data.dash_speed
		_dash_timer -= delta
	elif _skill_timer > 0.0:
		vel = facing * (data.skill_range / SKILL_DASH_TIME)
		_skill_timer -= delta
		_skill_sweep()
	else:
		var spd := data.move_speed
		if _pending != Action.NONE:
			spd *= WINDUP_MOVE_MULT
		vel = move_dir * spd
		# 전조 중에는 방향 고정(표시된 범위 그대로 맞도록)
		if is_player and _pending == Action.NONE and move_dir.length_squared() > 0.01:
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


func _player_input(delta: float) -> Vector3:
	var v := Input.get_vector("move_left", "move_right", "move_up", "move_down")
	var dir := Vector3(v.x, 0.0, v.y)
	if Input.is_action_just_pressed("dash"):
		start_dash(dir)
	if Input.is_action_just_pressed("skill"):
		start_skill()
	if Input.is_action_just_pressed("attack"):
		_attack_buffer = 0.18
	if _attack_buffer > 0.0:
		_attack_buffer -= delta
		if start_attack():
			_attack_buffer = 0.0
	return dir


func _can_act() -> bool:
	return alive and _pending == Action.NONE and _dash_timer <= 0.0 and _skill_timer <= 0.0


func start_attack() -> bool:
	if not _can_act() or _attack_cd > 0.0:
		return false
	_aim_assist(data.attack_range + 1.0)
	_pending = Action.ATTACK
	_windup_total = data.windup_time
	_windup_timer = _windup_total
	_show_telegraph(false)
	_weapon_windup(_windup_total)
	return true


func start_skill() -> bool:
	if not _can_act() or _skill_cd > 0.0:
		return false
	_aim_assist(data.skill_range + 1.0)
	_pending = Action.SKILL
	_windup_total = data.skill_windup
	_windup_timer = _windup_total
	_show_telegraph(true)
	_weapon_windup(_windup_total)
	return true


func start_dash(dir: Vector3) -> bool:
	if not alive or _dash_cd > 0.0 or _dash_timer > 0.0 or _skill_timer > 0.0:
		return false
	if dir.length_squared() < 0.01:
		dir = facing
	_cancel_action()
	_dash_dir = dir.normalized()
	facing = _dash_dir
	_dash_timer = data.dash_time
	_dash_cd = data.dash_cooldown
	_invuln = maxf(_invuln, data.dash_time + 0.05)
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
		_attack_cd = data.attack_interval
		_perform_strike()
	elif act == Action.SKILL:
		_skill_cd = data.skill_cooldown
		_skill_timer = SKILL_DASH_TIME
		_skill_hit.clear()
		_invuln = maxf(_invuln, SKILL_DASH_TIME * 0.5)
		telegraph_zone.visible = false
		_weapon_swing()


## 전방 부채꼴(거리 attack_range, 각도 attack_arc_deg) 안의 적에게 apply_hit.
func _perform_strike() -> void:
	_weapon_swing()
	_strike_flash = 0.1
	_tele_sector.visible = true
	_tele_line.visible = false
	telegraph_zone.visible = true
	var half := deg_to_rad(data.attack_arc_deg) * 0.5
	var hit_any := false
	for other: Brawler in arena.fighters:
		if other == self or not other.alive:
			continue
		var to: Vector3 = other.global_position - global_position
		to.y = 0.0
		var dist := to.length()
		if dist > data.attack_range + BODY_RADIUS:
			continue
		# 몸통 반지름만큼 각도 여유
		var tolerance := atan2(BODY_RADIUS, maxf(dist, 0.5))
		if dist > 0.35 and facing.angle_to(to) > half + tolerance:
			continue
		var dir: Vector3 = to.normalized() if dist > 0.01 else facing
		if other.apply_hit(self, data.base_damage, dir, data.knockback_power):
			hit_any = true
	if hit_any and is_player:
		arena.hit_stop(0.06)


## 돌진 베기: 돌진 경로에 닿은 적을 한 번씩 타격.
func _skill_sweep() -> void:
	for other: Brawler in arena.fighters:
		if other == self or not other.alive or _skill_hit.has(other):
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
		if other.apply_hit(self, data.base_damage * data.skill_damage_mult, dir, data.knockback_power * 1.3):
			if is_player:
				arena.hit_stop(0.07)


func apply_hit(attacker: Brawler, amount: float, dir: Vector3, kb: float) -> bool:
	if not alive or _invuln > 0.0:
		return false
	hp = maxf(hp - amount, 0.0)
	_knockback = dir.normalized() * kb
	_flash = 1.0
	_update_hp_bar()
	damaged.emit(self, attacker, amount)
	if hp <= 0.0:
		_knock_out(attacker)
	return true


func _knock_out(attacker: Brawler) -> void:
	alive = false
	_pending = Action.NONE
	_dash_timer = 0.0
	_skill_timer = 0.0
	_strike_flash = 0.0
	telegraph_zone.visible = false
	_weapon_reset()
	collision_layer = 0
	collision_mask = 0
	velocity = Vector3.ZERO
	_respawn_timer = RESPAWN_DELAY
	hp_bar.visible = false
	name_label.visible = false
	if _ko_tween:
		_ko_tween.kill()
	_ko_tween = create_tween().set_parallel(true)
	_ko_tween.tween_property(rig, "rotation:x", PI * 0.5, 0.25).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_IN)
	_ko_tween.tween_property(rig, "position:y", -0.25, 0.3)
	knocked_out.emit(self, attacker)


func respawn(pos: Vector3) -> void:
	global_position = pos
	facing = (-Vector3(pos.x, 0.0, pos.z)).normalized() if pos.length() > 0.1 else Vector3.FORWARD
	hp = data.max_hp
	alive = true
	collision_layer = 1
	collision_mask = 1
	_knockback = Vector3.ZERO
	_attack_cd = 0.0
	_invuln = RESPAWN_INVULN
	_blink_timer = RESPAWN_INVULN
	if _ko_tween:
		_ko_tween.kill()
	rig.rotation = Vector3(0.0, atan2(-facing.x, -facing.z), 0.0)
	rig.position = Vector3.ZERO
	hp_bar.visible = true
	name_label.visible = true
	_update_hp_bar()


## 처치 보상: 체력 25% 회복 + 오라 펄스.
func on_ko_reward() -> void:
	hp = minf(data.max_hp, hp + data.max_hp * KO_HEAL_RATIO)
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
	var reach := data.skill_range if _pending == Action.SKILL else data.attack_range
	if to.length() > reach + 0.8:
		return false
	return facing.angle_to(to) < deg_to_rad(maxf(data.attack_arc_deg, 40.0)) * 0.6


func _aim_assist(max_dist: float) -> void:
	if not is_player:
		return
	var best: Brawler = null
	var best_d := max_dist
	for other: Brawler in arena.fighters:
		if other == self or not other.alive:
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


func _clamp_to_arena() -> void:
	var flat := Vector2(global_position.x, global_position.z)
	var r := ArenaController.ARENA_RADIUS - BODY_RADIUS
	if flat.length() > r:
		flat = flat.normalized() * r
		_knockback *= 0.3
	global_position = Vector3(flat.x, 0.0, flat.y)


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
		_ai_think = randf_range(0.2, 0.35)
		_ai_target = _ai_pick_target()
		if randf() < 0.25:
			_ai_strafe = -_ai_strafe
		_ai_consider_dodge()
	if _ai_target == null or not _ai_target.alive:
		return Vector3.ZERO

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
	if _attack_cd <= 0.0 and dist <= data.attack_range + 0.2 \
			and aligned < deg_to_rad(data.attack_arc_deg) * 0.4 and randf() < 6.0 * delta:
		start_attack()
	elif _skill_cd <= 0.0 and dist > 2.5 and dist < data.skill_range \
			and aligned < 0.2 and randf() < 0.8 * delta:
		start_skill()

	# 가장자리에 붙지 않도록 중앙 쪽으로 살짝
	var flat := Vector3(global_position.x, 0.0, global_position.z)
	if flat.length() > ArenaController.ARENA_RADIUS - 1.2:
		move -= flat.normalized() * 0.6
	return move.normalized() if move.length() > 1.0 else move


func _ai_pick_target() -> Brawler:
	var best: Brawler = null
	var best_score := INF
	for other: Brawler in arena.fighters:
		if other == self or not other.alive:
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


func _ai_consider_dodge() -> void:
	if _dash_cd > 0.0 or _pending != Action.NONE:
		return
	for other: Brawler in arena.fighters:
		if other == self or not other.is_threatening(self):
			continue
		if randf() < 0.45:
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
		leader_marker.position.y = 2.7 + sin(t * 3.0) * 0.06

	_flash = maxf(_flash - delta * 8.0, 0.0)
	for m: StandardMaterial3D in _flash_mats:
		m.emission_energy_multiplier = _flash * 2.5

	# 오라: 기본 < 연속 처치 < 야간, 처치 직후 펄스
	_aura_boost = maxf(_aura_boost - delta * 0.6, 0.0)
	var s := float(mini(streak, 4))
	var energy := 0.8 + 0.5 * s + (2.2 if _night else 0.0) + _aura_boost * 4.0
	if is_player:
		energy += 0.4
	_aura_mat.emission_energy_multiplier = energy
	var base_scale := 1.15 if is_player else 1.0
	var k := base_scale + 0.08 * s + 0.35 * _aura_boost + 0.03 * sin(t * 5.0)
	aura_ring.scale = Vector3(k, 0.3, k)
	aura_ring.visible = alive

	for m: StandardMaterial3D in _weapon_mats:
		m.emission_energy_multiplier = (1.8 if _night else 0.25) + 0.3 * s + _aura_boost

	# 리스폰 무적 깜빡임
	rig.visible = not (alive and _blink_timer > 0.0 and fmod(t, 0.16) > 0.1)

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


func _show_telegraph(line: bool) -> void:
	_strike_flash = 0.0
	_tele_sector.visible = not line
	_tele_line.visible = line
	telegraph_zone.visible = true


func _update_hp_bar() -> void:
	if _hp_fill == null:
		return
	var ratio := clampf(hp / maxf(data.max_hp, 1.0), 0.0, 1.0)
	_hp_fill.scale = Vector3(maxf(ratio, 0.001), 1.0, 1.0)
	_hp_fill.position.x = -0.5 * (1.0 - ratio)


static func _mat(color: Color, roughness: float = 0.8) -> StandardMaterial3D:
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


static func _cyl(top: float, bottom: float, height: float) -> CylinderMesh:
	var c := CylinderMesh.new()
	c.top_radius = top
	c.bottom_radius = bottom
	c.height = height
	return c


static func _sphere(radius: float) -> SphereMesh:
	var s := SphereMesh.new()
	s.radius = radius
	s.height = radius * 2.0
	return s


static func _box(size: Vector3) -> BoxMesh:
	var b := BoxMesh.new()
	b.size = size
	return b


func _add_visual(n: Node) -> void:
	add_child(n)
	_visual_roots.append(n)


func _build_visuals() -> void:
	for n in _visual_roots:
		if is_instance_valid(n):
			remove_child(n)
			n.queue_free()
	_visual_roots.clear()
	_flash_mats.clear()
	_weapon_mats.clear()

	rig = Node3D.new()
	rig.name = "Rig"
	_add_visual(rig)
	if data.model_scene:
		rig.add_child(data.model_scene.instantiate())
	else:
		_build_primitive_body()

	weapon_node = _build_weapon()
	rig.add_child(weapon_node)
	_weapon_base_pos = weapon_node.position

	telegraph_zone = _build_telegraph()
	rig.add_child(telegraph_zone)

	# 발밑 오라 링
	var torus := TorusMesh.new()
	torus.inner_radius = 0.52
	torus.outer_radius = 0.68 if is_player else 0.62
	_aura_mat = _mat(data.aura_color * 0.3)
	_aura_mat.emission_enabled = true
	_aura_mat.emission = data.aura_color
	aura_ring = MeshInstance3D.new()
	aura_ring.name = "AuraRing"
	aura_ring.mesh = torus
	aura_ring.material_override = _aura_mat
	aura_ring.position.y = 0.04
	aura_ring.scale = Vector3(1.0, 0.25, 1.0)
	aura_ring.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_add_visual(aura_ring)

	# 체력바 (카메라를 향하도록 _process에서 회전)
	hp_bar = Node3D.new()
	hp_bar.name = "HPBar"
	hp_bar.position.y = 2.05
	_add_visual(hp_bar)
	var bg_quad := QuadMesh.new()
	bg_quad.size = Vector2(1.08, 0.16)
	var bg_mat := _unshaded(Color(0.05, 0.05, 0.05, 0.85))
	bg_mat.no_depth_test = true
	bg_mat.render_priority = 1
	var hp_bg := _mesh(hp_bar, bg_quad, bg_mat, Vector3.ZERO)
	hp_bg.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var fill_quad := QuadMesh.new()
	fill_quad.size = Vector2(1.0, 0.1)
	var fill_mat := _unshaded(Color(0.35, 0.95, 0.4) if is_player else Color(0.95, 0.35, 0.25))
	fill_mat.no_depth_test = true
	fill_mat.render_priority = 2
	_hp_fill = _mesh(hp_bar, fill_quad, fill_mat, Vector3(0.0, 0.0, 0.002))
	_hp_fill.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

	name_label = Label3D.new()
	name_label.name = "NameLabel"
	name_label.text = data.display_name
	name_label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	name_label.no_depth_test = true
	name_label.font_size = 40
	name_label.outline_size = 10
	name_label.pixel_size = 0.006
	name_label.modulate = data.aura_color.lerp(Color.WHITE, 0.5)
	name_label.position.y = 2.3
	_add_visual(name_label)

	# 1위 왕관
	leader_marker = Node3D.new()
	leader_marker.name = "LeaderMarker"
	leader_marker.position.y = 2.7
	_add_visual(leader_marker)
	var gold := _mat(Color(1.0, 0.8, 0.2), 0.3)
	gold.metallic = 0.8
	gold.emission_enabled = true
	gold.emission = Color(1.0, 0.7, 0.1)
	gold.emission_energy_multiplier = 1.5
	_mesh(leader_marker, _cyl(0.26, 0.2, 0.16), gold, Vector3.ZERO)
	for i in 5:
		var a := TAU * float(i) / 5.0
		_mesh(leader_marker, _sphere(0.055), gold, Vector3(cos(a) * 0.24, 0.12, sin(a) * 0.24))
	leader_marker.visible = false


## 아담한 체형 + 큰 머리 실루엣
func _build_primitive_body() -> void:
	var outfit := _flashable(data.outfit_color)
	var trim := _mat(data.trim_color)
	var skin := _flashable(Color(1.0, 0.86, 0.72))
	var hair := _mat(Color(0.08, 0.06, 0.06))
	var dark := _mat(Color(0.05, 0.05, 0.05))

	_mesh(rig, _cyl(0.26, 0.44, 0.8), outfit, Vector3(0.0, 0.42, 0.0), "BodyMesh")
	_mesh(rig, _cyl(0.32, 0.36, 0.09), trim, Vector3(0.0, 0.55, 0.0))   # 허리띠
	_mesh(rig, _cyl(0.45, 0.45, 0.05), trim, Vector3(0.0, 0.04, 0.0))   # 옷단
	_mesh(rig, _sphere(0.1), skin, Vector3(0.36, 0.6, -0.05))           # 손
	_mesh(rig, _sphere(0.1), skin, Vector3(-0.36, 0.6, -0.05))

	_mesh(rig, _sphere(0.36), skin, Vector3(0.0, 1.13, 0.0), "HeadMesh")
	var back_hair := _mesh(rig, _sphere(0.37), hair, Vector3(0.0, 1.17, 0.07))
	back_hair.scale = Vector3(1.0, 0.95, 0.9)
	_mesh(rig, _sphere(0.045), dark, Vector3(0.13, 1.14, -0.33))       # 눈
	_mesh(rig, _sphere(0.045), dark, Vector3(-0.13, 1.14, -0.33))

	var crest := Node3D.new()
	crest.name = "CrestMesh"
	rig.add_child(crest)
	match data.headgear:
		"gat":
			var gat := _mat(Color(0.06, 0.06, 0.07), 0.5)
			_mesh(crest, _cyl(0.66, 0.66, 0.03), gat, Vector3(0.0, 1.42, 0.0))
			_mesh(crest, _cyl(0.17, 0.21, 0.32), gat, Vector3(0.0, 1.59, 0.0))
			_mesh(crest, _cyl(0.215, 0.215, 0.05), trim, Vector3(0.0, 1.46, 0.0))
		"helmet":
			var metal := _mat(data.trim_color.lerp(Color(0.6, 0.6, 0.65), 0.5), 0.35)
			metal.metallic = 0.7
			_mesh(crest, _cyl(0.2, 0.39, 0.3), metal, Vector3(0.0, 1.43, 0.0))
			_mesh(crest, _cyl(0.0, 0.05, 0.3), metal, Vector3(0.0, 1.73, 0.0))
			_mesh(crest, _sphere(0.09), _mat(data.aura_color), Vector3(0.0, 1.88, 0.0))
		"gwanmo":
			var hat := _mat(data.trim_color, 0.6)
			_mesh(crest, _box(Vector3(0.48, 0.3, 0.42)), hat, Vector3(0.0, 1.47, 0.05))
			_mesh(crest, _box(Vector3(0.4, 0.07, 0.03)), hat, Vector3(0.4, 1.52, 0.18))
			_mesh(crest, _box(Vector3(0.4, 0.07, 0.03)), hat, Vector3(-0.4, 1.52, 0.18))


## 무기 길이 = 사거리. -Z가 앞.
func _build_weapon() -> Node3D:
	var pivot := Node3D.new()
	pivot.name = "WeaponNode"
	pivot.position = Vector3(0.38, 0.62, -0.05)
	var blade := _mat(Color(0.82, 0.84, 0.88), 0.25)
	blade.metallic = 0.8
	blade.emission_enabled = true
	blade.emission = data.aura_color
	_weapon_mats.append(blade)
	var grip := _mat(data.trim_color)
	match data.weapon_kind:
		"spear":
			pivot.position = Vector3(0.36, 0.7, 0.3)
			var shaft := _mesh(pivot, _cyl(0.03, 0.03, 2.6), _mat(Color(0.45, 0.28, 0.15)), Vector3(0.0, 0.0, -0.9))
			shaft.rotation.x = PI * 0.5
			var tip := _mesh(pivot, _cyl(0.0, 0.08, 0.4), blade, Vector3(0.0, 0.0, -2.38))
			tip.rotation.x = -PI * 0.5
			_mesh(pivot, _sphere(0.08), _mat(Color(0.85, 0.1, 0.1)), Vector3(0.0, 0.0, -2.12))  # 붉은 술
		"twin_blade":
			_mesh(pivot, _box(Vector3(0.05, 0.05, 0.22)), grip, Vector3(0.0, 0.0, 0.05))
			_mesh(pivot, _box(Vector3(0.1, 0.03, 0.8)), blade, Vector3(0.0, 0.0, -0.45))
			_mesh(pivot, _box(Vector3(0.05, 0.05, 0.22)), grip, Vector3(-0.76, 0.0, 0.05))
			_mesh(pivot, _box(Vector3(0.1, 0.03, 0.8)), blade, Vector3(-0.76, 0.0, -0.45))
		_:  # greatsword
			_mesh(pivot, _box(Vector3(0.07, 0.07, 0.34)), grip, Vector3(0.0, 0.0, 0.08))
			_mesh(pivot, _box(Vector3(0.34, 0.07, 0.07)), grip, Vector3(0.0, 0.0, -0.1))
			_mesh(pivot, _box(Vector3(0.18, 0.04, 1.5)), blade, Vector3(0.0, 0.0, -0.88))
	return pivot


func _build_telegraph() -> Node3D:
	var zone := Node3D.new()
	zone.name = "TelegraphZone"
	zone.position.y = 0.03
	_tele_mat = _unshaded(Color(1.0, 0.2, 0.1, 0.3))
	_tele_mat.render_priority = 0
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


func _weapon_windup(t: float) -> void:
	_kill_swing()
	_swing_tween = create_tween()
	match data.weapon_kind:
		"spear":
			_swing_tween.tween_property(weapon_node, "position:z", _weapon_base_pos.z + 0.45, t)
		"twin_blade":
			_swing_tween.tween_property(weapon_node, "rotation:y", -1.0, t)
		_:
			_swing_tween.tween_property(weapon_node, "rotation:y", -1.3, t)


func _weapon_swing() -> void:
	_kill_swing()
	_swing_tween = create_tween()
	match data.weapon_kind:
		"spear":
			_swing_tween.tween_property(weapon_node, "position:z", _weapon_base_pos.z - 1.0, 0.07)
			_swing_tween.tween_property(weapon_node, "position:z", _weapon_base_pos.z, 0.18)
		"twin_blade":
			_swing_tween.tween_property(weapon_node, "rotation:y", 1.1, 0.06)
			_swing_tween.tween_property(weapon_node, "rotation:y", 0.0, 0.12)
		_:
			_swing_tween.tween_property(weapon_node, "rotation:y", 1.4, 0.11).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
			_swing_tween.tween_property(weapon_node, "rotation:y", 0.0, 0.25)


func _weapon_reset() -> void:
	_kill_swing()
	if weapon_node:
		weapon_node.position = _weapon_base_pos
		weapon_node.rotation = Vector3.ZERO
