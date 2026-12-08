class_name ArenaController
extends Node3D
## 매치·환경·UI 총괄: 전통 광장 맵/조명/카메라, 캐릭터 스폰, 제한 시간, 낮→밤 전환, KO 점수·순위 HUD.

const ARENA_RADIUS := 10.0
const MATCH_TIME := 99.0
const NIGHT_AT := 25.0
const KO_POINTS := 100
const STREAK_BONUS := 25
const LEADER_BONUS := 50

const DAY_SKY := Color(0.62, 0.8, 0.95)
const DAY_AMBIENT := Color(0.85, 0.88, 0.95)
const DAY_SUN := Color(1.0, 0.95, 0.85)
const NIGHT_SKY := Color(0.03, 0.04, 0.1)
const NIGHT_AMBIENT := Color(0.25, 0.3, 0.55)
const NIGHT_SUN := Color(0.55, 0.65, 1.0)
const LANTERN_COLOR := Color(1.0, 0.68, 0.32)

var fighters: Array[Brawler] = []
var player: Brawler
var camera: Camera3D
var match_running := false
var time_left := MATCH_TIME
var is_night := false

var _env: Environment
var _sun: DirectionalLight3D
var _lanterns: Array[OmniLight3D] = []
var _lantern_mats: Array[StandardMaterial3D] = []
var _cam_base := Vector3.ZERO
var _shake := 0.0
var _hitstop_active := false
var _match_over := false

# HUD
var _timer_label: Label
var _phase_label: Label
var _rank_label: RichTextLabel
var _banner_label: Label
var _big_label: Label
var _cd_label: Label
var _banner_tween: Tween


func _ready() -> void:
	randomize()
	Engine.time_scale = 1.0
	_setup_input()
	_build_environment()
	_build_camera()
	_build_arena()
	_build_hud()
	_spawn_fighters()
	_update_hud()
	_start_countdown()


func _process(delta: float) -> void:
	if match_running:
		time_left = maxf(time_left - delta, 0.0)
		if not is_night and time_left <= NIGHT_AT:
			_enter_night_phase()
		if time_left <= 0.0:
			_end_match()
	if _shake > 0.0:
		_shake = move_toward(_shake, 0.0, delta * 2.5)
		camera.position = _cam_base + Vector3(randf_range(-1.0, 1.0), randf_range(-1.0, 1.0), 0.0) * _shake * 0.35
	else:
		camera.position = _cam_base
	_update_hud()


func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("restart"):
		Engine.time_scale = 1.0
		get_tree().reload_current_scene()


# ---------------------------------------------------------------------------
# 입력 매핑 (project.godot 수정 없이 코드로 등록)
# ---------------------------------------------------------------------------

func _setup_input() -> void:
	_add_action("move_left", [_key(KEY_A), _key(KEY_LEFT)])
	_add_action("move_right", [_key(KEY_D), _key(KEY_RIGHT)])
	_add_action("move_up", [_key(KEY_W), _key(KEY_UP)])
	_add_action("move_down", [_key(KEY_S), _key(KEY_DOWN)])
	_add_action("attack", [_key(KEY_J), _mouse(MOUSE_BUTTON_LEFT)])
	_add_action("skill", [_key(KEY_K), _mouse(MOUSE_BUTTON_RIGHT)])
	_add_action("dash", [_key(KEY_SPACE), _key(KEY_SHIFT)])
	_add_action("restart", [_key(KEY_R)])


func _add_action(action: String, events: Array) -> void:
	if InputMap.has_action(action):
		return
	InputMap.add_action(action)
	for e: InputEvent in events:
		InputMap.action_add_event(action, e)


func _key(k: Key) -> InputEventKey:
	var e := InputEventKey.new()
	e.physical_keycode = k
	return e


func _mouse(b: MouseButton) -> InputEventMouseButton:
	var e := InputEventMouseButton.new()
	e.button_index = b
	return e


