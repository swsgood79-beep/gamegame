class_name Sfx
extends Node
## 효과음·배경음을 코드로 합성한다(오디오 파일 없음). 씬마다 하나 두고 Sfx.play("hit", 위치)로 부른다.
## 만든 소리는 정적 캐시에 남아 씬이 바뀌어도 다시 만들지 않는다.

const RATE := 22050
const MUSIC_RATE := 16000

static var inst: Sfx
static var listener := Vector3.ZERO
static var _cache: Dictionary = {}

var _pool: Array[AudioStreamPlayer] = []
var _next := 0
var _music: AudioStreamPlayer
var _music_name := ""


func _ready() -> void:
	inst = self
	process_mode = Node.PROCESS_MODE_ALWAYS
	for i in 14:
		var p := AudioStreamPlayer.new()
		add_child(p)
		_pool.append(p)
	_music = AudioStreamPlayer.new()
	add_child(_music)


func _exit_tree() -> void:
	if inst == self:
		inst = null


## pos를 주면 플레이어(listener)에서 멀수록 작게.
static func play(sound: String, pos: Variant = null, vol_db: float = 0.0, pitch_jitter: float = 0.08) -> void:
	if inst == null:
		return
	inst._play(sound, pos, vol_db, pitch_jitter)


static func music(track: String) -> void:
	if inst == null:
		return
	inst._play_music(track)


static func apply_volume() -> void:
	if inst and inst._music:
		inst._music.volume_db = linear_to_db(maxf(GameState.music_volume, 0.001)) - 6.0


## 메뉴에서 미리 만들어 두면 경기 중에 끊기지 않는다.
static func warm_up() -> void:
	for n: String in ["swing", "swing_heavy", "hit", "hit_heavy", "ko", "dash", "beep", "go", "crown", "click", "respawn", "skill", "smash", "whirl", "charge", "block", "parry", "levelup"]:
		_stream(n)
	_stream("music_day")
	_stream("music_night")
	_stream("music_menu")


func _play(sound: String, pos: Variant, vol_db: float, pitch_jitter: float) -> void:
	var vol := vol_db + linear_to_db(maxf(GameState.sfx_volume, 0.001))
	if pos is Vector3:
		var d := (pos as Vector3).distance_to(listener)
		vol -= clampf(d - 3.0, 0.0, 14.0) * 0.9
	if vol < -40.0:
		return
	var p := _pool[_next]
	_next = (_next + 1) % _pool.size()
	p.stream = _stream(sound)
	p.volume_db = vol
	p.pitch_scale = 1.0 + randf_range(-pitch_jitter, pitch_jitter)
	p.play()


func _play_music(track: String) -> void:
	if _music_name == track and _music.playing:
		return
	_music_name = track
	if track == "":
		_music.stop()
		return
	_music.stream = _stream("music_" + track)
	apply_volume()
	_music.play()


static func _stream(sound: String) -> AudioStreamWAV:
	if _cache.has(sound):
		return _cache[sound]
	var w: AudioStreamWAV
	match sound:
		"swing":
			w = _wav(_whoosh(0.16, 0.5, 1.0), RATE)
		"swing_heavy":
			w = _wav(_whoosh(0.26, 0.25, 1.2), RATE)
		"skill":
			w = _wav(_whoosh(0.32, 0.35, 1.3), RATE)
		"dash":
			w = _wav(_whoosh(0.2, 0.8, 0.7), RATE)
		"hit":
			w = _wav(_thump(0.13, 150.0, 60.0, 0.55), RATE)
		"hit_heavy":
			w = _wav(_thump(0.24, 120.0, 40.0, 0.8), RATE)
		"ko":
			w = _wav(_ko(), RATE)
		"block":
			w = _wav(_mix(_thump(0.16, 220.0, 120.0, 0.6), _tone([980.0, 1470.0], 0.16, 28.0, 0.35)), RATE)
		"parry":
			w = _wav(_mix(_thump(0.2, 300.0, 140.0, 0.5), _tone([1320.0, 1980.0, 2640.0], 0.6, 6.0, 0.4)), RATE)
		"levelup":
			w = _wav(_arp([72, 76, 79, 84], 0.08, 0.45), RATE)
		"smash":
			w = _wav(_smash(), RATE)
		"whirl":
			w = _wav(_whoosh(0.6, 0.6, 1.3), RATE)
		"charge":
			w = _wav(_tone([392.0, 587.0, 784.0], 0.3, 7.0, 0.3), RATE)
		"beep":
			w = _wav(_tone([660.0], 0.14, 18.0, 0.5), RATE)
		"go":
			w = _wav(_tone([220.0, 331.0, 467.0, 662.0], 1.2, 3.0, 0.5), RATE)
		"crown":
			w = _wav(_arp([74, 79, 86], 0.09, 0.45), RATE)
		"click":
			w = _wav(_tone([1200.0], 0.05, 60.0, 0.3), RATE)
		"respawn":
			w = _wav(_arp([67, 74], 0.07, 0.3), RATE)
		"music_day":
			w = _wav(_music_loop(98.0, false), MUSIC_RATE, true)
		"music_night":
			w = _wav(_music_loop(124.0, true), MUSIC_RATE, true)
		"music_menu":
			w = _wav(_music_loop(80.0, false, true), MUSIC_RATE, true)
		_:
			w = _wav(_tone([440.0], 0.1, 20.0, 0.3), RATE)
	_cache[sound] = w
	return w


