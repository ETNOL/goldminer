// Paystreak in isometric 3D. Open iso/index.html. iso/index.html?selftest runs the checks.
// Physics: Rapier3D (vendor/rapier3d.js). World units are metres, y points up, x runs up the valley from west to east, z runs across it.
// The grid is the truth: the ground is a grid of heights, loose dirt is balls while it moves, and a ball that comes to rest packs back into the grid as fill. Every piece of dirt carries its gold.
'use strict';
const R = RAPIER3D, QS = new URLSearchParams(location.search);
// Co-op: one browser hosts and runs the claim, and up to three more join it. role: 'host' or 'guest', or none in a game alone. n: the number of this screen's miner, 0 for the host.
// guests: how many have joined. ev: what the guests are to hear and read since the last send. all: the claim itself speaks (the plant, the bank, the season), so every miner hears it.
const NET = { role: QS.has('join') ? 'guest' : '', n: 0, guests: 0, ev: [], all: 0, ws: null, ready: false, at: 0, wat: 0, sj: '', sig: '', why: '', fx: 0, sendT: 0, room: '', ts: 0, off: null, jit: 15, lag: 100, ping: null, pingT: 0 };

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
const SEASON_LEN = 390, OZ = 2000, DEED = 30000, RETIRE = 75000, SAVE_KEY = 'paystreak-iso-save-v3', BEST_KEY = 'paystreak-iso-best';
const money = v => (v < 0 ? '-$' : '$') + Math.abs(Math.round(v)).toLocaleString();
const ozs = v => (v / OZ).toFixed(3) + ' oz';
const T_SOIL = 1, T_GRAVEL = 2, T_HARDPAN = 3, T_FRAC = 4, T_BEDROCK = 5, T_PAD = 6, T_FILL = 7, T_RUBBLE = 8, T_FROST = 9, T_REEF = 10;
const T_NAME = ['', 'topsoil', 'gravel', 'hardpan', 'fractured bedrock', 'solid bedrock', 'hard-packed ground', 'loose fill', 'rubble', 'frozen muck', 'reef quartz'];
const HARD = [0, 1, 1, 2, 3, 9, 9, 1, 2, 3, 9]; // the hand tool it takes: 1 shovel, 2 pick, 3 and up no hand tool
// Work a bucket must put into ground to break it, per volume, as a multiple of topsoil. Nothing is off limits but solid bedrock and the hard-packed pad, only slow.
const TOUGH = [0, 1, 2, 7, 40, Infinity, Infinity, 0.6, 1.5, 25, 150];
// STAND: the steepest bank each ground holds, rise over run. Soft ground slumps to 45 degrees, hardpan stands at 63, harder ground stands near upright.
// ROCKY: it breaks out as rock, not dirt. RIPTO, BRKTO: what a ripper or a breaker turns it into where it lies. BG: gold in barren ground of each kind, dollars a yard.
const STAND = [0, 1, 1, 2, 4, 4, 4, 1, 1, 4, 4], ROCKY = [0, 0, 0, 1, 1, 0, 0, 0, 1, 1, 1], RIPTO = [0, 0, 0, T_FILL, T_RUBBLE, 0, 0, 0, 0, T_FILL, 0];
const BRKTO = RIPTO.slice(); BRKTO[T_REEF] = T_RUBBLE;
const BG = [0, 0.12, 0.48, 1, 2, 0, 0, 0, 0, 0.1, 0];
const BRK = [0, 1, 2.2]; // rock breaker tiers, as a multiple of the excavator's own force
const BITE = 0.25, WRIST = 0.7, MAXT = 0.65; // how far a bucket presses into the ground, wrist above the bucket tip, steepest tilt tracks take (rad)
const MU = +QS.get('mu') || 0.4; // friction of loose dirt: sets how steep a heap of balls stands
const CUT_R = 2.4; // how far around the bucket, the machine or the miner, on the screen, ground that hides them is drawn see-through

// ---------- audio (all synthesized)
let AC = null, master = null, engine = null, noiseBuf = null;
function audioInit() {
  if (AC) return;
  try { AC = new (globalThis.AudioContext || globalThis.webkitAudioContext)(); } catch (e) { return; }
  master = AC.createGain(); master.gain.value = 0.5; master.connect(AC.destination);
  const o = AC.createOscillator(), g = AC.createGain(), f = AC.createBiquadFilter();
  o.type = 'sawtooth'; o.frequency.value = 50; f.type = 'lowpass'; f.frequency.value = 240; g.gain.value = 0;
  o.connect(f); f.connect(g); g.connect(master); o.start(); engine = { o, g };
  noiseBuf = AC.createBuffer(1, AC.sampleRate * 0.5, AC.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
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
  drop: () => noise(0.05, 0.07, 280, 0.7),
  gold: (v = 1) => { const f = 880 * Math.pow(2, clamp(Math.log2(1 + v) / 6, 0, 1)); tone(f, 0.18, 'triangle', 0.13); tone(f * 1.5, 0.25, 'sine', 0.09, 0, 0.06); },
  nugget: () => [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.3, 'triangle', 0.13, 0, i * 0.08)),
  buy: () => { tone(523, 0.1, 'square', 0.06); tone(784, 0.2, 'square', 0.06, 0, 0.09); },
  slam: () => { noise(0.22, 0.4, 110, 0.7); tone(58, 0.2, 'sine', 0.3, 0.5); },
  groan: () => tone(70 + rand(12), 0.16, 'sawtooth', 0.045, 0.85),
  crunch: () => noise(0.12, 0.2, 160 + rand(120), 0.6),
  beep: f => tone(f, 0.05, 'square', 0.035),
  err: () => tone(140, 0.15, 'sawtooth', 0.07),
  splash: () => noise(0.15, 0.06, 1500, 0.5),
  horn: () => { tone(196, 0.6, 'sawtooth', 0.09); tone(247, 0.6, 'sawtooth', 0.09); },
  sample: () => { noise(0.5, 0.08, 1200, 0.4); },
};
// Who hears a sound or reads a line: the miner whose turn it is, or every miner when the claim itself speaks. The host passes the guests theirs. True when this screen is one of them.
function heard(ev, all = NET.all) { const host = NET.role === 'host' && NET.guests > 0; if (host && (all || PL !== ME)) NET.ev.push([all ? -1 : PL.n, ...ev]); return PL === ME || host && !!all; }
// ponytail: a miner hears only its own work and the claim's. Play the others' by distance if that is missed.
function sfx(n, a, gap = 0) { const now = performance.now(); if (gap && now - (PL.sfxAt[n] || 0) < gap) return; PL.sfxAt[n] = now; if (heard(['s', n, a]) && AC) SFX[n](a); }

