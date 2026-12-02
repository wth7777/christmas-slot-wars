// christmas-audio.js — standalone procedural audio engine for Christmas Slot Wars.
// One shared instance is exported as a module singleton; scenes and units reach it
// via the scene's `audio` reference. No gameplay coupling lives in this file.
//
// The combat-sound section below (bell, noise, play, settings, destroy) is the
// user-supplied engine, kept verbatim except for restoring || operators that the
// chat paste stripped. The constructor/tone/music/unlock sections were missing
// from the paste and were reconstructed to match the same API and style.

const STORAGE_KEY = 'csw-audio-settings';

function loadPersisted() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return typeof parsed === 'object' && parsed ? parsed : {};
  } catch (e) {
    return {}; // private mode / storage disabled: run with defaults
  }
}

export class ChristmasAudio {
  constructor() {
    const saved = loadPersisted();

    this.ctx = null;            // created lazily on first user gesture (unlock)
    this.unlocked = false;

    // Volumes & enables (persisted)
    this.masterVolume = this.clamp01(saved.masterVolume ?? 0.9);
    this.musicVolume = this.clamp01(saved.musicVolume ?? 0.5);
    this.sfxVolume = this.clamp01(saved.sfxVolume ?? 0.9);
    this.musicEnabled = saved.musicEnabled ?? true;
    this.sfxEnabled = saved.sfxEnabled ?? true;

    // Buses (created with the context)
    this.master = null;
    this.musicBus = null;
    this.sfxBus = null;

    // Music scheduler state
    this._musicTimer = null;
    this._musicStep = 0;
    this._musicNextTime = 0;

    // Per-sound cooldown timestamps
    this.lastSounds = {};
  }

