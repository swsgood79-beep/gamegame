class_name PixelTex
extends RefCounted
## 외부 에셋 없이 코드로 만드는 도트 텍스처(돌 타일, 벽돌, 나무, 기와, 흙, 잔디, 창살, 오라 링).
## 모두 nearest 필터 + 월드 트라이플래너로 붙여서 UV 없이도 복셀 느낌이 나게 한다.

static var _cache: Dictionary = {}


static func _img(w: int, h: int, base: Color) -> Image:
	var img := Image.create(w, h, false, Image.FORMAT_RGBA8)
	img.fill(base)
	return img


static func _vary(c: Color, rng: RandomNumberGenerator, amt: float) -> Color:
	var v := rng.randf_range(-amt, amt)
	return Color(clampf(c.r + v, 0.0, 1.0), clampf(c.g + v, 0.0, 1.0), clampf(c.b + v, 0.0, 1.0), c.a)


## 블록 캐릭터 얼굴 (24px 도트): 앞머리·옆머리, 세로로 긴 눈 + 하이라이트, 볼터치, 작은 입.
static func cube_face(skin: Color, hair: Color, angry: bool) -> Texture2D:
	var key := "cubeface_%s_%s_%s" % [skin.to_html(), hair.to_html(), angry]
	if _cache.has(key):
		return _cache[key]
	var img := _img(24, 24, skin)
	var ink := Color(0.1, 0.07, 0.09)
	img.fill_rect(Rect2i(0, 0, 24, 6), hair)
	for x: int in [0, 1, 2, 3, 7, 8, 9, 14, 15, 16, 20, 21, 22, 23]:
		img.set_pixel(x, 6, hair)
	img.fill_rect(Rect2i(0, 7, 3, 1), hair)
	img.fill_rect(Rect2i(21, 7, 3, 1), hair)
	img.fill_rect(Rect2i(0, 8, 2, 8), hair)
	img.fill_rect(Rect2i(22, 8, 2, 8), hair)
	if angry:
		img.fill_rect(Rect2i(5, 9, 2, 1), ink)
		img.fill_rect(Rect2i(7, 10, 2, 1), ink)
		img.fill_rect(Rect2i(15, 10, 2, 1), ink)
		img.fill_rect(Rect2i(17, 9, 2, 1), ink)
	img.fill_rect(Rect2i(6, 11, 3, 4), ink)
	img.fill_rect(Rect2i(15, 11, 3, 4), ink)
	img.set_pixel(6, 11, Color.WHITE)
	img.set_pixel(15, 11, Color.WHITE)
	var blush := Color(1.0, 0.62, 0.62)
	img.fill_rect(Rect2i(4, 16, 3, 1), blush)
	img.fill_rect(Rect2i(17, 16, 3, 1), blush)
	if angry:
		img.fill_rect(Rect2i(10, 18, 4, 1), ink)
	else:
		img.fill_rect(Rect2i(11, 18, 2, 1), Color(0.7, 0.25, 0.25))
	return _tex(key, img)


static func _tex(key: String, img: Image) -> Texture2D:
	img.generate_mipmaps()
	var t := ImageTexture.create_from_image(img)
	_cache[key] = t
	return t


## 트라이플래너 재질. scale 0.5 = 텍스처 한 장이 월드 2m.
static func mat(tex: Texture2D, tint: Color = Color.WHITE, scale: float = 0.5) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_texture = tex
	m.albedo_color = tint
	m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST_WITH_MIPMAPS
	m.uv1_triplanar = true
	m.uv1_world_triplanar = true
	m.uv1_scale = Vector3(scale, scale, scale)
	m.roughness = 0.95
	return m