// ---------- game state
const S = {
  seed: QS.has('seed') ? +QS.get('seed') : (Math.random() * 1e9) | 0, season: 1, cash: 0, mode: 'title', deed: false,
  up: { discover: 0, bucket: 0, force: 0, breaker: 0, ripper: 0, crush: 0, sluice: 0, pump: 0, belt: 0 }, fleet: [], spent: 0, land: [], offers: [],
  gold: 0, tail: 0, t: SEASON_LEN, price: OZ, flags: [], det: 0, time: 0, loan: 0, int: 0, intN: 0,
  stats: { dug: 0, panned: 0, samples: 0, career: 0 }, tips: {},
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
// The bank lends against the claim at any time (catalog, B). LOAN_RATE is added to the balance every 30 days, four marks a season;
// at freeze-up the season's interest plus LOAN_MIN of the balance must be paid. S.int: interest added this season, S.intN: marks passed.
const LOAN_RATE = 0.03, LOAN_MIN = 0.1, LOAN_STEP = 1000;
const creditFor = n => 5000 + 2000 * (n - 1);
function accrue() { S.intN++; if (S.loan <= 0) return; const i = S.loan * LOAN_RATE; S.loan += i; S.int += i; if (S.intN < 4) toast('Day ' + S.intN * 30 + '. The bank adds <b>' + money(i) + '</b> interest. You owe ' + money(S.loan) + '.'); }
// what the bank will want at freeze-up, counting the interest marks still to come
function loanDue() { const bal = S.loan * Math.pow(1 + LOAN_RATE, 4 - S.intN), int = S.int + bal - S.loan; return Math.min(bal, int + (bal - int) * LOAN_MIN); }
const leaseFor = n => Math.round(300 * Math.pow(1.3, n - 1) / 50) * 50;
const saleMult = () => S.price / OZ;

// ---------- ground. Heights at the grid points; a point is also a column of ground CS by CS.
// orig: the first surface. base: top of undug ground. fill: loose ground lying on it. hgt = base + fill. rock: the lowest base can go (solid bedrock, or the pad).
// Strata are depths under orig: topsoil to 0.5 m, gravel to dG, hardpan to dB, fractured bedrock for 0.75 m, then solid.
// kind: 0 plain, 1 frozen muck from the grass down to dF, 2 a reef of quartz from dF down, 4 ground banked against a reef, 5 the bed of the creek: gravel from the top.
// fgold: dollars of gold in the fill of a column. frock: how much of the fill is rock, as a height. gsurf: gold showing at the surface, dollars a yard, for the picture.
const NV = VX * VZ, F32 = () => new Float32Array(NV);
const orig = F32(), base = F32(), fill = F32(), hgt = F32(), rock = F32(), dG = F32(), dB = F32(), dF = F32(), rich = F32(), pay = F32(), fgold = F32(), frock = F32(), gsurf = F32(), kind = new Uint8Array(NV), geo = new Uint8Array(NV), own = new Uint8Array(NV), tint = new Uint8Array(NV);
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
  return { g: s.g, s, e: clamp(Math.min((d2 - d1) / 2, Math.hypot(Math.max(DISC.x0 - x, 0, x - DISC.x1), Math.max(DISC.z0 - z, 0, z - DISC.z1))) / 3, 0, 1) };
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
  for (const o of S.offers) each(o, i => { tint[i] = 128; }); for (const r of S.land) each(r, i => { own[i] = 1; tint[i] = 255; });
  const out = (x, z) => x > 0.5 && z > 0.5 && x < LX - 0.5 && z < LZ - 0.5 && !own[nearI(x, z)], put = (A, x, z) => A.push([clamp(x, 0.5, LX - 0.5), clamp(z, 0.5, LZ - 0.5)]);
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
  for (const s of ZONES) if (s.g === 5) for (let x = s.x - 9 + rnd() * 2; x < s.x + 9; x += 4.5 + rnd() * 3) ribs.push({ s, x, w: 0.75 + rnd() * 0.5, lean: (rnd() - 0.5) * 0.3, rich: 88 + rnd() * 88, top: 0.3 + rnd() * 0.6 });
  for (let ix = 0; ix <= NX; ix++) for (let iz = 0; iz <= NZ; iz++) {
    const x = ix * CS, z = iz * CS, i = vi(ix, iz);
    fill[i] = fgold[i] = frock[i] = dF[i] = rich[i] = pay[i] = 0; kind[i] = 0;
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
  for (let i = 0; i < NV; i++) gsurf[i] = surfGold(i);
  stake();
  // the creek: water in at the east edge, let run until it stands as it will
  wat.fill(0); wetBox(); SRC.length = 0; washed = 0;
  for (let ix = 0; ix <= NX; ix++) for (let iz = 0; iz <= NZ; iz++) if (Math.abs(iz * CS - creekZ(ix * CS)) < 1.5) { addWater(ix, iz, 0.17); if (ix === NX) SRC.push(vi(ix, iz)); }
  flow(1200); wflux.fill(0);
}
function typeAt(i, d) {
  const k = kind[i]; if (d >= dB[i] + 0.75 - 1e-4) return T_BEDROCK; if (d >= dB[i]) return T_FRAC;
  if (k === 1 && d < dF[i]) return T_FROST; if (k === 2 && d >= dF[i]) return T_REEF;
  return d < 0.5 && k !== 5 ? T_SOIL : d < dG[i] ? T_GRAVEL : T_HARDPAN;
}
// Gold in undug ground, dollars a yard, at depth d under the first surface of column i.
function dens(i, d) {
  const t = typeAt(i, d); if (t === T_PAD || t === T_BEDROCK) return 0;
  const ix = (i / VZ) | 0, iz = i - ix * VZ, x = ix * CS, z = iz * CS, k = kind[i], hk = iz + 977 * ((d * 4) | 0);
  if (t === T_REEF) return rich[i] * (0.4 + 1.2 * hash(ix, hk, 11));
  let g = BG[t];
  for (const b of LENS) { const dx = (x - b.x) / b.rx; if (dx > 1 || dx < -1) continue; const dz = (z - b.z) / b.rz, dy = (d - b.d) / b.ry, q = dx * dx + dz * dz + dy * dy; if (q < 1) g += b.p * Math.pow(1 - q, 1.5); }
  const db = d - dB[i]; if (db > -0.75 && db < 0.75) g += 920 * GEO[geo[i]].dp * pay[i] * (1 - Math.abs(db) / 0.95);
  g *= 0.55 + 0.9 * hash(ix, hk, 3); // patchy, even inside a lens
  if (k === 1) g = t === T_FROST ? g * 0.2 : d < dF[i] + 1.2 ? g * 3 + 56 * (0.5 + hash(ix, hk, 9)) : g; // under the frost, the widest and richest gravel on the claim
  if (k === 4) g = g * 2 + 20 * hash(ix, hk, 12);
  return g;
}
const depthOf = i => orig[i] - base[i];
// What lies on top of a column: its kind of ground.
function topType(i) { return fill[i] > 0.02 ? (frock[i] > fill[i] * 0.5 ? T_RUBBLE : T_FILL) : typeAt(i, depthOf(i) + 1e-3); }
function surfGold(i) { return fill[i] > 0.02 ? fgold[i] / (fill[i] * CELL / YDV) : dens(i, depthOf(i) + 0.06); }
// Height of the ground at a point, on the same triangles Rapier makes of the grid: each cell is split from (ix+1, iz) to (ix, iz+1).
function groundAt(x, z) {
  const gx = clamp(x / CS, 0, NX - 1e-4), gz = clamp(z / CS, 0, NZ - 1e-4), ix = gx | 0, iz = gz | 0, fx = gx - ix, fz = gz - iz, i = vi(ix, iz);
  const a = hgt[i], b = hgt[i + VZ], c = hgt[i + 1], d = hgt[i + VZ + 1];
  return fx + fz < 1 ? a + (b - a) * fx + (c - a) * fz : d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
}
const nearI = (x, z) => vi(clamp(Math.round(x / CS), 0, NX), clamp(Math.round(z / CS), 0, NZ));
let changed = false, glDirty = true, glAll = false; const box = [1e9, -1e9, 1e9, -1e9]; // grid points changed since the collider was last built
const queued = new Uint8Array(NV), queue = [];
function touch(ix, iz) {
  changed = true; if (ix < box[0]) box[0] = ix; if (ix > box[1]) box[1] = ix; if (iz < box[2]) box[2] = iz; if (iz > box[3]) box[3] = iz;
  for (let a = Math.max(0, ix - 1); a <= Math.min(NX, ix + 1); a++) for (let b = Math.max(0, iz - 1); b <= Math.min(NZ, iz + 1); b++) { const i = vi(a, b); if (!queued[i]) { queued[i] = 1; queue.push(i); } }
}
// A height h of loose ground, with its gold and how much of it is rock, laid on column (ix, iz).
function lay(ix, iz, h, g, rk) {
  if (ix < 0 || iz < 0 || ix > NX || iz > NZ) return;
  const i = vi(ix, iz); fill[i] += h; fgold[i] += g; frock[i] += rk; setH(i); touch(ix, iz);
}
// Loose dirt of volume vol laid on the ground at a point, shared among the four grid points around it.
function deposit(x, z, vol, g = 0, rk = 0) {
  const gx = clamp(x / CS, 0, NX - 1e-4), gz = clamp(z / CS, 0, NZ - 1e-4), ix = gx | 0, iz = gz | 0, fx = gx - ix, fz = gz - iz, h = vol / CELL;
  for (const [dx, dz, w] of [[0, 0, (1 - fx) * (1 - fz)], [1, 0, fx * (1 - fz)], [0, 1, (1 - fx) * fz], [1, 1, fx * fz]]) lay(ix + dx, iz + dz, h * w, g * w, rk * h * w);
}
// Take a height h off the top of column i: fill first, then undug ground. Returns what came away as [volume, gold, rock volume].
function takeTop(i, hf, hv) {
  let g = 0, rk = 0;
  if (hf > 0) { const k = Math.min(1, hf / fill[i]), gg = fgold[i] * k, rr = frock[i] * k; fill[i] -= hf; fgold[i] -= gg; frock[i] -= rr; g += gg; rk += rr * CELL; if (fill[i] < 1e-6) { g += fgold[i]; fill[i] = fgold[i] = frock[i] = 0; } }
  if (hv > 0) { const d = depthOf(i), t = typeAt(i, d + 1e-3), gg = dens(i, d + hv / 2) * hv * CELL / YDV; base[i] -= hv; g += gg; G.virgin += gg; if (ROCKY[t]) rk += hv * CELL; }
  setH(i); return [(hf + hv) * CELL, g, rk];
}
// A tool of radius rad with its tip at (x, y, z) takes the ground above its bowl into load {v, g, r} (volume, gold, rock volume), up to cap.
// work: what its force can break this tick, in volume of topsoil. power: the hardest ground it can break at all (HARD).
// DIG reports back: hard, the toughest kind of ground it met; off, it met ground past the stakes; stop, the kind of ground that refused it.
const DIG = { hard: 0, off: false, stop: 0 };
function dig(load, cap, x, y, z, rad, work, power = 9) {
  const cells = []; let need = 0, want = 0; DIG.hard = 0; DIG.off = false; DIG.stop = 0; DIG.k = 1;
  for (let ix = Math.max(0, Math.ceil((x - rad) / CS)), ix1 = Math.min(NX, Math.floor((x + rad) / CS)); ix <= ix1; ix++)
    for (let iz = Math.max(0, Math.ceil((z - rad) / CS)), iz1 = Math.min(NZ, Math.floor((z + rad) / CS)); iz <= iz1; iz++) {
      const dx = ix * CS - x, dz = iz * CS - z, q = (dx * dx + dz * dz) / (rad * rad); if (q > 1) continue;
      const i = vi(ix, iz), w = hgt[i] - (y + 0.6 * rad * q); if (w <= 0) continue;
      const tf = frock[i] > fill[i] * 0.5 ? T_RUBBLE : T_FILL, tv = typeAt(i, depthOf(i) + 1e-3);
      let wf = Math.min(w, fill[i]), wv = Math.min(w - wf, base[i] - rock[i]);
      if (!own[i]) { DIG.off = true; continue; }
      if (wf > 0 && HARD[tf] > power) { DIG.stop = tf; continue; }
      if (wv > 1e-4 && HARD[tv] > power) { DIG.stop = tv; wv = 0; }
      if (wf + wv <= 1e-6) { if (w - wf > 1e-3 && TOUGH[tv] === Infinity) DIG.stop = tv; continue; }
      const t = wv > 0 ? tv : tf; if (TOUGH[t] > TOUGH[DIG.hard]) DIG.hard = t;
      cells.push(i, wf, wv); need += (wf * TOUGH[tf] + (wv > 0 ? wv * TOUGH[tv] : 0)) * CELL; want += (wf + wv) * CELL;
    }
  if (want <= 0) return 0;
  DIG.k = Math.min(1, work / need); const k = Math.min(DIG.k, (cap - load.v) / want); if (k <= 0) return 0;
  for (let c = 0; c < cells.length; c += 3) { const i = cells[c], [v, g, r] = takeTop(i, cells[c + 1] * k, cells[c + 2] * k); load.v += v; load.g += g; load.r += r; touch((i / VZ) | 0, i % VZ); }
  return want * k;
}
// Banks too steep to stand run downhill. What moves becomes fill and keeps its gold. Volume is kept. Ground past the stakes does not slump.
const NBX = [1, -1, 0, 0, 1, 1, -1, -1], NBZ = [0, 0, 1, -1, 1, -1, 1, -1];
function slump(budget = 4000) {
  while (queue.length && budget-- > 0) {
    const i = queue.pop(); queued[i] = 0; const ix = (i / VZ) | 0, iz = i - ix * VZ;
    if (!own[i]) continue;
    for (let k = 0; k < 8; k++) {
      const jx = ix + NBX[k], jz = iz + NBZ[k]; if (jx < 0 || jz < 0 || jx > NX || jz > NZ) continue;
      const j = vi(jx, jz), loose = fill[i] > 1e-3, over = hgt[i] - hgt[j] - (k < 4 ? CS : CS * Math.SQRT2) * (loose ? 1 : STAND[typeAt(i, depthOf(i) + 1e-3)]);
      if (over <= 1e-3) continue;
      const amt = Math.min(over / 2, loose ? fill[i] : base[i] - rock[i]); if (amt <= 0) continue;
      const [v, g, r] = loose ? takeTop(i, amt, 0) : takeTop(i, 0, amt);
      lay(jx, jz, v / CELL, g, r / CELL); touch(ix, iz);
    }
  }
}
// One ball's worth out of a load, as [gold, is it rock].
function ballOf(load) {
  const k = Math.min(1, BV / load.v), g = load.g * k, rk = load.r > 1e-9 && (load.r >= load.v - 1e-9 || Math.random() < load.r / load.v);
  load.v -= BV; load.g -= g; if (rk) load.r = Math.max(0, load.r - BV); if (load.v < 1e-9) load.v = load.g = load.r = 0;
  return [g, rk ? 1 : 0];
}

// ---------- water. wat: the depth of water standing on each column, m. Each step it runs to where the surface (ground and water) is lower:
// a share of the difference in level goes to each lower neighbour, slower where the water is a film. A film too thin to run soaks away.
// ponytail: no momentum, so water levels out and makes no waves. It fills a pit, runs down a ditch and ponds behind a dam. Give it a velocity field (the pipe model) if it must slosh.
const wat = F32(), wdel = F32(), wsurf = F32(), wb = [1e9, -1e9, 1e9, -1e9]; let soaked = 0; // wb: the box of grid points that hold water. soaked: m3 gone into the ground
const wlo = new Int16Array(NX + 1).fill(9999), whi = new Int16Array(NX + 1).fill(-1), wra = new Int16Array(NX + 1), wrb = new Int16Array(NX + 1); // wlo, whi: the wet rows of each column. wra, wrb: the rows flow() last went over there
function addWater(ix, iz, h) { wat[vi(ix, iz)] += h; if (ix < wb[0]) wb[0] = ix; if (ix > wb[1]) wb[1] = ix; if (iz < wb[2]) wb[2] = iz; if (iz > wb[3]) wb[3] = iz; if (iz < wlo[ix]) wlo[ix] = iz; if (iz > whi[ix]) whi[ix] = iz; }
function wetBox() { // after wat is set whole: find where the water lies
  wb[0] = wb[2] = 1e9; wb[1] = wb[3] = -1e9; wlo.fill(9999); whi.fill(-1);
  for (let ix = 0; ix <= NX; ix++) for (let iz = 0, i = ix * VZ; iz <= NZ; iz++, i++) if (wat[i] > 0) addWater(ix, iz, 0);
}
const WFLOW = 3, wflux = F32(); // WFLOW: steps a tick, which sets how fast water runs. wflux: how much water has passed through each column this tick, as a depth
function flow(n = WFLOW) {
  for (let s = 0; s < n; s++) {
    for (const i of SRC) addWater(NX, i % VZ, QIN * DT / WFLOW / CELL / SRC.length); // the creek comes in at the east edge
    for (let iz = 0; iz <= NZ; iz++) wat[iz] = wat[VZ + iz] = 0; // and runs off the map at the west edge
    if (wb[0] > wb[1]) break;
    const x0 = Math.max(0, wb[0] - 1), x1 = Math.min(NX, wb[1] + 1);
    // the rows to go over in each column: its own wet rows and its neighbours', and one more each way
    for (let ix = x0; ix <= x1; ix++) { let a = wlo[ix], b = whi[ix]; if (ix > 0) { a = Math.min(a, wlo[ix - 1]); b = Math.max(b, whi[ix - 1]); } if (ix < NX) { a = Math.min(a, wlo[ix + 1]); b = Math.max(b, whi[ix + 1]); } wra[ix] = Math.max(0, a - 1); wrb[ix] = Math.min(NZ, b + 1); }
    // Water between each column and its east and south neighbours. No column gives a neighbour more than a quarter of what it holds, so none goes below zero.
    for (let ix = x0; ix <= x1; ix++) for (let iz = wra[ix], z1 = wrb[ix], i = ix * VZ + iz; iz <= z1; iz++, i++) {
      const w = wat[i], sf = hgt[i] + w;
      for (let k = 0; k < 2; k++) {
        if (k ? iz === NZ : ix === NX) continue;
        const j = k ? i + 1 : i + VZ, wj = wat[j]; if (w <= 0 && wj <= 0) continue;
        const d = sf - hgt[j] - wj; let q;
        if (d > 0) { q = 0.24 * d * (w < 0.25 ? w * 4 : 1); if (q > w * 0.25) q = w * 0.25; } else { q = 0.24 * d * (wj < 0.25 ? wj * 4 : 1); if (q < -wj * 0.25) q = -wj * 0.25; } // shallow water runs slower, up to a quarter of a metre deep
        wdel[i] -= q; wdel[j] += q; if (q < 0) q = -q; wflux[i] += q; wflux[j] += q;
      }
    }
    wb[0] = wb[2] = 1e9; wb[1] = wb[3] = -1e9;
    for (let ix = x0; ix <= x1; ix++) {
      let lo = 9999, hi = -1;
      for (let iz = wra[ix], z1 = wrb[ix], i = ix * VZ + iz; iz <= z1; iz++, i++) {
        let w = wat[i] + wdel[i]; wdel[i] = 0; if (w <= 0) { wat[i] = 0; continue; }
        if (w < 0.003) { const k = Math.min(w, 2e-6); w -= k; soaked += k * CELL; } // a film soaks into the ground, slowly: the wet edge of a creek is a film too, and must not drink the creek
        if ((wat[i] = w) > 0) { if (iz < lo) lo = iz; hi = iz; }
      }
      wlo[ix] = lo; whi[ix] = hi; if (hi >= 0) { if (ix < wb[0]) wb[0] = ix; wb[1] = ix; if (lo < wb[2]) wb[2] = lo; if (hi > wb[3]) wb[3] = hi; }
    }
  }
}
// Running water carries off loose ground: fill that water moves over faster than WASH_F wears away, gold and all, and leaves the map. Rock in the fill holds it.
// Water that runs past loose ground and has none under it cuts the highest of it alongside. So a creek clears the tailings dropped in it,
// and a dam of dirt goes once water runs over it, where one of rubble stands.
// ponytail: what washes out is gone; none of it settles downstream. Carry it as silt in the water if bars and deltas are wanted.
const WASH_F = 0.002, WASH_K = 0.05; let washed = 0, lostG = 0, lostAt = 0, lostT = -9;
function erode() {
  if (wb[0] > wb[1]) return;
  for (let ix = Math.max(1, wb[0] - 1), x1 = Math.min(NX - 1, wb[1] + 1); ix <= x1; ix++) for (let iz = Math.max(1, wra[ix]), z1 = Math.min(NZ - 1, wrb[ix]), i = ix * VZ + iz; iz <= z1; iz++, i++) {
    const f = wflux[i]; if (f === 0) continue; wflux[i] = 0; if (f < WASH_F) continue;
    let j = i, side = 1;
    if (fill[i] < 1e-4) { j = -1; side = 0.5; let top = hgt[i]; for (let k = 0; k < 4; k++) { const q = i + NB4[k]; if (fill[q] > 1e-4 && hgt[q] > top) { top = hgt[q]; j = q; } } if (j < 0) continue; }
    const soft = 1 - Math.min(1, frock[j] / fill[j]), h = Math.min(fill[j], WASH_K * (f - WASH_F) * soft * soft * side); if (h < 1e-6) continue;
    const [v, g] = takeTop(j, h, 0); G.creekV += v; G.creek += g; washed += v; touch((j / VZ) | 0, j % VZ);
    if (g > 0) { lostG += g; lostAt = j; }
  }
  if (lostG * saleMult() > 2 && S.time - lostT > 1.5) { floater(((lostAt / VZ) | 0) * CS, hgt[lostAt] + 1, (lostAt % VZ) * CS, '-$' + (lostG * saleMult()).toFixed(0) + ' washed downstream', '#e0604a', 13); lostG = 0; lostT = S.time; }
  if (washed > 0.4) tipOnce('wash', '<b>Running water carries off loose dirt</b>, and any gold in it. That clears tailings from under a sluice for nothing, but pay dirt left in the current goes the same way. A dam of dirt lasts until water tops it. Rubble stands.');
}
const NB4 = [VZ, -VZ, 1, -1];
// Take up to vol m3 of the water that stands within R of a point, the same share of each column. Returns what it got.
function drawWater(x, z, R, vol) {
  const cs = []; let have = 0;
  for (let ix = Math.max(2, Math.ceil((x - R) / CS)); ix <= Math.min(NX, (x + R) / CS); ix++) for (let iz = Math.max(0, Math.ceil((z - R) / CS)); iz <= Math.min(NZ, (z + R) / CS); iz++) { const i = vi(ix, iz), w = wat[i] - 0.02; if (w > 0 && Math.hypot(ix * CS - x, iz * CS - z) <= R) { cs.push(i); have += w; } }
  if (have <= 0) return 0; const k = Math.min(1, vol / CELL / have);
  for (const i of cs) wat[i] -= (wat[i] - 0.02) * k; return have * k * CELL;
}
// Ground water. Under the valley the ground is full of water up to WT, a little below the bed of the creek. A hole dug below that fills through its floor.
// ponytail: the table is fixed to the valley as it was made, and stays if the creek is moved. Tie it to the water that stands nearby if that reads wrong.
const WT = Float32Array.from({ length: NX + 1 }, (_, ix) => valleyY(ix * CS) - 0.15), SEEP = 0.006; // SEEP: metres of water a second through a floor a metre or more under the table
let seepT = 0;
function seep() {
  if (--seepT > 0) return; seepT = 10;
  for (let ix = 2; ix <= NX; ix++) for (let iz = 0, i = ix * VZ, t = WT[ix]; iz <= NZ; iz++, i++) { const hd = own[i] ? t - hgt[i] - wat[i] : 0; if (hd > 0.01) { addWater(ix, iz, Math.min(hd, SEEP * Math.min(1, hd) * 10 * DT)); if (hd > 0.1) tipOnce('seep', '<b>Ground water.</b> This hole is deeper than the creek, and water comes in through its floor. A shovel works ankle-deep and no deeper. Let the water out with a ditch to lower ground, or buy a <b>Pump</b>.'); } }
}
// The level the picture of the water is drawn at. A dry point beside water takes that water's level, so the shore falls where the flat water meets the bank.
function surfWater() {
  for (let ix = 0; ix <= NX; ix++) for (let iz = 0, i = vi(ix, 0); iz <= NZ; iz++, i++) {
    if (wat[i] > 0) { wsurf[i] = hgt[i] + wat[i]; continue; }
    let m = -1e9;
    if (ix > 0 && wat[i - VZ] > 0) m = Math.max(m, hgt[i - VZ] + wat[i - VZ]); if (ix < NX && wat[i + VZ] > 0) m = Math.max(m, hgt[i + VZ] + wat[i + VZ]);
    if (iz > 0 && wat[i - 1] > 0) m = Math.max(m, hgt[i - 1] + wat[i - 1]); if (iz < NZ && wat[i + 1] > 0) m = Math.max(m, hgt[i + 1] + wat[i + 1]);
    wsurf[i] = m > -1e8 ? m : hgt[i] - 1;
  }
}

// ---------- physics world
let world, hf, lost = 0, stepMs = 0;
const balls = []; let ballN = 0;
const hfDesc = () => R.ColliderDesc.heightfield(NZ, NX, hgt, { x: LX, y: 1, z: LZ }).setTranslation(LX / 2, 0, LZ / 2).setFriction(MU);
function initWorld() {
  world = new R.World({ x: 0, y: -9.81, z: 0 }); world.timestep = DT;
  hf = world.createCollider(hfDesc());
  for (const [x, z, hx, hz] of [[LX + 0.5, MIDZ, 0.5, MIDZ + 1], [-0.5, MIDZ, 0.5, MIDZ + 1], [LX / 2, LZ + 0.5, LX / 2 + 1, 0.5], [LX / 2, -0.5, LX / 2 + 1, 0.5]]) world.createCollider(R.ColliderDesc.cuboid(hx, 40, hz).setTranslation(x, 0, z));
}
// A ball of loose dirt carrying g dollars of gold. rk: it is rock. Dirt does not roll: with no spin a ball slides against friction, and a heap stands at its angle of repose.
function spawnBall(x, y, z, vx, vy, vz, g = 0, rk = 0) {
  const b = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x, y, z).setLinvel(vx, vy, vz).setLinearDamping(0.2).lockRotations());
  world.createCollider(R.ColliderDesc.ball(BALL_R).setFriction(MU).setRestitution(0), b); b.g = g; b.rk = rk; b.n = ballN++; b.shade = b.n % 3; b.still = 0; balls.push(b); return b;
}
function killBall(k) { world.removeRigidBody(balls[k]); balls.splice(k, 1); }
function packBall(k) { const b = balls[k], p = b.translation(); deposit(p.x, p.z, BV, b.g, b.rk); killBall(k); }
function settle() {
  for (let k = balls.length - 1; k >= 0; k--) {
    const b = balls[k], p = b.translation(), v = b.linvel();

    // Dirt that has come to rest is ground again. In the hopper it waits for the plant instead.
    b.still = v.x * v.x + v.y * v.y + v.z * v.z < 0.04 ? b.still + 1 : 0;
    if (b.still > STILL && !(S.up.sluice && inHop(p.x, p.z))) packBall(k);
  }
  while (balls.length > MAX_BALLS) packBall(0);
}
// The ground changed: build its collider again, wake what rests on the changed part, and note the gold now showing there.
// ponytail: the whole heightfield is rebuilt, about 0.5 ms. Split it into tiles if that ever shows.
function flush() {
  if (!changed) return; changed = false; glDirty = true;
  world.removeCollider(hf, false); hf = world.createCollider(hfDesc());
  for (let ix = box[0]; ix <= box[1]; ix++) for (let iz = box[2]; iz <= box[3]; iz++) { const i = vi(ix, iz); gsurf[i] = surfGold(i); }
  const x0 = box[0] * CS - 0.5, x1 = box[1] * CS + 0.5, z0 = box[2] * CS - 0.5, z1 = box[3] * CS + 0.5;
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
// hl, hw: half its length and half its gauge. load {v, g, r}: what it carries, as volume, gold and rock volume. cap: the most it carries, m3.
const VEHS = [], newLoad = () => ({ v: 0, g: 0, r: 0 });
// Up to vol of one load goes over into another, as far as that one has room under cap, with its share of the gold and the rock. Returns what went.
function give(from, to, vol, cap = Infinity) {
  vol = Math.min(vol, from.v, cap - to.v); if (vol <= 1e-12) return 0;
  const f = vol / from.v; for (const k of ['v', 'g', 'r']) { const a = from[k] * f; from[k] -= a; to[k] += a; }
  if (from.v < 1e-9) from.v = from.g = from.r = 0; return vol;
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
// from their tops. Loose dirt and topsoil move; harder ground, a smooth slope and the rim of a pit do not. A dozer does the most of it, under its blade as well.
const LEVEL = { dozer: 0.1, ex: 0.012, truck: 0.008 }; // the share of a bump that goes each tick it is under the machine
function levelUnder(v) {
  const doz = v.kind === 'dozer', K = LEVEL[v.kind] || 0.02;
  under(v, -v.hl, v.hl + (doz ? 0.65 : 0), v.hw + (doz ? 0.35 : 0.1), (i, ix, iz) => {
    if (ix < 1 || iz < 1 || ix >= NX || iz >= NZ || !own[vi(ix, iz)] || inHop(ix * CS, iz * CS)) return;
    const h = hgt[i], n0 = hgt[i - VZ], n1 = hgt[i + VZ], n2 = hgt[i - 1], n3 = hgt[i + 1], ex = h - (n0 + n1 + n2 + n3) / 4;
    if (ex < 0.01 || h - Math.min(n0, n1, n2, n3) > 0.5) return; // no bump here, or the edge of a drop
    const soil = typeAt(i, depthOf(i) + 1e-3) === T_SOIL ? Math.max(0, Math.min(base[i] - rock[i], 0.5 - depthOf(i))) : 0, amt = Math.min(ex * K, 0.02, fill[i] + soil); if (amt < 1e-4) return;
    const hf = Math.min(amt, fill[i]), [vol, g, r] = takeTop(i, hf, amt - hf), d0 = Math.max(0, h - n0), d1 = Math.max(0, h - n1), d2 = Math.max(0, h - n2), d3 = Math.max(0, h - n3), ds = d0 + d1 + d2 + d3;
    const give = (jx, jz, d) => { if (d > 0) lay(jx, jz, vol / CELL * d / ds, g * d / ds, r / CELL * d / ds); };
    give(ix - 1, iz, d0); give(ix + 1, iz, d1); give(ix, iz - 1, d2); give(ix, iz + 1, d3); touch(ix, iz);
  });
}
function packUnder(v) { // tracks press loose dirt into the ground
  levelUnder(v);
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
  for (let k = balls.length - 1; k >= 0; k--) { const p = balls[k].translation(), dx = p.x - v.x, dz = p.z - v.z; if (Math.abs(dx * c + dz * s) < v.hl + 0.25 && Math.abs(dz * c - dx * s) < v.hw + 0.35 && p.y < v.y + 0.7) packBall(k); }
}
// ponytail: a machine follows the ground and refuses a tilt past MAXT. No weight, no sliding, no tipping. Make it a dynamic body if play asks for it.
// Wet ground. Water over soil or loose dirt is mud, and deep water drags on anything. Gravel, hardpan and rock stay firm under water, so the bed of the creek is a ford.
// ponytail: ground is mud only while water stands on it; it does not stay soft after. Keep a wetness for each column if drying ground should matter.
function wetGrip(x, z, wheels) {
  const i = nearI(x, z), w = wat[i]; if (w < 0.03) return 1;
  const mud = fill[i] > 0.02 ? frock[i] < fill[i] * 0.5 : typeAt(i, depthOf(i) + 1e-3) === T_SOIL;
  return (mud ? (wheels ? 0.35 : 0.7) : 1) * clamp(1 - (w - 0.3) / (wheels ? 0.5 : 0.9), 0.2, 1);
}
const FLOOD = 0.3; // metres of water over ground that stop a shovel and halve a bucket
const WET_TIP = '<b>Digging under water.</b> Half of every bucket washes out before it is up. Pump the hole out, or turn the water away from it with a ditch or a dam, and the bucket comes up full.';
const MUD_TIP = '<b>Mud.</b> Water over soil or loose dirt bogs down anything that crosses it, wheels worst of all, and deep water is slow going on any bed. Gravel, hardpan and rock stay firm when wet: cross the creek on its own bed, let the water out, or lay rubble over the soft ground.';
function drive(v, thr, trn) {
  const now = pose(v.x, v.z, v.yaw, v.hl, v.hw); v.blocked = false; v.moved = 0; v.thr = Math.abs(thr) || (trn ? 0.5 : 0); v.fwd = thr > 0;
  if (thr || trn) {
    const grip = wetGrip(v.x, v.z, v.steer); if (grip < 0.75) tipOnce('mud', MUD_TIP);
    const sp = v.spd * thr * (v.gear || 1) * grip * (1 - 0.6 * Math.min(1, Math.max(0, Math.sin(now.pitch) * thr) * 1.6)); // slower uphill, and in mud or deep water
    let went = false;
    for (const [m, t] of [[1, 1], [1, 0], [0, 1]]) { // both, or only the travel, or only the turn
      if ((m && !thr) || (t && !trn) || (!m && !t)) continue;
      const yaw = v.yaw + t * trn * v.turn * DT * (v.steer ? thr : 1); // a truck steers only while it rolls

      const nx = clamp(v.x + m * Math.cos(yaw) * sp * DT, 1 + v.hl, LX - 1 - v.hl), nz = clamp(v.z + m * Math.sin(yaw) * sp * DT, 1.2 + v.hw, LZ - 1.2 - v.hw), p = pose(nx, nz, yaw, v.hl, v.hw);
      { const r = HOP_R + v.hl - 1.2; if (inHop(nx, nz, r) && !inHop(v.x, v.z, r)) continue; } // the hopper stands in the way: a machine gets its tail or its blade over it, and no further
      if (tilt(p) < MAXT || tilt(p) <= tilt(now)) { v.moved = m * sp; v.x = nx; v.z = nz; if (v.cab !== undefined) v.cab += yaw - v.yaw; v.yaw = yaw; went = true; break; }
    }
    if (went) { packUnder(v); if (v.moved && wat[nearI(v.x, v.z)] > 0.03 && parts.length < 300) puff(v.x + rand(-v.hl, v.hl), v.y + 0.15, v.z + rand(-v.hw, v.hw), 1, WATERC, 1.6, 0.35); } else v.blocked = true;
  }
  const p = pose(v.x, v.z, v.yaw, v.hl, v.hw); v.y += (p.y - v.y) * 0.25; v.pitch += (p.pitch - v.pitch) * 0.2; v.roll += (p.roll - v.roll) * 0.2;
}
// Frame of a machine: P its place, f u s its forward, up and side.
function frameOf(v) {
  const cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), cp = Math.cos(v.pitch), sp = Math.sin(v.pitch);
  const f = [cy * cp, sp, sy * cp], s0 = [-sy, 0, cy], u0 = cross(s0, f), s = add(scale(s0, Math.cos(v.roll)), u0, Math.sin(v.roll));
  return { P: [v.x, v.y, v.z], f, u: cross(s, f), s };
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
  for (let r = 0; r <= 16; r += 2) for (let a = 0; a < (r ? 8 : 1); a++) {
    const px = clamp(x + r * Math.cos(a * 0.785), 2 + v.hl, LX - 2 - v.hl), pz = clamp(z + r * Math.sin(a * 0.785), 2 + v.hl, LZ - 2 - v.hl);
    if (tilt(pose(px, pz, 0, v.hl, v.hw)) < 0.2 && wat[nearI(px, pz)] < 0.05 && !VEHS.some(q => q !== v && Math.hypot(q.x - px, q.z - pz) < q.hl + v.hl + 0.5)) return [px, pz];
  }
  return [x, z];
}
function addVeh(v) {
  if (!v.float) [v.x, v.z] = firm(v.x, v.z, v);
  Object.assign(v, { y: 0, pitch: 0, roll: 0, blocked: false, moved: 0, load: newLoad(), home: [v.x, v.z] }); v.y = pose(v.x, v.z, v.yaw, v.hl, v.hw).y;
  v.body = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(v.x, v.y, v.z));
  world.createCollider(R.ColliderDesc.cuboid(v.hl + 0.1, 0.55 * v.s, v.hw + 0.25).setTranslation(0, 0.6 * v.s, 0).setFriction(0.5), v.body);
  VEHS.push(v); return v;
}
// Loose dirt poured from a load at a point: n balls this tick, set side by side along (ax, az) so no two start in the same spot.
let pourK = 0;
function pour(load, n, x, y, z, ax, az, across, vy = -5, vx = 0, vz = 0) {
  for (; n > 0 && load.v > 0; n--) {
    if (load.v < BV - 1e-9) { deposit(x, z, load.v, load.g, load.r / load.v); load.v = load.g = load.r = 0; return; } // the last of it, less than one ball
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
  if (e.blade) v.bl = { load: newLoad(), cap: e.blade.cap * YDV, push: e.blade.push * YDV, bh: e.blade.bh, blade: RAISE }; // a mini excavator has a small dozer blade ahead of its tracks
  exStats(v); v.ty = v.y + 1.5; return v;
}
// hf: the level heading of the arm. cf, cs: the house on the tilted deck. piv: the boom pivot. tip: the bucket tip.
function exFrame(v) {
  const F = frameOf(v), s = v.s, hf = [Math.cos(v.cab), 0, Math.sin(v.cab)], cf = norm(add(hf, F.u, -dot(hf, F.u))), cs = cross(cf, F.u);
  const piv = add(add(F.P, F.u, 1.5 * s), cf, 0.7 * s);
  return Object.assign(F, { hf, cf, cs, piv, tip: [piv[0] + hf[0] * v.d, v.ty, piv[2] + hf[2] * v.d] });
}
function tickEx(v, driven) {
  const C = driven ? inp.C : null, wantDig = driven && inp.dig, wantDump = driven && inp.dump;
  if (v.bl) { // F held, the blade comes down level with the tracks, to cut and carry. Let go, it lifts and lets the load out.
    v.bl.blade += clamp((driven && inp.f ? 0 : RAISE) - v.bl.blade, -1.5 * DT, 1.5 * DT); v.gear = 1 - 0.3 * v.bl.load.v / v.bl.cap; tickBlade(v, v.bl, driven);
  }
  if (C) { let da = Math.atan2(C.z - v.z, C.x - v.x) - v.cab; da = Math.atan2(Math.sin(da), Math.cos(da)); v.cab += clamp(da, -v.swing * DT, v.swing * DT); }
  if (driven && edge.q && S.up.breaker) { v.tool = v.tool ? 0 : 1; sfx('beep', 520); tipOnce('hammer', '<b>Rock breaker.</b> Rest the tip on hard ground and hold <b>left click</b>: it shatters where it stands, and the bucket can scoop the rubble. <kbd>Q</kbd> swaps back to the bucket.'); }
  const F = exFrame(v), ham = v.tool === 1, bite = ham ? 0.05 : BITE, digging = wantDig && (ham || v.load.v < v.cap - 1e-6), reach = v.L1 + v.L2;
  let wd = clamp(C ? Math.hypot(C.x - F.piv[0], C.z - F.piv[2]) : v.d, 0.27 * reach, 0.97 * reach);
  // Digging, the tip presses BITE into the ground under it and follows the ground down. Otherwise it is carried clear of the ground.
  let wy = digging ? groundAt(F.tip[0], F.tip[2]) - bite : Math.max(groundAt(F.tip[0], F.tip[2]), groundAt(F.piv[0] + F.hf[0] * wd, F.piv[2] + F.hf[2] * wd)) + (wantDump ? 1.7 : 1.2);
  if (wantDump) { const bed = bedAt(F.piv[0] + F.hf[0] * wd, F.piv[2] + F.hf[2] * wd); if (bed) wy = Math.max(wy, deckY(bed) + 1.1); }
  const ry = wy + WRIST - F.piv[1], len = Math.hypot(wd, ry), lim = clamp(len, v.L1 - v.L2 + 0.5, reach - 0.1); // the arm reaches only so far
  if (len !== lim) { wd *= lim / len; wy = F.piv[1] + ry * lim / len - WRIST; }
  v.d += clamp(wd - v.d, -v.armSpd * DT, v.armSpd * DT); v.ty += clamp(wy - v.ty, -v.armSpd * DT, v.armSpd * DT);
  const tx = F.piv[0] + F.hf[0] * v.d, tz = F.piv[2] + F.hf[2] * v.d, g = groundAt(tx, tz);
  v.ty = Math.max(v.ty, digging ? g - bite : g + 0.05);
  v.hard = 0; v.stop = 0; let strain = 0;
  if (digging && ham) { // the breaker digs nothing: it shatters hard ground under its tip to fill or rubble, and cracks run on into the ground around
    if (v.ty < g + 0.1) {
      const cols = []; let need = 0; LOOSE.stop = 0;
      for (let ix = Math.max(0, Math.ceil((tx - 0.4) / CS)); ix * CS <= tx + 0.4 && ix <= NX; ix++) for (let iz = Math.max(0, Math.ceil((tz - 0.4) / CS)); iz * CS <= tz + 0.4 && iz <= NZ; iz++) {
        const i = vi(ix, iz), r = 0.5 - fill[i]; if (Math.hypot(ix * CS - tx, iz * CS - tz) > 0.4 || r < 0.01) continue;
        if (!own[i]) { offClaim(); continue; } cols.push(i, r); need += loosen(i, r, 0, BRKTO);
      }
      const k = need > 0 ? Math.min(1, v.force * BRK[S.up.breaker] * DT / need) : 0;
      for (let c = 0; c < cols.length; c += 2) loosen(cols[c], cols[c + 1], k, BRKTO);
      if (need > 0) { sfx('slam', 0, 166); if (S.time % 0.166 < DT) puff(tx, g + 0.1, tz, 3, ROCKS[2], 2, 0.3); } v.stop = LOOSE.stop;
    }
  } else if (digging) {
    const sunk = wat[nearI(tx, tz)] > FLOOD; if (sunk) { v.wetT = S.time; tipOnce('exwet', WET_TIP); } // under water half of every bucket washes out on the way up
    const got = dig(v.load, sunk ? Math.max(v.load.v, v.cap * 0.5) : v.cap, tx, v.ty, tz, v.br, v.force * DT); S.stats.dug += got / YDV; v.hard = DIG.hard; v.stop = DIG.stop; if (DIG.off) offClaim();
    // overmatched: the bucket shudders and the engine lugs
    if (!got && v.stop) { strain = 1; if (S.time % 0.2 < DT) { sfx('clink', 0, 200); puff(tx, g + 0.1, tz, 2, SPARK, 3, 0.2, 0); } tipOnce('exrock', 'Solid ground. No bucket breaks that.'); }
    else if (DIG.k < 0.5 && TOUGH[v.hard] >= 7) { strain = 1 - DIG.k; sfx('groan', 0, 180); if ((v.strainT += DT) > 1.2) tipOnce('extough', 'Tough ground. It will break, slowly: hold the bucket hard against it. More <b>Breakout Force</b> rips it faster, and a narrower bucket bites better than a wide one.'); }
    for (let k = balls.length - 1, n = 0; k >= 0 && n < 12 && v.load.v + BV <= v.cap; k--) { // loose dirt at the bucket goes into it
      const p = balls[k].translation(); if (Math.hypot(p.x - tx, p.y - v.ty - 0.2, p.z - tz) > v.br + 0.15) continue;
      takeBall(v.load, k); n++;
    }
  }
  if (!strain) v.strainT = 0; v.strain = lerp(v.strain || 0, strain, 0.12);
  if (wantDump && v.load.v > 0 && v.ty > g + 0.6) { const across = Math.max(2, Math.floor(2 * v.br / 0.27)); v.acc += across * 2 / 3.5; const n = v.acc | 0; v.acc -= n; pour(v.load, n, tx, v.ty + 0.1, tz, -F.hf[2], F.hf[0], across); } else v.acc = 0;
}
function offClaim() { if (S.time - (S.nagT || -9) > 5) { S.nagT = S.time; toast('Not your ground. The catalog (<kbd>B</kbd>) sells the parcels along your lines.'); } }

// ---------- fx: what the game says on the screen. A floater is a line of text that rises from a point of the world. A puff is a burst of specks.
const floaters = [], parts = [];
function floater(x, y, z, text, col = '#ffd23f', size = 15) { heard(['f', x, y, z, text, col, size], 1); floaters.push({ p: [x, y, z], text, col, life: 1.6, size }); }
function puff(x, y, z, n, col, sp = 2, life = 0.5, g = 6, size = 0.035) { heard(['p', x, y, z, n, col, sp, life, g, size], 1); for (let i = 0; i < n && parts.length < 400; i++) parts.push({ p: [x, y, z], v: [rand(-sp, sp), rand(-0.3 * sp, sp), rand(-sp, sp)], life: life * rand(0.6, 1), col, g, size: size * rand(0.6, 1.4) }); }
function toast(msg, ms = 4200, all = NET.all) { if (!heard(['t', msg, ms], all)) return; const t = $('toasts'), d = document.createElement('div'); d.className = 'toast'; d.innerHTML = msg; t.appendChild(d); setTimeout(() => d.remove(), ms); while (t.children.length > 3) t.firstChild.remove(); }
function tipOnce(k, msg) { if (S.tips[k] || PL !== ME && NET.role !== 'host') return; S.tips[k] = 1; toast(msg, 7000, 1); } // a tip is shown once, so every miner reads it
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
const driverOf = v => PLAYERS.find(p => p.veh === v);
function addPlayer(n = PLAYERS.length) { const p = newPlayer(n), c = camp(); p.x = c.x + 1.2 * p.n; p.z = c.z; p.y = groundAt(p.x, p.z); p.set = true; PLAYERS.push(p); return p; }
function dropPlayer(p) { // a miner who leaves steps down from the machine and sets the buckets on the ground
  turn(p); if (PL.veh) exitVeh(); if (PL.load.v > 0) deposit(PL.x, PL.z, PL.load.v, PL.load.g, PL.load.r / PL.load.v);
  PLAYERS.splice(PLAYERS.indexOf(p), 1); if (ME === p) ME = PLAYERS[0]; turn(ME);
}
const REC = { pan: 0.45, sluice: 0.85 }; // share of the gold each way of washing keeps
// By hand: a shovel that digs topsoil and gravel, and two buckets that hold two yards.
const handCap = () => 2 * YDV, handRad = () => 0.3, handBite = () => 0.075 * YDV;
const camp = () => ({ x: 28, z: creekZ(28) + 5.5 }); // where the miner first stands, on the bank above the first falls
const wetAt = (x, z, d = 0.02) => { for (const r of [0, 0.75, 1.5]) if (wat[nearI(x + r, z)] > d || wat[nearI(x - r, z)] > d || wat[nearI(x, z + r)] > d || wat[nearI(x, z - r)] > d) return true; return false; }; // water within a long step of a point: near enough to pan in
function takeBall(load, k) { const b = balls[k]; load.v += BV; load.g += b.g; load.r += b.rk * BV; killBall(k); }
function nearVeh() { let best = null, bd = 2.2; for (const v of VEHS) { if (driverOf(v)) continue; const d = Math.hypot(v.x - PL.x, v.z - PL.z) - v.hl - (v.float ? 3 : 0); if (d < bd && Math.abs(v.y - PL.y) < (v.float ? 6 : 2.5)) { bd = d; best = v; } } return best; }
function enterVeh(v) {
  PL.veh = v; PL.stride = 0;
  if (v.kind === 'truck') tipOnce('truck', '<b>Dump truck.</b> <kbd>W</kbd>/<kbd>S</kbd> drive, <kbd>A</kbd>/<kbd>D</kbd> steer. Back its tail over the hopper of the sluice and hold <b>click</b> to tip the bed. <kbd>E</kbd> gets out, <kbd>R</kbd> recovers it to firm ground.');
  if (v.kind === 'dozer') tipOnce('dozer', '<b>Dozer.</b> The blade rides level: it cuts what stands above the tracks and carries it. Hold <b>left click</b> to drop it and dig, <b>right click</b> to raise it and spread the load, going forward or backing away. Push pay up to the hopper of the sluice: with the blade over it, the load goes in. <kbd>E</kbd> gets out.');
  if (v.kind === 'ex') tipOnce('ex', '<b>Excavator.</b> The arm follows your mouse. Hold <kbd>left</kbd> to dig, <kbd>right</kbd> to dump. <kbd>W</kbd>/<kbd>S</kbd> track, <kbd>A</kbd>/<kbd>D</kbd> turn, <kbd>E</kbd> gets out.');
  if (v.kind === 'loader') tipOnce('loader', '<b>Wheel loader.</b> Hold <b>left click</b> to lower the bucket and drive into loose dirt: it takes heaps, tailings and ripped ground, and no standing ground. <b>Right click</b> lifts the bucket and tips it out. Nose it over a truck bed, the bin of a belt or the hopper first. <kbd>E</kbd> gets out.');
  if (v.kind === 'mon') tipOnce('mon', '<b>Hydraulic monitor.</b> The nozzle follows your mouse: hold <b>left click</b> to throw the jet. It wants water within ' + MON.suck + ' metres, and it cuts a bank down to where that water can run off. The mud goes with the water. Dig it a ditch that falls to the hopper of the sluice. <kbd>W</kbd> <kbd>S</kbd> <kbd>A</kbd> <kbd>D</kbd> drag the monitor, <kbd>E</kbd> gets out.');
  if (v.kind === 'dredge') tipOnce('dredge', '<b>Dredge.</b> Hold <b>left click</b> to run the bucket ladder: it digs the ground ahead of the bow, deeper the longer you stay, and the plant on board washes it. <kbd>W</kbd> <kbd>S</kbd> go ahead and astern, <kbd>A</kbd> <kbd>D</kbd> swing the bow, and only into water that floats it: dig, and the water follows. Tailings go off the stern. <kbd>E</kbd> steps ashore.');
  if (v.bl) tipOnce('mini', '<b>Blade.</b> Hold <kbd>F</kbd> and the blade comes down level with the tracks: going forward it cuts what stands above them and carries it, 3 yards at a time. Let go and it lifts and lays the load out. Push the load up to the hopper and it goes in.');
}
function exitVeh() { // the miner steps down beside the machine, or from one that floats onto the nearest dry ground
  const v = PL.veh, F = frameOf(v); PL.veh = null;
  let x = v.x + F.s[0] * (v.hw + 0.7), z = v.z + F.s[2] * (v.hw + 0.7);
  if (v.float) shore: for (let r = 0; r < 14; r += 0.5) for (let a = 0; a < 8; a++) { const px = v.x + Math.cos(a * 0.785) * (v.hw + 0.7 + r), pz = v.z + Math.sin(a * 0.785) * (v.hw + 0.7 + r); if (wat[nearI(px, pz)] < 0.15) { x = px; z = pz; break shore; } }
  PL.x = clamp(x, 0.5, LX - 0.5); PL.z = clamp(z, 0.5, LZ - 0.5); PL.y = groundAt(PL.x, PL.z); PL.vy = 0;
}
// A recovered machine leaves its load where it stood, as loose ground: recovery is not a way to haul.
function recover(v) {
  if (v.load.v > 0) { deposit(v.x, v.z, v.load.v, v.load.g, v.load.r / v.load.v); v.load = newLoad(); }
  [v.x, v.z] = v.float ? launch() : firm(v.home[0], v.home[1], v); v.yaw = v.pitch = v.roll = 0; if (v.cab !== undefined) v.cab = 0; v.y = pose(v.x, v.z, 0, v.hl, v.hw).y;
}
// H: empty-handed only. It goes to the sluice, or to the first camp while there is none. From there it goes back out to where the miner was.
function hop() {
  if (PL.load.v > 0) { floater(PL.x, PL.y + 1.6, PL.z, 'too heavy to hop: carry it or pour it out', '#fff', 13); sfx('err', 0, 300); return; }
  let to = SL.on ? [[-HOP_R - 1.2, 0], [0, HOP_R + 1.2], [0, -HOP_R - 1.2]].map(([a, b]) => ({ x: SL.x + Math.cos(SL.yaw) * a - Math.sin(SL.yaw) * b, z: SL.z + Math.sin(SL.yaw) * a + Math.cos(SL.yaw) * b })).sort((p, q) => groundAt(q.x, q.z) - groundAt(p.x, p.z))[0] : camp(); // beside the hopper, on its highest side
  if (Math.hypot(PL.x - to.x, PL.z - to.z) > 8) PL.back = { x: PL.x, z: PL.z }; else if (PL.back) to = PL.back; else return;
  PL.x = to.x; PL.z = to.z; PL.y = groundAt(to.x, to.z); PL.vy = 0;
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
      const nx = clamp(PL.x + ax / l * s * DT, 0.5, LX - 0.5), nz = clamp(PL.z + az / l * s * DT, 0.5, LZ - 0.5); if (inHop(nx, nz) && !inHop(PL.x, PL.z)) continue; // the miner walks round the hopper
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
  if (PL.placing) {
    const F = FIX[PL.placing.k]; if (edge.wheel) PL.placing.yaw += edge.wheel * Math.PI / 12;
    const st = PL.placing.st = F.site(C.x, C.z, PL.placing.yaw);
    if (inp.dump) PL.placing = null; else if (edge.click) { if (!st.ok) sfx('err', 0, 300); else { F.set(st, PL.placing.n); PL.placing = null; sfx('buy'); } }
    return;
  }
  PL.atWater = wetAt(PL.x, PL.z);
  if (PL.busy > 0) return;
  if (inp.dig && PL.digT <= 0) {
    PL.digT = 0.28; PL.swing = 1;
    const cap = handCap(), ax = PL.aim.x, az = PL.aim.z, ay = groundAt(ax, az);
    if (PL.load.v >= cap - 1e-6) sfx('err', 0, 500); // full buckets dig nothing: carry them off or pour them out
    else if (wat[nearI(ax, az)] > FLOOD) { PL.flood = S.time; sfx('err', 0, 500); } // nor does a shovel dig under water: the coach says how to let it out
    else if (dig(PL.load, Math.min(cap, PL.load.v + handBite()), ax, ay - 0.2, az, handRad(), Infinity, 1) > 0) { S.stats.dug += handBite() / YDV; sfx('dig'); puff(ax, ay + 0.1, az, 4, DIRT, 1.5, 0.4); }
    else if (DIG.off) offClaim();
    else if (DIG.stop) {
      sfx('clink'); puff(ax, ay + 0.1, az, 4, SPARK, 2.5, 0.2, 0);
      if (DIG.stop !== T_PAD && DIG.stop !== T_BEDROCK) tipOnce('hard', T_NAME[DIG.stop][0].toUpperCase() + T_NAME[DIG.stop].slice(1) + '. A shovel will not cut it. An <b>excavator</b> will break it, given the force.');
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
      const i = vi(ix, iz); if (fill[i] < 1e-4 || Math.hypot(ix * CS - PL.x, iz * CS - PL.z) > 1.5 || Math.abs(hgt[i] - PL.y) > 1.4 || !own[i]) continue;
      const [v, g, r] = takeTop(i, Math.min(fill[i], room / CELL), 0); PL.load.v += v; PL.load.g += g; PL.load.r += r; room -= v; touch(ix, iz);
    }
    if (room < r0 - 1e-6) sfx('drop', 0, 70);
  }
  if (edge.q) { PL.busy = S.up.discover >= 2 ? 1.4 : 1; sfx('sample'); }
  if (S.up.discover >= 1) {
    if (--PL.detT <= 0) { PL.detT = 8; PL.det = lerp(PL.det, detectorSignal(PL.x, PL.z), 0.35); }
    PL.detBeep -= DT; if (PL.det > 0.1 && PL.detBeep <= 0) { PL.detBeep = lerp(0.8, 0.07, PL.det); sfx('beep', 500 + PL.det * 900); }
  }
  if (edge.e) { const v = nearVeh(); if (v) { enterVeh(v); return; } }
  if (inp.e && PL.atWater && PL.load.v > 0) { PL.panning = true; if (PL.panT <= 0) { PL.panT = 0.3; panOnce(); } }
  if (edge.h) hop();
}
// One pan takes a yard out of the buckets, at any water. It keeps REC.pan of the gold, half of that from rock. Its waste washes away: no tailings.
function panOnce() {
  const P = [PL.x, PL.y, PL.z], L = PL.load, v = Math.min(L.v, YD * BV), k = v / L.v, raw = L.g * k, rs = L.r / L.v; let got = raw * REC.pan * (1 - 0.5 * rs);
  L.v -= v; L.g -= raw; L.r -= L.r * k; if (L.v < 1e-9) L.v = L.g = L.r = 0;
  if (Math.random() < 0.05) got = got * 3 + 8; // a lucky pan
  G.creek += raw - got; G.creekV += v; S.stats.panned++;
  addGold(got, P, got > 0.05); puff(P[0], P[1] + 0.4, P[2], 5, WATERC, 1.5, 0.4, 8); sfx('splash', 0, 120);
}
// A sample reads the ground in a narrow column under the boots and reports dollars a foot of depth. The test pan reads the top 2.5 m,
// the detector 4.5 m and a little wider, the core drill all the way to bedrock: it reports the richest 0.75 m and how deep that lies.
function finishProspect() {
  const tier = S.up.discover;

  const depth = [2.5, 4.5, 30, 30][tier], rad = tier === 1 ? 1 : 0.75, STEP = 0.125, cols = [], avg = [];
  for (let ix = Math.ceil((PL.x - rad) / CS); ix * CS <= PL.x + rad; ix++) for (let iz = Math.ceil((PL.z - rad) / CS); iz * CS <= PL.z + rad; iz++) if (ix >= 0 && iz >= 0 && ix <= NX && iz <= NZ && Math.hypot(ix * CS - PL.x, iz * CS - PL.z) <= rad) cols.push(vi(ix, iz));
  for (let k = 0; k * STEP < depth; k++) { // slice by slice down from the top of the undug ground
    let s = 0, n = 0; for (const i of cols) { const d = depthOf(i) + (k + 0.5) * STEP; if (orig[i] - d > rock[i]) { s += dens(i, d); n++; } }
    if (!n) break; avg.push(s / n);
  }
  let val = 0, at = 0;
  if (tier >= 2) { for (let a = 0; a + 6 <= avg.length; a++) { let s = 0; for (let k = 0; k < 6; k++) s += avg[a + k]; if (s / 6 > val) { val = s / 6; at = (a + 3) * STEP; } } }
  else val = avg.reduce((a, b) => a + b, 0) / Math.max(1, avg.length);
  val *= 1.225; // dollars a yard to dollars a foot of depth
  S.flags.push({ x: PL.x, z: PL.z, v: val, d: at }); if (S.flags.length > 80) S.flags.shift();
  S.stats.samples++;
  floater(PL.x, PL.y + 1.8, PL.z, '$' + val.toFixed(val < 10 ? 1 : 0) + '/ft  ' + (val > 200 ? 'BONANZA' : val > 60 ? 'rich pay' : val > 15 ? 'good pay' : val > 4 ? 'some color' : 'barren'), flagCol(val), 18);
  if (val > 15) sfx('gold', val / 4); else sfx('beep', 300);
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
const flagCol = v => v > 60 ? '#fff6b0' : v > 15 ? '#ffd23f' : v > 4 ? '#d09a5a' : '#a9a295';
const flagRGB = v => v > 60 ? [1, 0.96, 0.69] : v > 15 ? [1, 0.82, 0.25] : v > 4 ? [0.82, 0.6, 0.35] : [0.66, 0.64, 0.58];

// ---------- loosening: a ripper shank or a rock breaker turns hard ground to loose ground where it lies. Nothing is lifted, and the ground keeps its gold.
// The top reach of undug ground in column i turns to fill, or to rubble where TO says so. Ground that is hard and that TO has no answer for stops it (LOOSE.stop).
// Returns the work the whole reach takes, a quarter of what a bucket would need; a share k of the reach is done.
const LOOSE = { stop: 0 };
function loosen(i, reach, k, TO) {

  let need = 0, tot = 0, left = Math.min(reach, base[i] - rock[i]);
  for (let d = depthOf(i); left > 1e-4;) { const t = typeAt(i, d + 1e-3), h = Math.min(left, 0.125); if (TOUGH[t] > 3 && !TO[t]) { LOOSE.stop = t; break; } need += h * TOUGH[t] * CELL * 0.25; tot += h; d += h; left -= h; }
  for (let a = tot * k; a > 1e-5;) { const h = Math.min(a, 0.125), t = typeAt(i, depthOf(i) + 1e-3), g = takeTop(i, 0, h)[1]; fill[i] += h; fgold[i] += g; if (TO[t] === T_RUBBLE) frock[i] += h; setH(i); a -= h; }
  if (tot * k > 1e-5) touch((i / VZ) | 0, i % VZ);
  return need;
}
// Grid points under a rectangle that travels with a machine: from a0 to a1 along its heading, b to either side. fn(i, ix, iz, a, b).
function under(v, a0, a1, hb, fn) {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw), am = (a0 + a1) / 2, r = Math.hypot((a1 - a0) / 2, hb), cx = v.x + c * am, cz = v.z + s * am;
  for (let ix = Math.max(0, Math.ceil((cx - r) / CS)), ix1 = Math.min(NX, Math.floor((cx + r) / CS)); ix <= ix1; ix++) for (let iz = Math.max(0, Math.ceil((cz - r) / CS)), iz1 = Math.min(NZ, Math.floor((cz + r) / CS)); iz <= iz1; iz++) {
    const dx = ix * CS - v.x, dz = iz * CS - v.z, a = dx * c + dz * s, b = dz * c - dx * s; if (a >= a0 && a <= a1 && Math.abs(b) <= hb) fn(vi(ix, iz), ix, iz, a, b);
  }
}

// ---------- bulldozer. The blade rides ahead of the tracks. Level, it cuts what stands above the plane of the tracks and carries it.
// Left mouse drops it CUT below that plane, to dig. Right mouse raises it, and the load runs out under it, forward or backing: it spreads, and fills the hollows.
// Over an edge the load falls, and over the hopper of the sluice it goes in. push: yards of topsoil it can cut a second.
const DOZ = [{ cap: 10, push: 4, bh: 0.9, s: 1, spd: 3.2 }, { cap: 18, push: 7, bh: 1.15, s: 1.25, spd: 3.4 }, { cap: 30, push: 12, bh: 1.45, s: 1.55, spd: 3.6 }], CUT = 0.3, RAISE = 0.25;
const RIP_DEPTH = [0, 0.6, 0.95], RIP_FORCE = [0, 3, 6]; // how deep the shank reaches, and its pull as a multiple of the dozer's push
function makeDozer(tier, [x, z]) {
  const d = DOZ[tier];
  return addVeh({ kind: 'dozer', tier, s: d.s, x, z, yaw: 0, hl: 1.5 * d.s, hw: d.s, spd: d.spd, turn: 1.2, cap: d.cap * YDV, push: d.push * YDV, bh: d.bh, blade: RAISE, rip: false, gear: 1 });
}
// A blade at work ahead of the tracks of v. B holds the blade: its load, what it holds (cap), its push, its height (bh) and where its edge rides (blade).
// A dozer is its own blade. The mini excavator carries a small one, B, beside its bucket.
function tickBlade(v, B, driven) {
  const Ld = B.load, mini = B !== v, T = mini ? 'bl' : 'doz', lift = mini ? 'let go of <kbd>F</kbd>' : 'raise the blade with <b>right click</b>';
  if (driven && Ld.v > 0) { const bin = binAt(v.x + Math.cos(v.yaw) * (v.hl + 0.4), v.z + Math.sin(v.yaw) * (v.hl + 0.4)); if (bin) give(Ld, bin.load, 8 * YDV * DT, bin.cap); } // with the blade over the hopper, or the bin of a belt, the load goes into it
  if (!driven) return;
  const fwd = v.fwd, moving = v.moved > 0.01, tp = Math.tan(v.pitch), tr = Math.tan(v.roll), a0 = v.hl + 0.05, a1 = v.hl + 0.65, hb = v.hw + (mini ? 0.1 : 0.35), edgeY = (a, b) => v.y + tp * a + tr * b + B.blade;
  // cut what stands above the edge of the blade, as far as the push and the room on the blade allow
  // An edge: a sheer step down in the ground under the nose of the machine, as at the wall of a pit. A bank of loose dirt is not one, it slopes.
  const cells = [], lows = []; let need = 0, want = 0, off = false, drop = false, tough = 0, step = false;
  under(v, v.hl * 0.3, a1 + 0.3, hb, (i, ix, iz) => { if (ix > 0 && iz > 0 && ix < NX && iz < NZ && hgt[i] - Math.min(hgt[i - VZ], hgt[i + VZ], hgt[i - 1], hgt[i + 1]) > 1.1) step = true; });
  under(v, a0, a1, hb, (i, ix, iz, a, b) => {
    const e = Math.min(hgt[i] - edgeY(a, b), B.bh);
    if (step && e < -0.6) drop = true; else if (e < -0.03 && B.blade > 0.1) lows.push(ix, iz, Math.min(-e, 0.06));
    if (e <= 0.01 || !moving) return; // it cuts only as it goes forward
    if (!own[i]) { off = true; return; }
    const wf = Math.min(e, fill[i]), wv = Math.min(e - wf, base[i] - rock[i]); if (wf + wv <= 1e-6) return;
    cells.push(i, ix, iz, wf, wv); want += (wf + wv) * CELL;
    const tv = wv > 0 ? TOUGH[typeAt(i, depthOf(i) + 1e-3)] : 0; tough = Math.max(tough, tv);
    need += (wf * TOUGH[frock[i] > fill[i] * 0.5 ? T_RUBBLE : T_FILL] + wv * tv) * CELL;
  });
  if (off) offClaim();
  // loose dirt ahead of the blade joins the load, but not what has just gone over an edge
  if (!drop && fwd) for (let k = balls.length - 1, c = Math.cos(v.yaw), s = Math.sin(v.yaw); k >= 0 && Ld.v + BV <= B.cap + 1e-9; k--) { const p = balls[k].translation(), dx = p.x - v.x, dz = p.z - v.z, a = dx * c + dz * s, b = dz * c - dx * s; if (a > a0 - 0.2 && a < a1 + 0.5 && Math.abs(b) < hb && Math.abs(p.y - edgeY(a, b) - B.bh / 2) < B.bh / 2 + 0.3) takeBall(Ld, k); }
  const kw = need > 0 ? Math.min(1, B.push * DT / need) : 1, k = Math.min(kw, want > 0 ? (B.cap - Ld.v) / want : 1);
  if (k > 0) for (let c = 0; c < cells.length; c += 5) { const [vol, g, r] = takeTop(cells[c], cells[c + 3] * k, cells[c + 4] * k); Ld.v += vol; Ld.g += g; Ld.r += r; S.stats.dug += vol / YDV; touch(cells[c + 1], cells[c + 2]); }
  if (want > 0 && Ld.v >= B.cap - 1e-6) tipOnce(T + 'full', '<b>Blade is full.</b> It cuts no more until you unload: ' + lift + ' to spread the load, or push it up to the hopper of the sluice.');
  else if (tough === Infinity) { v.strain = 1; tipOnce(T + 'rock', 'The blade will not cut that: ' + lift + '.'); }
  else if (kw < 0.3 && tough >= 7) { v.strain = 1; sfx('groan', 0, 180); tipOnce(T + 'tough', 'The blade skates on hard ground. ' + (mini ? 'Break it out with the bucket.' : 'Take a thinner cut with the blade level, or loosen it first with a <b>Ripper</b>.')); }
  if (Ld.v < B.cap - 1e-6) v.gear *= clamp(kw, 0.12, 1); // hard ground holds the dozer back; a full blade cuts nothing and rides over it
  // Raised, the blade lets its load out to fill what lies below its edge, going forward, standing or backing away: backing lays the load out in a layer. Over a drop the load falls.
  for (let c = 0; c < lows.length && Ld.v > 1e-9; c += 3) { const vol = Math.min(lows[c + 2] * CELL, Ld.v), f = vol / Ld.v, g = Ld.g * f, r = Ld.r * f; Ld.v -= vol; Ld.g -= g; Ld.r -= r; lay(lows[c], lows[c + 1], vol / CELL, g, r / CELL); }
  if (Ld.v < 1e-9) Ld.v = Ld.g = Ld.r = 0;
  if (drop && Ld.v > 0 && (fwd || B.blade > 0.1)) { const c = Math.cos(v.yaw), s = Math.sin(v.yaw), a = v.hl + 0.5; pour(Ld, 4, v.x + c * a, edgeY(a, 0) + 0.3, v.z + s * a, -s, c, Math.floor(2 * hb / 0.27), -1, c * 0.4, s * 0.4); }
}
function tickDozer(v, driven) {
  v.blade += clamp((driven ? (inp.dig ? -CUT : inp.dump ? RAISE : 0) : RAISE) - v.blade, -1.5 * DT, 1.5 * DT);
  if (driven && edge.q && S.up.ripper) { v.rip = !v.rip; sfx('beep', v.rip ? 420 : 520); }
  const q = v.load.v / v.cap; v.gear = 1 - 0.3 * q; v.strain = 0; // a loaded blade is slower
  tickBlade(v, v, driven);
  if (!driven) return;
  const moving = v.moved > 0.01;
  // the ripper trails behind and loosens hard ground in place
  if (v.rip && S.up.ripper && moving) {
    const cols = []; let rneed = 0; LOOSE.stop = 0;
    under(v, -v.hl - 0.7, -v.hl - 0.2, 0.4, i => { if (!own[i]) return; const reach = RIP_DEPTH[S.up.ripper] - fill[i]; if (reach > 0.01) { cols.push(i, reach); rneed += loosen(i, reach, 0, RIPTO); } });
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
const SL = { on: false, x: 0, z: 0, yaw: 0, clear0: 1, setT: 0 }; let SITE = null; // SITE: how the sluice stands now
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
    : yb - gB < 0.3 ? (big ? 'The ground rises under the trough.' : 'Not enough fall. The ground under the tail must lie ' + SL_FALL + ' m below the water at the head' + (wl - gB > 0.05 ? ', and here it lies ' + (wl - gB).toFixed(1) + ' m below.' : '.') + ' Set it across a falls, or dig the ground out under the tail.') : '';
  return { ok: !why, why, wet: wi >= 0 && !high, x, z, yaw, c, s, g, hy, wl, wi, A, B, T, clear: T[1] - groundAt(T[0], T[2]), big, L, lv, R: [A[0] - s * 3, A[2] + c * 3] }; // R: where a trommel drops the rock it screens off
}
// The falls nearest the west end, for the first sluice: its head in the pool above them and its tail below.
function startSite() {
  for (const f of FALLS) for (let hx = f + 2.5; hx < f + 9; hx += 0.5) for (const off of [0.5, 1.5, -0.5, 2.5, -1.5]) { const z = creekZ(hx) + off, st = sluiceSite(hx, z, Math.atan2(creekZ(hx - 9) - z, -9), 1); if (st.ok) return st; }
  return null;
}
// Set the sluice down. What was in the hopper stays behind as a heap where it stood.
function placeSluice(st) {
  if (SL.on && HOP.v > 0) { deposit(SL.x, SL.z, HOP.v, HOP.g, HOP.r / HOP.v); HOP.v = HOP.g = HOP.r = 0; }
  Object.assign(SL, { on: true, x: st.x, z: st.z, yaw: st.yaw, big: st.big, clear0: Math.max(0.3, st.clear), setT: testing ? 0 : 4 }); SITE = st; tailBuried = false; tailAcc = cutAcc = 0;
}
const tailFill = () => SITE ? clamp(1 - SITE.clear / SL.clear0, 0, 1) : 0; // how high the heap stands under the tail, 0 to 1
let tailAcc = 0, cutAcc = 0, tailBuried = false, washing = 0, washAcc = 0, washAt = -9, siteT = 0;
// The pump: set down like the sluice, with P. It draws the water at its foot and throws it out of the end of its hose.
const PU = { on: false, x: 0, z: 0, yaw: 0 }, PUMP_Q = 0.3, PUMP_HOSE = 10, PUMP_IN = 1.5; let pumping = 0;
function pumpSite(x, z, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw), O = [x + c * PUMP_HOSE, z + s * PUMP_HOSE], off = Math.min(x, z, O[0], O[1]) < 1.5 || Math.max(x, O[0]) > LX - 1.5 || Math.max(z, O[1]) > LZ - 1.5 || !own[nearI(x, z)] || !own[nearI(O[0], O[1])];
  return { ok: !off, why: off ? 'Off the claim.' : '', pump: true, x, z, yaw, hy: groundAt(x, z), O };
}
function tickPump() {
  pumping = 0; if (!S.up.pump || !PU.on) return;
  const q = pumping = drawWater(PU.x, PU.z, PUMP_IN, PUMP_Q * DT); if (q <= 0) return;
  const ox = clamp(Math.round((PU.x + Math.cos(PU.yaw) * PUMP_HOSE) / CS), 3, NX - 1), oz = clamp(Math.round((PU.z + Math.sin(PU.yaw) * PUMP_HOSE) / CS), 1, NZ - 1);
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) addWater(ox + a, oz + b, q / CELL / 9);
}
function tickPlant() {
  washing = 0; if (!S.up.sluice || !SL.on) { SITE = null; return; }
  if (--siteT <= 0 || !SITE) { siteT = 6; SITE = sluiceSite(SL.x, SL.z, SL.yaw); if (SITE.big !== SL.big) { SL.big = SITE.big; SL.clear0 = Math.max(0.3, SITE.clear); } }
  const st = SITE, T = st.T, tx = clamp(Math.round(T[0] / CS), 0, NX), tz = clamp(Math.round(T[2] / CS), 0, NZ), i = vi(tx, tz);
  // the hopper takes what falls into it
  const top = st.hy + 0.6 + HOP.v / HOP_AREA;
  if (HOP.v < HOP_FULL * YDV) for (let k = balls.length - 1; k >= 0; k--) { const p = balls[k].translation(); if (p.y < top && inHop(p.x, p.z)) takeBall(HOP, k); }
  // Buried: the heap has reached the tail, the sluice is blinded and the rolls wait. Only what the water cuts away lets more through.
  const clear = T[1] - hgt[i]; if (clear < 0.05) tailBuried = true; else if (clear > Math.min(0.5, SL.clear0 * 0.6)) tailBuried = false;
  if (SL.setT > 0) { SL.setT -= DT; return; }
  // The water runs through it whenever it has some: in at the head, out at the end of the trough. What falls off the end cuts at the heap under it.
  if (st.wet) { const q = drawWater(((st.wi / VZ) | 0) * CS, (st.wi % VZ) * CS, 1, SL_Q[S.up.sluice] * DT); if (q > 0) addWater(clamp(Math.round(st.B[0] / CS), 0, NX), clamp(Math.round(st.B[2] / CS), 0, NZ), q / CELL); }
  if (HOP.v > 1e-9 && clear >= 0.05 && st.wet) {
    // Feed rolls: the meter of the plant. Raw rock goes through slowly and everything behind it waits; a jaw crusher breaks it small first.
    // A trommel has no rolls to choke: its drum screens the rock off to one side, unwashed and with the gold that is in it, and the dirt never waits. With a crusher ahead of it there is no rock to screen.
    const drum = S.up.sluice >= 3, fr = S.up.crush ? 0 : HOP.r / HOP.v, rate = drum ? FEED[S.up.sluice] : 1 / ((1 - fr) / FEED[S.up.sluice] + fr / ROCK_FEED), k = Math.min(1, rate * YDV * DT / HOP.v); let dv = HOP.v * k, dg = HOP.g * k;
    HOP.v -= dv; HOP.g -= dg; HOP.r -= HOP.r * k; if (HOP.v < 1e-9) HOP.v = HOP.g = HOP.r = 0;
    if (drum && fr > 0) {
      REJ.v += dv * fr; REJ.g += dg * fr; dv -= dv * fr; dg -= dg * fr;
      if (REJ.v >= BV) { deposit(st.R[0], st.R[1], REJ.v, REJ.g, 1); REJ.v = REJ.g = 0; tipOnce('reject', '<b>Rock rolls out of the end of the drum</b>, unwashed, with whatever gold is in it. It heaps beside the trommel: good rubble for a dam or a road, and a <b>Jaw Crusher</b> ahead of the drum would wash it instead.'); }
    }
    // The sluice keeps REC.sluice of the gold, and it goes straight in the poke. The gold it misses is gone with the silt, and the gravel drops off the tail.
    const won = dg * REC.sluice; S.gold += won; S.stats.career += won; washAcc += won;
    if (washAcc > 5 && S.time - washAt > 1.2) { washAt = S.time; floater(st.B[0], st.B[1] + 1.4, st.B[2], '+$' + (washAcc * saleMult()).toFixed(0)); sfx('gold', washAcc, 200); washAcc = 0; }
    G.creek += dg * (1 - REC.sluice); G.creekV += dv * (1 - TAIL_KEEP); tailAcc += dv * TAIL_KEEP; S.tail += dv / YDV; washing = rate;
    if (tailAcc >= BV) { deposit(T[0], T[2], tailAcc, 0, 0); tailAcc = 0; puff(T[0], T[1], T[2], 2, ROCKS[1], 0.6, 0.5, 9); }
    if (fr > 0.3 && HOP.v > 4 * YDV && !drum) { sfx('crunch', 0, 140); tipOnce('hoprock', 'Rock goes through the feed rolls a piece at a time, and everything behind it waits. A <b>Jaw Crusher</b> breaks it small first, and then it washes as fast as dirt.'); }
    else if (HOP.v > 25 * YDV && S.up.sluice < 2) tipOnce('hopfull', 'The hopper is backing up: a sluice box only washes so fast. A <b>Wash Plant</b> runs three times the water.');
    if (tailFill() > 0.8) tipOnce('tail', '<b>Tailings are heaping up</b> under the sluice tail. When they bury it the plant chokes down to a trickle. Push the heap away with a dozer, a bucket or a shovel, or press <kbd>T</kbd> and set the sluice where its tail has more room.');
  } else if (HOP.v > 1e-9 && !st.wet) tipOnce('dry', '<b>The sluice has no water.</b> ' + st.why + ' Bring water to it, or press <kbd>T</kbd> and set it down where there is some.');
}

