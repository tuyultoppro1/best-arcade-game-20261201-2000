// audio.js — all sound is synthesized with WebAudio. No audio files,
// no network. Everything is guarded so the game runs fine when the
// AudioContext cannot start (e.g. headless screenshot runs).

const MUSIC_NOTES = [
  // A-minor driving bassline, one note per 8th step at 132 BPM.
  55.0, 0, 55.0, 0, 65.41, 0, 55.0, 0,
  49.0, 0, 49.0, 0, 58.27, 0, 65.41, 0,
];

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicTimer = null;
    this.musicStep = 0;
    this.nextNoteTime = 0;
    this.muted = false;
  }

  // Must be called from a user gesture at least once.
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      return true;
    } catch {
      return false;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  _tone(freq, dur, type, vol, slideTo) {
    if (!this.ctx || this.muted) return;
    try {
      const t0 = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t0 + dur);
      gain.gain.setValueAtTime(vol, t0);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    } catch { /* audio is best-effort */ }
  }

  _noise(dur, vol, filterFreq) {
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
      filter.frequency.value = filterFreq;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(vol, t0);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      src.start(t0);
    } catch { /* audio is best-effort */ }
  }

  shoot() { this._tone(880 + Math.random() * 120, 0.08, 'square', 0.10, 220); }
  enemyShoot() { this._tone(320, 0.14, 'sawtooth', 0.06, 140); }
  explosion(big) {
    this._noise(big ? 0.5 : 0.25, big ? 0.5 : 0.28, big ? 900 : 1400);
    this._tone(big ? 90 : 140, 0.3, 'sine', 0.35, 40);
  }
  playerHit() {
    this._noise(0.4, 0.45, 700);
    this._tone(220, 0.35, 'sawtooth', 0.25, 55);
  }
  powerup() {
    this._tone(523, 0.09, 'sine', 0.2);
    setTimeout(() => this._tone(659, 0.09, 'sine', 0.2), 70);
    setTimeout(() => this._tone(784, 0.16, 'sine', 0.22), 140);
  }
  waveStart() {
    this._tone(440, 0.1, 'triangle', 0.2);
    setTimeout(() => this._tone(660, 0.14, 'triangle', 0.2), 100);
  }
  gameOver() {
    const seq = [392, 311, 262, 196];
    seq.forEach((f, i) => setTimeout(() => this._tone(f, 0.35, 'triangle', 0.25), i * 220));
  }
  comboUp(n) { this._tone(500 + n * 60, 0.07, 'sine', 0.12); }

  startMusic() {
    if (!this.ctx || this.musicTimer) return;
    this.musicStep = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.1;
    const stepDur = 60 / 132 / 2; // 8th notes at 132 BPM
    this.musicTimer = setInterval(() => {
      if (!this.ctx || this.muted) return;
      while (this.nextNoteTime < this.ctx.currentTime + 0.25) {
        const note = MUSIC_NOTES[this.musicStep % MUSIC_NOTES.length];
        if (note > 0) {
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.value = note;
          const t = this.nextNoteTime;
          gain.gain.setValueAtTime(0.0001, t);
          gain.gain.linearRampToValueAtTime(0.055, t + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, t + stepDur * 0.95);
          const filter = this.ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.value = 420;
          osc.connect(filter);
          filter.connect(gain);
          gain.connect(this.master);
          osc.start(t);
          osc.stop(t + stepDur);
          // Sparkle arp every 4th bar on the off-beat.
          if (this.musicStep % 32 === 24) {
            const arp = this.ctx.createOscillator();
            const ag = this.ctx.createGain();
            arp.type = 'sine';
            arp.frequency.value = 880;
            ag.gain.setValueAtTime(0.0001, t);
            ag.gain.linearRampToValueAtTime(0.04, t + 0.02);
            ag.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
            arp.connect(ag);
            ag.connect(this.master);
            arp.start(t);
            arp.stop(t + 0.32);
          }
        }
        this.nextNoteTime += stepDur;
        this.musicStep++;
      }
    }, 90);
  }

  stopMusic() {
    if (this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = null; }
  }
}
