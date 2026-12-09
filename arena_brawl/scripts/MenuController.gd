class_name MenuController
extends Node3D
## 제목 화면 + 경기 준비(무기 선택·꾸미기). 오른쪽에 내 캐릭터가 받침대 위에서 돈다(드래그로 돌리기).

var _preview: Brawler
var _ui: Control
var _title_screen: Control
var _setup_screen: Control
var _settings_box: Control
var _swatches: Dictionary = {}   # 외형 키 → [[버튼, 색], ...]
var _value_labels: Array = []    # [라벨, 값 읽는 Callable]
var _weapon_desc: Label
var _record_label: Label
var _dragging := false
var _spin := 0.0
var _idle_spin := true


func _ready() -> void:
	Engine.time_scale = 1.0
	get_tree().paused = false
	GameState.ensure_loaded()
	var sfx := Sfx.new()
	sfx.name = "Sfx"
	add_child(sfx)
	_build_world()
	_build_ui()
	_show_title()
	# 화면이 먼저 뜬 뒤 소리를 만든다(잠깐 멈출 수 있음).
	await get_tree().process_frame
	await get_tree().process_frame
	Sfx.warm_up()
	Sfx.music("menu")


func _process(delta: float) -> void:
	if _preview and _preview.rig:
		if _idle_spin and not _dragging:
			_spin += delta * 0.5
		_preview.rig.rotation.y = _spin


func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventMouseButton and (event as InputEventMouseButton).button_index == MOUSE_BUTTON_LEFT:
		_dragging = event.is_pressed()
		if _dragging:
			_idle_spin = false
	elif event is InputEventMouseMotion and _dragging:
		_spin += (event as InputEventMouseMotion).relative.x * 0.012


# ---------------------------------------------------------------------------
# 3D 배경 + 미리보기 캐릭터
# ---------------------------------------------------------------------------

func _build_world() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.1, 0.08, 0.12)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.75, 0.72, 0.8)
	env.ambient_light_energy = 0.6
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.glow_enabled = true
	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)

	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-40.0, 25.0, 0.0)
	sun.light_energy = 1.1
	sun.light_color = Color(1.0, 0.92, 0.82)
	sun.shadow_enabled = true
	add_child(sun)
	var lamp := OmniLight3D.new()
	lamp.position = Vector3(2.4, 2.2, 1.6)
	lamp.light_color = Color(1.0, 0.68, 0.32)
	lamp.light_energy = 2.0
	lamp.omni_range = 6.0
	add_child(lamp)

	var cam := Camera3D.new()
	cam.fov = 40.0
	add_child(cam)
	cam.look_at_from_position(Vector3(0.0, 1.35, 4.2), Vector3(0.0, 0.85, 0.0))

	# 돌바닥 + 벽돌 벽 + 받침대
	var floor_mesh := BoxMesh.new()
	floor_mesh.size = Vector3(14.0, 0.2, 8.0)
	_put(floor_mesh, PixelTex.mat(PixelTex.stone_tiles(), Color(0.8, 0.8, 0.82), 0.5), Vector3(0.0, -0.4, -1.0))
	var wall := BoxMesh.new()
	wall.size = Vector3(14.0, 5.0, 0.4)
	_put(wall, PixelTex.mat(PixelTex.bricks(), Color(0.7, 0.66, 0.66), 0.5), Vector3(0.0, 2.0, -3.4))
	var ped := CylinderMesh.new()
	ped.top_radius = 0.75
	ped.bottom_radius = 0.85
	ped.height = 0.3
	_put(ped, PixelTex.mat(PixelTex.stone_tiles(), Color(0.95, 0.92, 0.85), 1.0), Vector3(1.1, -0.15, 0.0))

	_preview = Brawler.new()
	_preview.data = GameState.player_data()
	_preview.is_player = true
	add_child(_preview)
	_preview.position = Vector3(1.1, 0.0, 0.0)
	_spin = PI - 0.5  # 앞(-Z)이 카메라 쪽을 보도록 반 바퀴 돌린 상태에서 시작
	_hide_preview_labels()


func _put(mesh: Mesh, mat: Material, pos: Vector3) -> void:
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.material_override = mat
	mi.position = pos
	add_child(mi)