# ---------------------------------------------------------------------------
# 환경 / 카메라
# ---------------------------------------------------------------------------

func _build_environment() -> void:
	_env = Environment.new()
	_env.background_mode = Environment.BG_COLOR
	_env.background_color = DAY_SKY
	_env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	_env.ambient_light_color = DAY_AMBIENT
	_env.ambient_light_energy = 0.75
	_env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	_env.glow_enabled = true
	_env.glow_intensity = 0.9
	_env.glow_bloom = 0.05
	_env.glow_hdr_threshold = 1.0
	var we := WorldEnvironment.new()
	we.name = "WorldEnvironment"
	we.environment = _env
	add_child(we)

	_sun = DirectionalLight3D.new()
	_sun.name = "Sun"
	_sun.rotation_degrees = Vector3(-55.0, -35.0, 0.0)
	_sun.light_color = DAY_SUN
	_sun.light_energy = 1.25
	_sun.shadow_enabled = true
	add_child(_sun)


func _build_camera() -> void:
	camera = Camera3D.new()
	camera.name = "Camera3D"
	camera.fov = 44.0
	add_child(camera)
	camera.look_at_from_position(Vector3(0.0, 19.0, 15.5), Vector3(0.0, 0.0, 0.6))
	camera.current = true
	_cam_base = camera.position


## 낮 → 밤: 하늘·앰비언트·태양을 어둡게, 석등 점등, 오라/무기 발광 강화.
func _enter_night_phase() -> void:
	is_night = true
	var tw := create_tween().set_parallel(true).set_trans(Tween.TRANS_SINE)
	tw.tween_property(_env, "background_color", NIGHT_SKY, 3.0)
	tw.tween_property(_env, "ambient_light_color", NIGHT_AMBIENT, 3.0)
	tw.tween_property(_env, "ambient_light_energy", 0.45, 3.0)
	tw.tween_property(_sun, "light_energy", 0.18, 3.0)
	tw.tween_property(_sun, "light_color", NIGHT_SUN, 3.0)
	for i in _lanterns.size():
		var delay := 0.8 + 0.18 * float(i)
		tw.tween_property(_lanterns[i], "light_energy", 2.6, 0.6).set_delay(delay)
	for i in _lantern_mats.size():
		tw.tween_property(_lantern_mats[i], "emission_energy_multiplier", 4.0, 0.6).set_delay(0.8 + 0.18 * float(i))
	for b: Brawler in fighters:
		b.set_night(true)
	_show_banner("해가 졌다 — 등불이 켜진다!", Color(1.0, 0.8, 0.45))


# ---------------------------------------------------------------------------
# 맵: 돌바닥 원형 광장 + 성벽 + 북쪽 성문/문루 + 기와 건물 + 석등
# ---------------------------------------------------------------------------

func _m(color: Color, roughness: float = 0.9) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = roughness
	return m


func _box(size: Vector3, pos: Vector3, mat: Material, parent: Node3D = null) -> MeshInstance3D:
	var mesh := BoxMesh.new()
	mesh.size = size
	return _place_mesh(mesh, pos, mat, parent)


func _cyl(top: float, bottom: float, height: float, pos: Vector3, mat: Material, parent: Node3D = null) -> MeshInstance3D:
	var mesh := CylinderMesh.new()
	mesh.top_radius = top
	mesh.bottom_radius = bottom
	mesh.height = height
	return _place_mesh(mesh, pos, mat, parent)


func _place_mesh(mesh: Mesh, pos: Vector3, mat: Material, parent: Node3D) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.material_override = mat
	mi.position = pos
	if parent != null:
		parent.add_child(mi)
	else:
		add_child(mi)
	return mi


