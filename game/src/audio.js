// audio.js — suara prosedural WebAudio: mesin, angin, chime, thud, alarm stall.
export class GameAudio {
  constructor() {
    this.ctx = null; this.muted = false;
    this.engineOsc = null; this.engineGain = null;
    this.windSrc = null; this.windGain = null; this.windFilter = null;
    this.stallOsc = null; this.stallGain = null;
  }

  ensure() {
    const ua = navigator.userActivation;
    if (ua && !ua.hasBeenActive && !ua.isActive) return; // tunggu gesture asli, hindari warning autoplay
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(ctx.destination);

    // Mesin: dua osilator detune + lowpass, pitch mengikuti throttle.
    this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 520;
    this.engineOsc = ctx.createOscillator(); this.engineOsc.type = "sawtooth"; this.engineOsc.frequency.value = 62;
    this.engineOsc2 = ctx.createOscillator(); this.engineOsc2.type = "square"; this.engineOsc2.frequency.value = 31;
    const g2 = ctx.createGain(); g2.gain.value = 0.55;
    this.engineOsc.connect(lp); this.engineOsc2.connect(g2); g2.connect(lp);
    lp.connect(this.engineGain); this.engineGain.connect(this.master);
    this.engineOsc.start(); this.engineOsc2.start();

    // Angin: noise buffer loop lewat bandpass, volume mengikuti kecepatan.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.04 * w) / 1.04; data[i] = last * 3.2; }
    this.windSrc = ctx.createBufferSource(); this.windSrc.buffer = buf; this.windSrc.loop = true;
    this.windFilter = ctx.createBiquadFilter(); this.windFilter.type = "bandpass"; this.windFilter.frequency.value = 640; this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    this.windSrc.connect(this.windFilter); this.windFilter.connect(this.windGain); this.windGain.connect(this.master);
    this.windSrc.start();

    // Alarm stall: beep berdenyut, gain diatur dari update().
    this.stallOsc = ctx.createOscillator(); this.stallOsc.type = "sine"; this.stallOsc.frequency.value = 880;
    this.stallGain = ctx.createGain(); this.stallGain.gain.value = 0;
    this.stallOsc.connect(this.stallGain); this.stallGain.connect(this.master);
    this.stallOsc.start();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.9;
    return this.muted;
  }
  toggleMute() { return this.setMuted(!this.muted); }

  update(throttle, speed, stalling, running) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const eng = running ? 0.028 + throttle * 0.085 : 0;
    this.engineGain.gain.setTargetAtTime(eng, t, 0.09);
    const f = 52 + throttle * 96;
    this.engineOsc.frequency.setTargetAtTime(f, t, 0.09);
    this.engineOsc2.frequency.setTargetAtTime(f / 2, t, 0.09);
    const wind = running ? Math.min(0.16, Math.max(0, (speed - 18) / 420)) : 0;
    this.windGain.gain.setTargetAtTime(wind, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(420 + speed * 7, t, 0.2);
    const beep = stalling && running && (Math.floor(t * 3.2) % 2 === 0) ? 0.055 : 0;
    this.stallGain.gain.setTargetAtTime(beep, t, 0.03);
  }

  tone(freq, dur, type = "sine", vol = 0.14, slideTo = null, delay = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(this.master);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }

  chime(combo = 1) { const base = 660 + Math.min(combo, 6) * 70; this.tone(base, 0.35, "sine", 0.16); this.tone(base * 1.5, 0.45, "sine", 0.12, null, 0.07); }
  cargoAway() { this.tone(520, 0.5, "triangle", 0.12, 180); }
  thud(good) { this.tone(good ? 130 : 82, 0.32, "sine", 0.3, 46); if (good) { this.tone(784, 0.3, "sine", 0.13, null, 0.08); this.tone(1046, 0.42, "sine", 0.13, null, 0.16); } }
  click() { this.tone(920, 0.07, "triangle", 0.08); }
  fanfare() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.5, "triangle", 0.15, null, i * 0.13)); }
  crash() { this.tone(180, 0.8, "sawtooth", 0.22, 40); this.tone(64, 1.0, "sine", 0.32, 30); }
  birdSquawk() { this.tone(1450, 0.16, "square", 0.05, 980); this.tone(1620, 0.14, "square", 0.045, 1100, 0.13); }
}