func _hide_preview_labels() -> void:
	_preview.hp_bar.visible = false
	_preview.name_label.visible = false


func _refresh_preview(swing: bool = false) -> void:
	_preview.apply_data(GameState.player_data())
	_hide_preview_labels()
	_preview.rig.rotation.y = _spin
	if swing:
		_preview._weapon_swing()
		Sfx.play("swing", null, -4.0)
	for pair: Array in _value_labels:
		(pair[0] as Label).text = (pair[1] as Callable).call()
	_update_swatch_marks()


# ---------------------------------------------------------------------------
# UI
# ---------------------------------------------------------------------------

func _label(text: String, size: int, align: HorizontalAlignment = HORIZONTAL_ALIGNMENT_LEFT) -> Label:
	var l := Label.new()
	l.text = text
	l.horizontal_alignment = align
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_outline_color", Color(0.0, 0.0, 0.0, 0.9))
	l.add_theme_constant_override("outline_size", maxi(4, size / 6))
	return l


func _small_button(text: String, cb: Callable) -> Button:
	var b := ArenaController.make_button(text, cb, 18)
	b.custom_minimum_size = Vector2(40, 34)
	return b


func _build_ui() -> void:
	var layer := CanvasLayer.new()
	add_child(layer)
	_ui = Control.new()
	_ui.set_anchors_preset(Control.PRESET_FULL_RECT)
	_ui.mouse_filter = Control.MOUSE_FILTER_IGNORE
	layer.add_child(_ui)
	_build_title()
	_build_setup()


func _build_title() -> void:
	var vb := VBoxContainer.new()
	vb.set_anchors_preset(Control.PRESET_LEFT_WIDE)
	vb.offset_left = 70
	vb.offset_right = 600
	vb.alignment = BoxContainer.ALIGNMENT_CENTER
	vb.add_theme_constant_override("separation", 14)
	_ui.add_child(vb)
	_title_screen = vb

	var title := _label("성문 광장 난투", 64)
	title.modulate = Color(1.0, 0.85, 0.45)
	_title_screen.add_child(title)
	_title_screen.add_child(_label("청팀 6 vs 홍팀 6 · 99초 KO 팀 난투", 22))
	_record_label = _label("", 18)
	_record_label.modulate = Color(0.8, 0.8, 0.8)
	_title_screen.add_child(_record_label)
	var gap := Control.new()
	gap.custom_minimum_size = Vector2(0, 20)
	_title_screen.add_child(gap)
	_title_screen.add_child(ArenaController.make_button("경기 준비", _show_setup, 24))
	_title_screen.add_child(ArenaController.make_button("설정", _toggle_settings, 24))
	_title_screen.add_child(ArenaController.make_button("종료", _quit, 24))
	for c: Node in _title_screen.get_children():
		if c is Button:
			(c as Button).size_flags_horizontal = Control.SIZE_SHRINK_BEGIN

	_settings_box = VBoxContainer.new()
	_settings_box.visible = false
	_title_screen.add_child(_settings_box)
	_settings_box.add_child(_slider_row("배경음", GameState.music_volume, _on_music_volume))
	_settings_box.add_child(_slider_row("효과음", GameState.sfx_volume, _on_sfx_volume))


func _on_music_volume(v: float) -> void:
	GameState.music_volume = v
	Sfx.apply_volume()


func _on_sfx_volume(v: float) -> void:
	GameState.sfx_volume = v
	Sfx.play("hit", null, 0.0, 0.0)


func _slider_row(text: String, value: float, cb: Callable) -> HBoxContainer:
	var row := HBoxContainer.new()
	var l := _label(text, 18)
	l.custom_minimum_size = Vector2(90, 0)
	row.add_child(l)
	var s := HSlider.new()
	s.min_value = 0.0
	s.max_value = 1.0
	s.step = 0.05
	s.value = value
	s.custom_minimum_size = Vector2(260, 30)
	s.value_changed.connect(cb)
	row.add_child(s)
	return row


func _toggle_settings() -> void:
	_settings_box.visible = not _settings_box.visible
	if not _settings_box.visible:
		GameState.save()