func _build_arena() -> void:
	var map := Node3D.new()
	map.name = "Map"
	add_child(map)

	var earth := _m(Color(0.5, 0.43, 0.33))
	var stone := _m(Color(0.68, 0.66, 0.62))
	var stone_dark := _m(Color(0.52, 0.5, 0.47))
	var seam := _m(Color(0.42, 0.4, 0.38))
	var wall_stone := _m(Color(0.6, 0.57, 0.52))
	var roof_tile := _m(Color(0.22, 0.24, 0.27), 0.7)
	var red_wood := _m(Color(0.58, 0.14, 0.1))
	var plaster := _m(Color(0.92, 0.89, 0.8))
	var dancheong := _m(Color(0.2, 0.55, 0.45))

	# 바닥
	var ground := MeshInstance3D.new()
	var plane := PlaneMesh.new()
	plane.size = Vector2(90.0, 90.0)
	ground.mesh = plane
	ground.material_override = earth
	ground.position.y = -0.2
	map.add_child(ground)

	# 원형 돌 광장 (동심원 + 방사형 줄눈)
	_cyl(ARENA_RADIUS + 0.9, ARENA_RADIUS + 1.0, 0.3, Vector3(0.0, -0.17, 0.0), stone_dark, map)
	_cyl(ARENA_RADIUS + 0.4, ARENA_RADIUS + 0.4, 0.2, Vector3(0.0, -0.1, 0.0), stone, map)
	_cyl(7.0, 7.0, 0.01, Vector3(0.0, 0.003, 0.0), _m(Color(0.64, 0.62, 0.58)), map)
	_cyl(3.6, 3.6, 0.01, Vector3(0.0, 0.006, 0.0), _m(Color(0.7, 0.68, 0.63)), map)
	_cyl(1.3, 1.3, 0.01, Vector3(0.0, 0.009, 0.0), _m(Color(0.55, 0.2, 0.17)), map)
	for i in 16:
		var a := TAU * float(i) / 16.0
		var seg := _box(Vector3(0.06, 0.01, ARENA_RADIUS - 1.4), Vector3(0.0, 0.008, 0.0), seam, map)
		seg.rotation.y = a
		seg.position = Vector3(sin(a), 0.0, cos(a)) * (1.4 + (ARENA_RADIUS - 1.4) * 0.5) + Vector3(0.0, 0.008, 0.0)

	# 성벽 (남쪽은 카메라 쪽이라 낮은 담장만)
	var half := 14.5
	var wall_h := 2.6
	_box(Vector3(1.2, wall_h, half * 2.0), Vector3(half, wall_h * 0.5, 0.0), wall_stone, map)
	_box(Vector3(1.2, wall_h, half * 2.0), Vector3(-half, wall_h * 0.5, 0.0), wall_stone, map)
	_box(Vector3(half - 3.0, wall_h, 1.4), Vector3((half + 3.0) * 0.5, wall_h * 0.5, -half), wall_stone, map)
	_box(Vector3(half - 3.0, wall_h, 1.4), Vector3(-(half + 3.0) * 0.5, wall_h * 0.5, -half), wall_stone, map)
	_box(Vector3(half * 2.0, 0.5, 0.8), Vector3(0.0, 0.25, half), wall_stone, map)
	# 여장(성가퀴)
	var step := 1.6
	var n := int(half * 2.0 / step)
	for i in n:
		var t := -half + step * (float(i) + 0.5)
		_box(Vector3(0.9, 0.55, 0.9), Vector3(half, wall_h + 0.27, t), wall_stone, map)
		_box(Vector3(0.9, 0.55, 0.9), Vector3(-half, wall_h + 0.27, t), wall_stone, map)
		if absf(t) > 3.0:
			_box(Vector3(0.9, 0.55, 0.9), Vector3(t, wall_h + 0.27, -half), wall_stone, map)

	_build_gate(map, half, wall_stone, roof_tile, red_wood, dancheong)

	# 기와 건물: 성 안 북동·북서 모서리 + 성벽 너머로 지붕이 보이는 배경 건물
	_build_hanok(map, Vector3(10.5, 0.0, -11.0), 0.6, roof_tile, red_wood, plaster, dancheong)
	_build_hanok(map, Vector3(-10.5, 0.0, -11.0), -0.6, roof_tile, red_wood, plaster, dancheong)
	for p: Vector3 in [Vector3(18.0, 0.0, -6.0), Vector3(18.0, 0.0, 4.0), Vector3(-18.0, 0.0, -6.0), Vector3(-18.0, 0.0, 4.0)]:
		_build_hanok(map, p, PI * 0.5, roof_tile, red_wood, plaster, dancheong)
	for x: float in [-9.5, 9.5]:
		_build_hanok(map, Vector3(x, 0.0, -19.5), 0.0, roof_tile, red_wood, plaster, dancheong)

	# 석등 8기 (밤에 점등)
	for i in 8:
		var a := TAU * (float(i) + 0.5) / 8.0
		_build_stone_lantern(map, Vector3(sin(a), 0.0, cos(a)) * (ARENA_RADIUS + 1.3))