// ---------- trucks. The bed takes whatever is dropped into it, and the load rides as a count, so nothing bounces out on the road.
const TRUCK = [{ cap: 30, s: 1, spd: 6 }, { cap: 70, s: 1.4, spd: 7.5 }];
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
  for (let k = balls.length - 1; k >= 0 && v.load.v + BV <= v.cap + 1e-9; k--) { const p = balls[k].translation(); if (p.y > v.y + 0.9 * v.s && p.y < deckY(v) + 0.6 && bedAt(p.x, p.z) === v) takeBall(v.load, k); }
  // Tipping: the load pours out of the back. Over a hopper that is full enough, the bed holds the rest until the plant catches up.
  const want = driven && (inp.dig || inp.dump) && v.load.v > 0, c = Math.cos(v.yaw), s = Math.sin(v.yaw), rx = v.x - c * (v.hl + 0.5), rz = v.z - s * (v.hl + 0.5);
  const bin = want && binAt(rx, rz), hold = bin && bin.load.v >= bin.hold;
  if (hold) tipOnce('hopwait', 'The hopper is full. The bed holds the rest of the load until the plant catches up.');
  v.tip += ((want && !hold ? 1 : 0) - v.tip) * 0.08;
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
  const down = driven && inp.dig, up = driven && inp.dump, c = Math.cos(v.yaw), s = Math.sin(v.yaw), hb = v.hw + 0.25, nx = v.x + c * (v.hl + 0.6), nz = v.z + s * (v.hl + 0.6);
  v.lift += clamp((up ? 1 : down ? 0 : 0.3) - v.lift, -1.4 * DT, 1.4 * DT); v.gear = 1 - 0.15 * v.load.v / v.cap;
  if (down && v.lift < 0.05 && v.fwd && v.moved > 0.01) {
    const tp = Math.tan(v.pitch), tr = Math.tan(v.roll), a0 = v.hl + 0.05, a1 = v.hl + 0.85, v0 = v.load.v; let hard = false, off = false;
    under(v, a0, a1, hb, (i, ix, iz, a, b) => {
      const e = hgt[i] - (v.y + tp * a + tr * b - SKIM), h = Math.min(e, fill[i], (v.cap - v.load.v) / CELL); if (e <= 0.01) return;
      if (!own[i]) { off = true; return; } if (h <= 1e-6) { if (fill[i] <= 1e-6 && e > SKIM + 0.1) hard = true; return; }
      const [vol, g, r] = takeTop(i, h, 0); v.load.v += vol; v.load.g += g; v.load.r += r; touch(ix, iz);
    });
    for (let k = balls.length - 1; k >= 0 && v.load.v + BV <= v.cap + 1e-9; k--) { const p = balls[k].translation(), dx = p.x - v.x, dz = p.z - v.z, a = dx * c + dz * s; if (a > a0 - 0.2 && a < a1 + 0.3 && Math.abs(dz * c - dx * s) < hb && Math.abs(p.y - v.y - 0.4) < 1) takeBall(v.load, k); }
    if (off) offClaim(); if (v.load.v > v0) sfx('drop', 0, 90);
    else if (v.load.v >= v.cap - 1e-6) tipOnce('ldfull', '<b>Bucket full.</b> Hold <b>right click</b> to lift it and tip it out: over a truck bed, the bin of a belt or the hopper.');
    else if (hard) tipOnce('ldhard', 'A loader bucket takes only <b>loose dirt</b>: heaps, tailings, rubble, ground a ripper or a breaker has been through. Standing ground wants a dozer or an excavator first.');
  }
  if (up && v.load.v > 0 && v.lift > 0.7) {
    const bin = binAt(nx, nz), bed = bedAt(nx, nz);
    if (bin) { if (give(v.load, bin.load, 20 * YDV * DT, bin.cap)) sfx('drop', 0, 70); v.acc = 0; }
    else { v.acc += 160 * DT; const n = v.acc | 0; v.acc -= n; pour(v.load, n, nx, Math.max(v.y + 2 * v.s, bed ? deckY(bed) + 0.9 : -99), nz, -s, c, Math.max(2, Math.floor(2 * hb / 0.27)), -2, c * 1.2, s * 1.2); sfx('drop', 0, 70); }
  } else v.acc = 0;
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
  if (--v.wT <= 0) { v.wT = 10; v.wi = waterNear(v.x, v.z, MON.suck); }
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
  if (SLURRY.v > 0) { deposit(ex, ez, SLURRY.v, SLURRY.g, SLURRY.r / SLURRY.v); SLURRY.v = SLURRY.g = SLURRY.r = 0; if (S.time % 0.2 < DT) puff(ex, hgt[i] + wat[i] + 0.1, ez, 2, DIRT, 1, 0.4); }
  if (v.went >= 0 && v.went < 3) tipOnce('monrun', '<b>The mud has nowhere to go.</b> What the jet cuts runs off with its water and drops where the water stops. Give it a ditch that falls all the way to the hopper of the sluice, and the bank washes itself into the plant.');
}

// ---------- dredge: a hull that floats on whatever water lies under its bow. A ladder of buckets at the bow digs the ground ahead and under the water, the highest of it first, down to DR.deep below the waterline.
// What comes up is washed on board, the gold goes in the poke, and a stacker drops DR.keep of the gravel off the stern. So it carries its own pond through the ground: it digs ahead and fills behind.
// It moves and swings only into water deep enough to float it (DR.draft), which it makes for itself by digging: ground water and the creek follow the bucket down.
// ponytail: only the bow is sounded, or the stern when it backs; the rest of the hull follows where that end has been. Sound the whole hull if it is seen riding over dry ground.
const DR = { draft: 0.3, deep: 4, force: 16, wash: 3, cap: 40, keep: 0.7 };
// Where a dredge is put in: the deepest water on held ground.
function launch() { let b = -1, d = 0; for (let i = 0; i < NV; i++) if (own[i] && wat[i] > d) { d = wat[i]; b = i; } return b < 0 ? [camp().x, creekZ(camp().x)] : [((b / VZ) | 0) * CS, (b % VZ) * CS]; }
function makeDredge(tier) { const [x, z] = launch(); return addVeh({ kind: 'dredge', tier, s: 1, x, z, yaw: 0, hl: 3, hw: 1.5, spd: 1.4, turn: 0.35, float: true, cap: DR.cap * YDV, run: 0, wAcc: 0, wAt: -9, hard: -9 }); }
function sail(v, thr, trn) {
  v.blocked = false; v.moved = 0; v.thr = Math.abs(thr) || (trn ? 0.5 : 0); v.fwd = thr > 0;
  const floats = (x, z, yaw, end) => [-1, 0, 1].every(b => wat[nearI(x + Math.cos(yaw) * end * v.hl - Math.sin(yaw) * b * v.hw, z + Math.sin(yaw) * end * v.hl + Math.cos(yaw) * b * v.hw)] >= DR.draft);
  if (trn) { const yaw = v.yaw + trn * v.turn * DT; if (floats(v.x, v.z, yaw, 1)) v.yaw = yaw; else v.blocked = true; }
  if (thr) { const nx = clamp(v.x + Math.cos(v.yaw) * v.spd * thr * DT, 1 + v.hl, LX - 1 - v.hl), nz = clamp(v.z + Math.sin(v.yaw) * v.spd * thr * DT, 1 + v.hl, LZ - 1 - v.hl); if (floats(nx, nz, v.yaw, Math.sign(thr))) { v.x = nx; v.z = nz; v.moved = v.spd * thr; } else v.blocked = true; }
  const i = nearI(v.x, v.z); v.y += (hgt[i] + Math.max(0, wat[i] - DR.draft) - v.y) * 0.1; v.pitch = v.roll = 0;
}
function tickDredge(v, driven) {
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
    for (let n = 0; n < cut.length; n += 3) { const i = cut[n], [vol, g, r] = takeTop(i, cut[n + 1] * k, cut[n + 2] * k); v.load.v += vol; v.load.g += g; v.load.r += r; touch((i / VZ) | 0, i % VZ); }
    S.stats.dug += want * k / YDV; v.dig = want * k > 0 ? 1 : 0; if (off) offClaim();
    if (want > 0 && kw < 0.3 && tough >= 7) { v.strain = 1 - kw; sfx('groan', 0, 180); }
    v.hard = kw < 0.3 && tough >= 7 ? S.time : v.hard;
    if (!cut.length && cells.length) { v.deep = 1; tipOnce('drdeep', top <= wl - DR.deep + 0.02 ? 'The ladder is at the end of its reach, ' + DR.deep + ' metres under the water. Move on.' : 'The buckets ring on solid bedrock. Nothing lies under that: move on.'); }
  }
  if (v.load.v > 1e-9) { // the plant on board
    const dv = Math.min(v.load.v, DR.wash * YDV * DT), dg = v.load.g * dv / v.load.v, won = dg * REC.sluice, a = v.hl + 3, b = Math.sin(S.time * 0.8) * v.hw;
    v.load.r -= v.load.r * dv / v.load.v; v.load.v -= dv; v.load.g -= dg; if (v.load.v < 1e-9) v.load.v = v.load.g = v.load.r = 0;
    S.gold += won; S.stats.career += won; v.wAcc += won; G.creek += dg - won; G.creekV += dv * (1 - DR.keep); S.tail += dv / YDV; v.run = 1;
    deposit(clamp(v.x - c * a - s * b, 0.5, LX - 0.5), clamp(v.z - s * a + c * b, 0.5, LZ - 0.5), dv * DR.keep);
    if (v.wAcc > 5 && S.time - v.wAt > 1.2) { v.wAt = S.time; floater(v.x, v.y + 3.2, v.z, '+$' + (v.wAcc * saleMult()).toFixed(0)); sfx('gold', v.wAcc, 200); v.wAcc = 0; }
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
  if (b.on && b.load.v > 0) { deposit(b.x, b.z, b.load.v, b.load.g, b.load.r / b.load.v); b.load = newLoad(); }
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
  t: { name: 'sluice', has: () => S.up.sluice, pick: () => ({ k: 't', yaw: SL.on ? SL.yaw : Math.PI }), site: (x, z, yaw) => sluiceSite(x, z, yaw), set: st => placeSluice(st), draw: (st, tint) => drawPlant(st, tint), coach: '<b>Setting the sluice.</b> Point where its hopper goes', yes: 'It will run here.' },
  p: { name: 'pump', has: () => S.up.pump, pick: () => ({ k: 'p', yaw: PU.on ? PU.yaw : Math.PI }), site: pumpSite, set: st => Object.assign(PU, { on: true, x: st.x, z: st.z, yaw: st.yaw }), draw: (st, tint) => drawPump(st, tint), coach: '<b>Setting the pump.</b> Point at the water it is to draw', yes: 'The hose throws the water out ten metres off: point it at lower ground.' },
  v: { name: 'belt', has: () => S.up.belt, pick: () => { // a belt not yet set down, or else the one whose tail is nearest
      let n = BELTS.findIndex(b => !b.on); if (n < 0) n = BELTS.reduce((m, b, i) => Math.hypot(b.x - PL.x, b.z - PL.z) < Math.hypot(BELTS[m].x - PL.x, BELTS[m].z - PL.z) ? i : m, 0);
      return { k: 'v', n, yaw: BELTS[n].on ? BELTS[n].yaw : Math.PI }; },
    site: beltSite, set: placeBelt, draw: (st, tint) => drawBelt(st, tint), coach: '<b>Setting a belt.</b> Point where its bin goes: the belt runs ' + BELT_L + ' metres from there and drops what it carries off its far end', yes: 'Put the far end over the hopper, a truck bed or the bin of the next belt.' },
};

// ---------- catalog
// The catalog sells everything from the first day, in any order. MACH: the machines. Any number of each can stand on the claim, FLEET_MAX in all, and S.fleet holds one id for each.
// KIND: what the game knows of a kind of machine: how one is made, how it works for a tick and how it is drawn. A new kind of machine is a row in KIND and its models in MACH.
// CAT: the lines of gear, which the claim has one of. tiers[0] is what it starts with; any step above the one owned can be bought, for the price of that step and of the steps passed over (stepCost). S.up holds the step owned.
// Prices. A machine sells back at half. A bigger model is priced so that working up to it, selling each machine for the next, costs what going straight to it does plus half of each machine on the way:
// about $8,800 to the Excavator, $22,900 to the Mining Shovel, $11,200 and $27,500 to the dozers, $8,450 to the Rock Truck. Saving up and skipping a model saves that half.
// req: what a line needs on the claim before it sells. SHOP: the pages of the catalog.
const FLEET_MAX = 8;
const KIND = {
  ex: { name: 'Excavators', make: makeEx, tick: tickEx, draw: drawEx },
  dozer: { name: 'Dozers', make: makeDozer, tick: tickDozer, draw: drawDozer },
  truck: { name: 'Trucks', make: makeTruck, tick: tickTruck, draw: drawTruck },
  loader: { name: 'Loaders', make: makeLoader, tick: tickLoader, draw: drawLoader },
  mon: { name: 'Hydraulic Mining', make: makeMon, tick: tickMon, draw: drawMon },
  dredge: { name: 'Dredging', make: makeDredge, tick: tickDredge, draw: drawDredge },
};
const MACH = [
  { id: 'mini', kind: 'ex', tier: 0, n: 'Mini Excavator', c: 1800, d: 'Tracks, a short boom and a 6-yard bucket that follows your mouse: left click digs, right click dumps. A small blade rides ahead of the tracks. Hold F to lower it and push 3 yards at a time, up to the hopper or back into a hole.' },
  { id: 'ex', kind: 'ex', tier: 1, n: 'Excavator', c: 8000, d: 'A full-size frame: longer reach, a 12-yard bucket and nearly twice the force of the mini.' },
  { id: 'shovel', kind: 'ex', tier: 2, n: 'Mining Shovel', c: 18000, d: 'The biggest frame there is, with a 22-yard bucket. Moves mountains.' },
  { id: 'dozer', kind: 'dozer', tier: 0, n: 'Dozer', c: 3400, d: 'Level, the blade cuts what stands above the tracks and carries it, 10 yards at a time. Left click drops it to dig, right click raises it to spread the load and fill hollows, going forward or backing away. Its weight smooths rough ground as it crosses it. Shoves pay straight into the hopper, pushes tailings out from under the sluice, and throws up a dam or a road in a day. Best on short pushes.' },
  { id: 'dozer2', kind: 'dozer', tier: 1, n: 'Big Dozer', c: 9500, d: 'An 18-yard blade and nearly twice the push.' },
  { id: 'dozer3', kind: 'dozer', tier: 2, n: 'Mine Dozer', c: 21000, d: 'A 30-yard blade. Strips a claim in an afternoon.' },
  { id: 'truck', kind: 'truck', tier: 0, n: 'Dump Truck', c: 1900, d: '30 yards a trip. Load it, back it up to the hopper, tip the bed. Wheels bog down in mud, so keep its road dry.' },
  { id: 'truck2', kind: 'truck', tier: 1, n: 'Rock Truck', c: 7500, d: '70 yards a trip and more speed.' },
  { id: 'loader', kind: 'loader', tier: 0, n: 'Wheel Loader', c: 4200, d: 'A 14-yard bucket on four wheels. Hold left click to lower it and drive into loose dirt: a heap, tailings, rubble, ground a ripper or a breaker has been through. Right click lifts it and tips it out, into a truck in two passes, a belt, or the hopper. It cuts no standing ground: let a dozer or a ripper make the heap, and the loader moves it at nearly the speed of a truck.' },
  { id: 'loader2', kind: 'loader', tier: 1, n: 'Quarry Loader', c: 9800, d: 'A 28-yard bucket: one pass fills a Dump Truck.' },
  { id: 'mon', kind: 'mon', tier: 0, n: 'Hydraulic Monitor', c: 2600, d: 'A water cannon on skids. It draws water from within 8 metres and throws it up to 14: aim with the mouse, hold left click. The jet cuts soil and gravel, hardpan slowly, down to the level its water can drain at. The mud goes where the water goes. Dig a ditch that falls from the foot of the bank to the hopper of the sluice and the bank washes itself into the plant, with no bucket and no truck. Mud that finds no hopper drops where the water stops, and a current will carry it off.' },
  { id: 'dredge', kind: 'dredge', tier: 0, n: 'Bucket-Line Dredge', c: 18000, d: 'A whole mine on a hull. It is put in at the deepest water you hold. Hold left click and the bucket ladder digs ahead of the bow and as deep as 4 metres under the water, where no excavator digs a full bucket. The plant on board washes 180 yards a minute and the stacker fills the pond in behind. It needs no truck, no sluice and no pump: only 30 centimetres of water under its bow, which it makes for itself. The ground under the creek is its ground.' },
];
const MACH_OF = id => MACH.find(m => m.id === id), owns = kind => S.fleet.some(id => MACH_OF(id).kind === kind);
const stepCost = (cat, n) => cat.tiers.slice(S.up[cat.k] + 1, n + 1).reduce((a, t) => a + t.c, 0);
const CAT = [
  { k: 'discover', name: 'Discovery', tiers: [
    { n: 'Test Pan', d: 'Q: pan a sample from the ground under your boots.' },
    { n: 'Metal Detector', c: 350, d: 'Live signal meter as you walk. Samples read deeper.' },
    { n: 'Core Drill', c: 1400, d: 'Q: pull a core all the way to bedrock.' },
    { n: 'Seismic Survey', c: 4000, d: 'Maps every deposit on the claim: each mark is its depth in feet.' }] },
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
  { k: 'sluice', name: 'Sluicing', tiers: [
    { n: 'None', d: 'Every yard is panned by hand, and a pan loses half the gold.' },
    { n: 'Sluice Box', c: 500, d: 'Dump into the hopper. Feed rolls pull the dirt down and water does the work: about 35 yards a minute, and it catches most of the gold. It runs on the fall of the creek, its head at the water and its tail a drop below, so it is set up at the first falls. T moves it. Washed gravel heaps under its tail: a creek carries some of it off, and the rest has to be pushed clear now and then.' },
    { n: 'Wash Plant', c: 3200, d: 'Three times the water. Washes about 100 yards a minute, enough to keep up with trucks. Its own pump lifts water from 8 metres off, so it need not stand at a falls: a pond or a flooded pit will run it. A stacker belt drops the tailings from high up, so it takes far more washing to bury it.' },
    { n: 'Trommel', c: 9000, d: 'A drum of screen two metres across turns the dirt over under spray bars. It washes 210 yards a minute, enough for a belt line, a monitor or a mining shovel. It has no feed rolls to choke: rock rolls out of the end of the drum onto its own heap, unwashed, and the dirt behind it never waits. With a Jaw Crusher ahead of it the rock is washed as well.' }] },
  { k: 'crush', name: 'Crushing', req: () => S.up.sluice > 0, reqMsg: 'Needs a sluice box first.', tiers: [
    { n: 'Feed Rolls', d: 'They chew through rock a piece at a time, 15 yards a minute, and the dirt behind it waits.' },
    { n: 'Jaw Crusher', c: 1500, d: 'Breaks rock small above the rolls. Hardpan and bedrock wash as fast as dirt.' }] },
  { k: 'pump', name: 'Pumping', tiers: [
    { n: 'None', d: 'A hole dug below the creek fills with ground water and stays full, unless a ditch lets it out to lower ground.' },
    { n: 'Trash Pump', c: 1200, d: 'P sets it down at the edge of the water. It draws a hole dry faster than the ground can fill it, and throws the water out of a hose ten metres long. Point the hose at lower ground, or at a sluice that wants water.' }] },
  { k: 'belt', name: 'Conveyors', tiers: [
    { n: 'None', d: 'Every yard that reaches the plant is driven or carried there.' },
    { n: 'Conveyor Belt', c: 1500, d: 'Twelve metres of belt with a bin at its tail. V sets it down. Whatever is tipped, pushed or washed into the bin rides up the belt, 120 yards a minute, and drops off the far end: into the hopper, a truck bed or the bin of the next belt. It needs no driver, and it climbs 1 in 3.' },
    { n: 'Second Belt', c: 1500, d: 'One more belt. Set its bin under the head of the first and the line is twice as long.' },
    { n: 'Third Belt', c: 1500, d: 'One more belt.' },
    { n: 'Fourth Belt', c: 1500, d: 'One more belt: 48 metres of line in all, from the pit to the plant.' }] },
];
const SHOP = [['The Ground', 'land'], ['Prospecting', 'discover'], ['Machines', 'ex', 'dozer', 'loader', 'truck', 'mon', 'dredge'], ['Attachments', 'bucket', 'force', 'breaker', 'ripper'], ['Wash Plant', 'sluice', 'crush', 'pump', 'belt']];
const removeVeh = v => { const p = driverOf(v); if (p) { turn(p); exitVeh(); turn(ME); } world.removeRigidBody(v.body); VEHS.splice(VEHS.indexOf(v), 1); };
// What has been bought stands on the claim: one machine for each id in the fleet. A new machine is delivered to the lot.
function applyUpgrades() {
  if (!S.up.sluice) SL.on = false; else if (!SL.on) { const st = startSite(); if (st) placeSluice(st); }
  if (!S.up.pump) PU.on = false;
  while (BELTS.length < S.up.belt) BELTS.push(newBelt()); BELTS.length = S.up.belt;
  const need = S.fleet.slice();
  for (const v of VEHS.slice()) { const k = need.indexOf(v.mid); if (k < 0) removeVeh(v); else need.splice(k, 1); }
  for (const id of need) { const m = MACH_OF(id), v = KIND[m.kind].make(m.tier, lot(VEHS.length % 4)); v.mid = id; v.name = m.n; }
  for (const v of VEHS) if (v.kind === 'ex') exStats(v);
  $('detWrap').hidden = S.up.discover < 1;
}


