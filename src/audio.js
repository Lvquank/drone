export function createAudioEngine(initialEnabled = true) {
  let enabled = initialEnabled;
  let ctx = null;
  let master = null;
  let rotorA = null;
  let rotorB = null;
  let rotorFilter = null;
  let rotorGain = null;
  let washGain = null;
  let washFilter = null;
  let initialized = false;

  function ensureContext() {
    if (!enabled) return false;
    try {
      const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AudioCtx) return false;
      if (!ctx) ctx = new AudioCtx();
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      if (!initialized && ctx.state === 'running') setupGraph();
      return ctx.state === 'running' && initialized;
    } catch {
      return false;
    }
  }

  function setupGraph() {
    if (initialized || !ctx) return;
    master = ctx.createGain();
    master.gain.value = 0.65;
    master.connect(ctx.destination);

    // Subtle brushless quadcopter dual-tone rotor hum
    rotorFilter = ctx.createBiquadFilter();
    rotorFilter.type = 'lowpass';
    rotorFilter.frequency.value = 240;
    rotorFilter.Q.value = 1.6;

    rotorGain = ctx.createGain();
    rotorGain.gain.value = 0;

    rotorA = ctx.createOscillator();
    rotorA.type = 'sawtooth';
    rotorA.frequency.value = 72;

    rotorB = ctx.createOscillator();
    rotorB.type = 'triangle';
    rotorB.frequency.value = 146;

    rotorA.connect(rotorFilter);
    rotorB.connect(rotorFilter);
    rotorFilter.connect(rotorGain);
    rotorGain.connect(master);
    rotorA.start();
    rotorB.start();

    // Soft filtered air-wash noise for propeller realism
    const bufferSize = ctx.sampleRate * 2;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const channel = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i += 1) channel[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;

    washFilter = ctx.createBiquadFilter();
    washFilter.type = 'bandpass';
    washFilter.frequency.value = 480;
    washFilter.Q.value = 0.9;

    washGain = ctx.createGain();
    washGain.gain.value = 0;

    noise.connect(washFilter);
    washFilter.connect(washGain);
    washGain.connect(master);
    noise.start();
    initialized = true;
  }

  function silence() {
    if (!ctx || !initialized) return;
    const now = ctx.currentTime;
    rotorGain.gain.setTargetAtTime(0, now, 0.05);
    washGain.gain.setTargetAtTime(0, now, 0.05);
  }

  function tone(freqStart, freqEnd, duration, volume, type = 'sine', delay = 0) {
    if (!ensureContext()) return;
    try {
      const start = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, start);
      if (freqEnd !== freqStart) osc.frequency.exponentialRampToValueAtTime(freqEnd, start + duration);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(volume, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(gain);
      gain.connect(master);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    } catch { /* Optional sound cue. */ }
  }

  return {
    get enabled() { return enabled; },
    setEnabled(next) {
      enabled = Boolean(next);
      if (!enabled) silence();
      else ensureContext();
    },
    unlock() {
      ensureContext();
    },
    update(flight, input) {
      if (!enabled || flight.phase !== 'flying') {
        silence();
        return;
      }
      if (!ensureContext()) return;
      const now = ctx.currentTime;
      const throttleLoad = Math.max(0, input.throttle ?? 0);
      const tiltLoad = Math.hypot(flight.pitch ?? 0, flight.roll ?? 0) * 1.4;
      const speedLoad = Math.min(1, (flight.speed ?? 0) / 9);
      const airborne = flight.y > 0.06 || throttleLoad > 0.05;
      const load = airborne ? Math.min(1.4, 0.25 + throttleLoad * 0.48 + speedLoad * 0.42 + tiltLoad * 0.3 + (input.boost ? 0.25 : 0)) : 0.08;

      const baseFreq = 68 + load * 62;
      rotorA.frequency.setTargetAtTime(baseFreq, now, 0.07);
      rotorB.frequency.setTargetAtTime(baseFreq * 2.02, now, 0.07);
      rotorFilter.frequency.setTargetAtTime(220 + load * 420, now, 0.08);
      rotorGain.gain.setTargetAtTime(airborne ? 0.028 + load * 0.026 : 0.009, now, 0.08);

      washFilter.frequency.setTargetAtTime(420 + load * 540, now, 0.08);
      washGain.gain.setTargetAtTime(airborne ? 0.008 + load * 0.014 : 0.002, now, 0.08);
    },
    chime(kind) {
      if (!enabled) return;
      if (kind === 'collision') {
        tone(520, 310, 0.14, 0.09, 'triangle');
      } else if (kind === 'stage') {
        tone(587.3, 880, 0.12, 0.06, 'sine');
      } else if (kind === 'payload') {
        tone(523.25, 659.25, 0.11, 0.07, 'sine', 0);
        tone(783.99, 1046.5, 0.16, 0.07, 'sine', 0.09);
      } else if (kind === 'done') {
        tone(523.25, 523.25, 0.16, 0.07, 'triangle', 0);
        tone(659.25, 659.25, 0.16, 0.07, 'triangle', 0.1);
        tone(783.99, 783.99, 0.24, 0.08, 'triangle', 0.2);
        tone(1046.5, 1046.5, 0.34, 0.08, 'sine', 0.31);
      }
    },
  };
}
