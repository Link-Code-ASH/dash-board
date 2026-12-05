// Game sound with Web Audio. Clips live in ./sounds (cut from a licensed sound library, see sounds/sounds.txt) and are
// plain static files fetched on first use, never stored in Supabase. Sounds the library lacks (machines, cups, till)
// are made right here, and so is a fallback for any clip that is missing.
// Browsers keep audio locked until the first press, so nothing plays before `unlock()`.

const URLS = import.meta.glob("./sounds/*.mp3", { eager: true, query: "?url", import: "default" });
const url = (name) => URLS[`./sounds/${name}.mp3`];

// Background loops and which setting turns them on.
const LOOPS = {
  chatter: { file: "cafe-chatter", bus: "ambience" },
  street: { file: "city-street", bus: "ambience" },
  night: { file: "city-night", bus: "ambience" },
  rain: { file: "rain", bus: "ambience" },
  bgm: { file: "musicbox", bus: "music" },
};

// One-shots: [file, volume, minimum gap in seconds]. "shop" sounds come from the room and sit lower in the mix.
const SHOTS = {
  tap: [null, 0.75, 0.03], // always made here: a clear glass chime that climbs a scale with the combo
  coin: ["coin", 0.5, 0.04],
  flip: ["coin-flip", 0.7, 0.1],
  pop: ["pop", 0.55, 0.05],
  click: ["click", 0.5, 0.04],
  accept: ["accept", 0.6, 0.08],
  pluck: ["pluck", 0.6, 0.08],
  twinkle: ["twinkle", 0.7, 0.3],
  fanfare: ["fanfare", 0.7, 0.8],
  bell: ["bell", 0.32, 3],
  till: ["till", 0.22, 2],
  espresso: ["espresso", 0.24, 2.5],
  grind: ["grind", 0.16, 2],
  pour: ["pour", 0.14, 3],
  cup: ["cup", 0.22, 1],
};

const RING = new Set(["tap", "coin", "flip", "accept", "pluck", "twinkle", "fanfare", "bell", "till", "cup"]);

export class CafeSound {
  constructor(prefs = {}) {
    this.ctx = null;
    this.buffers = new Map();
    this.loops = {};
    this.last = new Map();
    this.prefs = { sfx: true, ambience: true, music: true, ...prefs };
    this.mix = { chatter: 0, street: 0, night: 0, rain: 0, bgm: 0.5 };
    this.onVisibility = () => {
      if (!this.ctx) return;
      if (document.hidden) this.ctx.suspend().catch(() => {});
      else this.ctx.resume().catch(() => {});
    };
    document.addEventListener("visibilitychange", this.onVisibility);
  }

  // Call from a press: creates the audio context, then fetches and starts the loops.
  unlock() {
    if (this.closed) return;
    if (this.ctx) { if (this.ctx.state === "suspended" && !document.hidden) this.ctx.resume().catch(() => {}); return; }
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    const ctx = new Context();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    this.bus = {};
    for (const name of ["sfx", "ambience", "music"]) {
      const gain = ctx.createGain();
      gain.gain.value = this.prefs[name] ? 1 : 0;
      gain.connect(this.master);
      this.bus[name] = gain;
    }
    // A small, bright room reverb that the chimes ring into.
    this.verb = ctx.createConvolver();
    this.verb.buffer = impulse(ctx, 1.8, 3);
    this.verbSend = ctx.createGain();
    this.verbSend.gain.value = 0.28;
    this.verbSend.connect(this.verb).connect(this.bus.sfx);
    for (const [id, loop] of Object.entries(LOOPS)) {
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(this.bus[loop.bus]);
      this.loops[id] = { gain, source: null };
      this.load(loop.file).then((buffer) => {
        if (!buffer || this.closed) return;
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        // MP3 pads a few milliseconds of silence at each end; loop only the sound itself so there is no gap.
        const [from, to] = audibleRange(buffer);
        source.loopStart = from;
        source.loopEnd = to;
        source.connect(gain);
        // Start each loop somewhere different so they never line up the same way twice.
        source.start(0, from + Math.random() * (to - from));
        this.loops[id].source = source;
        this.applyMix(0.8);
      });
    }
    for (const [file] of Object.values(SHOTS)) if (file) this.load(file);
  }

  load(file) {
    if (this.buffers.has(file)) return this.buffers.get(file);
    const src = url(file);
    const promise = !src || !this.ctx ? Promise.resolve(null) : fetch(src)
      .then((response) => (response.ok ? response.arrayBuffer() : null))
      .then((data) => (data ? new Promise((resolve) => this.ctx.decodeAudioData(data, resolve, () => resolve(null))) : null))
      .catch(() => null);
    promise.then((buffer) => this.buffers.set(file, buffer));
    this.buffers.set(file, promise);
    return promise;
  }