## 광장 바닥 돌 타일 (32px = 2x2 타일, 줄마다 반 칸 어긋남)
static func stone_tiles() -> Texture2D:
	if _cache.has("stone"):
		return _cache["stone"]
	var rng := RandomNumberGenerator.new()
	rng.seed = 11
	var img := _img(32, 32, Color(0.4, 0.4, 0.41))
	for ty in 2:
		var shift := 8 * ty
		for tx in 3:
			var x0 := tx * 16 - shift
			var base := _vary(Color(0.64, 0.64, 0.63), rng, 0.06)
			for y in range(ty * 16 + 1, ty * 16 + 16):
				for x in range(x0 + 1, x0 + 16):
					if x < 0 or x >= 32:
						continue
					var c := base
					if y == ty * 16 + 1:
						c = base.lightened(0.1)
					elif y == ty * 16 + 15:
						c = base.darkened(0.12)
					elif rng.randf() < 0.08:
						c = _vary(base, rng, 0.08)
					img.set_pixel(x, y, c)
	return _tex("stone", img)


## 성벽 벽돌 (32px, 4단, 엇갈림)
static func bricks() -> Texture2D:
	if _cache.has("brick"):
		return _cache["brick"]
	var rng := RandomNumberGenerator.new()
	rng.seed = 23
	var img := _img(32, 32, Color(0.3, 0.32, 0.36))
	for row in 4:
		var shift := 0 if row % 2 == 0 else 8
		for col in 3:
			var x0 := col * 16 - shift
			var base := _vary(Color(0.46, 0.49, 0.55), rng, 0.05)
			for y in range(row * 8 + 1, row * 8 + 8):
				for x in range(x0 + 1, x0 + 16):
					if x < 0 or x >= 32:
						continue
					var c := base.lightened(0.08) if y == row * 8 + 1 else base
					if rng.randf() < 0.06:
						c = _vary(base, rng, 0.07)
					img.set_pixel(x, y, c)
	return _tex("brick", img)


## 세로 판자 나무
static func wood() -> Texture2D:
	if _cache.has("wood"):
		return _cache["wood"]
	var rng := RandomNumberGenerator.new()
	rng.seed = 5
	var img := _img(16, 16, Color(0.3, 0.2, 0.12))
	for p in 4:
		var base := _vary(Color(0.48, 0.33, 0.2), rng, 0.05)
		for y in 16:
			for x in range(p * 4, p * 4 + 3):
				var c := base
				if rng.randf() < 0.12:
					c = base.darkened(0.12)
				img.set_pixel(x, y, c)
	return _tex("wood", img)


## 기와: 가로 골 + 세로 고랑
static func roof_tiles() -> Texture2D:
	if _cache.has("roof"):
		return _cache["roof"]
	var img := _img(16, 16, Color(0.27, 0.3, 0.35))
	for y in 16:
		for x in 16:
			var c := Color(0.3, 0.33, 0.38)
			if x % 4 == 0:
				c = Color(0.2, 0.22, 0.26)
			elif x % 4 == 1:
				c = Color(0.36, 0.39, 0.44)
			if y % 8 == 7:
				c = c.darkened(0.25)
			img.set_pixel(x, y, c)
	return _tex("roof", img)


static func _noise_tex(key: String, base: Color, amt: float, seed_v: int, dots: Color, dot_chance: float) -> Texture2D:
	if _cache.has(key):
		return _cache[key]
	var rng := RandomNumberGenerator.new()
	rng.seed = seed_v
	var img := _img(32, 32, base)
	for y in 32:
		for x in 32:
			var c := _vary(base, rng, amt)
			if rng.randf() < dot_chance:
				c = dots
			img.set_pixel(x, y, c)
	return _tex(key, img)


static func dirt() -> Texture2D:
	return _noise_tex("dirt", Color(0.62, 0.5, 0.36), 0.03, 7, Color(0.5, 0.4, 0.28), 0.05)


static func grass() -> Texture2D:
	return _noise_tex("grass", Color(0.42, 0.62, 0.3), 0.04, 9, Color(0.55, 0.74, 0.38), 0.06)


