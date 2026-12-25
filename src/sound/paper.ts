// Pencil-on-paper sound, synthesised on the spot: grainy noise whose loudness and brightness follow the hand.
export type Stroke = 'pencil' | 'rubber';

export class PaperSound {
  enabled = false;
  private ctx: AudioContext | null = null;
  private grain!: AudioBuffer;
  private voice: { src: AudioBufferSourceNode; band: BiquadFilterNode; gain: GainNode; kind: Stroke } | null = null;
  private last = { x: 0, y: 0, t: 0 };

  private context(): AudioContext | null {
    if (!this.enabled || typeof AudioContext === 'undefined') return null;
    if (!this.ctx) {
      this.ctx = new AudioContext();
      const rate = this.ctx.sampleRate;
      this.grain = this.ctx.createBuffer(1, rate * 2, rate);
      const data = this.grain.getChannelData(0);
      let brown = 0, tooth = 0.5;
      for (let i = 0; i < data.length; i++) {
        const white = Math.random() * 2 - 1;
        brown = (brown + 0.04 * white) / 1.04;
        // The paper's tooth: the level jumps every few milliseconds as graphite catches fibres.
        if (i % 90 === 0) tooth = 0.25 + Math.random() ** 2;
        data[i] = (white * 0.55 + brown * 2.2) * tooth * 0.6;
      }
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  start(kind: Stroke, x: number, y: number) {
    this.stop();
    const ctx = this.context();
    if (!ctx) return;
    const src = ctx.createBufferSource();
    src.buffer = this.grain;
    src.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = kind === 'pencil' ? 3200 : 900;
    band.Q.value = kind === 'pencil' ? 0.7 : 0.5;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(band).connect(gain).connect(ctx.destination);
    src.start(0, Math.random() * 1.5);
    this.voice = { src, band, gain, kind };
    this.last = { x, y, t: performance.now() };
  }

  move(x: number, y: number) {
    const v = this.voice, ctx = this.ctx;
    if (!v || !ctx) return;
    const t = performance.now();
    const speed = Math.hypot(x - this.last.x, y - this.last.y) / Math.max(8, t - this.last.t);
    this.last = { x, y, t };
    const level = Math.min(1, speed / 1.4) ** 0.7 * (v.kind === 'pencil' ? 0.22 : 0.4);
    const now = ctx.currentTime;
    v.gain.gain.cancelScheduledValues(now);
    v.gain.gain.setTargetAtTime(level, now, 0.012);
    // Fall silent by itself when the hand rests.
    v.gain.gain.setTargetAtTime(0, now + 0.07, 0.03);
    v.band.frequency.setTargetAtTime((v.kind === 'pencil' ? 2400 : 700) + Math.min(2, speed) * (v.kind === 'pencil' ? 1500 : 300), now, 0.03);
  }

  stop() {
    const v = this.voice;
    if (!v || !this.ctx) return;
    this.voice = null;
    const now = this.ctx.currentTime;
    v.gain.gain.cancelScheduledValues(now);
    v.gain.gain.setTargetAtTime(0, now, 0.02);
    v.src.stop(now + 0.15);
  }

  /** A letter being written: two or three quick pencil strokes. */
  scribble() {
    const ctx = this.context();
    if (!ctx) return;
    const src = ctx.createBufferSource();
    src.buffer = this.grain;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 0.8;
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0, now);
    let at = now;
    for (let i = Math.random() < 0.5 ? 2 : 3; i > 0; i--) {
      const length = 0.03 + Math.random() * 0.025;
      // Each stroke swells, changes pitch as it travels, and lifts before the next.
      band.frequency.setValueAtTime(2200 + Math.random() * 1200, at);
      band.frequency.linearRampToValueAtTime(3000 + Math.random() * 1800, at + length);
      gain.gain.linearRampToValueAtTime(0.14 + Math.random() * 0.1, at + length * 0.4);
      gain.gain.linearRampToValueAtTime(0.015, at + length);
      at += length;
    }
    gain.gain.linearRampToValueAtTime(0, at + 0.02);
    src.connect(band).connect(gain).connect(ctx.destination);
    src.start(now, Math.random() * 1.5);
    src.stop(at + 0.04);
  }
}
