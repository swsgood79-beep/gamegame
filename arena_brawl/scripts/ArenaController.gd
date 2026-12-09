class_name ArenaController
extends Node3D
## 매치·환경·UI 총괄: 전통 광장 맵/조명/카메라, 캐릭터 스폰, 제한 시간, 낮→밤 전환, KO 점수·순위 HUD.

## 사각 광장의 반폭(x)·반깊이(z). 캐릭터는 이 안에서만 움직인다.
const ARENA_HALF := Vector2(11.0, 6.6)  # 가로로 넓혀 두 팀 출발 진영 사이를 벌렸다
const MATCH_TIME := 120.0
const NIGHT_AT := 30.0
const KO_POINTS := 100
const STREAK_BONUS := 25
const LEADER_BONUS := 50
const TEAM_SIZE := 6
const TEAM_NAMES := ["청팀", "홍팀"]
const TEAM_COLORS := [Color(0.3, 0.6, 1.0), Color(1.0, 0.3, 0.25)]
## 진형: 양 끝(x = ∓)에서 앞줄 3명·뒷줄 3명, 서로 2m 이상 떨어져 선다. 0번(플레이어)은 앞줄 가운데.
## 두 팀 앞줄 사이는 약 15.6m.
const FORMATION := [Vector2(7.8, 0.0), Vector2(7.8, -4.0), Vector2(7.8, 4.0), Vector2(9.9, -2.0), Vector2(9.9, 2.0), Vector2(9.9, -5.4)]
const COUNTDOWN_FROM := 5
## 점령전: 깃발 3개(가·나·다). 진영 앞 두 개와 성문 앞 가운데 하나.
const FLAGS := [Vector3(-6.0, 0.0, -2.6), Vector3(0.0, 0.0, 1.6), Vector3(6.0, 0.0, -2.6)]
const FLAG_NAMES := ["가", "나", "다"]
const CAPTURE_R := 2.3
const CAPTURE_RATE := 0.3       # 1명 우세일 때 초당 진행(최대 3명분)
const FLAG_POINTS := 10         # 점령한 깃발 하나당 초당 팀 점수(밤에는 2배)
const CAPTURE_BONUS := 50       # 점령 순간 깃발 안에 있던 사람마다 개인 점수
const KO_XP := 35.0
const CAPTURE_XP := 30.0
const INTRO_TEAM_TIME := 2.6
const INTRO_WIDE_TIME := 3.2

const DAY_SKY := Color(0.62, 0.8, 0.95)
const DAY_AMBIENT := Color(0.85, 0.88, 0.95)
const DAY_SUN := Color(1.0, 0.95, 0.85)
const NIGHT_SKY := Color(0.03, 0.04, 0.1)
const NIGHT_AMBIENT := Color(0.25, 0.3, 0.55)
const NIGHT_SUN := Color(0.55, 0.65, 1.0)
const LANTERN_COLOR := Color(1.0, 0.68, 0.32)

## 카메라(B안 낮은 쿼터뷰): 플레이어 기준 오프셋과 바라보는 점
const CAM_OFFSET := Vector3(7.5, 8.5, 10.5)
const CAM_LOOK := Vector3(-0.6, 0.4, -1.6)
const CAM_FOV := 42.0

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
var _fireflies: CPUParticles3D
var _mat_stone: StandardMaterial3D
var _mat_curb: StandardMaterial3D
var _mat_brick: StandardMaterial3D
var _mat_wood: StandardMaterial3D
var _mat_dark_wood: StandardMaterial3D
var _mat_roof: StandardMaterial3D
var _mat_red: StandardMaterial3D
var _cam_focus := Vector3.ZERO
## 경기 전 항공 연출 컷: 0 = 청팀 훑기, 1 = 홍팀 훑기, 2 = 광장 전체 무빙샷, -1 = 평소 추적 시점.
var _intro_shot := -1
var _intro_t := 0.0
var _intro_skip := false
## 컷에서 평소 시점으로 부드럽게 넘어갈 때 쓰는 시작 위치와 진행도(1 → 0).
var _blend_from := Transform3D.IDENTITY
var _blend := 0.0
var _shake := 0.0
var _hitstop_active := false
var _match_over := false

# HUD
var _timer_label: Label
var _flag_prog: Array[float] = [0.0, 0.0, 0.0]   # -1 = 청팀 완전 점령, +1 = 홍팀
var _flag_owner: Array[int] = [-1, -1, -1]
var _flag_tick := 0.0
var team_bonus: Array[int] = [0, 0]      # 깃발로 얻은 팀 점수
var _flag_ring_mats: Array[StandardMaterial3D] = []
var _flag_fill: Array[MeshInstance3D] = []
var _flag_fill_mats: Array[StandardMaterial3D] = []
var _flag_cloth: Array[MeshInstance3D] = []
var _flag_cloth_mats: Array[StandardMaterial3D] = []
var _flag_hud: Array[Label] = []
var _lv_label: Label
var _up_panel: PanelContainer
var _up_title: Label
var _up_buttons: Array[Button] = []
var _up_options: Array = []
var _up_pending := 0
var _team_labels: Array[Label] = []
var _phase_label: Label
var _rank_label: RichTextLabel
var _banner_label: Label
var _big_label: Label
var _cd_label: Label
var _banner_tween: Tween
var _ui_root: Control
var _pause_panel: Control
var _result_panel: Control
var _sfx: Sfx


func _ready() -> void:
	randomize()
	Engine.time_scale = 1.0
	get_tree().paused = false
	# 일시정지 중에도 ESC 입력·메뉴는 받아야 하므로 컨트롤러는 항상 처리, 캐릭터는 멈춘다.
	process_mode = Node.PROCESS_MODE_ALWAYS
	GameState.ensure_loaded()
	_sfx = Sfx.new()
	_sfx.name = "Sfx"
	add_child(_sfx)
	Sfx.warm_up()
	_setup_input()
	_build_environment()
	_build_camera()
	_build_arena()
	_build_flags()
	_build_hud()
	_spawn_fighters()
	if player:
		_cam_focus = player.global_position
	_update_camera(0.0)
	_update_hud()
	_start_countdown()


func _process(delta: float) -> void:
	if get_tree().paused:
		return
	if match_running:
		time_left = maxf(time_left - delta, 0.0)
		if not is_night and time_left <= NIGHT_AT:
			_enter_night_phase()
			_show_banner("밤이 되었다 · 이제 깃발 점수 2배!", Color(0.75, 0.8, 1.0))
		_update_flags(delta)
		if time_left <= 0.0:
			_end_match()
	_update_camera(delta)
	_update_hud()
	if player:
		Sfx.listener = player.global_position
		_poll_upgrade_keys()


## B안 낮은 쿼터뷰: 대각선 위에서 플레이어를 부드럽게 따라간다(광장 밖으로는 덜 나가게 제한).
func _update_camera(delta: float) -> void:
	if player:
		var target := player.global_position
		target.x = clampf(target.x, -ARENA_HALF.x + 3.0, ARENA_HALF.x - 3.0)
		target.z = clampf(target.z, -ARENA_HALF.y + 2.0, ARENA_HALF.y - 1.0)
		target.y = 0.0
		_cam_focus = _cam_focus.lerp(target, 1.0 - exp(-delta * 5.0))
	if _intro_shot >= 0:
		_intro_t += delta
		_intro_camera()
	else:
		camera.look_at_from_position(_cam_focus + CAM_OFFSET, _cam_focus + CAM_LOOK)
	if _blend > 0.0:
		_blend = maxf(_blend - delta / 0.8, 0.0)
		var k := smoothstep(0.0, 1.0, _blend)
		camera.global_transform = camera.global_transform.interpolate_with(_blend_from, k)
	if _shake > 0.0:
		_shake = move_toward(_shake, 0.0, delta * 2.5)
		camera.position += Vector3(randf_range(-1.0, 1.0), randf_range(-1.0, 1.0), randf_range(-1.0, 1.0)) * _shake * 0.3


# ---------------------------------------------------------------------------
# 점령전 깃발
# ---------------------------------------------------------------------------

func capture_enabled() -> bool:
	return true


func _build_flags() -> void:
	for i in FLAGS.size():
		var pos: Vector3 = FLAGS[i]
		var n := _node(self, pos)
		# 바닥 고리 + 진행 원판
		var ring := PlaneMesh.new()
		ring.size = Vector2(CAPTURE_R * 2.3, CAPTURE_R * 2.3)
		var rm := StandardMaterial3D.new()
		rm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		rm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		rm.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
		rm.albedo_texture = PixelTex.ring_glow()
		var rmi := _place_mesh(ring, Vector3(0.0, 0.025, 0.0), rm, n)
		rmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_flag_ring_mats.append(rm)
		var disc := CylinderMesh.new()
		disc.top_radius = CAPTURE_R
		disc.bottom_radius = CAPTURE_R
		disc.height = 0.01
		disc.radial_segments = 40
		var fm := StandardMaterial3D.new()
		fm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		fm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		var fmi := _place_mesh(disc, Vector3(0.0, 0.015, 0.0), fm, n)
		fmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_flag_fill.append(fmi)
		_flag_fill_mats.append(fm)
		# 깃대 + 받침돌 + 깃발(진행에 따라 올라간다)
		_box(Vector3(0.6, 0.25, 0.6), Vector3(0.0, 0.12, 0.0), _mat_curb, n)
		_box(Vector3(0.1, 3.0, 0.1), Vector3(0.0, 1.5, 0.0), _mat_dark_wood, n)
		var cm := StandardMaterial3D.new()
		cm.albedo_color = Color(0.9, 0.85, 0.65)
		cm.emission_enabled = true
		cm.emission = Color(0.0, 0.0, 0.0)
		var cloth := _box(Vector3(0.04, 0.6, 0.95), Vector3(0.0, 1.0, 0.5), cm, n)
		_flag_cloth.append(cloth)
		_flag_cloth_mats.append(cm)
		var lbl := Label3D.new()
		lbl.text = FLAG_NAMES[i]
		lbl.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		lbl.font_size = 72
		lbl.outline_size = 14
		lbl.pixel_size = 0.008
		lbl.position = Vector3(0.0, 3.5, 0.0)
		n.add_child(lbl)


