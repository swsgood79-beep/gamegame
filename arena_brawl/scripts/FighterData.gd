class_name FighterData
extends Resource
## 캐릭터 외형·무기·전투 스탯 데이터.
## 로비 UI에서 이 Resource 값을 바꾼 뒤 Brawler.apply_data()를 부르면 외형·스탯이 즉시 반영된다.
## .tres로 저장해 두고 인스펙터에서 편집해도 된다.

@export var display_name: String = "무명"
@export_enum("greatsword", "spear", "twin_blade", "fan") var weapon_kind: String = "greatsword"
## 머리 장식: gat(갓) / helmet(투구) / gwanmo(관모) / topknot(상투·쪽머리)
@export_enum("gat", "helmet", "gwanmo", "topknot") var headgear: String = "gat"

@export_group("Colors")
@export var outfit_color: Color = Color(0.9, 0.9, 0.85)
@export var trim_color: Color = Color(0.15, 0.15, 0.2)
@export var hair_color: Color = Color(0.08, 0.06, 0.06)
@export var aura_color: Color = Color(0.3, 0.85, 1.0)

## 꾸미기 외형(Appearance 키). 비어 있으면 위 색·머리 장식으로 만든다.
@export var look: Dictionary = {}

@export_group("Combat")
@export var max_hp: float = 100.0
@export var move_speed: float = 5.0
@export var base_damage: float = 16.0
## 기본 공격 사거리(m). 무기 길이와 맞춘다.
@export var attack_range: float = 2.0
## 기본 공격 부채꼴 각도(도).
@export var attack_arc_deg: float = 100.0
## 공격 후 다음 공격까지 대기(초).
@export var attack_interval: float = 0.55
## 공격 전조(선딜) 시간(초). 이 동안 바닥에 범위가 표시되고 이동이 느려진다.
@export var windup_time: float = 0.2
@export var knockback_power: float = 7.0

@export_group("Skill & Dash")
## 특수 스킬(돌진 베기) 피해 배율.
@export var skill_damage_mult: float = 1.4
## 돌진 베기 이동 거리(m).
@export var skill_range: float = 4.5
@export var skill_windup: float = 0.35
@export var skill_cooldown: float = 4.0
@export var dash_speed: float = 15.0
@export var dash_time: float = 0.18
@export var dash_cooldown: float = 1.1

@export_group("Model")
## 지정하면 임시 도형 대신 이 씬(.glb/.tscn)을 Rig 아래에 붙인다.
## 모델은 -Z를 앞으로, 발바닥을 원점에 두면 된다.
@export var model_scene: PackedScene


## 무기 종류별 기본 스탯을 채운 프리셋.
static func make_preset(kind: String, p_name: String, outfit: Color, trim: Color, aura: Color, p_headgear: String = "gat", hair: Color = Color(0.08, 0.06, 0.06)) -> FighterData:
	var d := FighterData.new()
	d.display_name = p_name
	d.weapon_kind = kind
	d.headgear = p_headgear
	d.outfit_color = outfit
	d.trim_color = trim
	d.aura_color = aura
	d.hair_color = hair
	d.look = Appearance.from_legacy(outfit, trim, aura, p_headgear, hair, kind == "greatsword" or kind == "spear")
	match kind:
		"greatsword":
			# 넓은 부채꼴, 느리지만 강한 한 방과 큰 넉백
			d.max_hp = 130.0
			d.move_speed = 4.6
			d.base_damage = 24.0
			d.attack_range = 2.4
			d.attack_arc_deg = 140.0
			d.attack_interval = 0.85
			d.windup_time = 0.28
			d.knockback_power = 10.0
			d.skill_range = 4.0
		"spear":
			# 긴 직선 찌르기, 좁은 각도
			d.max_hp = 105.0
			d.move_speed = 5.2
			d.base_damage = 17.0
			d.attack_range = 3.3
			d.attack_arc_deg = 34.0
			d.attack_interval = 0.6
			d.windup_time = 0.2
			d.knockback_power = 7.5
			d.skill_range = 5.5
		"twin_blade":
			# 짧고 빠른 연타, 회피 쿨타임 짧음
			d.max_hp = 90.0
			d.move_speed = 6.0
			d.base_damage = 11.0
			d.attack_range = 1.7
			d.attack_arc_deg = 110.0
			d.attack_interval = 0.32
			d.windup_time = 0.1
			d.knockback_power = 4.5
			d.dash_cooldown = 0.7
			d.skill_range = 4.5
		"fan":
			# 부채: 거의 반원 범위, 피해는 낮지만 바람처럼 크게 밀어낸다
			d.max_hp = 95.0
			d.move_speed = 5.4
			d.base_damage = 12.0
			d.attack_range = 2.3
			d.attack_arc_deg = 170.0
			d.attack_interval = 0.5
			d.windup_time = 0.16
			d.knockback_power = 11.0
			d.skill_range = 4.0
	return d