  setPrefs(prefs) {
    this.prefs = { ...this.prefs, ...prefs };
    if (!this.ctx) return;
    for (const name of ["sfx", "ambience", "music"]) this.bus[name].gain.setTargetAtTime(this.prefs[name] ? 1 : 0, this.ctx.currentTime, 0.08);
  }

  // Ambience follows the town: chatter with the crowd, day traffic or a quieter night street, rain when it rains.
  setWorld(world) {
    if (!world) return;
    const night = world.phase.id === "night";
    const dusk = world.phase.id === "evening" || world.phase.id === "dawn";
    const snow = world.weather.id === "snow";
    const crowd = Math.min(1.4, Math.max(0.5, world.guests));
    const hasNight = !!url(LOOPS.night.file);
    this.mix.chatter = 0.55 * crowd;
    this.mix.street = (night ? (hasNight ? 0 : 0.18) : dusk ? 0.3 : 0.42) * (snow ? 0.55 : 1) * (world.event ? 1.15 : 1);
    this.mix.night = night ? 0.4 : dusk ? 0.15 : 0;
    this.mix.rain = world.weather.id === "rain" ? 0.55 : 0;
    this.mix.bgm = night ? 0.85 : 1;
    this.applyMix(2);
  }

  applyMix(ease) {
    if (!this.ctx) return;
    for (const [id, loop] of Object.entries(this.loops)) loop.gain.gain.setTargetAtTime(this.mix[id] || 0, this.ctx.currentTime, ease);
  }

  // A one-shot. `rate` shifts the pitch (combos climb a little).
  play(name, { rate = 1, volume = 1, step = 0 } = {}) {
    const ctx = this.ctx;
    const shot = SHOTS[name];
    if (!ctx || !shot || ctx.state !== "running" || !this.prefs.sfx) return;
    const [file, level, gap] = shot;
    const now = ctx.currentTime;
    if (now - (this.last.get(name) ?? -9) < gap) return;
    this.last.set(name, now);
    const out = ctx.createGain();
    out.gain.value = level * volume;
    out.connect(this.bus.sfx);
    // Game sounds (not the room's machines) ring a little into the reverb so they sit together.
    if (RING.has(name)) out.connect(this.verbSend);
    const buffer = file && this.buffers.get(file);
    if (buffer && !(buffer instanceof Promise)) {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = rate * (0.97 + Math.random() * 0.06);
      source.connect(out);
      source.start();
      source.onended = () => out.disconnect();
      return;
    }
    (SYNTH[name] || SYNTH.pop)(ctx, out, now, rate, step);
    setTimeout(() => out.disconnect(), 3500);
  }

  dispose() {
    this.closed = true;
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}

// First and last moments that aren't silence, in seconds (looking only within 0.1 s of each end).
function audibleRange(buffer) {
  const data = buffer.getChannelData(0), rate = buffer.sampleRate, edge = Math.min(data.length >> 2, Math.round(rate * 0.1));
  let a = 0, b = data.length - 1;
  while (a < edge && Math.abs(data[a]) < 1e-4) a++;
  while (b > data.length - edge && Math.abs(data[b]) < 1e-4) b--;
  return [a / rate, (b + 1) / rate];
}

// A stereo room impulse: noise that dies away over `seconds`.
function impulse(ctx, seconds, decay) {
  const n = Math.round(ctx.sampleRate * seconds), buffer = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n) ** decay;
  }
  return buffer;
}