func _flag_count(i: int) -> Array[int]:
	var c: Array[int] = [0, 0]
	var pos: Vector3 = FLAGS[i]
	for b: Brawler in fighters:
		if b.alive and Vector2(b.global_position.x - pos.x, b.global_position.z - pos.z).length() <= CAPTURE_R:
			c[b.team] += 1
	return c


func _update_flags(delta: float) -> void:
	for i in FLAGS.size():
		var c := _flag_count(i)
		var diff := c[0] - c[1]
		var p := _flag_prog[i]
		if diff != 0:
			# 사람이 더 많은 팀 쪽으로(청팀 = -1, 홍팀 = +1)
			p += (-1.0 if diff > 0 else 1.0) * CAPTURE_RATE * minf(absf(diff), 3.0) * delta
		elif c[0] == 0:
			# 아무도 없으면 원래 주인 쪽으로 천천히 되돌아감
			var rest := 0.0 if _flag_owner[i] < 0 else (-1.0 if _flag_owner[i] == 0 else 1.0)
			p = move_toward(p, rest, 0.08 * delta)
		p = clampf(p, -1.0, 1.0)
		_flag_prog[i] = p
		var o := _flag_owner[i]
		if p <= -1.0 and o != 0:
			_capture(i, 0)
		elif p >= 1.0 and o != 1:
			_capture(i, 1)
		elif o == 0 and p > 0.0 or o == 1 and p < 0.0:
			_flag_owner[i] = -1
			_show_banner("%s 깃발을 %s이 빼앗겼다!" % [FLAG_NAMES[i], TEAM_NAMES[o]], (TEAM_COLORS[1 - o] as Color).lerp(Color.WHITE, 0.3))
		_update_flag_visual(i)
	# 1초마다 점령 점수
	_flag_tick += delta
	if _flag_tick >= 1.0:
		_flag_tick -= 1.0
		for i in FLAGS.size():
			if _flag_owner[i] >= 0:
				team_bonus[_flag_owner[i]] += FLAG_POINTS * (2 if is_night else 1)


func _capture(i: int, t: int) -> void:
	_flag_owner[i] = t
	var col: Color = TEAM_COLORS[t]
	_show_banner("%s이 %s 깃발 점령!" % [TEAM_NAMES[t], FLAG_NAMES[i]], col.lerp(Color.WHITE, 0.3))
	Sfx.play("crown", FLAGS[i], -2.0, 0.0)
	spawn_shockwave(FLAGS[i], CAPTURE_R * 1.3, col)
	_burst(FLAGS[i] + Vector3(0.0, 2.6, 0.0), col.lerp(Color.WHITE, 0.4), 24, 0.1, 6.0, 6.0, 0.8, 180.0)
	var pos: Vector3 = FLAGS[i]
	for b: Brawler in fighters:
		if b.alive and b.team == t and Vector2(b.global_position.x - pos.x, b.global_position.z - pos.z).length() <= CAPTURE_R:
			b.score += CAPTURE_BONUS
			b.gain_xp(CAPTURE_XP)
	_update_leader()


func _update_flag_visual(i: int) -> void:
	var p := _flag_prog[i]
	var o := _flag_owner[i]
	var neutral := Color(0.9, 0.85, 0.65)
	var lean_col: Color = neutral if absf(p) < 0.01 else (TEAM_COLORS[0 if p < 0.0 else 1] as Color)
	var own_col: Color = neutral if o < 0 else (TEAM_COLORS[o] as Color)
	var c := _flag_count(i)
	var contested := c[0] > 0 and c[1] > 0
	var pulse := 0.5 + 0.5 * sin(Time.get_ticks_msec() / 90.0) if contested else 1.0
	_flag_ring_mats[i].albedo_color = own_col.lerp(Color.WHITE, 0.2) * Color(1.4 * pulse, 1.4 * pulse, 1.4 * pulse, 1.0)
	var k := maxf(absf(p), 0.001)
	_flag_fill[i].scale = Vector3(k, 1.0, k)
	_flag_fill_mats[i].albedo_color = Color(lean_col.r, lean_col.g, lean_col.b, 0.28)
	_flag_cloth[i].position.y = 0.6 + 2.1 * absf(p)
	_flag_cloth_mats[i].albedo_color = lean_col
	_flag_cloth_mats[i].emission = own_col * (0.6 if o >= 0 else 0.0)


## AI가 갈 깃발: 우리 팀 것이 아닌 가까운 깃발 우선, 사람마다 조금씩 다른 자리.
func ai_goal_for(b: Brawler) -> Vector3:
	var best := 0
	var best_cost := INF
	for i in FLAGS.size():
		var pos: Vector3 = FLAGS[i]
		var cost := b.global_position.distance_to(pos) * 0.6 + randf() * 4.0
		if _flag_owner[i] == b.team and absf(_flag_prog[i]) > 0.95:
			cost += 9.0  # 이미 안전한 우리 깃발은 덜 간다
		if cost < best_cost:
			best_cost = cost
			best = i
	var h := float(b.get_instance_id() % 997) / 997.0 * TAU
	return (FLAGS[best] as Vector3) + Vector3(cos(h), 0.0, sin(h)) * 1.1


# ---------------------------------------------------------------------------
# 레벨 업 / 공방 연출
# ---------------------------------------------------------------------------

func _on_leveled_up(b: Brawler) -> void:
	_burst(b.global_position + Vector3(0.0, 0.3, 0.0), Color(1.0, 0.85, 0.35), 20, 0.08, 5.0, -3.0, 0.9, 25.0)
	popup_text(b.global_position + Vector3(0.0, 2.6, 0.0), "레벨 업! Lv%d" % b.level, Color(1.0, 0.85, 0.35), 1.0)
	if b.is_player:
		Sfx.play("levelup", null, -2.0, 0.0)
		_up_pending += 1
		if not _up_panel.visible:
			_show_upgrade_choice()
	else:
		var opts := b.upgrade_options(1)
		if not opts.is_empty():
			b.apply_upgrade(opts[0])


func _show_upgrade_choice() -> void:
	if _up_pending <= 0 or player == null:
		_up_panel.visible = false
		return
	_up_options = player.upgrade_options(3)
	if _up_options.is_empty():
		_up_pending = 0
		_up_panel.visible = false
		return
	_up_title.text = "레벨 업! 강화를 고르세요 (1 · 2 · 3 키 또는 클릭)"
	for i in _up_buttons.size():
		var btn := _up_buttons[i]
		btn.visible = i < _up_options.size()
		if btn.visible:
			var info: Array = Brawler.UPGRADES[_up_options[i]]
			btn.text = "%d. %s\n%s" % [i + 1, info[0], info[1]]
	_up_panel.visible = true


func _pick_upgrade(i: int) -> void:
	if not _up_panel.visible or i >= _up_options.size() or player == null:
		return
	var id: String = _up_options[i]
	player.apply_upgrade(id)
	popup_text(player.global_position + Vector3(0.0, 2.4, 0.0), Brawler.UPGRADES[id][0], Color(0.6, 1.0, 0.7), 0.8)
	Sfx.play("crown", null, -4.0, 0.0)
	_up_pending -= 1
	_up_panel.visible = false
	_show_upgrade_choice()


func _poll_upgrade_keys() -> void:
	if not _up_panel.visible:
		return
	for i in 3:
		if Input.is_action_just_pressed("pick%d" % (i + 1)):
			_pick_upgrade(i)
			return


func _on_clash(b: Brawler, other: Brawler, kind: String) -> void:
	var mid := b.global_position + Vector3(0.0, 1.0, 0.0)
	if other != null:
		mid = (b.global_position + other.global_position) * 0.5 + Vector3(0.0, 1.0, 0.0)
	var involved := b.is_player or (other != null and other.is_player)
	match kind:
		"block":
			Sfx.play("block", b.global_position, -2.0)
			_burst(mid, Color(0.7, 0.85, 1.0), 8, 0.06, 6.0, 4.0, 0.25, 70.0)
			if involved:
				popup_text(b.global_position + Vector3(0.0, 2.2, 0.0), "막기", Color(0.7, 0.85, 1.0), 0.6)
		"parry":
			Sfx.play("parry", b.global_position, 0.0)
			_burst(mid, Color(1.0, 1.0, 0.85), 26, 0.08, 9.0, 2.0, 0.45, 180.0)
			spawn_shockwave(b.global_position, 2.2, Color(1.0, 0.95, 0.7))
			popup_text(b.global_position + Vector3(0.0, 2.4, 0.0), "간파!", Color(1.0, 0.9, 0.4), 1.3)
			if involved:
				hit_stop(0.22, 0.08)
				screen_flash(0.22)
				shake(0.4)
		"guard_break":
			popup_text(mid + Vector3(0.0, 1.2, 0.0), "가드 브레이크!", Color(1.0, 0.55, 0.2), 1.2)
			Sfx.play("smash", b.global_position, 0.0)
		"throw":
			popup_text(mid + Vector3(0.0, 1.2, 0.0), "던지기!", Color(1.0, 0.8, 0.5), 1.0)
		"whiff":
			if involved:
				popup_text(b.global_position + Vector3(0.0, 2.2, 0.0), "헛잡기", Color(0.7, 0.7, 0.7), 0.7)
		"counter":
			popup_text(b.global_position + Vector3(0.0, 2.4, 0.0), "반격!", Color(1.0, 0.4, 0.3), 1.2)