// ---------- catalog pictures: one inline SVG for each model of machine and each step of a line of gear, 64 x 48 units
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
    truck: t => gnd() + truck(t ? 1 : 0.74, !!t),
    loader: t => gnd() + gr('translate(' + (t ? 28 : 29) + ' 42) scale(' + (t ? 1 : 0.8) + ')', rc(-20, -19, 24, 10, Y1, 1.5) + rc(-20, -12, 24, 3, Y2) + rc(-23, -21, 5, 11, ST1, 1.5) + rc(-10, -30, 12, 12, Y1, 1.5) + rc(-8, -28, 8, 7, GLASS, 1) + ln('M-6.5 -22.5L-4 -26.5', GLINT, 0.9) + rc(-12, -32, 16, 2.6, ST2, 1)
      + pa('M19 -15Q24 -23 30 -14L27 -11H20Z', DIRT) + arm('M2 -17L20 -9') + ln('M6 -12L16 -8', ROD, 1.5) + pa('M18 -15H22L31 -1H19Q14 -8 18 -15Z', ST1) + [-13, 9].map(x => ci(x, -7, 7, ST2) + ci(x, -7, 3, Y1) + ci(x, -7, 1.1, ST2)).join('')),
    mon: () => pa('M40 42V18Q50 14 64 16V42Z', '#a58a62') + pa('M40 42V18Q50 14 64 16V20Q50 18 43 22V42Z', DIRT) + gnd() + rc(6, 39, 22, 3, ST2, 1.5) + rc(9, 29, 13, 10, Y1, 1.5) + rc(9, 36, 13, 3, Y2) + rc(15, 22, 4, 8, ST1)
      + gr('rotate(-24 17 22)', rc(15, 19.5, 17, 5, ST1, 1.5) + rc(30, 20.3, 5, 3.4, ST2, 1)) + ln('M34 13Q44 9 50 22', WA, 2.6) + ln('M47 23l5 3M45 26l3 5M51 21l5 -1', GLINT, 1.2) + ln('M9 34Q2 34 2 42', ST1, 2.6) + ln('M40 40Q34 43 28 47', WA, 2),
    dredge: () => rc(0, 34, 64, 14, WA) + ln('M2 38q4 -2 8 0M50 40q4 -2 8 0M22 45q4 -2 8 0', GLINT, 1) + pa('M50 34Q56 20 63 34Z', '#8d8f8a') + rc(12, 28, 36, 8, ST2, 2) + rc(18, 15, 20, 13, Y1, 1.5) + rc(18, 24, 20, 4, Y2) + rc(21, 18, 5, 5, GLASS, 1) + rc(29, 18, 5, 5, GLASS, 1) + rc(17, 13, 22, 2.6, ST2, 1)
      + ln('M22 14L8 6L6 30', ST1, 1.6) + ln('M20 24L3 44', ST1, 3.4) + [0, 1, 2, 3].map(i => rc(15.5 - i * 4.4, 24 + i * 5.2, 3.6, 3, Y3, 0.8)).join('') + ln('M40 20L57 7', ST1, 2.6) + ln('M57.5 9v5m-1.5 3v4m2 2v5', '#8d8f8a', 1.6),
    belt: lv => gnd() + ln('M14 38V42M34 30V42M54 20V42', WD2, 2.2) + ln('M6 36L58 12', ST2, 5) + ln('M6 35.2L58 11.2', TR, 2.4) + ci(6, 36, 3, ST1) + ci(58, 12, 3, ST1) + pa('M0 25H13L11 35H2Z', WD)
      + [18, 28, 38, 48].slice(0, lv).map(x => pa('M' + (x - 3) + ' ' + (29.4 - (x - 6) * 0.4615).toFixed(1) + 'q3.5 -7 7 -3.2Z', DIRT)).join('') + ln('M60 15q3 4 2 9', DIRT2, 1.6),
    dozer: t => gnd() + dozer([0.62, 0.8, 1][t]),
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
  return (k, lv, off) => '<svg class="ic' + (off ? ' off' : '') + '" viewBox="0 0 64 48">' + D[k](lv) + '</svg>';
})();

// ---------- save / load (taken at the start of every season). The ground is made again from the seed; the save holds what was done to it:
// how deep each column was dug, the loose ground lying on it, and that ground's gold and rock.
// ponytail: four whole arrays, about 1 MB of text. Store only the columns that changed if the browser's quota ever bites.
function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); }
// A save holds each array of the ground as bytes in base64, with a run of zero bytes written as a zero and its length: most of a claim is ground nobody has touched.
function unb64(s) { const b = atob(s), o = []; for (let i = 0; i < b.length; i++) { const c = b.charCodeAt(i); if (c) o.push(c); else for (let n = b.charCodeAt(++i); n > 0; n--) o.push(0); } return Uint8Array.from(o); }
const b64of = a => { const u = new Uint8Array(a.buffer), o = []; for (let i = 0; i < u.length; i++) { o.push(u[i]); if (!u[i]) { let n = 1; while (n < 255 && i + 1 < u.length && !u[i + 1]) { n++; i++; } o.push(n); } } return b64(Uint8Array.from(o)); };
// The claim as one record: the books, the ground as it was dug, the water, the sluice and the pump. A save is this record, and so is what a miner who joins is sent.
function pack() {
  const dug = new Uint16Array(NV), fr = new Uint16Array(NV);
  for (let i = 0; i < NV; i++) { dug[i] = Math.min(65535, Math.round((orig[i] - base[i]) * 1000)); fr[i] = Math.min(65535, Math.round(frock[i] * 1000)); }
  return { seed: S.seed, season: S.season, cash: S.cash, loan: S.loan, up: S.up, fleet: S.fleet, spent: S.spent, land: S.land, offers: S.offers, flags: S.flags, deed: S.deed, stats: S.stats, tips: S.tips, dug: b64of(dug), fill: b64of(fill), frock: b64of(fr), fgold: b64of(fgold), wat: b64of(wat), sl: [SL.on, SL.x, SL.z, SL.yaw], pu: [PU.on, PU.x, PU.z, PU.yaw], belts: BELTS.map(b => [b.on, b.x, b.z, b.yaw]), pl: [PL.x, PL.z] };
}
function save(key = SAVE_KEY) { try { localStorage.setItem(key, JSON.stringify(pack())); } catch (e) { console.warn('save failed', e); } }
function unpack(d) {
  if (!d || !d.dug) return false;
  const dug = new Uint16Array(unb64(d.dug).buffer), fl = new Float32Array(unb64(d.fill).buffer), fr = new Uint16Array(unb64(d.frock).buffer), fg = new Float32Array(unb64(d.fgold).buffer);
  if (dug.length !== NV || fg.length !== NV) return false;
  Object.assign(S, { seed: d.seed, season: d.season, cash: d.cash, loan: d.loan || 0, flags: d.flags || [], deed: !!d.deed, stats: Object.assign(S.stats, d.stats), tips: d.tips || {}, land: d.land, offers: d.offers });
  { // the gear. A save from before machines were bought one at a time holds a tier for each kind of machine, and no count of what was paid.
    const up = d.up || {}, fleet = d.fleet || [['mini', 'ex', 'shovel'][up.dig - 2], ['truck', 'truck2'][up.haul - 2], ['dozer', 'dozer2', 'dozer3'][up.dozer - 1]];
    S.fleet = fleet.filter(MACH_OF).slice(0, FLEET_MAX); for (const c of CAT) S.up[c.k] = clamp(up[c.k] | 0, 0, c.tiers.length - 1);
    S.spent = +d.spent || S.fleet.reduce((a, id) => a + MACH_OF(id).c, 0) + CAT.reduce((a, c) => a + c.tiers.slice(1, S.up[c.k] + 1).reduce((b, t) => b + t.c, 0), 0);
  }
  genWorld();
  for (let i = 0; i < NV; i++) { base[i] = Math.max(rock[i], orig[i] - dug[i] / 1000); fill[i] = fl[i]; frock[i] = Math.min(fill[i], fr[i] / 1000); fgold[i] = fg[i]; setH(i); }
  if (d.wat) { const w = new Float32Array(unb64(d.wat).buffer); if (w.length === NV) { wat.set(w); wetBox(); } }
  if (d.sl) { [SL.on, SL.x, SL.z, SL.yaw] = d.sl; SITE = null; } if (d.pu) [PU.on, PU.x, PU.z, PU.yaw] = d.pu;
  BELTS.length = 0; for (const b of Array.isArray(d.belts) ? d.belts.slice(0, 4) : []) if (Array.isArray(b) && [b[1], b[2], b[3]].every(Number.isFinite)) BELTS.push(Object.assign(newBelt(), { on: !!b[0], x: b[1], z: b[2], yaw: b[3] }));
  if (d.pl) { [PL.x, PL.z] = d.pl; PL.set = true; }
  changed = glAll = true; box[0] = box[2] = 0; box[1] = NX; box[3] = NZ; // the whole map is new: flush() builds its collider again
  return true;
}
function load(key = SAVE_KEY) { try { return unpack(JSON.parse(localStorage.getItem(key))); } catch (e) { return false; } }
const hasSave = () => { try { return !!localStorage.getItem(SAVE_KEY); } catch (e) { return false; } };

// ---------- seasons, shop, screens
let shopOpen = null; // while the catalog is on the screen: the call that draws it again
function showModal(html) { shopOpen = null; const m = $('modal'); m.innerHTML = '<div class="sheet">' + html + '</div>'; m.classList.add('on'); }
function hideModal() { shopOpen = null; $('modal').classList.remove('on'); $('modal').style.background = ''; }
function startSeason() {
  G.sold += S.gold; S.gold = 0; S.tail = 0; S.t = SEASON_LEN; S.warned = 0;
  S.price = Math.round(OZ * (0.9 + mulberry(S.seed + S.season * 977)() * 0.25) / 10) * 10;
  // Winter settles the claim: loose dirt packs down where it lies. Machines and the miners stay where they stood.
  while (balls.length) packBall(0);
  for (let ix = 2; ix <= NX; ix++) for (let iz = 0, i = ix * VZ; iz <= NZ; iz++, i++) { const hd = WT[ix] - hgt[i] - wat[i]; if (hd > 0) addWater(ix, iz, hd); } // and ground water comes up to its level in every hole
  G.creek += HOP.g; G.creekV += HOP.v; HOP.v = HOP.g = HOP.r = 0; // a load still in the hopper at freeze-up is lost
  for (const b of BELTS) if (b.load.v > 0) { deposit(b.x, b.z, b.load.v, b.load.g, b.load.r / b.load.v); b.load = newLoad(); } // and what a belt held lies where its bin stands
  for (const p of PLAYERS) {
    turn(p); if (PL.veh) exitVeh();
    if (PL.load.v > 0) { deposit(PL.x, PL.z, PL.load.v, PL.load.g, PL.load.r / PL.load.v); PL.load = newLoad(); }
    if (!PL.set) { const c = camp(); PL.x = c.x + 1.2 * PL.n; PL.z = c.z; PL.set = true; } PL.y = groundAt(PL.x, PL.z); PL.vy = 0; PL.busy = 0; PL.placing = null;
  }
  turn(ME);
  if (!testing) save(); hideModal(); S.mode = 'play'; $('hud').hidden = false;
  toast('<b>Season ' + S.season + '.</b> ' + claim().n + '. Gold is at ' + money(S.price) + '/oz. Lease of <b>' + money(leaseFor(S.season)) + '</b> is due at freeze-up' + '.' + (S.loan > 0 ? ' The bank is owed ' + money(S.loan) + '.' : ''), 6000);
}
function endSeason() {
  S.mode = 'summary'; sfx('horn'); if (engine) engine.g.gain.value = 0;
  while (S.intN < 4) accrue();
  const lease = S.deed ? 0 : leaseFor(S.season), rev = S.gold * saleMult(), pay = loanDue(), int = S.int, net = rev - lease - pay;
  S.cash += net; S.loan -= pay; if (S.loan < 1) S.loan = 0; S.int = 0; S.intN = 0;
  let h = '<h2>Freeze-up — Season ' + S.season + '</h2><p class="sub">The creek is icing over. Time to settle up.</p><table class="ledger">';
  h += row('Gold recovered', ozs(S.gold));
  h += row('Gold price', money(S.price) + ' / oz');
  h += row('Sale', '<span class="pos">' + money(rev) + '</span>');
  if (pay > 0) h += row('The bank: ' + money(int) + ' interest and a tenth of the balance · ' + (S.loan > 0 ? money(S.loan) + ' still owed' : 'loan cleared'), '<span class="neg">' + money(-pay) + '</span>');
  h += S.deed ? row('Lease on the claim', 'none: deed held') : row('Lease on the claim', '<span class="neg">' + money(-lease) + '</span>');
  h += row('Season profit', '<span class="' + (net >= 0 ? 'pos' : 'neg') + '">' + money(net) + '</span>', 'tot');
  h += row('Cash in the bank', money(S.cash)) + '</table>';
  if (S.cash < 0) {
    S.mode = 'over'; try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
    h += '<p><b>You could not pay what you owe.</b> The claim goes back to the landowner. You lasted ' + S.season + ' season' + (S.season > 1 ? 's' : '') + ' and pulled ' + ozs(S.stats.career) + ' out of the ground.</p><div class="btns"><button class="btn" id="mA">Stake a new claim</button></div>';
    showModal(h); $('mA').onclick = () => location.reload();
    return;
  }
  h += '<p class="sub">' + (net > lease ? 'A fine season. Spend it wisely.' : net >= 0 ? 'You made the lease. Better ground and better gear will make the next one easier.' : 'A losing season, covered from savings. Find richer ground.') + '</p>';
  h += '<div class="btns"><button class="btn" id="mA">Open the supply catalog</button></div>';
  showModal(h); $('mA').onclick = () => { S.season++; openShop(true); };
}
// what the outfit fetches on the way out of the country: half of everything paid into the catalog
const gearValue = () => S.spent / 2;
const estate = () => S.cash - S.loan + (S.deed ? DEED : 0) + gearValue();
const bestScore = () => { try { return +localStorage.getItem(BEST_KEY) || 0; } catch (e) { return 0; } };
const row = (a, b, cls) => '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td>' + a + '</td><td>' + b + '</td></tr>';
function openShop(between) {
  if (!between) { if (S.mode !== 'play') return; S.mode = 'shop'; if (engine) engine.g.gain.value = 0; }
  let h = '<div class="row shophead"><div><h2>Supply Catalog</h2><p class="sub">' + (between ? 'Winter. ' + (S.deed ? 'No lease to make' : 'Next lease: ' + money(leaseFor(S.season)) + ', due at the end of season ' + S.season) + '.' : 'Delivered to the claim the moment you pay.') + '</p></div><div style="text-align:right"><span class="lbl" style="color:#6b5a3a">Cash</span><div class="big" style="font-size:30px">' + money(S.cash) + '</div></div></div>';
  const tag = (t, on) => '<span class="tag' + (on ? ' on' : '') + '">' + t + '</span>', sell = (key, c, off) => '<button class="btn" data-buy="' + key + '"' + (off || S.cash < c ? ' disabled' : '') + '>' + money(c) + '</button>';
  const item = (pic, name, right, desc, cls = '') => '<div class="item' + cls + '">' + pic + '<div><div class="row"><b>' + name + '</b>' + right + '</div><div class="sub">' + desc + '</div></div></div>';
  const full = S.fleet.length >= FLEET_MAX;
  for (const [sec, ...ks] of SHOP) {
    h += '<h3 class="sec">' + sec + '</h3><div class="grid">' + (full && KIND[ks[0]] ? '<div class="sub wide">The claim has room for ' + FLEET_MAX + ' machines, and it is full.</div>' : '');
    for (const k of ks) {
      if (k === 'land') { // the ground: a map of the valley, and a line for each parcel surveyed and for sale
        h += '<div class="card wide"><h3>Parcels</h3>' + landMap() + '<div class="sub">You hold <b>' + S.land.reduce((a, r) => a + lotInfo(r).area, 0).toLocaleString() + ' m²</b>, in green. The parcels in gold are surveyed and for sale. They lie along the lines of your ground on every side, and each one you buy has more surveyed beyond it. The square is the sluice and the dot is you. Walk out and prospect a parcel before you pay for it.</div><div class="items">'
          + S.offers.map(o => { const q = lotInfo(o); return item(landMap(o), 'Lot ' + o.n, sell('p:' + o.n, o.c), q.area + ' m² · ' + q.txt + '.' + (q.creek ? ' <i>The creek runs through it.</i>' : ''), ''); }).join('') + '</div></div>';
        continue;
      }
      if (KIND[k]) { // a kind of machine: every model of it, and how many of each stand on the claim
        h += '<div class="card"><h3>' + KIND[k].name + '</h3><div class="items">' + MACH.filter(m => m.kind === k).map(m => { const n = S.fleet.filter(id => id === m.id).length; return item(icon(k, m.tier), m.n, sell('m:' + m.id, m.c, full), (n ? '<div class="row">' + tag(n + ' on the claim', 1) + '<button class="btn ghost" data-buy="s:' + m.id + '">Sell ' + (n > 1 ? 'one ' : '') + money(m.c / 2) + '</button></div>' : '') + m.d); }).join('') + '</div></div>';
        continue;
      }
      // a line of gear: every step of it. The first is what the claim has to begin with.
      const cat = CAT.find(c => c.k === k), lv = S.up[k], locked = cat.req && !cat.req(), t0 = cat.tiers[0];
      h += '<div class="card"><h3>' + cat.name + '</h3><div class="sub">' + (t0.n === 'None' ? '' : '<b>' + t0.n + '.</b> ') + t0.d + '</div><div class="items">' + cat.tiers.slice(1).map((t, i) => { const n = i + 1;
        const over = cat.tiers.slice(lv + 1, n).map(q => q.n); // the steps a buyer of this one passes over: the price counts them
        return item(icon(k, n, n > lv && locked), t.n, n > lv ? sell(k + ':' + n, stepCost(cat, n), locked) : tag(n === lv ? 'Owned' : 'Have better', n === lv), n > lv && locked ? cat.reqMsg : t.d + (n > lv && over.length ? ' <i>The price counts the ' + over.join(' and the ') + '.</i>' : ''), n < lv ? ' past' : ''); }).join('') + '</div></div>';
    }
    h += '</div>';
  }
  h += '<h3 class="sec">Town</h3><div class="grid">';
  h += '<div class="card"><h3>The Deed</h3><div class="own">' + (S.deed ? 'The ground is yours' : 'Leased ground') + '</div><div class="sub">' + (S.deed ? 'No lease at freeze-up, ever again. The deed sells for what you paid when you retire.' : 'Own the claim and the lease stops for good. Land holds its price: the deed sells for what you paid when you retire.' + (S.loan > 0 ? ' The landowner will not sell while the bank holds a note on you.' : '')) + '</div>' + (S.deed ? '' : '<div class="next"><div class="row"><b>Title to the land</b><button class="btn" ' + (S.cash < DEED || S.loan > 0 ? 'disabled ' : '') + 'data-buy="deed">' + money(DEED) + '</button></div></div>') + '</div>';
  { const room = Math.max(0, creditFor(S.season) - S.loan), bor = Math.min(LOAN_STEP, room), rep = Math.min(LOAN_STEP, S.loan, Math.max(0, S.cash));
    h += '<div class="card"><h3>The Bank</h3><div class="own">' + (S.loan > 0 ? 'Owed ' + money(S.loan) : 'No debt') + '</div><div class="sub">Lends up to ' + money(creditFor(S.season)) + '. ' + LOAN_RATE * 100 + '% interest every 30 days. Due at freeze-up: that interest plus a tenth of the balance' + (S.loan > 0 ? ', ' + money(loanDue()) + ' so far' : '') + '.</div><div class="next"><div class="row"><b>Borrow</b><button class="btn" data-buy="borrow"' + (bor < 1 ? ' disabled' : '') + '>+' + money(bor || LOAN_STEP) + '</button></div>' + (S.loan > 0 ? '<div class="row" style="margin-top:6px"><b>Pay down</b><span><button class="btn" data-buy="repay"' + (rep < 1 ? ' disabled' : '') + '>' + money(rep || Math.min(LOAN_STEP, S.loan)) + '</button> <button class="btn" data-buy="repayall"' + (S.cash < S.loan ? ' disabled' : '') + '>All</button></span></div>' : '') + '</div></div>'; }
  { const e = estate(), can = e >= RETIRE;
    h += '<div class="card" style="background:#2b2115;color:#efe2c4"><h3 style="color:#f4c430">Retirement</h3><div class="own">Your outfit is worth ' + money(e) + '</div><div class="sub" style="color:#c9b78d">Cash, the deed, and your gear sold at half price, less the bank. Sell up with ' + money(RETIRE) + ' or better and you are done: every dollar past it is your score.</div><div class="next" style="border-color:#6b5a3a"><div class="row"><b>' + (can ? 'Score ' + money(e - RETIRE) : money(RETIRE - e) + ' short') + '</b>' + (between ? '<button class="btn" ' + (can && NET.role !== 'guest' ? 'style="background:#f4c430;color:#2b2115"' : 'disabled') + ' data-buy="retire">Retire</button>' : '') + '</div>' + (between ? '' : '<div class="sub" style="color:#c9b78d">Sell up in the winter catalog, after freeze-up.</div>') + '</div></div>'; }
  h += '</div><div class="btns"><button class="btn" id="mA"' + (between && NET.role === 'guest' ? ' disabled>The host starts the season' : '>' + (between ? 'Start season ' + S.season : 'Back to work')) + '</button></div>';
  const again = () => { const y = $('modal').firstChild.scrollTop; S.mode = between ? 'summary' : 'play'; openShop(between); $('modal').firstChild.scrollTop = y; };
  showModal(h); shopOpen = again;
  $('mA').onclick = () => { if (between) startSeason(); else { hideModal(); S.mode = 'play'; } };
  for (const b of $('modal').querySelectorAll('[data-buy]')) b.onclick = () => {
    const k = b.dataset.buy;
    if (k === 'retire') { if (b.dataset.sure) showRetire(); else { b.dataset.sure = 1; b.textContent = 'Sure? For good'; } return; }
    if (k.startsWith('s:') && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Sure? ' + b.textContent; return; }
    if (NET.role === 'guest') send({ t: 'buy', k }); else if (buy(k)) again(); // a guest asks the host, and its catalog draws again when the books come back
  };
}
// The valley as a picture, north up: held ground green, the parcels for sale gold. With no parcel named: the catalog's map, each offer with its number. With one named: a small picture of where it lies.
function landMap(hi) {
  const big = !hi, y = z => LZ - z, box = (r, fill, sw) => '<rect x="' + (r.x0 + 0.25) + '" y="' + (y(r.z1) + 0.25) + '" width="' + (r.x1 - r.x0 - 0.5) + '" height="' + (r.z1 - r.z0 - 0.5) + '" rx="0.5" fill="' + fill + '" stroke="#2b2115" stroke-width="' + sw + '"/>';
  let s = '<svg class="' + (big ? 'map' : 'ic') + '" viewBox="0 0 ' + LX + ' ' + LZ + '">', d = '';
  for (const r of S.land) s += box(r, '#8aa35a', 0.2);
  for (const o of big ? S.offers : [hi]) s += box(o, '#f7c948', big ? 0.35 : 0.8);
  for (let x = 0; x <= LX; x += 2) d += (x ? 'L' : 'M') + x + ' ' + y(creekZ(x)).toFixed(1);
  s += '<path d="' + d + '" fill="none" stroke="#3f7f8c" stroke-width="' + (big ? 1.4 : 2.4) + '" stroke-linecap="round" opacity=".85"/>';
  if (big) {
    for (const o of S.offers) { const f = Math.min(4, 0.55 * Math.min(o.x1 - o.x0, o.z1 - o.z0)); s += '<text x="' + (o.x0 + o.x1) / 2 + '" y="' + (y((o.z0 + o.z1) / 2) + f * 0.36) + '" text-anchor="middle" font-size="' + f + '" font-weight="700" fill="#2b2115">' + o.n + '</text>'; }
    if (SL.on) s += '<rect x="' + (SL.x - 1) + '" y="' + (y(SL.z) - 1) + '" width="2" height="2" fill="#2b2115"/>';
    s += '<circle cx="' + ME.x.toFixed(1) + '" cy="' + y(ME.z).toFixed(1) + '" r="1" fill="#b5412f" stroke="#efe2c4" stroke-width="0.3"/>';
  }
  return s + '</svg>';
}
// One purchase from the catalog, or one turn at the bank. False if the books do not allow it: a guest's catalog can be a moment behind them.
function buy(k) {
  if (k === 'borrow' || k === 'repay' || k === 'repayall') {
    const amt = k === 'borrow' ? Math.min(LOAN_STEP, creditFor(S.season) - S.loan) : -Math.min(k === 'repay' ? LOAN_STEP : S.loan, S.loan, S.cash);
    if (k === 'borrow' ? amt < 1 : amt > -0.005 || (k === 'repayall' && S.cash < S.loan)) return false;
    S.loan += amt; S.cash += amt; if (amt < 0) S.int = Math.max(0, S.int + amt); if (S.loan < 1) { S.cash -= S.loan; S.loan = 0; } sfx('buy'); return true;
  }
  if (k === 'deed') { if (S.deed || S.cash < DEED || S.loan > 0) return false; S.cash -= DEED; S.deed = true; sfx('nugget'); return true; }
  if (k.startsWith('m:')) { // a machine: one more on the claim
    const m = MACH_OF(k.slice(2)); if (!m || S.cash < m.c || S.fleet.length >= FLEET_MAX) return false;
    S.cash -= m.c; S.spent += m.c; S.fleet.push(m.id); sfx('buy'); applyUpgrades(); return true;
  }
  if (k.startsWith('s:')) { // a machine sold back, at half its price: what it counts for in the outfit anyway. What it carried stays on the claim.
    const m = MACH_OF(k.slice(2)), mine = m ? VEHS.filter(v => v.mid === m.id) : []; if (!mine.length) return false;
    const v = mine.find(q => !driverOf(q)) || mine[0]; for (const l of [v.load, v.bl && v.bl.load]) if (l && l.v > 0) deposit(v.x, v.z, l.v, l.g, l.r / l.v);
    removeVeh(v); S.fleet.splice(S.fleet.indexOf(m.id), 1); S.cash += m.c / 2; S.spent = Math.max(0, S.spent - m.c); sfx('buy'); return true;
  }
  if (k.startsWith('p:')) { // a parcel of ground, by its number: one of those surveyed and for sale
    const o = /^p:\d{1,4}$/.test(k) && S.offers.find(q => q.n === +k.slice(2)); if (!o || S.cash < o.c) return false;
    S.cash -= o.c; S.spent += o.c; S.offers = S.offers.filter(q => q !== o); S.land.push(o); stake(); sfx('buy'); return true;
  }
  const [ck, ns] = k.split(':'), n = +ns, cat = CAT.find(c => c.k === ck), t = cat && Number.isInteger(n) && n > S.up[ck] ? cat.tiers[n] : null; // a line of gear: any step above the one owned
  const c = t ? stepCost(cat, n) : 0; if (!t || S.cash < c || cat.req && !cat.req()) return false;
  S.cash -= c; S.spent += c; S.up[ck] = n; sfx('buy'); applyUpgrades(); return true;
}
function showRetire() {
  const e = estate(), score = Math.round(e - RETIRE), best = bestScore();
  S.mode = 'over'; sfx('nugget');
  try { localStorage.removeItem(SAVE_KEY); if (score > best) localStorage.setItem(BEST_KEY, score); } catch (err) {}
  let h = '<h1>Retired.</h1><p class="sub">' + S.season + ' season' + (S.season > 1 ? 's' : '') + ' on the creek and ' + ozs(S.stats.career) + ' of gold out of the ground.</p><table class="ledger">' + row('Cash in the bank', money(S.cash)) + row('The outfit, sold at half price', money(gearValue()));
  if (S.deed) h += row('The deed, sold', money(DEED));
  if (S.loan > 0) h += row('The bank, paid off', '<span class="neg">' + money(-S.loan) + '</span>');
  h += row('What you leave with', money(e)) + row('Enough to live on', '<span class="neg">' + money(-RETIRE) + '</span>') + row('Final score', money(score), 'tot') + '</table>';
  h += '<p class="sub">' + (score > best ? (best ? 'Your best yet. The old mark was ' + money(best) + '.' : 'That is the mark to beat.') : 'Your best is still ' + money(best) + '.') + '</p><div class="btns"><button class="btn" id="mA">Stake a new claim</button></div>';
  showModal(h); $('mA').onclick = () => location.reload();
}
const HELP = '<div class="keys">' + [
  ['W A S D', 'walk · in a machine W and S drive, A and D turn'], ['Mouse', 'aims the shovel, or the arm of a machine'], ['Left mouse', 'dig'], ['Right mouse', 'pour out what you carry · dump the bucket'],
  ['F', 'scoop up loose dirt'], ['Q', 'prospect the ground here'], ['E', 'pan at the water, get in or out of a machine'],
  ['Click in the truck', 'tip the bed'], ['In the dozer', 'left mouse drops the blade to cut, right raises it to spread · Q drops the ripper'], ['Q in the excavator', 'swap bucket and rock breaker'], ['F in the mini excavator', 'hold to lower the blade and push'], ['R', 'recover a stuck machine to firm ground'], ['H', 'empty-handed: hop between the sluice and your diggings'], ['T', 'move the sluice: wheel turns it, click sets it down'], ['P', 'move the pump, the same way'], ['V', 'set down or move a conveyor belt, the same way'], ['In the loader', 'left mouse lowers the bucket to scoop loose dirt, right lifts and tips it'], ['In the monitor', 'the nozzle follows the mouse, left mouse throws the jet'], ['In the dredge', 'left mouse runs the bucket ladder'], ['Z / X', 'turn the view'], ['C', 'see through ground that hides you, on or off'], ['Mouse wheel', 'zoom'], ['B', 'supply catalog'], ['Esc', 'this page · end the season early']].map(k => '<div><kbd>' + k[0] + '</kbd> ' + k[1] + '</div>').join('') + '</div>';
function showHelp() {
  if (S.mode !== 'play') return; S.mode = 'help'; if (engine) engine.g.gain.value = 0;
  showModal('<h2>How a season goes</h2><p><b>Prospect</b> to find rich ground. <b>Dig</b> it. <b>Haul</b> it to water. <b>Wash</b> it for gold, with a pan at the creek or in the hopper of a sluice. Cover the lease before freeze-up and spend the profit on bigger iron.</p>' + HELP + (NET.role ? '<p style="margin-top:14px"><b>Invite miners.</b> Up to four work one claim. Send the others this link: <input id="mL" readonly style="width:100%;font:13px ui-monospace,Menlo,monospace;padding:6px;margin-top:4px" value="' + joinLink() + '"></p>' : '') + (NET.role ? '' : '<p style="margin-top:14px"><b>Invite miners.</b> Up to four work one claim. Name the room, or leave it blank for a random one: <input id="mR" maxlength="32" placeholder="room name" style="width:16em;font:13px ui-monospace,Menlo,monospace;padding:6px"></p>') + '<div class="btns"><button class="btn" id="mA">Back to work</button><button class="btn ghost" id="mI">' + (NET.role ? 'Copy the join link' : 'Invite miners') + '</button>' + (NET.role === 'guest' ? '' : '<button class="btn ghost" id="mE">End the season now</button>') + '</div>');
  $('mA').onclick = () => { hideModal(); S.mode = 'play'; };
  $('mI').onclick = () => {
    if (!NET.role) { NET.room = roomName($('mR').value); netOpen(); hideModal(); S.mode = 'play'; return; } // this browser hosts from here on; the toast gives the link
    $('mL').select(); const ok = () => { $('mI').textContent = 'Copied'; }; // a page served over plain http on a LAN has no clipboard: the link stands selected to copy by hand
    const byHand = () => { try { if (document.execCommand('copy')) ok(); } catch (e) {} };
    if (navigator.clipboard) navigator.clipboard.writeText(joinLink()).then(ok, byHand); else byHand();
  };
  if ($('mE')) $('mE').onclick = () => { if ($('mE').dataset.sure) endSeason(); else { $('mE').dataset.sure = 1; $('mE').textContent = 'Sure? Whatever is unwashed stays unwashed'; } };
}
function showTitle() {
  const sv = hasSave();
  showModal('<p class="lbl" style="color:#8a6d2f">A gold mining season</p><h1>PAYSTREAK</h1><p style="font-size:16px;max-width:60ch">A tract of land is leased to you for the season. Find the gold, move the dirt, wash it out, and make the lease before the creek freezes. Whatever is left buys bigger iron for next year. Build the outfit up to <b>' + money(RETIRE) + '</b> and you can retire: every dollar past that is your score.' + (bestScore() ? ' Best so far: <b>' + money(bestScore()) + '</b>.' : '') + '</p>' + HELP + '<div class="btns">' + (sv ? '<button class="btn" id="mC">Continue</button><button class="btn ghost" id="mA">New claim</button>' : '<button class="btn" id="mA">Stake the claim</button>') + '</div>');
  $('modal').style.background = 'rgba(10,8,5,.22)'; // the title sits on the poster itself
  $('mA').onclick = () => { audioInit(); boot(false); };
  if (sv) $('mC').onclick = () => { audioInit(); boot(true); };
}
let booted = false;
function boot(cont) {
  if (booted) return; booted = true; if (QS.has('host')) netOpen();
  const fresh = !(cont && load());
  applyUpgrades(); if (fresh) showOffer(); else startSeason();
}
function showOffer() {
  const k = claim();
  showModal('<p class="lbl" style="color:#8a6d2f">Your claim</p><h2>' + k.n + '</h2><p class="sub">Word is ' + k.d + '.</p><p>You have a shovel, two buckets and a pan. Prospect first: know where the gold lies before you move dirt.</p><p>The bank in town lends against the claim, up to <b>' + money(creditFor(1)) + '</b>: enough for an excavator, a truck and a sluice box. Borrow any time in the catalog (<kbd>B</kbd>). It adds <b>' + LOAN_RATE * 100 + '%</b> every 30 days and wants a payment at freeze-up, so borrow against gold you have found, not gold you hope for.</p><p class="sub">Your stakes mark the Discovery Tract. The ground on every side of it is for sale by the parcel, each of its own size and its own ground, and more is surveyed as you buy outward. Walk out and prospect whenever you like, and buy the parcels worth having in the catalog when the easy ground runs thin.</p><div class="btns"><button class="btn" id="mA">Start season 1</button></div>');
  $('mA').onclick = () => startSeason();
}

// ---------- HUD

function coachText() {
  const v = PL.veh;
  if (PL.placing) return FIX[PL.placing.k].coach + ' · <b>mouse wheel</b> turns it · <b>left click</b> sets it down · <b>right click</b> leaves it where it was. ' + (PL.placing.st && PL.placing.st.why ? '<b>' + PL.placing.st.why + '</b>' : FIX[PL.placing.k].yes);
  { const p = lotAt(PL.x, PL.z); if (!v && !(p && held(p))) { // on ground that is not held: what it is, and what it would cost
      if (!p) return '<b>Open ground</b>, not surveyed yet. Parcels are surveyed along the lines of your ground: buy out toward here and this comes up for sale. <kbd>Q</kbd> prospects it.';
      const q = lotInfo(p); return '<b>Lot ' + p.n + '</b> is for sale: ' + q.area + ' m² of ' + q.plain + (q.creek ? ', with the creek through it' : '') + '. The catalog (<kbd>B</kbd>) asks <b>' + money(p.c) + '</b>. <kbd>Q</kbd> prospects it first.'; } }
  if (tailBuried && S.up.sluice) return '<b>The sluice tail is buried in tailings and the plant is choked</b>: it washes only as fast as the water cuts the heap away. Push the heap away with a dozer, a bucket or a shovel, or press <kbd>T</kbd> and set the sluice where its tail has more room.';
  if (S.up.sluice && SITE && !SITE.wet && HOP.v > 0) return '<b>The sluice has no water.</b> ' + SITE.why + ' Bring water to it by ditch or dam, or press <kbd>T</kbd> and set it down where there is some.';
  if (v && v.kind === 'ex' && S.time - v.wetT < 3) return '<b>Digging under water</b>: the bucket comes up half full' + (v.load.v >= v.cap * 0.5 - 1e-6 ? ', and it holds all it will. <b>Right click</b> dumps it.' : '.') + (S.up.pump ? ' Get out and press <kbd>P</kbd> to set the pump at the hole.' : ' A <b>Pump</b> empties the hole, or a ditch or a dam turns the water away.');
  if (v && v.kind === 'ex' && v.load.v >= v.cap - 1e-6) return '<b>Bucket full.</b> Swing it over ' + (owns('truck') ? 'the truck bed or ' : '') + (S.up.sluice ? 'the hopper' : 'a heap near the water') + ' and hold <b>right click</b> to dump.';
  if (v && v.kind === 'dozer') return 'The blade cuts and carries as you drive · hold <b>left click</b> to dig, <b>right click</b> to raise and spread, forward or backing · <kbd>W</kbd> <kbd>S</kbd> drive · <kbd>A</kbd> <kbd>D</kbd> turn' + (S.up.ripper ? ' · <kbd>Q</kbd> ripper ' + (v.rip ? 'up' : 'down') : '') + ' · <kbd>E</kbd> get out';
  if (v && v.kind === 'loader') return 'Hold <b>left click</b> to lower the bucket and drive into loose dirt · <b>right click</b> lifts it and tips it out: over a truck, a belt or the hopper · <kbd>W</kbd> <kbd>S</kbd> drive · <kbd>A</kbd> <kbd>D</kbd> steer · <kbd>E</kbd> get out · <kbd>R</kbd> recover to firm ground';
  if (v && v.kind === 'mon') return v.dry ? '<b>No water.</b> The suction hose reaches ' + MON.suck + ' metres. Drag the monitor to the creek, a pond or a flooded pit with <kbd>W</kbd> <kbd>S</kbd> <kbd>A</kbd> <kbd>D</kbd>.'
    : (!v.jet ? '' : v.went < 0 ? '<b>The mud is running into the bin.</b> ' : '<b>The mud drops ' + v.went.toFixed(0) + ' m down the run.</b> A ditch that falls all the way to the hopper takes it there. ') + 'The nozzle follows your <b>mouse</b> · hold <b>left click</b> to throw the jet · it cuts down to where its water runs off · <kbd>W</kbd> <kbd>S</kbd> <kbd>A</kbd> <kbd>D</kbd> drag it · <kbd>E</kbd> get out';
  if (v && v.kind === 'dredge') return (S.time - v.hard < 1 ? '<b>Hard ground.</b> The buckets only scrape frozen muck, hardpan and bedrock: slow going until they are through it. ' : v.blocked ? '<b>Aground at the bow.</b> Dig ahead and the water follows. ' : v.deep ? '<b>Nothing more in reach of the ladder.</b> Move on. ' : '') + 'Hold <b>left click</b> to run the buckets: they dig ahead of the bow, deeper the longer you stay · <kbd>W</kbd> <kbd>S</kbd> ahead and astern · <kbd>A</kbd> <kbd>D</kbd> swing the bow · tailings go off the stern · <kbd>E</kbd> step ashore';
  if (v && v.kind === 'truck') return '<kbd>W</kbd> <kbd>S</kbd> drive · <kbd>A</kbd> <kbd>D</kbd> steer · back up to the hopper and hold <b>click</b> to tip the bed · <kbd>E</kbd> get out · <kbd>R</kbd> recover to firm ground';
  if (v) return 'The arm follows your <b>mouse</b> · hold <b>left click</b> to dig, <b>right click</b> to dump · <kbd>W</kbd> <kbd>S</kbd> track · <kbd>A</kbd> <kbd>D</kbd> turn · <kbd>E</kbd> get out · <kbd>R</kbd> recover to firm ground' + (v.bl ? ' · hold <kbd>F</kbd> to lower the blade and push' : '') + (S.up.breaker ? ' · <kbd>Q</kbd> swaps bucket and breaker' : '');
  if (S.time - PL.flood < 4) return '<b>That ground is under water</b>, and a shovel cannot dig what it cannot see. Let the water out with a ditch to lower ground' + (S.up.pump ? ', or press <kbd>P</kbd> and set the pump at it.' : ', or buy a <b>Pump</b>.');
  if (S.up.pump && !PU.on) return 'Press <kbd>P</kbd> to set the pump down at a flooded hole.';
  const full = PL.load.v >= handCap() - 1e-6;
  if (S.season === 1 && S.stats.career <= 0) {
    if (!S.stats.samples) return 'Walk east up the valley (<kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd>) and press <kbd>Q</kbd> to pan a sample. You want <b>gold specks</b> and a high <b>$/ft</b>.';

    if (full) return PL.atWater ? 'Hold <kbd>E</kbd> to pan your dirt in the water.' : 'Buckets full. Carry them to the creek, stand at the water and hold <kbd>E</kbd> to pan.';
    if (S.stats.dug < 2) return 'Found some color? Aim with the mouse and hold <b>left click</b> to dig. Pay dirt goes in your buckets. Rich ground? <kbd>B</kbd>: the bank lends enough for an excavator and a truck.';
  }
  if (PL.atWater && PL.load.v > 0) return 'Hold <kbd>E</kbd> to pan what you carry.' + (S.up.sluice ? ' The hopper of the sluice takes it faster: pour it in with <b>right click</b>.' : '');
  if (full) return S.up.sluice ? 'Full load. Pour it into the hopper of the sluice with <b>right click</b>. Empty-handed, <kbd>H</kbd> hops you there and back.' : 'Full load. Carry it to water and hold <kbd>E</kbd> to pan it.';
  return '<b>Left click</b> dig · <b>right click</b> pour · <kbd>F</kbd> scoop loose dirt · <kbd>Q</kbd> prospect · <kbd>B</kbd> catalog ·' + (S.up.sluice ? ' <kbd>T</kbd> move the sluice ·' : '') + (S.up.pump ? ' <kbd>P</kbd> move the pump ·' : '') + (S.up.belt ? ' <kbd>V</kbd> move a belt ·' : '') + ' <kbd>Z</kbd> <kbd>X</kbd> turn the view';
}
function updateHud() {
  const lease = (S.deed ? 0 : leaseFor(S.season)) + loanDue(), val = S.gold * saleMult(), t = Math.max(0, S.t);
  $('hSeason').textContent = 'Season ' + S.season; $('hDay').textContent = 'Day ' + Math.min(120, 1 + Math.floor((1 - t / SEASON_LEN) * 120)) + ' of 120';
  $('bTime').style.width = (100 * (1 - t / SEASON_LEN)) + '%';
  $('hTime').textContent = Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0'); $('hTime').style.color = t < 60 ? '#e0604a' : '';
  $('hGold').textContent = ozs(S.gold); $('hGoldUsd').textContent = money(val); $('hPrice').textContent = money(S.price) + '/oz';
  $('bLease').style.width = Math.min(100, 100 * val / (lease || 1)) + '%'; $('bLease').style.background = val >= lease ? '#8fc45a' : '#ffd23f';
  $('hLease').textContent = !lease ? 'Deed held — no lease' : (S.loan > 0 ? (S.deed ? 'Bank ' : 'Lease + bank ') : 'Lease ') + (val >= lease ? 'covered ✓ ' : 'due ') + money(lease);
  $('hCash').textContent = money(S.cash); { const f = tailFill(); $('hTail').textContent = !S.up.sluice ? 'none: the pan makes none' : SITE && !SITE.wet ? 'NO WATER at the sluice' : tailBuried ? 'BURIED · plant choked' : 'heap ' + Math.round(f * 100) + '% of the way to the tail'; $('hTail').style.color = tailBuried ? '#e0604a' : ''; }

  const v = PL.veh, load = v ? v.load : PL.load, cap = v ? v.cap : handCap();
  $('hTool').textContent = v ? v.name : 'Shovel'; $('hLoadL').textContent = !v ? 'Buckets' : v.kind === 'ex' ? (v.tool ? 'Breaker' : 'Bucket') : ({ dozer: 'Blade', loader: 'Bucket', mon: 'Jet', dredge: 'On board' })[v.kind] || 'Bed';
  $('hLoad').textContent = v && v.kind === 'mon' ? (v.dry ? 'no water' : v.jet ? 'washing' : 'ready') : (load.v / YDV).toFixed(1) + ' / ' + Math.round(cap / YDV) + ' yd' + (v && v.bl && v.bl.load.v > 0 ? ' · blade ' + (v.bl.load.v / YDV).toFixed(1) : ''); $('bLoad').style.width = Math.min(100, 100 * load.v / cap) + '%';
  if (S.up.discover >= 1) { const on = Math.round(PL.det * 12), kids = $('det').children; for (let i = 0; i < 12; i++) kids[i].className = i < on && !v ? 'on' : ''; }
  const c = coachText(); if ($('coach').innerHTML !== c) $('coach').innerHTML = c;
  $('netL').textContent = NET.role === 'guest' ? 'ping ' + (NET.ping ?? '…') + ' ms · smoothing ' + Math.round(NET.lag) + ' ms · jitter ' + Math.round(NET.jit) + ' ms'
    : NET.guests ? PLAYERS.filter(p => p !== ME).map(p => 'guest ' + p.n + ': ping ' + (p.net?.[0] ?? '…') + ' ms · smoothing ' + (p.net?.[1] ?? '…') + ' ms').join('\n') : '';
}

// ---------- camera and cursor
const cam = { yaw: Math.PI * 0.75, yawT: Math.PI * 0.75, zoom: 11, t: [0, 0, 0], cut: true }, mouse = { x: 0, y: 0 }, FAR = 200;
let W = 1, H = 1;
function camBasis(yaw = cam.yaw) {
  const p = 0.6155, toCam = [Math.cos(yaw) * Math.cos(p), Math.sin(p), Math.sin(yaw) * Math.cos(p)], fw = scale(toCam, -1), r = norm(cross(fw, [0, 1, 0]));
  return { toCam, fw, r, up: cross(r, fw) };
}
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
  for (let t = 0; t < 220; t += 0.15) if (under(t)) { let a = t - 0.15, b = t; for (let k = 0; k < 8; k++) { const m = (a + b) / 2; if (under(m)) b = m; else a = m; } return { x: o[0] + B.fw[0] * b, z: o[2] + B.fw[2] * b }; }
  return null;
}

