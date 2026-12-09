class_name Tornado
extends Node3D
## 부채 특수기 "회오리": 앞으로 나아가며 닿은 적을 안으로 빨아들이고, 끝에서 터지며 날려 버린다.

const SPEED := 6.5
const LIFE := 1.5
const RADIUS := 1.6
const TICK := 0.22

var owner_brawler: Brawler
var dir := Vector3.FORWARD
var color := Color(0.6, 1.0, 0.8)

var _age := 0.0
var _tick := 0.0
var _rings: Array[MeshInstance3D] = []
var _mat: StandardMaterial3D


func _ready() -> void:
	_mat = StandardMaterial3D.new()
	_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_mat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	_mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	_mat.albedo_color = Color(color.r, color.g, color.b, 0.55)
	# 아래는 좁고 위는 넓은 고리 여러 겹 = 소용돌이
	for i in 6:
		var cyl := CylinderMesh.new()
		var r := 0.35 + 0.22 * i
		cyl.top_radius = r + 0.12
		cyl.bottom_radius = r
		cyl.height = 0.32
		cyl.radial_segments = 10
		cyl.cap_top = false
		cyl.cap_bottom = false
		var mi := MeshInstance3D.new()
		mi.mesh = cyl
		mi.material_override = _mat
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		mi.position.y = 0.2 + 0.36 * i
		add_child(mi)
		_rings.append(mi)


func _physics_process(delta: float) -> void:
	if owner_brawler == null or not is_instance_valid(owner_brawler) or owner_brawler.arena == null \
			or not owner_brawler.arena.match_running:
		queue_free()
		return
	_age += delta
	var h := ArenaController.ARENA_HALF
	var pos := global_position + dir * SPEED * delta
	pos.x = clampf(pos.x, -h.x, h.x)
	pos.z = clampf(pos.z, -h.y, h.y)
	global_position = pos
	for i in _rings.size():
		var ring := _rings[i]
		ring.rotation.y += delta * (14.0 - i)
		ring.position.x = sin(_age * 9.0 + i * 0.7) * 0.08 * i
	_mat.albedo_color.a = 0.55 * clampf((LIFE - _age) / 0.3, 0.0, 1.0)

	_tick -= delta
	if _tick <= 0.0 and _age < LIFE:
		_tick = TICK
		_pulse(false)
		owner_brawler.arena.spawn_dust(global_position)
	if _age >= LIFE:
		_pulse(true)
		owner_brawler.arena.spawn_shockwave(global_position, 2.6, color)
		owner_brawler.arena.spawn_hit_fx(global_position + Vector3(0.0, 1.0, 0.0), color, true, 1.5)
		Sfx.play("smash", global_position, -2.0)
		queue_free()


## 끌어당김(작은 피해, 중심 쪽으로) 또는 마지막 폭발(바깥으로 띄워 날림).
func _pulse(final: bool) -> void:
	var b := owner_brawler
	var reach := RADIUS + (0.6 if final else 0.0)
	var hits := 0
	for other: Brawler in b.arena.fighters:
		if other == b or not other.alive or other.team == b.team:
			continue
		var to: Vector3 = other.global_position - global_position
		to.y = 0.0
		if to.length() > reach + Brawler.BODY_RADIUS:
			continue
		var out: Vector3 = to.normalized() if to.length() > 0.05 else dir
		var ok := false
		if final:
			ok = other.apply_hit(b, b.data.base_damage * 1.2, out, b.data.knockback_power * 1.3, 0.6, true)
		else:
			ok = other.apply_hit(b, b.data.base_damage * 0.3, -out + dir * 0.6, 4.0, 0.3, false)
		if ok:
			hits += 1
	if hits > 0 and b.is_player:
		b.arena.hit_stop(0.1 if final else 0.03, 0.05)
		b.arena.shake(0.4 if final else 0.1)