func popup_text(pos: Vector3, text: String, color: Color, size_k: float) -> void:
	var l := Label3D.new()
	l.text = text
	l.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	l.no_depth_test = true
	l.font_size = int(54 * size_k)
	l.outline_size = 12
	l.pixel_size = 0.007
	l.modulate = color
	add_child(l)
	l.global_position = pos
	l.scale = Vector3.ONE * 0.5
	var tw := l.create_tween()
	tw.tween_property(l, "scale", Vector3.ONE, 0.14).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	tw.tween_property(l, "position:y", pos.y + 0.5, 0.6)
	tw.parallel().tween_property(l, "modulate:a", 0.0, 0.4).set_delay(0.25)
	tw.tween_callback(l.queue_free)


## 항공 연출 카메라. 팀 훑기는 진영 위 높은 곳에서 대열을 따라 쫙 미끄러지고,
## 전체 무빙샷은 광장 위를 청팀 쪽에서 홍팀 쪽으로 크게 돌아 넘어간다.
func _intro_camera() -> void:
	if _intro_shot == 2:
		var p := smoothstep(0.0, 1.0, minf(_intro_t / INTRO_WIDE_TIME, 1.0))
		var a := lerpf(-0.95, 0.95, p)
		var eye := Vector3(sin(a) * 21.0, lerpf(17.5, 14.5, sin(p * PI) * 0.6 + p * 0.4), cos(a) * 17.0)
		camera.look_at_from_position(eye, Vector3(0.0, 0.0, 0.3))
		return
	var side := -1.0 if _intro_shot == 0 else 1.0
	var p2 := smoothstep(0.0, 1.0, minf(_intro_t / INTRO_TEAM_TIME, 1.0))
	var z := lerpf(-5.5, 5.0, p2) if _intro_shot == 0 else lerpf(5.0, -5.5, p2)
	var x := side * 8.6
	var eye2 := Vector3(x + side * 4.2, lerpf(10.5, 8.5, p2), z + 3.2)
	camera.look_at_from_position(eye2, Vector3(x - side * 0.4, 0.0, z * 0.85))


func _unhandled_input(event: InputEvent) -> void:
	if _intro_shot >= 0 and not _intro_skip and (event.is_action_pressed("attack") or event.is_action_pressed("ui_accept")):
		_intro_skip = true  # 연출 건너뛰기
		return
	if event.is_action_pressed("pause") and not _match_over:
		_set_paused(not get_tree().paused)
	elif event.is_action_pressed("restart") and not get_tree().paused:
		_restart()


func _restart() -> void:
	Engine.time_scale = 1.0
	get_tree().paused = false
	get_tree().reload_current_scene()


func _to_menu() -> void:
	Engine.time_scale = 1.0
	get_tree().paused = false
	get_tree().change_scene_to_file("res://scenes/Menu.tscn")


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
	_add_action("special", [_key(KEY_L), _key(KEY_E)])
	_add_action("dash", [_key(KEY_SPACE)])
	_add_action("guard", [_key(KEY_Q), _key(KEY_I), _key(KEY_SHIFT)])
	_add_action("grab", [_key(KEY_F), _key(KEY_U)])
	_add_action("pick1", [_key(KEY_1)])
	_add_action("pick2", [_key(KEY_2)])
	_add_action("pick3", [_key(KEY_3)])
	_add_action("restart", [_key(KEY_R)])
	_add_action("pause", [_key(KEY_ESCAPE), _key(KEY_P)])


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
	_env.ambient_light_energy = 0.7
	_env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	_env.ssao_enabled = true
	_env.glow_enabled = true
	_env.glow_intensity = 0.9
	_env.glow_bloom = 0.05
	_env.glow_hdr_threshold = 1.0
	# 밤에 짙어지는 푸른 안개 (낮에는 0)
	_env.fog_enabled = true
	_env.fog_light_color = Color(0.2, 0.25, 0.4)
	_env.fog_density = 0.0
	var we := WorldEnvironment.new()
	we.name = "WorldEnvironment"
	we.environment = _env
	add_child(we)

	_sun = DirectionalLight3D.new()
	_sun.name = "Sun"
	_sun.rotation_degrees = Vector3(-50.0, -40.0, 0.0)
	_sun.light_color = DAY_SUN
	_sun.light_energy = 1.3
	_sun.shadow_enabled = true
	add_child(_sun)

	# 밤 반딧불
	_fireflies = CPUParticles3D.new()
	_fireflies.name = "Fireflies"
	_fireflies.emitting = false
	_fireflies.amount = 90
	_fireflies.lifetime = 5.0
	_fireflies.position = Vector3(0.0, 1.6, -1.0)
	_fireflies.emission_shape = CPUParticles3D.EMISSION_SHAPE_BOX
	_fireflies.emission_box_extents = Vector3(13.0, 1.4, 9.0)
	_fireflies.direction = Vector3.UP
	_fireflies.spread = 180.0
	_fireflies.gravity = Vector3(0.0, 0.08, 0.0)
	_fireflies.initial_velocity_min = 0.05
	_fireflies.initial_velocity_max = 0.35
	var ramp := Gradient.new()
	ramp.set_color(0, Color(1, 1, 1, 0))
	ramp.set_color(1, Color(1, 1, 1, 0))
	ramp.add_point(0.25, Color(1, 1, 1, 1))
	ramp.add_point(0.75, Color(1, 1, 1, 1))
	_fireflies.color_ramp = ramp
	var dot := QuadMesh.new()
	dot.size = Vector2(0.07, 0.07)
	var fm := StandardMaterial3D.new()
	fm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	fm.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	fm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	fm.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	fm.vertex_color_use_as_albedo = true
	fm.albedo_color = Color(1.0, 0.85, 0.45)
	dot.material = fm
	_fireflies.mesh = dot
	add_child(_fireflies)


func _build_camera() -> void:
	camera = Camera3D.new()
	camera.name = "Camera3D"
	camera.fov = CAM_FOV
	add_child(camera)
	if player:
		_cam_focus = player.global_position
	camera.look_at_from_position(_cam_focus + CAM_OFFSET, _cam_focus + CAM_LOOK)
	camera.current = true


## 낮 → 밤: 하늘·앰비언트·태양을 어둡게, 푸른 안개, 등불 점등, 반딧불, 오라/무기 발광 강화.
func _enter_night_phase() -> void:
	is_night = true
	var tw := create_tween().set_parallel(true).set_trans(Tween.TRANS_SINE)
	tw.tween_property(_env, "background_color", NIGHT_SKY, 3.0)
	tw.tween_property(_env, "ambient_light_color", NIGHT_AMBIENT, 3.0)
	tw.tween_property(_env, "ambient_light_energy", 0.4, 3.0)
	tw.tween_property(_env, "fog_density", 0.018, 3.0)
	tw.tween_property(_sun, "light_energy", 0.15, 3.0)
	tw.tween_property(_sun, "light_color", NIGHT_SUN, 3.0)
	for i in _lanterns.size():
		var delay := 0.8 + 0.12 * float(i)
		tw.tween_property(_lanterns[i], "light_energy", 2.4, 0.6).set_delay(delay)
	for i in _lantern_mats.size():
		tw.tween_property(_lantern_mats[i], "emission_energy_multiplier", 4.0, 0.6).set_delay(0.8 + 0.12 * float(i))
	_fireflies.emitting = true
	for b: Brawler in fighters:
		b.set_night(true)
	_show_banner("해가 졌다 — 등불이 켜진다!", Color(1.0, 0.8, 0.45))
	Sfx.play("go", null, -6.0, 0.0)
	Sfx.music("night")


# ---------------------------------------------------------------------------
# 맵: 높인 사각 돌 광장 + 벽돌 성벽 + 성문/붉은 창살 문루 + 목조 건물 + 가로등 + 소품
# (y = 0 이 광장 바닥, 주변 흙바닥은 y = -0.35)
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
	mesh.radial_segments = 8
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


func _node(parent: Node3D, pos: Vector3, yaw: float = 0.0) -> Node3D:
	var n := Node3D.new()
	n.position = pos
	n.rotation.y = yaw
	parent.add_child(n)
	return n