func _build_gate(map: Node3D, half: float, wall_stone: Material, roof_tile: Material, red_wood: Material, dancheong: Material) -> void:
	var gate := Node3D.new()
	gate.name = "NorthGate"
	gate.position = Vector3(0.0, 0.0, -half)
	map.add_child(gate)
	# 육축(석축) 좌우 + 홍예 위 상인방
	_box(Vector3(3.2, 4.0, 3.0), Vector3(3.6, 2.0, 0.0), wall_stone, gate)
	_box(Vector3(3.2, 4.0, 3.0), Vector3(-3.6, 2.0, 0.0), wall_stone, gate)
	_box(Vector3(4.2, 1.0, 3.0), Vector3(0.0, 3.5, 0.0), wall_stone, gate)
	# 성문짝
	var door := _m(Color(0.35, 0.12, 0.08))
	var d1 := _box(Vector3(1.0, 3.0, 0.15), Vector3(-1.4, 1.5, 0.6), door, gate)
	d1.rotation.y = 0.5
	var d2 := _box(Vector3(1.0, 3.0, 0.15), Vector3(1.4, 1.5, 0.6), door, gate)
	d2.rotation.y = -0.5
	_box(Vector3(4.0, 3.0, 0.1), Vector3(0.0, 1.5, -1.0), _m(Color(0.08, 0.07, 0.07)), gate)
	# 문루: 기단 + 붉은 기둥 + 단청 띠 + 2층 지붕
	_box(Vector3(11.0, 0.35, 3.6), Vector3(0.0, 4.17, 0.0), wall_stone, gate)
	for x: float in [-4.6, -2.3, 0.0, 2.3, 4.6]:
		for z: float in [-1.3, 1.3]:
			_cyl(0.15, 0.15, 2.0, Vector3(x, 5.35, z), red_wood, gate)
	_box(Vector3(10.0, 0.35, 3.0), Vector3(0.0, 6.4, 0.0), dancheong, gate)
	_roof(gate, Vector3(0.0, 6.6, 0.0), Vector3(13.0, 1.7, 5.2), roof_tile)
	# 처마 아래 홍등 2개
	for x: float in [-2.3, 2.3]:
		_build_hanging_lantern(gate, Vector3(x, 5.6, 1.6))


## 팔작지붕 느낌: 넓은 처마판 + 삼각 지붕 + 용마루
func _roof(parent: Node3D, base: Vector3, size: Vector3, mat: Material) -> void:
	_box(Vector3(size.x, 0.18, size.z), base, mat, parent)
	var prism := PrismMesh.new()
	prism.size = Vector3(size.z * 0.85, size.y, size.x * 0.88)
	var roof := _place_mesh(prism, base + Vector3(0.0, size.y * 0.5 + 0.09, 0.0), mat, parent)
	roof.rotation.y = PI * 0.5
	_box(Vector3(size.x * 0.9, 0.22, 0.3), base + Vector3(0.0, size.y + 0.1, 0.0), _m(Color(0.15, 0.16, 0.18)), parent)