// ---------- one step of the world
let testing = false;
function tickFx() { // floaters rise and fade, specks fly and fall
  for (let k = floaters.length - 1; k >= 0; k--) { const f = floaters[k]; f.p[1] += 0.7 * DT; if ((f.life -= DT) <= 0) floaters.splice(k, 1); }
  for (let k = parts.length - 1; k >= 0; k--) { const p = parts[k]; p.v[1] -= p.g * DT; p.p = add(p.p, p.v, DT); if ((p.life -= DT) <= 0) parts.splice(k, 1); }
}
function tick() {
  S.time += DT; S.t -= DT; while (S.intN < Math.min(3, Math.floor((1 - S.t / SEASON_LEN) * 4))) accrue();
  if (!testing) inp.C = pick() || inp.C;
  NET.all = 0; for (const p of PLAYERS) { turn(p); if (!PL.veh) tickMiner(); else if (edge.e) exitVeh(); else if (edge.r) recover(PL.veh); }
  for (const v of VEHS) {
    const p = driverOf(v), driven = !!p; turn(p || ME); (v.float ? sail : drive)(v, driven ? inp.w - inp.s : 0, driven ? inp.d - inp.a : 0);
    KIND[v.kind].tick(v, driven);

    const F = frameOf(v); v.body.setNextKinematicTranslation({ x: v.x, y: v.y, z: v.z }); v.body.setNextKinematicRotation(quat(F.f, F.u, F.s));
  }
  turn(ME); NET.all = 1; // from here the claim itself speaks
  if (S.up.discover >= 3) tickSurvey(16);
  tickPlant(); tickBelts(); tickPump(); slump(); settle(); seep(); flow(); erode(); flush();
  const t0 = performance.now(); world.step(); stepMs += (performance.now() - t0 - stepMs) * 0.05;
  guard();
  tickFx();
  if (S.t <= 60 && !S.warned) { S.warned = 1; toast('<b>One minute to freeze-up.</b> Get your dirt washed. Done already? <kbd>Esc</kbd> ends the season early.', 7000); sfx('horn'); }
  for (const p of PLAYERS) for (const k in p.edge) delete p.edge[k];
  if (S.t <= 0) endSeason();
}

// ---------- rendering (WebGL2)
const cv = $('cv'), gl = cv.getContext('webgl2', { antialias: true });
// The sun: where it stands, and the shadow map both shaders read. Lit ground is warm, shade is cool.
const SUN = norm([-0.6, 0.75, 0.12]), /* low in the west, 45 degrees off every one of the four views, so shadows show in all of them */ SMAP = 2048, SHADE = ['uniform mat4 uSVP; uniform highp sampler2DShadow uShadow;', 'float shade(vec3 p, vec3 n) {', // how much sun reaches a point: nine taps of the shadow map around it
  '  vec3 c = (uSVP * vec4(p + n * 0.07, 1.)).xyz * 0.5 + 0.5; if (c.x < 0. || c.x > 1. || c.y < 0. || c.y > 1. || c.z > 1.) return 1.;',
  '  float s = 0.; for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) s += texture(uShadow, vec3(c.xy + vec2(x, y) * ' + (1.3 / 2048) + ', c.z - 0.0003)); return s / 9.; }',];
const TER_VS = ['#version 300 es', 'uniform mat4 uVP; uniform highp int uVZ; uniform float uCS;',
  'layout(location=0) in float aH; layout(location=1) in float aFill; layout(location=2) in float aOrig; layout(location=3) in float aG; layout(location=4) in float aB; layout(location=5) in float aF; layout(location=6) in float aKind; layout(location=7) in float aGold;',
  'out vec3 vP; out float vFill, vOrig, vG, vB, vF, vGold; flat out float vKind;',
  'void main() { int ix = gl_VertexID / uVZ, iz = gl_VertexID - ix * uVZ; vP = vec3(float(ix) * uCS, aH, float(iz) * uCS); vFill = aFill; vOrig = aOrig; vG = aG; vB = aB; vF = aF; vKind = aKind; vGold = aGold; gl_Position = uVP * vec4(vP, 1.); }'].join('\n');
const TER_FS = ['#version 300 es', 'precision highp float;', 'in vec3 vP; in float vFill, vOrig, vG, vB, vF, vGold; flat in float vKind; out vec4 o;',
  'uniform vec3 uFocus[2], uToCam; uniform float uCut, uCutR, uCS, uFall, uSnow; uniform lowp sampler2D uOwnT; uniform highp int uVZ, uVX; uniform sampler2D uH;', ...SHADE,
  'float gnd(vec2 p) { ivec2 g = clamp(ivec2(round(p / uCS)), ivec2(0), ivec2(uVX - 1, uVZ - 1)); return texelFetch(uH, ivec2(g.y, g.x), 0).r; }',
  'const float B[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);',
  'float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
  'float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1) * 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }',
  'float vn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec2 e = vec2(0., 1.);', // smooth noise, 0 to 1, one lump a unit
  '  return mix(mix(mix(h3(i), h3(i + e.yxx), f.x), mix(h3(i + e.xyx), h3(i + e.yyx), f.x), f.y), mix(mix(h3(i + e.xxy), h3(i + e.yxy), f.x), mix(h3(i + e.xyy), h3(i + e.yyy), f.x), f.y), f.z); }',
  'vec3 stones(vec2 p) { vec2 i = floor(p), f = fract(p); float d1 = 9., d2 = 9., id = 0.;', // x: how far to the middle of the nearest stone. y: how far to the seam around it. z: a number of its own
  '  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) { vec2 g = vec2(x, y), c = i + g, o = g + vec2(hash(c), hash(c + 31.7)) - f; float d = dot(o, o); if (d < d1) { d2 = d1; d1 = d; id = hash(c + 7.3); } else if (d < d2) d2 = d; }',
  '  return vec3(sqrt(d1), sqrt(d2) - sqrt(d1), id); }',
  'vec3 ground(float d, int k, vec3 n, float fine) {', // the look of each kind of ground, by depth under the first surface. fine: 1 where the view is close enough to show single stones
  '  vec3 p = vP, c, s; float n1 = vn(p * 0.8), n2 = 0.55 * vn(p * 4.) + 0.45 * vn(vec3(mat2(0.8, -0.6, 0.6, 0.8) * p.xz, p.y) * 7.3 + 3.), n3 = mix(0.5, vn(p * 17.), fine);', // n2 is two layers, one turned, so its lumps do not line up in squares
  '  float dw = d + (n1 - 0.5) * 0.16 + (n2 - 0.5) * 0.06;', // the beds do not lie ruler-straight
  '  vec2 uv = n.y > 0.5 ? p.xz : abs(n.x) > abs(n.z) ? p.zy : p.xy;', // stones are laid out flat on the ground and upright on a wall
  '  if (vFill * 10. + n2 > 1.) {', // loose fill: clods.
  '    s = stones(uv * 9.); c = mix(vec3(0.52, 0.39, 0.24), vec3(0.67, 0.53, 0.35), s.z);',
  '    return c * mix(1., (0.70 + 0.30 * smoothstep(0., 0.15, s.y)) * (1.08 - 0.22 * s.x), fine) * (0.92 + 0.16 * n1);',
  '  }',
  '  if (k == 5 && dw < 0.6) { s = stones(uv * 3.5); return mix(vec3(0.27, 0.29, 0.29), vec3(0.45, 0.44, 0.41), s.z) * (0.70 + 0.30 * smoothstep(0., 0.12, s.y)); }', // the bed of the creek: cobbles
  '  if (dw >= vB) {', // bedrock: beds that dip east, cut into blocks by joints. Darker and more massive lower down
  '    bool deep = dw >= vB + 0.75; s = stones(uv * (deep ? 1.1 : 2.2));',
  '    c = (deep ? vec3(0.25, 0.26, 0.31) : vec3(0.40, 0.38, 0.41)) * (0.88 + 0.2 * s.z) * (0.93 + 0.12 * sin((p.y * 4. + p.x * 0.9 + p.z * 0.5 + n1 * 2.) * 6.283));',
  '    return c * (1. - 0.3 * (1. - smoothstep(0., 0.04, s.y))) * (0.95 + 0.1 * n3);',
  '  }',
  '  if (k == 1 && dw < vF) {', // frozen muck: moss on top, then silt with lenses of clear ice
  '    if (d < 0.07) { c = mix(vec3(0.44, 0.50, 0.36), vec3(0.56, 0.58, 0.44), n1); return mix(c, vec3(0.66, 0.62, 0.50), 0.5 * smoothstep(0.55, 0.75, vn(p * 2.7 + 5.))) * (0.92 + 0.16 * n3); }',
  '    return mix(mix(vec3(0.44, 0.52, 0.59), vec3(0.56, 0.64, 0.70), n2), vec3(0.80, 0.88, 0.93), smoothstep(0.62, 0.72, vn(vec3(p.x * 2.2, p.y * 20., p.z * 2.2))));',
  '  }',
  '  if (k == 2 && dw >= vF) {', // reef quartz: crystal faces, rusty seams, smoky patches
  '    s = stones(uv * 3.); c = vec3(0.86, 0.84, 0.80) * (0.9 + 0.12 * s.z);',
  '    c = mix(c, vec3(0.62, 0.44, 0.30), 0.75 * (1. - smoothstep(0.015, 0.05, abs(vn(p * 2.4 + 3.) - 0.5))));',
  '    return mix(c, vec3(0.62, 0.63, 0.66), 0.5 * smoothstep(0.6, 0.8, n2));',
  '  }',
  '  if (d < 0.07) {', // grass: light and dark patches, dry tufts, blades. It turns in the fall
  '    s = stones(uv * 4.); c = mix(vec3(0.35, 0.45, 0.23), vec3(0.45, 0.52, 0.27), n1 * 0.65 + n2 * 0.35);',
  '    c = mix(c, vec3(0.56, 0.55, 0.30), 0.35 * smoothstep(0.55, 0.8, vn(p * 1.7 + 9.)));',
  '    c = mix(c, vec3(0.60, 0.47, 0.20) * (0.85 + 0.3 * n1), uFall);',
  '    c *= 1. - 0.16 * fine * step(0.45, s.z) * (1. - smoothstep(0.12, 0.34, s.x));', // tussocks
  '    return c * (0.86 + 0.28 * mix(0.5, vn(vec3(p.x * 30., p.z * 9., 1.)), fine));',
  '  }',
  '  if (dw < 0.5) {', // topsoil: clods, a stone here and there
  '    s = stones(uv * 6.); c = vec3(0.42, 0.30, 0.19) * (0.8 + 0.4 * n2);',
  '    if (s.z > 0.8) c = mix(c, vec3(0.58, 0.52, 0.44), fine * (1. - smoothstep(0.18, 0.24, s.x)));',
  '    return c * (0.94 + 0.12 * n3);',
  '  }',
  '  if (dw < vG) {', // gravel: tan, grey and rusty stones
  '    s = stones(uv * 9.); c = s.z < 0.4 ? vec3(0.62, 0.56, 0.45) : s.z < 0.75 ? vec3(0.50, 0.49, 0.47) : vec3(0.58, 0.44, 0.32);',
  '    return mix(vec3(0.56, 0.51, 0.43), c * (0.70 + 0.30 * smoothstep(0., 0.15, s.y)) * (1.1 - 0.25 * s.x), fine) * (0.92 + 0.16 * n1);',
  '  }',
  '  s = stones(uv * 12.); c = vec3(0.45, 0.27, 0.21) * (0.86 + 0.28 * vn(vec3(p.x * 1.3, p.y * 16., p.z * 1.3)));', // pay: red clay in thin beds, with small stones
  '  if (s.z > 0.6) c = mix(c, vec3(0.60, 0.42, 0.30), fine * (1. - smoothstep(0.2, 0.3, s.x)));',
  '  return c * (0.94 + 0.12 * n2);',
  '}',
  'void main() {',
  '  float a = 0.;',
  '  if (gl_FrontFacing) discard;', // the underside of the ground is never drawn
  '  for (int k = 0; k < 2; k++) {',
  '    vec3 v = vP - uFocus[k]; float al = dot(v, uToCam), perp = length(v - al * uToCam); if (al < 0.3 || v.y < 0.15 || perp > uCutR) continue;',
  '    for (int s = -2; s <= 2; s++) { float t = al + float(s) * 0.6; if (t < 0.2) continue; vec3 q = vP - uToCam * t; if (gnd(q.xz) < q.y - 0.3) { a = max(a, 1. - smoothstep(uCutR * 0.6, uCutR, perp)); break; } }',
  '  }',
  '  if (a * uCut * 0.86 > (B[(int(gl_FragCoord.x) & 3) + ((int(gl_FragCoord.y) & 3) << 2)] + 0.5) / 16.) discard;',
  '  vec3 n = normalize(cross(dFdx(vP), dFdy(vP))); if (n.y < 0.) n = -n;',
  '  float d = vOrig - vP.y; int k = int(vKind + 0.5);',
  '  float fine = 1. - smoothstep(0.03, 0.08, max(length(dFdx(vP)), length(dFdy(vP))));',
  '  vec3 c = ground(d, k, n, fine);',
  '  c = mix(c, vec3(0.90, 0.92, 0.95), uSnow * smoothstep(0.75, 0.95, n.y) * (0.4 + 0.45 * step(hash(floor(vP.xz * 3.)), uSnow)));', // snow settles on what lies flat
  '  { ivec2 g = clamp(ivec2(round(vP.xz / uCS)), ivec2(0), ivec2(uVX - 1, uVZ - 1)); float o = texelFetch(uOwnT, ivec2(g.y, g.x), 0).r; if (o < 0.9) c = mix(c, vec3(dot(c, vec3(0.33))), o > 0.4 ? 0.2 : 0.5) * (o > 0.4 ? 0.98 : 0.92); }', // ground past the stakes is grey, and less so where it is surveyed and for sale
  '  float ao = 0.;', // ambient occlusion: ground that stands higher close by shuts out the sky, so pits and the feet of banks are darker
  '  for (int i = 0; i < 6; i++) { vec2 dir = vec2(cos(float(i) * 1.0472 + 0.3), sin(float(i) * 1.0472 + 0.3)); ao += clamp((gnd(vP.xz + dir * 0.6) - vP.y) / 0.6, 0., 1.) + clamp((gnd(vP.xz + dir * 1.6) - vP.y) / 1.6, 0., 1.); }',
  '  c *= (vec3(0.42, 0.45, 0.53) + vec3(0.61, 0.58, 0.50) * max(0., dot(n, vec3(' + SUN + '))) * shade(vP, n)) * (1. - 0.5 * ao / 12.) * (1. - 0.05 * clamp(d, 0., 6.));',
  '  float gn = clamp(log2(1. + max(0., vGold - 1.5) / 6.), 0., 5.); vec2 cell = floor(vP.xz * 10.) + floor(vP.y * 10.) * 7.3;', // colour: gold specks in open ground, more of them the richer it is
  '  if (hash(cell + 3.7) < gn * 0.045) c = mix(vec3(1.0, 0.80, 0.22), vec3(1.0, 0.96, 0.72), step(4., gn) * step(0.5, hash(cell)));',
  '  o = vec4(c, 1.);',
  '}'].join('\n');
// uOut: above zero, the mesh is drawn swollen by that much along aO and in ink: with its front faces culled, that leaves an outline.
const INS_VS = ['#version 300 es', 'uniform mat4 uVP; uniform float uOut;', 'layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in mat4 aM; layout(location=6) in vec3 aC; layout(location=7) in vec3 aO;', 'out vec3 vN, vC, vW;',
  'void main() { vN = mat3(aM) * aN; vC = aC; vW = (aM * vec4(aP, 1.)).xyz; if (uOut > 0.) vW += normalize(mat3(aM) * aO) * uOut; gl_Position = uVP * vec4(vW, 1.); }'].join('\n');
const INS_FS = ['#version 300 es', 'precision highp float;', 'in vec3 vN, vC, vW; out vec4 o; uniform float uOut;', ...SHADE,
  'void main() { if (uOut > 0.) { o = vec4(0.09, 0.075, 0.07, 1.); return; } vec3 n = normalize(vN); o = vec4(vC * (vec3(0.42, 0.45, 0.53) + vec3(0.61, 0.58, 0.50) * max(0., dot(n, vec3(' + SUN + '))) * shade(vW, n)), 1.); }'].join('\n');
// Water: the grid again, drawn at the level of the water, kept only where that is above the ground.
const WAT_VS = ['#version 300 es', 'uniform mat4 uVP; uniform highp int uVZ; uniform float uCS;', 'layout(location=0) in float aH; layout(location=1) in float aS;', 'out vec3 vP; out float vD;',
  'void main() { int ix = gl_VertexID / uVZ, iz = gl_VertexID - ix * uVZ; vP = vec3(float(ix) * uCS, aS, float(iz) * uCS); vD = aS - aH; gl_Position = uVP * vec4(vP, 1.); }'].join('\n');
const WAT_FS = ['#version 300 es', 'precision highp float;', 'in vec3 vP; in float vD; out vec4 o; uniform float uT;', ...SHADE,
  'void main() {',
  '  if (vD < 0.004) discard;',
  '  vec3 c = mix(vec3(0.40, 0.62, 0.70), vec3(0.12, 0.29, 0.42), clamp(vD / 1.2, 0., 1.));', // pale in the shallows, dark where it is deep
  '  float rip = sin(vP.x * 7. + uT * 1.9 + sin(vP.z * 3. + uT)) * sin(vP.z * 9. - uT * 1.4 + sin(vP.x * 2.));',
  '  c += vec3(0.10) * smoothstep(0.75, 1., rip) + vec3(0.16) * (1. - smoothstep(0., 0.05, vD));', // glints, and a pale edge at the shore
  '  c *= vec3(0.46, 0.49, 0.56) + vec3(0.58, 0.55, 0.48) * ' + SUN[1].toFixed(3) + ' * shade(vP, vec3(0., 1., 0.));',
  '  o = vec4(c, clamp(0.5 + vD * 1.1, 0., 0.93));',
  '}'].join('\n');
const NO_FS = '#version 300 es\nprecision highp float;\nvoid main() {}'; // for the shadow map: depth only
function program(vs, fs) {
  const p = gl.createProgram();
  for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}
const U = (p, n) => gl.getUniformLocation(p, n);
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
  for (let i = 0; i < P.length; i += 9) { const a = P.slice(i, i + 3); let n = norm(cross(add(P.slice(i + 3, i + 6), a, -1), add(P.slice(i + 6, i + 9), a, -1))); if (dot(n, a) < 0) n = add([0, 0, 0], n, -1); Nn.push(...n, ...n, ...n); }
  return [P, Nn];
}
let terProg, insProg, shTer, shIns, shFB, shTex, terVao, terBuf, hTex, ownTex, cube, ball, watProg, watVao, watBuf; const TER = () => [hgt, fill, orig, dG, dB, dF, Float32Array.from(kind), gsurf]; /* what the ground's picture is drawn from: a number a grid point each */ const INST = 19, inst = new Float32Array(INST * 4096), binst = new Float32Array(INST * (MAX_BALLS + 64)); let nInst = 0;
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
    return { P, N, col: c ? c.slice(0, 3) : [0.8, 0.8, 0.8] };
  });
  return parts;
}
function loadModel(name) { // from a page opened as a file the browser refuses, and the boxes stay
  if (typeof XMLHttpRequest === 'undefined' || !MODEL_DIR) return;
  const x = new XMLHttpRequest(); x.open('GET', MODEL_DIR + name + '.glb'); x.responseType = 'arraybuffer'; x.onerror = () => {};
  x.onload = () => { try {
    const parts = parseGLB(x.response);
    for (const k in parts) for (const p of parts[k]) { // an outline wants one direction a corner, so the faces that meet there swell together: the mean of their normals
      const sum = new Map(), key = i => Math.round(p.P[i] * 500) + ',' + Math.round(p.P[i + 1] * 500) + ',' + Math.round(p.P[i + 2] * 500), O = [];
      for (let i = 0; i < p.P.length; i += 3) { const s = sum.get(key(i)) || sum.set(key(i), [0, 0, 0]).get(key(i)); s[0] += p.N[i]; s[1] += p.N[i + 1]; s[2] += p.N[i + 2]; }
      for (let i = 0; i < p.P.length; i += 3) O.push(...norm(sum.get(key(i))));
      p.mesh = instMesh([p.P, p.N, O]);
    }
    MODELS[name] = parts; } catch (e) { console.warn('model ' + name + ': ' + e.message); } };
  try { x.send(); } catch (e) {}
}
// One part of a model, its origin at o and its axes along X, Y and Z, scaled along each.
function drawPart(part, o, X, Y, Z, sx, sy = sx, sz = sx) {
  for (const p of part || []) { if (partQ.length >= 512) return; partData.set([X[0] * sx, X[1] * sx, X[2] * sx, 0, Y[0] * sy, Y[1] * sy, Y[2] * sy, 0, Z[0] * sz, Z[1] * sz, Z[2] * sz, 0, o[0], o[1], o[2], 1, p.col[0], p.col[1], p.col[2]], partQ.length * INST); partQ.push(p.mesh); }
}
const OUTLINE_CULL = 0x0404; // gl.FRONT
function drawParts() { for (let k = 0; k < partQ.length; k++) drawInst(partQ[k], partData.subarray(k * INST, k * INST + INST), 1); }
function drawInst(m, data, count) { if (!count) return; gl.bindVertexArray(m.vao); gl.bindBuffer(gl.ARRAY_BUFFER, m.buf); gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * INST), gl.DYNAMIC_DRAW); gl.drawArraysInstanced(gl.TRIANGLES, 0, m.n, count); }
function initGL() {
  terProg = program(TER_VS, TER_FS); insProg = program(INS_VS, INS_FS); cube = instMesh(cubeMesh()); ball = instMesh(rockMesh());
  terVao = gl.createVertexArray(); gl.bindVertexArray(terVao);
  const attr = (loc, data, usage) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, usage); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 1, gl.FLOAT, false, 0, 0); return b; };
  terBuf = TER().map((a, k) => attr(k, a, gl.DYNAMIC_DRAW));
  const idx = new Uint32Array(NX * NZ * 6); let k = 0;
  for (let ix = 0; ix < NX; ix++) for (let iz = 0; iz < NZ; iz++) { const a = vi(ix, iz), b = a + VZ, c = a + 1, d = b + 1; idx[k++] = a; idx[k++] = b; idx[k++] = c; idx[k++] = b; idx[k++] = d; idx[k++] = c; } // the same split as groundAt
  const idxBuf = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  watProg = program(WAT_VS, WAT_FS); watVao = gl.createVertexArray(); gl.bindVertexArray(watVao); // the water: the same grid and the same ground heights, and the level of the water
  gl.bindBuffer(gl.ARRAY_BUFFER, terBuf[0]); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 1, gl.FLOAT, false, 0, 0); watBuf = attr(1, wsurf, gl.DYNAMIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf); gl.bindVertexArray(terVao);
  hTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, hTex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R32F, VZ, VX); // the heights again, for the cutaway: texel (iz, ix)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.enable(gl.DEPTH_TEST); gl.clearColor(0.105, 0.137, 0.188, 1);
  // the shadow map: the scene's depth as the sun sees it, compared in the shaders
  shTer = program(TER_VS, NO_FS); shIns = program(INS_VS, NO_FS);
  ownTex = gl.createTexture(); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, ownTex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, VZ, VX); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.activeTexture(gl.TEXTURE0); ownDirty = true; // whose ground it is, a texel a grid point, on unit 2
  shTex = gl.createTexture(); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, shTex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SMAP, SMAP);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); gl.activeTexture(gl.TEXTURE0);
  shFB = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, shFB); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shTex, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}
