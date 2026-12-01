'use strict';
/* =========================================================
   절차적 웹오디오 효과음 — 외부 음원 없음
   ========================================================= */

const Sfx = (() => {
  let ctx = null;
  let master = null;
  let ambient = null;
  let muted = false;

  try { muted = localStorage.getItem('sheol_mute') === '1'; } catch (e) { muted = false; }

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.55;
      master.connect(ctx.destination);
    } catch (e) { return false; }
    return true;
  }

  function now() { return ctx ? ctx.currentTime : 0; }

  function tone(freq, dur, type, vol, slideTo, delay) {
    if (!ctx || muted) return;
    const t0 = now() + (delay || 0);
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + Math.min(0.012, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }

  function noise(dur, vol, freq, q, delay) {
    if (!ctx || muted) return;
    const t0 = now() + (delay || 0);
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq || 1200;
    f.Q.value = q || 0.9;
    const g = ctx.createGain();
    g.gain.value = vol || 0.2;
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t0);
  }

  const api = {
    init() { return ensure(); },
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      try { localStorage.setItem('sheol_mute', muted ? '1' : '0'); } catch (e) { /* ignore */ }
      if (master) master.gain.value = muted ? 0 : 0.55;
      if (!muted) api.ui();
      return muted;
    },
    ui() { tone(660, 0.06, 'triangle', 0.10); },
    step() { noise(0.05, 0.045, 420, 1.4); },
    hit(crit) {
      noise(0.09, crit ? 0.3 : 0.18, crit ? 2400 : 1400, 0.8);
      tone(crit ? 180 : 120, 0.12, 'square', 0.10, crit ? 70 : 55);
      if (crit) tone(980, 0.16, 'triangle', 0.10, 420, 0.02);
    },
    hurt() {
      noise(0.14, 0.22, 300, 0.7);
      tone(220, 0.22, 'sawtooth', 0.09, 70);
    },
    crit() {
      noise(0.15, 0.3, 2600, 0.7);
      tone(430, 0.22, 'triangle', 0.12, 120);
      tone(1280, 0.12, 'sine', 0.07, 620, 0.02);
    },
    dash() { noise(0.22, 0.15, 900, 0.5); tone(300, 0.2, 'sine', 0.06, 900); },
    cleave() {
      noise(0.18, 0.2, 2100, 0.6);
      tone(520, 0.18, 'triangle', 0.08, 180);
    },
    heal() {
      tone(520, 0.14, 'sine', 0.09);
      tone(660, 0.14, 'sine', 0.08, null, 0.09);
      tone(880, 0.22, 'sine', 0.08, null, 0.18);
    },
    shoot() { tone(1200, 0.08, 'square', 0.06, 500); noise(0.05, 0.06, 3000, 1.2); },
    explode() {
      noise(0.4, 0.35, 180, 0.4);
      tone(90, 0.4, 'sine', 0.22, 35);
    },
    pickup() { tone(880, 0.08, 'triangle', 0.08); tone(1320, 0.1, 'triangle', 0.07, null, 0.07); },
    levelup() {
      [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.28, 'triangle', 0.09, null, i * 0.1));
    },
    death() {
      [392, 330, 262, 196].forEach((f, i) => tone(f, 0.5, 'sine', 0.12, null, i * 0.16));
      noise(0.6, 0.12, 200, 0.5, 0.1);
    },
    stairs() { noise(0.5, 0.12, 120, 0.4); tone(70, 0.5, 'sine', 0.12, 50); },
    buy() { tone(1046, 0.08, 'square', 0.07); tone(1568, 0.12, 'square', 0.06, null, 0.07); },
    deny() { tone(160, 0.12, 'square', 0.08, 110); },
    alarm() { tone(330, 0.2, 'sawtooth', 0.07); tone(330, 0.2, 'sawtooth', 0.07, null, 0.24); },
    bossRoar() {
      tone(60, 0.9, 'sawtooth', 0.16, 40);
      noise(0.8, 0.18, 260, 0.4);
    },
    ambientStart() {
      if (!ensure() || ambient) return;
      try {
        const g = ctx.createGain();
        g.gain.value = 0.035;
        g.connect(master);
        const o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = 55;
        const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = 82.4;
        const o3 = ctx.createOscillator(); o3.type = 'triangle'; o3.frequency.value = 110;
        const g3 = ctx.createGain(); g3.gain.value = 0.35;
        o1.connect(g); o2.connect(g); o3.connect(g3); g3.connect(g);
        const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
        const lg = ctx.createGain(); lg.gain.value = 0.018;
        lfo.connect(lg); lg.connect(g.gain);
        o1.start(); o2.start(); o3.start(); lfo.start();
        ambient = { g };
      } catch (e) { /* ignore */ }
    },
  };
  return api;
})();