func _build_hanok(map: Node3D, pos: Vector3, yaw: float, roof_tile: Material, red_wood: Material, plaster: Material, dancheong: Material) -> void:
	var h := Node3D.new()
	h.position = pos
	h.rotation.y = yaw
	map.add_child(h)
	_box(Vector3(5.0, 0.4, 3.6), Vector3(0.0, 0.2, 0.0), _m(Color(0.55, 0.52, 0.48)), h)
	_box(Vector3(4.4, 2.0, 3.0), Vector3(0.0, 1.4, 0.0), plaster, h)
	for x: float in [-2.2, 0.0, 2.2]:
		for z: float in [-1.5, 1.5]:
			_cyl(0.13, 0.13, 2.0, Vector3(x, 1.4, z), red_wood, h)
	_box(Vector3(4.6, 0.25, 3.2), Vector3(0.0, 2.5, 0.0), dancheong, h)
	_roof(h, Vector3(0.0, 2.65, 0.0), Vector3(6.4, 1.3, 4.8), roof_tile)


func _build_stone_lantern(map: Node3D, pos: Vector3) -> void:
	var l := Node3D.new()
	l.position = pos
	map.add_child(l)
	var granite := _m(Color(0.62, 0.6, 0.56))
	_cyl(0.38, 0.42, 0.3, Vector3(0.0, 0.15, 0.0), granite, l)
	_cyl(0.13, 0.16, 0.9, Vector3(0.0, 0.75, 0.0), granite, l)
	_cyl(0.32, 0.25, 0.12, Vector3(0.0, 1.25, 0.0), granite, l)
	var glow := _m(Color(1.0, 0.85, 0.6))
	glow.emission_enabled = true
	glow.emission = LANTERN_COLOR
	glow.emission_energy_multiplier = 0.0
	_lantern_mats.append(glow)
	_box(Vector3(0.4, 0.38, 0.4), Vector3(0.0, 1.5, 0.0), glow, l)
	_cyl(0.0, 0.42, 0.32, Vector3(0.0, 1.86, 0.0), granite, l)
	var light := OmniLight3D.new()
	light.position = Vector3(0.0, 1.6, 0.0)
	light.light_color = LANTERN_COLOR
	light.light_energy = 0.0
	light.omni_range = 6.5
	l.add_child(light)
	_lanterns.append(light)


func _build_hanging_lantern(parent: Node3D, pos: Vector3) -> void:
	var glow := _m(Color(0.9, 0.2, 0.15))
	glow.emission_enabled = true
	glow.emission = Color(1.0, 0.3, 0.15)
	glow.emission_energy_multiplier = 0.0
	_lantern_mats.append(glow)
	var mesh := SphereMesh.new()
	mesh.radius = 0.32
	mesh.height = 0.75
	_place_mesh(mesh, pos, glow, parent)
	var light := OmniLight3D.new()
	light.position = pos
	light.light_color = Color(1.0, 0.45, 0.25)
	light.light_energy = 0.0
	light.omni_range = 5.0
	parent.add_child(light)
	_lanterns.append(light)


# ---------------------------------------------------------------------------
# 캐릭터 스폰 / 점수
# ---------------------------------------------------------------------------