## 문루 창: 붉은 틀 + 어두운 격자
static func lattice() -> Texture2D:
	if _cache.has("lattice"):
		return _cache["lattice"]
	var img := _img(16, 16, Color(0.72, 0.14, 0.1))
	for y in range(2, 14):
		for x in range(2, 14):
			var line := (x - 2) % 3 == 0 or (y - 2) % 3 == 0
			img.set_pixel(x, y, Color(0.85, 0.8, 0.7) if line else Color(0.12, 0.1, 0.1))
	return _tex("lattice", img)


## 발밑 오라용 부드러운 링 (가산 합성)
static func ring_glow() -> Texture2D:
	if _cache.has("ring"):
		return _cache["ring"]
	var n := 64
	var img := _img(n, n, Color(0, 0, 0, 0))
	for y in n:
		for x in n:
			var dx := (float(x) + 0.5) / float(n) * 2.0 - 1.0
			var dy := (float(y) + 0.5) / float(n) * 2.0 - 1.0
			var r := sqrt(dx * dx + dy * dy)
			var ring := clampf(1.0 - absf(r - 0.72) / 0.16, 0.0, 1.0)
			var inner := clampf(1.0 - r / 0.75, 0.0, 1.0) * 0.35
			var a := clampf(ring * ring + inner, 0.0, 1.0)
			if r > 1.0:
				a = 0.0
			img.set_pixel(x, y, Color(a, a, a, a))
	img.generate_mipmaps()
	var t := ImageTexture.create_from_image(img)
	_cache["ring"] = t
	return t


## 캐릭터 얼굴 (16px): 앞머리, 눈썹, 2x3 눈 + 하이라이트, 볼터치, 입.
static func face(skin: Color, hair: Color, angry: bool) -> Texture2D:
	var key := "face_%s_%s_%s" % [skin.to_html(), hair.to_html(), angry]
	if _cache.has(key):
		return _cache[key]
	var img := _img(16, 16, skin)
	var dark := Color(0.08, 0.06, 0.08)
	img.fill_rect(Rect2i(0, 0, 16, 4), hair)
	img.fill_rect(Rect2i(0, 4, 2, 6), hair)
	img.fill_rect(Rect2i(14, 4, 2, 6), hair)
	img.fill_rect(Rect2i(5, 4, 2, 1), hair)
	img.fill_rect(Rect2i(10, 4, 1, 1), hair)
	var brow := hair.darkened(0.3)
	if angry:
		img.fill_rect(Rect2i(3, 6, 2, 1), brow)
		img.fill_rect(Rect2i(5, 7, 2, 1), brow)
		img.fill_rect(Rect2i(9, 7, 2, 1), brow)
		img.fill_rect(Rect2i(11, 6, 2, 1), brow)
	else:
		img.fill_rect(Rect2i(3, 6, 3, 1), brow)
		img.fill_rect(Rect2i(10, 6, 3, 1), brow)
	img.fill_rect(Rect2i(4, 8, 2, 3), dark)
	img.fill_rect(Rect2i(10, 8, 2, 3), dark)
	img.set_pixel(4, 8, Color.WHITE)
	img.set_pixel(10, 8, Color.WHITE)
	img.fill_rect(Rect2i(2, 11, 2, 1), Color(1.0, 0.6, 0.6))
	img.fill_rect(Rect2i(12, 11, 2, 1), Color(1.0, 0.6, 0.6))
	img.fill_rect(Rect2i(7, 13, 2, 1), Color(0.65, 0.22, 0.22))
	if angry:
		img.set_pixel(6, 12, Color(0.65, 0.22, 0.22))
	return _tex(key, img)


