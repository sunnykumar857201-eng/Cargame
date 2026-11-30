/**
 * 100% procedural Web Audio API sound engine for Speed Racer:
 * - Dynamic pitch-shifting engine sound (idle -> top speed -> nitro boost)
 * - Driving synthwave arcade background music loop
 * - Nitro boost whoosh
 * - Impact + metallic crunch crash sound
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  private engineOscA: OscillatorNode | null = null;
  private engineOscB: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private nitroNoiseGain: GainNode | null = null;
  private nitroFilter: BiquadFilterNode | null = null;

  private musicTimer: number | null = null;
  private musicStep = 0;
  private isMuted = false;
  private isPlaying = false;
  private initialized = false;

  constructor(initialMuted = false) {
    this.isMuted = initialMuted;
  }

  public init(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.isMuted ? 0 : 0.72;
    this.masterGain.connect(this.ctx.destination);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.24;
    this.musicGain.connect(this.masterGain);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.85;
    this.sfxGain.connect(this.masterGain);

    this.setupEngineNodes();
    this.setupNitroNoise();
    this.initialized = true;
  }

  private setupEngineNodes(): void {
    if (!this.ctx || !this.sfxGain) return;

    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 260;
    this.engineFilter.Q.value = 2.4;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0;

    this.engineOscA = this.ctx.createOscillator();
    this.engineOscA.type = 'sawtooth';
    this.engineOscA.frequency.value = 58;

    this.engineOscB = this.ctx.createOscillator();
    this.engineOscB.type = 'triangle';
    this.engineOscB.frequency.value = 116;

    this.engineOscA.connect(this.engineFilter);
    this.engineOscB.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.sfxGain);

    this.engineOscA.start();
    this.engineOscB.start();
  }

  private setupNitroNoise(): void {
    if (!this.ctx || !this.sfxGain) return;

    const bufferSize = this.ctx.sampleRate * 1.5;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    this.nitroFilter = this.ctx.createBiquadFilter();
    this.nitroFilter.type = 'bandpass';
    this.nitroFilter.frequency.value = 750;
    this.nitroFilter.Q.value = 1.6;

    this.nitroNoiseGain = this.ctx.createGain();
    this.nitroNoiseGain.gain.value = 0;

    noise.connect(this.nitroFilter);
    this.nitroFilter.connect(this.nitroNoiseGain);
    this.nitroNoiseGain.connect(this.sfxGain);
    noise.start();
  }

  public startRaceAudio(): void {
    this.init();
    this.isPlaying = true;
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.startMusicLoop();
  }

  public stopEngineAndMusic(): void {
    this.isPlaying = false;
    if (this.ctx && this.engineGain && this.nitroNoiseGain) {
      const now = this.ctx.currentTime;
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.nitroNoiseGain.gain.setTargetAtTime(0, now, 0.05);
    }
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  public updateEngine(speedRatio: number, isNitro: boolean, active: boolean): void {
    if (!this.ctx || !this.engineOscA || !this.engineOscB || !this.engineFilter || !this.engineGain || !this.nitroNoiseGain || !this.nitroFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!active || !this.isPlaying) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.nitroNoiseGain.gain.setTargetAtTime(0, now, 0.06);
      return;
    }

    const clamped = Math.max(0, Math.min(1.4, speedRatio));
    const baseFreq = 52 + clamped * 118 + (isNitro ? 36 : 0);
    this.engineOscA.frequency.setTargetAtTime(baseFreq, now, 0.05);
    this.engineOscB.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.05);
    this.engineFilter.frequency.setTargetAtTime(220 + clamped * 680 + (isNitro ? 550 : 0), now, 0.06);
    this.engineGain.gain.setTargetAtTime(0.11 + clamped * 0.08, now, 0.06);

    // Nitro turbine whoosh
    this.nitroNoiseGain.gain.setTargetAtTime(isNitro ? 0.16 : 0, now, 0.05);
    this.nitroFilter.frequency.setTargetAtTime(isNitro ? 1200 + clamped * 500 : 600, now, 0.08);
  }

  public playCrash(): void {
    this.init();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    // 1. Sub-bass impact thud
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.45);
    oscGain.gain.setValueAtTime(0.75, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    osc.connect(oscGain);
    oscGain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.55);

    // 2. Metallic crunch / glass burst noise
    const dur = 0.68;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) {
      const env = Math.pow(1 - i / ch.length, 1.8);
      ch[i] = (Math.random() * 2 - 1) * env;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3200, now);
    filter.frequency.exponentialRampToValueAtTime(280, now + dur);

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.68, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.sfxGain);
    noise.start(now);
  }

  public playNearMiss(): void {
    if (!this.ctx || !this.sfxGain || this.isMuted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.14);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  private startMusicLoop(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
    }

    // 136 BPM driving arcade synthwave pulse (16th-note = ~110ms)
    const bassNotes = [55, 55, 55, 65.41, 73.42, 73.42, 65.41, 49]; // A1, C2, D2, G1
    const arpNotes = [220, 261.63, 329.63, 440, 329.63, 261.63, 293.66, 392];

    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || !this.musicGain || !this.isPlaying || this.isMuted) return;
      if (this.ctx.state !== 'running') return;

      const now = this.ctx.currentTime;
      const step = this.musicStep % 16;

      // Kick on 0, 4, 8, 12
      if (step % 4 === 0) {
        const kick = this.ctx.createOscillator();
        const kGain = this.ctx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(115, now);
        kick.frequency.exponentialRampToValueAtTime(38, now + 0.11);
        kGain.gain.setValueAtTime(0.55, now);
        kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        kick.connect(kGain);
        kGain.connect(this.musicGain);
        kick.start(now);
        kick.stop(now + 0.14);
      }

      // Driving off-beat synth bass
      const bassFreq = bassNotes[Math.floor(step / 2) % bassNotes.length];
      const bass = this.ctx.createOscillator();
      const bFilter = this.ctx.createBiquadFilter();
      const bGain = this.ctx.createGain();
      bass.type = 'sawtooth';
      bass.frequency.setValueAtTime(bassFreq, now);
      bFilter.type = 'lowpass';
      bFilter.frequency.setValueAtTime(step % 2 === 1 ? 650 : 380, now);
      bGain.gain.setValueAtTime(0.28, now);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      bass.connect(bFilter);
      bFilter.connect(bGain);
      bGain.connect(this.musicGain);
      bass.start(now);
      bass.stop(now + 0.1);

      // High energetic arpeggio on alternating steps
      if (step % 2 === 0) {
        const arpFreq = arpNotes[(step / 2) % arpNotes.length];
        const arp = this.ctx.createOscillator();
        const aGain = this.ctx.createGain();
        arp.type = 'square';
        arp.frequency.setValueAtTime(arpFreq, now);
        aGain.gain.setValueAtTime(0.075, now);
        aGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        arp.connect(aGain);
        aGain.connect(this.musicGain);
        arp.start(now);
        arp.stop(now + 0.095);
      }

      this.musicStep++;
    }, 112);
  }

  public setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.03);
    }
  }

  public dispose(): void {
    this.stopEngineAndMusic();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
