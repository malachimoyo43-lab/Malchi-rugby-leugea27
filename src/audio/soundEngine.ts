// Procedural Web Audio API synthesizer for Malachi League Rugby

export interface HomeTrackMeta {
  id: string;
  title: string;
  bpm: number;
  style?: 'anthem' | 'rock';
  chords: number[][];
  melody: number[];
  lyrics?: string[];
}

export const HOME_TRACKS: HomeTrackMeta[] = [
  {
    id: 'malachi_rugby_league_rock',
    title: 'Malachi Rugby League (Rock Version)',
    bpm: 140,
    style: 'rock',
    // Driving E minor -> C major -> G major -> D major arena rock power chords
    chords: [
      [164.81, 246.94, 329.63], // E5
      [130.81, 196.0, 261.63],  // C5
      [196.0, 293.66, 392.0],   // G5
      [146.83, 220.0, 293.66]   // D5
    ],
    melody: [659.25, 587.33, 493.88, 659.25, 783.99, 659.25, 587.33, 493.88],
    lyrics: [
      '🔥 [VERSE 1] Stadium floodlights blaze tonight, hear the thunder roll —',
      'Boots on the emerald turf, fire inside our soul!',
      '🎸 [CHORUS] Malachi Rugby League! Raise the thunder to the sky!',
      'Malachi Rugby League! Never back down, hold the line high!',
      '⚡ [VERSE 2] Pack locks tight, side-step lightning, crash the try line free —',
      'Rise, Work, Build! Hear the crowd roar: MALACHI RUGBY LEAGUE!',
      '🏆 [BRIDGE] From Division Three up to the World Cup lights —',
      'MALACHI RUGBY LEAGUE! Champions burn bright!'
    ]
  },
  {
    id: 'malachi_anthem',
    title: 'Malachi Anthem · Harare Lights',
    bpm: 114,
    style: 'anthem',
    // Uplifting F major / African marimba progression
    chords: [
      [174.61, 220.0, 261.63],
      [146.83, 220.0, 293.66],
      [233.08, 293.66, 349.23],
      [196.0, 261.63, 392.0]
    ],
    melody: [523.25, 587.33, 698.46, 587.33, 523.25, 440.0, 466.16, 523.25],
    lyrics: [
      'Harare stadium lights shining bright across the pitch tonight,',
      'Malachi Rugby stand together — play with heart, play with might!'
    ]
  },
  {
    id: 'vusani_drumline',
    title: 'Vusani Stadium Drumline',
    bpm: 122,
    style: 'anthem',
    // Driving G mixolydian / brass stadium groove
    chords: [
      [196.0, 246.94, 293.66],
      [174.61, 220.0, 261.63],
      [146.83, 220.0, 293.66],
      [196.0, 246.94, 392.0]
    ],
    melody: [587.33, 659.25, 783.99, 659.25, 587.33, 493.88, 523.25, 587.33],
    lyrics: [
      'Drums on the touchline, packs bind low, ready for the roar,',
      'Vusani & Malachi — smash the tackle, break and score!'
    ]
  },
  {
    id: 'rise_work_build',
    title: 'Rise · Work · Build March',
    bpm: 108,
    style: 'anthem',
    // Bold C major championship fanfare
    chords: [
      [130.81, 196.0, 261.63],
      [174.61, 220.0, 261.63],
      [196.0, 246.94, 293.66],
      [164.81, 196.0, 246.94]
    ],
    melody: [523.25, 659.25, 783.99, 659.25, 587.33, 523.25, 493.88, 523.25],
    lyrics: [
      'Rise from the ashes, work every yard, build the dynasty,',
      'Malachi Rugby League — crowned in victory!'
    ]
  }
];