func _build_arena() -> void:
	var map := Node3D.new()
	map.name = "Map"
	add_child(map)

	_mat_stone = PixelTex.mat(PixelTex.stone_tiles())
	_mat_curb = PixelTex.mat(PixelTex.stone_tiles(), Color(0.8, 0.8, 0.82), 1.0)
	_mat_brick = PixelTex.mat(PixelTex.bricks())
	_mat_wood = PixelTex.mat(PixelTex.wood(), Color.WHITE, 1.0)
	_mat_dark_wood = PixelTex.mat(PixelTex.wood(), Color(0.6, 0.5, 0.45), 1.0)
	_mat_roof = PixelTex.mat(PixelTex.roof_tiles(), Color.WHITE, 1.0)
	_mat_red = _m(Color(0.66, 0.14, 0.1))
	var dirt := PixelTex.mat(PixelTex.dirt(), Color.WHITE, 0.25)
	var grass := PixelTex.mat(PixelTex.grass(), Color.WHITE, 0.25)

	# 흙바닥 + 잔디밭 + 남쪽 흙길
	_box(Vector3(80.0, 0.1, 70.0), Vector3(0.0, -0.4, 0.0), dirt, map)
	_box(Vector3(9.0, 0.06, 12.0), Vector3(-15.0, -0.34, -2.0), grass, map)
	_box(Vector3(7.0, 0.06, 9.0), Vector3(-4.6, -0.34, 12.5), grass, map)
	_box(Vector3(7.0, 0.06, 9.0), Vector3(4.6, -0.34, 12.5), grass, map)
	_box(Vector3(30.0, 0.06, 6.0), Vector3(0.0, -0.34, -17.0), grass, map)

	# 높인 돌 광장 + 테두리 돌
	var pw := ARENA_HALF.x * 2.0 + 0.8
	var pd := ARENA_HALF.y * 2.0 + 0.8
	_box(Vector3(pw + 0.6, 0.42, pd + 0.6), Vector3(0.0, -0.23, 0.0), _mat_curb, map)
	_box(Vector3(pw, 0.4, pd), Vector3(0.0, -0.2, 0.0), _mat_stone, map)
	# 성문까지 이어지는 돌길
	_box(Vector3(4.4, 0.12, 4.4), Vector3(0.0, -0.3, -pd * 0.5 - 2.0), _mat_stone, map)

	_build_wall(map, pd * 0.5 + 4.2)

	# 목조 건물들
	_build_booth(_node(map, Vector3(-7.8, -0.35, -9.6)))
	_build_house(_node(map, Vector3(8.6, -0.35, -9.3)), Vector3(7.0, 2.2, 2.4), false)
	_build_house(_node(map, Vector3(15.5, -0.35, -7.2), -0.2), Vector3(5.0, 2.4, 3.2), true)
	_build_house(_node(map, Vector3(-16.5, -0.35, -8.5), 0.15), Vector3(5.0, 2.2, 3.0), false)
	# 화면 앞쪽 모서리의 큰 지붕
	_build_house(_node(map, Vector3(-11.0, -0.35, 12.2)), Vector3(9.0, 2.6, 4.0), false)
	_build_house(_node(map, Vector3(14.0, -0.35, 9.5), PI * 0.5), Vector3(7.0, 2.6, 3.6), true)

	# 가로등 (광장 둘레 + 성문 양옆)
	var lamp_spots := [
		Vector3(-12.7, 0, -6.6), Vector3(12.7, 0, -6.6), Vector3(-12.7, 0, 0.0), Vector3(12.7, 0, 0.0),
		Vector3(-12.7, 0, 6.6), Vector3(12.7, 0, 6.6), Vector3(-3.0, 0, -10.2), Vector3(3.0, 0, -10.2),
		Vector3(4.0, 0, 10.4), Vector3(-4.0, 0, 10.4),
	]
	for p: Vector3 in lamp_spots:
		_build_lamp_post(map, Vector3(p.x, -0.35, p.z))

	# 광장 네 모서리 석등
	for sx: float in [-1.0, 1.0]:
		for sz: float in [-1.0, 1.0]:
			_build_stone_lantern(map, Vector3(sx * (ARENA_HALF.x + 0.15), 0.0, sz * (ARENA_HALF.y + 0.15)))

	# 소품: 수련용 허수아비, 통, 상자, 이정표, 울타리, 우물 도르래 대신 평상
	# 양 진영 출발선(팀 색 띠)
	for t in 2:
		var line_m := StandardMaterial3D.new()
		line_m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		line_m.albedo_color = (TEAM_COLORS[t] as Color).lerp(Color.WHITE, 0.15)
		var lx := (-1.0 if t == 0 else 1.0) * 6.6
		_box(Vector3(0.14, 0.02, ARENA_HALF.y * 2.0 - 1.0), Vector3(lx, 0.005, 0.0), line_m, map)
	_build_dummy(map, Vector3(-14.0, -0.35, -2.6))
	_build_dummy(map, Vector3(-14.8, -0.35, 1.2))
	_build_dummy(map, Vector3(-16.0, -0.35, -0.6))
	_build_barrel(map, Vector3(12.3, -0.35, -4.4))
	_build_barrel(map, Vector3(12.9, -0.35, -3.6))
	_box(Vector3(0.7, 0.7, 0.7), Vector3(12.0, 0.0, -7.6), _mat_wood, map)
	_box(Vector3(0.6, 0.6, 0.6), Vector3(12.1, 0.65, -7.6), _mat_wood, map)
	_box(Vector3(2.0, 0.35, 1.0), Vector3(14.2, -0.15, 2.5), _mat_wood, map)   # 평상
	var sign_post := _node(map, Vector3(-13.2, -0.35, 4.6), 0.3)
	_box(Vector3(0.14, 1.4, 0.14), Vector3(0.0, 0.7, 0.0), _mat_wood, sign_post)
	_box(Vector3(0.9, 0.22, 0.06), Vector3(0.2, 1.2, 0.0), _mat_wood, sign_post)
	_build_fence(map, Vector3(-17.0, -0.35, 8.4), Vector3(-6.0, -0.35, 8.4))
	_build_fence(map, Vector3(-18.0, -0.35, -5.0), Vector3(-18.0, -0.35, 6.0))


## 북쪽 벽돌 성벽 + 성문 + 문루
func _build_wall(map: Node3D, dist: float) -> void:
	var z := -dist
	var base_y := -0.35
	var h := 4.4
	var gate_w := 4.0
	var wall_len := 26.0
	_box(Vector3(wall_len, h, 1.4), Vector3(-(gate_w * 0.5 + wall_len * 0.5), base_y + h * 0.5, z), _mat_brick, map)
	_box(Vector3(wall_len, h, 1.4), Vector3(gate_w * 0.5 + wall_len * 0.5, base_y + h * 0.5, z), _mat_brick, map)
	_box(Vector3(gate_w, 1.2, 1.4), Vector3(0.0, base_y + h - 0.6, z), _mat_brick, map)
	# 벽 위 띠 + 여장
	var cap := _m(Color(0.55, 0.56, 0.58))
	_box(Vector3(wall_len * 2.0 + gate_w, 0.2, 1.6), Vector3(0.0, base_y + h + 0.1, z), cap, map)
	var x := -wall_len - gate_w * 0.5 + 0.5
	while x < wall_len + gate_w * 0.5:
		if absf(x) > 6.6:
			_box(Vector3(0.7, 0.5, 0.5), Vector3(x, base_y + h + 0.45, z + 0.5), _mat_brick, map)
		x += 1.25
	# 밝은 돌 문틀 + 붉은 문짝(열림)
	var frame := _m(Color(0.75, 0.74, 0.72))
	_box(Vector3(0.4, 3.2, 1.6), Vector3(-gate_w * 0.5, base_y + 1.6, z), frame, map)
	_box(Vector3(0.4, 3.2, 1.6), Vector3(gate_w * 0.5, base_y + 1.6, z), frame, map)
	_box(Vector3(gate_w + 0.4, 0.4, 1.6), Vector3(0.0, base_y + 3.2, z), frame, map)
	_box(Vector3(0.16, 3.0, 1.3), Vector3(-gate_w * 0.5 + 0.3, base_y + 1.5, z - 1.3), _mat_red, map)
	_box(Vector3(0.16, 3.0, 1.3), Vector3(gate_w * 0.5 - 0.3, base_y + 1.5, z - 1.3), _mat_red, map)
	# 문루: 기단 + 짙은 나무 몸체 + 붉은 창살 창 + 붉은 기둥 + 기와지붕
	var top := base_y + h + 0.2
	_box(Vector3(12.0, 0.3, 2.8), Vector3(0.0, top + 0.15, z), cap, map)
	_box(Vector3(10.6, 2.0, 2.2), Vector3(0.0, top + 1.3, z), _mat_dark_wood, map)
	var lattice := PixelTex.mat(PixelTex.lattice(), Color.WHITE, 1.0)
	_box(Vector3(9.8, 1.1, 0.05), Vector3(0.0, top + 1.35, z + 1.12), lattice, map)
	for px: float in [-5.1, -2.55, 0.0, 2.55, 5.1]:
		_box(Vector3(0.24, 2.0, 0.24), Vector3(px, top + 1.3, z + 1.15), _mat_red, map)
	_box(Vector3(10.6, 0.22, 0.26), Vector3(0.0, top + 0.4, z + 1.15), _mat_red, map)
	_roof(map, Vector3(0.0, top + 2.35, z), Vector3(12.4, 1.4, 3.8))
	# 성문 홍등
	for gx: float in [-2.6, 2.6]:
		_build_hanging_lantern(map, Vector3(gx, base_y + 2.6, z + 0.9))


## 기와지붕: 처마판 + 삼각 지붕 + 용마루
func _roof(parent: Node3D, base: Vector3, size: Vector3) -> void:
	_box(Vector3(size.x, 0.16, size.z), base, _mat_roof, parent)
	var prism := PrismMesh.new()
	prism.size = Vector3(size.z * 0.9, size.y, size.x * 0.94)
	var roof := _place_mesh(prism, base + Vector3(0.0, size.y * 0.5 + 0.08, 0.0), _mat_roof, parent)
	roof.rotation.y = PI * 0.5
	_box(Vector3(size.x * 0.96, 0.2, 0.28), base + Vector3(0.0, size.y + 0.1, 0.0), _m(Color(0.2, 0.22, 0.25)), parent)


## 목조 건물 (red = 붉은 기둥의 정자형)
func _build_house(n: Node3D, size: Vector3, red: bool) -> void:
	_box(Vector3(size.x + 0.4, 0.35, size.z + 0.4), Vector3(0.0, 0.17, 0.0), _m(Color(0.55, 0.53, 0.5)), n)
	_box(Vector3(size.x, size.y, size.z), Vector3(0.0, 0.35 + size.y * 0.5, 0.0), _mat_dark_wood if not red else _m(Color(0.9, 0.87, 0.78)), n)
	# 앞면 문/창 (어두운 구멍)
	var hole := _m(Color(0.1, 0.08, 0.07))
	var hx := -size.x * 0.5 + 1.0
	while hx < size.x * 0.5 - 0.5:
		_box(Vector3(0.9, 1.2, 0.05), Vector3(hx, 0.35 + 1.0, size.z * 0.5 + 0.02), hole, n)
		hx += 1.8
	var post := _mat_red if red else _mat_wood
	for px: float in [-size.x * 0.5, 0.0, size.x * 0.5]:
		_box(Vector3(0.2, size.y, 0.2), Vector3(px, 0.35 + size.y * 0.5, size.z * 0.5 + 0.08), post, n)
	if red:
		_box(Vector3(size.x, 0.25, 0.1), Vector3(0.0, 0.35 + size.y - 0.15, size.z * 0.5 + 0.1), _m(Color(0.2, 0.55, 0.45)), n)
	_roof(n, Vector3(0.0, 0.35 + size.y + 0.05, 0.0), Vector3(size.x + 1.2, 1.2, size.z + 1.4))