static func _wav(samples: PackedFloat32Array, rate: int, loop: bool = false) -> AudioStreamWAV:
	var bytes := PackedByteArray()
	bytes.resize(samples.size() * 2)
	for i in samples.size():
		bytes.encode_s16(i * 2, int(clampf(samples[i], -1.0, 1.0) * 32000.0))
	var w := AudioStreamWAV.new()
	w.format = AudioStreamWAV.FORMAT_16_BITS
	w.mix_rate = rate
	w.stereo = false
	w.data = bytes
	if loop:
		w.loop_mode = AudioStreamWAV.LOOP_FORWARD
		w.loop_begin = 0
		w.loop_end = samples.size()
	return w


## 휘두르는 바람 소리: 저역 통과 필터를 지나는 잡음, 올라갔다 사라지는 음량.
static func _whoosh(dur: float, brightness: float, gain: float) -> PackedFloat32Array:
	var n := int(dur * RATE)
	var out := PackedFloat32Array()
	out.resize(n)
	var rng := RandomNumberGenerator.new()
	rng.seed = 7
	var lp := 0.0
	for i in n:
		var t := float(i) / float(n)
		var env := sin(PI * pow(t, 0.6)) * (1.0 - t)
		var cutoff := lerpf(0.05, 0.05 + 0.35 * brightness, sin(PI * t))
		lp += (rng.randf_range(-1.0, 1.0) - lp) * cutoff
		out[i] = lp * env * gain * 1.6
	return out


## 맞는 소리: 아래로 떨어지는 사인 + 짧은 잡음 딸깍.
static func _thump(dur: float, f0: float, f1: float, noise: float) -> PackedFloat32Array:
	var n := int(dur * RATE)
	var out := PackedFloat32Array()
	out.resize(n)
	var rng := RandomNumberGenerator.new()
	rng.seed = 11
	var ph := 0.0
	for i in n:
		var t := float(i) / RATE
		var k := float(i) / float(n)
		var f := lerpf(f0, f1, sqrt(k))
		ph += TAU * f / RATE
		var body := sin(ph) * exp(-t * 18.0)
		var click := rng.randf_range(-1.0, 1.0) * exp(-t * 90.0) * noise
		out[i] = (body * 0.9 + click) * 0.8
	return out


## 두 소리를 겹친다(길이는 긴 쪽).
static func _mix(a: PackedFloat32Array, b: PackedFloat32Array) -> PackedFloat32Array:
	var out := a.duplicate() if a.size() >= b.size() else b.duplicate()
	var other := b if a.size() >= b.size() else a
	for i in other.size():
		out[i] = out[i] + other[i]
	return out


## 마무리 강타: 묵직한 쿵 + 쇳소리.
static func _smash() -> PackedFloat32Array:
	var a := _thump(0.38, 95.0, 30.0, 1.0)
	var b := _tone([523.0, 784.0, 1568.0], 0.38, 14.0, 0.28)
	for i in a.size():
		a[i] = a[i] * 1.1 + b[i] * 0.6
	return a


static func _ko() -> PackedFloat32Array:
	var a := _thump(0.5, 100.0, 38.0, 0.9)
	var b := _tone([660.0, 990.0, 1320.0], 0.5, 6.0, 0.25)
	for i in a.size():
		a[i] = a[i] + b[i] * 0.7
	return a


## 여러 사인을 겹친 울림(삐 소리·징).
static func _tone(freqs: Array, dur: float, decay: float, gain: float) -> PackedFloat32Array:
	var n := int(dur * RATE)
	var out := PackedFloat32Array()
	out.resize(n)
	for i in n:
		var t := float(i) / RATE
		var v := 0.0
		var j := 0
		for f: float in freqs:
			v += sin(TAU * f * t + sin(TAU * 5.0 * t) * 0.02) / float(j + 1)
			j += 1
		var attack := minf(1.0, t * 400.0)
		out[i] = v * exp(-t * decay) * attack * gain
	return out


static func _arp(notes: Array, step: float, gain: float) -> PackedFloat32Array:
	var n := int((step * notes.size() + 0.3) * RATE)
	var out := PackedFloat32Array()
	out.resize(n)
	for k in notes.size():
		_add_pluck(out, RATE, int(k * step * RATE), _midi(notes[k]), 0.3, gain)
	return out