class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;
  private musicTimer: number | null = null;
  private musicPlaying = false;
  private musicTrackIndex = 0;
  private musicStep = 0;
  private musicBarCount = 0;
  private lyricIndex = 0;
  private vocalsEnabled = false;
  private onLyricListeners = new Set<(lineIdx: number) => void>();
  private distortionCurve: Float32Array<ArrayBuffer> | null = null;
  private activeVoiceAudio: HTMLAudioElement | null = null;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getOverdriveCurve(): Float32Array<ArrayBuffer> {
    if (this.distortionCurve) return this.distortionCurve;
    const samples = 1024;
    const buffer = new ArrayBuffer(samples * 4);
    const curve = new Float32Array(buffer);
    const k = 28;
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
    }
    this.distortionCurve = curve;
    return curve;
  }

  public onLyricChange(listener: (lineIdx: number) => void): () => void {
    this.onLyricListeners.add(listener);
    return () => {
      this.onLyricListeners.delete(listener);
    };
  }

  private notifyLyric(idx: number): void {
    this.onLyricListeners.forEach(fn => fn(idx));
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stopHomeMusic();
      this.stopVocals();
      if (this.activeVoiceAudio) {
        this.activeVoiceAudio.pause();
        this.activeVoiceAudio = null;
      }
    }
  }

  public setVocalsEnabled(enabled: boolean): void {
    this.vocalsEnabled = enabled;
    if (!enabled) {
      this.stopVocals();
    } else if (this.musicPlaying && !this.muted) {
      const track = HOME_TRACKS[this.musicTrackIndex] || HOME_TRACKS[0];
      const line = track.lyrics?.[this.lyricIndex];
      if (line) this.speakLyricLine(line, track.style === 'rock');
    }
  }

  public isVocalsEnabled(): boolean {
    return this.vocalsEnabled;
  }

  public stopVocals(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser speech errors
      }
    }
  }

  private speakLyricLine(rawLine: string, isRock: boolean): void {
    if (this.muted || !this.vocalsEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    const clean = rawLine.replace(/^[^a-zA-Z0-9]+|\[[^\]]+\]\s*/g, '').trim();
    if (!clean) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(clean);
      utter.rate = isRock ? 1.14 : 1.02;
      utter.pitch = isRock ? 1.18 : 1.05;
      utter.volume = 0.88;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore speech synthesis errors
    }
  }

  public isHomeMusicPlaying(): boolean {
    return this.musicPlaying;
  }

  public getHomeMusicTrackIndex(): number {
    return this.musicTrackIndex;
  }

  public startHomeMusic(trackIndex?: number): boolean {
    if (typeof trackIndex === 'number') {
      this.musicTrackIndex = ((trackIndex % HOME_TRACKS.length) + HOME_TRACKS.length) % HOME_TRACKS.length;
    }
    if (this.muted) return false;
    const ctx = this.ensureContext();
    if (!ctx) return false;

    this.stopHomeMusic();
    this.musicPlaying = true;
    this.musicStep = 0;
    this.musicBarCount = 0;
    this.lyricIndex = 0;
    this.notifyLyric(0);

    const initialTrack = HOME_TRACKS[this.musicTrackIndex] || HOME_TRACKS[0];
    if (this.vocalsEnabled && initialTrack.lyrics?.[0]) {
      this.speakLyricLine(initialTrack.lyrics[0], initialTrack.style === 'rock');
    }

    const tick = () => {
      if (!this.musicPlaying || this.muted) return;
      const track = HOME_TRACKS[this.musicTrackIndex] || HOME_TRACKS[0];
      if (track.style === 'rock') {
        this.scheduleRockStep(track, this.musicStep);
      } else {
        this.scheduleAnthemStep(track, this.musicStep);
      }
      this.musicStep = (this.musicStep + 1) % 16;
      if (this.musicStep === 0) {
        this.musicBarCount += 1;
        const lyrics = track.lyrics;
        if (lyrics && lyrics.length > 0 && this.musicBarCount % 2 === 0) {
          this.lyricIndex = (this.lyricIndex + 1) % lyrics.length;
          this.notifyLyric(this.lyricIndex);
          if (this.vocalsEnabled) {
            this.speakLyricLine(lyrics[this.lyricIndex], track.style === 'rock');
          }
        }
      }
      const stepMs = Math.round((60 / track.bpm / 2) * 1000); // 8th-note groove
      this.musicTimer = window.setTimeout(tick, stepMs);
    };

    tick();
    return true;
  }

  public stopHomeMusic(): void {
    this.musicPlaying = false;
    this.stopVocals();
    if (this.musicTimer !== null) {
      window.clearTimeout(this.musicTimer);
      this.musicTimer = null;
    }
  }

  public cycleHomeMusicTrack(): number {
    this.musicTrackIndex = (this.musicTrackIndex + 1) % HOME_TRACKS.length;
    this.lyricIndex = 0;
    this.notifyLyric(0);
    if (this.musicPlaying && !this.muted) {
      this.startHomeMusic(this.musicTrackIndex);
    }
    return this.musicTrackIndex;
  }

  private scheduleRockStep(track: HomeTrackMeta, step: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const chordIdx = Math.floor(step / 4) % track.chords.length;
    const chord = track.chords[chordIdx];

    // 1. Overdriven Electric Guitar Power Chords + Palm-Muted 8th Chugs
    const isDownbeat = step % 4 === 0;
    const shaper = ctx.createWaveShaper();
    shaper.curve = this.getOverdriveCurve();
    shaper.oversample = '2x';

    const cabFilter = ctx.createBiquadFilter();
    cabFilter.type = 'lowpass';
    cabFilter.frequency.setValueAtTime(isDownbeat ? 2400 : 1250, now);

    const gGain = ctx.createGain();
    const dur = isDownbeat ? 0.42 : 0.14;
    gGain.gain.setValueAtTime(0.001, now);
    gGain.gain.linearRampToValueAtTime(isDownbeat ? 0.075 : 0.042, now + 0.01);
    gGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    shaper.connect(cabFilter);
    cabFilter.connect(gGain);
    gGain.connect(ctx.destination);

    chord.slice(0, isDownbeat ? 3 : 2).forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq * (idx === 1 ? 1.003 : 1), now);
      osc.connect(shaper);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    });

    // 2. Driving Rock Bassline on every 8th note
    const bass = ctx.createOscillator();
    const bassFilter = ctx.createBiquadFilter();
    const bGain = ctx.createGain();
    bass.type = 'sawtooth';
    const rootHz = chord[0] > 140 ? chord[0] / 2 : chord[0];
    bass.frequency.setValueAtTime(rootHz, now);
    bassFilter.type = 'lowpass';
    bassFilter.frequency.setValueAtTime(380, now);
    bGain.gain.setValueAtTime(0.001, now);
    bGain.gain.linearRampToValueAtTime(0.12, now + 0.008);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    bass.connect(bassFilter);
    bassFilter.connect(bGain);
    bGain.connect(ctx.destination);
    bass.start(now);
    bass.stop(now + 0.2);

    // 3. Punchy Arena Rock Drums (Kick on 0, 6, 8, 10; Snare crack on 4, 12; Crash on 0)
    if (step === 0 || step === 6 || step === 8 || step === 10) {
      const kick = ctx.createOscillator();
      const kGain = ctx.createGain();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(145, now);
      kick.frequency.exponentialRampToValueAtTime(38, now + 0.12);
      kGain.gain.setValueAtTime(0.18, now);
      kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      kick.connect(kGain);
      kGain.connect(ctx.destination);
      kick.start(now);
      kick.stop(now + 0.15);
    }

    if (step === 4 || step === 12) {
      // Crisp Snare (noise + punch)
      const bufSize = Math.floor(ctx.sampleRate * 0.11);
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.35));
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(950, now);
      const sGain = ctx.createGain();
      sGain.gain.setValueAtTime(0.13, now);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      noise.connect(hp);
      hp.connect(sGain);
      sGain.connect(ctx.destination);
      noise.start(now);

      const snap = ctx.createOscillator();
      const snGain = ctx.createGain();
      snap.type = 'triangle';
      snap.frequency.setValueAtTime(210, now);
      snap.frequency.exponentialRampToValueAtTime(105, now + 0.07);
      snGain.gain.setValueAtTime(0.11, now);
      snGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      snap.connect(snGain);
      snGain.connect(ctx.destination);
      snap.start(now);
      snap.stop(now + 0.09);
    }

    // Driving Hi-Hat / Crash splash
    const hatSize = Math.floor(ctx.sampleRate * (step === 0 ? 0.24 : 0.04));
    const hatBuf = ctx.createBuffer(1, hatSize, ctx.sampleRate);
    const hatData = hatBuf.getChannelData(0);
    for (let i = 0; i < hatSize; i++) {
      hatData[i] = (Math.random() * 2 - 1) * Math.exp(-i / (hatSize * 0.32));
    }
    const hatSrc = ctx.createBufferSource();
    hatSrc.buffer = hatBuf;
    const hatFilter = ctx.createBiquadFilter();
    hatFilter.type = 'highpass';
    hatFilter.frequency.setValueAtTime(step === 0 ? 3800 : 6200, now);
    const hatGain = ctx.createGain();
    hatGain.gain.setValueAtTime(step === 0 ? 0.08 : 0.03, now);
    hatGain.gain.exponentialRampToValueAtTime(0.001, now + (step === 0 ? 0.24 : 0.04));
    hatSrc.connect(hatFilter);
    hatFilter.connect(hatGain);
    hatGain.connect(ctx.destination);
    hatSrc.start(now);

    // 4. Soaring Lead Guitar Hook
    if (step % 2 === 0 || step === 7 || step === 15) {
      const leadFreq = track.melody[(step + chordIdx) % track.melody.length];
      const lead = ctx.createOscillator();
      const leadFilter = ctx.createBiquadFilter();
      const lGain = ctx.createGain();
      lead.type = 'sawtooth';
      lead.frequency.setValueAtTime(leadFreq, now);
      leadFilter.type = 'bandpass';
      leadFilter.frequency.setValueAtTime(1750, now);
      leadFilter.Q.setValueAtTime(1.4, now);
      lGain.gain.setValueAtTime(0.001, now);
      lGain.gain.linearRampToValueAtTime(0.055, now + 0.015);
      lGain.gain.exponentialRampToValueAtTime(0.001, now + 0.23);
      lead.connect(leadFilter);
      leadFilter.connect(lGain);
      lGain.connect(ctx.destination);
      lead.start(now);
      lead.stop(now + 0.25);
    }
  }

  private scheduleAnthemStep(track: HomeTrackMeta, step: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const chordIdx = Math.floor(step / 4) % track.chords.length;
    const chord = track.chords[chordIdx];

    // Warm stadium pad on beat 1 of each bar/chord change
    if (step % 4 === 0) {
      chord.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = i === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.036, now + 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.92);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.95);
      });

      // Kick drum thump
      const kick = ctx.createOscillator();
      const kGain = ctx.createGain();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(125, now);
      kick.frequency.exponentialRampToValueAtTime(40, now + 0.14);
      kGain.gain.setValueAtTime(0.11, now);
      kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      kick.connect(kGain);
      kGain.connect(ctx.destination);
      kick.start(now);
      kick.stop(now + 0.17);
    }

    // Backbeat rim / shaker pulse
    if (step % 4 === 2) {
      const snare = ctx.createOscillator();
      const sGain = ctx.createGain();
      snare.type = 'triangle';
      snare.frequency.setValueAtTime(210, now);
      snare.frequency.exponentialRampToValueAtTime(90, now + 0.07);
      sGain.gain.setValueAtTime(0.055, now);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      snare.connect(sGain);
      sGain.connect(ctx.destination);
      snare.start(now);
      snare.stop(now + 0.085);
    }

    // Syncopated African marimba lead pattern
    if (step % 2 === 0 || step % 8 === 3) {
      const noteFreq = track.melody[(step + chordIdx) % track.melody.length];
      const marimba = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const mGain = ctx.createGain();
      marimba.type = 'sine';
      overtone.type = 'triangle';
      marimba.frequency.setValueAtTime(noteFreq, now);
      overtone.frequency.setValueAtTime(noteFreq * 2, now);
      mGain.gain.setValueAtTime(0.001, now);
      mGain.gain.linearRampToValueAtTime(0.045, now + 0.012);
      mGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      marimba.connect(mGain);
      overtone.connect(mGain);
      mGain.connect(ctx.destination);
      marimba.start(now);
      overtone.start(now);
      marimba.stop(now + 0.26);
      overtone.stop(now + 0.26);
    }
  }

  public playAudioUrl(audioUrl: string): void {
    if (this.muted || typeof Audio === 'undefined') return;
    if (this.activeVoiceAudio) {
      this.activeVoiceAudio.pause();
    }
    const audio = new Audio(audioUrl);
    audio.volume = 0.85;
    this.activeVoiceAudio = audio;
    audio.play().catch(() => {});
  }

  public playClick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.045);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  public playWhistle(kind: 'kickoff' | 'try' | 'halftime' | 'fulltime'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const emitBlast = (start: number, duration: number, freq = 2650) => {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const gain = ctx.createGain();

      osc1.type = 'sine';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(freq, start);
      osc2.frequency.setValueAtTime(freq * 1.03, start);

      // Pea-whistle trill
      lfo.frequency.setValueAtTime(34, start);
      lfoGain.gain.setValueAtTime(110, start);
      lfo.connect(lfoGain);
      lfoGain.connect(osc1.frequency);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.09, start + 0.02);
      gain.gain.setValueAtTime(0.085, start + duration - 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);

      lfo.start(start);
      osc1.start(start);
      osc2.start(start);
      lfo.stop(start + duration);
      osc1.stop(start + duration);
      osc2.stop(start + duration);
    };

    if (kind === 'kickoff') {
      emitBlast(now, 0.32);
    } else if (kind === 'try') {
      emitBlast(now, 0.22, 2750);
      emitBlast(now + 0.26, 0.36, 2850);
    } else if (kind === 'halftime') {
      emitBlast(now, 0.18);
      emitBlast(now + 0.22, 0.38);
    } else {
      emitBlast(now, 0.16);
      emitBlast(now + 0.2, 0.16);
      emitBlast(now + 0.42, 0.5);
    }
  }

  public playPass(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.08);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  public playKick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Low leather thump
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.16);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playTackle(big: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Noise burst for impact crunch
    const bufferSize = Math.floor(ctx.sampleRate * (big ? 0.18 : 0.1));
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.35));
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(big ? 750 : 500, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(big ? 0.24 : 0.14, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + (big ? 0.18 : 0.1));

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);

    // Body thud
    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(big ? 110 : 90, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.14);
    oGain.gain.setValueAtTime(big ? 0.22 : 0.13, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(oGain);
    oGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playTryCelebration(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playWhistle('try');

    const now = ctx.currentTime;
    const notes = [392, 493.88, 587.33, 783.99]; // G major celebratory arpeggio
    notes.forEach((freq, i) => {
      const start = now + 0.08 + i * 0.08;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.36);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.38);
    });
  }

  public playConversion(good: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playKick();
    const now = ctx.currentTime;
    const freqs = good ? [523.25, 659.25, 783.99] : [260, 210];
    freqs.forEach((f, idx) => {
      const t = now + 0.14 + idx * 0.09;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = good ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.09, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  public playBigHit(): void {
    this.playTackle(true);
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const sub = ctx.createOscillator();
    const gain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(95, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + 0.24);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    sub.connect(gain);
    gain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.27);
  }

  public playSidestep(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(540, now + 0.07);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  public playFend(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.11);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playLineBreak(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [440, 587.33, 880];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  public playScrumEngage(): void {
    this.playTackle(true);
    this.playWhistle('kickoff');
  }

  public playPenaltyWhistle(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playWhistle('halftime');
  }

  public playTrophyCeremonyFanfare(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const fanfare = [392.0, 493.88, 587.33, 783.99, 987.77];
    fanfare.forEach((freq, idx) => {
      const t = now + idx * 0.14;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.58);
    });
    this.playTryCelebration();
  }

  public playCashRegister(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [880, 1318.5].forEach((freq, idx) => {
      const t = now + idx * 0.07;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }
}

export const soundEngine = new SoundEngine();
