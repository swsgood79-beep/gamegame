/** WebAudio 기반 8비트 절차적 사운드 합성기 — 외부 오디오 파일 의존성 0 */
export type SfxName =
  | 'slide' | 'hit' | 'bossHit' | 'block' | 'heal' | 'shield' | 'coin' | 'spikes' | 'safe' | 'equip'
  | 'break' | 'spawn' | 'click' | 'victory' | 'gameover' | 'poison' | 'hint' | 'reward' | 'denied' | 'curse'
  | 'slash' | 'bossAppear' | 'key' | 'unlock' | 'heartbeat' | 'firework' | 'achievement' | 'whoosh';

export type MusicTrack = 'menu' | 'dungeon' | 'boss';

const midi = (n: number): number => 440 * Math.pow(2, (n - 69) / 12);

/** 칩튠 루프: 4마디 코드 진행 (Am - F - G - E) */
const PROGRESSIONS: Record<MusicTrack, number[][]> = {
  menu: [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 56, 59]],
  dungeon: [[57, 60, 64], [53, 57, 60], [50, 53, 57], [52, 56, 59]],
  boss: [[57, 60, 63], [56, 59, 62], [57, 60, 63], [52, 55, 58]],
};
const MELODY: Record<MusicTrack, (number | null)[]> = {
  menu: [76, null, 72, null, 74, 76, null, 72, 69, null, 72, null, 71, null, 68, null],
  dungeon: [69, null, null, 72, null, 71, 69, null, 64, null, null, 65, 64, null, 62, null],
  boss: [69, 72, 69, 75, 69, 72, 69, 76, 68, 71, 68, 74, 68, 71, 68, 75],
};

export class AudioSynth {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private musicGain: GainNode | null = null;
  private musicTimer: number | null = null;
  private nextNoteTime = 0;
  private step = 0;
  private track: MusicTrack | null = null;
  private wantedTrack: MusicTrack | null = null;
  muted = false;
  musicOn = true;

