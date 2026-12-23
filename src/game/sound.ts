const DOMAIN_CLASH_MP3 = '/assets/aistudio/Screen_recording_2026-11-22_12.17.43_AM_14d84a95.mp3';

class ArcadeSound {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private clashAudio: HTMLAudioElement | null = null;
  private clashSource: MediaElementAudioSourceNode | null = null;
  private clashAnalyser: AnalyserNode | null = null;
  private clashFreqData: Uint8Array<ArrayBuffer> | null = null;
  private clashSmoothBass = 0;
  private clashFadeTimer: number | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuffer && this.ctx) {
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * 0.5);
      const buf = this.ctx.createBuffer(1, len, sr);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    return this.ctx;
  }

  public unlock() {
    this.ensureContext();
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.clashAudio) {
      this.clashAudio.muted = this.muted;
    }
    return this.muted;
  }

  private clearClashFade() {
    if (this.clashFadeTimer !== null) {
      window.clearInterval(this.clashFadeTimer);
      this.clashFadeTimer = null;
    }
  }

  public playDomainClashMusic() {
    try {
      this.clearClashFade();
      if (!this.clashAudio) {
        this.clashAudio = new Audio(DOMAIN_CLASH_MP3);
        this.clashAudio.preload = 'auto';
      }
      this.clashAudio.pause();
      this.clashAudio.currentTime = 0;
      this.clashAudio.volume = 0.72;
      this.clashAudio.muted = this.muted;
      this.clashAudio.loop = false;
      this.connectClashAnalyser();
      this.clashAudio.play().catch(() => {
        // Autoplay fallback handled when user clicks/presses a key
      });
    } catch {
      // Ignore audio errors
    }
  }

  private connectClashAnalyser() {
    try {
      const ctx = this.ensureContext();
      if (!ctx || !this.clashAudio || this.clashSource) return;
      const src = ctx.createMediaElementSource(this.clashAudio);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.72;
      src.connect(analyser);
      analyser.connect(ctx.destination);
      this.clashSource = src;
      this.clashAnalyser = analyser;
      this.clashFreqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    } catch {
      // Fallback synthetic beat will still drive visuals cleanly
    }
  }

  public ensureDomainClashPlaying() {
    if (this.clashAudio && this.clashAudio.paused && !this.clashAudio.ended && this.clashAudio.currentTime < 60) {
      this.clashAudio.muted = this.muted;
      this.clashAudio.play().catch(() => {});
    }
  }

  public pauseDomainClashMusic() {
    if (this.clashAudio && !this.clashAudio.paused) {
      this.clashAudio.pause();
    }
  }

  public resumeDomainClashMusic() {
    if (this.clashAudio && this.clashAudio.paused && !this.clashAudio.ended && this.clashAudio.currentTime > 0) {
      this.clashAudio.muted = this.muted;
      this.clashAudio.play().catch(() => {});
    }
  }

  public getDomainClashTime(): number | null {
    if (!this.clashAudio || this.clashAudio.paused || this.clashAudio.ended) return null;
    return this.clashAudio.currentTime;
  }

  public getClashBeatEnergy(fallbackSec = 0): {
    bass: number;
    mid: number;
    high: number;
    pulse: number;
    spectrum: number[];
  } {
    const spectrum = new Array<number>(16).fill(0);
    if (this.clashAnalyser && this.clashFreqData && this.clashAudio && !this.clashAudio.paused && !this.muted) {
      this.clashAnalyser.getByteFrequencyData(this.clashFreqData);
      const bins = this.clashFreqData;
      let bassSum = 0;
      let midSum = 0;
      let highSum = 0;
      for (let i = 0; i < 6; i++) bassSum += bins[i];
      for (let i = 6; i < 20; i++) midSum += bins[i];
      for (let i = 20; i < 42; i++) highSum += bins[i];
      const bass = Math.min(1, bassSum / (6 * 255));
      const mid = Math.min(1, midSum / (14 * 255));
      const high = Math.min(1, highSum / (22 * 255));
      if (bass > 0.015 || mid > 0.015) {
        const pulse = Math.max(0, Math.min(1, (bass - this.clashSmoothBass * 0.85) * 3.8));
        this.clashSmoothBass = this.clashSmoothBass * 0.8 + bass * 0.2;
        for (let b = 0; b < 16; b++) {
          const idx = Math.min(bins.length - 1, b * 2);
          spectrum[b] = Math.min(1, (bins[idx] + bins[Math.min(bins.length - 1, idx + 1)]) / 510);
        }
        return { bass, mid, high, pulse, spectrum };
      }
    }
    // High-energy 130 BPM synthetic pulse fallback so visuals ALWAYS slap even when muted
    const t = this.clashAudio && !this.clashAudio.paused ? this.clashAudio.currentTime : fallbackSec;
    const beatPhase = (t * 2.166) % 1;
    const bass = Math.pow(1 - beatPhase, 3.2);
    const mid = Math.pow(1 - ((t * 4.332) % 1), 2.4) * 0.72;
    const high = 0.25 + 0.35 * Math.abs(Math.sin(t * 13.4));
    const pulse = beatPhase < 0.14 ? 1 - beatPhase / 0.14 : 0;
    for (let b = 0; b < 16; b++) {
      const falloff = 1 - b / 22;
      spectrum[b] = Math.max(0.08, Math.min(1, falloff * (bass * 0.7 + 0.3 * Math.abs(Math.sin(t * 10 + b * 0.9)))));
    }
    return { bass, mid, high, pulse, spectrum };
  }

  public fadeOutDomainClashMusic(durationMs = 1500) {
    if (!this.clashAudio) return;
    this.clearClashFade();
    const audio = this.clashAudio;
    const steps = 20;
    const stepTime = durationMs / steps;
    const startVol = audio.volume;
    let count = 0;
    this.clashFadeTimer = window.setInterval(() => {
      count++;
      const nextVol = Math.max(0, startVol * (1 - count / steps));
      audio.volume = nextVol;
      if (count >= steps) {
        this.clearClashFade();
        audio.pause();
        audio.currentTime = 0;
        audio.volume = 0.72;
      }
    }, stepTime);
  }

  public stopDomainClashMusic() {
    this.clearClashFade();
    if (this.clashAudio) {
      this.clashAudio.pause();
      this.clashAudio.currentTime = 0;
      this.clashAudio.volume = 0.72;
    }
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freqStart), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  private playNoise(duration: number, filterFreq: number, q: number, volume: number, delay = 0) {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.Q.setValueAtTime(q, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.01);
  }

  public menuSelect() {
    this.playTone(520, 740, 0.07, 'square', 0.045);
  }

  public menuConfirm() {
    this.playTone(440, 660, 0.08, 'triangle', 0.08);
    this.playTone(660, 880, 0.14, 'triangle', 0.07, 0.05);
  }

  public swing(heavy = false) {
    if (heavy) {
      this.playNoise(0.14, 900, 1.4, 0.09);
      this.playTone(260, 110, 0.12, 'sawtooth', 0.04);
    } else {
      this.playNoise(0.08, 1800, 1.8, 0.07);
    }
  }

  public hit(weight: 'light' | 'heavy' | 'super') {
    if (weight === 'light') {
      this.playTone(170, 55, 0.09, 'triangle', 0.16);
      this.playNoise(0.07, 1400, 0.9, 0.12);
    } else if (weight === 'heavy') {
      this.playTone(150, 42, 0.16, 'sawtooth', 0.18);
      this.playTone(320, 80, 0.11, 'square', 0.08);
      this.playNoise(0.14, 950, 0.8, 0.18);
    } else {
      this.playTone(190, 38, 0.24, 'sawtooth', 0.22);
      this.playTone(580, 120, 0.18, 'square', 0.11);
      this.playNoise(0.22, 1200, 0.7, 0.2);
    }
  }

  public block() {
    this.playTone(980, 620, 0.09, 'square', 0.08);
    this.playTone(1560, 920, 0.07, 'triangle', 0.06);
    this.playNoise(0.05, 3200, 2.5, 0.06);
  }

  public clash() {
    this.playTone(1480, 1180, 0.24, 'square', 0.1);
    this.playTone(2210, 1680, 0.28, 'triangle', 0.09);
    this.playNoise(0.14, 2800, 3.0, 0.08);
  }

  public dash() {
    this.playNoise(0.12, 1500, 1.3, 0.075);
    this.playTone(320, 540, 0.09, 'sine', 0.035);
  }

  public jump() {
    this.playTone(210, 420, 0.09, 'triangle', 0.05);
  }

  public special() {
    this.playTone(420, 780, 0.12, 'sawtooth', 0.07);
    this.playNoise(0.18, 1200, 1.1, 0.1);
  }

  public superFreeze() {
    this.playTone(220, 880, 0.28, 'sawtooth', 0.08);
    this.playTone(440, 1320, 0.34, 'triangle', 0.09, 0.06);
    this.playTone(110, 55, 0.45, 'sawtooth', 0.14, 0.02);
  }

  public spiritFull() {
    this.playTone(660, 880, 0.1, 'triangle', 0.06);
    this.playTone(990, 1320, 0.16, 'triangle', 0.06, 0.07);
  }

  public roundBell() {
    this.playTone(587.3, 580, 0.42, 'triangle', 0.12);
    this.playTone(1174.6, 1160, 0.28, 'sine', 0.06);
  }

  public fightGong() {
    this.playTone(293.6, 260, 0.35, 'sawtooth', 0.08);
    this.playTone(440, 430, 0.42, 'triangle', 0.1);
    this.playNoise(0.2, 800, 1.2, 0.08);
  }

  public koGong() {
    this.playTone(146.8, 72, 0.72, 'sawtooth', 0.14);
    this.playTone(220, 108, 0.65, 'triangle', 0.14);
    this.playNoise(0.35, 600, 0.8, 0.11);
  }

  public packRip() {
    this.playNoise(0.22, 1600, 0.9, 0.16);
    this.playTone(180, 620, 0.2, 'sawtooth', 0.08);
  }

  public packReveal(tier: 'common' | 'rare' | 'epic' | 'legendary' | 'mythic') {
    if (tier === 'mythic') {
      this.playTone(330, 660, 0.35, 'sawtooth', 0.1);
      this.playTone(523.25, 1046.5, 0.45, 'triangle', 0.12, 0.06);
      this.playTone(783.99, 1567.98, 0.52, 'triangle', 0.12, 0.14);
      this.playTone(1046.5, 1567.98, 0.55, 'sine', 0.09, 0.22);
    } else if (tier === 'legendary') {
      this.playTone(440, 660, 0.24, 'triangle', 0.11);
      this.playTone(660, 880, 0.3, 'triangle', 0.11, 0.08);
      this.playTone(880, 1320, 0.38, 'sine', 0.09, 0.16);
    } else if (tier === 'epic') {
      this.playTone(392, 587, 0.22, 'triangle', 0.1);
      this.playTone(587, 784, 0.28, 'triangle', 0.09, 0.08);
    } else if (tier === 'rare') {
      this.playTone(440, 660, 0.18, 'triangle', 0.09);
      this.playTone(660, 880, 0.2, 'sine', 0.07, 0.07);
    } else {
      this.playTone(360, 480, 0.14, 'triangle', 0.07);
    }
  }
  public clashMashTap(intensity = 0.5) {
    const base = 360 + intensity * 380;
    this.playTone(base, base * 1.35, 0.055, 'triangle', 0.07);
    this.playNoise(0.035, 2200 + intensity * 1200, 2.2, 0.04);
  }

  public domainShatter() {
    this.playTone(180, 36, 0.58, 'sawtooth', 0.22);
    this.playTone(1120, 260, 0.42, 'square', 0.12, 0.03);
    this.playTone(1860, 520, 0.36, 'triangle', 0.1, 0.08);
    this.playNoise(0.42, 1600, 1.0, 0.2);
  }
}

export const sound = new ArcadeSound();