## 작은 목조 부스 (외쪽 경사 지붕)
func _build_booth(n: Node3D) -> void:
	for px: float in [-1.1, 1.1]:
		for pz: float in [-0.8, 0.8]:
			_box(Vector3(0.14, 2.3, 0.14), Vector3(px, 1.15, pz), _mat_wood, n)
	_box(Vector3(2.4, 2.1, 0.1), Vector3(0.0, 1.05, -0.8), _mat_wood, n)
	_box(Vector3(0.1, 2.1, 1.6), Vector3(-1.1, 1.05, 0.0), _mat_wood, n)
	_box(Vector3(2.3, 0.9, 0.3), Vector3(0.0, 0.45, 0.75), _mat_wood, n)
	var roof := _box(Vector3(2.9, 0.12, 2.3), Vector3(0.0, 2.45, 0.0), _mat_roof, n)
	roof.rotation.x = 0.25


func _build_lamp_post(map: Node3D, ground: Vector3) -> void:
	var to_center := Vector2(-ground.x, -ground.z).normalized()
	var n := _node(map, ground, atan2(-to_center.y, to_center.x))
	_box(Vector3(0.16, 2.6, 0.16), Vector3(0.0, 1.3, 0.0), _mat_wood, n)
	_box(Vector3(0.7, 0.1, 0.1), Vector3(0.3, 2.5, 0.0), _mat_wood, n)
	var glow := _m(Color(0.95, 0.45, 0.2))
	glow.emission_enabled = true
	glow.emission = LANTERN_COLOR
	glow.emission_energy_multiplier = 0.15
	_lantern_mats.append(glow)
	_box(Vector3(0.3, 0.38, 0.3), Vector3(0.6, 2.18, 0.0), glow, n)
	_box(Vector3(0.38, 0.06, 0.38), Vector3(0.6, 2.4, 0.0), _m(Color(0.15, 0.12, 0.1)), n)
	var light := OmniLight3D.new()
	light.position = Vector3(0.6, 1.9, 0.0)
	light.light_color = LANTERN_COLOR
	light.light_energy = 0.0
	light.omni_range = 5.0
	n.add_child(light)
	_lanterns.append(light)


func _build_stone_lantern(map: Node3D, pos: Vector3) -> void:
	var n := _node(map, pos)
	var granite := _m(Color(0.66, 0.65, 0.62))
	_box(Vector3(0.6, 0.2, 0.6), Vector3(0.0, 0.1, 0.0), granite, n)
	_box(Vector3(0.22, 0.6, 0.22), Vector3(0.0, 0.5, 0.0), granite, n)
	var glow := _m(Color(1.0, 0.88, 0.6))
	glow.emission_enabled = true
	glow.emission = LANTERN_COLOR
	glow.emission_energy_multiplier = 0.0
	_lantern_mats.append(glow)
	_box(Vector3(0.36, 0.32, 0.36), Vector3(0.0, 0.96, 0.0), glow, n)
	_box(Vector3(0.64, 0.14, 0.64), Vector3(0.0, 1.19, 0.0), granite, n)
	_box(Vector3(0.3, 0.12, 0.3), Vector3(0.0, 1.32, 0.0), granite, n)
	var light := OmniLight3D.new()
	light.position = Vector3(0.0, 1.0, 0.0)
	light.light_color = LANTERN_COLOR
	light.light_energy = 0.0
	light.omni_range = 4.0
	n.add_child(light)
	_lanterns.append(light)


func _build_hanging_lantern(map: Node3D, pos: Vector3) -> void:
	var glow := _m(Color(0.9, 0.2, 0.15))
	glow.emission_enabled = true
	glow.emission = Color(1.0, 0.3, 0.15)
	glow.emission_energy_multiplier = 0.2
	_lantern_mats.append(glow)
	_box(Vector3(0.36, 0.5, 0.36), pos, glow, map)
	_box(Vector3(0.42, 0.06, 0.42), pos + Vector3(0.0, 0.28, 0.0), _m(Color(0.15, 0.1, 0.08)), map)
	var light := OmniLight3D.new()
	light.position = pos + Vector3(0.0, -0.2, 0.4)
	light.light_color = Color(1.0, 0.5, 0.3)
	light.light_energy = 0.0
	light.omni_range = 4.5
	map.add_child(light)
	_lanterns.append(light)


func _build_dummy(map: Node3D, pos: Vector3) -> void:
	var n := _node(map, pos, randf_range(-0.4, 0.4))
	var straw := _m(Color(0.8, 0.68, 0.4))
	_box(Vector3(0.16, 1.3, 0.16), Vector3(0.0, 0.65, 0.0), _mat_wood, n)
	_box(Vector3(1.0, 0.12, 0.12), Vector3(0.0, 1.05, 0.0), _mat_wood, n)
	_box(Vector3(0.4, 0.5, 0.3), Vector3(0.0, 0.9, 0.0), straw, n)
	_box(Vector3(0.34, 0.34, 0.34), Vector3(0.0, 1.45, 0.0), straw, n)


func _build_barrel(map: Node3D, pos: Vector3) -> void:
	_cyl(0.32, 0.32, 0.8, pos + Vector3(0.0, 0.4, 0.0), _mat_wood, map)
	_cyl(0.34, 0.34, 0.08, pos + Vector3(0.0, 0.62, 0.0), _m(Color(0.25, 0.22, 0.2)), map)
	_cyl(0.34, 0.34, 0.08, pos + Vector3(0.0, 0.18, 0.0), _m(Color(0.25, 0.22, 0.2)), map)


func _build_fence(map: Node3D, a: Vector3, b: Vector3) -> void:
	var d := b - a
	var length := d.length()
	var n := _node(map, a, atan2(-d.z, d.x))
	var count := int(length / 1.1)
	for i in count + 1:
		_box(Vector3(0.12, 0.9, 0.12), Vector3(float(i) * length / float(count), 0.45, 0.0), _mat_wood, n)
	_box(Vector3(length, 0.08, 0.06), Vector3(length * 0.5, 0.7, 0.0), _mat_wood, n)
	_box(Vector3(length, 0.08, 0.06), Vector3(length * 0.5, 0.35, 0.0), _mat_wood, n)


# ---------------------------------------------------------------------------
# 캐릭터 스폰 / 점수
# ---------------------------------------------------------------------------

func _spawn_fighters() -> void:
	# [이름, 무기, 옷, 장식, 오라, 머리 장식, 머리색]
	var roster := [
		["플레이어", "greatsword", Color(0.95, 0.94, 0.88), Color(0.15, 0.2, 0.4), Color(0.35, 0.85, 1.0), "gat", Color(0.08, 0.06, 0.06)],
		["창술사 무진", "spear", Color(0.25, 0.35, 0.65), Color(0.85, 0.7, 0.3), Color(1.0, 0.55, 0.15), "helmet", Color(0.1, 0.08, 0.06)],
		["쌍검 설화", "twin_blade", Color(0.88, 0.3, 0.4), Color(0.95, 0.85, 0.4), Color(1.0, 0.35, 0.75), "topknot", Color(0.12, 0.08, 0.08)],
		["포교 강철", "greatsword", Color(0.28, 0.28, 0.3), Color(0.75, 0.2, 0.15), Color(1.0, 0.25, 0.2), "helmet", Color(0.05, 0.05, 0.05)],
		["선비 청운", "fan", Color(0.5, 0.78, 0.55), Color(0.15, 0.25, 0.18), Color(0.45, 1.0, 0.45), "gat", Color(0.08, 0.06, 0.06)],
		["검무 달래", "twin_blade", Color(0.97, 0.96, 0.98), Color(0.65, 0.15, 0.3), Color(0.8, 0.55, 1.0), "topknot", Color(0.1, 0.07, 0.07)],
		["도사 백운", "fan", Color(0.92, 0.92, 0.95), Color(0.3, 0.3, 0.35), Color(0.9, 0.95, 1.0), "gwanmo", Color(0.85, 0.85, 0.88)],
		["장군 호연", "greatsword", Color(0.75, 0.15, 0.12), Color(0.9, 0.75, 0.25), Color(1.0, 0.8, 0.2), "helmet", Color(0.08, 0.05, 0.04)],
		["낭인 흑풍", "spear", Color(0.15, 0.15, 0.18), Color(0.55, 0.1, 0.1), Color(0.7, 0.2, 1.0), "topknot", Color(0.05, 0.05, 0.05)],
		["궁녀 연화", "fan", Color(0.98, 0.85, 0.3), Color(0.8, 0.25, 0.35), Color(1.0, 0.6, 0.4), "topknot", Color(0.12, 0.08, 0.06)],
		["무관 철우", "spear", Color(0.6, 0.65, 0.7), Color(0.2, 0.3, 0.5), Color(0.3, 0.6, 1.0), "gwanmo", Color(0.08, 0.06, 0.06)],
		["협객 소율", "twin_blade", Color(0.3, 0.6, 0.65), Color(0.95, 0.95, 0.9), Color(0.3, 1.0, 0.85), "gat", Color(0.1, 0.07, 0.06)],
	]
	for i in roster.size():
		var r: Array = roster[i]
		var b := Brawler.new()
		b.name = "Brawler%d" % i
		if i == 0:
			b.data = GameState.player_data()
		else:
			b.data = FighterData.make_preset(r[1], r[0], r[2], r[3], r[4], r[5], r[6])
		b.is_player = i == 0
		b.team = 0 if i < TEAM_SIZE else 1
		b.arena = self
		b.process_mode = Node.PROCESS_MODE_PAUSABLE
		add_child(b)
		# 청팀은 서쪽 끝, 홍팀은 동쪽 끝에 진형으로 서서 광장 가운데를 바라본다
		b.global_position = formation_position(b.team, i % TEAM_SIZE)
		b.facing = Vector3(1.0 if b.team == 0 else -1.0, 0.0, 0.0)
		b.knocked_out.connect(_on_knocked_out)
		b.damaged.connect(_on_damaged)
		b.leveled_up.connect(_on_leveled_up)
		b.clash.connect(_on_clash)
		fighters.append(b)
		if b.is_player:
			player = b