func _spawn_fighters() -> void:
	var roster := [
		["플레이어", "greatsword", Color(0.94, 0.93, 0.87), Color(0.12, 0.12, 0.16), Color(0.3, 0.85, 1.0), "gat"],
		["창술사 무진", "spear", Color(0.25, 0.35, 0.62), Color(0.85, 0.7, 0.3), Color(1.0, 0.55, 0.15), "helmet"],
		["쌍검 설화", "twin_blade", Color(0.86, 0.32, 0.42), Color(0.95, 0.85, 0.4), Color(1.0, 0.35, 0.75), "gwanmo"],
		["포교 강철", "greatsword", Color(0.3, 0.3, 0.32), Color(0.75, 0.2, 0.15), Color(1.0, 0.22, 0.2), "helmet"],
		["선비 청운", "spear", Color(0.55, 0.75, 0.6), Color(0.15, 0.22, 0.16), Color(0.45, 1.0, 0.4), "gat"],
		["검무 달래", "twin_blade", Color(0.95, 0.95, 0.98), Color(0.6, 0.15, 0.3), Color(0.75, 0.5, 1.0), "gwanmo"],
	]
	for i in roster.size():
		var r: Array = roster[i]
		var b := Brawler.new()
		b.name = "Brawler%d" % i
		b.data = FighterData.make_preset(r[1], r[0], r[2], r[3], r[4], r[5])
		b.is_player = i == 0
		b.arena = self
		add_child(b)
		# 플레이어는 카메라 쪽(남쪽)에서 시작
		var a := TAU * float(i) / float(roster.size())
		var pos := Vector3(sin(a), 0.0, cos(a)) * 6.0
		b.global_position = pos
		b.facing = (-pos).normalized()
		b.knocked_out.connect(_on_knocked_out)
		b.damaged.connect(_on_damaged)
		fighters.append(b)
		if b.is_player:
			player = b


## 살아 있는 캐릭터들과 가장 멀리 떨어진 후보 지점.
func respawn_position() -> Vector3:
	var best := Vector3.ZERO
	var best_d := -1.0
	for i in 16:
		var a := TAU * float(i) / 16.0 + randf_range(-0.1, 0.1)
		var cand := Vector3(sin(a), 0.0, cos(a)) * randf_range(4.0, ARENA_RADIUS - 1.5)
		var nearest := INF
		for b: Brawler in fighters:
			if b.alive:
				nearest = minf(nearest, cand.distance_to(b.global_position))
		if nearest > best_d:
			best_d = nearest
			best = cand
	return best


func _on_knocked_out(victim: Brawler, attacker: Brawler) -> void:
	var msg := "%s 쓰러짐!" % victim.data.display_name
	var color := Color(1.0, 0.95, 0.85)
	if attacker != null and attacker != victim:
		var pts := KO_POINTS + STREAK_BONUS * attacker.streak
		var reversal := victim.is_leader
		if reversal:
			pts += LEADER_BONUS
		attacker.score += pts
		attacker.streak += 1
		attacker.ko_count += 1
		attacker.on_ko_reward()
		msg = "%s ▶ %s  KO!  +%d" % [attacker.data.display_name, victim.data.display_name, pts]
		if attacker.streak >= 2:
			msg += "   %d연속 처치!" % attacker.streak
		if reversal:
			msg += "   왕관 탈환!"
		color = attacker.data.aura_color.lerp(Color.WHITE, 0.35)
	victim.streak = 0
	_update_leader()
	_show_banner(msg, color)
	if victim.is_player or (attacker != null and attacker.is_player):
		hit_stop(0.14, 0.05)
		shake(0.6)


func _on_damaged(victim: Brawler, attacker: Brawler, amount: float) -> void:
	var col := Color(1.0, 1.0, 1.0)
	if victim.is_player:
		col = Color(1.0, 0.35, 0.3)
		shake(0.3)
	elif attacker != null and attacker.is_player:
		col = Color(1.0, 0.9, 0.3)
	_spawn_damage_text(victim.global_position + Vector3(randf_range(-0.3, 0.3), 1.9, 0.0), "%d" % roundi(amount), col)


func _update_leader() -> void:
	var top := 0
	for b: Brawler in fighters:
		top = maxi(top, b.score)
	var current: Brawler = null
	for b: Brawler in fighters:
		if b.is_leader and b.score == top and top > 0:
			current = b  # 동점이면 기존 1위 유지
	if current == null and top > 0:
		for b: Brawler in fighters:
			if b.score == top:
				current = b
				break
	for b: Brawler in fighters:
		b.is_leader = b == current


func sorted_fighters() -> Array[Brawler]:
	var arr: Array[Brawler] = fighters.duplicate()
	arr.sort_custom(_rank_before)
	return arr