// One box: centre c, axes X Y Z, half sizes, colour.
function boxAt(c, X, Y, Z, hx, hy, hz, col) { inst.set([X[0] * hx, X[1] * hx, X[2] * hx, 0, Y[0] * hy, Y[1] * hy, Y[2] * hy, 0, Z[0] * hz, Z[1] * hz, Z[2] * hz, 0, c[0], c[1], c[2], 1, col[0], col[1], col[2]], nInst++ * INST); }
const YEL = [0.89, 0.66, 0.11], YEL2 = [0.78, 0.55, 0.08], DARK = [0.16, 0.17, 0.2], STEEL = [0.36, 0.38, 0.42], GLASS = [0.5, 0.72, 0.84], DIRT = [0.47, 0.34, 0.2], WOOD = [0.5, 0.36, 0.2], UPV = [0, 1, 0], XV = [1, 0, 0], ZV = [0, 0, 1];
const PANTS = [0.2, 0.25, 0.4], SHIRT = [0.72, 0.2, 0.16], TINT = [SHIRT, [0.2, 0.45, 0.78], [0.86, 0.66, 0.14], [0.3, 0.62, 0.36]], SKIN = [0.87, 0.68, 0.52], HAT = [0.36, 0.26, 0.15], SPARK = [1, 0.92, 0.66], GOLDC = [1, 0.82, 0.25], WATERC = [0.62, 0.82, 0.91];
const DIRTS = [[0.47, 0.34, 0.2], [0.41, 0.29, 0.18], [0.53, 0.4, 0.25]], ROCKS = [[0.5, 0.5, 0.52], [0.43, 0.43, 0.46], [0.57, 0.56, 0.56]];
const flat = (c, hx, hy, hz, col) => boxAt(c, XV, UPV, ZV, hx, hy, hz, col);
function beam(a, b, th, col, sd) { // a bar from a to b. sd: a direction square to it
  const X = norm(add(b, a, -1)); sd = sd || norm(cross(X, Math.abs(X[1]) > 0.95 ? XV : UPV));
  boxAt(scale(add(a, b), 0.5), X, cross(sd, X), sd, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2 + th * 0.5, th, th * 0.8, col);
}
// The miner from the model: legs that stride and kneel, arms that reach for what they hold, two buckets and a spade.
function drawMinerModel(M, f, sd, at, k) {
  const gait = PL.gait = lerp(PL.gait, PL.walk !== PL.gaitW ? 1 : 0, 0.2); PL.gaitW = PL.walk; // gaitW: the walk phase last drawn. gait: how far into a stride the legs swing, which comes to rest when the miner stands
  const hip = 0.5 + k, sw = k < 0 ? Math.acos(clamp(hip / 0.5, 0, 1)) : Math.sin(PL.walk) * 0.55 * gait; // kneeling: one foot forward, one back
  for (const b of [-1, 1]) { const a = b * sw; drawPart(M.leg, at(0, hip, b * 0.1), add(scale(f, Math.cos(a)), UPV, Math.sin(a)), add(scale(UPV, Math.cos(a)), f, -Math.sin(a)), sd, 1); }
  drawPart(M.body, at(0, k, 0), f, UPV, sd, 1);
  const arm = (b, to) => { const sh = at(0, 0.96 + k, b * 0.26), Y = norm(add(sh, to, -1)), X = norm(cross(Y, sd)); drawPart(M.arm, sh, X, Y, cross(X, Y), 1); };
  const q = PL.load.v / handCap(), dirt = PL.load.r > PL.load.v * 0.5 ? ROCKS[0] : DIRT, swing = PL.swing > 0;
  for (const b of [-1, 1]) { drawPart(M.bucket, at(0.05, 0.24, b * 0.34), f, UPV, sd, 1); if (q > 0.01) boxAt(at(0.05, 0.47 + 0.03 * q, b * 0.34), f, UPV, sd, 0.07, 0.02 + 0.03 * q, 0.07, dirt); }
  // the spade: at rest held at the side; swung, it reaches for the aim point
  const hand = at(0.3, 0.62 + k, 0.3), w = 1 - PL.swing * 0.5;
  const tip = swing ? [lerp(hand[0], PL.aim.x, w), groundAt(PL.aim.x, PL.aim.z) + PL.swing * 0.7, lerp(hand[2], PL.aim.z, w)] : at(0.62, 0.12 + k * 0.4, 0.34);
  const X = norm(add(tip, hand, -1)), Z = norm(cross(X, UPV)), Y = cross(Z, X), len = Math.hypot(tip[0] - hand[0], tip[1] - hand[1], tip[2] - hand[2]);
  drawPart(M.handle, hand, X, Y, Z, len, 1, 1); drawPart(M.spade, tip, X, Y, Z, 1);
  arm(-1, at(0.05, 0.54, -0.34));
  arm(1, hand);
}
function drawMiner() {
  const c = Math.cos(PL.face), s = Math.sin(PL.face), f = [c, 0, s], sd = [-s, 0, c], at = (a, h, b) => [PL.x + c * a - s * b, PL.y + h, PL.z + s * a + c * b], bx = (p, hx, hy, hz, col) => boxAt(p, f, UPV, sd, hx, hy, hz, col);
  const st = Math.sin(PL.walk) * 0.16, k = PL.panning ? -0.22 : PL.busy > 0 ? -0.12 : 0, q = PL.load.v / handCap(); // kneels to pan and to sample
  if (MODELS.miner) drawMinerModel(MODELS.miner, f, sd, at, k); else {
  bx(at(st, 0.24, -0.1), 0.07, 0.24, 0.07, PANTS); bx(at(-st, 0.24, 0.1), 0.07, 0.24, 0.07, PANTS);
  bx(at(0, 0.74 + k, 0), 0.12, 0.27, 0.2, TINT[PL.n % 4]); bx(at(0, 1.13 + k, 0), 0.11, 0.11, 0.11, SKIN); bx(at(0, 1.26 + k, 0), 0.2, 0.02, 0.2, HAT); bx(at(0, 1.32 + k, 0), 0.12, 0.06, 0.12, HAT);
  // the load: two buckets
  const dirt = PL.load.r > PL.load.v * 0.5 ? ROCKS[0] : DIRT;
  for (const b of [-1, 1]) { bx(at(0.05, 0.4, b * 0.34), 0.1, 0.12, 0.1, STEEL); if (q > 0.01) bx(at(0.05, 0.5 + 0.04 * q, b * 0.34), 0.08, 0.03 + 0.03 * q, 0.08, dirt); }
  // the shovel, swung at the aim point
  const hand = at(0.2, 0.85 + k, 0.18), w = 1 - PL.swing * 0.5, tip = PL.swing > 0 ? [lerp(hand[0], PL.aim.x, w), groundAt(PL.aim.x, PL.aim.z) + PL.swing * 0.7, lerp(hand[2], PL.aim.z, w)] : at(0.55, 0.2, 0.3);
  beam(hand, tip, 0.025, WOOD); boxAt(tip, f, UPV, sd, 0.08, 0.02, 0.07, STEEL);
  }
  if (PL.veh || PL.busy > 0) return;
  for (let a = 0; a < 8; a++) { const x = PL.aim.x + Math.cos(a * Math.PI / 4) * handRad(), z = PL.aim.z + Math.sin(a * Math.PI / 4) * handRad(); flat([x, groundAt(x, z) + 0.03, z], 0.03, 0.02, 0.03, inp.dig ? (q >= 1 ? [0.9, 0.25, 0.2] : [1, 0.6, 0.15]) : inp.dump ? [0.4, 0.75, 1] : [0.95, 0.95, 0.9]); }
}
// World point to screen point, for words drawn over the picture.
function toScreen(p) { const B = camBasis(), d = add(p, cam.t, -1); return [(dot(d, B.r) / (cam.zoom * W / H) * 0.5 + 0.5) * W, (0.5 - dot(d, B.up) / cam.zoom * 0.5) * H]; }
const snowK = () => clamp((75 - S.t) / 60, 0, 1); // snow in the air and on the ground through the last 75 seconds
function drawOverlay(dpr) {
  const c = $('ov'); if (c.width !== cv.width || c.height !== cv.height) { c.width = cv.width; c.height = cv.height; }
  const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); g.textAlign = 'center'; g.lineJoin = 'round';
  const text = (p, s, col, size, a = 1) => { const [x, y] = toScreen(p); g.globalAlpha = a; g.font = '600 ' + size + 'px ui-monospace, Menlo, monospace'; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.75)'; g.strokeText(s, x, y); g.fillStyle = col; g.fillText(s, x, y); };
  if (S.up.discover >= 3) for (let n = 0; n < SVN; n++) { // the survey's map: depth in feet wherever there is good pay, larger where it is rich
    if (SV[n * 2] <= 15) continue; const x = ((n / SVZ) | 0) * 2, z = n % SVZ * 2, p = [x, hgt[vi(x * 4, z * 4)] + 0.1, z], [sx, sy] = toScreen(p);
    if (sx > 0 && sy > 0 && sx < W && sy < H) text(p, String(Math.round(SV[n * 2 + 1] * 3.28)), flagCol(SV[n * 2]), SV[n * 2] > 60 ? 13 : 10, 0.85);
  }
  for (const f of S.flags) text([f.x, groundAt(f.x, f.z) + 1.55, f.z], '$' + f.v.toFixed(f.v < 10 ? 1 : 0) + '/ft' + (f.d ? ' @' + Math.round(f.d * 3.28) + 'ft' : ''), flagCol(f.v), 11);
  for (const f of floaters) text(f.p, f.text, f.col, f.size, Math.min(1, f.life * 2));
  if (S.up.sluice && SITE && S.mode === 'play') { const T = SITE.T, s = SL.setT > 0 ? 'setting up…' : !SITE.wet ? 'NO WATER' : tailBuried ? 'BURIED: clear the heap, or move the sluice (T)' : ''; if (s) text([T[0], T[1] + 1.2, T[2]], s, '#e0604a', 13); }
  if (PL.placing && PL.placing.st) text([PL.placing.st.x, PL.placing.st.hy + 2.2, PL.placing.st.z], PL.placing.st.why || 'click to set the ' + FIX[PL.placing.k].name + ' here', PL.placing.st.ok ? '#8fc45a' : '#e0604a', 13);
  if (S.mode === 'play' && !PL.veh) { // what E would do here
    const near = nearVeh(), s = PL.busy > 0 ? 'panning a sample…' : near ? 'E — climb in' : PL.atWater && !PL.panning && PL.load.v > 0 ? 'hold E — pan' : '';
    if (s) text([PL.x, PL.y + 1.75, PL.z], s, '#f3ead7', 13);
  }
  g.globalAlpha = 0.8; g.fillStyle = '#fff';
  for (let n = 0, N = 160 * snowK(); n < N; n++) { const t = S.time * (40 + n % 7 * 9) + n * 97.3, sz = 2 + n % 3; g.fillRect((n * 151.7 + Math.sin(S.time * 0.6 + n) * 24 + t * 0.25) % W, t % H, sz, sz); }
  g.globalAlpha = 1;
}
function drawTruck(v) {
  const { P, f, u, s } = frameOf(v), k = v.s, at = (a, b, c) => add(add(add(P, f, a * k), u, b * k), s, c * k), bx = (c, hx, hy, hz, col) => boxAt(c, f, u, s, hx * k, hy * k, hz * k, col);
  const M = MODELS.truck;
  if (M) drawPart(M.chassis, P, f, u, s, k);
  else {
    for (const a of [-1.6, -0.6, 1.5]) for (const sd of [-1, 1]) bx(at(a, 0.35, sd * 0.85), 0.36, 0.35, 0.16, DARK);
    bx(at(0, 0.62, 0), 2.3, 0.1, 0.75, STEEL); bx(at(1.6, 1.25, 0), 0.6, 0.55, 0.85, YEL); bx(at(2.22, 1.45, 0), 0.02, 0.25, 0.7, GLASS);
  }
  // the bed tips about its rear edge
  const a = v.tip * 0.75, X = add(scale(f, Math.cos(a)), u, Math.sin(a)), Y = add(scale(u, Math.cos(a)), f, -Math.sin(a)), piv = at(-2.2, 0.75, 0), bat = (p, q, r = 0) => add(add(add(piv, X, p * k), Y, q * k), s, r * k), bb = (c, hx, hy, hz, col) => boxAt(c, X, Y, s, hx * k, hy * k, hz * k, col);
  if (M) drawPart(M.bed, piv, X, Y, s, k);
  else { bb(bat(1.55, 0.05), 1.6, 0.06, 0.98, YEL2); bb(bat(1.55, 0.5, -0.95), 1.6, 0.42, 0.05, YEL2); bb(bat(1.55, 0.5, 0.95), 1.6, 0.42, 0.05, YEL2); bb(bat(3.12, 0.55), 0.05, 0.48, 0.98, YEL2); }
  const q = v.load.v / v.cap; if (q > 0.01) bb(bat(M ? 1.7 : 1.55, 0.14 + 0.36 * q), M ? 1.36 : 1.5, 0.36 * q + 0.01, 0.88, v.load.r > v.load.v * 0.5 ? ROCKS[0] : DIRT);
}
// The sluice as st says it stands. tint: a ghost of it in that colour, for choosing its place.
function drawPlant(st = SITE, tint) {
  if (!st) return;
  const big = st.big, D = [st.c, 0, st.s], Zs = [-st.s, 0, st.c], live = !tint && washing, ink = c => tint ? c.map((v, k) => lerp(v, tint[k], 0.65)) : c, plank = ink([0.42, 0.31, 0.19]);
  const hp = (a, y, b) => [st.x + D[0] * a + Zs[0] * b, st.hy + y, st.z + D[2] * a + Zs[2] * b]; // a point by the hopper: a along the trough, y up, b across
  // the hopper: a low bin of planks, and the dirt in it
  boxAt(hp(-HOP_R, 0.3, 0), D, UPV, Zs, 0.08, 0.6, HOP_R, plank); boxAt(hp(0, 0.3, -HOP_R), D, UPV, Zs, HOP_R, 0.6, 0.08, plank); boxAt(hp(0, 0.3, HOP_R), D, UPV, Zs, HOP_R, 0.6, 0.08, plank); boxAt(hp(HOP_R, 0.05, 0), D, UPV, Zs, 0.08, 0.35, HOP_R, plank);
  const hh = HOP.v / HOP_AREA; if (!tint && hh > 0.004) boxAt(hp(0, hh / 2 + 0.02, 0), D, UPV, Zs, HOP_R - 0.1, hh / 2 + 0.02, HOP_R - 0.1, HOP.r > HOP.v * 0.5 ? ROCKS[0] : DIRT);
  // feed rolls at the throat, and the jaw crusher over them
  const A = st.A, B = st.B, T = st.T, ra = live ? S.time * 5 : 0, jig = live && !S.up.crush && HOP.r > HOP.v * 0.3 ? Math.sin(S.time * 40) * 0.02 : 0, ry = A[1] - st.hy + 0.3;
  for (const sg of [-1, 1]) { const a = ra * sg, ca = Math.cos(a), sa = Math.sin(a); boxAt(hp(HOP_R + 0.35 + sg * 0.24 + jig, ry, 0), [D[0] * ca, sa, D[2] * ca], [-D[0] * sa, ca, -D[2] * sa], Zs, 0.2, 0.2, 0.7, ink(sg < 0 ? DARK : STEEL)); }
  boxAt(hp(HOP_R + 0.35, ry / 2 - 0.15, 0), D, UPV, Zs, 0.55, Math.max(0.1, ry / 2 - 0.1), 0.8, ink(STEEL));
  if (S.up.crush && !tint) { boxAt(hp(HOP_R - 0.6, ry + 1.2, 0), D, UPV, Zs, 0.5, 0.3, 0.9, YEL); boxAt(hp(HOP_R - 0.6 + (live ? Math.sin(S.time * 14) * 0.06 : 0), ry + 0.8, 0), D, UPV, Zs, 0.3, 0.14, 0.7, DARK); }
  // the trough runs out on trestles; a wash plant ends in a stacker belt, and a hose runs from its pump to the water
  const X = norm(add(B, A, -1)), Y = cross(Zs, X), L = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]) / 2, mid = scale(add(A, B), 0.5);
  // (s, h, z): a point s along the trough from its head, h above its floor, z off its middle line
  const on = (s, h, z = 0) => [A[0] + X[0] * s + Y[0] * h + Zs[0] * z, A[1] + X[1] * s + Y[1] * h, A[2] + X[2] * s + Y[2] * h + Zs[2] * z], rnd = n => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };
  boxAt(mid, X, Y, Zs, L, 0.05, 0.6, plank); for (const sg of [-1, 1]) boxAt(on(L, 0.12, sg * 0.6), X, Y, Zs, L, 0.14, 0.04, plank);
  if (st.lv >= 3) { // a trommel: a drum of screen that turns over the head of the trough, and the chute its rock rolls out of
    const a = live ? S.time * 2.5 : 0.4; for (const q of [0, Math.PI / 4]) { const ca = Math.cos(a + q), sa = Math.sin(a + q); boxAt(on(1.5, 0.95), X, add(scale(Y, ca), Zs, sa), add(scale(Zs, ca), Y, -sa), 1.3, 0.55, 0.55, ink(q ? STEEL : [0.45, 0.33, 0.2])); }
    for (const s of [0.15, 2.85]) boxAt(on(s, 0.95), X, Y, Zs, 0.06, 0.75, 0.75, ink(YEL));
    beam(on(2.6, 0.5), [st.R[0], groundAt(st.R[0], st.R[1]) + 0.3, st.R[1]], 0.12, ink(DARK));
  }
  for (let t = 0.08; t < 1; t += 0.16) { const p = add(A, add(B, A, -1), t), g = groundAt(p[0], p[2]); if (p[1] - g > 0.15) boxAt([p[0], (p[1] + g) / 2 - 0.05, p[2]], D, UPV, Zs, 0.07, (p[1] - g) / 2, 0.5, plank); }
  if (big) { beam(add(B, UPV, -0.1), [T[0], T[1] + 0.1, T[2]], 0.07, ink(DARK), Zs); for (const sg of [-0.4, 0.4]) beam(add(B, UPV, -0.1), [T[0] + Zs[0] * sg, T[1] + 0.1, T[2] + Zs[2] * sg], 0.05, ink(STEEL), Zs); const tp = add(T, D, -1.2), g = groundAt(tp[0], tp[2]); boxAt([tp[0], (T[1] + g) / 2 - 0.3, tp[2]], D, UPV, Zs, 0.08, Math.max(0.05, (T[1] - g) / 2 - 0.3), 0.45, ink(STEEL));
    if (st.wi >= 0) beam(hp(HOP_R + 0.35, 0.3, -1), [((st.wi / VZ) | 0) * CS, st.wl, (st.wi % VZ) * CS], 0.05, ink(DARK), UPV); }
  if (tint) return;
  // the water: muddy at the head where the dirt comes in, clear by the tail. None, and the trough is dry wood.
  if (live) for (let k = 0; k < 8; k++) { const q = Math.sqrt(k / 7); boxAt(on((k + 0.5) * L / 4, 0.07), X, Y, Zs, L / 8, 0.02, 0.56, [lerp(0.50, 0.45, q), lerp(0.40, 0.68, q), lerp(0.27, 0.82, q)]); }
  else if (st.wet) boxAt(add(mid, Y, 0.07), X, Y, Zs, L, 0.02, 0.56, [0.33, 0.5, 0.62]);
  const RIF = 0.4, nR = Math.floor((2 * L - 0.6) / RIF); for (let r = 0; r < nR; r++) boxAt(on(0.5 + r * RIF, 0.09), X, Y, Zs, 0.025, 0.045, 0.56, [0.27, 0.2, 0.13]); // riffles
  // Gold lies behind the riffles all season, most of it near the head: one flake for the square root of every dollar in the poke. It is in the poke already; this is its picture.
  for (let n = 0, N = Math.min(160, Math.sqrt(S.gold) | 0); n < N; n++) { const u = rnd(n + 0.3), r = (nR * u * u) | 0; boxAt(on(0.56 + r * RIF + 0.14 * rnd(n + 0.6), 0.1 + 0.015 * rnd(n + 0.9), (rnd(n + 0.1) - 0.5) * 1.04), X, Y, Zs, 0.035, 0.012, 0.03, (n * 7 + ((S.time * 4) | 0)) % 29 ? GOLDC : SPARK); }
  if (live) {
    const sp = big ? 0.5 : 0.3, g = groundAt(T[0], T[2]), gb = Math.max(groundAt(B[0], B[2]), hgt[nearI(B[0], B[2])] + wat[nearI(B[0], B[2])]);
    for (let n = 0; n < 14; n++) { const s = (S.time * sp + n / 14) % 1 * 2 * L; boxAt(on(s, 0.14 + 0.03 * Math.abs(Math.cos((s - 0.5) / RIF * Math.PI)), Math.sin(n * 7.3) * 0.45), X, Y, Zs, 0.04 + 0.03 * rnd(n), 0.04, 0.05, n % 3 ? DIRTS[n % 3] : ROCKS[1]); } // gravel tumbles over the riffles
    for (let n = 0; n < 8; n++) boxAt(on((S.time * sp * 1.6 + n / 8) % 1 * 2 * L, 0.095, Math.sin(n * 4.1) * 0.4), X, Y, Zs, 0.14, 0.004, 0.025, WATERC); // white water
    for (const z of [-0.3, 0.05, 0.36]) { const w = z + Math.sin(S.time * 9 + z * 20) * 0.03; boxAt([B[0] + D[0] * 0.1 + Zs[0] * w, (B[1] + gb) / 2, B[2] + D[2] * 0.1 + Zs[2] * w], D, UPV, Zs, 0.02, Math.max(0.02, (B[1] - gb) / 2), 0.07, WATERC); } // the water runs off the end
    for (let n = 0; n < 5; n++) { const t = (S.time * 1.3 + n / 5) % 1, w = Math.sin(n * 3.3) * 0.35; flat([T[0] + D[0] * 0.25 * t + Zs[0] * w, lerp(T[1], g, t * t), T[2] + D[2] * 0.25 * t + Zs[2] * w], 0.05, 0.05, 0.05, ROCKS[n % 3]); } // washed gravel drops on the heap
  }
}
function drawDozer(v) {
  const { P, f, u, s } = frameOf(v), k = v.s, at = (a, b, c) => add(add(add(P, f, a * k), u, b * k), s, c * k), bx = (c, hx, hy, hz, col) => boxAt(c, f, u, s, hx * k, hy * k, hz * k, col);
  const M = MODELS.dozer;
  if (M) drawPart(M.body, P, f, u, s, k);
  else {
    for (const sd of [-1, 1]) bx(at(0, 0.32, sd * 0.82), 1.6, 0.32, 0.24, DARK);
    bx(at(-0.1, 0.85, 0), 1.25, 0.3, 0.6, YEL); bx(at(0.75, 1.0, 0), 0.5, 0.2, 0.52, YEL2); bx(at(-0.55, 1.5, 0), 0.5, 0.38, 0.5, YEL2); bx(at(-0.03, 1.55, 0), 0.02, 0.26, 0.42, GLASS);
  }
  // the blade, and what it carries
  const by = v.blade / k, q = v.load.v / v.cap, bw = (v.hw + 0.35) / k, fr = (v.hl + 0.35) / k;
  if (M) drawPart(M.blade, at(fr, by, 0), f, u, s, k, v.bh / 0.9, (v.hw + 0.35) / 1.35); // stretched to the height and the width of this dozer's blade
  else { bx(at(fr, by + v.bh / k / 2, 0), 0.07, v.bh / k / 2, bw, STEEL); for (const sd of [-1, 1]) bx(at(fr - 0.45, by + 0.3, sd * 0.95), 0.45, 0.06, 0.06, DARK); }
  if (q > 0.01) bx(at(fr + 0.1 + 0.3 * q, by + 0.05 + v.bh / k * 0.35 * q, 0), 0.1 + 0.3 * q, 0.05 + v.bh / k * 0.35 * q, bw - 0.08, v.load.r > v.load.v * 0.5 ? ROCKS[0] : DIRT);
  if (S.up.ripper) {
    const d = v.rip ? -RIP_DEPTH[S.up.ripper] * 0.8 / k : 0.25;
    if (M) { drawPart(M.rmount, P, f, u, s, k); drawPart(M.shank, at(-1.75, 0.6 + d / 2, 0), f, u, s, k); } else { bx(at(-1.75, 0.6 + d / 2, 0), 0.07, 0.4, 0.06, DARK); bx(at(-1.6, 0.9, 0), 0.2, 0.08, 0.3, STEEL); }
  }
}
function drawEx(v) {
  const F = exFrame(v), { P, f, u, s, hf, cf, cs, piv } = F, tip = add(F.tip, [rand(-1, 1), rand(-1, 1), rand(-1, 1)], 0.03 * (v.strain || 0)), k = v.s, at = (a, b, c, X = cf, Z = cs) => add(add(add(P, X, a * k), u, b * k), Z, c * k), bx = (c, X, Z, hx, hy, hz, col) => boxAt(c, X, u, Z, hx * k, hy * k, hz * k, col);
  const M = MODELS.excavator;
  if (M) { drawPart(M.base, P, f, u, s, k); drawPart(M.house, P, cf, u, cs, k); }
  else {
    for (const sd of [-1, 1]) bx(at(0, 0.3, sd * 0.85, f, s), f, s, 1.65, 0.3, 0.28, DARK);
    bx(at(0, 0.72, 0, f, s), f, s, 1.2, 0.14, 0.75, STEEL);
    bx(at(-0.35, 1.3, 0), cf, cs, 1.15, 0.44, 0.9, YEL); bx(at(-1.35, 1.25, 0), cf, cs, 0.28, 0.42, 0.9, DARK);
    bx(at(0.35, 2.05, -0.45), cf, cs, 0.5, 0.36, 0.4, YEL2); bx(at(0.87, 2.05, -0.45), cf, cs, 0.02, 0.26, 0.32, GLASS);
  }
  if (v.bl) { // the blade ahead of the tracks, and what it carries
    const B = v.bl, MD = MODELS.dozer, by = B.blade / k, bh = B.bh / k, fr = (v.hl + 0.3) / k, bw = (v.hw + 0.1) / k, q = B.load.v / B.cap, ab = (a, b, c) => at(a, b, c, f, s);
    if (MD) drawPart(MD.blade, ab(fr, by, 0), f, u, s, k * 0.7, B.bh / 0.9, (v.hw + 0.1) / 1.35); else bx(ab(fr, by + bh / 2, 0), f, s, 0.05, bh / 2, bw, STEEL);
    for (const sd of [-1, 1]) bx(ab(fr - 0.3, by + 0.2, sd * 0.45), f, s, 0.3, 0.05, 0.05, DARK);
    if (q > 0.01) bx(ab(fr + 0.1 + 0.25 * q, by + 0.05 + bh * 0.35 * q, 0), f, s, 0.1 + 0.25 * q, 0.05 + bh * 0.35 * q, bw - 0.08, B.load.r > B.load.v * 0.5 ? ROCKS[0] : DIRT);
  }
  // two-link arm in the upright plane of the heading, elbow up
  const sd = [-hf[2], 0, hf[0]], wr = add(tip, UPV, WRIST), dx = Math.hypot(wr[0] - piv[0], wr[2] - piv[2]), dy = wr[1] - piv[1];
  const Lc = clamp(Math.hypot(dx, dy), Math.abs(v.L1 - v.L2) + 0.05, v.L1 + v.L2 - 0.01), ea = Math.atan2(dy, dx) + Math.acos(clamp((v.L1 * v.L1 + Lc * Lc - v.L2 * v.L2) / (2 * v.L1 * Lc), -1, 1));
  const el = add(add(piv, hf, Math.cos(ea) * v.L1), UPV, Math.sin(ea) * v.L1);
  const dr = driverOf(v), ham = dr && dr.inp.dig ? Math.sin(S.time * 38) * 0.04 : 0; // the breaker hammers
  if (M) { // each link along its own +X, from pin to pin; the bucket hangs plumb from the wrist, as wide as it digs
    const bX = norm(add(el, piv, -1)), sX = norm(add(wr, el, -1));
    drawPart(M.boom, piv, bX, cross(sd, bX), sd, k); drawPart(M.stick, el, sX, cross(sd, sX), sd, k);
    if (v.tool) drawPart(M.breaker, add(wr, UPV, ham), hf, UPV, sd, k, 1, k); else drawPart(M.bucket, wr, hf, UPV, sd, 1, 1, v.br / 0.6);
  } else {
    beam(piv, el, 0.2 * k, YEL, sd); beam(el, wr, 0.15 * k, YEL2, sd);
    if (v.tool) boxAt(add(tip, UPV, 0.4 + ham), hf, UPV, sd, 0.12, 0.4, 0.12, DARK); else boxAt(add(tip, UPV, 0.35), hf, UPV, sd, 0.36, 0.35, v.br, STEEL);
  }
  const q = v.tool ? 0 : v.load.v / v.cap, dirt = v.load.r > v.load.v * 0.5 ? ROCKS[0] : DIRT;
  if (q > 0.01) { if (M) boxAt(add(tip, UPV, 0.12 + 0.27 * q), hf, UPV, sd, 0.27, 0.27 * q, v.br - 0.07, dirt); else boxAt(add(tip, UPV, 0.4 + 0.35 * q), hf, UPV, sd, 0.3, 0.06 + 0.3 * q, v.br - 0.07, dirt); } // the model's bucket holds its load inside
  if (PL.veh !== v) return;
  // the bucket's footprint on the ground, and the point under the cursor
  const col = inp.dig ? (v.load.v >= v.cap - 1e-6 ? [0.9, 0.25, 0.2] : [1, 0.6, 0.15]) : inp.dump ? [0.4, 0.75, 1] : [0.95, 0.95, 0.9];
  for (let a = 0; a < 12; a++) { const x = tip[0] + Math.cos(a * Math.PI / 6) * v.br, z = tip[2] + Math.sin(a * Math.PI / 6) * v.br; flat([x, groundAt(x, z) + 0.04, z], 0.045, 0.03, 0.045, col); }
  if (inp.C) flat([inp.C.x, groundAt(inp.C.x, inp.C.z) + 0.05, inp.C.z], 0.07, 0.05, 0.07, [1, 1, 1]);
}
function drawLoader(v) {
  const { P, f, u, s } = frameOf(v), k = v.s, at = (a, b, c) => add(add(add(P, f, a * k), u, b * k), s, c * k), bx = (c, hx, hy, hz, col) => boxAt(c, f, u, s, hx * k, hy * k, hz * k, col);
  for (const a of [-1.05, 1.05]) for (const sd of [-1, 1]) bx(at(a, 0.5, sd * 0.85), 0.5, 0.5, 0.2, DARK);
  bx(at(-0.75, 1.0, 0), 0.95, 0.4, 0.7, YEL); bx(at(-1.55, 1.05, 0), 0.2, 0.5, 0.75, DARK); bx(at(0.75, 0.85, 0), 0.55, 0.28, 0.5, YEL2); bx(at(-0.25, 1.85, 0), 0.5, 0.45, 0.55, YEL2); bx(at(0.27, 1.9, 0), 0.02, 0.32, 0.45, GLASS);
  // the arms and the bucket: down on the ground, carried, or up and tipped out
  const L = v.lift, hb = v.hw + 0.25, piv = at(0.35, 1.25, 0), bk = add(add(P, f, v.hl + 0.45), u, (0.05 + 2.3 * L) * k), a = L > 0.7 ? (L - 0.7) / 0.3 * 0.9 : 0, X = add(scale(f, Math.cos(a)), u, -Math.sin(a)), Y = add(scale(u, Math.cos(a)), f, Math.sin(a));
  for (const sd of [-0.6, 0.6]) beam(add(piv, s, sd * k), add(bk, s, sd * k), 0.1 * k, YEL, s);
  boxAt(add(bk, Y, 0.05), X, Y, s, 0.45 * k, 0.05, hb, STEEL); boxAt(add(add(bk, X, -0.42 * k), Y, 0.4 * k), X, Y, s, 0.05, 0.4 * k, hb, STEEL);
  for (const sd of [-1, 1]) boxAt(add(add(bk, s, sd * hb), Y, 0.3 * k), X, Y, s, 0.42 * k, 0.3 * k, 0.04, STEEL);
  const q = v.load.v / v.cap; if (q > 0.01) boxAt(add(bk, Y, 0.1 + 0.3 * k * q), X, Y, s, 0.36 * k, 0.3 * k * q, hb - 0.06, v.load.r > v.load.v * 0.5 ? ROCKS[0] : DIRT);
}
function drawMon(v) {
  const { P, f, u, s } = frameOf(v), hf = [Math.cos(v.cab), 0, Math.sin(v.cab)], sd = [-hf[2], 0, hf[0]], at = (a, b, c) => add(add(add(P, f, a), u, b), s, c);
  for (const g of [-0.5, 0.5]) boxAt(at(0, 0.08, g), f, u, s, 0.9, 0.08, 0.1, DARK);
  boxAt(at(-0.25, 0.42, 0), f, u, s, 0.5, 0.26, 0.42, YEL); boxAt(at(-0.6, 0.9, 0), f, u, s, 0.1, 0.22, 0.1, DARK); boxAt(at(0.45, 0.5, 0), XV, UPV, ZV, 0.1, 0.5, 0.1, STEEL);
  const d = Math.hypot(v.jx - v.x, v.jz - v.z) || 8, piv = at(0.45, 1.05, 0), dir = norm([hf[0], 0.25 + d * 0.02, hf[2]]), tip = add(piv, dir, 1.4);
  beam(add(piv, dir, -0.3), tip, 0.12, STEEL, sd); boxAt(tip, dir, cross(sd, dir), sd, 0.14, 0.07, 0.07, DARK);
  if (v.wi >= 0) { const wx = ((v.wi / VZ) | 0) * CS, wz = (v.wi % VZ) * CS; beam(at(-0.7, 0.3, 0), [wx, hgt[v.wi] + wat[v.wi], wz], 0.06, DARK); } // the suction hose
  if (!v.jet) return;
  const gy = groundAt(v.jx, v.jz); // the jet: an arc of water from the nozzle to the bank
  const arc = t => [lerp(tip[0], v.jx, t), lerp(tip[1], gy, t) + 0.22 * d * t * (1 - t), lerp(tip[2], v.jz, t)];
  for (let n = 0; n < 10; n++) beam(arc(n / 10), arc((n + 1) / 10), 0.07 + 0.012 * n, WATERC);
  for (let n = 0; n < 8; n++) { const t = (S.time * 2.5 + n / 8) % 1, p = arc(t), w = 0.1 + 0.08 * t; flat(p, w, w, w, [0.9, 0.96, 1]); }
  for (let n = 0; n < 6; n++) { const a = n * 1.05 + S.time * 3, r = 0.3 + 0.5 * ((S.time * 2 + n / 6) % 1); flat([v.jx + Math.cos(a) * r, gy + 0.15 + 0.5 * Math.sin(Math.PI * ((S.time * 2 + n / 6) % 1)), v.jz + Math.sin(a) * r], 0.08, 0.08, 0.08, [0.9, 0.96, 1]); }
}
function drawDredge(v) {
  const { P, f, u, s } = frameOf(v), at = (a, b, c) => add(add(add(P, f, a), u, b), s, c), bx = (c, hx, hy, hz, col) => boxAt(c, f, u, s, hx, hy, hz, col), t = S.time;
  bx(at(0, 0.3, 0), v.hl, 0.3, v.hw, DARK); bx(at(0, 0.62, 0), v.hl - 0.1, 0.03, v.hw - 0.1, WOOD); // the hull and its deck
  bx(at(-0.6, 1.4, 0), 1.5, 0.75, 1.05, YEL); bx(at(-0.6, 2.2, 0), 1.6, 0.06, 1.15, YEL2); bx(at(0.4, 2.65, 0.5), 0.45, 0.4, 0.45, YEL2); bx(at(0.87, 2.7, 0.5), 0.02, 0.26, 0.36, GLASS);
  // the bucket ladder, from the gantry at the bow down to the ground it digs
  const a1 = v.hl + 1.2, gx = v.x + f[0] * a1, gz = v.z + f[2] * a1, foot = [gx, groundAt(gx, gz) + 0.25, gz], head = at(v.hl - 1.3, 1.7, 0), top = at(v.hl + 0.2, 3.4, 0);
  beam(head, foot, 0.2, STEEL, s); for (const sd of [-0.9, 0.9]) beam(at(v.hl - 0.4, 0.6, sd), top, 0.09, STEEL); beam(top, add(scale(add(head, foot), 0.5), UPV, 0.2), 0.03, DARK);
  for (let n = 0; n < 8; n++) { const q = ((v.dig ? t * 0.7 : 0) + n / 8) % 1, p = add(add(foot, add(head, foot, -1), q), UPV, 0.3); flat(p, 0.16, 0.13, 0.3, n % 2 ? YEL2 : DARK); }
  // the stacker, out over the stern, and the gravel off the end of it
  const b = Math.sin(t * 0.8) * v.hw, tail = at(-(v.hl + 3), 3, b), g = groundAt(tail[0], tail[2]);
  beam(at(-v.hl + 0.8, 1.5, 0), tail, 0.13, STEEL, cross(UPV, norm(add(tail, at(-v.hl + 0.8, 1.5, 0), -1)))); beam(at(-v.hl + 0.3, 3.3, 0), tail, 0.03, DARK); bx(at(-v.hl + 0.3, 2, 0), 0.07, 1.35, 0.07, STEEL);
  if (v.run) for (let n = 0; n < 5; n++) { const q = (t * 1.3 + n / 5) % 1; flat([tail[0], lerp(tail[1], g, q * q), tail[2] + Math.sin(n * 3.3) * 0.25], 0.06, 0.06, 0.06, ROCKS[n % 3]); }
  const q = v.load.v / v.cap; if (q > 0.01) bx(at(v.hl - 2, 0.66 + 0.4 * q, -0.75), 0.6, 0.4 * q, 0.5, v.load.r > v.load.v * 0.5 ? ROCKS[0] : DIRT);
}
// A belt as st says it stands. tint: a ghost of it, for choosing its place. b: the belt itself, for what is in its bin and whether it runs.
function drawBelt(st, tint, b) {
  const ink = c => tint ? c.map((v, k) => lerp(v, tint[k], 0.65)) : c, D = [st.c, 0, st.s], Zs = [-st.s, 0, st.c], A = st.A, B = st.B, X = norm(add(B, A, -1)), Y = cross(Zs, X), mid = scale(add(A, B), 0.5), L = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]) / 2, plank = ink([0.42, 0.31, 0.19]);
  boxAt(mid, X, Y, Zs, L, 0.04, 0.4, ink(DARK)); for (const sg of [-1, 1]) boxAt(add(add(mid, Zs, sg * 0.45), Y, -0.06), X, Y, Zs, L, 0.07, 0.04, ink(YEL2));
  for (let t = 0.25; t < 1.01; t += 0.25) { const p = add(A, add(B, A, -1), t), g = groundAt(p[0], p[2]); if (p[1] - g > 0.2) for (const sg of [-1, 1]) boxAt([p[0] + Zs[0] * sg * 0.45, (p[1] + g) / 2 - 0.05, p[2] + Zs[2] * sg * 0.45], D, UPV, Zs, 0.05, (p[1] - g) / 2, 0.05, ink(STEEL)); }
  const bp = (a, y, c) => [st.x + D[0] * a + Zs[0] * c, st.hy + y, st.z + D[2] * a + Zs[2] * c]; // the bin at the tail, open to the belt
  boxAt(bp(-BIN_R, 0.5, 0), D, UPV, Zs, 0.06, 0.5, BIN_R, plank); for (const sg of [-1, 1]) boxAt(bp(0, 0.5, sg * BIN_R), D, UPV, Zs, BIN_R, 0.5, 0.06, plank);
  if (!b) return;
  const h = b.load.v / (4 * BIN_R * BIN_R); if (h > 0.004) boxAt(bp(0, h / 2 + 0.02, 0), D, UPV, Zs, BIN_R - 0.08, h / 2 + 0.02, BIN_R - 0.08, b.load.r > b.load.v * 0.5 ? ROCKS[0] : DIRT);
  if (!b.run) return;
  for (let n = 0; n < 12; n++) boxAt(add(add(A, X, (S.time * 0.25 + n / 12) % 1 * 2 * L), Y, 0.1), X, Y, Zs, 0.1, 0.06, 0.12 + 0.1 * (n % 3), DIRTS[n % 3]);
  const g = groundAt(B[0], B[2]); for (let n = 0; n < 4; n++) { const t = (S.time * 1.5 + n / 4) % 1; flat([B[0] + D[0] * (0.2 + 0.3 * t), lerp(B[1], g, t * t), B[2] + D[2] * (0.2 + 0.3 * t)], 0.06, 0.06, 0.06, DIRTS[n % 3]); }
}
// Things that stand still: the sluice, the pump, the flags, the claim stakes.
function drawPump(p = PU, tint) {
  const ink = c => tint ? c.map((v, k) => lerp(v, tint[k], 0.65)) : c, c = Math.cos(p.yaw), s = Math.sin(p.yaw), g = groundAt(p.x, p.z), D = [c, 0, s], Zs = [-s, 0, c];
  boxAt([p.x, g + 0.32, p.z], D, UPV, Zs, 0.45, 0.26, 0.3, ink(YEL)); boxAt([p.x, g + 0.05, p.z], D, UPV, Zs, 0.5, 0.05, 0.36, ink(DARK)); boxAt([p.x - c * 0.15, g + 0.68, p.z - s * 0.15], D, UPV, Zs, 0.18, 0.1, 0.18, ink(DARK)); boxAt([p.x + c * 0.3, g + 0.36, p.z + s * 0.3], D, UPV, Zs, 0.2, 0.2, 0.34, ink(STEEL));
  let a = [p.x + c * 0.5, g + 0.3, p.z + s * 0.5]; // the hose lies along the ground to where it throws the water out
  for (let k = 1; k <= 8; k++) { const d = k * PUMP_HOSE / 8, x = p.x + c * d, z = p.z + s * d, b = [x, groundAt(x, z) + (k < 8 ? 0.07 : 0.25), z]; beam(a, b, 0.06, ink(DARK)); a = b; }
  if (!tint && pumping) for (let k = 0; k < 4; k++) { const t = (S.time * 3 + k / 4) % 1; flat([a[0] + c * t * 0.8, a[1] - t * t * 0.3, a[2] + s * t * 0.8], 0.07, 0.05, 0.07, WATERC); }
}
function drawWorld() {
  drawPlant(); if (S.up.pump && PU.on) drawPump(); for (const b of BELTS) if (b.on) drawBelt(b.st || (b.st = beltSite(b.x, b.z, b.yaw)), null, b);
  if (PL.placing && PL.placing.st) FIX[PL.placing.k].draw(PL.placing.st, PL.placing.st.ok ? [0.35, 0.95, 0.45] : [0.95, 0.3, 0.25]);
  for (const f of S.flags) { const y = groundAt(f.x, f.z); flat([f.x, y + 0.6, f.z], 0.025, 0.6, 0.025, WOOD); flat([f.x + 0.16, y + 1.05, f.z], 0.16, 0.1, 0.02, flagRGB(f.v)); }
  for (const p of parts) flat(p.p, p.size, p.size, p.size, p.col);
  for (const [x, z] of POSTS) { flat([x, groundAt(x, z) + 0.45, z], 0.05, 0.45, 0.05, WOOD); flat([x, groundAt(x, z) + 0.8, z], 0.03, 0.1, 0.16, [0.85, 0.3, 0.2]); } // the stakes, where held ground meets ground that is not
  for (const [x, z] of PEGS) { flat([x, groundAt(x, z) + 0.22, z], 0.04, 0.22, 0.04, WOOD); flat([x, groundAt(x, z) + 0.46, z], 0.05, 0.03, 0.05, [0.97, 0.79, 0.28]); } // the corner pegs of the parcels for sale
}
let hudT = 0;
function render() {
  const dpr = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const yr = clamp(1 - S.t / SEASON_LEN, 0, 1), fall = clamp((yr - 0.55) / 0.25, 0, 1), snow = snowK(), sky = k => lerp(lerp([0.105, 0.137, 0.188][k], [0.16, 0.13, 0.15][k], fall), [0.21, 0.23, 0.27][k], snow);
  const v = PL.veh, at = v ? [v.x, v.y + 1, v.z] : [PL.x, PL.y + 1, PL.z];
  cam.yaw += (cam.yawT - cam.yaw) * 0.15; cam.t = add(cam.t, add(at, cam.t, -1), 0.08);
  foci[1] = [at[0], at[1] - 0.45, at[2]]; foci[0] = foci[1]; // the deck of the machine or the body of the miner, and the body of the bucket
  if (v && v.kind === 'ex') { const tip = exFrame(v).tip; foci[0] = [tip[0], Math.max(tip[1], groundAt(tip[0], tip[2])) + 0.3, tip[2]]; }
  if (v && v.kind === 'dozer') { const a = v.hl + 0.4; foci[0] = [v.x + Math.cos(v.yaw) * a, v.y + 0.4, v.z + Math.sin(v.yaw) * a]; }
  const B = camBasis(), ax = cam.zoom * W / H, z = cam.zoom, T = cam.t;
  const vp = new Float32Array([B.r[0] / ax, B.up[0] / z, B.fw[0] / FAR, 0, B.r[1] / ax, B.up[1] / z, B.fw[1] / FAR, 0, B.r[2] / ax, B.up[2] / z, B.fw[2] / FAR, 0, -dot(T, B.r) / ax, -dot(T, B.up) / z, -dot(T, B.fw) / FAR, 1]);
  // everything that is not ground: boxes, the parts of models, loose dirt
  nInst = 0; partQ.length = 0; drawWorld(); for (const m of VEHS) KIND[m.kind].draw(m); for (const p of PLAYERS) if (!p.veh) { turn(p); drawMiner(); if (p !== ME) flat([p.x, p.y + 1.72, p.z], 0.07, 0.07, 0.07, TINT[p.n % 4]); } turn(ME);
  for (let k = 0; k < balls.length; k++) { const b = balls[k], p = b.translation(), c = b.g > BV / YDV * 40 ? [0.95, 0.76, 0.25] : (b.rk ? ROCKS : DIRTS)[b.shade]; 
    // Dirt does not spin in the physics. The picture turns each lump by how far it has come, so a moving lump tumbles and no two lie alike.
    const a = b.n * 2.4 - (p.x + p.y * 0.5) / BALL_R / 2, t = b.n * 1.7 + (p.z + p.y * 0.5) / BALL_R / 2, ca = Math.cos(a), sa = Math.sin(a), ct = Math.cos(t), st = Math.sin(t);
    const sx = BALL_R * (0.85 + 0.3 * (b.n * 0.618 % 1)), sy = BALL_R * (0.8 + 0.3 * (b.n * 0.382 % 1)), sz = BALL_R * (0.85 + 0.3 * (b.n * 0.755 % 1));
    binst.set([ca * sx, sa * sx, 0, 0, -sa * ct * sy, ca * ct * sy, st * sy, 0, sa * st * sz, -ca * st * sz, ct * sz, 0, p.x, p.y, p.z, 1, c[0], c[1], c[2]], k * INST);
  }
  const things = () => { drawInst(cube, inst, nInst); drawParts(); drawInst(ball, binst, balls.length); };
  // the sun's view of what is on the screen, stepped a whole texel at a time so shadows do not swim as the view moves
  const sr = norm(cross(SUN, UPV)), su = cross(sr, SUN), sf = scale(SUN, -1), R = cam.zoom * Math.max(W / H, 1.8) * 1.15 + 4, ts = 2 * R / SMAP, cx = Math.round(dot(T, sr) / ts) * ts, cy = Math.round(dot(T, su) / ts) * ts;
  const svp = new Float32Array([sr[0] / R, su[0] / R, sf[0] / 90, 0, sr[1] / R, su[1] / R, sf[1] / 90, 0, sr[2] / R, su[2] / R, sf[2] / 90, 0, -cx / R, -cy / R, -dot(T, sf) / 90, 1]);
  gl.bindVertexArray(terVao);
  if (glDirty || glAll) { TER().forEach((a, k) => { if (glAll || k < 2 || k === 7) { gl.bindBuffer(gl.ARRAY_BUFFER, terBuf[k]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, a); } }); glDirty = glAll = false; gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, VZ, VX, gl.RED, gl.FLOAT, hgt); }
  if (ownDirty) { ownDirty = false; gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, ownTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, VZ, VX, gl.RED, gl.UNSIGNED_BYTE, tint); gl.activeTexture(gl.TEXTURE0); }
  gl.bindFramebuffer(gl.FRAMEBUFFER, shFB); gl.viewport(0, 0, SMAP, SMAP); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
  gl.useProgram(shTer); gl.uniformMatrix4fv(U(shTer, 'uVP'), false, svp); gl.uniform1i(U(shTer, 'uVZ'), VZ); gl.uniform1f(U(shTer, 'uCS'), CS); gl.drawElements(gl.TRIANGLES, NX * NZ * 6, gl.UNSIGNED_INT, 0);
  gl.useProgram(shIns); gl.uniformMatrix4fv(U(shIns, 'uVP'), false, svp); gl.uniform1f(U(shIns, 'uOut'), 0); things();
  gl.disable(gl.POLYGON_OFFSET_FILL); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(sky(0), sky(1), sky(2), 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.useProgram(terProg); gl.bindVertexArray(terVao); gl.uniformMatrix4fv(U(terProg, 'uSVP'), false, svp); gl.uniform1i(U(terProg, 'uShadow'), 1);
  gl.uniformMatrix4fv(U(terProg, 'uVP'), false, vp); gl.uniform1i(U(terProg, 'uVZ'), VZ); gl.uniform1i(U(terProg, 'uVX'), VX); gl.uniform1f(U(terProg, 'uCS'), CS); gl.uniform1i(U(terProg, 'uOwnT'), 2); gl.uniform1f(U(terProg, 'uFall'), fall); gl.uniform1f(U(terProg, 'uSnow'), snow);
  gl.uniform3fv(U(terProg, 'uFocus'), [...foci[0], ...foci[1]]); gl.uniform3fv(U(terProg, 'uToCam'), B.toCam); gl.uniform1f(U(terProg, 'uCut'), cam.cut ? 1 : 0); gl.uniform1f(U(terProg, 'uCutR'), CUT_R);
  gl.drawElements(gl.TRIANGLES, NX * NZ * 6, gl.UNSIGNED_INT, 0);
  gl.useProgram(insProg); gl.uniformMatrix4fv(U(insProg, 'uVP'), false, vp); gl.uniformMatrix4fv(U(insProg, 'uSVP'), false, svp); gl.uniform1i(U(insProg, 'uShadow'), 1); gl.uniform1f(U(insProg, 'uOut'), 0); things();
  // ink outlines round the models: each part again, swollen about a pixel and a half, only its far faces kept
  gl.enable(gl.CULL_FACE); gl.cullFace(OUTLINE_CULL); gl.uniform1f(U(insProg, 'uOut'), 1.5 * 2 * cam.zoom / H); drawParts(); gl.disable(gl.CULL_FACE);
  if (wb[0] <= wb[1]) { // water, see-through, over everything else
    surfWater(); gl.bindVertexArray(watVao); gl.bindBuffer(gl.ARRAY_BUFFER, watBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, wsurf);
    gl.useProgram(watProg); gl.uniformMatrix4fv(U(watProg, 'uVP'), false, vp); gl.uniformMatrix4fv(U(watProg, 'uSVP'), false, svp); gl.uniform1i(U(watProg, 'uShadow'), 1); gl.uniform1i(U(watProg, 'uVZ'), VZ); gl.uniform1f(U(watProg, 'uCS'), CS); gl.uniform1f(U(watProg, 'uT'), S.time);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.drawElements(gl.TRIANGLES, NX * NZ * 6, gl.UNSIGNED_INT, 0); gl.disable(gl.BLEND);
  }
  drawOverlay(dpr);
  if (--hudT < 0 && booted) { hudT = 8; updateHud(); if (QS.has('debug')) $('test').textContent = 'loose balls ' + balls.length + '   physics ' + stepMs.toFixed(1) + ' ms   lost ' + lost; }
}