## 몸통 앞면 옷 그림 (16px). robe = 한복 깃·동정·고름·띠, armor = 비늘 띠 갑옷.
static func torso(outfit: Color, trim: Color, style: String) -> Texture2D:
	var key := "torso_%s_%s_%s" % [outfit.to_html(), trim.to_html(), style]
	if _cache.has(key):
		return _cache[key]
	var img := _img(16, 16, outfit)
	var shade := outfit.darkened(0.15)
	img.fill_rect(Rect2i(0, 0, 1, 16), shade)
	img.fill_rect(Rect2i(15, 0, 1, 16), shade)
	if style == "armor":
		for y: int in [2, 6, 10]:
			img.fill_rect(Rect2i(1, y, 14, 2), trim)
			for x in range(1, 15, 3):
				img.set_pixel(x, y + 1, trim.darkened(0.3))
		img.fill_rect(Rect2i(6, 3, 4, 9), outfit.lightened(0.15))
	else:
		# 왼쪽 위에서 가운데로 내려오는 깃 + 흰 동정
		for i in 8:
			img.fill_rect(Rect2i(3 + i, i, 2, 1), trim)
		img.fill_rect(Rect2i(3, 0, 2, 1), Color(0.97, 0.96, 0.92))
		img.fill_rect(Rect2i(10, 0, 3, 1), trim)
		img.fill_rect(Rect2i(11, 1, 2, 2), trim)
		# 고름
		img.fill_rect(Rect2i(10, 8, 1, 4), trim.lightened(0.2))
	img.fill_rect(Rect2i(1, 12, 14, 2), trim)
	img.fill_rect(Rect2i(7, 12, 2, 3), trim.lightened(0.25))
	return _tex(key, img)


static func _disc(img: Image, cx: float, cy: float, rx: float, ry: float, col: Color) -> void:
	for y in range(int(cy - ry) - 1, int(cy + ry) + 2):
		for x in range(int(cx - rx) - 1, int(cx + rx) + 2):
			if x < 0 or y < 0 or x >= img.get_width() or y >= img.get_height():
				continue
			var dx := (float(x) + 0.5 - cx) / rx
			var dy := (float(y) + 0.5 - cy) / ry
			if dx * dx + dy * dy <= 1.0:
				img.set_pixel(x, y, col)


static func _stroke(img: Image, a: Vector2, b: Vector2, w: float, col: Color) -> void:
	var steps := int(a.distance_to(b) * 2.0) + 1
	for i in steps + 1:
		var p := a.lerp(b, float(i) / float(steps))
		_disc(img, p.x, p.y, w * 0.5, w * 0.5, col)


## 장난감 피규어 인쇄 얼굴 (128x64, 투명 배경): 점 눈 + 하이라이트, 눈썹, 웃는 입(화난 얼굴은 찡그린 입).
static func toy_face(angry: bool) -> Texture2D:
	var key := "toyface_%s" % angry
	if _cache.has(key):
		return _cache[key]
	var img := _img(128, 64, Color(0, 0, 0, 0))
	var ink := Color(0.07, 0.06, 0.06)
	_disc(img, 52.0, 26.0, 4.5, 6.0, ink)
	_disc(img, 76.0, 26.0, 4.5, 6.0, ink)
	img.fill_rect(Rect2i(51, 22, 2, 2), Color.WHITE)
	img.fill_rect(Rect2i(75, 22, 2, 2), Color.WHITE)
	if angry:
		_stroke(img, Vector2(45, 15), Vector2(57, 19), 2.5, ink)
		_stroke(img, Vector2(83, 15), Vector2(71, 19), 2.5, ink)
		var prev := Vector2(56, 47)
		for i in range(1, 11):
			var t := float(i) / 10.0
			var p := Vector2(lerpf(56.0, 72.0, t), 47.0 - sin(t * PI) * 3.0)
			_stroke(img, prev, p, 2.5, ink)
			prev = p
	else:
		_stroke(img, Vector2(47, 16), Vector2(56, 15), 2.5, ink)
		_stroke(img, Vector2(72, 15), Vector2(81, 16), 2.5, ink)
		var prev2 := Vector2(64.0 + cos(0.15 * PI) * 10.0, 38.0 + sin(0.15 * PI) * 10.0)
		for i in range(1, 13):
			var a := lerpf(0.15 * PI, 0.85 * PI, float(i) / 12.0)
			var p2 := Vector2(64.0 + cos(a) * 10.0, 38.0 + sin(a) * 10.0)
			_stroke(img, prev2, p2, 2.5, ink)
			prev2 = p2
	img.generate_mipmaps()
	var tex := ImageTexture.create_from_image(img)
	_cache[key] = tex
	return tex