func formation_position(team: int, slot: int) -> Vector3:
	var f: Vector2 = FORMATION[slot % FORMATION.size()]
	var side := -1.0 if team == 0 else 1.0
	return Vector3(f.x * side, 0.0, f.y)


func team_score(team: int) -> int:
	var total := team_bonus[team]
	for b: Brawler in fighters:
		if b.team == team:
			total += b.score
	return total


func team_kos(team: int) -> int:
	var total := 0
	for b: Brawler in fighters:
		if b.team == team:
			total += b.ko_count
	return total


## 자기 팀 진영(광장 절반)에서 적과 가장 멀리 떨어진 후보 지점.
func respawn_position(team: int = 0) -> Vector3:
	var best := Vector3.ZERO
	var best_d := -1.0
	var hx := ARENA_HALF.x - 1.2
	var hz := ARENA_HALF.y - 1.2
	var side := -1.0 if team == 0 else 1.0
	for i in 20:
		var cand := Vector3(side * randf_range(hx * 0.45, hx), 0.0, randf_range(-hz, hz))
		var nearest := INF
		for b: Brawler in fighters:
			if b.alive and b.team != team:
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
		attacker.gain_xp(KO_XP)
		msg = "%s ▶ %s  KO!  +%d" % [attacker.data.display_name, victim.data.display_name, pts]
		if attacker.streak >= 2:
			msg += "   %d연속 처치!" % attacker.streak
		if reversal:
			msg += "   왕관 탈환!"
		color = attacker.team_color().lerp(Color.WHITE, 0.35)
	victim.streak = 0
	spawn_hit_fx(victim.global_position + Vector3(0.0, 0.7, 0.0), victim.data.aura_color.lerp(Color.WHITE, 0.3), true, 2.0)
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
	var big := victim.last_hit_big
	var txt := "%d" % roundi(amount)
	if big:
		txt += "!"
		if not victim.is_player:
			col = Color(1.0, 0.6, 0.2)
	_spawn_damage_text(victim.global_position + Vector3(randf_range(-0.3, 0.3), 1.9, 0.0), txt, col, 1.6 if big else 1.0)
	var spark := Color(1.0, 0.95, 0.7) if attacker == null else attacker.data.aura_color.lerp(Color.WHITE, 0.5)
	spawn_hit_fx(victim.global_position + Vector3(0.0, 0.9, 0.0), spark, big or amount >= 20.0, 1.5 if big else 1.0)
	# 흰 섬광 조각(베인 자국)
	_burst(victim.global_position + Vector3(0.0, 0.9, 0.0), Color(1.0, 1.0, 1.0), 5, 0.05, 9.0, 0.0, 0.15, 180.0)
	if big:
		spawn_shockwave(victim.global_position, 1.6, spark)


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
		if b == current and not b.is_leader and b.is_player:
			Sfx.play("crown", null, -2.0, 0.0)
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


func _burst(pos: Vector3, color: Color, amount: int, size: float, speed: float, gravity: float, life: float, spread: float) -> void:
	var p := CPUParticles3D.new()
	var box := BoxMesh.new()
	box.size = Vector3.ONE * size
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.albedo_color = color
	box.material = m
	p.mesh = box
	p.one_shot = true
	p.explosiveness = 1.0
	p.amount = amount
	p.lifetime = life
	p.direction = Vector3.UP
	p.spread = spread
	p.initial_velocity_min = speed * 0.5
	p.initial_velocity_max = speed
	p.gravity = Vector3(0.0, -gravity, 0.0)
	p.damping_min = 2.0
	p.damping_max = 4.0
	p.scale_amount_min = 0.5
	p.scale_amount_max = 1.2
	p.emitting = false
	add_child(p)
	p.global_position = pos
	p.emitting = true
	get_tree().create_timer(life + 0.5, false).timeout.connect(p.queue_free)


## 타격 불꽃(네모 조각이 사방으로 튄다). big = 강한 타격, mult = KO 등 더 크게.
func spawn_hit_fx(pos: Vector3, color: Color, big: bool, mult: float = 1.0) -> void:
	var n := int((16 if big else 9) * mult)
	_burst(pos, color, n, 0.09 if big else 0.07, (7.0 if big else 5.0) * sqrt(mult), 10.0, 0.4, 180.0)


## 발밑 먼지(회피·리스폰).
func spawn_dust(pos: Vector3) -> void:
	_burst(pos + Vector3(0.0, 0.08, 0.0), Color(0.78, 0.74, 0.66), 8, 0.12, 2.2, 1.5, 0.5, 70.0)


## 베기 궤적: 허리 높이에 빛나는 초승달. flip이면 반대쪽에서 휩쓴다. 360도면 회전베기 고리.
func spawn_slash(pos: Vector3, face: Vector3, radius: float, arc_deg: float, color: Color, flip: float, big: bool) -> void:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var segs := 24
	var half := deg_to_rad(minf(arc_deg, 360.0)) * 0.5
	var core := color.lerp(Color.WHITE, 0.55)
	var radii := [radius * 0.45, radius * 0.86, radius]
	var alphas := [0.0, 1.0, 0.35]
	for i in segs:
		for ring in 2:
			var quad: Array[Vector3] = []
			var cols: Array[Color] = []
			for corner: Vector2i in [Vector2i(0, 0), Vector2i(1, 0), Vector2i(1, 1), Vector2i(0, 0), Vector2i(1, 1), Vector2i(0, 1)]:
				var si := i + corner.x
				var ri := ring + corner.y
				var k := float(si) / float(segs)
				var a := -half + 2.0 * half * k
				var lead := k if flip > 0.0 else 1.0 - k
				if arc_deg >= 360.0:
					lead = 0.6 + 0.4 * sin(k * TAU * 2.0)
				var r: float = radii[ri]
				quad.append(Vector3(sin(a) * r, 0.0, -cos(a) * r))
				var c := core
				c.a = (alphas[ri] as float) * pow(lead, 1.3)
				cols.append(c)
			for j in 6:
				st.set_color(cols[j])
				st.add_vertex(quad[j])
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.vertex_color_use_as_albedo = true
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	m.cull_mode = BaseMaterial3D.CULL_DISABLED
	var mi := MeshInstance3D.new()
	mi.mesh = st.commit()
	mi.material_override = m
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mi)
	mi.global_position = pos + Vector3(0.0, 0.75 if big else 0.95, 0.0)
	mi.rotation = Vector3(0.0, atan2(-face.x, -face.z), 0.12 * flip)
	mi.scale = Vector3.ONE * 0.8
	var life := 0.26 if big else 0.18
	var tw := mi.create_tween().set_parallel(true)
	tw.tween_property(mi, "scale", Vector3.ONE * (1.15 if big else 1.05), life).set_ease(Tween.EASE_OUT)
	tw.tween_property(m, "albedo_color:a", 0.0, life).set_delay(life * 0.35)
	tw.chain().tween_callback(mi.queue_free)


## 찌르기 궤적: 앞으로 뻗는 가는 빛줄기.
func spawn_thrust(pos: Vector3, face: Vector3, length: float, color: Color, big: bool) -> void:
	var box := BoxMesh.new()
	box.size = Vector3(0.12 if not big else 0.3, 0.12 if not big else 0.3, length)
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	m.albedo_color = color.lerp(Color.WHITE, 0.5)
	var mi := MeshInstance3D.new()
	mi.mesh = box
	mi.material_override = m
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mi)
	mi.global_position = pos + Vector3(0.0, 0.9, 0.0) + face * length * 0.5
	mi.rotation.y = atan2(-face.x, -face.z)
	var tw := mi.create_tween().set_parallel(true)
	tw.tween_property(mi, "scale:x", 0.1, 0.14)
	tw.tween_property(mi, "scale:y", 0.1, 0.14)
	tw.tween_property(m, "albedo_color:a", 0.0, 0.14)
	tw.chain().tween_callback(mi.queue_free)


## 바닥 충격파: 퍼져 나가며 사라지는 빛 고리.
func spawn_shockwave(pos: Vector3, radius: float, color: Color) -> void:
	var plane := PlaneMesh.new()
	plane.size = Vector2(2.0, 2.0)
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	m.albedo_texture = PixelTex.ring_glow()
	m.albedo_color = color.lerp(Color.WHITE, 0.3) * Color(1.6, 1.6, 1.6, 1.0)
	var mi := MeshInstance3D.new()
	mi.mesh = plane
	mi.material_override = m
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mi)
	mi.global_position = Vector3(pos.x, 0.06, pos.z)
	mi.scale = Vector3.ONE * 0.3
	var tw := mi.create_tween().set_parallel(true)
	tw.tween_property(mi, "scale", Vector3(radius, 1.0, radius), 0.32).set_ease(Tween.EASE_OUT).set_trans(Tween.TRANS_CUBIC)
	tw.tween_property(m, "albedo_color:a", 0.0, 0.32).set_delay(0.08)
	tw.chain().tween_callback(mi.queue_free)


## 특수기 이름을 머리 위에 크게 띄운다.
func show_skill_name(b: Brawler, text: String) -> void:
	var l := Label3D.new()
	l.text = text + "!"
	l.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	l.no_depth_test = true
	l.font_size = 64
	l.outline_size = 14
	l.pixel_size = 0.007
	l.modulate = b.team_color().lerp(Color(1.0, 0.95, 0.6), 0.5)
	add_child(l)
	l.global_position = b.global_position + Vector3(0.0, 2.7, 0.0)
	l.scale = Vector3.ONE * 0.4
	var tw := create_tween()
	tw.tween_property(l, "scale", Vector3.ONE, 0.15).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	tw.tween_interval(0.5)
	tw.tween_property(l, "modulate:a", 0.0, 0.3)
	tw.tween_callback(l.queue_free)
	if b.is_player:
		shake(0.15)