// ---------- input
function key(e, v) {
  const k = e.key.toLowerCase(); if (k === ' ' || k === 'tab' || k.startsWith('arrow')) e.preventDefault();
  if (v) {
    audioInit(); edge[k] = 1;
    if (k === 'b') { if (S.mode === 'play') openShop(false); else if (S.mode === 'shop') { hideModal(); S.mode = 'play'; } }
    if (k === 'escape') { if (S.mode === 'play') showHelp(); else if (S.mode === 'help' || S.mode === 'shop') { hideModal(); S.mode = 'play'; } }
  }
  if (k === 'w' || k === 'arrowup') inp.w = v; else if (k === 's' || k === 'arrowdown') inp.s = v; else if (k === 'a' || k === 'arrowleft') inp.a = v; else if (k === 'd' || k === 'arrowright') inp.d = v;
  else if (k === 'e') inp.e = v; else if (k === 'f') inp.f = v;
  else if (v && k === 'z') cam.yawT -= Math.PI / 2; else if (v && k === 'x') cam.yawT += Math.PI / 2; else if (v && k === 'c') cam.cut = !cam.cut;
}
addEventListener('keydown', e => { if (!e.repeat) key(e, 1); }); addEventListener('keyup', e => key(e, 0));
addEventListener('mousemove', e => { mouse.x = e.clientX; mouse.y = e.clientY; });
cv.addEventListener('mousedown', e => { audioInit(); if (e.button === 0) { inp.dig = 1; edge.click = 1; } if (e.button === 2) inp.dump = 1; });
addEventListener('mouseup', e => { if (e.button === 0) inp.dig = 0; if (e.button === 2) inp.dump = 0; });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('blur', () => { inp.w = inp.a = inp.s = inp.d = inp.dig = inp.dump = inp.e = inp.f = 0; });
addEventListener('wheel', e => { if (PL.placing) edge.wheel = (edge.wheel || 0) + Math.sign(e.deltaY); else if (S.mode === 'play') cam.zoom = clamp(cam.zoom * (e.deltaY > 0 ? 1.1 : 0.9), 5, 30); }, { passive: true });

