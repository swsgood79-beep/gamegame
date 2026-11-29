/** WebAudio 기반 8비트 절차적 사운드 합성기 — 외부 오디오 파일 의존성 0 */
export type SfxName =
  | 'slide' | 'hit' | 'bossHit' | 'block' | 'heal' | 'shield' | 'coin' | 'spikes' | 'safe' | 'equip'
  | 'break' | 'spawn' | 'click' | 'victory' | 'gameover' | 'poison' | 'hint' | 'reward' | 'denied' | 'curse';

export class AudioSynth {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  muted = false;

  /** 브라우저 자동재생 정책: 첫 사용자 입력 시 호출 */
  unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.32;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 0.5;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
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