// A glass chime: a few bell partials, each fading at its own pace, over a tiny bright tick.
function chime(ctx, out, at, freq, vol = 0.22) {
  for (const [ratio, amp, decay] of [[1, 1, 1.3], [2, 0.32, 0.7], [3.01, 0.1, 0.35], [5.43, 0.05, 0.14]]) {
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.frequency.value = freq * ratio;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(vol * amp, at + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    osc.connect(gain).connect(out);
    osc.start(at);
    osc.stop(at + decay + 0.05);
  }
  noise(ctx, out, at, { dur: 0.018, filter: "highpass", freq: 7000, vol: vol * 0.25, attack: 0.001, release: 0.012 });
}
// Major pentatonic from C6 up to G7 and back down: each tap of a combo plays the next note.
const PENTA = [0, 2, 4, 7, 9];
function tapNote(step) {
  const i = Math.max(0, step - 1) % 14, k = i < 8 ? i : 14 - i; // 0…7…1
  return 1046.5 * 2 ** ((PENTA[k % 5] + 12 * Math.floor(k / 5)) / 12);
}

// ---- small sounds made in code ----
function tone(ctx, out, at, { freq, to = freq, type = "sine", dur = 0.2, vol = 0.3, attack = 0.004 }) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (to !== freq) osc.frequency.exponentialRampToValueAtTime(to, at + dur);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(vol, at + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(gain).connect(out);
  osc.start(at);
  osc.stop(at + dur + 0.02);
}

let noiseBuffer = null;
function noise(ctx, out, at, { dur = 0.5, filter = "bandpass", freq = 1000, q = 1, vol = 0.2, attack = 0.05, release = 0.2, wobble = 0 }) {
  if (!noiseBuffer || noiseBuffer.sampleRate !== ctx.sampleRate) {
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer;
  source.loop = true;
  const band = ctx.createBiquadFilter();
  band.type = filter;
  band.frequency.value = freq;
  band.Q.value = q;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(vol, at + attack);
  gain.gain.setValueAtTime(vol, at + Math.max(attack, dur - release));
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  source.connect(band).connect(gain).connect(out);
  if (wobble) {
    // A quick flutter, like burrs turning or a pump.
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = wobble;
    depth.gain.value = vol * 0.5;
    lfo.connect(depth).connect(gain.gain);
    lfo.start(at);
    lfo.stop(at + dur);
  }
  source.start(at, Math.random());
  source.stop(at + dur + 0.05);
}

const SYNTH = {
  tap: (ctx, out, at, rate, step) => chime(ctx, out, at, tapNote(step)),
  coin: (ctx, out, at, rate) => { tone(ctx, out, at, { freq: 1320 * rate, dur: 0.09, vol: 0.18 }); tone(ctx, out, at + 0.06, { freq: 1980 * rate, dur: 0.22, vol: 0.16 }); },
  flip: (ctx, out, at) => { tone(ctx, out, at, { freq: 2400, dur: 0.12, vol: 0.12 }); tone(ctx, out, at + 0.1, { freq: 3100, dur: 0.3, vol: 0.12 }); },
  pop: (ctx, out, at) => tone(ctx, out, at, { freq: 520, to: 880, dur: 0.08, vol: 0.2 }),
  click: (ctx, out, at) => tone(ctx, out, at, { freq: 1400, dur: 0.03, vol: 0.12 }),
  accept: (ctx, out, at) => { tone(ctx, out, at, { freq: 784, dur: 0.12, vol: 0.18, type: "triangle" }); tone(ctx, out, at + 0.08, { freq: 1175, dur: 0.24, vol: 0.18, type: "triangle" }); },
  pluck: (ctx, out, at) => tone(ctx, out, at, { freq: 988, dur: 0.25, vol: 0.2, type: "triangle" }),
  twinkle: (ctx, out, at) => [1568, 1976, 2349, 3136].forEach((f, i) => tone(ctx, out, at + i * 0.06, { freq: f, dur: 0.3, vol: 0.12 })),
  fanfare: (ctx, out, at) => [523, 659, 784, 1047].forEach((f, i) => tone(ctx, out, at + i * 0.1, { freq: f, dur: i === 3 ? 0.6 : 0.18, vol: 0.16, type: "triangle" })),
  bell: (ctx, out, at) => { tone(ctx, out, at, { freq: 2093, dur: 0.9, vol: 0.12 }); tone(ctx, out, at, { freq: 2637, dur: 0.6, vol: 0.06 }); tone(ctx, out, at + 0.14, { freq: 2093, dur: 0.7, vol: 0.08 }); },
  till: (ctx, out, at) => { chime(ctx, out, at, 1568, 0.12); chime(ctx, out, at + 0.09, 2093, 0.1); },
  espresso: (ctx, out, at) => {
    // A soft pump hum, then the hiss of the shot running.
    tone(ctx, out, at, { freq: 110, dur: 1.6, vol: 0.06, attack: 0.15 });
    noise(ctx, out, at + 0.25, { dur: 1.5, filter: "bandpass", freq: 2400, q: 0.7, vol: 0.07, attack: 0.35, release: 0.6 });
  },
  grind: (ctx, out, at) => noise(ctx, out, at, { dur: 0.9, freq: 1800, q: 1.2, vol: 0.12, attack: 0.08, release: 0.3, wobble: 24 }),
  pour: (ctx, out, at) => noise(ctx, out, at, { dur: 1.3, filter: "lowpass", freq: 900, vol: 0.12, attack: 0.2, release: 0.5, wobble: 6 }),
  cup: (ctx, out, at) => chime(ctx, out, at, 2349, 0.1),
};
