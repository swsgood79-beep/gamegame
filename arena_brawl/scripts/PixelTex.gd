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