static func _midi(m: float) -> float:
	return 440.0 * pow(2.0, (m - 69.0) / 12.0)


## 가야금처럼 튕기는 소리: 기음 + 배음, 빠르게 줄어드는 음량.
static func _add_pluck(buf: PackedFloat32Array, rate: int, start: int, f: float, dur: float, gain: float) -> void:
	var n := mini(int(dur * rate), buf.size() - start)
	for i in n:
		var t := float(i) / rate
		var bend := 1.0 + 0.012 * exp(-t * 30.0)
		var ph := TAU * f * bend * t
		var v := sin(ph) + 0.35 * sin(ph * 2.0) + 0.12 * sin(ph * 3.0)
		buf[start + i] += v * exp(-t * 5.5) * minf(1.0, t * 300.0) * gain


static func _add_drum(buf: PackedFloat32Array, rate: int, start: int, low: bool, gain: float, rng: RandomNumberGenerator) -> void:
	var dur := 0.25 if low else 0.08
	var n := mini(int(dur * rate), buf.size() - start)
	var ph := 0.0
	for i in n:
		var t := float(i) / rate
		var v := 0.0
		if low:
			ph += TAU * lerpf(95.0, 50.0, minf(1.0, t * 6.0)) / rate
			v = sin(ph) * exp(-t * 14.0)
		else:
			v = rng.randf_range(-1.0, 1.0) * exp(-t * 60.0) * 0.6 + sin(TAU * 420.0 * t) * exp(-t * 40.0) * 0.4
		buf[start + i] += v * gain


## 8마디 반복 곡(5음 음계). night = 빠르고 북이 촘촘, calm = 메뉴용 잔잔한 곡.
static func _music_loop(bpm: float, night: bool, calm: bool = false) -> PackedFloat32Array:
	var beat := 60.0 / bpm
	var total := int(32.0 * beat * MUSIC_RATE)
	var buf := PackedFloat32Array()
	buf.resize(total)
	var rng := RandomNumberGenerator.new()
	rng.seed = 3
	var melody := [
		[[74, 1.0], [71, 0.5], [69, 0.5], [67, 1.0], [69, 1.0]],
		[[71, 1.5], [69, 0.5], [67, 2.0]],
		[[64, 1.0], [67, 0.5], [69, 0.5], [71, 1.0], [74, 1.0]],
		[[76, 1.5], [74, 0.5], [71, 2.0]],
		[[74, 0.5], [76, 0.5], [74, 0.5], [71, 0.5], [69, 1.0], [67, 1.0]],
		[[69, 1.0], [71, 1.0], [69, 0.5], [67, 0.5], [64, 1.0]],
		[[62, 1.0], [64, 0.5], [67, 0.5], [69, 1.0], [71, 0.5], [69, 0.5]],
		[[67, 3.0], [0, 1.0]],
	]
	var roots := [50, 55, 52, 55, 50, 52, 50, 55]
	var mel_gain := 0.16 if calm else 0.2
	for bar in 8:
		var bar_start := bar * 4.0 * beat
		var pos := 0.0
		for note: Array in melody[bar]:
			var m: int = note[0]
			var len_b: float = note[1]
			if m > 0:
				var s := int((bar_start + pos * beat) * MUSIC_RATE)
				_add_pluck(buf, MUSIC_RATE, s, _midi(m), minf(len_b * beat + 0.3, 0.9), mel_gain)
				if night:
					_add_pluck(buf, MUSIC_RATE, s, _midi(m - 12), minf(len_b * beat, 0.8), mel_gain * 0.5)
			pos += len_b
		var r: int = roots[bar]
		_add_pluck(buf, MUSIC_RATE, int(bar_start * MUSIC_RATE), _midi(r - 12), 1.0, 0.22)
		_add_pluck(buf, MUSIC_RATE, int((bar_start + 2.0 * beat) * MUSIC_RATE), _midi(r - 5), 0.9, 0.16)
		# 장구: 덩(낮은 소리) / 덕(높은 소리)
		if calm:
			_add_drum(buf, MUSIC_RATE, int(bar_start * MUSIC_RATE), true, 0.25, rng)
			continue
		for b in 4:
			var bs := int((bar_start + b * beat) * MUSIC_RATE)
			_add_drum(buf, MUSIC_RATE, bs, b % 2 == 0, 0.45 if b % 2 == 0 else 0.3, rng)
			if night or b == 3:
				_add_drum(buf, MUSIC_RATE, bs + int(beat * 0.5 * MUSIC_RATE), false, 0.22, rng)
		if night:
			_add_drum(buf, MUSIC_RATE, int((bar_start + 3.5 * beat) * MUSIC_RATE), true, 0.35, rng)
	# 이음매 클릭 방지 + 전체 음량
	var peak := 0.001
	for v in buf:
		peak = maxf(peak, absf(v))
	var norm := 0.85 / peak
	for i in total:
		buf[i] = buf[i] * norm
	return buf