static func _rank_before(a: Brawler, b: Brawler) -> bool:
	if a.score != b.score:
		return a.score > b.score
	return a.ko_count > b.ko_count


# ---------------------------------------------------------------------------
# 타격감
# ---------------------------------------------------------------------------

## 미세 히트스톱: 잠깐 Engine.time_scale을 낮춘다(실시간 타이머로 복구).
func hit_stop(duration: float, scale: float = 0.08) -> void:
	if _hitstop_active or _match_over:
		return
	_hitstop_active = true
	Engine.time_scale = scale
	await get_tree().create_timer(duration, true, false, true).timeout
	Engine.time_scale = 1.0
	_hitstop_active = false


func shake(amount: float) -> void:
	_shake = maxf(_shake, amount)


func _spawn_damage_text(pos: Vector3, text: String, color: Color) -> void:
	var l := Label3D.new()
	l.text = text
	l.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	l.no_depth_test = true
	l.font_size = 56
	l.outline_size = 12
	l.pixel_size = 0.007
	l.modulate = color
	add_child(l)
	l.global_position = pos
	var tw := create_tween().set_parallel(true)
	tw.tween_property(l, "position:y", pos.y + 0.9, 0.6).set_ease(Tween.EASE_OUT)
	tw.tween_property(l, "modulate:a", 0.0, 0.6).set_delay(0.2)
	tw.chain().tween_callback(l.queue_free)


# ---------------------------------------------------------------------------
# 매치 흐름
# ---------------------------------------------------------------------------

func _start_countdown() -> void:
	for n: int in [3, 2, 1]:
		_big_label.text = str(n)
		await get_tree().create_timer(0.7).timeout
	_big_label.text = "싸워라!"
	match_running = true
	await get_tree().create_timer(0.8).timeout
	if match_running:
		_big_label.text = ""


func _end_match() -> void:
	match_running = false
	_match_over = true
	Engine.time_scale = 1.0
	var ranked := sorted_fighters()
	var winner: Brawler = ranked[0]
	var tie := ranked.size() > 1 and ranked[1].score == winner.score and ranked[1].ko_count == winner.ko_count
	var head := "무승부!" if tie else "우승: %s" % winner.data.display_name
	if winner.is_player and not tie:
		head = "승리! 당신이 광장의 주인이다"
	_big_label.text = "경기 종료\n%s  (%d점)\n\nR 키로 재시작" % [head, winner.score]


# ---------------------------------------------------------------------------
# HUD
# ---------------------------------------------------------------------------

func _label(size: int, align: HorizontalAlignment) -> Label:
	var l := Label.new()
	l.horizontal_alignment = align
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_outline_color", Color(0.0, 0.0, 0.0, 0.9))
	l.add_theme_constant_override("outline_size", maxi(4, size / 6))
	return l


func _anchor(c: Control, al: float, at: float, ar: float, ab: float, ol: float, ot: float, orr: float, ob: float) -> void:
	c.anchor_left = al
	c.anchor_top = at
	c.anchor_right = ar
	c.anchor_bottom = ab
	c.offset_left = ol
	c.offset_top = ot
	c.offset_right = orr
	c.offset_bottom = ob


