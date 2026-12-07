// VOLTA STRIKERS — synthesized sound effects.
// No audio files: every sound is built with the Web Audio API at run time,
// so the game ships zero assets and works offline. All sounds are original.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.master = null;
  }

  // AudioContext may only start after a user gesture; call from the first
  // keydown / click handler and swallow any failure (headless has no audio).
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.35;
      this.master.connect(this.ctx.destination);
    } catch {
      this.ctx = null;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  tone(freq, dur, type, vol, slideTo) {
    if (!this.ctx || this.muted) return;
    try {
      const t0 = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
      gain.gain.setValueAtTime(vol || 0.5, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    } catch {
      // Audio is decoration; never break the game for it.
    }
  }

  noise(dur, vol, lowpass) {
    if (!this.ctx || this.muted) return;
    try {
      const t0 = this.ctx.currentTime;
      const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = lowpass || 1200;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(vol || 0.4, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      src.start(t0);
    } catch {
      // Audio is decoration; never break the game for it.
    }
  }

  kick() { this.tone(140, 0.12, 'sine', 0.7, 55); this.noise(0.06, 0.25, 900); }
  pass() { this.tone(220, 0.08, 'triangle', 0.4, 160); }
  whistle(times) {
    for (let i = 0; i < (times || 1); i++) {
      setTimeout(() => this.tone(2350, 0.28, 'square', 0.16), i * 340);
    }
  }
  goal() {
    // Rising three-note cheer: the crowd noise swells under it.
    this.noise(1.4, 0.5, 2600);
    this.tone(523, 0.18, 'triangle', 0.5);
    setTimeout(() => this.tone(659, 0.18, 'triangle', 0.5), 140);
    setTimeout(() => this.tone(784, 0.4, 'triangle', 0.55), 280);
  }
  click() { this.tone(660, 0.05, 'square', 0.18); }
  bounce() { this.tone(95, 0.07, 'sine', 0.3, 60); }
  save() { this.noise(0.35, 0.4, 1800); this.tone(300, 0.15, 'sawtooth', 0.25, 120); }
  target() { this.tone(880, 0.1, 'sine', 0.5); setTimeout(() => this.tone(1318, 0.22, 'sine', 0.5), 90); }
}