  /** 브라우저 자동재생 정책: 첫 사용자 입력 시 호출 */
  unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.32;
      this.master.connect(this.ctx.destination);
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.55;
      this.musicGain.connect(this.master);
      const len = this.ctx.sampleRate * 0.5;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    if (this.wantedTrack && !this.musicTimer) this.playMusic(this.wantedTrack);
  }

  /** 앱이 백그라운드로 가면 소리를 멈추고, 돌아오면 다시 켠다 (모바일 WebAudio 끊김 대비) */
  setBackground(hidden: boolean): void {
    if (!this.ctx) return;
    if (hidden) {
      if (this.musicTimer) window.clearInterval(this.musicTimer);
      this.musicTimer = null;
      this.track = null;
      void this.ctx.suspend();
    } else {
      void this.ctx.resume().then(() => this.refreshMusic());
    }
  }

  // ───────── BGM 시퀀서 (룩어헤드 스케줄링) ─────────
  playMusic(track: MusicTrack): void {
    this.wantedTrack = track;
    if (!this.ctx || this.muted || !this.musicOn) {
      this.stopMusic(false);
      return;
    }
    if (this.track === track && this.musicTimer) return;
    this.stopMusic(false);
    this.track = track;
    this.step = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.08;
    this.musicTimer = window.setInterval(() => this.schedule(), 50);
  }

  stopMusic(forget = true): void {
    if (this.musicTimer) window.clearInterval(this.musicTimer);
    this.musicTimer = null;
    this.track = null;
    if (forget) this.wantedTrack = null;
  }

  refreshMusic(): void {
    if (this.wantedTrack) this.playMusic(this.wantedTrack);
  }

  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || !this.track || !this.musicGain) return;
    const bpm = this.track === 'boss' ? 150 : this.track === 'menu' ? 104 : 118;
    const sixteenth = 60 / bpm / 4;
    while (this.nextNoteTime < ctx.currentTime + 0.15) {
      this.playStep(this.track, this.step, this.nextNoteTime, sixteenth);
      this.nextNoteTime += sixteenth;
      this.step = (this.step + 1) % 64;
    }
  }

  private playStep(track: MusicTrack, step: number, t: number, len: number): void {
    const bar = Math.floor(step / 16);
    const s16 = step % 16;
    const chord = PROGRESSIONS[track][bar];
    const out = this.musicGain!;
    // 베이스
    if (s16 % 4 === 0 || (track === 'boss' && s16 % 2 === 0)) {
      this.toneAt(midi(chord[0] - 12), t, len * (track === 'boss' ? 1.6 : 3.2), 'triangle', 0.22, out);
    }
    // 아르페지오
    if (track !== 'menu' || s16 % 2 === 0) {
      const n = chord[s16 % 3] + 12;
      this.toneAt(midi(n), t, len * 0.9, 'square', 0.028, out);
    }
    // 멜로디 (2마디마다)
    const mel = MELODY[track][s16];
    if (mel && (bar % 2 === 1 || track === 'boss')) this.toneAt(midi(mel), t, len * 1.8, 'square', 0.045, out);
    // 하이햇 / 킥
    if (s16 % 2 === 0) this.noiseAt(t, 0.03, 0.05, 7000, out);
    if (s16 % 8 === 0) this.toneAt(110, t, 0.09, 'sine', 0.18, out, 45);
  }

  private toneAt(freq: number, t0: number, dur: number, type: OscillatorType, vol: number, dest: AudioNode, slideTo?: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(dest);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private noiseAt(t0: number, dur: number, vol: number, freq: number, dest: AudioNode): void {
    const ctx = this.ctx!;
    if (!this.noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(dest);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, slideTo?: number, delay = 0): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private noise(dur: number, vol: number, freq: number, delay = 0, q = 1): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noiseBuf) return;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  private arp(notes: number[], step: number, type: OscillatorType, vol: number, len = step * 1.4): void {
    notes.forEach((n, i) => this.tone(n, len, type, vol, undefined, i * step));
  }

  play(name: SfxName): void {
    if (this.muted || !this.ctx) return;
    switch (name) {
      case 'slide':
        this.noise(0.12, 0.25, 1800, 0, 0.7);
        this.tone(320, 0.08, 'square', 0.05, 220);
        break;
      case 'hit':
        this.noise(0.18, 0.5, 600, 0, 0.8);
        this.tone(180, 0.18, 'square', 0.18, 60);
        break;
      case 'bossHit':
        this.noise(0.35, 0.6, 300, 0, 0.6);
        this.tone(110, 0.35, 'sawtooth', 0.22, 40);
        break;
      case 'block':
        this.tone(900, 0.06, 'square', 0.1, 1400);
        this.noise(0.08, 0.3, 4000, 0, 2);
        break;
      case 'heal':
        this.arp([523, 659, 784, 1047], 0.06, 'triangle', 0.22);
        break;
      case 'shield':
        this.arp([392, 523, 784], 0.05, 'square', 0.1);
        break;
      case 'coin':
        this.tone(988, 0.06, 'square', 0.12);
        this.tone(1319, 0.2, 'square', 0.12, undefined, 0.06);
        break;
      case 'spikes':
        this.noise(0.12, 0.4, 3500, 0, 3);
        this.tone(700, 0.15, 'sawtooth', 0.12, 200);
        break;
      case 'safe':
        this.tone(660, 0.05, 'triangle', 0.12, 880);
        break;
      case 'equip':
        this.noise(0.1, 0.35, 5000, 0, 4);
        this.arp([440, 660, 880], 0.05, 'square', 0.1);
        break;
      case 'break':
        this.noise(0.3, 0.45, 2500, 0, 1);
        this.tone(500, 0.3, 'square', 0.1, 80);
        break;
      case 'spawn':
        this.tone(440, 0.06, 'triangle', 0.08, 660);
        break;
      case 'click':
        this.tone(660, 0.04, 'square', 0.08);
        break;
      case 'poison':
        this.tone(200, 0.25, 'sawtooth', 0.1, 120);
        this.noise(0.2, 0.15, 900, 0.02, 5);
        break;
      case 'curse':
        this.tone(160, 0.3, 'square', 0.08, 90);
        break;
      case 'hint':
        this.arp([784, 988, 1175, 1568], 0.05, 'triangle', 0.15);
        break;
      case 'reward':
        this.arp([523, 659, 784, 1047, 1319], 0.07, 'square', 0.1);
        break;
      case 'denied':
        this.tone(220, 0.12, 'square', 0.1, 160);
        break;
      case 'slash':
        this.noise(0.09, 0.35, 6000, 0, 1.5);
        this.tone(1200, 0.07, 'sawtooth', 0.05, 300);
        break;
      case 'bossAppear':
        this.tone(55, 0.9, 'sawtooth', 0.25, 40);
        this.arp([220, 233, 220, 208], 0.12, 'square', 0.12, 0.3);
        this.noise(0.6, 0.3, 200, 0, 0.5);
        break;
      case 'key':
        this.arp([1568, 2093], 0.05, 'square', 0.08);
        break;
      case 'unlock':
        this.noise(0.05, 0.4, 3000, 0, 4);
        this.arp([784, 1047, 1319, 1568, 2093], 0.05, 'square', 0.1);
        break;
      case 'heartbeat':
        this.tone(70, 0.12, 'sine', 0.35, 50);
        this.tone(65, 0.12, 'sine', 0.25, 45, 0.16);
        break;
      case 'firework':
        this.noise(0.4, 0.3, 1500, 0, 0.6);
        this.tone(1800 + Math.random() * 800, 0.25, 'square', 0.04, 600);
        break;
      case 'achievement':
        this.arp([659, 784, 1047, 1319, 1047, 1319, 1568], 0.08, 'square', 0.12, 0.18);
        break;
      case 'whoosh':
        this.noise(0.25, 0.25, 900, 0, 0.4);
        break;
      case 'victory':
        this.arp([523, 659, 784, 1047, 784, 1047, 1319, 1568], 0.11, 'square', 0.12, 0.2);
        this.arp([262, 330, 392, 523], 0.22, 'triangle', 0.18, 0.3);
        break;
      case 'gameover':
        this.arp([392, 349, 311, 262, 196], 0.16, 'square', 0.12, 0.25);
        this.tone(98, 0.9, 'triangle', 0.2, 55, 0.6);
        break;
    }
  }
}

export const audio = new AudioSynth();