func _build_hud() -> void:
	var layer := CanvasLayer.new()
	layer.name = "HUD"
	add_child(layer)
	var root := Control.new()
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_anchor(root, 0, 0, 1, 1, 0, 0, 0, 0)
	layer.add_child(root)

	_timer_label = _label(46, HORIZONTAL_ALIGNMENT_CENTER)
	_anchor(_timer_label, 0.5, 0, 0.5, 0, -150, 8, 150, 64)
	root.add_child(_timer_label)

	_phase_label = _label(18, HORIZONTAL_ALIGNMENT_CENTER)
	_anchor(_phase_label, 0.5, 0, 0.5, 0, -150, 62, 150, 88)
	root.add_child(_phase_label)

	var panel := Panel.new()
	panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.05, 0.04, 0.06, 0.55)
	sb.set_corner_radius_all(8)
	panel.add_theme_stylebox_override("panel", sb)
	_anchor(panel, 0, 0, 0, 0, 12, 12, 372, 232)
	root.add_child(panel)
	_rank_label = RichTextLabel.new()
	_rank_label.bbcode_enabled = true
	_rank_label.scroll_active = false
	_rank_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_rank_label.add_theme_font_size_override("normal_font_size", 17)
	_rank_label.add_theme_font_size_override("bold_font_size", 17)
	_anchor(_rank_label, 0, 0, 1, 1, 12, 8, -8, -6)
	panel.add_child(_rank_label)

	_banner_label = _label(28, HORIZONTAL_ALIGNMENT_CENTER)
	_anchor(_banner_label, 0, 0, 1, 0, 0, 100, 0, 140)
	_banner_label.modulate.a = 0.0
	root.add_child(_banner_label)

	_big_label = _label(56, HORIZONTAL_ALIGNMENT_CENTER)
	_big_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_anchor(_big_label, 0, 0, 1, 1, 0, -40, 0, -40)
	root.add_child(_big_label)

	_cd_label = _label(18, HORIZONTAL_ALIGNMENT_RIGHT)
	_anchor(_cd_label, 1, 1, 1, 1, -520, -64, -16, -38)
	root.add_child(_cd_label)

	var hint := _label(16, HORIZONTAL_ALIGNMENT_CENTER)
	hint.text = "WASD/방향키 이동 · J/좌클릭 공격 · K/우클릭 돌진 베기 · Space/Shift 회피 · R 재시작"
	hint.modulate = Color(1.0, 1.0, 1.0, 0.8)
	_anchor(hint, 0, 1, 1, 1, 0, -32, 0, -8)
	root.add_child(hint)


func _show_banner(text: String, color: Color) -> void:
	if _banner_tween and _banner_tween.is_valid():
		_banner_tween.kill()
	_banner_label.text = text
	_banner_label.modulate = Color(color.r, color.g, color.b, 1.0)
	_banner_label.scale = Vector2.ONE
	_banner_tween = create_tween()
	_banner_tween.tween_interval(1.6)
	_banner_tween.tween_property(_banner_label, "modulate:a", 0.0, 0.5)


func _update_hud() -> void:
	var secs := ceili(time_left)
	_timer_label.text = "%d" % secs
	var warn := match_running and time_left <= 10.0
	_timer_label.modulate = Color(1.0, 0.35, 0.3) if warn else Color.WHITE
	_phase_label.text = "밤 · 등불 난전" if is_night else "낮 · 해 질 녘까지 %d초" % maxi(0, ceili(time_left - NIGHT_AT))

	var lines := PackedStringArray()
	var rank := 1
	for b: Brawler in sorted_fighters():
		var hex := b.data.aura_color.lerp(Color.WHITE, 0.3).to_html(false)
		var crown := "♛ " if b.is_leader else ""
		var state := "KO" if not b.alive else "HP %d" % ceili(b.hp)
		var nm := b.data.display_name
		if b.is_player:
			nm = "[b]%s[/b]" % nm
		var streak := "  [color=#ffb347]%d연속[/color]" % b.streak if b.streak >= 2 else ""
		lines.append("%d. [color=#%s]%s%s[/color]  %d점  [color=#bbbbbb]%s[/color]%s" % [rank, hex, crown, nm, b.score, state, streak])
		rank += 1
	_rank_label.text = "\n".join(lines)

	if player:
		var atk := "준비" if player.attack_ready_ratio() >= 1.0 else "…"
		var sk := "준비" if player.skill_cd_left() <= 0.0 else "%.1fs" % player.skill_cd_left()
		var da := "준비" if player.dash_cd_left() <= 0.0 else "%.1fs" % player.dash_cd_left()
		_cd_label.text = "공격 %s   ·   돌진 베기 %s   ·   회피 %s" % [atk, sk, da]