## 장난감 피규어 몸통 인쇄 (64x64). robe = 한복 깃·동정·고름, armor = 갑옷 띠 + 가슴 장식. 아래에 띠.
static func toy_torso(outfit: Color, trim: Color, style: String) -> Texture2D:
	var key := "toytorso_%s_%s_%s" % [outfit.to_html(), trim.to_html(), style]
	if _cache.has(key):
		return _cache[key]
	var img := _img(64, 64, outfit)
	if style == "armor":
		for y: int in [9, 24, 39]:
			img.fill_rect(Rect2i(4, y, 56, 7), trim)
		img.fill_rect(Rect2i(24, 11, 16, 35), outfit.lerp(Color.WHITE, 0.2))
		_disc(img, 32.0, 28.0, 4.5, 4.5, trim)
	else:
		_stroke(img, Vector2(15, 0), Vector2(35, 31), 7.0, trim)
		_stroke(img, Vector2(18, 0), Vector2(26, 12), 3.0, Color(0.96, 0.95, 0.9))
		_stroke(img, Vector2(49, 0), Vector2(40, 15), 5.0, trim)
		var tie := trim.lerp(Color.WHITE, 0.3)
		_stroke(img, Vector2(38, 32), Vector2(41, 48), 2.5, tie)
		_stroke(img, Vector2(38, 32), Vector2(35, 47), 2.5, tie)
	img.fill_rect(Rect2i(0, 50, 64, 8), trim)
	return _tex(key, img)


## 오리지널 피규어 인쇄 얼굴 (64x64, 투명): 큰 타원 눈 + 하이라이트, 눈썹, 볼터치, 작은 입.
static func chibi_face(angry: bool) -> Texture2D:
	var key := "chibiface_%s" % angry
	if _cache.has(key):
		return _cache[key]
	var img := _img(64, 64, Color(0, 0, 0, 0))
	var ink := Color(0.1, 0.07, 0.08)
	_disc(img, 12.0, 45.0, 5.0, 2.5, Color(1.0, 0.47, 0.51, 0.55))
	_disc(img, 52.0, 45.0, 5.0, 2.5, Color(1.0, 0.47, 0.51, 0.55))
	_disc(img, 21.0, 35.0, 4.0, 6.0, ink)
	_disc(img, 43.0, 35.0, 4.0, 6.0, ink)
	_disc(img, 20.0, 32.0, 1.6, 1.6, Color.WHITE)
	_disc(img, 42.0, 32.0, 1.6, 1.6, Color.WHITE)
	if angry:
		_stroke(img, Vector2(15, 24), Vector2(26, 27), 2.2, ink)
		_stroke(img, Vector2(49, 24), Vector2(38, 27), 2.2, ink)
		_stroke(img, Vector2(28, 50), Vector2(36, 50), 2.2, ink)
	else:
		_stroke(img, Vector2(16, 25), Vector2(25, 24), 2.2, ink)
		_stroke(img, Vector2(39, 24), Vector2(48, 25), 2.2, ink)
		var prev := Vector2(32.0 + cos(0.15 * PI) * 4.0, 46.0 + sin(0.15 * PI) * 4.0)
		for i in range(1, 9):
			var a := lerpf(0.15 * PI, 0.85 * PI, float(i) / 8.0)
			var p := Vector2(32.0 + cos(a) * 4.0, 46.0 + sin(a) * 4.0)
			_stroke(img, prev, p, 2.2, ink)
			prev = p
	img.generate_mipmaps()
	var tex := ImageTexture.create_from_image(img)
	_cache[key] = tex
	return tex