func _build_setup() -> void:
	var panel := PanelContainer.new()
	panel.add_theme_stylebox_override("panel", ArenaController.panel_style(0.82))
	panel.set_anchors_preset(Control.PRESET_LEFT_WIDE)
	panel.offset_left = 24
	panel.offset_top = 24
	panel.offset_right = 640
	panel.offset_bottom = -24
	_ui.add_child(panel)
	_setup_screen = panel

	var outer := VBoxContainer.new()
	outer.add_theme_constant_override("separation", 10)
	panel.add_child(outer)
	var head := _label("경기 준비", 32)
	head.modulate = Color(1.0, 0.85, 0.45)
	outer.add_child(head)

	var scroll := ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	outer.add_child(scroll)
	var list := VBoxContainer.new()
	list.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	list.add_theme_constant_override("separation", 8)
	scroll.add_child(list)

	# 이름
	var name_row := HBoxContainer.new()
	var nl := _label("이름", 18)
	nl.custom_minimum_size = Vector2(100, 0)
	name_row.add_child(nl)
	var name_edit := LineEdit.new()
	name_edit.text = GameState.player_name
	name_edit.max_length = 12
	name_edit.custom_minimum_size = Vector2(240, 34)
	name_edit.text_changed.connect(_on_name_changed)
	name_row.add_child(name_edit)
	list.add_child(name_row)

	# 무기 · 난이도
	list.add_child(_section("무기"))
	list.add_child(_cycler("무기", GameState.WEAPONS, GameState.WEAPON_NAMES,
		_get_weapon, _set_weapon, true))
	_weapon_desc = _label("", 15)
	_weapon_desc.modulate = Color(0.85, 0.85, 0.85)
	list.add_child(_weapon_desc)
	_value_labels.append([_weapon_desc, _weapon_text])
	list.add_child(_cycler("난이도", [0, 1, 2], GameState.DIFFICULTY_NAMES,
		_get_difficulty, _set_difficulty))

	# 외형
	list.add_child(_section("외형"))
	list.add_child(_look_cycler("머리 모양", "hair", Appearance.HAIRS, Appearance.HAIR_NAMES))
	list.add_child(_swatch_row("머리 색", "hair_color", Appearance.HAIR_COLORS))
	list.add_child(_look_cycler("얼굴", "face", Appearance.FACES, Appearance.FACE_NAMES))
	list.add_child(_swatch_row("눈 색", "eye_color", Appearance.EYE_COLORS))
	list.add_child(_swatch_row("피부", "skin", Appearance.SKIN_TONES))
	list.add_child(_section("옷 · 장신구"))
	list.add_child(_look_cycler("옷", "top", Appearance.TOPS, Appearance.TOP_NAMES))
	list.add_child(_swatch_row("옷 색", "outfit", Appearance.CLOTH_COLORS))
	list.add_child(_swatch_row("장식 색", "trim", Appearance.CLOTH_COLORS))
	list.add_child(_swatch_row("바지 색", "pants", Appearance.CLOTH_COLORS))
	list.add_child(_look_cycler("모자", "hat", Appearance.HATS, Appearance.HAT_NAMES))
	list.add_child(_look_cycler("등 장식", "back", Appearance.BACKS, Appearance.BACK_NAMES))

	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 10)
	outer.add_child(row)
	var back := ArenaController.make_button("뒤로", _show_title, 20)
	back.custom_minimum_size = Vector2(110, 50)
	row.add_child(back)
	var rnd := ArenaController.make_button("무작위", _randomize_look, 20)
	rnd.custom_minimum_size = Vector2(130, 50)
	row.add_child(rnd)
	var start := ArenaController.make_button("경기 시작!", _start_match, 24)
	start.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(start)


func _on_name_changed(t: String) -> void:
	GameState.player_name = t if t.strip_edges() != "" else "플레이어"


func _section(text: String) -> Label:
	var l := _label(text, 20)
	l.modulate = Color(0.95, 0.7, 0.4)
	return l


