/* ==========================================================================
   FRUIT CUTTER — High-Impact Procedural Web Audio Engine
   Full-bodied Fruit Ninja style sword whooshes, wet multi-droplet fruit splats,
   sizzling bomb fuses, koto combo chimes & universal browser audio unlock.
   ========================================================================== */

(function () {
  'use strict';

  const PENTATONIC = [1.0, 1.122, 1.26, 1.498, 1.682, 2.0, 2.245, 2.52];

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.noiseBuffer = null;
      this.unlocked = false;
      this.muted = false;
      this.adMuted = false;
      this.lastSwipeTime = 0;
      this.lastFuseTime = 0;

      this.installGlobalUnlock();
    }

    installGlobalUnlock() {
      const unlockHandler = () => {
        this.ensureContext(true);
      };
      const events = ['pointerdown', 'mousedown', 'touchstart', 'click', 'keydown'];
      events.forEach((evt) => {
        window.addEventListener(evt, unlockHandler, { capture: true, passive: true });
      });
    }

    ensureContext(fromUserGesture = false) {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return false;
        this.ctx = new AudioCtx();

        // Mastering limiter + punchy makeup gain so SFX are loud and clear on all speakers
        const compressor = this.ctx.createDynamicsCompressor();
        compressor.threshold.value = -8;
        compressor.knee.value = 10;
        compressor.ratio.value = 8;
        compressor.attack.value = 0.002;
        compressor.release.value = 0.12;

        const makeup = this.ctx.createGain();
        makeup.gain.value = 1.45;

        this.master = this.ctx.createGain();
        this.master.gain.value = (this.muted || this.adMuted) ? 0 : 1.0;

        this.master.connect(compressor);
        compressor.connect(makeup);
        makeup.connect(this.ctx.destination);

        // Pre-generate 1.5s white noise buffer
        const length = Math.floor(this.ctx.sampleRate * 1.5);
        this.noiseBuffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
        const data = this.noiseBuffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
          data[i] = Math.random() * 2 - 1;
        }
      }

      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }

      // Hardware silent-buffer unlock on first user gesture (required by Safari/Chromium WebViews)
      if (fromUserGesture && !this.unlocked && this.ctx) {
        try {
          const silent = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
          const src = this.ctx.createBufferSource();
          src.buffer = silent;
          src.connect(this.ctx.destination);
          src.start(0);
          if (this.ctx.state === 'running') {
            this.unlocked = true;
          }
        } catch (_) {}
      }

      return true;
    }

    setMuted(muted) {
      this.muted = !!muted;
      this.syncGain();
      if (!this.muted) {
        this.playUIClick();
      }
    }

    setAdMuted(adMuted) {
      this.adMuted = !!adMuted;
      this.syncGain();
    }

    syncGain() {
      if (!this.master || !this.ctx) return;
      const target = (this.muted || this.adMuted) ? 0 : 1.0;
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.setValueAtTime(target, this.ctx.currentTime);
    }

    isReadyAndAudible() {
      if (this.muted || this.adMuted) return false;
      return this.ensureContext();
    }

    // Crisp bamboo/katana UI click so buttons always confirm sound is active
    playUIClick() {
      if (!this.isReadyAndAudible()) return;
      const t = this.ctx.currentTime;

      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(680, t);
      osc.frequency.exponentialRampToValueAtTime(320, t + 0.065);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.35, t);
      g.gain.linearRampToValueAtTime(0.001, t + 0.07);

      osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.075);
    }

    // Sharp samurai sword air-cut swoosh
    playSwipe(speedNorm = 0.7, bladePitch = 1.0) {
      const nowMs = performance.now();
      if (nowMs - this.lastSwipeTime < 85) return;
      this.lastSwipeTime = nowMs;

      if (!this.isReadyAndAudible()) return;
      const t = this.ctx.currentTime;

      // Layer 1: Wide air-whoosh noise sweep
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      const baseFreq = (650 + speedNorm * 950) * bladePitch;
      filter.frequency.setValueAtTime(baseFreq * 0.6, t);
      filter.frequency.exponentialRampToValueAtTime(baseFreq * 1.8, t + 0.065);
      filter.frequency.exponentialRampToValueAtTime(baseFreq * 0.45, t + 0.22);
      filter.Q.value = 1.1;

      const gain = this.ctx.createGain();
      const peak = Math.min(0.65, 0.32 + speedNorm * 0.32);
      gain.gain.setValueAtTime(0.01, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.035);
      gain.gain.linearRampToValueAtTime(peak * 0.55, t + 0.1);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.23);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      src.start(t);
      src.stop(t + 0.24);

      // Layer 2: Subtle metallic blade whistle
      const bladeOsc = this.ctx.createOscillator();
      bladeOsc.type = 'sine';
      bladeOsc.frequency.setValueAtTime(1100 * bladePitch, t);
      bladeOsc.frequency.exponentialRampToValueAtTime(480 * bladePitch, t + 0.14);

      const bGain = this.ctx.createGain();
      bGain.gain.setValueAtTime(0.001, t);
      bGain.gain.linearRampToValueAtTime(0.14 * speedNorm, t + 0.025);
      bGain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);

      bladeOsc.connect(bGain);
      bGain.connect(this.master);
      bladeOsc.start(t);
      bladeOsc.stop(t + 0.16);
    }

    // Authentic 3-Layer Juicy Fruit Slice + Wet Squelch + Splashing Droplets!
    playSlice(streakIndex = 0, bladePitch = 1.0) {
      if (!this.isReadyAndAudible()) return;
      const t = this.ctx.currentTime;
      const scaleStep = PENTATONIC[Math.min(streakIndex, PENTATONIC.length - 1)];
      const rand = 0.95 + Math.random() * 0.1;

      // 1. Thick Wet Pulp Splash (resonant low-pass noise with meaty sustain)
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(3400 * rand, t);
      lp.frequency.exponentialRampToValueAtTime(420, t + 0.26);
      lp.Q.value = 3.2;

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.02, t);
      nGain.gain.linearRampToValueAtTime(0.72, t + 0.015);
      nGain.gain.linearRampToValueAtTime(0.42, t + 0.09);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);

      noise.connect(lp);
      lp.connect(nGain);
      nGain.connect(this.master);
      noise.start(t);
      noise.stop(t + 0.29);

      // 2. Crisp Rind Cut Snap & Juicy Thump
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      const f0 = 360 * scaleStep * bladePitch * rand;
      osc.frequency.setValueAtTime(f0 * 1.6, t);
      osc.frequency.exponentialRampToValueAtTime(f0 * 0.38, t + 0.16);

      const oscLp = this.ctx.createBiquadFilter();
      oscLp.type = 'lowpass';
      oscLp.frequency.setValueAtTime(1900, t);
      oscLp.frequency.exponentialRampToValueAtTime(350, t + 0.16);

      const oGain = this.ctx.createGain();
      oGain.gain.setValueAtTime(0.55, t);
      oGain.gain.linearRampToValueAtTime(0.36, t + 0.05);
      oGain.gain.exponentialRampToValueAtTime(0.001, t + 0.17);

      osc.connect(oscLp);
      oscLp.connect(oGain);
      oGain.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.18);

      // 3. Wet Juice Droplet Bubble Pops hitting the wooden wall
      for (let d = 0; d < 2; d++) {
        const dtOffset = 0.045 + d * 0.055 + Math.random() * 0.02;
        const drop = this.ctx.createOscillator();
        drop.type = 'sine';
        const df = (520 + Math.random() * 420) * scaleStep;
        drop.frequency.setValueAtTime(df * 0.72, t + dtOffset);
        drop.frequency.exponentialRampToValueAtTime(df * 1.45, t + dtOffset + 0.045);

        const dGain = this.ctx.createGain();
        dGain.gain.setValueAtTime(0.001, t + dtOffset);
        dGain.gain.linearRampToValueAtTime(0.24, t + dtOffset + 0.01);
        dGain.gain.exponentialRampToValueAtTime(0.001, t + dtOffset + 0.055);

        drop.connect(dGain);
        dGain.connect(this.master);
        drop.start(t + dtOffset);
        drop.stop(t + dtOffset + 0.06);
      }
    }

    playCombo(comboSize = 3) {
      if (!this.isReadyAndAudible()) return;
      const t = this.ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      const count = Math.min(notes.length, Math.max(3, comboSize));

      for (let i = 0; i < count; i++) {
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        const start = t + i * 0.05;
        osc.frequency.setValueAtTime(notes[i], start);

        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.01, start);
        g.gain.linearRampToValueAtTime(0.38, start + 0.015);
        g.gain.linearRampToValueAtTime(0.2, start + 0.12);
        g.gain.exponentialRampToValueAtTime(0.001, start + 0.45);

        osc.connect(g);
        g.connect(this.master);
        osc.start(start);
        osc.stop(start + 0.46);
      }
    }

    playCritical() {
      if (!this.isReadyAndAudible()) return;
      const t = this.ctx.currentTime;

      // Deep Taiko Drum Impact
      const sub = this.ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(185, t);
      sub.frequency.exponentialRampToValueAtTime(44, t + 0.36);

      const subG = this.ctx.createGain();
      subG.gain.setValueAtTime(0.8, t);
      subG.gain.linearRampToValueAtTime(0.45, t + 0.1);
      subG.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      sub.connect(subG);
      subG.connect(this.master);
      sub.start(t);
      sub.stop(t + 0.4);

      // Resonant Katana Steel Ring
      const ring = this.ctx.createOscillator();
      ring.type = 'triangle';
      ring.frequency.setValueAtTime(1318.5, t);
      ring.frequency.exponentialRampToValueAtTime(1760, t + 0.08);
      const rG = this.ctx.createGain();
      rG.gain.setValueAtTime(0.42, t);
      rG.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      ring.connect(rG);
      rG.connect(this.master);
      ring.start(t);
      ring.stop(t + 0.56);
    }

    playPomegranateHit(hitCount = 1) {
      if (!this.isReadyAndAudible()) return;
      const t = this.ctx.currentTime;
      const pitch = Math.min(2.4, 1 + hitCount * 0.085);

      this.playSlice(hitCount % 6, pitch);

      const ping = this.ctx.createOscillator();
      ping.type = 'triangle';
      ping.frequency.setValueAtTime(620 * pitch, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.34, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      ping.connect(g);
      g.connect(this.master);
      ping.start(t);
      ping.stop(t + 0.24);
    }

    playBombExplode() {
      if (!this.isReadyAndAudible()) return;
      const t = this.ctx.currentTime;

      // Chest-thumping sub shockwave
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(145, t);
      osc.frequency.exponentialRampToValueAtTime(24, t + 0.85);

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(520, t);
      lp.frequency.exponentialRampToValueAtTime(60, t + 0.85);

      const oGain = this.ctx.createGain();
      oGain.gain.setValueAtTime(0.9, t);
      oGain.gain.linearRampToValueAtTime(0.55, t + 0.2);
      oGain.gain.exponentialRampToValueAtTime(0.001, t + 0.88);

      osc.connect(lp);
      lp.connect(oGain);
      oGain.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.9);

      // Fiery blast roar
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const nlp = this.ctx.createBiquadFilter();
      nlp.type = 'lowpass';
      nlp.frequency.setValueAtTime(3200, t);
      nlp.frequency.exponentialRampToValueAtTime(180, t + 0.92);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.85, t);
      nGain.gain.linearRampToValueAtTime(0.45, t + 0.25);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.95);

      noise.connect(nlp);
      nlp.connect(nGain);
      nGain.connect(this.master);
      noise.start(t);
      noise.stop(t + 0.96);
    }

    playFuseSizzle() {
      const nowMs = performance.now();
      if (nowMs - this.lastFuseTime < 170) return;
      this.lastFuseTime = nowMs;

      if (!this.isReadyAndAudible()) return;
      const t = this.ctx.currentTime;

      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.playbackRate.value = 0.85 + Math.random() * 0.35;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 3200 + Math.random() * 1200;
      bp.Q.value = 1.2;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.24, t);
      g.gain.linearRampToValueAtTime(0.14, t + 0.07);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);

      src.connect(bp);
      bp.connect(g);
      g.connect(this.master);
      src.start(t);
      src.stop(t + 0.17);
    }

    playMiss() {
      if (!this.isReadyAndAudible()) return;
      const t = this.ctx.currentTime;

      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(175, t);
      osc.frequency.exponentialRampToValueAtTime(72, t + 0.38);

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 480;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.6, t);
      g.gain.linearRampToValueAtTime(0.35, t + 0.12);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);

      osc.connect(lp);
      lp.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.42);
    }

    playPowerup(kind = 'freeze') {
      if (!this.isReadyAndAudible()) return;
      const t = this.ctx.currentTime;
      const freqs = kind === 'freeze'
        ? [880, 1174.66, 1567.98]
        : kind === 'frenzy'
          ? [392, 523.25, 659.25, 783.99]
          : [440, 554.37, 659.25, 880];

      freqs.forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        osc.type = kind === 'freeze' ? 'sine' : 'triangle';
        const st = t + idx * 0.06;
        osc.frequency.setValueAtTime(f, st);

        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.01, st);
        g.gain.linearRampToValueAtTime(0.42, st + 0.018);
        g.gain.linearRampToValueAtTime(0.22, st + 0.14);
        g.gain.exponentialRampToValueAtTime(0.001, st + 0.48);

        osc.connect(g);
        g.connect(this.master);
        osc.start(st);
        osc.stop(st + 0.5);
      });
    }

    playGong() {
      if (!this.isReadyAndAudible()) return;
      const t = this.ctx.currentTime;

      [146.83, 220, 293.66, 440].forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        osc.type = i === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.985, t + 1.05);

        const g = this.ctx.createGain();
        const amp = 0.48 / (i + 1);
        g.gain.setValueAtTime(amp, t);
        g.gain.linearRampToValueAtTime(amp * 0.55, t + 0.25);
        g.gain.exponentialRampToValueAtTime(0.001, t + 1.08);

        osc.connect(g);
        g.connect(this.master);
        osc.start(t);
        osc.stop(t + 1.1);
      });
    }
  }

  window.FruitAudio = new SoundEngine();
})();