## 화면 전체가 하얗게 번쩍(마무리 일격).
func screen_flash(alpha: float) -> void:
	if _ui_root == null:
		return
	var r := ColorRect.new()
	r.color = Color(1.0, 1.0, 0.95, alpha)
	r.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_anchor(r, 0, 0, 1, 1, 0, 0, 0, 0)
	_ui_root.add_child(r)
	var tw := r.create_tween()
	tw.tween_property(r, "color:a", 0.0, 0.14)
	tw.tween_callback(r.queue_free)


func _spawn_damage_text(pos: Vector3, text: String, color: Color, scale_k: float = 1.0) -> void:
	var l := Label3D.new()
	l.text = text
	l.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	l.no_depth_test = true
	l.font_size = int(56 * scale_k)
	l.outline_size = 12
	l.pixel_size = 0.007
	l.modulate = color
	add_child(l)
	l.global_position = pos
	l.scale = Vector3.ONE * 1.8
	var tw := create_tween().set_parallel(true)
	tw.tween_property(l, "scale", Vector3.ONE, 0.12).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	tw.tween_property(l, "position:y", pos.y + 0.9, 0.6).set_ease(Tween.EASE_OUT)
	tw.tween_property(l, "modulate:a", 0.0, 0.6).set_delay(0.2)
	tw.chain().tween_callback(l.queue_free)


# ---------------------------------------------------------------------------
# 매치 흐름
# ---------------------------------------------------------------------------

## 항공 연출(청팀 훑기 → 광장 전체 무빙샷 → 홍팀 훑기) 뒤, 내 캐릭터 시점에서 5 4 3 2 1 → "돌격!".
## 연출 중 공격 키/엔터로 건너뛸 수 있다.
func _start_countdown() -> void:
	Sfx.music("")
	for b: Brawler in fighters:
		b.facing = Vector3(1.0 if b.team == 0 else -1.0, 0.0, 0.0)
	await _intro_cut(0, INTRO_TEAM_TIME)
	await _intro_cut(2, INTRO_WIDE_TIME)
	await _intro_cut(1, INTRO_TEAM_TIME)
	# 평소 시점으로 부드럽게 돌아와 카운트다운
	_blend_from = camera.global_transform
	_blend = 1.0
	_intro_shot = -1
	_show_banner("청팀  VS  홍팀 · 신호가 울리면 광장 가운데로!", Color(1.0, 0.92, 0.7))
	for n in range(COUNTDOWN_FROM, 0, -1):
		_big_label.text = str(n)
		_big_label.modulate = Color(1.0, 0.4, 0.3) if n <= 3 else Color.WHITE
		_big_label.pivot_offset = _big_label.size * 0.5
		_big_label.scale = Vector2(1.6, 1.6)
		var tw := create_tween()
		tw.tween_property(_big_label, "scale", Vector2.ONE, 0.25).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
		Sfx.play("beep", null, -4.0 if n > 1 else -1.0, 0.0)
		await get_tree().create_timer(0.8, false).timeout
	_big_label.modulate = Color(1.0, 0.85, 0.35)
	_big_label.text = "돌격!"
	Sfx.play("go", null, 0.0, 0.0)
	Sfx.music("day")
	shake(0.35)
	match_running = true
	for b: Brawler in fighters:
		b.start_charge()
	await get_tree().create_timer(0.9).timeout
	if match_running:
		_big_label.text = ""
		_big_label.modulate = Color.WHITE


func _end_match() -> void:
	match_running = false
	_match_over = true
	Engine.time_scale = 1.0
	var ranked := sorted_fighters()
	var s0 := team_score(0)
	var s1 := team_score(1)
	if s0 == s1:
		s0 = team_kos(0)
		s1 = team_kos(1)
	var winner_team := -1 if s0 == s1 else (0 if s0 > s1 else 1)
	var prev_best := GameState.best_score
	GameState.record_match(winner_team == player.team, player.score)
	Sfx.music("menu")
	Sfx.play("go", null, -2.0, 0.0)
	_big_label.text = ""
	_show_results(ranked, winner_team, player.score > prev_best and player.score > 0)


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
	_ui_root = root

	_timer_label = _label(46, HORIZONTAL_ALIGNMENT_CENTER)
	_anchor(_timer_label, 0.5, 0, 0.5, 0, -150, 8, 150, 64)
	root.add_child(_timer_label)

	_phase_label = _label(18, HORIZONTAL_ALIGNMENT_CENTER)
	_anchor(_phase_label, 0.5, 0, 0.5, 0, -150, 62, 150, 88)
	root.add_child(_phase_label)

	# 팀 점수: 타이머 양옆
	for t in 2:
		var tl := _label(30, HORIZONTAL_ALIGNMENT_RIGHT if t == 0 else HORIZONTAL_ALIGNMENT_LEFT)
		if t == 0:
			_anchor(tl, 0.5, 0, 0.5, 0, -400, 14, -80, 58)
		else:
			_anchor(tl, 0.5, 0, 0.5, 0, 80, 14, 400, 58)
		tl.modulate = (TEAM_COLORS[t] as Color).lerp(Color.WHITE, 0.25)
		root.add_child(tl)
		_team_labels.append(tl)

	var panel := Panel.new()
	panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.05, 0.04, 0.06, 0.55)
	sb.set_corner_radius_all(8)
	panel.add_theme_stylebox_override("panel", sb)
	_anchor(panel, 0, 0, 0, 0, 12, 12, 372, 300)
	root.add_child(panel)
	_rank_label = RichTextLabel.new()
	_rank_label.bbcode_enabled = true
	_rank_label.scroll_active = false
	_rank_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_rank_label.add_theme_font_size_override("normal_font_size", 16)
	_rank_label.add_theme_font_size_override("bold_font_size", 16)
	_anchor(_rank_label, 0, 0, 1, 1, 12, 8, -8, -6)
	panel.add_child(_rank_label)

	_banner_label = _label(28, HORIZONTAL_ALIGNMENT_CENTER)
	_anchor(_banner_label, 0, 0, 1, 0, 0, 124, 0, 164)
	_banner_label.modulate.a = 0.0
	root.add_child(_banner_label)

	_big_label = _label(56, HORIZONTAL_ALIGNMENT_CENTER)
	_big_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_anchor(_big_label, 0, 0, 1, 1, 0, -40, 0, -40)
	root.add_child(_big_label)

	_cd_label = _label(18, HORIZONTAL_ALIGNMENT_RIGHT)
	_anchor(_cd_label, 1, 1, 1, 1, -760, -64, -16, -38)
	root.add_child(_cd_label)

	# 깃발 상태(타이머 아래)
	for i in FLAGS.size():
		var fl := _label(26, HORIZONTAL_ALIGNMENT_CENTER)
		fl.text = "[" + FLAG_NAMES[i] + "]"
		_anchor(fl, 0.5, 0, 0.5, 0, -150 + i * 100, 86, -50 + i * 100, 118)
		root.add_child(fl)
		_flag_hud.append(fl)

	_lv_label = _label(18, HORIZONTAL_ALIGNMENT_LEFT)
	_anchor(_lv_label, 0, 1, 0, 1, 16, -64, 520, -38)
	root.add_child(_lv_label)

	# 레벨 업 강화 선택(게임은 멈추지 않는다: 1·2·3 키 또는 클릭)
	_up_panel = PanelContainer.new()
	_up_panel.add_theme_stylebox_override("panel", panel_style(0.9))
	_anchor(_up_panel, 0.5, 1, 0.5, 1, -420, -250, 420, -80)
	_up_panel.visible = false
	root.add_child(_up_panel)
	var ub := VBoxContainer.new()
	ub.add_theme_constant_override("separation", 8)
	_up_panel.add_child(ub)
	_up_title = _label(22, HORIZONTAL_ALIGNMENT_CENTER)
	_up_title.modulate = Color(1.0, 0.85, 0.4)
	ub.add_child(_up_title)
	var urow := HBoxContainer.new()
	urow.add_theme_constant_override("separation", 10)
	urow.alignment = BoxContainer.ALIGNMENT_CENTER
	ub.add_child(urow)
	for i in 3:
		var btn := make_button("", _pick_upgrade.bind(i), 16)
		btn.custom_minimum_size = Vector2(250, 64)
		btn.focus_mode = Control.FOCUS_NONE
		urow.add_child(btn)
		_up_buttons.append(btn)

	var hint := _label(16, HORIZONTAL_ALIGNMENT_CENTER)
	hint.text = "WASD 이동 · J 공격(연타 콤보) · K 돌진 베기 · L/E 특수기 · Q/Shift 막기(누르는 순간 패링) · F 잡기 · Space 회피 · ESC"
	hint.modulate = Color(1.0, 1.0, 1.0, 0.8)
	_anchor(hint, 0, 1, 1, 1, 0, -32, 0, -8)
	root.add_child(hint)


## 항공 컷 하나를 보여 주고 끝날 때까지(또는 건너뛸 때까지) 기다린다.
func _intro_cut(shot: int, duration: float) -> void:
	if _intro_skip:
		return
	if _intro_shot >= 0:
		_blend_from = camera.global_transform
		_blend = 1.0
	_intro_shot = shot
	_intro_t = 0.0
	if shot == 2:
		_show_banner("성문 광장 · 청팀 6  VS  홍팀 6", Color(1.0, 0.92, 0.7))
		Sfx.play("swing_heavy", null, -8.0, 0.0)
	else:
		_show_team_card(shot)
		var d := 0.5
		for b: Brawler in fighters:
			if b.team == shot:
				b.battle_cry(d)
				d += 0.22
	while _intro_t < duration and not _intro_skip:
		await get_tree().process_frame