## ◀ 값 ▶ 고르기. getter/setter는 GameState 등 실제 값을 읽고 쓴다.
func _cycler(text: String, values: Array, names: Array, getter: Callable, setter: Callable, swing: bool = false) -> HBoxContainer:
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 6)
	var l := _label(text, 18)
	l.custom_minimum_size = Vector2(100, 0)
	row.add_child(l)
	var value := _label("", 18, HORIZONTAL_ALIGNMENT_CENTER)
	value.custom_minimum_size = Vector2(170, 0)
	var read := _cycler_read.bind(values, names, getter)
	row.add_child(_small_button("◀", _cycler_step.bind(-1, values, getter, setter, swing)))
	row.add_child(value)
	row.add_child(_small_button("▶", _cycler_step.bind(1, values, getter, setter, swing)))
	_value_labels.append([value, read])
	value.text = read.call()
	return row


func _cycler_read(values: Array, names: Array, getter: Callable) -> String:
	var i := values.find(getter.call())
	return names[maxi(i, 0)]


func _cycler_step(d: int, values: Array, getter: Callable, setter: Callable, swing: bool) -> void:
	var i := values.find(getter.call())
	setter.call(values[posmod(i + d, values.size())])
	_refresh_preview(swing)


func _look_cycler(text: String, key: String, values: Array, names: Array) -> HBoxContainer:
	return _cycler(text, values, names,
		_get_look.bind(key), _set_look.bind(key))


func _swatch_row(text: String, key: String, colors: Array) -> HBoxContainer:
	var row := HBoxContainer.new()
	var l := _label(text, 18)
	l.custom_minimum_size = Vector2(100, 0)
	row.add_child(l)
	var flow := HFlowContainer.new()
	flow.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	flow.add_theme_constant_override("h_separation", 4)
	flow.add_theme_constant_override("v_separation", 4)
	row.add_child(flow)
	var entries: Array = []
	for c: Color in colors:
		var b := Button.new()
		b.custom_minimum_size = Vector2(30, 30)
		b.pressed.connect(_pick_color.bind(key, c))
		flow.add_child(b)
		entries.append([b, c])
	_swatches[key] = entries
	_update_swatch_marks()
	return row


func _pick_color(key: String, c: Color) -> void:
	GameState.look[key] = c
	Sfx.play("click", null, -6.0, 0.0)
	_refresh_preview()


func _update_swatch_marks() -> void:
	for key: String in _swatches:
		var cur: Color = GameState.look[key]
		for e: Array in _swatches[key]:
			var b: Button = e[0]
			var c: Color = e[1]
			var sb := StyleBoxFlat.new()
			sb.bg_color = c
			sb.set_corner_radius_all(5)
			var picked := c.is_equal_approx(cur)
			sb.border_color = Color(1.0, 0.85, 0.3) if picked else Color(0.0, 0.0, 0.0, 0.6)
			sb.set_border_width_all(3 if picked else 1)
			for st: String in ["normal", "hover", "pressed", "focus"]:
				b.add_theme_stylebox_override(st, sb)


func _randomize_look() -> void:
	var rng := RandomNumberGenerator.new()
	rng.randomize()
	GameState.look = Appearance.random_look(rng)
	_refresh_preview(true)


func _show_title() -> void:
	GameState.save()
	_title_screen.visible = true
	_setup_screen.visible = false
	_record_label.text = "전적 %d전 %d승 · 최고 %d점" % [GameState.matches, GameState.wins, GameState.best_score]


func _show_setup() -> void:
	_title_screen.visible = false
	_settings_box.visible = false
	_setup_screen.visible = true
	_refresh_preview()


func _start_match() -> void:
	GameState.save()
	Sfx.play("go", null, -4.0, 0.0)
	get_tree().change_scene_to_file("res://scenes/Main.tscn")


func _quit() -> void:
	GameState.save()
	get_tree().quit()


func _get_weapon() -> Variant:
	return GameState.weapon


func _set_weapon(v: Variant) -> void:
	GameState.weapon = str(v)


func _weapon_text() -> String:
	return GameState.WEAPON_DESC[maxi(GameState.WEAPONS.find(GameState.weapon), 0)]


func _get_difficulty() -> Variant:
	return GameState.difficulty


func _set_difficulty(v: Variant) -> void:
	GameState.difficulty = int(v)


func _get_look(key: String) -> Variant:
	return GameState.look[key]


func _set_look(v: Variant, key: String) -> void:
	GameState.look[key] = v
