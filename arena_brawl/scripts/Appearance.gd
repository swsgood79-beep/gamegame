class_name Appearance
extends RefCounted
## 캐릭터 외형(꾸미기) 데이터. Dictionary 하나로 들고 다니며 저장도 그대로 한다.
## 키: hair, hair_color, skin, face, eye_color, top, outfit, trim, pants, hat, back
## 새 아이템을 추가하려면 아래 목록에 id와 이름을 넣고, PixelTex.skin(그림) 또는 Brawler._build_extras(3D 부품)에 그리는 코드를 넣는다.

const HAIRS := ["short", "long", "bob", "bun", "ponytail"]
const HAIR_NAMES := ["짧은 머리", "긴 머리", "단발", "올린 머리", "묶은 머리"]
const FACES := ["smile", "fierce", "calm", "wink", "cat"]
const FACE_NAMES := ["웃는 얼굴", "매서운 눈", "차분한 눈", "윙크", "고양이 입"]
const TOPS := ["robe", "armor", "vest", "dopo"]
const TOP_NAMES := ["저고리", "갑옷", "배자 조끼", "도포"]
const HATS := ["none", "gat", "helmet", "gwanmo", "band", "flower"]
const HAT_NAMES := ["없음", "갓", "투구", "관모", "머리띠", "꽃 장식"]
const BACKS := ["none", "cape", "banner"]
const BACK_NAMES := ["없음", "망토", "깃발"]

const HAIR_COLORS := [
	Color(0.08, 0.06, 0.06), Color(0.3, 0.18, 0.1), Color(0.55, 0.36, 0.18), Color(0.85, 0.85, 0.88),
	Color(0.75, 0.2, 0.2), Color(0.25, 0.3, 0.6), Color(0.95, 0.75, 0.35), Color(0.55, 0.3, 0.6),
]
const SKIN_TONES := [Color(1.0, 0.84, 0.72), Color(0.98, 0.76, 0.6), Color(0.85, 0.62, 0.45), Color(0.62, 0.42, 0.3)]
const EYE_COLORS := [
	Color(0.35, 0.22, 0.15), Color(0.2, 0.45, 0.9), Color(0.25, 0.7, 0.4), Color(0.8, 0.3, 0.3),
	Color(0.6, 0.4, 0.85), Color(0.9, 0.7, 0.2),
]
const CLOTH_COLORS := [
	Color(0.95, 0.94, 0.88), Color(0.88, 0.3, 0.4), Color(0.75, 0.15, 0.12), Color(0.98, 0.85, 0.3),
	Color(0.5, 0.78, 0.55), Color(0.3, 0.6, 0.65), Color(0.25, 0.35, 0.65), Color(0.15, 0.2, 0.4),
	Color(0.6, 0.4, 0.75), Color(0.6, 0.65, 0.7), Color(0.28, 0.28, 0.3), Color(0.12, 0.12, 0.14),
	Color(0.85, 0.7, 0.3), Color(0.65, 0.15, 0.3), Color(0.95, 0.6, 0.7), Color(0.45, 0.3, 0.2),
]


static func default_look() -> Dictionary:
	return {
		"hair": "short", "hair_color": HAIR_COLORS[0], "skin": SKIN_TONES[0], "face": "smile",
		"eye_color": EYE_COLORS[0], "top": "robe", "outfit": CLOTH_COLORS[0], "trim": CLOTH_COLORS[7],
		"pants": CLOTH_COLORS[7].darkened(0.3), "hat": "gat", "back": "none",
	}


## 빠진 키는 기본값으로 채우고, 저장 파일에서 온 잘못된 값은 바로잡는다.
static func sanitize(d: Dictionary) -> Dictionary:
	var out := default_look()
	for k: String in out:
		if d.has(k) and typeof(d[k]) == typeof(out[k]):
			out[k] = d[k]
	if not HAIRS.has(out["hair"]):
		out["hair"] = "short"
	if not FACES.has(out["face"]):
		out["face"] = "smile"
	if not TOPS.has(out["top"]):
		out["top"] = "robe"
	if not HATS.has(out["hat"]):
		out["hat"] = "none"
	if not BACKS.has(out["back"]):
		out["back"] = "none"
	return out


## 예전 프리셋 값(옷·장식·머리 장식·머리색)으로 외형을 만든다. 봇 캐릭터용.
static func from_legacy(outfit: Color, trim: Color, aura: Color, headgear: String, hair_col: Color, fierce: bool) -> Dictionary:
	var d := default_look()
	d["outfit"] = outfit
	d["trim"] = trim
	d["pants"] = trim.darkened(0.3)
	d["hair_color"] = hair_col
	d["eye_color"] = aura.lerp(Color(0.3, 0.2, 0.15), 0.4)
	d["face"] = "fierce" if fierce else "smile"
	d["top"] = "armor" if headgear == "helmet" else "robe"
	if headgear == "topknot":
		d["hat"] = "none"
		d["hair"] = "bun"
	else:
		d["hat"] = headgear
	return d


static func random_look(rng: RandomNumberGenerator) -> Dictionary:
	var d := default_look()
	d["hair"] = HAIRS[rng.randi() % HAIRS.size()]
	d["hair_color"] = HAIR_COLORS[rng.randi() % HAIR_COLORS.size()]
	d["skin"] = SKIN_TONES[rng.randi() % SKIN_TONES.size()]
	d["face"] = FACES[rng.randi() % FACES.size()]
	d["eye_color"] = EYE_COLORS[rng.randi() % EYE_COLORS.size()]
	d["top"] = TOPS[rng.randi() % TOPS.size()]
	d["outfit"] = CLOTH_COLORS[rng.randi() % CLOTH_COLORS.size()]
	d["trim"] = CLOTH_COLORS[rng.randi() % CLOTH_COLORS.size()]
	d["pants"] = CLOTH_COLORS[rng.randi() % CLOTH_COLORS.size()].darkened(0.25)
	d["hat"] = HATS[rng.randi() % HATS.size()]
	d["back"] = BACKS[rng.randi() % BACKS.size()]
	return d


## 저장용: Color를 html 문자열로 바꾼다(ConfigFile은 Color도 저장하지만 사람이 읽기 쉽게).
static func to_save(d: Dictionary) -> Dictionary:
	var out := {}
	for k: String in d:
		var v: Variant = d[k]
		out[k] = "#" + (v as Color).to_html(false) if v is Color else v
	return out


static func from_save(d: Dictionary) -> Dictionary:
	var out := {}
	var colors := ["hair_color", "skin", "eye_color", "outfit", "trim", "pants"]
	for k: String in d:
		var v: Variant = d[k]
		if colors.has(k) and v is String:
			out[k] = Color.html(v)
		else:
			out[k] = v
	return sanitize(out)