## 팀 훑기 컷 위에 띄우는 팀 소개 띠: 화면 옆에서 미끄러져 들어와 잠시 머물다 사라진다.
func _show_team_card(team: int) -> void:
	var col: Color = TEAM_COLORS[team]
	var band := ColorRect.new()
	band.color = Color(col.r * 0.35, col.g * 0.35, col.b * 0.35, 0.78)
	band.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_anchor(band, 0, 1, 1, 1, 0, -150, 0, -40)
	_ui_root.add_child(band)
	var edge := ColorRect.new()
	edge.color = col.lerp(Color.WHITE, 0.2)
	edge.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_anchor(edge, 0, 0, 1, 0, 0, 0, 0, 4)
	band.add_child(edge)
	var title := _label(52, HORIZONTAL_ALIGNMENT_LEFT if team == 0 else HORIZONTAL_ALIGNMENT_RIGHT)
	title.text = "%s 진영" % TEAM_NAMES[team]
	title.modulate = col.lerp(Color.WHITE, 0.35)
	_anchor(title, 0, 0, 1, 0, 60, 6, -60, 70)
	band.add_child(title)
	var names := PackedStringArray()
	for b: Brawler in fighters:
		if b.team == team:
			names.append(b.data.display_name)
	var sub := _label(20, title.horizontal_alignment)
	sub.text = "  ·  ".join(names)
	_anchor(sub, 0, 0, 1, 0, 64, 70, -64, 100)
	band.add_child(sub)
	var vp_w := get_viewport().get_visible_rect().size.x
	band.position.x = -vp_w if team == 0 else vp_w
	var tw := band.create_tween()
	tw.tween_property(band, "position:x", 0.0, 0.25).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
	tw.tween_interval(INTRO_TEAM_TIME - 0.6)
	tw.tween_property(band, "modulate:a", 0.0, 0.25)
	tw.tween_callback(band.queue_free)
	Sfx.play("swing_heavy", null, -6.0, 0.0)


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
	if not match_running and not _match_over:
		_phase_label.text = "J · 클릭 · Enter: 연출 건너뛰기" if _intro_shot >= 0 else "양 진영 준비"
	else:
		_phase_label.text = "밤 · 등불 난전" if is_night else "낮 · 해 질 녘까지 %d초" % maxi(0, ceili(time_left - NIGHT_AT))
	for i in _flag_hud.size():
		var o := _flag_owner[i]
		var lean := _flag_prog[i]
		var col := Color(0.9, 0.85, 0.65)
		if o >= 0:
			col = (TEAM_COLORS[o] as Color).lerp(Color.WHITE, 0.25)
		elif absf(lean) > 0.05:
			col = (TEAM_COLORS[0 if lean < 0.0 else 1] as Color).lerp(Color(0.9, 0.85, 0.65), 0.55)
		_flag_hud[i].modulate = col
		_flag_hud[i].text = "[" + FLAG_NAMES[i] + "]" + ("" if o >= 0 or absf(lean) < 0.05 else " %d%%" % roundi(absf(lean) * 100.0))
	if player:
		var lv := "Lv %d" % player.level
		lv += "  (최대)" if player.level >= Brawler.MAX_LEVEL else "  경험치 %d%%" % roundi(player.xp_ratio() * 100.0)
		if _up_pending > 0:
			lv += "   ▶ 강화 선택 대기 %d" % _up_pending
		if player.guarding:
			lv += "   [막는 중]"
		if player._counter > 0.0:
			lv += "   반격 준비!"
		_lv_label.text = lv
	_team_labels[0].text = "청팀 %d" % team_score(0)
	_team_labels[1].text = "%d 홍팀" % team_score(1)

	var lines := PackedStringArray()
	var rank := 1
	for b: Brawler in sorted_fighters():
		var hex := b.team_color().lerp(Color.WHITE, 0.35).to_html(false)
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
		var sp := "준비" if player.special_cd_left() <= 0.0 else "%.1fs" % player.special_cd_left()
		_cd_label.text = "공격 %s  ·  돌진 베기 %s  ·  %s %s  ·  회피 %s" % [atk, sk, player.special_name(), sp, da]


# ---------------------------------------------------------------------------
# 일시정지 / 결과 화면
# ---------------------------------------------------------------------------

static func panel_style(alpha: float = 0.88) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.09, 0.07, 0.08, alpha)
	sb.border_color = Color(0.85, 0.65, 0.3)
	sb.set_border_width_all(3)
	sb.set_corner_radius_all(10)
	sb.set_content_margin_all(22)
	return sb


static func make_button(text: String, cb: Callable, font: int = 22) -> Button:
	var b := Button.new()
	b.text = text
	b.custom_minimum_size = Vector2(220, 52)
	b.add_theme_font_size_override("font_size", font)
	var normal := StyleBoxFlat.new()
	normal.bg_color = Color(0.55, 0.16, 0.12)
	normal.border_color = Color(0.95, 0.75, 0.35)
	normal.set_border_width_all(2)
	normal.set_corner_radius_all(8)
	var hover := normal.duplicate() as StyleBoxFlat
	hover.bg_color = Color(0.72, 0.24, 0.16)
	var pressed := normal.duplicate() as StyleBoxFlat
	pressed.bg_color = Color(0.4, 0.1, 0.08)
	b.add_theme_stylebox_override("normal", normal)
	b.add_theme_stylebox_override("hover", hover)
	b.add_theme_stylebox_override("pressed", pressed)
	b.add_theme_stylebox_override("focus", hover)
	b.pressed.connect(func() -> void: Sfx.play("click", null, -4.0, 0.0))
	b.pressed.connect(cb)
	return b


func _centered_panel(min_size: Vector2) -> PanelContainer:
	var dim := ColorRect.new()
	dim.color = Color(0.0, 0.0, 0.0, 0.45)
	_anchor(dim, 0, 0, 1, 1, 0, 0, 0, 0)
	_ui_root.add_child(dim)
	var center := CenterContainer.new()
	_anchor(center, 0, 0, 1, 1, 0, 0, 0, 0)
	dim.add_child(center)
	var panel := PanelContainer.new()
	panel.custom_minimum_size = min_size
	panel.add_theme_stylebox_override("panel", panel_style())
	center.add_child(panel)
	return panel


func _set_paused(on: bool) -> void:
	if on and _pause_panel == null:
		var panel := _centered_panel(Vector2(360, 0))
		_pause_panel = panel.get_parent().get_parent()
		var box := VBoxContainer.new()
		box.add_theme_constant_override("separation", 14)
		panel.add_child(box)
		var title := _label(36, HORIZONTAL_ALIGNMENT_CENTER)
		title.text = "일시정지"
		box.add_child(title)
		box.add_child(make_button("계속하기", _set_paused.bind(false)))
		box.add_child(make_button("다시 시작", _restart))
		box.add_child(make_button("메뉴로", _to_menu))
	get_tree().paused = on
	if _pause_panel:
		_pause_panel.visible = on


func _show_results(ranked: Array[Brawler], winner_team: int, new_best: bool) -> void:
	var panel := _centered_panel(Vector2(560, 0))
	_result_panel = panel.get_parent().get_parent()
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 10)
	panel.add_child(box)

	var title := _label(40, HORIZONTAL_ALIGNMENT_CENTER)
	if winner_team < 0:
		title.text = "무승부!"
	elif winner_team == player.team:
		title.text = "%s 승리! 광장을 지켰다" % TEAM_NAMES[winner_team]
		title.modulate = Color(1.0, 0.85, 0.35)
	else:
		title.text = "%s 승리 · 패배" % TEAM_NAMES[winner_team]
		title.modulate = (TEAM_COLORS[winner_team] as Color).lerp(Color.WHITE, 0.4)
	box.add_child(title)
	var score_line := _label(26, HORIZONTAL_ALIGNMENT_CENTER)
	score_line.text = "청팀 %d  :  %d 홍팀" % [team_score(0), team_score(1)]
	box.add_child(score_line)
	var bd := _label(16, HORIZONTAL_ALIGNMENT_CENTER)
	bd.text = "깃발 점수  청팀 %d · 홍팀 %d   |   KO 점수  청팀 %d · 홍팀 %d" % [team_bonus[0], team_bonus[1], team_score(0) - team_bonus[0], team_score(1) - team_bonus[1]]
	bd.modulate = Color(0.85, 0.85, 0.85)
	box.add_child(bd)
	if new_best:
		var nb := _label(20, HORIZONTAL_ALIGNMENT_CENTER)
		nb.text = "최고 점수 갱신! %d점" % player.score
		nb.modulate = Color(0.5, 1.0, 0.6)
		box.add_child(nb)

	var grid := GridContainer.new()
	grid.columns = 5
	grid.add_theme_constant_override("h_separation", 26)
	grid.add_theme_constant_override("v_separation", 4)
	box.add_child(grid)
	for h: String in ["순위", "팀", "이름", "KO", "점수"]:
		var hl := _label(17, HORIZONTAL_ALIGNMENT_LEFT)
		hl.text = h
		hl.modulate = Color(0.8, 0.75, 0.65)
		grid.add_child(hl)
	for i in ranked.size():
		var b: Brawler = ranked[i]
		var col := Color(1.0, 0.95, 0.5) if b.is_player else b.team_color().lerp(Color.WHITE, 0.45)
		var cells := ["%d" % (i + 1), TEAM_NAMES[b.team], ("MVP " if i == 0 else "") + b.data.display_name, "%d" % b.ko_count, "%d" % b.score]
		for c: String in cells:
			var l := _label(17, HORIZONTAL_ALIGNMENT_LEFT)
			l.text = c
			l.modulate = col
			grid.add_child(l)

	var rec := _label(16, HORIZONTAL_ALIGNMENT_CENTER)
	rec.text = "전적 %d전 %d승 · 최고 %d점" % [GameState.matches, GameState.wins, GameState.best_score]
	rec.modulate = Color(0.8, 0.8, 0.8)
	box.add_child(rec)
	var row := HBoxContainer.new()
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	row.add_theme_constant_override("separation", 16)
	box.add_child(row)
	row.add_child(make_button("다시 하기", _restart))
	row.add_child(make_button("꾸미기 · 메뉴", _to_menu))