  clamp01(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.min(1, n));
  }

  persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        masterVolume: this.masterVolume,
        musicVolume: this.musicVolume,
        sfxVolume: this.sfxVolume,
        musicEnabled: this.musicEnabled,
        sfxEnabled: this.sfxEnabled
      }));
    } catch (e) { /* storage unavailable: settings stay session-only */ }
  }

  // ---------------- CONTEXT / UNLOCK ----------------

  // Must be called from a genuine user gesture (touch, click, keypress).
  // Android Chrome blocks autoplay and starts AudioContexts suspended.
  unlock() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return false;
      this.ctx = new Ctx();

      this.master = this.ctx.createGain();
      this.master.gain.value = this.masterVolume;
      this.master.connect(this.ctx.destination);

      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = this.musicEnabled ? this.musicVolume : 0;
      this.musicBus.connect(this.master);

      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = this.sfxEnabled ? this.sfxVolume : 0;
      this.sfxBus.connect(this.master);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }

    if (this.ctx.state === 'running') {
      this.unlocked = true;
      if (this.musicEnabled) this.startMusic();
      return true;
    }
    return false;
  }

  // ---------------- CORE SYNTH ----------------

  tone(frequency, start, duration, type = 'sine', volume = 0.1, destination = null) {
    if (!this.ctx || !this.unlocked) return;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.value = frequency;

    const t0 = Math.max(start, this.ctx.currentTime);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(volume, 0.0002), t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(gain);
    gain.connect(destination || this.sfxBus);

    osc.start(t0);
    osc.stop(t0 + duration + 0.05);
  }

  // ---------------- PROCEDURAL CHRISTMAS MUSIC ----------------
  // Original 8-bar loop, 104 BPM, 8th-note grid, G major (G Em C D).
  // Bell melody + soft triangle bass + noise shaker ticks.

  static MUSIC_BPM = 104;

  static MELODY = [
    // bar 1 (G)
    [494, 0, 587, 0, 784, 0, 587, 0],
    // bar 2 (Em)
    [659, 0, 494, 0, 392, 0, 494, 0],
    // bar 3 (C)
    [523, 0, 659, 0, 784, 0, 659, 0],
    // bar 4 (D)
    [587, 0, 740, 0, 880, 0, 740, 0],
    // bar 5 (G)
    [494, 587, 784, 0, 988, 0, 880, 784],
    // bar 6 (Em)
    [784, 0, 659, 0, 494, 0, 659, 0],
    // bar 7 (C)
    [659, 0, 784, 0, 1046, 0, 784, 659],
    // bar 8 (D)
    [587, 740, 880, 0, 1175, 0, 0, 0]
  ];

  static BASS = {
    G: [98, 130.8],   // G2 + G3 pop
    Em: [82.4, 123.5],
    C: [130.8, 164.8],
    D: [146.8, 185]
  };

  static BASS_ROOTS = ['G', 'Em', 'C', 'D', 'G', 'Em', 'C', 'D'];

  get _stepDur() {
    return 60 / ChristmasAudio.MUSIC_BPM / 2; // 8th note
  }

  startMusic() {
    if (!this.ctx || !this.unlocked || !this.musicEnabled) return;
    if (this._musicTimer) return; // already running — never duplicate the loop

    this._musicStep = 0;
    this._musicNextTime = this.ctx.currentTime + 0.15;
    this._musicTimer = setInterval(() => this._scheduleMusic(), 120);
  }

  stopMusic() {
    if (this._musicTimer) {
      clearInterval(this._musicTimer);
      this._musicTimer = null;
    }
  }

  _scheduleMusic() {
    if (!this.ctx || !this._musicTimer) return;

    const melody = ChristmasAudio.MELODY;
    const bass = ChristmasAudio.BASS;
    const roots = ChristmasAudio.BASS_ROOTS;
    const stepDur = this._stepDur;
    const stepsPerBar = 8;

    while (this._musicNextTime < this.ctx.currentTime + 0.6) {
      const step = this._musicStep;
      const bar = Math.floor(step / stepsPerBar) % roots.length;
      const beat = step % stepsPerBar;
      const t = this._musicNextTime;

      // Melody bell
      const note = melody[bar][beat];
      if (note > 0) {
        this.bell(note, t, stepDur * 2.2, 0.075, this.musicBus);
      }

      // Bass root on beats 0 and 4
      if (beat === 0 || beat === 4) {
        const rootHz = bass[roots[bar]][beat === 0 ? 0 : 1];
        this.tone(rootHz, t, stepDur * 1.8, 'triangle', 0.05, this.musicBus);
      }

      // Shaker tick on every other 8th
      if (beat % 2 === 0) {
        this._shaker(t);
      }

      this._musicStep = step + 1;
      this._musicNextTime = t + stepDur;
    }
  }

  _shaker(t) {
    if (!this.ctx || !this.unlocked) return;
    const duration = 0.045;
    const length = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    }
    const source = this.ctx.createBufferSource();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    source.buffer = buffer;
    filter.type = 'highpass';
    filter.frequency.value = 5500;
    gain.gain.setValueAtTime(0.028, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicBus);
    source.start(t);
    source.stop(t + duration);
  }

  bell(frequency, start, duration, volume, destination) {
    this.tone(
      frequency,
      start,
      duration,
      "sine",
      volume,
      destination
    );

    this.tone(
      frequency * 2.01,
      start,
      duration * 0.48,
      "sine",
      volume * 0.22,
      destination
    );
  }

  noise(duration, volume, filterFrequency = 1000) {
    if (!this.ctx || !this.unlocked) return;

    const length = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(
      1,
      length,
      this.ctx.sampleRate
    );

    const data = buffer.getChannelData(0);

    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    }

    const source = this.ctx.createBufferSource();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    source.buffer = buffer;
    filter.type = "lowpass";
    filter.frequency.value = filterFrequency;

    gain.gain.setValueAtTime(volume, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(
      0.0001,
      this.ctx.currentTime + duration
    );

    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus);

    source.start();
    source.stop(this.ctx.currentTime + duration);
  }

  // ---------------- COMBAT SOUNDS ----------------

  play(name) {
    if (!this.ctx || !this.unlocked || !this.sfxEnabled) return;

    const now = this.ctx.currentTime;

    const cooldowns = {
      swing: 0.10,
      impact: 0.08,
      magic: 0.15,
      hurt: 0.20,
      death: 0.35,
      recruit: 0.20
    };

    const cooldown = cooldowns[name] ?? 0.15;

    if (now - (this.lastSounds[name] || 0) < cooldown) return;
    this.lastSounds[name] = now;

    switch (name) {
      case "swing":
        this.noise(0.13, 0.12, 2200);
        this.tone(260, now, 0.12, "triangle", 0.045, this.sfxBus);
        break;

      case "impact":
        this.tone(105, now, 0.16, "triangle", 0.15, this.sfxBus);
        this.noise(0.09, 0.13, 700);
        break;

      case "magic":
        this.tone(520, now, 0.32, "sine", 0.09, this.sfxBus);
        this.tone(780, now + 0.05, 0.27, "sine", 0.06, this.sfxBus);
        this.tone(1040, now + 0.10, 0.22, "sine", 0.04, this.sfxBus);
        break;

      case "hurt":
        this.tone(190, now, 0.14, "sawtooth", 0.055, this.sfxBus);
        break;

      case "death":
        this.tone(390, now, 0.30, "triangle", 0.08, this.sfxBus);
        this.tone(290, now + 0.13, 0.45, "sine", 0.055, this.sfxBus);
        break;

      case "recruit":
        this.bell(880, now, 0.32, 0.13, this.sfxBus);
        this.bell(1174.66, now + 0.10, 0.40, 0.09, this.sfxBus);
        break;
    }
  }

  // ---------------- SETTINGS ----------------

  setMusicEnabled(enabled) {
    this.musicEnabled = !!enabled;
    if (!this.ctx) return;

    this.musicBus.gain.setTargetAtTime(
      this.musicEnabled ? this.musicVolume : 0,
      this.ctx.currentTime,
      0.04
    );

    if (this.musicEnabled && this.unlocked) {
      this.startMusic();
    } else {
      this.stopMusic();
    }
  }

  setSfxEnabled(enabled) {
    this.sfxEnabled = !!enabled;
    if (!this.ctx) return;

    this.sfxBus.gain.setTargetAtTime(
      this.sfxEnabled ? this.sfxVolume : 0,
      this.ctx.currentTime,
      0.04
    );
  }

  setMasterVolume(value) {
    this.masterVolume = Math.max(0, Math.min(1, value));
    if (this.ctx) {
      this.master.gain.setTargetAtTime(
        this.masterVolume,
        this.ctx.currentTime,
        0.04
      );
    }
  }

  setMusicVolume(value) {
    this.musicVolume = Math.max(0, Math.min(1, value));
    if (this.ctx) {
      this.musicBus.gain.setTargetAtTime(
        this.musicEnabled ? this.musicVolume : 0,
        this.ctx.currentTime,
        0.04
      );
    }
  }

  setSfxVolume(value) {
    this.sfxVolume = Math.max(0, Math.min(1, value));
    if (this.ctx) {
      this.sfxBus.gain.setTargetAtTime(
        this.sfxEnabled ? this.sfxVolume : 0,
        this.ctx.currentTime,
        0.04
      );
    }
  }

  destroy() {
    this.stopMusic();

    if (this.ctx && this.ctx.state !== "closed") {
      this.ctx.close();
    }
  }
}

// Single shared instance for the whole game — never per unit or per scene.
export const christmasAudio = new ChristmasAudio();