// ---------- self-check: open iso/index.html?selftest
function selfTest() {
  const out = [], ok = (c, m) => out.push((c ? 'ok    ' : 'FAIL  ') + m), run = n => { for (let i = 0; i < n; i++) { tick(); ticks++; peak = Math.max(peak, stepMs); } };
  const sum = a => { let s = 0; for (let i = 0; i < NV; i++) s += a[i]; return s; };
  const loads = () => [...PLAYERS.map(p => p.load), HOP, REJ, ...BELTS.map(b => b.load), ...VEHS.flatMap(v => v.bl ? [v.load, v.bl.load] : [v.load])];
  const vol = () => sum(hgt) * CELL + balls.length * BV + loads().reduce((s, l) => s + l.v, 0) + G.creekV + tailAcc;
  const gold = () => sum(fgold) + balls.reduce((s, b) => s + b.g, 0) + loads().reduce((s, l) => s + l.g, 0) + G.creek + G.sold + S.gold - G.virgin; // all the gold out of the ground, less what was taken out of it: always zero
  const agree = () => { let m = 0; for (let k = 0; k < 600; k++) { const x = 1 + (Math.sin(k * 7.13) * 0.5 + 0.5) * (LX - 2), z = 1 + (Math.cos(k * 3.71) * 0.5 + 0.5) * (LZ - 2), t = hf.castRay(new R.Ray({ x, y: 50, z }, { x: 0, y: -1, z: 0 }), 100, true); m = Math.max(m, Math.abs(50 - t - groundAt(x, z))); } return m; };
  testing = true; cam.yaw = cam.yawT = Math.PI; // with the view turned this way W walks east and D walks south
  S.fleet = ['mini']; S.land = [{ n: 999, x0: 0, z0: 0, x1: LX, z1: LZ }]; stake(); applyUpgrades(); S.t = 1e9; // a mini excavator, the whole valley held, and no freeze-up in the middle of the checks
  const v = VEHS[0], L = LENS[0], t0 = performance.now(), put = (x, z) => { PL.x = x; PL.z = z; PL.y = groundAt(x, z); }, tap = k => { edge[k] = 1; run(1); };
  let v0 = vol(), made = 0, ticks = 0, tiltMax = 0, peak = 0; // made: gold put into the world by these checks themselves
  ok(agree() < 2e-3, 'groundAt agrees with the physics ground across the map to ' + agree().toExponential(1) + ' m');
  { // water: poured into one corner of a pit it spreads over the floor and stands level, and none is made or lost but what soaks away
    const keep = [], wsum = () => sum(wat) * CELL, w0 = wat.slice(), b0 = wb.slice(), src0 = SRC.splice(0); wat.fill(0); wetBox(); // the creek is set aside for this
    const s0 = soaked; for (let ix = 416; ix <= 428; ix++) for (let iz = 128; iz <= 140; iz++) { const i = vi(ix, iz); keep.push(i, base[i]); base[i] -= 1; setH(i); }
    for (let a = 417; a <= 419; a++) for (let b = 129; b <= 131; b++) addWater(a, b, 2 / 9 / CELL);
    const tw = performance.now(); for (let k = 0; k < 3000; k++) flow(1); const ms = (performance.now() - tw) / 3000;
    let top = -1e9, bot = 1e9, n = 0, out = 0; for (let i = 0; i < NV; i++) if (wat[i] > 0) { top = Math.max(top, hgt[i] + wat[i]); bot = Math.min(bot, hgt[i] + wat[i]); n++; if (!keep.includes(i)) out++; }
    ok(Math.abs(wsum() + soaked - s0 - 2) < 1e-3 && soaked - s0 < 0.05 && n >= 160 && out === 0 && top - bot < 0.01, 'two cubic metres of water poured into a corner of a pit stand level across it: ' + n + ' points wet, level within ' + ((top - bot) * 1000).toFixed(1) + ' mm, ' + ((soaked - s0) * 1000).toFixed(1) + ' litres soaked away, ' + ms.toFixed(3) + ' ms a step');
    wat.set(w0); wetBox(); SRC.push(...src0); for (let k = 0; k < keep.length; k += 2) { base[keep[k]] = keep[k + 1]; setH(keep[k]); }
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
  inp.C = heap; run(90); const lvl = groundAt(heap.x, heap.z), f0 = sum(fill), poured = v.load.v; let most = 0; inp.dump = 1; for (let i = 0; i < 200; i++) { run(1); most = Math.max(most, balls.length); } inp.dump = 0;
  ok(v.load.v === 0 && most > 20, 'the dump pours balls: ' + most + ' in the air at once');
  run(120);
  ok(balls.length === 0 && Math.abs((sum(fill) - f0) * CELL - poured) < 1e-3 && groundAt(heap.x, heap.z) - lvl > 0.3, 'dirt that comes to rest is ground again: two seconds on, one bucket is a heap of fill ' + (groundAt(heap.x, heap.z) - lvl).toFixed(2) + ' m high and no ball is left');
  for (let c = 0; c < 12; c++) { inp.C = dug; run(60); inp.dig = 1; run(200); inp.dig = 0; inp.C = heap; run(90); inp.dump = 1; run(120); inp.dump = 0; }
  run(400);
  ok(lost === 0, 'no ball got under the ground: ' + lost);
  ok(balls.every(b => { const p = b.translation(); return p.y > groundAt(p.x, p.z) && p.x > 0 && p.x < LX && p.z > 0 && p.z < LZ; }), 'every one of ' + balls.length + ' balls is above the ground and on the map');
  ok(Math.abs(vol() - v0) < 0.02 && Math.abs(gold()) < 0.05, 'volume and gold are kept through 13 buckets: ' + (vol() - v0).toExponential(1) + ' m3, $' + gold().toExponential(1) + ', pit ' + (g0 - groundAt(dug.x, dug.z)).toFixed(2) + ' m deep, $' + G.virgin.toFixed(0) + ' dug');
  const x0 = v.x; inp.s = 1; run(120); inp.s = 0; ok(v.x < x0 - 3, 'the machine backs up: ' + (x0 - v.x).toFixed(1) + ' m in 2 s');
  // the rim of the pit it dug stops it
  v.yaw = 0; v.cab = 0; inp.C = null; inp.w = 1; for (let i = 0; i < 300; i++) { tick(); tiltMax = Math.max(tiltMax, tilt(pose(v.x, v.z, v.yaw, v.hl, v.hw))); } inp.w = 0;
  ok(tiltMax <= MAXT + 0.02 && v.blocked && v.x < L.x, 'driven at the pit it dug, the machine stops with its tracks at the rim: x ' + v.x.toFixed(1) + ' short of ' + L.x.toFixed(1) + ', worst tilt ' + tiltMax.toFixed(2) + ' rad');
  while (balls.length) packBall(0); for (let i = 0; i < 600 && (queue.length || i < 5); i++) tick();
  let steep = 0; for (let ix = 0; ix < NX; ix++) for (let iz = 0; iz < NZ; iz++) { const i = vi(ix, iz); steep = Math.max(steep, Math.abs(hgt[i] - hgt[i + VZ]), Math.abs(hgt[i] - hgt[i + 1])); }
  ok(queue.length === 0 && steep / CS <= 2.02, 'no bank on the claim stands steeper than hardpan holds: ' + (steep / CS).toFixed(2));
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
  S.fleet.push('truck'); S.up.sluice = 1; applyUpgrades(); const tr = VEHS.find(q => q.kind === 'truck'), plant = n => { for (let k = 0; k < n; k++) { tickPlant(); slump(); flow(); erode(); } };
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
  clearYard(); const [cap1, s1] = bury(), w1 = S.tail; plant(3600); const trickle = S.tail - w1;
  ok(cap1 > 5, 'a sluice box washes until the heap under its tail reaches it: ' + cap1.toFixed(0) + ' yd in ' + s1 + ' s');
  ok(tailBuried && trickle > 5 && trickle < 0.9 * 60 * FEED[1], 'a buried plant passes only what the water carries off the heap: ' + trickle.toFixed(1) + ' yd a minute, of ' + (60 * FEED[1]).toFixed(1));
  clearYard(); const c1 = SITE.clear, w2 = S.tail; plant(600);
  ok(!tailBuried && S.tail - w2 > 6, 'with the heap cleared away the plant runs again: ' + (S.tail - w2).toFixed(1) + ' yd in 10 s');
  S.up.sluice = 2; clearYard(); const c2 = SITE.clear, w3 = S.tail; HOP.v = 1e4 * YDV; plant(600);
  ok(c2 > 2.5 * c1 && Math.abs(S.tail - w3 - 10 * FEED[2]) < 0.1, 'a wash plant washes ' + (S.tail - w3).toFixed(1) + ' yd in 10 s, and its stacker drops the tailings from ' + c2.toFixed(1) + ' m up, where the box has ' + c1.toFixed(1) + ' m under its tail');
  clearYard(); HOP.v = HOP.g = HOP.r = 0; S.up.sluice = 1; S.up.crush = 0; tailAcc = 0; while (queue.length) slump(); v0 = vol(); made = gold();
  { // T takes the sluice to the second falls and back, and P sets the pump
    const home = SITE, at = f => { for (let hx = f + 2.5; hx < f + 9; hx += 0.5) for (const off of [0.5, 1.5, -0.5, 2.5, -1.5]) { const z = creekZ(hx) + off, st = sluiceSite(hx, z, Math.atan2(creekZ(hx - 9) - z, -9), 1); if (st.ok) return st; } }, far = at(FALLS[1]);
    const note = [], set = (k, st) => { put(st.x + 3, st.z + 3); tap(k); if (!PL.placing) { note.push(k + ': no ghost'); return; } PL.placing.yaw = st.yaw; inp.C = { x: st.x, z: st.z }; edge.click = 1; run(1); inp.C = null; if (PL.placing) { note.push(k + ': ' + PL.placing.st.why); PL.placing = null; } };
    put(40, 41.5); tap('t'); const ghost = !!PL.placing; inp.C = { x: 40, z: 43.5 }; run(2); const why = PL.placing.st.why; edge.click = 1; run(1); const refused = !!PL.placing && SL.x === home.x; inp.dump = 1; run(1); inp.dump = 0;
    ok(ghost && /No water/.test(why) && refused && !PL.placing, 'T picks the sluice up to set it down again; dry ground is refused with the reason, and right click leaves it where it was: "' + why + '"');
    HOP.v = 4 * YDV; set('t', far); const moved = SL.x === far.x && SL.z === far.z && !PL.placing, dumped = HOP.v === 0 && Math.abs(vol() - v0 - 4 * YDV) < 0.02; SITE = null; tickPlant();
    const sweep = () => { run(180); for (let ix = 0; ix <= NX; ix++) for (let iz = 0; iz <= NZ; iz++) { const i = vi(ix, iz); if (fill[i] > 0 && Math.hypot(ix * CS - home.x, iz * CS - home.z) < 6) { G.creekV += takeTop(i, fill[i], 0)[0]; touch(ix, iz); } } while (queue.length) slump(); }; sweep(); // the heap is taken away, so the first site is as it was
    ok(far && moved && dumped && SITE.ok && SITE.wet, 'a click sets it down at the second falls, where it has water and fall, and what was in the hopper stays behind as a heap: head x ' + SL.x.toFixed(1) + ', tail ' + SITE.clear.toFixed(2) + ' m clear ' + note.join('; '));
    set('t', home); S.up.pump = 1; set('p', { x: 45, z: creekZ(45) + 6, yaw: 1 });
    ok(SL.x === home.x && PU.on && PU.x === 45 && PU.yaw === 1 && !PL.placing, 'T brings the sluice back, and P sets the pump down the same way ' + note.join('; '));
    S.up.pump = 0; PU.on = false; put(40, 41.5); sweep(); v0 = vol(); made = gold();
  }
  { // water on the claim: a dam, a ditch, ground water, the pump, mud
    const w0 = wat.slice(), keep = new Map(), mark = i => { if (!keep.has(i)) keep.set(i, base[i]); }, cut = (ix, iz, y) => { const i = vi(ix, iz); mark(i); if (base[i] > y) { base[i] = Math.max(rock[i], y); setH(i); } };
    const wet = n => { for (let k = 0; k < n; k++) { tickPump(); seep(); flow(); erode(); slump(); } }, dep = (x, z) => wat[nearI(x, z)];
    const undo = () => { for (const [i, b] of keep) { if (fill[i] > 0) G.creekV += takeTop(i, fill[i], 0)[0]; base[i] = b; setH(i); } keep.clear(); wat.set(w0); wetBox(); wflux.fill(0); };
    const dam = rk => { // a bank 0.3 m high across the creek at x 57, below the second falls
      const cells = [], zc = creekZ(57), top = groundAt(57, zc) + 0.3;
      for (let ix = 227; ix <= 229; ix++) for (let iz = Math.round((zc - 5) / CS); iz <= Math.round((zc + 5) / CS); iz++) { const i = vi(ix, iz); if (hgt[i] < top) { mark(i); lay(ix, iz, top - hgt[i], 0, rk ? top - hgt[i] : 0); cells.push(i); } }
      let pond = 0, t = 0, low = top; const crest = () => { let m = 1e9; for (let iz = Math.round((zc - 5) / CS); iz <= Math.round((zc + 5) / CS); iz++) m = Math.min(m, Math.max(hgt[vi(227, iz)], hgt[vi(228, iz)], hgt[vi(229, iz)])); return m; };
      while (t < 120 && (rk ? t < 70 : low > top - 0.2)) { wet(60); t++; pond = Math.max(pond, dep(58.5, creekZ(58.5))); low = crest(); }
      return { pond, t, cutDown: top - low, below: dep(54, creekZ(54)) };
    };
    const d1 = dam(false); undo(); const d2 = dam(true); undo();
    ok(d1.pond > 0.2 && d1.t > 5 && d1.t < 120, 'a dam of dirt across the creek holds the water back until it tops it, and then the creek cuts it down: the pond stood ' + d1.pond.toFixed(2) + ' m deep, and the dam was through after ' + d1.t + ' s');
    ok(d2.pond > 0.3 && d2.cutDown < 0.02 && d2.below > 0.05, 'a dam of rubble stands, and the creek runs over it: pond ' + d2.pond.toFixed(2) + ' m deep, ' + d2.below.toFixed(2) + ' m of water below it, ' + (d2.cutDown * 100).toFixed(0) + ' cm off its crest in ' + d2.t + ' s');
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
      S.up.pump = 1; Object.assign(PU, { on: true, x: px, z: pz, yaw: -Math.PI / 2 }); const c0 = dep(px, pz - 10); wet(1500);
      ok(dep(px, pz) < 0.05 && dep(px + 1, pz + 1) < 0.05, 'the pump draws the pit down and holds it against the ground water: ' + (dep(px, pz) * 100).toFixed(0) + ' cm left after 25 s, the water thrown out 10 m off');
      S.up.pump = 0; PU.on = false; undo(); put(40, 41.5); }
    { const x = 66, zc = creekZ(66), bz = zc + 10, y = groundAt(x, bz) - 0.4; // a basin on the bench 10 m from the creek, the pump at the creek with its hose to the basin, a sluice box at the basin with its tail out over the creek
      for (let ix = Math.round((x - 1.5) / CS); ix <= Math.round((x + 1.5) / CS); ix++) for (let iz = Math.round((bz - 1.5) / CS); iz <= Math.round((bz + 1.5) / CS); iz++) cut(ix, iz, y);
      S.up.pump = 1; Object.assign(PU, { on: true, x, z: zc, yaw: Math.PI / 2 }); wet(1500); const st = sluiceSite(x, bz - 1.7, -Math.PI / 2, 1);
      ok(st.ok && st.wet && st.clear > 0.5, 'the pump lifts creek water to a basin on the bench, and a sluice box set at the basin runs there with its tail out over the creek: ' + dep(x, bz).toFixed(2) + ' m of water in the basin, ' + (st.wl - groundAt(x, zc) ).toFixed(2) + ' m above the bed of the creek, tail ' + st.clear.toFixed(2) + ' m clear' + (st.why ? ' (' + st.why + ')' : ''));
      S.up.pump = 0; PU.on = false; undo(); }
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
  park(dz, 52, 44.5, 0); PL.veh = dz; inp.C = null; inp.dig = 1; inp.w = 1; run(240); const cut1 = dz.load.v, x1 = dz.x; run(420); inp.dig = inp.w = 0;
  ok(cut1 > 0.5 && groundAt(55, 44.5) < orig[vi(220, 178)] - 0.1 && Math.abs(dz.load.v - dz.cap) < 1e-6, 'the dozer cuts with its blade down until the blade is full: ' + (cut1 / YDV).toFixed(1) + ' yd in 4 s, then ' + (dz.load.v / YDV).toFixed(1) + ' yd, ' + (x1 - 52).toFixed(1) + ' m in, cut ' + (orig[vi(220, 178)] - groundAt(55, 44.5)).toFixed(2) + ' m deep at x 55, dozer at x ' + dz.x.toFixed(1));
  ok(Math.abs(vol() - v0) < 0.02 && Math.abs(gold() - made) < 0.05, 'volume and gold are kept on the blade: ' + (vol() - v0).toExponential(1) + ' m3, $' + (gold() - made).toExponential(1));
  { const c = Math.cos(SL.yaw), s = Math.sin(SL.yaw), d = HOP_R + dz.hl - 0.3, in0 = HOP.v + S.tail * YDV, l0 = dz.load.v; park(dz, SL.x - c * d, SL.z - s * d, SL.yaw); run(120);
    ok(l0 > 0 && dz.load.v === 0 && Math.abs(HOP.v + S.tail * YDV - in0 - l0) < 1e-6 && Math.abs(vol() - v0) < 0.02 && Math.abs(gold() - made) < 0.05, 'with its blade over the hopper the dozer lets its load go into it: ' + (l0 / YDV).toFixed(1) + ' yd');
    park(dz, SL.x - c * 9, SL.z - s * 9, SL.yaw); inp.w = 1; run(400); inp.w = 0; const a = (dz.x - SL.x) * c + (dz.z - SL.z) * s;
    ok(Math.abs(-a - (HOP_R + dz.hl - 1.2)) < 0.1 && inHop(dz.x + c * (dz.hl + 0.4), dz.z + s * (dz.hl + 0.4)), 'driven at the hopper, the dozer stops with its blade over it and its tracks short of it: ' + (-a - HOP_R).toFixed(1) + ' m from its wall');
    { // the blade lets its load out standing and backing; machines level what they cross
      const give = yd => { dz.load.v = yd * YDV; dz.load.g = yd; dz.load.r = 0; v0 += yd * YDV; made += yd; }, laid = () => { let s = 0; for (let ix = 20; ix <= 80; ix++) for (let iz = 162; iz <= 186; iz++) s += fill[vi(ix, iz)]; return s * CELL / YDV; };
      park(dz, 14, 43.5, 0); dz.blade = 0; give(6); inp.dump = 1; run(60); const still = 6 - dz.load.v / YDV, x0 = dz.x; inp.s = 1; run(150); inp.s = inp.dump = 0; while (queue.length) slump();
      ok(still > 0.5 && still < 5 && x0 === 14 && dz.load.v === 0 && dz.x < 11 && Math.abs(laid() - 6) < 0.01 && Math.abs(vol() - v0) < 0.02 && Math.abs(gold() - made) < 0.05, 'a raised blade lets its load out where the dozer stands, ' + still.toFixed(1) + ' yd of 6, and backing away lays out the rest: the dozer ' + (x0 - dz.x).toFixed(1) + ' m back, ' + laid().toFixed(1) + ' yd on the ground');
      const z0 = 39, patch = () => { for (let ix = 40; ix <= 72; ix++) for (let iz = 152; iz <= 160; iz++) { const i = vi(ix, iz); if (fill[i] > 0) { G.creekV += takeTop(i, fill[i], 0)[0]; touch(ix, iz); } if ((ix + iz) % 4 === 0) lay(ix, iz, 0.12, 0.01, 0); } while (queue.length) slump(); }; // little heaps of dirt, a metre apart, on the bench
      const rough = () => { let s = 0; for (let ix = 44; ix <= 68; ix++) for (let iz = 154; iz <= 158; iz++) { const i = vi(ix, iz); s += Math.abs(hgt[i] - (hgt[i - VZ] + hgt[i + VZ] + hgt[i - 1] + hgt[i + 1]) / 4); } return s; };
      const pass = m => { patch(); made = gold(); v0 = vol(); const r0 = rough(); park(m, 7, z0, 0); PL.veh = m; if (m.blade !== undefined) m.blade = RAISE; inp.w = 1; inp.dump = m === dz ? 1 : 0; let n = 0; while (m.x < 20 && n++ < 900) run(1); inp.w = inp.dump = 0; return rough() / r0; };
      dz.load.v = dz.load.g = 0; const kt = pass(tr), okT = Math.abs(vol() - v0) < 0.02 && Math.abs(gold() - made) < 0.05, kd = pass(dz), okD = Math.abs(vol() - v0) < 0.02 && Math.abs(gold() - made) < 0.05;
      ok(kt < 0.85 && kt > 0.4 && kd < kt * 0.6 && okT && okD, 'machines level the ground they cross: one pass of the truck leaves ' + (kt * 100).toFixed(0) + '% of the bumps, one of the dozer with its blade up ' + (kd * 100).toFixed(0) + '%, and no dirt or gold is lost');
      patch(); for (let ix = 40; ix <= 72; ix++) for (let iz = 152; iz <= 160; iz++) { const i = vi(ix, iz); if (fill[i] > 0) { G.creekV += takeTop(i, fill[i], 0)[0]; G.creek += 0; touch(ix, iz); } } while (queue.length) slump();
      let worst = 0; const h0 = hgt.slice(); park(tr, 7, 44, 0); PL.veh = tr; inp.w = 1; run(300); inp.w = 0; for (let ix = 20; ix <= 100; ix++) for (let iz = 170; iz <= 182; iz++) if (fill[vi(ix, iz)] === 0) worst = Math.max(worst, Math.abs(hgt[vi(ix, iz)] - h0[vi(ix, iz)]));
      ok(tr.x > 15 && worst < 0.01, 'and smooth ground is left as it lies: the truck drove ' + (tr.x - 7).toFixed(0) + ' m over the bench and moved it ' + (worst * 1000).toFixed(1) + ' mm at the most');
      PL.veh = dz; made = gold(); v0 = vol(); }
    dz.load.v = dz.cap; dz.load.g = dz.load.r = 0; } // a full blade again, as the checks of the ripper expect: it rides over the ground and cuts none
  S.fleet = S.fleet.filter(id => id !== 'truck'); S.up.sluice = 0; applyUpgrades(); // the plant is gone again, the dozer stays for the ripper
  // a shovel will not cut hardpan. (Bare hardpan made by hand: the books are not checked after this.)
  for (let ix = 216; ix <= 268; ix++) for (let iz = 122; iz <= 150; iz++) { const i = vi(ix, iz); fill[i] = fgold[i] = frock[i] = 0; base[i] = orig[i] - dG[i] - 0.3; setH(i); touch(ix, iz); } // a floor of bare hardpan, 13 m by 7 m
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
  tailAcc = 0; v0 = vol(); made = gold(); S.up.ripper = 1; park(dz, 56.5, 34, 0); dz.rip = true; const h0 = groundAt(60.1, 34.1), ih = vi(241, 136); inp.w = 1; run(300); inp.w = 0; dz.rip = false;
  const a3 = dig(newLoad(), 1, 60.25, hgt[ih] - 0.2, 34, 0.3, Infinity, 1);
  ok(fill[ih] > 0.4 && topType(ih) === T_FILL && a3 > 0 && Math.abs(vol() + a3 - v0) < 0.02 && Math.abs(gold() - made) < 50, 'the ripper turns hardpan to loose dirt where it lies, and then a shovel digs it: ' + fill[ih].toFixed(2) + ' m loosened, dozer at x ' + dz.x.toFixed(1) + ', shovel took ' + a3.toFixed(3) + ', top is ' + T_NAME[topType(ih)] + ', books ' + (vol() + a3 - v0).toExponential(1));
  // the rock breaker on reef quartz
  let reef = -1; for (let i = 0; i < NV && reef < 0; i++) if (kind[i] === 2 && i % VZ > 110 && i % VZ < 160) reef = i;
  const rx = ((reef / VZ) | 0) * CS, rz = (reef % VZ) * CS; S.up.breaker = 1;
  for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { const i = reef + a * VZ + b; if (kind[i] === 2) { base[i] = orig[i] - dF[i]; setH(i); touch((i / VZ) | 0, i % VZ); } } // the cover stripped off the reef
  park(v, rx - 3.6, rz, 0); v.cab = 0; PL.veh = v; v.tool = 1; v0 = vol(); made = gold();
  inp.C = { x: rx, z: rz }; inp.dig = 1; run(900); inp.dig = 0; v.tool = 0;
  ok(reef >= 0 && fill[reef] > 0.3 && frock[reef] > 0.05 && Math.abs(vol() - v0) < 0.02 && Math.abs(gold() - made) < 0.05, 'the rock breaker shatters reef quartz to rubble where it stands: ' + fill[reef].toFixed(2) + ' m loosened, ' + frock[reef].toFixed(2) + ' m of it rubble, at x ' + rx.toFixed(1) + ', books ' + (vol() - v0).toExponential(1) + ' m3 $' + (gold() - made).toExponential(1));
  inp.C = null; PL.veh = null; S.fleet = ['mini']; S.up.ripper = S.up.breaker = 0; applyUpgrades(); // back to a hand outfit with a mini excavator
  { // the blade of the mini excavator, on the hardpan floor: held down it cuts a heap that stands above the tracks and carries it, and let go it lays the load out
    for (let ix = 236; ix <= 240; ix++) for (let iz = 134; iz <= 138; iz++) lay(ix, iz, 0.4, 0, 0);
    park(v, 55.5, 34, 0); v.cab = 0; v0 = vol(); made = gold(); PL.veh = v; const h0 = groundAt(59.5, 34); inp.w = inp.f = 1; run(120); const got = v.bl.load.v, h1 = groundAt(59.5, 34); inp.f = 0; run(90); inp.w = 0; PL.veh = null;
    ok(got > 0.5 * YDV && got <= v.bl.cap + 1e-9 && h1 < h0 - 0.05 && v.bl.load.v === 0 && Math.abs(vol() - v0) < 0.02 && Math.abs(gold() - made) < 0.05, 'the blade of the mini excavator cuts a heap and carries it while F is held, and lays it out when F is let go: ' + (got / YDV).toFixed(1) + ' yd carried, the heap ' + (h0 - h1).toFixed(2) + ' m lower'); }
  { // the new iron: a wheel loader, belts, a monitor, a dredge and a trommel
    S.fleet = ['mini', 'loader', 'mon', 'dredge']; S.up.sluice = 1; S.up.belt = 2; applyUpgrades(); SITE = null; tickPlant();
    const ld = VEHS.find(q => q.kind === 'loader'), mn = VEHS.find(q => q.kind === 'mon'), dr = VEHS.find(q => q.kind === 'dredge'), park = (m, x, z, yaw) => { m.x = x; m.z = z; m.yaw = yaw; m.y = pose(x, z, yaw, m.hl, m.hw).y; m.pitch = m.roll = 0; }, took = () => HOP.v + S.tail * YDV;
    const books = () => Math.abs(vol() - v0) < 0.02 && Math.abs(gold() - made) < 0.05, cs = Math.cos(SL.yaw), sn = Math.sin(SL.yaw);
    { // the loader takes a heap and none of the ground under it, and tips it into the hopper
      for (let ix = 104; ix <= 114; ix++) for (let iz = 180; iz <= 188; iz++) lay(ix, iz, 0.5, 0.5, 0); v0 = vol(); made = gold();
      const ib = vi(108, 184), b0 = base[ib]; park(ld, 21, 46, 0); PL.veh = ld; inp.dig = inp.w = 1; run(200); inp.dig = inp.w = 0; const got = ld.load.v, kept = base[ib] === b0 && fill[ib] < 0.01 && books();
      const d = HOP_R + ld.hl - 0.3, in0 = took(); park(ld, SL.x - cs * d, SL.z - sn * d, SL.yaw); inp.dump = 1; run(120); inp.dump = 0; PL.veh = null;
      ok(got > 10 * YDV && kept && ld.load.v === 0 && Math.abs(took() - in0 - got) < 1e-6 && books(), 'a wheel loader scoops a heap of loose dirt and none of the ground under it, and tips it into the hopper: ' + (got / YDV).toFixed(1) + ' yd'); }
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
      ok(stuck && went > 0.5 && bow >= DR.draft && S.gold > s0 && S.tail - t0 > 40 && dr.load.v === 0 && !PL.veh && wat[nearI(PL.x, PL.z)] < 0.15 && books(), 'a dredge in the shallows of the creek sits aground until it digs: in 25 s it went ' + went.toFixed(1) + ' m, washed ' + (S.tail - t0).toFixed(0) + ' yd for $' + (S.gold - s0).toFixed(0) + ', and the miner steps off it onto dry ground'); }
    { // a trommel washes at its own pace whatever is in the hopper, and the rock comes out of the drum on its own heap with its gold
      S.up.sluice = 3; SITE = null; tickPlant(); HOP.v = 20 * YDV; HOP.r = 10 * YDV; HOP.g = 100; v0 = vol(); made = gold(); const s0 = S.gold, t0 = S.tail; run(120); const t2 = S.tail - t0; run(360);
      let rv = 0, rg = 0; for (let ix = 0; ix <= NX; ix++) for (let iz = 0; iz <= NZ; iz++) { const i = vi(ix, iz); if (frock[i] > 0 && Math.hypot(ix * CS - SITE.R[0], iz * CS - SITE.R[1]) < 4) { rv += frock[i] * CELL; rg += fgold[i]; } }
      ok(Math.abs(t2 - FEED[3]) < 0.1 && Math.abs(S.tail - t0 - 10) < 0.01 && Math.abs(S.gold - s0 - 50 * REC.sluice) < 0.01 && rv > 9.5 * YDV && rg > 47 && HOP.v === 0 && books(), 'a trommel washes ' + (2 * t2 * 30).toFixed(0) + ' yards a minute of dirt with rock in it, and the rock rolls out on its own heap, unwashed: ' + (rv / YDV).toFixed(1) + ' yd of it, with $' + rg.toFixed(0)); }
    S.fleet = ['mini']; S.up.sluice = S.up.belt = 0; applyUpgrades(); put(40, 41.5);
  }
  // the books: lease, bank, catalog, freeze-up, save
  ok([1, 2, 3, 4, 12].map(leaseFor).join() === '300,400,500,650,5400' && creditFor(1) === 5000 && creditFor(12) === 27000, 'the lease starts at $300 and rises 30% a season; the bank lends $5,000 in season 1');
  { // prices: to work up to the biggest model of a kind, selling each machine for the next, costs within 2% of what the ladder of upgrades did before machines were sold one by one
    const was = { ex: 22800, dozer: 27400, truck: 8400 }, now = k => MACH.filter(m => m.kind === k).reduce((a, m, i, all) => a + (i < all.length - 1 ? m.c / 2 : m.c), 0);
    ok(Object.keys(was).every(k => Math.abs(now(k) / was[k] - 1) < 0.02) && CAT.reduce((a, c) => a + c.tiers.reduce((b, t) => b + (t.c || 0), 0), 0) === 50650, 'working up to the biggest machine of a kind costs what it did: ' + Object.keys(was).map(k => money(now(k))).join(', ') + ', and all the gear costs $50,650'); }
  { // the catalog sells any machine at any time, and any number of them; a line of gear sells any step above the one owned
    const keep = [S.cash, S.spent, S.fleet.slice(), { ...S.up }]; S.cash = 50000; S.spent = 0;
    const two = buy('m:dozer2') && buy('m:dozer2') && VEHS.filter(q => q.mid === 'dozer2').length === 2 && !owns('truck'), step = buy('force:3') && S.up.force === 3 && !buy('force:1') && !buy('ripper:9');
    const paid = 50000 - S.cash; S.cash = 1e6; while (buy('m:truck'));
    ok(two && step && paid === S.spent - (S.fleet.length - 3) * 1900 && paid === 19000 + 6900 && S.fleet.length === FLEET_MAX && !buy('m:tank') && !buy('crush:1'), 'the catalog sells two Big Dozers before any small one, the Heavy Rams straight off for the price of all three steps, and no more than ' + FLEET_MAX + ' machines: ' + money(paid) + ' paid');
    { const c1 = S.cash, sp1 = S.spent, sold = buy('s:truck'); // a machine sells back at half its price, and the outfit is worth the same after as before
      ok(sold && S.cash === c1 + 950 && S.spent === sp1 - 1900 && S.fleet.length === FLEET_MAX - 1 && VEHS.length === FLEET_MAX - 1 && !buy('s:shovel') && !buy('s:nothing'), 'a Dump Truck sells back for half its price, and a machine that is not on the claim does not sell'); }
    [S.cash, S.spent, S.fleet] = keep; Object.assign(S.up, keep[3]); applyUpgrades(); }
  let drawn = true; try { updateHud(); openShop(false); hideModal(); S.mode = 'play'; } catch (e) { drawn = e.message; }
  S.spent = 1800; ok(drawn === true && Math.abs(estate() - (S.cash - S.loan + 900)) < 0.01, 'the HUD and the catalog draw, and the outfit counts at half of what was paid for it: ' + drawn);
  S.t = SEASON_LEN; S.intN = 0; S.int = 0; S.loan = 5000; S.cash = 5000; const due0 = loanDue(); for (let k = 0; k < 4; k++) accrue();
  ok(Math.round(S.loan) === 5628 && Math.round(loanDue()) === 1128 && Math.abs(due0 - loanDue()) < 0.01, '$5,000 borrowed on day 1 grows to ' + money(S.loan) + ', and ' + money(loanDue()) + ' of it is due at freeze-up');
  S.gold = 2200; S.t = DT / 2; const want = S.cash + 2200 * saleMult() - leaseFor(S.season) - loanDue(); tick();
  ok(S.mode === 'summary' && Math.abs(S.cash - want) < 0.01 && Math.round(S.loan) === 4500, 'freeze-up sells the gold, pays the bank and the lease: cash ' + money(S.cash) + ', still owed ' + money(S.loan));
  S.up.pump = 1; Object.assign(PU, { on: true, x: 50, z: 37.5, yaw: 1 }); S.up.belt = 1; BELTS.push(Object.assign(newBelt(), { on: true, x: 30, z: 40, yaw: 2 }));
  const KEY = 'paystreak-iso-selftest', hs = sum(hgt), gs = sum(fgold), ws = sum(wat), cash = S.cash; save(KEY);
  S.cash = -1; S.fleet = []; for (let i = 0; i < NV; i += 7) { base[i] -= 0.2; fgold[i] += 1; } wat.fill(0); wetBox(); PU.on = false; PU.x = 0; BELTS.length = 0;
  const back = load(KEY); try { localStorage.removeItem(KEY); } catch (e) {}
  ok(back && S.cash === cash && S.fleet.join() === 'mini' && Math.abs(sum(hgt) - hs) * CELL < 0.05 && Math.abs(sum(fgold) - gs) < 0.01, 'a save brings back the ground as it was dug, its gold and the books: off by ' + ((sum(hgt) - hs) * CELL).toExponential(1) + ' m3');
  ok(back && ws > 100 && Math.abs(sum(wat) - ws) < 1e-3 && wb[1] > wb[0] && PU.on && PU.x === 50 && PU.z === 37.5 && PU.yaw === 1 && BELTS.length === 1 && BELTS[0].on && BELTS[0].x === 30 && BELTS[0].yaw === 2, 'and the water where it stood, and the pump and the belt where they were set: ' + (sum(wat) * CELL).toFixed(0) + ' m3 of water');
  hideModal(); S.mode = 'play'; S.t = 1e9;
  testing = false; inp.C = null; cam.yaw = cam.yawT = Math.PI * 0.75;
  { const js = JSON.stringify({ accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }, { bufferView: 1, componentType: 5126, count: 3, type: 'VEC3' }, { bufferView: 2, componentType: 5123, count: 3, type: 'SCALAR' }], bufferViews: [{ byteOffset: 0 }, { byteOffset: 36 }, { byteOffset: 72 }], materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 0.5, 0, 1] } }], meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }], nodes: [{ name: 'boom', mesh: 0 }] });
    const jb = new TextEncoder().encode(js + ' '.repeat((4 - js.length % 4) % 4)), buf = new ArrayBuffer(28 + jb.length + 80), dv = new DataView(buf); new Uint8Array(buf, 20).set(jb);
    [0x46546C67, 2, buf.byteLength, jb.length, 0x4E4F534A].forEach((w, k) => dv.setUint32(k * 4, w, true)); dv.setUint32(20 + jb.length, 80, true); dv.setUint32(24 + jb.length, 0x004E4942, true);
    const b0 = 28 + jb.length; [0, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1].forEach((w, k) => dv.setFloat32(b0 + k * 4, w, true)); [2, 1, 0].forEach((w, k) => dv.setUint16(b0 + 72 + k * 2, w, true));
    let m = null, bad = false; try { m = parseGLB(buf).boom[0]; } catch (e) { m = { P: [], N: [], col: [e.message] }; } try { parseGLB(new ArrayBuffer(40)); } catch (e) { bad = true; }
    ok(m.P.join() === '0,2,0,1,0,0,0,0,0' && m.N.join() === '0,0,1,0,0,1,0,0,1' && m.col.join() === '1,0.5,0' && bad, 'a glTF file reads into parts: triangles by index, normals, and the ink of each material: ' + m.col.join()); }
  { // co-op: what a host sends of the ground, the water and the loose dirt, a guest reads back the same
    GROUND.forEach((g, a) => sent[a].set(g)); const i = vi(200, 40), was = GROUND.map(g => g[i]); base[i] -= 0.3; fill[i] += 0.11; fgold[i] += 2; const want = GROUND.map(g => g[i]), gm = packGround();
    GROUND.forEach((g, a) => { g[i] = was[a]; }); unpackGround(gm); const gOk = new Uint32Array(gm, 0, 2)[1] === 1 && GROUND.every((g, a) => g[i] === want[a]) && hgt[i] === Math.fround(base[i] + fill[i]) && !packGround();
    GROUND.forEach((g, a) => { g[i] = was[a]; }); setH(i);
    const w0 = wat.slice(), wm = packWater(); wat.fill(0); unpackWater(wm); let wd = 0, wn = 0; for (let k = 0; k < NV; k++) { wd = Math.max(wd, Math.abs(wat[k] - w0[k])); if (w0[k] > 0) wn++; } wat.set(w0); wetBox();
    spawnBall(40.3, 3.21, 17.7, 0, 0, 0, 0, 1); const bm = packBalls(), real = balls.splice(0); unpackBalls(bm); const gb = balls[real.length - 1], bOk = balls.length === real.length && Math.hypot(gb.p.x - 40.3, gb.p.y - 3.21, gb.p.z - 17.7) < 0.005 && gb.rk && gb.n === (real[real.length - 1].n & 65535);
    balls.length = 0; balls.push(...real); killBall(balls.length - 1);
    ok(gOk && wn > 100 && wd < 6e-4 && bOk && !buy('nothing') && !buy('retire'), 'co-op: a guest reads back the ground, the water and the loose dirt as the host sent them, and the catalog sells nothing it does not list: water off by at most ' + (wd * 1000).toFixed(2) + ' mm over ' + wn + ' points');
  }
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
const GROUND = [base, fill, fgold, frock], sent = [F32(), F32(), F32(), F32()]; // sent: the ground as the guests last had it
const EASE_LIN = ['x', 'y', 'z', 'pitch', 'roll', 'd', 'ty', 'blade', 'tip', 'lift'], EASE_ANG = ['face', 'yaw', 'cab'], EASED = new Set([...EASE_LIN, ...EASE_ANG]); // what a guest draws gliding to its place, not jumping
const KEYS = ['w', 'a', 's', 'd', 'dig', 'dump', 'e', 'f'], EDGES = ['e', 'r', 'q', 'h', 't', 'p', 'v', 'click', 'wheel'], MINE = new Set(['gait', 'gaitW', 'veh', 'dig', 'dump']); // MINE: what a guest keeps its own count of
const flatOf = o => { const r = {}; for (const k in o) { const t = typeof o[k]; if (t === 'number' || t === 'boolean' || t === 'string') r[k] = o[k]; } return r; };
const round3 = (k, v) => typeof v === 'number' ? Math.round(v * 1e3) / 1e3 : v;
function send(m) { if (NET.ws && NET.ws.readyState === 1) NET.ws.send(m.byteLength === undefined ? JSON.stringify(m, round3) : m); }
// Ground: each column that changed since the last send, as its number and then its base, fill, gold and rock.
function packGround() {
  const idx = []; for (let i = 0; i < NV; i++) if (base[i] !== sent[0][i] || fill[i] !== sent[1][i] || fgold[i] !== sent[2][i] || frock[i] !== sent[3][i]) idx.push(i);
  const n = idx.length, buf = new ArrayBuffer(8 + n * 20), I = new Uint32Array(buf, 0, 2 + n), V = new Float32Array(buf, 8 + n * 4); I[0] = 1; I[1] = n;
  idx.forEach((i, k) => { I[2 + k] = i; for (let a = 0; a < 4; a++) V[k * 4 + a] = sent[a][i] = GROUND[a][i]; });
  return n ? buf : null;
}
function unpackGround(buf) {
  const n = new Uint32Array(buf, 0, 2)[1], I = new Uint32Array(buf, 8, n), V = new Float32Array(buf, 8 + n * 4, n * 4);
  for (let k = 0; k < n; k++) { const i = I[k]; if (i >= NV) continue; for (let a = 0; a < 4; a++) GROUND[a][i] = V[k * 4 + a]; setH(i); gsurf[i] = surfGold(i); }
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
  balls.forEach((b, k) => { const p = b.translation(); o.set([p.x * 500, (p.y + 30) * 500, p.z * 500, b.n & 65535, b.shade | (b.rk ? 4 : 0) | (b.g > BV / YDV * 40 ? 8 : 0)], 4 + k * 5); });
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
    b.p.x = x0 + (x - x0) * g; b.p.y = y0 + (y - y0) * g; b.p.z = z0 + (z - z0) * g; b.n = o[j + 3]; b.shade = fl & 3; b.rk = fl & 4; b.g = fl & 8 ? 1e9 : 0;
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
  ws.onclose = () => netDown(NET.why || (host ? 'The co-op server is gone. The claim is yours alone.' : 'The host has left, or no one hosts a game here yet.'));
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
      addPlayer(m.n); NET.sj = ''; send({ t: 'full', to: m.n, d: pack() }); toast('A miner has come onto the claim. That makes ' + PLAYERS.length + '.', 4200, 1);
    } else if (m.t === 'bye' && p) { dropPlayer(p); NET.guests--; toast('A miner has left the claim.', 4200, 1); }
    return;
  }
  if (!p) return;
  if (m.t === 'ping' && Number.isFinite(m.c)) { send({ t: 'pong', to: p.n, c: m.c }); p.net = [m.pg, m.lg].map(x => Number.isFinite(x) ? clamp(Math.round(x), 0, 9999) : null); }
  else if (m.t === 'buy') { turn(p); const ok = buy(String(m.k)); turn(ME); if (ok && shopOpen) shopOpen(); }
  else if (m.t === 'in' && Array.isArray(m.i)) {
    KEYS.forEach((k, j) => { p.inp[k] = m.i[j] ? 1 : 0; }); if (Number.isFinite(m.yaw)) p.inp.yaw = m.yaw; if (m.C && Number.isFinite(m.C[0]) && Number.isFinite(m.C[1])) p.inp.C = { x: m.C[0], z: m.C[1] };
    for (const k of EDGES) if (m.e && Number.isFinite(m.e[k])) p.edge[k] = (p.edge[k] || 0) + clamp(m.e[k], -12, 12);
    if (document.hidden) step(performance.now()); // a hidden page gets no frames: the guests' messages keep the claim running
  }
}
function hostSend(ts) {
  if (ts - NET.at < 30) return; NET.at = ts;
  const { mode, time, seed, t, gold, tail, ...books } = S, sj = JSON.stringify(books, round3);
  const m = { t: 'st', ts, hm: mode, time, c: [t, gold, tail], HOP, SL, PU, B: BELTS.map(b => ({ on: b.on, x: b.x, z: b.z, yaw: b.yaw, v: b.load.v, r: b.load.r, run: b.run })), pl: [washing, pumping, tailBuried, washAt], ev: NET.ev, V: VEHS.map(v => ({ ...flatOf(v), load: v.load, bl: v.bl })),
    P: PLAYERS.map(p => ({ ...flatOf(p), veh: VEHS.indexOf(p.veh), load: p.load, aim: p.aim, placing: p.placing && { k: p.placing.k, n: p.placing.n, yaw: p.placing.yaw }, dig: p.inp.dig, dump: p.inp.dump })) };
  if (sj !== NET.sj) { NET.sj = sj; m.S = books; } send(m); NET.ev = []; // the record goes first: the balls after it take its time
  const g = packGround(); if (g) send(g); send(packBalls()); if (ts - NET.wat > 200) { NET.wat = ts; send(packWater()); }
}
function guestMsg(e) {
  if (typeof e.data !== 'string') { if (NET.ready) [, unpackGround, unpackWater, unpackBalls][new Uint32Array(e.data, 0, 1)[0]](e.data); return; }
  const m = JSON.parse(e.data);
  if (m.t === 'pong') { if (m.to === NET.n) NET.ping = Math.round(performance.now() - m.c); } else if (m.t === 'id') NET.n = m.n; else if (m.t === 'no') NET.why = m.why; else if (m.t === 'st' && NET.ready) guestState(m);
  else if (m.t === 'full' && m.to === NET.n) {
    if (!unpack(m.d)) { NET.why = 'The claim did not come through whole.'; NET.ws.close(); return; }
    balls.length = 0; BF.length = 0; flush();
    NET.ready = booted = true; $('hud').hidden = false; hideModal(); S.mode = 'play';
  }
}
// A guest draws the claim NET.lag ms behind the host's newest record, between the two records either side of that moment, so records that come late or bunched still draw smooth.
// ponytail: the guest's own miner is drawn NET.lag behind as well, on top of the trip to the host and back. Move it at once on the guest, and correct it from the host, if it feels slow.
// NET.lag is not fixed: each guest sets its own from how unevenly its records come (NET.jit), so a steady line draws close behind and a rough one waits longer.
const LAG_MIN = 50, LAG_MAX = 300, LAG_JIT = 4; // LAG_JIT: how many times the usual unevenness the guest waits out. More: fewer stalls, further behind
// A miner or a machine takes on what the host says of it. Where it stands is kept aside (H, the last few records with their times) and drawn between them in guestStep.
function took(o, d, t) { for (const k in d) if (!(o.H && EASED.has(k)) && !MINE.has(k)) o[k] = d[k]; (o.H ||= []).push([t, d]); if (o.H.length > 12) o.H.shift(); }
// The records either side of rt, and how far rt lies from the first toward the second. Before the first: the first. Past the last: the last.
function between(H, rt) { let i = 0; while (i < H.length - 1 && H[i + 1][0] <= rt) i++; const a = H[i], b = H[i + 1] || a; return [a, b, b === a ? 0 : clamp((rt - a[0]) / (b[0] - a[0]), 0, 1)]; }
function guestState(m) {
  const d = m.ts - performance.now(); NET.ts = m.ts; NET.off = NET.off === null || Math.abs(d - NET.off) > 500 ? d : NET.off + (d - NET.off) * 0.05; // NET.off: the host's clock less this one, as this guest reckons it
  NET.jit += (Math.min(500, Math.abs(d - NET.off)) - NET.jit) * 0.05; NET.lag += (clamp(33 + LAG_JIT * NET.jit, LAG_MIN, LAG_MAX) - NET.lag) * 0.02; // slowly, so the claim never visibly speeds up or slows down
  if (Math.abs(m.time - S.time) > 0.25) S.time = m.time; [S.t, S.gold, S.tail] = m.c;
  if (m.S) { Object.assign(S, m.S); stake(); $('detWrap').hidden = S.up.discover < 1; const sig = JSON.stringify([S.cash, S.loan, S.up, S.fleet, S.land, S.deed, S.season]); if (sig !== NET.sig) { NET.sig = sig; if (shopOpen) shopOpen(); } }
  VEHS.length = m.V.length; m.V.forEach((d, i) => { if (!VEHS[i] || VEHS[i].kind !== d.kind || VEHS[i].tier !== d.tier) VEHS[i] = {}; took(VEHS[i], d, m.ts); });
  const old = new Map(PLAYERS.map(p => [p.n, p])); PLAYERS.length = 0;
  for (const d of m.P) { const p = old.get(d.n) || newPlayer(d.n); took(p, d, m.ts); p.veh = VEHS[d.veh] || null; if (p.n !== NET.n) { p.inp.dig = d.dig; p.inp.dump = d.dump; } PLAYERS.push(p); }
  ME = PLAYERS.find(p => p.n === NET.n) || PLAYERS[0]; turn(ME);
  Object.assign(HOP, m.HOP); Object.assign(SL, m.SL); Object.assign(PU, m.PU); [washing, pumping, tailBuried, washAt] = m.pl;
  BELTS.length = 0; for (const d of m.B || []) BELTS.push({ ...d, load: { v: d.v, g: 0, r: d.r }, st: d.on ? beltSite(d.x, d.z, d.yaw) : null });
  for (const [to, k, ...a] of m.ev) if (to < 0 || to === NET.n) { if (k === 's') { if (AC && SFX[a[0]]) SFX[a[0]](a[1] ?? undefined); } else (k === 't' ? toast : k === 'f' ? floater : puff)(...a); }
  // the season is the host's: its winter is every miner's winter, spent in the catalog
  const winter = m.hm === 'summary' || m.hm === 'title';
  if (m.hm === 'over') { NET.why = 'The claim is closed: the host has sold up, or lost the ground.'; NET.ws.close(); }
  else if (winter && S.mode !== 'summary') { S.mode = 'summary'; openShop(true); } else if (!winter && S.mode === 'summary') { hideModal(); S.mode = 'play'; }
}
function ease(o, rt) {
  if (!o.H) return; const [[, A], [, B], f0] = between(o.H, rt), f = Math.hypot(B.x - A.x, B.z - A.z) > 3 ? 1 : f0; // a hop or a recovery: no gliding across the claim
  for (const k of EASE_LIN) if (k in B) { const a = A[k] ?? B[k]; o[k] = a + (B[k] - a) * f; }
  for (const k of EASE_ANG) if (k in B) { const a = A[k] ?? B[k]; o[k] = a + Math.atan2(Math.sin(B[k] - a), Math.cos(B[k] - a)) * f; }
}
// A guest's step: no world to run. It ages the words and specks, glides the miners and machines to where the host has them, works out its own cursor, and sends its hands.
function guestStep(dt) {
  S.time += dt; for (NET.fx = Math.min(0.1, NET.fx + dt); NET.fx >= DT; NET.fx -= DT) tickFx();
  if (!NET.ready) return;
  if (!testing) inp.C = pick() || inp.C;
  const rt = performance.now() + NET.off - NET.lag; for (const o of PLAYERS) ease(o, rt); for (const o of VEHS) ease(o, rt); showBalls(rt);
  if (PL.placing && inp.C && FIX[PL.placing.k]) PL.placing.st = FIX[PL.placing.k].site(inp.C.x, inp.C.z, PL.placing.yaw);
  if (S.up.sluice && SL.on) { if (--siteT <= 0 || !SITE) { siteT = 6; SITE = sluiceSite(SL.x, SL.z, SL.yaw); } } else SITE = null;
  if (S.up.discover >= 3) tickSurvey(16);
  if ((NET.pingT += dt) >= 1) { NET.pingT = 0; send({ t: 'ping', c: performance.now(), pg: NET.ping, lg: NET.lag }); } // ping: there to the host and back, through the relay
  if ((NET.sendT += dt) < 1 / 30) return; NET.sendT = 0;
  const on = S.mode === 'play'; send({ t: 'in', i: KEYS.map(q => on ? inp[q] : 0), C: inp.C && [inp.C.x, inp.C.z], yaw: cam.yaw, e: on ? edge : {} }); for (const q in edge) delete edge[q];
}

// ---------- main loop
let last = 0, acc = 0;
const live = () => S.mode === 'play' || NET.guests > 0 && (S.mode === 'shop' || S.mode === 'help'); // with company on the claim the clock does not stand still behind the host's catalog
function step(ts) {
  const dt = Math.min(0.1, (ts - last) / 1000); last = ts;
  if (NET.role === 'guest') guestStep(dt);
  else if (live()) {
    if (S.mode !== 'play') { for (const k of KEYS) inp[k] = 0; for (const k in edge) delete edge[k]; } // the host's own miner stands while the host reads
    acc += dt; let n = 0; while (acc >= DT && n < 3 && live()) { tick(); acc -= DT; n++; } if (n === 3) acc = 0;
  } else for (const p of PLAYERS) for (const k in p.edge) delete p.edge[k]; // the clock stands still behind the catalog and the help page
  if (NET.guests) hostSend(ts);
  if (engine) { const v = S.mode === 'play' && PL.veh; engine.g.gain.value = v ? 0.035 + 0.05 * Math.max(v.thr, v.strain || 0) : 0; if (v) engine.o.frequency.value = 42 + Math.abs(v.moved) * 7 + v.thr * 12 - (v.strain || 0) * 9; } // rising with speed, lugging under strain
}
function frame(ts) { step(ts); render(); requestAnimationFrame(frame); }
fetch('/version').then(r => r.ok ? r.json() : null).catch(() => null).then(v => { $('ver').textContent = v ? 'build ' + v.id + ' · ' + v.at.slice(0, 16).replace('T', ' ') + ' UTC' : 'local build'; });
R.init().then(() => {
  const st = QS.has('selftest'); if (st) S.seed = 12345;
  genWorld(); initWorld(); initGL(); ['excavator', 'dozer', 'truck', 'miner'].forEach(loadModel);
  PL.y = groundAt(PL.x, PL.z); cam.t = [PL.x, PL.y + 1, PL.z];
  for (let i = 0; i < 12; i++) $('det').appendChild(document.createElement('i'));
  if (st) { testing = true; boot(false); startSeason(); selfTest(); }
  else if (NET.role === 'guest') { showModal('<h2>Joining the claim…</h2><p class="sub">Asking the host for the ground.</p>'); netOpen(); } else showTitle();
  requestAnimationFrame(ts => { last = ts; frame(ts); });
});
