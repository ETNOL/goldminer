// Paystreak in isometric 3D. Open iso/index.html. iso/index.html?selftest runs the checks.
// Physics: Rapier3D (vendor/rapier3d.js). World units are metres, y points up, x runs up the valley from west to east, z runs across it.
// The grid is the truth: the ground is a grid of heights, loose dirt is balls while it moves, and a ball that comes to rest packs back into the grid as fill. Every piece of dirt carries its gold.
'use strict';
const R = RAPIER3D, QS = new URLSearchParams(location.search);
// Co-op: one browser hosts and runs the claim, and up to three more join it. role: 'host' or 'guest', or none in a game alone. n: the number of this screen's miner, 0 for the host.
// guests: how many have joined. ev: what the guests are to hear and read since the last send. all: the claim itself speaks (the plant, the bank, the season), so every miner hears it.
const NET = { role: QS.has('join') ? 'guest' : '', n: 0, guests: 0, ev: [], all: 0, ws: null, ready: false, at: 0, wat: 0, sj: '', sig: '', why: '', fx: 0, sendT: 0, room: '', ts: 0, bk: 0, lots: '', young: 0, off: null, jit: 15, lag: 100, ping: null, pingT: 0, cw: [] };

// ---------- util
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => scale(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
const $ = id => document.getElementById(id);
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ---------- constants
const CS = 0.25, NX = 480, NZ = 256, VX = NX + 1, VZ = NZ + 1, LX = NX * CS, LZ = NZ * CS, CELL = CS * CS, DT = 1 / 60; // the map is 120 m by 64 m
// The yard is the load unit of the HUD and the catalog: YDV m3 of loose dirt, YD balls. One ball stands for BV of dirt, its own volume and the gaps around it in a pile.
const YDV = 0.2, YD = 16, BV = YDV / YD, BALL_R = 0.125, MAX_BALLS = 1200, STILL = 20; // STILL: ticks a ball lies still before it packs into the ground
// The valley rises from west to east and a creek runs the length of it, with ground to dig on both banks. There is no home ground: all of it digs. PAY_X: the starter pay lies just past it; the ground round the camp is barren.
const PAY_X = 38, MIDZ = LZ / 2;
const SEASON_LEN = 900, WINTER = 300, PAY = 150, AHEAD = 390, /* seconds: the open season, the winter after it, from one pay day to the next, and how far ahead the books look */ OZ = 2000, DEED = 30000, RETIRE = 75000, SAVE_KEY = 'paystreak-iso-save-v3', BEST_KEY = 'paystreak-iso-best';
const money = v => (v < 0 ? '−$' : '$') + Math.abs(Math.round(v)).toLocaleString();
const ozs = v => (v / OZ).toFixed(3) + ' oz';
const T_SOIL = 1, T_GRAVEL = 2, T_HARDPAN = 3, T_FRAC = 4, T_BEDROCK = 5, T_PAD = 6, T_FILL = 7, T_RUBBLE = 8, T_FROST = 9, T_REEF = 10, T_GRAV = 11, T_ICE = 12;
const T_NAME = ['', 'topsoil', 'gravel', 'hardpan', 'fractured bedrock', 'solid bedrock', 'hard-packed ground', 'loose fill', 'rubble', 'frozen muck', 'reef quartz', 'loose gravel', 'ice'];
const HARD = [0, 1, 1, 2, 3, 9, 9, 1, 2, 3, 9, 1, 3]; // the hand tool it takes: 1 shovel, 2 pick, 3 and up no hand tool
// Work a bucket must put into ground to break it, per volume, as a multiple of topsoil. Nothing is off limits but solid bedrock and the hard-packed pad, only slow.
const TOUGH = [0, 1, 2, 7, 40, Infinity, Infinity, 0.6, 1.5, 25, 150, 0.6, 40]; // ice breaks like fractured bedrock
// STAND: the steepest bank each ground holds, rise over run. Loose dirt runs out to 42 degrees, rubble stands at 45: both too steep for a machine to climb. Soft ground slumps to 45, hardpan stands at 63, harder ground stands near upright.
// ROCKY: it breaks out as rock, not dirt. RIPTO, BRKTO: what a ripper or a breaker turns it into where it lies. BG: gold in barren ground of each kind, dollars a yard.
const STAND = [0, 1, 1, 2, 4, 4, 4, 0.9, 1, 4, 4, 0.9], ROCKY = [0, 0, 0, 1, 1, 0, 0, 0, 1, 1, 1], RIPTO = [0, 0, 0, T_FILL, T_RUBBLE, 0, 0, 0, 0, T_FILL, 0];
const BRKTO = RIPTO.slice(); BRKTO[T_REEF] = T_RUBBLE;
const BG = [0, 0.12, 0.48, 1, 2, 0, 0, 0, 0, 0.1, 0];
const BRK = [0, 1, 2.2]; // rock breaker tiers, as a multiple of the excavator's own force
const BITE = 0.25, WRIST = 0.7, MAXT = 0.65, wristOf = v => v.tool ? 1.2 * v.s : WRIST; // how far a bucket presses into the ground, wrist above the bucket tip, steepest tilt tracks take (rad)
const MU = +QS.get('mu') || 0.4; // friction of loose dirt: sets how steep a heap of balls stands
const CUT_R = 2.4; // how far around the bucket, the machine or the miner, on the screen, ground that hides them is drawn see-through

// ---------- audio (all synthesized)
const LOUD_KEY = 'paystreak-iso-loud'; let AC = null, master = null, engine = null, noiseBuf = null, bird = 0, loud = 0.5; try { const k = localStorage.getItem(LOUD_KEY); if (k !== null) loud = clamp(+k || 0, 0, 1); } catch (e) {}
function setLoud(k) { loud = k; if (master) master.gain.value = k; try { localStorage.setItem(LOUD_KEY, k); } catch (e) {} }
const keep = () => { if (!testing && NET.role !== 'guest' && ['play', 'shop', 'help'].includes(S.mode)) save(); }; addEventListener('pagehide', keep); // the year goes on where it was left
document.addEventListener('visibilitychange', () => { if (AC) document.hidden ? AC.suspend() : AC.resume(); }); // no engine drones on behind another tab
function audioInit() {
  if (AC) return;
  try { AC = new (globalThis.AudioContext || globalThis.webkitAudioContext)(); } catch (e) { return; }
  master = AC.createGain(); master.gain.value = loud; master.connect(AC.destination);
  noiseBuf = AC.createBuffer(1, AC.sampleRate * 3, AC.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const on = (srcs, type, fq, q) => { const f = AC.createBiquadFilter(), g = AC.createGain(); f.type = type; f.frequency.value = fq; f.Q.value = q; g.gain.value = 0; for (const s of srcs) { s.connect(f); s.start(); } f.connect(g); g.connect(master); return g.gain; };
  const osc = type => { const o = AC.createOscillator(); o.type = type; o.frequency.value = 40; return o; }, hiss = () => { const s = AC.createBufferSource(); s.buffer = noiseBuf; s.loop = true; return s; };
  engine = { v: [0, 1, 2].map(() => { const o = osc('sawtooth'), b = osc('square'); return { o, b, g: on([o, b], 'lowpass', 240, 1) }; }), dirt: on([hiss()], 'bandpass', 240, 0.7), rush: on([hiss()], 'bandpass', 850, 0.4), rolls: on([hiss(), osc('square')], 'lowpass', 130, 2), wind: on([hiss()], 'bandpass', 380, 1.2), wash: 0, n: 0 };
}
// What sounds all the while, louder the nearer it is: the engines of the three nearest machines at work, dirt sliding before a blade, and water that runs. Each screen hears for itself.
function tickVoices() {
  if (!engine) return; const C = PL.veh || PL, t = AC.currentTime, near = (x, z) => 1 / (1 + ((x - C.x) ** 2 + (z - C.z) ** 2) / 50), set = (p, v) => p.setTargetAtTime(v, t, 0.06), held = v => engine.v.some(e => e.of === v);
  const run = S.mode === 'play' ? VEHS.filter(v => v === C || v.say || driverOf(v)).map(v => ({ v, k: near(v.x, v.z) })).sort((a, b) => b.k * (held(b.v) ? 1.2 : 1) - a.k * (held(a.v) ? 1.2 : 1)).slice(0, 3) : [];
  for (const { v } of run) if (!held(v)) engine.v.find(e => !run.some(r => r.v === e.of)).of = v; // an engine keeps its voice while it is among the nearest three: two that change places would chirp
  engine.v.forEach(e => { const r = run.find(r => r.v === e.of); if (!r) return set(e.g, 0); const v = r.v, strain = v.strain || 0, thr = v.thr || 0, f = (46 + Math.abs(v.moved || 0) * 7 + thr * 12 - strain * 9) / (0.6 + 0.4 * v.s); set(e.o.frequency, f); set(e.b.frequency, f * 0.502); set(e.g, (0.03 + 0.045 * Math.max(thr, strain)) * r.k); }); // rising with speed, lugging under strain
  let dirt = 0; for (const { v, k } of run) dirt = Math.max(dirt, k * Math.max(Math.abs(S.time - v.bit) < 0.1 ? 0.45 : 0, Math.min(1, ((v.bl || v).pile || 0) / YDV / 3) * Math.min(1, Math.abs(v.moved || 0) / 2))); /* and a bucket that bites */ set(engine.dirt, 0.4 * dirt);
  if (--engine.n <= 0) { // the steeper water runs, the louder: a fall roars, the creek murmurs, a pond is silent
    engine.n = 12; let w = 0; const cx = Math.round(C.x / CS), cz = Math.round(C.z / CS), R = 64; for (let ix = Math.max(0, cx - R); ix <= Math.min(NX, cx + R); ix += 2) for (let iz = Math.max(wlo[ix], cz - R); iz <= Math.min(whi[ix], cz + R); iz += 2) { const i = vi(ix, iz), g = Math.abs(wrun[2 * i]) + Math.abs(wrun[2 * i + 1]); if (g > 2 && wat[i] > 0) w += (g / 381) ** 1.5 * near(ix * CS, iz * CS); }
    for (const v of VEHS) if (v.jet) w += 6 * near(v.x, v.z); engine.wash = w;
  }
  const on = S.mode === 'play'; set(engine.rush, on ? 0.45 * engine.wash / (engine.wash + 18) + 0.2 * stormK() : 0);
  set(engine.rolls, on && washing ? 0.09 * near(SL.x, SL.z) : 0); set(engine.wind, on ? (0.3 * leafK[1] + 0.12 * stormK()) * (0.55 + 0.3 * Math.sin(S.time * 0.8) + 0.15 * Math.sin(S.time * 2.1)) : 0); // the feed rolls while dirt goes through them, and wind in the snow
  if (on && t > bird) { bird = t + 4 + rand(10); if (leafK[0] < 0.6 && stormK() < 0.1) { const f = 2300 + rand(1500), k = 0.75 + rand(0.6), n = 2 + (rand(3) | 0); for (let i = 0; i < n; i++) tone(f * (1 + rand(0.08)), 0.07 + rand(0.05), 'sine', 0.022, k, i * 0.12); } } // a bird, until the leaves turn
}
function tone(freq, dur = 0.1, type = 'sine', vol = 0.15, slide = 0, delay = 0) {
  if (!AC) return;
  const t = AC.currentTime + delay, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur = 0.1, vol = 0.2, fq = 800, q = 1) {
  if (!AC) return;
  const t = AC.currentTime, s = AC.createBufferSource(), g = AC.createGain(), f = AC.createBiquadFilter();
  s.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = fq; f.Q.value = q;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * 0.3, dur + 0.05);
}
const SFX = {
  dig: () => noise(0.09, 0.25, 420 + rand(300), 0.8),
  clink: () => { tone(1800 + rand(400), 0.06, 'square', 0.05); noise(0.04, 0.1, 3000, 2); },
  drop: () => noise(0.05, 0.18, 280, 0.7),
  gold: q => { const [v = 1, x, z] = [].concat(q), C = PL.veh || PL, a = x === undefined ? 1 : Math.max(0.25, 1 / (1 + ((x - C.x) ** 2 + (z - C.z) ** 2) / 50)), f = 880 * Math.pow(2, clamp(Math.log2(1 + v) / 6, 0, 1)); tone(f, 0.18, 'triangle', 0.13 * a); tone(f * 1.5, 0.25, 'sine', 0.09 * a, 0, 0.06); }, // at a plant [value, x, z]: it rings all summer, so it fades with the distance
  nugget: () => [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.3, 'triangle', 0.13, 0, i * 0.08)),
  buy: () => { tone(523, 0.1, 'square', 0.06); tone(784, 0.2, 'square', 0.06, 0, 0.09); },
  slam: () => { noise(0.22, 0.4, 110, 0.7); tone(58, 0.2, 'sine', 0.3, 0.5); },
  groan: () => tone(70 + rand(12), 0.16, 'sawtooth', 0.045, 0.85),
  crunch: () => noise(0.12, 0.2, 160 + rand(120), 0.6),
  beep: f => tone(f, 0.05, 'square', 0.035),
  err: () => tone(140, 0.15, 'sawtooth', 0.07),
  splash: () => noise(0.15, 0.06, 1500, 0.5),
  slide: (v = 0.5) => noise(0.3, 0.06 + 0.3 * v, 120 + rand(60), 0.5),
  boom: () => { noise(1.4, 1.1, 90, 0.4); noise(0.35, 0.6, 500, 0.4); tone(52, 1.1, 'sine', 0.55, 0.45); },
  horn: () => { tone(196, 0.6, 'sawtooth', 0.09); tone(247, 0.6, 'sawtooth', 0.09); },
  sample: () => { noise(0.5, 0.08, 1200, 0.4); },
  door: () => { noise(0.06, 0.16, 300, 1.2); tone(92, 0.09, 'sine', 0.1, 0.7); },
};
// Who hears a sound or reads a line: the miner whose turn it is, or every miner when the claim itself speaks. The host passes the guests theirs. True when this screen is one of them.
function heard(ev, all = NET.all) { const host = NET.role === 'host' && NET.guests > 0; if (host && (all || PL !== ME)) NET.ev.push([all ? -1 : PL.n, ...ev]); return PL === ME || host && !!all; }
// ponytail: a miner hears only its own work and the claim's. Play the others' by distance if that is missed.
function sfx(n, a, gap = 0) { const now = performance.now(); if (gap && now - (PL.sfxAt[n] || 0) < gap) return; PL.sfxAt[n] = now; if (heard(['s', n, a]) && AC) SFX[n](a); }

// ---------- game state
const S = {
  seed: QS.has('seed') ? +QS.get('seed') : (Math.random() * 1e9) | 0, season: 1, cash: 0, mode: 'title', deed: false,
  up: { discover: 0, bucket: 0, force: 0, breaker: 0, ripper: 0, powder: 0, crush: 0, sluice: 0, pump: 0, belt: 0 }, fleet: [], spent: 0, land: [], offers: [],
  gold: 0, tail: 0, wash: 0, pay: 0, t: SEASON_LEN, price: OZ, flags: [], det: 0, time: 0, loan: 0, wages: 0, win: 0, warned: 0, storm: 0, owe: 0, late: 0, pile: null, job: null, jobN: 0, jobT: 30, ducks: [], built: [], mam: { up: 0, got: 0, at: null }, rent: {}, held: {},
  stats: { dug: 0, panned: 0, samples: 0, career: 0 }, jar: [0, 0], tips: {}, step: 0,
};
// The valley is of six kinds of ground, in zones. sp, sr: how rich the shallow pay of a kind is and how wide it lies. dp: its deep pay. rate: its asking price, dollars a square metre.
// The Discovery Tract, where every claim starts, is one of the first three kinds, so the prospecting plays differently each run.
// Frozen bench lies flat (frozen muck over wide pay: dozer and ripper ground). Reef ground stands on end (quartz reefs through the gravel: rock breaker ground).
const GEO = [
  { k: 'bench', n: 'Bench ground', d: 'the pay lies shallow and wide, thin on bedrock', sp: 1.5, sr: 1.3, dp: 0.6, rate: 3.5 },
  { k: 'deep', n: 'Deep channel', d: 'thin colour on top, fat pay down on bedrock', sp: 0.7, sr: 1, dp: 1.5, rate: 4.5 },
  { k: 'pocket', n: 'Pocket ground', d: 'small rich pockets with barren ground between', sp: 2.4, sr: 0.5, dp: 1, rate: 4 },
  { k: 'lean', n: 'Lean ground', d: 'a little colour everywhere and not much of it anywhere', sp: 0.6, sr: 1.2, dp: 0.5, rate: 1.8 },
  { k: 'frost', n: 'Frozen bench', d: 'a blanket of frozen muck over wide, rich gravel. It lies flat: ground for a dozer and ripper', sp: 1, sr: 1, dp: 1, rate: 7 },
  { k: 'reef', n: 'Reef ground', d: 'quartz reefs stand on end through the gravel, gold in them and banked against them. Ground for a rock breaker', sp: 1, sr: 1, dp: 1, rate: 9 }];
const claim = () => GEO[S.seed % 3];
// The year does not stop. The creek runs for SEASON_LEN (S.t counts down to freeze-up), then it is winter for WINTER (S.win counts down to breakup, 0 in the open season).
// Every PAY seconds is a pay day: the buyer takes the gold in the poke, and the drivers, the landowner, the store and the bank are paid. The bank wants LOAN_RATE interest and LOAN_MIN of the balance.
// S.owe: what the cash and the bank could not cover. S.late: the pay days in a row that ended so. Nothing ends the game: see payDay.
const LOAN_RATE = 0.02, LOAN_MIN = 0.02, LOAN_STEP = 1000;
const creditFor = n => 5000 + 2000 * (n - 1);
const loanDue = () => S.loan <= 0 ? 0 : S.loan < 25 ? S.loan : S.loan * (LOAN_RATE + LOAN_MIN);
const perYd = g => '$' + (g * saleMult()).toFixed(g * saleMult() < 10 ? 2 : 0) + ' a yard';
const leaseFor = n => 60 + 10 * (n - 1); // a pay day
const leaseNow = () => S.deed ? 0 : leaseFor(S.season);
const rentDue = () => Object.entries(S.rent).reduce((s, [id, n]) => s + n * rentOf(MACH_OF(id)), 0);
const dues = () => leaseNow() + loanDue() + rentDue() + (S.wages || 0) + S.owe; // what the next pay day takes, as things stand
const mmss = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0'), clock = () => S.win > 0 ? S.win : S.t, grace = () => S.season === 1 && !(S.win > 0) && S.t > SEASON_LEN - PAY, payIn = () => { const a = clock(); return a - PAY * (Math.ceil(a / PAY) - 1) + (grace() ? PAY : 0); }, payLeft = () => Math.ceil(clock() / PAY) - (grace() ? 1 : 0); // seconds to the next pay day. A new claim gets the first one free
const saleMult = () => S.price / OZ;

// ---------- ground. Heights at the grid points; a point is also a column of ground CS by CS.
// orig: the first surface. base: top of undug ground. fill: loose ground lying on it. hgt = base + fill. rock: the lowest base can go (solid bedrock, or the pad).
// Strata are depths under orig: topsoil to 0.5 m, gravel to dG, hardpan to dB, fractured bedrock for 0.75 m, then solid.
// kind: 0 plain, 1 frozen muck from the grass down to dF, 2 a reef of quartz from dF down, 4 ground banked against a reef, 5 the bed of the creek: gravel from the top.
// trod: how hard machines have packed a column by driving over it. damp: how wet it is. Both 0 to 255.
// fgold: dollars of gold in the fill of a column. frock, fgrav: how much of the fill is rock and how much is gravel, as heights. gsurf: gold showing at the surface, dollars a yard, for the picture.
// Loose ground lies in up to three layers, and each keeps its own dirt, gravel, rock and gold: spread gravel over dirt, and it is there again when you scrape off what fell on it.
// LY: the top layer of a column and the one under it, four numbers each: height, gold, height of rock, height of gravel. fill, fgold, frock and fgrav count all the layers, so the bottom one is what they hold over these two.
// skin: what the top CRUST of the loose ground is taken for, as an index into SKINS: dirt, gravel or rubble.
const NV = VX * VZ, F32 = () => new Float32Array(NV);
const orig = F32(), base = F32(), fill = F32(), hgt = F32(), rock = F32(), dG = F32(), dB = F32(), dF = F32(), rich = F32(), pay = F32(), fgold = F32(), frock = F32(), gsurf = F32(), kind = new Uint8Array(NV), geo = new Uint8Array(NV), own = new Uint8Array(NV), tint = new Uint8Array(NV), pub = new Uint8Array(NV), stays = F32(), trod = new Uint8Array(NV), damp = new Uint8Array(NV), fgrav = F32(), LY = new Float32Array(NV * 8), skin = new Uint8Array(NV), CRUST = 0.05, SKINS = [T_FILL, T_GRAV, T_RUBBLE];
const vi = (ix, iz) => ix * VZ + iz, setH = i => { hgt[i] = base[i] + fill[i]; };
const LENS = [], G = { virgin: 0, creek: 0, creekV: 0, sold: 0 }; // G: gold taken out of undug ground so far, gold and volume lost to the creek
function hash(a, b, k) { let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(k + 1, 2147483647) + S.seed) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, z, k) { const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz); return lerp(lerp(hash(ix, iz, k), hash(ix + 1, iz, k), ux), lerp(hash(ix, iz + 1, k), hash(ix + 1, iz + 1, k), ux), uz); }
const fbm = (x, z, k) => vnoise(x, z, k) * 0.6 + vnoise(x * 2.3, z * 2.3, k + 7) * 0.3 + vnoise(x * 5.1, z * 5.1, k + 13) * 0.1;
// The valley. creekZ: where the creek runs. valleyY: how high its bed lies. It rises to the east, and at each of the FALLS it steps up FALL_H.
// surfY: the first surface. The bed is 3 m wide, the banks rise 1.2 m in the next 3.5 m, and the benches beyond climb gently away from the creek.
const FALLS = [23, 62, 98], FALL_H = 1, BANK = 1.2;
const creekZ = x => 26 + 3 * Math.sin(x / 13 + S.seed % 7) + 1.6 * Math.sin(x / 5.3 + S.seed % 5);
function valleyY(x, w = 1.5) { let y = -2 + 0.014 * x; for (const f of FALLS) y += FALL_H * clamp((x - f - 0.75) / w + 1, 0, 1); return y; } // w: the run of each step, which ends just above the falls. The creek drops sheer; the benches beside it climb as a ramp a machine can take, and never lie lower than the creek
const bankY = d => d < 1.5 ? 0 : d < 5 ? BANK * (t => t * t * (3 - 2 * t))((d - 1.5) / 3.5) : BANK + 0.045 * (d - 5); // height above the bed, by distance from the middle of the creek
const surfY = (x, z) => { const d = Math.abs(z - creekZ(x)); return valleyY(x, 1.5 + 10.5 * clamp((d - 2) / 4, 0, 1)) + bankY(d) + (fbm(x / 22, z / 22, 1) - 0.5) * 1.2 * clamp((d - 2.5) / 6, 0, 1); };
const QIN = 0.1, SRC = []; // m3 of water a second that comes down the creek, and the grid points at the east edge where it comes in
// The ground and who holds it. The six kinds of ground lie in zones that every claim lays differently. geo: the kind under each column of ground.
// DISC: the Discovery Tract, round the camp, all of it the claim's own kind of ground. S.land: the parcels held, the Discovery Tract first. S.offers: the parcels surveyed and for sale.
// A parcel is x0 to x1 and z0 to z1 in metres, on a survey grid of LOT metres, with its number n. An offer has its asking price c as well.
// Parcels are surveyed on every free square that touches held ground, on all four sides, so every purchase opens more ground to buy. Nothing is cut up ahead of time.
// own: 1 where a column is the miner's to dig. tint: the same for the picture of the ground, with the offers in it. POSTS: the stakes. PEGS: the corner pegs of the offers.
const LOT = 4, GX = LX / LOT, GZ = LZ / LOT, ZONES = [], POSTS = [], PEGS = [], INFO = new Map(); let DISC = null, ownDirty = true;
function discovery() { // the camp, the first falls, the starter pay and both banks of the creek between them
  const R = mulberry(S.seed * 17 + 3), x0 = 12 + LOT * Math.floor(R() * 2), x1 = 52 + LOT * Math.floor(R() * 2); let lo = 1e9, hi = -1e9;
  for (let x = x0; x <= x1; x++) { lo = Math.min(lo, creekZ(x)); hi = Math.max(hi, creekZ(x)); }
  return { n: 0, x0, x1, z0: LOT * Math.floor((lo - 3) / LOT), z1: LOT * Math.ceil((hi + 15) / LOT) };
}
function layZones() { // eighteen zones. The one at the camp is the claim's own kind, two are frozen bench and two are reef ground, so that the ripper and the breaker have their ground. The rest as they fall.
  const R = mulberry(S.seed * 31 + 7), c = camp(), far = q => Math.hypot(q.x - c.x, q.z - c.z); ZONES.length = 0;
  for (let a = 0; a < 6; a++) for (let b = 0; b < 3; b++) ZONES.push({ x: (a + 0.2 + 0.6 * R()) * LX / 6, z: (b + 0.2 + 0.6 * R()) * LZ / 3, g: Math.floor(R() * 4) });
  const by = [...ZONES].sort((p, q) => far(p) - far(q)); by[0].g = S.seed % 3;
  by.slice(1).map(q => [R(), q]).sort((p, q) => p[0] - q[0]).forEach((q, k) => { if (k < 4) q[1].g = k < 2 ? 4 : 5; });
}
// The ground at a point. g: its kind. s: its zone. e: how far inside the zone it lies, from 0 on the line of another kind of ground to 1 three metres in.
function zoneAt(x, z) {
  if (x >= DISC.x0 && x <= DISC.x1 && z >= DISC.z0 && z <= DISC.z1) return { g: S.seed % 3, s: null, e: 1 };
  const wx = x + (fbm(x / 9, z / 9, 41) - 0.5) * 8, wz = z + (fbm(x / 9, z / 9, 43) - 0.5) * 8; let s = null, d1 = 1e9, d2 = 1e9; // the lines between zones wander
  for (const q of ZONES) { const d = Math.hypot(q.x - wx, q.z - wz); if (d < d1) { d1 = d; s = q; } }
  for (const q of ZONES) if (q.g !== s.g) d2 = Math.min(d2, Math.hypot(q.x - wx, q.z - wz));
  return { g: s.g, s, e: clamp(Math.min((d2 - d1) / 2, Math.hypot(Math.max(DISC.x0 - x, 0, x - DISC.x1), Math.max(DISC.z0 - z, 0, z - DISC.z1)) - 3 * fbm(x / 6, z / 6, 45)) / 3 - 1.7 * fbm(x / 4, z / 4, 47) + 0.4, 0, 1) }; // the frost ends in a wandering line, not along the pegs of the tract or the line of its zone
}
const touching = (a, b) => (a.x1 === b.x0 || b.x1 === a.x0) && Math.min(a.z1, b.z1) > Math.max(a.z0, b.z0) || (a.z1 === b.z0 || b.z1 === a.z0) && Math.min(a.x1, b.x1) > Math.max(a.x0, b.x0);
const held = p => S.land.includes(p), lotAt = (x, z) => { const on = r => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1; return S.land.find(on) || S.offers.find(on) || null; };
// What a parcel is made of: its area, its kinds of ground by their share of it, and whether the creek runs through it. rate: dollars a square metre.
function lotInfo(r) {
  const key = [r.n, r.x0, r.z0, r.x1, r.z1].join(); let q = INFO.get(key); if (q) return q;
  const n = GEO.map(() => 0); let all = 0, creek = false;
  for (let ix = r.x0 / CS; ix < r.x1 / CS; ix++) for (let iz = r.z0 / CS; iz < r.z1 / CS; iz++) { n[geo[vi(ix, iz)]]++; all++; if (Math.abs(iz * CS - creekZ(ix * CS)) < 1.5) creek = true; }
  const mix = n.map((v, k) => [v / all, GEO[k]]).filter(m => m[0] >= 0.15).sort((a, b) => b[0] - a[0]), part = m => Math.round(m[0] * 100) + '% ' + m[1].n.toLowerCase();
  q = { area: (r.x1 - r.x0) * (r.z1 - r.z0), creek, mix, rate: n.reduce((a, v, k) => a + v / all * GEO[k].rate, 0) * (creek ? 1.15 : 1), // water on the parcel is worth paying for
    plain: mix.length > 1 ? mix.map(part).join(', ') : mix[0][1].n.toLowerCase(), txt: '<b>' + mix[0][1].n + '</b>' + (mix.length > 1 ? ' with ' + mix.slice(1).map(part).join(' and ') : '') + ': ' + mix[0][1].d };
  INFO.set(key, q); return q;
}
// Survey the free ground that touches held ground into parcels for sale. A parcel starts on one survey square and grows to a size of its own, as far as the free ground lets it.
// The offers that stand stay as they are, so what the miner has prospected does not move under them.
function survey() {
  const g = new Uint8Array(GX * GZ), at = (cx, cz) => cx < 0 || cz < 0 || cx >= GX || cz >= GZ ? 3 : g[cx + cz * GX]; // 1 held, 2 on offer, 3 off the map
  const mark = (r, v) => { for (let cx = r.x0 / LOT; cx < r.x1 / LOT; cx++) for (let cz = r.z0 / LOT; cz < r.z1 / LOT; cz++) g[cx + cz * GX] = v; };
  const clear = (x0, x1, z0, z1) => { for (let cx = x0; cx < x1; cx++) for (let cz = z0; cz < z1; cz++) if (at(cx, cz)) return false; return true; };
  for (const r of S.land) mark(r, 1);
  S.offers = S.offers.filter(o => { for (let cx = o.x0 / LOT; cx < o.x1 / LOT; cx++) for (let cz = o.z0 / LOT; cz < o.z1 / LOT; cz++) if (g[cx + cz * GX]) return false; mark(o, 2); return true; });
  for (let cz = 0; cz < GZ; cz++) for (let cx = 0; cx < GX; cx++) {
    if (g[cx + cz * GX] || at(cx + 1, cz) !== 1 && at(cx - 1, cz) !== 1 && at(cx, cz + 1) !== 1 && at(cx, cz - 1) !== 1) continue;
    const R = mulberry(S.seed + cx * 131 + cz * 7919 + S.land.length * 31), tw = 2 + Math.floor(R() * 6), th = 2 + Math.floor(R() * 5); let x0 = cx, x1 = cx + 1, z0 = cz, z1 = cz + 1;
    for (let grew = true; grew;) { grew = false;
      if (x1 - x0 < tw && clear(x1, x1 + 1, z0, z1)) { x1++; grew = true; } if (z1 - z0 < th && clear(x0, x1, z1, z1 + 1)) { z1++; grew = true; }
      if (x1 - x0 < tw && clear(x0 - 1, x0, z0, z1)) { x0--; grew = true; } if (z1 - z0 < th && clear(x0, x1, z0 - 1, z0)) { z0--; grew = true; } }
    const o = { n: S.land.length + S.offers.length, x0: x0 * LOT, z0: z0 * LOT, x1: x1 * LOT, z1: z1 * LOT }, q = lotInfo(o);
    o.c = Math.max(50, Math.round(q.area * q.rate * (0.85 + 0.3 * R()) / 50) * 50); // the asking price goes by size and kind of ground, give or take: what lies in it is for the buyer to find out
    mark(o, 2); S.offers.push(o);
  }
}
// Stake out what is held: the columns that dig, the offers round them, the stakes on every line where held ground meets ground that is not, and the picture.
function stake() {
  const good = r => r && [r.n, r.x0, r.z0, r.x1, r.z1].every(Number.isInteger) && r.n > 0 && r.x0 >= 0 && r.z0 >= 0 && r.x1 <= LX && r.z1 <= LZ && r.x0 < r.x1 && r.z0 < r.z1 && !((r.x0 | r.z0 | r.x1 | r.z1) % LOT);
  S.land = [DISC, ...(Array.isArray(S.land) ? S.land : []).filter(good)]; S.offers = (Array.isArray(S.offers) ? S.offers : []).filter(r => good(r) && Number.isFinite(r.c) && r.c >= 0);
  survey(); own.fill(0); tint.fill(0);
  const each = (r, f) => { for (let ix = r.x0 / CS; ix <= r.x1 / CS; ix++) for (let iz = r.z0 / CS; iz <= r.z1 / CS; iz++) f(vi(ix, iz)); };
  for (const o of S.offers) each(o, i => { tint[i] = 128; }); for (const r of S.land) each(r, i => { const x = (i / VZ) | 0, z = i % VZ; own[i] = 1; tint[i] = x > 1 && z > 1 && x < NX - 1 && z < NZ - 1 ? 255 : 128; }); // at the edge of the map the red line runs too, for nobody gets past it
  { const d = F32(); for (let i = 0; i < NV; i++) d[i] = tint[i] ? 0 : 99; for (const s of [1, -1]) for (let k = 0, i = s > 0 ? 0 : NV - 1; k < NV; k++, i += s) if (d[i]) d[i] = Math.min(d[i], 1 + (d[i - s] ?? 99), 1 + (d[i - s * VZ] ?? 99), 1.4 + (d[i - s * (VZ + 1)] ?? 99), 1.4 + (d[i - s * (VZ - 1)] ?? 99)); // points to the nearest ground that is held or for sale
    for (let i = 0; i < NV; i++) if (d[i]) { const t = Math.min(1, d[i] / 24); tint[i] = 128 * (1 - t * t * (3 - 2 * t)); } } // the rest greys over 6 m: with a sharp edge a small corner between two lots looks like the shadow of something
  const out = (x, z) => x < 0.5 || z < 0.5 || x > LX - 0.5 || z > LZ - 0.5 || !own[nearI(x, z)], put = (A, x, z) => A.push([clamp(x, 0.5, LX - 0.5), clamp(z, 0.5, LZ - 0.5)]);
  POSTS.length = PEGS.length = 0;
  for (const p of S.land) {
    for (let x = p.x0 + 1; x < p.x1; x += 3) { if (out(x, p.z0 - 1)) put(POSTS, x, p.z0); if (out(x, p.z1 + 1)) put(POSTS, x, p.z1); }
    for (let z = p.z0 + 1; z < p.z1; z += 3) { if (out(p.x0 - 1, z)) put(POSTS, p.x0, z); if (out(p.x1 + 1, z)) put(POSTS, p.x1, z); } }
  for (const o of S.offers) for (const x of [o.x0, o.x1]) for (const z of [o.z0, o.z1]) put(PEGS, x, z);
  ownDirty = true;
}
function genWorld() {
  const rnd = mulberry(S.seed), c = camp(), fromCamp = (x, z) => Math.hypot(x - c.x, z - c.z), ribs = [];
  DISC = discovery(); layZones(); INFO.clear();
  // Deposits are compact lenses with barren ground between them, so prospecting decides the season. d: depth of the middle. p: dollars a yard at the heart.
  // They lie over the whole valley, one to a square of it and none by the camp. How rich and how wide a lens is goes by the kind of ground it lies in.
  LENS.length = 0;
  { const x = PAY_X + 5 + rnd() * 4; LENS.push({ x, z: creekZ(x) + 6 + rnd() * 7, d: 0.7, rx: 2.4, rz: 2.4, ry: 0.8, p: 120 }); } // starter pay, showing colour at the surface
  for (let a = 0; a < 9; a++) for (let b = 0; b < 4; b++) { const u = rnd(), x = (a + rnd()) * LX / 9, z = 3 + (b + rnd()) * (LZ - 6) / 4, K = GEO[zoneAt(x, z).g], r = (1.6 + u * 1.4) * K.sr, l = { x, z, d: 0.7 + rnd() * 0.8, rx: r, rz: r * (0.7 + rnd() * 0.6), ry: 0.45 + rnd() * 0.35, p: (48 + rnd() * 56) * K.sp }; if (fromCamp(x, z) > 15) LENS.push(l); }
  for (let a = 0; a < 7; a++) for (let b = 0; b < 3; b++) { const r = 1.8 + rnd() * 1.8, x = (a + rnd()) * LX / 7, z = 3 + (b + rnd()) * (LZ - 6) / 3, l = { x, z, d: 2.3 + rnd(), rx: r, rz: r * (0.7 + rnd() * 0.6), ry: 0.55 + rnd() * 0.5, p: (220 + rnd() * 260) * GEO[zoneAt(x, z).g].dp }; if (fromCamp(x, z) > 15) LENS.push(l); }
  { // on every map the first tract holds three good shallow holes, the starter pay among them: work for a small crew until it has paid for a lot
    const R = mulberry(S.seed * 23 + 11), rich1 = LENS.filter(l => l.d < 1.6 && l.p * l.rx * l.rz * l.ry > 400 && l.x > DISC.x0 && l.x < DISC.x1 && l.z > DISC.z0 && l.z < DISC.z1 && Math.abs(l.z - creekZ(l.x)) > 4.5), small = claim().k === 'pocket';
    for (let k = 0; k < 400 && rich1.length < 3; k++) { const x = DISC.x0 + 3 + R() * (DISC.x1 - DISC.x0 - 6), z = DISC.z0 + 3 + R() * (DISC.z1 - DISC.z0 - 6), r = (small ? 1.6 : 2.3) + 0.4 * R(), u = R(); if (fromCamp(x, z) < 15 || Math.abs(z - creekZ(x)) < 8 || rich1.some(l => Math.hypot(l.x - x, l.z - z) < 9)) continue; const l = { x, z, d: 0.8 + 0.4 * u, rx: r, rz: r * (0.8 + 0.4 * R()), ry: 0.65, p: small ? 240 : 125 }; LENS.push(l); rich1.push(l); }
  }
  for (const l of LENS.slice(1)) if (l.d < 1.6 && Math.abs(l.z - creekZ(l.x)) > 3) LENS.push({ x: l.x, z: l.z + 0.3 * l.rz * Math.sign(creekZ(l.x) - l.z), d: 0.1, rx: 0.75 * l.rx, rz: 0.75 * l.rz, ry: 0.22, p: 5 + 0.1 * l.p }); // float: the frost and the rain bring a little gold up out of a shallow streak, and it creeps downhill. So the specks show where to look, a step or two below the best of it. A deep streak shows nothing
  strew(); layLenses();
  for (const s of ZONES) if (s.g === 5) for (let x = s.x - 9 + rnd() * 2; x < s.x + 9; x += 4.5 + rnd() * 3) ribs.push({ s, x, w: 0.75 + rnd() * 0.5, lean: (rnd() - 0.5) * 0.3, rich: 88 + rnd() * 88, top: 0.3 + rnd() * 0.6 });
  for (let ix = 0; ix <= NX; ix++) for (let iz = 0; iz <= NZ; iz++) {
    const x = ix * CS, z = iz * CS, i = vi(ix, iz);
    bare(i); dF[i] = rich[i] = pay[i] = 0; kind[i] = 0;
    const cd = Math.abs(z - creekZ(x)), low = BANK - Math.min(BANK, bankY(cd)); // low: how far the creek has cut this point down below its banks
    orig[i] = base[i] = hgt[i] = surfY(x, z); if (cd < 2.2) kind[i] = 5;
    dG[i] = Math.max(0.3, 1.5 + (fbm(x / 15, z / 15, 2) - 0.5) * 0.8 - low * 0.6); dB[i] = 3.8 + (fbm(x / 18, z / 18, 3) - 0.5) * 1.4 - low; // bedrock does not dip under the creek
    const s = Math.max(0, fbm(x / 7, z / 7, 5) - 0.42) / 0.58; pay[i] = s * s * clamp((fromCamp(x, z) - 12) / 4, 0, 1); // the paystreak on bedrock comes in patches
    pay[i] = Math.max(pay[i], 0.6 * clamp(1 - cd / 3.5, 0, 1) * (0.3 + 0.7 * fbm(x / 6, z / 6, 31)) * clamp((x - 30) / 12, 0, 1)); // and it runs under the creek, where the water has sorted it
    const Z = zoneAt(x, z), gk = GEO[Z.g].k; geo[i] = Z.g;
    if (gk === 'frost') { const th = (0.6 + 0.6 * fbm(x / 9, z / 9, 21)) * Z.e; if (th > 0.05) { kind[i] = 1; dF[i] = th; dG[i] = th + 1.2; } } // the frost thins out to the lines of its zone
    else if (gk === 'reef') for (const r of ribs) if (r.s === Z.s) { // a reef: a rib of gold-bearing quartz across the zone, from just under the grass to bedrock, with gold banked against its upstream (west) side
      const dx = x - (r.x + r.lean * (z - r.s.z) + 0.6 * Math.sin(z * 0.35 + r.x));
      if (Math.abs(dx) < r.w / 2) { kind[i] = 2; dF[i] = r.top; rich[i] = r.rich; } else if (dx < 0 && dx > -r.w / 2 - 1.5 && !kind[i]) kind[i] = 4;
    }
    rock[i] = orig[i] - dB[i] - 0.75;
  }
  layBones(); for (let i = 0; i < NV; i++) gsurf[i] = surfGold(i);
  for (let i = 0; i < NV; i++) if (gsurf[i] > 1.5) for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) { const j = i + a * VZ + c; if (gsurf[j] < 1.5) gsurf[j] = -1; } // -1: no gold, but some in the next point. There no snow lies
  stake();
  // the creek: water in at the east edge, let run until it stands as it will
  wat.fill(0); cov.fill(0); trod.fill(0); torn.fill(0); damp.fill(0); wetBox(); SRC.length = 0;
  for (let ix = 0; ix <= NX; ix++) for (let iz = 0; iz <= NZ; iz++) if (Math.abs(iz * CS - creekZ(ix * CS)) < 1.5) { addWater(ix, iz, 0.17); if (ix === NX) SRC.push(vi(ix, iz)); }
  wqx.fill(0); wqz.fill(0); flow(2400); plant(); sow(); landDirty = true;
}
// ---------- the forest, and the land round the map. Trees are there to look at and to knock down: a machine goes through them as if they were grass, and one whose roots are dug out or buried falls too.
// Nothing about them is saved: a tree stands where the ground at its foot has never been dug, buried or driven on.
const TREES = [], ROUND = 100, hillY = (x, z) => { const d = Math.max(0, -z, z - LZ), e = Math.max(0, -x, x - LX); return surfY(x, z) + (d * d / (d + 30) + 0.4 * e * e / (e + 60) * clamp((Math.abs(z - creekZ(x)) - 5) / 20, 0, 1)) * (0.14 + 0.3 * fbm(x / 35, z / 35, 51)); }; // ROUND: how far the land goes on past the map, m
const rooted = t => { const i = nearI(t.x, t.z); return !t.in || base[i] > orig[i] - 0.15 && fill[i] < 0.35 && !trod[i] && !underPlant(t.x, t.z); };
const underPlant = (x, z) => { const on = (p, a1) => { const dx = x - p.x, dz = z - p.z, c = Math.cos(p.yaw), s = Math.sin(p.yaw), a = dx * c + dz * s, b = Math.abs(dz * c - dx * s); return p.on && a > -2.6 && a < a1 && b < (a < 2.6 ? 2.6 : 1.3); }; return S.up.sluice && on(SL, 13) || BELTS.some(b => on(b, 13)) || S.built.some(b => b.hl && Math.abs(b.yaw ? z - b.z : x - b.x) < b.hl + 0.5 && Math.abs(b.yaw ? x - b.x : z - b.z) < b.hw + 1.5); }; // the sluice and the belts are set up on cleared ground
function plant() {
  TREES.length = 0; TREES.fresh = true; TREES.lit = false; const rnd = mulberry(S.seed ^ 0x7ee5), c = camp();
  for (let k = 0; k < 5200; k++) {
    const x = -ROUND + 4 + rnd() * (LX + 2 * ROUND - 8), z = -ROUND + 4 + rnd() * (LZ + 2 * ROUND - 8), r = rnd(), s = rnd(), a = rnd() * 6.283, here = x > 1 && z > 1 && x < LX - 1 && z < LZ - 1, wood = fbm(x / 16, z / 16, 41), cd = Math.abs(z - creekZ(x));
    if (cd < 4.5 || !here && x > -4 && z > -4 && x < LX + 4 && z < LZ + 4 || Math.hypot(x - c.x, z - c.z) < 15 || r > (here ? (wood - 0.46) * 2.2 : 0.2 + (wood - 0.35) * 2.4) || here && kind[nearI(x, z)]) continue;
    const soft = fbm(x / 11, z / 11, 43) + (cd < 12 ? 0.12 : 0) > 0.62; TREES.push({ x, z, y: here ? groundAt(x, z) : hillY(x, z) - 0.05, in: here, soft, h: (soft ? 2.6 : 2.9) + 2.4 * s, a, c: rnd(), tip: 0, w: 0, t: 0 });
  }
  TREES.sort((p, q) => q.in - p.in); TREES.n = TREES.filter(t => t.in).length; // those on the map first: only they can fall
}
function tickTrees() { // every screen fells its own
  for (let k = 0; k < TREES.n; k++) {
    const t = TREES[k]; if (t.t > 6) continue;
    if (t.t) { // falling, then lying a while before it is gone
      if (t.tip < t.end) { t.w += 4 * Math.sin(t.tip + 0.08) * DT; t.tip += t.w * DT; if (t.tip >= t.end) { t.tip = t.end; const c = Math.cos(t.a), s = Math.sin(t.a); sfx('slam', null, 150); for (let n = 0; n < 14 && parts.length < 300; n++) { const q = rand(0.3, 1) * t.h, x = t.x + c * q, z = t.z + s * q; fling([x, groundAt(x, z) + 0.3, z], [rand(-1, 1), rand(0.5, 2), rand(-1, 1)], rand(0.5, 1), leaf(t), 3, rand(0.03, 0.06)); } } } else t.t += DT;
      continue;
    }
    if (!TREES.fresh && (beat + k) % 6) continue;
    let by = null; for (const v of VEHS) { const dx = t.x - v.x, dz = t.z - v.z, c = Math.cos(v.yaw), s = Math.sin(v.yaw), a = dx * c + dz * s, b = dz * c - dx * s; if (Math.abs(b) < v.hw + 0.25 && a > -v.hl && a < v.hl + (v.kind === 'dozer' ? 1.1 : 0.4)) { by = v; break; } }
    if (!by && rooted(t) && !inside(t.x, t.z, 0.6) && !pub[nearI(t.x, t.z)]) continue; // the county clears its ground
    if (TREES.fresh) { t.t = 9; continue; }
    if (by) { t.a = by.yaw + (by.moved < 0 ? Math.PI : 0) + rand(-0.4, 0.4); trod[nearI(t.x, t.z)] ||= 1; sfx('crunch', null, 80); }
    t.t = 0.01; t.w = by ? 1 + 0.3 * Math.abs(by.moved || 0) : 0.3; t.end = clamp(Math.PI / 2 - Math.atan2(groundAt(t.x + Math.cos(t.a) * t.h, t.z + Math.sin(t.a) * t.h) - groundAt(t.x, t.z), t.h), 0.8, 2.4); // it comes down along the ground it falls on
  }
  TREES.fresh = false;
}
// The undergrowth: tufts of grass, bushes and stones, one or none to a square of SOD metres. It is there to look at: tracks press it flat, and it goes with the sod it stands on.
const SCRUB = [], SOD = 1.25;
const onBar = (x, z) => { const a = Math.sin(x / 13 + S.seed % 7), b = Math.sin(x / 5.3 + S.seed % 5), d = z - creekZ(x); return Math.abs(d) < 2.6 + 1.7 * clamp(-Math.sign(d) * (3 * a / 169 + 1.6 * b / 28.1) / 0.05, 0, 1); }; // the gravel along the creek, as the shader draws it in shore()
function sow() {
  SCRUB.length = 0; const rnd = mulberry(S.seed ^ 0x5cab), c = camp();
  for (let a = -24; a < LX + 24; a += SOD) for (let b = -24; b < LZ + 24; b += SOD) {
    const x = a + rnd() * SOD, z = b + rnd() * SOD, r = rnd(), s = rnd(), t = rnd(), here = x > 0.5 && z > 0.5 && x < LX - 0.5 && z < LZ - 0.5, cd = Math.abs(z - creekZ(x)); if (cd < 2.6 || !here && x > -1 && z > -1 && x < LX + 1 && z < LZ + 1) continue;
    const lush = fbm(x / 6, z / 6, 61) + (cd < 6 ? 0.08 : 0), bar = onBar(x, z), log = here ? kind[nearI(x, z)] ? 0 : s : 0, k = r > 0.975 || cd < 4 && r > 0.88 || bar && r > 0.6 ? 3 : bar ? -1 : r < 0.05 && log > 0.6 && fbm(x / 16, z / 16, 41) > 0.42 && Math.hypot(x - c.x, z - c.z) > 9 && !SCRUB.some(t => t.k > 3 && Math.hypot(x - t.x, z - t.z) < 1.8) ? log > 0.78 ? 4 : 5 : r < 0.05 && fbm(x / 15, z / 15, 63) > 0.52 && Math.hypot(x - c.x, z - c.z) > 6 ? 2 : r - 0.05 < (lush - 0.36) * 1.9 ? (s > 0.93 ? 1 : 0) : -1; // 0 grass, 1 grass in flower, 2 a bush, 3 a stone, 4 a fallen log, 5 a stump
    if (k >= 0) SCRUB.push({ x, z, k, y: here ? 0 : hillY(x, z), i: here ? nearI(x, z) : -1, s: (0.75 + 0.5 * s) * (cd < 4.8 && k < 2 ? 1.5 : 1), a: t * 6.283, c: t });
  }
  for (const f of FALLS) for (const [q, side, r] of [[-1.5, -1, 0.3], [-0.8, -1, 0.42], [-0.1, -1, 0.5], [0.6, -1, 0.44], [1.3, -1, 0.3], [-1.6, 1, 0.34], [-0.7, 1, 0.5], [0.1, 1, 0.4], [0.8, 1, 0.46], [1.5, 1, 0.28], [-1.5, 0.35, 0.36], [-1.1, -0.45, 0.42], [0.8, -0.3, 0.34], [0.9, 0.5, 0.3]]) { const x = f + q + 0.3 * rnd(), z = creekZ(x) + side * (2.05 + 0.4 * rnd()), t = rnd(); SCRUB.push({ x, z, k: 3, y: 0, i: nearI(x, z), s: 1, a: t * 6.283, c: t, r: r * (0.85 + 0.3 * rnd()) }); } // the falls run between stones, and a few stand in the stream
}
// ---------- the almanac. From the third season on every year is different, and the winter catalog says what the next one brings. Each kind gives something and asks for another way of working. Three years running are never alike.
// q: the share of the creek that comes down. wt: how far the ground water stands off its usual level, m. seep: how much faster it comes into a hole. storms: when they begin, as shares of the season still to go (none: one, about the middle). bars: how rich the gold is that a storm leaves. price: what gold fetches. hands: the drivers who come for the common wage; each one past them wants four times as much.
const YEARS = {
  fair: { n: 'A fair year', give: '', ask: '' },
  dry: { n: 'A dry year', t: 'dry year', q: 0.35, wt: -0.8, storms: [], give: 'The ground water lies 80 cm lower, so a cut stays dry on the way down to the bedrock. No storm comes.', ask: 'The creek is so low that a Sluice Box runs dry half the time. A low dam across the falls beside it lifts the water to its head again. A Wash Plant pumps its own water and does not mind.' },
  wet: { n: 'A wet year', t: 'wet year', q: 1.3, seep: 2, storms: [0.72, 0.3], bars: 3, give: 'Two storms come, and the gold they leave along the creek is three times as rich as in other years.', ask: 'Holes fill twice as fast. Have a pump at a deep cut.' },
  rail: { n: 'A railroad year', t: 'railroad', rail: 1, give: 'A railroad comes through the valley and buys clean gravel for its track, $8 a yard. Broken rock will do too.', ask: 'Tip it on the yard the railroad stakes on your ground. Dirt in the load pays nothing, so push the topsoil aside first. Tailings are clean gravel. Gravel with good gold in it is worth more in the sluice.' },
  rush: { n: 'A gold rush upriver', t: 'gold rush', price: 1.25, hands: 2, give: 'Gold sells for a quarter more.', ask: 'Drivers are scarce. Two still come for the common wage, and each one after them wants four times as much. Bigger machines, belts and your own hands do the rest.' },
};
let yearAt = '', yearIs = null; // a test sets YEAR
let YEAR = null;
function yearOf(n) { const K = Object.keys(YEARS).slice(1), deal = b => { const r = mulberry(S.seed * 13 + b * 401), a = K.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }; if (n < 3) return 'fair'; const b = Math.floor((n - 3) / K.length), a = deal(b); if (b && deal(b - 1).pop() === a[0]) [a[0], a[1]] = [a[1], a[0]]; return a[(n - 3) % K.length]; }
function year() { const k = S.seed + '/' + S.season; if (k !== yearAt) { yearAt = k; yearIs = YEARS[yearOf(S.season)]; waterTable(); } return YEAR ? YEARS[YEAR] : testing ? YEARS.fair : yearIs; }
const wageOf = v => { const h = year().hands; return v.rest ? 0 : WAGE * (h && VEHS.filter(q => q.hand).indexOf(v) >= h ? 4 : 1); }, wageNext = () => { const h = year().hands; return WAGE * (h && VEHS.filter(q => q.hand).length >= h ? 4 : 1); }; // what a driver at work costs, and what the next one would, dollars a minute

// ---------- the storm. Once a season, somewhere in the middle of it, rain comes up the valley. The creek and every pond rise, and low cuts beside them flood. The game gives half a minute's warning.
// When the creek is down again it has left fresh gold on the gravel along its banks. The time of it comes from the seed, so every screen reckons the same storm.
// ponytail: rain falls only on water that stands already, and makes no mud on the open ground. Rain on every point of the claim would cost ten times what the creek does.
const STORM = 45, RISE = 0.3, storm = { at: null }; // STORM: how long it rains, s. RISE: metres of rain on standing water. at: a test sets the time here, on the season's clock
const stormAts = () => { const r = mulberry(S.seed * 31 + S.season * 313)(); return storm.at !== null ? [storm.at] : (testing && !YEAR ? [] : year().storms || [0.4]).map(f => SEASON_LEN * (f + (year().storms ? 0.08 : 0.25) * r)); }; // the clock at which each storm of the season begins
const stormN = () => { const A = stormAts(); return A.length > 1 && S.t < A[1] + 35 ? 1 : 0; }, stormAge = () => (stormAts()[stormN()] ?? -1e9) - S.t; // which of them is on or comes next, and the seconds since it began
const stormK = () => { const a = stormAge(); return clamp(Math.min(a / 6, (STORM - a) / 12), 0, 1); }, siltK = () => { const a = stormAge(); return clamp(Math.min(a / 20, (STORM + 70 - a) / 60), 0, 1); }; // how hard it rains, and how brown the water runs
function tickStorm() {
  const a = stormAge(), k = stormK(), n = 2 * stormN(); // S.storm: 1 once the storm is announced, 2 when it has left its gold, and 3 and 4 for a second one
  if (S.storm <= n && a > -30 && a < 0) { S.storm = n + 1; toast('<b>A storm is coming up the valley.</b> The creek will rise in half a minute, and a low cut beside it floods. When it goes down again it leaves fresh gold at its edge.', 8000); sfx('horn'); }
  if (k && beat % 10 === 0) for (let ix = Math.max(2, wb[0]); ix <= wb[1]; ix++) for (let iz = Math.max(0, wlo[ix]), i = ix * VZ + iz; iz <= whi[ix]; iz++, i++) if (wat[i] > 0.02) wat[i] += RISE / (STORM - 9) * k * 10 * DT;
  if (S.storm === n + 1 && a > STORM + 40) { S.storm = n + 2; if (bars()) toast('<b>The creek is going down.</b> It has left fresh gold on the gravel at its edge. Look for the specks along the water.', 7000, 1, 1); }
}
// Up to five thin bars of gravel with gold in it, at the edge of the water on the inside of the bends, on ground of your own that nobody has worked. Returns how many.
function bars() {
  let n = 0; for (let x = 5 + rand(0, 6); x < LX - 3 && n < 5; x += rand(4, 9)) {
    const side = Math.sign(creekZ(x - 3) + creekZ(x + 3) - 2 * creekZ(x)) || 1; let d = 1; while (d < 6 && wat[nearI(x, creekZ(x) + side * d)] > 0.01) d += CS;
    const z = creekZ(x) + side * (d + 0.6), i = nearI(x, z); if (d >= 6 || !own[i] || fill[i] > 0.05 || base[i] < orig[i] - 0.1 || underPlant(x, z)) continue;
    const cx = Math.round(x / CS), cz = Math.round(z / CS), pts = []; let w = 0; for (let a = -5; a <= 5; a++) for (let b = -3; b <= 3; b++) { const q = 1 - (a / 5.5) ** 2 - (b / 3.5) ** 2; if (q > 0) { pts.push([cx + a, cz + b, q]); w += q; } }
    const pay = rand(25, 60) * (year().bars || 1); for (const [ix, iz, q] of pts) lay(ix, iz, 0.08 * q, pay * q / w, 0, 0.07 * q); n++;
  }
  return n;
}
// ---------- boulders. Big rocks on the open ground, each one a body in the physics world, so one rolls down a slope and into a hole dug beside it. A machine shoves a boulder up to the size it has the weight for and
// stops against a bigger one. An excavator lifts one in its bucket, a truck carries it, and a breaker or a charge splits it to rubble. Floods drop gold behind big rocks, so over half of them lie on a pocket.
// ponytail: hired drivers shove any of them.
const STONES = [], stoneV = q => 3.2 * q.r ** 3, SHAPES = [[1, 0.85, 1.1], [1.15, 0.8, 0.95], [0.95, 1, 1.05]], // r: half its width, m, and 0 once it is split. stoneV: its volume, m3
  SHOVE = { dozer: 1.1, loader: 0.85, ex: 0.6, scraper: 0.6, truck: 0.5 }, LIFT = 0.75, NOSE = { dozer: 0.65, loader: 0.9 }; // the biggest boulder each kind of machine shoves, and an excavator lifts, for its scale. NOSE: how far a blade or a bucket stands ahead of the tracks
function clearStones() { for (const q of STONES) { if (q.b) world.removeRigidBody(q.b); q.b = null; q.r = 0; } STONES.length = 0; } // r 0: a bucket that still holds one finds it gone
function strew() {
  clearStones(); const rnd = mulberry(S.seed ^ 0xb01d), c = camp();
  for (let k = 0; k < 400 && STONES.length < 26; k++) {
    const x = 3 + rnd() * (LX - 6), z = 3 + rnd() * (LZ - 6), u = rnd(), a = rnd() * 3.1416, g = rnd(), r = 0.5 + 0.75 * u * u;
    if (Math.abs(z - creekZ(x)) < 5 || Math.hypot(x - c.x, z - c.z) < 9 || STONES.some(q => Math.hypot(q.x - x, q.z - z) < 7)) continue;
    STONES.push({ x, y: surfY(x, z) + 0.8 * r, z, r, q: { x: 0, y: Math.sin(a), z: 0, w: Math.cos(a) }, b: null, held: false, hp: 1, mv: false });
    if (g < 0.6) LENS.push({ x, z, d: 0.2, rx: 0.9 * r, rz: 0.9 * r, ry: 0.5 + 0.4 * r, p: 45 + g * 75 });
  }
}
// Boulders hold back water: for flow() the ground stands as high as the boulder on it. They leave gaps, so a row of them leaks until dirt is packed between.
function overStones(f) {
  const I = [], H = [];
  for (const q of STONES) {
    if (!q.r || q.held || q.bone) continue; const R = 0.85 * q.r, x0 = Math.ceil((q.x - R) / CS), x1 = Math.floor((q.x + R) / CS), z0 = Math.ceil((q.z - R) / CS), z1 = Math.floor((q.z + R) / CS);
    if (x1 < wb[0] - 1 || x0 > wb[1] + 1 || z1 < wb[2] - 1 || z0 > wb[3] + 1 || x0 < 0 || x1 > NX || z0 < 0 || z1 > NZ) continue;
    for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) { const d = R * R - (ix * CS - q.x) ** 2 - (iz * CS - q.z) ** 2, i = vi(ix, iz), h = q.y + 0.8 * Math.sqrt(Math.max(0, d)); if (d > 0 && h > hgt[i]) { I.push(i); H.push(hgt[i]); hgt[i] = h; } }
  }
  f(); for (let k = I.length; k--;) hgt[I[k]] = H[k];
}
// ---------- the mammoth. Five pieces of one lie in the first tract, one to two metres down, clear of the starter pay and the camp. A sample within HEAR metres of a piece brings up bone chips, and a ring on the ground shows how far off
// the nearest piece is: it lies where the rings cross. An excavator lifts a piece as it does a boulder. Brought to the tent it goes on a stand that stays, and the museum pays. Nothing breaks a piece, and none can be lost.
const BONES = [], HEAR = 7, BONE_PAY = 400, BONE_ALL = 1500, BONE_N = ['tusk', 'other tusk', 'skull', 'rib cage', 'leg bone'], bits = n => { let c = 0; for (; n; n &= n - 1) c++; return c; };
function layBones() {
  const rnd = mulberry(S.seed ^ 0xb0e5), c = camp(), p = LENS[0], D = DISC, off = (a, x, z) => Math.hypot(a.x - x, a.z - z), h = { x: c.x - 3, z: c.z + 5 }, free = (x, z, m) => off(h, x, z) > 11 && x > D.x0 + m && x < D.x1 - m && z > D.z0 + m && z < D.z1 - m && Math.abs(z - creekZ(x)) > 5.5; let b = null; BONES.length = 0;
  for (let n = 0; n < 300; n++) { const x = lerp(D.x0, D.x1, rnd()), z = lerp(D.z0, D.z1, rnd()), w = Math.min(12, off(p, x, z)) + Math.min(17, off(h, x, z)) + (kind[nearI(x, z)] === 1 ? 6 : 0); if (free(x, z, 4) && (!b || w > b.w)) b = { x, z, w }; } b ||= { x: (D.x0 + D.x1) / 2, z: (D.z0 + D.z1) / 2 };
  for (let k = 0; k < 5; k++) for (let n = 0; n < 200; n++) { const a = rnd() * 6.283, r = 1 + 7 * rnd(), x = clamp(b.x + r * Math.cos(a), D.x0 + 1.2, D.x1 - 1.2), z = clamp(b.z + r * Math.sin(a), D.z0 + 1.2, D.z1 - 1.2); if (n < 199 && (!free(x, z, 1.2) || off(p, x, z) < 5 || BONES.some(q => off(q, x, z) < 3.5))) continue; BONES.push({ x, z, d: 1.1 + 0.9 * rnd(), a: rnd() * 3.14 }); break; }
}
const boneHome = () => S.mam.at ? { x: S.mam.at[0], z: S.mam.at[1] } : TENT.x ? TENT : camp();
function tickBones() {
  const M = S.mam, H = boneHome();
  BONES.forEach((b, k) => { const y = orig[nearI(b.x, b.z)] - b.d, h = hgt[nearI(b.x, b.z)]; if (M.up >> k & 1 || h > y + 0.3) return; M.up |= 1 << k; STONES.push({ x: b.x, y: Math.max(y, h) + 0.4, z: b.z, r: 0.5, q: { x: 0, y: Math.sin(b.a), z: 0, w: Math.cos(b.a) }, b: null, held: false, hp: 1, mv: true, bone: k + 1 });
    toast(bits(M.up) > 1 ? '<b>The ' + BONE_N[k] + ' of the mammoth!</b> Bring it to ' + (M.at ? 'its stand.' : 'your tent.') : '<b>The ' + BONE_N[k] + ' of a mammoth!</b> An excavator with an empty bucket lifts it: left click on it. A truck can carry it, and a dozer pushes it. Bring it to your tent. The museum pays <b>' + money(BONE_PAY) + '</b> for each of the five pieces and <b>' + money(BONE_ALL) + '</b> more for the whole animal.', 9000, 1); sfx('nugget'); puff(b.x, h + 0.3, b.z, 14, [0.93, 0.88, 0.76], 2, 0.8); });
  for (const q of STONES) if (q.bone && q.r && !q.held && Math.hypot(q.x - H.x, q.z - H.z) < 6) takeBone(q);
}
function takeBone(q) {
  const M = S.mam, k = q.bone - 1; if (q.b) world.removeRigidBody(q.b); q.b = null; q.r = 0; q.held = false; q.mv = true; if (M.got >> k & 1) return; M.got |= 1 << k; const n = bits(M.got), pay = BONE_PAY + (n === 5 ? BONE_ALL : 0); S.cash += pay;
  if (!M.at) { const H = boneHome(); let b = null; for (let a = 0; a < 6.28; a += 0.2) for (const r of [6.2, 7.5]) { const x = H.x + r * Math.cos(a), z = H.z + r * Math.sin(a), y = groundAt(x, z); if (x < 3 || z < 3 || x > LX - 3 || z > LZ - 3) continue; const w = Math.hypot(x - q.x, z - q.z) + 8 * Math.max(...[-1.8, 0, 1.8].flatMap(u => [-1, 1].map(v => Math.abs(groundAt(x + u, z + v) - y)))) + (wat[nearI(x, z)] > 0 || inHop(x, z, 8) || [TREES, STONES, VEHS].some(L => L.some(o => o.r !== 0 && Math.hypot(o.x - x, o.z - z) < 3)) || S.built.some(o => jobFar(o, { x, z }) < 3) ? 50 : 0); if (!b || w < b.w) b = { x, z, w }; } M.at = [+b.x.toFixed(2), +b.z.toFixed(2), 0.2]; }
  floater(M.at[0], groundAt(M.at[0], M.at[1]) + 2.6, M.at[1], '+' + money(pay), '#8fc45a', 22); sfx('nugget');
  toast(n < 5 ? '<b>The museum pays ' + money(pay) + ' for the ' + BONE_N[k] + '.</b> It stands by your tent now, ' + n + ' of 5. The rest of the animal lies close to where you found it.' : '<b>The mammoth is whole.</b> The museum pays <b>' + money(pay) + '</b>, and it stays on your claim for good.', 8000, 1);
}
const listed = L => L.length > 2 ? L.slice(0, -1).join(', ') + ' and ' + L[L.length - 1] : L.join(' and ');
const boneFt = f => { const b = BONES[f.b[0]], i = nearI(b.x, b.z); return Math.max(1, Math.round(3.28 * (hgt[i] - orig[i] + b.d))); }; // the feet of ground that still lie on the piece a ring is about
const boneTxt = f => (f.b[1] < 1 ? 'a bone lies here, ' : 'a bone lies on the ring, ') + boneFt(f) + ' feet down';
const boneNear = (x, z) => { const last = S.flags.findLast(f => f.b && !(S.mam.up >> f.b[0] & 1)); return BONES.map((b, k) => [k, Math.hypot(b.x - x, b.z - z)]).filter(([k, d]) => d < HEAR && !(S.mam.up >> k & 1)).sort((a, b) => (last && (b[0] === last.b[0]) - (a[0] === last.b[0])) || a[1] - b[1])[0]; }; // the piece of the last ring, as long as it is in hearing, or the rings of two pieces would cross where nothing lies
let HULLP = null;
function tickStones() {
  HULLP ||= [0, 1, 2].map(k => chop(rockMesh()[0], k)); /* the shape that is drawn */ const now = beat % 30 === 0;
  STONES.forEach((q, k) => {
    if (!q.r) return;
    if (!q.b) {
      q.b = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(q.x, q.y, q.z).setRotation(q.q).setLinearDamping(1.2).setAngularDamping(3));
      world.createCollider((q.bone ? R.ColliderDesc.cuboid(0.6, 0.22, 0.32) : R.ColliderDesc.convexHull(Float32Array.from(HULLP[k % 3], (h, j) => h * q.r * SHAPES[k % 3][j % 3]))).setDensity(2.5).setFriction(0.9).setRestitution(0.05).setCollisionGroups(0x0004ffff), q.b);
    }
    if (q.held && !VEHS.some(v => v.held === q)) letGo(q);
    if (now) {
      if (underPlant(q.x, q.z)) { const d = q.z > creekZ(q.x) ? 0.5 : -0.5; let z = q.z; for (let n = 0; n < 30 && underPlant(q.x, z); n++) z = clamp(z + d, 1, LZ - 1); q.b.setTranslation({ x: q.x, y: groundAt(q.x, z) + q.r, z }, true); } // the plant is set up on cleared ground
      if (!q.bone && Math.hypot(q.x - ME.x, q.z - ME.z) < 6 && !ME.veh && !S.step) tipOnce('stone', '<b>Boulders.</b> Floods drop gold behind big rocks, so look under one. An <b>excavator</b> lifts it and a <b>dozer</b> shoves it. With a shovel, dig the ground out from beside it and it rolls into the hole.');
    }
    if (q.b.isSleeping()) return;
    const p = q.b.translation(), g = groundAt(p.x, p.z); if (!q.held && p.y < g + 0.2 * q.r) { const v = q.b.linvel(); p.y = Math.min(g + 0.6 * q.r, p.y + 0.06); q.b.setTranslation(p, true); if (v.y < 0) q.b.setLinvel({ x: v.x, y: 0, z: v.z }, true); } // dirt heaped on it does not bury it
    q.x = p.x; q.y = p.y; q.z = p.z; q.q = q.b.rotation(); q.mv = true;
  });
}
// What a machine that moves at sp would meet: 0 for nothing, up to 1 for a boulder it can shove, over 1 for one that stops it.
let stoneLat = 0; // how far off its middle the machine meets the boulder that stopped it, from -1 to 1, + to its right
function stoneAt(v, x, z, yaw, sp) {
  let m = 0; const c = Math.cos(yaw), s = Math.sin(yaw);
  for (const q of STONES) {
    if (!q.r || q.held || Math.abs(q.x - x) + Math.abs(q.z - z) > 12) continue; const dx = q.x - x, dz = q.z - z, a = (dx * c + dz * s) * Math.sign(sp);
    if (a > 0 && a < v.hl + (sp > 0 && NOSE[v.kind] || 0) + 0.12 + 1.25 * q.r && Math.abs(dz * c - dx * s) < v.hw + 0.2 + 0.7 * q.r && Math.abs(q.y - v.y) < 0.9 * v.s + 0.5 * q.r) { const w = (q.bone ? 0.25 : q.r) / (SHOVE[v.kind] || 0.4) / v.s; if (w > m) { m = w; stoneLat = (dz * c - dx * s) / (v.hw + 0.2 + 0.7 * q.r); } }
  }
  return m;
}
function letGo(q) { q.held = false; if (q.b) { q.b.setBodyType(R.RigidBodyType.Dynamic, true); q.b.setLinvel({ x: 0, y: -0.5, z: 0 }, true); } }
function crownAt(q, x, z) { const t = q.b ? q.b.collider(0).castRay(new R.Ray({ x, y: q.y + 2 * q.r, z }, { x: 0, y: -1, z: 0 }), 4 * q.r, true) : -1; return q.y + (t > 0 ? 2 * q.r - t : 0.5 * q.r); } // how high the rock of a boulder stands there
function strike(x, y, z) { sfx('slam', 0, 166); if (S.time % 0.166 < DT) { puff(x, y, z, 5, ROCKS[2], 2.4, 0.45, 7, 0.05); dust(x, y + 0.1, z, 0.22); } } // one blow of the rock breaker: chips and rock dust
function split(q) { // to rubble: a part of it flies, and the rest lies where it stood
  if (q.bone) { q.hp = 1; return; } // no hammer and no powder harms a bone
  const L = { v: stoneV(q), g: 0, r: stoneV(q), s: 0 }, { x, y, z, r } = q; if (q.b) world.removeRigidBody(q.b); q.b = null; q.r = 0; q.held = false; q.mv = true;
  for (let n = 0; n < 40 && L.v > BV; n++) { const [g] = ballOf(L), a = rand(0, 6.283), d = rand(0, 0.7) * r; spawnBall(clamp(x + Math.cos(a) * d, 0.3, LX - 0.3), Math.max(y, groundAt(x, z)) + rand(0, r), clamp(z + Math.sin(a) * d, 0.3, LZ - 0.3), Math.cos(a) * rand(0.5, 2), rand(1, 3), Math.sin(a) * rand(0.5, 2), g, 1); }
  spill(x, z, L); puff(x, y, z, 24, ROCKS[1], 3, 0.7); sfx('slam');
}
let leafK = [0, 0];
const leaf = t => { const [f] = leafK, g = t.soft ? [lerp(0.40, 0.84, f), lerp(0.50, 0.62, f), lerp(0.22, 0.16, f)] : [0.17 + 0.07 * t.c + 0.05 * f, 0.32, 0.19 - 0.05 * t.c]; return g.map(v => v * (0.85 + 0.3 * t.c)); };
function typeAt(i, d) {
  const k = kind[i]; if (d >= dB[i] + 0.75 - 1e-4) return T_BEDROCK; if (d >= dB[i]) return T_FRAC;
  if (k === 1 && d < dF[i]) return T_FROST; if (k === 2 && d >= dF[i]) return T_REEF;
  return d < 0.5 && k !== 5 ? T_SOIL : d < dG[i] ? T_GRAVEL : T_HARDPAN;
}
const LAT = []; // the streaks that reach into each square of 4 m, so that a point of ground looks at a few and not at all of them
function layLenses() { for (let a = 0; a < 31; a++) for (let b = 0; b < 17; b++) LAT[a * 17 + b] = LENS.filter(l => l.x + l.rx >= a * 4 && l.x - l.rx <= a * 4 + 4 && l.z + l.rz >= b * 4 && l.z - l.rz <= b * 4 + 4); }
// Gold in undug ground, dollars a yard, at depth d under the first surface of column i.
function dens(i, d) {
  const t = typeAt(i, d); if (t === T_PAD || t === T_BEDROCK) return 0;
  const ix = (i / VZ) | 0, iz = i - ix * VZ, x = ix * CS, z = iz * CS, k = kind[i], hk = iz + 977 * ((d * 4) | 0);
  if (t === T_REEF) return rich[i] * (0.4 + 1.2 * hash(ix, hk, 11));
  let g = BG[t];
  for (const b of LAT[((x / 4) | 0) * 17 + ((z / 4) | 0)]) { const dx = (x - b.x) / b.rx; if (dx > 1 || dx < -1) continue; const dz = (z - b.z) / b.rz, dy = (d - b.d) / b.ry, q = dx * dx + dz * dz + dy * dy; if (q < 1) g += b.p * Math.pow(1 - q, 1.5); }
  const db = d - dB[i]; if (db > -0.75 && db < 0.75) g += 920 * GEO[geo[i]].dp * pay[i] * (1 - Math.abs(db) / 0.95);
  g *= 0.55 + 0.9 * hash(ix, hk, 3); // patchy, even inside a lens
  if (k === 1) g = t === T_FROST ? g * 0.2 : d < dF[i] + 1.2 ? g * 3 + 56 * (0.5 + hash(ix, hk, 9)) : g; // under the frost, the widest and richest gravel on the claim
  if (k === 4) g = g * 2 + 20 * hash(ix, hk, 12);
  return g;
}
const depthOf = i => orig[i] - base[i];
// What lies on top of a column: its kind of ground.
function topType(i) { return fill[i] > 0.02 ? SKINS[skin[i]] : typeAt(i, depthOf(i) + 1e-3); }
function surfGold(i) { if (fill[i] <= 0.02) return dens(i, depthOf(i) + 0.06); const p = LY[i * 8] > CRUST ? i * 8 : LY[i * 8 + 4] > CRUST ? i * 8 + 4 : -1; return (p < 0 ? fgold[i] / fill[i] : LY[p + 1] / LY[p]) * YDV / CELL; }
const stuff = (h, r, s) => r > h * 0.5 ? 2 : r + s > h * 0.5 ? 1 : 0; // what a height h with r of rock and s of gravel in it is taken for
const torn = new Uint8Array(NV); // where the sod is gone: dug, buried or scraped, and so brown until grass has grown over it, two winters on. To look at only
function bare(i) { cov[i] = fill[i] = fgold[i] = frock[i] = fgrav[i] = skin[i] = 0; for (let p = i * 8, e = p + 8; p < e; p++) LY[p] = 0; } // no loose ground on column i
function seeSkin(i) {
  let left = CRUST, r = 0, s = 0, bh = fill[i], br = frock[i], bs = fgrav[i];
  for (let p = i * 8, e = p + 8; p < e && left > 0 && LY[p] > 0; p += 4) { const h = LY[p], k = Math.min(left, h) / h; r += LY[p + 2] * k; s += LY[p + 3] * k; left -= h * k; bh -= h; br -= LY[p + 2]; bs -= LY[p + 3]; }
  if (left > 0 && bh > 1e-6) { const k = Math.min(left, bh) / bh; r += br * k; s += bs * k; left -= bh * k; }
  skin[i] = stuff(CRUST - left, r, s);
}
// Height of the ground at a point, on the same triangles Rapier makes of the grid: each cell is split from (ix+1, iz) to (ix, iz+1).
function groundAt(x, z) {
  const gx = clamp(x / CS, 0, NX - 1e-4), gz = clamp(z / CS, 0, NZ - 1e-4), ix = gx | 0, iz = gz | 0, fx = gx - ix, fz = gz - iz, i = vi(ix, iz);
  const a = topY(i), b = topY(i + VZ), c = topY(i + 1), d = topY(i + VZ + 1);
  return fx + fz < 1 ? a + (b - a) * fx + (c - a) * fz : d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
}
const nearI = (x, z) => vi(clamp(Math.round(x / CS), 0, NX), clamp(Math.round(z / CS), 0, NZ));
let changed = false, glDirty = true, glAll = false; const box = [1e9, -1e9, 1e9, -1e9]; // grid points changed since the collider was last built
const queued = new Uint8Array(NV), queue = [];
function touch(ix, iz) {
  changed = true; if (ix < box[0]) box[0] = ix; if (ix > box[1]) box[1] = ix; if (iz < box[2]) box[2] = iz; if (iz > box[3]) box[3] = iz;
  for (let a = Math.max(0, ix - 1); a <= Math.min(NX, ix + 1); a++) for (let b = Math.max(0, iz - 1); b <= Math.min(NZ, iz + 1); b++) { const i = vi(a, b); if (!queued[i]) { queued[i] = 1; queue.push(i); } }
}
// A height h of loose ground, with its gold and how much of it is rock and gravel, laid on column (ix, iz). It joins the top layer if it is the same stuff, or if that layer is only a skin.
// Otherwise it is a layer of its own, and of three layers already there the lower two become one.
function lay(ix, iz, h, g, rk, gv = 0) {
  if (ix < 0 || iz < 0 || ix > NX || iz > NZ || !(h > 0)) return;
  const i = vi(ix, iz), o = i * 8, th = LY[o] || fill[i], apart = th > CRUST && stuff(h, rk, gv) !== (LY[o] ? stuff(th, LY[o + 2], LY[o + 3]) : stuff(th, frock[i], fgrav[i]));
  if (apart) for (let p = o; p < o + 4; p++) { LY[p + 4] = LY[p]; LY[p] = 0; }
  if (apart || LY[o]) { LY[o] += h; LY[o + 1] += g; LY[o + 2] += rk; LY[o + 3] += gv; }
  if (iceAt(i)) cov[i] += h; fill[i] += h; fgold[i] += g; frock[i] += rk; fgrav[i] += gv; if (fill[i] > 0.01 || h > 0.005 && trod[i] > 45) torn[i] = 255; if (h > 0.005) trod[i] = 0; setH(i); seeSkin(i); touch(ix, iz);
}
// Loose dirt of volume vol laid on the ground at a point, shared among the four grid points around it.
function deposit(x, z, vol, g = 0, rk = 0, gv = 0) { // rk, gv: the share of it that is rock, and gravel
  const gx = clamp(x / CS, 0, NX - 1e-4), gz = clamp(z / CS, 0, NZ - 1e-4), ix = gx | 0, iz = gz | 0, fx = gx - ix, fz = gz - iz, h = vol / CELL;
  for (const [dx, dz, w] of [[0, 0, (1 - fx) * (1 - fz)], [1, 0, fx * (1 - fz)], [0, 1, (1 - fx) * fz], [1, 1, fx * fz]]) lay(ix + dx, iz + dz, h * w, g * w, rk * h * w, gv * h * w);
}
// Take a height off the top of column i: hf of fill, layer by layer, then hv of undug ground. Returns what came away as [volume, gold, rock volume, gravel volume].
function takeTop(i, hf, hv) {
  if (pub[i]) { const up = clamp(hgt[i] - stays[i], 0, fill[i]); if (hf + hv > up + 0.02) countySays(i); hf = Math.min(hf, up); hv = 0; } // of the county's ground nothing comes off but what was spilled on it
  let g = 0, rk = 0, gv = 0; if (hf + hv > 0.005) { trod[i] = 0; torn[i] = 255; } // dug up, or buried, it is no road any more
  if (hf > 0) {
    const o = i * 8; cov[i] = Math.max(0, cov[i] - hf);
    for (let left = hf; left > 0;) {
      const top = LY[o] > 0, h = top ? Math.min(left, LY[o]) : left, k = top ? h / LY[o] : Math.min(1, h / fill[i]), a = (top ? LY[o + 1] : fgold[i]) * k, b = (top ? LY[o + 2] : frock[i]) * k, c = (top ? LY[o + 3] : fgrav[i]) * k;
      if (top) { LY[o] -= h; LY[o + 1] -= a; LY[o + 2] -= b; LY[o + 3] -= c; if (LY[o] < 1e-5) for (let p = o; p < o + 4; p++) { LY[p] = LY[p + 4]; LY[p + 4] = 0; } }
      fill[i] -= h; fgold[i] -= a; frock[i] -= b; fgrav[i] -= c; g += a; rk += b * CELL; gv += c * CELL; left -= h;
    }
    if (fill[i] < 1e-6) { g += fgold[i]; bare(i); } else seeSkin(i);
  }
  if (hv > 0) { const d = depthOf(i), t = typeAt(i, d + 1e-3), gg = dens(i, d + hv / 2) * hv * CELL / YDV; base[i] -= hv; g += gg; G.virgin += gg; if (ROCKY[t]) rk += hv * CELL; else if (t === T_GRAVEL) gv += hv * CELL; }
  setH(i); return [(hf + hv) * CELL, g, rk, gv];
}
// A tool of radius rad with its tip at (x, y, z) takes the ground above its bowl into load {v, g, r, s} (volume, gold, rock volume, gravel volume), up to cap.
// work: what its force can break this tick, in volume of topsoil. power: the hardest ground it can break at all (HARD).
// DIG reports back: hard, the toughest kind of ground it met; off, it met ground past the stakes; stop, the kind of ground that refused it.
const DIG = { hard: 0, off: false, stop: 0 };
function dig(load, cap, x, y, z, rad, work, power = 9) {
  const cells = []; let need = 0, want = 0; DIG.hard = 0; DIG.off = false; DIG.stop = 0; DIG.k = 1;
  for (let ix = Math.max(0, Math.ceil((x - rad) / CS)), ix1 = Math.min(NX, Math.floor((x + rad) / CS)); ix <= ix1; ix++)
    for (let iz = Math.max(0, Math.ceil((z - rad) / CS)), iz1 = Math.min(NZ, Math.floor((z + rad) / CS)); iz <= iz1; iz++) {
      const dx = ix * CS - x, dz = iz * CS - z, q = (dx * dx + dz * dz) / (rad * rad); if (q > 1) continue;
      const i = vi(ix, iz), c = iceAt(i), w = hgt[i] + c - (y + 0.6 * rad * q); if (w <= 0) continue;
      const tf = SKINS[skin[i]], tv = typeAt(i, depthOf(i) + 1e-3);
      let wf = Math.min(w, loose(i)), wv = c ? 0 : Math.min(w - wf, base[i] - rock[i]), wi = Math.min(w - wf, c); // under ice nothing comes away until the ice is out
      if (!own[i]) { DIG.off = true; continue; }
      if (wf > 0 && HARD[tf] > power) { DIG.stop = tf; continue; }
      if (wv > 1e-4 && HARD[tv] > power) { DIG.stop = tv; wv = 0; }
      if (wi > 0 && (HARD[T_ICE] > power || pub[i])) { DIG.stop = T_ICE; wi = 0; }
      if (wf + wv + wi <= 1e-6) { if (!c && w - wf > 1e-3 && TOUGH[tv] === Infinity) DIG.stop = tv; continue; }
      const t = wi > 0 ? T_ICE : wv > 0 ? tv : tf; if (TOUGH[t] > TOUGH[DIG.hard]) DIG.hard = t;
      cells.push(i, wf, wv, wi); need += (wf * TOUGH[tf] + (wv > 0 ? wv * TOUGH[tv] : 0) + wi * TOUGH[T_ICE]) * CELL; want += (wf + wv + wi) * CELL;
    }
  if (want <= 0) return 0;
  DIG.k = Math.min(1, work / need); const k = Math.min(DIG.k, (cap - load.v) / want); if (k <= 0) return 0;
  for (let c = 0; c < cells.length; c += 4) { const i = cells[c]; take(load, takeTop(i, cells[c + 1] * k, cells[c + 2] * k)); if (cells[c + 3] > 0) { const v = chip(i, cells[c + 3] * k); take(load, [v, 0, 0, 0, v]); } touch((i / VZ) | 0, i % VZ); }
  return want * k;
}
// Banks too steep to stand run downhill. What moves becomes fill and keeps its gold. Volume is kept. Undug ground past the stakes does not slump.
// wall: the grid points a lowered blade stands on this tick. Loose dirt does not run back through a blade. leans: points whose dirt leans on one, looked at again next tick.
const NBX = [1, -1, 0, 0, 1, 1, -1, -1], NBZ = [0, 0, 1, -1, 1, -1, 1, -1], wall = new Uint8Array(NV), walls = [], leans = [], heavy = new Uint8Array(NV), loads = [];
const PRESS = 0.4; // how much flatter loose dirt lies with a machine standing on it, so the lip of a fresh heap gives way under tracks. Packed dirt holds, and so does undug ground
const WETS = 0.5; // how much flatter soaked loose dirt lies than dry. Gravel and rubble stand as they stood
// A fresh face of undug ground stands COH times as steep as it can rest. Dig out its foot, or drive on its edge, and a slab lets go: the ground around what moves is weakened, runs down to its slope of rest
// at SLIDE metres a tick, and lands as loose dirt. slip: the weakened points, at most SLAB of them at a time. slid: how far each has come down this tick. slidV: m3 on the move.
const COH = 1.7, EDGE = 1.15, SLIDE = 0.05, SLAB = 160, slip = new Uint8Array(NV), slips = [], slid = F32(); let slidV = 0;
const weaken = i => { if (!slip[i] && slips.length < SLAB) { slip[i] = 1; slips.push(i); } return slip[i]; };
function crumble() { // what a slab on the move looks and sounds like
  if (slidV < 0.01) return; if (slidV > 0.02) sfx('slide', Math.min(1, slidV * 5), 140); if (slidV > 0.06 && DIGS[(ME.veh || {}).kind]) tipOnce('slab', '<b>The bank gave way.</b> A fresh face stands steep until you dig out its foot or drive on its edge. Then a slab breaks off, and it lands as loose dirt that is quick to scoop.');
  for (let n = 0; n < 3; n++) { const i = slips[(Math.random() * slips.length) | 0], x = ((i / VZ) | 0) * CS, z = (i % VZ) * CS; if (!slid[i]) continue; if (parts.length < 300) puff(x, hgt[i] + 0.1, z, 1, LUMPS[[0, 2, 1][skin[i]]][beat % 3], 1.1, 0.9, 6, 0.07, 1); if (n < 2 && dusty(x, z)) dust(x, hgt[i] + 0.15, z, 0.16); }
}
function liftWalls() { for (const i of slips) slid[i] = 0; if (!slidV) { for (const i of slips) slip[i] = 0; slips.length = 0; } slidV = 0; for (const i of walls) wall[i] = 0; for (const i of leans) if (!queued[i]) { queued[i] = 1; queue.push(i); } for (const i of loads) heavy[i] = 0; walls.length = leans.length = loads.length = 0; }
const steep = (i, live) => { const s = STAND[typeAt(i, depthOf(i) + 1e-3)]; return live && s <= 2 && !slip[i] ? s * (heavy[i] ? EDGE : COH) : s; }; // the steepest undug ground stands at i
function slump(budget = 12000, live) { // live: slabs hold and let go. Without it everything runs to its slope of rest at once
  while (queue.length && budget > 0) for (const i of queue.splice(0, budget)) { // in rounds, oldest first, so no heap is left standing while its neighbours are seen to
    budget--; queued[i] = 0; const ix = (i / VZ) | 0, iz = i - ix * VZ;
    if (!own[i] && fill[i] <= 1e-3) continue;
    for (let k = 0; k < 8; k++) {
      const jx = ix + NBX[k], jz = iz + NBZ[k]; if (jx < 0 || jz < 0 || jx > NX || jz > NZ) continue;
      const j = vi(jx, jz), soft = loose(i) > 1e-3; if (!soft && iceAt(i)) break; /* ice stands */ const over = topY(i) - topY(j) - (k < 4 ? CS : CS * Math.SQRT2) * (soft ? STAND[SKINS[skin[i]]] * (skin[i] ? 1 : 1 - WETS * damp[i] / 255) * (heavy[i] === 1 ? 1 - PRESS * (1 - trod[i] / 255) : 1) : steep(i, live));
      if (over <= 1e-3) continue; if (wall[j]) { leans.push(i); continue; }
      let amt = Math.min(over / 2, soft ? loose(i) : base[i] - rock[i], pub[i] ? hgt[i] - stays[i] : 9); if (amt <= 0) continue;
      if (live && !soft) { amt = weaken(i) ? Math.min(amt, SLIDE - slid[i]) : 0; if (amt < 1e-4) { leans.push(i); continue; } slid[i] += amt; slidV += amt * CELL; for (let q = 0; q < 8; q++) { const a = ix + NBX[q], b = iz + NBZ[q]; if (a >= 0 && b >= 0 && a <= NX && b <= NZ) weaken(vi(a, b)); } }
      const [v, g, r, s] = soft ? takeTop(i, amt, 0) : takeTop(i, 0, amt);
      lay(jx, jz, v / CELL, g, r / CELL, s / CELL); touch(ix, iz);
    }
  }
}
// One ball's worth out of a load, as [gold, what it is: 0 dirt, 1 rock, 2 gravel, 3 ice].
function ballOf(load) {
  const k = Math.min(1, BV / load.v), g = load.g * k, u = Math.random() * load.v, rk = load.r > 1e-9 && u < load.r + 1e-9 ? 1 : load.s > 1e-9 && u < load.r + load.s + 1e-9 ? 2 : load.i > 1e-9 && u < load.r + load.s + load.i + 1e-9 ? 3 : 0;
  load.v = Math.max(0, load.v - BV); load.g -= g; if (rk) { const q = ' rsi'[rk]; load[q] = Math.max(0, load[q] - BV); } if (load.v < 1e-9) empty(load);
  load.r = Math.min(load.r, load.v); load.s = Math.min(load.s, load.v - load.r); load.i = Math.min(load.i || 0, load.v - load.r - load.s); return [g, rk];
}

// ---------- water. wat: the depth of water standing on each column, m. Each step it runs to where the surface (ground and water) is lower:
// a share of the difference in level goes to each lower neighbour, slower where the water is a film. A film too thin to run soaks away.
// Water has momentum: wqx and wqz hold what ran from each column to its east and south neighbour in the last step, and WLAG is the share of that it forgets. So it slops back and forth in a pit, and a burst dam
// sends a wave down the valley. Where it settles is the same for any WLAG. A wave runs about 1.6 m a second. ponytail: the pipe model, so no whirls: a stream does not carry its speed round a bend.
const WLAG = 0.005, WVIS = 0.02, wqx = F32(), wqz = F32(); // WVIS: the part of the push that acts at once, which wears down short waves and leaves long ones
const wat = F32(), wdel = F32(), wsurf = F32(), wrun = new Int8Array(NV * 2), froth = new Uint8Array(NV), /* froth: white water, made where it drops and carried on down the stream */ /* wrun: which way the water runs and how steeply, for its picture */ wb = [1e9, -1e9, 1e9, -1e9]; let soaked = 0; // wb: the box of grid points that hold water. soaked: m3 gone into the ground
const wlo = new Int16Array(NX + 1).fill(9999), whi = new Int16Array(NX + 1).fill(-1), wra = new Int16Array(NX + 1), wrb = new Int16Array(NX + 1); // wlo, whi: the wet rows of each column. wra, wrb: the rows flow() last went over there
function addWater(ix, iz, h) { wat[vi(ix, iz)] += h; if (ix < wb[0]) wb[0] = ix; if (ix > wb[1]) wb[1] = ix; if (iz < wb[2]) wb[2] = iz; if (iz > wb[3]) wb[3] = iz; if (iz < wlo[ix]) wlo[ix] = iz; if (iz > whi[ix]) whi[ix] = iz; }
function wetBox() { // after wat is set whole: find where the water lies
  wb[0] = wb[2] = 1e9; wb[1] = wb[3] = -1e9; wlo.fill(9999); whi.fill(-1);
  for (let ix = 0; ix <= NX; ix++) for (let iz = 0, i = ix * VZ; iz <= NZ; iz++, i++) if (wat[i] > 0) addWater(ix, iz, 0);
}
// Ice. In winter all the water on the claim is solid down to its bed, and wat says how thick it is. Everything stands on it, no water runs, and a tool has to break it out before it gets at the ground under it.
// cov: the loose dirt laid on the ice of a column since freeze-up, which is the top of its fill, m. Ice comes away as lumps that fall to pieces where they are tipped.
// ponytail: a pond two metres deep freezes to the bottom like a puddle. Keep water under a thick cover if anyone should ever dive for it.
const cov = F32(), iceAt = i => S.win > 0 && wat[i] > 0.02 ? wat[i] : 0, topY = i => hgt[i] + iceAt(i), loose = i => iceAt(i) ? Math.min(cov[i], fill[i]) : fill[i], pool = i => S.win > 0 ? 0 : wat[i]; // topY: what a machine stands on. loose: the loose dirt a tool gets at. pool: water that is wet
function chip(i, h) { const c = Math.min(h, wat[i]); wat[i] -= c; if (wat[i] <= 0.02) wat[i] = cov[i] = 0; return c * CELL; } // a height h of ice comes off a column. Returns its volume
const iced = F32(), reliefOf = all => { if (!(S.win > 0)) return hgt; for (let i = 0; i < NV; i++) iced[i] = all || cov[i] > 0.005 ? topY(i) : hgt[i]; return iced; }; // the heights with the ice on them: all of it, or only where dirt lies on it, since the bare ice is drawn as water is
const reshape = () => { for (let i = 0; i < NV; i++) if (wat[i] > 0.02) touch((i / VZ) | 0, i % VZ); };
function thaw() { // the ice goes out: what was ice in a load is gone, and a machine left on deep ice is brought to the bank
  reshape(); cov.fill(0); for (let k = balls.length; k--;) if (balls[k].rk === 3) killBall(k);
  for (const { load: L } of [{ load: HOP }, ...VEHS, ...PLAYERS, ...BELTS]) { L.v -= L.i || 0; L.i = 0; if (L.v < 1e-9) empty(L); }
  for (const v of VEHS) if (v.kind !== 'dredge' && !v.hand && wat[nearI(v.x, v.z)] > 0.6) [v.x, v.z] = firm(v.x, v.z, v);
}
const WFLOW = 3; // steps a tick, which sets how fast water runs
function pipeCol(Q, to, i, e) { // between the points i to e of one column and their neighbours `to` further on. A small function that is called often: the browser compiles it whole. The same loop inside a long one was now and then left in code twice as slow, for the whole session
  for (; i <= e; i++) {
    const w = wat[i], sf = hgt[i] + w, j = i + to, wj = wat[j]; if (w <= 0 && wj <= 0) { Q[i] = 0; continue; }
    const d = sf - hgt[j] - wj, gw = d > 0 ? w : wj; const m = gw * 4, sd = m < 1 ? d * m : d, dp = m < 1 ? 1 : m > 4 ? 4 : m; let q = Q[i] * (1 - WLAG / (dp * dp)) + WLAG * (0.24 - WVIS) * sd * dp; Q[i] = q; q += WVIS * sd; // shallow water runs slower, up to a quarter of a metre deep. Over that the bed holds it back less and less, down to a metre, and there it slops for a long while
    if (q > 0) { if (sf <= hgt[j]) Q[i] = q = 0; else if (q > w * 0.25) Q[i] = q = w * 0.25; } else if (hgt[j] + wj <= hgt[i]) Q[i] = q = 0; else if (q < -wj * 0.25) Q[i] = q = -wj * 0.25; // a bank stops it
    wdel[i] -= q; wdel[j] += q;
  }
}
function pipes(Q, to, x0, x1, zm) { for (let ix = x0; ix <= x1; ix++) pipeCol(Q, to, ix * VZ + wra[ix], ix * VZ + Math.min(wrb[ix], zm)); }
function settleCol(ix) { // what flowed in and out of the points of a column
  let lo = 9999, hi = -1, k = 0;
  for (let iz = wra[ix], z1 = wrb[ix], i = ix * VZ + iz; iz <= z1; iz++, i++) {
    let w = wat[i] + wdel[i]; wdel[i] = 0; if (w <= 0) { wat[i] = 0; continue; }
    if (w < 0.003) { const f = Math.min(w, 2e-6); w -= f; k += f; } // a film soaks into the ground, slowly: the wet edge of a creek is a film too, and must not drink the creek
    if ((wat[i] = w) > 0) { if (iz < lo) lo = iz; hi = iz; }
  }
  soaked += k * CELL; wlo[ix] = lo; whi[ix] = hi; if (hi >= 0) { if (ix < wb[0]) wb[0] = ix; wb[1] = ix; if (lo < wb[2]) wb[2] = lo; if (hi > wb[3]) wb[3] = hi; }
}
function flow(n = WFLOW) {
  for (let s = 0; s < n; s++) {
    for (const i of SRC) addWater(NX, i % VZ, QIN * (year().q || 1) * DT / WFLOW / CELL / SRC.length); // the creek comes in at the east edge
    for (let iz = 0; iz <= NZ; iz++) wat[iz] = wat[VZ + iz] = 0; // and runs off the map at the west edge
    if (wb[0] > wb[1]) break;
    const x0 = Math.max(0, wb[0] - 1), x1 = Math.min(NX, wb[1] + 1);
    // the rows to go over in each column: its own wet rows and its neighbours', and one more each way
    for (let ix = x0; ix <= x1; ix++) { let a = wlo[ix], b = whi[ix]; if (ix > 0) { a = Math.min(a, wlo[ix - 1]); b = Math.max(b, whi[ix - 1]); } if (ix < NX) { a = Math.min(a, wlo[ix + 1]); b = Math.max(b, whi[ix + 1]); } wra[ix] = Math.max(0, a - 1); wrb[ix] = Math.min(NZ, b + 1); }
    // Water between each column and its east and south neighbours. No column gives a neighbour more than a quarter of what it holds, so none goes below zero.
    pipes(wqx, VZ, x0, Math.min(x1, NX - 1), NZ); pipes(wqz, 1, x0, x1, NZ - 1);
    wb[0] = wb[2] = 1e9; wb[1] = wb[3] = -1e9;
    for (let ix = x0; ix <= x1; ix++) settleCol(ix);
  }
}
// Water moves no dirt: a heap in the creek stays where it was tipped, and so does the gold in it.
// Take up to vol m3 of the water that stands within R of a point, the same share of each column. Returns what it got.
function drawWater(x, z, R, vol) {
  if (S.win > 0) return 0; const cs = []; let have = 0;
  for (let ix = Math.max(2, Math.ceil((x - R) / CS)); ix <= Math.min(NX, (x + R) / CS); ix++) for (let iz = Math.max(0, Math.ceil((z - R) / CS)); iz <= Math.min(NZ, (z + R) / CS); iz++) { const i = vi(ix, iz), w = wat[i] - 0.02; if (w > 0 && Math.hypot(ix * CS - x, iz * CS - z) <= R) { cs.push(i); have += w; } }
  if (have <= 0) return 0; const k = Math.min(1, vol / CELL / have);
  for (const i of cs) wat[i] -= (wat[i] - 0.02) * k; return have * k * CELL;
}
// Ground water. Under the valley the ground is full of water up to WT, a little below the bed of the creek. A hole dug below that fills through its floor.
// ponytail: the table is fixed to the valley as it was made, and stays if the creek is moved. Tie it to the water that stands nearby if that reads wrong.
const WT = Float32Array.from({ length: NX + 1 }, (_, ix) => valleyY(ix * CS) - 0.15), waterTable = () => { for (let ix = 0; ix <= NX; ix++) WT[ix] = valleyY(ix * CS) - 0.15 + (year().wt || 0); }, SEEP = 0.006; // SEEP: metres of water a second through a floor a metre or more under the table
const onWall = (i, ix, iz) => { if (iz < 1 || iz >= NZ || ix >= NX) return false; for (let k = 0; k < 8; k++) { const j = i + NBX[k] * VZ + NBZ[k]; if (hgt[i] - hgt[j] - wat[j] > 0.1) return true; } return false; };
let seepT = 0;
function seep() { // through the floor of a hole, not out of its walls: there it would run down as a film
  if (--seepT > 0 || S.win > 0) return; seepT = 10; // in winter the ground water is frozen, and a hole stays dry
  for (let ix = 2; ix <= NX; ix++) for (let iz = 0, i = ix * VZ, t = WT[ix]; iz <= NZ; iz++, i++) { const hd = own[i] ? t - hgt[i] - wat[i] : 0; if (hd > 0.01 && !onWall(i, ix, iz)) { addWater(ix, iz, Math.min(hd, SEEP * (year().seep || 1) * Math.min(1, hd) * 10 * DT)); } }
}
// The level the picture of the water is drawn at. A dry point beside water takes that water's level, so the shore falls where the flat water meets the bank.
const NEAR3 = [2, 3].flatMap(d => [d, -d, d * VZ, -d * VZ, (d - 1) * (VZ + 1), (d - 1) * (VZ - 1), (d - 1) * (1 - VZ), (d - 1) * (-1 - VZ)]);
function dryCol(i, e) { for (; i < e; i++) wsurf[i] = hgt[i] - 1; }
function surfWater() {
  for (let ix = 0; ix <= NX; ix++) { let a = NZ + 1, b = 0; for (let k = Math.max(0, ix - 1); k <= Math.min(NX, ix + 1); k++) if (whi[k] >= 0) { a = Math.min(a, wlo[k] - 1); b = Math.max(b, whi[k] + 1); } a = Math.max(0, a); b = Math.min(NZ, b); /* the rows with water in them or beside them */ dryCol(vi(ix, 0), vi(ix, a)); dryCol(vi(ix, Math.max(a, b + 1)), vi(ix, NZ) + 1); for (let iz = a, i = vi(ix, a); iz <= b; iz++, i++) {
    if (wat[i] > 0) { wsurf[i] = hgt[i] + wat[i] - cov[i]; continue; }
    let m = -1e9;
    if (ix > 0 && wat[i - VZ] > 0) m = Math.max(m, hgt[i - VZ] + wat[i - VZ]); if (ix < NX && wat[i + VZ] > 0) m = Math.max(m, hgt[i + VZ] + wat[i + VZ]);
    if (iz > 0 && wat[i - 1] > 0) m = Math.max(m, hgt[i - 1] + wat[i - 1]); if (iz < NZ && wat[i + 1] > 0) m = Math.max(m, hgt[i + 1] + wat[i + 1]);
    wsurf[i] = m > -1e8 ? Math.min(m, hgt[i]) : hgt[i] - 1; // and no more than its own ground: where water starts to run down over dry ground it thins out toward it, and is not cut off along the triangles
  } }
  for (let ix = Math.max(3, wb[0]); ix <= Math.min(NX - 3, wb[1]); ix++) for (let iz = Math.max(3, wlo[ix] - 3), e = Math.min(NZ - 3, whi[ix] + 3), i = vi(ix, iz); iz <= e; iz++, i++) { // the shore knows the level of the water from three points off, so that it is wet in a band and not in steps. The level sinks with the distance, so the band fades out before the three points end
    if (wat[i] > 0 || hgt[i] - wsurf[i] < 0.99) continue; for (let n = 0; n < 16; n++) { const j = NEAR3[n]; if (wat[i + j] > 0) { wsurf[i] = Math.min(hgt[i], hgt[i + j] + wat[i + j]) - (n < 4 ? 0.12 : n < 8 ? 0.05 : 0.24); break; } }
  }
  const E = 32, out = wat[vi(4, Math.round(creekZ(1) / CS))] > 0.02 ? Math.min(0.2, wat[vi(E, Math.round(creekZ(E * CS) / CS))]) : 0; // where it runs off the map it thins out to nothing over the last 8 m: it is drawn as deep there as the creek outside, unless it is dry
  if (out > 0.05) for (let ix = 0; ix < E; ix++) { const x = ix * CS, L = surfY(x, creekZ(x)) + lerp(0.13, out, ix / E); for (let iz = Math.floor((creekZ(x) - 4) / CS), e = iz + 32, i = vi(ix, iz); iz <= e; iz++, i++) if (Math.abs(hgt[i] - orig[i]) < 0.3) wsurf[i] = Math.max(wsurf[i], hgt[i] < L ? L : L - 0.1); }
  const R = 2, to = (i, j) => wat[j] > 0 ? clamp(wsurf[i] - wsurf[j], -0.6, 0.6) : 0, ease = (k, v) => { const d = 0.5 * clamp(v * 381, -127, 127) + 0.125 * (wrun[k - 2] + wrun[k + 2] + wrun[k - 2 * VZ] + wrun[k + 2 * VZ]) - wrun[k]; /* half its own, half its neighbours': one wet point on a wall is no stream */ wrun[k] += Math.abs(d) < 8 ? Math.sign(Math.round(d)) : d / 8; };
  for (let ix = Math.max(R, wb[0]); ix <= Math.min(NX - R, wb[1]); ix++) for (let iz = Math.max(R, wlo[ix]), e = Math.min(NZ - R, whi[ix]), i = vi(ix, iz); iz <= e; iz++, i++) { if (wat[i] <= 0) continue; ease(2 * i, to(i, i + R * VZ) - to(i, i - R * VZ)); ease(2 * i + 1, to(i, i + R) - to(i, i - R)); const a = wrun[2 * i], b = wrun[2 * i + 1], p = Math.abs(a), q = Math.abs(b); froth[i] = Math.max(p + q > 70 ? Math.min(255, 2 * (p + q)) : 0, froth[i - (2 * p >= q ? Math.sign(a) * VZ : 0) - (2 * q > p ? Math.sign(b) : 0)] * 0.9 - 2); } // it falls this far in a metre, eased from frame to frame
  for (let iz = 0; iz <= NZ; iz++) { const i = VZ + iz, j = i + VZ; if (wat[j] > 0) { if (out <= 0.05) { wsurf[i] = wsurf[j]; wsurf[iz] = hgt[iz] - 0.05; } for (const k of [iz, i]) { wrun[2 * k] = wrun[2 * j]; wrun[2 * k + 1] = wrun[2 * j + 1]; } } const e = NV - 3 * VZ + iz; if (wat[e] > 0) for (const k of [e + VZ, e + 2 * VZ]) { wrun[2 * k] = wrun[2 * e]; wrun[2 * k + 1] = wrun[2 * e + 1]; } /* and the current where the creek comes in */ } // the two columns where it runs off the map hold none: draw it on to where the creek outside begins
}

// ---------- physics world
let world, hf, lost = 0, stepMs = 0;
const balls = []; let ballN = 0;
const hfDesc = () => R.ColliderDesc.heightfield(NZ, NX, reliefOf(1), { x: LX, y: 1, z: LZ }).setTranslation(LX / 2, 0, LZ / 2).setFriction(MU);
function initWorld() {
  world = new R.World({ x: 0, y: -9.81, z: 0 }); world.timestep = DT;
  hf = world.createCollider(hfDesc());
  for (const [x, z, hx, hz] of [[LX + 0.5, MIDZ, 0.5, MIDZ + 1], [-0.5, MIDZ, 0.5, MIDZ + 1], [LX / 2, LZ + 0.5, LX / 2 + 1, 0.5], [LX / 2, -0.5, LX / 2 + 1, 0.5]]) world.createCollider(R.ColliderDesc.cuboid(hx, 40, hz).setTranslation(x, 0, z));
}
// A ball of loose dirt carrying g dollars of gold. rk: 0 it is dirt, 1 rock, 2 gravel, 3 ice. Dirt does not roll: with no spin a ball slides against friction, and a heap stands at its angle of repose.
function spawnBall(x, y, z, vx, vy, vz, g = 0, rk = 0) {
  const b = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x, y, z).setLinvel(vx, vy, vz).setLinearDamping(0.2).lockRotations());
  world.createCollider(R.ColliderDesc.ball(BALL_R).setFriction(MU).setRestitution(0).setCollisionGroups(0x0001ffff), b); b.g = g; b.rk = rk; b.n = ballN++; b.shade = b.n % 3; b.still = 0; balls.push(b); return b;
}
function killBall(k) { world.removeRigidBody(balls[k]); balls.splice(k, 1); }
function packBall(k) { const b = balls[k], p = b.translation(); if (b.rk === 3) puff(p.x, p.y, p.z, 3, ICES[0], 0.8, 0.5, 6, 0.05); else deposit(p.x, p.z, BV, b.g, b.rk === 1 ? 1 : 0, b.rk === 2 ? 1 : 0); killBall(k); }
function settle() {
  for (let k = balls.length - 1; k >= 0; k--) {
    const b = balls[k], p = b.translation(), v = b.linvel();

    // Dirt that has come to rest is ground again. In the hopper it waits for the plant instead.
    if (b.vy < -2 && v.y > -1 && Math.random() < 0.2 && dusty(p.x, p.z)) dust(p.x, p.y, p.z); b.vy = v.y; // it has just hit the ground
    b.still = v.x * v.x + v.y * v.y + v.z * v.z < 0.04 ? b.still + 1 : 0;
    if (b.still > (b.rk === 3 ? 600 : STILL) && !queued[nearI(p.x, p.z)] && !(S.up.sluice && inHop(p.x, p.z))) packBall(k); // one at a time in one spot: where a ball has just been packed, the next waits until that has slumped
  }
  while (balls.length > MAX_BALLS) packBall(0);
}
// The ground changed: build its collider again, wake what rests on the changed part, and note the gold now showing there.
// ponytail: the whole heightfield is rebuilt, about 0.5 ms. Split it into tiles if that ever shows.
function flush() {
  if (!changed) return; changed = false; glDirty = true;
  world.removeCollider(hf, false); hf = world.createCollider(hfDesc());
  for (let ix = box[0]; ix <= box[1]; ix++) for (let iz = box[2]; iz <= box[3]; iz++) { const i = vi(ix, iz), g = surfGold(i); gsurf[i] = g < 1.5 && gsurf[i] < 0 ? -1 : g; }
  const x0 = box[0] * CS - 0.5, x1 = box[1] * CS + 0.5, z0 = box[2] * CS - 0.5, z1 = box[3] * CS + 0.5;
  for (const q of STONES) if (q.b && q.x > x0 - q.r && q.x < x1 + q.r && q.z > z0 - q.r && q.z < z1 + q.r) q.b.wakeUp();
  for (const b of balls) if (b.isSleeping()) { const p = b.translation(); if (p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1) b.wakeUp(); }
  box[0] = box[2] = 1e9; box[1] = box[3] = -1e9;
}
// No ball is ever under the ground. Ground that rises under a ball (a slump, a packed ball) lifts it. A ball found deep under is counted as lost: that is a bug.
function guard() {
  for (const b of balls) {
    const p = b.translation(), g = groundAt(p.x, p.z); if (p.y >= g + 0.3 * BALL_R) continue;
    if (p.y < g - 2 * BALL_R) lost++;
    const v = b.linvel(); b.setTranslation({ x: p.x, y: g + BALL_R, z: p.z }, true); if (v.y < 0) b.setLinvel({ x: v.x, y: 0, z: v.z }, true);
  }
}

// ---------- machines. Every machine is a stiff body that follows the ground: x, z, yaw where it stands, y, pitch, roll from the ground under it.
// hl, hw: half its length and half its gauge. load {v, g, r, s, i}: what it carries, as volume, gold, rock volume, gravel volume and the volume of ice. cap: the most it carries, m3.
const VEHS = [], newLoad = () => ({ v: 0, g: 0, r: 0, s: 0, i: 0 }), empty = L => { L.v = L.g = L.r = L.s = L.i = 0; };
const take = (L, [v, g, r, s, i = 0]) => { L.v += v; L.g += g; L.r += r; L.s += s; if (i) L.i += i; return v; }; // what came off the ground goes into a load
const spill = (x, z, L) => { const v = L.v - (L.i || 0); if (v > 1e-9) deposit(x, z, v, L.g, L.r / v, L.s / v); empty(L); }; // a whole load set down on the ground at a point
const shed = (L, k) => { const q = [L.v * k, L.g * k]; for (const p in L) L[p] -= L[p] * k; if (L.v < 1e-9) empty(L); return q; }; // a share k of a load leaves it: its volume and its gold
// Up to vol of one load goes over into another, as far as that one has room under cap, with its share of the gold and the rock. Returns what went.
function give(from, to, vol, cap = Infinity) {
  vol = Math.min(vol, from.v, cap - to.v); if (vol <= 1e-12) return 0;
  const f = vol / from.v; for (const k in from) { const a = from[k] * f; from[k] -= a; to[k] += a; }
  if (from.v < 1e-9) empty(from); return vol;
}
// One track is a stiff bar lying on the ground under it: it rests on the two high points that carry it, one behind its middle and one ahead.
// So it bridges a ditch, rides over a hump and noses down over a rim. Returns the height of its rear and front ends,
// and whether it hangs: an end and the next point along with nothing under them, as over the rim of a pit.
const BAR = [-1, -0.5, 0, 0.5, 1];
function bar(g, b, hl) {
  const h = BAR.map(a => g(a * hl, b));
  for (let i = 0; i <= 2; i++) for (let j = 2; j <= 4; j++) {
    if (i === j) continue; const m = (h[j] - h[i]) / (BAR[j] - BAR[i]);
    if (!h.every((v, k) => v <= h[i] + m * (BAR[k] - BAR[i]) + 1e-6)) continue;
    const gap = k => h[i] + m * (BAR[k] - BAR[i]) - h[k] > 1; // nothing under the bar there
    return [h[i] - m * (BAR[i] + 0.93), h[i] + m * (0.93 - BAR[i]), (gap(0) && gap(1)) || (gap(3) && gap(4))];
  }
  return [h[2], h[2], false];
}
// A machine stands on its two tracks: height and tilt from their four ends. a runs along the heading, b to the side.
function pose(x, z, yaw, hl = 1.5, hw = 0.9) {
  const c = Math.cos(yaw), s = Math.sin(yaw), g = (a, b) => groundAt(x + c * a - s * b, z + s * a + c * b);
  const [bl, fl, h1] = bar(g, -hw, hl), [br, fr, h2] = bar(g, hw, hl);
  return { hang: h1 || h2, y: (fl + fr + bl + br) / 4, pitch: Math.atan2((fl + fr - bl - br) / 2, 1.86 * hl), roll: Math.atan2((fr + br - fl - bl) / 2, 2 * hw) };
}
const tilt = p => p.hang ? 9 : Math.max(Math.abs(p.pitch), Math.abs(p.roll)); // hanging over an edge counts as too steep
// Heavy machines level the ground they cross, a little: a point that stands above its four neighbours gives some of itself to the lower of them, so bumps spread outwards
// from their tops. Loose dirt and topsoil move; harder ground, a smooth slope and the rim of a pit do not. A dozer does the most of it, and backing up with its blade down it drags the ground under the blade smooth as well.
const LEVEL = { dozer: 0.1, ex: 0.012, truck: 0.004 }; // the share of a bump that goes each tick it is under the machine
function levelUnder(v) {
  const doz = v.kind === 'dozer', K = LEVEL[v.kind] || 0.02;
  under(v, -v.hl, v.hl + (doz && v.blade < 0.1 && v.moved < 0 ? 0.65 : 0), v.hw + (doz ? 0.35 : 0.1), (i, ix, iz) => {
    if (ix < 1 || iz < 1 || ix >= NX || iz >= NZ || !own[i] || iceAt(i) || inHop(ix * CS, iz * CS) || mud(i) > 0.3) return;
    const h = hgt[i], n0 = hgt[i - VZ], n1 = hgt[i + VZ], n2 = hgt[i - 1], n3 = hgt[i + 1], ex = h - (n0 + n1 + n2 + n3) / 4;
    if (ex < 0.01 || h - Math.min(n0, n1, n2, n3) > 0.5) return; // no bump here, or the edge of a drop
    const soil = soilAt(i), amt = Math.min(ex * K, 0.02, fill[i] + soil); if (amt < 1e-4) return;
    const hf = Math.min(amt, fill[i]), [vol, g, r, st] = takeTop(i, hf, amt - hf), d0 = Math.max(0, h - n0), d1 = Math.max(0, h - n1), d2 = Math.max(0, h - n2), d3 = Math.max(0, h - n3), ds = d0 + d1 + d2 + d3;
    const give = (jx, jz, d) => { if (d > 0) lay(jx, jz, vol / CELL * d / ds, g * d / ds, r / CELL * d / ds, st / CELL * d / ds); };
    give(ix - 1, iz, d0); give(ix + 1, iz, d1); give(ix, iz - 1, d2); give(ix, iz + 1, d3); touch(ix, iz);
  });
}
const soilAt = i => typeAt(i, depthOf(i) + 1e-3) === T_SOIL ? Math.max(0, Math.min(base[i] - rock[i], 0.5 - depthOf(i))) : 0; // how much topsoil is left on a column, undug
// How soft a column is, 0 to 1: soil or loose dirt is mud under water, and after it as far as it is still damp. Packed ground holds up better. Gravel, hardpan and rock stay firm.
const mud = i => { if (pub[i] || iceAt(i)) return 0; const w = wat[i] >= 0.03 ? 1 : damp[i] / 255; return w > 0 && (fill[i] > 0.02 ? !skin[i] : typeAt(i, depthOf(i) + 1e-3) === T_SOIL) ? w * (1 - 0.5 * trod[i] / 255) : 0; };
// Under its wheels or its tracks a machine packs firm ground, a little each pass, and that makes a road of the way it goes. Mud gives instead: it squeezes out to the side and leaves a rut,
// deeper under wheels, a big frame and a load. About seven passes of a truck make a road, or three over loose gravel, and gravel stays a road when it is wet. Rubble is firm and too rough to pack. RUT: how deep a rut gets under wheels, m.
const RUT = 0.14;
function tread(v) {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw), heft = v.s * (1 + (v.load.v / v.cap || 0)) * (v.steer ? 1 : 0.5); skinDirty = true;
  under(v, -v.hl, v.hl, v.hw + 0.3, (i, ix, iz, a, b) => {
    if (Math.abs(b) < v.hw - 0.3) return; press[i] = 255; if (!own[i] || iceAt(i)) return; const m = mud(i);
    if (m < 0.3) { const k = fill[i] > 0.02 ? skin[i] : 0; if (beat % (v.kind === 'truck' ? 8 : 4) === 0 && k < 2) trod[i] = Math.min(255, trod[i] + (k ? 9 : 3)); return; }
    if (NET.role === 'guest') return; // the ground is the host's to move
    const o = b + Math.sign(b) * 0.5, x = v.x + c * a - s * o, z = v.z + s * a + c * o, j = nearI(x, z); if (!own[j]) return;
    const h = Math.min(0.002 * m * heft, hgt[i] - hgt[j] + RUT * m * heft, fill[i] + soilAt(i)); if (h < 1e-4) return;
    const hf = Math.min(h, fill[i]), [vol, g, r, st] = takeTop(i, hf, h - hf); touch(ix, iz); deposit(x, z, vol, g, r / vol, st / vol);
  });
}
// Water and time. A column under water is soaked, one beside water or down at the water table is damp, and the rest dries out in about a minute. Each is looked at once a second.
let beat = 0, skinDirty = true, healed = false;
const press = new Uint8Array(NV); // snow pressed down by wheels, tracks and boots. What falls after fills it in, and none is left in spring. Each screen works out its own
function tickSkin() {
  beat = (beat + 1) % 60; if (!beat) skinDirty = true;
  if (snowK()) { for (const p of PLAYERS) if (!p.veh) { const o = 0.15 * Math.sign(Math.sin(S.time * 8)), i = nearI(p.x - Math.sin(p.face) * o, p.z + Math.cos(p.face) * o); press[i] = Math.max(press[i], 150); } if (beat % 15 === 0) { for (let i = 0; i < NV; i++) if (lawn[i] === 2) press[i] = 215; else if (press[i]) press[i]--; skinDirty = true; } /* the path to a door is walked in the snow too */ } else if (S.t > SEASON_LEN - 1) press.fill(0);
  for (let i = beat; i < NV; i += 60) {
    if (lawn[i] && !pub[i] && Math.abs(hgt[i] - stays[i]) > 0.25) { lawn[i] = 0; torn[i] = 255; healed = true; } // somebody digs at the foot of it
    if (lawn[i] && torn[i] && wat[i] <= 0.02 && !snowK()) { torn[i] = Math.max(0, torn[i] - 3); trod[i] = Math.max(0, trod[i] - 3); healed = true; } // the county sows its ground: about a minute and a half, and it is green
    else if (lawn[i] === 2 && trod[i] < 140) trod[i] += 3; // but for the path to a door
    const wet = wat[i] > 0.02 ? 255 : wat[i - 1] > 0.02 || wat[i + 1] > 0.02 || wat[i - VZ] > 0.02 || wat[i + VZ] > 0.02 || hgt[i] < WT[(i / VZ) | 0] + 0.1 ? 160 : 0;
    if (wet > damp[i] + 60 && fill[i] > 0.05 && !skin[i] && !queued[i]) { queued[i] = 1; queue.push(i); } // a heap that gets its foot wet slumps
    damp[i] = Math.max(wet, damp[i] - 4);
  }
}
function packUnder(v) { // tracks press loose dirt into the ground
  levelUnder(v); tread(v);
  if (NET.role !== 'guest') under(v, -v.hl, v.hl, v.hw + 0.4 + 0.6 * v.s, (i, ix, iz, a, b) => { if (Math.abs(b) < v.hw - 0.3) return; heavy[i] = fill[i] > 0.1 ? 1 : 2; loads.push(i); if (!queued[i]) { queued[i] = 1; queue.push(i); } }); // its weight spreads out to the side
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
  for (let k = balls.length - 1; k >= 0; k--) { const p = balls[k].translation(), dx = p.x - v.x, dz = p.z - v.z; if (Math.abs(dx * c + dz * s) < v.hl + 0.25 && Math.abs(dz * c - dx * s) < v.hw + 0.35 && p.y < v.y + 0.7) packBall(k); }
}
// ponytail: a machine follows the ground and refuses a tilt past MAXT. No weight, no sliding, no tipping. Make it a dynamic body if play asks for it.
// How fast the ground lets a thing go: slower in mud, faster on a packed road, and deep water drags on anything. Dry ground nobody has driven on is 1, and so is the gravel bed of the creek: it is a ford.
function wetGrip(x, z, wheels) {
  const i = nearI(x, z), m = mud(i);
  return (1 - m * (wheels ? 0.65 : 0.3)) * (1 + (1 - m) * trod[i] / 255 * (wheels ? 0.25 : 0.1)) * clamp(1 - (pool(i) - 0.3) / (wheels ? 0.5 : 0.9), 0.2, 1);
}
const FLOOD = 0.3; // metres of water over ground that stop a shovel and halve a bucket
const WET_TIP = '<b>Digging under water.</b> A bucket comes up only half full. Pump the hole out, or turn the water away from it with a ditch or a dam, and the bucket comes up full.';
const MUD_TIP = '<b>Mud.</b> Wet soil and loose dirt go soft, and everything slows down in them, wheels worst of all. <b>Gravel</b> and rock stay firm: cross on the bed of the creek, or lay tailings on the way.';
const ROAD_TIP = '<b>A road.</b> The way you keep driving is packed hard now, and it is quicker, for wheels above all. Water turns it soft again, unless <b>gravel</b> lies on it. Tailings are gravel.';
// A machine has weight: it takes half a second to gather way, longer with a load, and a fifth of one to stop. go: the pace it has now, m/s. sw: how hard it is turning now, -1 to 1.
// Machines are solid to one that a miner drives. Hired drivers go through the rest (see queueFor), and whoever stands inside another can always drive out.
// How deep the body of v, set at x, z and yaw, stands in the body of o. 0 if it is clear.
function overlap(v, x, z, yaw, o) {
  const dx = o.x - x, dz = o.z - z; if (Math.hypot(dx, dz) > v.hl + v.hw + o.hl + o.hw || Math.abs(v.y - o.y) > 2) return 0;
  const a = [Math.cos(yaw), Math.sin(yaw)], b = [Math.cos(o.yaw), Math.sin(o.yaw)]; let m = 9;
  for (const [c, s] of [a, [-a[1], a[0]], b, [-b[1], b[0]]]) { const r = (q, [e, f]) => q.hl * Math.abs(c * e + s * f) + q.hw * Math.abs(s * e - c * f); m = Math.min(m, r(v, a) + r(o, b) - 0.3 - Math.abs(dx * c + dz * s)); if (m <= 0) return 0; }
  return m;
}
const WADE = 0.45; // the share of a machine's own speed that the water under it takes on
function wade(v) { const vx = Math.cos(v.yaw) * v.moved * WADE * DT / WFLOW / CS, vz = Math.sin(v.yaw) * v.moved * WADE * DT / WFLOW / CS; under(v, -v.hl, v.hl, v.hw, i => { const w = Math.min(1, wat[i]); if (w > 0.06) { wqx[i] += (vx * w - wqx[i]) * 0.3; wqz[i] += (vz * w - wqz[i]) * 0.3; } }); } // it throws a bow wave and drags a wake
// What else stands in the way of a machine that a miner drives: the trough of the sluice, the pumps, the belts as far as they hang low, and the mammoth. A hired driver keeps to the way it was shown and goes through, so nothing here can hold a crew up.
const yard = () => { const box = (p, a0, a1, hw, yaw = p.yaw) => { const a = (a0 + a1) / 2, x = p.x + Math.cos(yaw) * a, z = p.z + Math.sin(yaw) * a; return { x, z, y: groundAt(x, z), yaw, hl: (a1 - a0) / 2, hw }; }, m = S.mam.at; return [...SL.on ? [box(SL, HOP_R, HOP_R + SL_LEN[S.up.sluice], 0.75)] : [], ...PUMPS.filter(p => p.on).map(p => box(p, -0.6, 0.6, 0.5)), ...BELTS.filter(b => b.on).map(b => box(b, -1, 0.6 * BELT_L, 0.6)), ...m ? [box({ x: m[0], z: m[1] }, -1.3, 1.3, 0.8, m[2])] : []]; };
const bump = (v, x, z, yaw) => { const on = o => { const d = overlap(v, x, z, yaw, o), e = d && overlap(v, v.x, v.z, v.yaw, o); return d > e + 1e-6 && e < 0.25; }; return VEHS.find(o => o !== v && on(o)) || S.built.concat(yard()).find(o => o.hl && on(o)); }; // one that a driver, a belt or a pump has put deep inside another holds nothing: between two of them no way out was left
const jolt = (v, k) => { const a = v.cab === undefined ? 0 : v.cab - v.yaw; v.rock = (v.rock || 0) + k * Math.cos(a); v.sway = (v.sway || 0) + k * Math.sin(a); }; // a knock at the working end lifts that end
// How far off the middle of v machine o stands ahead of it, from -1 to 1, + to its right: the middle of the part of its front that o covers.
function sideOf(v, o, sp) {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw), oc = Math.cos(o.yaw), os = Math.sin(o.yaw), dx = o.x - v.x, dz = o.z - v.z; if ((dx * c + dz * s) * sp <= 0) return 0;
  const w = Math.abs(oc * s - os * c) * o.hl + Math.abs(oc * c + os * s) * o.hw, at = dz * c - dx * s; return (Math.max(at - w, -v.hw) + Math.min(at + w, v.hw)) / 2 / v.hw;
}
// Caught by a corner only, a machine scrapes past: pushed aside, turned a little and held back a touch, so the corner that swings forward has room.
function scrape(v, side, sp) {
  if (Math.abs(side) < 0.45) return false;
  const g = Math.sign(side), q = Math.abs(sp) * DT, b = 0.2 * sp * DT, x = v.x + Math.sin(v.yaw) * g * 0.5 * q - Math.cos(v.yaw) * b, z = v.z - Math.cos(v.yaw) * g * 0.5 * q - Math.sin(v.yaw) * b, a = v.yaw - g * Math.sign(sp) * 0.3 * q / v.hl, r = HOP_R + v.hl - 1.2;
  if (bump(v, x, z, a) || inHop(x, z, r) && !inHop(v.x, v.z, r) || x < 1 + v.hl || x > LX - 1 - v.hl || z < 1.2 + v.hw || z > LZ - 1.2 - v.hw || tilt(pose(x, z, a, v.hl, v.hw)) >= MAXT) return false;
  v.x = x; v.z = z; if (v.cab !== undefined) v.cab += a - v.yaw; v.yaw = a; v.moved = 0.3 * sp; v.go *= 0.96; sfx('crunch', 0, 260); return true;
}
function drive(v, thr0, trn0) {
  const brisk = 1 / (1 + 0.8 * (v.load.v / v.cap || 0)), near = (a, b, up, down) => a + clamp(b - a, -DT * (a * b < 0 || Math.abs(b) < Math.abs(a) ? down : up), DT * (a * b < 0 || Math.abs(b) < Math.abs(a) ? down : up));
  const go0 = v.go || 0, y0 = v.y, w0 = v.yaw; v.sw = near(v.sw || 0, trn0, 5 * brisk, 8); const trn = Math.abs(v.sw) < 0.01 ? 0 : v.sw; v.go = near(v.go || 0, v.spd * thr0, 2 * v.spd * brisk, v.steer ? 4 * v.spd * brisk : 5 * v.spd); if (!thr0 && Math.abs(v.go) < 0.02 * v.spd) v.go = 0; const thr = v.go / v.spd;
  const now = pose(v.x, v.z, v.yaw, v.hl, v.hw); v.blocked = false; v.moved = 0; v.thr = Math.abs(thr) || (trn ? 0.5 : 0); v.fwd = thr > 0;
  if (thr || trn) {
    let grip = 0; for (const a of [-0.7, 0.7]) for (const b of [-1, 1]) grip += wetGrip(v.x + Math.cos(v.yaw) * a * v.hl - Math.sin(v.yaw) * b * v.hw, v.z + Math.sin(v.yaw) * a * v.hl + Math.cos(v.yaw) * b * v.hw, v.steer) / 4; // under its four corners
    if (grip < 0.75) tipOnce('mud', MUD_TIP); else if (grip > 1.15) tipOnce('road', ROAD_TIP);
    const sp = v.spd * thr * (v.gear || 1) * grip * (1 - 0.6 * Math.min(1, Math.max(0, Math.sin(now.pitch) * thr) * 1.6)); // slower uphill, and in mud or deep water
    let went = false;
    const to = v.hand && railTo(v, Math.abs(sp) * DT); // a hired driver keeps to the way it was shown
    for (const [m, t] of to ? [[1, 1]] : [[1, 1], [1, 0], [0, 1]]) { // both, or only the travel, or only the turn
      if (!to && ((m && !thr) || (t && !trn) || (!m && !t))) continue;
      const yaw = to ? to.yaw : v.yaw + t * trn * v.turn * DT * (v.steer ? thr : 1); // a truck steers only while it rolls

      const nx = to ? to.x : clamp(v.x + m * Math.cos(yaw) * sp * DT, 1 + v.hl, LX - 1 - v.hl), nz = to ? to.z : clamp(v.z + m * Math.sin(yaw) * sp * DT, 1.2 + v.hw, LZ - 1.2 - v.hw), p = pose(nx, nz, yaw, v.hl, v.hw);
      if (!to && m && nx === v.x && nz === v.z) continue; // at the edge of the map the wheels stand still too
      { const r = HOP_R + v.hl - 1.2; if (inHop(nx, nz, r) && !inHop(v.x, v.z, r)) continue; } // the hopper stands in the way: a machine gets its tail or its blade over it, and no further
      if (!to) { const o = bump(v, nx, nz, yaw); if (o) { if (m && scrape(v, sideOf(v, o, sp), sp)) { went = true; break; } if (Math.abs(sp) > 0.8 && m) { sfx('slam', 0, 600); v.rock = -0.35 * Math.sign(sp); } v.go *= 0.5; continue; } const w = m && stoneAt(v, nx, nz, yaw, sp); if (w > 1 && scrape(v, stoneLat, sp)) { went = true; break; }
      if (w > 1) { if (Math.abs(sp) > 0.8) { sfx('slam', 0, 600); v.rock = -0.35 * Math.sign(sp); tipOnce('stonebig', '<b>That boulder is too heavy to shove.</b> A dozer moves nearly all of them. A <b>Rock Breaker</b> or a powder charge splits it, and it rolls into a hole dug beside it.'); } v.go *= 0.5; continue; } if (w) v.go *= 1 - 0.07 * w * w; }
      if (tilt(p) < MAXT || tilt(p) <= tilt(now)) { v.moved = m * sp * (to ? to.far : 1); if (to) { v.crew.e = to.e; if (to.ext >= 0) v.crew.ext = to.ext; if (v.crew.off) v.crew.off = to.j > 0.01 ? v.crew.off.with(3, to.j) : null; } v.x = nx; v.z = nz; if (v.cab !== undefined) v.cab += yaw - v.yaw; v.yaw = yaw; went = true; break; }
    }
    if (went) { packUnder(v); if (Math.abs(v.moved) > 2 && beat % 3 === 0 && dusty(v.x, v.z)) { const a = -v.hl * Math.sign(v.moved), b = v.hw * (beat % 2 ? 1 : -1); dust(v.x + Math.cos(v.yaw) * a - Math.sin(v.yaw) * b, v.y + 0.15, v.z + Math.sin(v.yaw) * a + Math.cos(v.yaw) * b, 0.12 * v.s); } if (v.moved && pool(nearI(v.x, v.z)) > 0.06) wade(v); if (v.moved && pool(nearI(v.x, v.z)) > 0.03 && parts.length < 300) puff(v.x + rand(-v.hl, v.hl), v.y + 0.15, v.z + rand(-v.hw, v.hw), 1, WATERC, 1.6, 0.35); } else { v.blocked = true; if (Math.abs(sp) > 0.8) { sfx('crunch', 0, 600); v.rock = -0.35 * Math.sign(sp); } v.go *= 0.5; } // held at an edge or a wall, it has no way on it when it comes free
  }
  v.jam = clamp((v.jam || 0) + (v.blocked ? DT : -2 * DT), 0, 2); const p = pose(v.x, v.z, v.yaw, v.hl, v.hw); v.y += (p.y - v.y) * 0.25; v.pitch += (p.pitch - v.pitch) * 0.2; v.roll += (p.roll - v.roll) * 0.2;
  v.rock = (v.rock || 0) + (((v.go - go0) / DT / v.spd * 0.012 + (LADEN[v.kind] || 0) * v.load.v / v.cap + (v.tug || 0) * Math.cos(v.cab - v.yaw || 0) - (v.lean || 0)) * 150 - (v.rock || 0) * 9) * DT; v.lean = (v.lean || 0) + v.rock * DT; // it sits back on its springs as it gathers way and dips as it stops: only to look at
  if (v.steer) { // and on wheels: it sinks under a load, jolts over rough ground and rolls out of a turn. frameOf moves the body, stand() keeps the wheels down
    const vy = (v.y - y0) / DT; v.bob = (v.bob || 0) - 0.5 * (vy - (v.vy || 0)) + ((0.1 * v.s * (1 - v.load.v / v.cap) - (v.sag || 0)) * 130 - (v.bob || 0) * 6) * DT; v.vy = vy; v.sag = clamp((v.sag || 0) + v.bob * DT, -0.06 * v.s, 0.2 * v.s);
  }
  v.sway = (v.sway || 0) + (((v.steer ? 0.008 * v.moved * (v.yaw - w0) / DT : 0) + (v.tug || 0) * Math.sin(v.cab - v.yaw || 0) - (v.heel || 0)) * 90 - (v.sway || 0) * 6) * DT; v.heel = (v.heel || 0) + v.sway * DT;
}
const LADEN = { loader: -0.03, truck: 0.012 }; // how far a full load tips the nose of one up
// What a working machine throws up: dirt off its wheels, smoke from its stack, lumps that roll down the pile ahead of its blade. Every screen makes its own, and nothing of it is ground.
function stir(v) {
  v.odo = (v.odo || 0) + (v.moved || 0) * DT; // how far it has rolled, for its wheels
  if (v.jet && parts.length < 220) for (let n = 0; n < 2; n++) { const a = rand(0, 6.283), w = rand(0.6, 2.2); fling([v.jx, groundAt(v.jx, v.jz) + 0.1, v.jz], [Math.cos(a) * w, rand(1, 3.2), Math.sin(a) * w], rand(0.3, 0.6), n && beat % 3 ? FOAM : beat % 2 ? DIRTS[beat % 3] : WATERC, 8, rand(0.03, 0.07)); if (!(beat % 8)) fling([v.jx, groundAt(v.jx, v.jz) + 0.4, v.jz], [rand(-0.5, 0.5), rand(0.3, 0.8), rand(-0.5, 0.5)], rand(0.3, 0.6), '226,238,244', -0.2, 0.15, -1); } // spray, mud and mist where the jet strikes
  const pull = Math.max(v.thr || 0, v.strain || 0, v.jet || (v.float && v.dig) ? 0.6 : 0); if (parts.length < 260 && STACK[v.kind] && (v.say || driverOf(v)) && Math.random() < 0.08 + 0.45 * pull * (0.4 + (v.strain || 0) + (1 - Math.min(1, v.gear || 1)))) fling(pipe(v), [rand(-0.15, 0.15), rand(0.7, 1.2), rand(-0.15, 0.15)], rand(0.8, 1.4), SMOKE, 0.2, 0.08, -1);
  if (parts.length > 260 || v.float) return; const c = Math.cos(v.yaw), s = Math.sin(v.yaw), at = (a, b, y) => [v.x + c * a - s * b, y, v.z + s * a + c * b], go = v.moved || 0, w = Math.abs(go);
  if (Math.random() < w * 0.09) {
    const b = Math.random() < 0.5 ? -v.hw : v.hw, p = at(-Math.sign(go) * v.hl * 0.9, b, 0), i = nearI(p[0], p[2]); p[1] = hgt[i] + 0.06;
    if (wat[i] < 0.02) { const t = topType(i), col = t === T_RUBBLE ? ROCKS : t === T_GRAV || t === T_GRAVEL ? GRAVELS : DIRTS; if (t !== T_SOIL || trod[i] > 60 || damp[i]) fling(p, [-c * go * 0.25 + rand(-0.4, 0.4), rand(0.5, 1.4), -s * go * 0.25 + rand(-0.4, 0.4)], rand(0.4, 0.7), col[beat % 3], 5, rand(0.025, 0.05)); }
  }
  const B = v.bl || v; if (go > 0.2 && B.pile > 0.4 * YDV && Math.random() < 0.5) { // off the crest of the pile and down its face
    const p = at(v.hl + FACE + rand(0.2, 0.9) * v.s, rand(-0.8, 0.8) * v.hw, 0), i = nearI(p[0], p[2]); p[1] = groundAt(p[0], p[2]) + 0.08;
    if (fill[i] > 0.1) fling(p, [c * (go + rand(0.3, 1.1)) + rand(-0.4, 0.4), rand(0.3, 1), s * (go + rand(0.3, 1.1)) + rand(-0.4, 0.4)], rand(0.5, 0.9), LUMPS[[0, 2, 1][skin[i]]][beat % 3], 6, rand(0.04, 0.085), 1);
  }
}
const pipe = v => { const [a, y, b] = STACK[v.kind], h = v.cab === undefined || v.kind === 'mon' ? v.yaw : v.cab, c = Math.cos(h) * v.s, s = Math.sin(h) * v.s; return [v.x + c * a - s * b, v.y + y * v.s, v.z + s * a + c * b]; };
const STACK = { dozer: [0.9, 2.05, -0.25], truck: [0.95, 2.25, -0.6], ex: [-0.95, 2.45, 0.45], drag: [-0.95, 2.45, 0.45], loader: [-1.1, 1.9, -0.3], scraper: [2.55, 2.0, -0.26], dredge: [-1.7, 3.3, -0.6], mon: [-0.62, 1.12, -0.12] }; // where each kind's exhaust stands, along, up and across, for a frame of size 1
const fling = (p, v, life, col, g, size, land = 0) => parts.push({ p, v, life, col, g, size, land }), SMOKE = '46,46,52', WOODSMOKE = '168,166,162'; // land: 1 it comes to rest on the ground, where a speck falls through; -1 smoke, that swells as it goes
// Frame of a machine: P its place, f u s its forward, up and side.
function frameOf(v, sprung = 1) { // sprung 0: as its wheels stand, without the play of the springs
  const cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), ph = v.pitch + sprung * (v.lean || 0), rl = v.roll + sprung * (v.heel || 0), cp = Math.cos(ph), sp = Math.sin(ph);
  const f = [cy * cp, sp, sy * cp], s0 = [-sy, 0, cy], u0 = cross(s0, f), s = add(scale(s0, Math.cos(rl)), u0, Math.sin(rl));
  return { P: [v.x, v.y + sprung * (v.sag || 0), v.z], f, u: cross(s, f), s };
}
function quat(X, Y, Z) { // rotation that takes the x, y and z axes to X, Y and Z
  const m00 = X[0], m11 = Y[1], m22 = Z[2], tr = m00 + m11 + m22; let w, x, y, z, S;
  if (tr > 0) { S = Math.sqrt(tr + 1) * 2; w = S / 4; x = (Y[2] - Z[1]) / S; y = (Z[0] - X[2]) / S; z = (X[1] - Y[0]) / S; }
  else if (m00 > m11 && m00 > m22) { S = Math.sqrt(1 + m00 - m11 - m22) * 2; w = (Y[2] - Z[1]) / S; x = S / 4; y = (Y[0] + X[1]) / S; z = (Z[0] + X[2]) / S; }
  else if (m11 > m22) { S = Math.sqrt(1 + m11 - m00 - m22) * 2; w = (Z[0] - X[2]) / S; x = (Y[0] + X[1]) / S; y = S / 4; z = (Z[1] + Y[2]) / S; }
  else { S = Math.sqrt(1 + m22 - m00 - m11) * 2; w = (X[1] - Y[0]) / S; x = (Z[0] + X[2]) / S; y = (Z[1] + Y[2]) / S; z = S / 4; }
  return { x, y, z, w };
}
// Where machines are delivered: a row on the north bench. firm: the nearest level, dry stand to a point that no other machine is on.
const lot = n => { const x = 31 + n * 6; return [x, Math.min(LZ - 4, creekZ(x) + 9)]; };
function firm(x, z, v) {
  const arm = q => q.kind === 'ex' ? 1.4 * q.s : q.kind === 'drag' ? 2.8 * q.s : 0, len = q => q.hl + arm(q) + (q.kind === 'loader' ? 1.5 * q.s : q.kind === 'dozer' ? 0.8 * q.s : q.kind === 'truck' ? 0.4 * q.s : 0); // with its bucket or blade. arm: how far the middle of a digger and its boom lies ahead of the digger
  for (let r = 0; r <= 20; r += 2) for (let a = 0; a < (r ? 8 : 1); a++) {
    const px = clamp(x + r * Math.cos(a * 0.785), 2 + v.hl, LX - 2 - v.hl), pz = clamp(z + r * Math.sin(a * 0.785), 2 + v.hl, LZ - 2 - v.hl);
    if (tilt(pose(px, pz, 0, v.hl, v.hw)) < 0.2 && wat[nearI(px, pz)] < 0.05 && !VEHS.some(q => q !== v && Math.hypot(q.x + arm(q) * Math.cos(q.cab || 0) - px - arm(v), q.z + arm(q) * Math.sin(q.cab || 0) - pz) < len(q) + len(v) + 0.5) && ![...STONES, ...TREES].some(q => (q.r || q.in && !q.t) && Math.hypot(q.x - px, q.z - pz) < (q.r || 0.3) + v.hl)) return [px, pz];
  }
  return [x, z];
}
function addVeh(v) {
  if (!v.float) [v.x, v.z] = firm(v.x, v.z, v);
  Object.assign(v, { y: 0, pitch: 0, roll: 0, blocked: false, moved: 0, load: newLoad(), home: [v.x, v.z] }); v.y = pose(v.x, v.z, v.yaw, v.hl, v.hw).y; if (posing) return v; // for its photograph only
  v.body = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(v.x, v.y, v.z));
  world.createCollider(R.ColliderDesc.cuboid(v.hl + 0.1, 0.55 * v.s, v.hw + 0.25).setTranslation(0, 0.6 * v.s, 0).setFriction(0.5), v.body);
  if (NOSE[v.kind]) world.createCollider(R.ColliderDesc.cuboid(NOSE[v.kind] / 2, 0.45 * v.s, v.hw + 0.25).setTranslation(v.hl + NOSE[v.kind] / 2, 0.55 * v.s, 0).setCollisionGroups(0x00020004), v.body); // its blade, which only boulders meet: loose dirt goes by the ground it lies on
  VEHS.push(v); return v;
}
// Loose dirt poured from a load at a point: n balls this tick, set side by side along (ax, az) so no two start in the same spot.
let pourK = 0;
function pour(load, n, x, y, z, ax, az, across, vy = -5, vx = 0, vz = 0) {
  for (; n > 0 && load.v > 0; n--) {
    if (load.v < BV - 1e-9) { spill(x, z, load); return; } // the last of it, less than one ball
    const a = (pourK % across - (across - 1) / 2) * 0.27, b = ((pourK / across | 0) % 2 - 0.5) * 0.3, j = Math.sin(pourK * 12.9898) * 0.3, [g, rk] = ballOf(load); pourK++;
    spawnBall(x + az * b + ax * a, y, z - ax * b + az * a, vx + j, vy, vz - j, g, rk);
  }
}

// ---------- excavator. cab: world heading of the house and arm. d, ty: the bucket tip, as distance out from the boom pivot and height.
// The frame sets reach and base figures, and whether there is a blade (blade: yards it holds, its push, its height), the Bucket upgrade scales the load, Breakout Force scales the digging force. force: yards of topsoil broken out a second.
const EX_BASE = [{ cap: 6, br: 0.5, f: 6, s: 0.85, spd: 2.8, arm: 3.2, blade: { cap: 3, push: 1.5, bh: 0.5 } }, { cap: 12, br: 0.62, f: 11, s: 1, spd: 3.2, arm: 3.7 }, { cap: 22, br: 0.8, f: 20, s: 1.3, spd: 3.6, arm: 4.2 }], BUCKET = [1, 1.5, 2.2], FORCE = [1, 1.6, 2.6, 4.2];
function exStats(v) { const e = EX_BASE[v.tier], k = BUCKET[S.up.bucket]; v.cap = Math.round(e.cap * k) * YDV; v.br = e.br * Math.sqrt(k); v.force = e.f * FORCE[S.up.force] * YDV; }
function makeEx(tier, [x, z]) {
  const e = EX_BASE[tier], s = e.s;
  const v = addVeh({ kind: 'ex', tier, s, x, z, yaw: 0, hl: 1.5 * s, hw: 0.9 * s, spd: e.spd, turn: 1.3, cab: 0, d: 3.5 * s, ty: 1.5, L1: 3.4 * s, L2: 2.6 * s, swing: 1.6, armSpd: e.arm, tool: 0, acc: 0 });
  if (e.blade) v.bl = { cap: e.blade.cap * YDV, push: e.blade.push * YDV, bh: e.blade.bh, blade: RAISE }; // a mini excavator has a small dozer blade ahead of its tracks
  exStats(v); v.ty = v.y + 1.5; return v;
}
// hf: the level heading of the arm. cf, cs: the house on the tilted deck. piv: the boom pivot. tip: the bucket tip.
function exFrame(v) {
  const F = frameOf(v), s = v.s, hf = [Math.cos(v.cab), 0, Math.sin(v.cab)], cf = norm(add(hf, F.u, -dot(hf, F.u))), cs = cross(cf, F.u);
  const piv = add(add(F.P, F.u, 1.5 * s), cf, 0.7 * s);
  return Object.assign(F, { hf, cf, cs, piv, tip: [piv[0] + hf[0] * v.d, v.ty, piv[2] + hf[2] * v.d] });
}
// G in an excavator or a dragline holds the floor of the hole: the bucket cuts no deeper than the ground under it now, or than the level of a county pad or cellar it stands over.
function floorKey(v, x, z) {
  v.gk = v.gk ? 0 : 1; v.trim = 0; v.gy = groundAt(x, z); sfx('beep', v.gk ? 540 : 360);
  const j = S.job; if (v.gk && j && (j.k === 'pad' || j.k === 'cellar' || j.k === 'pond') && Math.min(jobFar(j, { x, z }), inp.C ? jobFar(j, inp.C) : 9) < 2 && Math.abs(j.y - v.gy) < 4) { v.gy = j.y; floater(x, v.gy + 1.6, z, 'the bucket takes the level of the ' + j.k, '#8fc45a', 13); }
}
function gulp(v, x, y, z) { // loose dirt at the bucket goes into it
  for (let k = balls.length - 1, n = 0; k >= 0 && n < 12 && v.load.v + BV <= v.cap; k--) { const p = balls[k].translation(); if (Math.hypot(p.x - x, p.y - y - 0.2, p.z - z) > v.br + 0.15) continue; takeBall(v.load, k); n++; }
}
// How far v[k] goes this tick toward a point that is `to` away: at most at pace spd, with the weight of the arm behind it. It gathers way, slows down before it is there and does not run past.
function heave(v, k, to, spd) {
  const w = 'w' + k, acc = 5 * spd, want = Math.sign(to) * Math.min(spd, Math.sqrt(1.6 * acc * Math.abs(to))); v[w] = (v[w] || 0) + clamp(want - (v[w] || 0), -acc * DT, acc * DT);
  if (v[w] * to >= 0 && Math.abs(v[w] * DT) >= Math.abs(to)) { v[w] = 0; return to; } return v[w] * DT;
}
function tickEx(v, driven) {
  const C = driven ? inp.C : null, wantDig = driven && inp.dig, wantDump = driven && inp.dump;
  if (v.bl) { // F held, the blade comes down level with the tracks, to cut and push. Let go, it lifts over what it pushed.
    v.bl.blade += clamp((driven && inp.f ? v.bl.rest || 0 : RAISE) - v.bl.blade, -1.5 * DT, 1.5 * DT); v.gear = 1; tickBlade(v, v.bl, driven); if (driven && inp.f) tipOnce('mini', '<b>Blade.</b> Hold <kbd>F</kbd> and the blade comes down level with the tracks: going forward it cuts what stands above them and pushes it ahead, about 3 yards at a time. Let go and it lifts over the pile. Push the pile up to the hopper and it goes in.');
  }
  const off = C ? angTo(v.cab, Math.atan2(C.z - v.z, C.x - v.x)) : 0; v.cab += heave(v, 'cab', off, v.swing);
  if (driven && edge.q && S.up.breaker) { v.ty += wristOf(v); v.tool = v.tool ? 0 : 1; v.ty -= wristOf(v); sfx('beep', 520); tipOnce('hammer', '<b>Rock breaker.</b> Rest the tip on hard ground and hold <b>left click</b>: it shatters where it stands, and the bucket can scoop the rubble. <kbd>Q</kbd> swaps back to the bucket.'); }
  const F = exFrame(v), ham = v.tool === 1, bite = ham ? 0.05 : BITE, at = q => q.r && !q.held && Math.hypot(q.x - F.tip[0], q.z - F.tip[2]) < q.r + 0.15, digging = wantDig && !v.held && (ham || v.load.v < v.cap - 1e-6) && Math.abs(off) * v.d < (S.time - v.bit < 0.3 ? 2.5 : 1), reach = v.L1 + v.L2, big = digging && STONES.find(at), under = big && ham ? crownAt(big, F.tip[0], F.tip[2]) : groundAt(F.tip[0], F.tip[2]); // big: the boulder at the tip. The bucket goes down only where the miner points: on a long swing it stays up, and does not fill with whatever lies on the way
  if (driven && edge.g) floorKey(v, F.tip[0], F.tip[2]); if (driven && edge.wheel) trimKey(v);
  const floor = v.gk && !ham ? v.gy : -1e9;
  if (v.held && !v.held.r) v.held = null;
  let wd = clamp(C ? Math.hypot(C.x - F.piv[0], C.z - F.piv[2]) : v.d, 0.27 * reach, 0.97 * reach);
  // Digging, the tip presses BITE into the ground under it and follows the ground down. Otherwise it is carried clear of the ground.
  let wy = digging ? Math.max(floor, under - bite) : Math.max(groundAt(F.tip[0], F.tip[2]), groundAt(F.piv[0] + F.hf[0] * wd, F.piv[2] + F.hf[2] * wd)) + (wantDump ? 1.7 : 1.2);
  if (!digging) { const sw = clamp(off, -0.5, 0.5), over = k => { const a = v.cab + k * sw, r = k > 1 ? wd : v.d, x = F.piv[0] + r * Math.cos(k > 1 ? v.cab + off : a), z = F.piv[2] + r * Math.sin(k > 1 ? v.cab + off : a); return VEHS.find(o => o.kind === 'truck' && hullFar(o, x, z) < 0.3); }, bed = over(0) || over(0.5) || over(1) || over(2); if (bed) wy = Math.max(wy, deckY(bed) + 1.1); } // clear of the sides of a truck: on the way in, over the bed and on the way out
  const ry = wy + wristOf(v) - F.piv[1], len = Math.hypot(wd, ry), lim = clamp(len, v.L1 - v.L2 + 0.5, reach - 0.1); // the arm reaches only so far
  if (len !== lim) { wd *= lim / len; wy = F.piv[1] + ry * lim / len - wristOf(v); }
  v.d += heave(v, 'd', wd - v.d, v.armSpd); v.ty += heave(v, 'ty', wy - v.ty - (digging && len === lim ? 0.6 : 0), v.armSpd); // digging, it does not slow down for the ground
  const tx = F.piv[0] + F.hf[0] * v.d, tz = F.piv[2] + F.hf[2] * v.d, g = groundAt(tx, tz), near = Math.max(Math.abs(off) * v.d, Math.abs(wd - v.d)) < (S.time - (v.pourT || -9) < 0.3 ? 2.5 : 0.8); // near: the bucket hangs over the place the miner points at. Held down on the way there, the right button waits for it, so nothing falls beside the truck
  const low = digging ? Math.max(floor, (big && ham ? under : g) - bite) : g + 0.05, hit = v.ty < low ? -v.wty / v.armSpd : 0; if (hit > 0) v.wty = 0; v.ty = Math.max(v.ty, digging ? low : lerp(v.ty, low, 0.35)); // swung into a bank or a heap, it is lifted over that in a few ticks, without a jerk
  if (hit > 0.3) { jolt(v, 0.6 * hit); sfx('drop', 0, 200); if (dusty(tx, tz)) dust(tx, g + 0.1, tz, 0.1 * v.s); } // the bucket lands
  if (v.held) { const q = v.held; q.b.setNextKinematicTranslation({ x: tx, y: v.ty + 0.25 * v.s + 0.5 * q.r, z: tz }); if (wantDump && near && v.ty > g + 0.6) { letGo(q); v.held = null; } }
  else if (big && !ham && !v.load.v && v.ty < big.y + 0.5 * big.r) { if (big.r <= LIFT * v.s) { v.held = big; big.held = true; big.b.setBodyType(R.RigidBodyType.KinematicPositionBased, true); sfx('clink'); } else tipOnce('stoneex', '<b>Too big for this bucket.</b> Dig the ground out from under it and it rolls, or split it with a <b>Rock Breaker</b>.'); }
  v.hard = 0; v.stop = 0; let strain = 0;
  if (big && ham) { if (v.ty < under + 0.1) { big.hp -= v.force * BRK[S.up.breaker] * DT / (5 * stoneV(big)); big.mv = true; strike(tx, under + 0.05, tz); if (big.hp <= 0) split(big); } }
  else if (v.held) ; else if (digging && ham) { // the breaker digs nothing: it shatters hard ground under its tip to fill or rubble, and cracks run on into the ground around
    if (v.ty < g + 0.1) {
      const cols = []; let need = 0; LOOSE.stop = 0;
      for (let ix = Math.max(0, Math.ceil((tx - 0.4) / CS)); ix * CS <= tx + 0.4 && ix <= NX; ix++) for (let iz = Math.max(0, Math.ceil((tz - 0.4) / CS)); iz * CS <= tz + 0.4 && iz <= NZ; iz++) {
        const i = vi(ix, iz), r = 0.5 - loose(i); if (Math.hypot(ix * CS - tx, iz * CS - tz) > 0.4 || r < 0.01) continue;
        if (!own[i]) { offClaim(); continue; } cols.push(i, r); need += loosen(i, r, 0, BRKTO);
      }
      const k = need > 0 ? Math.min(1, v.force * BRK[S.up.breaker] * DT / need) : 0;
      for (let c = 0; c < cols.length; c += 2) loosen(cols[c], cols[c + 1], k, BRKTO);
      if (need > 0) strike(tx, g + 0.1, tz); v.stop = LOOSE.stop;
    }
  } else if (digging) {
    const sunk = pool(nearI(tx, tz)) > FLOOD; if (sunk) { v.wetT = S.time; tipOnce('exwet', WET_TIP); } // under water a bucket comes up half full. What it does not hold stays in the hole
    const got = dig(v.load, sunk ? Math.max(v.load.v, v.cap * 0.5) : v.cap, tx, v.ty, tz, v.br, v.force * DT); S.stats.dug += got / YDV; if (got) { v.bit = S.time; v.bitAt = [tx, tz]; } v.hard = DIG.hard; v.stop = DIG.stop; if (DIG.off) offClaim();
    if (got && v.hard === T_ICE) { if (beat % 5 === 0) puff(tx, g + 0.1, tz, 2, ICES[beat % 3], 2, 0.4); tipOnce('exice', '<b>Ice.</b> In winter the creek and every pond are solid down to the bed. A bucket breaks the ice out like rock, a rock breaker or a charge of powder does it faster, and the ground lies under it. Ice in a load is only weight.'); }
    // overmatched: the bucket shudders and the engine lugs
    if (!got && v.stop) { strain = 1; if (S.time % 0.2 < DT) { sfx('clink', 0, 200); puff(tx, g + 0.1, tz, 2, SPARK, 3, 0.2, 0); } tipOnce('exrock', 'Solid ground. No bucket breaks that.'); }
    else if (DIG.k < 0.5 && TOUGH[v.hard] >= 7) { strain = 1 - DIG.k; sfx('groan', 0, 180); if ((v.strainT += DT) > 1.2) tipOnce('extough', 'Tough ground. It will break, slowly: hold the bucket hard against it. More <b>Breakout Force</b> rips it faster, and a narrower bucket bites better than a wide one.'); }
    gulp(v, tx, v.ty, tz);
  }
  if (!digging && S.time - v.bit < 1 && v.load.v > 0.4 * v.cap && beat % 4 === 0) puff(tx + rand(-v.br, v.br) * 0.7, v.ty + 0.2, tz + rand(-v.br, v.br) * 0.7, 1, DIRT, 0.3, 0.9, 9, 0.06); // crumbs run off a full bucket as it comes up
  if (!strain) v.strainT = 0; v.strain = lerp(v.strain || 0, strain, 0.12); v.tug = (0.06 * v.strain - 0.035 * (v.held ? 1 : v.load.v / v.cap)) * v.d / reach; // hard ground lifts the tracks at the bucket, a full bucket weighs them down
  if (wantDump && near && v.load.v > 0 && v.ty > g + 0.6) { v.pourT = S.time; const across = Math.max(2, Math.floor(2 * v.br / 0.27)); v.acc += across * 2 / 3.5; const n = v.acc | 0; v.acc -= n; pour(v.load, n, tx, v.ty + 0.1, tz, -F.hf[2], F.hf[0], across); sfx('drop', 0, 70); } else v.acc = 0;
}
function offClaim() { if (S.time - (S.nagT || -9) > 5) { S.nagT = S.time; toast('Not your ground. The catalog (<kbd>B</kbd>) sells the parcels along your lines.'); } }

// ---------- fx: what the game says on the screen. A floater is a line of text that rises from a point of the world. A puff is a burst of specks.
const floaters = [], parts = [];
function floater(x, y, z, text, col = '#ffd23f', size = 15) { heard(['f', x, y, z, text, col, size], 1); floaters.push({ p: [x, y, z], text, col, life: 1.6, size }); }
const DUST = [0.66, 0.57, 0.45], dusty = (x, z) => { const i = nearI(x, z); return wat[i] <= 0 && damp[i] < 60 && !stormK() && (fill[i] > 0.02 ? skin[i] < 2 : trod[i] > 90); }; // dusty: dry loose ground or a dry road
const dust = (x, y, z, size = 0.1) => { if (parts.length < 200) puff(x, y, z, 1, DUST, 0.5, 1.5, -0.3, size, -2); };
function puff(x, y, z, n, col, sp = 2, life = 0.5, g = 6, size = 0.035, land = 0) { heard(['p', x, y, z, n, col, sp, life, g, size, land], 1); for (let i = 0; i < n && parts.length < 400; i++) parts.push({ p: [x, y, z], v: [rand(-sp, sp), rand(-0.3 * sp, sp), rand(-sp, sp)], life: life * rand(0.6, 1), col, g, size: size * rand(0.6, 1.4), land }); }
// One message stands on the screen at a time. What the miner has just done, and what matters at once, takes the place of the one before it. The rest waits its turn (wait: 1 for news, or the key of a tip):
// news for a free screen, a tip for one that has been quiet for QUIET seconds. A tip that nothing has made true again for 8 s drops out, and comes back when it is true again.
const LINE = [], QUIET = 4; let UP = { till: -1e9 }; // LINE: what waits. UP: the last one shown, and until when it stands
function toast(msg, ms = 4200, all = NET.all, wait = 0) { if (!heard(['t', msg, ms, 0, wait && 1], all)) return; if (!wait && !UP.wait && performance.now() - UP.till + UP.ms < 500) wait = 1; /* two at the same moment: both can be read */ if (UP.wait && !wait && UP.till - performance.now() > UP.ms / 2) LINE.push({ ...UP, at: S.time }); /* cut short, it comes again */ const q = { msg, ms, wait, at: S.time }; if (wait) LINE.push(q); else say(q); }
let coachWas = '';
const fit = el => { el.style.width = ''; const r = document.createRange(); r.selectNodeContents(el); const w = r.getBoundingClientRect().width * el.offsetWidth / el.getBoundingClientRect().width; /* the panels are scaled down in a small window */ if (w) el.style.width = Math.ceil(w + el.offsetWidth - el.clientWidth + 2 * parseFloat(getComputedStyle(el).paddingLeft)) + 1 + 'px'; }; // a box as wide as its longest line: balanced lines leave a box of two lines half empty
function say(q) { UP = q; q.till = performance.now() + q.ms; const d = document.createElement('div'); d.className = 'toast'; d.innerHTML = q.msg; $('toasts').replaceChildren(d); fit(d); }
function nextToast() {
  const quiet = (performance.now() - UP.till) / 1000; if (quiet > 0) $('toasts').replaceChildren(); if (S.mode !== 'play') return;
  for (const q of LINE.slice()) if (S.time - q.at > (q.wait === 1 ? 30 : 8)) { LINE.splice(LINE.indexOf(q), 1); delete S.tips[q.wait]; }
  const q = LINE.find(q => q.wait === 1) || LINE.at(-1); if (q && quiet > (q.wait === 1 ? 0.5 : QUIET)) { LINE.splice(LINE.indexOf(q), 1); say(q); }
}
function tipOnce(k, msg) { const q = LINE.find(q => q.wait === k); if (q) q.at = S.time; if (S.tips[k] || S.step && S.step < 6 || PL !== ME && NET.role !== 'host') return; S.tips[k] = 1; toast(msg, clamp(40 * msg.length, 5000, 12000), 1, k); } // a tip is shown once, so every miner reads it
function addGold(amt, p, pop) {
  S.gold += amt; S.stats.career += amt;
  if (!pop) return;
  const big = amt >= 8;
  floater(p[0], p[1] + 0.7, p[2], (big ? 'NUGGET ' : amt < 0.3 ? 'speck ' : '') + '+$' + (amt * saleMult()).toFixed(amt < 10 ? 2 : 0), big ? '#fff6b0' : '#ffd23f', big ? 22 : 15);
  puff(p[0], p[1] + 0.3, p[2], big ? 14 : 4, GOLDC, 1.5, 0.7, 3, 0.03);
  if (big) sfx('nugget'); else sfx('gold', amt, 40);
}

// ---------- the miners on foot. x, z: where a miner stands. y: the height of the boots. face: heading. load: what is in the buckets.
// inp: the keys and buttons the miner holds, and C, the point of ground under the cursor. edge: keys pressed since the last tick. placing: the sluice or the pump the miner is finding a place for.
// PLAYERS holds every miner on the claim. ME is the one this screen follows and this keyboard and mouse drive.
// PL, inp and edge are the miner whose turn it is. tick() gives each a turn; outside tick() the turn is ME's, so the drawing, the HUD and the coach read ME through them.
// ponytail: the turn is a global, not an argument, so the code for one miner reads as it did. Pass the miner down if some code must ever hold two at once.
const newPlayer = n => ({ n, x: 28, z: 16, y: 0, vy: 0, face: 0, veh: null, load: newLoad(), stride: 0, walk: 0, swing: 0, digT: 0, panT: 0, acc: 0, busy: 0, back: null, aim: { x: 0, z: 0 }, panning: false,
  inp: { w: 0, a: 0, s: 0, d: 0, dig: 0, dump: 0, e: 0, f: 0, C: null }, edge: {}, placing: null, det: 0, detT: 0, detBeep: 0, gait: 0, gaitW: 0, sfxAt: {} });
const PLAYERS = [newPlayer(0)]; let ME = PLAYERS[0], PL = ME, inp = ME.inp, edge = ME.edge;
function turn(p) { PL = p; inp = p.inp; edge = p.edge; }
const driverOf = v => PLAYERS.find(p => p.veh === v) || v.hand;
function addPlayer(n = PLAYERS.length) { const p = newPlayer(n), c = camp(); p.x = c.x + 1.2 * p.n; p.z = c.z; p.y = groundAt(p.x, p.z); p.set = true; PLAYERS.push(p); return p; }
function dropPlayer(p) { // a miner who leaves steps down from the machine and sets the buckets on the ground
  turn(p); if (PL.veh) exitVeh(); spill(PL.x, PL.z, PL.load);
  PLAYERS.splice(PLAYERS.indexOf(p), 1); if (ME === p) ME = PLAYERS[0]; turn(ME);
}
// ---------- hired drivers. H in a truck, a loader, a scraper or a dozer: the driver watches while you make the trip once. H again, and the driver takes over and makes it again and again, at the same places and with the same moves of the bed, bucket or blade.
// A trip that ends where it began is driven round and round. One that ends somewhere else is driven back the way it came. A truck waits at the start of its trip for a load.
// v.crew: P, the trip as stops a short way apart; k, the stop passed last; e, how far past it; say, what the driver is doing. v.hand: a miner who is not on the claim but holds the keys.
// ponytail: the driver keeps to the way it was shown. It queues behind other hired machines and drives through the rest, as everyone does. Give it a way of its own round things if machines ever get in each other's way.
const WAGE = 40, CREWED = { truck: 1, loader: 1, dozer: 1, scraper: 1, ex: 1, drag: 1 }, DIGS = { ex: 1, drag: 1 }; // WAGE: dollars a minute, settled at freeze-up. DIGS: the kinds that dig from where they stand
const angTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const atHop = (v, st = SL) => { if (S.win > 0) return false; const d = Math.hypot(st.x - v.x, st.z - v.z); return v.kind === 'ex' && S.up.sluice > 0 && (st !== SL || SL.on) && d > v.hl + HOP_R && d < 0.93 * (v.L1 + v.L2); }; // the arm reaches the hopper: the digger empties its bucket straight into the plant, and no truck is needed
let spotBy = { k: '' };
function plantBy(e, P) { // where a plant with its own pump could stand so that this digger reaches its hopper: clear of the pit, the digger and its own tailings. Looked up once a place
  if (S.up.sluice < 2 || e.moved || S.win > 0) return null; const k = [e.x, e.z, P.x, P.z, S.up.sluice].map(q => q.toFixed(1)).join(); if (k === spotBy.k && S.time - spotBy.t < 30) return spotBy.st; let b = null; const back = Math.atan2(e.z - P.z, e.x - P.x), bx = e.x + 5 * Math.cos(back), bz = e.z + 5 * Math.sin(back); // back: the way out for the digger, which stays free
  for (let r = e.hl + HOP_R + 1; r < 0.9 * (e.L1 + e.L2); r += 0.7) for (let a = 0; a < 6.28; a += 0.35) { const x = e.x + r * Math.cos(a), z = e.z + r * Math.sin(a); if (Math.hypot(x - P.x, z - P.z) < 3.6 || x < 2 || z < 2 || x > LX - 2 || z > LZ - 2 || !own[nearI(x, z)] || !atHop(e, { x, z }) || Math.cos(a - back) > 0.5) continue;
    for (let y = 0; y < 12; y++) { const st = sluiceSite(x, z, y * Math.PI / 6), far = (px, pz) => { const q = clamp((px - x) * st.c + (pz - z) * st.s, 0, st.L + HOP_R + 3); return Math.hypot(x + q * st.c - px, z + q * st.s - pz); }; if (!st.ok || !st.wet || far(P.x, P.z) < 3.3 || Math.hypot(st.T[0] - P.x, st.T[2] - P.z) < 4.5 || far(e.x, e.z) < e.hl + 1.2 || far(bx, bz) < 3) { if (st.wi < 0) break; continue; } const w = st.clear - r; if ((!b || w > b.w) && [[0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]].every(([p, q]) => sluiceSite(x + p, z + q, st.yaw).ok)) b = { w, st }; } } // with room round it, for a click that lands a little off
  spotBy = { k, t: S.time, st: b && b.st }; return spotBy.st;
}
// Is digger v set up at sample P: close, or in reach and the miner has bitten there. goalOf: the sample H sends it to, unless the miner has dug somewhere else since climbing in, or the driver found no way there. No driver crosses the creek.
const atPay = (v, P) => { const d = Math.hypot(v.x - P.x, v.z - P.z); return d < SET(v) || d < 0.93 * (v.L1 + v.L2) && !!v.bitAt && Math.hypot(v.bitAt[0] - P.x, v.bitAt[1] - P.z) < 1.2; };
const shown = v => v.crew ? v.crew.way.some(q => q[3] === 1) : (v.load.v > 0.3 * v.cap || S.time - v.bit < 30) && !!v.bitAt && Math.hypot(v.bitAt[0] - v.x, v.bitAt[1] - v.z) < 1.1 * (v.L1 + v.L2); // the miner has dug a bucket here, and may have emptied it already
function goalOf(v) { if (v === PL.veh && onTheJob(v)) return null; /* a miner at a county job wants the driver there */ if (v === PL.veh && v.kind === 'ex' && v.no !== 'pile' && pileFirst()) return { x: S.pile[0], z: S.pile[1], pay: 0, pile: 1 }; const P = v.kind === 'ex' && v === PL.veh && !(S.step && S.step < 6) && nextPay(), b = v.bitAt; return P && P.v && !P.lot && v === lead() && !(atPay(v, P) && (atHop(v) || shown(v))) && v.no !== P.x + ',' + P.z && !(b && Math.hypot(b[0] - P.x, b[1] - P.z) > 1.5 && Math.hypot(b[0] - v.x, b[1] - v.z) < 1.1 * (v.L1 + v.L2)) && mates(v).length ? P : null; }
function hireKey(v) {
  if (!CREWED[v.kind]) { floater(v.x, v.y + 2.5, v.z, 'no driver takes this one', '#fff', 13); return; }
  { const P = goalOf(v); if (P) { if (P.pile ? washUp(v) : onward(v, P) === null) return; v.no = P.pile ? 'pile' : P.x + ',' + P.z; if (P.pile || !atPay(v, P)) { toast('<b>The driver finds no way to your ' + (P.pile ? 'winter pile' : 'sample') + '.</b> Drive it there yourself.', 5000, 1); return; } } } // at the sample and no better stand round it: it digs from where it is
  if (DIGS[v.kind]) { const G = v.kind === 'ex' && !(S.step && S.step < 6) && !shown(v) && nextPay(), at = G && G.v && !G.lot && atPay(v, G) && (atHop(v) || v.no === G.x + ',' + G.z) ? [G.x, G.z] : !v.crew && shown(v) && v.bitAt, W = at ? [[v.x, v.z, v.yaw, 0, 0], [...at, 0, 1, 0]] : v.crew ? v.crew.way.filter(q => !(q[3] === 2 && !q[4] && v.crew.junk && v.load.v > 0.3 * v.cap && !poor(v.load) && mates(v).length)) /* barren dirt thrown aside, and now pay in the bucket: that is for the truck */ : [], A = W.filter(q => q[3] === 1), none = A.length && !W.some(q => q[3] === 2), T = none ? mates(v) : []; if (at && at !== v.bitAt && !onTheJob(v)) v.gk = 0; // one bucket dug, and the trucks come along
    if (none && atHop(v)) { exitVeh(true); crewOn(v, [...W, [SL.x, SL.z, 0, 2, 0]]); toast('<b>Hired.</b> The driver digs on here with the ' + v.name + ', for ' + money(wageOf(v)) + ' a minute, and empties the bucket straight into the hopper. No truck is needed.', 6000); return; }
    if (T.length) { const road = roadTo(v, { x: A[0][0], z: A[0][1] }, T) || next && Math.hypot(next.x - A[0][0], next.z - A[0][1]) < 3 && roadTo(v, next, T); if (road) { exitVeh(true); sendTo(T, road); crewOn(v, [...W, [road[0][0], road[0][1], 0, 2, 1]]); toast('<b>Hired.</b> The driver digs on here with the ' + v.name + ', for ' + money(wageOf(v)) + ' a minute, and your ' + (T.length > 1 ? 'trucks come' : 'truck comes') + ' along by ' + (T.length > 1 ? 'themselves' : 'itself') + '.', 5000); return; }
      come.on = false; toast('<b>Your truck finds no way here by itself.</b> Park it beside the digger, dump a bucket in it, and show its driver the trip.', 6000); } }
  if (DIGS[v.kind] && v.crew) { const W = v.crew.way; if (!W.some(q => q[3] === 1) || !W.some(q => q[3] === 2)) { quit(v, ''); toast('Nothing to repeat yet: the driver has to see one bucket dug and dumped.', 5000, 1); return; } exitVeh(true); crewOn(v, W); toast('<b>Hired.</b> The driver digs round there with the ' + v.name + ', for ' + money(wageOf(v)) + ' a minute, and stops when the arm reaches no more. Climb in to take it back.'); return; }
  if (!v.crew) { v.crew = { way: [[v.x, v.z, v.yaw, 0, 0]], say: '' }; v.say = 'showing the way'; sfx('beep', 540); return; }
  const way = v.crew.way, far = farOf(way), j = far < 2 && joinAt(v);
  if (j) { exitVeh(true); fallIn(v, j); toast('<b>Hired.</b> The driver takes the same trip as the other ' + v.name + ', for ' + money(wageOf(v)) + ' a minute. When the digging moves, show one truck the new way and the rest follow.', 6000); return; }
  if (far < 2) { quit(v, ''); toast('Nothing to repeat yet: the driver has not seen you go anywhere.', 5000, 1); return; }
  if ((v.kind === 'loader' || v.kind === 'scraper') && !seenIt(v)) { toast('<b>The driver has not seen yet where the load goes.</b> ' + (v.kind === 'loader' ? 'Tip' : 'Lay') + ' it there, and then press H.', 5000, 1); return; }
  exitVeh(true); crewOn(v, way); toast('<b>Hired.</b> The driver takes the ' + v.name + ' from here, for ' + money(wageOf(v)) + ' a minute. Climb in to take it back.');
}
const farOf = way => { let s = 0; for (let k = 1; k < way.length; k++) s += Math.hypot(way[k][0] - way[k - 1][0], way[k][1] - way[k - 1][1]); return s; };
const roundTrip = way => { const a = way[0], z = way[way.length - 1], d = Math.hypot(a[0] - z[0], a[1] - z[1]); return d < 3 && Math.abs(angTo(a[2], z[2])) < 0.6 && farOf(way) > d + 4; }; // it ends where it began. A short way to a hopper close by does not, for all that its ends lie close together
// A trip that one driver knows serves every machine of that model, so a fleet is shown each way once. joinAt: the nearest trip and the stop on it where v can fall in, facing the same way: with a load ahead of the tip, empty behind it. fallIn: the driver takes that trip from there. off: how far v stands beside it, which goes over the first metres.
function joinAt(v, r = 6.5, ok = () => true, L = VEHS) {
  let b = null; const full = v.load.v > 0.3 * v.cap; if (L === VEHS && v.kind !== 'truck' && v.kind !== 'scraper') return b;
  for (const o of L) if (o !== v && o.mid === v.mid && o.hand && ok(o)) { const P = o.crew.P, tip = P.findLastIndex(q => q.act); P.forEach((p, k) => { const a = Math.abs(angTo(p.yaw, v.yaw)), d = Math.hypot(p.x - v.x, p.z - v.z); if (a < 0.9 && d + 2 * a < r && full !== k > tip && (d < 1 || p.left > 4)) { r = d + 2 * a; b = { o, k }; } }); } // left: room to get onto the way before it has to stop
  return b;
}
function fallIn(v, { o, k }) { const { way, P } = o.crew, p = P[k], on = v.on; crewOn(v, way); const d = [v.x - p.x, v.z - p.z, angTo(p.yaw, v.yaw), 1]; Object.assign(v.crew, { P, k, off: [...d, 1 / Math.max(4, 2.5 * Math.hypot(d[0], d[1]))] }); if (on > 0) v.on = on; }
const fed = (C, but) => { const p = C.P[0], near = (q, r) => Math.hypot(q.x - p.x, q.z - p.z) < r; return VEHS.some(q => q !== but && (q.on > 0 || driverOf(q)) && (DIGS[q.kind] ? near(q, BESIDE(q) + 2) && !(q.hand && q.crew && q.crew.way.some(p => p[3] === 2 && !p[4])) : q.kind === 'loader' && (q.hand && q.crew ? q.crew.way.some(w => w[3] > 1 && Math.hypot(w[0] - p.x, w[1] - p.z) < 7) : near(q, 14)))) || BELTS.some(b => b.on && near(b, BELT_L + 3)); }; // somebody loads trucks where this trip begins
const due = (C, but) => VEHS.some(q => q !== but && q.hand && q.crew && q.crew.next && q.crew.next.some(w => w[3] === 2 && w[4] && Math.hypot(w[0] - C.P[0].x, w[1] - C.P[0].z) < 3)); // a digger is still on its way there: those trucks are its own, and nobody else calls them off
// A truck driver leaves out the detours of the trip that was shown: where the way comes back to a place it passed, standing the same way, what lies between goes, unless a load was tipped there. A turn in three moves stays, for it ends facing another way.
function straighten(way) {
  const o = []; let s = 0; for (const q of way) { if (q[3]) s = o.length + 1; else for (let i = s; i < o.length - 6; i++) if (Math.hypot(o[i][0] - q[0], o[i][1] - q[1]) < 0.45 && Math.abs(angTo(o[i][2], q[2])) < 0.2) { o.length = i + 1; break; } o.push(q); }
  return o;
}
function crewOn(v, way, fresh) { // the trip as the driver will drive it: there and back, or round
  if (DIGS[v.kind]) { // a digger stays where it stands. way: that place, then the spots it was shown, 1 to dig and 2 to dump, and whether a truck stood at that one
    if (!way.some(q => q[3] === 1) || !way.some(q => q[3] === 2)) return; if (fresh) { [v.x, v.z, v.yaw] = way[0]; v.y = pose(v.x, v.z, v.yaw, v.hl, v.hw).y; }
    v.crew = { way, P: [{ x: v.x, z: v.z, yaw: v.yaw, act: 0, t: 0, dir: 1, len: 0.01, far: 0 }], k: 0, e: 0, m: 'dig', at: null, tm: 0, had: 0, bad: new Set() }; v.hand = Object.assign(newPlayer(99), { veh: v }); v.on = 1e-3; v.busy = 1; v.off = 0; v.say = 'starting'; v.go = v.sw = 0; return;
  }
  if (v.kind === 'truck') way = straighten(way); const n = way.length, a = way[0], round = roundTrip(way);
  const P = way.concat(round ? [] : way.slice(1, n - 1).reverse().map(q => [q[0], q[1], q[2], 0, 0])).map(([x, z, yaw, act, t]) => ({ x, z, yaw, act, t })), N = P.length;
  if (v.kind === 'truck') for (let k = 0, e; k < n; k = e) { // tipped while the truck still rolled: the driver stands over the hopper until the bed is empty. A strip of gravel laid along a road stays a strip
    for (e = k + 1; e < n && !P[e].act === !P[k].act; e++); const run = P.slice(k, e), at = P[k].act && !run.some(q => q.t) && run.reverse().find(q => binAt(q.x - Math.cos(q.yaw) * (v.hl + 0.5), q.z - Math.sin(q.yaw) * (v.hl + 0.5))); if (at) at.t = 0.5;
  }
  for (let k = 0, dir = 1; k < N; k++) { const q = P[k], r = P[(k + 1) % N], dx = r.x - q.x, dz = r.z - q.z, d = Math.hypot(dx, dz); if (d > 0.01) dir = dx * Math.cos(q.yaw) + dz * Math.sin(q.yaw) < 0 ? -1 : 1; q.dir = dir; q.len = Math.max(0.01, d, Math.abs(angTo(q.yaw, r.yaw)) * v.spd / v.turn); q.far = d / q.len; }
  for (let k = 2 * N - 1; k >= 0; k--) { const q = P[k % N], r = P[(k + 1) % N]; q.left = q.len + (r.dir !== q.dir || r.t || (k + 1) % N === 0 ? 0 : r.left || 0); } // left: how far to the next stop, to slow down for it
  v.crew = { way, P, k: fresh ? 0 : n - 1, e: 0, done: !fresh, held: 0, quiet: 0, out: P.slice(0, n - 1).reduce((s, q) => s + q.len, 0), last: v.load.v, most: 0, idle: 0, stuck: 0 }; v.hand = Object.assign(newPlayer(99), { veh: v }); v.on = 1e-3; v.busy = 1; v.off = 0; v.say = 'starting'; v.go = v.sw = 0;
  if (fresh) { [v.x, v.z, v.yaw] = a; v.y = pose(v.x, v.z, v.yaw, v.hl, v.hw).y; }
}
function parkFleet(list) { // the machines of a claim that is opened again stand where they stood, with their loads
  const A = VEHS.slice(); for (const [id, x, z, yaw, v, g, r, s] of list || []) { const k = A.findIndex(q => q.mid === id); if (k < 0) continue; const q = A.splice(k, 1)[0]; Object.assign(q, { x, z, yaw }); if (q.cab !== undefined) q.cab = yaw; q.y = pose(x, z, yaw, q.hl, q.hw).y; if (v > 0) Object.assign(q.load, { v, g, r, s }); }
}
const onTrip = (t, way) => { const o = { mid: t.mid, kind: t.kind, hand: 1, load: t.load, x: t.x, z: t.z, yaw: t.yaw, spd: t.spd, turn: t.turn, hl: t.hl }; crewOn(o, way); return o; }; // a machine like t on that trip, only to look at its stops
function recallCrew(list) { // the drivers of a claim that is opened again go on from where their machines stand. Too far off the trip, a truck finds a way to it, and any other machine starts at its beginning
  for (const c of Array.isArray(list) ? list.slice(0, FLEET_MAX) : []) { const [id, way, n] = Array.isArray(c) ? c : [], own = q => q && q.mid === id && !q.crew, v = own(VEHS[n]) ? VEHS[n] : VEHS.find(own); if (v && CREWED[v.kind] && Array.isArray(way) && way.length > 1 && way.length <= 4001 && way.every(q => Array.isArray(q) && q.length === 5 && q.every(Number.isFinite) && q[0] > 1 && q[0] < LX - 1 && q[1] > 1 && q[1] < LZ - 1)) {
    const at = r => !DIGS[v.kind] && joinAt(v, r, () => true, [onTrip(v, way)]), own = !at(3) && v.kind === 'truck' && tipsIn(v, way) && leave(v, way), j = !own && at(12); if (j) { fallIn(v, j); v.crew.done = false; } else if (own) { way.own = 1; sendTo([v], way); } else crewOn(v, way, true); } }
}
function quit(v, why) { v.off = v.hand && why ? S.time : 0; v.why = why; v.on = v.left = 0; v.rest = false; v.crew = v.hand = null; v.say = ''; if (why) toast(why, 5000, 1, 1); }
function railTo(v, step) { const C = v.crew; if (C.ext >= 0) { const q = C.P[C.k], e = Math.max(0, C.ext + Math.sign(v.go) * step); return { ext: e, e: 0, x: q.x + Math.cos(q.yaw) * e, z: q.z + Math.sin(q.yaw) * e, yaw: q.yaw, far: 1 }; }
  const q = C.P[C.k], r = C.P[(C.k + 1) % C.P.length], rest = q.len - C.e, on = Math.sign(v.go) === q.dir && rest > 0 ? rest / Math.ceil(rest / step - 1e-6) : 0, e = Math.min(q.len, C.e + on), t = e / q.len, O = C.off || [0, 0, 0, 0, 0], j = Math.max(0, O[3] - (e - C.e) * O[4]); return { e, j, x: lerp(q.x, r.x, t) + j * O[0], z: lerp(q.z, r.z, t) + j * O[1], yaw: q.yaw + angTo(q.yaw, r.yaw) * t + j * O[2], far: on ? q.far : 0 }; }
const DEEP = v => 2.6 * v.s / 0.85; // how far under its tracks a hired digger works: the mini 2.6 m, the Excavator 3.1 and the Mining Shovel, which gets down to bedrock, 4
const LEAST = v => Math.min(0.03 * v.cap, 0.2 * YDV); // less than this in one try, and a hired digger looks for another spot
// The next spot for a hired digger: the highest ground close to where it was shown to dig, so the cut goes down level.
function spotFor(v) {
  const C = v.crew, drag = v.kind === 'drag', reach = drag ? DRAG.far : 0.93 * (v.L1 + v.L2); let b = null; C.wet = C.tough = C.wall = 0; // a dragline drops its bucket there and pulls it in, so it wants a few metres to pull through, and digs as deep as the ground goes, under water too
  const w = drag ? 1.25 : Math.max(0.5, 1.75 - v.br), floor = Math.max(v.y - DEEP(v), v.gk ? v.gy : -99); let n = 0, sum = 0; // a wide bucket needs fewer places for a hole of the same width
  for (const s of C.way) if (s[3] === 1) for (let ix = Math.ceil((s[0] - w) / CS); ix <= (s[0] + w) / CS; ix++) for (let iz = Math.ceil((s[1] - w) / CS); iz <= (s[1] + w) / CS; iz++) {
    if (ix + iz & 1 || ix < 1 || iz < 1 || ix >= NX || iz >= NZ) continue; const i = vi(ix, iz), d = Math.hypot(ix * CS - v.x, iz * CS - v.z);
    if (!own[i] || pub[i] || C.bad.has(i) || d < (drag ? DRAG.near + 3 : v.hl + 0.8) || d > reach || S.pile && fill[i] < 0.08 && atPile(s)) continue; n++; /* of the winter pile only what lies loose */ sum += Math.max(0, hgt[i] - floor);
    if (!drag && (v.y - hgt[i] > DEEP(v) || orig[i] - hgt[i] > wallTo({ x: ix * CS, z: iz * CS }) / 2 && ++C.wall || wat[i] > FLOOD && ++C.wet) || v.gk && hgt[i] < v.gy + 0.05) continue;
    const ty = iceAt(i) && loose(i) < 0.02 ? T_ICE : drag || fill[i] > 0.02 ? 0 : typeAt(i, depthOf(i) + 1e-3); if (1.4 * v.force / TOUGH[ty] < LEAST(v)) { C.tough = ty; continue; } // too hard for this bucket: it does not try every piece of a reef in turn
    if (!b || topY(i) > b.y) b = { i, x: ix * CS, z: iz * CS, y: topY(i) };
  }
  v.left = drag || !n ? 0 : sum / n; return b; // left: metres of the cut still to go, for the crew panel
}
// Dirt that pays less than the wages it costs does not go on a truck: the driver throws it aside, on the lowest spot the arm reaches that is clear of the cut, the machines, their ways, the hopper and a county job.
const BARREN = 3; // dollars a yard
const poor = L => !(railOf(L) > 0.6 * RAIL && toYard()) && L.g / L.v * YDV * saleMult() < BARREN * (HOP.v > 20 * YDV && S.up.sluice && S.up.sluice < 3 && !S.up.crush ? 1 + L.r / L.v * (FEED[S.up.sluice] / ROCK_FEED - 1) : 1); // rock takes the rolls longer than dirt does. While the plant is behind, it has to pay for that time as well
// The driver believes a core that shows more pay under the cut, as far down as the machine digs.
const payUnder = v => Math.min(99, ...S.flags.map(f => { if (!v.crew.way.some(s => s[3] === 1 && Math.hypot(s[0] - f.x, s[1] - f.z) < 3)) return 99; const q = leftIn(f), y = base[nearI(f.x, f.z)], k = (q.s || q.c || []).findIndex((g, k) => g > 8 && (v.kind === 'drag' || y - k / 2 > v.y - DEEP(v))); return k < 0 ? 99 : k / 2; })), deeper = v => payUnder(v) < 99; // metres from the floor of the cut down to it
const stripper = () => VEHS.find(v => v.on > 0 && DIGS[v.kind] && v.crew && v.crew.waste > 1); // a hired digger whose last buckets were barren
function castFor(v) {
  const cut = v.crew.way.filter(q => q[3] === 1), J = S.job, drag = v.kind === 'drag'; let b = null;
  if (J && cut.some(q => q[0] > J.x0 - 1 && q[0] < J.x1 + 1 && q[1] > J.z0 - 1 && q[1] < J.z1 + 1)) return null;
  for (const f of [0.8, 0.9, 0.65]) for (let a = 0; a < 6.28 && (a || !b); a += 0.2) {
    const r = f * (drag ? DRAG.far : v.L1 + v.L2), x = v.x + r * Math.cos(a), z = v.z + r * Math.sin(a); if (x < 1 || z < 1 || x > LX - 1 || z > LZ - 1) continue; const i = nearI(x, z), h = topY(i) - v.y, near = (px, pz, m) => Math.hypot(px - x, pz - z) < m;
    if (!own[i] || pub[i] || h > (drag ? 2.5 : 1.2) || pool(i) > FLOOD || inHop(x, z, HOP_R + 2) || J && x > J.x0 - 2 && x < J.x1 + 2 && z > J.z0 - 2 && z < J.z1 + 2 || cut.some(q => near(q[0], q[1], (drag ? 5.5 : 4) * v.s)) || VEHS.some(q => q !== v && (near(q.x, q.z, q.hl + 1.2) || q.crew && !DIGS[q.kind] && q.crew.way.some(p => near(p[0], p[1], 2.4)))) || PUMPS.some(p => p.on && near(p.x, p.z, 1.5)) || BELTS.some(p => p.on && near(p.x, p.z, 2))) continue;
    const w = h + (gsurf[i] > 1.5 ? 1 : 0) + (wetAt(x, z) ? 3 : 0) - (drag ? 0.1 : 0.3) * Math.min(...cut.map(q => Math.hypot(q[0] - x, q[1] - z))); if (!b || w < b.w) b = { x, z, w }; // low, well away from the cut, and not in the creek, which it would dam. Gold specks stay in sight
  }
  return b;
}
// A cut that floods: the driver sets down a pump that stands idle, or one that a driver left at an old cut, at the edge of this one, with the hose to the lowest ground and clear of the machines and their ways. True while a pump stands there.
function drain(v) {
  const cut = v.crew.way.filter(q => q[3] === 1), x0 = cut.reduce((s, q) => s + q[0], 0) / cut.length, z0 = cut.reduce((s, q) => s + q[1], 0) / cut.length, at = p => Math.hypot(p.x - x0, p.z - z0) < 4.5; if (PUMPS.some(p => p.on && at(p))) return true;
  const P = PUMPS.find(p => !p.on) || PUMPS.find(p => p.crew && !VEHS.some(q => q !== v && q.on > 0 && DIGS[q.kind] && q.crew && q.crew.way.some(w => w[3] === 1 && Math.hypot(w[0] - p.x, w[1] - p.z) < 4.5))); let b = null; if (!P) return false;
  for (let a = 0; a < 6.28; a += 0.2) {
    const st = pumpSite(x0 + 2.2 * Math.cos(a), z0 + 2.2 * Math.sin(a), a); if (!st.ok || inHop(st.O[0], st.O[1], HOP_R + 2) || VEHS.some(q => Math.hypot(q.x - st.x, q.z - st.z) < q.hw + 0.8)) continue;
    const w = groundAt(st.O[0], st.O[1]) + (VEHS.some(q => Math.hypot(q.x - st.O[0], q.z - st.O[1]) < 5 || q.crew && q.crew.way.some(p => Math.hypot(p[0] - st.O[0], p[1] - st.O[1]) < 3)) ? 2 : 0); if (!b || w < b.w) b = { st, w };
  }
  if (b) { Object.assign(P, { on: true, x: b.st.x, z: b.st.z, yaw: b.st.yaw, crew: true }); sfx('clink'); tipOnce('drain', '<b>Your driver has set the pump down at the cut.</b> It throws the water out ten metres off, and the digging goes on.'); } return !!b;
}
// With the county's schoolhouse on the claim the drivers of diggers read samples. A driver whose cut is done goes on to the best sample within AFIELD metres that is worth the move, and the trucks come along: their new trip leaves the old one where a truck can turn off toward the new cut. A digger that works to a heap or the hopper stays round that.
const school = () => S.built.some(b => b.b === 'schoolhouse' && b.hl), AFIELD = 32, WORTHY = 200; // WORTHY: dollars a sample must promise
const openFor = (m, x, z, a, not, rough) => { /* rough: over a steep bank or through the creek as well, still well inside what the machines take */ const i = nearI(x, z); return x > 3.5 && z > 3.5 && x < LX - 3.5 && z < LZ - 3.5 && wat[i] < (rough ? 0.6 : 0.2) && !inHop(x, z, HOP_R + m.hl) && tilt(pose(x, z, a, m.hl, m.hw)) < (rough ? 0.5 : 0.32) && !VEHS.some(o => o !== m && !not.includes(o) && Math.hypot(o.x - x, o.z - z) < 6 && overlap(m, x, z, a, o) > 0) && !S.built.some(o => o.hl && overlap(m, x, z, a, o) > 0) && !STONES.some(q => q.r && !q.held && Math.hypot(q.x - x, q.z - z) < q.r + m.hw + 0.3); };
function bend(a, ta, b, tb) { // a truck's way from a, heading ta, to b, heading tb: a stop each quarter metre as [x, z, heading], or nothing if it would have to turn tighter than 3.2 m
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), h = 1.2 * L, n = Math.ceil(L * 4.4), o = []; let px = a[0], pz = a[1], was = ta;
  for (let k = 0; k <= n; k++) { const t = k / n, u = t * t, w = u * t, A = 2 * w - 3 * u + 1, B = w - 2 * u + t, C = 3 * u - 2 * w, D = w - u, x = A * a[0] + B * h * Math.cos(ta) + C * b[0] + D * h * Math.cos(tb), z = A * a[1] + B * h * Math.sin(ta) + C * b[1] + D * h * Math.sin(tb), s = Math.hypot(x - px, z - pz), y = s > 1e-3 ? Math.atan2(z - pz, x - px) : was; if (k && Math.abs(angTo(was, y)) > 0.06 + s / 3.2) return null; o.push([x, z, k === n ? tb : y]); px = x; pz = z; was = y; }
  return o;
}
function branch(way, E, f, v, t) { // the trip of truck t from a stand beside a digger at E = [x, z] that digs at f, along the old way from where it meets that
  const n = way.length, tip = way.findIndex(q => q[3]), last = way.findLastIndex(q => q[3]), ends = roundTrip(way); if (tip < 3) return null;
  const at = k => { const p = way[k], q = way[Math.min(n - 1, k + 2)], h = Math.atan2(q[1] - p[1], q[0] - p[0]); return [p, h, Math.cos(angTo(p[2], h)) < 0 ? Math.PI : 0]; }, free = w => w && w.every((p, k) => k % 2 || Math.hypot(p[0] - f.x, p[1] - f.z) > 3.6 && Math.hypot(p[0] - E[0], p[1] - E[1]) > v.hl + 1 && openFor(t, p[0], p[1], p[2], [v, ...VEHS.filter(q => q.kind === 'truck' && q.hand)])), T = [], r = v.kind === 'drag' ? 8 : BESIDE(v) - 1.1;
  for (let a = 0; a < 6.28; a += 0.42) { const s = [E[0] + r * Math.cos(a), E[1] + r * Math.sin(a)]; if (Math.hypot(s[0] - f.x, s[1] - f.z) < 4.6) continue; for (let k = 0; k < tip - 1; k += 6) { const L = Math.hypot(way[k][0] - s[0], way[k][1] - s[1]); if (L > 5 && L < 40) T.push([1.3 * L + (tip - k) / 4, s, k]); } }
  T.sort((a, b) => a[0] - b[0]); let tries = 0;
  for (const [, s, k] of T) { const [p, h, back] = at(k), to = Math.atan2(p[1] - s[1], p[0] - s[0]);
    for (const d of [0, 0.6, -0.6, 1.2, -1.2]) { const w = bend(s, to + d, p, h); if (!w) continue; if (++tries > 260) return null; if (!free(w)) continue; const yaw = to + d + back, out = w.slice(0, -1).map(q => [q[0], q[1], q[2] + back, 0, 0]); if (!ends) return out.concat(way.slice(k));
      for (let m = n - 3; m > last + 1; m -= 6) { const [q, h2, b2] = at(m); if (Math.hypot(q[0] - s[0], q[1] - s[1]) < 5) continue; const c = bend(q, h2, s, yaw + b2); if (c && ++tries < 260 && free(c)) return out.concat(way.slice(k, m), c.map(e => [e[0], e[1], e[2] + b2, 0, 0])); } } }
  return null;
}
const tripOf = t => (t.crew.road || t).crew; // of a truck on its way over to a new trip, that one
// The winter pile. S.pile: where it lies. In winter the trucks that work for the hopper tip there, and in spring they go back to the hopper.
const piling = () => S.win > 0 && S.pile, tipAt = () => piling() ? { x: S.pile[0], z: S.pile[1] } : SL, inTip = (x, z, r = HOP_R) => piling() ? Math.hypot(S.pile[0] - x, S.pile[1] - z) < r : inHop(x, z, r);
const pileYd = () => { if (!S.pile) return 0; let v = 0, g = 0; const [x, z] = S.pile; for (let ix = Math.ceil((x - 4) / CS); ix <= (x + 4) / CS; ix++) for (let iz = Math.ceil((z - 4) / CS); iz <= (z + 4) / CS; iz++) if (Math.hypot(ix * CS - x, iz * CS - z) < 4) { const i = vi(clamp(ix, 0, NX), clamp(iz, 0, NZ)); v += fill[i]; g += fgold[i]; } pileG = g * REC.sluice * saleMult(); return v * CELL / YDV; };
let pileT = -9, pileV = 0, pileG = 0; // its yards and its dollars, looked at every two seconds
const pileFirst = () => { const P = pileLeft() && nextPay(); return P !== 0 && !(P && P.v && !P.lot && P.pay > 140 + pileG / pileV * CREW() * AHEAD); }; // a poor pile can wait while a sample promises more for the same digging
const atPile = q => q[3] === 1 && Math.hypot(q[0] - S.pile[0], q[1] - S.pile[1]) < 3, pileLeft = () => { if (!S.pile || S.win > 0) return 0; if (Math.abs(S.time - pileT) > 2) { pileT = S.time; pileV = pileYd(); } return pileV > 5 && !VEHS.some(v => v.hand && v.crew && (v.crew.next || v.crew.way).some(atPile)) ? pileV : 0; }; // the yards on it in spring, while nobody works there
function tickPile() { if (!S.pile || S.win > 0 || pileYd() > 4) return; const V = VEHS.filter(v => v.hand && v.crew && v.crew.way.some(atPile)); S.pile = null; for (const v of V) quit(v, '<b>The winter pile is washed.</b> The ' + v.name + ' is free for its next cut.'); }
const inArm = (v, x, z) => { const d = Math.hypot(v.x - x, v.z - z); return d > v.hl + 1.6 && d < 0.88 * (v.L1 + v.L2); };
function pileSpot(T, D) { // dry, even ground of your own, so far from the hopper that a digger can stand between the two, or in reach of the digger that stands there already
  const c = Math.cos(SL.yaw), s = Math.sin(SL.yaw), st = sluiceSite(SL.x, SL.z, SL.yaw), L = Math.hypot(st.T[0] - SL.x, st.T[2] - SL.z), A = [], from = VEHS.find(v => v.kind === 'ex' && v.hand) || firstRig('ex') || PL, over = (x, z) => z > creekZ(x) !== from.z > creekZ(from.x); // on the side of the creek where the digging is
  for (let r = 4.5; r < 11; r += 0.75) for (let a = 0; a < 6.28; a += 0.3) {
    const x = SL.x + r * Math.cos(a), z = SL.z + r * Math.sin(a), q = clamp((x - SL.x) * c + (z - SL.z) * s, 0, L + 3); if (x < 5 || z < 5 || x > LX - 5 || z > LZ - 5 || Math.hypot(SL.x + q * c - x, SL.z + q * s - z) < 4.2 || Math.abs(z - creekZ(x)) < 5.5 || S.job && jobFar(S.job, { x, z }) < 3 || STONES.some(q => q.r && Math.hypot(q.x - x, q.z - z) < q.r + 2.5) || VEHS.some(v => { const p = !v.hand ? v : v.kind === 'truck' && v.crew && tripOf(v).P[0]; return p && Math.hypot(p.x - x, p.z - z) < v.hl + (v.hand ? 5 : 2); })) continue; // nor where a hired truck is loaded, or it has no way left
    let lo = 1e9, hi = -1e9, bad = 0; for (let k = 0; k < 9; k++) { const i = nearI(x + (k ? 2.4 * Math.cos(k * 0.785) : 0), z + (k ? 2.4 * Math.sin(k * 0.785) : 0)); if (!own[i] || pub[i] || wat[i] > 0.02) bad = 1; lo = Math.min(lo, hgt[i]); hi = Math.max(hi, hgt[i]); } if (bad || hi - lo > 1.6) continue;
    A.push([Math.abs(r - 7) + 2 * (hi - lo) + (D.length && !D.some(v => inArm(v, x, z)) ? 8 : 0) + (over(x, z) ? 20 : 0), x, z]); }
  A.sort((a, b) => a[0] - b[0]); const was = S.pile; for (const [, x, z] of A.slice(0, 14)) { S.pile = [x, z]; if (T.every((t, k) => T.findIndex(q => tripOf(q).way === tripOf(t).way) < k || tripFrom(t, tripOf(t).P[0]))) return S.pile; } S.pile = was; return A.length ? A[0].slice(1) : null;
}
function toPile() { // at freeze-up: S.win is set already
  const w = S.win; S.win = 0; const T = VEHS.filter(t => t.kind === 'truck' && t.hand && t.crew && tipsIn(t, tripOf(t).way)), D = VEHS.filter(v => v.kind === 'ex' && v.hand && v.crew && v.crew.way.some(q => q[3] === 2 && Math.hypot(q[0] - SL.x, q[1] - SL.z) < 0.5)); S.win = w; if (!S.up.sluice || !SL.on) { S.pile = null; return; }
  S.pile = null; for (const v of VEHS) if (v.no === 'pile') v.no = null; S.pile = pileSpot(T, D); if (!S.pile) return; follow(T, []); for (const v of D) if (inArm(v, ...S.pile)) crewOn(v, v.crew.way.map(q => q[3] === 2 ? [...S.pile, 0, 2, 0] : q)); else quit(v, '<b>The driver of the ' + v.name + ' has stopped:</b> the hopper is frozen, and the winter pile lies out of reach.');
}
function toHopper() { // at breakup. A digger in reach of both washes the pile first
  if (!S.pile) return; const p = S.pile, T = VEHS.filter(t => t.kind === 'truck' && t.hand && t.crew && tripOf(t).way.some(q => q[3] && Math.hypot(q[0] - p[0], q[1] - p[1]) < 7)), D = VEHS.filter(v => v.kind === 'ex' && atHop(v) && inArm(v, ...p) && !driverOf(v) || v.kind === 'ex' && v.hand && v.crew && v.crew.way.some(q => q[3] === 2 && Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.5));
  follow(T, []); if (pileYd() < 5) { S.pile = null; return; } for (const v of D) if (atHop(v) && (v.hand || v.crew)) { crewOn(v, [[v.x, v.z, v.yaw, 0, 0], [...p, 0, 1, 0], [SL.x, SL.z, 0, 2, 0]], true); toast('<b>The spring wash-up.</b> The driver of the ' + v.name + ' loads your winter pile into the hopper: ' + Math.round(pileYd()) + ' yards.', 7000, 1); break; }
}
const tipsIn = (t, way) => SL.on && way.some(q => q[3] && inTip(q[0] - Math.cos(q[2]) * (t.hl + 0.5), q[1] - Math.sin(q[2]) * (t.hl + 0.5), HOP_R + 0.8)); // this trip ends at the hopper
// A trip to the hopper that nobody has shown: truck t starts from the nearest of these stands, tail first, over ground that carries it, clear of digger v and its cut at f. join: a trip whose last metres it shares, so that the truck can change over to that one.
// ponytail: tail first all the way there, which needs no room to turn. Let it drive nose first and back up at the end if that ever looks wrong on a long trip.
// rough: where no dry and gentle way leads there, or only one a long way round, it looks again for one over steep banks and through the creek.
function haul(t, stands, v, f, join, rough) {
  if (!SL.on) return null; const G0 = tipAt(), M = LZ + 1, c = Math.cos(SL.yaw), s = Math.sin(SL.yaw), T = sluiceSite(SL.x, SL.z, SL.yaw).T, L = Math.hypot(T[0] - SL.x, T[2] - SL.z), not = [v, ...VEHS.filter(q => q.kind === 'truck' && q.hand)], cell = p => Math.round(p[0]) * M + Math.round(p[1]), want = new Set(stands.map(cell)), end = join && join.slice(-25), seen = new Map(), Q = [];
  const ok = (x, z) => { const a = clamp((x - SL.x) * c + (z - SL.z) * s, HOP_R, L); return Math.hypot(SL.x + a * c - x, SL.z + a * s - z) > t.hw + 0.8 && (!f || Math.hypot(f.x - x, f.z - z) > 4.5) && (!v || Math.hypot(v.x - x, v.z - z) > v.hl + 1) && openFor(t, x, z, 0, not, rough) && openFor(t, x, z, 1.57, not, rough); }, r = HOP_R + t.hl + 1.2;
  if (end) { seen.set(cell(end[0]), -1); Q.push(cell(end[0])); } else for (let x = Math.ceil(G0.x - 1.5 * r); x < G0.x + 1.5 * r; x++) for (let z = Math.ceil(G0.z - 1.5 * r); z < G0.z + 1.5 * r; z++) if (inTip(x, z, r) && ok(x, z)) { seen.set(x * M + z, -1); Q.push(x * M + z); }
  let at = -1; for (let h = 0; h < Q.length && at < 0; h++) { const q = Q[h], x = (q / M) | 0, z = q % M; if (want.has(q)) at = q; else for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const n = q + a * M + b; if (seen.has(n)) continue; const go = !v && want.has(n) || ok(x + a, z + b); seen.set(n, go ? q : -2); if (go) Q.push(n); } }
  if (at < 0) return rough ? null : haul(t, stands, v, f, join, 1); const C = [], p = []; let m = 0; for (; at >= 0; at = seen.get(at)) C.push([(at / M) | 0, at % M]); const last = C.length - 1; if (end) C.push(...end.slice(1)); C.push([G0.x, G0.z]);
  for (let i = 0; i < C.length - 1; i++) { if (end && i === last) m = p.length; const [a, b] = C[i], [d, e] = C[i + 1], l = Math.hypot(d - a, e - b); for (let k = 0; k < l - 1e-6; k += 0.25) p.push([a + (d - a) * k / l, b + (e - b) * k / l]); }
  for (let n = 0; n < 60; n++) for (let i = 1; i < p.length - 1; i++) for (const k of [0, 1]) p[i][k] = (p[i - 1][k] + 2 * p[i][k] + p[i + 1][k]) / 4; // the corners go, and the steps of a slanting line too: with 30 rounds the truck wagged on it
  const n = p.findIndex((q, i) => i >= m && inTip(q[0], q[1], HOP_R + t.hl - 1.2)) /* m: where it meets the other trip, whose last metres it takes even if it comes past the tip before */, way = p.slice(0, Math.max(0, n)).map((q, i) => { const a = p[Math.max(0, i - 2)], b = p[i + 2] || q; return [q[0], q[1], Math.atan2(a[1] - b[1], a[0] - b[0]), 0, 0]; }); if (way.length < 9) return null; way.push([...way[way.length - 1].slice(0, 3), 2, 3]); way.own = 1;
  const wet = !rough && way.length / 4 > 2.5 * Math.hypot(way[0][0] - G0.x, way[0][1] - G0.z) + 15 && haul(t, stands, v, f, join, 1); return wet && wet.length < way.length / 2 ? wet : way; // nor does it drive far round a creek that it can wade
}
function leave(t, join) { // the trip of a truck that starts where it stands. Hemmed in there, it keeps to its old trip until it can turn off
  const own = haul(t, [[t.x, t.z]], null, null, join); if (own || !t.crew) return own; const W = tripOf(t).way, near = (L, x, z) => L.reduce((b, q, i) => Math.hypot(q[0] - x, q[1] - z) < Math.hypot(L[b][0] - x, L[b][1] - z) ? i : b, 0), k = near(W, t.x, t.z), m = Math.max(0, W.findIndex(q => q[3]));
  for (const A of [W.slice(k, m), W.slice(0, Math.min(k, m) + 1).reverse()]) for (const B of [A.filter(q => !inTip(q[0], q[1], HOP_R + t.hl + 3)), A]) { /* from a stand right at the tip no way is long enough */ const w = B.length && haul(t, B, null, null, join); if (w) { const o = A.slice(0, near(A, w[0][0], w[0][1])).concat(w); o.own = 1; return o; } } return null; // on toward the hopper, or, from a stand at the hopper, first back out the way it came
}
function tripFrom(t, a) { const p = [t.x, t.z, t.yaw]; [t.x, t.z, t.yaw] = [a.x, a.z, a.yaw]; const w = leave(t); [t.x, t.z, t.yaw] = p; return w; } // the trip it would make from where it is loaded
function setOut(t, way, go) { const on = t.on; crewOn(t, way); const p = t.crew.P[0], d = [t.x - p.x, t.z - p.z, angTo(p.yaw, t.yaw), 1]; Object.assign(t.crew, { k: 0, done: go, off: [...d, 1 / Math.max(4, 2.5 * Math.hypot(d[0], d[1]))] }); if (on > 0) t.on = on; } // from where the truck is, on a trip that begins there
function follow(T, D) { // the plant has moved. T: the trucks that tipped into it, D: the diggers that emptied straight into it
  for (const t of T) { const a = tripOf(t).P[0], fro = (fed(tripOf(t)) || due(tripOf(t))) && tripFrom(t, a); if (fro && Math.hypot(a.x - t.x, a.z - t.z) > 3) sendTo([t], fro); else { const own = fro || leave(t); own ? setOut(t, own, t.load.v > 0.1 * t.cap) : astray(t); } } // with a load on, it brings that first
  for (const v of D) if (!atHop(v)) quit(v, '<b>The driver of the ' + v.name + ' has stopped:</b> the plant has moved out of reach. Show it where to empty the bucket.');
}
// The trucks that come along with digger v: hired, all on one trip, and nobody else loads them where it begins. Without any, the nearest truck that stands idle: a driver comes with it, and finds the way to the hopper.
function mates(v) {
  const T = VEHS.filter(t => t.kind === 'truck' && t.hand && t.crew && !fed(tripOf(t), v) && !due(tripOf(t), v)), d = t => Math.hypot(t.x - v.x, t.z - v.z), a = T.length && tripOf(T.reduce((a, b) => d(b) < d(a) ? b : a)).P[0]; if (!T.length && !(S.step && S.step < 6)) return VEHS.filter(t => t.kind === 'truck' && !t.crew && !driverOf(t) && !v.hand).sort((a, b) => d(a) - d(b)).slice(0, 1); return T.filter(t => Math.hypot(tripOf(t).P[0].x - a.x, tripOf(t).P[0].z - a.z) < 3);
}
// The trip those trucks would make to v while it digs at f: the old one if that begins in reach, or else a new way that joins it.
function roadTo(v, f, T) { const t = T[0], ring = () => [...Array(16)].map((_, k) => [v.x + (BESIDE(v) - 1.1) * Math.cos(k * 0.393), v.z + (BESIDE(v) - 1.1) * Math.sin(k * 0.393)]).filter(q => Math.hypot(q[0] - f.x, q[1] - f.z) > 4.6); if (t && !t.crew) { const w = haul(t, ring(), v, f); return w && leave(t, w) ? w : null; }
  const p = T.length && tripOf(T[0]).P[0], d = p && Math.hypot(p.x - v.x, p.z - v.z); return !p ? null : d < BESIDE(v) - 0.6 && d > v.hw + 2 && Math.hypot(p.x - f.x, p.z - f.z) > 4 ? tripOf(T[0]).way : branch(tripOf(T[0]).way, [v.x, v.z], f, v, T[0]) || (tipsIn(T[0], tripOf(T[0]).way) ? haul(T[0], ring(), v, f) : null); }
const astray = t => quit(t, '<b>The driver of the ' + t.name + ' has stopped:</b> ' + (S.pile && !(S.win > 0) ? 'the winter pile is in its way. It comes along again when the pile is washed and a digger needs it.' : 'it finds no way there by itself. Show it the trip once.'));
function sendTo(T, road) { for (const t of T) if (!t.crew || tripOf(t).way !== road) { const o = onTrip(t, road), j = t.crew && joinAt(t, 3, () => true, [o]); if (j) { fallIn(t, j); continue; } /* a moment later it may have gone past */ if (road.own) { const own = leave(t, road); if (!own) { astray(t); continue; } setOut(t, own, true); } t.crew.road = o; } }
const washUp = (v, again) => [1, 2].some(pile => onward(v, { x: S.pile[0], z: S.pile[1], pay: 0, pile }, again) === null); // 1: from where the arm reaches the pile and the hopper. 2: there is no such place, so the trucks haul it
function onward(v, to, again) { // nothing when the driver has gone on, or else why not. to: the sample the miner sends it to, which takes no schoolhouse
  if (!to && !school()) return ''; const C = to ? { way: [] } : v.crew, D = to ? to.pile === 1 ? [SL.x, SL.z, 0, 2, 0] : [0, 0, 0, 2, 1] : C.way.find(q => q[3] === 2), drag = v.kind === 'drag', J = S.job, T = to ? to.pile === 1 ? [] : mates(v) : D[4] ? VEHS.filter(q => q.kind === 'truck' && q.hand && q.crew && Math.hypot(tripOf(q).P[0].x - D[0], tripOf(q).P[0].z - D[1]) < 3) : [], old = (C.tried || []).concat(C.way.filter(q => q[3] === 1)); if (D[4] && !T.length) return '';
  const far = drag ? DRAG.far : 0.93 * (v.L1 + v.L2), set = drag ? 10 : 0.95 * SET(v), near = (q, x, z, r) => Math.hypot(q[0] - x, q[1] - z) < r, roads = VEHS.flatMap(q => q.crew && !DIGS[q.kind] && !T.includes(q) ? q.crew.way : []), side = z => z > creekZ(v.x);
  const seen = new Map(), pass = to && to.pile ? VEHS.filter(q => q.hand && q.kind === 'truck') : T, clear = (x, z, a, rough) => (rough || !(J && JOB_Y[J.k] && jobFar(J, { x, z }) < 1)) /* not over the ground of a county job, if there is another way */ && openFor(v, x, z, a, pass, rough), cell = rough => (x, z) => { const k = (Math.round(x * 4) * 1000 + Math.round(z * 4)) * 2 + rough; if (!seen.has(k)) seen.set(k, clear(x, z, 0, rough) && clear(x, z, 1.57, rough)); return seen.get(k); }, line = rough => (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = Math.atan2(b[1] - a[1], b[0] - a[0]); for (let s = 0.5; s <= L; s += 0.5) if (!clear(a[0] + (b[0] - a[0]) * s / L, a[1] + (b[1] - a[1]) * s / L, t, rough)) return false; return true; };
  const roadAt = (x, z, f) => { if (!to) return branch(tripOf(T[0]).way, [x, z], f, v, T[0]); const p = [v.x, v.z]; v.x = x; v.z = z; const r = roadTo(v, f, T); [v.x, v.z] = p; return r; };
  const F = to ? (to.pile ? [0, 0.6, 1.2, 1.8, 2.4, 0, 0.6, 1.2, 1.8, 2.4] : [0]).map((e, i) => [to, to.pay, e, to.pile && i < 5]) : S.flags.filter(f => Math.hypot(f.x - v.x, f.z - v.z) < AFIELD && (T.length || Math.hypot(f.x - D[0], f.z - D[1]) < set + far) && side(f.z) === side(v.z) && own[nearI(f.x, f.z)] && !pub[nearI(f.x, f.z)] && !old.some(q => near(q, f.x, f.z, 2.5)) && !roads.some(q => near(q, f.x, f.z, 3.4)) && !(J && jobFar(J, f) < 2) && !inHop(f.x, f.z, HOP_R + 3)).map(f => [f, holeAt(f, drag ? 8 : armOf(v), S.up.pump || drag, CREW() * AHEAD, drag)[0]]).filter(q => q[1] > WORTHY).sort((a, b) => b[1] - a[1] - 5 * (Math.hypot(b[0].x - v.x, b[0].z - v.z) - Math.hypot(a[0].x - v.x, a[0].z - v.z)));
  for (const [f, w, e = 0, off] of F.slice(0, to ? 10 : 5)) for (let n = 0, m = 0; n < 40 && m < 5; n++) { // stands round the sample, the nearest to where the machine is first
    const a0 = Math.atan2(v.z - f.z, v.x - f.x), a = a0 + (n % 2 ? 1 : -1) * ((n + 1) >> 1) * 0.157, x = f.x + (set + e) * Math.cos(a), z = f.z + (set + e) * Math.sin(a), yaw = a + Math.PI; if (!clear(x, z, yaw) || off && roads.some(q => near(q, x, z, 3))) continue; // e: farther out, at the foot of a big pile. off: first a stand off the way of the trucks
    if (!T.length) { const d = Math.hypot(x - D[0], z - D[1]); if (d > (drag ? DRAG.far - 1 : 0.85 * (v.L1 + v.L2)) || d < (drag ? DRAG.near + 0.5 : 2)) continue; }
    m++; const road = T.length ? roadAt(x, z, f) : null; if (T.length && !road) continue; const way = [0, 1].reduce((w, rough) => w || wayRound([v.x, v.z], [x, z], line(rough), cell(rough)), null); if (!way) { if (to && to.pile) continue; break; }
    const cut = [[f.x, f.z], ...(to && to.pile ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] : [0, 2, 4, 6]).map(b => [f.x + (b < 8 ? 1.3 : 2.5) * Math.cos(b * (b < 8 ? 0.785 : 1.57)), f.z + (b < 8 ? 1.3 : 2.5) * Math.sin(b * (b < 8 ? 0.785 : 1.57))])].filter(q => { const d = Math.hypot(q[0] - x, q[1] - z); return (!(to && to.pile) || fill[nearI(...q)] > 0.2) && d < far - 0.3 && d > (drag ? DRAG.near + 3 : v.hl + 1); }).map(q => [q[0], q[1], 0, 1, 0]); if (!cut.length) continue;
    const P = [], put = (p, yaw, dir, len, far) => P.push({ x: p[0], z: p[1], yaw, act: 0, t: 0, dir, len: Math.max(0.01, len), far }), turn = (a, b) => Math.abs(angTo(a, b)) * v.spd / v.turn; let was = v.yaw; // it turns on the spot, then rolls straight
    for (let k = 0; k < way.length - 1; k++) { const p = way[k], q = way[k + 1], h = Math.atan2(q[1] - p[1], q[0] - p[0]), dir = Math.abs(angTo(was, h)) > 1.8 ? -1 : 1, t = dir < 0 ? h + Math.PI : h; put(p, was, dir, turn(was, t), 0); put(p, t, dir, Math.hypot(q[0] - p[0], q[1] - p[1]), 1); was = t; } put([x, z], was, 1, turn(was, yaw), 0); put([x, z], yaw, 1, 0.01, 0);
    v.gk = 0; /* the floor of the old cut is not that of the new one */ const go = [[x, z, yaw, 0, 0], ...cut, T.length ? [road[0][0], road[0][1], 0, 2, 1] : D]; if (to) { const on = v.on; if (PL.veh === v) exitVeh(true); crewOn(v, go); if (on > 0) v.on = on; if (to.pile) v.heap = pileYd(); } sendTo(T, road);
    Object.assign(v.crew, { m: 'walk', P, k: 0, e: 0, tm: 0, at: null, next: go, tried: old }); if (to && to.pile) again || toast('<b>The spring wash-up.</b> A driver takes the ' + v.name + ' to your winter pile' + (T.length ? ', and your truck hauls it to' : ' and loads it into') + ' the hopper: ' + Math.round(pileYd()) + ' yards.', 5000, 1); else toast('<b>The ' + v.name + ' goes on to your next sample</b>' + (T.length ? ', and the ' + (T.length > 1 ? 'trucks come' : 'truck comes') + ' along' : '') + '. It promises ' + about(w) + '.' + (to ? ' The driver costs ' + money(wageOf(v)) + ' a minute.' : ''), 5000, 1, 1); return null;
  }
  return F.length ? ' The driver sees no way over to your next sample.' : ' No other sample of yours within ' + AFIELD + ' metres is worth the move.';
}
// A way over open ground from a to b in straight lines, as [x, z] a corner, or nothing. line: is it clear from one point to another? cell: is a point clear?
function wayRound(a, b, line, cell) {
  if (line(a, b)) return [a, b]; const K = Math.ceil(Math.max(AFIELD, Math.hypot(b[0] - a[0], b[1] - a[1]))) + 4, N = 2 * K + 1, from = new Int32Array(N * N).fill(-1), Q = [K * N + K], at = c => [a[0] + ((c / N) | 0) - K, a[1] + c % N - K]; from[Q[0]] = Q[0];
  for (let h = 0; h < Q.length; h++) { const c = Q[h], p = at(c), i = (c / N) | 0, j = c % N;
    if (Math.hypot(p[0] - b[0], p[1] - b[1]) < 2.5 && line(p, b)) { const o = [b, p]; for (let q = c; q !== from[q]; q = from[q]) o.push(at(from[q])); o.reverse(); const w = [o[0]]; for (let k = 0; k < o.length - 1;) { let m = o.length - 1; while (m > k + 1 && !line(o[k], o[m])) m--; w.push(o[m]); k = m; } return w; }
    for (const [u, w] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const n = (i + u) * N + j + w; if (i + u < 0 || j + w < 0 || i + u >= N || j + w >= N || from[n] >= 0 || !cell(...at(n))) continue; from[n] = c; Q.push(n); } }
  return null;
}
const bedBy = (t, v) => { const c = Math.cos(t.yaw), s = Math.sin(t.yaw), a = clamp((v.x - t.x) * c + (v.z - t.z) * s, -0.65 * t.hl, 0.05 * t.hl); return [t.x + a * c, t.z + a * s]; }; // the part of the bed nearest to the digger
function workDig(v) { // what a hired digger does this tick: fill the bucket, swing, empty it. still: the bucket of a dragline hangs over a point
  const C = v.crew, I = v.hand.inp, D = C.way.find(q => q[3] === 2), drag = v.kind === 'drag', still = (x, z) => Math.hypot(v.px - x, v.pz - z) < 0.8 && Math.hypot(v.vx, v.vz) < 1.2; I.dig = I.dump = I.w = I.s = 0; S.wages += wageOf(v) / 60 * DT; C.tm += DT;
  const stop = why => { if (S.pile && !(S.win > 0) && C.way.some(atPile) && pileYd() < v.heap - 2 && pileYd() > 5 && washUp(v, 1)) return; /* a step closer to what is left of the winter pile */ const no = onward(v); if (no !== null) quit(v, why + no); };
  if (C.m === 'walk') { // on the way to the next sample
    v.say = 'going on to the ' + (S.pile && C.next.some(atPile) ? 'winter pile' : 'next sample'); I.C = { x: v.x + Math.cos(v.yaw) * (drag ? 9 : 0.7 * (v.L1 + v.L2)), z: v.z + Math.sin(v.yaw) * (drag ? 9 : 0.7 * (v.L1 + v.L2)) }; C.stuck = v.blocked ? (C.stuck || 0) + DT : 0;
    if (C.e >= C.P[C.k].len - 1e-6) { C.k++; C.e = C.tm = 0; if (C.k === C.P.length - 1) { const { next, tried } = C, on = v.on; crewOn(v, next); v.crew.tried = tried; v.on = on; return; } }
    if (C.stuck > 1.5) for (let k = C.k, e = C.e, d = 0; k < C.P.length - 1 && d < 6;) { // wedged between its cut and its heaps, it gets over the lip, as a truck does
      const q = C.P[k], r = C.P[k + 1]; e += 0.25; if (e >= q.len) { k++; e = 0; continue; } d += 0.25 * q.far; const x = lerp(q.x, r.x, e / q.len), z = lerp(q.z, r.z, e / q.len), yaw = q.yaw + angTo(q.yaw, r.yaw) * e / q.len; if (openFor(v, x, z, yaw, [], 1)) { Object.assign(C, { k, e, stuck: 0 }); Object.assign(v, { x, z, yaw }); return; } }
    if (C.stuck > 3 || C.tm > 60) { quit(v, '<b>The driver of the ' + v.name + ' has stopped:</b> something is in the way to the next sample. Show it a new cut.'); return; } I[C.P[C.k].dir > 0 ? 'w' : 's'] = 1; return;
  }
  if (C.m === 'dig') {
    if (v.held || v.load.v > 0.95 * v.cap || v.done && v.load.v > 0.6 * v.cap) { C.m = 'dump'; C.tm = 0; }
    else {
      if (C.at && !drag && Math.abs(angTo(v.cab, Math.atan2(C.at.z - v.z, C.at.x - v.x))) * v.d > 1) C.tm = 0; // a spot is timed from where the arm gets there
      const none = C.at && v.load.v - C.had < (drag ? 0.03 * v.cap : LEAST(v)); if (drag && v.down && !C.fell) C.tm = 0; C.fell = v.down; // a pull is timed from where the bucket lands
      if (!C.at || (drag ? v.done || C.tm > 14 || v.down && none && C.tm > 3 : C.tm > (v.stop ? 0.9 : 1.4))) {
        if (none) for (let a = drag ? -4 : 0; a <= (drag ? 4 : 0); a++) for (let b = drag ? -4 : 0; b <= (drag ? 4 : 0); b++) C.bad.add(C.at.i + a * VZ + b);
        C.at = spotFor(v); C.tm = 0; C.had = v.load.v; if (C.wet > 6) drain(v); if (C.at) C.sump = 0; if (C.at && drag) { I.C = { x: C.at.x, z: C.at.z }; return; } // the button is let go, and the bucket comes up
      }
      if (C.at) { I.C = { x: C.at.x, z: C.at.z }; I.dig = !drag || v.down || still(C.at.x, C.at.z) ? 1 : 0; v.say = 'digging'; return; }
      if (v.load.v < 0.1 * v.cap && C.wet > 6 && !(S.win > 0) && drain(v) && (C.sump = (C.sump || 0) + DT) < 40) { v.say = 'drying the cut'; return; }
      if (v.load.v < 0.1 * v.cap) { stop('<b>The driver of the ' + v.name + ' has stopped:</b> ' + (C.wet > 20 ? S.win > 0 ? 'the cut is under thick ice. Climb in and break it out, show it a dry place, or wait for spring.' : 'the cut is under water. ' + (S.up.pump ? 'Set a pump down at its edge with P, or show it a dry place.' : 'With a Trash Pump on the claim the driver keeps the cut dry. Or show it a dry place.') : C.tough ? 'what is left there is ' + T_NAME[C.tough] + ', too hard for its bucket. ' + (!BRKTO[C.tough] ? 'Move the machine and show it a new cut.' : S.up.breaker ? 'Climb in and press Q: the rock breaker breaks it up.' : 'A Rock Breaker from the catalog breaks it up.') : C.wall > 9 ? 'any deeper, and the creek breaks into the cut. Move the machine and show it a new one.' : v.gk ? 'it is down to the floor you hold there with G. Climb in and press G, and it may dig deeper.' : 'that is all the arm can get there. Move the machine and show it a new cut.')); return; }
      C.m = 'dump'; C.tm = 0;
    }
  }
  const hop = inHop(D[0], D[1]), Y = !D[4] && !hop && yardOf(), rail = Y && jobFar(Y, { x: D[0], z: D[1] }) < 1; if (rail && Y.yd >= Y.want) { quit(v, '<b>The driver of the ' + v.name + ' has stopped:</b> the gravel yard is full until next year. Show it another place for the dirt.'); return; }
  if (!C.over && !C.cast && !C.judged) { C.judged = 1; C.cast = v.held ? v.held.bone ? castFor(v) : null : (D[4] && !(C.all && !(S.win > 0) && HOP.v < 30 * YDV) || hop && v.load.r > 0.3 * v.load.v) && v.load.v > 0 && poor(v.load) ? castFor(v) : null; /* with the hopper in reach nothing is hauled, and barren dirt goes through too. Poor rock would only hold up the feed rolls */ const low = !v.held && poor(v.load); if (low) C.rock = v.load.g / v.load.v * YDV * saleMult() >= BARREN; C.waste = low ? (C.waste || 0) + 1 : 0; if (!low) C.paid = 1; C.bare = (C.bare || 0) + low; C.good = !low && v.load.g / v.load.v * YDV * saleMult() > 4 * BARREN ? (C.good || 0) + 1 : 0;
    if (!D[4] && !hop && (C.bare > 2 || rail) && C.good > 1) { quit(v, '<b>The driver of the ' + v.name + ' has come down on the pay:</b> ' + perYd(v.load.g / v.load.v * YDV * REC.sluice) + '. It waits with the bucket full. Show it a truck, or a heap for the pay.'); return; }
    if (C.waste > 6 && (C.paid || !C.cast) && (D[4] || hop) && !deeper(v)) { stop('<b>The driver of the ' + v.name + ' has stopped:</b> ' + (C.rock ? 'only rock that pays little is left in this cut, and the plant is behind. A Jaw Crusher washes rock as fast as dirt.' : 'only barren dirt is left in this cut.') + ' Q samples the ground for the next one.'); return; } }
  if (C.cast) {
    I.C = { x: C.cast.x, z: C.cast.z }; v.say = v.held ? 'laying a bone aside' : C.rock ? 'throwing poor rock aside' : 'throwing barren dirt aside'; if (drag ? still(C.cast.x, C.cast.z) : Math.abs(angTo(v.cab, Math.atan2(C.cast.z - v.z, C.cast.x - v.x))) < 0.15) I.dump = 1; if ((v.held || v.load.v > 1e-3) && C.tm < (drag ? 20 : 12)) return;
  }
  const t = D[4] ? VEHS.find(q => q.kind === 'truck' && !q.moved && !(q.hand && q.crew && (q.crew.behind || q.crew.P[q.crew.k].act)) && (Math.hypot(q.x - D[0], q.z - D[1]) < 3 || !drag && Math.hypot(q.x - v.x, q.z - v.z) < BESIDE(v)) && q.load.v < q.cap - BV && !(!drag && q.hand && q.crew && Math.hypot(q.crew.P[0].x - D[0], q.crew.P[0].z - D[1]) > 1 && (p => Math.hypot(p[0] - v.x, p[1] - v.z))(bedBy(q, v)) > 0.95 * (v.L1 + v.L2))) : null, [x, z] = t ? bedBy(t, v) : D; I.C = { x, z }; // nor a truck of the next cut that stands out of reach
  if (D[4] && !t && !C.cast) { v.say = 'waiting for a truck'; C.tm = 0;
    if (VEHS.some(q => q.kind === 'truck' && q.hand && q.crew && Math.hypot(tripOf(q).P[0].x - D[0], tripOf(q).P[0].z - D[1]) < 4)) { C.mate = 1; C.lone = C.sent = 0; } else if (!PLAYERS.some(p => p.veh && p.veh.kind === 'truck')) {
      if ((C.lone = (C.lone || 0) + DT) > 5 && !C.sent) { C.sent = 1; const f = C.way.find(q => q[3] === 1), T = f ? mates(v) : [], road = T.length && roadTo(v, { x: f[0], z: f[1] }, T), G = road ? T.filter(t => leave(t, road)) : []; if (G.length) { D[0] = road[0][0]; D[1] = road[0][1]; sendTo(G, road); toast('<b>The ' + G[0].name + ' goes over to the other cut.</b> Nobody loads it at the old one.', 4200, 1, 1); return; } } // hired trucks that nobody loads come here, if they find a way
      if (C.lone > (C.mate || !VEHS.some(q => q.kind === 'truck' && !q.hand) ? 30 : 120)) quit(v, '<b>The driver of the ' + v.name + ' has stopped:</b> ' + (C.mate ? 'its truck has lost its driver. Hire this one again, and a truck that stands idle comes along.' : 'no truck comes here by itself. Park one beside the digger, dump a bucket in it, and show its driver the trip.')); } return; } // the miner may still bring a truck without a driver
  if (t && !C.over && !C.cast) { // did the last bucket land in the truck?
    if (C.tk) C.miss = C.top - C.t0 < 0.3 * Math.min(C.b0, C.tk.cap - C.t0) ? (C.miss || 0) + 1 : 0; C.over = 1; C.tk = null; // top: the most the truck held while the bucket poured. It may have driven off since
    if (C.miss > 1) { quit(v, '<b>The driver of the ' + v.name + ' has stopped:</b> the bucket does not reach the bed of the truck, and the dirt falls beside it. Bring the two closer together and show the job again.'); return; }
  }
  if (t && C.over) { if (t !== C.tk || t.load.v < C.t0 - 1e-6) { /* another truck, or the same one back from the hopper */ C.tk = t; C.t0 = C.top = t.load.v; C.b0 = v.load.v; } C.top = Math.max(C.top, t.load.v); } // the trucks may change places while the bucket is up
  if (hop && !C.cast && HOP.v + v.load.v > HOP_FULL * YDV) { v.say = 'waiting for the hopper'; C.tm = 0; return; }
  if (v.load.v < 1e-3 && !v.held || C.cast) {
    const waste = C.cast; C.m = 'dig'; C.at = C.cast = null; C.tm = 0; C.over = C.judged = 0; if (!waste && (hop || D[4])) return; let h = 0, n = 0; for (const s of C.way) if (s[3] === 1) for (let a = -1; a <= 1; a += 0.5) for (let b = -1; b <= 1; b += 0.5) { h += groundAt(s[0] + a, s[1] + b); n++; } // the heap may run back into the cut as fast as it is dug
    h /= n; C.idle = C.low !== undefined && h > C.low - 0.01 ? C.idle + 1 : 0; C.low = Math.min(h, C.low === undefined ? h : C.low); if ((C.idle > 6 || C.bare > 12) && waste && D[4] && !C.all && !(S.win > 0)) { C.all = 1; C.idle = 0; C.low = undefined; tipOnce('haulall', '<b>The heap of barren dirt beside the cut is full</b>, and it slides back in. While the hopper has room, the truck hauls barren dirt off too, until the digger is down on the pay. A dozer or a scraper strips it faster.'); return; } /* not onto the winter pile */ if (C.idle > (waste ? 6 : 2)) stop('<b>The driver of the ' + v.name + ' has stopped:</b> ' + (waste ? 'there is more barren ground over this pay than the arm can throw clear, and it slides back in. Strip it off first with a dozer, a scraper or a dragline.' : 'the heap runs back into the cut as fast as it comes out. Show it a place farther off, or a truck.')); return;
  }
  v.say = 'dumping'; if (C.tm > (drag ? 20 : 12)) { quit(v, '<b>The driver of the ' + v.name + ' has stopped:</b> the heap stands as high as the bucket goes. Show it another place.'); return; }
  if (drag ? still(x, z) : Math.abs(angTo(v.cab, Math.atan2(z - v.z, x - v.x))) < 0.15) I.dump = 1;
}
function watchDig(v) { // the driver learns where the bucket bites and where it is emptied, from where the machine stands last
  const C = v.crew, W = C.way, drag = v.kind === 'drag', p = drag ? [v.px, v.py, v.pz] : exFrame(v).tip, L = v.load.v, was = C.seen === undefined ? L : C.seen; C.seen = L;
  if (Math.hypot(v.x - W[0][0], v.z - W[0][1]) > 0.5) { C.way = [[v.x, v.z, v.yaw, 0, 0]]; return; }
  if (v.down && !C.fell) C.drop = p; C.fell = v.down; const at = drag ? C.drop : p; // of a pull with a dragline, the place where the bucket landed counts
  const under = q => q.kind === 'truck' && Math.abs((at[0] - q.x) * Math.cos(q.yaw) + (at[2] - q.z) * Math.sin(q.yaw)) < q.hl + 0.3 && Math.abs((at[2] - q.z) * Math.cos(q.yaw) - (at[0] - q.x) * Math.sin(q.yaw)) < q.hw + 0.3; // the button goes down while the bucket still swings off the truck: that is no place to dig, and nor is what the bucket brushes on its way to where the miner points
  if (inp.dig && at && (L > was + 1e-6 || L > 0.3 * v.cap && !W.some(q => q[3] === 1)) && !VEHS.some(under) && (drag || !inp.C || (C.near = Math.hypot(at[0] - inp.C.x, at[2] - inp.C.z) < 1.2) || Math.abs(v.wcab || 0) < 0.3 && Math.abs(v.wd || 0) < 0.5) && W.length < 60) { const a = drag || !inp.C || !C.near ? at : [inp.C.x, 0, inp.C.z]; if (!W.some(q => q[3] === 1 && Math.hypot(q[0] - a[0], q[1] - a[2]) < 0.6)) W.push([a[0], a[2], 0, 1, 0]); } // where the miner points, which the bucket may reach a metre short of. Pointed past the reach of the arm or too close to the tracks, it counts where the bucket bites once it hangs still
  if (inp.dump && L < was - 1e-6) { if (L > 0.2 * v.cap) C.junk = poor(v.load); const b = VEHS.find(q => q.kind === 'truck' && Math.hypot(q.x - p[0], q.z - p[2]) < 4.5); if (b || !W.some(q => q[3] === 2 && q[4])) C.way = W.filter(q => q[3] !== 2).concat([b ? [b.x, b.z, 0, 2, 1] : [p[0], p[2], 0, 2, 0]]); } // a bucket emptied at a truck is meant for the truck, also when some of it falls beside, and what spills elsewhere after that does not count
}
function watch(v) { // the driver learns: a stop each quarter of a metre, at each turn, and wherever a button is pressed or let go
  if (DIGS[v.kind]) return watchDig(v);
  const W = v.crew.way; if (beat % 20 === 0) v.mate = farOf(W) < 2 && !!joinAt(v); const q = W[W.length - 1], act = (inp.dig ? 1 : 0) + (inp.dump ? 2 : 0);
  if (Math.hypot(v.x - q[0], v.z - q[1]) > 0.25 || Math.abs(angTo(q[2], v.yaw)) > 0.06 || act !== q[3]) { W.push([v.x, v.z, v.yaw, act, 0]); if (W.length > 4000) { quit(v, 'That trip is too long for a driver to remember.'); return; } }
  else if (act && !v.moved && (act > 1 || v.kind === 'truck' || q[4] < 1.5)) q[4] += DT; // a blade or a scoop held against a boulder digs nothing, and nobody needs to see that again
}
// Drivers queue: one waits behind another hired machine that stands or goes the same way close ahead of it. Two that meet head-on go through each other, and so do any that would wait in a ring, so no line ever locks.
function queueFor(v) {
  const d = v.crew.P[v.crew.k].dir, c = Math.cos(v.yaw) * d, s = Math.sin(v.yaw) * d;
  return VEHS.find(o => {
    if (o === v || !o.hand || DIGS[o.kind] || o.say === 'waiting for a load' && (v.load.v > 0.1 * v.cap || Math.hypot(o.x - v.crew.P[0].x, o.z - v.crew.P[0].z) > v.hl + o.hl)) return false; /* nor behind a truck that waits for its load, unless v is next there */ const x = o.x - v.x, z = o.z - v.z, a = x * c + z * s; if (a < 0.5 && !(a > -0.5 && v.crew.done && VEHS.indexOf(o) < VEHS.indexOf(v)) /* two that come to one place at the same moment: one lets the other go first */ || a - v.hl - o.hl > 1 || Math.abs(z * c - x * s) > 0.8 * (v.hw + o.hw)) return false;
    if ((Math.cos(o.yaw) * c + Math.sin(o.yaw) * s) * (o.crew.done ? o.crew.P[o.crew.k].dir : o.moved || 0) < -0.05) return false; // it comes this way, or stands and is about to. At a stop it counts as standing
    for (let q = o, n = 0; q && n < FLEET_MAX; n++) if ((q = q.crew && q.crew.behind) === v) return false; return true;
  });
}
function work(v) { // what the driver does this tick
  if (DIGS[v.kind]) return workDig(v);
  const C = v.crew, I = v.hand.inp, N = C.P.length; I.dig = I.dump = I.w = I.s = 0; v.rest = C.dead > 8 && v.say === 'waiting for a load'; S.wages += wageOf(v) / 60 * DT;
  C.stuck = v.blocked ? C.stuck + DT : 0; const live = o => o !== v && o.mid === v.mid && o.hand && fed(o.crew);
  if (v.kind === 'truck' && beat % 15 === 0) { // nobody loads at this end any more: the truck goes over to another cut whose way a driver knows, at the first place where the two ways meet
    C.dead = fed(C) ? 0 : (C.dead || 0) + 0.25; C.move = !!C.road || C.dead > 8 && !C.stay && !due(C) && VEHS.some(live); const j = C.road ? joinAt(v, 3, () => true, [C.road]) : C.move && joinAt(v, 3, live);
    if (j) { fallIn(v, j); if (!C.road) toast('<b>The ' + v.name + ' goes over to the other cut.</b> Nobody loads it at the old one.', 4200, 1, 1); return; }
  }
  if ((C.behind = queueFor(v))) { v.say = 'waiting its turn'; v.go = 0; return; }
  if (piling() && v.kind === 'truck' && C.P[C.k].dir < 0 && !C.P[C.k].act && v.load.v > 0.05 * v.cap && Math.hypot(v.x - Math.cos(v.yaw) * (v.hl + 0.7) - S.pile[0], v.z - Math.sin(v.yaw) * (v.hl + 0.7) - S.pile[1]) < 5.5 && (C.stuck > 0.3 || (i => fill[i] > 0.2 && hgt[i] > v.y + 0.45)(nearI(v.x - Math.cos(v.yaw) * (v.hl + 0.7), v.z - Math.sin(v.yaw) * (v.hl + 0.7))))) { const n = C.P.findIndex(p => p.act && p.t), p = C.P[n]; if (n >= 0) { const d = [v.x - p.x, v.z - p.z, angTo(p.yaw, v.yaw), 1]; Object.assign(C, { k: n, e: 0, done: false, held: 0, stuck: 0, foot: 1, off: [...d, 1 / Math.max(4, 2.5 * Math.hypot(d[0], d[1]))] }); v.go = 0; return; } } // the pile has grown out to here: it tips at the foot of it
  if (C.stuck > 2) { let j = 1; for (; j < 24; j++) { const p = C.P[(C.k + j) % N]; if (tilt(pose(p.x, p.z, p.yaw, v.hl, v.hw)) < MAXT) break; } if (j === 24) { quit(v, '<b>The driver of the ' + v.name + ' has stopped:</b> the way is too steep now. Mend it and show it again.'); return; } C.k = (C.k + j) % N; C.e = C.stuck = 0; C.done = false; C.off = null; const p = C.P[C.k]; v.x = p.x; v.z = p.z; v.yaw = p.yaw; }
  if (C.e >= C.P[C.k].len - 1e-6) { C.k = (C.k + 1) % N; C.e = 0; C.done = false; C.held = 0; }
  const q = C.P[C.k], out = v.kind === 'truck' ? q.act : v.kind === 'loader' && q.act > 1; C.most = Math.max(C.most, v.load.v);
  { const b = C.P[(C.k + N - 1) % N]; // a loader that comes to the end of its scoop with room in the bucket creeps on into the heap, and back again: so it follows a heap as it shrinks
    if (v.kind === 'loader' && !C.done && !C.fed && b.act & 1 && b.dir > 0 && !(q.act & 1 && q.dir > 0)) {
      if (C.ext === undefined) { C.ext = 0; C.on = true; } const a = v.hl + 1.3, x = v.x + Math.cos(v.yaw) * a, z = v.z + Math.sin(v.yaw) * a;
      if (C.on && (v.load.v > 0.92 * v.cap || C.ext > 12 || v.blocked || inHop(x, z, HOP_R + 1) || bedAt(x, z) || x < 3 || z < 3 || x > LX - 3 || z > LZ - 3 || !own[nearI(x, z)] || Math.max(fill[nearI(x, z)], fill[nearI(x + Math.cos(v.yaw), z + Math.sin(v.yaw))]) < 0.06)) { C.on = false; C.stuck = 0; }
      if (C.on) { I.dig = 1; I.w = 0.6; v.say = 'scooping'; return; }
      if (C.ext > 0.02) { I.s = 1; return; } C.ext = undefined; C.fed = true;
    } }
  if (!C.done) {
    if (C.k === 0) { C.fed = false;
      if (C.move) { // a whole round, and the two ways did not meet: it finds one of its own over there, or else it waits here
        const r = C.road, o = C.tour && (r || VEHS.find(live)), w = o && tripOf(o).way; if (C.tour) C.road = null; if (w && tipsIn(v, w) && leave(v, w)) { w.own = 1; sendTo([v], w); if (!r) toast('<b>The ' + v.name + ' goes over to the other cut.</b> Nobody loads it at the old one.', 4200, 1, 1); return; } if (C.tour) { C.stay = 1; C.move = false; } C.tour = 1; }
      if (v.kind === 'truck') { C.quiet = Math.abs(v.load.v - C.last) > 1e-6 || VEHS.some(q => q.crew && q.crew.cast && q.crew.waste < 4 && Math.hypot(q.x - v.x, q.z - v.z) < BESIDE(q)) ? 0 : C.quiet + DT; C.last = v.load.v; if (v.load.v < 0.97 * v.cap && !C.move && !(v.load.v > 0.3 * v.cap && C.quiet > 6) && !(v.load.v > 0.1 * v.cap && C.quiet > 1 && S.up.sluice && !(S.win > 0) && S.t < 8 + 1.4 * C.out / v.spd + (HOP.v + v.load.v) / YDV / FEED[S.up.sluice])) { v.say = 'waiting for a load'; v.go = 0; return; } C.quiet = 0; } // near freeze-up it leaves with what it has, in time to wash it, but not from under a bucket that pours
      else { if (v.kind === 'dozer') { const h = C.P.map(p => hgt[nearI(p.x + Math.cos(p.yaw) * v.hl, p.z + Math.sin(p.yaw) * v.hl)]); C.most = C.was ? h.reduce((s, y, k) => s + Math.abs(y - C.was[k]), 0) / N * 20 * YDV : 1; C.was = h; } // a dozer is done when its pushes change the ground no more: under 2 cm of it
        C.idle = C.most < (v.kind === 'scraper' ? 0.2 * v.cap : v.kind === 'loader' ? 0.1 * v.cap : 0.4 * YDV) ? C.idle + 1 : 0; C.most = 0; if (C.idle > 2) { quit(v, '<b>The driver of the ' + v.name + ' has stopped:</b> ' + (v.kind === 'scraper' ? 'that cut is as deep as the trip lets it go. Show a longer one, or one beside it.' : 'hardly anything is left there to move.')); return; } }
      v.say = 'on the way';
    }
    if (out && v.full && v.kind === 'loader' && S.win > 0 && HOP.v > 0.99 * HOP_FULL * YDV) { quit(v, '<b>The driver of the ' + v.name + ' has stopped:</b> the hopper is full, and it stands frozen until spring.'); return; }
    if (q.t) { if (!out || !v.full) C.held += DT; if (out ? v.load.v > 0 && C.held < 90 : C.held < q.t) { if (q.act & 1) I.dig = 1; if (q.act & 2) I.dump = 1; v.say = out ? v.full ? 'waiting for the hopper' : 'tipping' : 'working'; v.go = 0; return; } if (out) v.say = 'coming back';
      if (C.foot) { C.foot = 0; const j = C.road && joinAt(v, 6, () => true, [C.road]) || joinAt(v, 2, () => true, [{ mid: v.mid, hand: 1, crew: C }]); if (j) { fallIn(v, j); if (j.o !== C.road) Object.assign(v.crew, { road: C.road, tour: C.tour }); v.say = 'coming back'; return; } } } // from the foot of the pile it goes back the way it came, not beside it
    C.done = true;
  }
  if (/^(starting|waiting)/.test(v.say) && Math.abs(v.go) > 0.5 * v.spd) v.say = v.load.v > 0.1 * v.cap || v.kind !== 'truck' && v.kind !== 'loader' ? 'on the way' : 'coming back'; // it rolls again
  if (q.act & 1) I.dig = 1; if (q.act & 2) I.dump = 1; I[q.dir > 0 ? 'w' : 's'] = clamp((q.left - C.e) / 1.5, 0.2, 1);
}
// ---------- county jobs: earthwork on your own ground that the county pays for the moment it is done. One stands on the claim at a time, its marks drawn on the ground. Leave it alone and nothing happens.
// is: what a column of the job still wants: 1 cut, -1 fill, 2 pack, 0 nothing. pay: dollars, by the yards V to be moved or the square metres A to be covered.
const JOBS = {
  pad: { n: 'Level a pad', w: 9, d: 7, y: -0.06, is: (i, j) => { const h = hgt[i] - j.y; return h > 0.1 ? 1 : h < -0.1 ? -1 : 0; }, pay: V => 200 + 10 * V, how: (D, m) => (m ? 'Press <kbd>G</kbd> in the ' + m.kind + ' beside it, and its edge holds the level. Push ' : 'Hold the bucket over it and press <kbd>G</kbd>: it digs no deeper than the level. Take from ') + D('red', 1) + (m ? ' onto ' : ' and drop it on ') + D('blue', -1) + '.' + (m || !rents() ? '' : ' A rented dozer, ' + money(rentOf(MACH_OF('dozer'))) + ' a pay day, is quicker.') }, // y: a little under the middle of the ground, so there is dirt to spare for the low side
  road: { n: 'Lay a gravel road', w: 18, d: 3, is: i => { const t = topType(i); return t !== T_GRAV && t !== T_GRAVEL ? -1 : trod[i] < 90 ? 2 : 0; }, pay: (V, A) => 200 + 7 * A, how: D => 'Lay gravel on ' + D('blue', -1) + ', then drive over ' + D('yellow', 2) + ' until it is packed. Tailings are gravel, and a truck that tips as it drives lays a strip.' },
  cellar: { n: 'Dig a cellar', w: 4, d: 3.5, y: -1, is: (i, j) => hgt[i] - j.y > 0.2 ? 1 : 0, /* 0.2: a bucket leaves crumbs that thick, and hardly catches them */ pay: V => 200 + 10 * V, how: (D, m) => (m && m === PL.veh ? 'An excavator digs it best. ' : 'Hold the bucket over it and press <kbd>G</kbd>: it digs no deeper than the floor. ') + 'Take out ' + D('red', 1) + ', a little wider than the marks, and heap it well away, or it slides back.' },
  bank: { n: 'Raise a flood bank', w: 11, d: 1.5, y: 0.6, is: (i, j) => hgt[i] - j.y < -0.05 ? -1 : 0, pay: V => 200 + 9 * V, how: (D, m) => 'Heap dirt on ' + D('blue', -1) + ' until it is ' + D('green', 0) + '. Any dirt will do, tailings too.' + (m && m.kind === 'dozer' ? ' In the dozer, press <kbd>G</kbd>, dig toward the line and let go at it: the blade rises to the top of the bank and leaves the dirt there.' : '') },
  pond: { n: 'Dig a stock pond', w: 5, d: 4, wet: 0.5, is: (i, j) => wat[i] < 0.25 && hgt[i] - j.y > 0.2 ? 1 : 0, pay: V => 200 + 10 * V, how: D => 'Take out ' + D('red', 1) + '. In an excavator, hold the bucket over it and press <kbd>G</kbd>: it digs no deeper than the floor. The county lets the water in.' }, // wet: how far its floor lies under the lowest ground around it
};
// The railroad's gravel yard. In a railroad year it takes the place of the county job (then: the job that waits for it), and its men cart off what lies loose on it and pay for the gravel and the rock in that. Once its order is full the yard stays, and buys RAIL_KEEP yards in every later year.
const JOBK = ['pad', 'road', 'cellar', 'pad', 'bank', 'pond'], RAIL = 8, RAIL_KEEP = 150, railWant = () => 100 + 50 * Math.min(10, S.season), yardOf = () => S.job && S.job.k === 'rail' ? S.job : S.built.find(b => b.k === 'rail'); // JOBK: what the county asks for in turn. RAIL: dollars a yard. railWant: the order, yards
JOBS.rail = { n: 'Fill the gravel yard', w: 7, d: 5, is: () => -1, pay: () => 2 * railWant() };
let jobAt = -99; // when the miner's machine last changed the ground of the job
const onTheJob = v => v && S.job && jobFar(S.job, v) < 9 && (v.gk === 1 && JOB_Y[S.job.k] && Math.abs(v.gy - S.job.y) < 0.01 || S.time - jobAt < 40);
const DONE = 0.9; // the share of a county job that must be right: its men trim the rest, which is the slow part
const railOf = L => { const y = yardOf(); return y && y.yd < y.want && L.v > 0 ? (L.r + L.s) / L.v * RAIL : 0; }; // what a load is worth to the railroad, dollars a yard: nothing while it buys none
const toYard = () => { const y = yardOf(), T = VEHS.filter(v => v.kind === 'truck' && v.hand && v.crew); return y && (T.length ? T.some(v => v.crew.way.some(p => p[3] === 2 && jobFar(y, { x: p[0], z: p[1] }) < 3)) : y.yd > 5); }; // the trucks take their loads there
let railSum = 0, railV = 0, railR = 0; // paid but not shown yet, and the last ten yards or so: all of it, and the gravel in it
function railTake(j) {
  const left = (j.want - j.yd) * YDV; let v = 0, r = 0, g = 0, n = 0; if (left <= 0) return;
  onJob(j, i => { const h = Math.min(0.06, pub[i] ? clamp(hgt[i] - stays[i], 0, fill[i]) : fill[i]); if (h < 1e-3 || r >= left) return; const q = takeTop(i, h, 0); v += q[0]; g += q[1]; r += q[2] + q[3]; n++; touch((i / VZ) | 0, i % VZ); });
  r = Math.min(r, left); G.creekV += v; G.creek += g; j.yd = Math.min(j.want, j.yd + r / YDV); S.cash += r / YDV * RAIL; j.paid += r / YDV * RAIL; railSum += r / YDV * RAIL; railV += v; railR += r; const x = (j.x0 + j.x1) / 2, z = (j.z0 + j.z1) / 2;
  if (n && beat % 60 === 0) puff(x + rand(-2, 2), groundAt(x, z) + 0.3, z + rand(-2, 2), 2, DIRT, 1.2, 0.7);
  if (railSum >= 25 || !n && railSum >= 1) { floater(x, groundAt(x, z) + 1.5, z, '+' + money(railSum), '#8fc45a', 18); sfx('clink', 0, 200); railSum = 0; }
  if (v > 0.3 * YDV && g / v * YDV * saleMult() > 2 * RAIL) tipOnce('railrich', '<b>There is gold in that gravel,</b> about ' + money(g / v * YDV * saleMult()) + ' a yard, and the railroad pays ' + money(RAIL) + '. Wash it first. The tailings are gravel too.');
  else if (railV > 10 * YDV && railR < 0.6 * railV) tipOnce('raildirt', '<b>Much of that load is dirt,</b> and the railroad pays only for the gravel and the rock in it. Push the topsoil off the gravel before you dig it.');
  if (railV > 10 * YDV) railV = railR = 0;
  if (j.yd >= j.want && j !== S.job) toast('<b>The gravel yard is full</b> until next year. The railroad has paid ' + money(j.want * RAIL) + ' for it.', 6000, 1, 1);
}
const JOB_Y = { pad: 1, cellar: 1, bank: 1, pond: 1 }; // the jobs that are done to a level
const onJob = (j, f) => { for (let ix = Math.ceil(j.x0 / CS); ix <= j.x1 / CS; ix++) for (let iz = Math.ceil(j.z0 / CS); iz <= j.z1 / CS; iz++) f(vi(ix, iz)); };
function newJob(k = JOBK[S.jobN % JOBK.length]) { // a place for the next one on held ground, clear of the creek, the camp and the sluice, and not too steep
  const J = JOBS[k], R = mulberry(S.seed + 7919 * (S.jobN + 1)), big = k === 'rail' ? 1 : Math.min(1.6, 1 + 0.1 * (S.season - 1)), c = camp();
  for (let n = 0; n < 1200; n++) {
    const turned = R() < 0.5, w = Math.round(J.w * big * 2) / 2, d = Math.round(J.d * (J.d > 3 ? big : 1) * 2) / 2, p = S.land[(R() * S.land.length) | 0], x0 = Math.round((p.x0 + R() * (p.x1 - p.x0)) * 2) / 2, z0 = Math.round((p.z0 + R() * (p.z1 - p.z0)) * 2) / 2, j = { k, x0, z0, x1: x0 + (turned ? d : w), z1: z0 + (turned ? w : d) }, x = (j.x0 + j.x1) / 2, z = (j.z0 + j.z1) / 2;
    if (j.x1 > LX - 4 || j.z1 > LZ - 4 || x0 < 4 || z0 < 4 || Math.hypot(x - c.x, z - c.z) < 9 || SL.on && Math.hypot(x - SL.x, z - SL.z) < 14 || STONES.some(q => q.r && jobFar(j, q) < q.r + 1) || S.flags.some(f => leftIn(f).v > 8 && jobFar(j, f) < 1.5) || n < 600 && LENS.some(l => jobFar(j, l) < 1.5) || VEHS.some(v => v.crew && v.crew.way.some(q => jobFar(j, { x: q[0], z: q[1] }) < (q[3] === 1 ? 5 : 2))) || k === 'rail' && TREES.some(t => jobFar(j, t) < 1.5) || TENT.x && jobFar(j, TENT) < 3 || S.mam.at && jobFar(j, { x: S.mam.at[0], z: S.mam.at[1] }) < 3.5) continue; // no boulder stands on it, nor the tent, nor the mammoth. It keeps off good samples and the ways and cuts of a crew, and off the pay nobody has found yet if there is room
    let bad = false, s = 0, m = 0, lo = 1e9, hi = -1e9, rim = 1e9; for (let a = j.x0 - 1.5; a <= j.x1 + 1.5; a += 0.5) for (let b = j.z0 - 1.5; b <= j.z1 + 1.5; b += 0.5) { const i = nearI(a, b); if (!own[i] || pub[i] || k === 'rail' && (fill[i] > 0.5 || S.job && jobFar(S.job, { x: a, z: b }) < 1) || Math.abs(b - creekZ(a)) < 6 || wat[i] > 0.02 || kind[i] === 1 || kind[i] === 2) bad = true; rim = Math.min(rim, hgt[i]); }
    if (bad) continue; onJob(j, i => { s += hgt[i]; m++; lo = Math.min(lo, hgt[i]); hi = Math.max(hi, hgt[i]); }); if (hi - lo > 1.5) continue;
    j.y = J.wet ? rim - J.wet : s / m + (J.y || 0); let V = 0, done = 0; onJob(j, i => { V += (k === 'pad' ? Math.max(0, hgt[i] - j.y) : Math.abs(j.y - hgt[i])) * CELL / YDV; if (!J.is(i, j)) done++; }); if (done > 0.6 * m) continue;
    if (k === 'bank') V += (j.x1 - j.x0 + j.z1 - j.z0) * J.y * J.y / YDV; // its slopes
    j.pay = Math.round(J.pay(V, (j.x1 - j.x0) * (j.z1 - j.z0)) / 25) * 25; j.pct = done / m; if (k === 'rail') Object.assign(j, { yd: 0, paid: 0, want: railWant(), then: S.job }); S.jobN++; return S.job = j;
  }
  S.jobN++; return null; // no room for one of these: another kind the next time
}
// What the county does with the ground it paid for. It is the county's from then on: it keeps its height (stays), and nobody digs it (see takeTop). On a pad and over a cellar a building goes up, as soon as nothing stands in its place.
// S.built: each job done, with b: what is built there, and once work on it has begun x, z, yaw, hl, hw, y, s (the side its door is on) and at (when).
const PADS = ['assay office', 'store', 'schoolhouse'], BUILD_T = 5, WHY = { 'assay office': 'An assay office goes up on it, and that buys your gold on any day you walk in.', store: 'A store goes up on it, and with that the rent for a machine falls from a quarter of its price to a fifth.', schoolhouse: 'A schoolhouse goes up on it, and your drivers learn to read samples there. A digger whose cut is done goes on to your next good sample by itself, and its trucks come along.', house: 'A family builds its house on it.', road: 'It is the county road from then on, and rain does not soften it.', bank: 'It keeps high water off the ground behind it for good.', pond: 'Cattle will drink at it, and your pumps may draw from it.', rail: 'The yard stays, and the railroad buys ' + RAIL_KEEP + ' yards there in every later year.' };
const plan = j => j.k === 'cellar' ? 'house' : j.k === 'pad' ? PADS[S.built.filter(b => b.k === 'pad').length] || 'house' : '', why = j => WHY[j.b || plan(j) || j.k];
const inside = (x, z, m = 0) => S.built.find(b => b.hl && Math.abs(b.yaw ? z - b.z : x - b.x) < b.hl + m && Math.abs(b.yaw ? x - b.x : z - b.z) < b.hw + m); // the building over a point, or within m of it
const counter = () => { const b = inside(PL.x, PL.z, 1.8); return b && b.b === 'assay office' && S.time - b.at > BUILD_T; };
function countySays(i) { if (!inp.dig || S.time - (S.nagT || -9) < 5) return; S.nagT = S.time; const x = ((i / VZ) | 0) * CS, z = (i % VZ) * CS, b = S.built.find(b => jobFar(b, { x, z }) < 0.3); if (b) toast('<b>That is the ' + (b.k === 'rail' ? 'railroad' : 'county') + '\'s now.</b> ' + why0(b) + ' stands: what you spill on it comes off, and no more.'); }
const why0 = b => 'The ' + (b.b || { road: 'county road', bank: 'flood bank', pond: 'stock pond', rail: 'gravel yard' }[b.k] || b.k);
const lawn = new Uint8Array(NV); // where the county sows grass: its own ground, and the slopes at the foot of it
const doorstep = b => { const c = Math.cos(b.yaw), s = Math.sin(b.yaw); for (let d = 0.1; d < 4; d += 0.15) for (let r = 0.68 - 0.12 * d, a = -r; a <= r; a += 0.12) { const w = a + 0.4 * Math.sin(d * 0.8), i = nearI(b.x + c * w - s * b.s * (b.hw + d), b.z + s * w + c * b.s * (b.hw + d)); if (lawn[i]) lawn[i] = 2; } if (b.b === 'house') for (let a = 1.25; a < b.hl; a += 0.12) for (let d = 0.6; d < 2; d += 0.12) { const i = nearI(b.x + c * a - s * b.s * (b.hw + d), b.z + s * a + c * b.s * (b.hw + d)); if (lawn[i]) lawn[i] = 2; } }; /* and no wild grass in the garden */ // where feet wear a path from the door of a house: see tickSkin
const handOver = b => { glDirty = glAll = true; onJob(b, i => { pub[i] = b.k === 'road' || b.k === 'rail' ? 2 : 1; /* 1: grass grows over it again, see tickSkin */ stays[i] = hgt[i]; }); if (b.k !== 'road' && b.k !== 'rail') onJob({ ...b, x0: b.x0 - 2.2, z0: b.z0 - 2.2, x1: b.x1 + 2.2, z1: b.z1 + 2.2 }, i => { if (own[i] && !pub[i]) { lawn[i] = 1; stays[i] = hgt[i]; } else if (pub[i] === 1) lawn[i] = 1; }); }; // its ground, as it lies
function raise(b) {
  const w = b.x1 - b.x0, d = b.z1 - b.z0, yaw = w >= d ? 0 : Math.PI / 2, L = Math.max(w, d), D = Math.min(w, d), cel = b.k === 'cellar', hl = cel ? L / 2 + 0.4 : 2.6, hw = cel ? D / 2 + 0.4 : 1.9;
  for (const a of cel ? [0] : [0, -1, 1]) {
    const o = { x: (b.x0 + b.x1) / 2 + (yaw ? 0 : a * (L / 2 - hl - 0.2)), z: (b.z0 + b.z1) / 2 + (yaw ? a * (L / 2 - hl - 0.2) : 0), yaw, hl, hw }, on = (x, z, m) => Math.abs(yaw ? z - o.z : x - o.x) < hl + m && Math.abs(yaw ? x - o.x : z - o.z) < hw + m;
    if (VEHS.some(v => on(v.x, v.z, v.hl + 0.4) || v.crew && v.crew.way.some(q => on(q[0], q[1], v.hw + 0.4))) || PLAYERS.some(p => !p.veh && on(p.x, p.z, 0.6))) continue;
    const Q = camBasis(Math.PI * 0.75).toCam;
    Object.assign(b, o, { y: b.y + (cel ? 1 : 0), s: Q[2] * Math.cos(yaw) - Q[0] * Math.sin(yaw) >= 0 ? 1 : -1, at: S.time }); doorstep(b); return; // the door to the side the player looks from
  }
}
function sellGold() { // at the counter of the assay office
  const m = S.gold * saleMult(); if (m < 1) { sfx('err', 0, 300); return toast('<b>Assay office.</b> There is no gold in the poke. Wash some and bring it in.'); }
  S.cash += m; G.sold += S.gold; S.gold = 0; sfx('buy'); floater(PL.x, PL.y + 2.2, PL.z, '+' + money(m), '#8fc45a', 20); toast('<b>Sold for ' + money(m) + '</b>, in your hand now. ' + (dues() >= 1 ? 'The next pay day takes ' + money(dues()) + ' of it.' : ''), 7000, 1);
}
const yearGold = () => S.wash * saleMult(), earned = () => S.gold * saleMult() + S.cash; // toward the next pay day: the gold in the poke and the cash in hand
function tickJob() {
  if (beat % 30) return; const j = S.job; { const y = yardOf(); if (y) railTake(y); }
  for (const b of S.built) { if (b.k === 'pond') onJob(b, i => { if (hgt[i] + wat[i] < b.y + 0.4) addWater((i / VZ) | 0, i % VZ, 0.01); }); /* the county keeps it filled */ if (b.b && !b.hl) raise(b); if (b.hl && S.time - b.at < BUILD_T) { sfx('clink', 0, 200); for (let n = 0; n < 4; n++) puff(b.x + rand(-2, 2), b.y + 0.3, b.z + rand(-2, 2), 2, DIRT, 1.2, 0.7); } }
  if (!j) { if (S.step && S.step < 6 || (S.jobT -= 30 * DT) > 0) return; S.jobT = 45; if (newJob()) { toast('<b>County job: ' + JOBS[S.job.k].n.toLowerCase() + '</b> on your ground, for <b>' + money(S.job.pay) + '</b>, paid when it is done. ' + why(S.job) + ' The ground is the county\'s after that, so dig out first what you want of it. Take it or leave it.', 9000, 1, 1); } return; }
  let m = 0, done = 0; onJob(j, i => { m++; const w = JOBS[j.k].is(i, j); done += w ? w === 2 ? 0.5 : 0 : 1; }); const was = j.pct; j.pct = j.k === 'rail' ? j.yd / j.want : done / m; if (PL.veh && Math.abs(j.pct - was) > 1e-6) jobAt = S.time;
  for (const v of VEHS) if (v.gk === 1 && v.gy === j.y && JOB_Y[j.k] && (j.pct >= DONE || DIGS[v.kind] && jobFar(j, v) > 12)) v.gk = 0; // the level of a job is let go with the job
  if (j.pct >= (j.k === 'rail' ? 1 : DONE)) { if (j.k === 'pond') S.ducks.push([(j.x0 + j.x1) / 2, (j.z0 + j.z1) / 2]); S.cash += j.pay; S.stats.jobs = (S.stats.jobs || 0) + 1; { const b = { k: j.k, x0: j.x0, z0: j.z0, x1: j.x1, z1: j.z1, y: j.y, b: plan(j) }; if (j.k === 'rail') Object.assign(b, { yd: j.yd, want: j.want, paid: j.paid + j.pay }); S.built.push(b); handOver(b); for (const q of STONES) if (q.r && !q.held && jobFar(b, q) < 0.7 * q.r) { if (q.bone) { takeBone(q); continue; } if (q.b) world.removeRigidBody(q.b); q.b = null; q.r = 0; q.mv = true; } } S.job = j.then || null; S.jobT = 45; const x = (j.x0 + j.x1) / 2, z = (j.z0 + j.z1) / 2; floater(x, groundAt(x, z) + 1.5, z, '+' + money(j.pay), '#8fc45a', 22); toast('<b>' + (j.k === 'rail' ? 'The order is full.</b> The railroad' : 'Job done.</b> The county') + ' pays <b>' + money(j.pay) + '</b>' + (j.k === 'rail' ? ' on top' : '') + '. ' + why(S.built.at(-1)), 7000, 1); sfx('nugget'); }
}
const wayTo = (dx, dz) => { const B = camBasis(), a = Math.atan2(dx * B.up[0] + dz * B.up[2], dx * B.r[0] + dz * B.r[2]); return Math.round(Math.hypot(dx, dz)) + '\xa0m\xa0' + '→↗↑↖←↙↓↘'[(Math.round(a / Math.PI * 4) + 8) % 8]; }; // how far, and an arrow that points there on the screen
const JOBC = { 1: '#e0604a', '-1': '#5ab0e0', 2: '#ffd23f', 0: '#8fc45a' }, JOBW = { 1: [1.25, 0.36, 0.25], '-1': [0.35, 0.85, 1.3], 2: [1.35, 1.05, 0.2], 0: [0.62, 1.05, 0.36] }, jobName = j => JOBS[j.k].n + ' ' + Math.max(j.x1 - j.x0, j.z1 - j.z0) + ' × ' + Math.min(j.x1 - j.x0, j.z1 - j.z0) + ' m';
const jobFar = (j, q = PL.veh || PL) => Math.hypot(Math.max(j.x0 - q.x, 0, q.x - j.x1), Math.max(j.z0 - q.z, 0, q.z - j.z1));
const REC = { pan: 0.45, sluice: 0.85 }; // share of the gold each way of washing keeps
// By hand: a shovel that digs topsoil and gravel, and two buckets that hold two yards.
const handCap = () => 2 * YDV, handRad = () => 0.3, handBite = () => 0.075 * YDV;
const signAt = j => { const x = j.x0 - 0.5, z = j.z0 - 0.5; return [TENT.x && Math.hypot(x - TENT.x, z - TENT.z) < 4 ? j.x1 + 0.5 : x, z]; }; // where the sign of a county job stands: at a corner, and not in the tent
const camp = () => ({ x: 28, z: creekZ(28) + 5.5 }); // where the miner first stands, on the bank above the first falls
const wetAt = (x, z, d = 0.02) => { for (const r of [0, 0.75, 1.5]) if (wat[nearI(x + r, z)] > d || wat[nearI(x - r, z)] > d || wat[nearI(x, z + r)] > d || wat[nearI(x, z - r)] > d) return true; return false; }; // water within a long step of a point: near enough to pan in
function takeBall(load, k) { const b = balls[k]; take(load, [BV, b.g, b.rk === 1 ? BV : 0, b.rk === 2 ? BV : 0, b.rk === 3 ? BV : 0]); killBall(k); }
const hullFar = (v, x, z) => { const c = Math.cos(v.yaw), s = Math.sin(v.yaw), dx = x - v.x, dz = z - v.z; return Math.hypot(Math.max(0, Math.abs(dx * c + dz * s) - v.hl), Math.max(0, Math.abs(dz * c - dx * s) - v.hw)); }; // how far a point lies from the side of a machine
function nearVeh() { let best = null, bd = 9; for (const v of VEHS) { if (PLAYERS.some(p => p.veh === v)) continue; const d = Math.hypot(v.x - PL.x, v.z - PL.z) - v.hl - (v.float ? 3 : 0); const w = hullFar(v, PL.x, PL.z) + (v.hand ? 1.2 : 0) - 0.6 * Math.cos(angTo(PL.face, Math.atan2(v.z - PL.z, v.x - PL.x))) - (v === PL.by ? 1 : 0); if (d < 2.2 && w < bd && Math.abs(v.y - PL.y) < (v.float ? 6 : 2.5)) { bd = w; best = v; } } return PL.by = best; } // by: the one named last keeps its place when another drives past, so E takes the machine the screen names. Of two in reach the nearer one, and sooner the one the miner faces, and the one that has no driver
const beside = v => { const at = e => [clamp(v.x - Math.sin(v.yaw) * e * (v.hw + 0.7), 0.5, LX - 0.5), clamp(v.z + Math.cos(v.yaw) * e * (v.hw + 0.7), 0.5, LZ - 0.5)]; return [at(1), at(-1)].find(([x, z]) => !inHop(x, z) && !inside(x, z, 0.3) && wat[nearI(x, z)] < 0.5 && Math.abs(groundAt(x, z) - v.y) < 1 && !VEHS.some(o => o !== v && hullFar(o, x, z) < 0.3)) || at(1); }; // where the miner steps down: on its right, or on its left if that is taken, deep or far down
function enterVeh(v) { v.no = null;
  const was = v.hand && [v.crew, v.hand]; if (v.crew) quit(v); v.kept = was; v.off = 0; v.bitAt = null; PL.veh = v; PL.stride = 0; sfx('door'); // kept: the driver, who stands by until a key or a button is pressed
  if (was) tipOnce('tookover', '<b>You have the wheel, and the driver stands by.</b> Get out without touching anything and the driver goes on. Once you drive or dig, press <kbd>H</kbd> to show the way again.');
  if (v.kind === 'dozer') tipOnce('dozer', '<b>Dozer.</b> The blade cuts what stands above the tracks and pushes it ahead. <b>Left click</b> digs deeper, <b>right click</b> lifts and spreads. The <b>mouse wheel</b> sets its height, and with <kbd>Shift</kbd> held it zooms.');
  if (v.kind === 'mon') tipOnce('mon', '<b>Hydraulic monitor.</b> Hold <b>left click</b> and the jet follows your mouse. It draws water from within ' + MON.suck + ' metres, and it cuts a bank down to where that water can run off. The mud goes with the water, so dig it a ditch that falls to the hopper of the sluice.');
  if (v.kind === 'dredge') tipOnce('dredge', '<b>Dredge.</b> Hold <b>left click</b> and the buckets dig the ground ahead of the bow, deeper the longer you stay. The plant on board washes it and drops the tailings off the stern. The hull goes only into water that floats it: dig, and the water follows.');
}
function exitVeh(hired) { // the miner steps down beside the machine, or from one that floats onto the nearest dry ground
  const v = PL.veh; PL.veh = null; sfx('door'); if (v.crew && !hired) quit(v, 'The driver was still watching, and has seen only half a trip. Climb in and press <kbd>H</kbd> to show it again.');
  if (v.kept) { [v.crew, v.hand] = v.kept; v.kept = null; v.on = 1e-3; v.busy = 1; v.say = 'starting'; floater(v.x, v.y + 2.5, v.z, 'the driver goes on', '#ffe2a0', 13); }
  let [x, z] = beside(v);
  if (v.float) shore: for (let r = 0; r < 14; r += 0.5) for (let a = 0; a < 8; a++) { const px = v.x + Math.cos(a * 0.785) * (v.hw + 0.7 + r), pz = v.z + Math.sin(a * 0.785) * (v.hw + 0.7 + r); if (wat[nearI(px, pz)] < 0.15) { x = px; z = pz; break shore; } }
  PL.x = clamp(x, 0.5, LX - 0.5); PL.z = clamp(z, 0.5, LZ - 0.5); PL.y = groundAt(PL.x, PL.z); PL.vy = 0; if (hired) PL.face = Math.atan2(PL.z - v.z, PL.x - v.x); // the back to a driver just hired: E is for the next machine
}
// A recovered machine leaves its load where it stood, as loose ground: recovery is not a way to haul.
function recover(v) {
  v.kept = null; if (v.crew) quit(v, 'The driver lost the way when the machine was moved.');
  if (v.load.v > 0.1 * v.cap) toast('<b>Back on firm ground.</b> The ' + Math.round(v.load.v / YDV) + ' yards it carried lie where it stood.', 4000); spill(v.x, v.z, v.load); sfx('crunch');
  [v.x, v.z] = v.float ? launch() : firm(v.home[0], v.home[1], v); v.yaw = v.pitch = v.roll = 0; if (v.cab !== undefined) v.cab = 0; v.y = pose(v.x, v.z, 0, v.hl, v.hw).y;
}
// H: empty-handed only. It goes to the sluice, or to the first camp while there is none. From there it goes back out to where the miner was.
const hopSpot = () => SL.on ? [[-HOP_R - 1.2, 0], [0, HOP_R + 1.2], [0, -HOP_R - 1.2]].map(([a, b]) => ({ x: SL.x + Math.cos(SL.yaw) * a - Math.sin(SL.yaw) * b, z: SL.z + Math.sin(SL.yaw) * a + Math.cos(SL.yaw) * b })).sort((p, q) => groundAt(q.x, q.z) - groundAt(p.x, p.z))[0] : camp(), hopFar = to => Math.hypot(PL.x - to.x, PL.z - to.z) > 8; // beside the hopper, on its highest side
function hop() {
  if (PL.load.v > 0) { floater(PL.x, PL.y + 1.6, PL.z, 'too heavy to hop: carry it or pour it out', '#fff', 13); sfx('err', 0, 300); return; }
  let to = hopSpot(); if (hopFar(to)) PL.back = { x: PL.x, z: PL.z }; else if (PL.back) to = PL.back; else return;
  PL.x = to.x; PL.z = to.z; PL.y = groundAt(to.x, to.z); PL.vy = 0; sfx('drop');
}
function tickMiner() {
  const B = camBasis(inp.yaw ?? cam.yaw), fl = Math.hypot(B.toCam[0], B.toCam[2]), ud = inp.w - inp.s, lr = inp.d - inp.a; // W walks up the screen: a guest's own screen, which it sends the turn of
  let mx = -ud * B.toCam[0] / fl + lr * B.r[0], mz = -ud * B.toCam[2] / fl + lr * B.r[2];
  if (PL.busy > 0) { PL.busy -= DT; mx = mz = 0; if (PL.busy <= 0) finishProspect(); }
  const q = PL.load.v / handCap(), ml = Math.hypot(mx, mz);
  PL.stride = q > 0 || !ml ? 0 : Math.min(1, PL.stride + DT / 1.2); // a few empty-handed strides build up to a sprint
  if (ml) {
    mx /= ml; mz /= ml; const grip = wetGrip(PL.x, PL.z, 0), spd = (4.2 + 1.7 * PL.stride) * (1 - 0.25 * q) * grip, g0 = groundAt(PL.x, PL.z); // a load slows the miner, and so do mud and deep water
    if (grip < 0.75) tipOnce('mud', MUD_TIP); if (wat[nearI(PL.x, PL.z)] > 0.03 && parts.length < 300 && Math.random() < 0.4) puff(PL.x, PL.y + 0.1, PL.z, 1, WATERC, 1.2, 0.3);
    for (const [ax, az] of [[mx, mz], [mx, 0], [0, mz]]) { // straight on, or sliding along what is in the way
      const l = Math.hypot(ax, az); if (l < 0.2) continue;
      const hx = PL.x + ax / l * 0.3, hz = PL.z + az / l * 0.3, slope = (groundAt(hx, hz) - g0) / 0.3; // rise over run ahead

      let s = spd * l * clamp(1.1 - 0.45 * slope, 0.5, 1.25); if (slope > 1) s = Math.min(s, 2.2 / slope); // uphill is slower, downhill faster, a sheer bank is a scramble
      const nx = clamp(PL.x + ax / l * s * DT, 0.5, LX - 0.5), nz = clamp(PL.z + az / l * s * DT, 0.5, LZ - 0.5); if (inHop(nx, nz) && !inHop(PL.x, PL.z) || inside(nx, nz, 0.25) && !inside(PL.x, PL.z, 0.25)) continue; // the miner walks round the hopper, and round a house
      if (STONES.some(q => { const d = Math.hypot(nx - q.x, nz - q.z); return q.r && !q.held && d < 0.85 * q.r + 0.2 && d < Math.hypot(PL.x - q.x, PL.z - q.z) && Math.abs(q.y - PL.y) < 1.5; })) continue; // and round a boulder
      PL.x = nx; PL.z = nz; PL.walk += s * DT * 2.2; break;
    }
    PL.face = Math.atan2(mz, mx);
  }
  const g = groundAt(PL.x, PL.z); PL.vy -= 25 * DT; PL.y += PL.vy * DT; if (PL.y < g + 0.3) { PL.y = g; PL.vy = 0; } // off a ledge the miner drops
  // aim: the point of ground under the cursor, as far as the arms reach
  const C = inp.C || { x: PL.x + Math.cos(PL.face), z: PL.z + Math.sin(PL.face) }, dx = C.x - PL.x, dz = C.z - PL.z, len = Math.hypot(dx, dz) || 1, ux = dx / len, uz = dz / len, r = Math.min(len, 2.1);
  PL.aim.x = PL.x + ux * r; PL.aim.z = PL.z + uz * r;
  if (inp.dig || inp.dump) PL.face = Math.atan2(uz, ux);
  PL.digT -= DT; PL.panT -= DT; PL.swing = Math.max(0, PL.swing - DT * 4); PL.panning = false;
  // T, P, V: choose a new place for the sluice, the pump or a belt. It follows the cursor until a click sets it down.
  for (const k in FIX) if (edge[k] && FIX[k].has()) PL.placing = PL.placing ? null : FIX[k].pick();
  if (edge.e && nearVeh()) PL.placing = null; // it stays where it was
  if (PL.placing) {
    const F = FIX[PL.placing.k]; if (edge.wheel) PL.placing.yaw += edge.wheel * Math.PI / 12;
    const st = PL.placing.st = F.site(C.x, C.z, PL.placing.yaw);
    if (inp.dump || edge.escape) PL.placing = null; else if (edge.click) { if (!st.ok) sfx('err', 0, 300); else { F.set(st, PL.placing.n); PL.placing = null; sfx('buy'); } }
    return;
  }
  PL.atWater = wetAt(PL.x, PL.z);
  if (PL.busy > 0) return;
  if (edge.k && S.up.powder) setCharge();
  if (inp.dig && PL.digT <= 0) {
    PL.digT = 0.28; PL.swing = 1;
    const cap = handCap(), ax = PL.aim.x, az = PL.aim.z, ay = groundAt(ax, az);
    if (PL.load.v >= cap - 1e-6) sfx('err', 0, 500); // full buckets dig nothing: carry them off or pour them out
    else if (pool(nearI(ax, az)) > FLOOD) { PL.flood = S.time; sfx('err', 0, 500); } // nor does a shovel dig under water: the coach says how to let it out
    else if (dig(PL.load, Math.min(cap, PL.load.v + handBite()), ax, ay - 0.2, az, handRad(), Infinity, 1) > 0) { S.stats.dug += handBite() / YDV; sfx('dig'); puff(ax, ay + 0.1, az, 4, DIRT, 1.5, 0.4); }
    else if (DIG.off) offClaim();
    else if (DIG.stop) {
      sfx('clink'); puff(ax, ay + 0.1, az, 4, SPARK, 2.5, 0.2, 0);
      if (DIG.stop !== T_PAD && DIG.stop !== T_BEDROCK) tipOnce('hard', T_NAME[DIG.stop][0].toUpperCase() + T_NAME[DIG.stop].slice(1) + '. A shovel will not cut it. An <b>excavator</b> will break it, given the force, and so will a charge from the <b>Powder Magazine</b>.');
    }
  }
  if (inp.dump && PL.load.v > 0) { // pour the load out toward the cursor
    const d = Math.min(len, 1.3), sx = PL.x + ux * d, sz = PL.z + uz * d; PL.acc += 26 * DT; const n = PL.acc | 0; PL.acc -= n;
    const bed = bedAt(sx, sz);
    pour(PL.load, n, sx, Math.max(PL.y + 0.8, groundAt(sx, sz) + 0.3, bed ? deckY(bed) + 0.4 : -99), sz, -uz, ux, 2, -1, ux * 2.5, uz * 2.5); if (n) sfx('drop', 0, 70);
  }
  if (inp.f) { // scoop loose dirt within arm's reach back into the buckets: two balls' worth a tick, of what still moves and of the fill that lies packed
    let room = Math.min(2 * BV, handCap() - PL.load.v) + 1e-9; const r0 = room;
    for (let k = balls.length - 1; k >= 0 && room >= BV; k--) { const p = balls[k].translation(); if (Math.hypot(p.x - PL.x, p.z - PL.z) < 1.5 && Math.abs(p.y - PL.y - 0.4) < 1.4) { takeBall(PL.load, k); room -= BV; } }
    for (let ix = Math.max(0, Math.ceil((PL.x - 1.5) / CS)); ix <= Math.min(NX, (PL.x + 1.5) / CS) && room > 1e-6; ix++) for (let iz = Math.max(0, Math.ceil((PL.z - 1.5) / CS)); iz <= Math.min(NZ, (PL.z + 1.5) / CS) && room > 1e-6; iz++) {
      const i = vi(ix, iz); if (loose(i) < 1e-4 || Math.hypot(ix * CS - PL.x, iz * CS - PL.z) > 1.5 || Math.abs(topY(i) - PL.y) > 1.4 || !own[i]) continue;
      room -= take(PL.load, takeTop(i, Math.min(loose(i), room / CELL), 0)); touch(ix, iz);
    }
    if (room < r0 - 1e-6) sfx('drop', 0, 70);
  }
  if (edge.q) { PL.busy = S.up.discover >= 2 ? 1.4 : 1; sfx('sample'); }
  if (S.up.discover >= 1) {
    if (--PL.detT <= 0) { PL.detT = 8; PL.det = lerp(PL.det, detectorSignal(PL.x, PL.z), 0.35); }
    PL.detBeep -= DT; if (PL.det > 0.1 && PL.detBeep <= 0) { PL.detBeep = lerp(0.8, 0.07, PL.det); sfx('beep', 500 + PL.det * 900); }
  }
  if (edge.e) { const v = nearVeh(); if (v) { enterVeh(v); return; } if (counter()) return sellGold(); }
  if (inp.e && PL.atWater && PL.load.v > 0) { PL.panning = true; if (PL.panT <= 0) { PL.panT = 0.3; panOnce(); } }
  if (edge.h) hop();
}
// One pan takes a yard out of the buckets, at any water. It keeps REC.pan of the gold, half of that from rock. Its waste washes away: no tailings.
function panOnce() {
  const P = [PL.x, PL.y, PL.z], L = PL.load, rs = L.r / L.v, [v, raw] = shed(L, Math.min(1, YD * BV / L.v)); let got = raw * REC.pan * (1 - 0.5 * rs);
  if (Math.random() < 0.05) got = got * 3 + 8; // a lucky pan
  G.creek += raw - got; G.creekV += v; S.stats.panned++;
  addGold(got, P, got > 0.05); puff(P[0], P[1] + 0.4, P[2], 5, WATERC, 1.5, 0.4, 8); sfx('splash', 0, 120);
}
const inQuartz = f => Array.isArray(f.s) && Array.isArray(f.c) && f.s.reduce((a, b) => a + b, 0) < 0.5 * f.c.reduce((a, b) => a + b, 0); // most of the gold under a flag is in a reef
// A sample reads the ground in a narrow column under the boots and reports dollars a foot of depth. The test pan reads the top 2.5 m,
// the detector 4.5 m and a little wider, the core drill all the way to bedrock: it reports the richest 0.75 m and how deep that lies.
const wideAt = (f, core) => { // what a pit there yields: dollars a foot by the half metre down. Mostly the average over the ground a mini takes out, and a little of the core, since a driver digs at the flag first. Fitted to 62 digs of a hired mini: $176 off a hole on average, where the core alone was $930 off
  const d0 = orig[nearI(f.x, f.z)] - f.y; return core.slice(0, 10).map((v, k) => { let s = 0, m = 0; for (let x = -2.5; x <= 2.5; x += 0.5) for (let z = -2.5; z <= 2.5; z += 0.5) { if (Math.hypot(x, z) > 2.6 || f.x + x < 0 || f.z + z < 0 || f.x + x > LX || f.z + z > LZ) continue; const i = nearI(f.x + x, f.z + z); for (const e of [0.125, 0.375]) { const d = d0 + k / 2 + e; if (depthOf(i) > d || orig[i] - d <= rock[i]) continue; m++; if (typeAt(i, d) !== T_REEF) s += dens(i, d); } } return Math.round(17.15 * s / Math.max(1, m) + v) / 10; });
};
function finishProspect() {
  const tier = S.up.discover;

  const depth = [2.5, 4.5, 30, 30][tier], rad = tier === 1 ? 1 : 0.75, STEP = 0.125, cols = [], avg = [], soft = [];
  for (let ix = Math.ceil((PL.x - rad) / CS); ix * CS <= PL.x + rad; ix++) for (let iz = Math.ceil((PL.z - rad) / CS); iz * CS <= PL.z + rad; iz++) if (ix >= 0 && iz >= 0 && ix <= NX && iz <= NZ && Math.hypot(ix * CS - PL.x, iz * CS - PL.z) <= rad) cols.push(vi(ix, iz));
  for (let k = 0; k * STEP < depth; k++) { // slice by slice down from the top of the undug ground
    let s = 0, n = 0, q = 0; for (const i of cols) { const d = depthOf(i) + (k + 0.5) * STEP; if (orig[i] - d > rock[i]) { const g = dens(i, d); s += g; n++; if (typeAt(i, d) !== T_REEF) q += g; } }
    if (!n) break; avg.push(s / n); soft.push(q / n);
  }
  let val = 0, at = 0;
  if (tier >= 2) { for (let a = 0; a + 6 <= avg.length; a++) { let s = 0; for (let k = 0; k < 6; k++) s += avg[a + k]; if (s / 6 > val) { val = s / 6; at = (a + 3) * STEP; } } }
  else val = avg.reduce((a, b) => a + b, 0) / Math.max(1, avg.length);
  val *= 1.225; // dollars a yard to dollars a foot of depth
  const bands = v => { const c = []; for (let k = 0; k < v.length; k += 4) { const q = v.slice(k, k + 4); c.push(Math.round(q.reduce((a, b) => a + b, 0) / q.length * 12.25) / 10); } return c; }, core = bands(avg);
  { const k = S.flags.findIndex(f => Math.hypot(f.x - PL.x, f.z - PL.z) < 0.5 && Array.isArray(f.c) && f.c.length <= core.length); if (k >= 0) S.flags.splice(k, 1); } // a second look at the same spot takes the place of the first
  const F = { x: PL.x, z: PL.z, v: val, d: at, c: core, r: avg.length * STEP < depth ? 1 : 0, y: base[nearI(PL.x, PL.z)] }; if (soft.some((v, k) => v < avg[k])) F.s = bands(soft); F.w = wideAt(F, F.s || core); const bone = !(S.step && S.step < 6) && boneNear(PL.x, PL.z); if (bone) { F.b = [bone[0], Math.max(0.5, Math.round(bone[1] * 2) / 2)]; tipOnce('bone', '<b>Bone chips in the sample.</b> A piece of a mammoth lies somewhere on the ring, three to six feet down. Take two more samples close by: it lies where the rings cross. The museum pays <b>' + money(BONE_PAY) + '</b> for each of the five pieces.'); } S.flags.push(F); // c: dollars a foot, by the half metre down. s: the same without the gold in reef quartz, which no bucket digs. r: it reached the bedrock
  tipOnce('core', '<b>The stick beside the flag</b> is the ground, top to bottom: grey is barren, yellow is good pay, white is rich.' + (tier < 2 ? ' Nobody has looked under the <b>?</b>, and the best pay often lies there. A Core Drill reads all the way down.' : ' It ends on the bedrock. The lines across it are the ground water and how deep your digger reaches.')); if (S.flags.length > 80) S.flags.shift();
  if (inQuartz(F) && val > 4) tipOnce('quartz', '<b>This gold sits in reef quartz.</b> No bucket digs it. A <b>Rock Breaker</b> on the excavator shatters it, and so does powder.');
  S.stats.samples++;
  const rk = rankOf(F); floater(PL.x, PL.y + 1.8, PL.z, (rk > 4 ? 'a hole here pays ' + holeTxt(F) : val > 4 ? 'some color, too little to dig' : 'barren') + (inQuartz(F) && val > 4 ? ', in quartz' : '') + (F.b ? '  · bone, ' + F.b[1] + ' m off, ' + boneFt(F) + ' feet down' : ''), flagCol(rk), 18);
  if (rk > 15) sfx('gold', val / 4); else sfx('beep', 300);
}
// The detector hears the richest undug ground nearby, fainter with distance: 5.5 m around and 6.5 m down.
function detectorSignal(x, z) {
  let best = 0; const x0 = Math.round(x / CS), z0 = Math.round(z / CS), y = groundAt(x, z);
  for (let dx = -22; dx <= 22; dx += 2) for (let dz = -22; dz <= 22; dz += 2) {
    const ix = x0 + dx, iz = z0 + dz; if (ix < 0 || iz < 0 || ix > NX || iz > NZ) continue;
    const i = vi(ix, iz), h2 = (dx * dx + dz * dz) * CS * CS, d0 = depthOf(i);
    for (let d = d0 + 0.25; d < d0 + 6.5 && orig[i] - d > rock[i]; d += 0.5) { const g = dens(i, d), dy = orig[i] - d - y; if (g > 2) best = Math.max(best, g / (1 + (h2 + dy * dy) / 5)); }
  }
  return clamp(Math.log2(1 + best / 16) / 5, 0, 1); // half scale over middling ground, full over the best of a claim
}
// The seismic survey: on a two metre grid, the richest 0.75 m of each column in dollars a foot, and how deep it lies under the top of the undug ground.
// It is read a few columns a tick, so the map comes in over two seconds and keeps up with the digging.
const SVZ = NZ / 8 + 1, SVN = (NX / 8 + 1) * SVZ, SV = new Float32Array(SVN * 2); let svN = 0;
function lode(i) {
  let val = 0, at = 0, a = 0, b = 0, c = 0, k = 0; const d0 = depthOf(i);
  for (let d = d0 + 0.125; orig[i] - d > rock[i]; d += 0.25) { a = b; b = c; c = dens(i, d); const s = (a + b + c) / Math.min(++k, 3); if (s > val) { val = s; at = Math.max(0, d - 0.25 - d0); } }
  return [val * 1.225, at];
}
function tickSurvey(n) { for (; n > 0; n--) { svN = (svN + 1) % SVN; const [v, d] = lode(vi(((svN / SVZ) | 0) * 8, (svN % SVZ) * 8)); SV[svN * 2] = v; SV[svN * 2 + 1] = d; } }
const broke = (i, d) => fill[i] > 0.6 * d ? Math.max(0, d - fill[i]) : d; // d: how far the solid ground has gone. Where a charge broke it, the dirt still lies there, loose, with its gold
const sunkAt = f => { const i = nearI(f.x, f.z); return broke(i, Number.isFinite(f.y) ? f.y - base[i] : depthOf(i)); }; // how deep the ground has been dug since the sample
const leftIn = f => { // what a sample says about the ground that is still there. The pay named by a flag may be on the wash plant by now
  const a = Math.max(0, Math.round(2 * sunkAt(f))), c = Array.isArray(f.c) ? f.c.slice(a) : []; if (!a || !Array.isArray(f.c)) return f;
  const v = Math.max(0, ...c); return { ...f, c, s: f.s && f.s.slice(a), v, d: v ? (c.indexOf(v) + 0.5) / 2 : 0, y: base[nearI(f.x, f.z)] };
};
const flagCol = v => v > 60 ? '#fff6b0' : v > 15 ? '#ffd23f' : v > 4 ? '#d09a5a' : '#a9a295';
const flagRGB = v => v > 60 ? [1, 0.96, 0.69] : v > 15 ? [1, 0.82, 0.25] : v > 4 ? [0.82, 0.6, 0.35] : [0.66, 0.64, 0.58];

// ---------- loosening: a ripper shank or a rock breaker turns hard ground to loose ground where it lies. Nothing is lifted, and the ground keeps its gold.
// The top reach of undug ground in column i turns to fill, or to rubble where TO says so. Ground that is hard and that TO has no answer for stops it (LOOSE.stop).
// Returns the work the whole reach takes, a quarter of what a bucket would need; a share k of the reach is done.
const LOOSE = { stop: 0 };
function loosen(i, reach, k, TO) {
  if (pub[i]) { countySays(i); return 0; }
  { const c = Math.min(reach, iceAt(i)); if (c) { if (k) { chip(i, c * k); touch((i / VZ) | 0, i % VZ); if (parts.length < 200) puff(((i / VZ) | 0) * CS, topY(i) + 0.1, (i % VZ) * CS, 1, ICES[i % 3], 2, 0.5); } if (k < 1 || reach - c < 0.01) return c * TOUGH[T_ICE] * CELL * 0.25; reach -= c; } } // the ice on it first
  let need = 0, tot = 0, left = Math.min(reach, base[i] - rock[i]);
  for (let d = depthOf(i); left > 1e-4;) { const t = typeAt(i, d + 1e-3), h = Math.min(left, 0.125); if (TOUGH[t] > 3 && !TO[t]) { LOOSE.stop = t; break; } need += h * TOUGH[t] * CELL * 0.25; tot += h; d += h; left -= h; }
  for (let a = tot * k; a > 1e-5;) { const h = Math.min(a, 0.125), t = typeAt(i, depthOf(i) + 1e-3), g = takeTop(i, 0, h)[1]; fill[i] += h; fgold[i] += g; if (TO[t] === T_RUBBLE) frock[i] += h; else if (t === T_GRAVEL) fgrav[i] += h; setH(i); a -= h; }
  if (tot * k > 1e-5) seeSkin(i), touch((i / VZ) | 0, i % VZ);
  return need;
}
// ---------- powder. A charge set on foot (K) burns for FUSE seconds, breaks the hard ground under it and throws a part of it out as loose dirt. No volume and no gold is lost.
const FUSE = 3, POW_R = [0, 2, 2.8], POW_WAIT = 15, BOOMS = []; // POW_R: how far a charge breaks the ground, m. It goes three quarters as deep. POW_WAIT: seconds until the next charge is ready
function setCharge() {
  const { x, z } = PL.aim, wait = (PL.powAt || 0) - S.time; if (wait > 0) { sfx('err', 0, 300); return floater(PL.x, PL.y + 2.2, PL.z, 'next charge in ' + Math.ceil(wait) + ' s', '#e8c35a', 13); }
  if (!own[nearI(x, z)]) return offClaim();
  PL.powAt = S.time + POW_WAIT; BOOMS.push({ x, z, t: FUSE, r: POW_R[S.up.powder] }); sfx('beep', 700); tipOnce('powder', '<b>Fire in the hole!</b> Three seconds. Stand back, or be thrown.');
}
function tickBooms() { for (let k = BOOMS.length - 1; k >= 0; k--) if ((BOOMS[k].t -= DT) <= 0) blast(BOOMS.splice(k, 1)[0]); }
function blast({ x, z, r }) {
  const L = newLoad(), y0 = groundAt(x, z), n = Math.ceil(r / CS), cx = Math.round(x / CS), cz = Math.round(z / CS);
  for (let ix = Math.max(0, cx - n); ix <= Math.min(NX, cx + n); ix++) for (let iz = Math.max(0, cz - n); iz <= Math.min(NZ, cz + n); iz++) {
    const i = vi(ix, iz), dx = ix * CS - x, dz = iz * CS - z, d = Math.hypot(dx, dz), q = 1 - d * d / (r * r); if (q <= 0 || !own[i]) continue;
    const deep = 0.75 * r * q - loose(i); if (deep > 0.01) loosen(i, deep, 1, BRKTO);
    const h = Math.min(loose(i), 0.22 * r * q); if (h < 0.01) continue; take(L, takeTop(i, h, 0)); setH(i); seeSkin(i); touch(ix, iz);
    while (L.v >= BV) { const [g, rk] = ballOf(L), a = Math.atan2(dz, dx) + rand(-0.5, 0.5), v = rand(0.3, 4.5); spawnBall(clamp(ix * CS + rand(-0.1, 0.1), 0.3, LX - 0.3), hgt[i] + rand(0.3, 0.9), clamp(iz * CS + rand(-0.1, 0.1), 0.3, LZ - 0.3), Math.cos(a) * v, rand(3, 5) + 4 * q, Math.sin(a) * v, g, rk); }
  }
  spill(x, z, L);
  for (const v of VEHS) { const d = Math.hypot(v.x - x, v.z - z); if (d < r + 5) v.rock = (v.rock || 0) + (Math.cos(v.yaw) * (x - v.x) + Math.sin(v.yaw) * (z - v.z) > 0 ? 1 : -1) * 2.4 / Math.max(1, d - r); }
  for (const p of PLAYERS) if (!p.veh && Math.hypot(p.x - x, p.z - z) < r + 0.8) { p.y += 0.4; p.vy = 8; }
  for (const q of STONES) { const dx = q.x - x, dz = q.z - z, d = Math.hypot(dx, dz) || 0.1, k = 1 - d / (r + 4); if (!q.r || q.held || k <= 0) continue; if (d < 0.7 * r + 0.5 * q.r) split(q); else if (q.b) q.b.setLinvel({ x: dx / d * 6 * k, y: 4 * k, z: dz / d * 6 * k }, true); }
  burst(x, y0, z, r); sfx('boom');
}
const FLASH = { p: null, t: -9, r: 1 }; // the last charge that went off: where and when
function burst(x, y, z, r) { // what every screen sees of it
  const C = PL.veh || PL; cam.shake = Math.max(cam.shake || 0, 1.2 / (1 + Math.hypot(C.x - x, C.z - z) / 8));
  FLASH.p = [x, y + 0.6, z]; FLASH.t = S.time; FLASH.r = r;
  for (let n = 0; n < 78; n++) { // clods, a ring of dust that rolls out over the ground, and dark smoke that rises out of the middle
    const a = rand(0, 6.283), k = n < 26 ? 0 : n < 56 ? 1 : 2, w = [rand(0.5, 5), rand(2, 7.5) * Math.sqrt(r / 2.5), rand(0.2, 2)][k], o = [0.4, 0.5, 0.2][k] * r;
    fling([x + Math.cos(a) * o, y + 0.3, z + Math.sin(a) * o], [Math.cos(a) * w, [rand(4, 9), rand(0.2, 1.6), rand(2, 9)][k], Math.sin(a) * w], [rand(0.7, 1.3), rand(1, 2.4), rand(1.4, 3)][k], [DIRTS[(n >> 2) % 3], '178,152,118', '84,78,74'][k], k ? 0 : 9, [rand(0.04, 0.1), rand(0.22, 0.45), rand(0.25, 0.5)][k], k ? -1 : 1);
  }
}
// Grid points under a rectangle that travels with a machine: from a0 to a1 along its heading, b to either side. fn(i, ix, iz, a, b).
function under(v, a0, a1, hb, fn) {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw), am = (a0 + a1) / 2, r = Math.hypot((a1 - a0) / 2, hb), cx = v.x + c * am, cz = v.z + s * am;
  for (let ix = Math.max(0, Math.ceil((cx - r) / CS)), ix1 = Math.min(NX, Math.floor((cx + r) / CS)); ix <= ix1; ix++) for (let iz = Math.max(0, Math.ceil((cz - r) / CS)), iz1 = Math.min(NZ, Math.floor((cz + r) / CS)); iz <= iz1; iz++) {
    const dx = ix * CS - v.x, dz = iz * CS - v.z, a = dx * c + dz * s, b = dz * c - dx * s; if (a >= a0 && a <= a1 && Math.abs(b) <= hb) fn(vi(ix, iz), ix, iz, a, b);
  }
}

// ---------- bulldozer. The blade rides ahead of the tracks. Level, it cuts what stands above the plane of the tracks and pushes it along as a pile.
// Left mouse drops it CUT below that plane, to dig. Right mouse raises it, and the pile passes under it: what stands higher is struck off, so the dirt is spread in a layer, and fills the hollows.
// Over an edge the pile falls, and over the hopper of the sluice it goes in. push: yards of topsoil it can cut a second.
const DOZ = [{ cap: 10, push: 4, bh: 0.9, s: 1, spd: 3.2 }, { cap: 16, push: 7, bh: 1.15, s: 1.25, spd: 3.4 }, { cap: 25, push: 12, bh: 1.45, s: 1.55, spd: 3.6 }], CUT = 0.3, RAISE = 0.25;
const RIP_DEPTH = [0, 0.6, 0.95], RIP_FORCE = [0, 3, 6]; // how deep the shank reaches, and its pull as a multiple of the dozer's push
function makeDozer(tier, [x, z]) {
  const d = DOZ[tier];
  return addVeh({ kind: 'dozer', tier, s: d.s, x, z, yaw: 0, hl: 1.5 * d.s, hw: d.s, spd: d.spd, turn: 1.2, cap: d.cap * YDV, push: d.push * YDV, bh: d.bh, blade: RAISE, rip: false, gear: 1 });
}
// A blade at work ahead of the tracks of v. B holds the blade: what it pushes at its best (cap), its push, its height (bh), where its edge rides (blade) and the pile ahead of it (pile, m3).
// A dozer is its own blade. The mini excavator carries a small one, B, beside its bucket.
// There is no load on a blade. It takes ground from the points it passes over and sets it down just ahead of itself, and slump() makes a pile of that: it runs out past the ends of the blade
// as two windrows, drops into a hollow, and heaps against a bank. So a long push loses more than a short one, and a push down a slot between two banks loses the least.
// FACE: how far ahead of the tracks a blade rides. LAND: how far ahead of the blade the dirt is set down. CURVE: a curved blade rolls the dirt in from its ends, to this share of the way out.
const FACE = 0.35, LAND = 0.3, CURVE = 0.6;
// Grade: a dozer can lock its blade to a plane, set where the front of its tracks stands: level, or a ramp that falls or climbs from there the way the machine points. With no button held the blade then follows the plane and not the tracks,
// as far as it can reach (CUT under them, GRISE over them): it cuts what stands above, and its pile fills what lies under. Behind the foot of a ramp it rides as ever, so there is room to dig dirt for it.
// gk: which of GRADES. gx, gz, gy, ga: where the plane was set, its height and its heading. hold: the blade is on the plane now.
const GRADES = [0, 0, -0.18, 0.18], GRISE = 0.6, G_NAME = ['', 'level', 'ramp down', 'ramp up'];
const upGrade = (v, x, z) => (x - v.gx) * Math.cos(v.ga) + (z - v.gz) * Math.sin(v.ga), gradeAt = (v, x, z) => v.gy + GRADES[v.gk] * Math.max(0, upGrade(v, x, z)); // how far a point lies from the foot of the plane, and the height of the plane there
// The mouse wheel sets a height, NOTCH a click: of the level or the floor the machine holds (trim: how far it now stands from where G set it), or else that at which the blade rides (rest, over the tracks).
const NOTCH = 0.05, cm = h => (h > 0 ? '+' : h < 0 ? '−' : '') + Math.abs(Math.round(h * 100)) + ' cm', notch = h => Math.round(h / NOTCH) * NOTCH;
const trims = v => !v ? null : v.bl && inp.f ? v.bl : v.gk || v.kind === 'dozer' ? v : null; // what the wheel moves on this machine now: v itself, the blade of a mini excavator, or nothing
function trimKey(v) {
  const B = trims(v), up = -edge.wheel * NOTCH; if (!B) return; v.trimT = S.time; sfx('beep', up > 0 ? 520 : 400);
  if (B === v && v.gk) { v.trim = notch((v.trim || 0) + up); v.gy += up; } else B.rest = clamp(notch((B.rest || 0) + up), -CUT, RAISE - NOTCH);
}
const setTo = v => { // the words for it
  const B = trims(v); if (!B) return ''; if (B !== v || !v.gk) return 'blade ' + (B.rest ? cm(B.rest) : 'level');
  const j = S.job, on = v.gk === 1 && j && JOB_Y[j.k] && jobFar(j, v) < 6 && Math.abs(v.gy - j.y) < 3; return on ? Math.abs(v.gy - j.y) < 0.005 ? 'at the level of the ' + j.k : Math.abs(Math.round((v.gy - j.y) * 100)) + (v.gy > j.y ? ' cm over' : ' cm under') + ' the level of the ' + j.k : (v.kind === 'ex' || v.kind === 'drag' ? 'floor' : G_NAME[v.gk]) + (v.trim ? ' ' + cm(v.trim) : '');
};
function tickBlade(v, B, driven) {
  const mini = B !== v, T = mini ? 'bl' : 'doz', lift = mini ? 'let go of <kbd>F</kbd>' : 'raise the blade with <b>right click</b>', c = Math.cos(v.yaw), s = Math.sin(v.yaw), f = v.hl + FACE, hb = v.hw + (mini ? 0.1 : 0.35);
  const at = (a, b) => [v.x + c * a - s * b, v.z + s * a + c * b], tp = Math.tan(v.pitch), tr = Math.tan(v.roll), deck = (a, b) => v.y + tp * a + tr * b, held = !mini && v.hold, edgeY = (a, b) => held ? clamp(gradeAt(v, ...at(a, b)), deck(a, b) - CUT, deck(a, b) + GRISE) : deck(a, b) + B.blade, low = held || B.blade < Math.max(0.1, (B.rest || 0) + 0.02), foot = held ? 0 : Math.min(0, B.blade), bed = Math.max(0, B.rest || 0); B.pile = 0;
  if (driven && low) { // a lowered blade is a wall to loose dirt, and what stands ahead of it is its pile: the bigger, the slower
    under(v, f - 0.5, f, hb, i => { wall[i] = 1; walls.push(i); });
    under(v, f, f + 2.5 * v.s, hb + 0.25, (i, ix, iz, a, b) => { B.pile += clamp(topY(i) - edgeY(a, b) + foot, 0, loose(i)) * CELL; });
  }
  const q = B.pile / B.cap; v.gear *= clamp(1 - 0.3 * q, 0.12, 1);
  if (driven && v.moved > 0.01) {
    // The edge cuts level with the tracks and takes the loose dirt under itself too, down to a little less than the machine stands on: else a pile slips under a blade that noses up, and the machine climbs it. Set to ride higher, it leaves a bed that deep on the firm ground (bed).
    let keep = 0, n = 0; under(v, v.hl - 0.7, v.hl - 0.2, v.hw, i => { keep += loose(i); n++; }); keep = Math.max(0, n ? keep / n - 0.03 : 0);
    const cells = []; let need = 0, off = false, tough = 0;
    // Set to ride low, the blade takes a slice that thick off the firm ground, by the lie of the ground ahead of it, not by the tracks: those nose into the cut, and an edge that followed them would dive. Left click digs by the tracks.
    const thin = !held && B.rest < 0 && B.blade < 0 && (mini || !inp.dig) ? Math.min(-B.blade, -B.rest) : 0, H = [0, 0], N = [0, 0]; if (thin) under(v, f, f + 1.6, hb, (i, ix, iz, a, b) => { const k = a < f + 0.8 ? 0 : 1; H[k] += base[i] - tr * b; N[k]++; });
    const h0 = H[0] / (N[0] || 1), fall = clamp((H[1] / (N[1] || 1) - h0) / 0.8, -0.5, 0.5);
    under(v, f - 0.5, f, hb, (i, ix, iz, a, b) => {
      const up = topY(i) - edgeY(a, b), ld = loose(i), ice = iceAt(i); let wf = Math.min(ld, Math.max(0, up, low && !held && up > -0.6 ? ld - Math.max(bed, keep) : 0)), wv = ice ? 0 : clamp(up - wf, 0, Math.min(base[i] - rock[i], B.bh)); // no blade cuts ice: it rides over it
      if (thin) { wf = Math.max(0, ld - Math.max(0, keep - thin)); wv = ice || wf < ld - 1e-3 ? 0 : clamp(base[i] - (h0 + (a - f - 0.4) * fall + tr * b - thin), 0, Math.min(base[i] - rock[i], B.bh)); } if (wf + wv < 1e-3) return;
      const [x, z] = at(f + LAND, b * CURVE); if (!own[i] || !own[nearI(x, z)]) { off = true; return; }
      const tv = wv > 0 ? TOUGH[typeAt(i, depthOf(i) + 1e-3)] : 0; tough = Math.max(tough, tv); if (tv === Infinity) wv = 0;
      cells.push(i, ix, iz, wf, wv, x, z); if (wv > 0) need += wv * tv * CELL;
    });
    if (off) offClaim();
    const kw = need > 0 ? Math.min(1, B.push * DT / need) : 1, kf = Math.min(1, 2 / q); // past twice what it is made to push, the heap holds the blade
    for (let k = 0; k < cells.length; k += 7) {
      const [vol, g, r, st] = takeTop(cells[k], cells[k + 3] * kf, cells[k + 4] * kw), x = cells[k + 5], z = cells[k + 6]; touch(cells[k + 1], cells[k + 2]); S.stats.dug += cells[k + 4] * kw * CELL / YDV; if (vol <= 0) continue;
      const j = nearI(x, z), w = damp[cells[k]]; deposit(x, z, vol, g, r / vol, st / vol); if (w > damp[j]) damp[j] = w; // wet dirt is wet where it goes
      // ponytail: only a blade carries the wet along. Dirt out of a bucket lands dry. Put a damp on the balls if that shows.
    }
    v.gear *= clamp(kw, 0.12, 1); // hard ground holds the machine back
    if (q > 0.12 && Math.abs(v.moved) > 0.4 && beat % 5 === 0) { const [x, z] = at(f + LAND * 0.8, rand(-hb, hb)); if (dusty(x, z)) dust(x, hgt[nearI(x, z)] + 0.2, z, 0.17); } // a pile that rolls ahead of a blade smokes when it is dry
    if (q > 0.9) tipOnce(T + 'full', '<b>That is a full blade.</b> From here on, dirt runs off past both ends of it. Short pushes lose the least, and so does a push down a slot: keep to the track you cut before, and its banks hold the pile in. To leave the pile, ' + lift + '.');
    if (tough === Infinity) { v.strain = 1; tipOnce(T + 'rock', 'The blade will not cut that: ' + lift + '.'); }
    else if (kw < 0.3 && tough >= 7 && low) { v.strain = 1; sfx('groan', 0, 180); tipOnce(T + 'tough', 'The blade skates on hard ground. ' + (mini ? 'Break it out with the bucket.' : 'Take a thinner cut with the blade level, or loosen it first with a <b>Ripper</b>.')); }
  }
  const [hx, hz] = at(f + LAND, 0), bin = driven && binAt(hx, hz);
  if (bin) { let room = Math.min(8 * v.s * YDV * DT, bin.cap - bin.load.v); under(v, f - 0.5, f + 2, hb + 0.4, (i, ix, iz) => { // with the blade over the hopper, or the bin of a belt, the pile goes into it
    const h = Math.min(loose(i), room / CELL), t = h > 1e-9 && binAt(ix * CS, iz * CS); if (!t || t.load !== bin.load) return; room -= take(bin.load, takeTop(i, h, 0)); touch(ix, iz); }); }
}
function gradeKey(v) { // G: the next of GRADES, set where the front of the machine stands now
  {
    v.gk = ((v.gk || 0) + 1) % 4; v.trim = 0; v.ga = v.yaw; v.gx = v.x + Math.cos(v.yaw) * v.hl; v.gz = v.z + Math.sin(v.yaw) * v.hl; v.gy = v.y + Math.tan(v.pitch) * v.hl; sfx('beep', v.gk ? 460 + 80 * v.gk : 360);
    const j = S.job; if (v.gk === 1 && j && JOB_Y[j.k] && jobFar(j, v) < 6 && Math.abs(j.y - v.gy) < 1.5) { v.gy = j.y; floater(v.x, v.y + 2.6, v.z, (v.kind === 'scraper' ? 'the edge' : 'the blade') + ' takes the level of the ' + j.k, '#8fc45a', 13); } // at a job for the county, the level is that of the job
    if (v.kind === 'scraper') tipOnce('scgrade', '<b>The edge holds a grade.</b> <b>Left click</b> cuts down to the lines ahead of the machine and no deeper, where they are <b style="color:#e0604a">red</b>. <b>Right click</b> lays dirt up to them and no higher, where they are <b style="color:#5ab0e0">blue</b>. <kbd>G</kbd> again: a ramp down from here, a ramp up, then off.');
    else tipOnce('grade', '<b>The blade holds a grade.</b> It keeps to the lines ahead of the machine, whatever the tracks do: it cuts where they are <b style="color:#e0604a">red</b> and fills from its pile where they are <b style="color:#5ab0e0">blue</b>. The mouse still digs and lifts, so bring it more dirt when it runs short. <kbd>G</kbd> again: a ramp down from here, a ramp up, then off.');
  }
}
function tickDozer(v, driven) {
  const f = v.hl + FACE; if (driven && edge.g) gradeKey(v); if (driven && edge.wheel) trimKey(v);
  const fx = v.x + Math.cos(v.yaw) * f, fz = v.z + Math.sin(v.yaw) * f; if (!driven) v.gk = 0;
  v.hold = v.gk > 0 && !inp.dig && !inp.dump && (v.gk === 1 || upGrade(v, fx, fz) > 0);
  v.blade += clamp((!driven ? RAISE : v.hold ? clamp(gradeAt(v, fx, fz) - v.y - Math.tan(v.pitch) * f, -CUT, GRISE) : inp.dig ? -CUT : inp.dump ? RAISE : v.rest || 0) - v.blade, -1.5 * DT, 1.5 * DT);
  if (driven && edge.q && S.up.ripper) { v.rip = !v.rip; sfx('beep', v.rip ? 420 : 520); }
  v.gear = 1; v.strain = 0; tickBlade(v, v, driven);
  if (!driven) return;
  if (v.moved > 0.01 && !v.hand && !v.gk && (v.work = (v.work || 0) + DT) > 15) tipOnce('level', '<b>To make it flat, press <kbd>G</kbd>.</b> The blade then keeps the level it stands at, whatever the tracks do, and lines ahead of you show what is to be cut and filled. The <b>mouse wheel</b> moves that level 5 cm a notch.');
  const moving = v.moved > 0.01;
  // the ripper trails behind and loosens hard ground in place
  if (v.rip && S.up.ripper && moving) {
    const cols = []; let rneed = 0; LOOSE.stop = 0;
    under(v, -v.hl - 0.7, -v.hl - 0.2, 0.4, i => { if (!own[i]) return; const reach = RIP_DEPTH[S.up.ripper] - loose(i); if (reach > 0.01) { cols.push(i, reach); rneed += loosen(i, reach, 0, RIPTO); } });
    const kr = rneed > 0 ? Math.min(1, v.push * RIP_FORCE[S.up.ripper] * DT / rneed) : 1;
    for (let c = 0; c < cols.length; c += 2) loosen(cols[c], cols[c + 1], kr, RIPTO);
    if (LOOSE.stop) { v.gear *= 0.12; sfx('groan', 0, 180); tipOnce('riprock', 'The shank cannot get under that. Solid rock wants a <b>Rock Breaker</b>.'); } else v.gear *= clamp(kr, 0.12, 1);
  }
}

// ---------- the sluice: hopper -> crusher -> feed rolls -> trough -> tailings. It stands where the miner sets it, and T moves it.
// The plant is a matter of pace, not of percentages. FEED: yards a second the rolls pass to the trough at each sluice tier. ROCK_FEED: what they manage of raw rock.
// HOP_HOLD: yards in the hopper at which a truck holds the rest of its load. HOP_FULL: past this the hopper takes no more, and dirt heaps over it.
// TAIL_KEEP of what is washed is gravel that heaps under the tail as ground; the water carries the rest off. TAIL_CUT: yards a second the wash water cuts off the top of that heap.
const FEED = [0, 0.625, 1.75, 3.5], ROCK_FEED = 0.25, HOP_HOLD = 55, HOP_FULL = 65, TAIL_KEEP = 1 / 6, TAIL_CUT = 10 / 6 / 60;
// HOP_R: half the side of the hopper. SL_LEN: the length of the trough at each tier; it falls 1 in 10. SL_Q: m3 of water a second it runs while it washes.
// A sluice box has no pump: it wants water at its head, and its tail SL_FALL below that water. A wash plant pumps its own from any water within PUMP_R and stacks its tailings high.
const HOP_R = 2, HOP_AREA = 16, HOP = newLoad(), SL_LEN = [0, 6, 7, 8], SL_FALL = 0.7, PUMP_R = 8, SL_Q = [0, 0.03, 0.08, 0.1], REJ = newLoad(); // HOP: what is in the hopper, as a count
const SL = { on: false, x: 0, z: 0, yaw: 0, clear0: 1, setT: 0 }; let SITE = null, headWet = -9; // SITE: how the sluice stands now. headWet: when its head last had water
function lookSite() { siteT = 6; SITE = sluiceSite(SL.x, SL.z, SL.yaw); if (SITE.wet) headWet = S.time; }
let thirst = 0; // the share of late in which its head had no water
const parched = () => SITE && (!SITE.wet && S.time - headWet > 8 || thirst > 0.5); // a truck that wades up the creek or a fresh hole in it draws the water down for some seconds, and that is no reason to warn
const inHop = (x, z, r = HOP_R) => { if (!SL.on) return false; const dx = x - SL.x, dz = z - SL.z, c = Math.cos(SL.yaw), s = Math.sin(SL.yaw); return Math.abs(dx * c + dz * s) < r && Math.abs(dz * c - dx * s) < r; };
// How a sluice would stand with its hopper at (x, z) and its trough running off along yaw: its water, its trough from A to B, where its tailings drop (T),
// and why it would not run (why). wet: it has its water. clear: the height of the tail over the ground under it.
// The deepest water within R of a point, as its grid point. -1 if none stands deeper than 5 cm.
function waterNear(x, z, R) {
  let wi = -1, wd = 0.05;
  for (let ix = Math.max(0, Math.ceil((x - R) / CS)); ix <= Math.min(NX, (x + R) / CS); ix++) for (let iz = Math.max(0, Math.ceil((z - R) / CS)); iz <= Math.min(NZ, (z + R) / CS); iz++) { const i = vi(ix, iz); if (wat[i] > wd && Math.hypot(ix * CS - x, iz * CS - z) <= R) { wd = wat[i]; wi = i; } }
  return wi;
}
function sluiceSite(x, z, yaw, lv = S.up.sluice) {
  const c = Math.cos(yaw), s = Math.sin(yaw), big = lv >= 2, L = SL_LEN[lv], R = big ? PUMP_R : HOP_R + 0.5, g = groundAt(x, z);
  const wi = waterNear(x, z, R), wl = wi < 0 ? g : hgt[wi] + wat[wi], hy = big ? g : Math.max(g, wl - 0.1), ya = big ? g + 1.2 : wl + 0.2, yb = ya - 0.1 * L;
  const A = [x + c * HOP_R, ya, z + s * HOP_R], B = [A[0] + c * L, yb, A[2] + s * L], T = big ? [B[0] + c * 3, yb + 2.2, B[2] + s * 3] : B, gB = groundAt(B[0], B[2]);
  const off = Math.min(x, z, T[0], T[2]) < 1.5 || Math.max(x, T[0]) > LX - 1.5 || Math.max(z, T[2]) > LZ - 1.5 || !own[nearI(x, z)] || !own[nearI(T[0], T[2])], high = !big && wl < g - 0.4;
  const why = off ? 'Off the claim.' : wi < 0 ? (big ? 'No water within ' + PUMP_R + ' m for the pump.' : 'No water at the head. Set the hopper at the edge of the water.') : high ? 'The head stands ' + (g - wl).toFixed(1) + ' m above the water. A sluice box cannot lift it.'
    : yb - gB < 0.3 ? (big ? 'The ground rises under the trough.' : 'Not enough fall. The ground under the tail must lie ' + SL_FALL + ' m below the water at the head' + (wl - gB > 0.05 ? ', and here it lies ' + (wl - gB).toFixed(1) + ' m below.' : '.') + ' Set it across a falls, or dig the ground out under the tail.') : big && T[1] - groundAt(T[0], T[2]) < 0.8 ? 'The ground rises under the stacker.' : '';
  return { ok: !why, why, wet: wi >= 0 && !high, x, z, yaw, c, s, g, hy, wl, wi, A, B, T, clear: T[1] - groundAt(T[0], T[2]), big, L, lv, R: [A[0] - s * 3, A[2] + c * 3] }; // R: where a trommel drops the rock it screens off
}
// The falls nearest the west end, for the first sluice: its head in the pool above them and its tail below.
function startSite() {
  for (const f of FALLS) for (let hx = f + 2.5; hx < f + 9; hx += 0.5) for (const off of [0.5, 1.5, -0.5, 2.5, -1.5]) { const z = creekZ(hx) + off, st = sluiceSite(hx, z, Math.atan2(creekZ(hx - 9) - z, -9), 1); if (st.ok) return st; }
  return null;
}
// Set the sluice down. What is in the hopper goes along.
function placeSluice(st) {
  const T = VEHS.filter(t => t.kind === 'truck' && t.hand && t.crew && tipsIn(t, tripOf(t).way)), D = VEHS.filter(v => v.kind === 'ex' && v.hand && v.crew && v.crew.way.some(q => q[3] === 2 && !q[4] && inHop(q[0], q[1])));
  Object.assign(SL, { on: true, x: st.x, z: st.z, yaw: st.yaw, big: st.big, clear0: Math.max(0.3, st.clear), setT: testing ? 0 : 4 }); SITE = st; tailBuried = false; tailAcc = 0; follow(T, D);
}
// A sluice box that becomes a wash plant grows a stacker. The hopper stays where the trucks know it. The trough swings round it if the stacker would stand against a bank, no farther than it must.
function swingSluice() {
  let best = null; for (let k = 0; k < 48; k++) { const a = (k & 1 ? 1 : -1) * ((k + 1) >> 1) * Math.PI / 24, st = sluiceSite(SL.x, SL.z, SL.yaw + a), q = (st.ok ? 10 : 0) + Math.min(st.clear, 2.5) * 2 - Math.abs(a) * 0.5; if (!best || q > best.q) best = { q, st }; }
  Object.assign(SL, { yaw: best.st.yaw, big: true, clear0: Math.max(0.3, best.st.clear) }); SITE = null; tailBuried = false;
}
const tailFill = () => SITE ? clamp(1 - SITE.clear / SL.clear0, 0, 1) : 0; // how high the heap stands under the tail, 0 to 1
let tailAcc = 0, tailBuried = false, washing = 0, washAcc = 0, washAt = -9, siteT = 0;
// The pump: set down like the sluice, with P. It draws the water at its foot and throws it out of the end of its hose.
// PUMPS: one for each pump bought (S.up.pump counts them). q: what it drew this tick.
const PUMPS = [], newPump = () => ({ on: false, x: 0, z: 0, yaw: 0, q: 0 }), PUMP_Q = 0.3, PUMP_HOSE = 10, PUMP_IN = 1.5;
function pumpSite(x, z, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw), O = [x + c * PUMP_HOSE, z + s * PUMP_HOSE], off = Math.min(x, z, O[0], O[1]) < 1.5 || Math.max(x, O[0]) > LX - 1.5 || Math.max(z, O[1]) > LZ - 1.5 || !own[nearI(x, z)] || !own[nearI(O[0], O[1])];
  return { ok: !off, why: !off ? '' : own[nearI(x, z)] ? 'The hose ends off the claim. The wheel turns it.' : 'Off the claim.', pump: true, x, z, yaw, hy: groundAt(x, z), O };
}
function tickPump() {
  for (const P of PUMPS) {
    P.q = 0; if (!P.on) continue;
    const q = P.q = drawWater(P.x, P.z, PUMP_IN, PUMP_Q * DT); if (q <= 0) continue;
    const ox = clamp(Math.round((P.x + Math.cos(P.yaw) * PUMP_HOSE) / CS), 3, NX - 1), oz = clamp(Math.round((P.z + Math.sin(P.yaw) * PUMP_HOSE) / CS), 1, NZ - 1);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) addWater(ox + a, oz + b, q / CELL / 9);
  }
}
// Gravel that drops into running water does not lie where it fell. The water rolls it on, some of it a long way and some of it hardly at all, so a bar grows down the creek from the tail. On dry ground and in a pond it heaps.
const CARRY = 4.5; // the farthest a piece goes, m
function below(ix, iz) { // which neighbour lies lowest, two centimetres or more under this point; -1 for none
  let b = -1, low = hgt[vi(ix, iz)] - 0.02; for (let k = 0; k < 8; k++) { const h = hgt[vi(clamp(ix + NBX[k], 0, NX), clamp(iz + NBZ[k], 0, NZ))]; if (h < low) { low = h; b = k; } } return b;
}
function downstream(x, z) {
  let ix = Math.round(x / CS), iz = Math.round(z / CS);
  for (let n = 0; n < 8 && wat[vi(ix, iz)] < 0.02; n++) { // off the top of a heap that stands in the water, it first rolls down the side
    const b = below(ix, iz); if (b < 0) return [x, z]; ix += NBX[b]; iz += NBZ[b];
  }
  if (wat[vi(ix, iz)] < 0.02) return [x, z];
  for (let n = Math.random() * CARRY / CS; n > 0; n--) {
    const i = vi(ix, iz); let b = -1, low = hgt[i] + wat[i] - 5e-4;
    for (let k = 0; k < 8; k++) { const jx = ix + 2 * NBX[k], jz = iz + 2 * NBZ[k]; if (jx < 4 || jz < 2 || jx > NX - 2 || jz > NZ - 2) continue; const j = vi(jx, jz), h = hgt[j] + wat[j] + 0.002 * Math.random(); if (wat[j] > 0.02 && h < low) { low = h; b = k; } }
    if (b < 0) break; ix += NBX[b]; iz += NBZ[b];
  }
  for (let n = 0, b; n < 6 && (b = below(ix, iz)) >= 0; n++) { ix += NBX[b]; iz += NBZ[b]; } // it comes to rest in a hollow of the bed: so the bar rises even, and not in spikes on single points
  return [(ix + rand(-0.5, 0.5)) * CS, (iz + rand(-0.5, 0.5)) * CS];
}
// What the dirt pays, as the plant finds it: dollars a yard over the last ASSAY yards or so (S.pay). The season's mean is S.wash / S.tail.
const ASSAY = 15;
function assay(won, dv) {
  const y = dv / YDV; if (y <= 0) return; S.tail += y; S.wash += won; S.pay += (won / y - S.pay) * Math.min(1, y / Math.min(ASSAY, S.tail));
  if (S.tail > 40 && S.pay < 0.35 * S.wash / S.tail) tipOnce('poor', '<b>The pay has run out where you dig.</b> The last dirt through the plant paid ' + money(S.pay * saleMult()) + ' a yard, and the year so far paid ' + money(S.wash / S.tail * saleMult()) + '. Go deeper, because the best of it lies on the bedrock, or prospect with <kbd>Q</kbd> until you find the next streak.');
}
function tickPlant() {
  washing = 0; if (!S.up.sluice || !SL.on) { SITE = null; return; }
  if (--siteT <= 0 || !SITE) { lookSite(); if (SITE.big !== SL.big) { SL.big = SITE.big; SL.clear0 = Math.max(0.3, SITE.clear); } }
  const st = SITE, T = st.T, tx = clamp(Math.round(T[0] / CS), 0, NX), tz = clamp(Math.round(T[2] / CS), 0, NZ), i = vi(tx, tz);
  // the hopper takes what falls into it
  const top = st.hy + 0.6 + HOP.v / HOP_AREA;
  if (HOP.v < HOP_FULL * YDV) for (let k = balls.length - 1; k >= 0; k--) { const p = balls[k].translation(); if (p.y < top && inHop(p.x, p.z)) takeBall(HOP, k); }
  // Buried: the heap has reached the tail, the sluice is blinded and the rolls wait. Only what the water cuts away lets more through.
  const clear = T[1] - hgt[i]; if (clear < 0.05) tailBuried = true; else if (clear > Math.min(0.5, SL.clear0 * 0.6)) tailBuried = false;
  if (SL.setT > 0) SL.setT -= DT; if (S.win > 0) { thirst = 0; return; } // frozen: what lies in the hopper waits for spring
  thirst += ((st.wet ? 0 : 1) - thirst) * DT / 12; if (SL.setT > 0) return;
  // The water runs through it whenever it has some: in at the head, out at the end of the trough. What falls off the end cuts at the heap under it.
  if (st.wet) { const q = drawWater(((st.wi / VZ) | 0) * CS, (st.wi % VZ) * CS, 1, SL_Q[S.up.sluice] * DT); if (q > 0) addWater(clamp(Math.round(st.B[0] / CS), 0, NX), clamp(Math.round(st.B[2] / CS), 0, NZ), q / CELL); }
  if (st.wet && clear < 0.3 && fill[i] > 0) { const [v, g] = takeTop(i, TAIL_CUT * YDV * DT / CELL, 0); G.creekV += v; G.creek += g; touch(tx, tz); } // so a buried plant never stops for good
  if (HOP.v > 1e-9 && clear >= 0.05 && st.wet) {
    // Feed rolls: the meter of the plant. Raw rock goes through slowly and everything behind it waits; a jaw crusher breaks it small first.
    // A trommel has no rolls to choke: its drum screens the rock off to one side, unwashed and with the gold that is in it, and the dirt never waits. With a crusher ahead of it there is no rock to screen.
    const drum = S.up.sluice >= 3, fr = S.up.crush ? 0 : HOP.r / HOP.v, rate = drum ? FEED[S.up.sluice] : 1 / ((1 - fr) / FEED[S.up.sluice] + fr / ROCK_FEED), k = Math.min(1, rate * YDV * DT / HOP.v); let [dv, dg] = shed(HOP, k);
    if (drum && fr > 0) {
      REJ.v += dv * fr; REJ.g += dg * fr; dv -= dv * fr; dg -= dg * fr;
      if (REJ.v >= BV) { deposit(st.R[0], st.R[1], REJ.v, REJ.g, 1); REJ.v = REJ.g = 0; tipOnce('reject', '<b>Rock rolls out of the end of the drum</b>, unwashed, with whatever gold is in it. It heaps beside the trommel: good rubble for a dam or a road, and a <b>Jaw Crusher</b> ahead of the drum would wash it instead.'); }
    }
    // The sluice keeps REC.sluice of the gold, and it goes straight in the poke. The gold it misses is gone with the silt, and the gravel drops off the tail.
    const won = dg * REC.sluice; S.gold += won; S.stats.career += won; washAcc += won;
    if (washAcc > 5 && S.time - washAt > 1.2) { washAt = S.time; floater(st.B[0], st.B[1] + 1.4, st.B[2], '+$' + (washAcc * saleMult()).toFixed(0)); sfx('gold', [washAcc, st.B[0], st.B[2]], 200); washAcc = 0; }
    G.creek += dg * (1 - REC.sluice); G.creekV += dv * (1 - TAIL_KEEP); tailAcc += dv * TAIL_KEEP; assay(won, dv); washing = rate; if (rate < 0.5 * FEED[S.up.sluice] && HOP.v > 4 * YDV) S.held.rock = (S.held.rock || 0) + DT;
    if (tailAcc >= BV) { for (let k = 0; k < 4; k++) deposit(...downstream(T[0], T[2]), tailAcc / 4, 0, 0, 1); tailAcc = 0; puff(T[0], T[1], T[2], 2, ROCKS[1], 0.6, 0.5, 9); }
    if (fr > 0.3 && HOP.v > 4 * YDV && !drum) { sfx('crunch', 0, 140); tipOnce('hoprock', 'Rock goes through the feed rolls a piece at a time, and everything behind it waits. A <b>Jaw Crusher</b> breaks it small first, and then it washes as fast as dirt.'); }    if (tailFill() > 0.8) tipOnce('tail', '<b>Tailings are heaping up</b> under the sluice tail. When they bury it, the plant chokes down to a trickle. Push the heap away with a machine or a shovel, or press <kbd>T</kbd> and set the sluice where its tail has more room. Tailings are clean gravel: a road made of them never turns to mud.');
  }
}

// ---------- trucks. The bed takes whatever is dropped into it, and the load rides as a count, so nothing bounces out on the road.
const TRUCK = [{ cap: 30, s: 1, spd: 3 }, { cap: 70, s: 1.4, spd: 3.75 }];
function makeTruck(tier, [x, z]) {
  const t = TRUCK[tier];
  return addVeh({ kind: 'truck', tier, s: t.s, x, z, yaw: 0, hl: 2.3 * t.s, hw: t.s, spd: t.spd, turn: 1.1, steer: true, cap: t.cap * YDV, acc: 0, tip: 0 });
}
// The truck whose bed lies under a point, if any. The bed is the rear two thirds; its floor stands 1.15 s above the ground.
function bedAt(x, z) {
  for (const v of VEHS) { if (v.kind !== 'truck') continue; const dx = x - v.x, dz = z - v.z, c = Math.cos(v.yaw), s = Math.sin(v.yaw), a = dx * c + dz * s; if (a > -v.hl && a < 0.4 * v.hl && Math.abs(dz * c - dx * s) < v.hw) return v; }
  return null;
}
const deckY = v => v.y + 1.15 * v.s;
function tickTruck(v, driven) {
  for (let k = balls.length - 1; k >= 0 && v.load.v + BV <= v.cap + 1e-9; k--) { const p = balls[k].translation(); if (p.y > v.y + 0.9 * v.s && p.y < deckY(v) + 0.6 && bedAt(p.x, p.z) === v) { takeBall(v.load, k); v.heap = (v.heap || 0) + BV; const a = ((p.x - v.x) * Math.cos(v.yaw) + (p.z - v.z) * Math.sin(v.yaw)) / v.s + 0.6; v.heapAt = (v.heapAt || 0) + (a - (v.heapAt || 0)) * BV / v.heap; } }
  if (v.heap) v.heap = v.load.v < BV ? 0 : Math.min(v.load.v, v.heap) * (v.tip > 0.1 ? 0.96 : Math.exp(-0.04 * DT * Math.abs(v.moved || 0))); // heap, heapAt: how much of the load stands where it was poured, m3, and how far ahead of the middle of the bed. The road shakes it level.
  // Tipping: the load pours out of the back. Over a hopper that is full enough, the bed holds the rest until the plant catches up.
  const aboard = STONES.filter(q => q.b && q.r && !q.held && q.y > v.y + v.s && bedAt(q.x, q.z) === v), want = driven && (inp.dig || inp.dump) && (v.load.v > 0 || aboard.length > 0), c = Math.cos(v.yaw), s = Math.sin(v.yaw), rx = v.x - c * (v.hl + 0.5), rz = v.z - s * (v.hl + 0.5);
  const bin = want && binAt(rx, rz), hold = bin && bin.load.v >= bin.hold - (v.full ? 3 * YDV : 0); // once full, there must be room for a few yards again, or the bed bobs up and down
  v.full = !!hold; if (hold) tipOnce('hopwait', 'The hopper is full. The bed holds the rest of the load until the plant catches up.');
  v.tip += ((want && !hold ? 1 : 0) - v.tip) * 0.08;
  for (const q of aboard) { const go = want && v.tip > 0.5 ? -3 : v.moved || 0; if (go || want) q.b.setLinvel({ x: c * go, y: q.b.linvel().y, z: s * go }, true); } // a boulder on the bed rides along
  if (want && !hold && v.tip > 0.5) { v.acc += 96 * DT; const n = v.acc | 0; v.acc -= n; pour(v.load, n, rx, Math.max(v.y + 0.9 * v.s, groundAt(rx, rz) + 0.3), rz, -s, c, Math.max(2, Math.floor(2 * v.hw / 0.27) - 1), -2, -c * 2, -s * 2); sfx('drop', 0, 70); } else v.acc = 0;
}

// ---------- wheel loader. A wide bucket ahead of four wheels. Down (left click), it skims the ground and takes the loose dirt it is driven into: fill and lumps, SKIM under its wheels and no deeper, never undug ground.
// Up (right click), it tips its load out ahead: into a truck bed, the bin of a belt or the hopper if one is under it, onto a heap if not. It carries fast and loses little speed loaded.
const LOADER = [{ cap: 14, s: 1, spd: 5.5 }, { cap: 28, s: 1.3, spd: 6 }], SKIM = 0.2;
function makeLoader(tier, [x, z]) {
  const l = LOADER[tier];
  return addVeh({ kind: 'loader', tier, s: l.s, x, z, yaw: 0, hl: 1.7 * l.s, hw: 0.95 * l.s, spd: l.spd, turn: 1.3, steer: true, cap: l.cap * YDV, lift: 0.3, acc: 0 });
}
function tickLoader(v, driven) {
  const down = driven && inp.dig, up = driven && inp.dump, c = Math.cos(v.yaw), s = Math.sin(v.yaw), hb = v.hw + 0.25, nx = v.x + c * (v.hl + 0.6), nz = v.z + s * (v.hl + 0.6); v.full = false;
  v.lift += clamp((up ? 1 : down ? 0 : 0.3) - v.lift, -1.4 * DT, 1.4 * DT); v.gear = 1 - 0.15 * v.load.v / v.cap;
  if (down && v.lift < 0.05 && v.fwd && v.moved > 0.01) {
    const tp = Math.tan(v.pitch), tr = Math.tan(v.roll), a0 = v.hl + 0.05, a1 = v.hl + 0.85, v0 = v.load.v; let hard = false, off = false;
    under(v, a0, a1, hb, (i, ix, iz, a, b) => {
      const e = topY(i) - (v.y + tp * a + tr * b - SKIM), h = Math.min(e, loose(i), (v.cap - v.load.v) / CELL); if (e <= 0.01) return;
      if (!own[i]) { off = true; return; } if (h <= 1e-6) { if (loose(i) <= 1e-6 && e > SKIM + 0.1) hard = true; return; }
      take(v.load, takeTop(i, h, 0)); touch(ix, iz);
    });
    for (let k = balls.length - 1; k >= 0 && v.load.v + BV <= v.cap + 1e-9; k--) { const p = balls[k].translation(), dx = p.x - v.x, dz = p.z - v.z, a = dx * c + dz * s; if (a > a0 - 0.2 && a < a1 + 0.3 && Math.abs(dz * c - dx * s) < hb && Math.abs(p.y - v.y - 0.4) < 1) takeBall(v.load, k); }
    if (off) offClaim(); if (v.load.v > v0) sfx('drop', 0, 90);
    else if (v.load.v >= v.cap - 1e-6) tipOnce('ldfull', '<b>Bucket full.</b> Hold <b>right click</b> to lift it and tip it out: over a truck bed, the bin of a belt or the hopper.');
    else if (hard) tipOnce('ldhard', 'A loader bucket takes only <b>loose dirt</b>: heaps, tailings, rubble, ground a ripper or a breaker has been through. Standing ground wants a dozer or an excavator first.');
  }
  if (up && v.load.v > 0 && v.lift > 0.7) {
    const bin = binAt(nx, nz), bed = bedAt(nx, nz);
    if (bin) { if (give(v.load, bin.load, 20 * YDV * DT, bin.cap)) sfx('drop', 0, 70); else v.full = v.load.v > 0; v.acc = 0; }
    else { v.acc += 160 * DT; const n = v.acc | 0; v.acc -= n; pour(v.load, n, nx, Math.max(v.y + 2 * v.s, bed ? deckY(bed) + 0.9 : -99), nz, -s, c, Math.max(2, Math.floor(2 * hb / 0.27)), -2, c * 1.2, s * 1.2); sfx('drop', 0, 70); }
  } else v.acc = 0;
}

// ---------- dragline. A bucket on two cables under a long boom. Hold left click: the bucket drops where it hangs, bites, and the drag cable pulls it in toward the machine, filling as it comes. It takes a slice, so a pit goes down strip by strip,
// as deep as you like and under water too, since the bucket drains. Right click tips it. In the air the bucket swings on its cable, so dirt let go in a swing flies on the way the bucket was going.
// px, py, pz: the bucket. d: how far out it hangs. down: it is on the ground. done: it has come all the way in, and waits for the button to be let go. tipk: how far it is tipped.
const DRAG = { s: 1.5, cap: 28, br: 1.05, force: 16, boom: 10.5, high: 8.2, near: 4.4, far: 14, pull: 3.4, cut: 0.38, face: 1 };
function makeDrag(tier, [x, z]) {
  const s = DRAG.s, v = addVeh({ kind: 'drag', tier, s, x, z, yaw: 0, hl: 1.5 * s, hw: 0.9 * s, spd: 1.5, turn: 0.7, cab: 0, spin: 0, cap: DRAG.cap * YDV, br: DRAG.br, d: 8, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, down: 0, done: 0, tipk: 0, acc: 0 });
  v.px = v.x + v.d; v.pz = v.z; v.py = v.y + 3; return v;
}
function tickDrag(v, driven) {
  const C = driven ? inp.C : null, dump = driven && inp.dump, D = DRAG; if (!(driven && inp.dig)) v.done = 0; if (driven && edge.g) floorKey(v, v.px, v.pz); if (driven && edge.wheel) trimKey(v);
  const dig1 = driven && inp.dig && !dump && !v.done && v.load.v < v.cap - 1e-6, g = groundAt(v.px, v.pz); let strain = 0; v.hard = v.stop = 0;
  if (C && !v.down) { let da = Math.atan2(C.z - v.z, C.x - v.x) - v.cab; da = Math.atan2(Math.sin(da), Math.cos(da)); v.spin += clamp(clamp(da * 2, -1.1, 1.1) - v.spin, -1.8 * DT, 1.8 * DT); v.d += clamp(clamp(Math.hypot(C.x - v.x, C.z - v.z), D.near, D.far) - v.d, -5 * DT, 5 * DT); } else v.spin *= 0.9;
  v.cab += v.spin * DT; if (Math.abs(v.spin) > 0.1) v.thr = Math.max(v.thr || 0, 0.6);
  if (v.down && dig1) { // pulled in along the ground, a slice under the ground ahead of it
    const dx = v.x - v.px, dz = v.z - v.pz, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, ahead = groundAt(v.px + ux * (v.br + 0.35), v.pz + uz * (v.br + 0.35)), y = Math.max(v.gk ? v.gy : -1e9, (v.g0 = Math.min(v.g0, ahead)) - D.cut, ahead - (v.br + 0.35) * D.face); // it comes in level with the lowest ground on its way, and climbs where the face ahead is steeper than that. Held to one slice under the ground ahead, a pit ended 1.5 m down
    const got = dig(v.load, v.cap, v.px, y, v.pz, v.br, D.force * YDV * DT); S.stats.dug += got / YDV; v.hard = DIG.hard; v.stop = DIG.stop; if (DIG.off) offClaim(); gulp(v, v.px, y, v.pz);
    strain = 1 - DIG.k; v.thr = 1; if (strain > 0.5) sfx('groan', 0, 180); if (got && beat % 8 === 0) { sfx('dig', 0, 120); puff(v.px, g + 0.2, v.pz, 2, DIRT, 1.6, 0.4); }
    const sp = D.pull * (0.15 + 0.85 * DIG.k); for (const q of STONES) if (q.b && q.r && !q.held && Math.hypot(q.x - v.px, q.z - v.pz) < q.r + 0.7) q.b.setLinvel({ x: ux * sp, y: q.b.linvel().y, z: uz * sp }, true); // a boulder in its way is dragged along
    v.px += ux * sp * DT; v.pz += uz * sp * DT; v.d = L - sp * DT; v.cab = Math.atan2(v.pz - v.z, v.px - v.x); v.py += (Math.min(groundAt(v.px, v.pz), y + 0.3) - v.py) * 0.3; if (v.d <= D.near) v.done = 1;
  } else {
    v.down = 0; const tx = v.x + Math.cos(v.cab) * v.d, tz = v.z + Math.sin(v.cab) * v.d, bed = dump && bedAt(v.px, v.pz);
    v.vx += (5 * (tx - v.px) - 1.5 * v.vx) * DT; v.vz += (5 * (tz - v.pz) - 1.5 * v.vz) * DT; v.px = clamp(v.px + v.vx * DT, 1, LX - 1); v.pz = clamp(v.pz + v.vz * DT, 1, LZ - 1); // it swings on the cable
    if (Math.hypot(tx - v.px, tz - v.pz) > 8) { v.px = tx; v.pz = tz; v.vx = v.vz = 0; }
    if (dig1) { v.vy -= 14 * DT; v.py += v.vy * DT; if (v.py <= g + 0.05) { v.py = v.g0 = g; v.down = 1; v.vx = v.vy = v.vz = v.spin = 0; jolt(v, 0.2); sfx('slam', 0, 200); puff(v.px, g + 0.2, v.pz, 8, DIRT, 2.5, 0.5); } } // let go, it drops
    else { v.vy = 0; const top = Math.max(g, groundAt(v.px + v.vx * 0.5, v.pz + v.vz * 0.5)) + 2.2; v.py = Math.max(g + 0.1, v.py + clamp((bed ? Math.max(top, deckY(bed) + 1.2) : top) - v.py, -4 * DT, 4.5 * DT)); }
  }
  const pour1 = dump && v.load.v > 0 && v.py > g + 0.8; v.tipk += clamp((dump && v.py > g + 0.8 ? 1 : 0) - v.tipk, -4 * DT, 4 * DT);
  if (pour1 && v.tipk > 0.5) { const across = Math.floor(2 * v.br / 0.27); v.acc += across * 0.6; const n = v.acc | 0; v.acc -= n; pour(v.load, n, v.px, v.py + 0.1, v.pz, -Math.sin(v.cab), Math.cos(v.cab), across, -2, v.vx, v.vz); sfx('drop', 0, 70); } else v.acc = 0;
  v.strain = lerp(v.strain || 0, strain, 0.12); v.tug = -0.03 * (v.down ? 1 : v.load.v / v.cap) * v.d / D.far; // the cables pull it toward the bucket
}
// ---------- scraper. A bowl slung between two axles, with a cutting edge under it. Left click drops the edge, and as it drives it shaves a slice off the ground, SLICE under its wheels, into the bowl: standing ground as well as loose.
// Right click lays the load behind the edge in a strip LAYER thick, and the rear wheels roll over it. It tips nothing over a hopper or into a truck: it is for stripping, roads, pads and dams. It holds a grade like a dozer.
// The edge is wider than the wheels stand, so the machine goes down into its own cut. push: yards of topsoil it can cut a second. low: how far the bowl is down, 0 to 1.
const SCRAPER = [{ cap: 24, push: 6, s: 1, spd: 5 }, { cap: 52, push: 13, s: 1.35, spd: 6 }], SLICE = 0.12, LAYER = 0.15;
function makeScraper(tier, [x, z]) {
  const l = SCRAPER[tier];
  return addVeh({ kind: 'scraper', tier, s: l.s, x, z, yaw: 0, hl: 2.65 * l.s, hw: 0.95 * l.s, spd: l.spd, turn: 1, steer: true, cap: l.cap * YDV, push: l.push * YDV, low: 0, pull: 1, gear: 1 });
}
function tickScraper(v, driven) {
  if (driven && edge.g) gradeKey(v); if (driven && edge.wheel) trimKey(v); if (!driven) v.gk = 0;
  const cut = driven && inp.dig, out = driven && !cut && inp.dump, c = Math.cos(v.yaw), s = Math.sin(v.yaw), hb = v.hw + 0.25, L = v.load, e1 = -0.1 * v.s, e0 = e1 - 0.5, tp = Math.tan(v.pitch), tr = Math.tan(v.roll);
  const line = (x, z) => v.gk && (v.gk === 1 || upGrade(v, x, z) > 0) ? gradeAt(v, x, z) : null; // the grade it holds, at a point
  v.low += clamp((cut ? 1 : out ? 0.4 : 0) - v.low, -2.5 * DT, 2.5 * DT); v.gear = 1 - 0.25 * L.v / v.cap; v.strain = 0;
  if (cut && v.low > 0.7 && v.fwd && v.moved > 0.01) {
    const cells = [], room = v.cap - L.v; let need = 0, sum = 0, tough = 0, off = false;
    under(v, e0, e1, hb, (i, ix, iz, a, b) => {
      const g = line(ix * CS, iz * CS), up = topY(i) - Math.max(v.y + tp * a + tr * b - SLICE, g === null ? -99 : g); if (up < 1e-3) return; if (!own[i]) { off = true; return; }
      const wf = Math.min(up, loose(i)), t = TOUGH[typeAt(i, depthOf(i) + 1e-3)]; let wv = iceAt(i) ? 0 : clamp(up - wf, 0, Math.min(base[i] - rock[i], 0.3)); if (wv > 0) tough = Math.max(tough, t); if (t === Infinity) wv = 0;
      if (wf + wv < 1e-6) return; cells.push(i, ix, iz, wf, wv); need += (0.5 * wf + (wv && wv * t)) * CELL; sum += (wf + wv) * CELL;
    });
    const kw = need > 0 ? Math.min(1, v.push * DT / need) : 1, k = Math.min(kw, sum > 0 ? room / sum : 1);
    if (k > 0) for (let q = 0; q < cells.length; q += 5) { take(L, takeTop(cells[q], cells[q + 3] * k, cells[q + 4] * k)); touch(cells[q + 1], cells[q + 2]); S.stats.dug += cells[q + 4] * k * CELL / YDV; }
    v.pull += (kw - v.pull) * 0.12; v.gear *= clamp(v.pull, 0.12, 1); if (off) offClaim(); if (sum > 1e-4 && room > 1e-4) sfx('drop', 0, 110);
    if (room <= 1e-6) tipOnce('scfull', '<b>The bowl is full.</b> Drive to where the dirt should go and hold <b>right click</b>: it lays the load in a strip behind the edge as you go.');
    else if (kw < 0.3 && tough >= 7) { v.strain = 1; sfx('groan', 0, 180); tipOnce('sctough', 'The edge skates on hard ground. Loosen it first with a <b>Ripper</b> behind a dozer, or break it out with a bucket.'); }
  }
  else v.pull = 1;
  if (out && L.v > 0) {
    const n = Math.ceil(2 * hb / CS), q = Math.max(Math.abs(v.moved), 0.6) * DT * 2 * hb * LAYER / n, a = e0 - 0.3; let off = false;
    for (let k = 0; k < n && L.v > 1e-9; k++) {
      const b = -hb + (k + 0.5) * 2 * hb / n, x = v.x + c * a - s * b, z = v.z + s * a + c * b, i = nearI(x, z), g = line(x, z); if (!own[i]) { off = true; continue; }
      const m = Math.min(q, L.v, g === null ? 9 : Math.max(0, g - topY(i)) * CELL); if (m <= 0) continue; const r = L.r / L.v, gv = L.s / L.v, [dv, dg] = shed(L, m / L.v); deposit(x, z, dv, dg, r, gv);
    }
    v.gear *= 0.7; if (off) offClaim(); sfx('drop', 0, 110);
  }
}

// ---------- hydraulic monitor: a nozzle on skids with its own pump. It draws the water near it and throws it at a bank. The jet cuts soil and gravel, and hardpan slowly,
// down to the level its water can run off at and no lower. What it cuts goes where that water goes: down the lowest way from the foot of the jet, for as far as the ground or the water falls.
// Where the run comes to the hopper of the sluice or the bin of a belt, the dirt drops in. Where the run ends, it drops on the ground. So the mining is in the ditch.
// ponytail: the dirt goes down the run in the tick it is cut, ahead of the water that carries it, and the jet shoots through anything in its way. Carry the dirt as silt in the water if it must come down with the flood.
const MON = { q: 0.06, near: 3, far: 14, suck: 8, rad: 0.9, force: 4, run: 400 }, SLURRY = newLoad();
function makeMon(tier, [x, z]) { return addVeh({ kind: 'mon', tier, s: 0.8, x, z, yaw: 0, hl: 0.9, hw: 0.7, spd: 1.5, turn: 1.2, cab: 0, cap: 1, jet: 0, jx: x, jz: z, wT: 0, wi: -1, dry: 0, went: 0 }); }
function tickMon(v, driven) {
  const C = driven ? inp.C : null; v.jet = 0; v.stop = 0;
  if (C) { let da = Math.atan2(C.z - v.z, C.x - v.x) - v.cab; da = Math.atan2(Math.sin(da), Math.cos(da)); v.cab += clamp(da, -1.4 * DT, 1.4 * DT); }
  if (!C || !inp.dig) return;
  if (--v.wT <= 0) { v.wT = 10; if (!(v.wi >= 0 && wat[v.wi] > 0.05 && Math.hypot(((v.wi / VZ) | 0) * CS - v.x, (v.wi % VZ) * CS - v.z) <= MON.suck)) v.wi = waterNear(v.x, v.z, MON.suck); } // the hose stays where it lies while there is water: the hole under the jet is often deeper
  const q = v.wi < 0 ? 0 : drawWater(((v.wi / VZ) | 0) * CS, (v.wi % VZ) * CS, 1, MON.q * DT); v.dry = q > 0 ? 0 : 1;
  if (!q) { v.wT = 0; tipOnce('mondry', '<b>The monitor has no water.</b> Its suction hose reaches ' + MON.suck + ' metres: stand it by the creek, a pond or a flooded pit, or fill a hole beside it with the pump.'); return; }
  const d = clamp(Math.hypot(C.x - v.x, C.z - v.z), MON.near, MON.far), tx = clamp(v.x + Math.cos(v.cab) * d, 0.75, LX - 0.75), tz = clamp(v.z + Math.sin(v.cab) * d, 0.75, LZ - 0.75), ti = nearI(tx, tz), tix = (ti / VZ) | 0, tiz = ti % VZ;
  v.jet = 1; v.jx = tx; v.jz = tz;
  // the lowest point round the foot of the jet: its water runs off there, and it cuts down to that level
  let lo = ti, ls = 1e9; for (let a = 0; a < 16; a++) { const i = nearI(tx + Math.cos(a * 0.3927) * (MON.rad + CS), tz + Math.sin(a * 0.3927) * (MON.rad + CS)), sf = hgt[i] + wat[i]; if (sf < ls) { ls = sf; lo = i; } }
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) addWater(clamp(tix + a, 2, NX), clamp(tiz + b, 0, NZ), q / CELL / 9);
  const got = dig(SLURRY, Infinity, tx, ls - 0.3, tz, MON.rad, MON.force * YDV * DT, 2); S.stats.dug += got / YDV; v.stop = got ? 0 : DIG.stop; if (DIG.off) offClaim();
  if (S.time % 0.1 < DT) { puff(tx, groundAt(tx, tz) + 0.2, tz, 3, WATERC, 2.5, 0.4); sfx('splash', 0, 160); }
  if (v.stop && v.stop !== T_PAD) tipOnce('monhard', 'Water will not cut ' + T_NAME[v.stop] + '. The jet takes soil, gravel and loose dirt, and hardpan slowly. The rest wants steel.');
  if (SLURRY.v <= 0) return;
  let i = lo, bin = null, n = 0;
  for (; n < MON.run; n++) { // down the run
    const ix = (i / VZ) | 0, iz = i % VZ; bin = binAt(ix * CS, iz * CS); if (bin) break;
    let j = i, sf = hgt[i] + wat[i] - 1e-4;
    for (let k = 0; k < 8; k++) { const jx = ix + NBX[k], jz = iz + NBZ[k]; if (jx < 2 || jz < 0 || jx > NX || jz > NZ) continue; const p = vi(jx, jz), sp = hgt[p] + wat[p]; if (sp < sf && own[p]) { sf = sp; j = p; } }
    if (j === i) break; i = j;
  }
  const ex = ((i / VZ) | 0) * CS, ez = (i % VZ) * CS; v.went = bin && bin.load.v < bin.cap ? -1 : Math.hypot(ex - tx, ez - tz); // -1: into a bin. Otherwise how far the run carried it
  if (bin) give(SLURRY, bin.load, SLURRY.v, bin.cap);
  if (SLURRY.v > 0) { spill(ex, ez, SLURRY); if (S.time % 0.2 < DT) puff(ex, hgt[i] + wat[i] + 0.1, ez, 2, DIRT, 1, 0.4); }
  if (v.went >= 0 && v.went < 3) tipOnce('monrun', '<b>The mud has nowhere to go.</b> What the jet cuts runs off with its water and drops where the water stops. Give it a ditch that falls all the way to the hopper of the sluice, and the bank washes itself into the plant.');
}

// ---------- dredge: a hull that floats on whatever water lies under its bow. A ladder of buckets at the bow digs the ground ahead and under the water, the highest of it first, down to DR.deep below the waterline.
// What comes up is washed on board, the gold goes in the poke, and a stacker drops DR.keep of the gravel off the stern. So it carries its own pond through the ground: it digs ahead and fills behind.
// It moves and swings only into water deep enough to float it (DR.draft), which it makes for itself by digging: ground water and the creek follow the bucket down.
// ponytail: only the bow is sounded, or the stern when it backs; the rest of the hull follows where that end has been. Sound the whole hull if it is seen riding over dry ground.
const DR = { draft: 0.3, deep: 4, force: 16, wash: 3, cap: 40, keep: 0.7 };
// Where a dredge is put in: the deepest water on held ground.
function launch() { let b = -1, d = 0; for (let i = 0; i < NV; i++) if (own[i] && wat[i] > d && ![-4, -2, 0, 2, 4].some(x => [-2.5, 0, 2.5].some(z => underPlant(((i / VZ) | 0) * CS + x, (i % VZ) * CS + z)))) { d = wat[i]; b = i; } return b < 0 ? [camp().x, creekZ(camp().x)] : [((b / VZ) | 0) * CS, (b % VZ) * CS]; }
function makeDredge(tier) { const [x, z] = launch(); return addVeh({ kind: 'dredge', tier, s: 1, x, z, yaw: 0, hl: 3, hw: 1.5, spd: 1.4, turn: 0.35, float: true, cap: DR.cap * YDV, run: 0, wAcc: 0, wAt: -9, hard: -9 }); }
function sail(v, thr, trn) {
  v.blocked = false; v.moved = 0; v.thr = Math.abs(thr) || (trn ? 0.5 : 0); v.fwd = thr > 0;
  const floats = (x, z, yaw, end) => [-1, 0, 1].every(b => wat[nearI(x + Math.cos(yaw) * end * v.hl - Math.sin(yaw) * b * v.hw, z + Math.sin(yaw) * end * v.hl + Math.cos(yaw) * b * v.hw)] >= DR.draft);
  if (trn) { const yaw = v.yaw + trn * v.turn * DT; if (floats(v.x, v.z, yaw, 1)) v.yaw = yaw; else v.blocked = true; }
  if (thr) { const nx = clamp(v.x + Math.cos(v.yaw) * v.spd * thr * DT, 1 + v.hl, LX - 1 - v.hl), nz = clamp(v.z + Math.sin(v.yaw) * v.spd * thr * DT, 1 + v.hl, LZ - 1 - v.hl); if (floats(nx, nz, v.yaw, Math.sign(thr))) { v.x = nx; v.z = nz; v.moved = v.spd * thr; } else v.blocked = true; }
  const i = nearI(v.x, v.z); v.y += (hgt[i] + Math.max(0, wat[i] - DR.draft) - v.y) * 0.1; v.pitch = v.roll = 0;
}
function tickDredge(v, driven) {
  if (S.win > 0) driven = false; // frozen in
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw), i0 = nearI(v.x, v.z), wl = hgt[i0] + wat[i0]; v.strain = 0; v.run = v.dig = v.deep = 0;
  if (driven && v.blocked) tipOnce('draground', '<b>Aground.</b> A dredge goes only where ' + DR.draft * 100 + ' cm of water lies under its bow. Hold <b>left click</b>: the buckets dig the ground ahead, the water follows them down, and the hull follows the water.');
  if (driven && inp.dig && v.load.v < v.cap - 1e-6) {
    const cells = [], cut = []; let top = -1e9, off = false, need = 0, want = 0, tough = 0;
    under(v, v.hl * 0.5, v.hl + 1.8, v.hw + 0.5, i => { if (!own[i]) { off = true; return; } cells.push(i); if (hgt[i] > top) top = hgt[i]; });
    const floor = Math.max(top - 0.2, wl - DR.deep); // a slice off the highest ground in reach
    for (const i of cells) {
      const e = hgt[i] - floor; if (e <= 1e-3) continue;
      const wf = Math.min(e, fill[i]), wv = Math.min(e - wf, base[i] - rock[i]), tv = wv > 1e-6 ? TOUGH[typeAt(i, depthOf(i) + 1e-3)] : 0; if (wf + wv <= 1e-6) continue;
      cut.push(i, wf, wv); want += (wf + wv) * CELL; need += (wf * TOUGH[T_FILL] + wv * tv) * CELL; tough = Math.max(tough, tv);
    }
    const kw = need > 0 ? Math.min(1, DR.force * YDV * DT / need) : 0, k = want > 0 ? Math.min(kw, (v.cap - v.load.v) / want) : 0;
    for (let n = 0; n < cut.length; n += 3) { const i = cut[n]; take(v.load, takeTop(i, cut[n + 1] * k, cut[n + 2] * k)); touch((i / VZ) | 0, i % VZ); }
    S.stats.dug += want * k / YDV; v.dig = want * k > 0 ? 1 : 0; if (off) offClaim();
    if (want > 0 && kw < 0.3 && tough >= 7) { v.strain = 1 - kw; sfx('groan', 0, 180); }
    v.hard = kw < 0.3 && tough >= 7 ? S.time : v.hard;
    if (!cut.length && cells.length) { v.deep = 1; tipOnce('drdeep', top <= wl - DR.deep + 0.02 ? 'The ladder is at the end of its reach, ' + Math.round(DR.deep * 3.28) + ' feet under the water. Move on.' : 'The buckets ring on solid bedrock. Nothing lies under that: move on.'); }
  }
  if (v.load.v > 1e-9) { // the plant on board
    const [dv, dg] = shed(v.load, Math.min(1, DR.wash * YDV * DT / v.load.v)), won = dg * REC.sluice, a = v.hl + 3, b = Math.sin(S.time * 0.8) * v.hw;
    S.gold += won; S.stats.career += won; v.wAcc += won; G.creek += dg - won; G.creekV += dv * (1 - DR.keep); assay(won, dv); v.run = 1;
    deposit(clamp(v.x - c * a - s * b, 0.5, LX - 0.5), clamp(v.z - s * a + c * b, 0.5, LZ - 0.5), dv * DR.keep, 0, 0, 1);
    if (v.wAcc > 5 && S.time - v.wAt > 1.2) { v.wAt = S.time; floater(v.x, v.y + 3.2, v.z, '+$' + (v.wAcc * saleMult()).toFixed(0)); sfx('gold', [v.wAcc, v.x, v.z], 200); v.wAcc = 0; }
  }
}

// ---------- conveyor belts. A belt is set down by hand, as the sluice is (V): its tail on the ground with a bin that takes what is tipped, pushed or washed into it, its head BELT_L off and a man's height up.
// It carries BELT_Q yards a second with no one at it and drops them off its head: into the hopper, the bin of the next belt or a truck bed if one stands under it, onto a heap if not.
// ponytail: the dirt leaves the head in the tick it leaves the bin, with no ride between, and machines pass through a belt. Hold the dirt on the belt for its length, and give the belt a collider, if either reads wrong.
const BELT_L = 12, BELT_Q = 2, BELT_RISE = 0.35, BIN_R = 1, BIN_CAP = 20, BELTS = [], newBelt = () => ({ on: false, x: 0, z: 0, yaw: 0, load: newLoad(), st: null, setT: 0, acc: 0, run: 0 });
function beltSite(x, z, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw), hx = x + c * BELT_L, hz = z + s * BELT_L, g = groundAt(x, z), A = [x, g + 0.6, z], B = [hx, groundAt(hx, hz) + 2, hz], rise = Math.abs(B[1] - A[1]) / BELT_L;
  const off = Math.min(x, z, hx, hz) < 1.5 || Math.max(x, hx) > LX - 1.5 || Math.max(z, hz) > LZ - 1.5 || !own[nearI(x, z)] || !own[nearI(hx, hz)];
  return { ok: !off && rise <= BELT_RISE, why: off ? 'Off the claim.' : rise > BELT_RISE ? 'Too steep. A belt climbs or falls 1 in 3 at the most.' : '', x, z, yaw, c, s, hy: g, A, B };
}
// Set belt n down. What was in its bin stays behind as a heap where it stood.
function placeBelt(st, n) {
  const b = BELTS[n]; if (!b) return;
  if (b.on) spill(b.x, b.z, b.load);
  Object.assign(b, { on: true, x: st.x, z: st.z, yaw: st.yaw, st, setT: testing ? 0 : 3, acc: 0 });
}
// The bin under a point, if any: the hopper of the sluice, or the tail of a belt. Its load, the most it holds, and the level at which a truck holds the rest of its load back.
function binAt(x, z, not) {
  if (inHop(x, z)) return { load: HOP, cap: HOP_FULL * YDV, hold: HOP_HOLD * YDV };
  for (const b of BELTS) if (b.on && b !== not && Math.abs(x - b.x) < BIN_R && Math.abs(z - b.z) < BIN_R) return { load: b.load, cap: BIN_CAP * YDV, hold: (BIN_CAP - 4) * YDV };
  return null;
}
function tickBelts() {
  for (const b of BELTS) {
    b.run = 0; if (!b.on) continue;
    const st = b.st || (b.st = beltSite(b.x, b.z, b.yaw)), hx = st.B[0], hz = st.B[2];
    for (let k = balls.length - 1; k >= 0 && b.load.v + BV <= BIN_CAP * YDV; k--) { const p = balls[k].translation(); if (p.y < st.A[1] + 0.9 && Math.abs(p.x - b.x) < BIN_R && Math.abs(p.z - b.z) < BIN_R) takeBall(b.load, k); }
    if (b.setT > 0) { b.setT -= DT; continue; }
    if (b.load.v <= 0) continue;
    const bin = binAt(hx, hz, b);
    if (bin) b.run = give(b.load, bin.load, BELT_Q * YDV * DT, bin.cap) > 0 ? 1 : 0;
    else if (st.B[1] - groundAt(hx, hz) > 0.5) { b.acc += BELT_Q * YD * DT; const n = b.acc | 0; b.acc -= n; pour(b.load, n, hx + st.c * 0.3, st.B[1] - 0.2, hz + st.s * 0.3, -st.s, st.c, 2, -1, st.c * 1.5, st.s * 1.5); b.run = 1; }
    else tipOnce('beltheap', '<b>A belt has buried its own head.</b> The heap under it has come up to the belt, and it carries no more. Clear the heap, or press <kbd>V</kbd> beside the belt and set it down again.');
  }
}

// What a miner sets down by hand, under the key that picks each up. has: the claim has one. pick: the miner's hold on it. site: how it would stand at a point. set: what stands it there.
const FIX = {
  t: { name: 'sluice', has: () => S.up.sluice, pick: () => ({ k: 't', yaw: spotBy.st && S.time - spotBy.t < 60 ? spotBy.st.yaw : SL.on ? SL.yaw : Math.PI }), site: (x, z, yaw) => sluiceSite(x, z, yaw), set: st => placeSluice(st), draw: (st, tint) => drawPlant(st, tint), coach: '<b>Setting the sluice.</b> Point where its hopper goes', yes: 'It will run here.' },
  p: { name: 'pump', has: () => S.up.pump, pick: () => { // a pump not yet set down, or else the nearest
      let n = PUMPS.findIndex(p => !p.on); if (n < 0) n = PUMPS.reduce((m, p, i) => Math.hypot(p.x - PL.x, p.z - PL.z) < Math.hypot(PUMPS[m].x - PL.x, PUMPS[m].z - PL.z) ? i : m, 0);
      return { k: 'p', n, yaw: PUMPS[n].on ? PUMPS[n].yaw : Math.PI }; },
    site: pumpSite, set: (st, n) => { if (PUMPS[n]) Object.assign(PUMPS[n], { on: true, x: st.x, z: st.z, yaw: st.yaw, crew: false }); }, draw: (st, tint) => drawPump(st, tint), coach: '<b>Setting the pump.</b> Point at the water it is to draw', yes: 'The hose throws the water out ten metres off: point it at lower ground.' },
  v: { name: 'belt', has: () => S.up.belt, pick: () => { // a belt not yet set down, or else the one whose tail is nearest
      let n = BELTS.findIndex(b => !b.on); if (n < 0) n = BELTS.reduce((m, b, i) => Math.hypot(b.x - PL.x, b.z - PL.z) < Math.hypot(BELTS[m].x - PL.x, BELTS[m].z - PL.z) ? i : m, 0);
      return { k: 'v', n, yaw: BELTS[n].on ? BELTS[n].yaw : Math.PI }; },
    site: beltSite, set: placeBelt, draw: (st, tint) => drawBelt(st, tint), coach: '<b>Setting a belt.</b> Point where its bin goes: the belt runs ' + BELT_L + ' metres from there and drops what it carries off its far end', yes: 'Put the far end over the hopper, a truck bed or the bin of the next belt.' },
};

// ---------- catalog
// The catalog sells everything from the first day, in any order. MACH: the machines. Any number of each can stand on the claim, FLEET_MAX in all, and S.fleet holds one id for each.
// KIND: what the game knows of a kind of machine: how one is made, how it works for a tick and how it is drawn. A new kind of machine is a row in KIND and its models in MACH.
// CAT: the lines of gear, which the claim has one of. tiers[0] is what it starts with; any step above the one owned can be bought, for the price of that step and of the steps passed over (stepCost). S.up holds the step owned. Gear that is set down piece by piece (many: the pieces on the claim) is bought like a machine, any number of it, and S.up holds how many.
// Prices. A machine sells back at half. A bigger model is priced so that working up to it, selling each machine for the next, costs what going straight to it does plus half of each machine on the way:
// about $8,800 to the Excavator, $22,900 to the Mining Shovel, $11,200 and $27,500 to the dozers, $8,450 to the Rock Truck. Saving up and skipping a model saves that half.
// req: what a line needs on the claim before it sells. SHOP: the pages of the catalog.
const FLEET_MAX = 8, MANY = 40; // MANY: ponytail: only what a save or the renderer has to stand, no rule of the game
const KIND = {
  ex: { name: 'Excavators', make: makeEx, tick: tickEx, draw: drawEx },
  dozer: { name: 'Dozers', make: makeDozer, tick: tickDozer, draw: drawDozer },
  truck: { name: 'Trucks', make: makeTruck, tick: tickTruck, draw: drawTruck },
  scraper: { name: 'Scrapers', make: makeScraper, tick: tickScraper, draw: drawScraper },
  drag: { name: 'Draglines', make: makeDrag, tick: tickDrag, draw: drawDrag },
  loader: { name: 'Loaders', make: makeLoader, tick: tickLoader, draw: drawLoader },
  mon: { name: 'Hydraulic Mining', make: makeMon, tick: tickMon, draw: drawMon },
  dredge: { name: 'Dredging', make: makeDredge, tick: tickDredge, draw: drawDredge },
};
const MACH = [
  { id: 'mini', kind: 'ex', tier: 0, n: 'Mini Excavator', c: 1800, d: 'Tracks, a short boom and a 6-yard bucket that follows your mouse. A small blade ahead of the tracks (hold F) pushes about 3 yards at a time, up to the hopper or back into a hole.' },
  { id: 'ex', kind: 'ex', tier: 1, n: 'Excavator', c: 8000, d: 'A full-size frame: longer reach, a 12-yard bucket and nearly twice the force of the mini. Its driver digs 10 feet down, the mini\'s 8½.' },
  { id: 'shovel', kind: 'ex', tier: 2, n: 'Mining Shovel', c: 18000, d: 'The biggest frame there is, with a 22-yard bucket. Its driver digs 13 feet down, to the bedrock, where the best pay lies.' },
  { id: 'drag', kind: 'drag', tier: 0, n: 'Dragline', c: 8800, d: 'A 28-yard bucket on cables under a long boom, for deep barren ground over good pay. Hold left click: the bucket drops up to 14 metres out and is pulled in, filling on the way. Swing and right click to cast the dirt aside, clear of the pit, with no truck. It digs as deep as you like, and comes up full from under water. Its driver sorts: barren dirt goes on a heap, pay goes in the truck. It crawls, and it wants a level stand.' },
  { id: 'dozer', kind: 'dozer', tier: 0, n: 'Dozer', c: 3400, d: 'The blade cuts what stands above the tracks and pushes it ahead, about 10 yards at a time. It shoves pay into the hopper and tailings out from under the sluice, smooths rough ground, and throws up a dam or a road. It can hold a level or an even ramp. Best on short pushes and down a slot.' },
  { id: 'dozer2', kind: 'dozer', tier: 1, n: 'Big Dozer', c: 9500, d: 'A wider blade that pushes about 16 yards, and nearly twice the push.' },
  { id: 'dozer3', kind: 'dozer', tier: 2, n: 'Mine Dozer', c: 21000, d: 'A blade that pushes about 25 yards. Strips a claim in an afternoon.' },
  { id: 'truck', kind: 'truck', tier: 0, n: 'Dump Truck', c: 1900, d: '30 yards a trip. Load it, back it up to the hopper, tip the bed. Wheels bog down in mud, so keep its road dry.' },
  { id: 'truck2', kind: 'truck', tier: 1, n: 'Rock Truck', c: 7500, d: '70 yards a trip and more speed.' },
  { id: 'scraper', kind: 'scraper', tier: 0, n: 'Scraper', c: 5600, d: 'One machine that digs, hauls and spreads. Hold left click and drive: the edge under it shaves a thin slice off the ground into a 24-yard bowl. Right click lays the load behind it in an even strip, and its own wheels pack it. It strips the barren ground off the pay, builds roads, ramps, pads and dams, and holds a grade like a dozer. It cannot tip into a hopper or a truck, and hardpan and frost must be ripped for it first.' },
  { id: 'scraper2', kind: 'scraper', tier: 1, n: 'Big Scraper', c: 13500, d: 'A 52-yard bowl and twice the push.' },
  { id: 'loader', kind: 'loader', tier: 0, n: 'Wheel Loader', c: 4200, d: 'A 14-yard bucket on four wheels. Hold left click to lower it and drive into loose dirt: a heap, tailings, rubble, ground a ripper or a breaker has been through. Right click lifts it and tips it out, into a truck in two passes, a belt, or the hopper. It cuts no standing ground: let a dozer or a ripper make the heap, and the loader moves it at nearly the speed of a truck.' },
  { id: 'loader2', kind: 'loader', tier: 1, n: 'Quarry Loader', c: 9800, d: 'A 28-yard bucket: one pass fills a Dump Truck.' },
  { id: 'mon', kind: 'mon', tier: 0, n: 'Hydraulic Monitor', c: 2600, d: 'A water cannon on skids. It draws water from within 8 metres and throws it up to 14: aim with the mouse, hold left click. The jet cuts soil and gravel, hardpan slowly, down to the level its water can drain at. The mud goes where the water goes. Dig a ditch that falls from the foot of the bank to the hopper of the sluice and the bank washes itself into the plant, with no bucket and no truck. Mud that finds no hopper drops where the water stops, and a current will carry it off.' },
  { id: 'dredge', kind: 'dredge', tier: 0, n: 'Bucket-Line Dredge', c: 18000, d: 'A whole mine on a hull. It is put in at the deepest water you hold. Hold left click and the bucket ladder digs ahead of the bow and as deep as 13 feet under the water, where no excavator digs a full bucket. The plant on board washes 180 yards a minute and the stacker fills the pond in behind. It needs no truck, no sluice and no pump: only a foot of water under its bow, which it makes for itself. The ground under the creek is its ground.' },
];
// The store rents out any machine by the pay day. S.rent: how many of each model in the fleet are the store's. They do not count in the outfit, and cannot be sold.
const store = () => S.built.some(b => b.b === 'store' && b.hl), rents = () => store() || S.season > 1, rentOf = m => Math.round(m.c / (store() ? 150 : 125)) * 5; // a pay day
function giveBack(id) { if (!(S.rent[id] > 0)) return false; const A = VEHS.filter(v => v.mid === id), v = A.findLast(v => !driverOf(v)) || A.at(-1); if (v) { spill(v.x, v.z, v.load); removeVeh(v); } S.fleet.splice(S.fleet.lastIndexOf(id), 1); if (!--S.rent[id]) delete S.rent[id]; return true; }
const MACH_OF = id => MACH.find(m => m.id === id), owns = kind => S.fleet.some(id => MACH_OF(id).kind === kind);
const stepCost = (cat, n) => cat.tiers.slice(S.up[cat.k] + 1, n + 1).reduce((a, t) => a + t.c, 0);
const CAT = [
  { k: 'discover', name: 'Discovery', tiers: [
    { n: 'Test Pan', d: 'Q: pan a sample from the ground under your boots.' },
    { n: 'Metal Detector', c: 350, d: 'Live signal meter as you walk. Samples read deeper.' },
    { n: 'Core Drill', c: 1400, d: 'Q: pull a core all the way to bedrock.' },
    { n: 'Seismic Survey', c: 4000, d: 'Marks every deposit on the claim with its depth in feet. Point at the ground, and more marks show there.' }] },
  { k: 'bucket', name: 'Bucket', req: () => owns('ex'), reqMsg: 'Needs an excavator first.', tiers: [
    { n: 'Trenching Bucket', d: 'Narrow. Small loads, but it bites hard ground well. Every excavator on the claim carries the bucket you buy.' },
    { n: 'General Bucket', c: 700, d: 'Half as much again per scoop.' },
    { n: 'Mass-Excavation Bucket', c: 2000, d: 'More than twice the load. Its wide lip wants strong hydraulics in hard ground.' }] },
  { k: 'force', name: 'Breakout Force', req: () => owns('ex'), reqMsg: 'Needs an excavator first.', tiers: [
    { n: 'Stock Hydraulics', d: 'Rips soil and gravel. Hardpan is slow going, fractured bedrock slower still. Every excavator on the claim gets what you buy.' },
    { n: 'Tiger Teeth', c: 600, d: 'Sharp teeth put the force on a point. +60% digging force.' },
    { n: 'High-Pressure Pump', c: 1800, d: 'Hardpan stops being a fight. 2.6x stock force.' },
    { n: 'Heavy Rams', c: 4500, d: 'Tears into fractured bedrock, where the best gold hides. 4.2x stock force.' }] },
  { k: 'breaker', name: 'Rock Breaker', req: () => owns('ex'), reqMsg: 'Needs an excavator first.', tiers: [
    { n: 'None', d: 'Reef quartz laughs at a bucket.' },
    { n: 'Hydraulic Hammer', c: 2600, d: 'Q in the excavator swaps bucket for hammer. Hold left click on hard ground and it shatters to rubble where it stands. Slow, exact, and nothing but solid bedrock resists it.' },
    { n: 'Heavy Hammer', c: 6500, d: 'More than twice the blow.' }] },
  { k: 'ripper', name: 'Ripping', req: () => owns('dozer'), reqMsg: 'Needs a dozer first.', tiers: [
    { n: 'None', d: 'Hard ground has to be fought with the bucket.' },
    { n: 'Ripper Shank', c: 1300, d: 'Q drops the shank behind the dozer. Hardpan it passes through turns to loose dirt, fractured bedrock to rubble.' },
    { n: 'Deep Ripper', c: 3500, d: 'Rips half as deep again with twice the pull.' }] },
  { k: 'powder', name: 'Blasting', tiers: [
    { n: 'None', d: 'Hard ground has to be broken by a machine.' },
    { n: 'Powder Magazine', c: 1100, d: 'K on foot sets a charge where you point, on a three-second fuse. Frozen muck, hardpan, reef quartz and fractured bedrock all break to loose ground, four metres across and a metre and a half deep, and a part of it is thrown out over the rim. It wants no machine. Another charge is ready every 15 seconds.' },
    { n: 'Heavy Charges', c: 3000, d: 'Two and a half times the ground at a shot: near six metres across and two deep.' }] },
  { k: 'sluice', name: 'Sluicing', tiers: [
    { n: 'None', d: 'Every yard is panned by hand, and a pan loses half the gold.' },
    { n: 'Sluice Box', c: 500, d: 'Dump into the hopper, and water washes 38 yards a minute and catches most of the gold. It stands at a falls, its head in the water and its tail a drop below. T moves it. Washed gravel heaps up under the tail: push it clear now and then.' },
    { n: 'Wash Plant', c: 3200, d: 'Three times the water. Washes about 100 yards a minute, enough to keep up with trucks. Its own pump lifts water from 8 metres off, so it need not stand at a falls: a pond or a flooded pit will run it. Set it down with T where the arm of an excavator reaches the hopper, and the bucket empties straight into it: no truck and no trip. A stacker belt drops the tailings from high up, so it takes far more washing to bury it.' },
    { n: 'Trommel', c: 9000, d: 'A drum of screen two metres across turns the dirt over under spray bars. It washes 210 yards a minute, enough for a belt line, a monitor or a mining shovel. It has no feed rolls to choke: rock rolls out of the end of the drum onto its own heap, unwashed, and the dirt behind it never waits. With a Jaw Crusher ahead of it the rock is washed as well.' }] },
  { k: 'crush', name: 'Crushing', req: () => S.up.sluice > 0, reqMsg: 'Needs a sluice box first.', tiers: [
    { n: 'Feed Rolls', d: 'They chew through rock a piece at a time, 15 yards a minute, and the dirt behind it waits.' },
    { n: 'Jaw Crusher', c: 1500, d: 'Breaks rock small above the rolls. Hardpan and bedrock wash as fast as dirt.' }] },
  { k: 'pump', name: 'Pumping', many: PUMPS, tiers: [
    { n: 'None', d: 'A hole dug below the creek fills with ground water and stays full, unless a ditch lets it out to lower ground.' },
    { n: 'Trash Pump', c: 1200, d: 'P sets one down at the edge of the water, or picks up the nearest. It draws a hole dry faster than the ground can fill it, and throws the water out of a hose ten metres long. Point the hose at lower ground, or at a sluice that wants water. A hired digger sets an idle one down at a cut that floods. Buy as many as you like: two drain a pit twice as fast.' }] },
  { k: 'belt', name: 'Conveyors', many: BELTS, tiers: [
    { n: 'None', d: 'Every yard that reaches the plant is driven or carried there.' },
    { n: 'Conveyor Belt', c: 1500, d: 'Twelve metres of belt, and no driver. What goes in the bin at its tail drops off the far end, 120 yards a minute: into the hopper, a truck bed or the bin of the next belt. V sets it down. Buy as many as you like and make one long line.' }] },
];
const SHOP = [['The Ground', 'land'], ['Prospecting', 'discover'], ['Machines', 'ex', 'truck', 'dozer', 'loader', 'scraper', 'drag', 'mon', 'dredge'], ['Breaking Ground', 'bucket', 'force', 'breaker', 'ripper', 'powder'], ['Wash Plant', 'sluice', 'crush', 'pump', 'belt']];
const removeVeh = v => { if (v.held) letGo(v.held); /* a boulder in its bucket stays on the claim */ const p = driverOf(v); if (p && !v.hand) { turn(p); exitVeh(); turn(ME); } world.removeRigidBody(v.body); VEHS.splice(VEHS.indexOf(v), 1); };
// What has been bought stands on the claim: one machine for each id in the fleet. A new machine is delivered to the lot.
function applyUpgrades() {
  if (!S.up.sluice) SL.on = false; else if (!SL.on) { const st = startSite(); if (st) placeSluice(st); } else if (S.up.sluice >= 2 && !SL.big) swingSluice();
  while (PUMPS.length < S.up.pump) PUMPS.push(newPump()); PUMPS.length = S.up.pump;
  while (BELTS.length < S.up.belt) BELTS.push(newBelt()); BELTS.length = S.up.belt;
  const need = S.fleet.slice();
  for (const v of VEHS.slice()) { const k = need.indexOf(v.mid); if (k < 0) removeVeh(v); else need.splice(k, 1); }
  for (const id of need) { const m = MACH_OF(id), v = KIND[m.kind].make(m.tier, lot(VEHS.length % 4)); v.mid = id; v.name = m.n; }
  for (const v of VEHS) if (v.kind === 'ex') exStats(v);
  $('detWrap').hidden = S.up.discover < 1;
}


// ---------- catalog pictures: one inline SVG for each model of machine and each step of a line of gear, 64 x 48 units
// The machines and the plants in the catalog are photographs: each is drawn once from its model, on the flattest bit of the claim, and kept. Until the models are here, and in the self-check, the drawings of icon() stand in.
const PHOTOS = {}, PH = 640; let posing = false, phFB; const PHOTO_YAW = 2.7; // PH: the side of the picture, dots. PHOTO_YAW: from where the sun lights the side that shows
const STILLS = { // the things that stand still. Each draws itself at x, z, faced along yaw, and tells where to look and how far the picture must reach. M: the parts of the plant
  sluice: (lv, x, z, yaw) => { const was = [S.up.crush, washing], h = { ...HOP }; S.up.crush = HOP.r = HOP.g = 0; washing = 1; HOP.v = 0.35 * HOP_AREA; const st = sluiceSite(x, z, yaw, lv); drawPlant(st); [S.up.crush, washing] = was; Object.assign(HOP, h); return [scale(add(st.A, st.B), 0.5), 11]; },
  crush: (lv, x, z, yaw, M) => { const y = groundAt(x, z), D = [Math.cos(yaw), 0, Math.sin(yaw)], Z = [-D[2], 0, D[0]], q = [x, y + 0.5, z], at = (a, h, c) => add(add(add(q, D, a), UPV, h), Z, c); for (const s of [-1, 1]) drawPart(M.roll, at(s * 0.24, 0, 0), D, UPV, Z, 1); drawPart(M.feeder, q, D, UPV, Z, 1); drawPart(M.crusher, q, D, UPV, Z, 1); drawPart(M.fly, at(0.1, 1.05, 0.98), D, UPV, Z, 1); return [q, 3.5]; },
  pump: (lv, x, z, yaw, M) => { const y = groundAt(x, z), D = [Math.cos(yaw), 0, Math.sin(yaw)], at = (a, h) => [x + D[0] * a, y + h, z + D[2] * a]; drawPart(M.pump, at(0, 0), D, UPV, [-D[2], 0, D[0]], 1); beam(at(0.5, 0.3), at(0.95, 0.07), 0.06, DARK); beam(at(0.95, 0.07), at(1.5, 0.07), 0.06, DARK); return [at(0.4, 0.3), 2.2]; },
  belt: (lv, x, z, yaw) => { const st = beltSite(x, z, yaw); drawBelt(st, null, { load: { ...newLoad(), v: BIN_R * BIN_R } }); return [scale(add(st.A, st.B), 0.5), 9]; },
  bucket: (lv, x, z, yaw) => { const s = still(x, z, yaw, 1); drawPart(MODELS.excavator.bucket, s.q, s.D, UPV, s.Z, 1, 1, 0.9 * Math.sqrt(BUCKET[lv])); return [s.at(0, -0.4), 2.4, 0.55 + 0.225 * lv]; },
  breaker: (lv, x, z, yaw) => { const s = still(x, z, yaw, 1.6), k = lv > 1 ? 1.2 : 1; for (const p of ['breaker', 'chisel']) drawPart(MODELS.excavator[p], s.q, s.D, UPV, s.Z, k, 1, k); return [s.at(0, -0.7), 2.4, lv > 1 ? 1 : 0.85]; },
  ripper: (lv, x, z, yaw) => { const s = still(x, z, yaw + Math.PI, 0.5), M = MODELS.dozer; drawPart(M.rmount, s.q, s.D, UPV, s.Z, 1); drawPart(M.shank, s.at(-1.75, lv > 1 ? 0.25 : 0.5), s.D, UPV, s.Z, 1, lv > 1 ? 1.4 : 1, lv > 1 ? 1.3 : 1); return [s.at(-1.6, 0.4), 2.2, lv > 1 ? 1 : 0.85]; },
  force: (lv, x, z, yaw) => { const s = still(x, z, yaw, 0.05), { at, rod } = s, LT = [0.62, 0.65, 0.7];
    if (lv < 2) for (const c of [-0.42, 0, 0.42]) { for (let n = 0; n < 45; n++) boxAt(at(0.06 + 0.02 * n, 0.24 - 0.002 * n, c), s.D, UPV, s.Z, 0.01, 0.17 - 0.0034 * n, 0.15 - 0.0018 * n, LT); boxAt(at(-0.15, 0.24, c), s.D, UPV, s.Z, 0.2, 0.2, 0.18, DARK); } // teeth, each on its shank
    else if (lv < 3) { rod(at(-0.5, 0.4), at(0.35, 0.4), 0.34, YEL); for (const a of [-0.52, 0.36]) rod(at(a - 0.05, 0.4), at(a + 0.05, 0.4), 0.42, DARK); rod(at(0.4, 0.4), at(0.8, 0.4), 0.09, LT); boxAt(at(-0.1, 0.84), s.D, UPV, s.Z, 0.3, 0.13, 0.22, STEEL); for (const a of [-0.24, 0.04]) { rod(at(a, 0.95), at(a, 1.15), 0.08, LT); rod(at(a, 1.15), at(a - 0.35, 1.3, 0.1), 0.07, DARK); rod(at(a - 0.35, 1.3, 0.1), at(a - 0.85, 0.9, 0.3), 0.07, DARK); } }
    else for (const c of [-0.32, 0.32]) { rod(at(-1.15, 0.26, c), at(0.2, 0.26, c), 0.2, DARK); rod(at(0.18, 0.26, c), at(0.26, 0.26, c), 0.23, STEEL); rod(at(0.2, 0.26, c), at(1.15, 0.26, c), 0.1, CHROME); for (const a of [-1.2, 1.2]) rod(at(a, 0.26, c - 0.16), at(a, 0.26, c + 0.16), 0.19, YEL); }
    return [at(0, 0.45), 1.9]; },
  powder: (lv, x, z, yaw) => { const s = still(x, z, yaw, 0.05), { at, rod } = s, PLK = [0.62, 50.48, 0.33], a = lv > 1 ? 0.62 : 0.42, c = 0.34, bx = (q, i, j, k, col) => boxAt(q, s.D, UPV, s.Z, i, j, k, col);
    bx(at(0, 0.03), a, 0.03, c, PLK); for (const e of [-1, 1]) { bx(at(0, 0.24, e * c), a + 0.03, 0.24, 0.03, PLK); bx(at(e * a, 0.24), 0.03, 0.24, c, PLK); } // a crate
    for (let n = 0; n < (lv > 1 ? 5 : 3); n++) for (const e of [-0.17, 0.02, 0.21]) { const q = -a + 0.16 + n * 0.23; rod(at(q, 0.1, e), at(q, 0.68 + 0.04 * ((n * 3 + e * 9) % 2), e), 0.088, [0.72, 0.18, 0.13]); rod(at(q, 0.5, e), at(q, 0.55, e), 0.093, [0.9, 0.84, 0.66]); rod(at(q, 0.7, e), at(q + 0.05, 0.86, e), 0.014, DARK); } // sticks, a paper band round each and a fuse
    return [at(0, 0.4), 1.5, lv > 1 ? 1 : 0.8]; },
  discover: (lv, x, z, yaw) => { const s = still(x, z, yaw, 0.05), { at, rod } = s, bx = (q, i, j, k, col) => boxAt(q, s.D, UPV, s.Z, i, j, k, col);
    if (lv < 2) { for (let n = 0; n < 18; n++) { const p = m => at(0.75 + 0.36 * Math.cos(m * Math.PI / 9), 0.06, 0.36 * Math.sin(m * Math.PI / 9)); rod(p(n), p(n + 1), 0.05, DARK); } bx(at(0.75, 0.06), 0.34, 0.03, 0.05, DARK); rod(at(0.75, 0.08), at(-0.75, 1.25), 0.035, STEEL); bx(at(-0.4, 1.06), 0.17, 0.13, 0.11, YEL); bx(at(-0.4, 1.2), 0.1, 0.02, 0.07, [0.7, 0.85, 0.75]); rod(at(-0.62, 1.14), at(-0.7, 1.42), 0.04, DARK); bx(at(-0.92, 1.33), 0.16, 0.03, 0.08, DARK); return [at(0, 0.7), 1.6, 0.85]; } // a coil, its stem, the box with the meter
    if (lv < 3) { const top = at(0, 2.7); for (const [a, c] of [[-0.95, 0.5], [0.95, 0.5], [0, -1]]) rod(at(a, 0, c), top, 0.05, WOOD); rod(at(0, 0), at(0, 2.5), 0.045, STEEL); bx(at(0, 1.35), 0.2, 0.25, 0.2, YEL); bx(at(0, 1.66), 0.13, 0.07, 0.13, DARK); rod(at(0, 0), at(0, 0.3), 0.09, DARK); [[-0.5, DIRT], [-0.05, [0.55, 0.54, 0.52]], [0.4, [0.95, 0.76, 0.25]], [0.75, [0.40, 0.41, 0.43]]].forEach(([a, col], n, A) => rod(at(a, 0.09, 0.95), at(n < 3 ? A[n + 1][0] : 1, 0.09, 0.95), 0.09, col)); return [at(0, 1.3), 2.6]; } // a drill on three legs, and the core it pulled
    bx(at(-0.55, 0.25), 0.5, 0.25, 0.36, YEL2); bx(at(-0.55, 0.51), 0.42, 0.02, 0.29, [0.92, 0.9, 0.82]); for (let n = 0; n < 15; n++) bx(at(-0.9 + n * 0.05, 0.535), 0.012, 0.004, 0.04 + 0.19 * Math.abs(Math.sin(n * 1.9) * Math.sin(n * 0.21)), DARK); boxAt(at(-0.55, 0.82, -0.42), s.D, norm(add(UPV, s.Z, -0.25)), s.Z, 0.5, 0.33, 0.04, YEL2);
    for (let n = 0; n < 4; n++) { const a = 0.25 + n * 0.36, c = 0.45 - 0.12 * n; rod(n ? at(a - 0.36, 0.04, c + 0.12) : at(-0.05, 0.12, 0.2), at(a, 0.04, c), 0.022, DARK); rod(at(a, 0, c), at(a, 0.2, c), 0.08, [0.75, 0.25, 0.16]); rod(at(a, 0.2, c), at(a, 0.26, c), 0.05, DARK); } return [at(0.1, 0.4), 1.9]; } }; // a recorder with its trace, and four listeners on a cable
const still = (x, z, yaw, h) => { const D = [Math.cos(yaw), 0, Math.sin(yaw)], Z = [-D[2], 0, D[0]], q = [x, groundAt(x, z) + h, z]; return { q, D, Z, at: (a, b, c = 0) => add(add(add(q, D, a), UPV, b), Z, c), rod: (a, b, r, col) => { const d = add(b, a, -1), l = Math.hypot(...d), X = scale(d, 1 / l), W = norm(cross(X, Math.abs(X[1]) > 0.9 ? XV : UPV)); putInst(piles[4], add(a, d, 0.5), X, cross(W, X), W, 0, l / 2, r, r, col); } }; }; // where a tool stands for its photograph, and a round bar from a to b
function photo(k, tier) {
  if (k === 'crush' || k === 'pump' || k === 'belt') tier = 1; if (PHOTOS[k + tier] || testing || !MODELS.truck || !MODELS.excavator || !MODELS.plant || !MODELS.dozer || !KIND[k] && !STILLS[k]) return PHOTOS[k + tier]; let b = null, T, zoom, big = 1; const n = MACH.filter(m => m.kind === k).length - 1, was = leafK;
  for (let x = 6; x < LX - 6; x += 2) for (let z = 6; z < LZ - 6; z += 2) { const h = [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]].map(([a, c]) => groundAt(x + a, z + c)), d = Math.max(...h) - Math.min(...h) + wat[nearI(x, z)]; if (!b || d < b[0]) b = [d, x, z]; }
  const B = camBasis(PHOTO_YAW), g2 = Math.hypot(B.toCam[0], B.toCam[2]), end = k === 'sluice' || k === 'belt', /* long: seen more from the end */ d = [0, 2].map(a => (end ? 0.55 : 0.86) * B.r[a] + (end ? 0.84 : 0.5) * B.toCam[a] / g2), yaw = Math.atan2(d[1], d[0]); nInst = partQ.length = rider = laid = 0; for (const m of piles) m.k = 0;
  if (STILLS[k]) [T, zoom, big = 1] = STILLS[k](tier, b[1], b[2], yaw, MODELS.plant); else { posing = true; const v = KIND[k].make(tier, [b[1], b[2]]); posing = false; v.yaw = yaw; if ('cab' in v) v.cab = yaw; if (k === 'truck' || k === 'loader') v.load.v = 0.9 * v.cap; KIND[k].draw(v); T = [v.x, v.y + 1.2 * v.s, v.z]; zoom = 3.4 * v.hl + 2; }
  if (!phFB) { const t = gl.createRenderbuffer(), z = gl.createRenderbuffer(); phFB = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, phFB); for (const [r, f, a] of [[t, gl.RGBA8, gl.COLOR_ATTACHMENT0], [z, gl.DEPTH_COMPONENT16, gl.DEPTH_ATTACHMENT]]) { gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorage(gl.RENDERBUFFER, f, PH, PH); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, a, gl.RENDERBUFFER, r); } }
  gl.bindFramebuffer(gl.FRAMEBUFFER, phFB); gl.viewport(0, 0, PH, PH); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.useProgram(insProg); const u = a => U(insProg, a);
  const [mx, my, mz] = [0, 1, 2].map(a => [B.r[a] / zoom, B.up[a] / zoom, B.fw[a] / FAR, 0]), m0 = [-dot(T, B.r) / zoom, -dot(T, B.up) / zoom, -dot(T, B.fw) / FAR, 1], all = () => { drawInst(cube, inst, nInst); for (const m of piles) drawInst(m, m.data, m.k); drawParts(); }, stands = KIND[k] || end || k === 'crush' || k === 'pump';
  if (stands) { // its shadow: the same parts pressed flat on the ground, along the light
    const y = groundAt(b[1], b[2]), f = mx.map((v, a) => 0.6 * (-SUN[0] * v - SUN[2] * mz[a]) / SUN[1]); gl.uniformMatrix4fv(u('uVP'), false, [...mx, ...f, ...mz, ...m0.map((v, a) => v + y * (my[a] - f[a]))]);
    gl.uniform1f(u('uOut'), 1e-6); gl.uniform1f(u('uCut'), 0); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, 0.38); gl.blendFuncSeparate(gl.ONE, gl.ZERO, gl.CONSTANT_ALPHA, gl.ZERO); all(); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);
  }
  gl.uniformMatrix4fv(u('uVP'), false, [...mx, ...my, ...mz, ...m0]); gl.uniformMatrix4fv(u('uSVP'), false, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 9, 9, 9, 1]); // the shadow map does not reach here: all of it is in the sun
  gl.uniform1i(u('uShadow'), 1); leafK = [0, 0]; gloom(insProg); leafK = was; gl.uniform1f(u('uGloom'), 0); gl.uniform1f(u('uFair'), 1); gl.uniform1i(u('uLamps'), 0); for (const a of ['uOut', 'uSnow', 'uCut']) gl.uniform1f(u(a), 0); gl.uniform3fv(u('uToCam'), B.toCam);
  all(); gl.enable(gl.CULL_FACE); gl.cullFace(OUTLINE_CULL); gl.uniform1f(u('uOut'), 2.8 * zoom / PH); drawParts(); gl.disable(gl.CULL_FACE);
  const px = new Uint8ClampedArray(PH * PH * 4); gl.readPixels(0, 0, PH, PH, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.FRAMEBUFFER, null); let x0 = PH, x1 = 0, y0 = PH, y1 = 0; for (let y = 0; y < PH; y++) for (let x = 0; x < PH; x++) if (px[4 * (y * PH + x) + 3] > 200) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } if (x1 <= x0) return;
  const a = document.createElement('canvas'), c = document.createElement('canvas'), g = c.getContext('2d'); a.width = a.height = PH; a.getContext('2d').putImageData(new ImageData(px, PH, PH), 0, 0); c.width = 352; c.height = 264; g.scale(2, 2); /* two dots for each, for sharp screens */ const w = x1 - x0, h = y1 - y0, s = Math.min(164 / w, 118 / h) * (n > 0 ? 0.7 + 0.3 * tier / n : big);
  if (!stands) { g.fillStyle = 'rgba(82,56,36,0.28)'; g.beginPath(); g.ellipse(88, 124 - 0.2 * h * s, 0.5 * w * s, 0.2 * h * s, 0, 0, 7); g.fill(); } g.translate(88 - s * w / 2, 125); g.scale(s, -s); g.imageSmoothingQuality = 'high'; g.drawImage(a, -x0, -y0); return PHOTOS[k + tier] = c.toDataURL();
}
const icon = (() => {
  const Y1 = '#e0a21a', Y2 = '#a8700f', Y3 = '#f7c948', ST1 = '#4a4f55', ST2 = '#26282c', ROD = '#d5dadf', GLASS = '#2e4a57', GLINT = '#bfe3ea', DIRT = '#6a4a2e', DIRT2 = '#523824'; // the inks of the catalog's pictures
  const rc = (x, y, w, h, f, r = 0) => '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + r + '" fill="' + f + '"/>';
  const el = (x, y, rx, ry, f) => '<ellipse cx="' + x + '" cy="' + y + '" rx="' + rx + '" ry="' + ry + '" fill="' + f + '"/>';
  const ci = (x, y, r, f) => el(x, y, r, r, f);
  const pa = (d, f) => '<path d="' + d + '" fill="' + f + '"/>';
  const ln = (d, s, w) => '<path d="' + d + '" fill="none" stroke="' + s + '" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round"/>';
  const gr = (t, s) => '<g transform="' + t + '">' + s + '</g>';
  const AU = '#ffd23f', AUD = '#4a2f00', WD = '#8a6238', WD2 = '#5c4328', WA = '#3f7f8c', INK = '#2b2115', LT = '#7b828c', TR = '#3a3e44';
  const gnd = (y = 42) => rc(0, y, 64, 48 - y, DIRT) + rc(0, y, 64, 1.2, DIRT2);
  const fleck = (x, y, r = 1.3) => ci(x, y, r + 0.6, AUD) + ci(x, y, r, AU);
  const pan = (n, muck) => el(32, 26, 23, 12, ST2) + el(32, 25, 21, 10.5, LT) + el(32, 26, 19, 9, ST1) + el(33, 28, 14, 6, WA) + el(27, 29, 8, 3.2, muck)
    + [[36, 30], [40, 27.5], [31, 31.5], [43, 30], [37, 26.5], [34, 28.5]].slice(0, n).map(p => fleck(p[0], p[1])).join('');
  const trk = (x, w, h) => rc(x, -h, w, h, ST2, h / 2) + rc(x + 1.5, -h + 1.5, w - 3, h - 3, TR, h / 2 - 1.5) + ci(x + h / 2, -h / 2, 2.1, ST1) + ci(x + w - h / 2, -h / 2, 2.1, ST1) + ci(x + w / 2, -h / 2, 1.5, ST1);
  const arm = d => ln(d, Y2, 5) + gr('translate(-.5 -.6)', ln(d, Y1, 3.2));
  const excavator = (s, big, blade) => gr('translate(' + (32 - 6.5 * s) + ' 42) scale(' + s + ')',
    trk(-22, 34, 8) + (blade ? ln('M9 -4L15 -5', ST1, 2.2) + pa('M13.5 -11Q19 -5.5 13.5 0H16.5Q22 -5.5 16 -11Z', ST1) : '') + rc(-10, -10.5, 10, 3, ST1) + rc(-25, -21, 6, 10, ST1, 1.5) + rc(-21, -22, 22, 12, Y1, 2) + rc(-21, -13, 22, 3, Y2)
    + [-17, -14, -11].map(x => rc(x, -19.5, 1.2, 5, Y2)).join('') + rc(-4, -28, 10, 18, Y1, 1.5) + rc(-2, -26, 7, 8, GLASS, 1) + ln('M-.5 -20L2 -24.5', GLINT, 0.9)
    + (big ? ln('M-20 -22V-25.5H-6V-22', ST2, 0.9) : '') + ln('M5 -17L15 -29', ROD, 1.8) + arm('M2 -18L18 -36L30 -26') + arm('M30 -26L33 -13') + ci(18, -36, 1.4, ST2) + ci(30, -26, 1.4, ST2)
    + pa('M28.5 -14H37L36.5 -6Q32 -2 27.5 -6.5Z', ST1) + pa('M27.5 -6.5l-2.4 3.4 4.2 -1.6Z', ROD));
  const ram = s => gr('scale(' + s + ')', ci(-19, 0, 3.4, ST1) + ci(-19, 0, 1.3, ROD) + ci(19, 0, 3.2, ST1) + ci(19, 0, 1.3, ROD) + rc(2, -1.6, 15, 3.2, ROD) + rc(-17, -3.8, 20, 7.6, ST2, 2) + rc(-17, -3.8, 20, 2.4, LT, 1.2) + rc(1, -4.4, 2.6, 8.8, Y1, 1));
  const truck = (s, big) => gr('translate(32 42) scale(' + s + ')',
    rc(-26, -12, 51, 3.5, ST2) + pa('M-26 -30Q-12 -41 4 -30Z', DIRT) + pa('M-20 -30Q-12 -36 -3 -30Z', DIRT2) + pa('M-28 -30H6L2 -12H-22Z', Y1) + pa('M-23 -15H2.7L2 -12H-22Z', Y2)
    + (big ? [-19, -11, -3] : [-15, -5]).map(x => ln('M' + x + ' -28L' + (x + 1.5) + ' -16', Y2, 1.2)).join('') + pa('M4 -31.5H17V-28.5H5Z', Y1)
    + (big ? rc(8.5, -36, 2, 9, ST2) : '') + rc(8, -26, 13, 15, Y1, 1.5) + rc(12.5, -24, 7, 6.5, GLASS, 1) + ln('M14 -19.5L16.5 -23', GLINT, 0.9) + rc(19, -17.5, 8.5, 6.5, Y1, 1) + rc(19, -13, 8.5, 2, Y2) + rc(26, -16.5, 1.6, 3.6, ST2)
    + [-17, 16].map(x => ci(x, -6, 6, ST2) + ci(x, -6, 2.6, Y1) + ci(x, -6, 1, ST2)).join(''));
  const dozer = s => gr('translate(' + (30 - 6 * s) + ' 42) scale(' + s + ')',
    pa('M25 0Q31 -10 38 0Z', DIRT) + trk(-20, 36, 9) + rc(-16, -18.5, 30, 10, Y1, 1.5) + rc(-16, -11, 30, 2.5, Y2) + [5, 8, 11].map(x => rc(x, -16.5, 1.2, 4.5, Y2)).join('') + rc(6, -26, 2, 8, ST2)
    + rc(-12, -29, 13, 11, Y1, 1.5) + rc(-10, -27, 9, 7, GLASS, 1) + ln('M-8.5 -21.5L-6 -25.5', GLINT, 0.9) + rc(-14, -31, 17, 2.6, ST2, 1) + ln('M-2 -5.5L20 -8', ST1, 2.4) + ln('M8 -13L20 -15', ROD, 1.5)
    + pa('M19.5 -23Q27 -11.5 19.5 0H24Q31 -11.5 23 -23Z', ST1) + ln('M20.6 -21.5Q26.4 -11.5 21 -1.5', LT, 1));
  const D = {
    discover: lv => [
      () => pan(2, DIRT),
      () => gnd(33) + ln('M16 37Q22 41 28 37M18.5 41Q22 43.5 25.5 41', Y3, 1.1) + fleck(22, 45.5, 1.5) + ln('M47 5L25 31', ST1, 2.6) + ln('M44 4L52 8', ST2, 3.2) + rc(37, 10, 9, 6.5, Y1, 1.2) + ci(41.5, 13.2, 1.5, ST2) + el(22, 32, 11, 2.7, ST2) + el(22, 31.4, 7.5, 1.4, LT),
      () => rc(0, 30, 64, 6, DIRT) + rc(0, 36, 64, 5, '#a58a62') + rc(0, 41, 64, 4, '#6f4033') + rc(0, 45, 64, 3, '#2f3944') + rc(0, 30, 64, 1.2, DIRT2) + fleck(40, 43.5, 1.1) + fleck(22, 44, 1.2) + fleck(47, 44.5, 0.9)
        + ln('M32 5L17 30M32 5L47 30M23 20H41', WD2, 2.4) + rc(30, 12, 4, 34, ST2) + rc(31, 12, 2, 33, ROD) + rc(26.5, 5, 11, 9, Y1, 1.5) + rc(26.5, 11.5, 11, 2.5, Y2),
      () => rc(0, 14, 64, 9, DIRT) + rc(0, 23, 64, 10, '#a58a62') + rc(0, 33, 64, 9, '#6f4033') + rc(0, 42, 64, 6, '#2f3944') + rc(0, 14, 64, 1.2, DIRT2) + [9, 18, 27].map(r => ln('M' + (32 - r) + ' 15A' + r + ' ' + r + ' 0 0 0 ' + (32 + r) + ' 15', '#fff6c2', 1.1)).join('')
        + el(16, 36, 6, 2.2, AUD) + el(16, 36, 5.2, 1.6, AU) + el(47, 29, 5, 2, AUD) + el(47, 29, 4.2, 1.4, AU) + el(37, 44, 7, 2, AUD) + el(37, 44, 6.2, 1.4, AU) + ln('M32 7V2M29 3.5H35', ST2, 1.1) + rc(27.5, 6, 9, 8, Y1, 1.2) + rc(27.5, 11.5, 9, 2.5, Y2),
    ][lv](),
    ex: t => gnd() + excavator([0.6, 0.8, 1][t], t === 2, !t),
    bucket: lv => { const w = [16, 27, 42][lv], n = [2, 3, 5][lv], x0 = 32 - w / 2;
      return rc(28.5, 3, 7, 11, ST2, 1.5) + ci(32, 6.5, 1.5, ROD) + Array.from({ length: n }, (q, i) => { const x = x0 + 4 + i * (w - 8) / (n - 1); return pa('M' + (x - 2.4) + ' 35h4.8l-2.4 8Z', ROD) + rc(x - 3, 32.5, 6, 3.5, Y1, 0.8); }).join('')
        + pa('M' + x0 + ' 13H' + (x0 + w) + 'L' + (x0 + w - 2) + ' 34H' + (x0 + 2) + 'Z', ST1) + pa('M' + (x0 + 1.5) + ' 29H' + (x0 + w - 1.5) + 'L' + (x0 + w - 2) + ' 34H' + (x0 + 2) + 'Z', ST2) + pa('M' + (x0 + 1) + ' 15h3l.8 13h-2.6Z', LT) + rc(x0 - 1, 11, w + 2, 4, ST2, 1.2); },
    force: lv => [
      () => gr('translate(32 24) rotate(-24)', ram(1)),
      () => [18, 32, 46].map(x => pa('M' + (x - 3.6) + ' 25h7.2l-3.6 17Z', ROD) + pa('M' + x + ' 25h3.6l-3.6 17Z', '#9aa1a8') + rc(x - 4.5, 18, 9, 8, Y1, 1.2) + rc(x - 4.5, 23.5, 9, 2.5, Y2)).join('') + rc(8, 8, 48, 12, ST1, 2) + rc(8, 16.5, 48, 3.5, ST2, 1.2) + rc(10, 9.5, 44, 2, LT, 1),
      () => ln('M30 30Q47 30 47 40H62', ST2, 3.4) + rc(9, 35, 6, 4, ST2) + rc(25, 35, 6, 4, ST2) + rc(6, 16, 28, 20, Y1, 3) + rc(6, 31, 28, 5, Y2, 2) + [12, 16, 20].map(x => rc(x, 19, 1.4, 9, Y2)).join('') + rc(25, 12, 6, 5, ST1, 1)
        + ci(47, 16, 10, ST2) + ci(47, 16, 8, '#f7eed8') + ln('M41.5 18A6 6 0 0 1 47 10', '#3c6e1d', 1.4) + ln('M47 10A6 6 0 0 1 52.5 18', '#a5371f', 1.4) + ln('M47 16L51.5 12', INK, 1.4) + ci(47, 16, 1.4, INK),
      () => gr('translate(32 16) rotate(-18)', ram(1.3)) + gr('translate(32 33) rotate(-18)', ram(1.3)),
    ][lv](),
    breaker: lv => { const s = lv > 1 ? 0.95 : 0.72;
      return pa('M9 48L14 39L27 35L41 36L51 41L54 48Z', '#d2cab8') + pa('M41 36L51 41L54 48H43Z', '#a9a08c') + ln('M32 36L30 41L34 45', INK, 1) + (lv > 1 ? ln('M32 36L39 41L38 46M30 41L23 44', INK, 1) + pa('M15 31l5 -2 -1 4Z', '#d2cab8') + pa('M47 30l5 1 -3 3Z', '#d2cab8') + pa('M9 24l3 -1 -1 3Z', '#a9a08c') : '')
        + gr('translate(32 ' + (36 - 37 * s) + ') scale(' + s + ')', pa('M-2.6 23H2.6V32L0 37L-2.6 32Z', ROD) + pa('M-8 0H8L6 9H-6Z', ST2) + ci(0, 3.5, 1.6, ROD) + rc(-6, 8, 12, 17, Y1, 1.5) + rc(2, 8, 4, 17, Y2, 1.5) + rc(-6, 22, 12, 3, ST2, 1) + ci(-3, 12, 0.9, Y2) + ci(-3, 18, 0.9, Y2)); },
    land: lv => rc(0, 34, 64, 14, DIRT) + [0, 1, 2].map(i => { const x = 3 + i * 20, own = i <= lv;
      return own ? rc(x, 31, 18, 3.5, '#6d8c3f') + rc(x, 34.5, 18, 6, '#3f2d20') + rc(x, 40.5, 18, 7.5, '#a58a62') + fleck(x + 5, 44) + fleck(x + 12, 42.5, 1) + ln('M' + (x + 9) + ' 31V13', WD2, 1.4) + pa('M' + (x + 9.6) + ' 13h9l-2.5 3.2 2.5 3.2h-9Z', '#b5412f')
        : '<rect x="' + (x + 0.6) + '" y="31" width="16.8" height="16.4" fill="none" stroke="#efe2c4" stroke-width="1" stroke-dasharray="2.4 2"/>'; }).join(''),
    drag: () => gnd() + rc(5, 35, 21, 7, ST2, 3.5) + rc(4, 22, 20, 12, Y1, 1.5) + rc(4, 30, 20, 4, Y2) + rc(16, 24, 7, 6, GLASS, 1) + ln('M23 31L55 6M22 26L55 6', Y2, 2) + ln('M26 27L27 28M32 21L33 24M38 17L39 19M44 13L45 14', Y1, 1.4) + ln('M10 22L13 12L55 6', ST1, 0.9) + ln('M55 6V30M24 34L49 36', ST2, 0.9) + pa('M48 30H61L59 41H51Z', ST1) + pa('M49 30Q54 25 60 30Z', DIRT),
    truck: t => gnd() + truck(t ? 1 : 0.74, !!t),
    scraper: t => gnd() + gr('translate(' + (t ? 32 : 32) + ' 42) scale(' + (t ? 1 : 0.8) + ')', pa('M-24 -19H-3L1 -15V-5L-3 -2H-24Z', Y1) + rc(-24, -8, 24, 2.6, Y2) + rc(-28, -9, 6, 4, ST2) + pa('M-22 -19Q-14 -26 -4 -19Z', DIRT) + ln('M-2 -15L9 -19', Y2, 3.4) + rc(12, -17, 15, 9, Y1, 1.5) + rc(7, -25, 9, 11, Y1, 1.5) + rc(9, -23, 6, 6, GLASS, 1) + rc(5.5, -27, 12, 2.4, ST2, 1) + rc(22, -23, 1.8, 7, ST2) + pa('M-6 -3L1 -4L3 0H-4Z', ST1)
      + [-19, 19].map(x => ci(x, -6, 6, ST2) + ci(x, -6, 2.8, Y2)).join('')) + ln('M8 43.5H44', DIRT2, 1.4),
    loader: t => gnd() + gr('translate(' + (t ? 28 : 29) + ' 42) scale(' + (t ? 1 : 0.8) + ')', rc(-20, -19, 24, 10, Y1, 1.5) + rc(-20, -12, 24, 3, Y2) + rc(-23, -21, 5, 11, ST1, 1.5) + rc(-10, -30, 12, 12, Y1, 1.5) + rc(-8, -28, 8, 7, GLASS, 1) + ln('M-6.5 -22.5L-4 -26.5', GLINT, 0.9) + rc(-12, -32, 16, 2.6, ST2, 1)
      + pa('M19 -15Q24 -23 30 -14L27 -11H20Z', DIRT) + arm('M2 -17L20 -9') + ln('M6 -12L16 -8', ROD, 1.5) + pa('M18 -15H22L31 -1H19Q14 -8 18 -15Z', ST1) + [-13, 9].map(x => ci(x, -7, 7, ST2) + ci(x, -7, 3, Y1) + ci(x, -7, 1.1, ST2)).join('')),
    mon: () => pa('M40 42V18Q50 14 64 16V42Z', '#a58a62') + pa('M40 42V18Q50 14 64 16V20Q50 18 43 22V42Z', DIRT) + gnd() + rc(6, 39, 22, 3, ST2, 1.5) + rc(9, 29, 13, 10, Y1, 1.5) + rc(9, 36, 13, 3, Y2) + rc(15, 22, 4, 8, ST1)
      + gr('rotate(-24 17 22)', rc(15, 19.5, 17, 5, ST1, 1.5) + rc(30, 20.3, 5, 3.4, ST2, 1)) + ln('M34 13Q44 9 50 22', WA, 2.6) + ln('M47 23l5 3M45 26l3 5M51 21l5 -1', GLINT, 1.2) + ln('M9 34Q2 34 2 42', ST1, 2.6) + ln('M40 40Q34 43 28 47', WA, 2),
    dredge: () => rc(0, 34, 64, 14, WA) + ln('M2 38q4 -2 8 0M50 40q4 -2 8 0M22 45q4 -2 8 0', GLINT, 1) + pa('M50 34Q56 20 63 34Z', '#8d8f8a') + rc(12, 28, 36, 8, ST2, 2) + rc(18, 15, 20, 13, Y1, 1.5) + rc(18, 24, 20, 4, Y2) + rc(21, 18, 5, 5, GLASS, 1) + rc(29, 18, 5, 5, GLASS, 1) + rc(17, 13, 22, 2.6, ST2, 1)
      + ln('M22 14L8 6L6 30', ST1, 1.6) + ln('M20 24L3 44', ST1, 3.4) + [0, 1, 2, 3].map(i => rc(15.5 - i * 4.4, 24 + i * 5.2, 3.6, 3, Y3, 0.8)).join('') + ln('M40 20L57 7', ST1, 2.6) + ln('M57.5 9v5m-1.5 3v4m2 2v5', '#8d8f8a', 1.6),
    belt: lv => gnd() + ln('M14 38V42M34 30V42M54 20V42', WD2, 2.2) + ln('M6 36L58 12', ST2, 5) + ln('M6 35.2L58 11.2', TR, 2.4) + ci(6, 36, 3, ST1) + ci(58, 12, 3, ST1) + pa('M0 25H13L11 35H2Z', WD)
      + [18, 28, 38, 48].slice(0, lv).map(x => pa('M' + (x - 3) + ' ' + (29.4 - (x - 6) * 0.4615).toFixed(1) + 'q3.5 -7 7 -3.2Z', DIRT)).join('') + ln('M60 15q3 4 2 9', DIRT2, 1.6),
    dozer: t => gnd() + dozer([0.62, 0.8, 1][t]),
    powder: lv => rc(0, 30, 64, 18, '#6f4033') + pa('M12 30Q32 ' + (lv > 1 ? 60 : 50) + ' 52 30Z', DIRT) + (lv > 1 ? [24, 29, 34, 39] : [28, 33]).map(x => rc(x, 14, 4, 17, '#b5412f', 1) + rc(x, 20, 4, 2, DIRT2)).join('') + ln('M' + (lv > 1 ? 41 : 35) + ' 14Q38 4 48 6', WD2, 1.4) + ci(48, 6, 2.6, '#ffd23f') + ln('M48 0V2M48 10V12M42 6H44M52 6H54', '#ffd23f', 1.2),
    ripper: lv => { const d = lv > 1 ? 17 : 10, y = 27 + d;
      return rc(0, 27, 64, 21, '#6f4033') + [31, 35, 40, 44].map(q => ln('M26 ' + q + 'h9m5 0h12', '#56302a', 0.8)).join('') + pa('M0 27H25V' + (y - 2) + 'L20 ' + y + 'H0Z', DIRT) + [[5, 31], [13, 29.5], [9, 35], [17, 33], [4, 38], [14, 40], [8, 42]].filter(p => p[1] < y - 2).map(p => ci(p[0], p[1], 1.3, DIRT2)).join('') + rc(0, 27, 64, 1.2, DIRT2)
        + rc(37, 12, 30, 15, ST2, 7.5) + rc(38.5, 13.5, 28, 12, TR, 6) + ci(44.5, 19.5, 2.4, ST1) + rc(42, 1, 24, 11, Y1, 1.5) + rc(42, 9, 24, 3, Y2) + ln('M40 10L28 13M40 18L29 19', ST1, 2.6)
        + pa('M22.5 9h7.5V' + (y - 7) + 'Q30 ' + (y - 1) + ' 36 ' + y + 'Q24 ' + (y + 2) + ' 22.5 ' + (y - 8) + 'Z', ST1) + pa('M22.5 9h2.4V' + (y - 6) + 'Q23 ' + (y - 8) + ' 22.5 ' + (y - 8) + 'Z', LT) + pa('M30.5 ' + (y - 3.4) + 'L37 ' + (y + 0.4) + 'L29 ' + (y + 0.6) + 'Z', ROD); },
    sluice: lv => { const big = lv > 1;
      return gnd() + ln(big ? 'M14 20V42M33 26V42M52 31V42M14 40L33 28M33 40L52 33' : 'M16 22V42M50 32V42M16 40L50 34', WD2, 2.2) + ln('M57 32Q61 36 60 42', WA, 2.2)
        + pa('M8 ' + (big ? 12 : 15) + 'L58 ' + (big ? 26 : 29) + 'V34L8 20Z', WD) + pa('M9 16.5L58 30.3V32L9 18.2Z', WA) + ln('M8 ' + (big ? 12 : 15) + 'L58 ' + (big ? 26 : 29), '#b08a56', 1.3)
        + Array.from({ length: big ? 9 : 5 }, (q, i) => { const x = 14 + i * (big ? 5 : 9); return ln('M' + x + ' ' + (18 + (x - 9) * 0.28) + 'v2.4', ST2, 1.1); }).join('')
        + (big ? pa('M1 1H25L21 14H5Z', Y1) + pa('M4 11H22L21 14H5Z', Y2) + [7, 11, 15, 19].map(x => ln('M' + x + ' 2.5V9', Y2, 1)).join('') + ln('M28 9L58 17.5', ST1, 1.3) + [34, 42, 50].map(x => ci(x, 14 + (x - 28) * 0.28, 0.9, WA) + ci(x - 1, 17 + (x - 28) * 0.28, 0.7, WA)).join('')
          : pa('M3 5H19L16 15H6Z', ST1) + pa('M3 5H7L8 15H6Z', LT))
        + (lv > 2 ? gr('rotate(15.6 36 20)', rc(26, 9, 24, 13, ST1, 4) + [31, 36, 41, 46].map(x => ln('M' + x + ' 9.5v12', LT, 1)).join('') + rc(26, 9, 3, 13, Y1, 1.5) + rc(47, 9, 3, 13, Y1, 1.5)) : ''); },
    pump: lv => gnd() + (lv ? rc(13, 25, 24, 13, Y1, 2) + rc(13, 35, 24, 3, Y2, 1) + rc(20, 20, 9, 5, ST2, 1) + ci(41, 31, 7.5, ST2) + ci(41, 31, 4.5, ST1) + ln('M48 31Q59 31 59 42', ST1, 3) + ln('M13 31Q5 31 5 42', ST1, 3) + ln('M56 43q3 -5 7 0M54 45q5 -4 10 0', WA, 1.6) : ln('M8 36Q20 30 32 36T56 36M12 40Q22 35 32 40T52 40', WA, 2)),
    crush: lv => { const roll = x => ci(x, 27, 9.5, ST2) + ci(x, 27, 6.5, ST1) + [0, 1, 2, 3, 4, 5, 6, 7].map(q => ci(x + Math.cos(q * 0.785) * 8, 27 + Math.sin(q * 0.785) * 8, 1.3, Y1)).join('') + ci(x, 27, 2, ST2);
      return lv ? gnd() + rc(15, 37, 6, 5, ST2) + rc(40, 37, 6, 5, ST2) + pa('M25 3l6 -2 5 4 -3 5 -7 -1Z', '#8d8f8a') + pa('M34 7l4 -1 2 4 -4 2Z', '#a9a08c') + rc(11, 10, 38, 28, Y1, 2) + rc(11, 33, 38, 5, Y2, 2) + pa('M19 10H41L33 34H27Z', ST2) + ln('M20.5 11L28 33M39.5 11L32 33', ROD, 2)
      + pa('M27 15l4 -1 2 3 -3 3 -3 -1Z', '#8d8f8a') + [[29, 40.5, 1.3], [32.5, 41, 1.1], [31, 38.6, 1], [34.5, 40.6, 0.9]].map(p => ci(p[0], p[1], p[2], '#8d8f8a')).join('') + ci(50, 22, 9.5, ST2) + ci(50, 22, 7, ST1) + ln('M50 15.5V28.5M43.5 22H56.5', ST2, 1.4) + ci(50, 22, 2.2, ROD)
        : gnd() + rc(9, 37, 6, 5, ST2) + rc(49, 37, 6, 5, ST2) + ln('M6 8L21 19M58 8L43 19', ST1, 3) + rc(8, 16, 48, 22, ST1, 2) + rc(8, 33, 48, 5, ST2, 2) + roll(22.5) + roll(41.5) + pa('M28 9l5 -2 4 3 -2 5 -6 -1Z', '#8d8f8a') + ci(32, 40.5, 1.1, '#8d8f8a') + ci(29.5, 40, 0.9, '#8d8f8a'); },
  };
  return (k, lv, off) => photo(k, lv) ? '<img class="ic' + (off ? ' off' : '') + '" alt="" src="' + photo(k, lv) + '">' : '<svg class="ic' + (off ? ' off' : '') + '" viewBox="0 0 64 48">' + D[k](lv) + '</svg>';
})();

// ---------- save / load (taken at the start of every season). The ground is made again from the seed; the save holds what was done to it:
// how deep each column was dug, the loose ground lying on it, and that ground's gold, rock, gravel and layers.
// ponytail: whole arrays, about 1 MB of text. Store only the columns that changed if the browser's quota ever bites.
function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); }
// A save holds each array of the ground as bytes in base64, with a run of zero bytes written as a zero and its length: most of a claim is ground nobody has touched.
function unb64(s) { const b = atob(s), o = []; for (let i = 0; i < b.length; i++) { const c = b.charCodeAt(i); if (c) o.push(c); else for (let n = b.charCodeAt(++i); n > 0; n--) o.push(0); } return Uint8Array.from(o); }
const b64of = a => { const u = new Uint8Array(a.buffer), o = []; for (let i = 0; i < u.length; i++) { o.push(u[i]); if (!u[i]) { let n = 1; while (n < 255 && i + 1 < u.length && !u[i + 1]) { n++; i++; } o.push(n); } } return b64(Uint8Array.from(o)); };
// The claim as one record: the books, the ground as it was dug, the water, the sluice and the pump. A save is this record, and so is what a miner who joins is sent.
function pack(all) { // all: a save, with the dirt that is on its way. A guest is sent that apart
  const dug = new Uint16Array(NV), fr = new Uint16Array(NV), gr = new Uint16Array(NV), ly = Uint16Array.from(LY, (h, k) => Math.min(65535, h * (k % 4 === 1 ? 100 : 1000))); // millimetres and cents, rounded down so the layers never hold more than the column
  for (let i = 0; i < NV; i++) { dug[i] = Math.min(65535, Math.round((orig[i] - base[i]) * 1000)); fr[i] = Math.min(65535, Math.round(frock[i] * 1000)); gr[i] = Math.min(65535, Math.round(fgrav[i] * 1000)); }
  return { seed: S.seed, season: S.season, cash: S.cash, loan: S.loan, up: S.up, fleet: S.fleet, spent: S.spent, rent: S.rent, land: S.land, offers: S.offers, flags: S.flags, built: S.built, held: S.held, deed: S.deed, stats: S.stats, jar: S.jar, tips: S.tips, step: S.step, dug: b64of(dug), fill: b64of(fill), frock: b64of(fr), fgold: b64of(fgold), wat: b64of(wat), cov: b64of(cov), trod: b64of(trod), torn: b64of(torn), gr: b64of(gr), ly: b64of(ly), sl: [SL.on, SL.x, SL.z, SL.yaw], pumps: PUMPS.map(p => [p.on, p.x, p.z, p.yaw]), belts: BELTS.map(b => [b.on, b.x, b.z, b.yaw]), pl: PL.veh ? beside(PL.veh) : [PL.x, PL.z], st: STONES.map(packStone), job: S.job, jobN: S.jobN, ducks: S.ducks, mam: S.mam, pile: S.pile, clk: [S.t, S.win, S.gold, S.tail, S.wash, S.pay, S.wages, S.owe, S.late, S.storm, S.price, S.warned | 0], hop: [HOP.v - HOP.i, HOP.g, HOP.r, HOP.s], at: VEHS.map(v => [v.mid, v.x, v.z, v.yaw, v.load.v - (v.load.i || 0), v.load.g, v.load.r, v.load.s]), air: all && [...balls.filter(b => b.rk !== 3).map(b => { const p = b.translation(); return [p.x, p.z, BV, b.g, b.rk === 1 ? BV : 0, b.rk === 2 ? BV : 0]; }), ...[...PLAYERS.map(p => [p.x, p.z, p.load]), ...BELTS.map(b => [b.x, b.z, b.load])].filter(q => q[2].v - (q[2].i || 0) > 1e-9).map(([x, z, L]) => [x, z, L.v - (L.i || 0), L.g, L.r, L.s])], crew: VEHS.filter(v => v.hand).map(v => [v.mid, (v.crew.road ? v.crew.road.crew.way : v.crew.next || v.crew.way).map(q => q.map(n => +n.toFixed(3))), VEHS.indexOf(v)]) };
}
const packStone = q => [q.x, q.y, q.z, q.r, q.q.x, q.q.y, q.q.z, q.q.w, q.hp, q.bone || 0].map(n => +n.toFixed(3)), fitStone = ([x, y, z, r, a, b, c, w, hp = 1, bone = 0]) => ({ x, y, z, r, q: { x: a, y: b, z: c, w }, hp, bone });
function save(key = SAVE_KEY) { try { localStorage.setItem(key, JSON.stringify(pack(true))); } catch (e) { console.warn('save failed', e); tipOnce('nosave', '<b>This claim could not be saved.</b> The browser has no room left, or it keeps nothing for this page.'); } }
function unpack(d) {
  if (!d || !d.dug || !Number.isFinite(d.seed) || !Number.isFinite(+d.season)) return false;
  const dug = new Uint16Array(unb64(d.dug).buffer), fl = new Float32Array(unb64(d.fill).buffer), fr = new Uint16Array(unb64(d.frock).buffer), fg = new Float32Array(unb64(d.fgold).buffer);
  if (dug.length !== NV || fg.length !== NV) return false;
  Object.assign(S, { seed: d.seed, season: d.season, cash: d.cash, loan: d.loan || 0, flags: (Array.isArray(d.flags) ? d.flags : []).filter(f => f && Number.isFinite(f.x) && Number.isFinite(f.z)), held: d.held || {}, deed: !!d.deed, stats: Object.assign(S.stats, d.stats), tips: d.tips || {}, step: d.step | 0, land: d.land, offers: d.offers });
  { // the gear. A save from before machines were bought one at a time holds a tier for each kind of machine, and no count of what was paid.
    const up = d.up || {}, fleet = d.fleet || [['mini', 'ex', 'shovel'][up.dig - 2], ['truck', 'truck2'][up.haul - 2], ['dozer', 'dozer2', 'dozer3'][up.dozer - 1]];
    S.fleet = fleet.filter(MACH_OF).slice(0, FLEET_MAX); for (const c of CAT) S.up[c.k] = clamp(up[c.k] | 0, 0, c.many ? MANY : c.tiers.length - 1);
    S.rent = {}; for (const m of MACH) { const n = Math.min((d.rent || {})[m.id] | 0, S.fleet.filter(id => id === m.id).length); if (n > 0) S.rent[m.id] = n; }
    S.spent = +d.spent || S.fleet.reduce((a, id) => a + MACH_OF(id).c, 0) + CAT.reduce((a, c) => a + c.tiers.slice(1, S.up[c.k] + 1).reduce((b, t) => b + t.c, 0), 0);
  }
  genWorld();
  const gr = d.gr && new Uint16Array(unb64(d.gr).buffer), ly = d.ly && new Uint16Array(unb64(d.ly).buffer), lay3 = gr && ly && gr.length === NV && ly.length === NV * 8; // a save from before the layers has one layer everywhere, and no gravel
  for (let i = 0; i < NV; i++) {
    base[i] = Math.max(rock[i], orig[i] - dug[i] / 1000); fill[i] = fl[i]; frock[i] = Math.min(fill[i], fr[i] / 1000); fgold[i] = fg[i]; setH(i);
    if (lay3) { fgrav[i] = Math.min(fill[i] - frock[i], gr[i] / 1000); const o = i * 8; if (!ly[o]) { ly.copyWithin(o, o + 4, o + 8); ly.fill(0, o + 4, o + 8); } /* a film too thin to save is gone: the layer under it comes up */ if (ly[o] && ly[o] + ly[o + 4] < fill[i] * 1000 + 1) for (let p = o; p < o + 8; p++) LY[p] = ly[p] / (p % 4 === 1 ? 100 : 1000); }
    if (fill[i] > 0) seeSkin(i);
  }
  if (d.wat) { const w = new Float32Array(unb64(d.wat).buffer); if (w.length === NV) { wat.set(w); wqx.fill(0); wqz.fill(0); wetBox(); } }
  if (d.cov) { const w = new Float32Array(unb64(d.cov).buffer); if (w.length === NV) cov.set(w); }
  if (d.trod) { const w = unb64(d.trod); if (w.length === NV) trod.set(w); }
  for (let i = 0; i < NV; i++) torn[i] = fill[i] > 0.01 || base[i] < orig[i] - 0.005 || trod[i] > 45 ? 255 : 0; // where the sod is gone, told from the ground
  { const m = d.mam || {}, at = Array.isArray(m.at) && m.at.length === 3 && m.at.every(Number.isFinite) ? m.at : null; S.mam = { up: m.up & 31, got: m.got & 31, at }; } S.crew = d.crew; S.ducks = Array.isArray(d.ducks) ? d.ducks.filter(q => Array.isArray(q) && q.every(Number.isFinite)) : []; S.jobN = d.jobN | 0; { const good = j => j && JOBS[j.k] && (j.k !== 'rail' || Number.isFinite(j.yd) && j.want > 0) && [j.x0, j.z0, j.x1, j.z1, j.y].every(Number.isFinite) && j.x0 > 1 && j.z0 > 1 && j.x1 < LX - 1 && j.z1 < LZ - 1 && j.x0 < j.x1 && j.z0 < j.z1, j = d.job; const full = j => good(j) && Number.isFinite(j.pay) && Number.isFinite(j.pct); S.job = full(j) ? j : null; if (S.job && S.job.then && !full(S.job.then)) S.job.then = null;
    pub.fill(0); lawn.fill(0); S.built = (Array.isArray(d.built) ? d.built.slice(0, 60) : []).filter(good).map(b => { const o = { k: b.k, x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1, y: b.y, b: WHY[b.b] ? b.b : '' }; if (b.k === 'rail') Object.assign(o, { yd: b.yd, want: b.want, paid: b.paid || 0 }); if (b.hl && [b.x, b.z, b.yaw, b.hl, b.hw, b.s].every(Number.isFinite)) Object.assign(o, { x: b.x, z: b.z, yaw: b.yaw, hl: b.hl, hw: b.hw, s: b.s, at: -99 }); handOver(o); if (o.hl) doorstep(o); for (let i = 0; i < NV; i++) if (lawn[i]) torn[i] = 0; return o; }); }
  if (d.torn) { const w = unb64(d.torn); if (w.length === NV) torn.set(w); } // a save from before it was kept goes by the ground, and shows a track in the grass as bare dirt
  if (d.sl) { [SL.on, SL.x, SL.z, SL.yaw] = d.sl; SL.big = S.up.sluice >= 2; SITE = null; } 
  if (Array.isArray(d.st)) { STONES.length = 0; for (const s of d.st.slice(0, 40)) if (Array.isArray(s) && s.length > 7 && s.length < 11 && s.every(Number.isFinite) && s[0] > 0 && s[0] < LX && s[2] > 0 && s[2] < LZ) STONES.push({ ...fitStone(s), b: null, held: false, mv: false }); }
  else for (const q of STONES) if (!rooted({ x: q.x, z: q.z, in: true })) q.r = 0; // a save from before there were boulders: none where the ground has been worked
  PUMPS.length = 0; for (const p of Array.isArray(d.pumps) ? d.pumps.slice(0, MANY) : d.pu ? [d.pu] : []) if (Array.isArray(p) && [p[1], p[2], p[3]].every(Number.isFinite)) PUMPS.push(Object.assign(newPump(), { on: !!p[0], x: p[1], z: p[2], yaw: p[3] })); // d.pu: a save from when there was one pump
  BELTS.length = 0; for (const b of Array.isArray(d.belts) ? d.belts.slice(0, MANY) : []) if (Array.isArray(b) && [b[1], b[2], b[3]].every(Number.isFinite)) BELTS.push(Object.assign(newBelt(), { on: !!b[0], x: b[1], z: b[2], yaw: b[3] }));
  if (d.pl) { [PL.x, PL.z] = d.pl; PL.set = true; }
  { const good = (a, n) => Array.isArray(a) && a.length === n && a.every(Number.isFinite), on = (x, z) => x > 1 && x < LX - 1 && z > 1 && z < LZ - 1; // the clock and what is under way. A save from before the year went on without a stop has none of it, and opens at the start of its year
    S.t = S.win = S.wages = S.owe = S.late = 0; if (good(d.clk, 12)) [S.t, S.win, S.gold, S.tail, S.wash, S.pay, S.wages, S.owe, S.late, S.storm, S.price, S.warned] = d.clk; S.jar = good(d.jar, 2) ? d.jar : [S.stats.career - S.gold, S.stats.dug]; S.pile = good(d.pile, 2) && on(...d.pile) ? d.pile : null; if (good(d.hop, 4)) [HOP.v, HOP.g, HOP.r, HOP.s] = d.hop;
    S.at = (Array.isArray(d.at) ? d.at : []).filter(a => Array.isArray(a) && good(a.slice(1), 7) && on(a[1], a[2])); for (const a of Array.isArray(d.air) ? d.air.slice(0, 2 * MAX_BALLS) : []) if (good(a, 6) && a[2] > 0 && on(a[0], a[1])) { const b = BELTS.find(b => b.on && b.x === a[0] && b.z === a[1] && !b.load.v); if (b) [b.load.v, b.load.g, b.load.r, b.load.s] = a.slice(2); else deposit(a[0], a[1], a[2], a[3], a[4] / a[2], a[5] / a[2]); } }
  changed = glAll = true; box[0] = box[2] = 0; box[1] = NX; box[3] = NZ; // the whole map is new: flush() builds its collider again
  return true;
}
function load(key = SAVE_KEY) { // a save that cannot be read is put aside, and what it had changed before it failed is taken back: the new claim starts clean
  const was = JSON.stringify(S), t = localStorage.getItem(key); if (!t) return false; try { if (unpack(JSON.parse(t))) return true; } catch (e) { console.warn('the save cannot be read', e); }
  Object.assign(S, JSON.parse(was)); empty(HOP); genWorld(); try { localStorage.setItem(key + '-unread', t); } catch (e) {} toast('<b>Your saved claim cannot be read.</b> This is a new one.', 8000, 0, 1); return false;
}
const hasSave = () => { try { return !!localStorage.getItem(SAVE_KEY); } catch (e) { return false; } };

// ---------- seasons, shop, screens
let shopOpen = null; // while the catalog is on the screen: the call that draws it again
function showModal(html, aside = false) { shopOpen = null; const m = $('modal'); m.innerHTML = '<div class="sheet"><div class="in">' + html + '</div></div>'; m.classList.add('on'); m.classList.toggle('title', aside); } // aside: the sheet stands beside the claim, not over it
function hideModal() { shopOpen = null; $('modal').classList.remove('on', 'title'); $('modal').style.background = ''; }
// Breakup: the creek runs high in spring and takes the barren gravel that lies in its bed about the tail of the sluice. Pay dirt stays, and so does what was heaped on dry land. Returns the m3 that went.
function freshet(R = 9) {
  if (!S.up.sluice || !SL.on) return 0; lookSite(); const [tx, , tz] = SITE.T; let sum = 0;
  for (let ix = Math.max(0, Math.ceil((tx - R) / CS)); ix <= Math.min(NX, (tx + R) / CS); ix++) for (let iz = Math.max(0, Math.ceil((tz - R) / CS)); iz <= Math.min(NZ, (tz + R) / CS); iz++) {
    const i = vi(ix, iz); if (Math.abs(iz * CS - creekZ(ix * CS)) > 3.5 || fill[i] < 1e-4 || fgrav[i] < 0.5 * fill[i] || fgold[i] * YDV > BARREN * fill[i] * CELL) continue;
    const [v, g] = takeTop(i, fill[i], 0); G.creekV += v; G.creek += g; sum += v; touch(ix, iz);
  }
  tailBuried = false; lookSite(); return sum;
}
const mend = () => { for (let i = 0; i < NV; i++) torn[i] = Math.max(0, torn[i] - 130); glDirty = true; }; // part of the sod is back
function spring() { // a new year on the creek, for a claim that is opened and for one that has come through the winter
  mend(); S.tail = S.wash = S.pay = 0; S.t = SEASON_LEN; S.win = S.warned = S.storm = 0; S.held = {}; S.jobT = 30; if (S.job && S.job.k === 'rail') S.job = S.job.then || null; if (S.job && S.job.pct < 0.15) S.job = null; // a job nobody has begun gives way to another
  S.price = Math.round(OZ * (0.9 + mulberry(S.seed + S.season * 977)() * 0.25) * (year().price || 1) / 10) * 10;
  year(); if (YEAR) waterTable(); { const y = yardOf(); if (y) Object.assign(y, { yd: 0, paid: 0, want: year().rail ? railWant() : RAIL_KEEP }); else if (year().rail) for (let n = 0; n < 9 && !newJob('rail'); n++); }
  { const k = ((year().q || 1) / (S.season > 1 && !YEAR && !testing && YEARS[yearOf(S.season - 1)].q || 1)) ** 0.6; if (k !== 1) for (let ix = 0; ix <= NX; ix++) for (let iz = 0, i = ix * VZ; iz <= NZ; iz++, i++) if (wat[i] > 0 && wat[i] < 0.35 && Math.abs(iz * CS - creekZ(ix * CS)) < 5) wat[i] *= k; } // the creek starts the year as high as that year brings it: what stands in its bed would take longer than a season to run off
  return S.season > 1 ? freshet() : 0;
}
function startSeason(on) { // a claim is opened. on: a save from the middle of a year goes on where it was
  let swept = 0; if (!on) {
    G.sold += S.gold; S.gold = S.wages = S.owe = S.late = 0; newJar(); S.pile = null; while (balls.length) packBall(0); swept = spring();
  for (let ix = 2; ix <= NX; ix++) for (let iz = 0, i = ix * VZ; iz <= NZ; iz++, i++) { const hd = WT[ix] - hgt[i] - wat[i]; if (hd > 0) addWater(ix, iz, hd); else if (wat[i] > 0 && hd > (year().wt || 0) - 0.15 && Math.abs(iz * CS - creekZ(ix * CS)) > 4) wat[i] = Math.max(0, wat[i] + hd); } // and ground water stands at its level in every hole, higher or lower than last year
    G.creek += HOP.g; G.creekV += HOP.v; empty(HOP); for (const b of BELTS) spill(b.x, b.z, b.load);
  }
  for (const p of PLAYERS) {
    turn(p); if (PL.veh) exitVeh();
    spill(PL.x, PL.z, PL.load);
    if (!PL.set) { const c = camp(); PL.x = c.x + 1.2 * PL.n; PL.z = c.z; PL.set = true; } PL.y = groundAt(PL.x, PL.z); PL.vy = 0; PL.busy = 0; PL.placing = null; PL.powAt = 0;
  }
  BOOMS.length = 0;
  turn(ME);
  if (!testing) save(); hideModal(); S.mode = 'play'; $('hud').hidden = false;
  if (!S.step) toast('<b>Year ' + S.season + ', ' + quarter().toLowerCase() + '.</b> ' + claim().n + '. Gold is at ' + money(S.price) + '/oz.' + (S.loan > 0 ? ' The bank is owed ' + money(S.loan) + '.' : ''), 6000);
}
const quarter = () => S.win > 0 ? 'Winter' : ['Fall', 'Summer', 'Spring'][clamp(Math.floor(3 * S.t / SEASON_LEN), 0, 2)];
function tickYear() {
  const w = S.win > 0, a = clock(), b = a - DT; if (w) S.win = b; else S.t = b;
  if (a < 1e8 && Math.ceil(a / PAY) > Math.ceil(Math.max(0, b) / PAY) && !(S.season === 1 && !w && b > SEASON_LEN - PAY - 1)) payDay();
  if (beat % 120 === 0) tickPile(); if (b <= 0) w ? breakUp() : freezeUp();
}
// Pay day. The gold in the poke is sold, and everyone gets what is due. What the cash does not cover the bank lends, as far as it lends at all. What is still short is owed on. After a second pay day like that the store and the bank fetch a machine for it.
// They leave the last digger and the last truck, so a miner who is broke can still dig out of it, or stake a new claim (Esc). The game does not end by itself.
function payDay(quiet) {
  const rev = S.gold * saleMult(), lease = leaseNow(), bank = loanDue(), rent = rentDue(), wages = Math.round(S.wages), old = S.owe; G.sold += S.gold; S.gold = S.wages = S.owe = 0; newJar();
  S.cash += rev - lease - bank - rent - wages - old; S.loan = Math.max(0, S.loan - bank + Math.min(bank, S.loan * LOAN_RATE)); if (S.loan < 1) S.loan = 0;
  const lent = Math.min(Math.max(0, -S.cash), Math.max(0, creditFor(S.season) - S.loan)); S.loan += lent; S.cash += lent; if (S.cash < -0.5) { S.owe = -S.cash; S.cash = 0; } else S.cash = Math.max(0, S.cash);
  S.late = S.owe > 0 ? S.late + 1 : 0; const took = S.late > 1 ? seize() : '', next = S.owe > 0 && !took && toSeize();
  if (!quiet || S.owe > 0 || took) toast('<b>Pay day.</b> ' + (rev >= 1 ? 'Your gold sold for <b>' + money(rev) + '</b>. ' : 'There was no gold to sell. ') + 'Paid: ' + [[lease, 'lease'], [wages, 'wages'], [rent, 'rent'], [bank, 'the bank'], [old, 'old debts']].filter(q => q[0] >= 1).map(q => q[1] + ' ' + money(q[0])).join(', ') + '. '
    + (lent >= 1 ? 'The bank lent you <b>' + money(lent) + '</b> of it. ' : '') + (took ? 'You were short again, so <b>' + took + '</b> went for the debt. ' : '') + (S.owe > 0 ? '<b>You are ' + money(S.owe) + ' short, and the bank lends no more.</b> ' + (next ? 'If that is not paid on the next pay day, your ' + next.n + ' goes for ' + money(next.v) + '.' : 'It stays on the books.') : 'You have ' + money(S.cash) + '.'), S.owe > 0 || took ? 12000 : 6000, 1);
  if (quiet) return; sfx(S.owe > 0 ? 'horn' : 'buy'); if (!testing) save();
}
function toSeize() { // a rented machine goes back first, then the dearest of your own. The last digger and the last truck stay
  const n = k => S.fleet.filter(id => MACH_OF(id).kind === k).length, r = Object.keys(S.rent).find(id => S.rent[id] > 0); if (r) return { id: r, n: 'rented ' + MACH_OF(r).n, v: rentOf(MACH_OF(r)), r: 1 };
  const m = S.fleet.map(MACH_OF).filter(m => !(['ex', 'truck'].includes(m.kind) && n(m.kind) < 2)).sort((a, b) => b.c - a.c)[0]; return m && { id: m.id, n: m.n, v: m.c / 2 };
}
function seize() { const q = toSeize(); if (!q) return ''; if (q.r) { giveBack(q.id); S.owe = Math.max(0, S.owe - q.v); return 'the ' + q.n; } if (!buy('s:' + q.id)) return ''; const p = Math.min(S.cash, S.owe); S.cash -= p; S.owe -= p; return 'your ' + q.n + ', for ' + money(q.v) + ','; }
function freezeUp() { // the creek is ice. The clock of the winter runs, and work goes on
  S.t = 0; S.win = WINTER; cov.fill(0); reshape(); sfx('horn'); toPile(); const y = YEARS[YEAR || yearOf(S.season + 1)];
  toast('<b>Freeze-up.</b> The sluice stands still until spring, and no gold comes in. The ground water is frozen too: holes stay dry, so now is the time for the deep ground. <b>All standing water is solid ice.</b> Machines drive over it, and a bucket has to break it out to reach what lies under it. Pile the pay dirt up beside the plant and wash it in spring.', 14000, 1); if (y.give) toast('<b>Next year: ' + y.n.toLowerCase() + '.</b> ' + y.give + ' ' + y.ask, 14000, 1); if (!testing) save();
}
function breakUp() { // the ice goes out
  S.season++; const swept = spring(); thaw(); sfx('horn'); toHopper();
  toast('<b>Breakup. Year ' + S.season + ' begins.</b> The creek runs and the sluice washes again. Gold is at ' + money(S.price) + '/oz.' + (swept > YDV ? ' High water took ' + Math.round(swept / YDV) + ' yards of gravel from under the sluice.' : '') + (year().give ? '<br><b>' + year().n + '.</b> ' + year().give + ' ' + year().ask : ''), year().give ? 14000 : 8000, 1); if (!testing) save();
}
function skipOn() { // to the next freeze-up or breakup. Nobody works meanwhile, and every pay day on the way is held
  for (const v of VEHS) if (v.hand) quit(v); for (let k = payLeft() - 1; k > 0; k--) payDay(true); if (S.win > 0) S.win = DT / 2; else S.t = DT / 2;
}
// what the outfit fetches on the way out of the country: half of everything paid into the catalog
const gearValue = () => S.spent / 2;
const estate = () => S.cash - S.loan + (S.deed ? DEED : 0) + gearValue();
const bestScore = () => { try { return +localStorage.getItem(BEST_KEY) || 0; } catch (e) { return 0; } };
const row = (a, b, cls) => '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td>' + a + '</td><td>' + b + '</td></tr>';
const yearN = () => S.win > 0 ? YEARS[YEAR || yearOf(S.season + 1)] : year(); // the year the catalog speaks of
let shopTab = 2; // the page the catalog lies open at: the machines, to begin with
function openShop() {
  if (S.mode !== 'play') return; S.mode = 'shop'; const winter = S.win > 0;
  let h = '<div class="row shophead"><div><h2>Supply Catalog</h2><p class="sub">' + 'Delivered to the claim the moment you pay.' + ' The next pay day takes ' + money(dues()) + '.' + '</p></div><div class="purse"><button class="btn ghost" data-buy="borrow"' + (creditFor(S.season) - S.loan < 1 ? ' disabled>The bank lends no more' : '>Borrow ' + money(Math.min(LOAN_STEP, creditFor(S.season) - S.loan))) + '</button><div style="text-align:right"><span class="lbl" style="color:#6b5a3a">Cash</span><div class="big" style="font-size:30px">' + money(S.cash) + '</div></div></div>'
    + '<div class="tabs">' + [...SHOP.map(q => q[0]), 'Town'].map(q => '<button class="tab">' + q + '</button>').join('') + '<button class="btn" id="mA">Back to work</button></div></div>';
  { const N = !S.fleet.length && !S.up.sluice ? ['For a first outfit take a <b>Mini Excavator</b>, a <b>Dump Truck</b> and a <b>' + CAT.find(c => c.k === 'sluice').tiers[1].n + '</b>, ' + money(MACH_OF('mini').c + MACH_OF('truck').c + stepCost(CAT.find(c => c.k === 'sluice'), 1)) + ' in all. The bank lends up to ' + money(creditFor(S.season)) + '.'] : [yearN().give && '<b>' + (winter ? 'Next year: ' : 'This year: ') + yearN().n.toLowerCase() + '.</b> ' + yearN().give + ' ' + yearN().ask, washNote() || heldNote(winter), winter && landNote(), iceNote(), goalNote(), boneNote()].filter(Boolean); if (N.length) h += '<div class="alm"><p>' + N.join('</p><p>') + '</p></div>'; } // under the head, which stays in place while the rest moves
  const tag = (t, on) => '<span class="tag' + (on ? ' on' : '') + '">' + t + '</span>', sell = (key, c, off) => '<button class="btn" data-buy="' + key + '"' + (off || S.cash < c ? ' disabled' : '') + '>' + money(c) + '</button>';
  const item = (pic, name, right, desc, cls = '') => '<div class="item' + cls + '">' + pic + '<div><div class="row"><b>' + name + '</b>' + right + '</div><div class="sub">' + desc + '</div></div></div>';
  const full = S.fleet.length >= FLEET_MAX, mine = (n, key, c) => n ? '<div class="row">' + tag(n + ' on the claim', 1) + '<button class="btn ghost" data-buy="s:' + key + '">Sell ' + (n > 1 ? 'one ' : '') + money(c / 2) + '</button></div>' : '';
  for (const [, ...ks] of SHOP) {
    h += '<section><div class="grid">' + (full && KIND[ks[0]] ? '<div class="sub wide">The claim has room for ' + FLEET_MAX + ' machines, and it is full.</div>' : '');
    for (const k of ks) {
      if (k === 'land') { // the ground: a map of the valley, and a line for each parcel surveyed and for sale
        h += '<div class="card wide"><h3>Parcels</h3>' + landMap() + '<div class="sub">You hold <b>' + S.land.reduce((a, r) => a + lotInfo(r).area, 0).toLocaleString() + ' m²</b>, in green. The parcels in gold are surveyed and for sale. They lie along the lines of your ground on every side, and each one you buy has more surveyed beyond it. The square is the sluice, the dot is you' + (S.season > 2 && bestGoal() ? ' and the star is your best hole' : '') + '. Prospect a parcel before you pay for it.</div><div class="items">'
          + S.offers.map(o => { const q = lotInfo(o); return item(landMap(o), 'Lot ' + o.n, sell('p:' + o.n, o.c), q.area + ' m² · ' + q.txt + '.' + (q.creek ? ' <i>The creek runs through it.</i>' : ''), ''); }).join('') + '</div></div>';
        continue;
      }
      if (KIND[k]) { // a kind of machine: every model of it, and how many of each stand on the claim
        h += '<div class="card"><h3>' + KIND[k].name + '</h3><div class="items">' + MACH.filter(m => m.kind === k).map(m => { const r = S.rent[m.id] || 0, n = S.fleet.filter(id => id === m.id).length - r; return item(icon(k, m.tier), m.n, sell('m:' + m.id, m.c, full), mine(n, m.id, m.c) + (rents() ? '<div class="row">' + tag(r ? r + ' rented, ' + money(r * rentOf(m)) + ' a pay day' : 'Or by the pay day', r) + '<span>' + (r ? '<button class="btn ghost" data-buy="b:' + m.id + '">Send back</button> ' : '') + '<button class="btn ghost" data-buy="r:' + m.id + '"' + (full || S.cash < rentOf(m) ? ' disabled' : '') + '>Rent ' + money(rentOf(m)) + '</button></span></div>' : '') + m.d); }).join('') + '</div></div>';
        continue;
      }
      // a line of gear: every step of it. The first is what the claim has to begin with.
      const cat = CAT.find(c => c.k === k), lv = S.up[k], locked = cat.req && !cat.req(), t0 = cat.tiers[0];
      h += '<div class="card"><h3>' + cat.name + '</h3>' + (lv ? '' : '<div class="sub">' + (t0.n === 'None' ? '' : '<b>' + t0.n + '.</b> ') + t0.d + '</div>') + '<div class="items">' + cat.tiers.slice(1).map((t, i) => { const n = i + 1; if (cat.many) return item(icon(k, 1), t.n, sell(k + ':1', t.c, lv >= MANY), mine(lv, k, t.c) + t.d);
        const over = cat.tiers.slice(lv + 1, n).map(q => q.n); // the steps a buyer of this one passes over: the price counts them
        return item(icon(k, n, n > lv && locked), t.n, n > lv ? sell(k + ':' + n, stepCost(cat, n), locked) : tag(n === lv ? 'Owned' : 'Have better', n === lv), n > lv && locked ? cat.reqMsg : t.d + (n > lv && over.length ? ' <i>The price counts the ' + over.join(' and the ') + '.</i>' : ''), n < lv ? ' past' : ''); }).join('') + '</div></div>';
    }
    h += '</div></section>';
  }
  h += '<section><div class="grid">';
  h += '<div class="card"><h3>The Deed</h3><div class="own">' + (S.deed ? 'The ground is yours' : 'Leased ground') + '</div><div class="sub">' + (S.deed ? 'No lease on pay day, ever again. The deed sells for what you paid when you retire.' : 'Own the claim and the lease stops for good. Land holds its price: the deed sells for what you paid when you retire.' + (S.loan > 0 ? ' The landowner will not sell while the bank holds a note on you.' : '')) + '</div>' + (S.deed ? '' : '<div class="next"><div class="row"><b>Title to the land</b><button class="btn" ' + (S.cash < DEED || S.loan > 0 ? 'disabled ' : '') + 'data-buy="deed">' + money(DEED) + '</button></div></div>') + '</div>';
  { const room = Math.max(0, creditFor(S.season) - S.loan), bor = Math.min(LOAN_STEP, room), rep = Math.min(LOAN_STEP, S.loan, Math.max(0, S.cash));
    h += '<div class="card"><h3>The Bank</h3><div class="own">' + (S.loan > 0 ? 'Owed ' + money(S.loan) : 'No debt') + '</div><div class="sub">Lends up to ' + money(creditFor(S.season)) + '. ' + 'Each pay day it wants ' + LOAN_RATE * 100 + '% interest and ' + LOAN_MIN * 100 + '% of the balance' + (S.loan > 0 ? ': ' + money(loanDue()) + ' now' : '') + '.' + '</div><div class="next"><div class="row"><b>Borrow</b><button class="btn" data-buy="borrow"' + (bor < 1 ? ' disabled' : '') + '>+' + money(bor || LOAN_STEP) + '</button></div>' + (S.loan > 0 ? '<div class="row" style="margin-top:6px"><b>Pay down</b><span><button class="btn" data-buy="repay"' + (rep < 1 ? ' disabled' : '') + '>' + money(rep || Math.min(LOAN_STEP, S.loan)) + '</button> <button class="btn" data-buy="repayall"' + (S.cash < S.loan ? ' disabled' : '') + '>All</button></span></div>' : '') + '</div></div>'; }
  { const e = estate(), can = e >= RETIRE;
    h += '<div class="card" style="background:#2b2115;color:#efe2c4"><h3 style="color:#f4c430">Retirement</h3><div class="own">Your outfit is worth ' + money(e) + '</div><div class="sub" style="color:#c9b78d">Cash, the deed, and your gear sold at half price, less the bank. Sell up with ' + money(RETIRE) + ' or better and you are done: every dollar past it is your score.</div><div class="next" style="border-color:#6b5a3a"><div class="row"><b>' + (can ? 'Score ' + money(e - RETIRE) : money(RETIRE - e) + ' short') + '</b>' + ('<button class="btn" ' + (can && NET.role !== 'guest' ? 'style="background:#f4c430;color:#2b2115"' : 'disabled') + ' data-buy="retire">Retire</button>') + '</div></div></div>'; }
  h += '</div></section>';
  const again = () => { const y = $('modal').querySelector('.in').scrollTop; S.mode = 'play'; openShop(); $('modal').querySelector('.in').scrollTop = y; };
  showModal(h); shopOpen = again; const tabs = [...$('modal').querySelectorAll('.tab')], secs = [...$('modal').querySelectorAll('section')], turnTo = i => { shopTab = i; tabs.forEach((b, k) => b.classList.toggle('on', k === i)); secs.forEach((s, k) => { s.hidden = k !== i; }); $('modal').querySelector('.in').scrollTop = 0; };
  tabs.forEach((b, k) => { b.onclick = () => turnTo(k); }); turnTo(shopTab);
  $('mA').onclick = () => { hideModal(); S.mode = 'play'; };
  for (const b of $('modal').querySelectorAll('[data-buy]')) b.onclick = () => {
    const k = b.dataset.buy; if (k !== bought[0] && performance.now() - bought[1] < 500) return; // the second click of a double click: the list has moved up, and another button lies under the mouse
    if (k === 'retire') { if (b.dataset.sure) showRetire(); else { b.dataset.sure = 1; b.textContent = 'Sure?'; } return; }
    if (k.startsWith('s:') && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Sure? ' + b.textContent; return; }
    if (NET.role === 'guest') send({ t: 'buy', k }); else if (buy(k)) { bought = [k, performance.now()]; again(); } // a guest asks the host, and its catalog draws again when the books come back
  };
}
// The ground as a surveyor draws it: its relief, a contour every half metre, the water and the trees. What has been dug shows too.
let bought = ['', -1e9];
function relief() { // three dots for each cell of the ground, or the contours have steps
  const M = 3, c = document.createElement('canvas'), g = c.getContext('2d'), w = c.width = NX * M, h = c.height = NZ * M, im = g.createImageData(w, h), D = im.data, K = new Float32Array(NV).fill(1);
  for (let ix = 1; ix < NX; ix++) for (let iz = 1; iz < NZ; iz++) { const i = vi(ix, iz); K[i] = clamp(1 + 0.5 * (hgt[i + VZ] - hgt[i - VZ] - hgt[i + 1] + hgt[i - 1]), 0.7, 1.16); }
  const row = Y => { const z = (h - 1 - Y) / M, iz = z | 0, b = z - iz; for (let X = 0, o = 4 * w * Y; X < w; X++, o += 4) {
    const x = X / M, ix = x | 0, a = x - ix, i = vi(ix, iz), p = hgt[i], q = hgt[i + VZ], r = hgt[i + 1], s = hgt[i + VZ + 1], at = A => (A[i] * (1 - a) + A[i + VZ] * a) * (1 - b) + (A[i + 1] * (1 - a) + A[i + VZ + 1] * a) * b;
    const v = 2 * at(hgt), n = Math.round(v), G = 2 / M * Math.hypot((q - p) * (1 - b) + (s - r) * b, (r - p) * (1 - a) + (s - q) * a), u = clamp(40 * at(wat), 0, 1), k = at(K) * (1 - (1 - u) * (n % 4 ? 0.2 : 0.36) * clamp(1.4 - Math.abs(v - n) / (G + 0.004), 0, 1)); // a line is as wide on a slope as on the flat
    D[o] = (217 - 113 * u) * k; D[o + 1] = (203 - 51 * u) * k; D[o + 2] = (166 - 6 * u) * k; D[o + 3] = 255; } };
  for (let Y = 0; Y < h; Y++) row(Y); g.putImageData(im, 0, 0);
  for (const [d, m, f] of [[0.35, 1, 'rgba(43,33,21,.28)'], [0, 1, '#5d7440'], [-0.22, 0.55, '#7d9455']]) { g.fillStyle = f; for (const t of TREES) if (t.in && !t.t) { const r = 0.19 * t.h * M / CS; g.beginPath(); g.arc(t.x * M / CS + d * r, (LZ - t.z) * M / CS + d * r, m * r, 0, 7); g.fill(); } }
  return c.toDataURL('image/jpeg', 0.92);
}
// The valley as a picture, north up: held ground green, the parcels for sale gold. With no parcel named: the catalog's map, each offer with its number. With one named: a small picture of where it lies.
function landMap(hi) {
  const big = !hi, y = z => LZ - z, box = (r, fill, sw) => '<rect x="' + (r.x0 + 0.25) + '" y="' + (y(r.z1) + 0.25) + '" width="' + (r.x1 - r.x0 - 0.5) + '" height="' + (r.z1 - r.z0 - 0.5) + '" rx="0.5" fill="' + fill + '"' + (big ? ' fill-opacity=".5"' : '') + ' stroke="#2b2115" stroke-width="' + sw + '"/>';
  let s = '<svg class="' + (big ? 'map' : 'ic') + '" viewBox="0 0 ' + LX + ' ' + LZ + '">' + (big ? '<image href="' + relief() + '" width="' + LX + '" height="' + LZ + '" preserveAspectRatio="none"/>' : ''), d = '';
  for (const r of S.land) s += box(r, '#8aa35a', 0.2);
  for (const o of big ? S.offers : [hi]) s += box(o, '#f7c948', big ? 0.35 : 0.8);
  if (!big) for (let x = 0; x <= LX; x += 2) d += (x ? 'L' : 'M') + x + ' ' + y(creekZ(x)).toFixed(1);
  if (!big) s += '<path d="' + d + '" fill="none" stroke="#3f7f8c" stroke-width="2.4" stroke-linecap="round" opacity=".85"/>';
  if (big) {
    for (const o of S.offers) { const f = Math.min(4, 0.55 * Math.min(o.x1 - o.x0, o.z1 - o.z0)); s += '<text x="' + (o.x0 + o.x1) / 2 + '" y="' + (y((o.z0 + o.z1) / 2) + f * 0.36) + '" text-anchor="middle" font-size="' + f + '" font-weight="700" fill="#2b2115">' + o.n + '</text>'; }
    if (SL.on) s += '<rect x="' + (SL.x - 1) + '" y="' + (y(SL.z) - 1) + '" width="2" height="2" fill="#2b2115"/>';
    { const q = S.season > 2 && bestGoal(); if (q) s += '<path d="M' + Array.from({ length: 10 }, (_, k) => { const r = k % 2 ? 1 : 2.4, a = k * Math.PI / 5; return (q.f.x + r * Math.sin(a)).toFixed(2) + ' ' + (y(q.f.z) - r * Math.cos(a)).toFixed(2); }).join('L') + 'Z" fill="#f4c430" stroke="#2b2115" stroke-width=".4" stroke-linejoin="round"/>'; }
    s += '<circle cx="' + ME.x.toFixed(1) + '" cy="' + y(ME.z).toFixed(1) + '" r="1" fill="#b5412f" stroke="#efe2c4" stroke-width="0.3"/>';
  }
  return s + '</svg>';
}
const landed = () => { LINE.splice(0, 99, ...LINE.filter(q => !/ is here</.test(q.msg))); const v = VEHS.at(-1), q = PL.veh || PL; toast('<b>Your ' + v.name + ' is here</b>, ' + wayTo(v.x - q.x, v.z - q.z) + '. ' + (v.float ? '' : 'Walk up to it and press <kbd>E</kbd>.'), 5000, 1, 1); };
// One purchase from the catalog, or one turn at the bank. False if the books do not allow it: a guest's catalog can be a moment behind them.
function buy(k) {
  if (k === 'borrow' || k === 'repay' || k === 'repayall') {
    const amt = k === 'borrow' ? Math.min(LOAN_STEP, creditFor(S.season) - S.loan) : -Math.min(k === 'repay' ? LOAN_STEP : S.loan, S.loan, S.cash);
    if (k === 'borrow' ? amt < 1 : amt > -0.005 || (k === 'repayall' && S.cash < S.loan)) return false;
    S.loan += amt; S.cash += amt; if (S.loan < 1) { S.cash -= S.loan; S.loan = 0; } sfx('buy'); return true;
  }
  if (k === 'deed') { if (S.deed || S.cash < DEED || S.loan > 0) return false; S.cash -= DEED; S.deed = true; sfx('nugget'); return true; }
  if (k.startsWith('m:')) { // a machine: one more on the claim
    const m = MACH_OF(k.slice(2)); if (!m || S.cash < m.c || S.fleet.length >= FLEET_MAX) return false;
    S.cash -= m.c; S.spent += m.c; S.fleet.push(m.id); sfx('buy'); applyUpgrades(); landed(); return true;
  }
  if (k.startsWith('b:')) { if (!giveBack(k.slice(2))) return false; sfx('buy'); return true; }
  if (k.startsWith('r:')) { // a machine of the store's, for as long as you pay for it. The first pay day is paid on the spot
    const m = MACH_OF(k.slice(2)); if (!m || !rents() || S.cash < rentOf(m) || S.fleet.length >= FLEET_MAX) return false;
    S.cash -= rentOf(m); S.rent[m.id] = (S.rent[m.id] || 0) + 1; S.fleet.push(m.id); sfx('buy'); applyUpgrades(); landed(); return true;
  }
  if (k.startsWith('s:')) { // a machine sold back, at half its price: what it counts for in the outfit anyway. What it carried stays on the claim.
    const g = CAT.find(c => c.many && c.k === k.slice(2));
    if (g) { // a pump or a belt: one not set down, or else the last bought
      if (!S.up[g.k]) return false; const n = g.many.findIndex(p => !p.on), [q] = g.many.splice(n < 0 ? g.many.length - 1 : n, 1); if (q.load) spill(q.x, q.z, q.load);
      for (const p of PLAYERS) p.placing = null; S.up[g.k]--; S.cash += g.tiers[1].c / 2; S.spent = Math.max(0, S.spent - g.tiers[1].c); sfx('buy'); return true;
    }
    const m = MACH_OF(k.slice(2)), mine = m ? VEHS.filter(v => v.mid === m.id) : []; if (mine.length <= (m && S.rent[m.id] || 0)) return false;
    const v = mine.find(q => !driverOf(q)) || mine[0]; spill(v.x, v.z, v.load);
    removeVeh(v); S.fleet.splice(S.fleet.indexOf(m.id), 1); S.cash += m.c / 2; S.spent = Math.max(0, S.spent - m.c); sfx('buy'); return true;
  }
  if (k.startsWith('p:')) { // a parcel of ground, by its number: one of those surveyed and for sale
    const o = /^p:\d{1,4}$/.test(k) && S.offers.find(q => q.n === +k.slice(2)); if (!o || S.cash < o.c) return false;
    S.cash -= o.c; S.spent += o.c; S.offers = S.offers.filter(q => q !== o); S.land.push(o); stake(); sfx('buy'); return true;
  }
  const [ck, ns] = k.split(':'), n = +ns, cat = CAT.find(c => c.k === ck), t = !cat ? null : cat.many ? n === 1 && S.up[ck] < MANY && cat.tiers[1] : Number.isInteger(n) && n > S.up[ck] && cat.tiers[n]; // a line of gear: any step above the one owned, or one more of what there can be many of
  const c = !t ? 0 : cat.many ? t.c : stepCost(cat, n); if (!t || S.cash < c || cat.req && !cat.req()) return false;
  S.cash -= c; S.spent += c; S.up[ck] = cat.many ? S.up[ck] + 1 : n; sfx('buy'); applyUpgrades(); return true;
}
function showRetire() {
  const e = estate(), score = Math.round(e - RETIRE), best = bestScore();
  S.mode = 'over'; sfx('nugget');
  try { localStorage.removeItem(SAVE_KEY); if (score > best) localStorage.setItem(BEST_KEY, score); } catch (err) {}
  let h = '<h1>Retired.</h1><p class="sub">' + S.season + ' year' + (S.season > 1 ? 's' : '') + ' on the creek and ' + ozs(S.stats.career) + ' of gold out of the ground.</p><table class="ledger">' + row('Cash in the bank', money(S.cash)) + row('The outfit, sold at half price', money(gearValue()));
  if (S.deed) h += row('The deed, sold', money(DEED));
  if (S.loan > 0) h += row('The bank, paid off', '<span class="neg">' + money(-S.loan) + '</span>');
  h += row('What you leave with', money(e)) + row('Enough to live on', '<span class="neg">' + money(-RETIRE) + '</span>') + row('Final score', money(score), 'tot') + '</table>';
  h += '<p class="sub">' + (score > best ? (best ? 'Your best yet. The old mark was ' + money(best) + '.' : 'That is the mark to beat.') : 'Your best is still ' + money(best) + '.') + '</p><div class="btns"><button class="btn" id="mA">Stake a new claim</button></div>';
  showModal(h, true); $('mA').onclick = () => location.reload();
}
// The keys, a card for each place they count in: a heading, whose picture it bears, the keys, and what you must own before the card or a key has a use.
const FLOOR = ['G', 'hold the floor: the bucket cuts no deeper than the ground it is over now, and the wheel moves the floor'], GRADE = ['G', 'hold the edge to a grade: level, a ramp down from where you are, a ramp up, and off. The wheel moves it up and down'];
const HELP = [
  ['On foot', '', [['W A S D', 'walk'], ['Mouse', 'aims the shovel'], ['Left click', 'dig'], ['Right click', 'pour out what you carry'], ['F', 'scoop up loose dirt'], ['Q', 'prospect the ground here'], ['E', 'pan at the water, or climb into a machine'], ['H', 'hop between the sluice and your diggings', () => S.up.sluice], ['K', 'set a charge on a three-second fuse', () => S.up.powder]]],
  ['In any machine', '', [['W S', 'drive'], ['A D', 'turn'], ['H', 'hire a driver. In an excavator with a sample to dig, the driver goes there and digs. Else show the work once, a trip or one bucket, and press H again. A second truck beside a running trip takes the same trip: press H twice', () => S.fleet.some(id => CREWED[MACH_OF(id).kind])], ['R', 'recover it to firm ground when it is stuck'], ['E', 'get out']], () => S.fleet.length],
  ['The view', '', [['Z X', 'turn it'], ['Wheel', 'zoom, with Shift held in a dozer'], ['C', 'see through ground that hides you, on or off'], ['B', 'supply catalog'], ['Esc', 'this page. The game waits', () => !NET.role], ['Esc', 'this page. The game goes on meanwhile', () => NET.role]]],
  ['Wash plant', 'sluice', [['T', 'move the sluice: the wheel turns it, a click sets it down'], ['P', 'move the pump, the same way', () => S.up.pump], ['V', 'set down or move a conveyor belt, the same way', () => S.up.belt]], () => S.up.sluice],
  ['The county', '', [['Sign', 'an optional job on your ground, paid the moment it is done: red − is to be cut, blue + to be filled, a green dot is right. The county keeps that ground and builds on it'], ['E', 'at the assay office: sell the gold in the poke for cash in hand', () => S.built.some(b => b.b === 'assay office')]]],
  ...Object.entries({
    ex: [['Left click', 'dig. In an empty bucket it lifts a boulder'], ['Right click', 'dump'], FLOOR, ['F', 'hold to lower the blade of the mini and push. The wheel sets how low', () => S.fleet.includes('mini')], ['Q', 'swap the bucket for the rock breaker', () => S.up.breaker]],
    truck: [['Left click', 'tip the bed']],
    dozer: [['Left click', 'drop the blade to cut'], ['Right click', 'raise it to spread'], ['Wheel', 'the height it rides at. Backing up smooths'], GRADE, ['Q', 'drop the ripper', () => S.up.ripper]],
    loader: [['Left click', 'lower the bucket to scoop loose dirt'], ['Right click', 'lift and tip it']],
    scraper: [['Left click', 'shave the ground into the bowl as you drive'], ['Right click', 'lay it in a strip'], GRADE],
    drag: [['Left click', 'hold to drop the bucket and pull it in, then swing'], ['Right click', 'let the dirt go'], FLOOR],
    mon: [['Mouse', 'aims the nozzle'], ['Left click', 'throw the jet']],
    dredge: [['Left click', 'run the bucket ladder']] }).map(([k, rows]) => [KIND[k].name, k, rows, () => owns(k)])];
const keyTable = () => '<div class="keys">' + HELP.filter(c => !c[3] || c[3]()).map(([n, pic, rows]) => '<div class="card"><div class="row">' + '<h3>' + n + '</h3>' + (pic ? icon(pic, pic === 'sluice' ? Math.max(1, S.up.sluice) : 0) : '') + '</div>' + rows.filter(r => !r[2] || r[2]()).map(r => '<div class="k"><span>' + (r[0] === 'Sign' ? '<b>Sign</b>' : (/^[A-Z] /.test(r[0]) ? r[0].split(' ') : [r[0]]).map(q => '<kbd>' + q + '</kbd>').join('')) + '</span><span>' + r[1] + '</span></div>').join('') + '</div>').join('') + '</div>';
function showHelp() {
  if (S.mode !== 'play') return; S.mode = 'help'; const skip = payLeft();
  showModal('<div class="row" style="align-items:center"><h2>How a year goes</h2><button class="btn" id="mA">Back to work</button></div><p><b>Prospect</b> to find rich ground. <b>Dig</b> it. <b>Haul</b> it to water. <b>Wash</b> it for gold, with a pan at the creek or in the hopper of a sluice. Every few minutes is a pay day: the gold is sold, and the lease, the bank and the drivers are paid. In winter the sluice is frozen. Dig on, and pile up pay dirt for spring.</p><div class="btns" id="mB"><label><b>Sound</b><input type="range" id="mV" min="0" max="1" step="0.05" value="' + loud + '"></label><button class="btn ghost" id="mI">' + (NET.role ? 'Copy the join link' : 'Invite miners') + '</button>' + (NET.role === 'guest' ? '' : '<button class="btn ghost" id="mE">' + (S.win > 0 ? 'Sleep until spring' : 'Skip to freeze-up') + '</button><button class="btn ghost" id="mG">Give up this claim</button>') + '</div>' + '<p id="mJ"' + (NET.role ? '' : ' hidden') + '><b>Up to four work one claim.</b> ' + (NET.role ? 'Send the others this link: <input id="mL" readonly style="width:100%;margin-top:4px" value="' + joinLink() + '">' : 'Name the room, or leave it blank for a random one: <input id="mR" maxlength="32" placeholder="room name" style="width:16em">') + '</p>' + keyTable() + '<p class="sub">Each machine you buy adds its card here. Its keys also stand at the corner of the screen while you sit in it.</p>');
  $('mA').onclick = () => { hideModal(); S.mode = 'play'; };
  $('mV').oninput = () => setLoud(+$('mV').value); $('mV').onchange = () => SFX.gold(8); // a note to judge it by
  $('mI').onclick = () => {
    if (!NET.role && $('mJ').hidden) { $('mJ').hidden = false; $('mI').textContent = 'Open the room'; $('mR').focus(); $('mR').onkeydown = e => { if (e.key === 'Enter') $('mI').click(); }; return; }
    if (!NET.role) { NET.room = roomName($('mR').value); netOpen(); hideModal(); S.mode = 'play'; return; } // this browser hosts from here on; the toast gives the link
    $('mL').select(); const ok = () => { $('mI').textContent = 'Copied'; }; // a page served over plain http on a LAN has no clipboard: the link stands selected to copy by hand
    const byHand = () => { try { if (document.execCommand('copy')) ok(); } catch (e) {} };
    if (navigator.clipboard) navigator.clipboard.writeText(joinLink()).then(ok, byHand); else byHand();
  };
  if ($('mE')) $('mE').onclick = () => { if ($('mE').dataset.sure) { hideModal(); S.mode = 'play'; skipOn(); } else { $('mE').dataset.sure = 1; $('mE').textContent = 'Sure? Nobody works, and ' + skip + ' pay day' + (skip > 1 ? 's fall' : ' falls') + ' due'; } };
  if ($('mG')) $('mG').onclick = () => { if ($('mG').dataset.sure) { S.mode = 'over'; try { localStorage.removeItem(SAVE_KEY); } catch (e) {} location.reload(); } else { $('mG').dataset.sure = 1; $('mG').textContent = 'Sure? This claim is gone for good'; } };
}
function diorama(on) { // what stands behind the title: the outfit of a first season, set up on the claim that comes next. Gone again before the game begins
  S.fleet = on ? ['mini', 'truck'] : []; S.up.sluice = on ? 1 : 0; applyUpgrades(); PL.set = false; S.time = 0; if (!on || !layOut()) return;
  const t = firstRig('truck'); t.load.v = 0.8 * t.cap; t.load.s = 0.5 * t.load.v; t.heap = 0;
}
function showTitle() {
  const sv = hasSave(); diorama(true);
  showModal('<p class="lbl" style="color:#8a6d2f">A gold mining company</p><h1>PAYSTREAK</h1><p style="font-size:16px;max-width:60ch">Dig up the gold, wash it out, and keep the outfit paid through summer and winter. What is left over buys bigger iron. Build the outfit up to <b>' + money(RETIRE) + '</b> and you can retire: every dollar past that is your score.' + (bestScore() ? ' Best so far: <b>' + money(bestScore()) + '</b>.' : '') + '</p>' + '<div class="btns">' + (sv ? '<button class="btn" id="mC">Continue</button><button class="btn ghost" id="mA">New claim</button>' : '<button class="btn" id="mA">Stake the claim</button>') + '</div>', true);
  $('mA').onclick = () => { audioInit(); boot(false); };
  if (sv) $('mC').onclick = () => { audioInit(); boot(true); };
}
let booted = false;
function boot(cont) {
  if (booted) return; booted = true; diorama(false); if (QS.has('host')) netOpen();
  const fresh = !(cont && load());
  applyUpgrades(); if (!fresh) parkFleet(S.at); recallCrew(S.crew); if (fresh) { if (!testing) grubstake(); showOffer(); } else startSeason(S.t > 0 || S.win > 0);
}
function showOffer() { // the claim, what stands on it, and what has to come out of it
  const k = claim(), it = (ic, n, d) => '<div class="item">' + ic + '<div><b>' + n + '</b><div class="sub">' + d + '</div></div></div>', due = dues();
  showModal('<p class="lbl" style="color:#8a6d2f">Your claim</p><h2>' + k.n + '</h2><p>' + 'The bank has lent you <b>' + money(S.loan) + '</b> for an outfit. It stands on the claim, beside the first gold.' + '</p><div class="items start">'
    + it(icon('ex', 0), MACH_OF('mini').n, 'digs the dirt that holds the gold') + it(icon('truck', 0), MACH_OF('truck').n, 'hauls it to the water') + it(icon('sluice', 1), CAT.find(c => c.k === 'sluice').tiers[1].n, 'washes it and keeps the gold') + '</div>'
    + '<p>The first <b>pay day</b> comes in ' + Math.round(payIn() / 60) + ' minutes, and then one every ' + PAY / 60 + ' minutes. It takes <b>' + money(due) + '</b>: ' + money(loanDue()) + ' for the bank and ' + money(leaseNow()) + ' for the lease, and the wages on top. The creek freezes in ' + Math.round(SEASON_LEN / 60) + ' minutes, and work goes on through the winter.</p>'
    + '<div class="btns"><button class="btn" id="mA">Go to work</button></div>', true);
  $('mA').onclick = () => startSeason();
}

// ---------- HUD

// ---------- the first season. The bank has lent the money and the outfit stands beside the starter pay. One thing to do at a time, with an arrow to it. S.step: which, 0 when they are done.
const STEPS = ['', 'Climb into the excavator', 'Load the truck', 'Put a driver on the excavator', 'Tip the load in the hopper', 'Put a driver on the truck', 'Wash out what the first pay day takes'];
const STEP_YD = 18; // yards in the truck that will do for the first trip
function grubstake() { S.loan = S.cash = creditFor(1); for (const k of ['m:mini', 'm:truck', 'sluice:1']) buy(k); if (!layOut()) return; S.step = 1; const L = LENS[0], lost = a => { let n = 0; for (let k = 0; k < 25; k++) { const x = L.x + k % 5 - 2, z = L.z + (k / 5 | 0) - 2; if (masked([x, groundAt(x, z), z], camBasis(a).toCam)) n++; } return n; }, a = cam.yawT; if (!testing && lost(a) > lost(a - Math.PI / 2) + 2) cam.yawT = a - Math.PI / 2; } // the first view is a quarter turn round where the digger would stand in front of the gold
// Set the first digger and the first truck down at the starter pay: the truck with its tail to the hopper, so it only has to back up, and the digger where it reaches both, on the side where it does not stand in front of the gold. Boulders and trees on the way are gone.
function layOut() {
  const e = VEHS.find(v => v.kind === 'ex'), t = VEHS.find(v => v.kind === 'truck'), L = LENS[0]; if (!e || !t || !SL.on) return false;
  const a = Math.atan2(L.z - SL.z, L.x - SL.x), c = Math.cos(a), s = Math.sin(a), at = (f, r) => [L.x + c * f - s * r, L.z + s * f + c * r], fit = r => { const [x, z] = at(-1.5, r); return x > 2 && z > 2 && x < LX - 2 && z < LZ - 2 ? -tilt(pose(x, z, Math.atan2(L.z - z, L.x - x), e.hl, e.hw)) - (wat[nearI(x, z)] > 0.05 ? 5 : 0) - 0.02 * ((x - L.x) * Math.cos(cam.yawT) + (z - L.z) * Math.sin(cam.yawT)) : -99; }, r = fit(3.2) >= fit(-3.2) ? 3.2 : -3.2;
  const put = (v, [x, z], yaw) => { v.x = x; v.z = z; v.yaw = yaw; v.y = pose(x, z, yaw, v.hl, v.hw).y; v.home = [x, z]; if (v.cab !== undefined) v.cab = yaw; }, [ex, ez] = at(-1.5, r);
  put(t, at(-5.2, 0), a); put(e, [ex, ez], Math.atan2(L.z - ez, L.x - ex));
  const len = Math.hypot(L.x - SL.x, L.z - SL.z); const inWay = (q, r) => { const f = (q.x - SL.x) * c + (q.z - SL.z) * s, w = Math.abs((q.z - SL.z) * c - (q.x - SL.x) * s); return f > -3 && f < len + 4 && w < 2.6 + r || Math.hypot(q.x - ex, q.z - ez) < 4 + r; }; for (const q of STONES) if (inWay(q, q.r)) q.r = 0; for (const q of TREES) if (q.in && inWay(q, 0)) { q.t = 9; trod[nearI(q.x, q.z)] ||= 1; }
  const [px, pz] = at(-2.6, r * 1.75); PL.x = px; PL.z = pz; PL.y = groundAt(px, pz); PL.set = true; return true;
}
const firstRig = k => VEHS.reduce((b, v) => v.kind === k && (!b || v.tier > b.tier) ? v : b, undefined);
function tickStep() { // on to the next step when the last is done, or when the miner has gone past it another way
  const e = firstRig('ex'), t = firstRig('truck'); if (!e || !t || !S.up.sluice || S.season > 1) { S.step = 0; return; }
  const fed = S.tail > 3 || HOP.v > 5 * YDV, done = [0, PLAYERS.some(p => p.veh === e) || e.hand || fed, t.load.v >= STEP_YD * YDV || fed, e.hand || fed, fed, t.hand || S.tail > 60, yearGold() >= dues()];
  if (S.step === 4 && !fed && t.load.v < 2 * YDV && !e.hand) S.step = 2; // tipped out somewhere else
  while (S.step && done[S.step]) { if (++S.step > 6) { S.step = 0; toast('<b>The first pay day is covered.</b> What you wash from here on is yours: more machines, more ground, or money for the winter, when no gold comes in.', 8000, 1); } sfx('nugget'); }
}
// Moving on: the first two seasons, when a yard pays less than the drivers cost or nobody digs. It points only at what a miner can see: the best sample still in the ground, or else specks nobody has sampled.
const WORTH = 15, SET = v => 4.2 * (v.s || 0.85), BESIDE = v => 5.6 * Math.max(1, v.s || 1); // dollars a foot worth a move; how near a digger stands to its pay, and to its truck: a long arm reaches farther
let next = null, nextT = -9, nextE = null, stay = 0; // stay: what the place still promises where a crew is at work
// What a sample still promises: the dollars a crew can clear there after wages, digging down band by band through its core. The hole gets wider as it gets deeper, and one deeper than 2 m must not break into the creek (wall). No driver digs under water, and a move takes a while.
// The digger the guide speaks of: the one you sit in, else one that stands idle and has a truck or the hopper to dig for (and it stays with that one), else the one with the poorest dirt. In the first steps there is only the first. truckOf: the truck that goes with it
const waste = v => v.crew && v.crew.waste || 0, lead = () => { const A = VEHS.filter(v => v.kind === 'ex'); if (A.length < 2 || S.step && S.step < 6) return A[0]; if (A.includes(PL.veh)) return PL.veh; const on = A.filter(v => v.on > 0), idle = on.length ? A.filter(v => !(v.on > 0) && (atHop(v) || mates(v).length)) : A; return idle.includes(nextE) ? nextE : idle.length ? idle.reduce((a, b) => b.tier > a.tier ? b : a) : on.reduce((a, b) => waste(b) > waste(a) ? b : a); };
const truckOf = e => PL.veh && PL.veh.kind === 'truck' ? PL.veh : e && mates(e)[0] || firstRig('truck');
const digPace = yd => 0.4 * Math.min(3, yd / 6), CREW = () => digPace((lead() || { cap: 6 * YDV }).cap / YDV), MOVE = 75; // yards a second an excavator and a truck bring in, and the seconds it takes to set them up in a new place
const RING8 = Array.from({ length: 8 }, (_, k) => [2 * Math.cos(k * Math.PI / 4), 2 * Math.sin(k * Math.PI / 4)]);
// How many times as long a yard of frozen cover takes at a place with the best excavator on the claim. Measured with a hired mini: 8 yards a minute through 0.8 m of it, 21 with Tiger Teeth, 41 after one charge of powder. A thin cover breaks from below.
const frostAt = i => { if (kind[i] !== 1 || S.up.powder) return 1; const F = Math.max(EX_BASE[0].f * YDV * FORCE[S.up.force], ...VEHS.map(v => v.kind === 'ex' ? v.force : 0)); return 1 + (Math.max(1, 4 * (EX_BASE[0].f * YDV / F) ** 2) - 1) * Math.min(1, dF[i] / 0.8) ** 2; };
const icy = f => kind[nearI(f.x, f.z)] === 1 && depthOf(nearI(f.x, f.z)) < Math.min(0.3, dF[nearI(f.x, f.z)] - 0.1); // the cover at a sample is still whole. A charge a step beside it counts
const rimOver = f => Number.isFinite(f.y) ? Math.max(0, 2 * (RING8.map(([x, z]) => hgt[nearI(clamp(f.x + 1.75 * x, 1, LX - 1), clamp(f.z + 1.75 * z, 1, LZ - 1))]).sort((a, b) => a - b)[2] - f.y)) : 0; // half metres from a sample up to the ground round it, where the digger stands: some at the bottom of an old pit, none where it can stand lower on one side
function holeAt(f, arm, pump, most, creek, thaw) { // thaw: as if powder had opened the frozen cover. // arm: how far down the digger works, half metres. pump: water does not stop it. most: the yards there is time for. creek: nor does the creek. Gives the dollars, how far down the best hole goes, and its yards
  const i = nearI(f.x, f.z), down = sunkAt(f), dry = pump ? 99 : dryTo(f), a = Math.max(0, Math.round(down * 2)), c = f.w && f.w.length ? f.w : Array.isArray(f.s) && f.s.length ? f.s : Array.isArray(f.c) && f.c.length ? f.c : Array(5).fill(f.v); let b = 0, at = 0, m = 0; const y0 = Number.isFinite(f.y) ? orig[i] - f.y : 0, wall = creek ? 99 : Math.min(wallTo(f) - 2 * Math.max(0, y0), arm - rimOver(f)), ring = RING8.map(([x, z]) => { const j = nearI(clamp(f.x + x, 1, LX - 1), clamp(f.z + z, 1, LZ - 1)); return 2 * (broke(j, depthOf(j)) - y0); }), slow = thaw ? 1 : frostAt(i), ice = slow > 1 ? 2 * dF[i] : 0, left = k => ring.reduce((s, d) => s + (d <= k + 0.6 ? 1 : 0), 0) / 8; // left: how much of a band an older hole beside it has not taken yet
  for (let n = a + 1; n <= Math.min(arm, dry, wall, c.length); n++) { let yd = 0, g = 0; for (let k = a; k < n; k++) { const y = 2.5 * (2.6 + 0.3 * (n - k - 0.5)) ** 2 * left(k); yd += y * (1 + (slow - 1) * clamp(ice - k, 0, 1)); g += y * c[k]; } const w = (g / 1.225 * REC.sluice * saleMult() - 3 * yd) * (yd > most ? Math.min(0.5, most / yd) : 1); if (w > b) { b = w; at = n; m = yd; } } // 3: wages a yard. What freeze-up cuts short is half done, and waits for next season
  return [b, at, m];
}
const wallTo = f => { const d = Math.abs(f.z - creekZ(f.x)); return Math.max(d < 3.5 ? 2 : 4, (d - 5) / 0.3); }, /* a hole deeper than that in the creek or beside it takes the water away from the sluice */ dryTo = f => 2 * ((Number.isFinite(f.y) ? f.y : orig[nearI(f.x, f.z)]) - WT[(nearI(f.x, f.z) / VZ) | 0] + FLOOD), armOf = v => Math.round(2 * DEEP(v)); // half metres under a sample to where water stops a bucket, and that a driver of v digs down
const promise = (f, here) => holeAt(f, armOf(lead() || { s: 0.85 }), S.up.pump, CREW() * (AHEAD - (here ? 0 : MOVE)))[0];
// A sample as a goal: what a season's work clears there with the gear on the claim (now), what is there to be had at all (all) down to how many half metres (n), and what that takes (need).
const reach = () => owns('drag') ? 8 : Math.max(5, ...VEHS.filter(v => v.kind === 'ex').map(armOf)), aPart = s => (/^[AEIOU]/.test(s) ? 'an ' : 'a ') + s, pumpC = () => CAT.find(c => c.k === 'pump').tiers[1].c;
function goalAt(f) {
  const arm = reach(), wade = owns('drag'), pump = S.up.pump || wade, now = holeAt(f, arm, pump, (wade ? 1.2 : CREW()) * SEASON_LEN, wade)[0], [all, n] = holeAt(f, 8, 1, 400, 1, 1), need = [], up = wade ? 0 : rimOver(f), o = own[nearI(f.x, f.z)] ? null : S.offers.find(q => q === lotAt(f.x, f.z));
  if (o) need.push('lot ' + o.n); if (icy(f) && frostAt(nearI(f.x, f.z)) > 1.5) need.push('a Powder Magazine'); if (!S.up.breaker && !S.up.powder && Array.isArray(f.s) && f.s.some((v, k) => k < n && k >= Math.round(2 * sunkAt(f)) && f.c[k] > v + 1)) need.push('a Rock Breaker'); if (n > wallTo(f) && !wade) need.push('a Dragline'); else { if (n > dryTo(f) && !pump) need.push('a Trash Pump'); if (n + up > arm) need.push(aPart((MACH.find(m => m.kind === 'ex' && armOf(EX_BASE[m.tier]) >= n + up) || MACH_OF('drag')).n)); }
  return { f, now, all, n, need, arm, wet: dryTo(f), open: own[nearI(f.x, f.z)] || !!o };
}
let bestT = -9, bestQ = null, goalF = null, goalT = -9, goalQ = null; // the goals shown at a flag and in the hint line, reckoned once a second or two
const goals = () => S.flags.map(goalAt).filter(q => q.open && q.all > 600).sort((a, b) => b.now - a.now || b.all - a.all).filter((q, k, A) => !A.slice(0, k).some(p => Math.hypot(p.f.x - q.f.x, p.f.z - q.f.z) < 5)); // two flags in one pit are one hole
const bestGoal = () => goals()[0], about = v => 'about ' + money(Math.round(v / 100) * 100), deepSeen = () => S.flags.some(f => f.r);
// The gear that would open the most ground on the books for its price. All the holes count, for a machine works in every one of them.
const DRAG_PACE = 0.4, washPace = (lv, crush) => lv ? crush || lv > 2 ? FEED[lv] : 1 / (0.7 / FEED[lv] + 0.3 / ROCK_FEED) : 0.1; // yards a second. Without a crusher three yards in ten are rock
const crews = () => S.fleet.reduce((s, id) => { const m = MACH_OF(id); return s + (m.kind === 'ex' ? digPace(EX_BASE[m.tier].cap * BUCKET[S.up.bucket]) : m.kind === 'drag' ? DRAG_PACE : 0); }, 0); // all the diggers on the claim, yards a second
function seasonOf(A, arm, pump, wade, pace, one = pace) { // what the crews clear in a whole season, from the best hole to the next, with the moves between them. one: the yards a second of a single crew, for the others dig on while it moves
  let left = pace * SEASON_LEN, s = 0; for (const f of A.map(f => [f, holeAt(f, arm, pump, left, wade)[0]]).sort((a, b) => b[1] - a[1]).map(q => q[0])) { if (left < 20) break; const [v, , yd] = holeAt(f, arm, pump, left, wade); s += v; left -= yd + Math.min(pace, one) * MOVE; } return s;
}
function bestGear() {
  const A = goals().filter(q => own[nearI(q.f.x, q.f.z)]).map(q => q.f), wade = owns('drag'), lv = S.up.sluice, cost = (k, n) => stepCost(CAT.find(c => c.k === k), n), rent = m => rents() ? rentOf(m) : 1e9, wash = [], K = [];
  const cr = !S.up.crush && lv < 3 && ['a Jaw Crusher', cost('crush', 1)], pl = lv < 2 && ['a Wash Plant', cost('sluice', 2)]; wash.push([[], lv, S.up.crush]); if (cr && lv) wash.push([[cr], lv, 1]); if (pl) wash.push([[pl], 2, S.up.crush]); if (cr && pl) wash.push([[pl, cr], 2, 1]);
  const one = wade ? DRAG_PACE : CREW(), all = crews(), few = m => ['another ' + m.n, m.c, rent(m)], D = [[[], reach(), wade, all, one], [[few(MACH_OF('mini')), few(MACH_OF('truck'))], reach(), wade, all + digPace(EX_BASE[0].cap * BUCKET[S.up.bucket]), one], ...MACH.filter(m => m.kind === 'ex' && armOf(EX_BASE[m.tier]) > reach()).map(m => [[[aPart(m.n), m.c, rent(m)]], armOf(EX_BASE[m.tier]), 0, digPace(EX_BASE[m.tier].cap * BUCKET[S.up.bucket])])]; if (!wade) D.push([[['a Dragline', MACH_OF('drag').c, rent(MACH_OF('drag'))]], 8, 1, DRAG_PACE]);
  const was = seasonOf(A, D[0][1], S.up.pump || wade, wade, Math.min(all, washPace(lv, S.up.crush)), one);
  for (const [d, arm, w, dig, one] of D) for (const p of S.up.pump || w ? [[]] : [[], [['a Trash Pump', pumpC()]]]) for (const [q, sl, crush] of wash) { const buy = [...q, ...p, ...d]; if (buy.length) K.push({ buy, was, now: seasonOf(A, arm, S.up.pump || w || p.length, w, Math.min(dig, washPace(sl, crush)), one), c: buy.reduce((s, q) => s + (q[2] ? Math.min(0.7 * q[1], 6 * q[2]) : 0.35 * q[1]), 0), pay: buy.reduce((s, q) => s + Math.min(q[1], q[2] || 1e9), 0) }); }
  return K.filter(k => k.now - was > k.c + 500).sort((a, b) => (b.pay < purse()) - (a.pay < purse()) || b.now - b.c - a.now + a.c)[0]; // what the miner can pay for comes first. A machine sells back at half, or is rented, six pay days a summer. The rest lasts, and three seasons share its price
}
function boneNote() { // in the catalog from season 2, until the animal is whole
  const n = bits(S.mam.got); return S.season < 2 || S.step && S.step < 6 || n === 5 ? '' : n ? '<b>The mammoth:</b> ' + n + ' of 5 pieces stand by your tent. The rest lie near where you found the first, and each pays ' + money(BONE_PAY) + '.' : '<b>A trapper found the tooth of a mammoth on your first tract.</b> The rest must lie there in five pieces, three to six feet down. The museum pays ' + money(BONE_PAY) + ' for each and ' + money(BONE_ALL) + ' more for the whole animal. A sample (<kbd>Q</kbd>) shows how near a piece is.';
}
function iceNote() { // in the catalog of season two, until something on the claim gets through frozen ground: what the grey ground is, which lot has the most of it, and what opens it
  if (S.season !== 2 || S.up.powder || S.up.force || !S.fleet.length) return ''; const frost = o => { const m = lotInfo(o).mix.find(q => q[1].k === 'frost'); return m ? m[0] : 0; }, o = S.offers.filter(q => frost(q) * lotInfo(q).area > 30 && q.c + stepCost(CAT.find(k => k.k === 'powder'), 1) <= afford(1000)).sort((a, b) => frost(b) * lotInfo(b).area / (b.c + 500) - frost(a) * lotInfo(a).area / (a.c + 500))[0]; if (!o) return '';
  const c = (k, n) => money(stepCost(CAT.find(q => q.k === k), n)); return '<b>The grey, cracked ground is frozen</b>, and steady pay lies under nearly all of it. Lot ' + o.n + ', for ' + money(o.c) + ', has ' + Math.round(frost(o) * lotInfo(o).area) + ' m² of it. A small excavator only scratches it. A <b>Powder Magazine</b> (' + c('powder', 1) + ') opens it with one charge a hole, and <b>Tiger Teeth</b> (' + c('force', 1) + ') bite through where it is thin.';
}
const landNote = () => { nextT = -9; const P = nextPay(); return S.season < 2 || !S.fleet.length || !S.offers.length || P && !P.lot ? '' : '<b>There is nothing left to try on your ground.</b> Keep money back for a lot before you buy gear. They start at ' + cheapLot() + '.'; };
const lotsDear = () => S.offers.length && S.offers.every(o => o.c > gamble(1000)), cheapLot = () => money(Math.min(...S.offers.map(o => o.c)));
let dryT = -9, dryS = '';
function dryNote() { // nothing left to try: what still pays. There is always something
  if (Math.abs(S.time - dryT) < 2) return dryS; dryT = S.time; const j = S.job, q = PL.veh || PL; return dryS = 'No more specks show on your ground' + (lotsDear() ? ', and the lots for sale, from ' + cheapLot() + ', cost more than you can pay back.' : ' or on the lots for sale.') + (j ? ' The county pays <b>' + money(j.pay) + '</b> for a job, <b>' + wayTo((j.x0 + j.x1) / 2 - q.x, (j.z0 + j.z1) / 2 - q.z) + '</b>: ' + jobName(j).toLowerCase() + '.' : '') + ' ' + (goalNote(1) || 'A detector or a drill finds what lies deeper.') + ' The catalog is <kbd>B</kbd>.';
}
function goalNote(dry) { // dry: in the season, for a miner with nothing left to dig. Else in the winter catalog: what the samples promise, and the gear that opens more of it. While nobody has looked at the bedrock, that comes first
  if (S.season < (dry ? 2 : 3) || !S.fleet.length) return ''; if (!deepSeen()) return '<b>Nobody has looked at your bedrock yet.</b> It lies 10 to 13 feet down, and most of the gold of this valley lies on it. ' + (S.up.discover < 2 ? 'A <b>Core Drill</b> shows what a hole there would pay, for ' + money(stepCost(CAT.find(c => c.k === 'discover'), 2)) + '.' : 'Drill at the specks, and between them.');
  const G = goals().filter(q => own[nearI(q.f.x, q.f.z)]), k = bestGear(), n = G.filter(q => q.now > 600).length, now = G.reduce((s, q) => s + q.now, 0), was = seasonOf(G.map(q => q.f), reach(), S.up.pump || owns('drag'), owns('drag'), Math.min(crews(), washPace(S.up.sluice, S.up.crush)), owns('drag') ? DRAG_PACE : CREW());
  return (n ? '<b>Your samples promise ' + about(now) + '</b> to the gear you have, ' + (now > 1.3 * was ? about(was) + ' of it in one summer.' : 'all of it in one summer.') + ' The best hole has a star on the map of the ground.' : '<b>No hole on your books pays for the gear you have.</b> Drill for more.') + (k ? ' With ' + k.buy.map(([s, c]) => { const m = rents() && MACH.find(m => s.endsWith(' ' + m.n)); return '<b>' + s + '</b> (' + money(c) + (m ? ', or ' + money(rentOf(m)) + ' a pay day' : '') + ')'; }).reduce((s, q, i, A) => s + (i < A.length - 1 ? ', ' : ' and ') + q) + ' they promise ' + about(k.now) + ' a season.' : '') + (!(k && k.buy.some(([s]) => /Crusher/.test(s))) && (k || S.flags.some(f => f.r && f.d > 2.5 && f.v > 15)) && S.up.sluice && S.up.sluice < 3 && !S.up.crush ? ' Pay on the bedrock is full of rock. A <b>Jaw Crusher</b> (' + money(stepCost(CAT.find(c => c.k === 'crush'), 1)) + ') washes it nearly twice as fast.' : '');
}
const purse = () => S.cash + S.gold * saleMult() + creditFor(S.season) - S.loan, afford = pay => Math.min(purse(), purse() - dues() - 2 * (leaseNow() + loanDue()) - 1.4 * PAY + pay), gamble = pay => Math.max(afford(pay), 0.6 * purse()); // gamble: for a miner with nothing left to dig, who loses more by standing still. pay: what the ground itself will bring in before freeze-up
 // what may go into a lot, with freeze-up still paid for and two drivers working until then
function nextPay(lax, was) { // lax: with nothing else to offer, a lot may cost what is meant for freeze-up, when the ground should bring it in again.
   // looked for once a second. best: the best sample so far, kept while there are more specks to try
  const e = lead() || PL; if (e !== nextE) { if (nextE) nextE.goal = next; if (nextE) { next = e.goal || null; nextT = -9; } nextE = e; } if (Math.abs(S.time - nextT) < 1) return next; if (was === undefined) was = next; nextT = S.time; next = null; const taken = (x, z) => VEHS.some(q => q !== e && DIGS[q.kind] && q.on > 0 && (Math.hypot(q.x - x, q.z - z) < 7 || q.crew && q.crew.way.some(p => p[3] === 1 && Math.hypot(p[0] - x, p[1] - z) < 5))), far = (x, z) => Math.hypot(x - e.x, z - e.z) + ((z > creekZ(x)) === (e.z > creekZ(e.x)) ? 0 : 15); const crew = VEHS.some(q => q === e && q.on > 0) && (firstRig('truck') || e).on > 0; let b = 150, tries = 0; stay = 0;
  const mark = (x, z) => S.job && S.job.k !== 'rail' && jobFar(S.job, { x, z }) < 2 ? 300 : 0, lot = (i, x, z) => own[i] ? null : S.offers.find(o => o === lotAt(x, z)), fee = o => o ? 5 + o.c / 50 : 0; // lot: null is your own, undefined is not for sale
  const wide = i => { let s = 0; for (let a = -4; a <= 4; a += 2) for (let c = -4; c <= 4; c += 2) s += gsurf[i + a * VZ + c] > 1.5 ? 1 : 0; return s; }; // how wide the specks spread, 0 to 25
  const rig = S.up.discover > 1 && DEEP(e) > 3 && S.up.pump; // fit for the bedrock: then only a hole down to the rock counts as a try, and early in the season it pays to look longer. Cores at specks are worth twice as much as cores on blank ground
  for (const f of S.flags) {
    if (taken(f.x, f.z)) continue; const i = nearI(f.x, f.z), d = Math.hypot(f.x - e.x, f.z - e.z), o = lot(i, f.x, f.z), here = d < SET(e) || !!was && was.v > 0 && was.x === f.x && was.z === f.z, v = promise(f, here); if (was && was.x === f.x && was.z === f.z && driverOf(e) && (e.load.v > 0.3 * e.cap ? !poor(e.load) : e.shown) && !(e.on > 0)) { was.lot = o || null; return next = was; } if (d < 45 && depthOf(i) < 0.3 && (!rig || f.r)) tries++; if (!v || o === undefined || v < (!here ? 280 : depthOf(i) > 0.3 ? 0 : 175) || o && o.c > (lax ? gamble(0.7 * v) : afford(0))) continue; if (crew && d < 6 && (d < 5 && depthOf(i) > 0.3 || e.crew && e.crew.way.some(q => q[3] === 1 && Math.hypot(q[0] - f.x, q[1] - f.z) < 3))) { stay = Math.max(stay, v); continue; } // less than $280 is not worth the move, nor $175 a fresh hole beside the machine, and a sample beside the driver's cut is the same pit. here: the excavator stands at it, or is on its way. With the pay of a sample in the bucket, that sample stays the goal until the driver has taken over, also when nothing is left under it
    const w = v - 5 * far(f.x, f.z) - mark(f.x, f.z) - (o ? o.c / 2 : 0) + (here ? 400 : 0); if (w > b) { b = w; next = { x: f.x, z: f.z, v: f.v, pay: v, lot: o, here, f }; } } // one hole has to pay for half its lot: there is more ground on it, and it stays yours
  if (next && (b > (rig ? 8.4 * AHEAD : crew ? 2500 : 700) || tries > (rig || crew ? 5 : 3) || next.here)) return next; const best = next; b = -1e9;
  for (let ix = 4; ix < NX - 3; ix += 4) for (let iz = 4; iz < NZ - 3; iz += 4) {
    const i = vi(ix, iz), x = ix * CS, z = iz * CS, ice = kind[i] === 1 && S.season > 1; if (gsurf[i] < 1.5 && !(ice && frostAt(i) < 1.5) || fill[i] > 0.05 || depthOf(i) > 0.1 || wat[i] > 0.03 || S.flags.some(f => (!rig || f.r) && Math.hypot(f.x - x, f.z - z) < (ice ? 5 : 2.5))) continue; // ice: frozen ground, the lesson of the second season. Nearly all of it hides steady pay, for a machine that gets through it, and where a few specks show on it lies the top of a rich pocket, worth more than any patch of specks on grass
    if (crew && Math.hypot(x - e.x, z - e.z) < 6 || taken(x, z)) continue; const s = !ice ? wide(i) : gsurf[i] > 1.5 ? 60 : 30; if (s < 7 || STONES.some(q => q.r && Math.hypot(q.x - x, q.z - z) < q.r + 1)) continue; // the tight ones by a boulder are a pocket: hand work
    const o = lot(i, x, z), w = 3 * s - far(x, z) - fee(o) - mark(x, z); if (o !== undefined && !(o && o.c > (lax ? gamble(1000) : afford(0))) && w > b && !(best && w < 0)) { b = w; next = { x, z, v: 0, s, ice, lot: o, best }; } }
  if (rig ? next === best : !next && S.up.discover > 1 && rents() && !goals().length) { // no specks left to try. What a small excavator cannot reach there, a rented one can. Much of the pay on the bedrock shows nothing on top. It lies in patches some 7 m wide, so a hole every 6 m finds them
    let m = 45; for (let ix = 12; ix < NX - 11; ix += 6) for (let iz = 12; iz < NZ - 11; iz += 6) {
      const i = vi(ix, iz), x = ix * CS, z = iz * CS, w = far(x, z); if (w >= m || !own[i] || pub[i] || Math.abs(z - creekZ(x)) < 7 || wat[i] > 0.03 || depthOf(i) > 0.3 || crew && w < 6 || Math.hypot(SL.x - x, SL.z - z) < 8 || S.flags.some(f => Math.hypot(f.x - x, f.z - z) < 6) || STONES.some(q => q.r && Math.hypot(q.x - x, q.z - z) < q.r + 1)) continue; m = w; next = { x, z, v: 0, lot: null, best, drill: 1 };
    }
  }
  if (!next && !crew && !lax) { nextT = -9; return nextPay(1, was); }
  return next;
}
// Where the truck is to stand: beside the digger, on even ground, clear of the place that is to be dug, and as near to where the truck is now as that allows. A metre off the arrow is still close enough.
function parkAt(e, t, P) {
  let b = null; for (let a = 0; a < 6.28; a += 0.35) {
    const r = BESIDE(e) - 1.1, x = e.x + r * Math.cos(a), z = e.z + r * Math.sin(a), i = nearI(clamp(x, 1, LX - 1), clamp(z, 1, LZ - 1)); if (x < 4 || z < 4 || x > LX - 4 || z > LZ - 4 || P && Math.hypot(x - P.x, z - P.z) < t.hl + 2 || wat[i] > 0.1 || Math.abs(hgt[i] - e.y) > 0.8 || tilt(pose(x, z, a + Math.PI / 2, t.hl, t.hw)) > 0.35 || STONES.some(q => q.r && Math.hypot(q.x - x, q.z - z) < q.r + t.hw + 0.4) || VEHS.some(q => q !== t && q !== e && Math.hypot(q.x - x, q.z - z) < q.hl + t.hw)) continue;
    const w = Math.hypot(x - t.x, z - t.z); if (!b || w < b.w) b = { x, z, w };
  }
  return b ? [b.x, groundAt(b.x, b.z) + 0.6, b.z] : [e.x, e.y + 3.4, e.z];
}
let come = { k: '' }; // do the trucks find their way to where the digger stands now? Looked up once a place
const comes = (v, f) => { const k = [v.x, v.z, v.yaw, f.x, f.z].map(q => q.toFixed(1)).join(); if (v.moved) return mates(v).length > 0; if (k !== come.k || S.time - come.t > 30) come = { k, t: S.time, on: !!roadTo(v, f, mates(v)) }; return k === come.k && come.on; };
const THIN = 5; // dollars a yard: less does not feed a digger, a truck, the lease and the bank
function moveOn() { // say: the line for the coach; to: where the arrow points; show: a driver should be looking on
  const e = lead(), t = truckOf(e), v = PL.veh; if (S.season > 2 || S.step && S.step < 6 || !e || !t || !S.up.sluice || S.mode !== 'play') return null;
  const P = nextPay(), rest = VEHS.some(q => q !== e && DIGS[q.kind] && q.on > 0), spare = rest && !(e.on > 0) && (atHop(e) || mates(e).length > 0), dig = e.on > 0 || rest && !spare, poor = S.tail > 10 && !(e.on > 0 && e.on < 75) && 1.5 * stay <= (P && P.pay || 150) && (S.pay * saleMult() < THIN || VEHS.some(q => q.crew && q.crew.waste > 3 && !(DIGS[q.kind] && deeper(q))) || P && P.v && P.pay > 140 + S.pay * saleMult() * CREW() * AHEAD), off = P && P.v ? Math.hypot(e.x - P.x, e.z - P.z) : 99, set = off < 99 && atPay(e, P), te = Math.hypot(t.x - e.x, t.z - e.z), on = off < 99 && Math.abs((P.x - t.x) * Math.cos(t.yaw) + (P.z - t.z) * Math.sin(t.yaw)) < t.hl + 1 && Math.abs((P.z - t.z) * Math.cos(t.yaw) - (P.x - t.x) * Math.sin(t.yaw)) < t.hw + 1; // on: the truck stands over the sample
  const K = k => '<kbd>' + k + '</kbd>', B = s => '<b>' + s + '</b> ', q = v || PL, over = (o, h) => !v && nearVeh() === o ? null : [o.x, o.y + h, o.z], spot = P && [P.x, groundAt(P.x, P.z) + 0.6, P.z], goal = P && P.drill ? 'the arrow' : P && P.ice && P.s < 60 ? 'the grey, cracked ground' : 'the yellow specks', what = P && P.drill ? ' to drill down to the bedrock, where the best pay lies.' : P && P.ice ? '. ' + (P.s < 60 ? 'That ground is frozen, and gravel with steady pay lies under it.' : 'A few specks on grey, frozen ground are the top of a deep, rich pocket.') : ' to see what lies under them.' + (P && P.s > 17 ? ' They spread wide, and a wide patch hides the most.' : ''), out = v ? K('E') + ' gets you out of this one. ' : '', go = o => out + 'The ' + (o === e ? 'excavator' : 'truck') + ' stands ' + wayTo(o.x - q.x, o.z - q.z) + '. Climb in with ' + K('E') + '.';
  const alone = dig && !poor && !VEHS.some(q => q.kind === 'truck' && q.on > 0) && VEHS.some(q => q.on > 0 && DIGS[q.kind] && q.crew && q.crew.way.some(p => p[3] === 2 && p[4])); // a driver loads a truck that nobody drives
  if (spare && !v && !P) return null; // the others dig on, and there is nothing for this one
  if (!alone) {
  if (!set && dig && !poor) return v || !P || P.v ? null : { say: 'The crew works on by itself. Look for the next pay meanwhile: walk to ' + goal + ', <b>' + wayTo(P.x - q.x, P.z - q.z) + '</b>' + (P.lot ? ', on lot ' + P.lot.n + ', which is for sale' : '') + ', and press ' + K('Q') + (P.best && !P.ice ? '. The best hole in reach pays ' + holeTxt(P.best.f || P.best) + '.' : what), to: spot, idle: 1 };
  const why = B(spare ? 'Your other digger stands idle.' : dig ? 'The pay runs out here: ' + perYd(S.pay) + '.' : 'Nobody digs now.') + (P && P.best ? 'The best hole in reach pays ' + holeTxt(P.best.f || P.best) + '. Try one more. ' : '');
  if (!P) return { say: why + dryNote(), to: S.job ? [(S.job.x0 + S.job.x1) / 2, S.job.y + 0.6, (S.job.z0 + S.job.z1) / 2] : null };
  if (!P.v) return { say: why + (v ? K('E') + ' gets you out. ' : '') + 'Walk to ' + goal + ', <b>' + wayTo(P.x - q.x, P.z - q.z) + '</b>' + (P.lot ? ', on lot ' + P.lot.n + ', which is for sale at ' + money(P.lot.c) : '') + ', and press ' + K('Q') + what, to: spot };
  if (P.lot) return { say: B('Good ground on lot ' + P.lot.n + ': a hole at your sample pays ' + holeTxt(P.f || P) + '.') + 'The catalog, ' + K('B') + ', sells the lot for <b>' + money(P.lot.c) + '</b>.' + (S.cash >= P.lot.c ? '' : S.cash + creditFor(S.season) - S.loan >= P.lot.c ? ' The bank lends you the rest there.' : ' Your gold pays for it on pay day, in ' + mmss(payIn()) + '.'), to: spot };
  if (S.up.powder && icy(P) && !(e.on > 0 && set)) { const lit = BOOMS.some(b => Math.hypot(b.x - P.x, b.z - P.z) < 2); return { say: lit ? B('Fire in the hole.') + 'Stand well back.' : B('Your sample lies under frozen ground.') + (v ? K('E') + ' gets you out. Walk to it' : 'Walk to it') + ', point at it and press ' + K('K') + '. One charge opens it for the digger.', to: spot }; }
  if (!set) return v === e ? { say: B('Drive the excavator to your sample') + '(' + holeTxt(P.f || P) + '), ' + wayTo(P.x - e.x, P.z - e.z) + '. ' + (goalOf(e) && !goalOf(e).pile ? 'Or press ' + K('H') + ', and a driver takes it there and digs.' : off < 1.15 * (e.L1 + e.L2) ? 'A little closer: a driver needs it well within reach of the arm.' : 'Stop where the arm reaches it.'), to: spot } : { say: B('Good ground: a hole at your sample pays ' + holeTxt(P.f || P) + '.') + 'Dig there next. ' + go(e), to: over(e, 3.4) };
  if (v === e && !(e.on > 0) && goalOf(e) && !goalOf(e).pile) return { say: B('Press H.') + 'A driver digs at your sample, ' + holeTxt(P.f || P) + ', and the truck comes along by itself.', to: spot }; // no show: guide() presses H for a driver who looks on, and here that would be the hiring
  if (off < e.hl + 1.4 && !(e.on > 0)) return v === e ? { say: B('Back off a little.') + 'Your sample lies under the tracks, and the arm does not reach there.', to: spot } : { say: B('Back into the excavator.') + go(e), to: over(e, 3.4) };
  if (atHop(e) && e.on > 0) return null;
  const W = e.crew && e.crew.way || [], dug = W.some(q => q[3] === 1) && e.load.v > 0.3 * e.cap, st = !atHop(e) && !(e.on > 0) && plantBy(e, P);
  if (st && !VEHS.some(q => q !== e && DIGS[q.kind] && q.on > 0)) return { say: B('The plant can stand right here.') + (v ? K('E') + ' gets you out. ' : '') + 'Press ' + K('T') + ', point at the arrow and click. The excavator then empties its bucket straight into the hopper, with no truck.', to: [st.x, st.g + 0.6, st.z] };
  if (atHop(e) && !e.shown) return v !== e ? { say: B('Back into the excavator.') + go(e), to: over(e, 3.4) } : { say: B('Press H.') + 'The driver digs here, and empties the bucket straight into the hopper. No truck is needed.', to: dug ? null : spot };
  if (!(e.on > 0) && !e.shown && comes(e, P)) {
    return v !== e ? { say: B('Back into the excavator.') + go(e), to: over(e, 3.4) } : W.some(q => q[3] === 1) && e.load.v > 0.3 * e.cap ? { say: B('Press H.') + 'The driver digs on here, and the truck comes along by itself.', to: null, show: 1 } : { say: B('Dig one bucket at your sample.') + 'The truck finds its own way here.', to: spot, show: 1 }; }
  const brim = !(e.on > 0) && !e.shown && t.load.v > 0.3 * t.cap && t.load.v + 0.5 * e.cap > t.cap; // no room for one more bucket: first the trip, then the digging
  if (!brim && !(e.on > 0) || poor && e.on > 90 && depthOf(nearI(P.x, P.z)) < 0.3) { // set up beside good ground, and nobody digs it, or the driver digs past it
    if ((te > BESIDE(e) || on) && !(e.on > 0)) return v === t ? { say: '<b>Park the truck beside the excavator</b>, at the arrow: close enough for the arm, clear of your sample, with its tail to the way out.', to: parkAt(e, t, P) } : { say: B(on ? 'The truck stands on your sample.' : 'Now bring the truck.') + go(t), to: over(t, 3.4) };
    return v !== e ? { say: B(e.on > 0 ? 'The driver digs past your sample: ' + perYd(S.pay) + '. Dig right at the flag.' : 'Back into the excavator.') + go(e), to: over(e, 3.4) } : e.shown ? { say: B('Press H.') + 'The driver has seen it and digs on here.', to: null, show: 1 } : { say: B('Show the driver one bucket.') + 'Dig at your sample, and dump it in the truck with <b>right click</b>.', to: e.load.v > 0.8 * e.cap || e.load.v > 0.3 * e.cap && S.time - e.bit > 2 ? over(t, 4.3) : spot, show: 1 };
  }
  if (t.on > 0 && !(t.say === 'waiting for a load' && te > BESIDE(e) + 2 && !(t.crew && t.crew.road))) return null;
  }
  if (v !== t) return { say: B(alone ? 'The truck has no driver, so the digger waits.' : 'The truck needs to learn the new way.') + go(t), to: over(t, 3.4) };
  if (t.shown) return { say: B('Press H.') + 'The driver has seen the trip and makes it from here on.', to: null, show: 1 };
  const full = t.load.v > 0.3 * t.cap, seen = !!t.crew || te < BESIDE(e); // the trip is shown from the excavator on. A driver who looks on from halfway would wait for a load there
  if (!full && te > BESIDE(e) && !t.crew) return { say: '<b>Park the truck beside the excavator</b>, at the arrow: close enough for the arm, with its tail to the way out.', to: parkAt(e, t, P && off < SET(e) ? P : null) };
  if (!full && te < BESIDE(e) && e.on > 0) return { say: B('Wait for the load.') + 'The driver of the excavator fills the truck.', to: null, show: 1 };
  return { say: B(piling() ? 'Back up to the winter pile, at the arrow,' : 'Back up to the hopper') + 'and hold <b>left click</b> to tip. ' + (seen ? 'The driver learns the way.' : 'Then show the driver a whole trip from the excavator.'), to: [tipAt().x, groundAt(tipAt().x, tipAt().z) + (piling() ? 0.8 : 2.4), tipAt().z], show: seen ? 1 : 0 };
}
const holes = new WeakMap(), holeOf = f => { let q = holes.get(f); if (!q || Math.abs(S.time - q.t) > 1.5) holes.set(f, q = { t: S.time + 0.5 * Math.random(), g: goalAt(f) }); return q.g; }; // what a hole at a sample pays with the gear on the claim (now), and with all of it (all), reckoned every second or two
const worthOf = f => { const g = holeOf(f); return Math.max(g.now, g.all / 3); }, rankOf = f => { const m = worthOf(f); return m > 2500 ? 70 : m > 700 ? 20 : m > 150 ? 10 : 1; }; // on the scale of flagCol
const holeTxt = f => { const g = holeOf(f); return g.now > 150 ? about(g.now) : g.all > 600 ? about(g.all) + ' deep down' : 'next to nothing'; };
const flagTxt = v => perYd(v / 1.225 * REC.sluice), yd = s => s.replace(' a yard', '/yd'); // flags and cores are kept in dollars a foot of depth. The miner reads what a yard of it pays at the sluice, the same figure as in the gold panel and at the bucket
function guide() { // a driver looks on while you do what is to be repeated, and has the job when H is pressed
  if (!firstRig('ex') || !firstRig('truck')) return;
  for (const e of VEHS) if (e.kind === 'ex') e.shown = !!e.crew && !(e.on > 0) && [1, 2].every(k => e.crew.way.some(q => q[3] === k)); for (const t of VEHS) if (t.kind === 'truck') { t.shown = !!t.crew && !(t.on > 0) && t.crew.way.some(q => q[3] & 1 && Math.hypot(q[0] - tipAt().x, q[1] - tipAt().z) < 6.5); // tipped at the hopper, that is
  if (!S.step && t.crew && !(t.on > 0) && !t.shown && t.load.v < 0.01 && t.crew.way.some(q => q[3] & 1)) t.crew = null; } // tipped out on the way: no trip to repeat, so the driver starts to watch again beside the excavator
  for (const p of PLAYERS) { const v = p.veh; if (!v || v.crew || v.kept) continue; turn(p); const e = lead(), t = truckOf(e); if (v !== e && v !== t) { turn(ME); continue; } if (S.step && S.step < 6 ? v === e ? S.step > 1 && S.step < 4 : S.step > 3 : (moveOn() || {}).show && !goalOf(v)) hireKey(v); turn(ME); }
}
function stepMark() { // where the arrow points. Within reach of the machine the line at the miner says what E does, and the arrow is gone
  const e = firstRig('ex'), t = firstRig('truck'), v = PL.veh, over = (q, h) => !v && nearVeh() === q ? null : [q.x, q.y + h, q.z]; if (!S.step || !e || !t) return null;
  if (S.step < 4) return v !== e ? over(e, 3.4) : S.step === 3 ? null : v.load.v > 0.8 * v.cap ? over(t, 4.3) : [LENS[0].x, groundAt(LENS[0].x, LENS[0].z) + 0.6, LENS[0].z];
  return S.step > 5 ? null : v !== t ? over(t, 3.4) : S.step === 4 ? [SL.x, groundAt(SL.x, SL.z) + 2.4, SL.z] : null;
}
function stepText() {
  const e = firstRig('ex'), t = firstRig('truck'), v = PL.veh, K = k => '<kbd>' + k + '</kbd>', B = s => '<b>' + s + '</b> ', C = s => '<b>' + s + '</b>', walk = K('W') + ' ' + K('A') + ' ' + K('S') + ' ' + K('D'), wage = money(WAGE) + ' a minute, paid on pay day';
  if (!e || !t) return '';
  if (S.step < 4) {
    if (v !== e) return B(S.step === 1 ? 'Climb into the excavator.' : 'Back into the excavator.') + (v ? K('E') + ' gets you out of this one. ' : '') + 'Walk to it with ' + walk + ' and press ' + K('E') + '.';
    if (S.step === 3 && v.shown) return B('Press H.') + 'A driver has watched you and takes over the digging, for ' + wage + '. You go and drive the truck.';
    if (S.step === 3) return B('Show the driver one bucket.') + 'Dig at the specks, dump it in the truck, and press ' + K('H') + '.';
    return v.load.v > 0.8 * v.cap ? B('Bucket full.') + 'Move the mouse over the truck and hold ' + C('right click') + ' to dump.' : B('Dig the yellow specks: that is gold.') + 'Point at them and hold ' + C('left click') + '. Then dump the bucket in the truck with ' + C('right click') + '.';
  }
  if (S.step < 6) {
    if (v !== t) return B(S.step === 4 ? 'Now the truck.' : 'Back into the truck.') + (v ? K('E') + ' gets you out of this one. ' : '') + 'Walk to it with ' + walk + ' and press ' + K('E') + '.';
    if (S.step === 5) return v.shown ? B('Press H.') + 'The driver has seen the trip and makes it over and over, for ' + wage + '.' : B('Show the driver one trip.') + 'Drive from the excavator to the hopper, tip, and press ' + K('H') + '.';
    const d = Math.hypot(v.x - SL.x, v.z - SL.z); return d > 4.2 ? B('Hold S and back up to the hopper.') + K('A') + ' ' + K('D') + ' steer.' : B('Hold left click to tip the bed.') + 'The sluice washes the dirt and keeps the gold.';
  }
  const m = moveOn(), P = nextPay(), q = v || PL; return B(money(yearGold()) + ' of ' + money(dues()) + ' washed out.') + (m ? m.say : P && P.v ? 'The crew works on by itself. When this pay runs out, the excavator goes to the best hole in reach: ' + C(holeTxt(P.f || P)) + ', ' + wayTo(P.x - q.x, P.z - q.z) + '.' : 'The crew works on by itself.');
}
const pileNote = () => { if (!pileFirst() || S.t < SEASON_LEN - 420 || !VEHS.some(v => v.kind === 'ex')) return ''; const [x, z] = S.pile, q = PL.veh || PL; return '<b>Your winter pile holds ' + Math.round(pileV) + ' yards of dirt with ' + about(pileG) + ' in it</b>, ' + wayTo(x - q.x, z - q.z) + '. ' + (PL.veh && PL.veh.kind === 'ex' ? goalOf(PL.veh) ? 'Press <kbd>H</kbd>, and a driver loads it into the hopper.' : 'Stand between it and the hopper, dig one bucket there, dump it in the hopper and press <kbd>H</kbd>.' : 'Climb into the excavator and press <kbd>H</kbd>: a driver loads it into the hopper.'); };
const washNote = () => { if (S.up.sluice || !S.fleet.length || owns('dredge')) return ''; const u = CAT.find(c => c.k === 'sluice'), c = stepCost(u, 1), left = creditFor(S.season) - S.loan; return '<b>Nothing you own washes dirt by the truckload.</b> A <b>' + u.tiers[1].n + '</b> does, for ' + money(c) + '.' + (S.cash < c && left >= 1 ? ' The bank still lends you ' + money(left) + '.' : ''); };
let wetT = -9, wetQ = null; const wetHole = () => { if (Math.abs(S.time - wetT) > 2) { wetT = S.time; wetQ = null; let b = 1e9; for (let i = 0; i < NV; i += 3) if (pool(i) > FLOOD && own[i] && !pub[i] && depthOf(i) > 0.5) { const x = (i / VZ | 0) * CS, z = i % VZ * CS, d = Math.hypot(x - PL.x, z - PL.z); if (d < b && !S.built.some(o => o.k === 'pond' && jobFar(o, { x, z }) < 3) && !PUMPS.some(p => p.on && Math.hypot(p.x - x, p.z - z) < 4.5)) { b = d; wetQ = { x, z }; } } } return wetQ; }; // the nearest cut under water that no pump drains, looked for every 2 s
function coachText() {
  if (PL.veh && PL.veh.jam > 1 && !PL.veh.float) return '<b>No way through there.</b> Too steep, or something stands in the way. Try <kbd>S</kbd> or <kbd>W</kbd>, the other way out, or <kbd>R</kbd>, which takes the machine back to firm ground.';
  if (S.step && S.step < 6 && !PL.placing) return stepText();
  const v = PL.veh, wash = washNote() && washNote() + ' Press <kbd>B</kbd>. ';
  if (PL.placing) return FIX[PL.placing.k].coach + '. ' + (PL.placing.st && PL.placing.st.why ? '' /* it stands in red at the ghost */ : PL.placing.k === 't' && PL.placing.st && VEHS.some(v => atHop(v, PL.placing.st)) ? 'The excavator reaches it there, and empties its bucket straight into it.' : FIX[PL.placing.k].yes);
  const job = onTheJob(v), guided = !S.step && !job && moveOn(); // in the middle of a move the way on comes before what the ground or a county job has to say
  { const p = lotAt(PL.x, PL.z); if (!v && !(p && held(p)) && !(guided && !guided.idle)) { // on ground that is not held: what it is, and what it would cost
      if (!p) return '<b>Open ground</b>, not surveyed yet. Parcels are surveyed along the lines of your ground: buy out toward here and this comes up for sale. <kbd>Q</kbd> prospects it.';
      const q = lotInfo(p); return '<b>You are past your stakes.</b> Lot ' + p.n + ' is for sale: ' + q.area + ' m² of ' + q.plain + (q.creek ? ', with the creek through it' : '') + '. The catalog (<kbd>B</kbd>) asks <b>' + money(p.c) + '</b>. <kbd>Q</kbd> prospects it first.'; } }
  if (tailBuried && S.up.sluice) return '<b>The sluice tail is buried in tailings and the plant is choked</b>: it washes only as fast as the water cuts the heap away. Push the heap away with a dozer, a bucket or a shovel, or press <kbd>T</kbd> and set the sluice where its tail has more room.';
  if (S.up.sluice && parched() && HOP.v > 0) return year().q < 1 && !SITE.big ? '<b>The creek is too low for the sluice.</b> Push a low dam of dirt or gravel across the creek, at the falls beside the sluice. The water rises behind it and reaches the head again.' : '<b>The sluice has no water.</b> ' + SITE.why + ' A new pit in the creek takes all of the water until it is full. Bring some by ditch or dam, or press <kbd>T</kbd> and set the sluice down where there is some.';
  const led = guided && !guided.idle; if (v && v.kind === 'ex' && !led && S.time - v.wetT < 3) return '<b>Digging under water</b>: the bucket comes up half full' + (v.load.v >= v.cap * 0.5 - 1e-6 ? ', and it holds all it will. <b>Right click</b> dumps it.' : '.') + (S.up.pump ? ' Get out and press <kbd>P</kbd> to set the pump at the hole.' : ' A <b>Trash Pump</b> empties the hole, or a ditch or a dam turns the water away.');
  if (v && DIGS[v.kind] && v.load.v > 0.8 * v.cap && Math.max(v.load.g / v.load.v * YDV * REC.sluice * saleMult(), railOf(v.load)) < BARREN) return '<b>This bucket is barren.</b> Drop it beside the cut with <b>right click</b>, and keep the truck for the pay.';
  if (v && v.kind === 'ex' && !led && v.load.v >= v.cap - 1e-6) return '<b>Bucket full.</b> Swing it over ' + (owns('truck') ? 'the truck bed or ' : '') + (S.up.sluice ? 'the hopper' : 'a heap near the water') + ' and hold <b>right click</b> to dump.';
  if (S.job && (job || jobFar(S.job) < 1.5) && !(guided && !guided.idle) && !(v && (v.say || v.kind === 'ex' && v.load.v >= v.cap - 1e-6))) { const j = S.job, D = (s, c) => '<b style="color:' + JOBC[c] + '">' + s + ({ 1: '\xa0−', '-1': '\xa0+' }[c] || '') + '</b>'; if (j.k === 'rail') return '<b>The railroad\'s gravel yard.</b> Tip or push clean gravel or broken rock on the blue marks. It pays <b>' + money(RAIL) + '</b> a yard as you bring it, and <b>' + money(j.pay) + '</b> more when it has all ' + j.want + '. Dirt in the load pays nothing: push the topsoil aside first.'; return '<b>' + JOBS[j.k].n + '</b> for <b>' + money(j.pay) + '</b>, paid at ' + 100 * DONE + '%. ' + JOBS[j.k].how(D, v ? v.bl ? null : v.kind === 'dozer' || v.kind === 'scraper' ? v : null : VEHS.find(q => q.kind === 'dozer' || q.kind === 'scraper')); }
  if (!v && S.time - PL.flood < 4) return '<b>That ground is under water</b>, and a shovel cannot dig what it cannot see. Let the water out with a ditch to lower ground' + (S.up.pump ? ', or press <kbd>P</kbd> and set the pump at it.' : ', or buy a <b>Trash Pump</b>.');
  if (pileNote() && !(v && v.kind !== 'ex')) return pileNote(); if (guided) return guided.say; if (S.step) return stepText();
  if (v && v.say && DIGS[v.kind]) return '<b>The driver is watching.</b> ' + (mates(v).length ? 'Dig a bucket where you want the cut and press <kbd>H</kbd>. Your truck comes along by itself. If the dirt is for a heap or the hopper, dump it there first' : 'Dig a bucket where you want the cut and dump it where the dirt should go: a truck, the hopper or a heap. Then press <kbd>H</kbd>') + (': the driver keeps at it from here, for ' + money(wageNext()) + ' a minute, paid on pay day.');
  if (v && v.say && v.mate) return '<b>Another driver knows the way from here.</b> Press <kbd>H</kbd> again, and this one takes the same trip. For another way, make the trip once and press <kbd>H</kbd> then.';
  if (v && v.say) return '<b>The driver is watching.</b> Make the trip once, ' + (v.kind === 'truck' ? 'from where the truck is loaded to the hopper, and tip' : v.kind === 'loader' ? 'from the heap to where the bucket is emptied' : v.kind === 'scraper' ? 'from the cut to where the load is laid' : 'one push of the blade') + '. Then press <kbd>H</kbd>: the driver goes back the same way and keeps at it, for ' + money(wageNext()) + ' a minute, paid on pay day.';
  if (v && v.gk && (v.kind === 'ex' || v.kind === 'drag') && v.load.v < v.cap - 1e-6) return '<b>Holding the floor.</b> The bucket cuts no deeper than this level: <b style="color:#e0604a">red</b> is still to come off, <b style="color:#8fc45a">green</b> is down to it, <b style="color:#5ab0e0">blue</b> lies under it.';
  if (v && v.gk && v.kind === 'scraper') return '<b>Holding a grade: ' + G_NAME[v.gk] + '.</b> <b>Left click</b> cuts down to the lines where they are <b style="color:#e0604a">red</b> · <b>right click</b> lays dirt up to them where they are <b style="color:#5ab0e0">blue</b>.';
  if (v && v.gk) return '<b>Holding a grade: ' + G_NAME[v.gk] + '.</b> The blade cuts where the lines are <b style="color:#e0604a">red</b> and fills from its pile where they are <b style="color:#5ab0e0">blue</b>. When it runs short, bring it more dirt.';
  if (v && v.kind === 'dozer') return 'The blade cuts and pushes as you drive. Back up to leave a pile where it lies, or to smooth the ground.';
  if (v && v.kind === 'drag') return 'The cable pulls the bucket in along the ground. Swing with the <b>mouse</b> and let the dirt go over a heap or a truck.';
  if (v && v.kind === 'scraper') return 'Fill the bowl as you drive, then lay the load in a strip where the dirt should go.';
  if (v && v.kind === 'loader') return 'Lower the bucket, drive into loose dirt, then lift and tip it over a truck, a belt or the hopper.';
  if (v && v.kind === 'mon') return v.dry ? '<b>No water.</b> The suction hose reaches ' + MON.suck + ' metres. Drag the monitor to the creek, a pond or a flooded pit with <kbd>W</kbd> <kbd>S</kbd> <kbd>A</kbd> <kbd>D</kbd>.'
    : (!v.jet ? '' : v.went < 0 ? '<b>The mud is running into the bin.</b> ' : '<b>The mud drops ' + v.went.toFixed(0) + ' m down the run.</b> A ditch that falls all the way to the hopper takes it there. ') + 'The nozzle follows your <b>mouse</b>. The jet cuts down to where its water runs off.';
  if (v && v.kind === 'dredge' && S.win > 0) return '<b>The dredge is frozen in</b> until spring.';
  if (v && v.kind === 'dredge') return (S.time - v.hard < 1 ? '<b>Hard ground.</b> The buckets only scrape frozen muck, hardpan and bedrock: slow going until they are through it. ' : v.blocked ? '<b>Aground at the bow.</b> Dig ahead and the water follows. ' : v.deep ? '<b>Nothing more in reach of the ladder.</b> Move on. ' : '') + 'The buckets dig ahead of the bow, deeper the longer you stay. Tailings go off the stern.';
  if (v && v.kind === 'truck') return wash + (wash ? '' : 'Back up to the hopper and tip. ') + 'Tip as you drive, and the load lies in a strip.';
  if (v) return 'The arm follows your <b>mouse</b>. Fill the bucket, swing it over a truck, the hopper or a heap, and dump.';
  { const o = nearVeh(); if (o && stopped(o) && o.why) return o.why; }
  { const w = PUMPS.some(p => !p.on) && wetHole(); if (w) return 'Press <kbd>P</kbd> to set ' + (PUMPS.some(p => p.on) ? 'the new pump' : 'the pump') + ' down at the flooded hole, <b>' + wayTo(w.x - PL.x, w.z - PL.z) + '</b>.'; }
  const full = PL.load.v >= handCap() - 1e-6;
  if (S.season === 1 && S.stats.career <= 0 && !S.fleet.length) {
    const best = S.flags.reduce((a, f) => Math.max(a, f.v), 0), worth = 'Ground that pays <b>' + flagTxt(15) + '</b> or more is worth digging.';
    if (best < 15 && S.stats.dug < 2) { // the way to the starter pay
      const dx = LENS[0].x - PL.x, dz = LENS[0].z - PL.z, at = Math.hypot(dx, dz) < 2 ? 'Press <kbd>Q</kbd> here to pan a sample. ' : 'Walk to the ones inside your stakes, <b>' + wayTo(dx, dz) + '</b> (<kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd>), and press <kbd>Q</kbd> to pan a sample. ';
      return (S.stats.samples ? 'Thin ground: <b>' + flagTxt(best) + '</b> at best so far. ' : '') + '<b>Yellow specks</b> on the ground are gold. ' + at + worth;
    }
    if (full) return PL.atWater ? 'Hold <kbd>E</kbd> to pan your dirt in the water.' : 'Buckets full. Carry them to the creek, stand at the water and hold <kbd>E</kbd> to pan.';
    if (S.stats.dug < 2 && S.fleet.length) return '<b>Good ground.</b> Bring your machines here and dig: <kbd>E</kbd> beside one climbs in.' + (S.up.sluice ? ' Haul the dirt to the hopper of the sluice.' : ' ' + wash);
    if (S.stats.dug < 2) return '<b>Good ground.</b> Dig here: aim with the mouse and hold <b>left click</b>. The dirt goes in your buckets. For a faster start press <kbd>B</kbd>: the bank lends enough for an excavator, a truck and a sluice.';
  }
  if (PL.atWater && PL.load.v > 0) return 'Hold <kbd>E</kbd> to pan what you carry.' + (S.up.sluice ? ' The hopper of the sluice takes it faster: pour it in with <b>right click</b>.' : '');
  if (full) return S.up.sluice ? 'Full load. Pour it into the hopper of the sluice with <b>right click</b>. Empty-handed, <kbd>H</kbd> hops you there and back.' : 'Full load. Carry it to water and hold <kbd>E</kbd> to pan it.';
  if (S.season > 2 && !wash && !VEHS.some(q => DIGS[q.kind] && q.on > 0)) { if (S.time - bestT > 2 || S.time < bestT) { bestT = S.time; bestQ = bestGoal(); } if (bestQ) return '<b>Your best hole</b> pays ' + about(bestQ.now > 900 ? bestQ.now : bestQ.all) + ', <b>' + wayTo(bestQ.f.x - PL.x, bestQ.f.z - PL.z) + '</b>' + (bestQ.now > 900 ? '.' : '. It takes ' + listed(bestQ.need) + '.'); }
  return wash || (S.season > 2 && S.fleet.length && !VEHS.some(q => q.on > 0) && !nextPay() ? '<b>Nobody digs now.</b> ' + dryNote() : '') || 'Walk up to a machine to climb in. Yellow specks on the ground are gold: <kbd>Q</kbd> shows what lies under them.';
}
// The keys that do something here and now, one to a row in the corner of the screen: [key, what it does, whether that is on]. In the first steps only the ones the steps use.
const seenIt = v => { const W = v.crew && v.crew.way || []; return DIGS[v.kind] ? W.some(q => q[3] === 1) && (W.some(q => q[3] === 2) || atHop(v) || mates(v).length > 0) : farOf(W) >= 2 && (v.kind === 'dozer' || W.some(q => q[3] > (v.kind === 'truck' ? 0 : 1))); }; // enough for H to hire the driver: a truck has tipped its load, a loader and a scraper too
function keyRows() {
  const v = PL.veh, A = 'Left click', B = 'Right click', k = v && v.kind, first = S.step && S.step < 6;
  if (PL.placing) return [['Wheel', 'turn it'], [A, 'set it down'], [B, 'leave it where it was']];
  if (!v) return [['W A S D', 'walk'], [A, 'dig'], [B, 'pour out'], ...first ? [] : [['F', 'scoop loose dirt'], ['Q', 'prospect'], S.up.sluice && (hopFar(hopSpot()) ? ['H', 'hop to the sluice'] : (PL.back || NET.role === 'guest') && ['H', 'hop back']), S.up.sluice && ['T', 'move the sluice'], S.up.pump && ['P', PUMPS.some(p => !p.on) ? 'set down a pump' : 'move a pump', PUMPS.some(p => !p.on) && !!wetHole()], S.up.belt && ['V', BELTS.some(b => !b.on) ? 'set down a belt' : 'move a belt', BELTS.some(b => !b.on)], S.up.powder && ['K', 'set a charge'], ['Z X', 'turn the view']]].filter(Boolean);
  const [a, b] = { dozer: ['dig in', 'lift and spread'], ex: [v.tool ? 'break rock' : 'dig', 'dump'], drag: ['drop the bucket, pull it in', 'let the dirt go'], scraper: ['shave into the bowl', 'lay it in a strip'], loader: ['lower the bucket', 'lift and tip it'], truck: ['tip the bed'], mon: ['throw the jet'], dredge: ['run the buckets'] }[k] || [], plane = k === 'dozer' || k === 'scraper', t = trims(v);
  return [['W A S D', 'drive'], a && [A, a], b && [B, b], ...first ? [] : [
    (plane || k === 'ex' || k === 'drag') && ['G', v.gk ? 'holding ' + (plane ? 'a ' + G_NAME[v.gk] + ', next ' + (G_NAME[v.gk + 1] || 'let go') : 'the floor') : plane ? 'hold a level or a ramp' : 'hold the floor level', v.gk], t && ['Wheel', v.gk && t === v ? setTo(v) : 'blade height: ' + (t.rest ? cm(t.rest) : 'level'), t.rest || v.gk && v.trim],
    v.bl && ['F', 'blade down, push', inp.f], k === 'dozer' && S.up.ripper && ['Q', 'ripper', v.rip], k === 'ex' && S.up.breaker && ['Q', v.tool ? 'back to the bucket' : 'rock breaker', v.tool]], CREWED[k] && ['H', goalOf(v) ? goalOf(v).pile ? 'a driver washes the winter pile' : atPay(v, goalOf(v)) ? 'a driver digs your sample' : 'a driver takes it to your sample' : v.say ? v.mate ? 'the same trip as the other one' : seenIt(v) ? 'hire: the driver has seen it' : 'show the job, then hire' : 'hire a driver', v.say && (v.mate || seenIt(v))], !first && ['R', 'recover if stuck'], ['E', 'get out']].filter(Boolean);
}
// The jar in the gold panel holds the gold won since the last pay day, and beside it stands the earth moved for it. S.jar: the gold and the yards of the career when the jar was last empty.
// ponytail: a real pint of gold is some 150 ounces, twice what a miner retires on and more, so at true scale it would stay empty. This one holds 3, which a good crew fills between two pay days. JAR is the knob.
const JAR = 3 * OZ, jars = () => Math.max(0, S.stats.career - S.jar[0]) / JAR; let jarN = -1, jarT = -1e9;
function newJar() { S.jar = [S.stats.career, S.stats.dug]; }
function jarHud() {
  const g = jars(), n = Math.floor(g), t = performance.now(); if (n > jarN && jarN >= 0) { jarT = t; if (AC) SFX.nugget(); } jarN = n;
  const f = t - jarT < 1100 ? 1 : g - n; $('jar').classList.toggle('brim', f === 1); $('jarG').style.transform = 'translateY(' + (f > 0 ? 84 - Math.max(4, 62 * f) : 92) + 'px)'; // it stands full for a second before it is empty again
  $('hJars').textContent = n ? '+' + n + ' full jar' + (n > 1 ? 's' : '') : ''; $('hEarth').textContent = Math.round(Math.max(0, S.stats.dug - S.jar[1])).toLocaleString('en-US') + ' yd';
}
let keysWas = '';
function updateHud() {
  const lease = dues(), val = earned(), t = Math.max(0, clock());
  const wi = S.win > 0, full = wi ? WINTER : SEASON_LEN; $('hSeason').textContent = 'Year ' + S.season + (year().t ? ' · ' + year().t : ''); $('hDay').textContent = quarter(); $('hUntil').textContent = wi ? 'Breakup in' : 'Freeze-up in';
  $('bTime').style.width = (100 * (1 - t / full)) + '%'; $('pSeason').classList.toggle('win', S.win > 0);
  $('hTime').textContent = mmss(t); $('hTime').style.color = !wi && t < 90 ? '#e0604a' : '';
  $('hGold').textContent = ozs(S.gold); $('hGoldUsd').textContent = money(S.gold * saleMult()); $('hPrice').textContent = money(S.price) + '/oz'; jarHud();
  $('bLease').style.width = Math.min(100, 100 * val / (lease || 1)) + '%'; $('bLease').style.background = val >= lease ? '#8fc45a' : '#ffd23f';
  $('hLease').textContent = 'Pay day in ' + mmss(payIn()) + ' · ' + money(lease) + (val >= lease ? ' ✓' : ''); $('hLease').style.color = S.owe > 0 || val < lease && payIn() < 45 ? '#e0604a' : '';
  { const m = S.wash / S.tail, f = S.pay / m; $('hPay').textContent = S.tail < 3 ? (S.up.sluice ? 'nothing washed yet' : 'pan it to know') : perYd(S.pay) + (S.tail < 30 || f > 0.75 && f < 1.33 ? '' : f < 1 ? ' ↓' : ' ↑'); $('hPay').style.color = S.tail > 30 && f < 0.35 ? '#e0604a' : ''; }
  $('hCash').textContent = money(S.cash); { const f = tailFill(); $('hTail').textContent = wi && S.up.sluice ? 'frozen until spring' : !S.up.sluice ? 'none: the pan makes none' : parched() ? 'NO WATER at the sluice' : tailBuried ? 'BURIED · plant choked' : S.tail < 1 && f < 0.1 ? 'no heap yet' : Math.round((1 - f) * 100) + '% room left'; $('hTail').style.color = tailBuried ? '#e0604a' : ''; }

  const v = PL.veh, load = v && v.kind === 'dozer' ? { v: v.pile || 0 } : v ? v.load : PL.load, cap = v ? v.cap : handCap();
  $('hTool').textContent = v ? v.name + (trims(v) && (v.gk || trims(v).rest) ? ' · ' + setTo(v) : '') : 'Shovel'; $('hLoadL').textContent = !v ? 'Buckets' : v.kind === 'ex' ? (v.tool ? 'Breaker' : 'Bucket') : ({ dozer: 'Blade', scraper: 'Bowl', loader: 'Bucket', drag: 'Bucket', mon: 'Jet', dredge: 'On board' })[v.kind] || 'Bed';
  $('hLoad').textContent = v && v.kind === 'mon' ? (v.dry ? 'no water' : v.jet ? 'washing' : 'ready') : (load.v / YDV).toFixed(1) + (v && v.kind === 'dozer' ? '' : ' / ' + Math.round(cap / YDV)) + ' yd' + (v && v.bl && v.bl.pile > 0.05 ? ' · blade ' + (v.bl.pile / YDV).toFixed(1) : load.v > 0.01 && load.g !== undefined ? load.i > 0.5 * load.v ? ' ice' : ['', ' gravel', ' rock'][stuff(load.v, load.r, load.s)] : ''); $('bLoad').style.width = Math.min(100, 100 * load.v / cap) + '%';
  { const j = S.job, q = v || PL; $('pJob').hidden = !j; if (j) { const dx = clamp(q.x, j.x0, j.x1) - q.x, dz = clamp(q.z, j.z0, j.z1) - q.z, d = Math.hypot(dx, dz); $('hJob').textContent = JOBS[j.k].n; $('pJob').querySelector('.lbl').textContent = j.k === 'rail' ? 'Railroad' : 'County job'; $('hJobPay').textContent = j.k === 'rail' ? money(RAIL) + ' a yard' : money(j.pay); $('bJob').style.width = 100 * j.pct + '%'; $('hJobAt').textContent = (j.k === 'rail' ? Math.floor(j.yd) + ' of ' + j.want + ' yards' : Math.floor(j.pct * 100) + '% right') + ' · ' + (d < 1 ? 'here' : wayTo(dx, dz)); } }
  if (S.up.discover >= 1) { const on = Math.round(PL.det * 12), kids = $('det').children; for (let i = 0; i < 12; i++) kids[i].className = i < on && !v ? 'on' : ''; }
  crewHud(); stepHud(); const c = coachText(); if (coachWas !== c || !$('coach').style.width) { $('coach').innerHTML = coachWas = c; fit($('coach')); }
  const ks = keyRows().map(([k, t, on]) => '<span><kbd>' + k + '</kbd></span><span' + (on ? ' class="on"' : '') + '>' + t + '</span>').join(''); if (keysWas !== ks) $('keys').innerHTML = keysWas = ks;
  $('netL').textContent = NET.role === 'guest' ? 'ping ' + (NET.ping ?? '…') + ' ms · smoothing ' + Math.round(NET.lag) + ' ms · jitter ' + Math.round(NET.jit) + ' ms'
    : NET.guests ? PLAYERS.filter(p => p !== ME).map(p => 'guest ' + p.n + ': ping ' + (p.net?.[0] ?? '…') + ' ms · smoothing ' + (p.net?.[1] ?? '…') + ' ms').join('\n') : '';
}

// The crew: what each hired driver is doing and how much of its time it works, and what holds the others up. A machine whose driver has just stopped is in red, with the way to it.
const stopped = v => v.off && S.time - v.off < 60;
function stepHud() { // the first season as a list, with what is done ticked off
  const P = $('pStep'); P.hidden = !S.step; if (!S.step) return; const t = firstRig('truck'), N = STEPS.length; let h = '<span class="lbl">Your first steps</span>';
  for (let k = 1; k < N; k++) h += '<div class="' + (k < S.step ? 'past' : k === S.step ? 'now' : '') + '">' + (k < S.step ? '✓ ' : k + ' ') + STEPS[k] + (k === 2 && S.step === 2 && t ? ' · ' + Math.floor(t.load.v / YDV) + ' of ' + STEP_YD + ' yd' : k === 6 ? ': ' + money(dues()) : '') + '</div>';
  if (P.innerHTML !== h) P.innerHTML = h;
}
// How long the hired diggers (d) and trucks (t) worked this season, how long they waited for each other (dw, tw) or for room in the hopper (hop), and the time in which anybody worked (w). In winter the catalog says what held the crew up.
// The plant comes first: while it washes nearly all it can, one more truck or a bigger bucket only adds wages.
function tally(v) { const h = S.held, k = DIGS[v.kind] ? 'd' : v.kind === 'truck' ? 't' : ''; if (!k || k === 't' && v.say === 'waiting for a load' && (v.rest || stripper())) return; /* a truck that waits at a cut nobody digs, or while the barren ground comes off, says nothing about the digger */ for (const q of [k, h.at === S.time ? '' : 'w', v.say === 'waiting for the hopper' ? 'hop' : v.say.startsWith('waiting') ? k + 'w' : '']) if (q) h[q] = (h[q] || 0) + DT; h.at = S.time; }
function heldNote(between) {
  const { d = 0, t = 0, dw = 0, tw = 0, hop = 0, w = 0, rock = 0 } = S.held, sl = CAT.find(c => c.k === 'sluice'), n = S.up.sluice, u = sl.tiers[n + 1], most = 60 * FEED[n], pace = 60 * S.tail / w, share = q => ' <b>' + (between ? Math.round(100 * q) : 10 * Math.round(10 * q)) + '%</b> of the time '; if (w < 90 || !n) return '';
  if (rock > 0.2 * w && !S.up.crush && n < 3) return (between ? 'This year rock held up' : 'Rock holds up') + ' the feed rolls of your ' + sl.tiers[n].n + share(Math.min(1, rock / w)).trimEnd() + '. A <b>Jaw Crusher</b> breaks it small first, and then it washes as fast as dirt.';
  if (u && (pace > 0.8 * most || hop > 0.25 * (d + t))) return (between ? 'This year your crew brought in' : 'Your crew brings in') + ' <b>' + (between ? Math.round(pace) : 5 * Math.round(pace / 5)) + '</b> yards a minute, and the ' + sl.tiers[n].n + ' washes ' + Math.round(most) + ' at most. A <b>' + u.n + '</b> comes first, before more machines.';
  return dw > 0.5 * d ? (between ? 'This year your digger waited' : 'Your digger waits') + share(dw / d) + 'for a truck. ' + (n < 2 ? 'A <b>Wash Plant</b> can stand beside the pit, where the bucket empties straight into it, and then no truck is needed.' : 'Bring the plant to the pit with <b>T</b>, and none is needed.') + ' One more <b>Dump Truck</b> helps too.' : tw > 0.6 * t ? (between ? 'This year your trucks stood' : 'Your trucks stand') + share(tw / t) + 'under the digger. A bigger bucket, or one more digger, fills them faster.' : '';
}
const HINT = { s: '', t: -99 };
function crewHud() {
  const L = VEHS.filter(v => v.on > 0 || stopped(v)), P = $('pCrew'); P.hidden = !L.length; if (!L.length) return; const q = PL.veh || PL, tag = v => { const same = VEHS.filter(o => o.name === v.name); return v.name + (same.length > 1 ? ' ' + (same.indexOf(v) + 1) : ''); };
  const run = L.filter(v => !stopped(v)), idle = (k, s) => { const a = run.filter(v => v.kind === k && v.on > 40); return a.length && a.reduce((n, v) => n + v.busy, 0) / a.length < 0.5 && a.some(v => v.say === s); };
  const spare = K => VEHS.some(v => K[v.kind] && !(v.on > 0) && !PLAYERS.some(p => p.veh === v));
  const st = stripper(), pd = st && payUnder(st), now = run.some(v => v.busy < 0.6 && v.say === 'waiting for the hopper') ? washing && washing < 0.5 * FEED[S.up.sluice] ? /^Rock/.test(heldNote(false)) ? heldNote(false) : 'Rock holds up the feed rolls. A Jaw Crusher breaks it small first.' : 'The plant is full. A bigger one washes faster.' : st ? 'The ' + st.name + ' strips barren ground. ' + (pd > 98 ? 'A sample (Q) beside the cut shows how deep the pay lies.' : pd < 0.5 ? 'The pay lies right under it.' : 'The pay starts about ' + Math.round(pd * 3.28) + ' feet further down.') : run.some(v => DIGS[v.kind]) && S.tail >= 30 && (S.pay < 0.5 * S.wash / S.tail || S.pay * saleMult() < THIN) ? 'This dirt pays only ' + perYd(S.pay) + '. ' + (nextPay() && next.v && !next.lot ? 'The best hole in reach pays ' + holeTxt(next.f || next) + ': press H in the excavator, and a driver takes it there.' : 'Show the digger a better cut: Q samples the ground.') : spare({ truck: 1 }) && (idle('ex', 'waiting for a truck') || idle('drag', 'waiting for a truck')) ? 'The digger waits for a truck. One stands idle: hire it a driver.' : !S.up.force && !S.up.powder && idle('truck', 'waiting for a load') && run.some(v => v.kind === 'ex' && v.crew && v.crew.way.some(p => p[3] === 1 && kind[nearI(p[0], p[1])] === 1)) ? 'Frozen ground is slow for the digger. A Powder Magazine opens it, and Tiger Teeth bite better: B.' : spare(DIGS) && idle('truck', 'waiting for a load') ? VEHS.some(v => DIGS[v.kind] && v.off > 0 && !(v.on > 0)) ? 'The trucks wait for dirt. Take the digger to its next cut, dig one bucket and press H.' : 'The trucks wait for dirt. A digger stands idle: hire it a driver.' : run.some(v => v.kind === 'ex' && v.on > 60 && v.left > 0 && v.left < 0.35) && !(next && next.v) && !S.built.some(b => b.b === 'schoolhouse') ? 'The cut is nearly done. Q finds the next one.' : heldNote(false);
  if (now === HINT.s || !HINT.s || Math.abs(S.time - HINT.t) > 12) { HINT.s = now; HINT.t = S.time; } const hint = HINT.s; // a line goes when it has not applied for 12 s: two that take turns would make the panel jump
  let h = '<span class="lbl">Crew</span><span class="lbl">' + (!run.length ? '' : money(run.reduce((s, v) => s + wageOf(v), 0)) + ' a minute') + '</span><span class="lbl">busy</span>';
  for (const v of L.sort((a, b) => stopped(b) - stopped(a)).slice(0, 8)) h += '<b>' + tag(v) + '</b>' + (stopped(v) ? '<span style="color:#e0604a">stopped · ' + wayTo(v.x - q.x, v.z - q.z) + '</span><span></span>' : '<span style="color:' + (v.say.startsWith('waiting') ? '#ffd23f' : 'var(--dim)') + '">' + (v.rest ? 'waiting · no wage' : v.say) + (v.kind === 'ex' && v.left > 0 && !/^(going|waiting)/.test(v.say) ? ' · ' + (v.left < 0.3 ? 'nearly done' : Math.round(v.left * 3.28) + ' ft to go') : '') + '</span><span class="bar"><i style="width:' + Math.round(100 * v.busy) + '%;background:' + (v.busy < 0.5 ? '#ffd23f' : '#8fc45a') + '"></i></span>');
  if (L.length > 8) h += '<p>and ' + (L.length - 8) + ' more</p>'; if (hint) h += '<p>' + hint + '</p>'; if (P.innerHTML !== h) P.innerHTML = h;
}

// ---------- camera and cursor
const cam = { yaw: Math.PI * 0.75, yawT: Math.PI * 0.75, zoom: 11, pull: 0, t: [0, 0, 0], cut: true }, mouse = { x: 0, y: 0 }, FAR = 200;
let W = 1, H = 1;
function camBasis(yaw = cam.yaw) {
  const p = 0.6155, toCam = [Math.cos(yaw) * Math.cos(p), Math.sin(p), Math.sin(yaw) * Math.cos(p)], fw = scale(toCam, -1), r = norm(cross(fw, [0, 1, 0]));
  return { toCam, fw, r, up: cross(r, fw) };
}
// What is drawn to face the camera (blades of grass, leaves, ripples) is laid out for the nearest of the four views it rests in, so that it lies still on the land, and fades while the view turns on to the next one. Laid out for the camera as it turned, all of it swept over the land and looked like film grain.
// The way to the camera in that view, and how near to it the view stands: 1 at rest, 0 half way between two
const atRest = () => { const q = Math.PI / 2, a = (Math.round(cam.yaw / q - 0.5) + 0.5) * q; return [...camBasis(a).toCam, clamp((q / 2 - Math.abs(cam.yaw - a)) * 4, 0, 1)]; };
// Ground that hides the bucket, the machine or the miner is drawn see-through, and the cursor passes through it too: what you see is what you aim at.
// A point of ground is cut when it stands above one of them and the line of sight through it runs on into open air close by: within CUT_R on the screen, 1.2 m nearer or farther.
// The shader in TER_FS applies the same rule.
const foci = [[0, 0, 0], [0, 0, 0]];
function cutAt(x, y, z, toCam) {
  if (!cam.cut) return false;
  for (const F of foci) {
    const v = [x - F[0], y - F[1], z - F[2]], al = dot(v, toCam); if (al < 0.3 || v[1] < 0.15) continue;
    if (Math.hypot(v[0] - al * toCam[0], v[1] - al * toCam[1], v[2] - al * toCam[2]) > CUT_R * 0.8) continue;
    for (let s = -2; s <= 2; s++) { const t = al + s * 0.6; if (t >= 0.2 && groundAt(x - toCam[0] * t, z - toCam[2] * t) < y - toCam[1] * t - 0.3) return true; }
  }
  return false;
}
function pick() {
  const B = camBasis(), ax = cam.zoom * W / H, o = add(add(add(cam.t, B.r, (mouse.x / W * 2 - 1) * ax), B.up, (1 - mouse.y / H * 2) * cam.zoom), B.fw, -90);
  const under = t => { const x = o[0] + B.fw[0] * t, y = o[1] + B.fw[1] * t, z = o[2] + B.fw[2] * t; return x >= 0 && x <= LX && z >= 0 && z <= LZ && y < groundAt(x, z) && !cutAt(x, y, z, B.toCam); };
  let far = 220; for (let t = 0; t < 220; t += 0.15) if (under(t)) { let a = t - 0.15, b = t; for (let k = 0; k < 8; k++) { const m = (a + b) / 2; if (under(m)) b = m; else a = m; } far = b; break; }
  // Over the bed of a truck the mouse means the bed, not the ground two metres behind it that one would see without the truck. A bucket that is digging still means the ground.
  const at = t => ({ x: o[0] + B.fw[0] * t, z: o[2] + B.fw[2] * t }), v = PL.veh; if (!inp.dig || v && v.load.v >= v.cap - 1e-6) for (const q of VEHS) if (q.kind === 'truck' && q !== v) { const t = (deckY(q) + 0.3 - o[1]) / B.fw[1], p = at(t); if (t < far && bedAt(p.x, p.z) === q) return p; }
  return far < 220 ? at(far) : null;
}

// ---------- one step of the world
let testing = false;
function tickFx() { // floaters rise and fade, specks fly and fall
  for (const b of S.built) if ((b.b === 'house' || b.b === 'schoolhouse') && S.time - b.at > BUILD_T && parts.length < 240 && Math.random() < 0.05) { const c = Math.cos(b.yaw), s = Math.sin(b.yaw), a = -0.55 * b.hl, d = -0.35 * b.hw * b.s; fling([b.x + c * a - s * d, b.y + 2.7 + 1.25 * b.hw, b.z + s * a + c * d], [0.25, rand(0.6, 0.9), 0.1], rand(1.4, 2.2), WOODSMOKE, -0.4, 0.13, -1); } // the stoves are lit
  for (const b of BOOMS) if (parts.length < 300) fling([b.x + 0.12, groundAt(b.x, b.z) + 0.3 + 0.1 * b.t, b.z], [rand(-0.8, 0.8), rand(0.5, 2), rand(-0.8, 0.8)], 0.25, SPARK, 5, 0.025);
  tickTrees();
  for (let k = floaters.length - 1; k >= 0; k--) { const f = floaters[k]; f.p[1] += 0.7 * DT; if ((f.life -= DT) <= 0) floaters.splice(k, 1); }
  for (let k = parts.length - 1; k >= 0; k--) { const p = parts[k]; p.v[1] -= p.g * DT; p.p = add(p.p, p.v, DT); if (p.land < 0) { if (Math.hypot(...p.v) > 1.3) p.v = scale(p.v, 1 - 3 * DT); /* the air holds a fast puff back */ p.size += (p.land < -1 ? 0.55 : 0.3) * DT; p.p[0] += 0.5 * DT; } else if (p.land) { const y = groundAt(p.p[0], p.p[2]) + p.size * 0.7; if (p.p[1] < y) { p.p[1] = y; p.v = [p.v[0] * 0.8, Math.abs(p.v[1]) * 0.25, p.v[2] * 0.8]; } } if ((p.life -= DT) <= 0) parts.splice(k, 1); }
}
function tick() {
  S.time += DT; tickYear();
  if (!testing) inp.C = pick() || inp.C;
  NET.all = 0; for (const p of PLAYERS) { turn(p); if (!PL.veh) tickMiner(); else if (edge.e) exitVeh(); else if (edge.r) recover(PL.veh); else if (edge.h) { PL.veh.kept = null; hireKey(PL.veh); } }
  liftWalls();
  for (const v of VEHS) {
    if (v.hand) work(v); if (v.hand) { v.on += DT; tally(v); v.busy += ((v.say.startsWith('waiting') ? 0 : 1) - v.busy) * DT / 25; } // busy: the share of its time it has worked of late
    const p = driverOf(v), driven = !!p; turn(p || ME); if (v.kept && driven && (inp.w || inp.s || inp.a || inp.d || inp.dig || inp.dump || inp.f || edge.g || edge.q)) v.kept = null; (v.float ? sail : drive)(v, driven ? inp.w - inp.s : 0, driven ? inp.d - inp.a : 0);
    KIND[v.kind].tick(v, driven); stir(v); if (v.crew && !v.hand) watch(v);

    const F = frameOf(v); v.body.setNextKinematicTranslation({ x: v.x, y: F.P[1], z: v.z }); v.body.setNextKinematicRotation(quat(F.f, F.u, F.s));
  }
  turn(ME); NET.all = 1; // from here the claim itself speaks
  if (beat % 60 === 0) S.flags = S.flags.filter(f => !(sunkAt(f) > 0.3 && Array.isArray(f.c) && !leftIn(f).c.length)); // a sample dug out to its last inch has nothing more to say
  if (S.up.discover >= 3) tickSurvey(16);
  tickPlant(); tickBelts(); tickJob(); if (S.step) tickStep(); if (S.season < 3 && !testing) guide(); tickBooms(); tickPump(); slump(12000, 1); crumble(); settle(); seep(); tickStorm(); if (!(S.win > 0)) overStones(flow); tickSkin(); flush();
  tickStones(); if (beat % 30 === 0) tickBones(); const t0 = performance.now(); world.step(); stepMs += (performance.now() - t0 - stepMs) * 0.05;
  guard();
  tickFx();
  if (S.t <= 90 && !S.warned && !(S.win > 0)) { S.warned = 1; toast('<b>The creek freezes in a minute and a half.</b> The sluice stands still in winter, so wash what you can now. Water in a cut turns to solid ice: pump it dry before then. Your ground stays open, and pay dirt you pile up can be washed in spring.', 9000, 1); sfx('horn'); }
  for (const p of PLAYERS) for (const k in p.edge) delete p.edge[k];
}

// ---------- rendering (WebGL2)
const cv = $('cv'), gl = cv.getContext('webgl2', { antialias: true, alpha: false }); if (!gl) { $('load').textContent = 'Paystreak needs WebGL 2, and this browser does not offer it. Turn on hardware acceleration in its settings, or try another browser.'; throw new Error('no WebGL 2'); }
cv.addEventListener('webglcontextlost', () => { keep(); S.mode = 'over'; hideModal(); showModal('<h2>The picture is gone</h2><p>The graphics card has let go of the page, as it can after a long sleep. ' + (NET.role === 'guest' ? 'The claim is safe with its host.' : 'Your claim is saved.') + '</p><div class="btns"><button class="btn" id="mA">Load the page again</button></div>'); $('mA').onclick = () => location.reload(); });
// The sun: where it stands, and the shadow map both shaders read. Lit ground is warm, shade is cool.
let SUN = norm([-0.6, 0.75, 0.12]); const /* low in the west, 45 degrees off every one of the four views, so shadows show in all of them */ SMAP = 2048, SHADE = ['uniform vec4 uRest; uniform vec3 uSun, uSunD; uniform float uFair; uniform mat4 uSVP; uniform highp sampler2DShadow uShadow; uniform float uGloom; uniform vec2 uCl; uniform int uLamps; uniform vec4 uLamp[12];',
  'uniform highp sampler2D uNoi; float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return textureLod(uNoi, (i + f + 0.5) / 256., 0.).r; }', // smooth noise, 0 to 1, one lump a unit. The numbers come out of a texture: worked out for each pixel they took 8 ms of a frame on a 5K screen
  'float cloud(vec2 p) { vec2 q = p / 26. + uCl; return 1. - 0.42 * (1. - uGloom) * (1. - uFair) * smoothstep(0.52, 0.76, 0.66 * n2(q) + 0.24 * n2(q * 2.3 + 5.) + 0.1 * n2(q * 5.9 + 9.)); }', // the shadows of clouds that drift over the valley. A storm has one cloud over all of it
  'float shade(vec3 p, vec3 n) {', // how much sun reaches a point: nine taps of the shadow map around it
  '  vec3 c = (uSVP * vec4(p + n * 0.07, 1.)).xyz * 0.5 + 0.5; if (c.x < 0. || c.x > 1. || c.y < 0. || c.y > 1. || c.z > 1.) return (1. - 0.62 * uGloom) * cloud(p.xz);',
  '  c.z -= 0.0003; float s = 0.; const float t = 0.000634765625; for (int k = 0; k < 4; k++) s += texture(uShadow, c + t * vec3(float(k & 1) * 2. - 1., float(k & 2) - 1., 0.));',
  '  if (s > 0.02 && s < 3.98) { s += texture(uShadow, c); for (int k = -1; k <= 1; k += 2) s += texture(uShadow, c + t * vec3(k, 0, 0)) + texture(uShadow, c + t * vec3(0, k, 0)); s /= 9.; } else s = step(2., s);', // the four corners first: all in the sun or all in the shade, as most points are, and that settles it
  '  return s * (1. - 0.62 * uGloom) * cloud(p.xz); }',
  // the lamps of the machines and the miners, lit in a storm: where each one is and which way it points. ponytail: they shine through banks; they would each need a shadow map
  'vec3 lamp(vec3 p, vec3 n) { float s = 0.; for (int k = 0; k < uLamps; k++) { vec3 d = p - uLamp[k].xyz; float f = dot(n, -normalize(d)), r = length(d.xz) + 0.01, c = dot(d.xz, vec2(cos(uLamp[k].w), sin(uLamp[k].w))) / r; s += smoothstep(0.72, 0.96, c) * smoothstep(0.2, 1.6, r) * (1. - smoothstep(3., 14., r)) * (0.45 * smoothstep(-0.25, 0.05, f) + 0.55 * max(0., f)); } return uGloom * min(s, 1.4) * vec3(0.95, 0.78, 0.46); }',
  'vec3 light(vec3 p, vec3 n) { return vec3(0.38, 0.43, 0.54) * (1. - 0.3 * uGloom) + uSun * max(0., dot(n, uSunD)) * shade(p, n) + lamp(p, n); }',
  'uniform vec3 uSky; vec3 haze(vec3 c, vec3 p) { vec2 q = max(max(-p.xz, p.xz - vec2(' + LX.toFixed(1) + ', ' + LZ.toFixed(1) + ')), vec2(0.)); return mix(c, uSky, smoothstep(6., 82., length(q))); } vec3 mist(vec3 c, vec3 p) { vec3 w = max(c - 0.86, 0.); c = min(c, 0.86) + 0.14 * (1. - exp(-w / vec3(0.24, 0.32, 0.46))); /* what is too bright rolls off to a warm white and does not burn out */ return haze(c, p); }']; // the land past the map runs off into haze
const TER_VS = ['#version 300 es', 'uniform mat4 uVP; uniform highp int uVZ, uVX; uniform float uCS, uSnow; uniform vec2 uO; uniform highp sampler2D uH; uniform lowp sampler2D uDamp, uPress; uniform vec3 uToCam, uFocus[2]; uniform float uCutR; out float vPrs, vNear, vBr;',
  'layout(location=0) in float aH; layout(location=1) in float aFill; layout(location=2) in float aOrig; layout(location=3) in float aG; layout(location=4) in float aB; layout(location=5) in float aF; layout(location=6) in float aKind; layout(location=7) in float aGold; layout(location=8) in float aTrod; layout(location=10) in float aSkin; layout(location=11) in float aWs; layout(location=13) in float aLit; layout(location=9) in float aTorn;', // aWs: the level of the water, 1 m down where there is none near
  'out vec3 vP; out float vFill, vOrig, vG, vB, vGold, vTrod, vUp; out vec3 vSkin; flat out float vKind, vF; out vec3 vNs; out float vAO, vLit, vTorn; out vec4 vRib;', // vNs: the way the ground faces at a point, smooth from point to point, so that a bank is round and snow ends in a line and not along the triangles. // vF goes with vKind, not blended: a blended depth let a buried reef show through the grass along its edge
  'void main() { int ix = gl_VertexID / uVZ, iz = gl_VertexID - ix * uVZ; vP = vec3(float(ix) * uCS + uO.x, aH, float(iz) * uCS + uO.y); if (uO.x < 0. && min(vP.x, vP.z) >= 0. && vP.x <= ' + LX.toFixed(1) + ' && vP.z <= ' + LZ.toFixed(1) + ' && dot(uToCam.xz, step(vec2(' + LX.toFixed(1) + ', ' + LZ.toFixed(1) + '), vP.xz) - step(vP.xz, vec2(0.))) > 0.) vP.y += 0.06; /* the rim of the land round the map: a little high where it lies in front of the map, a little low where it lies behind, so that no crack shows */ if (uO.x == 0. && (ix == 0 || iz == 0 || ix == uVX - 1 || iz == uVZ - 1)) vP.y = aOrig; /* and the outermost row of the map stays on it, or a heap there is open at the side */ vFill = aFill; vOrig = aOrig; vG = aG; vB = aB; vF = aF; vKind = aKind; { float q = floor(aKind + 0.5); vRib = vec4(q == 2. ? vec2(1., aF) : vec2(0.), q == 1. ? vec2(1., aF) : vec2(0.)); } vGold = max(aGold, 0.); vBr = aGold < 0. || aGold > 1.5 ? 1. : 0.; vTrod = aTrod; vLit = aLit; vTorn = aTorn; vUp = aH - aWs; vSkin = vec3(aSkin * 255., 1., 0.) * (min(aFill, 0.1) + 1e-4); gl_Position = uVP * vec4(vP, 1.);',
  '  for (int k = 0; k < 9; k++) vSkin.z += textureLod(uDamp, (vec2(iz, ix) + 0.5 + 2.5 * vec2(k % 3 - 1, k / 3 - 1)) / vec2(uVZ, uVX), 0.).r;', // vSkin.z: above zero where the ground near by is damp, so that a pixel on dry ground need not ask
  '  vPrs = 0.; if (uSnow > 0.) for (int k = 0; k < 9; k++) vPrs += textureLod(uPress, (vec2(iz, ix) + 0.5 + 1.5 * vec2(k % 3 - 1, k / 3 - 1)) / vec2(uVZ, uVX), 0.).r;', // and the same for tracks in the snow
  '  { ivec2 q = ivec2(iz, ix), m = ivec2(uVZ - 1, uVX - 1); vec2 g = vec2(texelFetch(uH, min(q + ivec2(0, 1), m), 0).r - texelFetch(uH, max(q - ivec2(0, 1), ivec2(0)), 0).r, texelFetch(uH, min(q + ivec2(1, 0), m), 0).r - texelFetch(uH, max(q - ivec2(1, 0), ivec2(0)), 0).r) / (2. * uCS); vNs = normalize(vec3(-g.x, 1., -g.y)); }',
  '  vNear = 0.; for (int k = 0; k < 2; k++) { vec3 v = vP - uFocus[k]; if (length(v - dot(v, uToCam) * uToCam) < uCutR + 0.6 + 0.75 * length(vNs.xz) / vNs.y) vNear = 1.; }', // can it hide the work: only such ground is asked, pixel by pixel, whether to be see-through. On a steep bank the points stand farther apart, and so the margin grows
  '  vAO = 0.; for (int i = 0; i < 6; i++) { float a = float(i) * 1.0472 + 0.3; for (int k = 0; k < 2; k++) { float r = k == 0 ? 0.6 : 1.6; ivec2 t = clamp(ivec2(iz, ix) + ivec2(round(vec2(sin(a), cos(a)) * r / uCS)), ivec2(0), ivec2(uVZ - 1, uVX - 1)); vAO += clamp((texelFetch(uH, t, 0).r - aH) / r, 0., 1.) / 12.; } } }'].join('\n');
const COBBLES = [ // the ground and the ice both draw cells
  'vec3 stones(vec2 p) { vec2 i = floor(p), f = fract(p); float d1 = 9., d2 = 9., id = 0.;', // x: how far to the middle of the nearest stone. y: how far to the seam around it. z: a number of its own
  '  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) { vec2 g = vec2(x, y); vec4 h = texelFetch(uNoi, ivec2(i + g) & 255, 0); vec2 o = g + h.rb - f; float d = dot(o, o); if (d < d1) { d2 = d1; d1 = d; id = h.a; } else if (d < d2) d2 = d; }',
  '  return vec3(sqrt(d1), sqrt(d2) - sqrt(d1), id); }',
  'vec3 peb(vec3 s, vec3 bed, vec3 st) { return mix(bed * (0.78 + 0.3 * smoothstep(0.3, 0.6, s.x)), st * (1.2 - 0.75 * s.x), smoothstep(0.01, 0.12, min(0.8 * s.y, 0.52 - s.x))); }', // round stones, each lit at its crown, in a bed of something finer
  'vec3 shingle(vec2 p, float fine) { vec3 s = stones(p * 7.5); return mix(vec3(0.58, 0.54, 0.47), peb(s, vec3(0.53, 0.47, 0.38), s.z < 0.45 ? vec3(0.66, 0.61, 0.53) : s.z < 0.8 ? vec3(0.56, 0.54, 0.51) : vec3(0.63, 0.54, 0.43)), fine); }', // loose gravel
  'vec3 rubble(vec2 p, float a, float b, float fine) { vec3 s = stones(p * 3.2), t = stones(p * 9. + a); float w = s.z * 43.; vec3 r = mix(vec3(0.37, 0.36, 0.37), vec3(0.52, 0.50, 0.48), fract(s.z * 7.)) * (1.18 - 0.45 * s.x) * (0.9 + 0.2 * b) * (1. + 0.2 * sin(dot(p, vec2(cos(w), sin(w))) * 7. + w));', // broken rock: each stone leans its own way, and small stuff fills the gaps
  '  return mix(mix(vec3(0.27, 0.25, 0.24), vec3(0.46, 0.43, 0.39), t.z) * mix(0.85, 0.5 + 0.5 * smoothstep(0., 0.2, t.y), fine), r, smoothstep(0.05, 0.11, min(s.y, 0.4 + 0.35 * fract(s.z * 19.) - s.x))); }',
];
const TER_FS = ['#version 300 es', 'precision highp float;', 'in vec3 vP; in float vFill, vOrig, vG, vB, vGold, vTrod, vUp; in vec3 vSkin; flat in float vKind, vF; in vec3 vNs; in float vAO, vLit, vTorn, vPrs, vNear, vBr; in vec4 vRib; out vec4 o; float gF, gM;',
  'uniform vec3 uFocus[2], uToCam; uniform float uCut, uCutR, uCS, uFall, uSnow, uLand, uWet; uniform vec2 uFire; uniform lowp sampler2D uOwnT, uDamp, uPress, uMark; uniform highp int uVZ, uVX; uniform highp sampler2D uH;', ...SHADE,
  'float gnd(vec2 p) { ivec2 g = clamp(ivec2(round(p / uCS)), ivec2(0), ivec2(uVX - 1, uVZ - 1)); return texelFetch(uH, ivec2(g.y, g.x), 0).r; }',
  'const float B[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);',
  'float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
  'float vn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec2 r = textureLod(uNoi, (i.xy + vec2(37., 17.) * i.z + f.xy + 0.5) / 256., 0.).rg; return mix(r.x, r.y, f.z); }', // the same in three directions: green is red moved by (37, 17), so one look finds this layer and the next
  ...COBBLES,
  'vec3 sod(vec3 p, float n1, float n2) { float t = smoothstep(0.25, 0.75, 0.6 * vn(vec3(p.x * 0.1, 2., p.z * 0.1)) + 0.4 * vn(vec3(mat2(0.8, -0.6, 0.6, 0.8) * p.xz * 0.23, 7.))); vec3 c = mix(vec3(0.35, 0.46, 0.21), vec3(0.47, 0.55, 0.26), n1 * 0.65 + n2 * 0.35) * mix(vec3(0.86, 0.96, 0.98), vec3(1.07, 1.03, 0.92), t); return mix(c, mix(vec3(0.38, 0.35, 0.19), vec3(0.47, 0.33, 0.18), t) * (0.85 + 0.3 * n1), uFall); }', // the green of a meadow, cooler in some parts and drier in others. It turns in the fall
  'float blades(vec2 xz) { vec2 t = normalize(uRest.xz), q = vec2(dot(xz, vec2(t.y, -t.x)), -dot(xz, t) * 0.6); float v = 0.42, px = max(length(dFdx(q)), length(dFdy(q))); if (px > 0.035 || uRest.w < 0.01) return 0.5;',
  '  for (int k = 0; k < 3; k++) { vec2 s = q * vec2(17., 6.5) + vec2(0.37, 0.61) * float(k); s.y += texelFetch(uNoi, ivec2(int(floor(s.x)) & 255, 40 + k), 0).r; ivec2 i = ivec2(floor(s)); vec4 h = texelFetch(uNoi, (i + 90 * k) & 255, 0); vec2 f = s - vec2(i); float w = 0.36 * (1. - f.y), m = smoothstep(w + 0.12, w - 0.12, abs(f.x - 0.5 - (h.b - 0.5) * 0.8 * f.y * f.y)) * step(0.25, h.r) * smoothstep(0., 0.15, 1. - f.y); v = mix(v, 0.16 + 0.55 * f.y + 0.32 * h.a, m); }',
  '  return mix(0.5, v, uRest.w * (1. - smoothstep(0.014, 0.035, px))); }', // short grass: three layers of blades that stand up as the camera sees them, dark at the foot and light at the tip. Gone from far off, where a blade is less than a dot
  'vec3 ground(float d, int k, vec3 n, float fine) {', // the look of each kind of ground, by depth under the first surface. fine: 1 where the view is close enough to show single stones
  '  vec3 p = vP, c, s; float n1 = vn(p * 0.8), n2 = 0.55 * vn(p * 4.) + 0.45 * vn(vec3(mat2(0.8, -0.6, 0.6, 0.8) * p.xz, p.y) * 7.3 + 3.), n3 = mix(0.5, vn(p * 17.), fine);', // n2 is two layers, one turned, so its lumps do not line up in squares
  '  float dw = d + (n1 - 0.5) * 0.16 + (n2 - 0.5) * 0.06;', // the beds do not lie ruler-straight
  '  vec2 uv = n.y > 0.5 ? p.xz : abs(n.x) > abs(n.z) ? p.zy : p.xy;', // stones are laid out flat on the ground and upright on a wall
  '  if (d > -5. && vFill * 30. + n2 + 3. * (1. - n.y) * step(0.002, vFill) > 1.) {', // at the steep foot of a lump it begins at once, or grass climbs up its side. // loose fill: crumbs of soil with clods in it, or gravel, or rubble
  '    float m = vSkin.x / vSkin.y + (n2 - 0.5) * 0.5;',
  '    c = vec3(0.); if (m < 0.65) { c = vec3(0.505, 0.375, 0.235) * (0.86 + 0.28 * n2); if (fine > 0.) { s = stones(uv * 5.5 + 0.7 * n2); float e = fract(s.z * 37.), r = 0.13 + 0.3 * e * e, on = step(0.3, s.z); vec3 a = c * (0.80 + 0.22 * n3 + 0.22 * vn(p * 33.)); a *= 1. - 0.24 * on * (1. - smoothstep(r - 0.02, r + 0.1, s.x)); c = mix(c, mix(a, mix(vec3(0.48, 0.35, 0.22), vec3(0.63, 0.49, 0.32), fract(s.z * 91.)) * (1.2 - 0.5 * s.x / r) * (0.9 + 0.2 * n3), on * smoothstep(0., 0.07, r - s.x)), fine); } }',
  '    if (m > 0.35 && m < 1.65) c = mix(c, shingle(uv + n2 / 7.5, fine), smoothstep(0.35, 0.65, m));',
  '    if (m > 1.35) { c = mix(c, rubble(uv + 0.16 * n2, n2, n3, fine), smoothstep(1.35, 1.65, m)); }',
  '    return mix(c, vec3(0.50, 0.40, 0.27), 0.35 * smoothstep(0.4, 0.75, vn(p * 1.9 + 8.))) * (0.92 + 0.16 * n1);', // the three run into each other, and dirt lies over all of them
  '  }',
  '  if (k == 5 && dw < 0.6) { s = stones(uv * 3.5); return mix(vec3(0.34, 0.33, 0.29) * (0.68 + 0.3 * n2), mix(vec3(0.30, 0.32, 0.33), vec3(0.54, 0.52, 0.48), s.z) * (1.25 - 0.9 * s.x), smoothstep(0.02, 0.17, min(0.8 * s.y, 0.54 - s.x))); }', // the bed of the creek: cobbles, soft where two of them touch, or the seams show through the water as cracks
  '  if (dw >= vB) {', // bedrock: beds that dip east, cut into blocks by joints. Darker and more massive lower down
  '    s = stones(uv * 1.6 + 0.3 * n2); float a = s.z * 6.283; c = mix(vec3(0.43, 0.41, 0.44), vec3(0.29, 0.30, 0.35), smoothstep(vB + 0.3, vB + 1.2, dw)) * (0.86 + 0.24 * fract(s.z * 7.)) * (0.83 + 0.22 * vn(vec3(p.x * 0.7, p.y * 9. + p.x * 2. + p.z * 1.1, p.z * 0.7)));',
  '    c *= 1. + 0.2 * sin(dot(uv, vec2(cos(a), sin(a))) * 2.6 + a) + 0.16 * smoothstep(0.03, 0.06, s.y) * (1. - smoothstep(0.06, 0.12, s.y)) * step(0.35, n2); ', // each block leans its own way, and its edge is chipped
  '    vec2 vq = vec2(dot(p, vec3(0.46, 0.55, 0.30)), dot(p, vec3(-0.24, 0.42, 0.52))) + 0.1 * n2 + 0.16 * n1; for (int j = 0; j < 2; j++) { float i = floor(vq[j]); vec4 h = texelFetch(uNoi, ivec2(int(i) & 255, 11 + 20 * j), 0); float w = (0.012 + 0.05 * h.g * h.g) * smoothstep(0.3, 0.55, vn(p * 0.7 + 9. * h.b)), e = abs(vq[j] - i - 0.2 - 0.6 * h.b); if (h.r > 0.35) c = mix(c, mix(vec3(0.50, 0.38, 0.30), vec3(0.90, 0.89, 0.87) * (0.86 + 0.2 * n3), smoothstep(w, 0.8 * w, e)), 0.8 * smoothstep(w + 0.012, w, e) * step(0.004, w)); }', // veins of white quartz with rusty edges run straight through all the blocks, along two sets of cracks
  '    return c * (1. - 0.45 * (1. - smoothstep(0.01, 0.045, s.y))) * (0.92 + 0.16 * n3);',
  '  }',
  '  if (k == 1 && dw < gF) {', // frozen muck: moss on top, then silt with lenses of clear ice
  '    if (d < 0.07) { c = mix(vec3(0.44, 0.50, 0.36), vec3(0.56, 0.58, 0.44), n1); c = mix(c, vec3(0.66, 0.62, 0.50), 0.34 * smoothstep(0.48, 0.8, 0.65 * vn(p * 2.7 + 5.) + 0.35 * n2)) * (0.92 + 0.16 * n3); c = mix(c, vec3(0.55, 0.36, 0.26) * (0.8 + 0.4 * n1), 0.75 * uFall); s = stones(uv * 1.05 + 0.3 * n2 + 0.5 * n1); { float g = smoothstep(0.3, 0.75, 0.7 * vn(p * 0.35 + 60.) + 0.3 * n1); c *= 0.97 - (0.05 + 0.2 * g) * (1. - smoothstep(0., 0.1 + 0.16 * n2, s.y)) + (0.1 + 0.14 * g) * (0.5 - s.x); } s = stones(uv * 5. + 0.8 * n2); if (s.z > 0.62 + 0.3 * n1) c = mix(c, vec3(0.70, 0.73, 0.66), 0.6 * fine * (1. - smoothstep(0.1, 0.16 + 0.1 * fract(s.z * 37.), s.x))); /* humps of moss with cracks between them, as frost heaves them up, and spots of lichen */ return mix(sod(p, n1, n2) * (0.86 + 0.28 * n3), c, smoothstep(0.12, 0.62, gF + (n1 - 0.5) * 0.6 + (n2 - 0.5) * 0.35)); }',
  '    s = stones(uv * 0.9 + 0.25 * vec2(n1, n2)); c = mix(vec3(0.30, 0.26, 0.24), vec3(0.41, 0.37, 0.35), n2) * (0.85 + 0.3 * s.z); c = mix(c, vec3(0.60, 0.66, 0.73), 0.5 * smoothstep(0.35, 0.85, 0.5 * n1 + 0.5 * n3));',
  '    return mix(c, vec3(0.76, 0.86, 0.93), max(0.72 * (1. - smoothstep(0.01, 0.065, s.y + 0.05 * (n3 - 0.5))), smoothstep(0.62, 0.72, vn(vec3(p.x * 2.2, p.y * 20., p.z * 2.2))) * (1. - smoothstep(0.5, 0.85, n.y))));', // wedges of ice split it as mud cracks, and in a wall it lies in lenses
  '  }',
  '  if (k == 2 && dw >= gF) {', // reef quartz: crystal faces, rusty seams, smoky patches
  '    s = stones(uv * 3.); c = vec3(0.86, 0.84, 0.80) * (0.9 + 0.12 * s.z);',
  '    c = mix(c, vec3(0.62, 0.44, 0.30), 0.75 * (1. - smoothstep(0.015, 0.05, abs(vn(p * 2.4 + 3.) - 0.5))));',
  '    return mix(c, vec3(0.62, 0.63, 0.66), 0.5 * smoothstep(0.6, 0.8, n2));',
  '  }',
  '  if (d < 0.07) {', // grass: light and dark patches, dry tufts, blades. It turns in the fall
  '    c = sod(p, n1, n2);',
  '    c = mix(c, vec3(0.58, 0.56, 0.30), 0.26 * (1. - uFall) * smoothstep(0.5, 0.85, 0.7 * vn(p * 1.7 + 9.) + 0.3 * n2));',
  '    if (fine > 0.) { vec2 q = mat2(0.82, 0.57, -0.57, 0.82) * uv * 3.6 + 1.5 * vec2(n2, n1); vec4 h = texelFetch(uNoi, ivec2(floor(q)) & 255, 0); float r = 0.16 + 0.2 * h.g; c *= 1. + (h.g > 0.7 ? 0.10 : -0.15) * fine * step(0.35 + 0.75 * smoothstep(0.35, 0.65, vn(p * 0.55 + 21.)), h.a) * (1. - smoothstep(0.3 * r, r, length(fract(q) - 0.34 - 0.32 * h.rb))); }', // tussocks, one to a cell and whole inside it, so that one look is enough. The cells are bent and stand askew, and they come in patches, or the ground looks printed
  '    float lit = smoothstep(0.22, 0.75, vLit + (n1 - 0.5) * 0.3 + (n2 - 0.5) * 0.7); vec3 duff = mix(vec3(0.27, 0.21, 0.13), vec3(0.42, 0.32, 0.18), 0.5 * n2 + 0.5 * n3);', // under a tree: old needles and leaves, and little grass. Gold shows well on it
  '    return mix(c * (0.80 + 0.40 * blades(p.xz)), duff, 0.68 * lit) * (1. - 0.14 * vLit);',
  '  }',
  '  if (dw < 0.5) {', // topsoil: clods, a stone here and there
  '    s = stones(uv * 6. + 1.2 * n2); float e = fract(s.z * 37.), r = 0.07 + 0.2 * e * e; c = vec3(0.42, 0.30, 0.19) * (0.8 + 0.4 * n2) * mix(1., (0.9 + 0.2 * s.z) * (1. - (0.04 + 0.13 * n.y * n.y) * (1. - smoothstep(0., 0.16, s.y))), fine);',
  '    if (s.z > 0.7 + 0.24 * smoothstep(0.3, 0.6, n1)) c = mix(c, mix(vec3(0.49, 0.46, 0.42), vec3(0.62, 0.55, 0.44), fract(s.z * 91.)), fine * (1. - smoothstep(r, r + 0.05, s.x)));', // stones of all sizes, more of them in some parts
  '    return c * (0.94 + 0.12 * n3);',
  '  }',
  '  if (dw < vG) {', // gravel: tan, grey and rusty stones
  '    s = stones(uv * 9. + n2); c = s.z < 0.4 ? vec3(0.62, 0.56, 0.45) : s.z < 0.75 ? vec3(0.50, 0.49, 0.47) : vec3(0.58, 0.44, 0.32); vec3 a = vec3(0.50, 0.42, 0.31) * (0.85 + 0.3 * n2); c = mix(vec3(0.54, 0.49, 0.41), peb(s, a, c), fine);',
  '    if (gM > 0.) { s = stones(uv * 2.9 + 0.5 * n2 + 40.); float r = 0.2 + 0.26 * fract(s.z * 37.); if (s.z > 0.45 + 0.3 * n1 && s.x < r) c = mix(c, mix(a * 0.62, mix(vec3(0.50, 0.49, 0.48), vec3(0.63, 0.57, 0.48), fract(s.z * 91.)) * (1.12 - 0.5 * s.x / r) * (0.92 + 0.16 * n3), smoothstep(0., 0.05, r - s.x)), gM); }', // among them cobbles of all sizes
  '    return c * (0.92 + 0.16 * n1);',
  '  }',
  '  s = stones(uv * 12.); c = vec3(0.45, 0.27, 0.21) * (0.86 + 0.28 * vn(vec3(p.x * 1.3, p.y * 16., p.z * 1.3))); { float b = 0.65 * vn(vec3(p.x * 0.24 + p.z * 0.12, 5., p.z * 0.55 - p.x * 0.28) + 30.) + 0.35 * n1; c = mix(c, vec3(0.54, 0.38, 0.27), 0.7 * smoothstep(0.48, 0.62, b)) * (1. - 0.28 * smoothstep(0.44, 0.3, b)); }', // broad beds of ochre and of dark clay, that show from far off // pay: red clay in thin beds, with small stones
  '  if (s.z > 0.5 + 0.4 * smoothstep(0.3, 0.65, n1)) { float r = 0.08 + 0.24 * fract(s.z * 37.); c = mix(c, mix(vec3(0.56, 0.38, 0.28), vec3(0.62, 0.47, 0.36), fract(s.z * 91.)), fine * (1. - smoothstep(r, r + 0.1, s.x))); }',
  '  s = stones(uv * 2.7 + 0.5 * n2 + 70.); { float r = 0.13 + 0.27 * fract(s.z * 37.), k = gM; if (s.z > 0.62 + 0.3 * n1) c = mix(c * (1. - 0.3 * k * (1. - smoothstep(r, r + 0.12, s.x))), mix(vec3(0.37, 0.27, 0.25), vec3(0.53, 0.44, 0.41), fract(s.z * 91.)) * (1.2 - 0.5 * s.x / r) * (0.92 + 0.16 * n3), k * smoothstep(0., 0.06, r - s.x)); else c *= 1. - 0.34 * k * smoothstep(0.42, 0.62, vn(p * 0.6 + 14.)) * (1. - smoothstep(0.02, 0.1, s.y)) + 0.1 * k * (0.35 - s.x); }', // cobbles stuck in it, and in some parts it has dried and cracked. Dark, so that gold stands out
  '  return c * (0.94 + 0.12 * n2);',
  '}',
  'uniform vec2 uBend; vec3 shore(vec3 c, float fine) {', // the gravel the creek has laid along its banks: a strip on the outside of a bend, a wide bar on the inside. The curve is creekZ again
  '  vec2 b = vec2(3., 1.6) * sin(vP.x / vec2(13., 5.3) + uBend); float sd = vP.z - 26. - b.x - b.y; if (abs(sd) > 6.) return c; float e = abs(sd) - 2.6 - 1.7 * smoothstep(0., 0.05, -sign(sd) * (b.x / 169. + b.y / 28.1)) + 1.5 * (vn(vP * 0.9 + 3.) - 0.5) + 0.6 * (vn(vP * 3.7) - 0.5); if (e > 0.6) return c;',
  '  float w = vn(vP * 2.1), gr = 0.9 + 0.2 * vn(vP * 21.), sand = smoothstep(0.52, 0.72, vn(vP * 0.7 + 80.) + 0.15 * (w - 0.5)) * smoothstep(-2.2, -0.8, e); vec3 bed = mix(vec3(0.50, 0.45, 0.36), vec3(0.64, 0.58, 0.46), sand) * gr, s = stones(vP.xz * 7.5 + w), r = s.z > 0.7 ? vec3(0.67, 0.65, 0.60) : s.z > 0.35 ? vec3(0.53, 0.53, 0.53) : vec3(0.62, 0.52, 0.42), g = mix(mix(vec3(0.57, 0.54, 0.47), bed, 0.5), peb(s, bed, r), max(fine, 0.5)); g = mix(g, bed, sand * step(0.3, s.z));',
  '  float in_ = smoothstep(0., 0.05, 0.36 - s.x) * step(0.4, s.z); s = stones(vP.xz * 2.7 + 0.5 * w + 20.); float q = fract(s.z * 37.), R = 0.15 + 0.29 * q * q, on = step(0.3 + 0.55 * smoothstep(-1.8, 0.3, e), s.z), big = on * smoothstep(0., 0.04, R - s.x);',
  '  float m = max(smoothstep(0., -0.35, e), max(in_ * step(e, 0.6 * s.z - 0.15), big * step(e, 0.5 * q))); g = mix(g * (1. - 0.4 * on * (1. - smoothstep(R, R + 0.1, s.x))), mix(vec3(0.52, 0.52, 0.53), vec3(0.68, 0.63, 0.55), fract(s.z * 91.)) * (1.16 - 0.5 * s.x / R) * gr, big); return mix(c, g, m); }', // sand and pebbles, with cobbles of all sizes that lie thicker toward the water. The last stones lie single in the grass
  'float pressed(vec2 q) { vec2 s = 1. / vec2(uVZ, uVX); return smoothstep(0.12, 0.62, 0.25 * (texture(uPress, (q + vec2(0.7, 0.35)) * s).r + texture(uPress, (q - vec2(0.7, 0.35)) * s).r + texture(uPress, (q + vec2(0.35, -0.7)) * s).r + texture(uPress, (q - vec2(0.35, -0.7)) * s).r)); }',
  'float snow(vec3 p) { return uSnow * 1.1 - 0.06 - 0.5 * vn(p * 0.5 + 2.) - 0.32 * vn(p * 1.4) - 0.18 * vn(p * 6.); }',
  'void main() {',
  '  float a = 0.;',
  '  if (gl_FrontFacing) discard;', // the underside of the ground is never drawn
  '  if (vNear > 0.) for (int k = 0; k < 2; k++) {',
  '    vec3 v = vP - uFocus[k]; float al = dot(v, uToCam), perp = length(v - al * uToCam); if (al < 0.3 || v.y < 0.15 || perp > uCutR) continue;',
  '    for (int s = -2; s <= 2; s++) { float t = al + float(s) * 0.6; if (t < 0.2) continue; vec3 q = vP - uToCam * t; if (gnd(q.xz) < q.y - 0.3) { a = max(a, 1. - smoothstep(uCutR * 0.6, uCutR, perp)); break; } }',
  '  }',
  '  if (a * uCut * 0.86 > (B[(int(gl_FragCoord.x) & 3) + ((int(gl_FragCoord.y) & 3) << 2)] + 0.5) / 16.) discard;',
  '  vec3 n = normalize(cross(dFdx(vP), dFdy(vP))); if (n.y < 0.) n = -n;',
  '  float d = vOrig - vP.y; vec3 fl = n; n = normalize(mix(n, vNs, max(0.85, uSnow))); int k = int(vKind + 0.5); gF = vF; if (k != 5 && vRib.x + vRib.z > 0.) { float w = 0.7 * (n2(vP.xz * 2.3 + vP.y) - 0.5) + 0.4 * (n2(vP.xz * 7. + vP.y * 3.) - 0.5); if (vRib.x + w > 0.5) { k = 2; gF = vRib.y / max(vRib.x, 0.01); } else if (vRib.z + w > 0.5) { k = 1; gF = vRib.w / max(vRib.z, 0.01); } else if (k < 3) k = 0; } if (fract(vKind) > 0.1 && d < 0.07) k = 5;', // vRib: how much of a point is reef and how much frozen ground, each with its depth: their edges run rough over the triangles and not along them. // the creek keeps its cobbles where it runs over a reef or frozen ground
  '  float fine = 1. - smoothstep(0.03, 0.08, max(length(dFdx(vP)), length(dFdy(vP)))); gM = max(fine, 0.8 * (1. - smoothstep(0.06, 0.14, max(length(dFdx(vP)), length(dFdy(vP))))));', // fine: how well a pebble shows. gM: how well a cobble does
  '  bool low = d >= 0.07 || vFill >= 0.04, cty = fract(vKind) > 0.03 && fract(vKind) < 0.1; float gd = d, sown = 0.; int gk = k; if (low ? cty : vTorn > 0.1 && k != 5) { bool bare = vTorn + 0.5 * (n2(vP.xz * 2.1) - 0.5) + 0.35 * (n2(vP.xz * 9.) - 0.5) > 0.5; if (low != bare) { gk = 0; gd = low ? -9. : 0.1; sown = low ? 1. : 0.; } }', // torn sod, or grass grown over what was dug: the kind of ground is chosen first and its look worked out once, for that is the dearest thing here
  '  float sw = 0., lie = 0., dep = 0., tr = 0., rim = 0., bare = 0., gw = length(fwidth(vP.xz)) / (fwidth(vGold) + 1e-4); if (uSnow > 0.) { dep = uSnow * 1.1 - 0.06 - 0.5 * vn(vP * 0.5 + 2.) - 0.32 * vn(vP * 1.4); if (dep < -0.1 && uSnow <= 0.5) dep = -1.; else { dep -= 0.18 * vn(vP * 6.); if (vGold > 0.6) bare = smoothstep(0.4, 0.95, min(vGold / (1.5 + 5. * vn(vP * 2.3) + 3. * n2(vP.xz * 11.)), vGold * gw / (0.01 + 0.24 * n2(vP.xz * 4.) + 0.16 * n2(vP.zx * 13.)))); if (vBr > 0.) bare = max(bare, smoothstep(0.35, 0.8, vBr - 0.3 * uSnow - 1.1 * (n2(vP.xz * 2.3) - 0.5) - 0.7 * (n2(vP.zx * 10.) - 0.5))); float fz = smoothstep(0.6, 0.95, uSnow); lie = smoothstep(mix(-0.012, -0.12, fz), mix(-0.003, -0.05, fz), vUp) * (uLand > 0. || uFall > 0.5 ? 1. : 1. - smoothstep(0.02, 0.08, vFill + abs(vOrig - vP.y))) * (1. - bare) * smoothstep(-0.03, 0.03, (uLand > 0. ? n.y : vNs.y) - 0.78 + 0.25 * fz + 0.7 * (dep - 1.1 * uSnow + 0.56)); float m = lie * max(0.53 * uSnow * uSnow - 0.133, 0.95 * smoothstep(-0.01, 0.02, dep));',
  '    if (uLand < 0.5 && vPrs > 0. && m > 0.) { vec2 q = (vP.zx + 0.12 * vec2(n2(vP.xz * 5.), n2(vP.zx * 5. + 3.)) - 0.06) / uCS + 0.5; tr = pressed(q); rim = tr - pressed(q + vec2(0.06, -0.3)); m *= 1. - 0.5 * tr * smoothstep(0.5, 0.8, 0.55 * n2(vP.xz * 1.9 + 11.) + 0.45 * n2(vP.xz * 9.)); }', // where wheels and boots have pressed it: bluer, worn through in places, with a shaded lip on the side of the sun and a bright one across from it
  '    sw = m * smoothstep(0.7, 1.05, distance(vP.xz, uFire) + 0.25 * n2(vP.xz * 5.)); } }', // how much snow lies, worked out ahead of the ground, which costs more and shows nowhere under it. In spring, when it lies in drifts, two of the three noises tell where there is none near, and the rest is left out
  '  vec3 c = sw > 0.93 ? vec3(0.45, 0.45, 0.33) : ground(gd, gk, d > 0.07 && vFill < 0.04 && sown < 1. ? fl : n, fine); if (!low) c = mix(c, shore(c, fine), k == 5 ? smoothstep(-0.03, 0.05, vUp) : 1.);',
  '  float gv = vFill > 0.04 ? clamp(vSkin.x / vSkin.y, 0., 1.) : 0.; if (vTrod > 0.08) { float t = smoothstep(0.08, 0.75, vTrod), w = 0.5 * n2(vP.xz * 4.) + 0.5 * n2(vP.xz * 15. + 4.); vec2 q = vP.xz * 5.5; vec4 h = texelFetch(uNoi, ivec2(floor(q)) & 255, 0); vec3 e = mix(vec3(0.45, 0.36, 0.25), vec3(0.60, 0.50, 0.36), 0.35 * vn(vP * 1.3) + 0.35 * vn(vP * 5.) + 0.3 * vn(vP * 19.)); e = mix(e, vec3(0.62, 0.57, 0.50) * (0.6 + 0.5 * h.g), 0.8 * fine * step(0.66, h.a) * (1. - smoothstep(0.7, 1., length(fract(q) - 0.34 - 0.32 * h.rb) / (0.07 + 0.36 * (h.a - 0.66)))));',
  '    c = mix(c, mix(e, vec3(0.72, 0.70, 0.65) * (0.86 + 0.2 * vn(vP * 23.)), gv), (0.84 - 0.29 * gv) * smoothstep(0.2, 0.65, t + 0.75 * (w - 0.5)) * smoothstep(0.5, 0.8, n.y)); }', // a packed road: pale, close-grained earth with stones pressed into it, or grey crushed gravel. The grass wears away in patches along its edge
  '  float dmp = 0.; if (uLand < 0.5 && vSkin.z > 0.) { vec2 s = 1. / vec2(uVZ, uVX), q = (vP.zx + 0.5 * vec2(n2(vP.xz * 1.6), n2(vP.zx * 1.6 + 9.)) - 0.25) / uCS + 0.5; dmp = 0.25 * (texture(uDamp, (q + vec2(1.2, 0.6)) * s).r + texture(uDamp, (q - vec2(1.2, 0.6)) * s).r + texture(uDamp, (q + vec2(0.6, -1.2)) * s).r + texture(uDamp, (q - vec2(0.6, -1.2)) * s).r); dmp *= smoothstep(0.04, 0.34, dmp + 0.24 * (n2(vP.xz * 5.) - 0.5)); }', // how wet the ground is, from a picture of it, so that the edge of a wet patch wanders and shows no grid
  '  c *= mix(vec3(1.), vec3(0.56, 0.54, 0.56) + 0.3 * smoothstep(0.02, 0.06, vFill) * (1. - smoothstep(0.1, 0.3, vUp)), max(dmp, 0.35 * uWet) * (k != 5 || vFill > 0.02 ? 1. : smoothstep(-0.03, 0.05, vUp)));', // wet ground is dark. The bed of the creek only where it stands out of the water: its kind changes from triangle to triangle, and that must not show on the bank. Washed gravel that just stands out of the creek is paler, or its tips look like black shards
  '  if (vUp < 0.) c = mix(c, vec3(0.42, 0.42, 0.38), 0.55 * smoothstep(0., -0.08, vUp));', // seen through moving water the cobbles blur
  '  if (vUp < 0.42) c *= mix(vec3(1.), vec3(0.82, 0.84, 0.84) * (1. + 0.17 * smoothstep(0., -0.08, vUp)), (1. - smoothstep(0.01, 0.12 + 0.3 * vn(vP * 3.), vUp)) * max(uLand, smoothstep(0.08, 0.4, dmp)));', // and so is the bed under water, and a hand's breadth of the shore
  '  float mk = 0.; if (uLand < 0.5 && fine > 0.) { vec2 s = 1. / vec2(' + LX.toFixed(1) + ', ' + LZ.toFixed(1) + '), q = vP.xz * s; float a = texture(uMark, q).r, b = texture(uMark, q + uSunD.xz * 0.06 * s).r; mk = fine * (0.4 * (b - a) - 0.16 * a); c *= 1. + mk * (1. - sown) * (1. - 0.5 * smoothstep(0.15, 0.6, vTrod)) * (vFill > 0.02 ? 1. : k == 0 || k == 1 && d > 0.07 ? max(smoothstep(0.3, 0.7, vTorn), smoothstep(0.15, 0.6, vTrod)) : 0.); }', // the prints of cleats and lugs, each with a side in the sun and a side in the shade, on loose or bare earth and on a road
  '  if (uSnow > 0.) { if (d < 0.07 && vFill < 0.04) c = mix(c, dot(c, vec3(0.3, 0.6, 0.1)) * vec3(1.02, 0.98, 0.90), 0.6 * bare * smoothstep(0.5, 0.8, uSnow)); if (dep < 0.02 && dep > -0.22 && lie > 0.) c *= 1. - 0.42 * lie * (1. - smoothstep(-0.01, 0.02, dep)) * smoothstep(-0.01, 0.03, snow(vP - vec3(0.55, 0., -0.11) * 0.16)); if (sw > 0.) c = mix(c, mix(vec3(0.74, 0.80, 0.90), vec3(0.93, 0.94, 0.96), smoothstep(0., 0.10, dep)) * (0.95 + 0.07 * vn(vP * 1.1 + 4.)) * mix(vec3(1.), vec3(0.79, 0.83, 0.89) * (0.94 + 0.12 * n2(vP.xz * 8.)), tr) * (1. - (rim > 0. ? 0.34 : 0.16) * rim), sw) * (1. + sw * min(1., 3. * tr) * mk); }', // snow settles on what lies flat, in drifts with a clean edge: a few at first, then all of it. A drift is thick: blue where it thins out, and its edge throws a shadow away from the sun. The snow left in spring lies on grass alone: ground that has been worked is bare. Where gold shows it does not lie, so the specks can be seen
  '  vec3 li = light(vP, n); if (sw > 0.) { float q = max(li.r, max(li.g, li.b)); li *= mix(1., 0.96 * min(1., (1.04 + 0.62 * (q - 1.04)) / q), sw); }', // snow in full sun keeps its shape: what is brighter than level ground counts for less, or a white heap burns out
  '  if (uLand > 0.) { vec2 e = clamp(vP.xz, vec2(0.), vec2(' + LX.toFixed(1) + ', ' + LZ.toFixed(1) + ')); float u = smoothstep(0., 0.5, texture(uOwnT, (e.yx / ' + CS.toFixed(2) + ' + 0.5) / vec2(' + VZ.toFixed(1) + ', ' + VX.toFixed(1) + ')).r) * (1. - smoothstep(0., 9., length(vP.xz - e))); c = mix(c, vec3(dot(c, vec3(0.33))), (0.4 - 0.2 * u) * (1. - 0.8 * sw)) * (0.95 + 0.03 * u) * li; o = vec4(mix(mist(c, vP), haze(c, vP), sw), 1.); return; }', // the land round the map goes on in the shade of the ground at its edge and greys from there
  '  float hold = texture(uOwnT, (vP.zx / uCS + 0.5) / vec2(uVZ, uVX)).r; if (hold < 0.999) { ivec2 g = clamp(ivec2(round(vP.xz / uCS)), ivec2(0), ivec2(uVX - 1, uVZ - 1)); float o = texelFetch(uOwnT, ivec2(g.y, g.x), 0).r; float u = smoothstep(0., 0.5, hold); if (o < 0.9) c = mix(c, vec3(dot(c, vec3(0.33))), (0.4 - 0.2 * u) * (1. - 0.8 * sw)) * (0.95 + 0.03 * u);',
  // the line of the claim: red dashes where held ground meets ground that is not
  '    vec2 q = clamp(vP.xz / uCS, vec2(0.), vec2(float(uVX - 2), float(uVZ - 2))), t = fract(q); ivec2 b = ivec2(q.yx); float h00 = step(0.9, texelFetch(uOwnT, b, 0).r), h10 = step(0.9, texelFetch(uOwnT, b + ivec2(0, 1), 0).r), h01 = step(0.9, texelFetch(uOwnT, b + ivec2(1, 0), 0).r), h11 = step(0.9, texelFetch(uOwnT, b + 1, 0).r);',
  '    float e = length(vec2(mix(h10 - h00, h11 - h01, t.y), mix(h01 - h00, h11 - h10, t.x))); if (e > 0. && abs(mix(mix(h00, h10, t.x), mix(h01, h11, t.x), t.y) - 0.5) / e * uCS < 0.055 && fract((vP.x + vP.z) * 0.8) < 0.6 && (n.y > 0.6 || vOrig - vP.y < 0.25)) c = mix(c, vec3(0.86, 0.27, 0.17), 0.85); }', // on the wall of a pit it stays at the lip. Ground past the stakes is grey, and less so where it is surveyed and for sale
  '  c *= li * (1. - 0.5 * vAO) * (1. - 0.05 * clamp(d, 0., 6.));', // vAO, ambient occlusion: ground that stands higher close by shuts out the sky, so pits and the feet of banks are darker. Worked out a grid point each: a pixel each took 1 ms on a 5K screen
  '  if (uWet > 0. && uLand < 0.5) { float e = vn(vec3(vP.x * 0.55, 7., vP.z * 0.55)) + 0.25 * vn(vec3(vP.x * 2.3, 3., vP.z * 2.3)) + 0.12 * min(1., vTrod * 2.), f = 1.12 - 0.27 * uWet + (d < 0.07 ? 0.08 * (1. - min(1., vTrod * 2.)) : 0.); e += 0.16 * (d < 0.07 ? blades(vP.xz) - 0.5 : 0.) * (1. - smoothstep(f + 0.04, f + 0.16, e)) + 0.05 * (n2(vP.xz * 9.) - 0.5); float pud = smoothstep(f, f + 0.05, e) * smoothstep(0.985, 0.994, vNs.y) * smoothstep(0.03, 0.08, vUp) * (1. - uSnow) * smoothstep(2.4, 3.2, distance(vP.xz, uFire));',
  '    if (pud > 0.) { vec2 q = vP.xz * 3.2, i = floor(q); float t = fract(uCl.x * 66.7 + hash(i)), r = length(fract(q) - 0.5); vec3 w = mix(vec3(0.52, 0.60, 0.66), vec3(0.27, 0.32, 0.38), uGloom) * (0.78 + 0.5 * mix(0.5, smoothstep(0.3, 0.7, n2(vec2(dot(vP.xz, vec2(uRest.z, -uRest.x)) * 0.9, dot(vP.xz, uRest.xz) * 3.4 + uCl.x * 40.))), uRest.w)) + 0.35 * uGloom * (1. - t) * smoothstep(0.07, 0.02, abs(r - 0.45 * t)) + 0.5 * lamp(vP, vec3(0., 1., 0.)); c = mix(c * (1. - 0.4 * smoothstep(f - 0.08, f, e)), w, (0.38 + 0.5 * smoothstep(f, f + 0.22, e)) * pud); } }', // puddles: rain stands where the ground is level, the grass sticks out of it along the edge, rings run over it, and it is gone a minute after the storm. The gold is drawn over them
  '  float gn = clamp(log2(1. + max(0., vGold - (vFill > 0.04 ? 3. : 1.5)) / 6.), 0., 5.); vec2 cell = floor(vP.xz * 10.) + floor(vP.y * 10.) * 7.3;', // colour: gold specks in open ground, more of them the richer it is. Loose dirt that a driver throws aside as barren (BARREN) shows none
  '  if (hash(cell + 3.7) < gn * 0.045) { vec2 f = fract(vP.xz * 10.) - 0.5 - 0.2 * (vec2(hash(cell + 1.3), hash(cell + 2.9)) - 0.5); float r = 0.36 + 0.2 * hash(cell + 5.1), t = fract(uCl.x * 9. + hash(cell + 8.3));', // round grains up close, whole squares from far off, where a grain is less than a dot
  '    vec3 au = mix(vec3(0.86, 0.56, 0.10), vec3(1.0, 0.86, 0.34), smoothstep(-r, 0.6 * r, -f.x)); au = mix(mix(vec3(1.0, 0.80, 0.22), au, fine), vec3(1.0, 0.96, 0.72), max(step(4., gn) * step(0.5, hash(cell)), smoothstep(0.06, 0., abs(t - 0.5)) * step(0.6, hash(cell + 6.1)))); if (length(f) < mix(1., r, fine)) c = au * mix(1., 0.8 + 0.25 * shade(vP, n), fine); else c *= 1. - 0.3 * fine * (1. - smoothstep(r, r + 0.12, length(f - vec2(0.08, 0.)))); }', // a lit side, a little shadow, and now and then one that catches the sun
  '  o = vec4(c, 1.);',
  '}'].join('\n');
// uOut: above zero, the mesh is drawn swollen by that much along aO and in ink: with its front faces culled, that leaves an outline.
const NOISE = 'float h2(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 43.7); }';
const INS_VS = ['#version 300 es', 'uniform mat4 uVP; uniform float uOut;', 'layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in mat4 aM; layout(location=6) in vec3 aC; layout(location=7) in vec3 aO;', 'out vec3 vN, vC, vW; out vec4 vL; flat out vec3 vH;', // vL: metres along a heap and across it, and in y what the thing is, by the length of its normals: 1 a heap, 1.8 grass and 2 a spruce, with its light in x, 3 leaves. w: metres up it
  'void main() { vec3 k = max(vec3(dot(aM[0], aM[0]), dot(aM[1], aM[1]), dot(aM[2], aM[2])), 1e-9); bool clod = aC.g > 55.; vN = mat3(aM) * ((clod ? aO : aN) / k); float l = clod ? 1.5 : length(aN); vec3 q = aP * sqrt(k); vL = l > 4.5 ? vec4(q.x + 0.7 * q.y, 3., q.z + 0.5 * q.y, q.y) : l > 2.96 ? vec4(l - 3., 2., aP.y, q.y) : l > 2.5 ? vec4(l * 2. - 5., 1.8, aP.y, q.y) : vec4(q.x, l > 1.4 ? 1. : l > 1.25 ? 0.4 : l > 1.1 ? 0.3 : 0., q.z, q.y); vC = aC; vH = aC.b > 6. && aC.b < 20. ? (aM * vec4(aC.rg, fract(aC.b * 0.5) * 4. - 1., 1.)).xyz : vec3(0.); vW = (aM * vec4(aP, 1.)).xyz; if (uOut > 0.) vW += normalize(mat3(aM) * aO) * uOut; gl_Position = uVP * vec4(vW, 1.); }'].join('\n');
const INS_FS = ['#version 300 es', 'precision highp float;', 'in vec3 vN, vC, vW; in vec4 vL; flat in vec3 vH; out vec4 o; uniform float uOut, uCut, uCutR; uniform vec3 uFocus[2], uToCam; uniform highp sampler2D uH; uniform float uSnow;', ...SHADE, NOISE, ...COBBLES, 'const float B[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);',
  'float cov(float d, float w) { return clamp(0.5 - d / w, 0., 1.); }', // how much of a pixel w wide lies within an edge d away
  'vec4 foli(vec2 p) { vec2 i = floor(p), f = fract(p); vec4 b = vec4(9., 0., 0., 0.); for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) { vec2 g = vec2(x, y); vec4 h = texelFetch(uNoi, ivec2(i + g) & 255, 0); vec2 o = g + h.rb - f, r = vec2(cos(h.g * 6.283), sin(h.g * 6.283)); o = vec2(dot(o, r), dot(o, vec2(-r.y, r.x))); float d = length(vec2(o.x * 0.8, o.y * (1.5 + 0.9 * o.x))); if (d < b.x) b = vec4(d, h.a, o.y, h.g); } return b; }', // the nearest leaf of a crown: how far to its middle, a number of its own, which side of its rib, and which way it points
  'vec2 cel(vec2 p) { vec2 i = floor(p), f = fract(p); float d = 9., id = 0.; for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) { vec2 g = vec2(x, y), o = g + vec2(h2(i + g), h2(i + g + 31.7)) - f; if (dot(o, o) < d) { d = dot(o, o); id = h2(i + g + 7.3); } } return vec2(sqrt(d), id); }', // the nearest stone of a load: how far to its middle, and a number of its own
  'void main() { for (int k = 0; k < 2 && uCut > 0.; k++) { vec3 v = vW - uFocus[k]; float al = dot(v, uToCam); if (al > 0.5 && (uCut < 1.5 || v.y > 0.4) && 0.8 * min(uCut, 1.) * (1. - smoothstep(uCutR, uCutR * 1.6, length(v - al * uToCam) * (uCut < 1.5 ? 1. : 1.6))) > (B[(int(gl_FragCoord.x) & 3) + ((int(gl_FragCoord.y) & 3) << 2)] + 0.5) / 16.) discard; }', // uCut: a tree in front of the work is drawn see-through. 2: grass, bushes and stones too, but only on ground that stands higher than the work
  '  if (uOut > 0.) { o = vec4(0.09, 0.075, 0.07, 1.); return; } vec3 n = normalize(vN); float lf = 1.; if (vL.y > 2.5) { vec3 r = normalize(cross(vec3(0., 1., 0.), uRest.xyz)); vec2 q = vec2(dot(vW, r), dot(vW, cross(uRest.xyz, r))) * 8.; vec4 s = foli(q); if (dot(n, uToCam) < 0.62 * s.x - 0.04 || uCut > 0.5 && uCut < 1.5 && s.y < max(2.4 * uSnow, 1.25 * uFair - 0.25)) discard; float k = uRest.w * (1. - smoothstep(0.25, 0.8, fwidth(q.x))); lf = 0.68 + 0.2 * n2(q * 0.3 + 40.) + mix(0.2, 0.42 * s.y + 0.09 * sign(s.z) - 0.5 * max(0., s.x - 0.42), k); n = normalize(n + 0.45 * k * vec3(cos(s.w * 6.283), 0.3, sin(s.w * 6.283))); } /* leaves in clumps as the camera sees them, each lit in its middle, with a ragged edge to the crown */ float gr = vL.y > 2.5 ? lf : vL.y > 1.5 ? (0.62 + 0.72 * vL.x + 0.1 * vL.z) * mix(1., 0.8 + 0.4 * n2(vec2((vW.x - vW.z) * 13., vW.y * 3.5 + vW.x * 3.)) + (vL.y > 1.9 ? 0.6 * (n2(vec2(dot(vW, normalize(cross(n, vec3(0.01, 1., 0.)))) * 30., vW.y * 3.)) - 0.5) : 0.), 1. - smoothstep(0.02, 0.07, fwidth(vW.y))) : 1.; if (vL.y > 0.5 && vL.y < 1.5) { vec2 s = cel(vL.xz * 5.5 + 0.35 * n2(vL.xz * 3.)); float e = fract(s.y * 37.), r = 0.13 + 0.3 * e * e, on = step(0.3, s.y); gr = (0.84 + 0.3 * n2(vL.xz * 2.5 + 40.)) * mix(0.92, mix((0.74 + 0.2 * n2(vL.xz * 17.) + 0.24 * n2(vL.xz * 33.)) * (1. - 0.2 * on * (1. - smoothstep(r - 0.02, r + 0.09, s.x))), (0.82 + 0.4 * fract(s.y * 91.)) * (1.2 - 0.5 * s.x / r), on * smoothstep(0., 0.07, r - s.x)), 1. - smoothstep(0.03, 0.08, length(fwidth(vL.xz)))); }', // a load: crumbs of soil with clods of all sizes in it, as on a heap on the ground
  '  vec3 c = vC, glow = vec3(0.); if (c.g > 55.) c.g -= 60.; ivec2 g = ivec2(round(vW.zx / ' + CS.toFixed(3) + ')); float h = all(equal(g, clamp(g, ivec2(0), ivec2(' + NZ + ', ' + NX + ')))) ? vW.y - texelFetch(uH, g, 0).r : 9.;', // h: how high over the ground. Green above 55: a lump of soil or gravel as it falls, round and crumbly like a load
  '  float lay = floor(c.r / 8.); bool lies = lay > 0.; c.r -= 8. * lay; if (vL.y > 0.5 && vL.y < 1.5) { float q = c.b / max(c.r, 0.01), rk = smoothstep(0.8, 0.9, q), sh = smoothstep(0.55, 0.68, q), a = n2(vL.xz * 6.), f = 1. - smoothstep(0.03, 0.08, length(fwidth(vL.xz))); if (sh > 0.) { c = mix(c, rk > 0. ? rubble(vL.xz * 1.25 + 0.14 * a, a, n2(vL.xz * 17.), f) * 0.88 : shingle(vL.xz * 0.9 + 0.13 * a, f) * vec3(0.78, 0.78, 0.82), sh); gr = mix(gr, 1., sh); } c = mix(c, vec3(0.47, 0.35, 0.22), (0.55 - 0.3 * rk) * smoothstep(0.35, 0.75, 0.65 * n2(vL.xz * 1.7 + 8.) + 0.35 * n2(vL.xz * 6. + 30.))); }', // dirt lies over a load in patches, as it does over a heap on the ground
  '  if (c.g > 45.) { c.g -= 50.; float w = vL.x * 5.5; c *= mix(0.94, (0.84 + 0.26 * h2(vec2(floor(w), 5.))) * (1. - 0.45 * smoothstep(0.86, 0.96, fract(w))) * (0.92 + 0.16 * n2(vec2(w * 3., (vL.z + vW.y) * 1.5))), 1. - smoothstep(0.3, 0.9, fwidth(w))); }', // green above 45: planks side by side along x, a floor or a door
  '  else if (c.g > 35.) { c.g -= 40.; float w = vW.y * 9., r = floor(w), t = (vL.x + vL.z) * 4.5 + 0.5 * mod(r, 2.); c = mix(c, mix(c * (0.78 + 0.44 * h2(vec2(floor(t), r))), vec3(0.6, 0.56, 0.5), 0.75 * max(smoothstep(0.82, 0.9, fract(w)), smoothstep(0.9, 0.95, fract(t)))), 1. - smoothstep(0.3, 0.9, fwidth(w))); }', // green above 35: courses of brick
  '  else if (c.g > 25.) { c.g -= 30.; float w = vW.y * 15.; vec2 q = vec2(dot(vW.xz, vec2(6., 5.)), w); float v = 1. - smoothstep(0.4, 1.2, fwidth(w)); c *= mix(0.86, 1. - 0.72 * smoothstep(0.60, 0.68, n2(q + 7.)) - 0.10 * n2(q * vec2(3., 0.4)), v); }', // green above 25: the bark of a birch, white with dark dashes across it
  '  else if (c.g > 15.) { c.g -= 20.; float w = vL.z * 4.5, r = floor(w), t = vL.x * 3. + 0.5 * mod(r, 2.), v = 1. - smoothstep(0.3, 0.9, fwidth(w)); c *= mix(1., (0.82 + 0.36 * h2(vec2(floor(t), r))) * (1. - 0.4 * smoothstep(0.75, 1., fract(w))) * (1. - 0.3 * step(fract(t), 0.07)), v); }', // green above 15: a roof, in courses of shingles
  '  else if (c.g > 5.) { c.g -= 10.; float w = vW.y * 5.5; c *= mix(1., (0.94 + 0.1 * h2(vec2(floor(w), 3.))) * (1. - 0.34 * smoothstep(0.78, 0.98, fract(w))), 1. - smoothstep(0.3, 0.9, fwidth(w))); }', // green above 5: a wall of lapped boards
  '  if (h > 8. && vL.y > 0.2 && vL.y < 0.45) h = max(0., vL.w) + 0.05; if (vL.y > 0.35 && vL.y < 0.45 && c.r < 0.8) { vec3 m = cross(dFdx(vL.xwz), dFdy(vL.xwz)); float id = c.g * 97., f = fwidth(vL.x) + fwidth(vL.z) + fwidth(vL.w), k = 1. - smoothstep(0.012, 0.04, f); if (abs(m.x) > 0.7 * length(m)) c *= mix(1., 0.82 + 0.3 * smoothstep(-0.5, 0.5, sin(length(vL.zw) * 170. + 5. * n2(vL.zw * 11. + 4.))), k); else { c *= mix(1., 0.60 + 0.8 * n2(vL.zw * 36. + vL.x * vec2(1.4, 2.1)), k) * (0.88 + 0.24 * n2(vec2(vL.x * 3., 9.) + vL.zw * 3.)); if (lies) c = mix(c, vec3(0.31, 0.38, 0.17), 0.65 * smoothstep(0.55, 0.9, n.y) * smoothstep(0.5, 0.68, 0.75 * n2(vL.xz * 2.6 + id) + 0.25 * n2(vL.xz * 14.))); } }', // wood: rings on a cut end, ridges of bark along the side, and moss on a log that lies
  '  if (vL.y > 0.2 && vL.y < 0.35) { float hurt = (lay - 1.) / 12.; lay = 1.; vec3 fc = normalize(cross(dFdx(vL.xwz), dFdy(vL.xwz))), fa = abs(fc); vec2 q = fa.y > max(fa.x, fa.z) ? vL.xz : fa.x > fa.z ? vL.zw + 7. : vL.xw + 3.; /* laid on from the side that the face looks to, or it runs in stripes */ float a = n2(q * 2.2), b = n2(q * 9. + 30.), w = fwidth(q.x) * 9.; c *= vec3(1.06, 1.01, 0.94) * (0.68 + 0.26 * a + 0.16 * b + 0.14 * n2(vec2(vL.w * 7. + vL.x * 1.6 + 2. * a, 5.)) + 0.26 * h2(mat3x2(1., 7., 3., 5., 11., 2.) * floor(fc * 2.2 + 0.5))); c *= 1. - 0.5 * smoothstep(0.4, 0.6, n2(q * 3.1 + 90.)) * (1. - smoothstep(0.004, 0.016 + 0.1 * w, abs(n2(q * 1.7 + 60. + 0.12 * b) - 0.5))); c = mix(c, vec3(0.33, 0.39, 0.19) * (0.8 + 0.4 * b), 0.75 * smoothstep(0.1, 0.45, vL.w) * smoothstep(0.52, 0.66, 0.7 * n2((vL.xz + vL.w * vec2(0.7, 0.45)) * 1.9 + 12.) + 0.3 * n2((vL.xz - vL.w * vec2(0.5, 0.6)) * 9.))); /* moss grows over the edges of the faces */ if (hurt > 0.) { vec3 s = stones(q * 2.3 + 0.35 * vec2(a, b)); float k = smoothstep(0., 0.25, 1.35 * hurt - n2(q * 1.4 + 7.)), e = s.y / (0.02 + 0.035 * hurt); c = mix(c, vec3(0.72, 0.70, 0.66), 0.5 * k * (1. - smoothstep(1., 3.5, e))); c *= 1. - 0.8 * k * (1. - smoothstep(0.5, 1.2, e)); } }', // a boulder under the breaker cracks into blocks, dark seams with pale rock dust along them, more of them the nearer it is to bursting. // a boulder: mottled, in beds, with cracks, and moss on what was its top when it came to rest
  '  float sn = 0.; if (uSnow > 0. && (lies || vL.y > 1.9)) { float s = uSnow * (lay > 1. ? (lay - 1.) / 8. : lies ? 0.65 : 1.), z = 0.5 * (n2(vW.xz * 4. + vW.y * vec2(5.3, -3.1)) - 0.5), m = (vL.y > 1.9 && vL.y < 2.5 ? smoothstep(0.75 - 0.6 * s, 0.95 - 0.55 * s, vL.x + z) : smoothstep(0.95 - 0.6 * s, 1.05 - 0.55 * s, n.y + z)) * smoothstep(0., 0.15, s); c = mix(c, vec3(0.90, 0.92, 0.96), m); gr = mix(gr, 1., 0.8 * m); sn = m; }', // snow lies on what faces up, on the tips of the boughs first. Red above 8: a stone or a log, on which it lies too. Above 16: a machine, and how deep it lies on it, in eighths
  '  if (c.b > 30.) { float t = uCl.x * 41.667, u = vL.x + c.r * 4., f = clamp(u * c.g, 0., 1.), a = 0.55 * atan(vL.z, vL.w), w = 0.25 * n2(vec2(u * 0.9 - t * 9., a)) + 0.4 * n2(vec2(u * 1.9 - t * 12., a * 3.4)) + 0.35 * n2(vec2(u * 1.1 - t * 10., a * 8.)); if (w < 0.7 * f - 0.3) discard; float top = 0.74 + 0.3 * smoothstep(-0.7, 0.8, n.y); c = mix(vec3(0.42, 0.62, 0.74), vec3(0.95, 0.98, 1.), smoothstep(0.62 - 0.22 * f, 0.9 - 0.25 * f, w)) * top; n = normalize(uToCam + vec3(0., 1., 0.)); }', // a jet of water: streaks that run down it, and it comes apart toward its end
  '  else if (c.b > 20.) { float t = uCl.x * 41.667, u = vL.x + c.r, q = sqrt(clamp(u / (2. * c.r), 0., 1.)), f = c.g, w = f > 0. ? n2(vec2(vL.z * 13., vW.y * 2.2 + t * 6.)) : n2(vec2(u * 2.6 - t * 5., vL.z * 10.)), b = fract((u - 0.5) / 0.4); c = f > 0. ? mix(vec3(0.42, 0.62, 0.72), vec3(0.93, 0.97, 1.), smoothstep(0.75, 0.25, w) * (0.45 + 0.5 * f)) : mix(vec3(0.50, 0.40, 0.27), vec3(0.42, 0.65, 0.76), q) * (0.82 + 0.36 * w) + (0.08 + 0.22 * q) * smoothstep(0.62, 0.8, w + 0.4 * smoothstep(0.45, 0.05, b)); }', // water in a trough: muddy at the head, clear by the tail, white behind each riffle and where it falls
  '  else if (c.b > 5.) { float s = fract((vL.x + 1.3 * vL.w + vL.z) * 0.9), a = 0.18 + 0.12 * vL.w + 0.55 * (smoothstep(0.1, 0.16, s) - smoothstep(0.36, 0.42, s)); vec3 b = vec3(0.15, 0.24, 0.30);',
  '    if (c.b > 6.) { vec3 r = normalize(cross(vec3(0., 1., 0.), uToCam)); vec2 q = vec2(dot(vW - vH, r), 0.82 * (vW.y - vH.y) - 0.01); float id = floor(c.b * 0.5) - 2., w = 1.4 * fwidth(q.y) + 1e-4, x = abs(q.x); bool hired = id > 4.5;',
  '      float brim = length(max(vec2(x, abs(q.y - 0.065)) - vec2(hired ? 0.15 : 0.2, 0.006), 0.)) - 0.014, crown = max(hired ? length(vec2(x, q.y - 0.07)) - 0.13 : max(x - 0.13 + 0.2 * (q.y - 0.06), q.y - 0.18), 0.06 - q.y), hat = min(brim, crown), head = length(vec2(x, 0.9 * q.y)) - 0.115, body = max(x - min(0.215, 0.09 - 1.2 * (q.y + 0.1)), q.y + 0.1), ink = min(hat, min(head, body)) - 0.018;',
  '      b = mix(b, vec3(0.09, 0.10, 0.12), cov(length(max(vec2(x, abs(q.y + 0.25)) - vec2(0.15, 0.25), 0.)) - 0.03, w)); b = mix(b, vec3(0.06, 0.05, 0.05), cov(ink, w)); vec3 sh = id < 1.5 ? vec3(0.72, 0.20, 0.16) : id < 2.5 ? vec3(0.20, 0.45, 0.78) : id < 3.5 ? vec3(0.86, 0.66, 0.14) : id < 4.5 ? vec3(0.30, 0.62, 0.36) : vec3(0.95, 0.45, 0.10); sh = mix(sh, hired ? vec3(0.97, 0.93, 0.72) : 0.25 * sh, cov(abs(x - 0.085) - 0.016, w));',
  '      vec3 m = mix(b, sh, cov(body, w)); m = mix(m, vec3(0.87, 0.68, 0.52) * (1. - 0.32 * smoothstep(-0.03, 0.05, q.y)), cov(head, w)); m = mix(m, (hired ? vec3(0.94, 0.92, 0.86) : vec3(0.40, 0.29, 0.17)) * (1. - (hired ? 0.2 : 0.45) * cov(abs(q.y - 0.088) - 0.012, w)), cov(hat, w)); b = m * (1.12 - 0.3 * smoothstep(-0.14, 0.14, q.x)); a *= 1. - 0.65 * cov(ink, w); }', // the driver, seen through whichever pane is in front, across at the middle of the cab and up at the height of the pane: a seat, a shirt with braces, a head and a hat, with an ink line round them. A hired one wears a white hard hat and an orange vest with stripes
  '    c = mix(b, vec3(0.62, 0.78, 0.86), a); glow = uGloom * vec3(0.55, 0.40, 0.14); }', // glass: dark, with the sky in slanting bands, and lit from inside in a storm
  '  else if (lay > 10.) { float w = fwidth(vL.x), a = n2(vec2(vL.x * 7., vL.z * 0.8)), b = n2(vL.xz * 5. + 70.); c *= 0.93 + 0.1 * a + 0.05 * b; c *= 1. - 0.3 * (1. - sn) * (1. - smoothstep(0.008, 0.014 + w, abs(fract(vL.x / 0.77 + 0.5) - 0.5) * 0.77)); c = mix(c, vec3(0.50, 0.42, 0.30), 0.6 * (1. - sn) * (1. - smoothstep(0.03, 0.2 + 0.3 * b, h))); }', // canvas: strips sewn together that hang in soft folds, muddy along the hem
  '  else if (vL.y < 0.5) { vec2 q = vL.xz + vL.w * vec2(0.7, 0.45); c *= 0.93 + 0.14 * n2(q * 9. + 50.); c = mix(c, vec3(0.45, 0.36, 0.25), 0.6 * (1. - sn) * step(max(lay > 0. ? 0. : vC.r, vC.b), 0.88) * (1. - smoothstep(0.1, 1.3, h)) * smoothstep(0.35, 0.75, 0.6 * n2(q * 2.6 + 20.) + 0.4 * n2(q * 8. + 70.))); /* mud, but not on drops, fire or gold */',
  '    float v = (1. - sn) * (1. - smoothstep(0.03, 0.08, length(fwidth(vL.xzw)))), hi = max(vC.r, max(vC.g, vC.b)), lo = min(vC.r, min(vC.g, vC.b)); if (v > 0. && hi - lo < 0.09 && hi > 0.26 && hi < 0.48) { c *= 1. + v * 0.16 * (n2(vec2((vL.x - vL.z) * 45., vL.w * 2.5)) - 0.5); c = mix(c, vec3(0.37, 0.25, 0.17), v * 0.6 * (1. - abs(n.y)) * smoothstep(0.5, 0.8, 0.7 * n2(vec2((vL.x + vL.z) * 8., vL.w * 0.9 + 3.)) + 0.3 * n2(q * 15.))); }',
  '    else if (v > 0. && vC.r > 0.7 && vC.g > 0.5 && vC.b < 0.2) c = mix(c, vec3(0.24, 0.21, 0.19), v * 0.6 * smoothstep(0.79, 0.84, 0.5 * n2(q * 5. + 11.) + 0.5 * n2(q * 24.))); }', // rust runs down bare steel, and paint chips. Paint is never quite even, and dirt sticks to what is low down
  '  o = vec4(c * gr * mix(0.68 + 0.32 * smoothstep(0., 0.4, h), 1., sn) * light(vW, n) + glow, 1.); if (uGloom > 0. && vL.y < 0.5) o.rgb += uGloom * vec3(0.07, 0.09, 0.12) * smoothstep(0.55, 0.95, n.y) * (0.6 + 0.4 * n2(vW.xz * 3. + vec2(0., uCl.x * 60.))); o.rgb = mist(o.rgb, vW); }'].join('\n');
// Water: the grid again, drawn at the level of the water, kept only where that is above the ground.
const WAT_VS = ['#version 300 es', 'uniform mat4 uVP; uniform highp int uVZ; uniform float uCS; uniform vec2 uO;', 'layout(location=0) in float aH; layout(location=1) in float aS; layout(location=2) in vec2 aR; layout(location=12) in float aW; layout(location=14) in float aO;', 'out vec3 vP; out float vD, vW, vPit; out vec2 vR;',
  'void main() { vR = aR / 3.; vW = aW; vPit = smoothstep(0.3, 0.9, aO - aH); int ix = gl_VertexID / uVZ, iz = gl_VertexID - ix * uVZ; vP = vec3(float(ix) * uCS + uO.x, aS, float(iz) * uCS + uO.y); vD = aS - aH; gl_Position = uVP * vec4(vP, 1.); }'].join('\n');
const WAT_FS = ['#version 300 es', 'precision highp float;', 'in vec3 vP; in float vD, vW, vPit; in vec2 vR; out vec4 o; uniform float uT, uIce; uniform vec2 uRain; uniform vec3 uSilt; uniform vec4 uMud; uniform int uWadeN; uniform vec4 uWade[8], uWadeB[8]; uniform highp sampler2D uH; uniform vec3 uToCam; uniform float uCS;', ...SHADE, // uRain: how hard it rains, and how brown the water runs after it
  NOISE, ...COBBLES,
  'float gh(vec2 p) { vec2 q = clamp(p.yx / uCS, vec2(0.), vec2(' + (NZ - 0.01) + ', ' + (NX - 0.01) + ')), f = fract(q); ivec2 i = ivec2(q); return mix(mix(texelFetch(uH, i, 0).r, texelFetch(uH, i + ivec2(1, 0), 0).r, f.x), mix(texelFetch(uH, i + ivec2(0, 1), 0).r, texelFetch(uH, i + 1, 0).r, f.x), f.y); }', // the height of the ground
  'float run(vec2 p, vec2 d, float v) { float s = 0.; for (int k = 0; k < 2; k++) { float t = fract(uT * 0.7 + float(k) * 0.5), a = 0.; vec2 q = p - d * v * (t - 0.5) / 0.7 + float(k) * 17.3; for (int j = 0; j < 4; j++) a += n2((q + d * float(j) * 0.16) * 5.5); s += a * 0.25 * (1. - abs(2. * t - 1.)); } return s; }', // noise drawn out along the water and carried down it: two copies, each faded out as it jumps back
  'void main() {',
  '  if (vD < 0.004 - 0.0038 * smoothstep(0.1, 0.3, length(vR))) discard;', // the film on a waterfall is thinner than the wet edge of a pond
  '  float wid = fwidth(vP.x) + fwidth(vP.z) + 1e-5, bank = fwidth(vD) / wid, rag = smoothstep(0.12, 0.3, fwidth(vP.y) / wid); if (rag > 0.) rag = mix(1., smoothstep(0., 0.0004, vD - 0.0011 * n2(vec2((vP.z - vP.x) * 4., vP.y * 1.6 + uT * 1.3)) - 0.0004 * n2(vec2((vP.z - vP.x) * 13., vP.y * 4. + uT * 4.))), rag); else rag = 1.; if (rag <= 0.) discard; float shore = vD / max(bank, 0.05); bank = smoothstep(0.03, 0.15, bank) * (1. - smoothstep(0.1, 0.3, length(vR))); float dw = 0.4 * vD, dry = 1.; vec4 ds; for (int k = 0; k < 4; k++) { float h = vP.xz == clamp(vP.xz, vec2(0.), vec2(' + LX.toFixed(1) + ', ' + LZ.toFixed(1) + ')) ? vP.y - gh(vP.xz + 0.45 * vec2[4](vec2(1., 0.3), vec2(-0.3, 1.), vec2(-1., -0.3), vec2(0.3, -1.))[k]) : vD; dw += 0.15 * clamp(h, 0., vD + 0.3); dry = min(dry, h); ds[k] = smoothstep(0.03, -0.01, h); } float pud = max(min(ds.x, ds.z), min(ds.y, ds.w)) * (1. - vPit) * (1. - smoothstep(0.05, 0.15, length(vR))); dw = mix(dw, vD, smoothstep(0.1, 0.3, length(vR))); bank *= smoothstep(0.03, 0., dry); shore -= 0.16 * bank * n2(vP.xz * 3.3) * n2(vP.xz * 1.1 + 5.);', // rag: the sheet that runs down a step is millimetres deep when the creek is low. It tears where it is thinnest, or it ends along the straight sides of the triangles. shore: metres from the edge of the water, over a bank with some slope to it. The edge wavers
  // pud: a puddle in a wheel rut, with dry ground close by on two opposite sides. It is muddy.
  // dw is the depth evened out over half a metre. A step in the bed is no shore where no dry ground is near, and does not show as a hard line
  '  float dp = dw * mix(1., 0.45 + 1.9 * smoothstep(0.36, 0.66, 0.75 * n2(vP.xz * 0.26 + 11.) + 0.25 * n2(vP.xz * 0.8 + 4.)), smoothstep(0.005, 0.03, length(vR)) * (1. - vPit));', // the look of its depth: a creek runs over riffles and through pools, though its bed is dug even
  '  vec3 c = mix(vec3(0.37, 0.61, 0.66), mix(vec3(0.06, 0.25, 0.40), vec3(0.09, 0.26, 0.30), smoothstep(0.15, 0.4, dw)), 1. - exp(-2.2 * dp)); c = mix(c, vec3(0.47, 0.40, 0.28), 0.6 * uRain.y);', // pale in the shallows, dark where it is deep
  '  float still = vPit * (1. - smoothstep(0.1, 0.35, length(vR))); float dk = 1. - exp(-1.8 * dw); c = mix(c, mix(vec3(0.25, 0.24, 0.17), vec3(0.10, 0.22, 0.25), dk), mix(0.9, 0.6, dk) * still) + still * (0.13 - 0.1 * uGloom) * smoothstep(0.35, 0.75, 0.6 * n2(vP.xz * 0.33 + uT * 0.015) + 0.4 * n2(vP.zx * 0.8 - uT * 0.02)) * vec3(0.8, 0.95, 1.);', // a pool in a pit is murky and gives back the clouds
  '  if (still > 0.02 && uIce < 1.) { vec3 q = vP; q.xz += 0.22 * (vec2(n2(vP.xz * 1.9 + uT * 0.12), n2(vP.zx * 1.9 - uT * 0.1)) - 0.5) + 0.3 * uRest.w * uToCam.xz * (n2(vec2(dot(vP.xz, vec2(uRest.z, -uRest.x)) * 2., dot(vP.xz, uRest.xz) * 14. + uT * 0.6)) - 0.5); float hit = 0., t = 0.2; for (int k = 0; k < 9; k++) { vec3 a = q + t * vec3(-uToCam.x, uToCam.y, -uToCam.z); hit = max(hit, smoothstep(-0.04, 0.16, gh(a.xz) - a.y)); t *= 1.45; } c *= mix(vec3(1.06), vec3(0.58, 0.47, 0.42), hit * still); }', // and the bank behind it: the look of the camera, thrown back from the water, followed over the ground
  '  if (uRain.x > 0.) { vec2 q = vP.xz * 3.2, i = floor(q); float a = fract(uT * 1.6 + h2(i)), r = length(fract(q) - 0.5); c += 0.3 * uRain.x * (1. - a) * smoothstep(0.07, 0.02, abs(r - 0.45 * a)); }', // rings where drops fall
  '  float g = length(vR) * mix(1., smoothstep(0.03, 0.2, length(vR)), vPit), rip = n2(vP.xz * vec2(2.6, 5.2) + uT * vec2(0.5, 0.3)) * n2(vP.zx * vec2(3.1, 5.9) - uT * vec2(0.35, 0.45)); vec2 d = vR / (g + 0.001) * smoothstep(0., 0.02, g); float s = run(vP.xz, d, (0.5 + 2.5 * sqrt(g)) * (1. - 0.75 * vPit));',
  '  c += mix(vec3(0.13), vec3(0.05), still) * smoothstep(0.42 - 0.12 * still, 0.6, rip) * (1. - smoothstep(0.02, 0.1, g)) + (0.26 * (s - 0.5) + 0.20 * (1. - smoothstep(0.012, 0.05, abs(s - 0.54))) * smoothstep(0.3, 0.65, n2(vP.xz * 0.9 + vec2(uT * 0.4, 0.))) * smoothstep(0.05, 0.16, vD)) * smoothstep(0.003, 0.02, g);', // glints on still water, on water that runs the crests of ripples, drawn out along it. The clock never multiplies d: where the water turns, that would tear the noise finer every second
  '  float pl = 0., md; if (uSilt.z > 0.) { float a = length(vP.xz - uSilt.xy); pl = smoothstep(-0.8, 1.2, uSilt.x - vP.x + 1.4 * (n2(vP.xz * 1.3 + vec2(uT * 0.4, 0.)) - 0.5)) * (1. - smoothstep(0.25, 1., a / (36. * uSilt.z))) * smoothstep(0.001, 0.007, g) * (0.5 + 0.8 * n2(vP.xz * vec2(0.45, 1.1) + vec2(uT * 0.4, 0.))); } md = pl; if (uMud.w > 0.) md = max(pl, uMud.w * (1. - smoothstep(0.35, 1., (length(vP.xz - uMud.xy) + 3. * (n2(vP.xz * 0.45 + uT * 0.06) - 0.5)) / uMud.z)) * (0.8 + 0.6 * n2(vP.zx * 0.8 - uT * 0.09))); c = mix(c, vec3(0.52, 0.42, 0.27), max(0.7 * min(1., pl), 0.85 * min(1., md) * step(pl + 1e-4, md)));', // uMud: the cloud round a dredge that digs. The sluice sends its silt down the creek: a brown cloud from its tail that thins out on the way
  '  float foam = max(smoothstep(0.98 - 1.4 * min(g, 0.3), 1.14 - 0.95 * min(g, 0.3), s + 0.25) * smoothstep(0.015, 0.06, g), 0.5 * bank * smoothstep(0.02, 0., abs(shore - 0.07 - 0.05 * sin(uT * 0.9 + 9. * n2(vP.xz * 0.7))) - 0.05 * n2(vP.xz * 7. + uT * 0.2)) * smoothstep(0.35, 0.6, n2(vP.xz * 2.2 + uT * 0.25))); foam = max(foam, 0.9 * smoothstep(0.02, 0.2, vD) * smoothstep(0.66, 0.98, 0.62 * vW + 0.5 * s + 0.3 * n2(vP.xz * 3.1 + vec2(uT * 1.1, 0.)) + 0.55 * (n2(vP.xz * 8. + vec2(uT * 1.7, uT * 0.3)) - 0.5))); for (int k = 0; k < uWadeN; k++) { vec2 q = vP.xz - uWade[k].xy, w = uWade[k].zw; q = max(abs(vec2(dot(q, w), dot(q, vec2(-w.y, w.x)))) - uWadeB[k].xy, 0.); float e = length(q); if (e <= 0. || e > 1.1) continue; e += 0.07 * (n2(vP.xz * 3.7 + uT * 0.2) - 0.5); foam = max(foam, max(0.75 * smoothstep(0.09, 0.03, e) * smoothstep(0.25, 0.6, n2(vP.xz * 6. - uT * 0.7)), uWadeB[k].z * smoothstep(0.34, 0.1, abs(fract(e * 2.6 - uT * 1.1) - 0.5)) * (1. - min(1., e / 1.05)))); }', // rings and a broken collar of foam round whatever stands in the water
  '  float thin = mix(1., smoothstep(0.002, 0.012, vD), vPit); foam *= thin;', // what seeps down a step in a pit is a film, and no fall
  '  c = mix(mix(c, vec3(0.22, 0.17, 0.11) * (0.85 + 0.3 * n2(vP.xz * 2.1)), 0.85 * pud), vec3(0.93, 0.97, 1.), 0.85 * foam * (1. - pud));', // white water where it drops, and a broken line of it at the shore
  '  float ic = 0.; if (uIce > 0.) { float fl = mix(max(smoothstep(0., 0.1, vD), smoothstep(0.08, 0.25, g)), smoothstep(0.002, 0.012, g), vPit); vec3 k = stones(vP.xz * 0.5 + 0.3 * vec2(n2(vP.xz * 1.3), n2(vP.xz * 1.3 + 9.))); ic = smoothstep(0., 0.05, uIce * 1.05 - 0.12 - 0.7 * fl - 0.55 * vD * (1. - fl) + 0.3 * (n2(vP.xz * 1.9) - 0.5)) * smoothstep(0.004, mix(0.03, 0.07, smoothstep(0.6, 0.95, uIce)), vD - 0.03 * n2(vP.xz * 5.));', // fl: how well the water holds out. In the creek that goes by its depth: the current ends along the triangles at the shore, and so would the ice. It thins out at its edge, under full snow over the snow that reaches a hand down under it
  '    vec3 i = mix(vec3(0.60, 0.75, 0.84), vec3(0.70, 0.83, 0.90), k.z) * (0.95 + 0.1 * n2(vP.xz * 4.)); i = mix(i, vec3(0.93, 0.97, 0.99), 0.7 * (1. - smoothstep(0.008, 0.03, k.y))); float w = 0.7 * n2(vP.xz * vec2(0.5, 1.2) + 9.) + 0.3 * n2(vP.xz * 2.6); c = mix(c, mix(i, vec3(0.90, 0.92, 0.96), max(0.85 * smoothstep(0.42, 0.7, w), smoothstep(0.5, 0.05, shore + 0.3 * w))), 0.94 * ic); }', // ice at freeze-up: out from the shore and over still water first, over the current last. Plates with white cracks between them, snow blown over them and banked up at the edge
  '  c *= vec3(0.42, 0.47, 0.57) * (1. - 0.3 * uGloom) + 0.95 * uSun * uSunD.y * shade(vP, vec3(0., 1., 0.)) + (1. - 0.5 * still) * lamp(vP, vec3(0., 1., 0.));',
  '  o = vec4(mist(c, vP), mix(1., smoothstep(0., 0.05, shore), bank * (1. - ic)) * max((0.3 - 0.1 * still + (0.66 + 0.1 * still) * (1. - exp(-2.8 * dp))) * smoothstep(0., 0.03, vD + 0.02 * thin * smoothstep(0.1, 0.3, g)) + 0.9 * max(0., s - 0.5) * smoothstep(0.003, 0.02, g) + 0.3 * uRain.y + 0.15 * min(1., pl), 0.95 * max(foam, ic)) * mix(smoothstep(0.006, 0.035, vD + 0.035 * thin * smoothstep(0.12, 0.3, length(vR))), 1., ic)) * rag;', // a film a few millimetres deep on the grass is hardly there // clear in the shallows, where the bed shows through
  '  float a = 1. - o.a + o.a * o.a; o = vec4(o.rgb * o.a, o.a * o.a) / a;', // half-clear water, and the bed under it, are up to a third brighter than a plain blend makes them: the colours were chosen so
  '}'].join('\n');
const NO_FS = '#version 300 es\nprecision highp float;\nvoid main() {}'; // for the shadow map: depth only
function program(vs, fs) {
  const p = gl.createProgram();
  for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}
const U = (p, n) => gl.getUniformLocation(p, n);
let airProg, airVao, airBuf; const airs = new Float32Array(9 * 512); // a puff: where, how wide, colour, how thick, and a number for its shape. Below 0: the halo of a lamp
const AIR_VS = ['#version 300 es', 'layout(location=0) in vec4 aP; layout(location=1) in vec4 aC; layout(location=2) in float aS; uniform mat4 uVP; uniform vec3 uR, uUp, uC; out vec2 vQ; out vec4 vC; flat out float vS;',
  'void main() { vQ = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; vC = aC; vS = aS; gl_Position = uVP * vec4(aP.xyz + aP.w * (vQ.x * uR + vQ.y * uUp + 0.8 * uC), 1.); }'].join('\n'); // it stands a little nearer than its middle, so that the ground under it does not cut it
const AIR_FS = ['#version 300 es', 'precision highp float;', 'in vec2 vQ; in vec4 vC; flat in float vS; uniform float uDim; uniform highp sampler2D uNoi; out vec4 o; float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return textureLod(uNoi, (i + f + 0.5) / 256., 0.).r; }',
  'void main() { float d = length(vQ); if (vS < 0.) { o = vec4(vC.rgb, vC.a * (d < 0.12 ? mix(0.95, 0.55, d / 0.12) : d < 0.4 ? mix(0.55, 0.16, (d - 0.12) / 0.28) : mix(0.16, 0., min(1., (d - 0.4) / 0.6)))); return; }',
  '  vec2 q = vQ * 1.7 + vS * vec2(3.1, 7.7); float n = 0.65 * n2(q) + 0.35 * n2(q * 2.3 + 9.); o = vec4(vC.rgb * uDim * (1. + 0.16 * (1.4 * vQ.y - vQ.x) + 0.3 * (n - 0.5)), vC.a * smoothstep(0.95, 0.15, d + 0.9 * (n - 0.5))) ; if (d > 1.) discard; }'].join('\n'); // lobes, the ones to the west and on top in the sun
function cubeMesh() {
  const P = [], Nn = [];
  for (let a = 0; a < 3; a++) for (const sg of [-1, 1]) for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { const p = [0, 0, 0], n = [0, 0, 0]; n[a] = p[a] = sg; p[(a + 1) % 3] = u; p[(a + 2) % 3] = v; P.push(...p); Nn.push(...n); }
  return [P, Nn];
}
function ballMesh() { // an octahedron, each face split in four
  const P = [], mid = (p, q) => norm(add(p, q));
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) { const a = [x, 0, 0], b = [0, y, 0], c = [0, 0, z], ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); for (const t of [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]) for (const p of t) P.push(...p); }
  return [P, P];
}
function rockMesh() { // the ball with each corner pushed in or out and flat faces: a lump of dirt or rock
  const [B] = ballMesh(), P = [], Nn = [];
  for (let i = 0; i < B.length; i += 3) { const k = 0.8 + 0.45 * (Math.abs(Math.sin(B[i] * 12.9 + B[i + 1] * 78.2 + B[i + 2] * 37.7) * 43758.5) % 1); P.push(B[i] * k, B[i + 1] * k, B[i + 2] * k); }
  for (let i = 0; i < P.length; i += 9) { const a = P.slice(i, i + 3); let n = norm(cross(add(P.slice(i + 3, i + 6), a, -1), add(P.slice(i + 6, i + 9), a, -1))); if (dot(n, a) < 0) { n = add([0, 0, 0], n, -1); for (let k = i + 3; k < i + 6; k++) [P[k], P[k + 3]] = [P[k + 3], P[k]]; } Nn.push(...n, ...n, ...n); }
  return [P, Nn];
}
// A spruce, 1 high on a radius of 1: three skirts of seven sides.
const tuftFar = () => { const P = [], N = []; for (let k = 0; k < 7; k++) { const a = k * 2.4, e = (k * 0.618) % 1, i = k < 3, c = Math.cos(a), s = Math.sin(a), r = i ? 0.1 : 0.3, o = i ? 0.35 : 1, h = i ? 1 : 0.5 + 0.25 * e; P.push(c * r - s * 0.13, 0, s * r + c * 0.13, c * r + s * 0.13, 0, s * r - c * 0.13, c * o, h, s * o); for (const l of [0.2, 0.2, 0.9]) N.push(...scale(norm([c * 0.35, 1, s * 0.35]), 2.5 + l / 2)); } return [P, N]; }; // the same from far off, where a blade is a dot wide
function tuftMesh() { // fourteen blades of grass that bend over, 1 high on a radius of 1
  const P = [], Nn = [];
  for (let k = 0; k < 14; k++) {
    const a = k * 2.4 + 0.5 * Math.sin(k * 5.3), e = (k * 0.618) % 1, i = k < 5, r = i ? 0.1 : 0.26, o = i ? 0.2 + 0.35 * e : 0.75 + 0.4 * e, h = i ? 0.78 + 0.3 * e : 0.42 + 0.26 * e, c = Math.cos(a), s = Math.sin(a), at = (d, y, w) => [c * d - s * w, y, s * d + c * w];
    const m = r + (o - r) * 0.38, g = h * (i ? 0.66 : 0.84), [A, B, C, D, T] = [at(r, 0, 0.1), at(r, 0, -0.1), at(m, g, 0.085), at(m, g, -0.085), at(o, h, 0)], n = norm([c * 0.35, 1, s * 0.35]);
    for (const [p, l] of [[A, 0.15], [B, 0.15], [C, 0.5], [B, 0.15], [D, 0.5], [C, 0.5], [C, 0.5], [D, 0.5], [T, 0.9]]) { P.push(...p); Nn.push(...scale(n, 2.5 + l / 2)); } // lit as the boughs of a spruce are: dark at the foot, light at the tip
  }
  return [P, Nn];
}
function firMesh() { // a spruce, 1 high on a radius of 1: five skirts of eight boughs. The length of a normal says how light the point is: the tips of the boughs catch the sun
  const P = [], Nn = [], O = [], lit = [];
  for (const [y, t, r] of [[0.1, 0.46, 1], [0.27, 0.62, 0.83], [0.43, 0.77, 0.65], [0.59, 0.9, 0.46], [0.75, 1, 0.28]]) for (let k = 0; k < 16; k++) {
    const p = a => { const q = r * (a % 2 ? 0.66 : 1), w = a * 0.3927 + y * 9; return [Math.cos(w) * q, y + (a % 2 ? 0.05 : -0.01), Math.sin(w) * q]; }, a = p(k), b = p(k + 1), c = [0, t, 0], m = scale(add(a, b), 0.5 / r), n = norm([m[0] - 0.5 * (b[2] - a[2]) * (k % 2 ? 1 : -1) / r, 0.6, m[2] + 0.5 * (b[0] - a[0]) * (k % 2 ? 1 : -1) / r]);
    P.push(...a, ...b, ...c); [k % 2 ? 0.3 : 0.9, k % 2 ? 0.9 : 0.3, t === 1 ? 0.8 : 0.1].forEach(l => Nn.push(...scale(n, 3 + l))); O.push(...norm([a[0], 0.1, a[2]]), ...norm([b[0], 0.1, b[2]]), 0, 1, 0); }
  return [P, Nn, O];
}
function logMesh() { // a round log along X, 2 long on a radius of 1
  const P = [], Nn = []; for (let k = 0; k < 9; k++) { const [a, b] = [k, k + 1].map(q => [Math.cos(q * 0.6981), Math.sin(q * 0.6981)]), m = norm([0, a[0] + b[0], a[1] + b[1]]); P.push(-1, ...a, 1, ...a, 1, ...b, -1, ...a, 1, ...b, -1, ...b); for (let j = 0; j < 6; j++) Nn.push(...m); for (const e of [-1, 1]) { P.push(e, 0, 0, e, ...a, e, ...b); for (let j = 0; j < 3; j++) Nn.push(e, 0, 0); } }
  return [P, Nn.map(v => v * 1.3)]; // 1.3 long: the sign for wood
}
const chop = (P, k) => { // the corners of a boulder struck off flat, in three ways, or it is an onion that stands on its tip
  const Q = P.slice(), C = [[0, 1, 0, 0.88], [0, -1, 0, 0.85]]; for (let n = 0; n < 7; n++) { const a = n * 0.9 + k * 0.7 + 0.3 * Math.sin(n * 5 + k), e = (n % 2 ? 0.6 : -0.1) + 0.2 * Math.sin(n * 3.1 + k * 2); C.push([Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e), 0.84 + 0.1 * Math.abs(Math.sin(n * 7.7 + k * 4.1))]); }
  for (let i = 0; i < Q.length; i += 3) for (const [x, y, z, d] of C) { const t = Q[i] * x + Q[i + 1] * y + Q[i + 2] * z - d; if (t > 0) { Q[i] -= x * t; Q[i + 1] -= y * t; Q[i + 2] -= z * t; } } return Q; };
function boulderMesh(breaks = [0.17, 0.07], cut = -1) { // the lump of rock with each face broken twice into four, a little out of true. Its normals are 1.2 long: the sign for a boulder
  let [P] = rockMesh(); const Nn = [], O = [], mid = (a, b, w) => { const m = scale(add(a, b), 0.5); return scale(m, 1 + w * (Math.abs(Math.sin(m[0] * 12.9 + m[1] * 78.2 + m[2] * 37.7) * 43758.5) % 1)); };
  for (const w of breaks) { const Q = []; for (let i = 0; i < P.length; i += 9) { const [a, b, c] = [0, 3, 6].map(k => P.slice(i + k, i + k + 3)), d = mid(a, b, w), e = mid(b, c, w), f = mid(c, a, w); Q.push(...a, ...d, ...f, ...d, ...b, ...e, ...f, ...e, ...c, ...d, ...e, ...f); } P = Q; } if (cut >= 0) P = chop(P, cut);
  for (let i = 0; i < P.length; i += 9) { const a = P.slice(i, i + 3), n = scale(norm(cross(add(P.slice(i + 3, i + 6), a, -1), add(P.slice(i + 6, i + 9), a, -1))), 1.2); Nn.push(...n, ...n, ...n); }
  for (let i = 0; i < P.length; i += 3) O.push(...norm(P.slice(i, i + 3))); return [P, Nn, O];
}
function leafMesh(far) { // a lump of leaves: the ball with its faces split once more and its corners pushed in and out, round to the light. Its normals are five times as long: the sign for leaves
  const [B] = ballMesh(), P = [], Nn = [], out = p => { const n = norm(p), k = 0.84 + 0.3 * (Math.abs(Math.sin(n[0] * 12.9 + n[1] * 78.2 + n[2] * 37.7) * 43758.5) % 1); return scale(n, k); };
  for (let i = 0; i < B.length; i += 9) { const a = B.slice(i, i + 3), b = B.slice(i + 3, i + 6), c = B.slice(i + 6, i + 9), ab = add(a, b), bc = add(b, c), ca = add(c, a); for (const t of far ? [[a, b, c]] : [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]) { const q = t.map(out); let f = norm(cross(add(q[1], q[0], -1), add(q[2], q[0], -1))); if (dot(f, q[0]) < 0) f = scale(f, -1); for (const p of q) { P.push(...p); Nn.push(...scale(norm(add(f, norm(p))), 5)); } } }
  return [P, Nn];
}
let wood, landVao, landBuf, landW, landH, landIdx, landDirty = false; const LVX = LX + 2 * ROUND + 1, LVZ = LZ + 2 * ROUND + 1; // the land round the map: a grid of 1 m
function needles(A, cs, o, nx, nz, k) { // needles and old leaves round the foot of each tree, on a grid of cs metres that starts at o
  A.fill(0); for (const t of TREES) { const R = t.h * (t.soft ? 0.46 : 0.52), n = Math.ceil(R / cs), x = (t.x - o) / cs, z = (t.z - o) / cs; for (let a = Math.max(0, Math.round(x) - n); a <= Math.min(nx - 1, Math.round(x) + n); a++) for (let b = Math.max(0, Math.round(z) - n); b <= Math.min(nz - 1, Math.round(z) + n); b++) { const d = Math.hypot(a - x, b - z) * cs / R; if (d < 1) A[a * nz + b] = Math.max(A[a * nz + b], k * (1 - d * d)); } }
}
function landTris() { // its triangles: each square is cut the way the creek runs there, or the banks have saw teeth
  const ix = []; for (let a = 0; a < LVX - 1; a++) { const x = a - ROUND, up = creekZ(x + 1) > creekZ(x); for (let b = 0; b < LVZ - 1; b++) { const z = b - ROUND; if (x > 0 && z > 0 && x < LX - 1 && z < LZ - 1) continue; const i = a * LVZ + b, j = i + LVZ; if (up) ix.push(i, j, j + 1, i, j + 1, i + 1); else ix.push(i, j, i + 1, j, j + 1, i + 1); } }
  return new Uint32Array(ix);
}
function landUp() { // its heights, for this valley
  gl.bindVertexArray(landVao[0]); gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, landTris());
  const H = new Float32Array(LVX * LVZ), O = H.slice(), K = H.slice(), W = H.slice(), L = H.slice(), F = H.slice(); needles(L, 1, -ROUND, LVX, LVZ, 1);
  for (let a = 0, i = 0; a < LVX; a++) for (let b = 0; b < LVZ; b++, i++) { const x = a - ROUND, z = b - ROUND, cd = Math.abs(z - creekZ(x)), inn = x > 0 && z > 0 && x < LX && z < LZ, on = x >= 0 && z >= 0 && x <= LX && z <= LZ; O[i] = hillY(x, z); H[i] = O[i] - (inn ? 6 : on ? 0.02 : 0); K[i] = cd < 2 ? 5 : 0; W[i] = cd < 8 && !inn ? Math.min(surfY(x, creekZ(x)) + (x > 0 ? 0.15 : 0.13), cd < 4 ? 99 : H[i]) : H[i] - 1;
    if (!inn && cd >= 2) { const u = clamp(x, 0, LX), v = clamp(z, 0, LZ), j = nearI(u, v), f = kind[j] === 1 ? dF[j] * (1 - Math.hypot(x - u, z - v) / (4 + 5 * fbm(x / 4, z / 4, 53))) : 0; if (f > 0) { K[i] = 1; F[i] = f; } } } // frozen ground runs on past the edge of the map and thins out. The land dips under the edge of the map, so no gap shows
  landBuf.forEach((b, k) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, [H, O, K, W, L, F][k]); });
  gl.bindTexture(gl.TEXTURE_2D, landH); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, LVZ, LVX, gl.RED, gl.FLOAT, O); gl.bindTexture(gl.TEXTURE_2D, hTex); // the same heights as a picture: they turn the light out there, as hTex does on the map
}
const soft = new Uint16Array(NV), soften = () => { if (glAll || Math.abs(S.time - blotT) > 0.5) smear(); soft.fill(0); for (let i = VZ + 1; i < NV - VZ - 1; i++) { const t = trod[i] * 16; if (t) for (let a = -VZ; a <= VZ; a += VZ) { const w = a ? t : 2 * t; soft[i + a - 1] += w; soft[i + a] += 2 * w; soft[i + a + 1] += w; } } for (let i = 0; i < NV; i++) if (soft[i] < blot[i]) soft[i] = blot[i]; }; // roads as they are drawn: each point shares its wear with the eight round it, or a road that runs aslant has steps for an edge.
let blotT = -9; const blot = new Uint16Array(NV), spoilt = new Uint8Array(NV), BLOT_D = [], BLOT_W = []; for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { const r = Math.hypot(a, b); if (r > 0 && r < 3.3) { BLOT_D.push(a * VZ + b); BLOT_W.push(50000 - 10500 * r); } }
const LAIN = new WeakMap(); // where each boulder was first seen: x, z, r
function smear() { // dug and dumped ground spoils the grass for three points round it, here more and there less. Twice a second is enough
  blotT = S.time; blot.fill(0); for (let i = 0; i < NV; i++) spoilt[i] = torn[i] > 90 || fill[i] > 0.03 ? 1 : 0;
  for (let i = 3 * VZ + 3; i < NV - 3 * VZ - 3; i++) { if (!spoilt[i] || spoilt[i - 1] & spoilt[i + 1] & spoilt[i - VZ] & spoilt[i + VZ]) continue; if (blot[i] < 26000) blot[i] = 26000; const v = 0.65 + 0.4 * (i * 7919 % 97) / 97; for (let n = 0; n < BLOT_D.length; n++) { const j = i + BLOT_D[n], w = BLOT_W[n] * v; if (!spoilt[j] && blot[j] < w) blot[j] = w; } }
  for (const q of STONES) if (q.r) { const [X, Z, r] = LAIN.get(q) || LAIN.set(q, [q.x, q.z, q.r]).get(q), R = r + 0.9; for (let x = X - R; x <= X + R; x += CS) for (let z = Z - R; z <= Z + R; z += CS) { const i = nearI(x, z), w = 46000 * clamp(0.95 - 1.9 * (Math.hypot(((i / VZ) | 0) * CS - X, (i % VZ) * CS - Z) - r) + 0.5 * (i * 7919 % 97) / 97, 0, 1); if (blot[i] < w) blot[i] = w; } } // bare soil round a boulder, and where it lay before it was moved
  const T = pitch(); if (T) for (let c = Math.cos(T.a), s = Math.sin(T.a), a = -14; a <= 14; a++) for (let b = -14; b <= 14; b++) { const x = T.x + 1.5 * c + a * CS, z = T.z + 1.5 * s + b * CS, i = nearI(x, z), d = (x - T.x) * c + (z - T.z) * s, r = Math.hypot(d - clamp(d, 0.4, 2.4), (z - T.z) * c - (x - T.x) * s), w = 60000 * clamp(1.75 - 0.8 * r + 0.35 * (i * 7919 % 97) / 97, 0, 1); if (blot[i] < w) blot[i] = w; } // trodden bare between the tent and the fire
}
let terProg, insProg, shTer, shIns, shFB, shTex, terVao, terBuf, hTex, ownTex, cube, ball, watProg, watVao, watBuf, runBuf, frothBuf, skinBuf, litBuf, tornBuf; const kindF = F32(), litter = new Uint8Array(NV), TER = () => { if (glAll || !terBuf) for (let i = 0; i < NV; i++) kindF[i] = kind[i] + (Math.abs((i % VZ) * CS - creekZ(((i / VZ) | 0) * CS)) < 2.2 ? 0.25 : lawn[i] ? 0.06 : 0); return [reliefOf(), fill, orig, dG, dB, dF, kindF, gsurf]; }; /* what the ground's picture is drawn from: a number a grid point each */ const INST = 19, inst = new Float32Array(INST * 4096), binst = new Float32Array(INST * (MAX_BALLS + 64)); let nInst = 0;
function instMesh([P, Nn, O = Nn]) { // O: the direction each vertex swells in for an outline
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  for (const [loc, data] of [[0, P], [1, Nn], [7, O]]) { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0); }
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  for (let k = 0; k < 5; k++) { gl.enableVertexAttribArray(2 + k); gl.vertexAttribPointer(2 + k, k < 4 ? 4 : 3, gl.FLOAT, false, INST * 4, k * 16); gl.vertexAttribDivisor(2 + k, 1); }
  return { vao, buf, n: P.length / 3 };
}
// ---------- models: glTF binary files, drawn in place of the box machines once one has loaded. A model is a set of named parts, a part is one piece per ink.
// ponytail: reads what Blender's exporter writes for plain meshes: indexed triangles, positions and normals in their own buffer views, a base colour per material.
// No textures, skins, animations or node rotations: the game places every part itself. Add those here if a model comes to need them.
const MODELS = {}, MODEL_DIR = document.currentScript ? new URL('models/', document.currentScript.src).href : '', partQ = [], partData = new Float32Array(INST * 512); // partQ: the meshes of the parts to draw this frame, their instance rows in partData
function parseGLB(buf) {
  const dv = new DataView(buf); if (buf.byteLength < 28 || dv.getUint32(0, true) !== 0x46546C67) throw new Error('not a glTF binary file');
  const jl = dv.getUint32(12, true), J = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl))), bin = 28 + jl, parts = {};
  const acc = i => { const a = J.accessors[i], bv = J.bufferViews[a.bufferView], T = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType], o = bin + (bv.byteOffset || 0) + (a.byteOffset || 0); return new T(buf.slice(o, o + a.count * (a.type === 'VEC3' ? 3 : 1) * T.BYTES_PER_ELEMENT)); };
  for (const nd of J.nodes) if (nd.mesh !== undefined) parts[nd.name] = J.meshes[nd.mesh].primitives.map(p => {
    const pos = acc(p.attributes.POSITION), nor = acc(p.attributes.NORMAL), P = [], N = [], m = (J.materials || [])[p.material], c = m && m.pbrMetallicRoughness && m.pbrMetallicRoughness.baseColorFactor;
    for (const k of acc(p.indices)) { P.push(pos[3 * k], pos[3 * k + 1], pos[3 * k + 2]); N.push(nor[3 * k], nor[3 * k + 1], nor[3 * k + 2]); }
    const mid = [0, 1, 2].map(a => { let lo = 1e9, hi = -1e9; for (let i = a; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); } return (lo + hi) / 2; }); // the middle of a cab's glass is where its driver sits
    return { P, N, mid, col: !c ? [0.8, 0.8, 0.8] : c[2] > 0.8 && c[0] < 0.6 ? GLASS : c.slice(0, 3) };
  });
  return parts;
}
function loadModel(name) { // as a script that holds the .glb, because a page opened as a file may load a script and nothing else
  if (!MODEL_DIR) return;
  const x = document.createElement('script'); x.src = MODEL_DIR + name + '.js';
  x.onload = () => { try {
    const parts = parseGLB(Uint8Array.from(atob(self.GLB[name]), c => c.charCodeAt(0)).buffer); delete self.GLB[name];
    for (const k in parts) for (const p of parts[k]) { // an outline wants one direction a corner, so the faces that meet there swell together: the mean of their normals
      const sum = new Map(), key = i => Math.round(p.P[i] * 500) + ',' + Math.round(p.P[i + 1] * 500) + ',' + Math.round(p.P[i + 2] * 500), O = [];
      for (let i = 0; i < p.P.length; i += 3) { const s = sum.get(key(i)) || sum.set(key(i), [0, 0, 0]).get(key(i)); s[0] += p.N[i]; s[1] += p.N[i + 1]; s[2] += p.N[i + 2]; }
      for (let i = 0; i < p.P.length; i += 3) O.push(...norm(sum.get(key(i))));
      p.mesh = instMesh([p.P, p.N, O]);
    }
    const G = Object.values(parts).flat().filter(p => p.col === GLASS); if (G.length) { const lim = (a, f) => f(...G.map(p => { let m = p.P[a]; for (let i = a; i < p.P.length; i += 3) m = f(m, p.P[i]); return m; })), z0 = lim(2, Math.min), z1 = lim(2, Math.max); parts.lamp = [lim(0, Math.max), lim(1, Math.max), (z0 + z1) / 2, (z1 - z0) * 0.36]; } // where its lamps sit: over the front pane of the cab
    MODELS[name] = parts; } catch (e) { console.warn('model ' + name + ': ' + e.message); } };
  document.head.append(x);
}
// One part of a model, its origin at o and its axes along X, Y and Z, scaled along each.
const STONE = { mesh: null, col: null };
function drawStones() {
  STONES.forEach((s, k) => {
    if (!s.r) return; const { x, y, z, w } = s.q, h = SHAPES[k % 3]; if (s.bone) { const X = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)], Y = [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)], Z = [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)], n = s.bone - 1, o = [s.x, s.y, s.z], put = (a, h, d) => add(add(add(o, X, a), Y, h), Z, d); drawBone(n, n < 2 ? (a, h, d) => put(a - 0.5, d * 0.5 - 0.1, h - 0.1) : n === 4 ? (a, h, d) => put(-h - 0.65, a - 0.08, d) : (a, h, d) => put(a, h + (n === 3 ? 0.1 : 0), d), X, Y, Z); return; } STONE.mesh = STONE.kind[k % 3]; STONE.col = ROCKS[k % 3].map((v, a) => v * 0.95 + (a ? 0 : 8 + 8 * Math.ceil(12 * (1 - s.hp)))); // how far it is broken goes with its colour, in twelfths
    drawPart([STONE], [s.x, s.y, s.z], [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)], [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)], [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)], s.r * h[0], s.r * h[1], s.r * h[2]);
  });
}
let laid = 0; const COLD = new WeakMap(), frost = (o, stir) => { const q = COLD.get(o) || [0, S.time]; COLD.set(o, [snowK() > 0 ? clamp(q[0] + (stir ? -0.7 : 0.05) * clamp(S.time - q[1], 0, 1), 0, 1) : 0, S.time]); laid = q[0] > 0.06 ? 1 + Math.round(8 * q[0]) : 0; }; // the snow on the machine now drawn, in eighths and one more, and how much lies on each: it settles while nobody is aboard and shakes off when somebody is
let rider = 0; // who sits in the machine now drawn: 0 nobody, 1 to 4 a player by the colour of the shirt, 5 a hired driver
function drawPart(part, o, X, Y, Z, sx, sy = sx, sz = sx) {
  for (const p of part || []) { if (partQ.length >= 512) return; const col = rider && p.col === GLASS ? [p.mid[0], p.mid[1], 4.5 + 2 * rider + p.mid[2] / 2] : laid && p.col !== GLASS ? [p.col[0] + 8 * laid, p.col[1], p.col[2]] : p.col; partData.set([X[0] * sx, X[1] * sx, X[2] * sx, 0, Y[0] * sy, Y[1] * sy, Y[2] * sy, 0, Z[0] * sz, Z[1] * sz, Z[2] * sz, 0, o[0], o[1], o[2], 1, col[0], col[1], col[2]], partQ.length * INST); partQ.push(p.mesh); }
}
const OUTLINE_CULL = 0x0404; // gl.FRONT
const partCut = new Float32Array(512), VEIL = new WeakMap(), VEILED = [], veil = (m, on, k0, n0) => { const q = lerp(VEIL.get(m) || 0, on ? 1 : 0, 0.12); VEIL.set(m, q < 0.01 ? 0 : q); partCut.fill(q < 0.01 ? 0 : q, k0, partQ.length); if (q >= 0.01 && nInst > n0) VEILED.push([n0, nInst, q]); }; // a machine that stands in front of the miner, or of the cab the miner sits in, goes see-through there, as a tree does. ponytail: its load stays solid
function drawParts(cut) { let was = 0; for (let k = 0; k < partQ.length; k++) { if (cut && partCut[k] !== was) gl.uniform1f(cut, was = partCut[k]); drawInst(partQ[k], partData.subarray(k * INST, k * INST + INST), 1); } if (was) gl.uniform1f(cut, 0); }
function drawInst(m, data, count) { if (!count) return; gl.bindVertexArray(m.vao); gl.bindBuffer(gl.ARRAY_BUFFER, m.buf); gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * INST), gl.DYNAMIC_DRAW); gl.drawArraysInstanced(gl.TRIANGLES, 0, m.n, count); }
function initGL() {
  terProg = program(TER_VS, TER_FS); insProg = program(INS_VS, INS_FS); cube = instMesh(cubeMesh()); ball = instMesh(rockMesh());
  terVao = gl.createVertexArray(); gl.bindVertexArray(terVao);
  const attr = (loc, data, usage, type = gl.FLOAT) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, usage); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 1, type, type !== gl.FLOAT, 0, 0); return b; };
  terBuf = TER().map((a, k) => attr(k, a, gl.DYNAMIC_DRAW)); litBuf = attr(13, litter, gl.DYNAMIC_DRAW, gl.UNSIGNED_BYTE); tornBuf = attr(9, torn, gl.DYNAMIC_DRAW, gl.UNSIGNED_BYTE); skinBuf = [attr(8, soft, gl.DYNAMIC_DRAW, gl.UNSIGNED_SHORT), attr(10, skin, gl.DYNAMIC_DRAW, gl.UNSIGNED_BYTE)]; // the skin of the ground: a byte each, read as 0 to 1
  const idx = new Uint32Array(NX * NZ * 6); let k = 0;
  for (let ix = 0; ix < NX; ix++) for (let iz = 0; iz < NZ; iz++) { const a = vi(ix, iz), b = a + VZ, c = a + 1, d = b + 1; idx[k++] = a; idx[k++] = b; idx[k++] = c; idx[k++] = b; idx[k++] = d; idx[k++] = c; } // the same split as groundAt
  const idxBuf = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  watProg = program(WAT_VS, WAT_FS); watVao = gl.createVertexArray(); gl.bindVertexArray(watVao); // the water: the same grid and the same ground heights, and the level of the water
  gl.bindBuffer(gl.ARRAY_BUFFER, terBuf[0]); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 1, gl.FLOAT, false, 0, 0); watBuf = attr(1, wsurf, gl.DYNAMIC_DRAW); gl.bindVertexArray(terVao); gl.enableVertexAttribArray(11); gl.vertexAttribPointer(11, 1, gl.FLOAT, false, 0, 0); gl.bindVertexArray(watVao); gl.bindBuffer(gl.ARRAY_BUFFER, terBuf[2]); gl.enableVertexAttribArray(14); gl.vertexAttribPointer(14, 1, gl.FLOAT, false, 0, 0); runBuf = attr(2, wrun, gl.DYNAMIC_DRAW, gl.BYTE); gl.vertexAttribPointer(2, 2, gl.BYTE, true, 0, 0); frothBuf = attr(12, froth, gl.DYNAMIC_DRAW, gl.UNSIGNED_BYTE); /* a number of its own: the land round the map leaves input 3 at its depth of gravel, and the creek out there would be all froth */ gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf); gl.bindVertexArray(terVao);
  airProg = program(AIR_VS, AIR_FS); airVao = gl.createVertexArray(); gl.bindVertexArray(airVao); airBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, airBuf); gl.bufferData(gl.ARRAY_BUFFER, airs, gl.DYNAMIC_DRAW); [[4, 0], [4, 16], [1, 32]].forEach(([n, o], l) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 36, o); gl.vertexAttribDivisor(l, 1); }); gl.bindVertexArray(terVao);
  STONE.kind = [0, 1, 2].map(k => instMesh(boulderMesh(undefined, k)));
  [wood, piles, scrub] = [[firMesh(), leafMesh(), logMesh()], [heapMesh(), rockMesh(), heapMesh(MOUND), heapMesh(TAILED), tubeMesh(), ballMesh(), gritMesh()], [tuftMesh(), rockMesh(), leafMesh(), logMesh(), cobbleMesh(), petalMesh(), tuftFar(), leafMesh(1), cobbleMesh(1)]].map(l => l.map(m => Object.assign(instMesh(m), { data: new Float32Array(INST * 4200), k: 0 })));
  { // the land round the map: drawn by the same shaders, from numbers of its own
    const blank = new Float32Array(LVX * LVZ);
    const eb = gl.createBuffer(), ix = landTris(); landIdx = ix.length; landVao = [0, 1].map(() => gl.createVertexArray()); gl.bindVertexArray(landVao[0]); landBuf = [0, 2, 6].map(l => attr(l, blank, gl.STATIC_DRAW)); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, eb); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW);
    gl.bindVertexArray(landVao[1]); gl.bindBuffer(gl.ARRAY_BUFFER, landBuf[0]); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 1, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ARRAY_BUFFER, landBuf[1]); gl.enableVertexAttribArray(14); gl.vertexAttribPointer(14, 1, gl.FLOAT, false, 0, 0); landBuf.push(attr(1, blank, gl.STATIC_DRAW)); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, eb); gl.bindVertexArray(landVao[0]); gl.enableVertexAttribArray(11); gl.vertexAttribPointer(11, 1, gl.FLOAT, false, 0, 0); landBuf.push(attr(13, blank, gl.STATIC_DRAW), attr(5, blank, gl.STATIC_DRAW)); gl.bindVertexArray(terVao); gl.vertexAttrib2f(2, -0.045, 0); // out there the creek runs west at one speed
    [[1, 0], [3, 1.5], [4, 3.8], [5, 0], [7, 0], [8, 0], [10, 0]].forEach(([l, v]) => gl.vertexAttrib1f(l, v)); landDirty = true;
  }
  landH = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, landH); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R32F, LVZ, LVX); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  hTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, hTex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R32F, VZ, VX); // the heights again, for the cutaway: texel (iz, ix)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  { const N = 256, A = new Float32Array(N * N * 4), r = (x, y, k) => hash(x & 255, y & 255, 90 + k), sd = S.seed; S.seed = 0; /* the same on every page: a guest does not know the claim yet, and the snow drifts and puddles lie by these numbers */ for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i += 4) { A[i] = r(x, y, 0); A[i + 1] = r(x + 37, y + 17, 0); A[i + 2] = r(x, y, 1); A[i + 3] = r(x, y, 2); } S.seed = sd;
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, N, N, 0, gl.RGBA, gl.FLOAT, A); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.activeTexture(gl.TEXTURE0); } // the random numbers behind every noise in the shaders, on unit 3
  gl.enable(gl.DEPTH_TEST); gl.clearColor(0.105, 0.137, 0.188, 1);
  // the shadow map: the scene's depth as the sun sees it, compared in the shaders
  shTer = program(TER_VS, NO_FS); shIns = program(INS_VS, NO_FS);
  ownTex = gl.createTexture(); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, ownTex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, VZ, VX); for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, VZ, VX); for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR); for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE); // how damp it is, laid out the same way, on unit 4
  gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, VZ, VX); for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR); for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE); // and how hard the snow is pressed, on unit 5
  gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, MKX, MKZ); for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR); gl.activeTexture(gl.TEXTURE0);
  gl.activeTexture(gl.TEXTURE0); ownDirty = true; // whose ground it is, a texel a grid point, on unit 2
  shTex = gl.createTexture(); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, shTex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SMAP, SMAP);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); gl.activeTexture(gl.TEXTURE0);
  shFB = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, shFB); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shTex, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}
// One box: centre c, axes X Y Z, half sizes, colour.
function boxAt(c, X, Y, Z, hx, hy, hz, col) { inst.set([X[0] * hx, X[1] * hx, X[2] * hx, 0, Y[0] * hy, Y[1] * hy, Y[2] * hy, 0, Z[0] * hz, Z[1] * hz, Z[2] * hz, 0, c[0], c[1], c[2], 1, col[0], col[1], col[2]], nInst++ * INST); }
const YEL = [0.89, 0.66, 0.11], YEL2 = [0.78, 0.55, 0.08], DARK = [0.16, 0.17, 0.2], STEEL = [0.36, 0.38, 0.42], GLASS = [0.5, 0.72, 5.5], /* the five is the sign for glass in the shader */ DIRT = [0.47, 0.34, 0.2], WOOD = [0.5, 0.36, 0.2], UPV = [0, 1, 0], XV = [1, 0, 0], ZV = [0, 0, 1];
const PANTS = [0.2, 0.25, 0.4], SHIRT = [0.72, 0.2, 0.16], TINT = [SHIRT, [0.2, 0.45, 0.78], [0.86, 0.66, 0.14], [0.3, 0.62, 0.36]], SKIN = [0.87, 0.68, 0.52], HAT = [0.36, 0.26, 0.15], SPARK = [1, 0.92, 0.66], GOLDC = [1, 0.82, 0.25], WATERC = [0.62, 0.82, 0.91];
const DIRTS = [[0.47, 0.34, 0.2], [0.41, 0.29, 0.18], [0.53, 0.4, 0.25]], ROCKS = [[0.52, 0.50, 0.48], [0.45, 0.43, 0.42], [0.60, 0.57, 0.54]], GRAVELS = [[0.68, 0.60, 0.48], [0.57, 0.52, 0.44], [0.64, 0.52, 0.39]], ICES = [[0.72, 0.83, 0.90], [0.80, 0.89, 0.94], [0.64, 0.77, 0.86]], LUMPS = [DIRTS, ROCKS, GRAVELS], CLODS = [...LUMPS, ICES].map((L, i) => i % 2 ? L : L.map(c => [c[0], c[1] + 60, c[2]])); // CLODS: green 60 up tells the shader that a lump is soil or gravel, not stone
const hue = L => { const r = L.v > 0 ? clamp(L.r / L.v, 0, 1) : 0, s = L.v > 0 ? clamp(L.s / L.v, 0, 1 - r) : 0, w = L.v > 0 ? clamp((L.i || 0) / L.v, 0, 1 - r - s) : 0; return DIRT.map((d, i) => d * (1 - r - s - w) + r * [0.50, 0.49, 0.48][i] + s * [0.59, 0.53, 0.44][i] + w * ICES[0][i]); }; // the colour of a load, by what is in it
const flat = (c, hx, hy, hz, col) => boxAt(c, XV, UPV, ZV, hx, hy, hz, col);
const CHROME = [0.78, 0.81, 0.85], WORN = [0.42, 0.40, 0.37];
const ram = (a, b, k, sd) => { const m = add(a, add(b, a, -1), 0.55); beam(a, m, 0.075 * k, DARK, sd); beam(m, b, 0.04 * k, CHROME, sd); }; // a hydraulic cylinder: a dark barrel and a bright rod that slides out of it
const rails = (at, k, h, ...p) => { const up = d => p.map(c => at(c[0], c[1] + h * d, c[2])), [q, m, t] = [up(0), up(0.55), up(1)]; q.forEach((a, i) => { beam(a, t[i], 0.024 * k, DARK); if (i) { beam(m[i - 1], m[i], 0.018 * k, DARK); beam(t[i - 1], t[i], 0.024 * k, DARK); } }); }; // what the bigger classes carry: a hand rail with a post at each point. The feet stand on the flat top of the model: measure it there
const ladder = (at, k, a, b, w) => { const n = 4, on = (t, c) => at(...a.map((x, i) => x + (b[i] - x) * t + w[i] * c)); for (const c of [-1, 1]) beam(on(0, c), on(1, c), 0.024 * k, DARK); for (let i = 0; i < n; i++) beam(on((i + 0.5) / n, -1), on((i + 0.5) / n, 1), 0.022 * k, STEEL); }; // from a to b, w: half its width
const stripes = (at, k, x, y0, y1, w, n) => { for (let i = 0; i < n; i++) { const c = -w + (i + 0.1) * 2 * w / n, a = at(x, y0, c), b = at(x, y1, c + 1.5 * w / n), N = norm(add(at(1, 0, 0), at(0, 0, 0), -1)), X = norm(add(b, a, -1)); boxAt(scale(add(a, b), 0.5), X, cross(N, X), N, Math.hypot(...add(b, a, -1)) / 2, 0.3 * w / n * k, 0.015 * k, YEL); } }; // warning stripes across a dark end
const deck = (at, k) => { rails(at, k, 0.34, [-0.2, 1.84, 0.8], [-0.85, 1.84, 0.8], [-1.45, 1.84, 0.8], [-1.45, 1.84, 0], [-1.45, 1.84, -0.8], [-0.4, 1.84, -0.8]); stripes(at, k, -1.885, 1.16, 1.4, 0.74, 6); }; // on the house of a big excavator and of the dragline
function beam(a, b, th, col, sd) { // a bar from a to b. sd: a direction square to it
  const X = norm(add(b, a, -1)); sd = sd || norm(cross(X, Math.abs(X[1]) > 0.95 ? XV : UPV));
  boxAt(scale(add(a, b), 0.5), X, cross(sd, X), sd, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2 + th * 0.5, th, th * 0.8, col);
}
// The miner from the model: legs that stride and kneel, arms that reach for what they hold, two buckets and a spade.
function drawMinerModel(M, f, sd, at, k) {
  const gait = PL.gait = lerp(PL.gait, PL.walk !== PL.gaitW ? 1 : 0, 0.2); PL.gaitW = PL.walk; // gaitW: the walk phase last drawn. gait: how far into a stride the legs swing, which comes to rest when the miner stands
  const sw = k < 0 ? Math.acos(clamp(1 + 2 * k, 0, 1)) : Math.sin(PL.walk) * 0.55 * gait, hip = 0.5 * Math.cos(sw), l = 0.09 * gait + 0.4 * Math.sin(Math.PI * clamp(PL.swing, 0, 1)), tw = 0.14 * Math.sin(PL.walk) * gait - 0.6 * (PL.both || 0); // kneeling: one foot forward, one back. The hips sink as the legs part, so a foot stays on the ground. l: how far the back bends to walk or to dig, tw: how far the shoulders turn against the hips
  for (const b of [-1, 1]) { const a = b * sw; drawPart(M.leg, at(0, hip, b * 0.1), add(scale(f, Math.cos(a)), UPV, Math.sin(a)), add(scale(UPV, Math.cos(a)), f, -Math.sin(a)), sd, 1); }
  k = hip - 0.5; const BY = add(scale(UPV, Math.cos(l)), f, Math.sin(l)), BZ = norm(add(sd, f, tw)), BX = cross(BY, BZ), up = (h, b) => add(add(at(0, hip, 0), BY, h - 0.5), BZ, b); drawPart(M.body, up(0, 0), BX, BY, BZ, 1);
  const arm = (b, to) => { const sh = up(0.96, b * 0.26), R = add(sh, to, -1), Y = norm(R), X = norm(cross(Y, sd)); drawPart(M.arm, sh, X, Y, cross(X, Y), 1, clamp(Math.hypot(...R) / 0.42, 0.85, 1.25), 1); }; /* it bends or reaches a little, so the hand is on what it holds */
  const q = PL.load.v / handCap(), dirt = hue(PL.load), swing = PL.swing > 0;
  if (swing) PL.dugAt = S.time; const both = PL.both = lerp(PL.both || 0, (swing || S.time - PL.dugAt < 0.5) && gait < 0.3 ? 1 : 0, 0.25); // both: how far the miner has set the buckets down, to dig with two hands
  const sway = b => 0.05 + 0.09 * b * Math.sin(PL.walk) * gait; for (const b of [-1, 1]) { const g = at(-0.02, 0, b * 0.52), p = add(scale(at(sway(b), 0.24 + k, b * 0.34), 1 - both), [g[0], groundAt(g[0], g[2]), g[2]], both); drawPart(M.bucket, p, f, UPV, sd, 1); if (q > 0.01) boxAt(add(p, UPV, 0.23 + 0.03 * q), f, UPV, sd, 0.07, 0.02 + 0.03 * q, 0.07, dirt); }
  const tool = PL.busy > 0 && piles.length ? Math.min(2, S.up.discover) : -1, pan = (PL.panning || tool === 0) && piles.length, pa = S.time * 7, pc = [Math.cos(pa), 0, Math.sin(pa)], pp = add(at(0.5, 0.66 + k, 0), pc, 0.035);
  if (pan) { // the pan goes round in both hands, muddy water in it, and slops over at the low side
    const n = norm(add(UPV, pc, 0.22)), A = norm(cross(n, sd)), C = cross(A, n), put = (h, r, t, c) => putInst(piles[5], add(pp, n, h), A, n, C, 0, r, t, r, c);
    put(-0.014, 0.25, 0.05, [0.10, 0.09, 0.09]); put(0, 0.23, 0.05, [0.52, 0.54, 0.57]); put(0.022, 0.195, 0.032, dirt.map((v, j) => lerp(v, [0.45, 0.50, 0.47][j], 0.45))); for (let j = 0; j < 3; j++) { const a = -pa - 0.5 - 0.35 * j; put(0.055, 0.012, 0.012, GOLDC); piles[5].data.set(add(add(pp, n, 0.05), [Math.cos(pa + a * 0.12 - 0.3 * j), 0, Math.sin(pa + a * 0.12 - 0.3 * j)], 0.12), (piles[5].k - 1) * INST + 12); }
    if (S.mode === 'play' && tool && parts.length < 240 && Math.random() < 0.25) fling(add(pp, pc, 0.22), add([0, 0.5, 0], pc, rand(0.4, 0.9)), 0.35, WATERC, 6, 0.028);
  }
  // the spade: at rest held at the side; swung, it reaches for the aim point; stuck in the ground while its owner pans
  const aside = pan || tool > 0, gs = at(-0.3, 0, 0.6), hand = aside ? [gs[0], groundAt(gs[0], gs[2]) + 0.95, gs[2]] : at(0.3 - 0.02 * both, 0.62 + k + 0.14 * both, 0.3 - 0.2 * both), w = 1 - PL.swing * 0.5;
  const tip = aside ? add(hand, [0.05, -0.92, 0.03]) : swing ? [lerp(hand[0], PL.aim.x, w), groundAt(PL.aim.x, PL.aim.z) + PL.swing * 0.7, lerp(hand[2], PL.aim.z, w)] : at(0.62, 0.12 + k * 0.4, 0.34);
  const X = norm(add(tip, hand, -1)), Z = norm(cross(X, UPV)), Y = cross(Z, X), len = Math.hypot(tip[0] - hand[0], tip[1] - hand[1], tip[2] - hand[2]);
  drawPart(M.handle, hand, X, Y, Z, len, 1, 1); drawPart(M.spade, tip, X, Y, Z, 1); if (PL.swing > 0.35 && q > 0 && piles.length) putInst(piles[2], add(tip, X, 0.13), X, UPV, Z, 0.02, 0.13, 0.09, 0.1, dirt); // what it has just dug
  let left = pan ? add(pp, sd, -0.2) : both > 0.02 && !aside ? add(scale(at(sway(-1), 0.54 + k, -0.34), 1 - both), add(hand, X, 0.2 * len), both) : at(sway(-1), 0.54 + k, -0.34), right = pan ? add(pp, sd, 0.2) : hand;
  if (tool === 1) { // the metal detector: its coil sweeps from side to side over the ground, and a ring runs out from it
    const a = 0.65 * Math.sin(S.time * 5), c = at(1.05 * Math.cos(a), 0, 1.05 * Math.sin(a)), y = groundAt(c[0], c[2]) + 0.1, disc = (r, t, col) => putInst(piles[5], [c[0], y, c[2]], f, UPV, sd, 0, r, t, r, col); right = at(0.36, 0.72, 0.2 + 0.1 * a);
    disc(0.2, 0.035, [0.10, 0.09, 0.09]); disc(0.17, 0.05, [0.78, 0.30, 0.16]); disc(0.09, 0.062, [0.10, 0.09, 0.09]); beam([c[0], y + 0.03, c[2]], add(right, norm(add(right, [c[0], y, c[2]], -1)), 0.3), 0.02, STEEL); boxAt(add(right, UPV, 0.07), f, UPV, sd, 0.09, 0.05, 0.05, DARK);
    hoop(c[0], c[2], 0.25 + 0.5 * (S.time * 1.8 % 1), 10, [0.6, 1.2, 0.7]);
  } else if (tool === 2) { // the core drill: a motor on a rod slides down between three legs
    const D = at(0.74, 0, 0), g = groundAt(D[0], D[2]), top = [D[0], g + 1.75, D[2]], h = 0.45 + 0.75 * clamp(PL.busy / 1.4, 0, 1), jig = 0.012 * Math.sin(S.time * 90), M0 = [D[0] + jig, g + h, D[2] - jig];
    for (const a of [0.6, 2.7, 4.8]) { const x = D[0] + 0.55 * Math.cos(a), z = D[2] + 0.55 * Math.sin(a); beam([x, groundAt(x, z), z], top, 0.028, STEEL); }
    beam([D[0], g, D[2]], top, 0.022, [0.62, 0.64, 0.66]); boxAt(M0, f, UPV, sd, 0.13, 0.15, 0.13, [0.72, 0.20, 0.14]); boxAt(add(M0, UPV, 0.17), f, UPV, sd, 0.09, 0.03, 0.09, DARK); boxAt(M0, f, UPV, sd, 0.025, 0.025, 0.32, DARK); left = add(M0, sd, -0.28); right = add(M0, sd, 0.28);
    if (S.mode === 'play' && parts.length < 240) fling([D[0], g + 0.08, D[2]], [rand(-0.9, 0.9), rand(1, 2), rand(-0.9, 0.9)], 0.5, [0.42, 0.31, 0.2], 9, 0.035, 1);
  }
  arm(-1, left); arm(1, right);
}
const aimCol = full => inp.dig ? full ? [1.2, 0.3, 0.24] : [1.3, 0.75, 0.22] : inp.dump ? [0.45, 0.9, 1.3] : [1.25, 1.25, 1.18]; // the ring of a tool: white, digging, full, pouring out
const hoop = (x0, z0, r, n, col, th = 1) => { const w = th * clamp(0.0038 * cam.zoom, 0.014, 0.06); for (let k = 0; k < n; k++) { const a = k * 2 * Math.PI / n, c = Math.cos(a), s = Math.sin(a), x = x0 + c * r, z = z0 + s * r, d = 0.96 * r / n * 2, y = (e) => groundAt(x - s * e * d, z + c * e * d), h = Math.max(y(0), (y(-1) + y(1)) / 2), D = norm([-2 * s * d, y(1) - y(-1), 2 * c * d]); boxAt([x, h + 0.02, z], D, UPV, [c, 0, s], d + 0.7 * w, 0.012, 1.7 * w, [0.08, 0.08, 0.1]); boxAt([x, h + 0.03, z], D, UPV, [c, 0, s], d, 0.012, w, col); } }; // a dashed ring of n dashes that lies on the ground, as wide in the picture from far off as from close by
function drawMiner() {
  const c = Math.cos(PL.face), s = Math.sin(PL.face), f = [c, 0, s], sd = [-s, 0, c], at = (a, h, b) => [PL.x + c * a - s * b, PL.y + h, PL.z + s * a + c * b], bx = (p, hx, hy, hz, col) => boxAt(p, f, UPV, sd, hx, hy, hz, col);
  const st = Math.sin(PL.walk) * 0.16, k = PL.panning || PL.busy > 0 && !S.up.discover ? -0.22 : 0, q = PL.load.v / handCap(); // kneels to pan and to sample
  if (snowK() > 0.3 && S.mode === 'play' && (S.time + PL.n) % 3 < 0.35 && Math.random() < 0.4) fling(at(0.2, 1.42 + k, 0), add([rand(-0.05, 0.05), 0.12, rand(-0.05, 0.05)], f, 0.5), rand(0.6, 1), '238,242,248', 0, 0.05, -1); // breath in the cold
  if (MODELS.miner) drawMinerModel(MODELS.miner, f, sd, at, k); else {
  bx(at(st, 0.24, -0.1), 0.07, 0.24, 0.07, PANTS); bx(at(-st, 0.24, 0.1), 0.07, 0.24, 0.07, PANTS);
  bx(at(0, 0.74 + k, 0), 0.12, 0.27, 0.2, TINT[PL.n % 4]); bx(at(0, 1.13 + k, 0), 0.11, 0.11, 0.11, SKIN); bx(at(0, 1.26 + k, 0), 0.2, 0.02, 0.2, HAT); bx(at(0, 1.32 + k, 0), 0.12, 0.06, 0.12, HAT);
  // the load: two buckets
  const dirt = hue(PL.load);
  for (const b of [-1, 1]) { bx(at(0.05, 0.4, b * 0.34), 0.1, 0.12, 0.1, STEEL); if (q > 0.01) bx(at(0.05, 0.5 + 0.04 * q, b * 0.34), 0.08, 0.03 + 0.03 * q, 0.08, dirt); }
  // the shovel, swung at the aim point
  const hand = at(0.2, 0.85 + k, 0.18), w = 1 - PL.swing * 0.5, tip = PL.swing > 0 ? [lerp(hand[0], PL.aim.x, w), groundAt(PL.aim.x, PL.aim.z) + PL.swing * 0.7, lerp(hand[2], PL.aim.z, w)] : at(0.55, 0.2, 0.3);
  beam(hand, tip, 0.025, WOOD); boxAt(tip, f, UPV, sd, 0.08, 0.02, 0.07, STEEL);
  }
  if (PL.veh || PL.busy > 0) return;
  hoop(PL.aim.x, PL.aim.z, handRad(), 12, aimCol(q >= 1));
}
// World point to screen point, for words drawn over the picture.
function toScreen(p) { const B = camBasis(), d = add(p, cam.t, -1); return [(dot(d, B.r) / (cam.zoom * W / H) * 0.5 + 0.5) * W, (0.5 - dot(d, B.up) / cam.zoom * 0.5) * H]; }
const FLAKES = Object.assign([], { t: 0, z: 1 }), within = (a, m) => a - m * Math.round(a / m); // FLAKES: where each flake of the falling snow is, when they were last moved, and at what zoom: they spread out with the view, or they stay bunched in the middle of a wider one. within: a, brought to within half of m of nothing by whole steps of m
// A flake hangs in the air over the land, so it turns and slides with the view. It falls v metres and blows along. If it leaves the w by h metres that the screen shows, it comes in on the other side, and if it reaches the ground it goes up along the line of sight, which does not show. Returns where it is, and where on the screen, in metres from the middle
function drift(p, v, w, h, B = camBasis()) {
  const q = add(add(p, [0.21 * v, -v / B.up[1], 0.21 * v]), cam.t, -1), x = within(dot(q, B.r), w), y0 = dot(q, B.up), y = within(y0, h), up = q[1] + (y - y0) * B.up[1]; // up: how high over the miner's feet, or so
  return [add(add(add(cam.t, B.r, x), B.up, y), B.fw, (up - 9 * Math.floor((up + 1) / 9) - y * B.up[1]) / B.fw[1]), x, y];
}
const melt = () => S.season > 1 && !(S.win > 0) ? clamp(1 - (SEASON_LEN - S.t) / 40, 0, 1) : 0, snowK = () => S.win > 0 ? clamp(0.5 + S.win / 60, 0.5, 1) : Math.max(0.5 * melt(), clamp((75 - S.t) / 60, 0, 1)); // melt: what is left of the winter in the first of the spring // snow in the air and on the ground through the last 75 seconds
// Whether a machine stands in front of a point, as the camera sees it. ponytail: its body as a box, looked for every half metre; arms and blades hide nothing
const hides = (v, p, Q = camBasis().toCam) => { const x = p[0], y = p[1], z = p[2], e = x - v.x, g = z - v.z, R = 3.6 * v.s + v.hl + 1; if (e * e + g * g > R * R) return false; const c = Math.cos(v.yaw), s = Math.sin(v.yaw); for (let t = 0; t < 9; t += 0.5) { const a = x + Q[0] * t - v.x, b = z + Q[2] * t - v.z, h = y + Q[1] * t - v.y; if (h > 0 && h < 2.4 * v.s && Math.abs(a * c + b * s) < v.hl && Math.abs(b * c - a * s) < v.hw) return true; } return false; }, masked = (p, Q) => VEHS.some(v => hides(v, p, Q));
// free: a mark that may lie over others. Every other label moves up a line when one is in its place already.
const SANS = 'px "Avenir Next", ui-rounded, system-ui, sans-serif'; // the face of the panels, for what is written on the picture
function drawOverlay(dpr) {
  const c = $('ov'), cw = Math.round(W * dpr), ch = Math.round(H * dpr); if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
  const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); g.textAlign = 'center'; g.lineJoin = 'round';
  const said = [], text = (p, s, col, size, a = 1, free) => { // a line that opens with a key ("E — ...") gets the key drawn as a cap, as in the hints
    let [x, y] = toScreen(p); if (x < 0 || x > W) return; g.globalAlpha = a; size = Math.round(size * 1.1); g.font = '700 ' + size + SANS; const key = /^(\w) — /.exec(s), t = key ? s.slice(4) : s, tw = g.measureText(t).width, cap = key ? size + 13 : 0, half = (tw + cap) / 2 + 8; x = clamp(x, half, Math.max(half, W - half)); // whole, at the edge of the picture too
    if (!free) { const w = (tw + cap) / 2 + 4, hit = () => CARDS.find(r => x + w > r.left && x - w < r.right && y + 5 > r.top && y - size < r.bottom), c = hit(); if (c) { if (y - c.top < 0.3 * size + 14) y = c.top - 7; else if (key || c.bottom - y < 14) y = c.bottom + size + 3; else return; if (!key && hit()) return; } /* a card would cut it: it stands clear of the card, or its place is hidden and so is it */ const up = key ? size + 3 : size, dn = key ? 7 : 3; /* the cap of a key stands out over its line, above and below */ for (let n = 0, q; n < 5 && (q = said.find(q => Math.abs(q.x - x) < q.w + w && y - up < q.y + q.dn && y + dn > q.y - q.up)); n++) { if (q.core) return; y = q.y - q.up - dn - 1; } said.push({ x, y, w, up, dn, key }); }
    g.lineJoin = 'round'; g.lineWidth = 3.5; g.strokeStyle = 'rgba(22,16,9,0.82)'; g.strokeText(t, x + cap / 2, y); g.fillStyle = col; g.fillText(t, x + cap / 2, y);
    if (key) { const h = size + 6, l = x - (tw + cap) / 2, u = y - size * 0.36 - h / 2; g.beginPath(); g.roundRect(l, u, h, h, 4); g.fillStyle = '#3a2f1f'; g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#8d7950'; g.stroke(); g.fillStyle = '#ffe9a8'; g.fillText(key[1], l + h / 2, y); }
  };
  if (S.up.discover >= 3) for (let n = 0, Q = camBasis().toCam; n < SVN; n++) { // the survey's map: the depth in feet of the best spot of every deposit, larger where it is rich, and every mark round the mouse
    const x = ((n / SVZ) | 0) * 2, z = n % SVZ * 2, v = SV[n * 2]; if (v <= 15 || !(inp.C && Math.hypot(x - inp.C.x, z - inp.C.z) < 6) && [1, SVZ - 1, SVZ, SVZ + 1].some(k => SV[2 * (n + k)] >= v || SV[2 * (n - k)] > v)) continue; const p = [x, hgt[vi(x * 4, z * 4)] + 0.1, z], [sx, sy] = toScreen(p);
    if (sx > 0 && sy > 0 && sx < W && sy < H && !masked(p, Q)) text(p, String(Math.round(SV[n * 2 + 1] * 3.28)), flagCol(SV[n * 2]), SV[n * 2] > 60 ? 13 : 10, 0.85, 1);
  }
  if (S.mode === 'play') for (const f of BONES.flatMap((b, k) => S.mam.up >> k & 1 ? [] : S.flags.filter(f => f.b && f.b[0] === k).slice(-3))) { g.beginPath(); for (let k = 0; k <= 48; k++) { const x = clamp(f.x + f.b[1] * Math.cos(k * 0.1309), 0, LX), z = clamp(f.z + f.b[1] * Math.sin(k * 0.1309), 0, LZ); g.lineTo(...toScreen([x, groundAt(x, z) + 0.06, z])); } g.globalAlpha = 1; g.lineWidth = 4.5; g.strokeStyle = 'rgba(22,16,9,0.45)'; g.stroke(); g.setLineDash([8, 5]); g.lineWidth = 2.2; g.strokeStyle = '#f6ead0'; g.stroke(); g.setLineDash([]); } // the rings of the mammoth lie under all the labels
  const by = S.mode === 'play' && !PL.veh && nearVeh(), mood = q => stopped(q) ? 'driver stopped' : q.say ? 'driver: ' + q.say + (q.say === 'waiting for a load' && q.load.v > 0 ? ', ' + Math.round(100 * q.load.v / q.cap) + '% full' : '') : ''; // by: the machine E would climb into. Its state goes in the line at the miner, so the two never overlap
  { const v = PL.veh; if (v && v.kind === 'ex' && inp.C && (inp.dig || inp.dump) && !NET.role && Math.abs(v.wcab || 0) + Math.abs(v.wd || 0) < 0.1) { const t = exFrame(v).tip, a = Math.hypot(inp.C.x - v.x, inp.C.z - v.z) - Math.hypot(t[0] - v.x, t[2] - v.z); if (Math.abs(a) > 1.2) text([inp.C.x, groundAt(inp.C.x, inp.C.z) + 0.7, inp.C.z], a > 0 ? 'out of reach' : 'too close', '#ffb46a', 13); } }
  if (S.mode === 'play' && !PL.veh && !PL.placing) { // what E would do here. It comes first: the other labels make room for it
    const s = PL.busy > 0 ? ['panning a sample…', 'sweeping the detector…', 'drilling a core…'][Math.min(2, S.up.discover)] : by ? (by.say ? 'E — take the wheel of the ' : 'E — climb into the ') + by.name + (mood(by) ? ' · ' + mood(by) : '') : counter() && S.gold * saleMult() >= 1 ? 'E — sell your gold, ' + money(S.gold * saleMult()) : PL.atWater && !PL.panning && PL.load.v > 0 ? 'hold E — pan' : '';
    if (s) text([PL.x, PL.y + 1.75, PL.z], s, '#f3ead7', 13);
  }
  if (PL.veh && ['ex', 'loader', 'drag'].includes(PL.veh.kind)) for (const t of VEHS) if (t.kind === 'truck' && Math.hypot(t.x - PL.veh.x, t.z - PL.veh.z) < 16) text([t.x, t.y + 3.5 * t.s, t.z], t.load.v >= t.cap - BV ? 'full' : (t.load.v / YDV).toFixed(0) + ' / ' + Math.round(t.cap / YDV) + ' yd', t.load.v >= t.cap - BV ? '#e0604a' : '#efe2c4', 13); // how full the trucks near a machine that loads them are
  if (S.mode === 'play' && PL.veh && PL.veh.load.v > 0.2 * PL.veh.cap && ['ex', 'loader', 'drag', 'scraper', 'truck'].includes(PL.veh.kind)) { // what the dirt you carry pays, so that you can throw barren dirt aside
    const v = PL.veh, w = v.load.g / v.load.v * YDV * REC.sluice, m = w * saleMult(), p = v.kind === 'ex' ? exFrame(v).tip : v.kind === 'drag' ? [v.px, v.py, v.pz] : [v.x, v.y + 2.4 * v.s, v.z], q = railOf(v.load);
    if (q > m && q > BARREN) text([p[0], p[1] + 1.1 * v.s, p[2]], (q > 0.6 * RAIL ? 'gravel ' : 'gravel and dirt ') + perYd(q / saleMult()).replace(' a yard', '/yd'), '#d5dde4', 13);
    else text([p[0], p[1] + 1.1 * v.s, p[2]], m < BARREN ? 'barren' : perYd(w).replace(' a yard', '/yd'), m < BARREN ? '#a9a295' : flagCol(1.225 * m), 13);   }
  let core = null; if (S.mode === 'play' && !PL.placing) { let d = 6; for (const f of S.flags) { const e = Math.min(PL.veh ? 9 : Math.hypot(f.x - PL.x, f.z - PL.z), inp.C ? 2 * Math.hypot(f.x - inp.C.x, f.z - inp.C.z) : 9); if (Array.isArray(f.c) && f.c.length && e < d) { d = e; core = f; } } } // the flag at hand, or the one under the cursor: it shows its core
  const pays = S.flags.map(f => f === core ? 1e9 : Math.round(worthOf(f) / 100)); // of flags within 5 m of each other, or more from far off, only the best has a label, and the one at hand comes first. None is written over a machine
  const tag = (f, i) => { const g = holeOf(f), k = rankOf(f), $h = v => money(Math.round(v / 100) * 100); if ((k > 15 || Math.hypot(f.x - PL.x, f.z - PL.z) < 7 || inp.C && Math.hypot(f.x - inp.C.x, f.z - inp.C.z) < 3) && !S.flags.some((o, j) => (pays[j] > pays[i] || pays[j] === pays[i] && j < i) && Math.hypot(o.x - f.x, o.z - f.z) < Math.max(5, 0.5 * cam.zoom)) && (f === core || !masked([f.x, groundAt(f.x, f.z) + 1.55, f.z]))) text([f.x, groundAt(f.x, f.z) + 1.55, f.z], (g.now > 150 ? $h(g.now) + (g.all > 1.5 * g.now + 700 ? ', ' + $h(g.all) + ' deeper' : '') : g.all > 600 ? $h(g.all) + ' deep down' : k > 4 ? 'a little' : sunkAt(f) > 0.5 ? 'dug out' : 'poor') + (inQuartz(f) ? ', in quartz' : ''), flagCol(k), 11); }; // poor samples keep quiet until you come close: their flags are brown or grey
  if (core) tag(core, S.flags.indexOf(core));
  if (core) { // the core of the flag at hand, or of the one under the cursor
    const q0 = core; let q = leftIn(core); if (q && !q.c.length) q = null;
    if (q) { const [sx, sy] = toScreen([q.x, groundAt(q.x, q.z) + 1.3, q.z]), x = sx + 16, h = 11, n = q.c.length, H1 = n * h, E = said.find(o => o.key && o.x + o.w > x - 160 && o.x - o.w < x + 300), lo = E ? E.y + E.dn + 6 : 0, hi = E ? E.y - E.up - H1 - 50 : 0, y0 = sy + 6, y = !E || y0 >= lo || y0 <= hi ? y0 : lo - y0 < y0 - hi ? lo : hi; /* it makes room for the line that says what E does, above or below */ g.globalAlpha = 1; g.fillStyle = 'rgba(30,22,15,0.92)'; g.fillRect(x - 3, y - 3, 20, H1 + 6); said.push({ x: x + 7, y, w: 11, up: 3, dn: H1 + 3, core: 1 }); /* what would lie under the core is not written */
      q.c.forEach((v, k) => { g.fillStyle = v > 4 ? flagCol(v) : v > 1.5 ? '#7d6f5c' : '#574d41'; g.fillRect(x, y + k * h, 14, h - 1); });
      const lab = (s, yy, col, left) => { const p = left ? x - 13 : x + 22; g.textAlign = left ? 'right' : 'left'; g.font = '700 12' + SANS; const w = g.measureText(s).width; g.fillStyle = 'rgba(30,22,15,0.8)'; g.fillRect(left ? p - w - 4 : p - 4, yy - 12, w + 8, 16); said.push({ x: left ? p - w / 2 : p + w / 2, y: yy, w: w / 2 + 4, up: 12, dn: 4, core: 1 }); g.fillStyle = col; g.fillText(s, p, yy); g.textAlign = 'center'; };
      const m = q.c.indexOf(Math.max(...q.c)); if (q.c[m] > 4) lab(yd(flagTxt(q.c[m])) + ' at ' + Math.round((m + 0.5) * 1.64) + ' ft', y + m * h + 9, flagCol(q.c[m])); lab(q.r ? 'bedrock' : '?', y + H1 + 11, q.r ? '#a9a295' : '#ffe2a0'); if (q0.b && !(S.mam.up >> q0.b[0] & 1)) lab(boneTxt(q0), y + H1 + 27, '#f6ead0', 1);
      if (goalF !== q0 || S.time - goalT > 1 || S.time < goalT) { goalF = q0; goalT = S.time; goalQ = goalAt(q0); } const w = goalQ, a = Math.max(0, Math.round(2 * sunkAt(q0))), line = (n, s, col, up) => { const yy = y + (n - a) * h; g.fillStyle = col; g.fillRect(x - 9, yy - 1, 26, 2); lab(s, yy + up, col, 1); }; // what stands between the crew and the pay, and what the hole is worth
      if (w.all <= 150 && q.v > 15 && !inQuartz(q)) lab('a small pocket, for a shovel', y + H1 + 27, '#d8cbb4'); if (w.all > 150) { const wet = w.n > w.wet && w.need.includes('a Trash Pump'), far = w.n > w.arm, near = wet && far && Math.abs(w.wet - w.arm) < 1.2; if (wet) line(Math.max(a, w.wet), 'ground water', '#7cc8ea', near ? w.wet <= w.arm ? -3 : 13 : 5); if (far) line(w.arm, 'your digger reaches here', '#f3ead7', near ? w.wet <= w.arm ? 13 : -3 : 5);
        if (w.now > 150) lab('pays ' + about(w.now) + (w.now < w.all - 500 ? ' as it is' : ''), y + H1 + 27, '#ffd23f'); if (w.now < w.all - 500) lab('pays ' + about(w.all) + ' with ' + listed(w.need), y + H1 + (w.now > 150 ? 43 : 27), '#fff6b0'); } } }
  S.flags.forEach((f, i) => { if (f !== core) tag(f, i); });
  if (S.mode === 'play') { // the search for the mammoth: a ring round each sample that brought up bone chips, as far out as the piece lies. And what to do with a piece that is out of the ground
    { const f = S.flags.filter(f => f.b && !(S.mam.up >> f.b[0] & 1) && Math.hypot(f.x - PL.x, f.z - PL.z) < f.b[1] + 3).sort((a, b) => a.b[1] - b.b[1])[0]; if (f && f !== core && !PL.veh) text([f.x, groundAt(f.x, f.z) + 0.5, f.z], boneTxt(f), '#f6ead0', 12); }
    const H = boneHome(); for (const q of STONES) if (q.bone && q.r) text([q.x, q.y + 0.9, q.z], 'mammoth ' + BONE_N[q.bone - 1] + ' · ' + money(BONE_PAY) + ' at ' + (S.mam.at ? 'its stand' : 'your tent') + ', ' + wayTo(H.x - q.x, H.z - q.z), '#f6ead0', 13); if (S.mam.at && Math.hypot(S.mam.at[0] - cam.t[0], S.mam.at[1] - cam.t[2]) < 14) text([S.mam.at[0], groundAt(S.mam.at[0], S.mam.at[1]) + 2.9, S.mam.at[1]], S.mam.got === 31 ? 'WOOLLY MAMMOTH' : 'mammoth, ' + bits(S.mam.got) + ' of 5 pieces', '#f3ead7', 11);
  }
  for (const f of floaters) text(f.p, f.text, f.col, f.size, Math.min(1, f.life * 2), 1);
  if (S.up.sluice && SITE && S.mode === 'play') { const T = SITE.T, s = SL.setT > 0 ? 'setting up…' : parched() ? 'NO WATER' : tailBuried ? 'BURIED: clear the heap, or move the sluice (T)' : ''; if (s) text([T[0], T[1] + 1.2, T[2]], s, SL.setT > 0 ? '#efe2c4' : '#e0604a', 13); }
  const v = PL.veh;
  if (v && v.gk && v.kind !== 'ex' && v.kind !== 'drag') { // how far off the grade the ground is, at each rung of the rails that drawWorld() lays
    const G = grade(v), tone = d => d > 0.04 ? '#e0604a' : d < -0.04 ? '#5ab0e0' : '#8fc45a';
    for (let a = G.f + 3; a <= G.f + G.len; a += 3) { const [p, d] = G.at(a, 0); text([p[0], p[1] + Math.max(0, d) + 0.2, p[2]], Math.abs(d) < 0.04 ? 'on grade' : (d > 0 ? 'cut ' : 'fill ') + (Math.abs(d) < 1 ? (Math.abs(d) * 100).toFixed(0) + ' cm' : Math.abs(d).toFixed(1) + ' m'), tone(d), 12); }
  }
  if (v && !v.gk && !v.crew && S.mode === 'play' && S.job && jobFar(S.job, v) < 6 && (v.kind === 'dozer' || v.kind === 'scraper' ? S.job.k === 'pad' || S.job.k === 'bank' : (v.kind === 'ex' || v.kind === 'drag') && (S.job.k === 'pad' || S.job.k === 'cellar' || S.job.k === 'pond'))) text([v.x, v.y + 2.6, v.z], 'G: hold the level of the ' + S.job.k, '#ffd23f', 14); // nobody finds that key in a line of ten
  if (v && DIGS[v.kind] && S.mode === 'play' && !S.step && v.load.v > 0.5 * v.cap && S.time - v.bit > 0.6 && !(v.crew && v.crew.way.some(q => q[3] === 2)) && !VEHS.some(q => q.kind === 'truck' && Math.hypot(q.x - v.x, q.z - v.z) < BESIDE(v) + 1) && mates(v).length) text([v.x, v.y + 3.3, v.z], 'H: a driver digs on here, and the truck comes', '#ffd23f', 14);
  if (v && S.time - v.trimT < 1.6 && trims(v)) { const a = v.kind === 'ex' && !inp.f ? 0 : v.hl + FACE; text([v.x + Math.cos(v.yaw) * a, v.y + 1.5, v.z + Math.sin(v.yaw) * a], setTo(v), '#ffd23f', 14); }
  if (S.mode === 'play') { const Q = camBasis().toCam; for (const b of S.built) if (b.hl && (b.b === 'store' || b.b === 'assay office') && S.time - b.at > BUILD_T && Math.hypot(b.x - cam.t[0], b.z - cam.t[2]) < 30) { const F = [-Math.sin(b.yaw) * b.s, Math.cos(b.yaw) * b.s], on = F[0] * Q[0] + F[1] * Q[2] > 0, d = on ? b.hw + 0.2 : 0; const p = [b.x + F[0] * d, b.y + (on ? 3.27 : 4.4), b.z + F[1] * d], n = b.b.toUpperCase(), y = toScreen(p)[1];
    const up = y - toScreen(add(p, UPV))[1]; if (!on || up < 26) text(p, n, '#f3ead7', 11); } } // far off or from behind the name is a label. Near: see drawSigns()
  for (const b of BOOMS) { text([b.x, groundAt(b.x, b.z) + 1.4, b.z], String(Math.ceil(b.t)), '#ffd23f', 18); }
  if (S.job && S.mode === 'play') { // the county job. Its marks lie on the ground: see drawWorld()
    const j = S.job;
    if (j.k !== 'rail') { const [x, z] = signAt(j); text([x, groundAt(x, z) + 2, z], jobName(j) + ' · ' + money(j.pay) + ' · ' + Math.floor(j.pct * 100) + '%', '#f3ead7', 12); } }
  { const j = yardOf(); if (j && S.mode === 'play' && jobFar(j, { x: cam.t[0], z: cam.t[2] }) < 30) { const [x, z] = signAt(j); text([x, groundAt(x, z) + 2, z], 'Gravel yard · ' + (j.yd >= j.want ? 'full until next year' : money(RAIL) + ' a yard · ' + Math.floor(j.yd) + ' of ' + j.want), '#f3ead7', 12); } }
  if (S.mode === 'play') for (const q of VEHS) if (q !== by && q !== v && mood(q)) text([q.x, q.y + 2.9 * q.s, q.z], mood(q), stopped(q) ? '#ff8a70' : '#ffe2a0', 12);
  if (v && v.crew && v.crew.way) { g.fillStyle = '#ffe2a0'; for (let k = 0; k < v.crew.way.length; k += 3) { const q = v.crew.way[k], [x, y] = toScreen([q[0], groundAt(q[0], q[1]) + 0.1, q[1]]); g.beginPath(); g.arc(x, y, q[3] ? 4 : 2, 0, 7); g.fill(); } } // the trip shown so far, thicker where the bed, the bucket or the blade worked
  if (PL.placing && PL.placing.st) text([PL.placing.st.x, PL.placing.st.hy + 2.2, PL.placing.st.z], PL.placing.st.why || (PL.placing.k === 't' && VEHS.some(v => atHop(v, PL.placing.st)) ? 'click: the excavator reaches the hopper here' : PL.placing.st.B && inHop(PL.placing.st.B[0], PL.placing.st.B[2]) ? 'click: it ends over the hopper' : 'click to set the ' + FIX[PL.placing.k].name + ' here'), PL.placing.st.ok ? '#8fc45a' : '#e0604a', 13);
  const mark = S.mode === 'play' && !PL.placing && !(v && inp.dig) && !onTheJob(v) && (S.step && S.step < 6 ? stepMark() : (moveOn() || {}).to); if (mark) { // the arrow of the first season, away while the machine digs or tips: over the next place to go, or at the edge of the screen on the side it lies
    let [x, y] = toScreen(mark), px = clamp(x, 50, W - 50), py = clamp(y, 160, H - 130); const off = Math.hypot(x - px, y - py) > 4, b = off ? 0 : 5 * Math.sin(S.time * 5); if (!off) for (let n = 0, q; n < 5 && (q = said.find(q => Math.abs(q.x - px) < q.w + 19 && q.y + q.dn > py - 44 && q.y - q.up < py + 6)); n++) py = q.y - q.up - 7; // a label in its place stays readable: the arrow stands on top of it
    g.globalAlpha = 1; g.save(); g.translate(px, py - (off ? 0 : 16) + b); g.rotate(off ? Math.atan2(y - py, x - px) - Math.PI / 2 : 0); g.beginPath(); for (const [i, j] of [[0, 16], [17, -4], [7, -4], [7, -22], [-7, -22], [-7, -4], [-17, -4]]) g.lineTo(i, j); g.closePath(); g.lineWidth = 5; g.strokeStyle = 'rgba(20,14,8,0.85)'; g.stroke(); g.fillStyle = '#f4c430'; g.fill(); g.restore();
  }
  { const k = stormK(), n0 = Math.floor(S.time / 6), t = S.time % 6, bolt = k > 0.5 && Math.sin(n0 * 91.7) > 0 && (t < 0.09 || t > 0.16 && t < 0.22); // rain, and now and then lightning
    if (k) {
      if (bolt) { g.fillStyle = 'rgba(235,242,255,0.3)'; g.fillRect(0, 0, W, H); if (storm.bolt !== n0) { storm.bolt = n0; noise(2.2, 0.35, 110, 0.5); } }
      g.strokeStyle = 'rgba(214,228,242,0.38)'; g.lineWidth = 1.2; g.beginPath(); for (let n = 0; n < 320 * k; n++) { const v = 1100 + n % 5 * 160, l = 14 + n % 4 * 5, q = (S.time * v + n * 211.3) / (H + 60), i = Math.floor(q), y = (q - i) * (H + 60) - 30, x = (hash(n, i, 9) * W - y * 0.18 + W) % W; /* each drop falls at a place of its own: by fixed steps they stood in rows */ g.moveTo(x, y); g.lineTo(x - l * 0.18, y + l); } g.stroke();
      g.strokeStyle = 'rgba(232,243,255,' + 0.9 * clamp((15 - cam.zoom) / 4, 0, 1) + ')'; g.beginPath(); if (cam.zoom < 15) for (let m = 0; m < lampN; m++) { const [x, y, z, a] = LAMPS.subarray(4 * m, 4 * m + 4), c = Math.cos(a), s = Math.sin(a); for (let n = 0; n < 34 * k; n++) { const q = S.time * 2.7 + n * 0.618 + m * 0.37, i = Math.floor(q), t = 0.6 + 5 * hash(n, i, m), w = 0.75 * t * (hash(n, i, m + 20) - 0.5), P = [x + c * t - s * w, y + 0.5 - 3 * (q - i), z + s * t + c * w]; if (P[1] < groundAt(P[0], P[2])) continue; const e = toScreen(P), f = toScreen([P[0], P[1] + 0.42, P[2]]); g.moveTo(e[0], e[1]); g.lineTo(f[0] + 0.18 * (e[1] - f[1]), f[1]); } } g.stroke(); g.strokeStyle = 'rgba(214,228,242,0.38)'; // the drops in the beam of a lamp catch its light. Cold white and close up only: warm or short they look like gold
      const L = 2 ** Math.ceil(Math.log2(2 * cam.zoom * Math.hypot(W / H, 1.73))); /* a square of land that covers the view at any turn */ for (let n = 0; n < 11.5 * k * L * L * H / (W * cam.zoom ** 2); n++) { const q = S.time * 2.6 + n * 0.37, m = Math.floor(q), a = q - m, X = cam.t[0] + within(hash(n, m, 7) * L - cam.t[0], L), Z = cam.t[2] + within(hash(n, m, 8) * L - cam.t[2], L), [x, y] = toScreen([X, groundAt(X, Z), Z]); if (x < -9 || x > W + 9 || y < -9 || y > H + 9) continue; g.globalAlpha = 0.6 * (1 - a) * k; g.beginPath(); g.ellipse(x, y, 1.5 + 5 * a, 0.8 + 2.6 * a, 0, 0, 7); g.stroke(); } g.globalAlpha = 1; // and where a drop strikes
    } }
  g.fillStyle = '#fff'; if (snowK()) { const B = camBasis(), m = 2 * cam.zoom / H, dt = clamp(S.time - FLAKES.t, 0, 0.1), k = cam.zoom / FLAKES.z; let i = 0; FLAKES.t = S.time; FLAKES.z = cam.zoom; // falling snow, near flakes bigger, fainter and faster. m: metres a pixel
    for (let d = 0; d < 3; d++) { g.globalAlpha = [0.95, 0.75, 0.4][d]; g.beginPath(); for (let n = 0, N = [170, 90, 28][d] * snowK(); n < N; n++, i++) { const [p, x, y] = drift(add(cam.t, FLAKES[i] ? add(FLAKES[i], cam.t, -1) : [rand(-99, 99), rand(0, 9), rand(-99, 99)], k), (45 + 35 * d + n % 7 * 6) * m * dt, (W + 90) * m, (H + 20) * m, B), r = [1.2, 2, 3.8][d] * (0.8 + 0.1 * (n % 5)), X = W / 2 + x / m + Math.sin(S.time * 0.6 + n) * (16 + 10 * d), Y = H / 2 - y / m; FLAKES[i] = p; g.moveTo(X + r, Y); g.arc(X, Y, r, 0, 6.3); } g.fill(); } }
  g.globalAlpha = 1;
}
const stand = (p, r) => { p[1] = clamp(groundAt(p[0], p[2]) + r, p[1] - 0.45 * r, p[1] + 0.25 * r); return p; }; // a hub, moved up or down so that its wheel of radius r stands on the ground
function drawTruck(v) {
  const { P, f, u, s } = frameOf(v), k = v.s, at = (a, b, c) => add(add(add(P, f, a * k), u, b * k), s, c * k), bx = (c, hx, hy, hz, col) => boxAt(c, f, u, s, hx * k, hy * k, hz * k, col);
  const M = MODELS.truck;
  if (M) {
    drawPart(M.chassis, P, f, u, s, k); if (k > 1.2) { rails(at, k, 0.3, [2.26, 1.27, -0.72], [2.26, 1.27, 0], [2.26, 1.27, 0.72]); for (const c of [-0.25, 0.25]) ladder(at, k, [2.42, 0.45, c], [2.34, 1.27, c], [0, 0, 0.12]); }
    const G = frameOf(v, 0), r = (v.odo || 0) / (0.35 * k), c = Math.cos(r), z = Math.sin(r);
    for (const a of [-1.6, -0.6, 1.5]) {
      const w = a > 0 ? 0.5 * (v.sw || 0) : 0, F = add(scale(G.f, Math.cos(w)), G.s, Math.sin(w)), W = add(scale(G.s, Math.cos(w)), G.f, -Math.sin(w)), X = add(scale(F, c), G.u, -z), Y = add(scale(G.u, c), F, z); // the front pair steers
      const [l, q] = [-0.85, 0.85].map(b => stand(add(add(add(G.P, G.f, a * k), G.u, 0.35 * k), G.s, b * k), 0.35 * k)); beam(l, q, 0.07 * k, DARK, G.u); for (const p of [l, q]) drawPart(M.wheel, p, X, Y, W, k);
    }
  } else {
    for (const a of [-1.6, -0.6, 1.5]) for (const sd of [-1, 1]) bx(at(a, 0.35, sd * 0.85), 0.36, 0.35, 0.16, DARK);
    bx(at(0, 0.62, 0), 2.3, 0.1, 0.75, STEEL); bx(at(1.6, 1.25, 0), 0.6, 0.55, 0.85, YEL); bx(at(2.22, 1.45, 0), 0.02, 0.25, 0.7, GLASS);
  }
  // the bed tips about its rear edge
  const a = v.tip * 0.75, X = add(scale(f, Math.cos(a)), u, Math.sin(a)), Y = add(scale(u, Math.cos(a)), f, -Math.sin(a)), piv = at(-2.2, 0.75, 0), bat = (p, q, r = 0) => add(add(add(piv, X, p * k), Y, q * k), s, r * k), bb = (c, hx, hy, hz, col) => boxAt(c, X, Y, s, hx * k, hy * k, hz * k, col);
  if (M) { drawPart(M.bed, piv, X, Y, s, k); bb(bat(1.58, 0.118), 1.52, 0.012, 0.9, laid ? [WORN[0] + 8 * laid, WORN[1], WORN[2]] : WORN); for (const c of [-1, 1]) bb(bat(1.62, 0.26, c * 0.905), 1.46, 0.13, 0.012, WORN); bb(bat(3.13, 0.33), 0.012, 0.2, 0.84, WORN); } // the paint is gone where the dirt slides
  else { bb(bat(1.55, 0.05), 1.6, 0.06, 0.98, YEL2); bb(bat(1.55, 0.5, -0.95), 1.6, 0.42, 0.05, YEL2); bb(bat(1.55, 0.5, 0.95), 1.6, 0.42, 0.05, YEL2); bb(bat(3.12, 0.55), 0.05, 0.48, 0.98, YEL2); }
  const q = v.load.v / v.cap, sl = clamp((v.tip - 0.4) * 2.5, 0, 1), hx = M ? 1.44 : 1.5, hl = hx * lerp(1, Math.min(1, 0.35 + 0.75 * q), sl); // sl: how far the load has slid down to the tail
  if (q > 0.01) heapOn(bat((M ? 1.62 : 1.55) - hx + hl - 0.15 * sl, 0.12), X, Y, s, hl * k, 0.9 * k, 1.08 * k * q * hx / hl, v.load, (1 - sl) * (1 - q) ** 2 * (v.heap === undefined ? 1 : Math.min(1, v.heap / v.load.v)), (v.heapAt || 0) * k, sl < 0.5);
  if (q > 0.01 && v.acc && piles.length) for (let n = 0; n < 26; n++) { const t = (S.time * 1.9 + n * 0.618) % 1, p = 0.8 - 1.35 * t, i = n * 0.382 % 1, r = (0.07 + 0.07 * (n * 0.27 % 1)) * k; putInst(piles[1], add(bat(p, 0.2 + 0.5 * q * hx / hl * Math.min(1, p + 0.35), (n * 0.7549 % 1 * 1.7 - 0.85)), UPV, p < 0 ? -1.1 * p * p : 0), [Math.cos(9 * t + n), Math.sin(9 * t + n), 0], [-Math.sin(9 * t + n), Math.cos(9 * t + n), 0], [0, 0, 1], 0, r, 0.8 * r, r, CLODS[i * v.load.v < v.load.r ? 1 : i * v.load.v < v.load.r + v.load.s ? 2 : 0][n % 3]); } // and what goes over the lip
}
// The sluice as st says it stands. tint: a ghost of it in that colour, for choosing its place.
function drawPlant(st = SITE, tint) {
  if (!st) return;
  const big = st.big, D = [st.c, 0, st.s], Zs = [-st.s, 0, st.c], live = !tint && washing, M = tint ? null : MODELS.plant, ink = c => tint ? c.map((v, k) => lerp(v, tint[k], 0.65)) : laid ? [c[0] + 8 * laid, c[1], c[2]] : c, plank = ink([0.42, 0.31, 0.19]);
  const hp = (a, y, b) => [st.x + D[0] * a + Zs[0] * b, st.hy + y, st.z + D[2] * a + Zs[2] * b]; // a point by the hopper: a along the trough, y up, b across
  // the hopper: a low bin of planks, and the dirt in it
  if (M) drawPart(M.hopper, hp(0, 0, 0), D, UPV, Zs, 1); else { boxAt(hp(-HOP_R, 0.3, 0), D, UPV, Zs, 0.08, 0.6, HOP_R, plank); boxAt(hp(0, 0.3, -HOP_R), D, UPV, Zs, HOP_R, 0.6, 0.08, plank); boxAt(hp(0, 0.3, HOP_R), D, UPV, Zs, HOP_R, 0.6, 0.08, plank); boxAt(hp(HOP_R, 0.05, 0), D, UPV, Zs, 0.08, 0.35, HOP_R, plank); }
  const hh = HOP.v / HOP_AREA; let fl = 0; for (const a of [-0.8, -0.4, 0, 0.4, 0.8]) for (const b of [-0.8, -0.4, 0, 0.4, 0.8]) { const q = hp(a * HOP_R, 0, b * HOP_R), i = nearI(q[0], q[2]); fl = Math.max(fl, hgt[i] + wat[i] - st.hy); }
  fl = Math.min(fl + 0.03, 0.45); boxAt(hp(0, fl - 0.04, 0), D, UPV, Zs, HOP_R - 0.06, 0.04, HOP_R - 0.06, tint ? plank : ink([0.36, 50.26, 0.16])); // its floor, over the ground and the water it stands in
  if (!tint && hh > 0.004) heapOn(hp(0, Math.max(0.02, fl - 0.5 * hh), 0), D, UPV, Zs, HOP_R - 0.1, HOP_R - 0.1, 1.45 * hh, HOP);
  // feed rolls at the throat, and the jaw crusher over them
  const A = st.A, B = st.B, T = st.T, ra = live ? S.time * 5 : 0, jig = live && !S.up.crush && HOP.r > HOP.v * 0.3 ? Math.sin(S.time * 40) * 0.02 : 0, ry = A[1] - st.hy + 0.3;
  for (const sg of [-1, 1]) { const a = ra * sg, ca = Math.cos(a), sa = Math.sin(a), rx = [D[0] * ca, sa, D[2] * ca], rz = [-D[0] * sa, ca, -D[2] * sa], q = hp(HOP_R + 0.35 + sg * 0.24 + jig, ry, 0); if (M) drawPart(M.roll, q, rx, rz, Zs, 1); else boxAt(q, rx, rz, Zs, 0.2, 0.2, 0.7, ink(sg < 0 ? DARK : STEEL)); }
  if (M) { const q = hp(HOP_R + 0.35, ry, 0); drawPart(M.feeder, q, D, UPV, Zs, 1); if (S.up.crush) { const a = live ? S.time * 6 : 0, c = Math.cos(a), s = Math.sin(a); drawPart(M.crusher, q, D, UPV, Zs, 1); if (!tint && HOP.v > 0.05) heapOn(hp(HOP_R + 0.35, ry + 0.95 + (live ? 0.02 * Math.sin(S.time * 14) : 0), 0), D, UPV, Zs, 0.47, 0.64, 0.42, HOP); drawPart(M.fly, hp(HOP_R + 0.45, ry + 1.05, 0.98), [D[0] * c, s, D[2] * c], [-D[0] * s, c, -D[2] * s], Zs, 1); } }
  boxAt(hp(HOP_R + 0.35, ry / 2 - 0.15, 0), D, UPV, Zs, 0.55, Math.max(0.1, ry / 2 - 0.1), 0.8, ink(STEEL));
  if (S.up.crush && !tint && !M) { boxAt(hp(HOP_R - 0.6, ry + 1.2, 0), D, UPV, Zs, 0.5, 0.3, 0.9, YEL); boxAt(hp(HOP_R - 0.6 + (live ? Math.sin(S.time * 14) * 0.06 : 0), ry + 0.8, 0), D, UPV, Zs, 0.3, 0.14, 0.7, DARK); }
  // the trough runs out on trestles; a wash plant ends in a stacker belt, and a hose runs from its pump to the water
  const X = norm(add(B, A, -1)), Y = cross(Zs, X), L = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]) / 2, mid = scale(add(A, B), 0.5);
  // (s, h, z): a point s along the trough from its head, h above its floor, z off its middle line
  const on = (s, h, z = 0) => [A[0] + X[0] * s + Y[0] * h + Zs[0] * z, A[1] + X[1] * s + Y[1] * h, A[2] + X[2] * s + Y[2] * h + Zs[2] * z], rnd = n => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };
  if (M) { const n = Math.round(2 * L); for (let k = 0; k < n; k++) drawPart(big ? M.launder : M.flume, on(k * 2 * L / n, 0.05), X, Y, Zs, 2 * L / n, 1, 1); }
  else { boxAt(mid, X, Y, Zs, L, 0.05, 0.6, plank); for (const sg of [-1, 1]) boxAt(on(L, 0.12, sg * 0.6), X, Y, Zs, L, 0.14, 0.04, plank); }
  if (st.lv >= 3) { // a trommel: a drum of screen that turns over the head of the trough, and the chute its rock rolls out of
    const a = live ? S.time * 2.5 : 0.4, m = S.up.crush ? 2.45 : 1.5; /* clear of the bin of the crusher */ if (M) { const c = Math.cos(a), s = Math.sin(a); drawPart(M.frame, on(m, 0.95), X, Y, Zs, 1); drawPart(M.drum, on(m, 0.95), X, add(scale(Y, c), Zs, s), add(scale(Zs, c), Y, -s), 1); } else for (const q of [0, Math.PI / 4]) { const ca = Math.cos(a + q), sa = Math.sin(a + q); boxAt(on(m, 0.95), X, add(scale(Y, ca), Zs, sa), add(scale(Zs, ca), Y, -sa), 1.3, 0.55, 0.55, ink(q ? STEEL : [0.45, 0.33, 0.2])); }
    if (!M) for (const s of [-1.35, 1.35]) boxAt(on(m + s, 0.95), X, Y, Zs, 0.06, 0.75, 0.75, ink(YEL));
    const p = on(m + 1.4, 0.5), r = [st.R[0], Math.max(groundAt(st.R[0], st.R[1]) + 0.3, A[1] - 0.6), st.R[1]]; if (!S.up.crush) { const v = add(r, p, -1), l = Math.hypot(...v), q = scale(v, 1 / l), z = norm(cross(q, UPV)), y = cross(z, q), c = add(p, v, 0.5), f = add(p, v, 0.8), g = groundAt(f[0], f[2]); boxAt(c, q, y, z, l / 2, 0.03, 0.25, ink(STEEL)); for (const s of [-1, 1]) { boxAt(add(add(c, z, 0.25 * s), y, 0.1), q, y, z, l / 2, 0.13, 0.025, ink(YEL)); if (f[1] - g > 0.2) beam(add(f, z, 0.2 * s), [f[0] + 0.3 * s * z[0], g, f[2] + 0.3 * s * z[2]], 0.04, ink(DARK)); } } // an open trough. A crusher leaves no rock to go down it
    if (live && M) {
      for (let n = 0; n < 36; n++) { const x = m - 1 + ((n >> 1) % 6) * 0.4, sd = n % 2 ? 0.6 : -0.6, a = on(x, 1.68), e = on(x + ((n / 12 | 0) - 1) * 0.13, 1.14, sd), d = add(e, a, -1), l = Math.hypot(...d), q = scale(d, 1 / l), z = norm(cross(q, X)), t = (S.time * 3 + rnd(n)) % 1; putInst(piles[4], add(a, d, 0.5), q, cross(z, q), z, 0, l / 2, 0.02, 0.02, [0.36 * l, 0.5 / l, 40]); crumb(add(on(x + 0.4 * (rnd(n + 0.7) - 0.5), 1.16 + 0.5 * t - 0.9 * t * t, sd * (1 + 0.55 * t)), Y, 0.02), 0.028 * (1 - 0.6 * t), WATERC); } // the spray bar: from each nozzle a fan of water on both sides of the drum, and drops that jump off it
      for (let n = 0; n < 16; n++) { const t = (S.time * 2.2 + rnd(n)) % 1; crumb(on(m - 1.1 + 2.2 * rnd(n + 0.2), 0.42 - 0.3 * t * t, 0.9 * rnd(n + 0.4) - 0.45), 0.035, n % 3 ? WATERC : DIRTS[1]); } // mud and water fall through the screen
      if (!S.up.crush && HOP.r > 0) for (let n = 0; n < 5; n++) { const t = (S.time * 0.7 + n / 5) % 1; crumb(add(add(p, add(r, p, -1), t), UPV, 0.2), 0.07 + 0.05 * rnd(n), ROCKS[n % 3]); } // rock slides down the chute
    }
  }
  for (let t = 0.08; t < 1; t += 0.16) { const p = add(A, add(B, A, -1), t), g = groundAt(p[0], p[2]); if (p[1] - g > 0.15) { if (M) drawPart(big ? M.bent : M.trestle, add(p, UPV, -0.12), D, UPV, Zs, 1, Math.max(0.1, p[1] - g - 0.08), 1); else boxAt([p[0], (p[1] + g) / 2 - 0.05, p[2]], D, UPV, Zs, 0.07, (p[1] - g) / 2, 0.5, plank); } }
  if (big && M && MODELS.dredge) { const a = add(B, UPV, -0.35), X2 = add([T[0], T[1] - 0.05, T[2]], a, -1), l = Math.hypot(...X2), d = scale(X2, 1 / l), y = cross(Zs, d); drawPart(MODELS.dredge.truss, a, d, y, Zs, l, 1, 1.5); boxAt(add(add(a, d, l / 2), y, 0.17), d, y, Zs, l / 2 + 0.05, 0.025, 0.26, ink(DARK)); // the stacker: a belt on a lattice
    if (live) for (let n = 0; n < 18; n++) crumb(add(add(add(a, d, (S.time * 0.35 + n / 18) % 1 * l), y, 0.23), Zs, 0.3 * (rnd(n + 0.4) - 0.5)), 0.05 + 0.05 * rnd(n), ROCKS[n % 3]);
    const tp = add(T, D, -1.2), g = groundAt(tp[0], tp[2]), h = lerp(a[1], T[1], 0.6) - 0.2; if (h - g > 0.1) drawPart(M.bent, [tp[0], h, tp[2]], D, UPV, Zs, 1.4, h - g + 0.05, 0.75); drawPart(M.pump, hp(HOP_R + 0.3, groundAt(...((q) => [q[0], q[2]])(hp(HOP_R + 0.3, 0, -1.7))) - st.hy, -1.7), Zs, UPV, scale(D, -1), 1); }
  else if (big) { beam(add(B, UPV, -0.1), [T[0], T[1] + 0.1, T[2]], 0.07, ink(DARK), Zs); for (const sg of [-0.4, 0.4]) beam(add(B, UPV, -0.1), [T[0] + Zs[0] * sg, T[1] + 0.1, T[2] + Zs[2] * sg], 0.05, ink(STEEL), Zs); const tp = add(T, D, -1.2), g = groundAt(tp[0], tp[2]); boxAt([tp[0], (T[1] + g) / 2 - 0.3, tp[2]], D, UPV, Zs, 0.08, Math.max(0.05, (T[1] - g) / 2 - 0.3), 0.45, ink(STEEL)); }
  if (big && live && parts.length < 240 && Math.random() < 0.1) { const q = hp(HOP_R + 0.3, 0, -1.7); fling([q[0], groundAt(q[0], q[2]) + 1, q[2]], [0.2, rand(0.5, 0.9), 0.1], rand(0.6, 1.1), SMOKE, -0.4, 0.07, -1); } // the pump's engine
  if (big && st.wi >= 0) hose(hp(HOP_R + 0.3, 0.3, M ? -2.2 : -1), [((st.wi / VZ) | 0) * CS, st.wl - 0.05, (st.wi % VZ) * CS], ink(DARK));
  if (tint) return;
  // the water: muddy at the head where the dirt comes in, clear by the tail. None, and the trough is dry wood.
  if (live) boxAt(add(mid, Y, 0.07), X, Y, Zs, L, 0.02, 0.56, [L, 0, 30]); // blue above 20: running water, half as long as its red says, and in green how far it has gone over the edge
  else if (st.wet) boxAt(add(mid, Y, 0.07), X, Y, Zs, L, 0.02, 0.56, [0.33, 0.5, 0.62].map((v, k) => lerp(v, [0.62, 0.76, 0.85][k], snowK()))); // it freezes
  const RIF = 0.4, nR = Math.floor((2 * L - 0.6) / RIF); for (let r = 0; r < nR; r++) boxAt(on(0.5 + r * RIF, 0.09), X, Y, Zs, 0.025, 0.045, 0.56, [0.27, 0.2, 0.13]); // riffles
  // Gold lies behind the riffles all season, most of it near the head: one flake for the square root of every dollar in the poke. It is in the poke already; this is its picture.
  for (let n = 0, N = Math.min(160, Math.sqrt(S.gold) | 0); n < N; n++) { const u = rnd(n + 0.3), r = (nR * u * u) | 0; boxAt(on(0.56 + r * RIF + 0.14 * rnd(n + 0.6), 0.1 + 0.015 * rnd(n + 0.9), (rnd(n + 0.1) - 0.5) * 1.04), X, Y, Zs, 0.035, 0.012, 0.03, (n * 7 + ((S.time * 4) | 0)) % 29 ? GOLDC : SPARK); }
  if (live) {
    const sp = big ? 0.5 : 0.3, g = groundAt(T[0], T[2]), gb = Math.max(groundAt(B[0], B[2]), hgt[nearI(B[0], B[2])] + wat[nearI(B[0], B[2])]);
    for (let n = 0; n < 14; n++) { const s = (S.time * sp + n / 14) % 1 * 2 * L; crumb(on(s, 0.14 + 0.03 * Math.abs(Math.cos((s - 0.5) / RIF * Math.PI)), Math.sin(n * 7.3) * 0.45), 0.035 + 0.03 * rnd(n), n % 3 ? DIRTS[n % 3] : ROCKS[1]); } // gravel tumbles over the riffles
    for (let n = 0; n < 8; n++) boxAt(on((S.time * sp * 1.6 + n / 8) % 1 * 2 * L, 0.095, Math.sin(n * 4.1) * 0.4), X, Y, Zs, 0.14, 0.004, 0.025, WATERC); // white water
    for (let k = 0, H = Math.max(0.05, B[1] + 0.07 - gb), p = [B[0], B[1] + 0.07, B[2]]; k < 4; k++) { const t = (k + 1) / 4, q = [B[0] + D[0] * 0.5 * t, B[1] + 0.07 - H * t * t, B[2] + D[2] * 0.5 * t], d = norm(add(q, p, -1)); boxAt(scale(add(p, q), 0.5), d, cross(Zs, d), Zs, Math.hypot(...add(q, p, -1)) / 2 + 0.02, 0.018, 0.54 - 0.12 * t, [L, t, 30]); p = q; } // the water leaves the end in a sheet and falls in a curve
    { const i = nearI(B[0] + D[0] * 0.5, B[2] + D[2] * 0.5); for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (a * a + b * b < 6 && froth[i + a * VZ + b] < 235) froth[i + a * VZ + b] = 235; } // and froths where it lands
    for (let n = 0; n < 5; n++) { const t = (S.time * 1.3 + n / 5) % 1, w = Math.sin(n * 3.3) * 0.35; crumb([T[0] + D[0] * 0.25 * t + Zs[0] * w, lerp(T[1], g, t * t), T[2] + D[2] * 0.25 * t + Zs[2] * w], 0.05 + 0.03 * rnd(n), ROCKS[n % 3]); } // washed gravel drops on the heap
  }
}
function drawDozer(v) {
  const { P, f, u, s } = frameOf(v), k = v.s, at = (a, b, c) => add(add(add(P, f, a * k), u, b * k), s, c * k), bx = (c, hx, hy, hz, col) => boxAt(c, f, u, s, hx * k, hy * k, hz * k, col);
  const M = MODELS.dozer;
  if (M) { drawPart(M.body, P, f, u, s, k); if (k > 1.2) for (const c of [-1, 1]) { rails(at, k, 0.3, [0.22, 1.53, c * 0.4], [0.68, 1.53, c * 0.4], [1.14, 1.53, c * 0.4]); ladder(at, k, [-0.95, 0.66, c * 0.98], [-0.95, 1.3, c * 0.62], [0.16, 0, 0]); } }
  else {
    for (const sd of [-1, 1]) bx(at(0, 0.32, sd * 0.82), 1.6, 0.32, 0.24, DARK);
    bx(at(-0.1, 0.85, 0), 1.25, 0.3, 0.6, YEL); bx(at(0.75, 1.0, 0), 0.5, 0.2, 0.52, YEL2); bx(at(-0.55, 1.5, 0), 0.5, 0.38, 0.5, YEL2); bx(at(-0.03, 1.55, 0), 0.02, 0.26, 0.42, GLASS);
  }
  const by = v.blade / k, bw = (v.hw + 0.35) / k, fr = (v.hl + FACE) / k; // the blade. The pile ahead of it is ground, and drawn as ground
  if (M) drawPart(M.blade, at(fr, by, 0), f, u, s, k, v.bh / 0.9, (v.hw + 0.35) / 1.35), [-0.36, 0.36].forEach(c => ram(at(1.15, 0.95, c), at(fr - 0.12, by + 0.55 * v.bh / k, c * 1.5), 0.9 * k, s)); // stretched to the height and the width of this dozer's blade
  else { bx(at(fr, by + v.bh / k / 2, 0), 0.07, v.bh / k / 2, bw, STEEL); for (const sd of [-1, 1]) bx(at(fr - 0.45, by + 0.3, sd * 0.95), 0.45, 0.06, 0.06, DARK); }
  if (S.up.ripper) {
    const d = v.rip ? -RIP_DEPTH[S.up.ripper] * 0.8 / k : 0.25;
    if (M) { drawPart(M.rmount, P, f, u, s, k); drawPart(M.shank, at(-1.75, 0.6 + d / 2, 0), f, u, s, k); } else { bx(at(-1.75, 0.6 + d / 2, 0), 0.07, 0.4, 0.06, DARK); bx(at(-1.6, 0.9, 0), 0.2, 0.08, 0.3, STEEL); }
  }
}
function drawDrag(v) {
  const { P, f, u, s } = frameOf(v), k = v.s, M = MODELS.excavator, hf = [Math.cos(v.cab), 0, Math.sin(v.cab)], cf = norm(add(hf, u, -dot(hf, u))), cs = cross(cf, u), sd = [-hf[2], 0, hf[0]], at = (a, b, c = 0) => add(add(add(P, cf, a * k), u, b * k), cs, c * k);
  if (M) { drawPart(M.base, P, f, u, s, k); drawPart(M.house, P, cf, u, cs, k); if (k > 1.2) deck(at, k); } else { boxAt(at(0, 0.4), f, u, s, 1.6 * k, 0.4 * k, k, DARK); boxAt(at(-0.4, 1.4), cf, u, cs, 1.2 * k, 0.6 * k, 0.9 * k, YEL); }
  // the boom: four chords that spread and close again, laced on every side
  const foot = at(0.9, 1.15), tip = add(add(P, hf, DRAG.boom), UPV, DRAG.high), ax = norm(add(tip, foot, -1)), up = norm(cross(sd, ax)), N = 9, wide = n => n === 0 ? 0.24 : n === N ? 0.13 : n === 1 || n === N - 1 ? 0.36 : 0.44, node = (n, a, b) => add(add(add(foot, add(tip, foot, -1), n / N), sd, a * wide(n)), up, b * wide(n) * 0.85), YEL3 = [0.8, 0.58, 0.1];
  for (let n = 0; n < N; n++) {
    for (const a of [-1, 1]) for (const b of [-1, 1]) beam(node(n, a, b), node(n + 1, a, b), 0.05, YEL, sd);
    const z = n % 2 ? 1 : -1; for (const a of [-1, 1]) { beam(node(n, a, z), node(n + 1, a, -z), 0.026, YEL3, sd); beam(node(n, z, a), node(n + 1, -z, a), 0.026, YEL3, sd); }
  }
  const mast = at(-0.55, 3.5), p = [v.px, v.py, v.pz], q = v.load.v / v.cap, t = v.tipk * 1.9, bk = 1.75, X = add(scale(hf, Math.cos(t)), UPV, Math.sin(t)), Y = add(scale(UPV, Math.cos(t)), hf, -Math.sin(t)), top = add(p, UPV, WRIST * bk + 0.55);
  for (const c of [-1, 1]) { beam(at(-0.95, 1.7, 0.5 * c), mast, 0.06, YEL3, sd); beam(at(0.1, 1.7, 0.5 * c), mast, 0.06, YEL3, sd); beam(mast, add(tip, sd, 0.1 * c), 0.02, DARK, sd); beam(top, add(add(p, UPV, WRIST * bk * 0.8), sd, 0.8 * c), 0.025, DARK, sd); }
  beam(tip, top, 0.025, DARK, sd); beam(at(1.15, 0.95), add(add(p, UPV, 0.45), hf, -0.8), 0.025, DARK, sd); // the hoist cable and the drag cable
  if (M) drawPart(M.bucket, add(add(p, UPV, 0.5), Y, WRIST * bk - 0.5), X, Y, sd, bk, bk, v.br / 0.6); else boxAt(add(p, UPV, 0.5), X, Y, sd, 0.6, 0.5, v.br, STEEL);
  if (q > 0.01) heapOn(add(add(add(p, UPV, 0.5), Y, -0.29), X, -0.06), X, Y, sd, 0.54, v.br - 0.12, 1.1 * q, v.load, 0, 0, true);
  if (PL.veh !== v) return; hoop(v.px, v.pz, v.br, 14, aimCol(q >= 0.999)); if (inp.C) hoop(inp.C.x, inp.C.z, 0.14, 5, [1.25, 1.25, 1.18]);
}
function drawEx(v) {
  const F = exFrame(v), { P, f, u, s, hf, cf, cs, piv } = F, tip = add(F.tip, [rand(-1, 1), rand(-1, 1), rand(-1, 1)], 0.03 * (v.strain || 0)), k = v.s, at = (a, b, c, X = cf, Z = cs) => add(add(add(P, X, a * k), u, b * k), Z, c * k), bx = (c, X, Z, hx, hy, hz, col) => boxAt(c, X, u, Z, hx * k, hy * k, hz * k, col);
  const M = MODELS.excavator;
  if (M) { drawPart(M.base, P, f, u, s, k); drawPart(M.house, P, cf, u, cs, k); if (k > 1.2) deck(at, k); }
  else {
    for (const sd of [-1, 1]) bx(at(0, 0.3, sd * 0.85, f, s), f, s, 1.65, 0.3, 0.28, DARK);
    bx(at(0, 0.72, 0, f, s), f, s, 1.2, 0.14, 0.75, STEEL);
    bx(at(-0.35, 1.3, 0), cf, cs, 1.15, 0.44, 0.9, YEL); bx(at(-1.35, 1.25, 0), cf, cs, 0.28, 0.42, 0.9, DARK);
    bx(at(0.35, 2.05, -0.45), cf, cs, 0.5, 0.36, 0.4, YEL2); bx(at(0.87, 2.05, -0.45), cf, cs, 0.02, 0.26, 0.32, GLASS);
  }
  if (v.bl) { // the blade ahead of the tracks
    const B = v.bl, MD = MODELS.dozer, by = B.blade / k, bh = B.bh / k, fr = (v.hl + 0.3) / k, bw = (v.hw + 0.1) / k, ab = (a, b, c) => at(a, b, c, f, s);
    if (MD) drawPart(MD.blade, ab(fr, by, 0), f, u, s, k * 0.7, B.bh / 0.9, (v.hw + 0.1) / 1.35); else bx(ab(fr, by + bh / 2, 0), f, s, 0.05, bh / 2, bw, STEEL);
    for (const sd of [-1, 1]) bx(ab(fr - 0.3, by + 0.2, sd * 0.45), f, s, 0.3, 0.05, 0.05, DARK);
  }
  // two-link arm in the upright plane of the heading, elbow up
  const sd = [-hf[2], 0, hf[0]], wr = add(tip, UPV, wristOf(v)), dx = Math.hypot(wr[0] - piv[0], wr[2] - piv[2]), dy = wr[1] - piv[1];
  const Lc = clamp(Math.hypot(dx, dy), Math.abs(v.L1 - v.L2) + 0.05, v.L1 + v.L2 - 0.01), ea = Math.atan2(dy, dx) + Math.acos(clamp((v.L1 * v.L1 + Lc * Lc - v.L2 * v.L2) / (2 * v.L1 * Lc), -1, 1));
  const el = add(add(piv, hf, Math.cos(ea) * v.L1), UPV, Math.sin(ea) * v.L1);
  const dr = driverOf(v), ham = dr && dr.inp.dig ? 0.12 * k * Math.abs(Math.sin(S.time * Math.PI / 0.166)) : 0; // the chisel of the breaker, up from its blow
  if (M) { // each link along its own +X, from pin to pin; the bucket hangs plumb from the wrist, as wide as it digs
    const bX = norm(add(el, piv, -1)), sX = norm(add(wr, el, -1));
    drawPart(M.boom, piv, bX, cross(sd, bX), sd, k); drawPart(M.stick, el, sX, cross(sd, sX), sd, k);
    const bU = cross(sd, bX), sU = cross(sd, sX), on = (o, X, a, U, b, c) => add(add(add(o, X, a), U, b * k), sd, c * k);
    for (const c of [-0.2, 0.2]) ram(on(piv, hf, 0.42 * k, UPV, -0.34, c), on(piv, bX, 0.4 * v.L1, bU, 0.2, c), k, sd); beam(on(piv, bX, 0.4 * v.L1, bU, 0.2, -0.28), on(piv, bX, 0.4 * v.L1, bU, 0.2, 0.28), 0.07 * k, DARK, UPV); // two lift the boom, one on its back moves the stick, and one along the stick curls the bucket
    ram(on(piv, bX, 0.45 * v.L1, bU, 0.3, 0), on(el, sX, -0.1 * k, sU, 0.24, 0), k, sd); ram(on(el, sX, 0.2 * v.L2, sU, 0.26, 0), on(wr, sX, -0.1 * v.L2, sU, 0.2, 0), 0.85 * k, sd);
    if (v.tool) { drawPart(M.breaker, add(wr, UPV, 0.15 * ham), hf, UPV, sd, k); drawPart(M.chisel, add(wr, UPV, ham), hf, UPV, sd, k); } else drawPart(M.bucket, wr, hf, UPV, sd, 1, 1, v.br / 0.6);
  } else {
    beam(piv, el, 0.2 * k, YEL, sd); beam(el, wr, 0.15 * k, YEL2, sd);
    if (v.tool) boxAt(add(tip, UPV, 0.4 + ham), hf, UPV, sd, 0.12, 0.4, 0.12, DARK); else boxAt(add(tip, UPV, 0.35), hf, UPV, sd, 0.36, 0.35, v.br, STEEL);
  }
  const q = v.tool ? 0 : v.load.v / v.cap, dirt = hue(v.load);
  if (q > 0.01) { if (M) heapOn(add(tip, UPV, 0.12), hf, UPV, sd, 0.28, v.br - 0.06, 0.62 * q, v.load); else boxAt(add(tip, UPV, 0.4 + 0.35 * q), hf, UPV, sd, 0.3, 0.06 + 0.3 * q, v.br - 0.07, dirt); } // the model's bucket holds its load inside
  if (PL.veh !== v) return;
  // the bucket's footprint on the ground, and the point under the cursor
  hoop(tip[0], tip[2], v.tool ? 0.4 : v.br, v.tool ? 8 : 14, aimCol(v.load.v >= v.cap - 1e-6)); if (inp.C) hoop(inp.C.x, inp.C.z, 0.14, 5, [1.25, 1.25, 1.18]);
}
function drawScraper(v) {
  const { P, f, u, s } = frameOf(v), k = v.s, at = (a, b, c) => add(add(add(P, f, a * k), u, b * k), s, c * k), M = MODELS.scraper, w = 0.35 * (v.sw || 0), cw = Math.cos(w), sw = Math.sin(w), tf = add(scale(f, cw), s, sw), ts = add(scale(s, cw), f, -sw);
  const d = 0.17 * v.low, bf = add(scale(f, Math.cos(d)), u, -Math.sin(d)), bu = add(scale(u, Math.cos(d)), f, Math.sin(d)), ax = at(-2.05, 0.62, 0), h = at(0.95, 0, 0), r = (v.odo || 0) / (0.6 * k), c = Math.cos(r), z = Math.sin(r);
  if (M) {
    drawPart(M.tractor, h, tf, u, ts, k); drawPart(M.bowl, ax, bf, bu, s, k);
    if (k > 1.2) { const ta = (a, b, c) => add(add(add(h, tf, a * k), u, b * k), ts, c * k); for (const c of [-0.36, 0.36]) rails(ta, k, 0.3, [2.06, 1.59, c], [1.5, 1.59, c], [0.93, 1.59, c]); ladder(ta, k, [0.42, 0.4, -1.05], [0.42, 1.45, -0.84], [0.15, 0, 0]); }
    for (const sd of [-0.86, 0.86]) { drawPart(M.tire, stand(add(ax, s, sd * k), 0.6 * k), add(scale(f, c), u, -z), add(scale(u, c), f, z), s, k); drawPart(M.tire, stand(add(add(add(h, tf, 1.15 * k), u, 0.62 * k), ts, sd * k), 0.6 * k), add(scale(tf, c), u, -z), add(scale(u, c), tf, z), ts, k); }
  } else { boxAt(at(1.9, 1.1, 0), f, u, s, 0.9 * k, 0.4 * k, 0.5 * k, YEL); boxAt(add(add(ax, bf, 0.8 * k), bu, 0.45 * k), bf, bu, s, 1.2 * k, 0.55 * k, 1.02 * k, YEL2); for (const a of [-2.05, 2.1]) for (const sd of [-0.86, 0.86]) boxAt(at(a, 0.6, sd), f, u, s, 0.6 * k, 0.6 * k, 0.22 * k, DARK); }
  const q = v.load.v / v.cap; if (q > 0.01) heapOn(add(add(ax, bf, 0.85 * k), bu, -0.05 * k), scale(bf, -1), bu, scale(s, -1), 1.1 * k, 0.96 * k, (0.2 + 1.45 * q) * k, v.load, 0, 0, true); // it slopes down to the cutting edge
}
function drawLoader(v) {
  const { P, f, u, s } = frameOf(v), k = v.s, at = (a, b, c) => add(add(add(P, f, a * k), u, b * k), s, c * k), bx = (c, hx, hy, hz, col) => boxAt(c, f, u, s, hx * k, hy * k, hz * k, col);
  const M = MODELS.loader; if (M) { const r = (v.odo || 0) / (0.5 * k), c = Math.cos(r), z = Math.sin(r), X = add(scale(f, c), u, -z), Y = add(scale(u, c), f, z); drawPart(M.body, P, f, u, s, k); if (k > 1.2) { rails(at, k, 0.32, [-0.75, 1.54, 0.4], [-1.6, 1.54, 0.4], [-1.6, 1.54, -0.4], [-0.75, 1.54, -0.4]); stripes(at, k, -1.865, 0.82, 1.1, 0.56, 5); for (const c of [-1, 1]) ladder(at, k, [-0.12, 0.35, c * 0.95], [-0.12, 1.35, c * 0.6], [0.15, 0, 0]); } for (const a of [-1.05, 1.05]) for (const sd of [-0.85, 0.85]) drawPart(M.wheel, stand(at(a, 0.5, sd), 0.5 * k), X, Y, s, k); }
  else { for (const a of [-1.05, 1.05]) for (const sd of [-1, 1]) bx(at(a, 0.5, sd * 0.85), 0.5, 0.5, 0.2, DARK);
  bx(at(-0.75, 1.0, 0), 0.95, 0.4, 0.7, YEL); bx(at(-1.55, 1.05, 0), 0.2, 0.5, 0.75, DARK); bx(at(0.75, 0.85, 0), 0.55, 0.28, 0.5, YEL2); bx(at(-0.25, 1.85, 0), 0.5, 0.45, 0.55, YEL2); bx(at(0.27, 1.9, 0), 0.02, 0.32, 0.45, GLASS); }
  // the arms and the bucket: down on the ground, carried, or up and tipped out
  const L = v.lift, hb = v.hw + 0.25, piv = at(0.35, 1.25, 0), bk = add(add(P, f, v.hl + 0.45), u, (0.05 + 2.3 * L) * k), a = L > 0.7 ? (L - 0.7) / 0.3 * 0.9 : 0, X = add(scale(f, Math.cos(a)), u, -Math.sin(a)), Y = add(scale(u, Math.cos(a)), f, Math.sin(a));
  if (M) { const to = add(add(add(bk, Y, 0.3 * k), X, -0.4 * k), piv, -1), n = Math.hypot(...to), ax = scale(to, 1 / n); drawPart(M.arm, piv, ax, cross(s, ax), s, n, k, k); for (const c of [-0.42, 0.42]) ram(at(0.75, 0.75, c), add(add(piv, ax, 0.6 * n), s, c * k), 0.9 * k, s); drawPart(M.bucket, bk, X, Y, s, k, k, hb); }
  else { for (const sd of [-0.6, 0.6]) beam(add(piv, s, sd * k), add(bk, s, sd * k), 0.1 * k, YEL, s);
  boxAt(add(bk, Y, 0.05), X, Y, s, 0.45 * k, 0.05, hb, STEEL); boxAt(add(add(bk, X, -0.42 * k), Y, 0.4 * k), X, Y, s, 0.05, 0.4 * k, hb, STEEL);
  for (const sd of [-1, 1]) boxAt(add(add(bk, s, sd * hb), Y, 0.3 * k), X, Y, s, 0.42 * k, 0.3 * k, 0.04, STEEL); }
  const q = v.load.v / v.cap; if (q > 0.01) heapOn(add(add(bk, Y, 0.06 * k), X, 0.06 * k), scale(X, -1), Y, scale(s, -1), 0.44 * k, hb - 0.04, 0.95 * k * q, v.load, 0, 0, a < 0.45); // it slopes out at the open front, and slides against the lip as the bucket tips
}
function hose(a, b, col) { // it drops to the ground and lies along it, not quite straight
  const L = Math.hypot(b[0] - a[0], b[2] - a[2]), way = t => { const x = lerp(a[0], b[0], t), z = lerp(a[2], b[2], t) + Math.sin(t * Math.PI * 2) * 0.06 * L; return [x, Math.max(groundAt(x, z) + 0.07, lerp(a[1], b[1], Math.min(1, t * 4)) - 9 * (t > 0.25 && t < 0.9)), z]; };
  for (let n = 0; n < 16; n++) { const p = way(n / 16), d = add(way((n + 1) / 16), p, -1), l = Math.hypot(...d); if (!piles.length || l < 1e-3) continue; const X = scale(d, 1 / l), Z = norm(cross(X, Math.abs(X[1]) > 0.95 ? XV : UPV)); putInst(piles[4], add(p, d, 0.5), X, cross(Z, X), Z, 0, l / 2 + 0.03, 0.07, 0.07, col); }
}
function jet(arc, N, r) { // a stream of water in N lengths along an arc from 0 to 1, r(n) thick
  let len = 0; for (let n = 0; n < N; n++) len += Math.hypot(...add(arc((n + 1) / N), arc(n / N), -1)); for (let n = 0, l = 0; n < N; n++) { const a = arc(n / N), D = add(arc((n + 1) / N), a, -1), L = Math.hypot(...D) / 2, X = scale(D, 0.5 / L), Z = norm(cross(X, UPV)); putInst(piles[4], add(a, D, 0.5), X, cross(Z, X), Z, 0, L * 1.03, r(n), r(n), [(l + L) / 4, 1 / len, 40]); l += 2 * L; }
}
function drawMon(v) {
  const { P, f, u, s } = frameOf(v), hf = [Math.cos(v.cab), 0, Math.sin(v.cab)], sd = [-hf[2], 0, hf[0]], at = (a, b, c) => add(add(add(P, f, a), u, b), s, c), M = MODELS.monitor;
  if (!M) for (const g of [-0.5, 0.5]) boxAt(at(0, 0.08, g), f, u, s, 0.9, 0.08, 0.1, DARK);
  if (!M) { boxAt(at(-0.25, 0.42, 0), f, u, s, 0.5, 0.26, 0.42, YEL); boxAt(at(-0.6, 0.9, 0), f, u, s, 0.1, 0.22, 0.1, DARK); boxAt(at(0.45, 0.5, 0), XV, UPV, ZV, 0.1, 0.5, 0.1, STEEL); } else drawPart(M.base, P, f, u, s, 1);
  const d = Math.hypot(v.jx - v.x, v.jz - v.z) || 8, piv = at(0.45, 1.05, 0), dir = norm([hf[0], 0.25 + d * 0.02, hf[2]]), tip = add(piv, dir, 1.4);
  if (M) drawPart(M.gun, piv, dir, cross(sd, dir), sd, 1); else { beam(add(piv, dir, -0.3), tip, 0.12, STEEL, sd); boxAt(tip, dir, cross(sd, dir), sd, 0.14, 0.07, 0.07, DARK); }
  if (v.wi >= 0) { const wx = ((v.wi / VZ) | 0) * CS, wz = (v.wi % VZ) * CS; hose(at(-1.06, 0.36, 0), [wx, hgt[v.wi] + wat[v.wi] - 0.05, wz], DARK); }
  if (!v.jet) return;
  const gy = groundAt(v.jx, v.jz); // the jet: an arc of water from the nozzle to the bank
  const arc = t => [lerp(tip[0], v.jx, t), lerp(tip[1], gy, t) + 0.22 * d * t * (1 - t), lerp(tip[2], v.jz, t)];
  jet(arc, 14, n => 0.06 + 0.009 * n);
  for (let n = 0; n < 34; n++) { const t = (S.time * 2.2 + n * 0.618) % 1, j = 0.05 + 0.34 * t * t; crumb(add(arc(t), [Math.sin(n * 12.9) * j, Math.sin(n * 4.1) * 0.7 * j - 0.15 * t * t, Math.cos(n * 7.7) * j]), 0.015 + 0.03 * Math.abs(Math.sin(n * 3.3)), n % 3 ? WATERC : FOAM); } // drops that leave it on the way
}
const FOAM = [0.9, 0.96, 1];
function drawDredge(v) {
  const { P, f, u, s } = frameOf(v), at = (a, b, c) => add(add(add(P, f, a), u, b), s, c), bx = (c, hx, hy, hz, col) => boxAt(c, f, u, s, hx, hy, hz, col), t = S.time, M = MODELS.dredge, truss = (a, b) => { const X = add(b, a, -1), L = Math.hypot(...X), D = scale(X, 1 / L), Z = norm(cross(D, UPV)); drawPart(M.truss, a, D, cross(Z, D), Z, L, 1, 1); };
  if (M) drawPart(M.hull, P, f, u, s, 1); else {
  bx(at(0, 0.3, 0), v.hl, 0.3, v.hw, DARK); bx(at(0, 0.62, 0), v.hl - 0.1, 0.03, v.hw - 0.1, WOOD); // the hull and its deck
  bx(at(-0.6, 1.4, 0), 1.5, 0.75, 1.05, YEL); bx(at(-0.6, 2.2, 0), 1.6, 0.06, 1.15, YEL2); bx(at(0.4, 2.65, 0.5), 0.45, 0.4, 0.45, YEL2); bx(at(0.87, 2.7, 0.5), 0.02, 0.26, 0.36, GLASS); }
  // the bucket ladder, from the gantry at the bow down to the ground it digs
  const a1 = v.hl + 1.2, gx = v.x + f[0] * a1, gz = v.z + f[2] * a1, foot = [gx, groundAt(gx, gz) + 0.25, gz], head = at(v.hl - 1.3, 1.7, 0), top = at(v.hl + 0.2, 3.4, 0);
  if (M) truss(head, foot); else { beam(head, foot, 0.2, STEEL, s); for (const sd of [-0.9, 0.9]) beam(at(v.hl - 0.4, 0.6, sd), top, 0.09, STEEL); } beam(top, add(scale(add(head, foot), 0.5), UPV, 0.2), 0.03, DARK);
  if (M) { const D = norm(add(head, foot, -1)), Z = norm(cross(D, UPV)), Y = cross(Z, D); for (let n = 0; n < 16; n++) { const q = 2 * (((v.dig ? t * 0.35 : 0) + n / 16) % 1), up = q < 1, X = up ? D : scale(D, -1), N = up ? Y : scale(Y, -1), p = add(add(foot, add(head, foot, -1), up ? q : 2 - q), N, 0.27); drawPart(M.pan, p, X, N, up ? Z : scale(Z, -1), 1); if (up && v.dig && q > 0.1) boxAt(add(p, N, 0.05), X, N, Z, 0.09, 0.09, 0.22, DIRTS[n % 3]); } } // the chain of buckets, up full and back empty
  else for (let n = 0; n < 8; n++) { const q = ((v.dig ? t * 0.7 : 0) + n / 8) % 1, p = add(add(foot, add(head, foot, -1), q), UPV, 0.3); flat(p, 0.16, 0.13, 0.3, n % 2 ? YEL2 : DARK); }
  // the stacker, out over the stern, and the gravel off the end of it
  const b = Math.sin(t * 0.8) * v.hw, tail = at(-(v.hl + 3), 3, b), g = groundAt(tail[0], tail[2]);
  const S0 = at(-v.hl + 0.8, 1.5, 0); if (M) { truss(S0, tail); beam(add(S0, UPV, 0.17), add(tail, UPV, 0.17), 0.05, DARK, norm(cross(UPV, add(tail, S0, -1)))); if (v.run) for (let n = 0; n < 14; n++) crumb(add(add(add(S0, add(tail, S0, -1), (t * 0.4 + n / 14) % 1), UPV, 0.24), s, 0.12 * Math.sin(n * 2.7)), 0.05 + 0.03 * (n * 0.618 % 1), ROCKS[n % 3]); }
  else beam(S0, tail, 0.13, STEEL, cross(UPV, norm(add(tail, S0, -1)))); beam(at(-v.hl + 0.3, 3.3, 0), tail, 0.03, DARK); bx(at(-v.hl + 0.3, 2, 0), 0.07, 1.35, 0.07, STEEL);
  if (v.run) for (let n = 0; n < 5; n++) { const q = (t * 1.3 + n / 5) % 1; crumb([tail[0], lerp(tail[1], g, q * q), tail[2] + Math.sin(n * 3.3) * 0.25], 0.08, ROCKS[n % 3]); }
  const q = v.load.v / v.cap; if (q > 0.01) heapOn(at(v.hl - 2, 0.66, -0.75), f, u, s, 0.6, 0.5, 1.1 * q, v.load);
}
// A belt as st says it stands. tint: a ghost of it, for choosing its place. b: the belt itself, for what is in its bin and whether it runs.
function drawBelt(st, tint, b) {
  const ink = c => tint ? c.map((v, k) => lerp(v, tint[k], 0.65)) : laid ? [c[0] + 8 * laid, c[1], c[2]] : c, D = [st.c, 0, st.s], Zs = [-st.s, 0, st.c], A = st.A, B = st.B, X = norm(add(B, A, -1)), Y = cross(Zs, X), mid = scale(add(A, B), 0.5), L = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]) / 2, plank = ink([0.42, 0.31, 0.19]);
  const M = tint ? null : MODELS.plant, tr = MODELS.dredge && MODELS.dredge.truss;
  boxAt(mid, X, Y, Zs, L, 0.04, 0.4, ink(DARK)); for (const sg of [-1, 1]) boxAt(add(add(mid, Zs, sg * 0.45), Y, -0.06), X, Y, Zs, L, 0.07, 0.04, ink(YEL2)); if (M && tr) for (let k = 0; k < 4; k++) drawPart(tr, add(add(A, X, k * L / 2), Y, -0.24), X, Y, Zs, L / 2, 1, 1.9);
  for (let t = 0.25; t < 1.01; t += 0.25) { const p = add(A, add(B, A, -1), t), g = groundAt(p[0], p[2]); if (p[1] - g > 0.2) if (M) drawPart(M.bent, add(p, UPV, -0.38), D, UPV, Zs, 1, Math.max(0.1, p[1] - g - 0.34), 0.8); else for (const sg of [-1, 1]) boxAt([p[0] + Zs[0] * sg * 0.45, (p[1] + g) / 2 - 0.05, p[2] + Zs[2] * sg * 0.45], D, UPV, Zs, 0.05, (p[1] - g) / 2, 0.05, ink(STEEL)); }
  const bp = (a, y, c) => [st.x + D[0] * a + Zs[0] * c, st.hy + y, st.z + D[2] * a + Zs[2] * c]; // the bin at the tail, open to the belt
  if (M) drawPart(M.hopper, bp(0, 0.05, 0), D, UPV, Zs, BIN_R / 2, 1, BIN_R / 2); else { boxAt(bp(-BIN_R, 0.5, 0), D, UPV, Zs, 0.06, 0.5, BIN_R, plank); for (const sg of [-1, 1]) boxAt(bp(0, 0.5, sg * BIN_R), D, UPV, Zs, BIN_R, 0.5, 0.06, plank); }
  if (!b) return;
  if (piles.length) for (const p of [A, B]) putInst(piles[4], add(p, Y, -0.09), Zs, Y, scale(X, -1), 0, 0.4, 0.13, 0.13, DARK); // the drums the belt turns round
  const h = b.load.v / (4 * BIN_R * BIN_R); if (h > 0.004) heapOn(bp(0, 0.02, 0), D, UPV, Zs, BIN_R - 0.08, BIN_R - 0.08, 1.45 * h, b.load);
  if (!b.run) return;
  if (piles.length) for (let n = 0; n < 16; n++) { const t = (S.time * 0.25 + n / 16) % 1, p = add(add(A, X, t * 2 * L), Y, 0.04), k = 0.8 + 0.35 * Math.sin(n * 2.4); putInst(piles[2], p, X, Y, Zs, -0.02, Math.min(L / 9, t * 2 * L, (1 - t) * 2 * L), 0.2 * k, 0.34 * k, hue(b.load)); crumb(add(add(p, Y, 0.17 * k), Zs, 0.12 * Math.sin(n * 5.1)), 0.06 + 0.03 * Math.sin(n * 3.7), CLODS[n * 0.382 % 1 * b.load.v < b.load.r ? 1 : 0][n % 3]); if (n * 7 % 16 < 2 * b.load.g / b.load.v * YDV) for (const e of [-1, 1]) crumb(add(add(add(p, Y, 0.14 * k), Zs, e * 0.13 * k), X, e * 0.14 + 0.1 * Math.sin(n * 2.3)), 0.032, GOLDC); } // gold rides up on it, the more the richer the bin is
  const g = groundAt(B[0], B[2]); for (let n = 0; n < 4; n++) { const t = (S.time * 1.5 + n / 4) % 1; crumb([B[0] + D[0] * (0.2 + 0.3 * t), lerp(B[1], g, t * t), B[2] + D[2] * (0.2 + 0.3 * t) + 0.2 * Math.sin(n * 3.3)], 0.08, DIRTS[n % 3]); }
}
// Things that stand still: the sluice, the pump, the flags, the claim stakes.
function drawPump(p, tint) {
  const ink = c => tint ? c.map((v, k) => lerp(v, tint[k], 0.65)) : c, c = Math.cos(p.yaw), s = Math.sin(p.yaw), g = groundAt(p.x, p.z), D = [c, 0, s], Zs = [-s, 0, c];
  if (!tint && MODELS.plant) drawPart(MODELS.plant.pump, [p.x, g, p.z], D, UPV, Zs, 1); else { boxAt([p.x, g + 0.32, p.z], D, UPV, Zs, 0.45, 0.26, 0.3, ink(YEL)); boxAt([p.x, g + 0.05, p.z], D, UPV, Zs, 0.5, 0.05, 0.36, ink(DARK)); boxAt([p.x - c * 0.15, g + 0.68, p.z - s * 0.15], D, UPV, Zs, 0.18, 0.1, 0.18, ink(DARK)); boxAt([p.x + c * 0.3, g + 0.36, p.z + s * 0.3], D, UPV, Zs, 0.2, 0.2, 0.34, ink(STEEL)); }
  const ox = p.x + c * PUMP_HOSE, oz = p.z + s * PUMP_HOSE, E = [ox, groundAt(ox, oz) + 0.28, oz]; hose([p.x + c * 0.5, g + 0.3, p.z + s * 0.5], E, ink(DARK)); if (tint) return; // it lies along the ground to where it throws the water out
  let deep = 0.03, W = null; for (let x = p.x - PUMP_IN; x <= p.x + PUMP_IN; x += CS) for (let z = p.z - PUMP_IN; z <= p.z + PUMP_IN; z += CS) { const i = nearI(x, z); if (wat[i] > deep && Math.hypot(((i / VZ) | 0) * CS - p.x, (i % VZ) * CS - p.z) <= PUMP_IN) { deep = wat[i]; W = [((i / VZ) | 0) * CS, hgt[i] + 0.06, (i % VZ) * CS]; } }
  if (W) { hose([p.x - c * 0.45, g + 0.3, p.z - s * 0.45], W, DARK); if (piles.length) putInst(piles[5], W, XV, UPV, ZV, 0, 0.13, 0.1, 0.13, STEEL); } // and one down to the deepest water in reach, with a strainer on it
  if (!p.q || !piles.length) return; const i = nearI(ox + c * 0.7, oz + s * 0.7), y = hgt[i] + wat[i]; jet(t => [ox + c * 0.7 * t, E[1] + 0.1 * t - (E[1] + 0.1 - y) * t * t, oz + s * 0.7 * t], 5, n => 0.075 + 0.012 * n);
  for (let k = 0; k < 12; k++) { const t = (S.time * 2.4 + k * 0.618) % 1, q = k * 2.4, r = 0.1 + 0.35 * t; crumb([ox + c * 0.7 + r * Math.cos(q), y + 1.1 * t * (1 - t) * (0.5 + 0.5 * (k * 0.382 % 1)), oz + s * 0.7 + r * Math.sin(q)], 0.02 + 0.02 * (k * 0.27 % 1), k % 2 ? FOAM : WATERC); }
  if (S.mode === 'play' && parts.length < 200 && Math.random() < 0.06) fling([p.x, g + 0.85, p.z], [0.15, 0.6, 0.1], 0.9, SMOKE, -0.2, 0.05, -1);
}
// Dirt in a bed, a bucket or a bin: a mound h high in the middle and half that at its edges, on (c) and hx by hz across, with lumps of what is in it on top.
const MOUND = (u, v) => { const r = Math.hypot(u, v); return Math.max(-0.2, 1 - 0.5 * r - 0.5 * r * r); }; // the shape of dirt poured on one spot: round, steep at the foot
const HEAPED = (u, v) => 0.45 + 0.5 * (1 - u * u) * (1 - v * v), TAILED = (u, v) => HEAPED(u, v) * Math.min(1, 0.06 + 1.9 * (1 + u)); // a load between four walls, and one that runs out at an open tail
const lies = (f, u, v) => { if (u < -1 || u > 1 || v < -1 || v > 1) return -1; const G = f.g, x = Math.min(13.999, (u + 1) * 7), z = Math.min(11.999, (v + 1) * 6), a = x | 0, b = z | 0, s = x - a, t = z - b, i = a * 13 + b; return s + t < 1 ? G[i] + s * (G[i + 13] - G[i]) + t * (G[i + 1] - G[i]) : G[i + 14] + (1 - s) * (G[i + 1] - G[i + 14]) + (1 - t) * (G[i + 13] - G[i + 14]); }; // how high the mesh of a heap stands at u, v, bumps and all: what lies on it neither floats nor sinks
function heapMesh(top0 = HEAPED) { // smooth on top, so a wide heap in the hopper does not show as a board of triangles
  const A = 14, B = 12, y = (a, b) => { const u = a / A * 2 - 1, v = b / B * 2 - 1; return top0(u, v) + 0.05 * Math.sin(5.1 * u + 1.3 * v + 0.7) * Math.cos(4.3 * v - 1.9 * u) + 0.05 * (hash(a, b, 3) - 0.5); }, p = (a, b) => [a / A * 2 - 1, y(a, b), b / B * 2 - 1], P = [], Nn = []; const G = top0.g = new Float32Array((A + 1) * (B + 1)); for (let a = 0; a <= A; a++) for (let b = 0; b <= B; b++) G[a * (B + 1) + b] = y(a, b);
  const top = (a, b) => { P.push(...p(a, b)); Nn.push(...scale(norm([(y(a - 1, b) - y(a + 1, b)) * A / 4, 1, (y(a, b - 1) - y(a, b + 1)) * B / 4]), 2)); };
  for (let a = 0; a < A; a++) for (let b = 0; b < B; b++) for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 0], [1, 1], [0, 1]]) top(a + i, b + j);
  const wall = (p, q) => { const p0 = [p[0], Math.min(0, p[1] - 0.1), p[2]], q0 = [q[0], Math.min(0, q[1] - 0.1), q[2]]; let n = norm(cross(add(q, p, -1), add(p0, p, -1))); if (n[0] * p[0] + n[2] * p[2] < 0) n = scale(n, -1); P.push(...p, ...q, ...p0, ...q, ...q0, ...p0); for (let k = 0; k < 6; k++) Nn.push(...n); };
  for (let a = 0; a < A; a++) for (const b of [0, B]) wall(p(a, b), p(a + 1, b)); for (let b = 0; b < B; b++) for (const a of [0, A]) wall(p(a, b), p(a, b + 1));
  return [P, Nn];
}
const petalMesh = () => { const P = [], N = []; for (let k = 0; k < 5; k++) { const q = (a, r, y) => [Math.cos(a) * r, y, Math.sin(a) * r], a = k * 1.2566, L = q(a - 0.5, 0.72, 0.3), R = q(a + 0.5, 0.72, 0.3), T = q(a, 1.1, 0.38), n = norm([Math.cos(a) * -0.3, 1, Math.sin(a) * -0.3]); P.push(0, 0, 0, ...R, ...L, ...L, ...R, ...T); for (let j = 0; j < 6; j++) N.push(...n); } return [P, N]; }; // five petals in a cup
const cobbleMesh = far => { const [P, N, O] = boulderMesh(far ? [] : [0.17]), Q = []; for (let i = 0; i < P.length; i += 3) Q.push(...scale(norm(add(N.slice(i, i + 3), O.slice(i, i + 3))), 1.2)); return [P, Q]; }; // a loose stone in the grass: the boulder, worn round
const gritMesh = () => { const [P, N] = rockMesh(); return [P, N.map(v => v * 1.2)]; }; // a stone that lies by itself: the shader draws rock on it
const tubeMesh = () => { const [P, N] = logMesh(), side = (v, i) => Math.abs(N[i - i % 3]) < 0.5; return [P.filter(side), N.filter(side)]; }; // a log without its ends, for a jet of water
let piles = [], scrub = [];
function heapOn(c, X, Y, Z, hx, hz, h, L, m = 0, o = 0, tail = false) { // m: the share of it that stands in a mound where it was poured, o along X from the middle. The rest lies level.
  if (!piles.length || piles[0].k > 60 || piles[1].k > 2480) return; const h1 = h * (1 - m), dy = -0.07 * m * hz, V = m * h * hx * hz, R = Math.min(0.98 * hz, Math.cbrt(2.74 * V)), Rx = m && Math.min(0.98 * hx, Math.max(R, 2.74 * V / (R * R))), H = m && 2.05 * V / (R * Rx), y0 = Math.max(0, dy + 0.42 * h1), at = clamp(o, Math.min(hx - Rx, Rx - (tail ? 0.75 : 1) * hx), hx - Rx);
  const top = (u, v) => Math.max(dy + h1 * lies(tail ? TAILED : HEAPED, u, v), m ? y0 + H * lies(MOUND, (u * hx - at) / Rx, v * hz / R) : 0);
  putInst(piles[tail ? 3 : 0], c, X, Y, Z, dy, hx, h1, hz, hue(L)); if (m) putInst(piles[2], add(c, X, at), X, Y, Z, y0, Rx, H, R, hue(L));
  const n = Math.min(60, 5 + 12 * hx * hz);
  for (let k = 0; k < n; k++) { const j = (k / 3) | 0, a = k * 2.4, b = 0.12 * (k % 3), u = clamp(((j * 0.7549 + 0.3) % 1 * 2 - 1) * 0.86 + b * Math.cos(a) / hx, -0.9, 0.9), v = clamp(((j * 0.5698 + 0.1) % 1 * 2 - 1) * 0.86 + b * Math.sin(a) / hz, -0.9, 0.9), y = top(u, v), t = (k * 0.618 + 0.2) % 1 * L.v, r = Math.min(0.13, h * 0.6) * [1.1, 0.7, 0.45][k % 3] * (0.75 + 0.5 * (k * 0.382 % 1)), i = t < L.r ? 1 : t < L.r + L.s ? 2 : 0; if (y > 0) putInst(piles[1], add(add(c, X, u * hx), Z, v * hz), add(scale(X, Math.cos(a)), Z, Math.sin(a)), Y, add(scale(Z, Math.cos(a)), X, -Math.sin(a)), y, 1.15 * r, r * 0.8, r, CLODS[i][k % 3]); } // lumps in small groups, a big one with two smaller beside it
  for (let k = 0, m = Math.min(40, n * (L.g || 0) / L.v * YDV / 15); k < m; k++) { const q = (k * 0.7549 + 0.62) % 1, u = tail && hx > 0.8 ? 1.8 * q ** 1.5 - 0.92 : (q * 2 - 1) * (tail ? 0.58 : 0.88) - (tail ? 0.2 : 0), v = ((k * 0.5698 + 0.47) % 1 * 2 - 1) * 0.88, r = (0.03 + 0.022 * (k * 0.382 % 1)) * (tail ? 1.14 : 1), y = top(u, v); if (y > 0) putInst(piles[1], add(add(c, X, u * hx), Z, v * hz), X, Y, Z, y + 0.042, r, r, r, GOLDC); } // gold shows in a load as it does in the ground, the more the richer the load is. On a long load the steep open end has its share
}
const crumb = (p, r, col) => { const w = col === WATERC || col === FOAM, m = piles[w ? 5 : 1]; if (!m || m.k >= 4100) return; if (w) return putInst(m, p, XV, UPV, ZV, 0, 0.8 * r, 1.2 * r, 0.8 * r, col === FOAM ? [1.3, 1.36, 1.4] : [0.86, 1.12, 1.22]); /* bright, or a drop looks like a marble */ const c = Math.cos(r * 2011), s = Math.sin(r * 2011), d = Math.cos(r * 3307), e = Math.sin(r * 3307); putInst(m, p, [c, 0, s], [-s * e, d, c * e], [-s * d, -e, c * d], 0, 1.15 * r, 0.85 * r, r, col); }; /* each lies its own way, by its size, or they look like cubes in a row */ // a drop of water or a bit of dirt in the air
const putInst = (m, P, X, Y, Z, y, sx, sy, sz, c) => { const o = m.k++ * INST, d = m.data; d[o] = X[0] * sx; d[o + 1] = X[1] * sx; d[o + 2] = X[2] * sx; d[o + 3] = 0; d[o + 4] = Y[0] * sy; d[o + 5] = Y[1] * sy; d[o + 6] = Y[2] * sy; d[o + 7] = 0; d[o + 8] = Z[0] * sz; d[o + 9] = Z[1] * sz; d[o + 10] = Z[2] * sz; d[o + 11] = 0; d[o + 12] = P[0] + Y[0] * y; d[o + 13] = P[1] + Y[1] * y; d[o + 14] = P[2] + Y[2] * y; d[o + 15] = 1; d[o + 16] = c[0]; d[o + 17] = c[1]; d[o + 18] = c[2]; }; // one more of mesh m: at P and y up its own axis
const BARK = [[0.33, 0.24, 0.17], [0.92, 30.89, 0.82]];
function drawForest(B, ax, z) { // what of it is in view
  for (const m of wood) m.k = 0;
  const put = putInst;
  for (const t of TREES) {
    if (t.t > 6) continue; const q = [t.x - cam.t[0], t.y - cam.t[1], t.z - cam.t[2]], u = dot(q, B.up); if (Math.abs(dot(q, B.r)) > ax + 8 || u > z + 8 || u < -z - 10) continue;
    const c = Math.cos(t.a), s = Math.sin(t.a), ct = Math.cos(t.tip), st = Math.sin(t.tip), sway = t.t ? 0 : Math.sin(S.time * 1.3 + t.x * 0.4 + t.z * 0.3) * 0.012, Y = [c * st + sway, ct, s * st], X = [c * ct, -st, s * ct], Z = [-s, 0, c], k = clamp((6 - t.t) / 1.2, 0, 1), h = t.h * k, P = [t.x, t.in ? groundAt(t.x, t.z) : t.y, t.z], g = leaf(t);
    { const w = (0.045 + 0.012 * t.h) * k; put(wood[2], add(P, Y, h * 0.2), Y, X, Z, 0, h * 0.23, w, w, BARK[+t.soft]); }
    if (t.soft) { const bare = clamp(Math.max(2.4 * leafK[1], 1 - 1.25 * (SEASON_LEN - S.t) / 60), 0, 1); if (bare > 0 && wood[2].k < 4100) { const w = 0.045 + 0.012 * t.h, twig = (p, d, l, w) => { const a = norm(cross(d, X)); put(wood[2], add(p, d, l / 2), d, a, cross(a, d), 0, l / 2, w, w, [8.27, 0.21, 0.19]); }; // the leaves go as the snow comes, and the branches show. They are back 48 seconds into the spring
        put(wood[2], add(P, Y, h * 0.62), Y, X, Z, 0, h * 0.24, w * 0.55, w * 0.55, BARK[1]);
        for (let n = 0; n < 8; n++) { const q = n * 2.4 + t.c * 6, e = (t.c * 7 + n * 0.618) % 1, sd = add(scale(X, Math.cos(q)), Z, Math.sin(q)), d = norm(add(sd, Y, 0.9 + 0.6 * e)), p = add(P, Y, h * (0.34 + 0.065 * n)), l = h * (0.34 - 0.026 * n); twig(p, d, l, w * 0.34); for (const s of [1, -1]) twig(add(p, d, l * (0.45 + 0.1 * s)), norm(add(add(d, cross(d, Y), 0.7 * s), Y, 0.25)), l * 0.5, w * 0.2); } }
      if (bare > 0.88 || wood[1].k > 4190) continue; const r = h * 0.21 * (1 - 0.5 * bare); for (let n = 0; n < 6; n++) { const q = n * 1.257, e = (t.c * 7 + n * 0.618) % 1, d = n < 5 ? r * (0.75 + 0.3 * e) : 0, m = r * (n < 5 ? 0.72 + 0.3 * e : 1); put(wood[1], add(add(P, X, d * Math.cos(q)), Z, d * Math.sin(q)), n & 1 ? X : Z, Y, n & 1 ? Z : X, h * (n < 5 ? 0.46 + 0.14 * e : 0.72), m, m * 1.15, m, g.map(v => v * (n < 5 ? 0.86 + 0.16 * e : 1.06))); } } else { const r = h * (0.24 + 0.06 * t.c); put(wood[0], P, X, Y, Z, 0, r, h, r, g); }
  }
}
function drawScrub(B, ax, z) {
  for (const m of scrub) m.k = 0; if (!scrub.length) return; if (SEAT) { const [p, X, l] = SEAT, Z = norm(cross(X, UPV)), Y = cross(Z, X); putInst(scrub[3], p, X, Y, Z, 0, l, 0.17, 0.17, [8.36, 0.27, 0.19]); putInst(scrub[3], p, X, Y, Z, 0, l + 0.012, 0.14, 0.14, [8.68, 0.54, 0.36]); } const [f, w] = leafK, far = z > 18 /* from here on a quarter of the corners will do */, snow = (c, k) => c.map(v => lerp(v, 0.88, w * k)), G0 = [lerp(0.46, 0.60, f), lerp(0.57, 0.53, f), lerp(0.24, 0.33, f)];
  for (const t of SCRUB) {
    const dx = t.x - cam.t[0], dz = t.z - cam.t[2]; if (Math.abs(dx * B.r[0] + dz * B.r[2]) > ax + 1) continue; const i = t.i, y = i < 0 ? t.y : hgt[i], u = dx * B.up[0] + (y - cam.t[1]) * B.up[1] + dz * B.up[2]; if (Math.abs(u) > z + 1) continue;
    if (t.off || i >= 0 && ((base[i] < orig[i] - 0.05 || fill[i] > 0.08) && !(lawn[i] && torn[i] < 60 && t.k < 2) || wat[i] > 0.03 && !t.r || (t.k !== 3 || t.r) && gsurf[i] > 1.5)) continue; const up = i < 0 ? 1 : 1 - trod[i] / 45 - torn[i] / 160 - Math.max(0, blot[i] - 42000) / 9000; if (up < 0.15 && t.k !== 3 || i >= 0 && underPlant(t.x, t.z)) continue; // where gold shows, the grass does not hide it
    if (t.r) for (const v of VEHS) { const c = Math.cos(v.yaw), s = Math.sin(v.yaw), a = t.x - v.x, b = t.z - v.z, e = b * c - a * s, w = v.hw + 0.5 * t.r - Math.abs(e); if (w > 0 && !v.float && Math.abs(a * c + b * s) < v.hl + t.r) { const k = 0.3 * w * (e < 0 ? -1 : 1); t.x = clamp(t.x - s * k, 0.5, LX - 0.5); t.z = clamp(t.z + c * k, 0.5, LZ - 0.5); t.i = nearI(t.x, t.z); } } // the stones at the falls roll out from under a machine
    const c = Math.cos(t.a), s = Math.sin(t.a), X = [c, 0, s], Z = [-s, 0, c], P = [t.x, y, t.z], L = 0.86 + 0.28 * t.c; if (scrub.some(m => m.k > 4190)) return;
    if (t.k > 3 && VEHS.some(v => { const a = t.x - v.x, b = t.z - v.z, c = Math.cos(v.yaw), s = Math.sin(v.yaw); return !v.float && Math.abs(a * c + b * s) < v.hl + 0.5 && Math.abs(b * c - a * s) < v.hw + 0.5; })) { t.k = 0; if (S.mode === 'play') for (let n = 0; n < 7; n++) fling([t.x + rand(-0.6, 0.6), y + 0.15, t.z + rand(-0.6, 0.6)], [rand(-1.2, 1.2), rand(1, 2.4), rand(-1.2, 1.2)], rand(0.5, 0.9), BARK[0], 9, 0.07); } // a machine on top of it breaks it up
    if (t.k > 3) { const r = 0.13 + 0.07 * t.c, up2 = t.k === 5, len = up2 ? 0.16 + 0.12 * t.c : 0.7 + 0.5 * t.c, end = e => i < 0 ? y : groundAt(t.x + e * len * X[0], t.z + e * len * X[2]), g1 = up2 ? 0 : end(1), g2 = up2 ? 0 : end(-1), A = up2 ? UPV : norm([X[0], (g1 - g2) / (2 * len), X[2]]), C = up2 ? Z : norm(cross(A, UPV)), B2 = up2 ? X : cross(C, A) /* a log lies along the slope */, at = [t.x, up2 ? y + len * 0.8 : Math.max(y, (g1 + g2) / 2) + 0.8 * r, t.z], R2 = up2 ? r * 1.4 : r; putInst(scrub[3], at, A, B2, C, 0, len, R2, R2, [8 + 0.36 * L, 0.27 * L, 0.19 * L]); putInst(scrub[3], at, A, B2, C, 0, len + 0.012, R2 * 0.82, R2 * 0.82, [8.68, 0.54, 0.36]); continue; }
    if (t.k === 3) { const r = t.r || 0.1 + 0.22 * t.c * t.s; putInst(scrub[far ? 8 : 4], P, X, UPV, Z, r * 0.25, r * 1.2, r * 0.75, r, (t.a * 5 % 1 < 0.35 ? GRAVELS : ROCKS)[(t.a * 3 | 0) % 3].map((v, a) => v * (1.12 + 0.2 * t.c) * [0.96, 1, 1.03][a] + (a ? 0 : 8))); continue; }
    if (t.k === 2) { const r = 0.27 * t.s, g = [lerp(0.27, 0.47, f) * L, lerp(0.40, 0.21, f) * L, lerp(0.17, 0.14, f) * L]; for (let n = 0; n < 6; n++) { const q = t.a + n * 1.257, d = n < 5 ? r * 1.15 : 0, m = r * (n < 5 ? 0.7 + 0.35 * ((t.c * 7 + n * 0.618) % 1) : 1.1); putInst(scrub[far ? 7 : 2], [t.x + Math.cos(q) * d, y, t.z + Math.sin(q) * d], n & 1 ? X : Z, UPV, n & 1 ? Z : X, (n < 5 ? 0.55 * m : 1.15 * r) * up, m, m * 0.95 * up, m, g.map(v => v * (0.84 + 0.05 * n))); } continue; }
    const e = Math.sin(S.time * 1.7 + t.x * 0.5 + t.z * 0.35) * 0.1, h = 0.42 * t.s * up, r = 0.3 * t.s * (1.4 - 0.4 * up), sunk = w * (0.25 + t.c); if (sunk < 0.88) putInst(scrub[far ? 6 : 0], P, X, [e, 1, e * 0.6], Z, -sunk * h, r, h, r, /* the snow buries the low ones, and of the rest only the tips stand out */ snow(G0.map(v => v * L), 0.6));
    if (t.k === 1 && f < 0.3 && up > 0.6) for (let n = 0; n < 3; n++) { const q = t.a + n * 2.1; const hh = h * (0.9 + 0.12 * n), o = [t.x + Math.cos(q) * 0.13, y + hh, t.z + Math.sin(q) * 0.13], U = norm([0.35 * Math.cos(q), 1, 0.35 * Math.sin(q)]), A = norm(cross(U, Z)); putInst(scrub[5], o, A, U, cross(A, U), 0, 0.075, 0.075, 0.075, t.c < 0.5 ? [0.62, 0.5, 0.85] : [0.93, 0.92, 0.9]); if (!far) putInst(scrub[1], o, X, U, Z, 0.012, 0.018, 0.018, 0.018, t.c < 0.5 ? [0.92, 0.9, 0.95] : [0.55, 0.62, 0.3]); }
  }
}
// The grade that a dozer or a scraper holds, for its picture. at(a, b): the point of it a metres ahead and b to the side, and how far the ground stands above it there.
function grade(v) { const lv = v.gk === 1, ox = lv ? v.x : v.gx, oz = lv ? v.z : v.gz, yaw = lv ? v.yaw : v.ga, cy = Math.cos(yaw), sy = Math.sin(yaw); return { len: lv ? 9 : 15, hb: v.hw + 0.35, f: lv ? v.hl + FACE : Math.max(0, upGrade(v, v.x, v.z) - 6), at: (a, b) => { const x = ox + cy * a - sy * b, z = oz + sy * a + cy * b, y = gradeAt(v, x, z); return [[x, y, z], groundAt(x, z) - y]; } }; }
function drawWorld() {
  frost(SL, washing); drawPlant(); for (const b of BELTS) if (b.on) { frost(b, b.run); drawBelt(b.st || (b.st = beltSite(b.x, b.z, b.yaw)), null, b); } for (const p of PUMPS) if (p.on) { frost(p, p.q); drawPump(p); } laid = 0;
  if (PL.placing && PL.placing.st) FIX[PL.placing.k].draw(PL.placing.st, PL.placing.st.ok ? [0.35, 0.95, 0.45] : [0.95, 0.3, 0.25]);
  for (const f of S.flags) { const y = groundAt(f.x, f.z); flat([f.x, y + 0.6, f.z], 0.025, 0.6, 0.025, WOOD); const c = flagRGB(rankOf(f)), w = n => 0.035 * n * Math.sin(S.time * 4.2 - 1.1 * n + f.x * 1.7), g = n => [f.x + 0.02 + 0.095 * n + w(n), y + 1.06 - 0.008 * n * n, f.z + 0.02 + 0.095 * n - w(n)]; for (let n = 0; n < 3; n++) cloth(g(n), g(n + 1), UPV, 0.12 - 0.028 * n, c); } // a pennant in the wind
  for (const b of BOOMS) { hoop(b.x, b.z, b.r, Math.round(5 * b.r), JOBW[1], 1.8); const y = groundAt(b.x, b.z); for (const [a, c] of [[-0.08, 0], [0.08, 0], [0, 0.13]]) flat([b.x + a, y + 0.16, b.z + c], 0.06, 0.17, 0.06, [0.71, 0.2, 0.15]); flat([b.x + 0.12, y + 0.3 + 0.05 * b.t, b.z], 0.012, 0.05 * b.t + 0.02, 0.012, WOOD); }
  const mr = clamp(0.045 + 0.006 * cam.zoom, 0.065, 0.15), MX = camBasis().r, MZ = [-MX[2], 0, MX[0]], mark = (a, b, c) => { const i = nearI(a, b), put = (x, z) => boxAt([a, hgt[i] + Math.max(0, wat[i]) + 0.03, b], MX, UPV, MZ, x * mr, 0.02, z * mr, JOBW[c]); if (c === 2) put(1, 1); else if (!c) put(0.55, 0.55); else { put(1.45, 0.5); if (c < 0) put(0.5, 1.7); } }; // a minus where ground has to go, a plus where dirt has to come and a dot where it is right: the colors alone are lost on many eyes
  if (S.job && S.mode === 'play' && jobFar(S.job) < 22) { const j = S.job, J = JOBS[j.k]; for (let a = j.x0; a <= j.x1; a += 0.5) for (let b = j.z0; b <= j.z1; b += 0.5) mark(a, b, J.is(nearI(a, b), j)); } // a mark each half metre, red to cut, blue to fill, yellow to pack, green where it is right
  if (S.mode === 'play' && PL.veh && PL.veh.gk && PL.veh.kind !== 'ex' && PL.veh.kind !== 'drag') { // the grade a dozer or a scraper holds: two rails and a rung each three metres, ahead of the machine or up the ramp. Red, on the ground: dirt to cut. Blue, on posts at the finished height: dirt to fill. Green: on grade
    const G = grade(PL.veh), w = 0.55 * mr, on = (a, b) => { const [p, d] = G.at(a, b); return [[p[0], p[1] + Math.max(0, d) + 0.04, p[2]], d < -0.04 ? -1 : d > 0.04 ? 1 : 0, d]; }, bar = (a, b, a2, b2) => { const [p, k] = on(a, b); beam(p, on(a2, b2)[0], w, JOBW[k]); };
    for (const b of [-G.hb, G.hb]) for (let a = G.f, n = 0; a < G.f + G.len; a += 0.5, n++) { bar(a, b, a + 0.4, b); const [p, k, d] = on(a, b); if (k < 0 && n % 3 === 0) beam(p, [p[0], p[1] + d, p[2]], 0.6 * w, JOBW[k]); }
    for (let a = G.f + 3; a <= G.f + G.len; a += 3) for (let b = -G.hb; b < G.hb - 0.01; b += G.hb / 2) bar(a, b, a, b + G.hb / 2);
  }
  if (S.mode === 'play' && PL.veh && PL.veh.gk && (PL.veh.kind === 'ex' || PL.veh.kind === 'drag')) { // the floor an excavator holds: marks round the bucket, red where there is ground to come off, green where it is down to the floor, blue where it lies under
    const v = PL.veh, t = v.kind === 'drag' ? [v.px, 0, v.pz] : exFrame(v).tip, x0 = Math.round(t[0] * 2) / 2, z0 = Math.round(t[2] * 2) / 2; for (let a = -2.5; a <= 2.5; a += 0.5) for (let b = -2.5; b <= 2.5; b += 0.5) if (a * a + b * b < 6.5 && Math.min(x0 + a, z0 + b) > 0 && x0 + a < LX && z0 + b < LZ) { const d = groundAt(x0 + a, z0 + b) - v.gy; mark(x0 + a, z0 + b, d > 0.08 ? 1 : d < -0.08 ? -1 : 0); } }
  for (const j of [S.job, S.built.find(b => b.k === 'rail')]) if (j) { const [x, z] = signAt(j), y = groundAt(x, z) - 1.6 * VEHS.reduce((m, v) => Math.max(m, overPost(v, [x, 0, z])), 0); /* it gives way under a machine, and stands up again */ for (const a of [-0.45, 0.45]) flat([x + a, y + 0.6, z], 0.05, 0.6, 0.05, WOOD); flat([x, y + 1.25, z], 0.62, 0.32, 0.04, [0.93, 0.88, 0.76]); flat([x, y + 1.42, z + 0.005], 0.5, 0.05, 0.045, [0.55, 0.2, 0.14]); flat([x, y + 1.22, z + 0.005], 0.42, 0.03, 0.045, [0.3, 0.26, 0.2]); flat([x, y + 1.1, z + 0.005], 0.42, 0.03, 0.045, [0.3, 0.26, 0.2]);
    for (const [a, b] of [[j.x0, j.z0], [j.x1, j.z0], [j.x0, j.z1], [j.x1, j.z1]]) { const h = Math.max(groundAt(a, b), j.y); flat([a, h + 0.3, b], 0.05, 0.3, 0.05, WOOD); flat([a, h + 0.56, b], 0.07, 0.07, 0.07, [0.85, 0.3, 0.2]); } } // the sign of the county job, and stakes at its corners
  for (const p of parts) if (!(p.land < 0)) crumb(p.p, 1.2 * p.size, p.col);
  for (const [x, z] of POSTS) { flat([x, groundAt(x, z) + 0.45, z], 0.05, 0.45, 0.05, WOOD); const w = 0.7 + 0.45 * Math.sin(S.time * 1.9 + x * 0.5 + z * 0.4), y = groundAt(x, z) + 0.78; let p = [x, y, z]; for (let k = 0; k < 2; k++) { const a = w + k * 0.7 * Math.sin(S.time * 4.1 + x + z), d = [Math.cos(a), -0.12 - 0.2 * k, Math.sin(a)], q = add(p, d, 0.2); boxAt(scale(add(p, q), 0.5), d, UPV, [-d[2], 0, d[0]], 0.105, 0.09 - 0.015 * k, 0.012, [0.85, 0.3, 0.2]); p = q; } } // the stakes, where held ground meets ground that is not
  for (const [x, z] of PEGS) { flat([x, groundAt(x, z) + 0.22, z], 0.04, 0.22, 0.04, WOOD); flat([x, groundAt(x, z) + 0.46, z], 0.055, 0.05, 0.055, [0.30, 0.58, 0.86]); } // the corner pegs of the parcels for sale: blue, for yellow is the color of gold
}
let hudT = 0, CARDS = []; // CARDS: where the panels and messages stand on the screen
const LAMPS = new Float32Array(48); let lampN = 0; // the lamps lit now, four numbers each: x, y, z and the way it points
const MUD = { k: 0, x: -99, z: 0 }, PLUME = { k: 0, t: 0, x: 0, z: 0 }; // the silt under the sluice: how far down the creek it has gone, 0 to 1, and where it starts
const WAKE = new WeakMap(); // how hard each machine stirs the water it stands in
const SUNC = [[0.78, 0.71, 0.56], [0.75, 0.75, 0.62], [0.93, 0.70, 0.43], [0.76, 0.74, 0.68]]; // the colour of the sun: summer, clear in spring, golden in the fall, pale over snow. uFair: a season opens under a clear sky, and the clouds come in its first minute
function gloom(p) { const [fall, snow] = leafK, spr = clamp(1 - (SEASON_LEN - S.t) / 60, 0, 1); gl.uniform3f(U(p, 'uSun'), ...[0, 1, 2].map(k => lerp(lerp(lerp(SUNC[0][k], SUNC[1][k], spr), SUNC[2][k], fall), SUNC[3][k], snow) * 0.775 / SUN[1])); gl.uniform3fv(U(p, 'uSunD'), SUN); gl.uniform4fv(U(p, 'uRest'), atRest()); gl.uniform1f(U(p, 'uFair'), spr); gl.uniform1f(U(p, 'uGloom'), stormK()); gl.uniform2f(U(p, 'uCl'), S.time * 0.024, S.time * 0.009); gl.uniform1i(U(p, 'uLamps'), lampN); gl.uniform1i(U(p, 'uNoi'), 3); gl.uniform4fv(U(p, 'uLamp'), LAMPS); }
const egg = (P, X, Y, Z, sx, sy, sz, c) => putInst(piles[5], P, X, Y, Z, 0, sx, sy, sz, c); // a round body, for whatever is alive
function drawBirds() { // a flight of birds crosses the valley now and then: a loose few in summer, a wedge of geese in the fall. None fly in a storm. Every screen reckons the same ones from the clock
  if (stormK() > 0.05) return; const n = Math.floor(S.time / 47), t = S.time - 47 * n - 22, fall = leafK[0] > 0.3; if (Math.abs(t) > 14 || !fall && n % 2) return;
  const a = fall ? 1.9 + 0.5 * hash(n, 3, 1) : 6.283 * hash(n, 1, 1), c = Math.cos(a), s = Math.sin(a), x0 = LX / 2 + 60 * (hash(n, 2, 1) - 0.5) + c * t * 7, z0 = LZ / 2 + 24 * (hash(n, 4, 1) - 0.5) + s * t * 7, f = [c, 0, s], sd = [-s, 0, c], G = fall ? [0.42, 0.37, 0.31] : [0.25, 0.26, 0.33];
  for (let k = 0; k < (fall ? 9 : 4); k++) {
    const w = (k + 1) >> 1, e = k & 1 ? 1 : -1, back = fall ? -1.25 * w : 3 * (hash(k, n, 5) - 0.5) + Math.sin(S.time * 0.7 + k), side = fall ? 1.15 * w * e : 5 * (hash(k, n, 6) - 0.5), P = [x0 + c * back - s * side, 9 + 0.3 * Math.sin(S.time * 1.3 + k), z0 + s * back + c * side], q = S.time * (fall ? 7 : 10) + k * 1.3, flap = 0.65 * Math.sin(q) * (fall || Math.sin(S.time * 0.9 + k) > -0.2 ? 1 : 0.1) + 0.1;
    egg(P, f, UPV, sd, 0.3, 0.08, 0.085, G); egg(add(P, f, fall ? 0.36 : 0.27), f, UPV, sd, fall ? 0.2 : 0.09, 0.04, 0.045, fall ? [0.12, 0.12, 0.13] : G); if (fall) { egg(add(add(P, f, 0.47), UPV, 0.012), f, UPV, sd, 0.045, 0.035, 0.05, [0.9, 0.89, 0.85]); egg(add(P, f, -0.23), f, UPV, sd, 0.09, 0.05, 0.075, [0.88, 0.87, 0.83]); } else egg(add(P, f, 0.38), f, UPV, sd, 0.07, 0.018, 0.02, [0.42, 0.4, 0.36]); egg(add(P, f, -0.33), f, UPV, sd, 0.14, 0.015, 0.08, [0.13, 0.13, 0.15]);
    for (const b of [-1, 1]) { const W1 = [sd[0] * b * Math.cos(flap), Math.sin(flap), sd[2] * b * Math.cos(flap)]; const N = norm(cross(f, W1)), tip = norm(add(W1, f, -0.45)); egg(add(add(P, W1, 0.3), f, 0.04), f, N, W1, 0.15, 0.022, 0.34, G); egg(add(add(P, W1, 0.62), f, -0.03), norm(cross(N, tip)), N, tip, 0.1, 0.018, 0.33, [0.13, 0.13, 0.15]); }
  }
}
const MIST = '232,242,248';
function drawSpray() { // drops thrown up where the water of a falls comes down: five to each half metre of its foot, each on an arc of its own
  if (snowK() > 0.5 || cam.zoom > 18 || !piles.length) return; const h = n => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); }, top = i => hgt[i] + wat[i];
  for (const f of FALLS) if (Math.hypot(f - cam.t[0], creekZ(f) - cam.t[2]) < 26) for (let n = 0; n < 9; n++) {
    const z = creekZ(f) + (n - 4) * 0.4; let i = nearI(f + 1.5, z), k = 0; while (k < 14 && !(wat[i] > 0.01 && top(i + 3 * VZ) - top(i) > 0.45 && wat[i + 3 * VZ] > 5e-4)) { i -= VZ; k++; } if (k > 13) continue;
    for (let m = 0; m < 5; m++) { const s = n * 5 + m, c = S.time * (1.9 + 0.5 * h(s)) + h(s + 0.3), q = s + 0.71 * (Math.floor(c) % 97), t = (c % 1) * 0.42, u = 1.3 + 1.5 * h(q + 0.1), r = 0.014 + 0.022 * h(q + 0.6); if (u * t < 4.9 * t * t || piles[5].k > 4000) continue; putInst(piles[5], [((i / VZ) | 0) * CS - 0.05 - (0.2 + 1.1 * h(q + 0.2)) * t, top(i) + u * t - 4.9 * t * t, (i % VZ) * CS + 0.4 * (h(q + 0.4) - 0.5) + (h(q + 0.5) - 0.5) * 1.6 * t], XV, UPV, ZV, 0, r, r * 1.6, r, [1.5, 1.6, 1.68]); }
    if (S.mode === 'play' && parts.length < 200 && Math.random() < 0.02) fling([((i / VZ) | 0) * CS - 0.1, top(i) + 0.1, z], [rand(-0.5, -0.1), rand(0.2, 0.5), rand(-0.2, 0.2)], rand(0.8, 1.5), MIST, -0.1, 0.13, -1);
  }
}
function drawDucks() { // three on each pond dug for the county: they paddle about where the water carries them, and sit where it has gone
  for (const [x, z] of S.ducks) for (let k = 0; k < 3; k++) {
    const t = S.time * (0.16 + 0.03 * k) + k * 2.1, r = 1.2 + 0.4 * Math.sin(t * 1.7 + k), X = x + r * Math.cos(t), Z = z + r * Math.sin(t * 0.8 + k), a = Math.atan2(Math.cos(t * 0.8 + k) * 0.8, -Math.sin(t)), i = nearI(X, Z), dab = wat[i] > 0.15 && Math.sin(S.time * 0.5 + k * 2.4) > 0.93, y = hgt[i] + Math.max(0.06, wat[i]) + 0.02 * Math.sin(S.time * 2 + k);
    const f = [Math.cos(a), 0, Math.sin(a)], s = [-f[2], 0, f[0]], at = (b, h) => [X + f[0] * b, y + h, Z + f[2] * b], C = k ? [0.55, 0.43, 0.3] : [0.72, 0.7, 0.66], hd = k ? [0.5, 0.38, 0.25] : [0.1, 0.36, 0.2]; // a drake and two ducks
    egg(at(0, 0.05), f, UPV, s, 0.21, 0.1, 0.12, C); egg(at(-0.19, 0.1), f, UPV, s, 0.09, 0.03, 0.06, k ? C : [0.15, 0.14, 0.14]); if (dab) continue; // its head is under the water
    egg(at(0.13, 0.16), f, UPV, s, 0.045, 0.1, 0.045, hd); egg(at(0.16, 0.25), f, UPV, s, 0.075, 0.06, 0.06, hd); boxAt(at(0.25, 0.24), f, UPV, s, 0.04, 0.015, 0.03, [0.9, 0.6, 0.15]);
  }
}
const HOUSE = { 'assay office': [[0.86, 0.82, 0.72], [0.22, 0.36, 0.3]], store: [[0.62, 0.34, 0.24], [0.88, 0.82, 0.68]], schoolhouse: [[0.66, 0.2, 0.16], [0.92, 0.9, 0.84]], house: [[0.6, 0.46, 0.3], [0.88, 0.84, 0.74]] }, SHINGLE = [8.42, 20.33, 0.27], STONEC = [0.5, 0.49, 0.47];
const cloth = (p, q, W, w, c) => { const d = add(q, p, -1), l = Math.hypot(...d), Y = scale(d, 1 / l); boxAt(scale(add(p, q), 0.5), W, Y, cross(W, Y), w, l / 2 + 0.008, 0.012, c); }; // a strip of a flag or a sheet from p to q, w to each side
function horse(P, s, f) { // saddled, tied to a rail, and it nods and switches its tail. P(l, u, d): a point l forward, u up and d to the side of the middle of its feet
  const C = [0.40, 0.23, 0.13], D = [0.11, 0.09, 0.09], L = [0.46, 0.27, 0.15], t = S.time, nod = 0.07 * Math.sin(t * 0.8) + 0.1 * Math.max(0, Math.sin(t * 0.37) - 0.8) * Math.sin(t * 9), tail = 0.16 * Math.sin(t * 1.7) * (0.3 + 0.7 * Math.max(0, Math.sin(t * 0.41))), e = (l, u, d, a, b, c, col) => egg(P(l, u, d), f, UPV, s, a, b, c, col), limb = (a, b, r, w, col) => { const n = norm(add(b, a, -1)); egg(scale(add(a, b), 0.5), n, norm(cross(s, n)), s, 0.5 * Math.hypot(...add(b, a, -1)) + 0.5 * r, r, w, col); };
  for (const l of [-0.55, 0.48]) for (const d of [-0.15, 0.15]) { const rest = l < 0 && d > 0 ? 0.08 : 0, k = P(l + (l < 0 ? -0.07 : 0.02), 0.5, d), h = P(l + rest, 0.1 + rest / 2, d); beam(P(l, 0.95, d), k, 0.08, C); beam(k, h, 0.05, D); boxAt(P(l + rest + 0.02, 0.05 + rest / 3, d), f, UPV, s, 0.075, 0.05, 0.06, [0.2, 0.17, 0.15]); }
  e(-0.03, 1.12, 0, 0.72, 0.31, 0.27, C); e(0.42, 1.14, 0, 0.35, 0.35, 0.26, C); e(-0.48, 1.18, 0, 0.36, 0.34, 0.29, C); limb(P(-0.8, 1.32, 0), P(-0.92, 0.55, tail), 0.09, 0.08, D);
  const a = P(0.58, 1.28, 0), b = P(1.0, 1.82 + nod, 0), m = P(1.32, 1.5 + 1.4 * nod, 0); limb(a, b, 0.17, 0.11, C); limb(b, m, 0.12, 0.09, C); egg(m, f, UPV, s, 0.09, 0.08, 0.075, D); for (let n = 0; n < 6; n++) { const q = add(a, add(b, a, -1), n / 5); boxAt(add(add(q, f, -0.13), UPV, 0.08), f, UPV, s, 0.07, 0.09, 0.03, D); } for (const d of [-0.07, 0.07]) egg(P(0.97, 1.98 + nod, d), f, UPV, s, 0.035, 0.09, 0.03, C); // neck, head, mane and ears
  e(0.02, 1.23, 0, 0.36, 0.24, 0.285, [0.55, 0.20, 0.17]); e(0.03, 1.42, 0, 0.27, 0.08, 0.2, L); e(-0.2, 1.5, 0, 0.07, 0.09, 0.17, L); e(0.25, 1.52, 0, 0.045, 0.09, 0.045, L); for (const d of [-1, 1]) { beam(P(0.05, 1.38, 0.24 * d), P(0.06, 0.82, 0.32 * d), 0.022, L); boxAt(P(0.06, 0.78, 0.33 * d), f, UPV, s, 0.07, 0.02, 0.05, D); } // blanket, saddle and stirrups
  beam(add(m, UPV, -0.03), P(1.31, 0.86, 0.12), 0.013, [0.75, 0.68, 0.52]);
}
function drawTown() { // what the county has built. A building goes up in BUILD_T seconds: walls, then roof, then front
  for (const b of S.built) {
    if (b.k === 'pond') drawCows(b); else if (b.k === 'road' || b.k === 'bank') drawWorks(b); if (!b.hl) continue; const q = clamp((S.time - b.at) / BUILD_T, 0, 1), [W0, T] = HOUSE[b.b] || HOUSE.house, W = [W0[0], W0[1] + 10, W0[2]], X = [Math.cos(b.yaw), 0, Math.sin(b.yaw)], F = [-X[2] * b.s, 0, X[0] * b.s], { hl, hw } = b, H = 2.5 * Math.min(1, q / 0.55), lit = stormK() > 0.05 ? [2.2, 1.8, 1] : GLASS;
    const at = (a, h, d) => [b.x + X[0] * a + F[0] * d, b.y + h, b.z + X[2] * a + F[2] * d], bx = (a, h, d, ha, hh, hd, c) => boxAt(at(a, h, d), X, UPV, F, ha, hh, hd, c), wh = c => [c[0] + 8, c[1], c[2]]; // wh: snow lies on it in winter
    bx(0, -0.55, 0, hl + 0.08, 0.7, hw + 0.08, STONEC); bx(0, 0.15 + H / 2, 0, hl, H / 2, hw, W); for (const a of [-hl, hl]) for (const d of [-hw, hw]) bx(a, 0.15 + H / 2, d, 0.09, H / 2, 0.09, T); // footing, walls, corner boards
    if (q < 0.55) continue; const top = 0.15 + H, shop = b.b === 'store' || b.b === 'assay office', rise = hw * (shop ? 0.4 : 0.75);
    const roof = (a, y, L, w, up, o, c) => { const run = w + o, dy = up * run / w, t = 0.23 * o; for (const e of [-1, 1]) boxAt(at(a, y + up - dy / 2 + 0.86 * t, e * run / 2), X, norm([F[0] * e * up, w, F[2] * e * up]), norm([F[0] * e * run, -dy, F[2] * e * run]), L, t, Math.hypot(run, dy) / 2, SHINGLE); bx(a, y + up + 1.7 * t, 0, L + 0.02, 0.6 * t, 1.4 * t, wh(T)); // two slopes, a board along the ridge
      for (let k = 0; k < 6; k++) bx(a, y + (k + 0.5) * up / 6, 0, Math.max(0, L - o - 0.01), up / 12, w * (1 - (k + 1) / 6), c); }; // and the gables, that go up as the roof does
    roof(0, top, (hl + 0.3) * clamp((q - 0.5) * 4, 0, 1), hw, rise, 0.3, W);
    if (q < 0.8) continue; const f = hw + 0.03;
    bx(0, 1.15, f, 0.52, 1, 0.04, T); bx(0, 1.1, f + 0.03, 0.42, 0.92, 0.04, shop ? [0.46, 50.3, 0.17] : [0.22, 50.4, 0.38]); bx(0.28, 1.05, f + 0.08, 0.04, 0.04, 0.03, GOLDC); // the door
    const win = (a, d, side) => { const c = side ? at(a, 1.5, d) : at(a, 1.5, d), A = side ? F : X, B2 = side ? X : F; boxAt(c, A, UPV, B2, 0.46, 0.52, 0.04, T); boxAt(c, A, UPV, B2, 0.37, 0.43, 0.06, lit); boxAt(c, A, UPV, B2, 0.03, 0.43, 0.075, T); boxAt(c, A, UPV, B2, 0.37, 0.03, 0.075, T); };
    for (const a of [-1, 1]) { win(a * hl * 0.6, f, 0); win(a * hl * 0.6, -f, 0); win(a * (hl + 0.03), 0, 1); }
    if (shop) { // a false front with the name on it, and a porch
      bx(0, top + 0.55, f + 0.05, hl + 0.15, 0.75, 0.07, W); bx(0, top + 1.33, f + 0.07, hl + 0.25, 0.07, 0.14, wh(T)); bx(0, top + 0.62, f + 0.14, hl * 0.72, 0.32, 0.03, T);
      bx(0, 0.05, f + 0.6, hl, 0.1, 0.6, [0.56, 50.44, 0.31]); for (const a of [-hl + 0.12, -hl * 0.36, hl * 0.36, hl - 0.12]) bx(a, 1.2, f + 1.1, 0.06, 1.1, 0.06, T); bx(0, 2.3, f + 0.62, hl + 0.1, 0.06, 0.68, SHINGLE);
    } else { bx(-hl * 0.55, top + rise * 0.9, -hw * 0.35, 0.24, rise * 0.75, 0.24, [0.56, 40.29, 0.22]); bx(-hl * 0.55, top + rise * 1.65 + 0.04, -hw * 0.35, 0.29, 0.05, 0.29, wh(STONEC)); bx(0, 0.02, f + 0.4, 0.8, 0.1, 0.4, wh(STONEC)); } // a chimney and a step
    if (lit !== GLASS) for (const a of [-1, 1]) for (const [p, n] of [[at(a * (hl + 0.13), 1.5, 0), scale(X, a)], [at(a * hl * 0.6, 1.5, f + 0.1), F]].slice(0, shop ? 1 : 2)) GLOWS.push([p, Math.atan2(n[2], n[0]), 1.3]); // lamplight in the windows
    if (q === 1) { // what people leave about
      const PLK = [0.56, 50.44, 0.31], gy = groundAt(...[at(0, 0, f + 1.6)].map(p => [p[0], p[2]])[0]) - b.y, wind = n => 0.07 * Math.sin(S.time * 2.1 + n * 1.3) + 0.05 * Math.sin(S.time * 3.7 + n);
      if (b.b === 'store') { for (const [a, h, r] of [[-hl + 0.5, 0.43, 0.28], [-hl + 1.08, 0.38, 0.23], [-hl + 0.55, 0.9, 0.2]]) bx(a, h, f + 0.4, r, r, r, PLK); for (const [a, h, d] of [[hl - 0.5, 0.28, 0.35], [hl - 0.95, 0.28, 0.4], [hl - 0.7, 0.5, 0.36]]) egg(at(a, h, f + d), X, UPV, F, 0.25, 0.14, 0.18, [0.78, 0.68, 0.48]); } // crates and sacks of flour
      else if (b.b === 'assay office') { horse((l, u, d) => at(0.85 + d, gy + u, f + 3.05 - l), X, scale(F, -1)); for (const a of [-1.5, 0, 1.5]) bx(a, gy + 0.45, f + 1.75, 0.05, 0.45, 0.05, PLK); bx(0, gy + 0.84, f + 1.75, 1.7, 0.045, 0.045, PLK); for (const [a, r] of [[hl - 0.5, 0.26], [hl - 1.05, 0.2]]) bx(a, 0.15 + r, f + 0.4, r, r, r, PLK); } // a rail to tie a horse to, and boxes of samples
      else if (b.b === 'schoolhouse') { const a = hl + 0.5, y = groundAt(at(a, 0, f)[0], at(a, 0, f)[2]) - b.y; bx(a, y + 2.3, f, 0.045, 2.3, 0.045, T); egg(at(a, y + 4.65, f), X, UPV, F, 0.08, 0.08, 0.08, GOLDC); const g = n => at(a + 0.045 + n * 0.19, y + 4.1 - 0.012 * n * n, f + wind(-n) * n * 0.6); for (let n = 0; n < 6; n++) cloth(g(n), g(n + 1), UPV, 0.32, n < 2 ? [0.24, 0.32, 0.55] : [0.92, 0.88, 0.78]);
        const sa = -hl - 1.3, sy = groundAt(at(sa, 0, 0)[0], at(sa, 0, 0)[2]) - b.y, w = 0.16 * Math.sin(S.time * 2.1) * (0.6 + 0.4 * Math.sin(S.time * 0.23)), se = d => at(sa + 1.65 * Math.sin(w), sy + 2.1 - 1.65 * Math.cos(w), d); for (const d of [-0.95, 0.95]) for (const e of [-0.55, 0.55]) beam(at(sa + e, sy, d), at(sa, sy + 2.15, d), 0.05, PLK, UPV); beam(at(sa, sy + 2.1, -1.1), at(sa, sy + 2.1, 1.1), 0.055, PLK); for (const d of [-0.26, 0.26]) beam(at(sa, sy + 2.1, d), se(d), 0.014, [0.75, 0.68, 0.52]); beam(se(-0.34), se(0.34), 0.035, PLK); boxAt(se(0), X, UPV, F, 0.13, 0.025, 0.33, PLK); } // a flag, and a swing in the yard
      else { const a0 = 1.15, a1 = hl + 0.1, d0 = f + 0.45, d1 = f + 2.1, ga = groundAt(at(1.8, 0, f + 1.3)[0], at(1.8, 0, f + 1.3)[2]) - b.y, up = clamp(1.15 - S.t / SEASON_LEN, 0.12, 1); // a kitchen garden, that grows as the season goes on
        bx((a0 + a1) / 2, ga + 0.01, (d0 + d1) / 2, (a1 - a0) / 2, 0.04, (d1 - d0) / 2, wh([0.30, 0.20, 0.13])); if (leafK[1] < 0.3) for (let r = 0; r < 3; r++) for (let n = 0; n < 4; n++) { const k = up * (0.85 + 0.3 * hash(r, n, 7)); egg(at(lerp(a0, a1, (n + 0.5) / 4), ga + 0.05 + 0.12 * k, lerp(d0, d1, (r + 0.5) / 3)), X, UPV, F, 0.23 * k, 0.18 * k, 0.23 * k, [[0.42, 0.58, 0.34], [0.30, 0.46, 0.20], [0.46, 0.30, 0.34]][r]); }
        const pk = (a, d) => bx(a, ga + 0.27, d, 0.045, 0.27, 0.045, wh([0.86, 0.84, 0.78])), na = Math.round((a1 - a0) / 0.21), nd = Math.round((d1 - d0) / 0.21); for (let n = 0; n <= na; n++) pk(lerp(a0, a1, n / na), d1); for (let n = 0; n < nd; n++) { pk(a0, lerp(d0, d1, n / nd)); pk(a1, lerp(d0, d1, n / nd)); } bx((a0 + a1) / 2, ga + 0.32, d1, (a1 - a0) / 2, 0.03, 0.02, [0.8, 0.78, 0.72]); for (const a of [a0, a1]) bx(a, ga + 0.32, (d0 + d1) / 2, 0.02, 0.03, (d1 - d0) / 2, [0.8, 0.78, 0.72]);
        for (let r = 0; r < 4; r++) for (let n = 0; n < 6 - (r > 2 ? 2 : 0); n++) { const p = at(hl + 0.34, 0.12 + r * 0.17, -hw + 0.4 + n * 0.19 + (r % 2) * 0.05); beam(add(p, X, -0.22), add(p, X, 0.22), 0.08, (n + r) % 3 ? [0.62, 0.44, 0.26] : [0.5, 0.34, 0.2], UPV); } // firewood
        const y = groundAt(at(-hl - 0.5, 0, 0)[0], at(-hl - 0.5, 0, 0)[2]) - b.y; for (const d of [-1.5, 1.5]) bx(-hl - 0.75, y + 0.85, d, 0.045, 0.85, 0.045, PLK); bx(-hl - 0.75, y + 1.66, 0, 0.012, 0.012, 1.5, [0.8, 0.76, 0.66]);
        if (lit === GLASS) [[-0.95, 0.34, 0.42, [0.93, 0.92, 0.88]], [-0.1, 0.4, 0.5, [0.80, 0.30, 0.24]], [0.85, 0.36, 0.36, [0.45, 0.56, 0.70]]].forEach(([d, w, h, c], n) => { const g = k => at(-hl - 0.75 - wind(n * 2) * k * 0.7, y + 1.64 - h * k / 2, d); for (let k = 0; k < 4; k++) cloth(g(k), g(k + 1), F, w, c); }); } // and the washing
    }
    if (b.b === 'schoolhouse') { bx(hl * 0.6, top + rise + 0.45, 0, 0.42, 0.55, 0.42, T); for (const [a, d] of [[0.43, 0.28], [0.28, 0.43]]) bx(hl * 0.6, top + rise + 0.58, 0, a, 0.32, d, [0.2, 0.16, 0.13]); for (const [a, d] of [[-0.44, 0], [0.44, 0], [0, -0.44], [0, 0.44]]) { egg(at(hl * 0.6 + a, top + rise + 0.62, d), X, UPV, F, 0.12, 0.16, 0.12, [0.5, 0.42, 0.28]); bx(hl * 0.6 + a, top + rise + 0.5, d, 0.15, 0.03, 0.15, [0.44, 0.37, 0.25]); } roof(hl * 0.6, top + rise + 1, 0.56, 0.42, 0.42, 0.14, T); } // the bell in its tower
  }
}
// The miner's camp: a tent and a fire near the start, on ground that shows no gold. It is only to look at. A machine or a shovel that comes too close strikes it until next season.
let TENT = {};
function pitch() {
  const key = S.seed + ':' + S.season; if (TENT.key !== key) {
    const c = camp(), Q = camBasis(Math.PI * 0.75).toCam; let best = null; TENT = { key, a: Math.atan2(Q[2], Q[0]) + 0.55 };
    for (let x = c.x - 9; x <= c.x + 7; x++) for (let z = c.z + 1; z <= c.z + 13; z++) {
      const far = Math.hypot(x - c.x + 3, z - c.z - 5); if (best && far >= best.far || VEHS.some(v => Math.hypot(v.x - x, v.z - z) < 4 + v.hl || v.crew && v.crew.way.some(q => Math.hypot(q[0] - x, q[1] - z) < 5)) || Math.hypot(SL.x - x, SL.z - z) < 8 || S.mam.at && Math.hypot(S.mam.at[0] - x, S.mam.at[1] - z) < 5 || PLAYERS.some(p => Math.hypot(p.x - x, p.z - z) < 3) || TREES.some(t => Math.hypot(t.x - x, t.z - z) < 4) || STONES.some(q => q.r && Math.hypot(q.x - x, q.z - z) < 3 + q.r) || [...S.built, S.job].some(b => b && jobFar(b, { x, z }) < 4)) continue;
      let lo = 1e9, hi = -1e9, ok = true; for (let a = -2.5; a <= 2.5; a += 0.5) for (let b = -2.5; b <= 2.5; b += 0.5) { const i = nearI(x + a, z + b); lo = Math.min(lo, hgt[i]); hi = Math.max(hi, hgt[i]); if (gsurf[i] > 1.5 || wat[i] > 0 || Math.abs(hgt[i] - orig[i]) > 0.1) ok = false; }
      if (ok && hi - lo < 0.7) best = { x, z, far };
    }
    if (best) Object.assign(TENT, best, { y: groundAt(best.x, best.z) });
  }
  if (TENT.x && (Math.abs(groundAt(TENT.x, TENT.z) - TENT.y) > 0.2 || VEHS.some(v => Math.hypot(v.x - TENT.x, v.z - TENT.z) < 1.9 + v.hl))) { for (let n = 0; n < 12; n++) puff(TENT.x + rand(-1, 1), TENT.y + 0.5, TENT.z + rand(-1, 1), 2, CANVAS, 1.5, 0.8); TENT = {}; }
  return TENT.x ? TENT : null;
}
const CANVAS = [0.98, 0.90, 0.70];
let SEAT = null; // the log by the fire, for drawScrub: where it lies, along what, half its length
function drawCamp() {
  SEAT = null; const T = pitch(); if (!T || Math.hypot(T.x - cam.t[0], T.z - cam.t[2]) > 45) return;
  const F = [Math.cos(T.a), 0, Math.sin(T.a)], X = [-F[2], 0, F[0]], sn = [CANVAS[0] + 88, CANVAS[1], CANVAS[2]], at = (a, h, d) => { const x = T.x + X[0] * a + F[0] * d, z = T.z + X[2] * a + F[2] * d; return [x, (Math.abs(a) > 1 || d > 1 ? groundAt(x, z) : T.y) + h, z]; };
  const hw = 0.95, top = 1.4, hl = 1.15, m = -0.5, len = Math.hypot(hw, top);
  for (const e of [-1, 1]) { const S1 = norm([X[0] * e * hw, -top, X[2] * e * hw]), N = norm(add(scale(X, e * top), UPV, hw)); boxAt([T.x + F[0] * m + X[0] * e * hw / 2, T.y + top / 2, T.z + F[2] * m + X[2] * e * hw / 2], F, N, S1, hl, 0.025, len / 2 + 0.06, sn); } // the canvas
  for (let k = 0; k < 12; k++) { const w = hw * (1 - (k + 0.95) / 12), y = (k + 0.5) * top / 12; boxAt(at(0, y, m - hl + 0.08), X, UPV, F, w, top / 24, 0.02, CANVAS); boxAt(at(0, y, m + hl - 0.12), X, UPV, F, w, top / 24, 0.02, k < 9 ? [0.13, 0.11, 0.10] : CANVAS); } // the back, and the dark inside
  for (const e of [-1, 1]) { beam(at(e * 0.62, 0.02, m + hl - 0.05), at(e * 0.08, 1.12, m + hl - 0.05), 0.07, CANVAS, F); for (const d of [-1, 1]) { const p = at(e * 1.5, 0.02, m + d * hl * 0.9); beam(at(e * 0.62, 0.52, m + d * hl * 0.9), p, 0.012, [0.7, 0.64, 0.5]); beam(p, add(p, UPV, 0.14), 0.025, WOOD); } } // the flaps tied back, ropes and pegs
  beam(at(0, 0, m + hl + 0.02), at(0, top + 0.16, m + hl + 0.02), 0.035, WOOD); beam(at(0, 0, m - hl - 0.02), at(0, top + 0.16, m - hl - 0.02), 0.035, WOOD);
  const f = at(0.25, 0, 2.1), wet = stormK() > 0.25; for (let k = 0; k < 8; k++) { const a = k * 0.785, r = 0.07 + 0.02 * (k * 0.618 % 1); boxAt([f[0] + 0.34 * Math.cos(a), f[1] + 0.05, f[2] + 0.34 * Math.sin(a)], [Math.cos(a), 0, Math.sin(a)], UPV, [-Math.sin(a), 0, Math.cos(a)], r, 0.07, 0.11, STONEC); }
  boxAt(add(f, UPV, 0.02), F, UPV, X, 0.24, 0.02, 0.24, [0.1, 0.08, 0.08]); for (const a of [0.3, 1.4, 2.5]) beam(add(add(f, [Math.cos(a), 0, Math.sin(a)], -0.24), UPV, 0.06), add(add(f, [Math.cos(a), 0, Math.sin(a)], 0.2), UPV, 0.16), 0.045, [0.2, 0.14, 0.1]);
  if (!wet && piles.length) for (let k = 0; k < 7; k++) { const w = Math.sin(S.time * (7 + k) + k * 2), h = k < 5 ? 0.11 + 0.035 * w : 0.2 + 0.04 * w, a = k * 1.257 + 0.3 * w, r = k < 5 ? 0.11 : 0.05 * (k - 5), U = norm([-0.5 * r * Math.cos(a) + 0.05 * w, 1, -0.5 * r * Math.sin(a)]), Z = norm(cross(XV, U)); putInst(piles[5], [f[0] + r * Math.cos(a), f[1] + 0.07 + h, f[2] + r * Math.sin(a)], cross(U, Z), U, Z, 0, k < 5 ? 0.05 : 0.075, h, k < 5 ? 0.05 : 0.075, k < 5 ? [2.3, 0.85, 0.12] : [2.6, 2, 0.6]); } // tongues of flame that lean together, bright at the heart
  if (S.mode === 'play' && parts.length < 240 && Math.random() < (wet ? 0.03 : 0.07)) fling([f[0], f[1] + 0.95, f[2]], [0.15, rand(0.5, 0.8), 0.1], rand(1.2, 2.2), WOODSMOKE, -0.3, 0.09, -1);
  { const a = at(1.15, 0.17, 1.5), d = add(at(1.35, 0.17, 2.8), a, -1), l = Math.hypot(...d); SEAT = [add(a, d, 0.5), scale(d, 1 / l), l / 2]; } // a log to sit on
  const pt = add(f, UPV, 1.12); for (const a of [0.9, 3, 5.1]) beam(add(f, [Math.cos(a), 0, Math.sin(a)], 0.52), add(pt, [Math.cos(a), 0.05, Math.sin(a)], -0.05), 0.022, [WOOD[0] + 8, WOOD[1], WOOD[2]]); beam(pt, add(f, UPV, 0.8), 0.01, DARK); if (piles.length) { putInst(piles[5], add(f, UPV, 0.68), F, UPV, X, 0, 0.15, 0.13, 0.15, [0.17, 0.16, 0.17]); // a pot over the fire, and the pan stood against the crate
    const n = norm(add(F, UPV, 0.5)); putInst(piles[5], at(-0.98, 0.2, 1.52), cross(X, n), n, X, 0, 0.2, 0.035, 0.2, [0.46, 0.48, 0.5]); }
  boxAt(at(-1.0, 0.2, 1.25), F, UPV, X, 0.2, 0.2, 0.3, [WOOD[0] + 8, WOOD[1] + 50, WOOD[2]]); boxAt(at(-1.0, 0.5, 1.2), F, UPV, X, 0.06, 0.1, 0.06, stormK() > 0.05 ? [2.6, 2.2, 1.2] : [0.62, 0.66, 0.6]); GLOWS.push([at(-1.0, 0.5, 1.2), null, 0.9]); boxAt(at(-1.0, 0.62, 1.2), F, UPV, X, 0.07, 0.025, 0.07, DARK); // a crate with a lantern on it
}
function drawWorks(b) { // what marks a county road and a flood bank: white posts along the road, which bend under a machine, and on the bank a stone edge to the creek with a water gauge
  const lx = b.x1 - b.x0 > b.z1 - b.z0, L = lx ? b.x1 - b.x0 : b.z1 - b.z0, mx = (b.x0 + b.x1) / 2, mz = (b.z0 + b.z1) / 2, W = (lx ? b.z1 - b.z0 : b.x1 - b.x0) / 2, X = lx ? XV : ZV, Z = lx ? ZV : XV, wet = lx ? Math.sign(creekZ(mx) - mz) : Math.abs(creekZ(b.x1) - mz) < Math.abs(creekZ(b.x0) - mz) ? 1 : -1, at = (a, d) => { const x = mx + X[0] * a + Z[0] * d, z = mz + X[2] * a + Z[2] * d; return [x, groundAt(x, z), z]; };
  if (b.k === 'road') for (let n = Math.round(L / 3), k = 0; k <= n; k++) for (const e of [-1, 1]) {
    const p = at((k / n - 0.5) * L, e * (W + 0.15)), v = VEHS.find(v => Math.hypot(v.x - p[0], v.z - p[2]) < v.hl + 0.4), q = v ? overPost(v, p) : 0, U = q ? norm([Z[0] * e * q * 3, 1, Z[2] * e * q * 3]) : UPV, S1 = norm(cross(X, U));
    boxAt(add(p, U, 0.3), X, U, S1, 0.05, 0.36, 0.05, [0.86, 0.85, 0.8]); boxAt(add(p, U, 0.54), X, U, S1, 0.053, 0.06, 0.053, k % n ? [0.2, 0.19, 0.19] : [0.72, 0.16, 0.1]);
  } else {
    for (let n = Math.round(L / 0.42), k = 0; k <= n; k++) for (const r of [0, 1]) { const h = (k * 0.618 + r * 0.37) % 1, a = ((k + r * 0.5) / n - 0.5) * (L - 0.4), p = at(a, wet * (W - 0.12 + r * 0.36)), s = 0.2 + 0.09 * h, c = 0.42 + 0.14 * ((h * 7.3) % 1), t = 6.28 * h; if (a < L / 2 - 0.2) putInst(piles[6], p, [Math.cos(t), 0, Math.sin(t)], UPV, [-Math.sin(t), 0, Math.cos(t)], 0.02, s * 1.2, s * 0.75, s, [8 + c, c * 0.97, c * 0.92]); }
    const g = at(0, wet * (W + 0.62)), T = b.y + 0.55 - g[1]; boxAt(add(g, UPV, T / 2), X, UPV, Z, 0.09, T / 2 + 0.1, 0.035, [0.86, 0.85, 0.8]); for (let h = 0.15; h < T - 0.05; h += 0.2) boxAt(add(add(g, UPV, h), X, 0.03), X, UPV, Z, 0.055, 0.03, 0.04, Math.round(h * 5) % 5 === 1 ? [0.72, 0.16, 0.1] : [0.16, 0.16, 0.17]);
  }
}
const TUSK = [0.95, 0.89, 0.74], BONEC = [0.86, 0.80, 0.67], tuskAt = (t, e) => [0.95 * Math.sin(1.7 * t), 0.62 * t * t - 0.38 * Math.sin(2.6 * t), e * 0.3 * Math.sin(2.4 * t)];
function drawBone(k, at, X, Y, Z) { // one piece of the mammoth. at: a point of it, ahead, up and to the side of where it hangs on the stand
  const rod = (a, b, r, c = BONEC) => beam(at(...a), at(...b), r, c), lump = (p, a, b, c, col = BONEC) => piles.length && egg(at(...p), X, Y, Z, a, b, c, col);
  if (k < 2) for (let n = 0, e = k ? 1 : -1; n < 8; n++) rod(tuskAt(n / 8, e), tuskAt((n + 1) / 8, e), 0.1 - 0.0095 * n, TUSK);
  else if (k === 2) { lump([-0.05, 0.14, 0], 0.32, 0.36, 0.27); lump([0.2, -0.1, 0], 0.2, 0.3, 0.19); for (const e of [-1, 1]) { lump([0.17, 0.05, e * 0.2], 0.08, 0.08, 0.06, [0.2, 0.16, 0.13]); rod([0.18, -0.12, e * 0.13], [0.3, -0.36, e * 0.16], 0.075); } lump([0.36, 0.02, 0], 0.05, 0.09, 0.08, [0.2, 0.16, 0.13]); rod([-0.1, -0.28, 0], [0.14, -0.36, 0], 0.09); }
  else if (k === 3) for (let n = 0; n < 6; n++) { const x = 0.6 - 0.24 * n, g = 1 - 0.05 * Math.abs(n - 2); lump([x, 0.5, 0], 0.1, 0.09, 0.08); rod([x, 0.52, 0], [x - 0.05, 0.68 - 0.02 * n, 0], 0.028); for (const e of [-1, 1]) { rod([x, 0.5, 0], [x - 0.03, 0.4, e * 0.3 * g], 0.032); rod([x - 0.03, 0.4, e * 0.3 * g], [x - 0.06, 0.02, e * 0.4 * g], 0.032); rod([x - 0.06, 0.02, e * 0.4 * g], [x - 0.02, -0.3 * g, e * 0.22 * g], 0.028); } }
  else { lump([0, 0, 0], 0.13, 0.13, 0.13); rod([0, 0, 0], [0.05, -0.62, 0], 0.075); lump([0.05, -0.64, 0], 0.11, 0.11, 0.11); rod([0.05, -0.64, 0], [0, -1.2, 0], 0.065); lump([0.03, -1.26, 0], 0.13, 0.1, 0.13); }
}
function drawMammoth() { // on its stand by the tent: the pieces that were brought in, and with the last of them the museum adds what was never found
  const M = S.mam; if (!M.at || Math.hypot(M.at[0] - cam.t[0], M.at[1] - cam.t[2]) > 45) return; const [mx, mz, a] = M.at, F = [Math.cos(a), 0, Math.sin(a)], R1 = [-F[2], 0, F[0]], y = groundAt(mx, mz) + 0.05, on = (dx, dy, dz) => (a, h, d) => add(add([mx, y + dy + h, mz], F, dx + a), R1, dz + d), at = on(0, 0, 0), whole = M.got === 31, W = [WOOD[0], WOOD[1], WOOD[2]];
  boxAt(at(0.3, 0.05, 0), F, UPV, R1, 1.75, 0.09, 0.62, W); for (const e of [-1, 1]) boxAt(at(0.3, 0.1, e * 0.6), F, UPV, R1, 1.8, 0.09, 0.05, W);
  beam(at(0.55, 0.1, 0), at(0.55, 1.78, 0), 0.035, DARK); beam(at(-0.6, 0.1, 0), at(-0.6, 1.72, 0), 0.035, DARK); beam(at(-0.85, 1.74, 0), at(1.1, 1.92, 0), 0.03, DARK);
  const has = k => M.got >> k & 1; if (has(0)) drawBone(0, on(1.45, 1.64, -0.15), F, UPV, R1); if (has(1)) drawBone(1, on(1.45, 1.64, 0.15), F, UPV, R1); if (has(2)) drawBone(2, on(1.2, 1.98, 0), F, UPV, R1); if (has(3)) drawBone(3, on(0, 1.3, 0), F, UPV, R1); if (has(4)) drawBone(4, on(0.62, 1.48, 0.3), F, UPV, R1);
  if (whole) { for (const [x, d] of [[0.62, -0.3], [-0.72, 0.28], [-0.72, -0.28]]) drawBone(4, on(x, 1.48, d), F, UPV, R1); if (piles.length) { egg(at(-0.74, 1.62, 0), F, UPV, R1, 0.2, 0.15, 0.32, BONEC); egg(at(0.62, 1.62, 0), F, UPV, R1, 0.12, 0.2, 0.32, BONEC); } beam(at(0.62, 1.84, 0), at(1.05, 2.06, 0), 0.07, BONEC); for (let n = 0; n < 5; n++) beam(at(-0.8 - 0.09 * n, 1.72 - 0.13 * n, 0), at(-0.89 - 0.09 * n, 1.59 - 0.13 * n, 0), 0.045 - 0.006 * n, BONEC); }
}
const overPost = (v, p) => { const c = Math.cos(v.yaw), s = Math.sin(v.yaw), x = p[0] - v.x, z = p[2] - v.z; return clamp(4 * Math.min(v.hl + 0.25 - Math.abs(x * c + z * s), v.hw + 0.25 - Math.abs(z * c - x * s)), 0, 1); }; // how far a machine has pushed a post over: 0 not, 1 flat
function drawCows(b) { // two at each stock pond, on its bank with their heads down, and cattails in two of its corners
  for (const [cx, cz] of [[b.x0 + 0.35, b.z0 + 0.35], [b.x1 - 0.4, b.z0 + 0.3]]) for (let n = 0; n < 9; n++) { const q = n * 2.4, r = 0.13 * Math.sqrt(n), x = cx + r * Math.cos(q), z = cz + r * Math.sin(q), y = groundAt(x, z), h = Math.min(0.9, Math.max(0, wat[nearI(x, z)])) + 0.55 + 0.35 * ((n * 0.618) % 1), w = 0.05 * Math.sin(S.time * 1.3 + n + cx), t = [x + w + 0.12 * r * Math.cos(q), y + h, z + 0.12 * r * Math.sin(q)]; beam([x, y, z], t, 0.014, [0.36, 0.46, 0.2]); if (n % 2 === 0) egg(add(t, UPV, -0.04), XV, UPV, ZV, 0.032, 0.1, 0.032, [0.36, 0.22, 0.12]); }
  for (const k of [0, 1]) {
    let e = 1.3, x, z; const a0 = k ? 2.6 : -1.9, slope = () => Math.abs(groundAt(x + 0.5 * Math.cos(a0), z + 0.5 * Math.sin(a0)) - groundAt(x - 0.5 * Math.cos(a0), z - 0.5 * Math.sin(a0))); do { e += 0.3; x = k ? b.x1 + e : (b.x0 + b.x1) / 2 - 1; z = k ? (b.z0 + b.z1) / 2 + 0.8 : b.z1 + e; } while (e < 4 && slope() > 0.2); // where the bank is flat enough to stand on
    const y = groundAt(x, z), a = (k ? 2.6 : -1.9) + 0.25 * Math.sin(S.time * 0.11 + 2 * k), f = [Math.cos(a), 0, Math.sin(a)], s = [-f[2], 0, f[0]], C = k ? [0.42, 0.26, 0.17] : [0.86, 0.83, 0.78], P = k ? [0.86, 0.83, 0.78] : [0.2, 0.17, 0.15], dn = 0.5 + 0.5 * Math.sin(S.time * 0.23 + 3 * k), at = (l, h, d) => [x + f[0] * l + s[0] * d, y + h, z + f[2] * l + s[2] * d], hd = lerp(1.05, 0.32, clamp(dn * 1.6 - 0.2, 0, 1));
    for (const l of [-0.48, 0.48]) for (const d of [-0.2, 0.2]) { boxAt(at(l, 0.36, d), f, UPV, s, 0.065, 0.32, 0.06, C); boxAt(at(l + 0.01, 0.04, d), f, UPV, s, 0.075, 0.05, 0.065, [0.2, 0.17, 0.15]); } egg(at(0, 0.88, 0), f, UPV, s, 0.72, 0.36, 0.34, C); egg(at(0.42, 0.93, 0), f, UPV, s, 0.36, 0.35, 0.31, C); egg(at(-0.46, 0.93, 0), f, UPV, s, 0.34, 0.35, 0.33, C); for (const [l, h, d, r] of [[-0.08, 1.02, 0.13, 0.3], [-0.55, 1, -0.12, 0.26], [0.42, 1.03, -0.12, 0.26]]) egg(at(l, h, d), f, UPV, s, r, 0.27, 0.24, P); // barrel, shoulders and hips, and the patches on them
    const nk = norm(add(at(1.0, hd + 0.05, 0), at(0.55, 1, 0), -1)), un = norm(cross(s, nk)); egg(at(0.78, (hd + 1.05) / 2, 0), nk, un, s, 0.24 + 0.5 * Math.hypot(0.45, 0.95 - hd), 0.17, 0.13, C); egg(at(1.08, hd, 0), f, UPV, s, 0.23, 0.14, 0.13, P); egg(at(1.24, hd - 0.04, 0), f, UPV, s, 0.1, 0.09, 0.1, [0.78, 0.6, 0.54]); for (const d of [-0.18, 0.18]) egg(at(0.95, hd + 0.1, d), f, UPV, s, 0.045, 0.035, 0.11, C); boxAt(at(-0.72, 0.8, 0), f, UPV, s, 0.025, 0.3, 0.025, P);
  }
}
// Deer: three graze on ground nobody holds, near the claim. A machine or a miner that comes close drives them off to another meadow. Only to look at: each screen has its own.
const DEER = [];
function meadow(tx, tz, ax = 0, az = 0) { // open, flat, dry ground outside the claim, the nearest one to a point that is not too near it. ax, az: the way to run
  let best = null, m = 1e9; for (let n = 0; n < 160; n++) {
    const x = rand(5, LX - 5), z = rand(5, LZ - 5), i = nearI(x, z), d = Math.hypot(x - tx, z - tz); if (d < 19 || d > m || own[i] || lawn[i] || torn[i] > 20 || Math.abs(z - creekZ(x)) < 6 || (x - tx) * ax + (z - tz) * az < 0) continue;
    if (Math.abs(groundAt(x + 2, z) - groundAt(x - 2, z)) > 0.5 || Math.abs(groundAt(x, z + 2) - groundAt(x, z - 2)) > 0.5 || [TREES, STONES, VEHS].some((L, k) => L.some(q => Math.hypot(q.x - x, q.z - z) < (k > 1 ? 18 : 3))) || S.built.some(b => jobFar(b, { x, z }) < 6)) continue;
    m = d; best = { x, z };
  }
  return best;
}
const browse = (q, h, r) => { for (let n = 0; n < 12; n++) { q.gx = h.x + rand(-r, r); q.gz = h.z + rand(-r, r); if (!SCRUB.some(t => t.k > 1 && Math.hypot(t.x - q.gx, t.z - q.gz) < 1.2) && !TREES.some(t => Math.hypot(t.x - q.gx, t.z - q.gz) < 1.5) && !STONES.some(t => Math.hypot(t.x - q.gx, t.z - q.gz) < t.r + 0.9) && !DEER.some(o => o !== q && Math.hypot(o.gx - q.gx, o.gz - q.gz) < 1.5)) return; } }; // a free spot within r of the middle of the meadow
function drawDeer() {
  const key = S.seed + ':' + S.season, dt = clamp(S.time - (DEER.t ?? S.time), 0, 0.1); DEER.t = S.time;
  if (DEER.key !== key) { DEER.key = key; DEER.length = 0; const h = DEER.home = meadow(PL.x, PL.z); if (h) for (let k = 0; k < 3; k++) { const q = { a: k * 2.3, v: 0, w: 5 * k, up: 0 }; browse(q, h, 3); q.x = q.gx; q.z = q.gz; DEER.push(q); } }
  if (!DEER.length || !piles.length) return; const h = DEER.home, foe = [...VEHS, ...PLAYERS].map(q => ({ x: q.x, z: q.z, d: Math.hypot(q.x - h.x, q.z - h.z) - (q.kind ? 5 : 0) })).sort((a, b) => a.d - b.d)[0], shy = foe && foe.d < 14;
  if (foe && foe.d < 9 && !(DEER.wait > S.time)) { DEER.wait = S.time + 3; const n = meadow(foe.x, foe.z, h.x - foe.x, h.z - foe.z) || meadow(foe.x, foe.z) || { x: h.x, z: h.z < MIDZ ? -14 : LZ + 14 }; /* no free ground left: off into the hills */ { DEER.home = n; DEER.forEach((q, k) => { browse(q, n, 3); q.run = S.time + 0.12 * k; }); } }
  DEER.forEach((q, k) => {
    const dx = q.gx - q.x, dz = q.gz - q.z, left = Math.hypot(dx, dz), run = q.run && S.time > q.run && left > 0.5; if (q.run && left <= 0.5) q.run = 0;
    q.v += ((left > 0.15 ? run ? 8 : q.run ? 0 : 0.6 : 0) - q.v) * Math.min(1, 5 * dt); if (left > 0.15) { const t = Math.atan2(dz, dx) - q.a; q.a += Math.atan2(Math.sin(t), Math.cos(t)) * Math.min(1, 6 * dt); q.x += dx / left * Math.min(left, q.v * dt); q.z += dz / left * Math.min(left, q.v * dt); q.w += q.v * dt; if (snowK() && q.x > 0 && q.x < LX && q.z > 0 && q.z < LZ) { const o = 0.13 * Math.sign(Math.sin(q.w * 4)), i = nearI(q.x - Math.sin(q.a) * o, q.z + Math.cos(q.a) * o); press[i] = Math.max(press[i], 200); } } // and leave a trail in the snow
    else if (!shy && Math.random() < 0.07 * dt) browse(q, h, 3); // now and then a few steps to better grass
    q.up += ((shy || q.v > 0.2 || Math.sin(S.time * 0.31 + 2.2 * k) > 0.55 ? 1 : 0) - q.up) * Math.min(1, 3 * dt);
    if (Math.hypot(q.x - cam.t[0], q.z - cam.t[2]) > 45) return;
    const g = Math.min(1, q.v / 5), hop = g * 0.45 * Math.max(0, Math.sin(q.w * 1.6)), y = (q.z < 0 || q.z > LZ ? hillY(q.x, q.z) : groundAt(q.x, q.z)) + hop, f = [Math.cos(q.a), 0, Math.sin(q.a)], s = [-f[2], 0, f[0]], r = k ? 0.88 : 1, w = leafK[1], C = [lerp(0.57, 0.44, w), lerp(0.39, 0.36, w), lerp(0.25, 0.29, w)], W = [0.90, 0.86, 0.78], at = (l, u, d) => [q.x + (f[0] * l + s[0] * d) * r, y + u * r, q.z + (f[2] * l + s[2] * d) * r], e = (l, u, d, a, b, c, col) => egg(at(l, u, d), f, UPV, s, a * r, b * r, c * r, col);
    for (const l of [-0.36, 0.34]) for (const d of [-0.1, 0.1]) { const p = q.w * (g > 0.5 ? 1.6 : 5) + (g > 0.5 ? (l > 0 ? 0 : 2.6) + d * 3 : (l > 0 ? 0 : 1.6) + (d > 0 ? 3.14 : 0)), sw = Math.min(1, q.v) * (0.13 + 0.25 * g) * Math.sin(p), top = at(l, 0.74, d), knee = at(l + 0.4 * sw + (l < 0 ? -0.05 : 0.02), 0.4, d), foot = at(l + sw, 0.02 + 0.12 * Math.min(1, q.v) * Math.max(0, Math.cos(p)), d); beam(top, knee, 0.042 * r, C); beam(knee, foot, 0.028 * r, scale(C, 0.72)); }
    e(-0.02, 0.86, 0, 0.62, 0.24, 0.2, C); e(0.26, 0.86, 0, 0.36, 0.27, 0.2, C); e(-0.3, 0.88, 0, 0.36, 0.26, 0.22, C); e(0, 0.75, 0, 0.46, 0.17, 0.15, W); e(-0.6, 0.9, 0, 0.08, 0.15, 0.12, W); e(-0.65, 0.95 + 0.1 * g, 0, 0.04, 0.1, 0.04, g > 0.3 ? W : C);
    const hx = lerp(0.98, 0.76, q.up), hy = lerp(0.2, 1.4, q.up), a = at(0.46, 0.94, 0), b = at(hx - 0.06, hy + 0.02, 0), nk = norm(add(b, a, -1)); egg(scale(add(a, b), 0.5), nk, norm(cross(s, nk)), s, 0.05 + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2, 0.115 * r, 0.09 * r, C); egg(add(a, nk, 0.12), nk, norm(cross(s, nk)), s, 0.26 * r, 0.16 * r, 0.12 * r, C);
    e(hx, hy, 0, 0.13, 0.085, 0.07, C); e(hx + 0.13, hy - 0.035, 0, 0.09, 0.05, 0.045, scale(C, 0.85)); e(hx + 0.21, hy - 0.03, 0, 0.025, 0.028, 0.032, [0.1, 0.08, 0.08]); for (const d of [-1, 1]) { const U = norm([-0.35 * f[0] + 0.8 * d * s[0], 0.6, -0.35 * f[2] + 0.8 * d * s[2]]), A = norm(cross(U, f)); egg(at(hx - 0.09, hy + 0.1, d * 0.1), A, U, cross(A, U), 0.045 * r, 0.1 * r, 0.025 * r, C); if (!k) { const p0 = at(hx - 0.03, hy + 0.07, d * 0.04), p1 = at(hx - 0.14, hy + 0.32, d * 0.2), p2 = at(hx + 0.02, hy + 0.5, d * 0.24), B = [0.74, 0.66, 0.52]; beam(p0, p1, 0.018, B); beam(p1, p2, 0.014, B); beam(p1, at(hx - 0.22, hy + 0.48, d * 0.22), 0.012, B); beam(at(hx - 0.08, hy + 0.2, d * 0.12), at(hx + 0.08, hy + 0.32, d * 0.13), 0.012, B); } } // the first is a buck
  });
}
const GLOWS = []; // each lamp that is lit: where, the way it faces (none: every way), and how far its halo goes in metres
const SIGNS = ['store', 'assay office']; let signProg;
function drawSigns(B, vp) { // the names painted on the false fronts of the shops
  for (const b of S.built) { const n = SIGNS.indexOf(b.b), F = b.hl && [-Math.sin(b.yaw) * b.s, 0, Math.cos(b.yaw) * b.s]; if (n < 0 || !F || S.time - b.at <= BUILD_T || dot(F, B.toCam) <= 0) continue;
    if (!signProg) { signProg = program('#version 300 es\nuniform mat4 uVP; uniform vec3 uP, uX; uniform float uRow; out vec2 q; void main() { vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1); q = vec2(c.x, (uRow + 1. - c.y) / 2.); gl_Position = uVP * vec4(uP + uX * (2. * c.x - 1.) + vec3(0., 0.64 * c.y - 0.32, 0.), 1.); }', '#version 300 es\nprecision mediump float; in vec2 q; uniform sampler2D uT; uniform vec3 uC; out vec4 o; void main() { o = vec4(uC, texture(uT, q).a); }');
      const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 1024; c.height = 256; g.font = 'bold 84px Rockwell, "Roboto Slab", serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; SIGNS.forEach((s, k) => { const t = s.toUpperCase(), m = Math.min(1.3, 540 / g.measureText(t).width); g.setTransform(m, 0, 0, 1, 512, 128 * k + 70); g.fillText(t, 0, 0); });
      gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); gl.activeTexture(gl.TEXTURE0); }
    const X = [Math.cos(b.yaw), 0, Math.sin(b.yaw)], k = 1 - 0.45 * stormK(); gl.useProgram(signProg); gl.bindVertexArray(airVao); gl.uniformMatrix4fv(U(signProg, 'uVP'), false, vp); gl.uniform1i(U(signProg, 'uT'), 7); gl.uniform1f(U(signProg, 'uRow'), n);
    gl.uniform3fv(U(signProg, 'uP'), [b.x + F[0] * (b.hw + 0.21), b.y + 3.27, b.z + F[2] * (b.hw + 0.21)]); gl.uniform3fv(U(signProg, 'uX'), scale(X, 2.56 * b.hl / 2.6 * Math.sign(dot(X, B.r)))); gl.uniform3fv(U(signProg, 'uC'), (n ? [0.94, 0.87, 0.68] : [0.29, 0.14, 0.09]).map(v => v * k));
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.disable(gl.BLEND);
  }
}
function drawAir(B, vp) { // dust, smoke and the halos of the lamps: soft discs that face the camera, so that an arm or a cab in front of one hides it
  let n = 0; const k = stormK(), put = (p, r, c, a, s) => { if (n < 512) airs.set([...p, r, c[0] / 255, c[1] / 255, c[2] / 255, a, s], 9 * n++); };
  for (const p of parts) if (p.land < 0) { const smoke = p.land > -2, c = smoke ? (typeof p.col === 'string' ? p.col : SMOKE).split(',') : [214, 190, 154]; put(p.p, (smoke ? 2.5 : 2) * p.size, c, 0.5 * Math.min(1, p.life * (smoke ? 0.9 : 0.8)), Math.abs(p.v[2] * 997) % 50); }
  if (k >= 0.05) for (const [p, a, r] of GLOWS) { const f = a === null ? 0.7 : (Math.cos(a) * B.toCam[0] + Math.sin(a) * B.toCam[2]) / Math.hypot(B.toCam[0], B.toCam[2]); if (f >= -0.3) put(p, r, [255, 228, 158], k * clamp(0.35 + 0.65 * f, 0, 1), -1); }
  { const a = (S.time - FLASH.t) / 0.2; if (a >= 0 && a < 1) for (const [s, c, o] of [[3.4, [255, 176, 92], 0.8], [2, [255, 218, 140], 1], [1.3, [255, 248, 226], 1], [0.7, [255, 255, 250], 1]]) { const R = FLASH.r * s * (0.8 + 0.5 * a); put(add(FLASH.p, B.toCam, R), R, c, o * (1 - a), -1); } } // red at the edge, white in the middle. It stands off toward the camera by its own width, or the ground cuts it along a line
  if (!n) return; gl.useProgram(airProg); gl.bindVertexArray(airVao); gl.bindBuffer(gl.ARRAY_BUFFER, airBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, airs, 0, 9 * n);
  gl.uniformMatrix4fv(U(airProg, 'uVP'), false, vp); for (const [u, v] of [['uR', B.r], ['uUp', B.up], ['uC', B.toCam]]) gl.uniform3fv(U(airProg, u), v); gl.uniform1i(U(airProg, 'uNoi'), 3); gl.uniform1f(U(airProg, 'uDim'), 1 - 0.45 * k);
  gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); gl.depthMask(true); gl.disable(gl.BLEND);
}
function lightUp() { // in a storm the machines and the miners put their lamps on
  lampN = 0; const lit = stormK() >= 0.05, on = (x, y, z, a) => { if (lampN < 12) LAMPS.set([x, y, z, a], 4 * lampN++); };
  for (const v of VEHS) { // two on the front edge of the roof of each cab, there in fair weather too
    const a = v.cab ?? v.yaw, L = (MODELS[{ ex: 'excavator', drag: 'excavator' }[v.kind] || v.kind] || {}).lamp, k = v.s; if (lit) on(v.x + Math.cos(a) * v.hl * 0.75, v.y + 1.9 * k, v.z + Math.sin(a) * v.hl * 0.75, a); if (!L) continue;
    const F = frameOf(v), X = v.cab === undefined ? F.f : norm(cross(cross(F.u, [Math.cos(a), 0, Math.sin(a)]), F.u)), Z = cross(X, F.u), o = add(add(F.P, X, (L[0] - (v.kind === 'truck' ? 0.17 : 0.05)) * k), F.u, (L[1] + (v.kind === 'truck' ? 0.14 : 0.17)) * k);
    for (const c of [-1, 1]) { const p = add(o, Z, (L[2] + c * L[3]) * k); boxAt(p, X, F.u, Z, 0.07 * k, 0.06 * k, 0.08 * k, DARK); boxAt(add(p, X, 0.075 * k), X, F.u, Z, 0.015 * k, 0.045 * k, 0.06 * k, lit ? [2.6, 2.2, 1.3] : [0.78, 0.80, 0.76]); if (lit) GLOWS.push([add(p, X, 0.09 * k), a, 0.85 * k]); }
  }
  for (const p of PLAYERS) if (lit && !p.veh) { const c = Math.cos(p.face), s = Math.sin(p.face); on(p.x + c * 0.15, p.y + 1.55, p.z + s * 0.15, p.face); flat([p.x + c * 0.14, p.y + 1.36, p.z + s * 0.14], 0.035, 0.035, 0.035, [2.6, 2.2, 1.3]); GLOWS.push([[p.x + c * 0.18, p.y + 1.36, p.z + s * 0.18], p.face, 0.5]); }
  if (lit) for (const b of S.built) if (b.hl && S.time - b.at > BUILD_T && Math.hypot(b.x - cam.t[0], b.z - cam.t[2]) < 40) { const a = b.yaw + (b.s > 0 ? Math.PI / 2 : -Math.PI / 2); on(b.x + Math.cos(a) * (b.hw - 1.6), b.y + 1, b.z + Math.sin(a) * (b.hw - 1.6), a); } // and light falls out of the front of a house
}
// The prints of cleats and lugs: a fine picture of the map that each machine stamps as it rolls off a spot. Each screen makes its own and none is saved. Ground that has moved since has lost its print.
const LUG = 0.24, MK = 20, MKX = LX * MK, MKZ = LZ * MK, marks = new Uint8Array(MKX * MKZ), markH = F32().fill(1e9), HEELS = new WeakMap(); let markAt = 0;
function markBox(x0, z0, x1, z1, f) { // sets what f says for each dot in the box, and sends the box to the picture
  x0 = clamp(Math.floor(x0 * MK), 0, MKX - 1); x1 = clamp(Math.ceil(x1 * MK), x0, MKX - 1); z0 = clamp(Math.floor(z0 * MK), 0, MKZ - 1); z1 = clamp(Math.ceil(z1 * MK), z0, MKZ - 1); const w = x1 - x0 + 1, h = z1 - z0 + 1, d = new Uint8Array(w * h);
  for (let b = 0, n = 0; b < h; b++) for (let a = 0, i = (z0 + b) * MKX + x0; a < w; a++, i++, n++) d[n] = marks[i] = f((x0 + a + 0.5) / MK, (z0 + b + 0.5) / MK, marks[i]);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, x0, z0, w, h, gl.RED, gl.UNSIGNED_BYTE, d);
}
function prints() {
  gl.activeTexture(gl.TEXTURE6); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  for (const v of VEHS) { if (v.float || !v.hl) continue; let H = HEELS.get(v); if (!H) HEELS.set(v, H = []); const c = Math.cos(v.yaw), s = Math.sin(v.yaw), w = 0.24 * v.s;
    for (let k = 0; k < 4; k++) { const e = k & 1 ? 1 : -1, a = e * v.hl * 0.85, b = (k & 2 ? 1 : -1) * v.hw * 0.88, x = v.x + c * a - s * b, z = v.z + s * a + c * b, o = H[k], dx = o ? x - o[0] : 9, dz = o ? z - o[1] : 9, l = Math.hypot(dx, dz);
      if (l > 2 || l >= LUG && (dx * c + dz * s) * e > 0.3 * l) { H[k] = [x, z]; continue; } // the end that leads: the other one follows and prints over it
      for (let n = Math.floor(l / LUG); n > 0; n--) { const px = o[0] + dx / l * LUG / 2, pz = o[1] + dz / l * LUG / 2, i = nearI(px, pz), r = w + LUG; o[0] += dx / l * LUG; o[1] += dz / l * LUG; if (wat[i] > 0.02) continue; for (const j of [i, i - 1, i + 1, i - VZ, i + VZ]) if (j >= 0 && j < NV) markH[j] = hgt[j];
        markBox(px - r, pz - r, px + r, pz + r, (X, Z, was) => { const u = (X - px) * c + (Z - pz) * s, t = Math.abs((Z - pz) * c - (X - px) * s); if (t > w || Math.abs(u) > LUG / 2 + 0.02) return was; const q = v.steer ? u + 0.7 * t : u, f = Math.abs(q / LUG - Math.round(q / LUG)) * LUG; return 255 * clamp((0.05 - f) * MK + 0.5, 0, 1); }); } } }
  for (const p of PLAYERS) { if (p.veh) { HEELS.delete(p); continue; } let o = HEELS.get(p); if (!o) HEELS.set(p, o = [p.x, p.z, 1]); const l = Math.hypot(p.x - o[0], p.z - o[1]), i = nearI(p.x, p.z); if (l > 2) HEELS.delete(p); if (l < 0.42 || l > 2) continue; // boots: one print a step, left and right in turn
    const c = (p.x - o[0]) / l, s = (p.z - o[1]) / l, x = p.x - s * 0.12 * o[2], z = p.z + c * 0.12 * o[2]; o[0] = p.x; o[1] = p.z; o[2] = -o[2]; if (wat[i] > 0.02) continue; for (const j of [i, i - 1, i + 1, i - VZ, i + VZ]) if (j >= 0 && j < NV) markH[j] = hgt[j];
    markBox(x - 0.25, z - 0.25, x + 0.25, z + 0.25, (X, Z, was) => { const u = (X - x) * c + (Z - z) * s, t = (Z - z) * c - (X - x) * s, k = 1 - Math.hypot(u / 0.19, t / (u < -0.02 ? 0.075 : 0.095)); return Math.max(was, 255 * clamp(k * 2.5, 0, 1) * (Math.abs(u + 0.04) < 0.025 ? 0.4 : 1)); }); } // sole and heel
  for (let n = NV / 20 | 0; n > 0; n--) { markAt = (markAt + 1) % NV; if (markH[markAt] < 1e8 && Math.abs(hgt[markAt] - markH[markAt]) > 0.03) { markH[markAt] = 1e9; const x = (markAt / VZ | 0) * CS, z = markAt % VZ * CS; markBox(x - 0.15, z - 0.15, x + 0.15, z + 0.15, () => 0); } }
  gl.activeTexture(gl.TEXTURE0);
}
function render() {
  const dpr = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight;
  const cw = Math.round(W * dpr * PACE.k), ch = Math.round(H * dpr * PACE.k); if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
  const yr = clamp(1 - S.t / SEASON_LEN, 0, 1), fall = Math.max(melt(), clamp((yr - 0.55) / 0.25, 0, 1)), snow = snowK(), sky = k => lerp(lerp(lerp([0.36, 0.45, 0.48][k], [0.50, 0.44, 0.38][k], fall), [0.62, 0.65, 0.69][k], snow), [0.13, 0.15, 0.18][k], 0.85 * stormK()); leafK = [fall, snow]; SUN = norm([-0.6, lerp(0.75, 0.46, fall), 0.12]); // the sun goes lower in the fall, and level ground stays as bright
  const v = PL.veh, off = !$('modal').classList.contains('title') || NET.role === 'guest' || W < 800 ? null : 0.44 * cam.zoom * W / H + 1.5 * Math.sin(S.time / 7), at = v && v.kind === 'drag' ? [lerp(v.x, v.px, 0.45), v.y + 1, lerp(v.z, v.pz, 0.45)] : v ? [v.x, v.y + 1, v.z] : [PL.x, PL.y + 1, PL.z]; // off: beside the title the view stands a quarter turn round, where the tent, the machines and the falls all show, and swings back when play starts
  const ease = (cam.n = (cam.n | 0) + 1) < 9 ? 99 : camN; camN = 1; /* the first picture stands still */ if (cam.pull) { const k = Math.abs(cam.pull) < 0.002 ? cam.pull : cam.pull * (1 - 0.75 ** ease); cam.zoom = clamp(cam.zoom * Math.exp(k), 5, 30); cam.pull -= k; } // pull: what is left to zoom, as a logarithm
  const tent = S.mode === 'title' && pitch(); cam.yaw += ((off !== null && S.mode === 'title' ? Math.PI * 1.25 : cam.yawT) - cam.yaw) * (1 - 0.85 ** ease); cam.t = add(cam.t, add(off === null ? at : add(add(at, camBasis().r, -off), tent ? add([tent.x, at[1], tent.z], at, -1) : UPV, tent ? 0.27 : 0), cam.t, -1), 1 - 0.92 ** ease); if (cam.shake > 0.02 && ease) { cam.t = add(cam.t, [rand(-1, 1), rand(-1, 1), rand(-1, 1)], 0.35 * cam.shake); cam.shake *= 0.88 ** ease; }
  foci[1] = [at[0], at[1] - 0.45, at[2]]; foci[0] = foci[1]; // the deck of the machine or the body of the miner, and the body of the bucket
  if (v && v.kind === 'ex') { const tip = exFrame(v).tip; foci[0] = [tip[0], Math.max(tip[1], groundAt(tip[0], tip[2])) + 0.3, tip[2]]; }
  if (v && v.kind === 'drag') foci[0] = [v.px, Math.max(v.py, groundAt(v.px, v.pz)) + 0.4, v.pz];
  if (v && v.kind === 'dozer') { const a = v.hl + 0.4, y = v.y + 1.3 * v.s; foci[1] = [v.x, y, v.z]; foci[0] = [v.x + Math.cos(v.yaw) * a, y, v.z + Math.sin(v.yaw) * a]; } // above the pile it pushes, which stays solid. A wall that is higher does not
  const B = camBasis(), ax = cam.zoom * W / H, z = cam.zoom, T = cam.t;
  const vp = new Float32Array([B.r[0] / ax, B.up[0] / z, B.fw[0] / FAR, 0, B.r[1] / ax, B.up[1] / z, B.fw[1] / FAR, 0, B.r[2] / ax, B.up[2] / z, B.fw[2] / FAR, 0, -dot(T, B.r) / ax, -dot(T, B.up) / z, -dot(T, B.fw) / FAR, 1]);
  const hx = Math.abs(B.r[0]) * ax + Math.abs(B.up[0] - B.fw[0] * B.up[1] / B.fw[1]) * z + Math.abs(B.fw[0] / B.fw[1]) * 12, strip = m => { const a = clamp(Math.floor((T[0] - hx - m) / CS), 0, NX), b = clamp(Math.ceil((T[0] + hx + m) / CS), a, NX); gl.drawElements(gl.TRIANGLES, (b - a) * NZ * 6, gl.UNSIGNED_INT, a * NZ * 24); }; // draws the ground from side to side of the view along x and leaves the rest of the map alone: the triangles lie in columns
  // everything that is not ground: boxes, the parts of models, loose dirt
  nInst = partQ.length = GLOWS.length = VEILED.length = 0; for (const m of piles) m.k = 0; drawWorld(); drawStones(); drawBirds(); drawSpray(); drawDucks(); drawTown(); drawCamp(); drawMammoth(); drawDeer(); lightUp(); for (const m of VEHS) { const p = PLAYERS.find(p => p.veh === m); rider = p ? 1 + p.n % 4 : m.hand || m.say ? 5 : 0; frost(m, rider); const k0 = partQ.length, n0 = nInst; KIND[m.kind].draw(m); veil(m, m !== v && hides(m, v ? [v.x, v.y + 1.8 * v.s, v.z] : [PL.x, PL.y + 0.5, PL.z]), k0, n0); } rider = laid = 0; for (const p of PLAYERS) if (!p.veh) { turn(p); drawMiner(); if (p !== ME) flat([p.x, p.y + 1.72, p.z], 0.07, 0.07, 0.07, TINT[p.n % 4]); } turn(ME);
  for (let k = 0; k < balls.length; k++) { const b = balls[k], p = b.translation(), c = b.g > BV / YDV * 40 ? [0.95, 0.76, 0.25] : CLODS[b.rk][b.shade]; 
    // Dirt does not spin in the physics. The picture turns each lump by how far it has come, so a moving lump tumbles and no two lie alike.
    const a = b.n * 2.4 - (p.x + p.y * 0.5) / BALL_R / 2, t = b.n * 1.7 + (p.z + p.y * 0.5) / BALL_R / 2, ca = Math.cos(a), sa = Math.sin(a), ct = Math.cos(t), st = Math.sin(t);
    const w = 0.62 + 0.55 * (b.n * 0.618 % 1), ex = 0.12 * (b.n * 0.38197 % 1 - 0.5), ez = 0.12 * (b.n * 0.7549 % 1 - 0.5), sx = BALL_R * w * (0.9 + 0.3 * (b.n * 0.17 % 1)), sy = BALL_R * w * (0.8 + 0.3 * (b.n * 0.382 % 1)), sz = BALL_R * w * (0.9 + 0.3 * (b.n * 0.755 % 1));
    if (piles.length && piles[1].k < 4100 && p.y - groundAt(p.x, p.z) > 0.3) for (let j = 0; j < 3; j++) { const e = b.n * 2.4 + j * 2.1, q = 0.1 + 0.1 * (b.n * 0.29 % 1), r = 0.03 + 0.045 * ((b.n + j * 0.37) * 0.618 % 1); putInst(piles[1], [p.x + q * Math.cos(e), p.y + 0.24 * ((b.n * 0.53 + j * 0.31) % 1 - 0.5), p.z + q * Math.sin(e)], [ca, sa, 0], [-sa, ca, 0], [0, 0, 1], 0, r, r, r, CLODS[b.rk][(b.shade + j) % 3]); } // crumbs fall with each lump: loose dirt pours, it does not drop in boulders
    binst.set([ca * sx, sa * sx, 0, 0, -sa * ct * sy, ca * ct * sy, st * sy, 0, sa * st * sz, -ca * st * sz, ct * sz, 0, p.x + ex, p.y, p.z + ez, 1, c[0], c[1], c[2]], k * INST);
  }
  drawForest(B, ax, z); drawScrub(B, ax, z); if (landDirty) { landDirty = false; landUp(); }
  const trees = () => { for (const m of wood) drawInst(m, m.data, m.k); }, SKY = [sky(0), sky(1), sky(2)];
  const weeds = () => { for (const m of scrub) drawInst(m, m.data, m.k); }, boxes = (a, b) => drawInst(cube, inst.subarray(a * INST, b * INST), b - a), things = cut => { let a = 0; if (cut) for (const [i, j, q] of VEILED) { boxes(a, i); gl.uniform1f(cut, q); boxes(i, a = j); gl.uniform1f(cut, 0); } boxes(a, nInst); for (const m of piles) drawInst(m, m.data, m.k); drawParts(cut); drawInst(ball, binst, balls.length); };
  // the sun's view of what is on the screen, stepped a whole texel at a time so shadows do not swim as the view moves
  const sr = norm(cross(SUN, UPV)), su = cross(sr, SUN), sf = scale(SUN, -1), R = cam.zoom * Math.max(W / H, 1.8) * 1.15 + 4, ts = 2 * R / SMAP, cx = Math.round(dot(T, sr) / ts) * ts, cy = Math.round(dot(T, su) / ts) * ts;
  const svp = new Float32Array([sr[0] / R, su[0] / R, sf[0] / 90, 0, sr[1] / R, su[1] / R, sf[1] / 90, 0, sr[2] / R, su[2] / R, sf[2] / 90, 0, -cx / R, -cy / R, -dot(T, sf) / 90, 1]);
  gl.bindVertexArray(terVao);
  if (skinDirty || glAll) { soften(); gl.bindBuffer(gl.ARRAY_BUFFER, skinBuf[0]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, soft); if (healed) { healed = false; gl.bindBuffer(gl.ARRAY_BUFFER, tornBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, torn); } gl.activeTexture(gl.TEXTURE4); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, VZ, VX, gl.RED, gl.UNSIGNED_BYTE, damp); if (snow || glAll) { gl.activeTexture(gl.TEXTURE5); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, VZ, VX, gl.RED, gl.UNSIGNED_BYTE, press); } gl.activeTexture(gl.TEXTURE0); skinDirty = false; }
  if (!TREES.lit) { // what lies under the trees
    TREES.lit = true; needles(litter, CS, 0, VX, VZ, 255);
    gl.bindBuffer(gl.ARRAY_BUFFER, litBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, litter); }
  if (glDirty || glAll) { TER().forEach((a, k) => { if (glAll || k < 2 || k === 7) { gl.bindBuffer(gl.ARRAY_BUFFER, terBuf[k]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, a); } }); gl.bindBuffer(gl.ARRAY_BUFFER, skinBuf[1]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, skin); gl.bindBuffer(gl.ARRAY_BUFFER, tornBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, torn); glDirty = glAll = false; gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, VZ, VX, gl.RED, gl.FLOAT, reliefOf()); }
  prints(); if (ownDirty) { ownDirty = false; for (const t of SCRUB) if (t.k === 2 || t.k > 3) t.off = [POSTS, PEGS].some(l => l.some(p => Math.hypot(p[0] - t.x, p[1] - t.z) < (t.k === 4 ? 1.3 : 1))); /* nothing thick grows or lies where a stake stands */ gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, ownTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, VZ, VX, gl.RED, gl.UNSIGNED_BYTE, tint); gl.activeTexture(gl.TEXTURE0); }
  gl.bindFramebuffer(gl.FRAMEBUFFER, shFB); gl.viewport(0, 0, SMAP, SMAP); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
  gl.useProgram(shTer); gl.uniformMatrix4fv(U(shTer, 'uVP'), false, svp); gl.uniform1i(U(shTer, 'uVZ'), VZ); gl.uniform1f(U(shTer, 'uCS'), CS); strip(18);
  gl.useProgram(shIns); gl.uniformMatrix4fv(U(shIns, 'uVP'), false, svp); gl.uniform1f(U(shIns, 'uOut'), 0); things(); trees(); weeds();
  gl.disable(gl.POLYGON_OFFSET_FILL); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(sky(0), sky(1), sky(2), 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.useProgram(insProg); gl.uniformMatrix4fv(U(insProg, 'uVP'), false, vp); gl.uniformMatrix4fv(U(insProg, 'uSVP'), false, svp); gl.uniform1i(U(insProg, 'uShadow'), 1); gloom(insProg); gl.uniform1f(U(insProg, 'uOut'), 0); gl.uniform1f(U(insProg, 'uSnow'), leafK[1]); gl.uniform3fv(U(insProg, 'uSky'), SKY); gl.uniform3fv(U(insProg, 'uFocus'), [...foci[0], ...foci[1]]); gl.uniform3fv(U(insProg, 'uToCam'), B.toCam); gl.uniform1f(U(insProg, 'uCutR'), CUT_R); gl.uniform1f(U(insProg, 'uCut'), 1); trees(); gl.uniform1f(U(insProg, 'uCut'), 2); weeds(); gl.uniform1f(U(insProg, 'uCut'), 0); gl.uniform1f(U(insProg, 'uCutR'), v ? CUT_R : 1); things(U(insProg, 'uCut')); // before the ground, which is the dear one: it is not worked out where a tree or a machine hides it
  // ink outlines round the models: each part again, swollen about a pixel and a half, only its far faces kept
  gl.enable(gl.CULL_FACE); gl.cullFace(OUTLINE_CULL); gl.uniform1f(U(insProg, 'uOut'), 1.5 * 2 * cam.zoom / H); drawParts(U(insProg, 'uCut')); gl.disable(gl.CULL_FACE);
  gl.useProgram(terProg); gl.bindVertexArray(terVao); gl.uniformMatrix4fv(U(terProg, 'uSVP'), false, svp); gl.uniform1i(U(terProg, 'uShadow'), 1); gloom(terProg);
  gl.uniformMatrix4fv(U(terProg, 'uVP'), false, vp); gl.uniform1i(U(terProg, 'uVZ'), VZ); gl.uniform1i(U(terProg, 'uVX'), VX); gl.uniform1f(U(terProg, 'uCS'), CS); gl.uniform1i(U(terProg, 'uOwnT'), 2); gl.uniform1i(U(terProg, 'uDamp'), 4); gl.uniform1i(U(terProg, 'uMark'), 6); gl.uniform1i(U(terProg, 'uPress'), 5); gl.uniform1f(U(terProg, 'uFall'), fall); gl.uniform2f(U(terProg, 'uBend'), S.seed % 7, S.seed % 5); gl.uniform1f(U(terProg, 'uSnow'), Math.max(snow, 0.5 * clamp(1 - yr * SEASON_LEN / 45, 0, 1)));
  gl.uniform3fv(U(terProg, 'uFocus'), [...foci[0], ...foci[1]]); gl.uniform3fv(U(terProg, 'uToCam'), B.toCam); gl.uniform1f(U(terProg, 'uCut'), cam.cut ? 1 : 0); gl.uniform1f(U(terProg, 'uCutR'), CUT_R);
  gl.uniform3fv(U(terProg, 'uSky'), SKY); gl.uniform1f(U(terProg, 'uLand'), 0); gl.uniform2f(U(terProg, 'uO'), 0, 0); gl.uniform1f(U(terProg, 'uWet'), siltK()); gl.uniform2f(U(terProg, 'uFire'), TENT.x ? TENT.x + 2.1 * Math.cos(TENT.a) - 0.25 * Math.sin(TENT.a) : -99, TENT.x ? TENT.z + 2.1 * Math.sin(TENT.a) + 0.25 * Math.cos(TENT.a) : -99); /* the camp fire: round it no puddle forms and no snow lies */ strip(0);
  gl.uniform1f(U(terProg, 'uLand'), 1); gl.uniform2f(U(terProg, 'uO'), -ROUND, -ROUND); gl.uniform1i(U(terProg, 'uVZ'), LVZ); gl.uniform1i(U(terProg, 'uVX'), LVX); gl.bindTexture(gl.TEXTURE_2D, landH); gl.uniform1f(U(terProg, 'uCS'), 1); gl.uniform1f(U(terProg, 'uCut'), 0); gl.bindVertexArray(landVao[0]); gl.drawElements(gl.TRIANGLES, landIdx, gl.UNSIGNED_INT, 0); gl.bindTexture(gl.TEXTURE_2D, hTex);
  if (wb[0] <= wb[1]) { // water, see-through, over everything else
    surfWater(); gl.bindVertexArray(watVao); gl.bindBuffer(gl.ARRAY_BUFFER, watBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, wsurf); gl.bindBuffer(gl.ARRAY_BUFFER, runBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, wrun); gl.bindBuffer(gl.ARRAY_BUFFER, frothBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, froth);
    gl.useProgram(watProg); gl.uniformMatrix4fv(U(watProg, 'uVP'), false, vp); gl.uniformMatrix4fv(U(watProg, 'uSVP'), false, svp); gl.uniform1i(U(watProg, 'uShadow'), 1); gloom(watProg); gl.uniform1i(U(watProg, 'uVZ'), VZ); gl.uniform1f(U(watProg, 'uCS'), CS); gl.uniform1f(U(watProg, 'uT'), S.time); gl.uniform3fv(U(watProg, 'uToCam'), B.toCam); gl.uniform1f(U(watProg, 'uIce'), S.win > 0 ? lerp(0.25, 3, clamp((WINTER - S.win) / 3, 0, 1)) : 0.25 * snowK()); /* a rim at the shore while the water still runs, and all of it when it is solid */ { let n = 0; const A = new Float32Array(32), B2 = new Float32Array(32), put = (o, hl, hw, go) => { const i = nearI(o.x, o.z); if (n < 8 && wat[i] > 0.04 && o.y < hgt[i] + wat[i]) { A.set([o.x, o.z, Math.cos(o.yaw ?? o.face), Math.sin(o.yaw ?? o.face)], 4 * n); B2.set([hl, hw, go], 4 * n++); } }; for (const p of PLAYERS) if (!p.veh) put(p, 0.08, 0.17, 0.4 + 0.5 * (p.gait || 0)); for (const v of VEHS) if (v.hl) { WAKE.set(v, lerp(WAKE.get(v) || 0, v.moved ? 0.85 : 0.22, 0.06)); put(v, v.hl, v.hw, WAKE.get(v)); } gl.uniform1i(U(watProg, 'uWadeN'), n); gl.uniform4fv(U(watProg, 'uWade'), A); gl.uniform4fv(U(watProg, 'uWadeB'), B2); } gl.uniform2f(U(watProg, 'uRain'), stormK(), siltK()); { const dt = clamp(S.time - PLUME.t, 0, 1); PLUME.t = S.time; PLUME.k = clamp(PLUME.k + dt * (washing && SITE ? 0.08 : -0.05), 0, 1); if (SITE && washing) [PLUME.x, , PLUME.z] = SITE.B; const v = VEHS.find(v => v.run && v.kind === 'dredge' || v.jet), at = v && (v.jet ? [v.jx, v.jz] : [v.x, v.z]); MUD.k = clamp(MUD.k + dt * (v ? v.jet ? 0.4 : 0.12 : -0.04), 0, 1); if (v) { const far = Math.hypot(at[0] - MUD.x, at[1] - MUD.z) > 15 ? 1 : dt * 0.3; if (far === 1) MUD.k = 0; MUD.x += (at[0] - MUD.x) * far; MUD.z += (at[1] - MUD.z) * far; if (!washing && !v.jet) { PLUME.k = Math.max(PLUME.k + dt * 0.13, 0.01); PLUME.x = v.x - 2; PLUME.z = v.z; } } gl.uniform3f(U(watProg, 'uSilt'), PLUME.x, PLUME.z, Math.min(1, PLUME.k)); gl.uniform4f(U(watProg, 'uMud'), MUD.x, MUD.z, 4 + 5 * MUD.k, MUD.k); } gl.uniform3fv(U(watProg, 'uSky'), SKY); gl.uniform2f(U(watProg, 'uO'), 0, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); strip(0);
    gl.uniform2f(U(watProg, 'uO'), -ROUND, -ROUND); gl.uniform1i(U(watProg, 'uVZ'), LVZ); gl.uniform1f(U(watProg, 'uCS'), 1); gl.bindVertexArray(landVao[1]); gl.drawElements(gl.TRIANGLES, landIdx, gl.UNSIGNED_INT, 0); gl.disable(gl.BLEND);
  }
  drawSigns(B, vp); drawAir(B, vp); drawOverlay(dpr);
  if (--hudT < 0 && booted) { hudT = 8; nextToast(); updateHud(); CARDS = [...document.querySelectorAll('.panel,.toast')].map(e => e.getBoundingClientRect()); if (QS.has('debug')) $('test').textContent = 'loose balls ' + balls.length + '   physics ' + stepMs.toFixed(1) + ' ms   lost ' + lost; }
}

// ---------- input
const freeKeys = () => { inp.w = inp.a = inp.s = inp.d = inp.dig = inp.dump = inp.e = inp.f = 0; };
function key(e, v) {
  const k = e.key.toLowerCase(); if (S.mode === 'play' && (k === ' ' || k === 'tab' || k.startsWith('arrow'))) e.preventDefault(); // on a page they scroll and move the slider
  if (k === 'meta' || k === 'alt') freeKeys(); if (v && (e.metaKey || e.ctrlKey)) return; // with Cmd held a Mac does not say when another key comes up, and with Alt it comes up under another name. Cmd+S is the browser's
  if (v) {
    audioInit(); edge[k] = 1;
    if (k === 'b') { if (S.mode === 'play') openShop(false); else if (S.mode === 'shop') { hideModal(); S.mode = 'play'; } }
    if (k === 'escape') { if (S.mode === 'play' && PL.placing) { if (NET.role !== 'guest') PL.placing = null; /* a guest's Esc goes to the host with the other keys */ } else if (S.mode === 'play') showHelp(); else if (S.mode === 'help' || S.mode === 'shop') { hideModal(); S.mode = 'play'; } }
  }
  if (k === 'w' || k === 'arrowup') inp.w = v; else if (k === 's' || k === 'arrowdown') inp.s = v; else if (k === 'a' || k === 'arrowleft') inp.a = v; else if (k === 'd' || k === 'arrowright') inp.d = v;
  else if (k === 'e') inp.e = v; else if (k === 'f') inp.f = v;
  else if (v && k === 'z') cam.yawT -= Math.PI / 2; else if (v && k === 'x') cam.yawT += Math.PI / 2; else if (v && k === 'c') cam.cut = !cam.cut;
}
addEventListener('keydown', e => { if (!e.repeat) key(e, 1); }); addEventListener('keyup', e => key(e, 0));
addEventListener('mousemove', e => { mouse.x = e.clientX; mouse.y = e.clientY; if (!(e.buttons & 1)) inp.dig = 0; if (!(e.buttons & 2)) inp.dump = 0; }); // a button let go outside the window
cv.addEventListener('mousedown', e => { audioInit(); if (e.button === 0) { inp.dig = 1; edge.click = 1; } if (e.button === 2) inp.dump = 1; });
addEventListener('mouseup', e => { if (e.button === 0) inp.dig = 0; if (e.button === 2) inp.dump = 0; });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('blur', () => { freeKeys(); if (NET.role === 'guest' && NET.ready) hands(); }); // a page that is hidden draws no more frames, so the host hears it now
// A wheel sends one event a notch. A trackpad sends many small ones close together, and those count by their travel: 100 dots are a notch.
let wheelT = 0, roll = 0; addEventListener('wheel', e => { const d = e.deltaY || e.deltaX, s = Math.sign(d); if (S.mode !== 'play') return; if (e.ctrlKey) e.preventDefault(); if (!s) return; // with Shift held some systems send the wheel sideways. Ctrl: two fingers that pinch, and that zooms the view, not the page
  const near = e.timeStamp - wheelT < 60, n = Math.min(1, Math.abs(d) * (e.deltaMode ? 34 : e.ctrlKey ? 10 : 1) / 100); wheelT = e.timeStamp;
  if (!PL.placing && (e.shiftKey || e.ctrlKey || !trims(PL.veh))) { cam.pull = clamp(cam.pull + s * Math.max(n, near ? 0 : 0.4) * 0.1, Math.log(5 / cam.zoom), Math.log(30 / cam.zoom)); return; }
  roll = near && roll * s >= 0 ? roll + s * n : s; if (Math.abs(roll) >= 1) { roll = 0; edge.wheel = (edge.wheel || 0) + s; } }, { passive: false });

// ---------- self-check: open iso/index.html?selftest
function selfTest() {
  const out = [], ok = (c, m) => out.push((c ? 'ok    ' : 'FAIL  ') + m), run = n => { for (let i = 0; i < n; i++) { tick(); ticks++; peak = Math.max(peak, stepMs); } };
  const sum = a => { let s = 0; for (let i = 0; i < NV; i++) s += a[i]; return s; };
  const loads = () => [...PLAYERS.map(p => p.load), HOP, REJ, ...BELTS.map(b => b.load), ...VEHS.map(v => v.load)];
  const vol = () => sum(hgt) * CELL + balls.length * BV + loads().reduce((s, l) => s + l.v, 0) + G.creekV + tailAcc;
  const gold = () => sum(fgold) + balls.reduce((s, b) => s + b.g, 0) + loads().reduce((s, l) => s + l.g, 0) + G.creek + G.sold + S.gold - G.virgin; // all the gold out of the ground, less what was taken out of it: always zero
  const agree = () => { let m = 0; for (let k = 0; k < 600; k++) { const x = 1 + (Math.sin(k * 7.13) * 0.5 + 0.5) * (LX - 2), z = 1 + (Math.cos(k * 3.71) * 0.5 + 0.5) * (LZ - 2), t = hf.castRay(new R.Ray({ x, y: 50, z }, { x: 0, y: -1, z: 0 }), 100, true); m = Math.max(m, Math.abs(50 - t - groundAt(x, z))); } return m; };
  testing = true; clearStones(); cam.yaw = cam.yawT = Math.PI; // with the view turned this way W walks east and D walks south
  S.fleet = ['mini']; S.land = [{ n: 999, x0: 0, z0: 0, x1: LX, z1: LZ }]; stake(); applyUpgrades(); S.t = 1e9; // a mini excavator, the whole valley held, and no freeze-up in the middle of the checks
  { const go = f => { const p = { k: 1, t: 16, n: 0, was: 0, done: false }; for (let i = 0; i < 2000; i++) pace(p, f(p.k)); return p.k; }, a = go(k => 40 * k * k), b = go(() => 33), c = go(() => 16.7);
    ok(a < 0.75 && a > 0.5 && b === 1 && c === 1, 'slow drawing lowers the resolution to ' + (a * 100).toFixed(0) + '% a side; a slow computer that draws fast enough, and a fast one, keep all of it'); }
  { const y = cam.yaw, t = cam.t; cam.t = [60, 5, 30]; cam.yaw = Math.PI * 0.75; const A = Array.from({ length: 300 }, () => drift([rand(0, 120), rand(0, 9), rand(0, 64)], 0, 36, 22)[0]), a = atRest(); cam.yaw += 0.1; const b = atRest(), still = A.filter(p => Math.hypot(...add(drift(p, 0, 36, 22)[0], p, -1)) < 1e-6).length; cam.yaw = y; cam.t = t;
    ok(still > 240 && a.every((v, k) => Math.abs(v - b[k]) < 1e-9), 'as the view turns, the snow in the air and the blades of grass keep their place over the land: ' + still + ' of 300 flakes, and the others leave the screen'); }
  const v = VEHS[0], L = LENS[0], t0 = performance.now(), put = (x, z) => { PL.x = x; PL.z = z; PL.y = groundAt(x, z); }, tap = k => { edge[k] = 1; run(1); };
  let v0 = vol(), made = 0, ticks = 0, tiltMax = 0, peak = 0; // made: gold put into the world by these checks themselves
  ok(agree() < 2e-3, 'groundAt agrees with the physics ground across the map to ' + agree().toExponential(1) + ' m');
  { // water: poured into one corner of a pit it spreads over the floor and stands level, and none is made or lost but what soaks away
    const keep = [], wsum = () => sum(wat) * CELL, w0 = wat.slice(), b0 = wb.slice(), src0 = SRC.splice(0); wat.fill(0); wetBox(); // the creek is set aside for this
    const s0 = soaked; for (let ix = 416; ix <= 428; ix++) for (let iz = 128; iz <= 140; iz++) { const i = vi(ix, iz); keep.push(i, base[i]); base[i] -= 1; setH(i); }
    const tw = performance.now(); for (let k = 0; k < 3000; k++) { if (k < 600) for (let a = 417; a <= 419; a++) for (let b = 129; b <= 131; b++) addWater(a, b, 2 / 9 / 600 / CELL); flow(1); } const ms = (performance.now() - tw) / 3000;
    let top = -1e9, bot = 1e9, n = 0, out = 0; for (let i = 0; i < NV; i++) if (wat[i] > 0) { top = Math.max(top, hgt[i] + wat[i]); bot = Math.min(bot, hgt[i] + wat[i]); n++; if (!keep.includes(i)) out++; }
    ok(Math.abs(wsum() + soaked - s0 - 2) < 1e-3 && soaked - s0 < 0.05 && n >= 160 && out === 0 && top - bot < 0.01, 'two cubic metres of water poured into a corner of a pit stand level across it: ' + n + ' points wet, level within ' + ((top - bot) * 1000).toFixed(1) + ' mm, ' + ((soaked - s0) * 1000).toFixed(1) + ' litres soaked away, ' + ms.toFixed(3) + ' ms a step');
    { // and it has momentum: heaped at one end of a pool it slops to the other end and back before it comes to rest
      wat.fill(0); wetBox(); wqx.fill(0); wqz.fill(0); const lv = ix => hgt[vi(ix, 134)] + wat[vi(ix, 134)]; let floor = 1e9; for (let k = 0; k < keep.length; k += 2) floor = Math.min(floor, hgt[keep[k]]); for (let ix = 416; ix <= 428; ix++) for (let iz = 128; iz <= 140; iz++) addWater(ix, iz, Math.max(0, floor + (ix < 420 ? 0.85 : 0.65) - hgt[vi(ix, iz)]));
      const w1 = wsum() + soaked, d0 = lv(417) - lv(427); let back = 0; for (let k = 0; k < 900; k++) { flow(1); back = Math.min(back, lv(417) - lv(427)); } for (let k = 0; k < 9000; k++) flow(1); const rest = Math.abs(lv(417) - lv(427));
      ok(d0 > 0.1 && back < -0.2 * d0 && rest < 0.004 && Math.abs(wsum() + soaked - w1) < 1e-3, 'water heaped ' + (d0 * 100).toFixed(0) + ' cm high at one end of a pool slops ' + (-back * 100).toFixed(0) + ' cm high to the other end and comes to rest within ' + (rest * 1000).toFixed(1) + ' mm'); }
    wat.set(w0); wetBox(); wqx.fill(0); wqz.fill(0); SRC.push(...src0); for (let k = 0; k < keep.length; k += 2) { base[keep[k]] = keep[k + 1]; setH(keep[k]); }
  }
  // the miner on foot: walk, dig, carry, pan, hop, sample
  put(40, 41.5);
  inp.w = 1; run(120); inp.w = 0;
  ok(PL.x > 49 && Math.abs(PL.y - groundAt(PL.x, PL.z)) < 0.05, 'the miner walks and breaks into a sprint: ' + (PL.x - 40).toFixed(1) + ' m in 2 s');
  put(L.x - 1.5, L.z); inp.C = { x: L.x, z: L.z }; inp.dig = 1; run(600); inp.dig = 0;
  const carried = PL.load.g, hole = groundAt(L.x, L.z); inp.dig = 1; run(60); inp.dig = 0;
  ok(Math.abs(PL.load.v - handCap()) < 1e-6 && carried > 5 && groundAt(L.x, L.z) === hole, 'ten seconds with the shovel fill the buckets, and full buckets dig nothing: ' + (PL.load.v / YDV).toFixed(1) + ' yd, $' + carried.toFixed(0));
  tap('h'); ok(Math.abs(PL.x - L.x + 1.5) < 0.01, 'a loaded miner is too heavy to hop');
  inp.s = 1; run(60); inp.s = 0; ok(L.x - 1.5 - PL.x > 2.5 && L.x - 1.5 - PL.x < 4.6, 'full buckets slow the miner: ' + (L.x - 1.5 - PL.x).toFixed(1) + ' m in 1 s');
  { const c = camp(); let sz = c.z; while (sz > 1 && !wetAt(c.x, sz, 0.05)) sz -= 0.25; put(c.x, sz); run(2); const atW = PL.atWater; inp.e = 1; run(120); inp.e = 0;
    ok(atW && PL.load.v === 0 && S.gold > 0.35 * carried && Math.abs(gold()) < 0.01 && Math.abs(vol() - v0) < 0.01, 'two yards carried to the creek pan out at 45 cents on the dollar: $' + S.gold.toFixed(0) + ' of $' + carried.toFixed(0) + ' carried, books off by $' + gold().toExponential(1)); }
  put(60, 41.5); tap('h'); const atCut = Math.hypot(PL.x - camp().x, PL.z - camp().z) < 0.1; tap('h');
  ok(atCut && Math.abs(PL.x - 60) < 0.01 && Math.abs(PL.z - 41.5) < 0.01, 'H hops an empty-handed miner to the camp and back to the diggings');
  put(L.x + 0.3, L.z + 1.3); tap('q'); run(70); const fl = S.flags[0]; put(100, 33.5); tap('q'); run(70);
  ok(fl && fl.v > 15 && S.flags.length === 2, 'a sample on the starter lens reads good pay: $' + (fl ? fl.v.toFixed(0) : '?') + ' a foot; out on tract three it reads $' + (S.flags[1] ? S.flags[1].v.toFixed(1) : '?'));
  { const F = S.flags, at = [PL.x, PL.z, S.up.discover, S.stats.samples]; S.flags = []; [PL.x, PL.z] = [LENS[0].x, LENS[0].z]; S.up.discover = 0; finishProspect(); const a = S.flags[0]; S.up.discover = 2; finishProspect(); const b = S.flags[0], once = S.flags.length === 1; S.flags = F; [PL.x, PL.z, S.up.discover, S.stats.samples] = at;
    ok(once && a.c.length === 5 && !a.r && b.r && b.c.length > 5 && a.c.every((v, k) => v === b.c[k]), 'the stick beside a flag shows the pay by the half metre: a pan reads ' + a.c.length + ' of them, a core in its place all ' + b.c.length + ' down to bedrock: ' + b.c.join(' ')); }
  { // detector, core drill, survey
    const sig = [], D = LENS.filter(l => l.d > 2.2).sort((a, b) => b.p - a.p)[0]; for (let x = 40; x < 118; x += 6) for (let z = 4; z < 62; z += 6) sig.push(detectorSignal(x, z));
    S.up.discover = 1; put(L.x, L.z); run(60); const on = PL.det; put(camp().x - 5, camp().z + 4); run(60);
    ok(on > 0.5 && PL.det < 0.05 && Math.min(...sig) < 0.4 * Math.max(...sig), 'the detector sings over the starter lens: ' + on.toFixed(2) + ', is quiet on barren ground: ' + PL.det.toFixed(2) + ', and across the claim reads from ' + Math.min(...sig).toFixed(2) + ' to ' + Math.max(...sig).toFixed(2));
    S.up.discover = 0; put(D.x, D.z); tap('q'); run(70); const pan = S.flags.at(-1); S.up.discover = 2; tap('q'); run(100); const core = S.flags.at(-1);
    ok(core !== pan && core.d > 0 && core.v >= pan.v, 'over a deep lens ' + D.d.toFixed(1) + ' m down the pan reads $' + pan.v.toFixed(0) + ' a foot, the core drill $' + core.v.toFixed(0) + ' at ' + core.d.toFixed(1) + ' m');
    S.up.discover = 3; run(130); let marks = 0; for (let n = 0; n < SVN; n++) if (SV[n * 2] > 15) marks++;
    const at = n => SV[(Math.round(n.x / 2) * SVZ + Math.round(n.z / 2)) * 2];
    ok(at(L) > 15 && at(D) > 15 && marks < 0.6 * SVN, 'the survey marks the starter lens $' + at(L).toFixed(0) + ' and the deep lens $' + at(D).toFixed(0) + ' a foot; ' + marks + ' of ' + SVN + ' grid points show pay');
    S.up.discover = 0; PL.det = 0;
  }
  put(v.x + 0.5, v.z + 2); tap('e'); ok(PL.veh === v, 'E gets into a machine within reach');
  v.x = L.x - 4.2; v.z = L.z; v.y = pose(v.x, v.z, 0, v.hl, v.hw).y;
  const dug = { x: L.x, z: L.z }, heap = { x: v.x, z: v.z + 4.6 }, g0 = groundAt(dug.x, dug.z);
  inp.C = dug; inp.dig = 1; run(240); inp.dig = 0;
  ok(v.load.v > 0.9 * v.cap, 'the bucket fills in topsoil: ' + (v.load.v / YDV).toFixed(1) + ' yd in 4 s');
  ok(v.load.g > 20, 'dug on the starter lens, the bucket holds gold: $' + v.load.g.toFixed(0));
  ok(Math.abs(vol() - v0) < 0.01 && Math.abs(gold()) < 0.01, 'volume and gold are kept through a dig: ' + (vol() - v0).toExponential(1) + ' m3, $' + gold().toExponential(1));
  inp.C = heap; const full = v.load.v; inp.dump = 1; run(20); inp.dump = 0; ok(v.load.v === full, 'a right click in the middle of the swing spills nothing: the bucket waits until it hangs where the miner points');
  run(90); const lvl = groundAt(heap.x, heap.z), f0 = sum(fill) + sum(base), poured = v.load.v; let most = 0; inp.dump = 1; for (let i = 0; i < 200; i++) { run(1); most = Math.max(most, balls.length); } inp.dump = 0;
  ok(v.load.v === 0 && most > 20, 'the dump pours balls: ' + most + ' in the air at once');
  run(180); let wait = 3; while (balls.length && wait < 10) { run(60); wait++; }
  ok(balls.length === 0 && Math.abs((sum(fill) + sum(base) - f0) * CELL - poured) < 1e-3 && groundAt(heap.x, heap.z) - lvl > 0.3, 'dirt that comes to rest is ground again: ' + wait + ' seconds on, one bucket is a heap of fill ' + (groundAt(heap.x, heap.z) - lvl).toFixed(2) + ' m high and no ball is left');
  for (let c = 0; c < 12; c++) { inp.C = dug; run(60); inp.dig = 1; run(200); inp.dig = 0; inp.C = heap; run(90); inp.dump = 1; run(120); inp.dump = 0; }
  run(400);
  ok(lost === 0, 'no ball got under the ground: ' + lost);
  ok(balls.every(b => { const p = b.translation(); return p.y > groundAt(p.x, p.z) && p.x > 0 && p.x < LX && p.z > 0 && p.z < LZ; }), 'every one of ' + balls.length + ' balls is above the ground and on the map');
  ok(Math.abs(vol() - v0) < 0.02 && Math.abs(gold()) < 0.05, 'volume and gold are kept through 13 buckets: ' + (vol() - v0).toExponential(1) + ' m3, $' + gold().toExponential(1) + ', pit ' + (g0 - groundAt(dug.x, dug.z)).toFixed(2) + ' m deep, $' + G.virgin.toFixed(0) + ' dug');
  const x0 = v.x; inp.s = 1; run(120); inp.s = 0; ok(v.x < x0 - 3, 'the machine backs up: ' + (x0 - v.x).toFixed(1) + ' m in 2 s');
  // the rim of the pit it dug stops it
  v.yaw = 0; v.cab = 0; inp.C = null; inp.w = 1; for (let i = 0; i < 300; i++) { tick(); tiltMax = Math.max(tiltMax, tilt(pose(v.x, v.z, v.yaw, v.hl, v.hw))); } inp.w = 0;
  const xr = v.x; inp.s = 1; run(150); inp.s = 0; if (v.x > xr - 3) { tap('r'); run(60); } // now and then the bank slumps behind it: R takes it out
  ok(tiltMax <= MAXT + 0.02 && (v.x < xr - 3 || tilt(pose(v.x, v.z, v.yaw, v.hl, v.hw)) < 0.3), 'driven at the pit it dug, the machine never leans past its worst tilt, and backs out again, or is out with R: x ' + xr.toFixed(1) + ' to ' + v.x.toFixed(1) + ', ' + tiltMax.toFixed(2) + ' rad');
  while (balls.length) packBall(0); for (let i = 0; i < 600 && (queue.length || i < 5); i++) tick();
  let steep = 0; for (let ix = 0; ix < NX; ix++) for (let iz = 0; iz < NZ; iz++) { const i = vi(ix, iz); steep = Math.max(steep, Math.abs(hgt[i] - hgt[i + VZ]), Math.abs(hgt[i] - hgt[i + 1])); }
  ok(queue.length === 0 && steep / CS <= 2 * COH + 0.02, 'no bank on the claim stands steeper than a fresh face of hardpan holds: ' + (steep / CS).toFixed(2));
  ok(Math.abs(vol() - v0) < 0.02 && Math.abs(gold() - made) < 0.05, 'volume and gold are kept when every ball is packed: ' + (vol() - v0).toExponential(1) + ' m3');
  tap('e'); ok(!PL.veh && Math.hypot(PL.x - v.x, PL.z - v.z) < 3, 'E gets out again, beside the machine');
  { // a second miner on the claim: each answers to its own keys and mouse, a machine takes one driver, and the books hold both
    const p2 = addPlayer(), x2 = 34, z2 = 44.5, at2 = (x, z) => { p2.x = x; p2.z = z; p2.y = groundAt(x, z); }; at2(x2, z2); put(30, 41.5); const l1 = PL.load.v, vb = vol(), gb = gold();
    inp.w = 1; p2.inp.C = { x: x2 + 1, z: z2 }; p2.inp.dig = 1; run(120); inp.w = 0; p2.inp.dig = 0;
    ok(PLAYERS.length === 2 && PL === ME && PL.x > 36 && PL.load.v === l1 && p2.x === x2 && p2.load.v > 0.3 * YDV && groundAt(x2 + 1, z2) < orig[nearI(x2 + 1, z2)] - 0.05, 'two miners work at once, each on its own keys: one walked ' + (PL.x - 30).toFixed(1) + ' m while the other dug ' + (p2.load.v / YDV).toFixed(1) + ' yd');
    at2(v.x + 0.5, v.z + 2); p2.edge.e = 1; run(1); put(v.x - 0.5, v.z + 2.2); tap('e'); const shut = !PL.veh, vx = v.x, mx = PL.x; p2.inp.s = 1; inp.w = 1; run(60); p2.inp.s = inp.w = 0;
    ok(p2.veh === v && driverOf(v) === p2 && shut && !PL.veh && Math.abs(v.x - vx) > 1 && PL.x - mx > 3, 'a machine takes one driver: the second miner backed it ' + Math.abs(v.x - vx).toFixed(1) + ' m on its own keys, and the first, shut out, walked on ' + (PL.x - mx).toFixed(1) + ' m');
    const l2 = p2.load.v; dropPlayer(p2); run(180);
    ok(l2 > 0 && PLAYERS.length === 1 && PL === ME && !driverOf(v) && Math.abs(vol() - vb) < 0.02 && Math.abs(gold() - gb) < 0.05, 'a miner who leaves steps down and sets the buckets on the ground, and the books hold: ' + (l2 / YDV).toFixed(1) + ' yd left behind, off by ' + (vol() - vb).toExponential(1) + ' m3');
    put(v.x + 0.5, v.z + 2); }
  // trucks and the wash plant
  S.fleet.push('truck'); S.up.sluice = 1; applyUpgrades(); const tr = VEHS.find(q => q.kind === 'truck'), plant = n => { for (let k = 0; k < n; k++) { tickPlant(); slump(); flow(); } };
  put(tr.x + 0.5, tr.z + 2.2); tap('e');
  for (let k = 0; k < 48; k++) spawnBall(tr.x - 1.8 + (k % 6) * 0.3, deckY(tr) + 0.6 + (k / 12 | 0) * 0.3, tr.z - 0.3 + (k % 2) * 0.5, 0, 0, 0, 1, 0); v0 += 48 * BV; made += 48; run(90);
  ok(PL.veh === tr && Math.abs(tr.load.v - 48 * BV) < 1e-9 && balls.length === 0, 'what is dropped into the bed of the truck rides as a count: ' + (tr.load.v / YDV).toFixed(1) + ' yd');
  const backUp = (m, gap) => { const c = Math.cos(SL.yaw), s = Math.sin(SL.yaw), d = HOP_R + m.hl + gap; m.x = SL.x - c * d; m.z = SL.z - s * d; m.yaw = SL.yaw + Math.PI; m.y = pose(m.x, m.z, m.yaw, m.hl, m.hw).y; m.pitch = m.roll = 0; }; // a machine set behind the hopper, its tail to it
  ok(SL.on && SITE && SITE.ok && SITE.clear > 0.3, 'the first sluice is set up at the falls, with water at its head and room under its tail: head x ' + SL.x.toFixed(1) + ', water ' + (SITE.wl - SITE.g).toFixed(2) + ' m over the ground there, tail ' + SITE.clear.toFixed(2) + ' m clear');
  backUp(tr, -1.2);
  const sg0 = S.gold; inp.dump = 1; run(150); inp.dump = 0; const inHopper = HOP.v + S.tail * YDV; run(600);
  ok(tr.load.v === 0 && balls.length === 0 && Math.abs(inHopper - 48 * BV) < 1e-6, 'tipped with its tail over the hopper, the whole load lands in the hopper: ' + (inHopper / YDV).toFixed(1) + ' yd');
  ok(HOP.v === 0 && Math.abs(S.gold - sg0 - 48 * REC.sluice) < 0.01 && Math.abs(vol() - v0) < 0.02 && Math.abs(gold() - made) < 0.05, 'the sluice puts 85% of the gold straight in the poke, and one yard in six heaps up as tailings: $' + (S.gold - sg0).toFixed(2) + ', tail ' + SITE.clear.toFixed(2) + ' m clear');
  HOP.v = 56 * YDV; tr.load.v = 10 * YDV; inp.dump = 1; run(40); inp.dump = 0;
  ok(tr.load.v === 10 * YDV, 'a full hopper holds the truck: the bed keeps its load'); tr.load.v = 0; tap('e');
  HOP.v = 20 * YDV; HOP.r = 0; plant(600); const p1 = 20 - HOP.v / YDV; HOP.v = HOP.r = 20 * YDV; plant(600); const p2 = 20 - HOP.v / YDV; S.up.crush = 1; HOP.v = HOP.r = 20 * YDV; plant(600); const p3 = 20 - HOP.v / YDV;
  ok(Math.abs(p1 - 6.25) < 0.05 && Math.abs(p2 - 2.5) < 0.05 && Math.abs(p3 - 6.25) < 0.05, 'the feed rolls set the pace: ' + p1.toFixed(2) + ' yd of dirt in 10 s, ' + p2.toFixed(2) + ' of raw rock, ' + p3.toFixed(2) + ' of rock with a jaw crusher');
  const bury = () => { HOP.v = 1e4 * YDV; HOP.r = 0; const w = S.tail; let n = 0; while (!tailBuried && n++ < 400) plant(60); return [S.tail - w, n]; };
  const clearYard = () => { const T = SITE.T; for (let ix = 0; ix <= NX; ix++) for (let iz = 0; iz <= NZ; iz++) { const i = vi(ix, iz); if (fill[i] > 0 && Math.hypot(ix * CS - T[0], iz * CS - T[2]) < 8) { G.creekV += takeTop(i, fill[i], 0)[0]; touch(ix, iz); } } SITE = null; plant(7); };
  clearYard(); const [cap1, s1] = bury(); plant(7200); const w1 = S.tail; plant(3600); const trickle = S.tail - w1;
  ok(cap1 > 5, 'a sluice box washes until the heap under its tail reaches it: ' + cap1.toFixed(0) + ' yd in ' + s1 + ' s');
  ok(cap1 < 400 && trickle > 7 && trickle < 60 * FEED[1] + 0.1, 'a buried plant never stops for good, it passes what the water carries off the heap: ' + trickle.toFixed(1) + ' yd a minute, of ' + (60 * FEED[1]).toFixed(1));
  { const T = SITE.T, dx = Math.round(T[0] / CS), dz = Math.round((creekZ(T[0]) + 5) / CS), j = vi(dx, dz), a = vol(), c0 = G.creekV; lay(dx, dz, 0.2, 0, 0, 0.2); const f0 = fill[j], sw = freshet(); // breakup: high water clears the bed about the tail, and leaves what lies on dry land
    ok(sw > 5 * YDV && !tailBuried && fill[j] === f0 && Math.abs(G.creekV - c0 - sw) < 1e-3, 'the spring flood takes ' + (sw / YDV).toFixed(0) + ' yards of gravel from under the tail and none from the bank'); takeTop(j, 0.2, 0); touch(dx, dz); }
  clearYard(); const c1 = SITE.clear, w2 = S.tail; plant(600);
  ok(!tailBuried && S.tail - w2 > 6, 'with the heap cleared away the plant runs again: ' + (S.tail - w2).toFixed(1) + ' yd in 10 s');
  { const T0 = S.tips; S.tips = {}; const feed = (y, g) => { for (; y > 0; y -= 5) { clearYard(); HOP.v = 5 * YDV; HOP.r = HOP.s = 0; HOP.g = 5 * g; plant(500); } }; HOP.v = 0; plant(5); S.tail = S.wash = S.pay = 0;
    feed(45, 10); const rich0 = S.pay, tip0 = !!S.tips.poor; feed(30, 1); const poor0 = S.pay, mean = S.wash / S.tail; ok(Math.abs(rich0 - 10 * REC.sluice) < 0.01 && !tip0 && poor0 < 3 && poor0 > 0.8 && S.tips.poor && Math.abs(mean - (45 * 10 + 30) * REC.sluice / 75) < 0.05, 'the plant shows what the dirt pays: $' + rich0.toFixed(1) + ' a yard from good ground, down to $' + poor0.toFixed(1) + ' when 30 yd of poor ground have gone through, and it says so'); S.tips = T0; }
  { // one message at a time: news before tips, a tip that is no longer true drops out, and what matters at once goes first
    const was = [S.tips, S.mode, S.step, S.time], up = () => $('toasts').textContent, next = () => { UP.till = performance.now() - 1e5; nextToast(); return up(); }; S.tips = {}; S.mode = 'play'; S.step = 0; LINE.length = 0; UP = { till: -1e9 };
    tipOnce('a1', 'first tip'); tipOnce('a2', 'second tip'); toast('news', 4200, 1, 1); nextToast(); const a = up(); nextToast(); const one = $('toasts').children.length; S.time += 9; tipOnce('a2', 'second tip'); const b = next(), back = !S.tips.a1 && S.tips.a2;
    toast('at once'); toast('and this'); const c = up(), d = next(), e = next(), f = next(); ok([a, one, b, back, c, d, e, f].join() === 'news,1,second tip,1,at once,and this,second tip,', 'one message stands on the screen at a time: ' + [a, b, c, d, e].join(', then '));
    LINE.length = 0; UP = { till: -1e9 }; [S.tips, S.mode, S.step, S.time] = was; }
  S.up.sluice = 2; clearYard(); const c2 = SITE.clear, w3 = S.tail; HOP.v = 1e4 * YDV; plant(600);
  ok(c2 > 2.5 * c1 && Math.abs(S.tail - w3 - 10 * FEED[2]) < 0.1, 'a wash plant washes ' + (S.tail - w3).toFixed(1) + ' yd in 10 s, and its stacker drops the tailings from ' + c2.toFixed(1) + ' m up, where the box has ' + c1.toFixed(1) + ' m under its tail');
  { // the creek rolls the gravel on; dry ground does not. A box that becomes a plant swings only its trough, to where its stacker has room
    const T = SITE.B, wi = nearI(T[0], T[2]), dry = [40, creekZ(40) + 9], far = (x, z) => { let s = 0; for (let k = 0; k < 200; k++) { const q = downstream(x, z); s += Math.hypot(q[0] - x, q[1] - z); } return s / 200; }, a = wat[wi] > 0.02 ? far(T[0], T[2]) : -1, b = far(...dry), h = { ...SL }, clr = []; let bad = 0;
    for (let k = 0; k < 8; k++) { S.up.sluice = 1; SL.yaw = h.yaw + k * Math.PI / 4; SL.big = false; S.up.sluice = 2; const was = sluiceSite(SL.x, SL.z, SL.yaw); swingSluice(); const st = sluiceSite(SL.x, SL.z, SL.yaw); if (!st.ok || st.clear < Math.min(2, was.clear) - 0.01 || SL.x !== h.x || SL.z !== h.z) bad++; clr.push(st.clear.toFixed(1)); }
    Object.assign(SL, h); SITE = null; tickPlant();
    ok(a > 1 && a <= CARRY + 2 && b === 0 && !bad, 'the creek rolls the gravel ' + a.toFixed(1) + ' m on from the tail, and on dry ground it lies where it fell; a wash plant that takes the place of a sluice box finds room for its stacker from any side: ' + clr.join(', ') + ' m clear'); }
  clearYard(); HOP.v = HOP.g = HOP.r = 0; S.up.sluice = 1; S.up.crush = 0; tailAcc = 0; while (queue.length) slump(); v0 = vol(); made = gold();
  { // T takes the sluice to the second falls and back, and P sets the pump
    const home = SITE, at = f => { for (let hx = f + 2.5; hx < f + 9; hx += 0.5) for (const off of [0.5, 1.5, -0.5, 2.5, -1.5]) { const z = creekZ(hx) + off, st = sluiceSite(hx, z, Math.atan2(creekZ(hx - 9) - z, -9), 1); if (st.ok) return st; } }, far = at(FALLS[1]);
    const note = [], set = (k, st) => { put(st.x + 3, st.z + 3); tap(k); if (!PL.placing) { note.push(k + ': no ghost'); return; } PL.placing.yaw = st.yaw; inp.C = { x: st.x, z: st.z }; edge.click = 1; run(1); inp.C = null; if (PL.placing) { note.push(k + ': ' + PL.placing.st.why); PL.placing = null; } };
    put(40, 41.5); tap('t'); const ghost = !!PL.placing; inp.C = { x: 40, z: 43.5 }; run(2); const why = PL.placing.st.why; edge.click = 1; run(1); const refused = !!PL.placing && SL.x === home.x; inp.dump = 1; run(1); inp.dump = 0;
    ok(ghost && /No water/.test(why) && refused && !PL.placing, 'T picks the sluice up to set it down again; dry ground is refused with the reason, and right click leaves it where it was: "' + why + '"');
    HOP.v = 4 * YDV; set('t', far); const moved = SL.x === far.x && SL.z === far.z && !PL.placing, along = Math.abs(HOP.v - 4 * YDV) < 0.5 * YDV; HOP.v = 0; SITE = null; tickPlant();
    const sweep = () => { run(180); for (let ix = 0; ix <= NX; ix++) for (let iz = 0; iz <= NZ; iz++) { const i = vi(ix, iz); if (fill[i] > 0 && Math.hypot(ix * CS - home.x, iz * CS - home.z) < 6) { G.creekV += takeTop(i, fill[i], 0)[0]; touch(ix, iz); } } while (queue.length) slump(); }; sweep(); // the heap is taken away, so the first site is as it was
    ok(far && moved && along && SITE.ok && SITE.wet, 'a click sets it down at the second falls, where it has water and fall, and what is in the hopper goes along: head x ' + SL.x.toFixed(1) + ', tail ' + SITE.clear.toFixed(2) + ' m clear ' + note.join('; '));
    set('t', home); S.up.pump = 2; PUMPS.push(newPump(), newPump()); set('p', { x: 45, z: creekZ(45) + 6, yaw: 1 }); set('p', { x: 50, z: creekZ(50) + 6, yaw: 2 }); put(51, creekZ(50) + 6); const pk = FIX.p.pick().n;
    ok(SL.x === home.x && PUMPS[0].on && PUMPS[0].x === 45 && PUMPS[0].yaw === 1 && PUMPS[1].on && PUMPS[1].x === 50 && pk === 1 && !PL.placing, 'T brings the sluice back, and P sets the pumps down the same way, the one not yet placed first, then the nearest ' + note.join('; '));
    S.up.pump = 0; PUMPS.length = 0; put(40, 41.5); sweep(); v0 = vol(); made = gold();
  }
  { // water on the claim: a dam, a ditch, ground water, the pump, mud
    const w0 = wat.slice(), keep = new Map(), mark = i => { if (!keep.has(i)) keep.set(i, base[i]); }, cut = (ix, iz, y) => { const i = vi(ix, iz); mark(i); if (base[i] > y) { base[i] = Math.max(rock[i], y); setH(i); } };
    const wet = n => { for (let k = 0; k < n; k++) { tickPump(); seep(); flow(); slump(); } }, dep = (x, z) => wat[nearI(x, z)];
    const undo = () => { for (const [i, b] of keep) { if (fill[i] > 0) G.creekV += takeTop(i, fill[i], 0)[0]; base[i] = b; setH(i); } keep.clear(); wat.set(w0); wetBox(); };
    const dam = rk => { // a bank 0.3 m high across the creek at x 57, below the second falls
      const cells = [], zc = creekZ(57), top = groundAt(57, zc) + 0.3;
      for (let ix = 227; ix <= 229; ix++) for (let iz = Math.round((zc - 5) / CS); iz <= Math.round((zc + 5) / CS); iz++) { const i = vi(ix, iz); if (hgt[i] < top) { mark(i); lay(ix, iz, top - hgt[i], 0, rk ? top - hgt[i] : 0); cells.push(i); } }
      let pond = 0, t = 0, low = top; const crest = () => { let m = 1e9; for (let iz = Math.round((zc - 5) / CS); iz <= Math.round((zc + 5) / CS); iz++) m = Math.min(m, Math.max(hgt[vi(227, iz)], hgt[vi(228, iz)], hgt[vi(229, iz)])); return m; };
      while (t < 70) { wet(60); t++; pond = Math.max(pond, dep(58.5, creekZ(58.5))); low = crest(); }
      return { pond, cutDown: top - low, below: dep(54, creekZ(54)) };
    };
    for (const rk of [false, true]) { const d = dam(rk); undo(); ok(d.pond > 0.25 && d.cutDown < 0.02 && d.below > 0.05, 'a dam of ' + (rk ? 'rubble' : 'dirt') + ' stands, and the creek runs over it: pond ' + d.pond.toFixed(2) + ' m deep, ' + d.below.toFixed(2) + ' m of water below it, ' + (d.cutDown * 100).toFixed(0) + ' cm off its crest in 70 s'); }
    { const zc = creekZ(65), y = groundAt(65, zc) - 0.05, i0 = Math.round(zc / CS); // a ditch from the creek, level with its bed, to a pit 8 m off
      for (let iz = i0; iz <= i0 + 40; iz++) for (let ix = 259; ix <= 261; ix++) cut(ix, iz, y);
      for (let iz = i0 + 32; iz <= i0 + 40; iz++) for (let ix = 256; ix <= 264; ix++) cut(ix, iz, y);
      const dry = dep(65, zc + 9); wet(3600); const st = sluiceSite(65, zc + 9, 0, 1);
      ok(dry === 0 && dep(65, zc + 9) > 0.06 && st.wet, 'a ditch dug from the creek leads its water 8 m to a pit, and a sluice set there has water at its head: ' + dep(65, zc + 9).toFixed(2) + ' m in the pit after 60 s');
      undo(); }
    { const px = 66, pz = creekZ(66) + 10, cx = px / CS, cz = Math.round(pz / CS), pit = f => { for (let ix = cx - 6; ix <= cx + 6; ix++) for (let iz = cz - 6; iz <= cz + 6; iz++) f(ix, iz); }; // a pit 3 m square, its floor a metre under the water table
      pit((ix, iz) => cut(ix, iz, WT[ix] - 1)); seepT = 0; wet(600); const s10 = dep(px, pz);
      ok(s10 > 0.04 && s10 < 0.08, 'a pit dug a metre below the water table takes in ground water: ' + (s10 * 100).toFixed(1) + ' cm in 10 s');
      pit((ix, iz) => addWater(ix, iz, 0.5)); const g0 = groundAt(px, pz); put(px, pz); PL.load.v = PL.load.g = PL.load.r = 0; inp.C = { x: px + 0.5, z: pz }; inp.dig = 1; run(40); inp.dig = 0;
      ok(PL.load.v === 0 && groundAt(px + 0.5, pz) === groundAt(px + 0.5, pz) && S.time - PL.flood < 1 && /under water/.test(coachText()), 'a shovel does not dig under half a metre of water, and the coach says why');
      const w1 = wat.slice(); S.up.pump = 1; PUMPS.push(Object.assign(newPump(), { on: true, x: px, z: pz, yaw: -Math.PI / 2 })); wet(240); const one = dep(px, pz);
      wat.set(w1); wetBox(); S.up.pump = 2; PUMPS.push(Object.assign(newPump(), { on: true, x: px + 1, z: pz, yaw: -Math.PI / 2 })); wet(240); const two = dep(px, pz);
      wat.set(w1); wetBox(); S.up.pump = 1; PUMPS.length = 1; wet(1500);
      ok(dep(px, pz) < 0.05 && dep(px + 1, pz + 1) < 0.05 && two < one - 0.05, 'the pump draws the pit down and holds it against the ground water: ' + (dep(px, pz) * 100).toFixed(0) + ' cm left after 25 s, the water thrown out 10 m off; two pumps leave ' + (two * 100).toFixed(0) + ' cm after 4 s where one leaves ' + (one * 100).toFixed(0));
      S.up.pump = 0; PUMPS.length = 0; undo(); put(40, 41.5); }
    { const x = 66, zc = creekZ(66), bz = zc + 10, y = groundAt(x, bz) - 0.4; // a basin on the bench 10 m from the creek, the pump at the creek with its hose to the basin, a sluice box at the basin with its tail out over the creek
      for (let ix = Math.round((x - 1.5) / CS); ix <= Math.round((x + 1.5) / CS); ix++) for (let iz = Math.round((bz - 1.5) / CS); iz <= Math.round((bz + 1.5) / CS); iz++) cut(ix, iz, y);
      S.up.pump = 1; PUMPS.push(Object.assign(newPump(), { on: true, x, z: zc, yaw: Math.PI / 2 })); wet(1500); const st = sluiceSite(x, bz - 1.7, -Math.PI / 2, 1);
      ok(st.ok && st.wet && st.clear > 0.5, 'the pump lifts creek water to a basin on the bench, and a sluice box set at the basin runs there with its tail out over the creek: ' + dep(x, bz).toFixed(2) + ' m of water in the basin, ' + (st.wl - groundAt(x, zc) ).toFixed(2) + ' m above the bed of the creek, tail ' + st.clear.toFixed(2) + ' m clear' + (st.why ? ' (' + st.why + ')' : ''));
      S.up.pump = 0; PUMPS.length = 0; undo(); }
    { let steep = 0; for (let ix = 0; ix + 4 <= NX; ix++) for (let iz = 0; iz <= NZ; iz += 4) if (Math.abs(iz * CS - creekZ(ix * CS)) > 6.5 && Math.abs(iz * CS - creekZ(ix * CS + 1)) > 6.5) steep = Math.max(steep, Math.abs(orig[vi(ix + 4, iz)] - orig[vi(ix, iz)]));
      ok(steep < 0.3, 'the benches climb past each falls as a ramp, not a step: the steepest metre along them rises ' + steep.toFixed(2) + ' m'); }
    { const x = 66, z = creekZ(66) + 12, i = nearI(x, z), zc = creekZ(66), bed = wetGrip(x, zc, 1); wat[i] = 0.1; const m1 = wetGrip(x, z, 1), m0 = wetGrip(x, z, 0); wat[i] = 0.8; const deep = wetGrip(x, z, 1); wat[i] = 0;
      ok(m1 === 0.35 && m0 === 0.7 && bed === 1 && deep < 0.1 && wetGrip(x, z, 1) === 1, 'water over soil is mud: wheels keep ' + m1 * 100 + '% of their pace and tracks ' + m0 * 100 + '%, and deep water all but stops a truck. The gravel bed of the creek is a ford: ' + bed * 100 + '%'); }
    { const ex = VEHS.find(q => q.kind === 'ex'), px = 60, pz = creekZ(60) + 11, i = nearI(px, pz), l0 = ex.load; ex.load = newLoad(); // the bucket of the excavator, in a dry hole and in a flooded one
      const scoop = () => { ex.load = newLoad(); let n = 0; while (n++ < 400 && dig(ex.load, wat[i] > FLOOD ? Math.max(ex.load.v, ex.cap * 0.5) : ex.cap, px, hgt[i] - 0.3, pz, ex.br, ex.force * DT) > 0); const got = ex.load.v; deposit(px + 3, pz, ex.load.v, ex.load.g, ex.load.v ? ex.load.r / ex.load.v : 0); return got; };
      const dry = scoop(); wat[i] = 0.5; const sunk = scoop(); wat[i] = 0; ex.load = l0;
      ok(Math.abs(dry - ex.cap) < 1e-6 && Math.abs(sunk - ex.cap / 2) < 1e-6, 'an excavator digs under water, and the bucket comes up half full: ' + (dry / YDV).toFixed(1) + ' yd dry, ' + (sunk / YDV).toFixed(1) + ' yd under half a metre of water'); }
    while (queue.length) slump(); settle(); while (balls.length) packBall(0); v0 = vol(); made = gold();
  }
  // the dozer: cut and carry, rip
  S.fleet.push('dozer'); applyUpgrades(); const dz = VEHS.find(q => q.kind === 'dozer'), park = (m, x, z, yaw) => { m.x = x; m.z = z; m.yaw = yaw; m.y = pose(x, z, yaw, m.hl, m.hw).y; m.pitch = m.roll = 0; };
  const mound = (x, z, yd) => { for (let k = 0; k < yd * 4; k++) { const r = Math.sqrt(k / yd / 4); deposit(x + Math.cos(k * 2.4) * 0.5 * r, z + Math.sin(k * 2.4) * 0.6 * r, YDV / 4, 0.25, 0); } while (queue.length) slump(); v0 = vol(); made = gold(); };
  const loose = (x0, x1, z0, z1) => { let s = 0; for (let ix = Math.ceil(x0 / CS); ix <= x1 / CS; ix++) for (let iz = Math.ceil(z0 / CS); iz <= z1 / CS; iz++) s += fill[vi(ix, iz)]; return s * CELL / YDV; }; // yards of loose dirt in a rectangle
  park(dz, 52, 44.5, 0); PL.veh = dz; inp.C = null; inp.dig = 1; inp.w = 1; run(240); const dug1 = dz.pile, x1 = dz.x; inp.dig = 0; run(300); inp.w = 0;
  const far1 = dz.pile, rows = [loose(x1 + 3, dz.x + dz.hl, 45.6, 47), loose(x1 + 3, dz.x + dz.hl, 42, 43.4)];
  ok(dug1 > 7 * YDV && groundAt(55, 44.5) < orig[vi(220, 178)] - 0.1 && dz.x > x1 + 4 && far1 > 4 * YDV && far1 < dug1 && Math.min(...rows) > 0.5, 'the dozer cuts with its blade down and pushes what it cuts ahead as a pile: ' + (dug1 / YDV).toFixed(1) + ' yd in 4 s, ' + (orig[vi(220, 178)] - groundAt(55, 44.5)).toFixed(2) + ' m deep, and ' + (dz.x - x1).toFixed(1) + ' m on it still has ' + (far1 / YDV).toFixed(1) + ' yd, with ' + rows.map(r => r.toFixed(1)).join(' and ') + ' yd run off to the sides');
  ok(Math.abs(vol() - v0) < 0.02 && Math.abs(gold() - made) < 0.05, 'volume and gold are kept by the blade: ' + (vol() - v0).toExponential(1) + ' m3, $' + (gold() - made).toExponential(1));
  { const c = Math.cos(SL.yaw), s = Math.sin(SL.yaw), in0 = HOP.v + S.tail * YDV; for (const o of VEHS) if (o !== dz && Math.hypot(o.x - SL.x, o.z - SL.z) < 16) park(o, 100, 50, 0); park(dz, SL.x - c * 9, SL.z - s * 9, SL.yaw); mound(SL.x - c * 5, SL.z - s * 5, 8); inp.w = 1; run(600); inp.w = 0;
    const a = (dz.x - SL.x) * c + (dz.z - SL.z) * s, got = (HOP.v + S.tail * YDV - in0) / YDV;
    ok(got > 6 && Math.abs(vol() - v0) < 0.02 && Math.abs(gold() - made) < 0.05, 'a heap of 8 yd pushed up to the hopper goes into it, with what the blade cuts on the way: ' + got.toFixed(1) + ' yd');
    ok(Math.abs(-a - (HOP_R + dz.hl - 1.2)) < 0.1 && inHop(dz.x + c * (dz.hl + 0.4), dz.z + s * (dz.hl + 0.4)), 'driven at the hopper, the dozer stops with its blade over it and its tracks short of it: ' + (-a - HOP_R).toFixed(1) + ' m from its wall');
    { // a raised blade spreads a pile; machines level what they cross
      park(dz, 10, 44.5, 0); mound(14, 44.5, 6); const top = () => { let m = 0; for (let ix = 40; ix <= 90; ix++) for (let iz = 162; iz <= 194; iz++) m = Math.max(m, fill[vi(ix, iz)]); return m; }, t0 = top(); inp.dump = inp.w = 1; run(240); inp.dump = inp.w = 0;
      ok(dz.x > 16 && top() < 0.75 * t0 && Math.abs(vol() - v0) < 0.02 && Math.abs(gold() - made) < 0.05, 'driven over a heap with its blade raised, the dozer spreads it: ' + t0.toFixed(2) + ' m high before, ' + top().toFixed(2) + ' after');
      const z0 = 39, patch = () => { for (let ix = 40; ix <= 72; ix++) for (let iz = 152; iz <= 160; iz++) { const i = vi(ix, iz); if (fill[i] > 0) { G.creekV += takeTop(i, fill[i], 0)[0]; touch(ix, iz); } if ((ix + iz) % 4 === 0) lay(ix, iz, 0.12, 0.01, 0); } while (queue.length) slump(); }; // little heaps of dirt, a metre apart, on the bench
      const rough = () => { let s = 0; for (let ix = 44; ix <= 68; ix++) for (let iz = 154; iz <= 158; iz++) { const i = vi(ix, iz); s += Math.abs(hgt[i] - (hgt[i - VZ] + hgt[i + VZ] + hgt[i - 1] + hgt[i + 1]) / 4); } return s; };
      const pass = m => { patch(); made = gold(); v0 = vol(); const r0 = rough(); park(m, 7, z0, 0); PL.veh = m; if (m.blade !== undefined) m.blade = RAISE; inp.w = 1; inp.dump = m === dz ? 1 : 0; let n = 0; while (m.x < 20 && n++ < 900) run(1); inp.w = inp.dump = 0; return rough() / r0; };
      const kt = pass(tr), okT = Math.abs(vol() - v0) < 0.02 && Math.abs(gold() - made) < 0.05, kd = pass(dz), okD = Math.abs(vol() - v0) < 0.02 && Math.abs(gold() - made) < 0.05;
      ok(kt < 0.85 && kt > 0.4 && kd < kt * 0.6 && okT && okD, 'machines level the ground they cross: one pass of the truck leaves ' + (kt * 100).toFixed(0) + '% of the bumps, one of the dozer with its blade up ' + (kd * 100).toFixed(0) + '%, and no dirt or gold is lost');
      patch(); for (let ix = 40; ix <= 72; ix++) for (let iz = 152; iz <= 160; iz++) { const i = vi(ix, iz); if (fill[i] > 0) { G.creekV += takeTop(i, fill[i], 0)[0]; G.creek += 0; touch(ix, iz); } } while (queue.length) slump();
      let worst = 0; const h0 = hgt.slice(); park(tr, 7, 44, 0); PL.veh = tr; inp.w = 1; run(300); inp.w = 0; for (let ix = 20; ix <= 100; ix++) for (let iz = 170; iz <= 182; iz++) if (fill[vi(ix, iz)] === 0) worst = Math.max(worst, Math.abs(hgt[vi(ix, iz)] - h0[vi(ix, iz)]));
      ok(tr.x > 15 && worst < 0.01, 'and smooth ground is left as it lies: the truck drove ' + (tr.x - 7).toFixed(0) + ' m over the bench and moved it ' + (worst * 1000).toFixed(1) + ' mm at the most');
      { // the springs. Setting the load by hand puts no dirt into the world, and it is taken off again
        const w = tr.load.v, R = [0, 1].map(q => { park(tr, 7, 44, 0); PL.veh = tr; tr.go = 0; tr.load.v = q * tr.cap; run(90); const rest = tr.sag; inp.w = 1; run(150); const x = tr.x; inp.w = 0; run(120); const on = tr.x - x; inp.w = inp.d = 1; let heel = 0; run(60); for (let k = 0; k < 60; k++) { run(1); heel = Math.max(heel, tr.heel); } inp.w = inp.d = 0; run(60); return [rest, on, heel, Math.abs(tr.sag - rest)]; }); tr.load.v = w; park(tr, 7, 44, 0); run(60);
        ok(R[0][0] > 0.08 * tr.s && Math.abs(R[1][0]) < 0.02 && R[1][1] > 1.4 * R[0][1] && R[1][1] < 2.5 && R.every(q => q[2] > 0.02 && q[2] < 0.15 && q[3] < 0.03), 'a full load sits a truck ' + ((R[0][0] - R[1][0]) * 100).toFixed(0) + ' cm down on its springs and it runs on ' + R[1][1].toFixed(1) + ' m when the driver lets go, empty ' + R[0][1].toFixed(1) + ' m. It leans ' + (R[1][2] * 57.3).toFixed(1) + '° out of a turn and comes to rest again');
      }
      { // the same way driven again and again is a road, and soaked it is mud, with ruts in it, until it has dried
        const z1 = 49, go = () => { park(tr, 8, z1, 0); PL.veh = tr; tr.go = 0; let n = 0; inp.w = 1; while (tr.x < 22 && n++ < 1200) run(1); inp.w = 0; return n / 60; }, soak = () => { for (let ix = 20; ix <= 110; ix++) for (let iz = 184; iz <= 208; iz++) { const i = vi(ix, iz); damp[i] = 255; trod[i] = 0; } };
        v0 = vol(); made = gold(); const first = go(); for (let k = 0; k < 8; k++) go(); const road = go(), h1 = hgt.slice(); soak(); const bog = go(); let rut = 0; for (let iz = 188; iz <= 204; iz++) rut = Math.min(rut, hgt[vi(60, iz)] - h1[vi(60, iz)]);
        const kept = Math.abs(vol() - v0) < 0.02 && Math.abs(gold() - made) < 0.05; for (let k = 0; k < 3900; k++) tickSkin(); const dry = go();
        ok(road < 0.9 * first && bog > 1.25 * first && rut < -0.01 && Math.abs(dry / first - 1) < 0.08 && kept, 'a way driven ten times is a road: the truck does 14 m in ' + road.toFixed(1) + ' s where it took ' + first.toFixed(1) + '. Soaked it is mud, ' + bog.toFixed(1) + ' s and ruts ' + (-rut * 100).toFixed(0) + ' cm deep, and a minute later it is dry again: ' + dry.toFixed(1) + ' s');
        // a skin of gravel on the same way: firm when it is soaked. Dirt spilled on it is a layer of its own, with its own gold, and comes off again
        for (let ix = 24; ix <= 100; ix++) for (let iz = 188; iz <= 204; iz++) lay(ix, iz, 0.08, 0, 0, 0.08); while (queue.length) slump(); soak(); const wet = go(), i = vi(60, 196), g0 = fgrav[i], t = [topType(i)];
        lay(60, 196, 0.2, 3, 0); t.push(topType(i)); const up = takeTop(i, 0.2, 0); t.push(topType(i)); lay(60, 196, 0.01, 0, 0); t.push(topType(i)); while (queue.length) slump(); damp.fill(0); v0 = vol(); made = gold();
        ok(wet < 1.1 * first && wet < 0.8 * bog && t.join() === [T_GRAV, T_FILL, T_GRAV, T_GRAV].join() && Math.abs(up[1] - 3) < 1e-4 && up[3] < 1e-6 && Math.abs(fgrav[i] - g0) < 1e-5, 'gravel laid on the same way makes it firm in the wet: ' + wet.toFixed(1) + ' s soaked. Dirt spilled on the gravel is ' + T_NAME[t[1]] + ' and brings its $' + up[1].toFixed(2) + ' back off with it, the ' + T_NAME[t[2]] + ' is still there under it, and a dusting does not hide it'); }
      { // the grade: over heaps and hollows the blade leaves a level, and from flat ground it cuts an even ramp
        patch(); for (let ix = 46; ix <= 66; ix += 5) for (let iz = 153; iz <= 159; iz++) { const i = vi(ix, iz); takeTop(i, fill[i], 0.25); touch(ix, iz); } while (queue.length) slump(); v0 = vol(); made = gold();
        const off = (a, b) => { let m = 0; for (let x = a; x <= b; x += 0.25) for (let z = z0 - 0.75; z <= z0 + 0.75; z += 0.25) m = Math.max(m, Math.abs(groundAt(x, z) - gradeAt(dz, x, z))); return m; }, pass = to => { inp.w = 1; let n = 0; while (dz.x < to && n++ < 900) run(1); inp.w = 0; };
        park(dz, 8.5, z0, 0); dz.blade = 0; PL.veh = dz; edge.g = 1; run(1); const r0 = off(11, 16); pass(19); for (let k = 0; k < 2; k++) { park(dz, 8.5, z0, 0); pass(19); } const r1 = off(11, 16), kept = Math.abs(vol() - v0) < 0.02 && Math.abs(gold() - made) < 0.05;
        for (let ix = 72; ix <= 140; ix++) for (let iz = 144; iz <= 168; iz++) { const i = vi(ix, iz); if (fill[i] > 0) { G.creekV += takeTop(i, fill[i], 0)[0]; touch(ix, iz); } } while (queue.length) slump(); // the spoil out of the way
        park(dz, 24, z0, 0); edge.g = 1; run(1); const x0 = dz.gx; for (let k = 0; k < 3; k++) { park(dz, 24, z0, 0); pass(x0 + 3); } const r2 = off(x0 + 0.5, x0 + 3), fall = groundAt(x0, z0) - groundAt(x0 + 3, z0); inp.dig = 1; run(2); const dug = !dz.hold; inp.dig = 0; edge.g = 1; run(1); edge.g = 1; run(1);
        ok(r0 > 0.2 && r1 < 0.06 && kept && r2 < 0.08 && Math.abs(fall - 0.54) < 0.08 && dug && dz.gk === 0, 'a dozer holds a grade: three passes over a slope with heaps and holes on it, ' + r0.toFixed(2) + ' m off level, leave it ' + (r1 * 100).toFixed(1) + ' cm off, and the ramp it cuts falls ' + fall.toFixed(2) + ' m in 3, ' + (r2 * 100).toFixed(1) + ' cm off its line at the most'); }
      { // the wheel: the blade strikes a bed of loose dirt off at the height it is set to, and a level that is held moves with it
        const strip = () => { for (let ix = 32; ix <= 140; ix++) for (let iz = 144; iz <= 168; iz++) { const i = vi(ix, iz); if (fill[i] > 0) { const t = takeTop(i, fill[i], 0); G.creekV += t[0]; G.creek += t[1]; touch(ix, iz); } } while (queue.length) slump(); }, mean = (a, b) => { let s = 0, n = 0; for (let x = a; x <= b; x += 0.25) for (let z = z0 - 0.5; z <= z0 + 0.5; z += 0.25) { s += fill[nearI(x, z)]; n++; } return s / n; };
        const job1 = S.job; S.job = null; const R = [0, 2, 4].map(up => { strip(); for (let ix = 46; ix <= 66; ix++) for (let iz = 148; iz <= 164; iz++) lay(ix, iz, 0.3, 0, 0); while (queue.length) slump(); park(dz, 8, z0, 0); PL.veh = dz; dz.rest = 0; if (up) { edge.wheel = -up; run(1); } inp.w = 1; let n = 0; while (dz.x < 13.5 && n++ < 900) run(1); inp.w = 0; return mean(11.75, 12.75); });
        edge.wheel = -99; run(1); const top = dz.rest; edge.wheel = 99; run(1); const low = dz.rest; edge.wheel = -6; run(1); const back = dz.rest === 0; strip(); park(dz, 24, z0, 0); edge.g = 1; run(1); const y0 = dz.gy; edge.wheel = 3; run(1); const moved = dz.gy - y0, txt = setTo(dz); edge.g = edge.wheel = 0; while (dz.gk) { edge.g = 1; run(1); } dz.rest = 0; strip(); S.job = job1;
        ok(R[0] < 0.03 && Math.abs(R[1] - 0.1) < 0.03 && Math.abs(R[2] - 0.2) < 0.03 && top === RAISE - NOTCH && Math.abs(low + CUT) < 1e-9 && back && Math.abs(moved + 0.15) < 1e-6 && txt === 'level −15 cm', 'the wheel sets the blade: one pass over 30 cm of loose dirt leaves ' + R.map(q => (q * 100).toFixed(0)).join(', ') + ' cm with the blade level, 10 and 20 cm up, and it moves a level that is held: ' + txt); }
      { // a hired driver: shown one trip of the truck, it waits for a load, hauls it to the same place, tips it and comes back. Climbing in takes the wheel back
        const z1 = 49, x0 = 9, w0 = S.wages, heap = () => loose(11, 22, z1 - 4, z1 + 4), clear = () => { for (let ix = 28; ix <= 108; ix++) for (let iz = 176; iz <= 216; iz++) { const i = vi(ix, iz); if (fill[i] > 0) { const t = takeTop(i, fill[i], 0); G.creekV += t[0]; G.creek += t[1]; touch(ix, iz); } } while (queue.length) slump(); }; clear();
        park(tr, x0, z1, 0); PL.veh = tr; empty(tr.load); v0 = vol(); made = gold(); const fillUp = () => { const h = 12 * YDV - tr.load.v; tr.load.v += h; v0 += h; }; fillUp();
        edge.h = 1; run(1); const seen = tr.say; inp.w = 1; run(220); inp.w = 0; run(20); inp.dig = 1; run(400); inp.dig = 0; run(10); const h1 = heap(), x1 = tr.x; edge.h = 1; run(1); const out = !PL.veh && !!tr.hand; run(840); const back = Math.hypot(tr.x - x0, tr.z - z1), say = tr.say; run(300); const still = Math.hypot(tr.x - x0, tr.z - z1);
        fillUp(); run(1700); const h2 = heap(), kept = Math.abs(vol() - v0) < 0.02 && Math.abs(gold() - made) < 0.05, d = pack().crew; PL.x = tr.x; PL.z = tr.z + tr.hw + 0.8; PL.y = groundAt(PL.x, PL.z); edge.e = 1; run(1); const mine = PL.veh === tr && !tr.hand && !tr.say; exitVeh(); recallCrew(d); const again = !!tr.hand && d.length === 1; quit(tr);
        ok(seen === 'showing the way' && out && x1 > x0 + 6 && back < 0.3 && still < 0.3 && say === 'waiting for a load' && h1 > 9 && h2 > h1 + 9 && kept && S.wages > w0 + 10 && mine && again, 'a hired driver repeats the trip it was shown: back ' + back.toFixed(2) + ' m from the start, it waited for a load, took it ' + (x1 - x0).toFixed(0) + ' m and tipped it on the same heap, ' + h1.toFixed(1) + ' yd and then ' + h2.toFixed(1) + ', for $' + (S.wages - w0).toFixed(0) + '. Climbing in takes the wheel back'); S.wages = 0; clear(); v0 = vol(); made = gold(); }
      { // a trip one driver knows serves the next truck: beside it, H twice. When nobody loads at the old end, that truck goes over to the way that is alive
        const z1 = 49, x0 = 9, way = (a, b) => { const W = []; for (let x = a; x <= b; x += 0.25) W.push([x, z1, 0, 0, 0]); W.push([b, z1, 0, 1, 1]); return W; }, dig = VEHS.find(q => q.kind === 'ex'), was = [dig.x, dig.z, dig.on, tr.x, tr.z, tr.yaw]; empty(tr.load); tr.crew = tr.hand = null; S.fleet.push('truck'); applyUpgrades(); const t2 = VEHS.filter(q => q.kind === 'truck' && q !== tr).pop(); dig.x = x0 - 5.5; dig.z = z1; dig.on = 1;
        crewOn(tr, way(x0, 17), true); park(t2, 14, z1 + 2, 0.3); PL.veh = t2; edge.h = 1; run(1); const alone = !t2.hand; run(20); const told1 = !!t2.mate; edge.h = 1; run(1); const joined = !!t2.hand && !PL.veh && t2.crew.P === tr.crew.P; run(60); const line = t2.say; quit(tr); tr.x = 40; tr.z = 60; let side = 0, px = t2.x, pz = t2.z; for (let k = 0; k < 300; k++) { run(1); side = Math.max(side, Math.hypot(t2.x - px, t2.z - pz)); px = t2.x; pz = t2.z; }
        const off = Math.hypot(t2.x - x0, t2.z - z1); dig.x = 18; crewOn(tr, way(11.75, 23), true); tr.crew.k = 60; run(700); const over = t2.crew && t2.crew.P === tr.crew.P;
        ok(alone && told1 && joined && line === 'waiting its turn' && off < 0.05 && side > 0.02 && side < 0.14 && over, 'a second truck takes the trip of the first with H twice: it falls in ' + (side * 100).toFixed(0) + ' cm a tick at most, waits its turn behind it (' + line + '), and goes over to the new cut when the old one lies idle: ' + [alone, told1, joined, off.toFixed(2), over].join(' '));
        { const here = [tr, t2].map(q => [q.x, q.z]), d = pack().crew, on = q => !!q.hand && [tr, t2].some((o, k) => o === q && Math.hypot(q.x - here[k][0], q.z - here[k][1]) < 0.01); quit(t2); quit(tr); recallCrew(d); const both = on(tr) && on(t2); quit(t2); quit(tr); recallCrew(d.slice(-1)); const own = VEHS.filter(q => q.hand).length === 1 && VEHS.indexOf(VEHS.find(q => q.hand)) === d[d.length - 1][2];
          ok(both && own && d.length === 2, 'a claim that is opened again finds each driver in the same machine, at the same place on its trip: ' + [both, own, d.length].join(' ')); }
        if (t2.hand) quit(t2); if (tr.hand) quit(tr); S.fleet.pop(); applyUpgrades(); [dig.x, dig.z, dig.on] = was; park(tr, ...was.slice(3)); S.wages = 0; PL.veh = null; v0 = vol(); made = gold(); }
      { // county jobs: each kind finds a place on held ground, wants work, and pays once the ground is as the marks say
        const c0 = S.cash, was = S.job, got = [], b0 = beat; for (const k of ['pad', 'cellar', 'bank', 'road', 'pond']) { const j = newJob(k); if (!j) continue; const was2 = k === 'pond' && [base, fill, hgt, LY, fgold, frock, fgrav, skin].map(a => [a, a.slice()]); S.job = j; const c1 = S.cash; beat = 0; tickJob(); const open = S.job === j && S.cash === c1 && j.pct < 0.9;
          onJob(j, i => { const ix = (i / VZ) | 0, iz = i - ix * VZ, h = hgt[i] - j.y; if (k === 'road') { lay(ix, iz, 0.1, 0, 0, 0.1); trod[i] = 200; } else if (h > 0) takeTop(i, Math.min(fill[i], h), Math.max(0, h - fill[i])); else if (k !== 'cellar') lay(ix, iz, -h, 0, 0); if (k === 'pond') addWater(ix, iz, 0.3); });
          tickJob(); if (was2) { onJob(j, i => wat[i] = 0); wetBox(); for (const [a, b] of was2) a.set(b); glAll = true; } if (open && !S.job && S.cash === c1 + j.pay && j.pay >= 250 && j.pay < 2500) got.push(k + ' $' + j.pay); }
        ok(got.length === 5 && S.ducks.length === 1, 'the county pays for earthwork on your own ground the moment it is as marked: ' + got.join(', '));
        { const j = S.job = newJob('pad'), v = firstRig('ex'), p = [v.x, v.z, PL.veh, S.step]; v.x = j.x0 - 3; v.z = j.z0; PL.veh = v; S.step = 0; empty(v.load); jobAt = S.time; const on = coachText(); jobAt = -99; const off = onTheJob(v); [v.x, v.z, PL.veh, S.step] = p; S.job = null; ok(/paid at 90%/.test(on) && !off, 'the job line stays while the miner works on the job: ' + on.replace(/<[^>]+>/g, '').slice(0, 60)); }
        { // the county keeps that ground: nobody digs it, what is spilled on it comes off, and a building stands there, solid. The first of them buys gold
          const [pd, hs] = ['pad', 'cellar'].map(k => S.built.find(b => b.k === k)), at = [PL.x, PL.z, PL.veh, S.gold, S.cash, G.sold], V0 = VEHS.map(v => [v.x, v.z]); VEHS.forEach(v => { v.x = v.z = 3; }); PL.veh = null; PL.x = PL.z = 2; beat = 0; tickJob(); VEHS.forEach((v, k) => { [v.x, v.z] = V0[k]; });
          const ix = Math.round(pd.x0 / CS) + 2, iz = Math.round(pd.z0 / CS) + 2, i = vi(ix, iz), a = vol(), h = hgt[i], none = takeTop(i, 0.4, 0.4)[0] === 0 && hgt[i] === h && loosen(i, 0.5, 1, RIPTO) === 0; lay(ix, iz, 0.3, 0, 0); const off = takeTop(i, 9, 9)[0] / CELL; G.creekV += off * CELL; const kept = Math.abs(vol() - a - 0.3 * CELL) < 1e-4;
          pd.at = -99; PL.x = pd.x - Math.sin(pd.yaw) * pd.s * (pd.hw + 1); PL.z = pd.z + Math.cos(pd.yaw) * pd.s * (pd.hw + 1); PL.y = groundAt(PL.x, PL.z); const desk = !!counter(), g0 = G.sold + S.gold; S.gold += 5; sellGold(); const paid = S.cash - at[4], tr1 = VEHS[0], wall = !!inside(pd.x, pd.z) && !!bump({ ...tr1, x: pd.x - 9, z: pd.z, y: pd.y }, pd.x, pd.z, 0);
          ok(pd.b === 'assay office' && hs.b === 'house' && pd.hl && hs.hl && none && Math.abs(off - 0.3) < 1e-3 && kept && desk && Math.abs(paid - (at[3] + 5) * saleMult()) < 0.01 && S.gold === 0 && Math.abs(G.sold - g0 - 5) < 1e-6 && wall, 'the county builds on that ground and keeps it: ' + [pd.b, hs.b].join(' and ') + ', no digging ' + none + ', ' + (off * 100).toFixed(0) + ' cm spilled on it comes off, its office pays ' + money(paid) + ' for the poke, and its walls are solid ' + wall);
          [PL.x, PL.z, PL.veh, S.gold, S.cash, G.sold] = at; S.built = []; pub.fill(0); }
        S.ducks = []; S.cash = c0; S.job = was; beat = b0; while (queue.length) slump(); v0 = vol(); made = gold(); }
      { // powder: a charge breaks frozen ground to loose and throws some of it, and no dirt and no gold is lost
        let i0 = -1; for (let i = VZ * 20; i < NV - VZ * 20 && i0 < 0; i += 7) { const iz = i % VZ; if (iz > 14 && iz < NZ - 14 && kind[i] === 1 && dF[i] > 0.5 && fill[i] === 0 && [-10, 10, -10 * VZ, 10 * VZ].every(d => own[i + d] && wat[i + d] === 0)) i0 = i; }
        const x = ((i0 / VZ) | 0) * CS, z = (i0 % VZ) * CS, a = vol(), g0 = gold(), h0 = hgt[i0], b0 = base[i0], pw = S.up.powder, at = [PL.x, PL.z, PL.powAt]; S.up.powder = 1; PL.veh = null; PL.x = x - 1; PL.z = z; PL.powAt = 0; PL.aim.x = x; PL.aim.z = z; setCharge(); setCharge(); const one = BOOMS.length === 1; PL.x = x - 9; run(FUSE * 60 + 5); const flew = balls.length; run(400);
        ok(i0 >= 0 && one && flew > 60 && b0 - base[i0] > 1 && fill[i0] > 0.5 && h0 - hgt[i0] > 0.15 && Math.abs(vol() - a) < 0.05 && Math.abs(gold() - g0) < 0.5, 'a powder charge breaks frozen ground ' + (b0 - base[i0]).toFixed(2) + ' m deep, leaves a crater ' + (h0 - hgt[i0]).toFixed(2) + ' m deep and throws ' + flew + ' lumps, books ' + (vol() - a).toExponential(1) + ' m3 $' + (gold() - g0).toExponential(1)); S.up.powder = pw; PL.x = at[0]; PL.z = at[1]; v0 = vol(); made = gold(); }
      { // the lip of a fresh heap gives way under a machine, a packed one holds, and none of it is lost
        const tr = VEHS.find(q => q.kind === 'truck'), all = [base, fill, fgold, frock, fgrav, trod, wat, skin, LY], was = all.map(q => q.slice()), a0 = [tr.x, tr.z, tr.yaw]; wat.fill(0);
        let y = 0; for (let ix = 40; ix <= 100; ix++) for (let iz = 168; iz <= 216; iz++) y = Math.max(y, rock[vi(ix, iz)]);
        const lip = [0, 255].map(w => { for (let ix = 40; ix <= 100; ix++) for (let iz = 168; iz <= 216; iz++) { const i = vi(ix, iz); bare(i); base[i] = y; setH(i); if (iz <= 190) lay(ix, iz, 1.5, 0, 0); } while (queue.length) slump(); trod.fill(w);
          let z = 45; while (groundAt(17, z) > groundAt(17, 45) - 0.1) z += 0.05; const h = groundAt(17, z), a = vol(); for (let k = 0; k < 240; k++) { tr.x = 13 + k / 30; tr.z = z - tr.hw; tr.yaw = 0; liftWalls(); packUnder(tr); slump(); } return [h - groundAt(17, z), vol() - a]; });
        ok(lip[0][0] > 0.12 && lip[1][0] < 0.06 && lip.every(q => Math.abs(q[1]) < 1e-3), 'the lip of a fresh heap gives way under a truck by ' + (lip[0][0] * 100).toFixed(0) + ' cm, a packed one by ' + (lip[1][0] * 100).toFixed(0) + ', and no dirt is lost: ' + lip.map(q => q[1].toFixed(4)));
        [tr.x, tr.z, tr.yaw] = a0; liftWalls();
        // wet slopes: soaked loose dirt lies flatter than dry, and none of it is lost. Both heaps stand on the same level ground
        const peak = [0, 255].map(w => { for (let ix = 40; ix <= 100; ix++) for (let iz = 168; iz <= 216; iz++) { const i = vi(ix, iz); bare(i); base[i] = y; setH(i); } trod.fill(0); const was = damp.slice(), a = vol(); damp.fill(w); for (let k = 0; k < 40; k++) { deposit(17.5, 48, 0.04); while (queue.length) slump(); } const h = fill[vi(70, 192)]; damp.set(was); return [h, vol() - a - 1.6]; });
        ok(peak[1][0] < 0.8 * peak[0][0] && peak[1][0] > 0.3 * peak[0][0] && Math.abs(peak[0][1]) + Math.abs(peak[1][1]) < 0.02, 'soaked dirt slumps: a heap stands ' + peak[0][0].toFixed(2) + ' m dry and ' + peak[1][0].toFixed(2) + ' m wet');
        all.forEach((q, k) => q.set(was[k])); for (let i = 0; i < NV; i++) setH(i); wetBox(); glAll = true; touch(40, 168); touch(100, 216); v0 = vol(); made = gold(); }
      { // trees: a machine goes through one and it comes down, one whose roots are dug out falls too, one left alone stands, and none of the felled is back when the claim is opened again
        const x0 = 8.5, put = (x, z) => { const i = nearI(x, z); trod[i] = 0; if (fill[i] > 0) takeTop(i, fill[i], 0); base[i] = orig[i]; setH(i); const t = { x, z, y: groundAt(x, z), in: true, soft: false, h: 4, a: 0, c: 0.5, tip: 0, w: 0, t: 0 }; TREES.unshift(t); TREES.n++; return t; }, hit = put(15, 49), cut = put(15, 46), left = put(15, 43.5);
        park(dz, x0, 49, 0); PL.veh = dz; inp.dump = inp.w = 1; run(240); inp.dump = inp.w = 0; const far = dz.x, down = hit.t; { const i = nearI(cut.x, cut.z); takeTop(i, 0, 0.3); touch(60, 184); } run(240); const all = [hit, cut, left].map(t => t.tip); for (const t of [hit, cut, left]) t.t = t.tip = 0; TREES.fresh = true; run(1);
        ok(down > 0 && far > x0 + 7 && all[0] > 1.2 && all[1] > 1.2 && !all[2] && hit.t > 6 && cut.t > 6 && !left.t, 'a tree in the way of a machine comes down and does not slow it, one with its roots dug out falls, the one beside them stands, and the felled stay felled'); TREES.splice(0, 3); TREES.n -= 3; v0 = vol(); made = gold(); }
      PL.veh = dz; made = gold(); v0 = vol(); }
  }
  S.fleet = S.fleet.filter(id => id !== 'truck'); S.up.sluice = 0; applyUpgrades(); // the plant is gone again, the dozer stays for the ripper
  // a shovel will not cut hardpan. (Bare hardpan made by hand: the books are not checked after this.)
  for (let ix = 216; ix <= 268; ix++) for (let iz = 122; iz <= 150; iz++) { const i = vi(ix, iz); bare(i); base[i] = orig[i] - dG[i] - 0.3; setH(i); touch(ix, iz); } // a floor of bare hardpan, 13 m by 7 m
  const tmp = newLoad(), gy = groundAt(60, 33.5) - 0.2, a1 = dig(tmp, 1, 60, gy, 33.5, 0.3, Infinity, 1), st = DIG.stop;
  ok(a1 === 0 && st === T_HARDPAN, 'a shovel will not cut hardpan');
  { // parcels: ground that is not held does not dig. Parcels are surveyed on all four sides of held ground. One sells, and more are surveyed beyond it; the others stand as they were.
    const all = S.land, keep = [S.cash, S.spent]; S.land = []; S.offers = []; stake(); S.cash = 1e5;
    const O = S.offers.slice(), sides = new Set(O.map(o => o.x1 <= DISC.x0 ? 'w' : o.x0 >= DISC.x1 ? 'e' : o.z1 <= DISC.z0 ? 's' : 'n'));
    const P = O.find(o => o.x1 - o.x0 >= 8 && o.z1 - o.z0 >= 8 && !lotInfo(o).creek && !/frost|reef/.test(lotInfo(o).mix.map(m => m[1].k).join())), px = (P.x0 + P.x1) / 2, pz = (P.z0 + P.z1) / 2, ly = groundAt(px, pz) - 0.2;
    const o1 = dig(tmp, 1, px, ly, pz, 0.3, Infinity), off = DIG.off, no = !buy('p:0') && !buy('p:999') && !buy('p:-1') && !buy('p:x') && !buy('p:__proto__') && !buy('p:1.5');
    const sold = buy('p:' + P.n) && S.cash === 1e5 - P.c && !buy('p:' + P.n) && held(P), o2 = dig(tmp, 1, px, ly, pz, 0.3, Infinity);
    const fresh = S.offers.filter(o => !O.includes(o)), stood = O.every(o => o === P || S.offers.includes(o)), seen = new Set(); let clean = true;
    for (const r of [...S.land, ...S.offers]) for (let x = r.x0; x < r.x1; x += LOT) for (let z = r.z0; z < r.z1; z += LOT) { if (seen.has(x + ',' + z)) clean = false; seen.add(x + ',' + z); }
    const touch = S.offers.every(o => S.land.some(h => touching(o, h))), kinds = new Set(geo), sizes = new Set(S.offers.map(o => lotInfo(o).area)), prices = new Set(S.offers.map(o => o.c)), mixed = S.offers.some(o => lotInfo(o).mix.length > 1);
    ok(o1 === 0 && off && no && sold && o2 > 0 && sides.size === 4 && fresh.length > 0 && fresh.every(o => touching(o, P)) && stood && clean && touch && kinds.size === 6 && sizes.size >= 5 && prices.size >= 5 && mixed, 'ground that is not held does not dig; parcels are surveyed on all four sides of held ground, one sells and ' + fresh.length + ' more are surveyed beyond it, and they differ in size, ground and price: ' + S.offers.map(o => 'Lot ' + o.n + ' ' + lotInfo(o).area + ' m2 ' + lotInfo(o).plain + ' ' + money(o.c)).join('; '));
    [S.cash, S.spent] = keep; S.land = all; S.offers = []; stake(); }
  tailAcc = 0; v0 = vol(); made = gold(); S.up.ripper = 1; park(dz, 56.5, 34, 0); dz.rip = true; const h0 = groundAt(60.1, 34.1), ih = vi(241, 136); inp.w = inp.dump = 1; run(300); inp.w = inp.dump = 0; dz.rip = false;
  const a3 = dig(newLoad(), 1, 60.25, hgt[ih] - 0.2, 34, 0.3, Infinity, 1);
  ok(fill[ih] > 0.4 && topType(ih) === T_FILL && a3 > 0 && Math.abs(vol() + a3 - v0) < 0.02 && Math.abs(gold() - made) < 50, 'the ripper turns hardpan to loose dirt where it lies, and then a shovel digs it: ' + fill[ih].toFixed(2) + ' m loosened, dozer at x ' + dz.x.toFixed(1) + ', shovel took ' + a3.toFixed(3) + ', top is ' + T_NAME[topType(ih)] + ', books ' + (vol() + a3 - v0).toExponential(1));
  // the rock breaker on reef quartz
  let reef = -1; for (let i = 0; i < NV && reef < 0; i++) if (kind[i] === 2 && i % VZ > 110 && i % VZ < 160) reef = i;
  const rx = ((reef / VZ) | 0) * CS, rz = (reef % VZ) * CS; S.up.breaker = 1;
  { const at = [PL.x, PL.z], fl = S.flags, n = S.stats.samples; S.flags = []; PL.x = rx; PL.z = rz; finishProspect(); const f = S.flags[0], all = { ...f, s: null, w: null }, t = S.t, pu = S.up.pump; S.t = 300; S.up.pump = 1; const p = holeAt(f, 5, 1, 400, 1)[0], q = holeAt(all, 5, 1, 400, 1)[0]; /* as if the creek were not beside it */ S.t = t; S.up.pump = pu; S.flags = fl; S.stats.samples = n; [PL.x, PL.z] = at;
    ok(f.s && f.s.length === f.c.length && f.s.every((v, k) => v <= f.c[k]) && inQuartz(f) && !inQuartz(all) && p < 0.5 * q, 'a sample on a reef says that the gold is in quartz, and the guide counts only what a bucket digs: $' + p.toFixed(0) + ' in place of $' + q.toFixed(0)); }
  for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { const i = reef + a * VZ + b; if (kind[i] === 2) { base[i] = orig[i] - dF[i]; setH(i); touch((i / VZ) | 0, i % VZ); } } // the cover stripped off the reef
  park(v, rx - 3.6, rz, 0); v.cab = 0; PL.veh = v; v.tool = 1; v0 = vol(); made = gold();
  inp.C = { x: rx, z: rz }; inp.dig = 1; run(900); inp.dig = 0; v.tool = 0;
  ok(reef >= 0 && fill[reef] > 0.3 && frock[reef] > 0.05 && Math.abs(vol() - v0) < 0.02 && Math.abs(gold() - made) < 0.05, 'the rock breaker shatters reef quartz to rubble where it stands: ' + fill[reef].toFixed(2) + ' m loosened, ' + frock[reef].toFixed(2) + ' m of it rubble, at x ' + rx.toFixed(1) + ', books ' + (vol() - v0).toExponential(1) + ' m3 $' + (gold() - made).toExponential(1));
  inp.C = null; PL.veh = null; S.fleet = ['mini']; S.up.ripper = S.up.breaker = 0; applyUpgrades(); // back to a hand outfit with a mini excavator
  { // the blade of the mini excavator, on the hardpan floor: held down it pushes a heap that stands above the tracks along, and let go it lifts over it
    for (let ix = 236; ix <= 240; ix++) for (let iz = 142; iz <= 146; iz++) lay(ix, iz, 0.4, 0, 0);
    park(v, 55.5, 36, 0); v.cab = 0; v0 = vol(); made = gold(); PL.veh = v; const b0 = base[vi(238, 144)]; inp.w = inp.f = 1; run(180); const got = v.bl.pile, left = loose(58.8, 60.2, 35.4, 36.6); inp.f = 0; run(60); inp.w = 0; PL.veh = null;
    ok(got > 0.5 * YDV && left < 0.8 && base[vi(238, 144)] === b0 && Math.abs(vol() - v0) < 0.02 && Math.abs(gold() - made) < 0.05, 'the blade of the mini excavator pushes a heap along while F is held: ' + (got / YDV).toFixed(1) + ' yd ahead of it, ' + left.toFixed(1) + ' of 3.1 yd left where the heap was'); }
  { // a hired digger: shown one bucket, it takes the ground down level there and heaps it where it was shown, and it stops when nothing more comes out
    const v = VEHS.find(q => q.kind === 'ex'), all = [base, fill, fgold, frock, fgrav, trod, wat, damp, skin, LY], was = all.map(q => q.slice()), w0 = S.wages; let y = 0; for (let ix = 40; ix <= 100; ix++) for (let iz = 164; iz <= 216; iz++) y = Math.max(y, rock[vi(ix, iz)]);
    { // a fresh face of undug ground, steeper than it can rest: it stands until its foot is dug out
      const cut = (a, b, h) => { for (let ix = 60; ix <= 80; ix++) for (let iz = a; iz <= b; iz++) { const i = vi(ix, iz), d = h(iz); if (d > 0) { takeTop(i, fill[i], d); setH(i); touch(ix, iz); } } }, undug = () => { let q = 0; for (let ix = 56; ix <= 84; ix++) for (let iz = 170; iz <= 204; iz++) q += base[vi(ix, iz)]; return q * CELL / YDV; };
      cut(180, 192, iz => Math.min(1.2, (192 - iz) * CS * 1.5)); run(90); const b0 = undug(); run(60); const b1 = undug(); cut(186, 188, () => 0.5); const b2 = undug(), a = vol(), g = gold(); let n = 0, b3 = b2; for (let k = 0; k < 240; k++) { run(1); const u = undug(); if (u !== b3) { n = k; b3 = u; } } // this bank only: another one on the claim may give way meanwhile
      ok(Math.abs(b0 - b1) < 0.01 && b2 - b3 > 1 && n > 2 && n < 120 && Math.abs(vol() - a) < 0.02 && Math.abs(gold() - g) < 0.05, 'a steep fresh face stands, and when its foot is dug out a slab of ' + (b2 - b3).toFixed(1) + ' yd comes down in ' + (n / 60).toFixed(1) + ' s, all of it kept as loose dirt'); }
    for (let ix = 40; ix <= 100; ix++) for (let iz = 164; iz <= 216; iz++) { const i = vi(ix, iz); bare(i); base[i] = y; wat[i] = 0; lay(ix, iz, 1.2, 0.01, 0); } while (queue.length) slump(); park(v, 17, 47, 0); v.cab = 0; empty(v.load); PL.veh = null; PL.x = 13; PL.z = 43; run(2);
    const cut = () => loose(19.8, 22.2, 45.8, 48.2), heap = () => loose(15.8, 18.2, 50.8, 53.2), a = vol(), g = gold(), c0 = cut(), h0 = heap(); crewOn(v, [[v.x, v.z, 0, 0, 0], [21, 47, 0, 1, 0], [17, 52, 0, 2, 0]]); const on = !!v.hand; run(900); const c1 = cut(), h1 = heap(), d = pack().crew, told = () => { crewHud(); return $('pCrew').hidden ? '' : $('pCrew').textContent; }, busy = told(), paid = S.wages - w0, me = [PL.x, PL.y, PL.z]; enterVeh(v); run(10); exitVeh(); [PL.x, PL.y, PL.z] = me; const stayed = !!v.hand; quit(v); recallCrew(d); const again = !!v.hand && typeof v.say === 'string'; let n = 0; while (v.hand && n++ < 400) run(60);
    const kept = Math.abs(vol() - a) < 0.02 && Math.abs(gold() - g) < 0.05; ok(paid > 5 && stayed && !v.on && /(digging|dumping) · (\d+ ft to go|nearly done)/.test(busy) && /stopped/.test(told()) && on && again && c0 - c1 > 5 && h1 - h0 > 5 && kept && n < 400, 'a hired digger takes ' + (c0 - c1).toFixed(0) + ' yd out of the cut it was shown in 15 s and heaps ' + (h1 - h0).toFixed(0) + ' beside it, is paid for it, goes on when you climb in and out, remembers the job in a save, shows in the crew panel, and stops by itself after ' + n + ' s more');
    { // a truck out of reach: the driver says so and stops, and does not fill the ground beside it
      for (let ix = 40; ix <= 100; ix++) for (let iz = 164; iz <= 216; iz++) fgold[vi(ix, iz)] += 4; // pay, or the driver throws it aside
        S.fleet.push('truck'); applyUpgrades(); const t = VEHS.find(q => q.kind === 'truck'), go = (z, s) => { quit(v); empty(v.load); empty(t.load); park(t, 17, z, 0); crewOn(v, [[17, 47, 0, 0, 0], [13.6, 47, 0, 1, 0], [t.x, t.z, 0, 2, 1]]); let n = 0; while (v.hand && n++ < s) run(60); return n; }, n = go(39.4, 40), far = t.load.v / YDV, left = !v.hand; go(41.8, 15);
      ok(left && far < 3 && v.hand && t.load.v / YDV > 10, 'a hired digger stops after ' + n + ' s when its dirt misses the truck, and puts ' + (t.load.v / YDV).toFixed(0) + ' yd in one that stands near in 15 s'); empty(t.load); quit(v); S.fleet.pop(); applyUpgrades(); }
    quit(v); crewHud(); empty(v.load); while (balls.length) killBall(0); S.wages = w0; all.forEach((q, k) => q.set(was[k])); for (let i = 0; i < NV; i++) setH(i); wetBox(); glAll = true; touch(40, 164); touch(100, 216); run(2); v0 = vol(); made = gold(); }
  { // the new iron: a wheel loader, belts, a monitor, a dredge and a trommel
    S.fleet = ['mini', 'loader', 'mon', 'dredge', 'scraper']; S.up.sluice = 1; S.up.belt = 2; applyUpgrades(); SITE = null; tickPlant();
    const ld = VEHS.find(q => q.kind === 'loader'), mn = VEHS.find(q => q.kind === 'mon'), dr = VEHS.find(q => q.kind === 'dredge'), park = (m, x, z, yaw) => { m.x = x; m.z = z; m.yaw = yaw; m.y = pose(x, z, yaw, m.hl, m.hw).y; m.pitch = m.roll = 0; }, took = () => HOP.v + S.tail * YDV;
    const books = () => Math.abs(vol() - v0) < 0.02 && Math.abs(gold() - made) < 0.05, cs = Math.cos(SL.yaw), sn = Math.sin(SL.yaw);
    { // the loader takes a heap and none of the ground under it, and tips it into the hopper
      { let y = 1e9; const all = f => { for (let ix = 76; ix <= 150; ix++) for (let iz = 176; iz <= 192; iz++) f(vi(ix, iz), ix, iz); }; all(i => y = Math.min(y, base[i])); all((i, ix, iz) => { bare(i); base[i] = Math.max(rock[i], y); setH(i); touch(ix, iz); }); } // level ground: a county pad of an earlier check may lie here
      for (let ix = 104; ix <= 114; ix++) for (let iz = 180; iz <= 188; iz++) lay(ix, iz, 0.5, 0.5, 0); v0 = vol(); made = gold();
      const ib = vi(108, 184), b0 = base[ib]; park(ld, 21, 46, 0); PL.veh = ld; inp.dig = inp.w = 1; run(200); inp.dig = inp.w = 0; const got = ld.load.v, kept = base[ib] === b0 && fill[ib] < 0.01 && books();
      const d = HOP_R + ld.hl - 0.3, in0 = took(); park(ld, SL.x - cs * d, SL.z - sn * d, SL.yaw); inp.dump = 1; run(120); inp.dump = 0; PL.veh = null;
      ok(got > 10 * YDV && kept && ld.load.v === 0 && Math.abs(took() - in0 - got) < 1e-6 && books(), 'a wheel loader scoops a heap of loose dirt and none of the ground under it, and tips it into the hopper: ' + (got / YDV).toFixed(1) + ' yd'); }
    { // the scraper shaves standing ground into its bowl and lays it down again in a strip. Holding a level it cuts the high and fills the low, and no farther
      const sc = VEHS.find(q => q.kind === 'scraper'), z = 46, keep = new Map(); let y0 = 1e9; for (let ix = 52; ix <= 200; ix++) for (let iz = 174; iz <= 194; iz++) y0 = Math.min(y0, orig[vi(ix, iz)]); for (let ix = 52; ix <= 200; ix++) for (let iz = 174; iz <= 194; iz++) { const i = vi(ix, iz); keep.set(i, [base[i], own[i]]); own[i] = 1; } const flatten = () => { for (const i of keep.keys()) { if (fill[i] > 0) G.creekV += takeTop(i, fill[i], 0)[0]; base[i] = Math.max(rock[i], y0); setH(i); touch((i / VZ) | 0, i % VZ); } while (queue.length) slump(); }; flatten();
      v0 = vol(); made = gold(); park(sc, 17, z, 0); PL.veh = sc; inp.w = 1; run(30); const x0 = sc.x, h0 = groundAt(x0 + 6, z); inp.dig = 1; let t = 0; while (sc.load.v < sc.cap - 1e-6 && t++ < 900) run(1); inp.dig = 0; const full = sc.load.v / YDV, deep = h0 - groundAt(x0 + 6, z), x1 = sc.x + 1, h1 = groundAt(x1 + 5, z);
      run(20); inp.dump = 1; let t2 = 0; while (sc.load.v > 0 && t2++ < 900) run(1); inp.dump = 0; const high = groundAt(x1 + 5, z) - h1, ok1 = books(); inp.w = 0; run(60);
      ok(full > 23.9 && t < 600 && deep > 0.08 && deep < 0.35 && high > 0.05 && high < 0.3 && ok1, 'a scraper shaves ' + full.toFixed(0) + ' yd of standing ground into its bowl in ' + (t / 60).toFixed(1) + ' s, a slice ' + (deep * 100).toFixed(0) + ' cm deep, and lays it again ' + (high * 100).toFixed(0) + ' cm thick');
      flatten(); for (let ix = 86; ix <= 98; ix++) for (let iz = 180; iz <= 188; iz++) lay(ix, iz, 0.3, 0.1, 0); for (let ix = 112; ix <= 122; ix++) for (let iz = 180; iz <= 188; iz++) { const i = vi(ix, iz); if (fill[i] > 0) G.creekV += takeTop(i, fill[i], 0)[0]; base[i] = Math.max(rock[i], y0 - 0.25); setH(i); touch(ix, iz); } while (queue.length) slump();
      const off = () => { let m = 0; for (let x = 20; x <= 32; x += 0.5) for (const b of [-0.6, 0, 0.6]) m = Math.max(m, Math.abs(groundAt(x, z + b) - sc.gy)); return m; }; v0 = vol(); made = gold(); park(sc, 14, z, 0); run(2); edge.g = 1; run(1); sc.gy = groundAt(17.2, z); const was = off();
      for (let p = 0; p < 4; p++) { park(sc, 14, z, 0); inp.w = 1; run(20); while (sc.x < 27) { inp.dig = 1; run(1); } inp.dig = 0; while (sc.x < 34) { inp.dump = 1; run(1); } inp.dump = 0; inp.w = 0; run(10); } const now = off(), held = sc.gk === 1; PL.veh = null; run(2);
      ok(was > 0.2 && now < 0.1 && held && books() && sc.gk === 0, 'and holding a level it takes ground ' + (was * 100).toFixed(0) + ' cm off the line to ' + (now * 100).toFixed(0) + ' cm in four passes');
      empty(sc.load); for (const [i, [b, o]] of keep) { if (fill[i] > 0) takeTop(i, fill[i], 0); base[i] = b; own[i] = o; setH(i); touch((i / VZ) | 0, i % VZ); } while (queue.length) slump(); v0 = vol(); made = gold(); }
    { // two belts in a line carry what is put in the bin of the first into the hopper; a belt over open ground makes a heap, and takes what is poured into its bin by hand
      let st = null; for (let a = 0; a < 6.3 && !(st && st.ok); a += 0.2) st = beltSite(SL.x - Math.cos(a) * BELT_L, SL.z - Math.sin(a) * BELT_L, a);
      placeBelt(st, 0); const st2 = beltSite(st.x - Math.cos(st.yaw + 0.5) * BELT_L, st.z - Math.sin(st.yaw + 0.5) * BELT_L, st.yaw + 0.5); placeBelt(st2, 1);
      BELTS[1].load = { v: 12 * YDV, g: 12, r: 0 }; v0 = vol(); made = gold(); const in0 = took(); run(180); const t3 = (took() - in0) / YDV; run(300);
      const line = st.ok && st2.ok && Math.abs(t3 - 3 * BELT_Q) < 0.2 && Math.abs(took() - in0 - 12 * YDV) < 1e-6 && books();
      put(18.6, 46); tap('v'); const ghost = PL.placing && PL.placing.k === 'v' && PL.placing.n === 0; PL.placing.yaw = 0; inp.C = { x: 20, z: 46 }; edge.click = 1; run(1); const b = BELTS[0], set = !PL.placing && b.x === 20 && b.z === 46;
      b.load = { v: 6 * YDV, g: 6, r: 0 }; PL.load = { v: 2 * YDV, g: 2, r: 0 }; v0 = vol(); made = gold(); inp.dump = 1; run(240); inp.dump = 0; run(360); inp.C = null;
      const heap = groundAt(b.st.B[0] + 0.3, b.st.B[2]) - (b.st.B[1] - 2);
      ok(line && ghost && set && PL.load.v === 0 && b.load.v === 0 && heap > 0.15 && books() && !beltSite(1, 46, 0).ok, 'two belts in a line carry 12 yards into the hopper at ' + (t3 / 3).toFixed(1) + ' yd a second; V sets a belt down, and it heaps what is poured into its bin under its far end, ' + heap.toFixed(2) + ' m high'); }
    { // the monitor: a ditch that falls to the hopper takes what the jet cuts into it. With no ditch the mud runs off with the water, and none is lost on the way
      const zc = 50, home = { ...SL }, keep = new Map(), cut = (ix, iz, t) => { const i = vi(ix, iz); if (base[i] <= t) return; keep.set(i, base[i]); base[i] = t; setH(i); touch(ix, iz); };
      Object.assign(SL, { x: 40, z: zc, yaw: Math.PI }); SITE = null; const h0 = groundAt(42, zc) - 0.4;
      for (let ix = 164; ix <= 208; ix++) for (let iz = zc * 4 - 2; iz <= zc * 4 + 2; iz++) cut(ix, iz, h0 + 0.03 * (ix * CS - 41));
      for (let ix = 224; ix <= 232; ix++) for (let iz = zc * 4 + 6; iz <= zc * 4 + 14; iz++) { cut(ix, iz, base[vi(ix, iz)] - 1.2); addWater(ix, iz, 1); } // a water hole beside the monitor
      run(5); park(mn, 56, zc + 2, 0); mn.cab = Math.atan2(-2, -3); PL.veh = mn; inp.C = { x: 53, z: zc }; v0 = vol(); made = gold(); const hb = groundAt(53, zc), in0 = took(); inp.dig = 1; run(600);
      const washed = (took() - in0) / YDV, down = hb - groundAt(53, zc), in1 = mn.went < 0 && books();
      park(mn, 14, 58, 0); mn.wT = 0; inp.C = { x: 10, z: 58 }; run(30); const dry = mn.dry === 1 && !mn.jet; inp.dig = 0; inp.C = null; PL.veh = null;
      ok(washed > 4 && down > 0.4 && in1 && dry, 'a monitor washes a bank down its ditch into the hopper, ' + washed.toFixed(1) + ' yd in 10 s and the bank ' + down.toFixed(2) + ' m lower, and with no water in reach it throws none');
      for (const [i, b] of keep) { if (fill[i] > 0) G.creekV += takeTop(i, fill[i], 0)[0]; base[i] = b; setH(i); touch((i / VZ) | 0, i % VZ); } Object.assign(SL, home); SITE = null; }
    { // the dredge sits aground where it was put in until it has dug itself water; then it goes ahead as it digs, washes what it digs and stacks the gravel astern
      const x0 = dr.x = 84, z0 = dr.z = creekZ(84), s0 = S.gold, t0 = S.tail; dr.yaw = 0; v0 = vol(); made = gold(); PL.veh = dr; inp.w = 1; run(60); const stuck = dr.x === x0 && dr.blocked;
      inp.dig = 1; run(1500); inp.w = inp.dig = 0; const went = Math.hypot(dr.x - x0, dr.z - z0), bow = wat[nearI(dr.x + Math.cos(dr.yaw) * dr.hl, dr.z + Math.sin(dr.yaw) * dr.hl)];
      run(900); edge.e = 1; run(1); // the last of the load is washed, and the miner steps ashore
      ok(stuck && went > 0.5 && bow >= DR.draft && S.gold > s0 && S.tail - t0 > 40 && dr.load.v === 0 && !PL.veh && wat[nearI(PL.x, PL.z)] < 0.15 && books(), 'a dredge in the shallows of the creek sits aground until it digs: in 25 s it went ' + went.toFixed(1) + ' m, washed ' + (S.tail - t0).toFixed(0) + ' yd for $' + (S.gold - s0).toFixed(0) + ', and the miner steps off it onto dry ground' + (books() ? '' : ' BOOKS') + (stuck ? '' : ' AFLOAT AT THE START') + (PL.veh ? ' STILL ABOARD' : '') + ' (bow ' + bow.toFixed(4) + ' m, load ' + dr.load.v.toFixed(3) + ', feet ' + wat[nearI(PL.x, PL.z)].toFixed(2) + ' m)'); }
    { // a trommel washes at its own pace whatever is in the hopper, and the rock comes out of the drum on its own heap with its gold
      S.up.sluice = 3; SITE = null; tickPlant(); HOP.v = 20 * YDV; HOP.r = 10 * YDV; HOP.g = 100; v0 = vol(); made = gold(); const s0 = S.gold, t0 = S.tail; run(120); const t2 = S.tail - t0; run(360);
      let rv = 0, rg = 0; for (let ix = 0; ix <= NX; ix++) for (let iz = 0; iz <= NZ; iz++) { const i = vi(ix, iz); if (frock[i] > 0 && Math.hypot(ix * CS - SITE.R[0], iz * CS - SITE.R[1]) < 4) { rv += frock[i] * CELL; rg += fgold[i]; } }
      ok(Math.abs(t2 - FEED[3]) < 0.1 && Math.abs(S.tail - t0 - 10) < 0.01 && Math.abs(S.gold - s0 - 50 * REC.sluice) < 0.01 && rv > 9.5 * YDV && rg > 47 && HOP.v === 0 && books(), 'a trommel washes ' + (2 * t2 * 30).toFixed(0) + ' yards a minute of dirt with rock in it, and the rock rolls out on its own heap, unwashed: ' + (rv / YDV).toFixed(1) + ' yd of it, with $' + rg.toFixed(0)); }
    S.fleet = ['mini']; S.up.sluice = S.up.belt = 0; applyUpgrades(); put(40, 41.5);
  }
  { // hired drivers queue, and no queue locks
    const real = VEHS.splice(0), T0 = (x, yaw, moved) => ({ x, z: 0, yaw, moved, hl: 2.3, hw: 1, hand: {}, crew: { k: 0, P: [{ dir: 1 }] } }), look = () => { for (const v of VEHS) v.crew.behind = queueFor(v); return VEHS.map(v => VEHS.indexOf(v.crew.behind)).join(); };
    VEHS.push(T0(0, 0, 0), T0(5, 0, 0), T0(10, 0, 0), T0(30, 0, 3)); const line = look(); VEHS[2].x = 20; const left = look();
    VEHS.splice(0, 9, T0(0, 0, 3), T0(5, Math.PI, 3)); const meet = look(); VEHS.splice(0, 9, T0(0, 0, 0), T0(5, Math.PI, 0)); const nose = look();
    VEHS.splice(0, 9, ...[0, 1, 2].map(k => { const a = k * 2.0944, v = T0(2.4 * Math.cos(a), a + Math.PI * 5 / 6, 0); v.z = 2.4 * Math.sin(a); return v; })); const ring = look(); VEHS.splice(0, 9, T0(0, 0, 0), T0(5, 0, 0)); const [p, q] = VEHS; p.y = q.y = 0; const to = (x0, x1, y = 0, yaw = 0) => { p.x = x0; p.y = y; const o = !!bump(p, x1, 0, yaw); p.y = 0; return o ? 1 : 0; }, solid = [to(0, 0.5), to(0, 1), to(0.8, 1), to(2, 2.2), to(2, 1.8), to(0, 1, 3), to(0.6, 0.6, 0, 1)].join(''); VEHS.splice(0, 9, ...real);
    ok(solid === '0110000', 'a machine stops against another one, drives out either way if it stands deep inside it, and clears one on the bench above: ' + solid);
    ok(line === '1,2,-1,-1' && left === '1,-1,-1,-1' && meet === '-1,-1' && nose === '1,-1' && ring === '1,2,-1', 'hired drivers wait in line behind each other, go past each other head-on, and never wait in a ring: ' + [line, left, meet, nose, ring].join(' / ')); }
  { // boulders: which machine moves which, one that rolls into a hole dug beside it, and one split to rubble
    const mk = (x, z, r) => { const q = { ...fitStone([x, groundAt(x, z) + 0.9 * r, z, r, 0, 0, 0, 1]), b: null, held: false, hp: 1, mv: false }; STONES.push(q); return q; }, x = 60, z = 46;
    const q = mk(x, z, 1.1), M = (kind, s, d, sp) => stoneAt({ kind, s, hl: 2, hw: 1, y: groundAt(x, z) }, x - d, z, 0, sp), who = [M('truck', 1, 3, 1), M('dozer', 1, 3, 1), M('ex', 1, 3, 1), M('truck', 1, 3, -1), M('truck', 1, 5, 1)].map(k => k > 1 ? 'stop' : k ? 'shove' : '-').join(' ');
    run(150); const rest = (q.y - groundAt(q.x, q.z)) / q.r, x0 = q.x, hole = []; for (let ix = 241; ix <= 250; ix++) for (let iz = 179; iz <= 189; iz++) { const i = vi(ix, iz); hole.push(i, base[i]); base[i] -= 0.9; setH(i); touch(ix, iz); }
    run(200); const rolled = q.x - x0, p = mk(70, z, 0.6), a = vol(), r0 = sum(frock); run(30); split(p); run(200); const got = vol() - a, rub = (sum(frock) - r0) * CELL;
    for (let k = 0; k < hole.length; k += 2) { base[hole[k]] = hole[k + 1]; setH(hole[k]); touch((hole[k] / VZ) | 0, hole[k] % VZ); } run(60); const up = q.y - groundAt(q.x, q.z);
    ok(who === 'stop shove stop - -' && rest > 0.5 && rest < 1.2 && rolled > 0.3 && up > 0 && !p.r && Math.abs(got - 3.2 * 0.216) < 0.02 && Math.abs(rub - got) < 0.02, 'a boulder stops a truck and a dozer shoves it (' + who + '), it rolls ' + rolled.toFixed(1) + ' m into a hole dug beside it, stays on top when the hole fills, and one that is split leaves its ' + (got / YDV).toFixed(1) + ' yd of rubble'); }
  { // a truck that catches a boulder with its corner scrapes past, and one that meets it head-on stops
    const none = !S.fleet.includes('truck'); if (none) { S.fleet.push('truck'); applyUpgrades(); } const t = VEHS.find(q => q.kind === 'truck'), at = [t.x, t.z, t.yaw, t.y, t.go, t.hand], all = STONES.splice(0), go = f => { park(t, 54, 46, 0); t.go = 0; t.hand = null; const lim = t.hw + 0.2 + 0.7 * 0.95, q = { x: 61, y: groundAt(61, 46) + 0.6, z: 46 + f * lim, r: 0.95 }; STONES.push(q); for (let k = 0; k < 360; k++) drive(t, 1, 0); STONES.pop(); return t.x - q.x; }, by = go(0.7), other = go(-0.7), on = go(0.1);
    const p0 = [v.x, v.z, v.yaw, v.go], pass = f => { park(t, 60, 46, 1.57); park(v, 54, 46 + f, 0); v.go = 0; for (let k = 0; k < 300; k++) drive(v, 1, 0); return v.x - 60; }, clip = pass(t.hl + 0.3 * v.hw), square = pass(0); [v.x, v.z, v.yaw, v.go] = p0;
    STONES.push(...all); [t.x, t.z, t.yaw, t.y, t.go, t.hand] = at; if (none) { S.fleet.pop(); applyUpgrades(); } ok(by > 1 && other > 3 && on < -2 && clip > 0.5 && square < -1, 'a machine scrapes past what it catches with a corner, a boulder or a parked truck (' + clip.toFixed(1) + ' m past it, and ' + square.toFixed(1) + ' square on), ' + by.toFixed(1) + ' and ' + other.toFixed(1) + ' m past it after six seconds, and stops ' + (-on).toFixed(1) + ' m short of one head-on'); }
  { // the mammoth: rings that belong to one piece, a piece that comes to light, is lifted, laid aside by a driver and paid for at the tent
    const M0 = S.mam, B0 = BONES.splice(0), F0 = S.flags, s0 = S.step, c0 = S.cash, w0 = S.wages, n0 = S.stats.samples, p0 = [PL.x, PL.z, PL.veh], v0 = [v.x, v.z, v.yaw, v.y, v.cab], hole = [], keep = STONES.splice(0);
    layBones(); const c = camp(), laid = BONES.length === 5 && BONES.every((b, k) => b.x > DISC.x0 && b.x < DISC.x1 && b.z > DISC.z0 && b.z < DISC.z1 && Math.hypot(b.x - c.x, b.z - c.z) > 6 && BONES.every((q, j) => j === k || Math.hypot(b.x - q.x, b.z - q.z) > 2)); BONES.length = 0;
    S.mam = { up: 0, got: 0, at: null }; S.flags = []; S.step = 0; BONES.push({ x: 60, z: 46, d: 1.2, a: 0 }, { x: 64, z: 46, d: 1.2, a: 0 }); for (const x of [57, 63]) { PL.x = x; PL.z = 46; finishProspect(); } const rings = S.flags.map(f => f.b.join()).join(' ');
    for (let ix = 235; ix <= 245; ix++) for (let iz = 179; iz <= 189; iz++) { const i = vi(ix, iz); hole.push(i, base[i], fill[i]); base[i] = Math.min(base[i], orig[i] - 1.2); setH(i); touch(ix, iz); } run(120); const q = STONES.find(q => q.bone === 1) || {}, up = S.mam.up; if (q.r) split(q); const sound = q.r === 0.5;
    park(v, 56, 46, 0); v.cab = 0; empty(v.load); v.held = null; PL.veh = v; inp.C = { x: q.x, z: q.z }; inp.dig = 1; let n = 0; while (!v.held && n++ < 600) run(1); inp.dig = 0; const held = v.held === q; PL.veh = null; inp.C = null; crewOn(v, [[56, 46, 0, 0, 0], [60, 46, 0, 1, 0], [56, 51, 0, 2, 1]]); v.crew.m = 'dump'; n = 0; while (v.held && n++ < 900) run(1); quit(v); run(120); const aside = held && !v.held && q.r && Math.hypot(q.x - 60, q.z - 46) > 2, H = boneHome();
    if (q.b) q.b.setTranslation({ x: H.x + 2, y: groundAt(H.x + 2, H.z) + 0.6, z: H.z }, true); run(90); const one = S.mam.got === 1 && S.mam.at && S.cash - c0 === BONE_PAY && !q.r; for (let k = 2; k < 6; k++) takeBone({ bone: k }); const all = S.mam.got === 31 && S.cash - c0 === 5 * BONE_PAY + BONE_ALL;
    for (let k = 0; k < hole.length; k += 3) { base[hole[k]] = hole[k + 1]; fill[hole[k]] = hole[k + 2]; setH(hole[k]); touch((hole[k] / VZ) | 0, hole[k] % VZ); } empty(v.load); while (balls.length) killBall(0); STONES.length = 0; STONES.push(...keep); BONES.length = 0; BONES.push(...B0); S.mam = M0; S.flags = F0; S.step = s0; S.cash = c0; S.wages = w0; S.stats.samples = n0; [PL.x, PL.z, PL.veh] = p0; [v.x, v.z, v.yaw, v.y, v.cab] = v0; run(30);
    ok(laid && rings === '0,3 0,3' && up === 1 && sound && held && aside && one && all, 'a mammoth lies in the first tract, clear of the camp: ' + laid + '. Two rings belong to one piece (' + rings + '), it comes to light when dug down to, powder does not harm it, an excavator lifts it: ' + held + ', a driver lays it aside: ' + aside + ', and the museum pays at the tent: ' + one + ', ' + all); }
  { // the store rents out machines
    const f0 = S.fleet.slice(), c0 = S.cash, sp = S.spent, B0 = S.built, n0 = VEHS.length; S.built = []; S.cash = 5000; const none = buy('r:drag'); S.built = [{ k: 'pad', b: 'store', x0: 2, z0: 2, x1: 3, z1: 3, y: 0, x: 2, z: 2, yaw: 0, hl: 1, hw: 1, s: 1, at: 0 }];
    const got = buy('r:drag') && S.cash === 5000 - 295 && S.spent === sp && VEHS.length === n0 + 1, kept = !buy('s:drag'), dr = VEHS.find(q => q.kind === 'drag'), v0 = vol(); if (dr) Object.assign(dr.load, { v: 2, g: 5 }); const due = rentDue(), back = buy('b:drag'); run(30); const right = back && due === 295 && VEHS.length === n0 && S.fleet.join() === f0.join() && !S.rent.drag && Math.abs(vol() - v0 - 2) < 0.02;
    S.built = []; const n9 = S.season; S.season = 2; const dear = rents() && rentOf(MACH_OF('drag')) === 350; S.season = n9; ok(!none && dear && got && kept && right, 'from the second year a dragline is rented for $350 a pay day: ' + dear + ', with a store on the claim for $295: ' + got + ', it cannot be sold: ' + kept + ', and it goes back and leaves its load: ' + right); while (balls.length) killBall(0); S.built = B0; S.cash = c0; }
  { // a miner with nothing left to dig is told what still pays
    const F0 = S.flags, g0 = gsurf.slice(), k0 = kind.slice(), n0 = S.season, d0 = S.up.discover, c0 = S.cash, l0 = S.loan, t0 = S.t, J0 = S.job, O0 = S.offers, g9 = S.gold, on = VEHS.map(q => q.on), look = () => { nextT = dryT = -9; return nextPay(); }; gsurf.fill(0); kind.fill(0); S.flags = []; S.season = 2; S.up.discover = 0; S.cash = 1500; S.loan = S.gold = 0; S.t = 300; S.job = null; VEHS.forEach(q => q.on = 0);
    const none = look(), bare = dryNote(), said = !none && /Core Drill/.test(bare), at = own.findIndex((o, i) => o && Math.abs((i % VZ) * CS - creekZ(((i / VZ) | 0) * CS)) > 13), jx = ((at / VZ) | 0) * CS, jz = at % VZ * CS; S.job = { k: 'pad', x0: jx, z0: jz, x1: jx + 4, z1: jz + 4, y: 1, pay: 350, pct: 0 }; dryT = -9; const job = /\$350/.test(dryNote()); S.up.discover = 2; const core = look(), drills = !!core && core.drill === 1; S.loan = creditFor(2) - 100; S.cash = 900; const bold = gamble(0) > 500 && afford(0) < 300;
    const c = [0, 0, 0, 1, 40, 100, 200, 200], f = [0, 9].map(d => ({ x: jx + d, z: jz, v: 200, d: 3.7, r: 1, c, y: base[at] })), one = seasonOf([f[0]], 8, 1, 1, 1.2), slow = seasonOf(f, 8, 1, 1, 0.3), fast = seasonOf(f, 8, 1, 1, 1.2); gsurf.set(g0); kind.set(k0); S.flags = F0; S.season = n0; S.up.discover = d0; S.cash = c0; S.loan = l0; S.t = t0; S.job = J0; S.offers = O0; S.gold = g9; VEHS.forEach((q, k) => q.on = on[k]); nextT = dryT = -9;
    ok(said && job && drills && bold && slow <= one + 1 && fast > one, 'with no specks left the guide names the drill: ' + said + ', and the county job: ' + job + ', a drill owner is sent to blank ground: ' + drills + ', the last credit may buy a lot: ' + bold + '. A slow crew clears ' + about(slow) + ' in a season where a fast one clears ' + about(fast)); }
  { // the railroad's gravel yard
    const J0 = S.job, n0 = S.jobN, c0 = S.cash, w0 = S.wages, F0 = S.flags; S.job = { k: 'pad', x0: 100, z0: 40, x1: 102, z1: 42, y: 0, pay: 200, pct: 0.5 }; const was = S.job; let j = null; for (let n = 0; n < 9 && !(j = newJob('rail')); n++); const x = j ? (j.x0 + j.x1) / 2 : 0, z = j ? (j.z0 + j.z1) / 2 : 0, box = []; if (j) onJob(j, i => box.push([i, base[i], fill[i], pub[i], stays[i]]));
    const soil = { v: 2 * YDV, g: 0, r: 0, s: 0 }, stone = { v: 2 * YDV, g: 0, r: 0, s: 1.8 * YDV }, tr = { kind: 'truck' }; run(900); j.yd = S.cash = 0; const v0 = vol();
    for (let k = 0; k < 10; k++) deposit(x - 2 + 0.4 * k, z, YDV, 0, 0, 1); for (let k = 0; k < 5; k++) deposit(x - 2 + 0.8 * k, z + 1, YDV, 0, 0, 0); run(1200); const paid = S.cash, yd = j.yd, clean = box.every(([i]) => fill[i] < 0.02), kept = Math.abs(vol() - v0 - 15 * YDV) < 0.02;
    VEHS.push(tr); tr.hand = {}; tr.crew = { way: [[x + 40, z, 0, 2, 1]] }; const cast = poor(stone); tr.crew = { way: [[x, z, 0, 2, 1]] }; const take = !poor(stone) && poor(soil); VEHS.pop();
    j.want = 14; S.cash = 0; for (let k = 0; k < 8; k++) deposit(x - 2 + 0.5 * k, z, YDV, 0, 0, 1); run(900); const b = S.built.at(-1), full = b.k === 'rail' && S.job === was && Math.abs(S.cash - (14 - yd) * RAIL - j.pay) < 0.05;
    Object.assign(b, { yd: 0, want: 5 }); S.cash = 0; onJob(b, i => { stays[i] = hgt[i]; }); for (let k = 0; k < 8; k++) deposit(x - 2 + 0.5 * k, z, YDV, 0, 0, 1); run(900); const again = Math.abs(S.cash - 5 * RAIL) < 0.05 && b.yd === 5;
    S.built.pop(); for (const [i, a, f, p, s] of box) { bare(i); base[i] = a; if (f > 0) lay((i / VZ) | 0, i % VZ, f, 0, 0, 0); pub[i] = p; stays[i] = s; setH(i); touch((i / VZ) | 0, i % VZ); } S.job = J0; S.jobN = n0; S.cash = c0; S.wages = w0; S.flags = F0; railSum = railV = railR = 0;
    ok(j && Math.abs(yd - 10) < 0.2 && Math.abs(paid - yd * RAIL) < 0.05 && clean && kept && cast && take && full && again, 'the railroad pays $' + paid.toFixed(2) + ' for ten yards of gravel and nothing for five of dirt, and carts off both: ' + clean + ' ' + kept + '. A driver throws gravel aside unless the truck goes to the yard: ' + cast + ' ' + take + '. A full order pays on top and gives way to the county job: ' + full + ', and the yard buys again up to its mark: ' + again); }
  { // the storm: a warning, the creek up, dirt beside it gone, and gold on the bars after
    { // the almanac: the first two years are fair, then no two running are alike, and each changes what it says
      const s0 = S.seed, w0 = WT[200], list = q => { S.seed = q; return Array.from({ length: 15 }, (_, k) => yearOf(k + 1)); }, all = [1, 7, 42, 777, 12345].map(list); S.seed = s0; const K = Object.keys(YEARS).length - 1;
      const good = all.every(a => a[0] === 'fair' && a[1] === 'fair' && a.every((y, k) => k < 2 || y !== 'fair' && (k < 3 || y !== a[k - 1]))) && new Set(all[0].slice(2, 2 + K)).size === K, H = [0, 0, 0].map(() => ({ hand: {} })); YEAR = 'rush'; VEHS.push(...H); const pay = H.map(wageOf); VEHS.splice(-3);
      YEAR = 'dry'; waterTable(); const low = w0 - WT[200], calm = stormAts().length; YEAR = 'wet'; const two = stormAts(), gap = two[0] - two[1]; YEAR = null; waterTable();
      ok(good && pay.join() === [WAGE, WAGE, 4 * WAGE].join() && Math.abs(low - 0.8) < 1e-5 && !calm && two.length === 2 && gap > STORM + 75 && two[1] > STORM + 45 && WT[200] === w0, 'the almanac: ' + all[0].join(' ') + '. A dry year lowers the ground water ' + low.toFixed(2) + ' m, a wet one has storms ' + gap.toFixed(0) + ' s apart, a third driver costs $' + pay[2] + ' in a rush'); }
    const t0 = S.t, x = 66, z = creekZ(66), d = () => wat[nearI(x, z)], g0 = G.creek, a = sum(fgold), v0 = sum(fill); S.storm = 0; storm.at = S.t - 5; deposit(x, z + 2.6, 0.6, 30, 0, 0); run(60); const warned = S.storm, d0 = d(); run(50 * 60); const d1 = d(); run(45 * 60); const gone = G.creek - g0, left = sum(fgold) - a - 30; storm.at = null; S.t = t0;
    ok(warned === 1 && d1 > d0 + 0.1 && d1 < 0.8 && Math.abs(gone) < 1e-6 && sum(fill) > v0 && S.storm === 2 && left > 20 && left < 320, 'a storm is announced, raises the creek from ' + d0.toFixed(2) + ' to ' + d1.toFixed(2) + ' m, takes nothing of a heap beside it, and leaves $' + left.toFixed(0) + ' on the bars'); }
  { // the floor an excavator holds
    const c0 = [v.tool, v.cab]; park(v, 48.4, 46, 0); v.cab = 0; v.tool = 0; PL.veh = v; inp.C = { x: 51, z: 46 }; run(60); const go = n => { inp.dig = 1; for (let k = 0; k < n; k++) { run(1); if (v.load.v > 0.8 * v.cap) spill(40, 46, v.load); } inp.dig = 0; run(2); };
    go(40); edge.g = 1; run(1); const fl = v.gy; go(240); const low = groundAt(51, 46); edge.g = 1; run(1); go(120); const free = groundAt(51, 46); spill(40, 46, v.load); inp.C = null; PL.veh = null; [v.tool, v.cab] = c0;
    ok(low > fl - 0.05 && low < fl + 0.1 && free < fl - 0.15 && !v.gk, 'with the floor held an excavator digs no deeper than it: ' + ((low - fl) * 100).toFixed(1) + ' cm off after four seconds, and ' + ((fl - free) * 100).toFixed(0) + ' cm deeper once it is let go'); }
  { // the weight of the arm. Setting the load by hand puts no dirt into the world, and it is taken off again
    const c0 = [v.tool, v.cab, v.load.v]; park(v, 48.4, 40, 0); v.cab = 0; v.tool = 0; PL.veh = v; inp.C = { x: 54, z: 40 }; v.load.v = 0; run(90); const flat = v.lean; v.load.v = v.cap; run(90); const nose = v.lean; inp.C = { x: 48.4, z: 46 }; let n = 0, over = 0; while (Math.abs(v.cab - Math.PI / 2) > 0.02 && n++ < 300) run(1); for (let k = 0; k < 90; k++) { run(1); over = Math.max(over, v.cab - Math.PI / 2); }
    const side = v.heel; inp.C = null; PL.veh = null; [v.tool, v.cab, v.load.v] = c0; ok(n / 60 > 1 && n / 60 < 1.4 && over < 0.01 && nose < flat - 0.01 && side < -0.01, 'an excavator swings a quarter turn in ' + (n / 60).toFixed(2) + ' s and stops where it is aimed, ' + (over * 57.3).toFixed(1) + '° past at the most. A full bucket tips it ' + ((flat - nose) * 57.3).toFixed(1) + '° ahead, and as far to the side when it swings there'); }
  { // a boulder holds back water: while the water runs the ground stands as high as the stone, and after that it is as it was, to the last bit
    const h = hgt.slice(), q = { x: 50, y: groundAt(50, 46) + 0.7, z: 46, r: 0.9, b: null, held: false }, i = nearI(50, 46); STONES.push(q); addWater(200, 184, 0.1); let up = 0, far = 0; overStones(() => { up = hgt[i] - h[i]; far = hgt[nearI(52, 46)] - h[nearI(52, 46)]; }); wat[i] = 0; wetBox(); STONES.pop();
    ok(up > 1 && far === 0 && hgt.every((a, k) => a === h[k]), 'a boulder stands ' + up.toFixed(2) + ' m high in the way of the water, and leaves the ground as it was'); }
  { // machines set down in one go keep their booms apart, and a machine hides what lies behind it and not what lies in front
    S.fleet = ['mini', 'shovel', 'truck', 'shovel', 'loader', 'shovel']; applyUpgrades(); const line = q => { const a = q.cab === undefined ? q.yaw : q.cab, e = q.kind === 'ex' ? 4.4 * q.s : q.hl; return Array.from({ length: 13 }, (_, k) => lerp(-q.hl, e, k / 12)).map(r => [q.x + r * Math.cos(a), q.z + r * Math.sin(a)]); };
    let gap = 99; VEHS.forEach((p, k) => VEHS.slice(k + 1).forEach(q => { for (const a of line(p)) for (const b of line(q)) gap = Math.min(gap, Math.hypot(a[0] - b[0], a[1] - b[1])); }));
    const t = firstRig('truck'), Q = camBasis().toCam, at = d => [t.x + Q[0] * d, t.y + 0.1, t.z + Q[2] * d]; const back = hides(t, at(-1.5)), front = hides(t, at(4)); S.fleet = ['mini']; applyUpgrades();
    ok(gap > 1.5 && back && !front, 'six machines delivered together stand clear of each other, booms too: ' + gap.toFixed(1) + ' m from line to line, and a truck hides the ground behind it');
  }
  { // the dragline: a bucket dropped far out comes in full, is swung aside and let go, and nothing is lost. And at a county pad its floor is the level of the pad
    S.fleet = ['mini', 'drag']; applyUpgrades(); const dr = VEHS.find(q => q.kind === 'drag'), job0 = S.job; park(VEHS[0], 90, 46, 0); park(dr, 46, 46, 0); dr.cab = 0; PL.veh = dr; inp.C = { x: 58, z: 46 }; run(200); const far = dr.px - dr.x, a = vol(), g0 = gold(), h0 = groundAt(56, 46);
    inp.dig = 1; let n = 0; while (n++ < 700 && !dr.done && dr.load.v < dr.cap - 1e-6) run(1); inp.dig = 0; const got = dr.load.v / YDV, cut = h0 - groundAt(56, 46); inp.C = { x: 46, z: 56 }; run(240); const side = dr.pz - dr.z; inp.dump = 1; run(260); inp.dump = 0; run(120); const left = dr.load.v;
    S.job = { k: 'pad', x0: dr.px - 2, x1: dr.px + 2, z0: dr.pz - 2, z1: dr.pz + 2, y: groundAt(dr.px, dr.pz) - 0.7, pay: 0, pct: 0 }; const y = S.job.y; edge.g = 1; run(1); const lv = dr.gk && dr.gy === y; edge.g = 1; run(1); S.job = job0; inp.C = null; PL.veh = null; let kept = Math.abs(vol() - a) < 0.05 && Math.abs(gold() - g0) < 0.5;
    // its hired driver, shown one pull, keeps to a floor and stops when all of it is down to that floor
    const w0 = S.wages, d0 = S.stats.dug; dr.gk = 1; dr.gy = groundAt(58, 46) - 0.5; crewOn(dr, [[46, 46, 0, 0, 0], [58, 46, 0, 1, 0], [46, 57, 0, 2, 0]]); const d = pack().crew.length; let t = 0; while (dr.hand && t++ < 9000) run(1); const over = groundAt(58, 46) - dr.gy, took = S.stats.dug - d0; quit(dr); empty(dr.load); while (balls.length) killBall(0); S.wages = w0; S.fleet = ['mini']; applyUpgrades();
    ok(d === 1 && t > 600 && t < 9000 && took > 15 && Math.abs(over) < 0.15, 'a hired dragline takes its strip down to the floor it was given, ' + took.toFixed(0) + ' yd in ' + (t / 60).toFixed(0) + ' s, and stops by itself ' + (over * 100).toFixed(0) + ' cm off it');
    ok(far > 10 && got > 12 && cut > 0.15 && cut < 0.8 && side > 7 && left === 0 && lv && kept, 'a dragline drops its bucket ' + far.toFixed(0) + ' m out, pulls in ' + got.toFixed(0) + ' yd in ' + (n / 60).toFixed(1) + ' s in a slice ' + (cut * 100).toFixed(0) + ' cm deep, casts it ' + side.toFixed(0) + ' m to the side, and takes the level of a county pad: ' + lv + ', ' + kept); }
  { // a dragline driver sorts what comes up, believes a core that shows more pay below, and does not throw pay on a heap of barren dirt
    S.fleet = ['mini', 'truck', 'drag']; applyUpgrades(); const dr = VEHS.find(q => q.kind === 'drag'), tr = VEHS.find(q => q.kind === 'truck'), F0 = S.flags, w0 = S.wages, a = vol(); park(VEHS[0], 90, 46, 0); park(dr, 46, 46, 0); park(tr, 46, 57, 0); dr.cab = 0; PL.veh = null;
    const give = (g, cast, set) => { crewOn(dr, [[46, 46, 0, 0, 0], [58, 46, 0, 1, 0], [46, 57, 0, 2, cast ? 0 : 1]]); dr.load.v = 10 * YDV; dr.load.g = g * 10 / saleMult(); dr.crew.m = 'dump'; Object.assign(dr.crew, set); const t0 = tr.load.v; let n = 0; while (dr.hand && dr.crew.m === 'dump' && n++ < 1500) run(1); const r = { in: tr.load.v - t0, on: !!dr.hand, left: dr.load.v }; if (dr.hand) quit(dr); empty(dr.load); return r; };
    const poorB = give(0.5), richB = give(60), stop = give(60, 1, { bare: 3, good: 1 }), heap = give(60, 1); crewOn(dr, [[46, 46, 0, 0, 0], [58, 46, 0, 1, 0], [46, 57, 0, 2, 1]]);
    S.flags = [{ x: 58, z: 47, v: 90, d: 3, c: [1, 1, 1, 1, 1, 90], y: base[nearI(58, 47)] }]; const more = deeper(dr); S.flags = [{ x: 58, z: 47, v: 2, d: 3, c: [1, 1, 1, 1, 1, 2], y: base[nearI(58, 47)] }]; const none = deeper(dr); S.flags = [{ x: 58, z: 47, v: 90, d: 3, c: [1, 1, 1, 1, 1, 90], y: base[nearI(58, 47)] }]; dr.crew.waste = 3; dr.on = 50; HINT.s = ''; crewHud(); const told = /strips barren ground. The pay starts about 8 feet further down/.test($('pCrew').textContent), h0 = S.held; S.held = {}; tr.say = 'waiting for a load'; tally(tr); const fair = !S.held.t; tr.say = ''; S.held = h0; quit(dr); HINT.s = ''; crewHud(); empty(tr.load); while (balls.length) killBall(0); S.flags = F0; S.wages = w0; S.fleet = ['mini']; applyUpgrades();
    ok(poorB.in < 0.01 && poorB.on && richB.in > 1 && !stop.on && stop.left > 1 && heap.on && heap.left < 0.1 && more && !none && told && fair, 'a dragline driver throws barren dirt aside and puts ' + (richB.in / YDV).toFixed(0) + ' of 10 yd of pay in the truck, digs on where a core shows pay below, and stops with a full bucket where a barren heap would swallow the pay'); }
  { // the schoolhouse: a driver whose cut is done goes on to a good sample with the truck behind, passes by a narrow pocket, and trucks that change places under a full bucket are no miss
    S.fleet = ['mini', 'truck', 'truck']; applyUpgrades(); const e = VEHS[0], [t, u] = VEHS.filter(q => q.kind === 'truck'), F0 = S.flags, B0 = S.built, J0 = S.job, w0 = S.wages, t0 = S.t, x = 60, z = 46; S.job = null; S.t = 300; PL.veh = null; park(e, x, z, Math.PI); e.cab = Math.PI; park(u, 100, 46, 0); empty(e.load);
    const way = Array.from({ length: 101 }, (_, k) => [x - k / 4, z + 4.4, Math.PI, 0, k === 100 ? 3 : 0]); way[100][3] = 2; park(t, x, z + 4.4, Math.PI); crewOn(t, way, true); crewOn(e, [[x, z, Math.PI, 0, 0], [x - 3.4, z, 0, 1, 0], [x, z + 4.4, 0, 2, 1]]);
    const flag = w => [{ x: x + 8, z: z - 6, v: 40, d: 0.7, c: [40, 40, 40, 1], w, y: base[nearI(x + 8, z - 6)] }], sch = { k: 'pad', b: 'schoolhouse', x0: 4, z0: 4, x1: 5, z1: 5, x: 4.5, z: 4.5, y: 0, yaw: 0, hl: 0.5, hw: 0.5, s: 1, at: -9 }; S.built = []; S.flags = flag([20, 20, 20, 1]); const none = onward(e); S.built = [sch]; S.flags = flag([1, 0.5, 0, 0]); const thin = onward(e); S.flags = flag([20, 20, 20, 1]); const go = onward(e); let n = 0; while (e.hand && t.hand && (e.crew.m === 'walk' || t.crew.road) && n++ < 3600) run(1);
    const at = Math.hypot(e.x - x - 8, e.z - z + 6), D = e.crew && e.crew.way.find(q => q[3] === 2); while (t.hand && Math.hypot(t.x - D[0], t.z - D[1]) > 0.5 && n++ < 7200) run(1); const near = t.hand && Math.hypot(t.x - e.x, t.z - e.z), on = !!e.hand && e.crew.m !== 'walk'; quit(t); t.load.v = 11 * YDV; let miss = 0, done = 0;
    if (on) for (let k = 0; k < 2; k++) { e.load.v = e.cap; e.load.g = 60 * e.cap / YDV / saleMult(); Object.assign(e.crew, { m: 'dump', tm: 0, over: 0, judged: 0, cast: null }); run(1); const [a, b] = k ? [u, t] : [t, u]; a.load.v = 11 * YDV; b.load.v = 0; const p = [a.x, a.z, a.yaw]; park(a, 100, 46, 0); park(b, ...p); for (let m = 0; e.hand && e.crew.m === 'dump' && m < 1200; m++) run(1); done += b.load.v > 1 ? 1 : 0; miss = Math.max(miss, e.hand ? e.crew.miss || 0 : 9); }
    if (e.hand) quit(e); for (const q of [e, t, u]) empty(q.load); while (balls.length) killBall(0); S.flags = F0; S.built = B0; S.job = J0; S.wages = w0; S.t = t0; S.fleet = ['mini']; applyUpgrades();
    const f3 = w => ({ x: 70, z: 40, v: 50, d: 0.7, c: [50, 50, 1, 1], w, y: base[nearI(70, 40)] }), many = holeAt(f3([50, 50, 1, 1]), 5, 1, 400)[0], few = holeAt(f3([6, 5, 1, 1]), 5, 1, 400)[0]; ok(many > 1000 && few < 0.1 * many, 'a sample in a small pocket promises little: $' + few.toFixed(0) + ', where the same core in wide pay promises $' + many.toFixed(0));
      { const old = [], c = [1, 1, 60, 60, 1], f = () => ({ x: 70, z: 40, v: 60, d: 1.2, c, w: c, y: hgt[nearI(70, 40)] }), flat = holeAt(f(), 5, 1, 400)[0]; for (let ix = 272; ix <= 288; ix++) for (let iz = 152; iz <= 168; iz++) if (Math.hypot(ix - 280, iz - 160) < 8.5) { const i = vi(ix, iz); old.push([i, base[i], hgt[i]]); base[i] -= 2; hgt[i] -= 2; } const pit = holeAt(f(), 5, 1, 400)[0], big = holeAt(f(), 9, 1, 400)[0]; for (const [i, b, h] of old) { base[i] = b; hgt[i] = h; } ok(flat > 1000 && pit < 1 && big > 1000, 'a sample at the bottom of an old pit counts from the rim, where the digger stands: ' + [flat, pit, big].map(v => money(v)).join(', ') + ' on level ground, in the pit, and in the pit with a longer arm'); }
    ok(none === '' && /worth the move/.test(thin) && go === null && at < 5 && on && near < BESIDE({}) + 0.5 && done === 2 && !miss, 'with the schoolhouse a driver goes on to the next good sample, ' + (n / 60).toFixed(0) + ' s with the truck beside it at ' + (+near).toFixed(1) + ' m, passes by a narrow pocket, and trucks that change places count as no miss: ' + [none === '', go === null, at.toFixed(1), on, done, miss].join(', ')); }
    // a hired truck comes along by itself: one bucket dug at the new place, and H
    { S.fleet = ['mini', 'truck']; applyUpgrades(); const x = 60, z = 46, way = Array.from({ length: 101 }, (_, k) => [x - k / 4, z + 4.4, Math.PI, k === 100 ? 2 : 0, k === 100 ? 3 : 0]), e = VEHS[0], t = VEHS.find(q => q.kind === 'truck'), F1 = S.flags, B1 = S.built, J1 = S.job, w1 = S.wages; S.job = null; S.built = []; S.flags = []; PL.veh = null; park(e, x, z, Math.PI); park(t, x, z + 4.4, Math.PI); crewOn(t, way, true); park(e, x + 14, z - 2, Math.PI); e.cab = Math.PI; PL.veh = e; e.crew = e.hand = null; e.load.v = 0.6 * e.cap; e.load.g = 1; e.bitAt = [x + 10.6, z - 2]; hireKey(e); const called = !!e.hand && !PL.veh, D2 = e.crew && e.crew.way.find(q => q[3] === 2) || [0, 0], dT = Math.hypot(D2[0] - e.x, D2[1] - e.z); let c2 = 0; while (t.hand && Math.hypot(t.x - D2[0], t.z - D2[1]) > 0.5 && c2++ < 3600) run(1); if (e.hand) quit(e); if (t.hand) quit(t); for (const q of [e, t]) empty(q.load); while (balls.length) killBall(0); S.flags = F1; S.built = B1; S.job = J1; S.wages = w1; S.fleet = ['mini']; applyUpgrades();
    ok(called && dT > 3 && dT < BESIDE(e) && c2 < 3600, 'one bucket dug and H, and the hired truck comes to a digger 14 m away by itself, in ' + (c2 / 60).toFixed(0) + ' s, ' + dT.toFixed(1) + ' m from it'); }
  { // the plant moves to the pit: a loaded truck brings its load to the new place, and a digger in reach empties its bucket straight into the hopper
    S.fleet = ['mini', 'truck']; applyUpgrades(); const e = VEHS[0], t = VEHS.find(q => q.kind === 'truck'), was = [S.flags, S.built, S.job, S.wages, S.up.sluice, S.gold, S.tail, S.wash], sl = { ...SL }, h0 = { ...HOP }, dry = () => sluiceSite(80, 44.6, 0, 2); S.flags = []; S.built = []; S.job = null; S.up.sluice = 2; PL.veh = null; Object.assign(SL, { on: true, x: 44, z: 46, yaw: Math.PI, big: true }); Object.assign(HOP, { v: 0, g: 0, r: 0, s: 0 }); SITE = null; park(e, 80, 40, Math.PI); e.cab = Math.PI; park(t, 62, 50, 0); const way = haul(t, [[62, 50]]), first = !!way && tipsIn(t, way); if (way) crewOn(t, way, true); t.load.v = 12 * YDV; t.load.g = 1;
    placeSluice(dry()); const goes = !!t.crew && tipsIn(t, t.crew.way) && !!t.crew.done; let n = 0; while (t.hand && t.load.v > 0.1 * YDV && n++ < 3600) run(1); const got = HOP.v / YDV; while (t.hand && t.say !== 'waiting for a load' && n++ < 7200) run(1); run(600); const rest = t.rest === true && wageOf(t) === 0; empty(e.load); e.load.v = 0.6 * e.cap; e.load.g = 60 * e.load.v / YDV / saleMult(); e.bitAt = [76.6, 40]; e.crew = e.hand = null; PL.veh = e; hireKey(e); const D3 = e.crew && e.crew.way.find(q => q[3] === 2), h1 = HOP.v; let m = 0; while (e.hand && HOP.v < h1 + YDV && m++ < 1800) run(1); const fast = m;
    for (const q of [e, t]) { if (q.hand) quit(q); empty(q.load); } while (balls.length) killBall(0); [S.flags, S.built, S.job, S.wages, S.up.sluice, S.gold, S.tail, S.wash] = was; Object.assign(SL, sl); Object.assign(HOP, h0); SITE = null; S.fleet = ['mini']; applyUpgrades();
    ok(first && goes && got > 11 && rest && D3 && !D3[4] && fast < 1800, 'the plant moves, and a loaded truck finds the new place by itself in ' + (n / 60).toFixed(0) + ' s, then waits for no wage. A digger in reach of the hopper needs no truck: its first bucket is in after ' + (fast / 60).toFixed(0) + ' s: ' + [first, goes, got.toFixed(1), rest, D3 && D3[4], e.hl].join(' ')); }
  { // a second crew: the guide speaks of the digger that stands idle, and an idle truck comes along with a driver of its own
    S.fleet = ['mini', 'truck', 'mini', 'truck']; applyUpgrades(); const [e1, e2] = VEHS.filter(q => q.kind === 'ex'), [t1, t2] = VEHS.filter(q => q.kind === 'truck'), was = [S.flags, S.built, S.job, S.wages, S.up.sluice, S.step], sl = { ...SL }, h0 = { ...HOP }; S.flags = []; S.built = []; S.job = null; S.step = 0; S.up.sluice = 2; PL.veh = null; Object.assign(SL, { on: true, x: 44, z: 46, yaw: Math.PI, big: true }); Object.assign(HOP, { v: 0, g: 0, r: 0, s: 0 }); SITE = null;
    park(e1, 62, 45, 0); park(t1, 62, 50, 0); park(e2, 80, 40, Math.PI); e2.cab = Math.PI; park(t2, 86, 50, 0); const way = haul(t1, [[62, 50]]); if (way) crewOn(t1, way, true); crewOn(e1, [[62, 45, 0, 0, 0], [65.4, 45, 0, 1, 0], [62, 50, 0, 2, 1]]); nextE = null; const w1 = t1.crew && t1.crew.way, idle = lead() === e2 && truckOf(e2) === t2 && mates(e2).length === 1, walk = (() => { const at = [e1.x, e1.z]; e1.crew.next = e1.crew.way; e1.x = 40; e1.z = 60; const m = mates(e2); e1.crew.next = undefined; [e1.x, e1.z] = at; return m.length === 1 && m[0] === t2; })(); // walk: a digger still on its way keeps its truck
    empty(e2.load); e2.load.v = 0.6 * e2.cap; e2.load.g = 60 * e2.load.v / YDV / saleMult(); e2.bitAt = [76.6, 40]; e2.crew = e2.hand = null; PL.veh = e2; hireKey(e2); const D = e2.crew && e2.crew.way.find(q => q[3] === 2) || [0, 0], hired = !!e2.hand && !!t2.hand && t1.crew.way === w1, both = [e1, e2].includes(lead()); let n = 0; while (t2.hand && Math.hypot(t2.x - D[0], t2.z - D[1]) > 0.8 && n++ < 3600) run(1);
    quit(t2); t2.x = 62; t2.z = 58; e2.load.v = e2.cap; e2.load.g = 60 * e2.cap / YDV / saleMult(); if (e2.crew) Object.assign(e2.crew, { m: 'dump', cast: null, judged: 1, mate: 1, lone: 29.5 }); run(60); const lone = !e2.hand;
    quit(e1); const cut2 = () => { crewOn(e2, [[80, 40, Math.PI, 0, 0], [76.6, 40, 0, 1, 0], [80, 45, 0, 2, 1]]); e2.load.v = e2.cap; e2.load.g = 60 * e2.cap / YDV / saleMult(); Object.assign(e2.crew, { m: 'dump', judged: 1 }); return e2.crew.way[2]; }; let D3 = cut2(), c3 = 0; if (!t1.hand && way) crewOn(t1, way, true); const by = () => t1.hand && Math.hypot(tripOf(t1).P[0].x - D3[0], tripOf(t1).P[0].z - D3[1]) < 3; while (!by() && c3++ < 600) run(1); const comes = by() && !!e2.hand; e2.crew.next = e2.crew.way; e2.x = 60; follow([t1], []); const keeps = by(); e2.x = 80; e2.crew.next = undefined; quit(t1); D3 = cut2(); e2.crew.lone = 119.5; run(60); const alone = !e2.hand;
    for (const q of [e1, e2, t1, t2]) { if (q.hand) quit(q); empty(q.load); } while (balls.length) killBall(0); [S.flags, S.built, S.job, S.wages, S.up.sluice, S.step] = was; Object.assign(SL, sl); Object.assign(HOP, h0); SITE = null; nextE = null; S.fleet = ['mini']; applyUpgrades();
    ok(idle && walk && hired && both && n < 3600, 'with one crew at work the guide speaks of the second digger, and one bucket and H hire it with the idle truck, which is there in ' + (n / 60).toFixed(0) + ' s: ' + [idle, walk, hired, both].join(' ')); ok(lone, 'a hired digger whose truck has lost its driver stops and says so'); ok(comes && keeps && alone, 'a digger that waits for a truck gets the one nobody loads, after ' + (c3 / 60).toFixed(0) + ' s, keeps it when the plant moves, and stops when no truck comes: ' + [comes, keeps, alone].join(' ')); }
  { // H sends the digger to the sample and the truck comes along. There a full bucket counts as the bite, and the coach still says H
    S.fleet = ['mini', 'truck']; applyUpgrades(); const e = VEHS[0], t = VEHS.find(q => q.kind === 'truck'), was = [S.flags, S.built, S.job, S.wages, S.up.sluice, S.step, S.season, S.mode, S.t], sl = { ...SL }, h0 = { ...HOP }; S.flags = []; S.built = []; S.job = null; S.step = 0; S.season = 2; S.mode = 'play'; S.t = 300; S.up.sluice = 2; PL.veh = null; Object.assign(SL, { on: true, x: 44, z: 46, yaw: Math.PI, big: true }); Object.assign(HOP, { v: 0, g: 0, r: 0, s: 0 }); SITE = null;
    park(e, 66, 40, 0); park(t, 62, 50, 0); const way = haul(t, [[62, 50]]), P = { x: 82, z: 40, v: 60, pay: 900, lot: null, here: true }, aim = () => { nextE = e; next = P; nextT = S.time; }; if (way) crewOn(t, way, true); enterVeh(e); e.no = null; aim(); const goal = goalOf(e) === P, says = /press <kbd>H/.test((moveOn() || {}).say); hireKey(e); const sent = !PL.veh && !!e.crew && e.crew.m === 'walk'; let n = 0, m = 0; while (e.hand && e.crew.m === 'walk' && n++ < 3600) run(1); const off = Math.hypot(e.x - P.x, e.z - P.z), D = e.crew && e.crew.way.find(q => q[3] === 2) || [0, 0]; while (t.hand && Math.hypot(t.x - D[0], t.z - D[1]) > 0.8 && m++ < 3600) run(1);
    const there = !!e.hand && !!t.hand && m < 3600; if (e.hand) quit(e);
    { const leg = (x, len, far) => ({ x, z: 40, yaw: 0, act: 0, t: 0, dir: 1, len, far }), p0 = [e.x, e.z, e.yaw]; park(e, 66, 40, 0); e.hand = { inp: {} }; e.blocked = true; const C = e.crew = { way: [[66, 40, 0, 0, 0]], m: 'walk', P: [leg(66, 6, 1), leg(72, 0.01, 0)], k: 0, e: 0, tm: 0, stuck: 1.6, next: [], tried: [] }; workDig(e); const by = e.x - 66; e.hand = e.crew = null; e.blocked = false; park(e, ...p0); ok(C.stuck === 0 && by > 0.2 && by < 1, 'a digger that is wedged on its way gets over the lip after a second and a half: ' + by.toFixed(2) + ' m'); }
    PL.veh = null; enterVeh(e); empty(e.load); e.bitAt = null; aim(); const told = /Press H/.test(coachText()); aim(); guide(); const stays = PL.veh === e && !e.hand; aim(); hireKey(e); const bite = !!e.crew && (e.crew.next || e.crew.way).some(q => q[3] === 1), hired = !!e.hand && !PL.veh;
    for (let k = 0; k < 1200 && e.hand && e.crew.m === 'walk'; k++) run(1); empty(t.load); if (e.crew) Object.assign(e.crew, { idle: 9, low: -99, cast: null }); let kk = 0; while (e.hand && !(e.crew.all && t.load.v > 0.1) && kk++ < 5400) run(1); ok(e.hand && e.crew.all === 1 && t.load.v > 0.1, 'where the barren dirt slides back into the cut, the truck hauls it off too: ' + (t.load.v / YDV).toFixed(1) + ' yd after ' + (kk / 60).toFixed(0) + ' s');
    for (const q of [e, t]) { if (q.hand || q.crew) quit(q); empty(q.load); } PL.veh = null; while (balls.length) killBall(0); [S.flags, S.built, S.job, S.wages, S.up.sluice, S.step, S.season, S.mode, S.t] = was; Object.assign(SL, sl); Object.assign(HOP, h0); SITE = null; next = nextE = null; nextT = -9; S.fleet = ['mini']; applyUpgrades();
    ok(goal && says && sent && off < 3.7 && there && bite && told && stays && hired, 'H sends the digger 16 m to the sample in ' + (n / 60).toFixed(0) + ' s, ' + off.toFixed(1) + ' m from it, and the truck comes along. At the sample H puts a driver to work, and nobody is hired before: ' + [goal, says, sent, there, bite, told, stays, hired].join(' ')); }
  // the books: lease, bank, catalog, freeze-up, save
  ok([1, 2, 3, 4, 12].map(leaseFor).join() === '60,70,80,90,170' && creditFor(1) === 5000 && creditFor(12) === 27000, 'the lease starts at $60 a pay day and rises $10 a year; the bank lends $5,000 in the first year');
  { // prices: to work up to the biggest model of a kind, selling each machine for the next, costs within 2% of what the ladder of upgrades did before machines were sold one by one
    const was = { ex: 22800, dozer: 27400, truck: 8400 }, now = k => MACH.filter(m => m.kind === k).reduce((a, m, i, all) => a + (i < all.length - 1 ? m.c / 2 : m.c), 0);
    ok(Object.keys(was).every(k => Math.abs(now(k) / was[k] - 1) < 0.02) && CAT.reduce((a, c) => a + c.tiers.reduce((b, t) => b + (t.c || 0), 0), 0) === 50250, 'working up to the biggest machine of a kind costs what it did: ' + Object.keys(was).map(k => money(now(k))).join(', ') + ', and all the gear costs $50,250, one pump and one belt among it'); }
  { // the catalog sells any machine at any time, and any number of them; a line of gear sells any step above the one owned
    const keep = [S.cash, S.spent, S.fleet.slice(), { ...S.up }]; S.cash = 50000; S.spent = 0;
    const two = buy('m:dozer2') && buy('m:dozer2') && VEHS.filter(q => q.mid === 'dozer2').length === 2 && !owns('truck'), step = buy('force:3') && S.up.force === 3 && !buy('force:1') && !buy('ripper:9');
    const paid = 50000 - S.cash; S.cash = 1e6; while (buy('m:truck'));
    ok(two && step && paid === S.spent - (S.fleet.length - 3) * 1900 && paid === 19000 + 6900 && S.fleet.length === FLEET_MAX && !buy('m:tank') && !buy('crush:1'), 'the catalog sells two Big Dozers before any small one, the Heavy Rams straight off for the price of all three steps, and no more than ' + FLEET_MAX + ' machines: ' + money(paid) + ' paid');
    { const c1 = S.cash, sp1 = S.spent, sold = buy('s:truck'); // a machine sells back at half its price, and the outfit is worth the same after as before
      ok(sold && S.cash === c1 + 950 && S.spent === sp1 - 1900 && S.fleet.length === FLEET_MAX - 1 && VEHS.length === FLEET_MAX - 1 && !buy('s:shovel') && !buy('s:nothing'), 'a Dump Truck sells back for half its price, and a machine that is not on the claim does not sell'); }
    { const P0 = PUMPS.splice(0), B0 = BELTS.splice(0); S.up.pump = S.up.belt = 0; const c1 = S.cash, sp1 = S.spent; for (let i = 0; i < 7; i++) buy('pump:1'); for (let i = 0; i < 6; i++) buy('belt:1'); PUMPS[2].on = true; // pumps and belts are bought in any number, one price each, and sell back the same way: one not set down goes first
      const had = PUMPS.length === 7 && BELTS.length === 6 && S.cash === c1 - 7 * 1200 - 6 * 1500 && !buy('pump:2'); for (let i = 0; i < 6; i++) buy('s:pump'); const left = PUMPS.length === 1 && PUMPS[0].on; while (buy('s:pump') || buy('s:belt')); const none = !PUMPS.length && !BELTS.length && !S.up.pump && !S.up.belt && S.spent === sp1 && S.cash === c1 - 7 * 600 - 6 * 750;
      ok(had && left && none, 'seven pumps and six belts at one price each, and each sells back for half, the one set down last: ' + [had, left, none].join()); PUMPS.push(...P0); BELTS.push(...B0); }
    [S.cash, S.spent, S.fleet] = keep; Object.assign(S.up, keep[3]); applyUpgrades(); }
  let drawn = true; try { updateHud(); openShop(false); hideModal(); S.mode = 'play'; } catch (e) { drawn = e.message; }
  S.spent = 1800; ok(drawn === true && Math.abs(estate() - (S.cash - S.loan + 900)) < 0.01, 'the HUD and the catalog draw, and the outfit counts at half of what was paid for it: ' + drawn);
  { // the year goes on without a stop. Pay days, freeze-up and breakup
    const keep = [S.cash, S.loan, S.season, S.wages, S.gold, S.price, S.job, S.held, S.fleet.slice(), S.spent, S.rent], to = t => { S.t = t; S.win = 0; }, near = (a, b) => Math.abs(a - b) < 0.05; S.job = null; S.season = 2; S.rent = {}; S.owe = S.late = 0; S.loan = 5000; S.cash = 1000; S.gold = 2200; S.wages = 100; to(2 * PAY + DT / 2);
    const want = S.cash + 2200 * saleMult() - 100 - leaseFor(2) - 200; tick(); const paid = [S.cash, S.loan, S.gold, S.wages, S.mode === 'play']; ok(near(S.cash, want) && near(S.loan, 4900) && !S.gold && !S.wages && S.mode === 'play', 'pay day sells the gold and pays the wages, the lease and the bank, and nothing stops: cash ' + money(S.cash) + ', still owed ' + money(S.loan) + ', ' + paid.join());
    S.season = 1; S.t = SEASON_LEN; const first = [payIn(), payLeft()]; S.season = 2; const later = [payIn(), payLeft()]; S.t = 200; const mid = payIn(); ok(first.join() === [2 * PAY, 5].join() && later.join() === [PAY, 6].join() && near(mid, 50), 'a new claim has its first pay day after five minutes, and then there is one every two and a half: ' + [first, later, mid].join(' '));
    S.loan = creditFor(2) - 100; S.cash = S.gold = S.wages = 0; const m0 = S.fleet.length; S.fleet.push('truck', 'dozer2'); applyUpgrades(); S.spent += 1900 + 9500; to(PAY + DT / 2); tick(); const o1 = S.owe, l1 = S.loan, warn = toSeize(), all = S.fleet.length; to(PAY + DT / 2); tick();
    ok(o1 > 0 && near(l1, creditFor(2)) && warn && warn.id === 'dozer2' && all === m0 + 2 && S.fleet.length === m0 + 1 && !S.owe && S.cash > 3000 && S.mode === 'play', 'short past what the bank lends: ' + money(o1) + ' stays owed and a warning names the ' + (warn && warn.n) + ', and it goes for the debt at the next pay day: ' + money(S.cash) + ' left. The game goes on');
    S.fleet = ['mini', 'truck']; applyUpgrades(); S.loan = creditFor(2); S.cash = S.gold = 0; S.owe = 500; S.late = 3; to(PAY + DT / 2); tick(); ok(S.owe > 500 && S.fleet.length === 2 && S.mode === 'play', 'the last digger and the last truck stay with a miner who is broke: ' + money(S.owe) + ' owed');
    S.gold = S.owe = S.late = 0;
    { newJar(); updateHud(); const look = () => { updateHud(); return $('hJars').textContent + '|' + $('hEarth').textContent; }, a = look(); S.stats.career += 2.25 * JAR; S.stats.dug += 1250; const b = look(), q = [jars(), pack().jar.join() === S.jar.join()]; to(PAY + DT / 2); tick(); const c = look();
      ok(a === '|0 yd' && b === '+2 full jars|1,250 yd' && near(q[0], 2.25) && q[1] && c === '|0 yd', 'the jar fills with the gold since the last pay day, counts the full ones, and pay day empties it: ' + [a, b, c].join(' then ')); S.stats.career -= 2.25 * JAR; S.stats.dug -= 1250; newJar(); }
    S.fleet = ['mini', 'truck']; S.up.sluice = 2; applyUpgrades(); S.loan = 0; const sl = { ...SL }, h0 = { ...HOP }; Object.assign(SL, { on: true, x: 44, z: 46, yaw: Math.PI, big: true }); Object.assign(HOP, { v: 3, g: 5, r: 0, s: 0 }); SITE = null; const t = VEHS.find(q => q.kind === 'truck'), e = VEHS[0], B0 = S.built, F0 = S.flags; S.built = []; S.flags = []; park(e, 80, 40, Math.PI); park(t, 62, 50, 0); PL.veh = null; const way = haul(t, [[62, 50]]); if (way) crewOn(t, way, true); to(DT / 2); tick();
    const p = S.pile, sent = p && t.hand && (t.crew.road ? t.crew.road.crew.way : t.crew.way).some(q => q[3] && Math.hypot(q[0] - p[0], q[1] - p[1]) < 7), hv = HOP.v, still = () => S.tail; const t1 = still(); run(300); const ice = S.win > 0 && S.win < WINTER && near(HOP.v, hv) && still() === t1 && !washing;
    t.load.v = 14 * YDV; t.load.g = 10; t.load.r = t.load.s = 0; let k = 0; while (t.hand && t.load.v > 0.01 && k++ < 90) run(60); run(240); const yd = pileYd(); ok(sent && ice && yd > 9, 'at freeze-up the sluice stands still and the truck goes over to a winter pile ' + (p ? Math.hypot(p[0] - SL.x, p[1] - SL.z).toFixed(1) : '?') + ' m from the hopper: ' + yd.toFixed(1) + ' yards lie there');
    { // ice: solid to the bed and as hard as rock. Everything stands on it, dirt laid on it stays on top, and it is gone at breakup
      const x = 66, z = creekZ(66), i = nearI(x, z), w0 = wat[i], y0 = hgt[i], up = pose(x, z, 0).y - y0, L = newLoad(), spade = dig(L, 1, x, topY(i) - 0.2, z, 0.3, Infinity, 1), why = DIG.stop; let n = 0, deep = 0; while (wat[i] > 0 && n++ < 3000) { deep = Math.max(deep, y0 - hgt[i]); dig(L, 99, x, groundAt(x, z) - BITE, z, e.br, e.force * DT); }
      const ice = L.i / YDV; dig(L, 99, x, groundAt(x, z) - BITE, z, e.br, 1); const open = y0 - hgt[i]; spill(x, z, L); while (queue.length) slump(); let j = 0; for (let a = 200; a < 420 && !j; a++) { const q = nearI(a * CS, creekZ(a * CS)); if (Math.abs(a * CS - x) > 3 && wat[q] > 0.05 && own[q] && !pub[q]) j = q; } const top = topY(j), c0 = wat[j], l0 = cov[j]; lay((j / VZ) | 0, j % VZ, 0.1, 0, 0); const on = topY(j) - top, lie = cov[j] - l0, off = takeTop(j, 0.1, 0)[0] / CELL; PL.load.v = PL.load.i = 0.1;
      const q = [w0 > 0.05, Math.abs(up - w0) < 0.1, !spade, why === T_ICE, n > 60, deep === 0, ice > 0.2, open > 0.02, Math.abs(on - 0.1) < 1e-4, Math.abs(lie - 0.1) < 1e-4, Math.abs(off - 0.1) < 1e-4, wat[j] === c0, drawWater(((j / VZ) | 0) * CS, (j % VZ) * CS, 2, 1) === 0]; ok(q.every(Boolean), 'the creek is solid ice ' + w0.toFixed(2) + ' m thick: a machine stands ' + up.toFixed(2) + ' m over the bed, a shovel stops at ' + T_NAME[why] + ', a mini needs ' + (n / 60).toFixed(1) + ' s to break ' + ice.toFixed(1) + ' yd of it out, and only then does the ground come' + (q.every(Boolean) ? '' : ' ' + q.join())); }
    const c1 = S.season; S.held = { w: 500 }; S.win = DT / 2; tick(); const melted = !PL.load.v && !cov.some(h => h) && iceAt(nearI(66, creekZ(66))) === 0; ok(melted, 'at breakup the ice is gone, out of the buckets too'); const back = t.hand && tipsIn(t, tripOf(t).way); run(120); ok(S.season === c1 + 1 && S.t > SEASON_LEN - 5 && !S.win && !(S.held.w > 9) && back && HOP.v < hv && S.mode === 'play', 'at breakup a new year begins, the plant washes again and the truck goes back to the hopper: ' + [S.season, S.t.toFixed(0), back, HOP.v.toFixed(1)].join());
    { nextE = lead() || PL; const aim = pay => { next = { x: 80, z: 40, v: 60, pay, lot: null }; nextT = S.time; pileT = -9; return pileFirst(); }, late = aim(5000), first = aim(100); ok(pileV > 5 && !late && first, 'a poor winter pile waits while a sample promises far more, and else it comes first: ' + pileV.toFixed(0) + ' yards with ' + money(pileG) + ' in them'); next = null; nextT = -9; }
    for (const q of VEHS) { if (q.hand) quit(q); empty(q.load); } while (balls.length) killBall(0); S.built = B0; S.flags = F0; Object.assign(SL, sl); Object.assign(HOP, h0); SITE = null; S.pile = null; S.win = S.owe = S.late = 0; S.up.sluice = 1; [S.cash, S.loan, S.season, S.wages, S.gold, S.price, S.job, S.held, S.fleet, S.spent, S.rent] = keep; applyUpgrades(); S.cash = 1234; }
  S.up.pump = 2; PUMPS.push(Object.assign(newPump(), { on: true, x: 50, z: 37.5, yaw: 1 }), newPump()); S.up.belt = 1; BELTS.push(Object.assign(newBelt(), { on: true, x: 30, z: 40, yaw: 2 })); S.job = { k: 'rail', x0: 80, z0: 44, x1: 87, z1: 49, y: 3, pay: 500, pct: 0.2, yd: 50, paid: 400, want: 250, then: { k: 'pad', x0: 100, z0: 40, x1: 102, z1: 42, y: 0, pay: 200, pct: 0.5 } }; const rj = JSON.stringify(S.job);
    S.built = [{ k: 'pad', x0: 60, z0: 44, x1: 69, z1: 51, y: 3, b: 'store', x: 64, z: 47, yaw: 0, hl: 2.6, hw: 1.9, s: 1, at: 5 }, { k: 'moat', x0: 60, z0: 44, x1: 69, z1: 51, y: 3 }, { k: 'rail', x0: 90, z0: 44, x1: 97, z1: 49, y: 3, b: '', yd: 12, want: 150, paid: 96 }];
  const KEY = 'paystreak-iso-selftest', hs = sum(hgt), gs = sum(fgold), ws = sum(wat), ts = sum(trod), cash = S.cash, ly0 = LY.slice(), ls = LY.reduce((a, h) => a + h, 0), sk = skin.slice(), sts = JSON.stringify(STONES.map(packStone)); S.mam = { up: 5, got: 1, at: [30, 31, 0.2] }; const mini = VEHS.find(q => q.mid === 'mini'); mini.load.v = 0.1; mini.load.g = 3; const at0 = [mini.x, mini.z, mini.yaw]; S.t = 321; S.gold = 77; S.wages = 12; S.pile = [50, 51]; HOP.v = 1.5; save(KEY); mini.x += 3; empty(mini.load); S.t = 5; S.gold = S.wages = HOP.v = 0; S.pile = null; S.mam = { up: 0, got: 0, at: null }; clearStones();
  S.cash = -1; S.fleet = []; for (let i = 0; i < NV; i += 7) { base[i] -= 0.2; fgold[i] += 1; } wat.fill(0); wetBox(); PUMPS.length = 0; BELTS.length = 0;
  const back = load(KEY); parkFleet(S.at); ok(S.t === 321 && S.win === 0 && S.gold === 77 && S.wages === 12 && HOP.v === 1.5 && S.pile && S.pile[1] === 51 && Math.hypot(mini.x - at0[0], mini.z - at0[1]) < 1e-6 && mini.load.v === 0.1 && mini.load.g === 3, 'a save brings back the middle of a year: the clock, the poke, the wages, the hopper, the winter pile and a machine with its load'); empty(mini.load); empty(HOP); S.gold = S.wages = 0; S.pile = null; try { localStorage.removeItem(KEY); } catch (e) {}
  { const l1 = LY.reduce((a, h) => a + h, 0); let n = 0, m = 0, off = 0; for (let i = 0; i < NV; i++) if (fill[i] > 0.02) { m++; if (skin[i] !== sk[i]) n++; } for (let k = 0; k < LY.length; k++) { const film = ly0[k & ~7] < 0.001; off = Math.max(off, Math.abs(LY[k] - (film ? k & 4 ? 0 : ly0[k + 4] : ly0[k])) / (k % 4 === 1 ? 0.01 : 0.001)); } // off: in the steps a save keeps, a cent and a millimetre. A film thinner than that on top goes, and the layer under it comes up
    ok(back && ls > 1 && off < 1.01 && l1 <= ls && n < 0.01 * m && Math.abs(sum(fgrav)) > 1, 'and the layers of the loose ground with it, each to ' + off.toFixed(2) + ' of a millimetre or a cent: ' + n + ' of ' + m + ' points look different'); }
  ok(back && S.cash === cash && S.fleet.join() === 'mini' && Math.abs(sum(hgt) - hs) * CELL < 0.05 && Math.abs(sum(fgold) - gs) < 0.01 && ts > 0 && sum(trod) === ts, 'a save brings back the ground as it was dug, its gold, its roads and the books: off by ' + ((sum(hgt) - hs) * CELL).toExponential(1) + ' m3');
  ok(back && ws > 100 && Math.abs(sum(wat) - ws) < 1e-3 && wb[1] > wb[0] && PUMPS.length === 2 && PUMPS[0].on && PUMPS[0].x === 50 && PUMPS[0].z === 37.5 && PUMPS[0].yaw === 1 && !PUMPS[1].on && BELTS.length === 1 && BELTS[0].on && BELTS[0].x === 30 && BELTS[0].yaw === 2 && STONES.length === 2 && JSON.stringify(STONES.map(packStone)) === sts && JSON.stringify(S.mam) === '{"up":5,"got":1,"at":[30,31,0.2]}', 'and the boulders and the water where they stood, both pumps, one of them where it was set, and the belt: ' + (sum(wat) * CELL).toFixed(0) + ' m3 of water');
  ok(back && JSON.stringify(S.job) === rj && S.built.length === 2 && S.built[1].yd === 12 && S.built[1].want === 150 && S.built[1].paid === 96 && pub[nearI(92, 46)] === 2 && S.built[0].b === 'store' && inside(64, 47) && pub[nearI(61, 45)] === 1 && pub[nearI(58, 45)] === 0 && stays[nearI(61, 45)] === hgt[nearI(61, 45)], 'and what the county has built, with its ground, and the order of the railroad'); S.job = null; S.built = []; pub.fill(0);
  hideModal(); S.mode = 'play'; S.t = 1e9;
  testing = false; inp.C = null; cam.yaw = cam.yawT = Math.PI * 0.75;
  { const js = JSON.stringify({ accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }, { bufferView: 1, componentType: 5126, count: 3, type: 'VEC3' }, { bufferView: 2, componentType: 5123, count: 3, type: 'SCALAR' }], bufferViews: [{ byteOffset: 0 }, { byteOffset: 36 }, { byteOffset: 72 }], materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 0.5, 0, 1] } }], meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }], nodes: [{ name: 'boom', mesh: 0 }] });
    const jb = new TextEncoder().encode(js + ' '.repeat((4 - js.length % 4) % 4)), buf = new ArrayBuffer(28 + jb.length + 80), dv = new DataView(buf); new Uint8Array(buf, 20).set(jb);
    [0x46546C67, 2, buf.byteLength, jb.length, 0x4E4F534A].forEach((w, k) => dv.setUint32(k * 4, w, true)); dv.setUint32(20 + jb.length, 80, true); dv.setUint32(24 + jb.length, 0x004E4942, true);
    const b0 = 28 + jb.length; [0, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1].forEach((w, k) => dv.setFloat32(b0 + k * 4, w, true)); [2, 1, 0].forEach((w, k) => dv.setUint16(b0 + 72 + k * 2, w, true));
    let m = null, bad = false; try { m = parseGLB(buf).boom[0]; } catch (e) { m = { P: [], N: [], col: [e.message] }; } try { parseGLB(new ArrayBuffer(40)); } catch (e) { bad = true; }
    ok(m.P.join() === '0,2,0,1,0,0,0,0,0' && m.N.join() === '0,0,1,0,0,1,0,0,1' && m.col.join() === '1,0.5,0' && bad, 'a glTF file reads into parts: triangles by index, normals, and the ink of each material: ' + m.col.join()); }
  { // co-op: what a host sends of the ground, the water and the loose dirt, a guest reads back the same
    GROUND.forEach((g, a) => sent[a].set(g)); const i = vi(200, 40), was = GROUND.map(g => g[i]); base[i] -= 0.3; fill[i] += 0.11; gsurf[i] += 2; skin[i] = 1; const want = GROUND.map(g => g[i]), gm = packGround();
    GROUND.forEach((g, a) => { g[i] = was[a]; }); unpackGround(gm); const gOk = new Uint32Array(gm, 0, 2)[1] === 1 && GROUND.every((g, a) => g[i] === want[a]) && hgt[i] === Math.fround(base[i] + fill[i]) && !packGround();
    GROUND.forEach((g, a) => { g[i] = was[a]; }); setH(i);
    const w0 = wat.slice(), wm = packWater(); wat.fill(0); unpackWater(wm); let wd = 0, wn = 0; for (let k = 0; k < NV; k++) { wd = Math.max(wd, Math.abs(wat[k] - w0[k])); if (w0[k] > 0) wn++; } wat.set(w0); wetBox();
    spawnBall(40.3, 3.21, 17.7, 0, 0, 0, 0, 2); const bm = packBalls(), real = balls.splice(0); unpackBalls(bm); const gb = balls[real.length - 1], bOk = balls.length === real.length && Math.hypot(gb.p.x - 40.3, gb.p.y - 3.21, gb.p.z - 17.7) < 0.005 && gb.rk === 2 && gb.n === (real[real.length - 1].n & 65535);
    balls.length = 0; balls.push(...real); killBall(balls.length - 1);
    ok(gOk && wn > 100 && wd < 6e-4 && bOk && !buy('nothing') && !buy('retire'), 'co-op: a guest reads back the ground, the water and the loose dirt as the host sent them, and the catalog sells nothing it does not list: water off by at most ' + (wd * 1000).toFixed(2) + ' mm over ' + wn + ' points');
  }
  { // the first season: the outfit stands at the starter pay on borrowed money, and each step opens the next
    S.season = 1; S.deed = false; S.loan = S.gold = S.tail = S.wash = S.wages = S.owe = S.win = 0; S.fleet = []; for (const k in S.up) S.up[k] = 0; applyUpgrades(); PL.veh = null; empty(HOP); grubstake();
    const e = firstRig('ex'), t = firstRig('truck'), at = [], L = LENS[0], bed = Math.hypot(t.x - 0.69 * Math.cos(t.yaw) - e.x, t.z - 0.69 * Math.sin(t.yaw) - e.z), dig = Math.hypot(L.x - e.x, L.z - e.z), aim = Math.abs(angTo(t.yaw + Math.PI, Math.atan2(SL.z - t.z, SL.x - t.x))), next = f => { f(); tickStep(); at.push(S.step); };
    const near = nearVeh() === e, owed = Math.round(dues()); next(() => enterVeh(e)); guide(); const seen = !!e.crew; next(() => { t.load.v = 20 * YDV; }); next(() => { exitVeh(true); e.crew = null; e.hand = newPlayer(99); }); next(() => { HOP.v = 6 * YDV; }); next(() => { t.hand = newPlayer(99); }); next(() => { S.wash = 5000; });
    ok(S.loan === 5000 && S.cash === 800 && owed === 260 && near && seen && bed < 6 && dig < 4.4 && aim < 0.05 && at.join() === '2,3,4,5,6,0', 'a new claim starts with an excavator, a truck and a sluice on a $5,000 loan, the bed ' + bed.toFixed(1) + ' m and the pay ' + dig.toFixed(1) + ' m from the excavator, and the first season leads on step by step: ' + at.join(' ')); }
  { // moving on: float gold gives a shallow streak away, and the second season leads from the specks to a crew at work on them
    const near = LENS.slice(1).filter(l => l.d > 0.5 && l.d < 1.6 && Math.abs(l.z - creekZ(l.x)) > 3), shown = near.filter(l => { const x = l.x, z = l.z + 0.3 * l.rz * Math.sign(creekZ(l.x) - l.z); let n = 0; for (let a = -0.5; a <= 0.5; a += 0.25) for (let b = -0.5; b <= 0.5; b += 0.25) if (dens(nearI(x + a, z + b), 0.06) > 1.5) n++; return n > 12; }).length;
    const e = firstRig('ex'), t = firstRig('truck'), F = S.flags, said = [], hear = (re, f) => { if (f) f(); nextT = -9; const m = moveOn(); said.push(m && re.test(m.say) ? 1 : 0); }, by = (v, x, z) => { v.x = clamp(x, 3, LX - 3); v.z = clamp(z, 3, LZ - 3); };
    S.season = 2; S.step = 0; S.mode = 'play'; S.flags = []; PL.veh = e.crew = e.hand = t.crew = t.hand = null; e.on = t.on = 0; e.shown = t.shown = false; hear(/yellow specks/); const P = next || { x: 60, z: 40 };
    hear(/Good ground/, () => { by(e, P.x + 12, P.z); S.flags.push({ x: P.x, z: P.z, v: 40, d: 0 }); }); if (next && next.lot) { S.land.push(next.lot); stake(); hear(/Good ground/); } hear(/Drive the excavator/, () => { by(e, P.x + 12, P.z); by(t, P.x + 24, P.z); PL.veh = e; }); const has = SL.on; SL.on = false; /* no way to the hopper for a driver to find: the trip has to be shown */ hear(/Back off/, () => { by(e, P.x + 1, P.z); e.no = P.x + ',' + P.z; }); hear(/Now bring the truck/, () => by(e, P.x + 3, P.z)); hear(/Park the truck/, () => { PL.veh = t; }); hear(/Back into/, () => by(t, P.x + 7, P.z));
    hear(/Show the driver/, () => { PL.veh = e; }); { const l = t.load.v; t.load.v = t.cap; const b = moveOn(); t.load.v = l; ok(b && /new way/.test(b.say), 'with no room in the truck for one more bucket, the guide sends the truck off first: ' + (b && b.say.slice(0, 60))); } hear(/Press H/, () => { e.shown = true; }); hear(/learn the new way/, () => { PL.veh = null; e.on = 1; }); hear(/Back up to the hopper/, () => { PL.veh = t; t.load.v = t.cap; }); PL.veh = null; t.on = 1; nextT = -9; const rest = moveOn();
    S.tail = 40; S.pay = 0; e.on = 100; hear(/digs past your sample/); SL.on = has; PL.veh = null; e.on = t.on = 0; t.load.v = 0; S.flags = F;
    ok(near.length > 5 && shown > 0.7 * near.length && said.every(q => q) && !rest, 'specks show over ' + shown + ' of ' + near.length + ' shallow streaks, and the second season leads from them to a crew that digs there: ' + said.join('')); }
  { // a sample under a frozen cover promises a stock excavator less than one with powder, a charge leaves its pay in place, and the guide asks for the charge
    const e = firstRig('ex'), k0 = kind.slice(), keep = [S.up.powder, S.up.force, S.flags, S.step, S.season, S.mode, PL.veh, S.stats.dug], i = nearI(e.x + 8 < LX - 6 ? e.x + 8 : e.x - 8, e.z), f = { x: (i / VZ | 0) * CS, z: i % VZ * CS, v: 40, d: 0, y: base[i], c: [2, 60, 60, 60, 2], w: [2, 60, 60, 60, 2] }, d0 = dF[i], b0 = base[i], f0 = fill[i]; kind[i] = 1; dF[i] = 0.8; S.up.force = S.up.powder = 0; exStats(e); const at = () => holeAt(f, 5, 1, 130, 1)[0], stock = at(), s0 = frostAt(i), need = goalAt(f).need.includes('a Powder Magazine'); S.up.force = 1; exStats(e); const teeth = at(); S.up.powder = 1; const pow = at(), w0 = icy(f); base[i] -= 1.5; fill[i] += 1.5; const after = sunkAt(f), w1 = icy(f); base[i] = b0; fill[i] = f0; dF[i] = d0; kind.set(k0); [S.up.powder, S.up.force] = keep; exStats(e);
    ok(stock < teeth && stock < 0.5 * pow && teeth < pow && s0 === 4 && need && w0 && !w1 && after < 0.05, 'a frozen cover of 0.8 m: the sample promises ' + [stock, teeth, pow].map(v => money(v)).join(', ') + ' to a stock bucket, to Tiger Teeth and to powder, and a charge leaves the pay where it is'); }
  { // co-op: a guest hears of a crew once, when it changes, with its trip
    const v = VEHS.find(q => !q.crew && !q.hand), keep = [NET.ws, NET.cw, NET.at, NET.ev, NET.sj, NET.wat, NET.bk], G = Object.assign(newPlayer(97), { heard: NET.at - 900 }), out = [], ask = () => { out.length = 0; hostSend(NET.at + 100); return (out[0].cr || []).find(q => q[0] === VEHS.indexOf(v)); }; NET.ws = { readyState: 1, send: m => { if (typeof m === 'string') out.push(JSON.parse(m)); } }; NET.cw = []; const none = ask(); v.crew = { way: [[1, 2, 0, 0, 0], [3, 4, 0, 1, 0]], waste: 5 }; v.hand = newPlayer(98); const one = ask(); G.inp.w = 1; PLAYERS.push(G); const two = ask(), calm = !out[0].S && !G.inp.w; PLAYERS.pop(); v.crew = v.hand = null; const gone = ask();
    [NET.ws, NET.cw, NET.at, NET.ev, NET.sj, NET.wat, NET.bk] = keep; GROUND.forEach((g, a) => sent[a].set(g)); ok(none && !none[1] && one && one[1].length === 2 && one[2] === true && one[3] === 5 && !two && calm && gone && !gone[1] && !gone[2], 'a guest hears of a crew once, when it changes, and of the books, and one whose line is dead lets go of the keys: ' + JSON.stringify([one, two, gone])); }
  { // season two: a few specks on frozen ground come before a nearer, wide, bright patch on grass. Season one does not know them
    const e = firstRig('ex'), g0 = gsurf.slice(), k0 = kind.slice(), keep = [S.season, S.flags, S.stats.x, e.x, e.z, e.on], pick = n => { S.season = n; nextT = -9; next = null; const p = nextPay(); return p ? [p.s, !!p.ice] : []; }; let at = null; for (let ix = 40; ix < NX - 40 && !at; ix += 4) for (let iz = 40; iz < NZ - 40 && !at; iz += 4) { const x = ix * CS, z = iz * CS, okAt = i => own[i] && fill[i] < 0.01 && depthOf(i) < 0.05 && wat[i] < 0.01 && !STONES.some(q => q.r && Math.hypot(q.x - (i / VZ | 0) * CS, q.z - i % VZ * CS) < q.r + 3); if (okAt(vi(ix, iz)) && okAt(vi(ix + 24, iz))) at = [ix, iz]; }
    gsurf.fill(0); kind.fill(0); S.flags = []; e.on = 0; let got = []; if (at) { const [ix, iz] = at; e.x = (ix + 24) * CS; e.z = iz * CS; for (let a = -8; a <= 8; a++) for (let b = -8; b <= 8; b++) { gsurf[vi(ix + 24 + a, iz + b)] = 20; kind[vi(ix + a, iz + b)] = 1; } for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) gsurf[vi(ix + a, iz + b)] = 3; got = [pick(2), pick(1)]; }
    gsurf.set(g0); kind.set(k0); S.season = keep[0]; S.flags = keep[1]; [e.x, e.z, e.on] = keep.slice(3); nextT = -9; next = null; ok(at && got[0][0] === 60 && got[0][1] && got[1][0] > 7 && !got[1][1], 'from season two the guide goes for specks on frozen ground first: ' + JSON.stringify(got)); }
  { // a hired digger digs where the miner pointed, and fills any truck its arm reaches, not only one that stands where the first one stood
    const e = firstRig('ex'), t = firstRig('truck'), ox = t.x, oz = t.z, p = exFrame(e).tip, dig = inp.dig, C = inp.C; t.x = e.x > 60 ? e.x - 30 : e.x + 30; t.z = e.z; t.load.v = 0; t.moved = 0;
    e.crew = { way: [[e.x, e.z, e.yaw, 0, 0]], seen: 0 }; e.load.v = 0.01; inp.dig = 1; inp.C = { x: p[0] + 0.9, z: p[2] }; watchDig(e); const w = e.crew.way[1], aim = w ? Math.hypot(w[0] - inp.C.x, w[1] - inp.C.z) : 9; inp.dig = dig; inp.C = C;
    e.hand = newPlayer(99); e.crew = { way: [[e.x, e.z, e.yaw, 0, 0], [e.x + 3, e.z, 0, 1, 0], [e.x, e.z + 5, 0, 2, 1]], m: 'dump', tm: 0, bad: new Set() }; e.load.v = 0.5 * e.cap; e.load.g = 50 * e.cap; workDig(e); const far = e.say; t.x = e.x - 5; workDig(e); const by = e.say;
    const q = S.step, sn = S.season, tl = S.tail, f0 = S.flags; S.step = 0; S.season = 2; S.tail = 0; S.flags = []; e.on = 1; t.on = 0; PL.veh = null; nextT = -9; const lone = moveOn(); S.step = q; S.season = sn; S.tail = tl; S.flags = f0; ok(lone && /no driver/.test(lone.say), 'the guide says so when a digger loads a truck that nobody drives');
    { let ok1 = 0; for (let x = 12; x < LX - 12 && !ok1; x += 3) for (let z = 12; z < LZ - 12 && !ok1; z += 3) if (own[nearI(x, z)] && Math.abs(z - creekZ(x)) > 9 && openFor(e, x, z, 0, [t]) && openFor(t, x - 5, z, 0, [e]) && openFor(e, x + 6, z, 0, [t]) && openFor(e, x, z + 6, 0, [t])) { ok1 = 1; e.x = x; e.z = z; t.x = x - 5; t.z = z; } } // open ground on every side: the guide's test before this one leaves the machines anywhere
    const barren = paid => { e.hand = newPlayer(99); e.crew = { way: [[e.x, e.z, e.yaw, 0, 0], [e.x + 3, e.z, 0, 1, 0], [t.x, t.z, 0, 2, 1]], m: 'dump', tm: 0, bad: new Set(), paid, waste: paid ? 6 : 0 }; e.load.v = 0.5 * e.cap; e.load.g = 0; workDig(e); return e.crew && e.crew.cast; }, heap = barren(0), aside = e.say, more = barren(1);
    ok(heap && aside === 'throwing barren dirt aside' && Math.hypot(heap.x - e.x - 3, heap.z - e.z) > 3.9 * e.s && Math.hypot(heap.x - t.x, heap.z - t.z) > t.hl && !more && !e.crew, 'a driver throws barren dirt aside, clear of the cut and the truck, and stops when the pay is gone'); e.on = 0;
    { const w = []; for (let k = 0; k <= 40; k++) w.push([k / 4, 0, 0, 0, 0]); for (let k = 39; k > 12; k--) w.push([k / 4, 0.1, 0, 0, 0]); for (let k = 13; k <= 80; k++) w.push([k / 4, 0, 0, 0, 0]); w.push([20, 0, 0, 1, 2]); for (let k = 79; k > 20; k--) w.push([k / 4, 0, 0, 0, 0]); const o = straighten(w), len = q => q.reduce((s, p, k) => s + (k ? Math.hypot(p[0] - q[k - 1][0], p[1] - q[k - 1][1]) : 0), 0);
      { const roll = x0 => { const w = [], x1 = x0 + t.hl + 0.5; for (let k = 24; k >= 0; k--) w.push([x1 + k / 4, SL.z, 0, k < 4 ? 1 : 0, 0]); crewOn(t, w); const n = t.crew.P.filter(p => p.act && p.t).length; quit(t); t.on = 0; return n; }, a = roll(SL.x), b = roll(SL.x + 20); ok(a === 1 && b === 0, 'a driver who saw you tip while the truck still rolled stands at the hopper until the bed is empty, and lays a strip of gravel along a road as you did'); }
      ok(len(w) > 47 && len(o) < 36 && o[0] === w[0] && o.at(-1) === w.at(-1) && o.some(p => p[3] === 1) && o.length > 120, 'a truck driver leaves out the detours you made on the trip: ' + len(o).toFixed(0) + ' m in place of ' + len(w).toFixed(0)); }
    { const h = S.held, up = S.up.sluice, y = S.tail, hear = (q, yd) => { S.held = q; S.tail = yd; return heldNote(true); }; S.up.sluice = 1; const said = [hear({ w: 300, d: 300, dw: 100, t: 300, tw: 200 }, 170), hear({ w: 300, d: 300, dw: 180, t: 300 }, 90), hear({ w: 300, d: 300, dw: 60, t: 300, tw: 240 }, 90), hear({ w: 20, d: 20, dw: 20 }, 1)]; S.held = {}; e.say = 'waiting for a truck'; for (let k = 0; k < 60; k++) tally(e); const one = S.held.dw; S.held = h; S.up.sluice = up; S.tail = y;
      ok(/34<.*38 at most.*Wash Plant/.test(said[0]) && /60%.*for a truck.*Dump Truck/.test(said[1]) && /80%.*bigger bucket/.test(said[2]) && !said[3] && Math.abs(one - 1) < 0.01, 'in winter the catalog says what held the crew up: the plant, the trucks or the digger'); }
    { const h = S.held, u = { ...S.up }, y = S.tail, hv = HOP.v, m = 5 / YDV / saleMult(), bad = (r, v) => { HOP.v = v * YDV; return poor({ v: 1, g: m, r, s: 0 }); }; S.up.sluice = 2; S.up.crush = 0; const p = [bad(0, 40), bad(1, 5), bad(1, 40)]; S.held = { w: 300, d: 300, t: 300, hop: 200, rock: 150 }; S.tail = 90; const say = heldNote(true); S.up.crush = 1; p.push(bad(1, 40)); const then = heldNote(true); S.held = h; Object.assign(S.up, u); S.tail = y; HOP.v = hv;
      ok(p.join() === 'false,false,true,false' && /50%.*Jaw Crusher/.test(say) && !/Crusher/.test(then), 'rock that pays $5 a yard is worth hauling until the plant falls behind, and the catalog names the Jaw Crusher for it'); }
    { const st = S.t, hv = HOP.v, lv = t.load.v, w = []; HOP.v = 0; for (let k = 0; k <= 40; k++) w.push([SL.x + 14 - k / 4, SL.z, 0, k > 38 ? 1 : 0, k > 38 ? 1 : 0]); t.load.v = 0.2 * t.cap; const says = [300, 8].map(s => { crewOn(t, w); Object.assign(t.crew, { k: 0, done: false, quiet: 2, last: t.load.v }); S.t = s; work(t); return t.say; }); quit(t); t.on = 0; S.t = st; HOP.v = hv; t.load.v = lv;
      const i = nearI(e.x + 3, e.z), n0 = kind.slice(), f0 = dF.slice(), l0 = fill.slice(); e.crew = { way: [[e.x, e.z, e.yaw, 0, 0], [e.x + 3, e.z, 0, 1, 0]], bad: new Set() }; const soft = spotFor(e); kind.fill(2); dF.fill(0); fill.fill(0); const hard = spotFor(e), why = e.crew.tough; kind.set(n0); dF.set(f0); fill.set(l0); e.crew = null;
      ok(says[0] === 'waiting for a load' && says[1] !== 'waiting for a load' && soft && !hard && why === T_REEF, 'near freeze-up a truck leaves with what it has, and a digger does not try a reef its bucket cannot cut'); }
    { const j0 = S.job, v0 = PL.veh, at0 = jobAt, c0 = inp.C, p0 = [e.gk, e.gy, e.bit, e.bitAt, PL.x, PL.z, PL.y, PL.by], n = [], y = groundAt(e.x + 3, e.z) - 0.6; PL.veh = e; inp.C = null; jobAt = -99; S.job = { k: 'cellar', x0: e.x + 4, x1: e.x + 8, z0: e.z - 2, z1: e.z + 2, y, pay: 0, pct: 0 }; e.gk = 0; floorKey(e, e.x + 3, e.z); n.push(e.gy === y, onTheJob(e), !goalOf(e)); e.gk = 0; floorKey(e, e.x - 3, e.z); n.push(e.gy !== y); e.gk = 1; e.gy = y; const bt = beat; beat = 0; S.job.x0 += 14; S.job.x1 += 14; tickJob(); beat = bt; n.push(!e.gk);
      e.load.v && spill(e.x, e.z, e.load); e.bitAt = [e.x + 3, 0, e.z].filter((q, k) => k !== 1); e.bit = S.time - 5; n.push(shown(e)); e.bit = S.time - 60; n.push(!shown(e)); PL.veh = null; S.job = j0; jobAt = at0; const o = VEHS.find(q => q !== e && !q.float), p = [o.x, o.z, o.y]; [PL.x, PL.z, PL.y] = [e.x, e.z + e.hw + 1, e.y]; PL.by = null; o.x = e.x; o.z = e.z + 2 * (e.hw + 1); o.y = e.y; const a = nearVeh(); o.x += (o === a ? 0.4 : -0.4); PL.face += 3.1; const b = nearVeh(); PL.face -= 3.1; n.push(a === b); [o.x, o.z, o.y] = p; [e.gk, e.gy, e.bit, e.bitAt, PL.x, PL.z, PL.y, PL.by] = p0; PL.veh = v0; inp.C = c0;
      ok(n.every(q => q), 'G near a county job takes the level of the job and lets go of it far from there, H at the job is for the job, a bucket just dug counts though it is empty, and E keeps to the machine it named: ' + n.map(Number).join('')); }
    { const see = (kind, acts) => seenIt({ kind, crew: { way: acts.map((a, k) => [k, 0, 0, a, 0]) } }), said = [see('loader', [0, 0, 0, 0]), see('loader', [1, 1, 0, 0]), see('loader', [1, 1, 0, 2]), see('scraper', [1, 1, 1, 0]), see('scraper', [1, 1, 0, 2]), see('truck', [0, 0, 0, 0]), see('truck', [0, 0, 0, 1]), see('dozer', [0, 0, 0, 0])].map(Number).join('');
      const u = { ...S.up }, x = 70, z = creekZ(x) > 32 ? creekZ(x) - 3 : creekZ(x) + 3, f = { x, z, v: 90, c: [40, 40, 60, 90, 200, 300, 300, 200], s: [2, 2, 40, 90, 200, 300, 300, 200], y: orig[nearI(x, z)] }; Object.assign(S.up, { breaker: 0, powder: 0 }); const need = goalAt(f).need.join(); S.up.breaker = 1; const then = goalAt(f).need.join(); Object.assign(S.up, u);
      ok(said === '00101011' && /a Rock Breaker,a Dragline$/.test(need) && !/Breaker/.test(then) && listed(['a', 'b', 'c']) === 'a, b and c', 'a driver has seen the job once the load is tipped, and a stake names the breaker for the quartz over its pay: ' + said + ', ' + need); }
    { const c = [0, 0, 0, 1, 80, 200, 150, 90], x = 70, z = creekZ(x) > 32 ? creekZ(x) - 20 : creekZ(x) + 20, u = S.up.pump, s = e.s, t0 = S.t, val = z => promise({ x, z, v: 150, c }, 1); S.t = 300; S.up.pump = 1; e.s = 1.3; const deep = val(z), bank = val(creekZ(x) + 5); e.s = 0.85; const small = val(z); S.up.pump = u; e.s = s; S.t = t0;
      ok(deep > 1000 && !bank && small < 0.6 * deep, 'pay on the bedrock counts for a Mining Shovel, ' + money(deep) + ', less for a mini, ' + money(small) + ', and not at all where the pit would break into the creek'); }
    { const X = VEHS.filter(q => q.kind === 'ex'), s0 = X.map(q => q.s), F0 = S.flags, fl = S.fleet, u = S.up.pump, lv0 = S.up.sluice, n0 = S.season, at = own.findIndex((o, i) => o && Math.abs((i % VZ) * CS - creekZ(((i / VZ) | 0) * CS)) > 13 && WT[(i / VZ) | 0] > base[i] - 3.2 && !fill[i]), x = ((at / VZ) | 0) * CS, z = at % VZ * CS, f = { x, z, v: 200, d: 3.7, r: 1, c: [0, 0, 0, 1, 40, 100, 200, 200], y: base[at] }; // a hole on the bedrock, as a goal
      S.season = 3; S.up.sluice = 3; S.fleet = ['mini', 'truck']; X.forEach(q => q.s = 0.85); S.up.pump = 0; S.flags = [{ ...f, r: 0 }]; const blind = goalNote(); S.flags = [f]; const q = goalAt(f), k = bestGear(), note = goalNote(); S.fleet = ['mini', 'truck', 'drag']; const d = goalAt(f), k2 = bestGear(); S.season = n0; S.up.sluice = lv0; S.fleet = fl; S.up.pump = u; S.flags = F0; X.forEach((q, k) => q.s = s0[k]);
      ok(at >= 0 && /Nobody has looked/.test(blind) && q.now < 0.3 * q.all && q.n > 6 && q.need.join() === 'a Trash Pump,a Mining Shovel' && k && note.includes(k.buy[0][0]) && d.now > 0.9 * d.all && !d.need.length && !k2, 'a core to the bedrock is a goal: ' + about(q.now) + ' as it is and ' + about(q.all) + ' with ' + listed(q.need) + '. The catalog names the gear that pays for itself there, ' + (k ? k.buy.map(b => b[0]).join(' and ') : 'none') + ', and is silent once it is bought'); }
    { const F0 = S.flags, V0 = PL.veh, n0 = next, l0 = e.load.v, g0 = e.load.g, on = e.on, P = { x: e.x + 3, z: e.z, v: 50, pay: 900 }; S.flags = [{ x: P.x, z: P.z, v: 50, d: 0.2, c: [90, 0], y: base[nearI(P.x, P.z)] + 0.6 }]; e.on = 0; e.shown = false; PL.veh = e; const ask = (l, g = 60) => { e.load.v = l * e.cap; e.load.g = g * e.load.v / YDV / saleMult(); next = P; nextT = -9; return nextPay() === P; }, full = ask(0.8), bare = ask(0) || ask(0.8, 1); P.lot = { c: 1 }; const sold = ask(0.8) && !P.lot, far = wayRound([10, 10], [60, 10], (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 3, () => true); S.flags = F0; PL.veh = V0; next = n0; nextT = -9; e.load.v = l0; e.load.g = g0; e.on = on; ok(sold && far && far.length > 9, 'a lot that is bought is no longer for sale, not even with dirt in the bucket, and a driver finds a way of 50 m'); ok(full && !bare, 'the guide does not send a miner away with the pay of the last sample still in the bucket, and with barren dirt in it the sample is no longer the goal'); }
    { const F0 = S.flags, y = base[nearI(70, 40)], f = up => ({ x: 70, z: 40, v: 50, d: 0.75, c: [10, 50, 5], y: y + up }), a = leftIn(f(0)), b = leftIn(f(0.5)); S.flags = [f(0.5), f(1.6)]; run(62); const n = S.flags.length; S.flags = F0; ok(a.d === 0.75 && b.v === 50 && b.d === 0.25 && n === 1, 'a flag names the pay that is still in the ground, how deep it lies now, and goes when all of it is dug'); }
    { const P = { x: e.x + 3.2, z: e.z }, q = parkAt(e, t, P), d = Math.hypot(q[0] - e.x, q[2] - e.z); ok(d < 0.01 || d < BESIDE(e) - 1 && Math.hypot(q[0] - P.x, q[2] - P.z) > t.hl + 1.9, 'the arrow for the truck points at a place in reach of the arm and clear of the sample: ' + d.toFixed(1) + ' m from the excavator'); }
    { const C0 = inp.C, d0 = inp.dig, p = exFrame(e).tip, a = Math.atan2(p[2] - e.z, p[0] - e.x), learn = wcab => { e.crew = { way: [[e.x, e.z, e.yaw, 0, 0]], seen: 0 }; e.load.v = 0.01; e.wcab = wcab; e.wd = 0; inp.dig = 1; inp.C = { x: p[0] + 3 * Math.cos(a), z: p[2] + 3 * Math.sin(a) }; watchDig(e); return e.crew.way[1]; }, tx = t.x; t.x = e.x > 60 ? e.x - 30 : e.x + 30; const past = learn(0), swing = learn(2); inp.C = C0; inp.dig = d0; t.x = tx; e.crew = null; e.load.v = 0; e.wcab = 0;
      ok(past && Math.hypot(past[0] - p[0], past[1] - p[2]) < 0.01 && !swing, 'pointed past the reach of the arm, a driver learns the place where the bucket bites, and nothing while it still swings'); }
    { const h0 = hgt.slice(), w0 = wat.slice(), pu = PUMPS.splice(0), way = [[e.x, e.z, e.yaw, 0, 0], [e.x + 3.4, e.z, 0, 1, 0]], big = Object.assign({}, e, { s: 1.3 }); wat.fill(0); hgt.fill(e.y - 3); e.crew = { way, bad: new Set() }; big.crew = { way, bad: new Set() }; const small = spotFor(e), deep = spotFor(big); hgt.set(h0); wat.set(w0);
      const dry = drain(e); PUMPS.push(newPump()); const wet = drain(e), p = PUMPS[0], far = Math.hypot(p.x - e.x - 3.4, p.z - e.z), out = Math.hypot(p.x + PUMP_HOSE * Math.cos(p.yaw) - e.x - 3.4, p.z + PUMP_HOSE * Math.sin(p.yaw) - e.z); PUMPS.length = 0; PUMPS.push(...pu); e.crew = null;
      ok(!small && deep && !dry && wet && p.on && p.crew && far < 2.5 && out > 12, 'the driver of a Mining Shovel digs on 3 m down, where the mini stops, and a driver sets an idle pump down at a cut that floods, with the hose ' + out.toFixed(0) + ' m off'); }
    e.hand = e.crew = null; e.load.v = e.load.g = 0; t.x = ox; t.z = oz;
    const s0 = S.step, trip = x => { t.crew = { way: [[x, SL.z, 0, 0, 0], [x, SL.z, 0, 1, 1]] }; t.on = 0; t.hand = null; S.step = 0; guide(); const r = [t.shown, !!t.crew].join(); t.crew = null; t.shown = false; return r; }, home = trip(SL.x + 4), astray = trip(SL.x + 20); S.step = s0;
    ok(home === 'true,true' && astray === 'false,false', 'a truck driver has seen the trip once the load went in the hopper, and starts to watch again when it was tipped out on the way: ' + home + ' and ' + astray);
    { const q = { ...t, crew: null, hand: null }, line = (n, back) => [...Array(n)].map((_, k) => [30 + 0.25 * Math.min(k, back ? n - k : k), 40, 0, k === (back ? n >> 1 : n - 1) ? 2 : 0, 0]); crewOn(q, line(11)); const near = q.crew.P.length; crewOn(q, line(41, 1)); ok(near === 20 && q.crew.P.length === 41, 'a trip of 3 m to a hopper close by has a way back like any other, and a trip shown there and back is driven once round: ' + near + ' and ' + q.crew.P.length + ' stops'); }
    ok(aim < 0.01 && far === 'waiting for a truck' && by === 'dumping', 'a driver digs where you point (off by ' + aim.toFixed(2) + ' m), and fills a truck on either side: ' + far + ', then ' + by); }
  { // two machines side by side, a save made in the cab, and a save that is cut off
    const V = VEHS.splice(0), P = [PL.x, PL.z, PL.face, PL.veh], q = (z, hl, hw) => ({ x: 60, z, y: groundAt(60, z), yaw: 0, hl, hw, load: newLoad() }), a = q(40, 1.3, 0.8), b = q(43.6, 3.6, 1.3); VEHS.push(a, b); PL.veh = null; PL.x = 60; PL.z = 41.2; PL.face = -Math.PI / 2; const one = nearVeh() === a; PL.z = 41.6; PL.face = Math.PI / 2; const two = nearVeh() === b; PL.veh = b; const at = pack().pl; VEHS.splice(0, 9, ...V); [PL.x, PL.z, PL.face, PL.veh] = P;
    const cash = S.cash, fleet = S.fleet.join(); let kept = ''; try { localStorage.setItem(KEY, JSON.stringify({ ...pack(true), cash: cash + 5, fleet: ['ex'], dug: '@' })); } catch (e) {} const read = load(KEY); try { kept = localStorage.getItem(KEY + '-unread'); localStorage.removeItem(KEY); localStorage.removeItem(KEY + '-unread'); } catch (e) {}
    ok(one && two && Math.hypot(at[0] - 60, at[1] - 43.6) < 2.1 && !read && S.cash === cash && S.fleet.join() === fleet && kept, 'E takes the machine the miner stands beside, a save made in the cab puts the miner beside it, and a save that cannot be read is put aside and changes nothing'); }
  const pass = out.every(l => l[0] === 'o');
  document.title = 'selftest ' + (pass ? 'PASS' : 'FAIL'); $('test').textContent = 'SELFTEST ' + (pass ? 'PASS' : 'FAIL') + '   ' + ((performance.now() - t0) / ticks).toFixed(2) + ' ms a tick over ' + ticks + ' ticks, physics step at its worst ' + peak.toFixed(1) + ' ms\n' + out.join('\n');
}

// ---------- co-op: the wire
// The host runs the whole claim. A guest runs none of it: thirty times a second it sends what its miner's hands do, and it draws what the host sends back.
// The host sends a miner who joins the claim as a save holds it. Then, thirty times a second: the columns of ground that changed, every loose ball, and one record of the miners,
// the machines, the plant and the books (the books only when they change), with the words and sounds since the last one. The water goes five times a second.
// Both talk through the relay in iso/serve.js. It passes the host's messages to every guest, and each guest's to the host with the guest's number put in front.
// ponytail: the record is JSON and whole every time, and a guest sees its own miner move only when the host says so: about 140 kB a second with two miners and a tenth of a second behind, which a house network carries.
// Across the internet, pack the record in binary, send only what changed, and move the guest's own miner at once.
const GROUND = [base, fill, gsurf, skin, cov], GN = GROUND.length, sent = GROUND.map(() => F32()); // sent: the ground as the guests last had it
const EASE_LIN = ['x', 'y', 'z', 'pitch', 'roll', 'd', 'ty', 'blade', 'tip', 'lift', 'low', 'lean', 'sag', 'heel', 'px', 'py', 'pz'], EASE_ANG = ['face', 'yaw', 'cab'], EASED = new Set([...EASE_LIN, ...EASE_ANG]); // what a guest draws gliding to its place, not jumping
const KEYS = ['w', 'a', 's', 'd', 'dig', 'dump', 'e', 'f'], EDGES = ['e', 'r', 'q', 'h', 't', 'p', 'v', 'g', 'k', 'click', 'wheel', 'escape'], MINE = new Set(['gait', 'gaitW', 'veh', 'dig', 'dump']); // MINE: what a guest keeps its own count of, of a miner
const flatOf = o => { const r = {}; for (const k in o) { const t = typeof o[k]; if (t === 'number' || t === 'boolean' || t === 'string') r[k] = o[k]; } return r; };
const round3 = (k, v) => typeof v === 'number' ? Math.round(v * 1e3) / 1e3 : v;
function send(m) { if (NET.ws && NET.ws.readyState === 1) NET.ws.send(m.byteLength === undefined ? JSON.stringify(m, round3) : m); }
// Ground: each column that changed since the last send, as its number and then its base, its fill, the gold showing on it, what its skin is and the dirt on its ice. The layers under that stay with the host.
function packGround() {
  const idx = []; for (let i = 0; i < NV; i++) if (base[i] !== sent[0][i] || fill[i] !== sent[1][i] || gsurf[i] !== sent[2][i] || skin[i] !== sent[3][i] || cov[i] !== sent[4][i]) idx.push(i);
  const n = idx.length, buf = new ArrayBuffer(8 + n * 4 * (1 + GN)), I = new Uint32Array(buf, 0, 2 + n), V = new Float32Array(buf, 8 + n * 4); I[0] = 1; I[1] = n;
  idx.forEach((i, k) => { I[2 + k] = i; for (let a = 0; a < GN; a++) V[k * GN + a] = sent[a][i] = GROUND[a][i]; });
  return n ? buf : null;
}
function unpackGround(buf) {
  const n = new Uint32Array(buf, 0, 2)[1], I = new Uint32Array(buf, 8, n), V = new Float32Array(buf, 8 + n * 4, n * GN);
  for (let k = 0; k < n; k++) { const i = I[k]; if (i >= NV) continue; if (Math.abs(V[k * GN] + V[k * GN + 1] - hgt[i]) > 0.005) { trod[i] = 0; torn[i] = 255; } for (let a = 0; a < GN; a++) GROUND[a][i] = V[k * GN + a]; setH(i); }
  glDirty = true;
}
// Water: for each row of the grid that is wet, where its water starts, how many points it covers, and the depth at each in millimetres.
function packWater() {
  const o = new Uint16Array(4 + VX * 3 + NV); let k = 4, rows = 0;
  for (let ix = 0; ix <= NX; ix++) {
    let lo = -1, hi = -1; for (let iz = 0, i = ix * VZ; iz <= NZ; iz++, i++) if (wat[i] > 5e-4) { if (lo < 0) lo = iz; hi = iz; } if (lo < 0) continue;
    o[k++] = ix; o[k++] = lo; o[k++] = hi - lo + 1; rows++; for (let i = ix * VZ + lo; i <= ix * VZ + hi; i++) o[k++] = Math.min(65535, Math.round(wat[i] * 1000));
  }
  new Uint32Array(o.buffer, 0, 2).set([2, rows]); return o.buffer.slice(0, k * 2);
}
function unpackWater(buf) {
  const o = new Uint16Array(buf), rows = new Uint32Array(buf, 0, 2)[1]; wat.fill(0);
  for (let k = 4, r = 0; r < rows; r++) { const ix = o[k++], lo = o[k++], n = o[k++]; if (ix > NX || lo + n > VZ) return; for (let j = 0; j < n; j++) wat[ix * VZ + lo + j] = o[k++] / 1000; }
  wetBox();
}
// Loose dirt: every ball as where it is to 2 mm, its number, which sets how it lies, and whether it is dark, rock or gold.
function packBalls() {
  const n = balls.length, o = new Uint16Array(4 + n * 5); new Uint32Array(o.buffer, 0, 2).set([3, n]);
  balls.forEach((b, k) => { const p = b.translation(); o.set([p.x * 500, (p.y + 30) * 500, p.z * 500, b.n & 65535, b.shade | b.rk << 2 | (b.g > BV / YDV * 40 ? 16 : 0)], 4 + k * 5); });
  return o.buffer;
}
// A guest keeps the last few records of the balls (BF: the host's time, the record, where each ball's number sits in it) and draws each ball between two of them.
const BF = [];
function unpackBalls(buf) {
  const o = new Uint16Array(buf), at = new Map(); for (let j = 4; j < o.length; j += 5) at.set(o[j + 3], j);
  BF.push([NET.ts, o, at]); if (BF.length > 12) BF.shift(); showBalls(Infinity);
}
function showBalls(rt) { // a guest's balls are pictures: they have a place and no body
  if (!BF.length) return; const [A, B, f] = between(BF, rt), o = B[1], a = A[1]; balls.length = Math.min(new Uint32Array(o.buffer, 0, 2)[1], MAX_BALLS);
  for (let k = 0; k < balls.length; k++) {
    const b = balls[k] || (balls[k] = { p: {}, translation() { return this.p; } }), j = 4 + k * 5, fl = o[j + 4], i = A[2].get(o[j + 3]), pa = i === undefined ? o : a, ii = i ?? j, x = o[j] / 500, y = o[j + 1] / 500 - 30, z = o[j + 2] / 500;
    const x0 = pa[ii] / 500, y0 = pa[ii + 1] / 500 - 30, z0 = pa[ii + 2] / 500, g = Math.hypot(x - x0, y - y0, z - z0) < 2 ? f : 1; // a new ball, or another under the same number: no gliding
    b.p.x = x0 + (x - x0) * g; b.p.y = y0 + (y - y0) * g; b.p.z = z0 + (z - z0) * g; b.n = o[j + 3]; b.shade = fl & 3; b.rk = fl >> 2 & 3; b.g = fl & 16 ? 1e9 : 0;
  }
}
const roomName = s => s.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9_-]/g, '').slice(0, 32); // what worker.js takes as a room
const joinLink = () => location.origin + location.pathname + '?join&room=' + NET.room;
function netOpen() {
  const host = !NET.role, room = NET.room = NET.room || QS.get('room') || Math.random().toString(36).slice(2, 8); let ws; // room: which game on the server, for worker.js on Cloudflare
  if (host) history.replaceState(null, '', location.pathname + '?host&room=' + room);
  try { ws = NET.ws = new WebSocket(location.origin.replace(/^http/, 'ws') + '/ws?' + (host ? 'host' : 'join') + '&room=' + encodeURIComponent(room)); } catch (e) { netDown('Co-op wants the game from its own server. Run <b>node iso/serve.js</b> and open the address it prints.'); return; }
  ws.binaryType = 'arraybuffer'; ws.onmessage = host ? hostMsg : guestMsg;
  ws.onopen = () => { if (host) { NET.role = 'host'; toast('<b>Hosting.</b> Up to three more miners can join at ' + joinLink() + '. <kbd>Esc</kbd> shows the link again.', 12000); } };
  ws.onclose = () => netDown(NET.why || (host ? 'The co-op server is gone. The claim is yours alone.' : NET.ready ? 'The host has left, or the line to them is down.' : 'No one hosts a game here yet.'));
}
// The wire is down. The host plays on alone, and the guests' miners step off the claim. A guest has nothing left to draw.
function netDown(why) {
  if (NET.role === 'guest') { NET.ready = false; S.mode = 'over'; showModal('<h2>Off the claim</h2><p>' + why + '</p><div class="btns"><button class="btn" id="mA">Try again</button></div>'); $('mA').onclick = () => location.reload(); return; }
  for (const p of PLAYERS.filter(q => q !== ME)) dropPlayer(p); NET.role = ''; NET.guests = 0; NET.ev = []; toast(why, 8000);
}
// The host hears the relay (a miner has come or gone) and the guests (their hands, and what they buy). A guest is a stranger's browser: every value is checked before it is used.
function hostMsg(e) {
  if (typeof e.data !== 'string') return; let m; try { m = JSON.parse(e.data.slice(1)); } catch (err) { return; } if (!m) return;
  const from = +e.data[0], p = PLAYERS.find(q => q !== ME && q.n === (from || m.n));
  if (!from) {
    if (m.t === 'no') NET.why = m.why;
    else if (m.t === 'hi' && !p && m.n >= 1 && m.n <= 3) {
      if (!NET.guests++) GROUND.forEach((g, a) => sent[a].set(g));
      addPlayer(m.n); NET.sj = ''; NET.cw = []; send({ t: 'full', to: m.n, d: pack() }); toast('A miner has come onto the claim. That makes ' + PLAYERS.length + '.', 4200, 1);
    } else if (m.t === 'bye' && p) { dropPlayer(p); NET.guests--; toast('A miner has left the claim.', 4200, 1); }
    return;
  }
  if (!p) return;
  if (m.t === 'ping' && Number.isFinite(m.c)) { send({ t: 'pong', to: p.n, c: m.c }); p.net = [m.pg, m.lg].map(x => Number.isFinite(x) ? clamp(Math.round(x), 0, 9999) : null); }
  else if (m.t === 'buy') { turn(p); const ok = buy(String(m.k)); turn(ME); if (ok && shopOpen) shopOpen(); }
  else if (m.t === 'in' && Array.isArray(m.i)) {
    p.heard = performance.now(); KEYS.forEach((k, j) => { p.inp[k] = m.i[j] ? 1 : 0; }); if (Number.isFinite(m.yaw)) p.inp.yaw = m.yaw; if (m.C && Number.isFinite(m.C[0]) && Number.isFinite(m.C[1])) p.inp.C = { x: m.C[0], z: m.C[1] };
    for (const k of EDGES) if (m.e && Number.isFinite(m.e[k])) p.edge[k] = (p.edge[k] || 0) + clamp(m.e[k], -12, 12);
    if (document.hidden) step(performance.now()); // a hidden page gets no frames: the guests' messages keep the claim running
  }
}
function hostSend(ts) {
  if (ts - NET.at < 30) return; NET.at = ts; for (const p of PLAYERS) if (p !== ME && ts - p.heard > 600) for (const k of KEYS) p.inp[k] = 0; // a guest who has gone silent lets go of the keys
  const { mode, time, seed, t, win, gold, tail, wash, pay, wages, job, jobT, at, crew, stats, held, ...books } = S, sj = JSON.stringify(books, round3); // at, crew: what a save held of the fleet, done with once the claim is open. stats and held move at every tick, and once a second will do for them
  const m = { t: 'st', ts, hm: mode, time, c: [t, gold, tail, wash, pay, win, wages], job, R: STONES.flatMap((q, k) => { const m = q.mv; q.mv = false; return m ? [[k, ...packStone(q)]] : []; }), X: BOOMS.map(b => [b.x, b.z, b.t, b.r]), HOP, SL, PU: PUMPS.map(p => ({ on: p.on, x: p.x, z: p.z, yaw: p.yaw, q: p.q })), B: BELTS.map(b => ({ on: b.on, x: b.x, z: b.z, yaw: b.yaw, v: b.load.v, r: b.load.r, s: b.load.s, run: b.run })), pl: [washing, tailBuried, washAt], ev: NET.ev, V: VEHS.map(v => ({ ...flatOf(v), load: v.load, bl: v.bl, bitAt: v.bitAt })),
    P: PLAYERS.map(p => ({ ...flatOf(p), veh: VEHS.indexOf(p.veh), load: p.load, aim: p.aim, placing: p.placing && { k: p.placing.k, n: p.placing.n, yaw: p.placing.yaw }, dig: p.inp.dig, dump: p.inp.dump })) };
  { // the crews, when one changes: the guide and the trip on the ground go by them on every screen. A trip that is being shown grows by the step, so it goes out every eighth step and at each bucket
    const W = VEHS.map(v => { const C = v.crew, way = C && C.way; return [v, way, way && (way.length >> 3) + 1e3 * way.filter(p => p[3]).length, !!v.hand, Math.min(9, C && C.waste || 0), way && C.road && tripOf(v).way]; });
    m.cr = W.flatMap((w, i) => NET.cw[i] && w.every((q, k) => q === NET.cw[i][k]) ? [] : [[i, w[1] || 0, w[3], w[4], w[5] || 0]]); if (!m.cr.length) delete m.cr; NET.cw = W; }
  if (sj !== NET.sj || ts - NET.bk > 1000) { NET.sj = sj; NET.bk = ts; m.S = { ...books, stats, held }; } send(m); NET.ev = []; // the record goes first: the balls after it take its time
  const g = packGround(); if (g) send(g); send(packBalls()); if (ts - NET.wat > 200) { NET.wat = ts; send(packWater()); }
}
function guestMsg(e) {
  if (typeof e.data !== 'string') { if (NET.ready) [, unpackGround, unpackWater, unpackBalls][new Uint32Array(e.data, 0, 1)[0]](e.data); return; }
  const m = JSON.parse(e.data);
  if (m.t === 'pong') { if (m.to === NET.n) NET.ping = Math.round(performance.now() - m.c); } else if (m.t === 'id') NET.n = m.n; else if (m.t === 'no') NET.why = m.why; else if (m.t === 'st' && NET.ready) guestState(m);
  else if (m.t === 'full' && m.to === NET.n) {
    if (!unpack(m.d)) { NET.why = 'The claim did not come through whole.'; NET.ws.close(); return; }
    balls.length = 0; BF.length = 0; flush();
    NET.ready = booted = true; NET.young = 60; $('hud').hidden = false; hideModal(); S.mode = 'play';
  }
}
// A guest draws the claim NET.lag ms behind the host's newest record, between the two records either side of that moment, so records that come late or bunched still draw smooth.
// ponytail: the guest's own miner is drawn NET.lag behind as well, on top of the trip to the host and back. Move it at once on the guest, and correct it from the host, if it feels slow.
// NET.lag is not fixed: each guest sets its own from how unevenly its records come (NET.jit), so a steady line draws close behind and a rough one waits longer.
const LAG_MIN = 50, LAG_MAX = 300, LAG_JIT = 4; // LAG_JIT: how many times the usual unevenness the guest waits out. More: fewer stalls, further behind
// A miner or a machine takes on what the host says of it. Where it stands is kept aside (H, the last few records with their times) and drawn between them in guestStep.
function took(o, d, t) { for (const k in d) if (!(o.H && EASED.has(k)) && (o.kind || d.kind || !MINE.has(k))) o[k] = d[k]; (o.H ||= []).push([t, d]); if (o.H.length > 12) o.H.shift(); }
// The records either side of rt, and how far rt lies from the first toward the second. Before the first: the first. Past the last: the last.
function between(H, rt) { let i = 0; while (i < H.length - 1 && H[i + 1][0] <= rt) i++; const a = H[i], b = H[i + 1] || a; return [a, b, b === a ? 0 : clamp((rt - a[0]) / (b[0] - a[0]), 0, 1)]; }
function guestState(m) {
  const d = m.ts - performance.now(), young = NET.young > 0 && NET.young--; NET.ts = m.ts; NET.off = NET.off === null || Math.abs(d - NET.off) > 500 ? d : young ? Math.max(NET.off, d) : NET.off + (d - NET.off) * 0.05; // NET.off: the host's clock less this one, as this guest reckons it
  if (!young) /* the first two seconds this page is busy with the claim, and that is not the line's doing */ NET.jit += (Math.min(500, Math.abs(d - NET.off)) - NET.jit) * 0.05; NET.lag += (clamp(33 + LAG_JIT * NET.jit, LAG_MIN, LAG_MAX) - NET.lag) * 0.02; // slowly, so the claim never visibly speeds up or slows down
  if (Math.abs(m.time - S.time) > 0.25) S.time = m.time; [S.t, S.gold, S.tail, S.wash, S.pay, S.win, S.wages] = m.c; S.job = m.job; for (const [k, ...s] of m.R || []) if (k <= STONES.length) Object.assign(STONES[k] ||= { b: null, held: false, mv: false }, fitStone(s)); // one more than there were: a bone has come to light
  for (const b of BOOMS) if (!(m.X || []).some(q => q[0] === b.x && q[1] === b.z)) burst(b.x, groundAt(b.x, b.z), b.z, b.r); BOOMS.length = 0; for (const [x, z, t, r] of m.X || []) BOOMS.push({ x, z, t, r });
  if (m.S) { const was = S.built, yr = S.season; Object.assign(S, m.S); { const l = JSON.stringify([S.land, S.offers]); if (l !== NET.lots) { NET.lots = l; stake(); } } // the stakes are dear to set, so only when a lot has changed hands
    S.built.forEach((b, k) => { if (k >= was.length) handOver(b); if (b.hl && !(was[k] || {}).hl) doorstep(b); }); if (S.season > yr) mend(); // what the county sows and what spring heals is not sent: each guest works it out
    $('detWrap').hidden = S.up.discover < 1; const sig = JSON.stringify([S.cash, S.loan, S.up, S.fleet, S.land, S.deed, S.season]); if (sig !== NET.sig) { NET.sig = sig; if (shopOpen) shopOpen(); } }
  VEHS.length = m.V.length; m.V.forEach((d, i) => { if (!VEHS[i] || VEHS[i].kind !== d.kind || VEHS[i].tier !== d.tier) VEHS[i] = {}; took(VEHS[i], d, m.ts); });
  for (const [i, way, hand, waste, road] of m.cr || []) { const trip = w => ({ way: w, P: [{ x: w[0][0], z: w[0][1] }] }), v = VEHS[i]; if (v) { v.hand = hand ? { inp: {} } : null; v.crew = way ? { ...trip(way), waste, road: road ? { crew: trip(road) } : null } : null; } }
  const old = new Map(PLAYERS.map(p => [p.n, p])); PLAYERS.length = 0;
  for (const d of m.P) { const p = old.get(d.n) || newPlayer(d.n); took(p, d, m.ts); p.veh = VEHS[d.veh] || null; if (p.n !== NET.n) { p.inp.dig = d.dig; p.inp.dump = d.dump; } PLAYERS.push(p); }
  ME = PLAYERS.find(p => p.n === NET.n) || PLAYERS[0]; turn(ME);
  Object.assign(HOP, m.HOP); Object.assign(SL, m.SL); PUMPS.length = 0; for (const d of m.PU || []) PUMPS.push({ ...d }); [washing, tailBuried, washAt] = m.pl;
  BELTS.length = 0; for (const d of m.B || []) BELTS.push({ ...d, load: { v: d.v, g: 0, r: d.r, s: d.s }, st: d.on ? beltSite(d.x, d.z, d.yaw) : null });
  for (const [to, k, ...a] of m.ev) if (to < 0 || to === NET.n) { if (k === 's') { if (AC && SFX[a[0]]) SFX[a[0]](a[1] ?? undefined); } else (k === 't' ? toast : k === 'f' ? floater : puff)(...a); }
  if (m.hm === 'over') { NET.why = 'The claim is closed: the host has sold up.'; NET.ws.close(); }
}
function ease(o, rt) {
  if (!o.H) return; const [[, A], [, B], f0] = between(o.H, rt), f = Math.hypot(B.x - A.x, B.z - A.z) > 3 ? 1 : f0; // a hop or a recovery: no gliding across the claim
  for (const k of EASE_LIN) if (k in B) { const a = A[k] ?? B[k]; o[k] = a + (B[k] - a) * f; }
  for (const k of EASE_ANG) if (k in B) { const a = A[k] ?? B[k]; o[k] = a + Math.atan2(Math.sin(B[k] - a), Math.cos(B[k] - a)) * f; }
}
// A guest's step: no world to run. It ages the words and specks, glides the miners and machines to where the host has them, works out its own cursor, and sends its hands.
function guestStep(dt) {
  S.time += dt; for (NET.fx = Math.min(0.1, NET.fx + dt); NET.fx >= DT; NET.fx -= DT) { tickFx(); tickSkin(); for (const v of VEHS) { if (v.moved && v.load && !v.float) tread(v); if (v.load) stir(v); } } // the ground's skin is not sent: each guest works it out from the same water and the same machines
  if (!NET.ready) return;
  if (!testing) inp.C = pick() || inp.C;
  const rt = performance.now() + NET.off - NET.lag; for (const o of PLAYERS) ease(o, rt); for (const o of VEHS) ease(o, rt); showBalls(rt);
  if (PL.placing && inp.C && FIX[PL.placing.k]) PL.placing.st = FIX[PL.placing.k].site(inp.C.x, inp.C.z, PL.placing.yaw);
  if (S.up.sluice && SL.on) { if (--siteT <= 0 || !SITE) lookSite(); } else SITE = null;
  if (S.up.discover >= 3) tickSurvey(16);
  if ((NET.pingT += dt) >= 1) { NET.pingT = 0; send({ t: 'ping', c: performance.now(), pg: NET.ping, lg: NET.lag }); } // ping: there to the host and back, through the relay
  if ((NET.sendT += dt) < 1 / 30) return; NET.sendT = 0;
  hands();
}
function hands() { const on = S.mode === 'play'; send({ t: 'in', i: KEYS.map(q => on ? inp[q] : 0), C: inp.C && [inp.C.x, inp.C.z], yaw: cam.yaw, e: on ? edge : {} }); for (const q in edge) delete edge[q]; }

// ---------- main loop
let last = 0, acc = 0, camN = 1; // camN: the ticks this frame ran. The view moves by them and not by the frame, so that it keeps step with what it follows on a screen of any speed
const live = () => S.mode === 'play' || NET.guests > 0 && (S.mode === 'shop' || S.mode === 'help'); // with company on the claim the clock does not stand still behind the host's catalog
function step(ts) {
  const dt = Math.min(0.1, (ts - last) / 1000); last = ts; camN = dt / DT;
  if (NET.role === 'guest') guestStep(dt);
  else if (live()) {
    if (S.mode !== 'play') { for (const k of KEYS) inp[k] = 0; for (const k in edge) delete edge[k]; } // the host's own miner stands while the host reads
    acc += dt; let n = 0; while (acc >= DT - 0.002 && n < 3 && live()) { tick(); acc -= DT; n++; } if (n === 3) acc = 0; camN = n; // 2 ms early will do: the frames of a 60 Hz screen come a hair early or late, and ran no tick and then two
  } else for (const p of PLAYERS) for (const k in p.edge) delete p.edge[k]; // the clock stands still behind the catalog and the help page
  if (/title|summary|over/.test(S.mode) && NET.role !== 'guest') S.time += dt; // but behind the title and the ledger the creek runs and the clouds drift
  if (NET.guests) hostSend(ts);
  tickVoices();
}
// When frames stay slow the world is drawn with fewer pixels, a step at a time. The words stay sharp. A step that does not help is taken back, and then no more are tried: it is not the drawing that is slow.
const PACE = { k: 1, t: 16, n: 0, was: 0, done: false }; // k: pixels a side, as a share of all. t: how long a frame takes, in ms, evened out
function pace(p, ms) {
  if (p.done || ms > 100) return; p.t += (ms - p.t) * 0.04; if (++p.n < 120) return; p.n = 0;
  if (p.was && p.t > 0.93 * p.was) { p.k /= 0.8; p.done = true; } else if (p.t > 21 && p.k > 0.55) { p.was = p.t; p.k *= 0.8; } else p.was = 0;
}
function frame(ts) { if (S.mode === 'play' && !testing) pace(PACE, ts - last); step(ts); render(); requestAnimationFrame(frame); }
(/^http/.test(location) ? fetch('/version') : Promise.reject()).then(r => r.ok ? r.json() : null).catch(() => null).then(v => { $('ver').textContent = v ? 'build ' + v.id + ' · ' + v.at.slice(0, 16).replace('T', ' ') + ' UTC' : 'local build'; });
R.init().then(() => {
  $('load').remove();
  const st = QS.has('selftest'); if (st) S.seed = 12345;
  genWorld(); initWorld(); initGL(); ['excavator', 'dozer', 'truck', 'loader', 'miner', 'monitor', 'dredge', 'plant', 'scraper'].forEach(loadModel);
  PL.y = groundAt(PL.x, PL.z); cam.t = [PL.x, PL.y + 1, PL.z];
  for (let i = 0; i < 12; i++) $('det').appendChild(document.createElement('i'));
  if (st) { testing = true; boot(false); startSeason(); selfTest(); }
  else if (NET.role === 'guest') { showModal('<h2>Joining the claim…</h2><p class="sub">Asking the host for the ground.</p>'); netOpen(); } else showTitle();
  requestAnimationFrame(ts => { last = ts; frame(ts); });
});
