// Paystreak isometric spike: earth and one excavator. Open iso/index.html. iso/index.html?selftest runs the checks.
// Physics: Rapier3D (vendor/rapier3d.js). World units are metres, y points up.
// As in the 2D game the grid is the truth. The ground is a grid of heights, loose dirt is balls, and resting balls pack back into the grid as fill.
'use strict';
const R = RAPIER3D;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => scale(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));

// ---------- constants
const N = 128, NV = N + 1, CS = 0.25, L = N * CS, HALF = L / 2, CELL = CS * CS, DT = 1 / 60; // a square of ground 32 m on a side
// One ball stands for BV of loose dirt: its own volume and the gaps around it in a pile. KEEP: balls left lying before the oldest pack into the ground.
const BALL_R = 0.1, BV = 4 / 3 * Math.PI * BALL_R ** 3 / 0.6, MAX_BALLS = 1200, KEEP = 900;
// Strata by depth under the first surface: [bottom, bucket work per volume as a multiple of topsoil, name]. Under the last is bedrock, which nothing digs.
const STRATA = [[0.75, 1, 'topsoil'], [2.6, 2, 'gravel'], [6, 7, 'hardpan']], ROCK = 6, T_FILL = 0.6;
const REPOSE = 1, STAND = 2; // rise over run: loose fill slumps to 45 degrees, undug ground stands at about 63
const BITE = 0.25, WRIST = 0.7, MAXT = 0.65; // how far the bucket presses into the ground, wrist above the bucket tip, steepest tilt the tracks take (rad)
const MU = +new URLSearchParams(location.search).get('mu') || 0.4; // friction of loose dirt: sets how steep a heap of balls stands. Try iso/index.html?mu=0.3
const CUT_R = 2.4; // how far around the bucket or the machine, on the screen, ground that hides them is drawn see-through

// ---------- ground: heights at the grid points. base: top of undug ground. fill: loose ground lying on it. hgt = base + fill.
const orig = new Float32Array(NV * NV), base = new Float32Array(NV * NV), fill = new Float32Array(NV * NV), hgt = new Float32Array(NV * NV);
const vi = (ix, iz) => ix * NV + iz, setH = i => { hgt[i] = base[i] + fill[i]; };
for (let ix = 0; ix <= N; ix++) for (let iz = 0; iz <= N; iz++) { const x = ix * CS - HALF, z = iz * CS - HALF; orig[vi(ix, iz)] = 0.5 * Math.sin(x * 0.21 + 1) * Math.cos(z * 0.17) + 0.2 * Math.sin(x * 0.5 + z * 0.4); }
base.set(orig); hgt.set(orig);
// Height of the ground at a point, on the same triangles Rapier makes of the grid: each cell is split from (ix+1, iz) to (ix, iz+1).
function groundAt(x, z) {
  const gx = clamp((x + HALF) / CS, 0, N - 1e-4), gz = clamp((z + HALF) / CS, 0, N - 1e-4), ix = gx | 0, iz = gz | 0, fx = gx - ix, fz = gz - iz, i = vi(ix, iz);
  const a = hgt[i], b = hgt[i + NV], c = hgt[i + 1], d = hgt[i + NV + 1];
  return fx + fz < 1 ? a + (b - a) * fx + (c - a) * fz : d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
}
function strataAt(i) { if (fill[i] > 0.02) return [0, T_FILL, 'loose fill']; const d = orig[i] - base[i]; for (const s of STRATA) if (d < s[0] - 1e-3) return s; return [0, Infinity, 'bedrock']; }
let changed = false, glDirty = true; const box = [1e9, -1e9, 1e9, -1e9]; // grid points changed since the collider was last built
const queued = new Uint8Array(NV * NV), queue = [];
function touch(ix, iz) {
  changed = true; if (ix < box[0]) box[0] = ix; if (ix > box[1]) box[1] = ix; if (iz < box[2]) box[2] = iz; if (iz > box[3]) box[3] = iz;
  for (let a = Math.max(0, ix - 1); a <= Math.min(N, ix + 1); a++) for (let b = Math.max(0, iz - 1); b <= Math.min(N, iz + 1); b++) { const i = vi(a, b); if (!queued[i]) { queued[i] = 1; queue.push(i); } }
}
// Loose dirt of volume vol laid on the ground at a point, shared among the four grid points around it.
function deposit(x, z, vol) {
  const gx = clamp((x + HALF) / CS, 0, N - 1e-4), gz = clamp((z + HALF) / CS, 0, N - 1e-4), ix = gx | 0, iz = gz | 0, fx = gx - ix, fz = gz - iz, h = vol / CELL;
  for (const [dx, dz, w] of [[0, 0, (1 - fx) * (1 - fz)], [1, 0, fx * (1 - fz)], [0, 1, (1 - fx) * fz], [1, 1, fx * fz]]) { const i = vi(ix + dx, iz + dz); fill[i] += h * w; setH(i); touch(ix + dx, iz + dz); }
}
// A bucket of radius rad with its tip at (x, y, z) takes the ground above its bowl. work: what its force can break this tick, in volume of topsoil. room: space left in it.
// Returns the volume taken. hardest: the toughest ground it met.
let hardest = null;
function dig(x, y, z, rad, work, room) {
  const cells = []; let need = 0, want = 0; hardest = null;
  for (let ix = Math.max(0, Math.ceil((x - rad + HALF) / CS)), ix1 = Math.min(N, Math.floor((x + rad + HALF) / CS)); ix <= ix1; ix++)
    for (let iz = Math.max(0, Math.ceil((z - rad + HALF) / CS)), iz1 = Math.min(N, Math.floor((z + rad + HALF) / CS)); iz <= iz1; iz++) {
      const dx = ix * CS - HALF - x, dz = iz * CS - HALF - z, q = (dx * dx + dz * dz) / (rad * rad); if (q > 1) continue;
      const i = vi(ix, iz), w = hgt[i] - (y + 0.6 * rad * q); if (w <= 0) continue;
      const s = strataAt(i), wf = Math.min(w, fill[i]), wv = Math.min(w - wf, base[i] - (orig[i] - ROCK));
      if (!hardest || s[1] > hardest[1]) hardest = s;
      if (wf + wv <= 0) continue;
      cells.push(ix, iz, wf, wv); need += (wf * T_FILL + (wv > 0 ? wv * toughAt(i) : 0)) * CELL; want += (wf + wv) * CELL;
    }
  if (want <= 0) return 0;
  const k = Math.min(1, work / need, room / want);
  for (let c = 0; c < cells.length; c += 4) { const i = vi(cells[c], cells[c + 1]); fill[i] -= cells[c + 2] * k; base[i] -= cells[c + 3] * k; setH(i); touch(cells[c], cells[c + 1]); }
  return want * k;
}
function toughAt(i) { const d = orig[i] - base[i]; for (const s of STRATA) if (d < s[0] - 1e-3) return s[1]; return Infinity; } // toughness of the undug ground at a point, whatever fill lies on it
// Banks too steep to stand run downhill: fill at 45 degrees, undug ground at 63. What moves becomes fill. Volume is kept.
const NX = [1, -1, 0, 0, 1, 1, -1, -1], NZ = [0, 0, 1, -1, 1, -1, 1, -1];
function slump(budget = 4000) {
  while (queue.length && budget-- > 0) {
    const i = queue.pop(); queued[i] = 0; const ix = (i / NV) | 0, iz = i - ix * NV;
    for (let k = 0; k < 8; k++) {
      const jx = ix + NX[k], jz = iz + NZ[k]; if (jx < 0 || jz < 0 || jx > N || jz > N) continue;
      const j = vi(jx, jz), loose = fill[i] > 1e-3, over = hgt[i] - hgt[j] - (k < 4 ? CS : CS * Math.SQRT2) * (loose ? REPOSE : STAND);
      if (over <= 1e-3) continue;
      let amt = over / 2;
      if (loose) { amt = Math.min(amt, fill[i]); fill[i] -= amt; } else { amt = Math.min(amt, base[i] - (orig[i] - ROCK)); if (amt <= 0) continue; base[i] -= amt; }
      fill[j] += amt; setH(i); setH(j); touch(ix, iz); touch(jx, jz);
    }
  }
}

// ---------- physics world
let world, hf, chassis, lost = 0, stepMs = 0, time = 0;
const balls = [];
const hfDesc = () => R.ColliderDesc.heightfield(N, N, hgt, { x: L, y: 1, z: L }).setFriction(MU);
function initWorld() {
  world = new R.World({ x: 0, y: -9.81, z: 0 }); world.timestep = DT;
  hf = world.createCollider(hfDesc());
  for (const [x, z, hx, hz] of [[HALF + 0.5, 0, 0.5, HALF + 1], [-HALF - 0.5, 0, 0.5, HALF + 1], [0, HALF + 0.5, HALF + 1, 0.5], [0, -HALF - 0.5, HALF + 1, 0.5]]) world.createCollider(R.ColliderDesc.cuboid(hx, 40, hz).setTranslation(x, 0, z));
  chassis = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(EX.x, EX.y, EX.z));
  world.createCollider(R.ColliderDesc.cuboid(1.6, 0.55, 1.15).setTranslation(0, 0.6, 0).setFriction(0.5), chassis);
}
function spawnBall(x, y, z, vx, vy, vz) {
  const b = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x, y, z).setLinvel(vx, vy, vz).setLinearDamping(0.2).lockRotations()); // dirt does not roll: with no spin a ball slides against friction, and a heap stands at its angle of repose
  world.createCollider(R.ColliderDesc.ball(BALL_R).setFriction(MU).setRestitution(0), b); b.shade = balls.length % 3; balls.push(b);
}
function packBall(k) { const p = balls[k].translation(); deposit(p.x, p.z, BV); world.removeRigidBody(balls[k]); balls.splice(k, 1); }
function settle() {
  for (let k = 0, n = 0; k < balls.length && balls.length > KEEP && n < 8; k++) if (balls[k].isSleeping()) { packBall(k--); n++; }
  while (balls.length > MAX_BALLS) packBall(0);
}
// The ground changed: build its collider again and wake what rests on the changed part.
// ponytail: the whole 128 x 128 heightfield is rebuilt (about 0.1 ms). Split it into tiles if the claim grows.
function flush() {
  if (!changed) return; changed = false; glDirty = true;
  world.removeCollider(hf, false); hf = world.createCollider(hfDesc());
  const x0 = box[0] * CS - HALF - 0.5, x1 = box[1] * CS - HALF + 0.5, z0 = box[2] * CS - HALF - 0.5, z1 = box[3] * CS - HALF + 0.5;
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

// ---------- excavator. x, z, yaw: where the tracks stand. cab: world heading of the house and arm. d, ty: the bucket tip, as distance out from the boom pivot and height.
// load, cap: m3 of loose dirt in the bucket. force: m3 of topsoil broken out per second.
const EX = { x: 0, z: 0, y: 0, yaw: 0, pitch: 0, roll: 0, cab: 0, d: 3.5, ty: 1.5, load: 0, cap: 0.6, br: 0.55, force: 0.5, L1: 3.4, L2: 2.6, spd: 3, turn: 1.3, swing: 1.6, armSpd: 3.5, blocked: false };
const inp = { w: 0, a: 0, s: 0, d: 0, dig: 0, dump: 0, C: null }; // C: the point of ground under the cursor
// One track is a stiff bar 3 m long lying on the ground under it: it rests on the two high points that carry it, one behind its middle and one ahead.
// So it bridges a ditch, rides over a hump and noses down over a rim. Returns the height of its rear and front ends.
const BAR = [-1.5, -0.75, 0, 0.75, 1.5];
function bar(g, b) {
  const h = BAR.map(a => g(a, b));
  for (let i = 0; i <= 2; i++) for (let j = 2; j <= 4; j++) {
    if (i === j) continue; const m = (h[j] - h[i]) / (BAR[j] - BAR[i]);
    if (h.every((v, k) => v <= h[i] + m * (BAR[k] - BAR[i]) + 1e-6)) return [h[i] - m * (BAR[i] + 1.4), h[i] + m * (1.4 - BAR[i])];
  }
  return [h[2], h[2]];
}
// The machine stands on its two tracks: height and tilt from their four ends. a runs along the heading, b to the side.
function pose(x, z, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw), g = (a, b) => groundAt(x + c * a - s * b, z + s * a + c * b);
  const [bl, fl] = bar(g, -0.9), [br, fr] = bar(g, 0.9);
  return { y: (fl + fr + bl + br) / 4, pitch: Math.atan2((fl + fr - bl - br) / 2, 2.8), roll: Math.atan2((fr + br - fl - bl) / 2, 1.8) };
}
const tilt = p => Math.max(Math.abs(p.pitch), Math.abs(p.roll));
function packUnder() { // tracks press loose dirt into the ground
  const c = Math.cos(EX.yaw), s = Math.sin(EX.yaw);
  for (let k = balls.length - 1; k >= 0; k--) { const p = balls[k].translation(), dx = p.x - EX.x, dz = p.z - EX.z; if (Math.abs(dx * c + dz * s) < 1.75 && Math.abs(dz * c - dx * s) < 1.25 && p.y < EX.y + 0.7) packBall(k); }
}
// ponytail: the tracks follow the ground and refuse a tilt past MAXT. No weight, no sliding, no tipping. Make the machine a dynamic body if the spike earns it.
function drive() {
  const thr = inp.w - inp.s, trn = inp.d - inp.a, now = pose(EX.x, EX.z, EX.yaw); EX.blocked = false;
  if (thr || trn) {
    const v = EX.spd * thr * (1 - 0.6 * Math.min(1, Math.max(0, Math.sin(now.pitch) * thr) * 1.6)); // slower uphill
    let went = false;
    for (const [m, t] of [[1, 1], [1, 0], [0, 1]]) { // both, or only the travel, or only the turn
      if ((m && !thr) || (t && !trn) || (!m && !t)) continue;
      const yaw = EX.yaw + t * trn * EX.turn * DT, nx = clamp(EX.x + m * Math.cos(yaw) * v * DT, -HALF + 2.5, HALF - 2.5), nz = clamp(EX.z + m * Math.sin(yaw) * v * DT, -HALF + 2.5, HALF - 2.5), p = pose(nx, nz, yaw);
      if (tilt(p) < MAXT || tilt(p) <= tilt(now)) { EX.x = nx; EX.z = nz; EX.cab += yaw - EX.yaw; EX.yaw = yaw; went = true; break; }
    }
    if (went) packUnder(); else EX.blocked = true;
  }
  const p = pose(EX.x, EX.z, EX.yaw); EX.y += (p.y - EX.y) * 0.25; EX.pitch += (p.pitch - EX.pitch) * 0.2; EX.roll += (p.roll - EX.roll) * 0.2;
}
// Frame of the machine: P its place, f u s the tracks' forward, up and side, hf the level heading of the arm, cf cs the house on the tilted deck, piv the boom pivot, tip the bucket tip.
function exFrame() {
  const cy = Math.cos(EX.yaw), sy = Math.sin(EX.yaw), cp = Math.cos(EX.pitch), sp = Math.sin(EX.pitch);
  const f = [cy * cp, sp, sy * cp], s0 = [-sy, 0, cy], u0 = cross(s0, f), s = add(scale(s0, Math.cos(EX.roll)), u0, Math.sin(EX.roll)), u = cross(s, f);
  const P = [EX.x, EX.y, EX.z], hf = [Math.cos(EX.cab), 0, Math.sin(EX.cab)], cf = norm(add(hf, u, -dot(hf, u))), cs = cross(cf, u);
  const piv = add(add(P, u, 1.5), cf, 0.7), tip = [piv[0] + hf[0] * EX.d, EX.ty, piv[2] + hf[2] * EX.d];
  return { P, f, u, s, hf, cf, cs, piv, tip };
}
let dumpAcc = 0, dumpK = 0;
function arm() {
  const C = inp.C;
  if (C) { let da = Math.atan2(C.z - EX.z, C.x - EX.x) - EX.cab; da = Math.atan2(Math.sin(da), Math.cos(da)); EX.cab += clamp(da, -EX.swing * DT, EX.swing * DT); }
  const F = exFrame(), digging = inp.dig && EX.load < EX.cap - 1e-6;
  let wd = clamp(C ? Math.hypot(C.x - F.piv[0], C.z - F.piv[2]) : EX.d, 1.6, 5.8);
  // Digging, the tip presses BITE into the ground under it and follows the ground down. Otherwise it is carried clear of the ground.
  let wy = digging ? groundAt(F.tip[0], F.tip[2]) - BITE : Math.max(groundAt(F.tip[0], F.tip[2]), groundAt(F.piv[0] + F.hf[0] * wd, F.piv[2] + F.hf[2] * wd)) + (inp.dump ? 1.7 : 1.2);
  const ry = wy + WRIST - F.piv[1], len = Math.hypot(wd, ry), lim = clamp(len, EX.L1 - EX.L2 + 0.5, EX.L1 + EX.L2 - 0.1); // the arm reaches only so far
  if (len !== lim) { wd *= lim / len; wy = F.piv[1] + ry * lim / len - WRIST; }
  EX.d += clamp(wd - EX.d, -EX.armSpd * DT, EX.armSpd * DT); EX.ty += clamp(wy - EX.ty, -EX.armSpd * DT, EX.armSpd * DT);
  const tx = F.piv[0] + F.hf[0] * EX.d, tz = F.piv[2] + F.hf[2] * EX.d, g = groundAt(tx, tz);
  EX.ty = Math.max(EX.ty, digging ? g - BITE : g + 0.05);
  hardest = null;
  if (digging) {
    EX.load += dig(tx, EX.ty, tz, EX.br, EX.force * DT, EX.cap - EX.load);
    for (let k = balls.length - 1, n = 0; k >= 0 && n < 10 && EX.load + BV <= EX.cap; k--) { // loose dirt at the bucket goes into it
      const p = balls[k].translation(); if (Math.hypot(p.x - tx, p.y - EX.ty - 0.2, p.z - tz) > EX.br + 0.15) continue;
      world.removeRigidBody(balls[k]); balls.splice(k, 1); EX.load += BV; n++;
    }
  }
  if (inp.dump && EX.load > 0 && EX.ty > g + 0.6) {
    dumpAcc += 90 * DT;
    for (; dumpAcc >= 1 && EX.load > 0; dumpAcc--) {
      if (EX.load < BV) { deposit(tx, tz, EX.load); EX.load = 0; break; } // the last of it, less than one ball
      const a = (dumpK % 4 - 1.5) * 0.24, b = ((dumpK >> 2) % 2 - 0.5) * 0.3, j = Math.sin(dumpK * 12.9898) * 0.3; dumpK++; // eight places across the bucket in turn, so no two balls start in the same spot
      spawnBall(tx + F.hf[0] * b - F.hf[2] * a, EX.ty + 0.1, tz + F.hf[2] * b + F.hf[0] * a, j, -3, -j); EX.load -= BV;
    }
  } else dumpAcc = 0;
}
function quat(X, Y, Z) { // rotation that takes the x, y and z axes to X, Y and Z
  const m00 = X[0], m11 = Y[1], m22 = Z[2], tr = m00 + m11 + m22; let w, x, y, z, S;
  if (tr > 0) { S = Math.sqrt(tr + 1) * 2; w = S / 4; x = (Y[2] - Z[1]) / S; y = (Z[0] - X[2]) / S; z = (X[1] - Y[0]) / S; }
  else if (m00 > m11 && m00 > m22) { S = Math.sqrt(1 + m00 - m11 - m22) * 2; w = (Y[2] - Z[1]) / S; x = S / 4; y = (Y[0] + X[1]) / S; z = (Z[0] + X[2]) / S; }
  else if (m11 > m22) { S = Math.sqrt(1 + m11 - m00 - m22) * 2; w = (Z[0] - X[2]) / S; x = (Y[0] + X[1]) / S; y = S / 4; z = (Z[1] + Y[2]) / S; }
  else { S = Math.sqrt(1 + m22 - m00 - m11) * 2; w = (X[1] - Y[0]) / S; x = (Z[0] + X[2]) / S; y = (Z[1] + Y[2]) / S; z = S / 4; }
  return { x, y, z, w };
}

// ---------- camera and cursor
const cam = { yaw: Math.PI * 0.75, yawT: Math.PI * 0.75, zoom: 11, t: [0, 0, 0], cut: true }, mouse = { x: 0, y: 0 }, FAR = 150;
let W = 1, H = 1;
function camBasis() {
  const p = 0.6155, toCam = [Math.cos(cam.yaw) * Math.cos(p), Math.sin(p), Math.sin(cam.yaw) * Math.cos(p)], fw = scale(toCam, -1), r = norm(cross(fw, [0, 1, 0]));
  return { toCam, fw, r, up: cross(r, fw) };
}
// Ground that hides the bucket or the machine is drawn see-through, and the cursor passes through it too: what you see is what you aim at.
// A point of ground is cut when it stands above the bucket (or the machine) and the line of sight through it runs on into open air close by it: within CUT_R on the screen, 1.2 m nearer or farther.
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
  const B = camBasis(), ax = cam.zoom * W / H, o = add(add(add(cam.t, B.r, (mouse.x / W * 2 - 1) * ax), B.up, (1 - mouse.y / H * 2) * cam.zoom), B.fw, -80);
  const under = t => { const x = o[0] + B.fw[0] * t, y = o[1] + B.fw[1] * t, z = o[2] + B.fw[2] * t; return Math.abs(x) <= HALF && Math.abs(z) <= HALF && y < groundAt(x, z) && !cutAt(x, y, z, B.toCam); };
  for (let t = 0; t < 200; t += 0.15) if (under(t)) { let a = t - 0.15, b = t; for (let k = 0; k < 8; k++) { const m = (a + b) / 2; if (under(m)) b = m; else a = m; } return { x: o[0] + B.fw[0] * b, z: o[2] + B.fw[2] * b }; }
  return null;
}

// ---------- one step of the world
let testing = false;
function tick() {
  time += DT;
  if (!testing) inp.C = pick() || inp.C;
  drive(); arm(); slump(); settle(); flush();
  const F = exFrame(); chassis.setNextKinematicTranslation({ x: EX.x, y: EX.y, z: EX.z }); chassis.setNextKinematicRotation(quat(F.f, F.u, F.s));
  const t0 = performance.now(); world.step(); stepMs += (performance.now() - t0 - stepMs) * 0.05;
  guard();
}

// ---------- rendering (WebGL2)
const cv = document.getElementById('cv'), gl = cv.getContext('webgl2', { antialias: true });
const TER_VS = ['#version 300 es', 'uniform mat4 uVP; uniform highp int uNV; uniform float uCS, uHalf;',
  'layout(location=0) in float aH; layout(location=1) in float aFill; layout(location=2) in float aOrig;', 'out vec3 vP; out float vFill, vOrig;',
  'void main() { int ix = gl_VertexID / uNV, iz = gl_VertexID - ix * uNV; vP = vec3(float(ix) * uCS - uHalf, aH, float(iz) * uCS - uHalf); vFill = aFill; vOrig = aOrig; gl_Position = uVP * vec4(vP, 1.); }'].join('\n');
const TER_FS = ['#version 300 es', 'precision highp float;', 'in vec3 vP; in float vFill, vOrig; out vec4 o;',
  'uniform vec3 uFocus[2], uToCam; uniform float uCut, uCutR, uCS, uHalf; uniform highp int uNV; uniform sampler2D uH;',
  'float gnd(vec2 p) { ivec2 g = clamp(ivec2(round((p + uHalf) / uCS)), ivec2(0), ivec2(uNV - 1)); return texelFetch(uH, ivec2(g.y, g.x), 0).r; }',
  'const float B[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);',
  'float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
  'void main() {',
  '  float a = 0.;',
  '  if (gl_FrontFacing) discard;', // the underside of the ground is never drawn
  '  for (int k = 0; k < 2; k++) {',
  '    vec3 v = vP - uFocus[k]; float al = dot(v, uToCam), perp = length(v - al * uToCam); if (al < 0.3 || v.y < 0.15 || perp > uCutR) continue;',
  '    for (int s = -2; s <= 2; s++) { float t = al + float(s) * 0.6; if (t < 0.2) continue; vec3 q = vP - uToCam * t; if (gnd(q.xz) < q.y - 0.3) { a = max(a, 1. - smoothstep(uCutR * 0.6, uCutR, perp)); break; } }',
  '  }',
  '  if (a * uCut * 0.86 > (B[(int(gl_FragCoord.x) & 3) + ((int(gl_FragCoord.y) & 3) << 2)] + 0.5) / 16.) discard;',
  '  vec3 n = normalize(cross(dFdx(vP), dFdy(vP))); if (n.y < 0.) n = -n;',
  '  float d = vOrig - vP.y;',
  '  vec3 c = d < 0.07 ? vec3(0.40, 0.48, 0.26) : d < 0.75 ? vec3(0.42, 0.30, 0.19) : d < 2.6 ? vec3(0.56, 0.51, 0.43) : d < 5.95 ? vec3(0.45, 0.27, 0.21) : vec3(0.27, 0.28, 0.33);',
  '  c = mix(c, vec3(0.61, 0.47, 0.30), clamp(vFill * 10., 0., 1.));',
  '  c *= 0.93 + 0.14 * hash(floor(vP.xz * 8.) + floor(vP.y * 8.));',
  '  float l = 0.42 + 0.58 * max(0., dot(n, normalize(vec3(-0.4, 0.8, 0.45))));',
  '  o = vec4(c * l * (1. - 0.05 * clamp(d, 0., 6.)), 1.);',
  '}'].join('\n');
const INS_VS = ['#version 300 es', 'uniform mat4 uVP;', 'layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in mat4 aM; layout(location=6) in vec3 aC;', 'out vec3 vN, vC;',
  'void main() { vN = mat3(aM) * aN; vC = aC; gl_Position = uVP * aM * vec4(aP, 1.); }'].join('\n');
const INS_FS = ['#version 300 es', 'precision highp float;', 'in vec3 vN, vC; out vec4 o;',
  'void main() { o = vec4(vC * (0.45 + 0.55 * max(0., dot(normalize(vN), normalize(vec3(-0.4, 0.8, 0.45))))), 1.); }'].join('\n');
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
let terProg, insProg, terVao, hBuf, fBuf, hTex, cube, ball; const INST = 19, inst = new Float32Array(INST * 256), binst = new Float32Array(INST * (MAX_BALLS + 64)); let nInst = 0;
function instMesh([P, Nn]) {
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  for (const [loc, data] of [[0, P], [1, Nn]]) { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0); }
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  for (let k = 0; k < 5; k++) { gl.enableVertexAttribArray(2 + k); gl.vertexAttribPointer(2 + k, k < 4 ? 4 : 3, gl.FLOAT, false, INST * 4, k * 16); gl.vertexAttribDivisor(2 + k, 1); }
  return { vao, buf, n: P.length / 3 };
}
function drawInst(m, data, count) { if (!count) return; gl.bindVertexArray(m.vao); gl.bindBuffer(gl.ARRAY_BUFFER, m.buf); gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * INST), gl.DYNAMIC_DRAW); gl.drawArraysInstanced(gl.TRIANGLES, 0, m.n, count); }
function initGL() {
  terProg = program(TER_VS, TER_FS); insProg = program(INS_VS, INS_FS); cube = instMesh(cubeMesh()); ball = instMesh(ballMesh());
  terVao = gl.createVertexArray(); gl.bindVertexArray(terVao);
  const attr = (loc, data, usage) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, usage); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 1, gl.FLOAT, false, 0, 0); return b; };
  hBuf = attr(0, hgt, gl.DYNAMIC_DRAW); fBuf = attr(1, fill, gl.DYNAMIC_DRAW); attr(2, orig, gl.STATIC_DRAW);
  const idx = new Uint16Array(N * N * 6); let k = 0;
  for (let ix = 0; ix < N; ix++) for (let iz = 0; iz < N; iz++) { const a = vi(ix, iz), b = a + NV, c = a + 1, d = b + 1; idx[k++] = a; idx[k++] = b; idx[k++] = c; idx[k++] = b; idx[k++] = d; idx[k++] = c; } // the same split as groundAt
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  hTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, hTex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R32F, NV, NV); // the heights again, for the cutaway: texel (iz, ix)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.enable(gl.DEPTH_TEST); gl.clearColor(0.105, 0.137, 0.188, 1);
}
// One box: centre c, axes X Y Z, half sizes, colour.
function boxAt(c, X, Y, Z, hx, hy, hz, col) { inst.set([X[0] * hx, X[1] * hx, X[2] * hx, 0, Y[0] * hy, Y[1] * hy, Y[2] * hy, 0, Z[0] * hz, Z[1] * hz, Z[2] * hz, 0, c[0], c[1], c[2], 1, col[0], col[1], col[2]], nInst++ * INST); }
const YEL = [0.89, 0.66, 0.11], YEL2 = [0.78, 0.55, 0.08], DARK = [0.16, 0.17, 0.2], STEEL = [0.36, 0.38, 0.42], GLASS = [0.5, 0.72, 0.84], DIRT = [0.47, 0.34, 0.2], UPV = [0, 1, 0];
const DIRTS = [[0.47, 0.34, 0.2], [0.41, 0.29, 0.18], [0.53, 0.4, 0.25]];
function drawMachine(F) {
  const { P, f, u, s, hf, cf, cs, piv, tip } = F, at = (a, b, c, X = cf, Z = cs) => add(add(add(P, X, a), u, b), Z, c);
  for (const sd of [-1, 1]) boxAt(at(0, 0.3, sd * 0.85, f, s), f, u, s, 1.65, 0.3, 0.28, DARK);
  boxAt(at(0, 0.72, 0, f, s), f, u, s, 1.2, 0.14, 0.75, STEEL);
  boxAt(at(-0.35, 1.3, 0), cf, u, cs, 1.15, 0.44, 0.9, YEL); boxAt(at(-1.35, 1.25, 0), cf, u, cs, 0.28, 0.42, 0.9, DARK);
  boxAt(at(0.35, 2.05, -0.45), cf, u, cs, 0.5, 0.36, 0.4, YEL2); boxAt(at(0.87, 2.05, -0.45), cf, u, cs, 0.02, 0.26, 0.32, GLASS);
  // two-link arm in the upright plane of the heading, elbow up
  const sd = [-hf[2], 0, hf[0]], wr = add(tip, UPV, WRIST), dx = Math.hypot(wr[0] - piv[0], wr[2] - piv[2]), dy = wr[1] - piv[1];
  const Lc = clamp(Math.hypot(dx, dy), Math.abs(EX.L1 - EX.L2) + 0.05, EX.L1 + EX.L2 - 0.01), ea = Math.atan2(dy, dx) + Math.acos(clamp((EX.L1 * EX.L1 + Lc * Lc - EX.L2 * EX.L2) / (2 * EX.L1 * Lc), -1, 1));
  const el = add(add(piv, hf, Math.cos(ea) * EX.L1), UPV, Math.sin(ea) * EX.L1);
  const beam = (a, b, th, col) => { const X = norm(add(b, a, -1)); boxAt(scale(add(a, b), 0.5), X, cross(sd, X), sd, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2 + th * 0.5, th, th * 0.8, col); };
  beam(piv, el, 0.2, YEL); beam(el, wr, 0.15, YEL2);
  boxAt(add(tip, UPV, 0.35), hf, UPV, sd, 0.36, 0.35, EX.br, STEEL);
  const k = EX.load / EX.cap; if (k > 0.01) boxAt(add(tip, UPV, 0.4 + 0.35 * k), hf, UPV, sd, 0.3, 0.06 + 0.3 * k, EX.br - 0.07, DIRT);
  // the bucket's footprint on the ground, and the point under the cursor
  const col = inp.dig ? (EX.load >= EX.cap - 1e-6 ? [0.9, 0.25, 0.2] : [1, 0.6, 0.15]) : inp.dump ? [0.4, 0.75, 1] : [0.95, 0.95, 0.9];
  for (let a = 0; a < 12; a++) { const x = tip[0] + Math.cos(a * Math.PI / 6) * EX.br, z = tip[2] + Math.sin(a * Math.PI / 6) * EX.br; boxAt([x, groundAt(x, z) + 0.04, z], [1, 0, 0], UPV, [0, 0, 1], 0.045, 0.03, 0.045, col); }
  if (inp.C) boxAt([inp.C.x, groundAt(inp.C.x, inp.C.z) + 0.05, inp.C.z], [1, 0, 0], UPV, [0, 0, 1], 0.07, 0.05, 0.07, [1, 1, 1]);
}
let hudT = 0;
function render() {
  const dpr = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  gl.viewport(0, 0, cv.width, cv.height); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  const F = exFrame();
  cam.yaw += (cam.yawT - cam.yaw) * 0.15; cam.t = add(cam.t, add([EX.x, EX.y + 1, EX.z], cam.t, -1), 0.08);
  foci[0] = [F.tip[0], Math.max(F.tip[1], groundAt(F.tip[0], F.tip[2])) + 0.3, F.tip[2]]; foci[1] = [EX.x, EX.y + 0.5, EX.z]; // the body of the bucket, the deck of the machine
  const B = camBasis(), ax = cam.zoom * W / H, z = cam.zoom, T = cam.t;
  const vp = new Float32Array([B.r[0] / ax, B.up[0] / z, B.fw[0] / FAR, 0, B.r[1] / ax, B.up[1] / z, B.fw[1] / FAR, 0, B.r[2] / ax, B.up[2] / z, B.fw[2] / FAR, 0, -dot(T, B.r) / ax, -dot(T, B.up) / z, -dot(T, B.fw) / FAR, 1]);
  gl.useProgram(terProg); gl.bindVertexArray(terVao);
  if (glDirty) { glDirty = false; gl.bindBuffer(gl.ARRAY_BUFFER, hBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, hgt); gl.bindBuffer(gl.ARRAY_BUFFER, fBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, fill); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NV, NV, gl.RED, gl.FLOAT, hgt); }
  gl.uniformMatrix4fv(U(terProg, 'uVP'), false, vp); gl.uniform1i(U(terProg, 'uNV'), NV); gl.uniform1f(U(terProg, 'uCS'), CS); gl.uniform1f(U(terProg, 'uHalf'), HALF);
  gl.uniform3fv(U(terProg, 'uFocus'), [...foci[0], ...foci[1]]); gl.uniform3fv(U(terProg, 'uToCam'), B.toCam); gl.uniform1f(U(terProg, 'uCut'), cam.cut ? 1 : 0); gl.uniform1f(U(terProg, 'uCutR'), CUT_R);
  gl.drawElements(gl.TRIANGLES, N * N * 6, gl.UNSIGNED_SHORT, 0);
  gl.useProgram(insProg); gl.uniformMatrix4fv(U(insProg, 'uVP'), false, vp);
  nInst = 0; drawMachine(F); drawInst(cube, inst, nInst);
  for (let k = 0; k < balls.length; k++) { const p = balls[k].translation(), c = DIRTS[balls[k].shade]; binst.set([BALL_R, 0, 0, 0, 0, BALL_R, 0, 0, 0, 0, BALL_R, 0, p.x, p.y, p.z, 1, c[0], c[1], c[2]], k * INST); }
  drawInst(ball, binst, balls.length);
  if (--hudT < 0) {
    hudT = 10; const F2 = F.tip, i = vi(clamp(Math.round((F2[0] + HALF) / CS), 0, N), clamp(Math.round((F2[2] + HALF) / CS), 0, N));
    document.getElementById('hud').textContent = 'PAYSTREAK ISOMETRIC SPIKE\n' +
      'W S drive   A D turn   mouse aim   LEFT dig   RIGHT dump\nQ E turn the view   wheel zoom   C cutaway ' + (cam.cut ? 'on' : 'off') + '   R reset\n?demo in the address: a map with a cut already dug\n\n' +
      'bucket      ' + EX.load.toFixed(2) + ' / ' + EX.cap.toFixed(2) + ' m3' + (EX.load >= EX.cap - 1e-6 ? '   FULL: right mouse dumps' : '') + '\n' +
      'under it    ' + strataAt(i)[2] + (inp.dig && hardest && hardest[1] === Infinity ? '   (nothing digs bedrock)' : '') + '\n' +
      'loose balls ' + balls.length + '   physics ' + stepMs.toFixed(1) + ' ms   lost ' + lost + (EX.blocked ? '\nToo steep for the tracks. Cut a ramp or fill the hole.' : '');
  }
}

// ---------- input
function key(e, v) {
  const k = e.key.toLowerCase();
  if (k === 'w' || k === 'arrowup') inp.w = v; else if (k === 's' || k === 'arrowdown') inp.s = v; else if (k === 'a' || k === 'arrowleft') inp.a = v; else if (k === 'd' || k === 'arrowright') inp.d = v;
  else if (v && k === 'q') cam.yawT -= Math.PI / 2; else if (v && k === 'e') cam.yawT += Math.PI / 2; else if (v && k === 'c') cam.cut = !cam.cut; else if (v && k === 'r') location.reload();
}
addEventListener('keydown', e => { if (!e.repeat) key(e, 1); }); addEventListener('keyup', e => key(e, 0));
addEventListener('mousemove', e => { mouse.x = e.clientX; mouse.y = e.clientY; });
addEventListener('mousedown', e => { if (e.button === 0) inp.dig = 1; if (e.button === 2) inp.dump = 1; });
addEventListener('mouseup', e => { if (e.button === 0) inp.dig = 0; if (e.button === 2) inp.dump = 0; });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('blur', () => { inp.w = inp.a = inp.s = inp.d = inp.dig = inp.dump = 0; });
addEventListener('wheel', e => { cam.zoom = clamp(cam.zoom * (e.deltaY > 0 ? 1.1 : 0.9), 5, 30); }, { passive: true });

// ---------- self-check: open iso/index.html?selftest
function selfTest() {
  const out = [], ok = (c, m) => out.push((c ? 'ok    ' : 'FAIL  ') + m), run = n => { for (let i = 0; i < n; i++) { tick(); ticks++; peak = Math.max(peak, stepMs); } };
  const vol = () => { let s = 0; for (let i = 0; i < hgt.length; i++) s += hgt[i]; return s * CELL + balls.length * BV + EX.load; };
  const tracks = () => { let m = 0; for (let k = 0; k < 400; k++) { const x = Math.sin(k * 7.13) * 7, z = Math.cos(k * 3.71) * 7, t = hf.castRay(new R.Ray({ x, y: 50, z }, { x: 0, y: -1, z: 0 }), 100, true); m = Math.max(m, Math.abs(50 - t - groundAt(x, z))); } return m; };
  testing = true; let v0 = vol(); const g0 = groundAt(4.2, 0), t0 = performance.now(); let ticks = 0, tiltMax = 0, peak = 0;
  const dug = { x: 4.2, z: 0 }, heap = { x: 0, z: 4.6 };
  inp.C = dug; inp.dig = 1; run(240); inp.dig = 0;
  ok(EX.load > 0.5 * EX.cap, 'the bucket fills in topsoil: ' + EX.load.toFixed(2) + ' m3 in 4 s');
  ok(groundAt(4.2, 0) < g0 - 0.2, 'the ground under the bucket is lower: ' + (g0 - groundAt(4.2, 0)).toFixed(2) + ' m');
  ok(Math.abs(vol() - v0) < 0.01, 'volume is kept through a dig: ' + (vol() - v0).toExponential(1));
  inp.C = heap; run(90); inp.dump = 1; run(200); inp.dump = 0;
  ok(EX.load === 0 && balls.length > 40, 'the dump pours balls: ' + balls.length);
  run(500);
  const far = balls.map(b => { const p = b.translation(); return Math.hypot(p.x - heap.x, p.z - heap.z); }).sort((a, b) => a - b)[(balls.length * 0.9) | 0], top = balls.reduce((m, b) => Math.max(m, b.translation().y), -9) - groundAt(0, 4.6);
  ok(far < 1.5 && top > 0.25, 'one bucket makes a heap: nine balls in ten within ' + far.toFixed(2) + ' m, ' + top.toFixed(2) + ' m high');
  for (let c = 0; c < 14; c++) { inp.C = dug; run(60); inp.dig = 1; run(200); inp.dig = 0; inp.C = heap; run(90); inp.dump = 1; run(120); inp.dump = 0; }
  run(400);
  ok(lost === 0, 'no ball got under the ground: ' + lost);
  ok(balls.every(b => { const p = b.translation(); return p.y > groundAt(p.x, p.z) && Math.abs(p.x) < HALF && Math.abs(p.z) < HALF; }), 'every one of ' + balls.length + ' balls is above the ground and on the map');
  ok(tracks() < 2e-3, 'groundAt agrees with the physics ground to ' + tracks().toExponential(1) + ' m');
  ok(Math.abs(vol() - v0) < 0.01, 'volume is kept through 15 buckets: ' + (vol() - v0).toExponential(1) + ' m3, pit ' + (g0 - groundAt(4.2, 0)).toFixed(2) + ' m deep');
  const x0 = EX.x; inp.s = 1; run(120); inp.s = 0; ok(EX.x < x0 - 3, 'the machine backs up: ' + (x0 - EX.x).toFixed(1) + ' m in 2 s');
  // a cut 4 m wide and 2 m deep across its way back: wider than the tracks can bridge
  let cut = vol(); for (let ix = 0; ix <= N; ix++) for (let iz = 0; iz <= N; iz++) { const x = ix * CS - HALF, i = vi(ix, iz); if (x >= -13 && x <= -9 && Math.abs(iz * CS - HALF) <= 5) { base[i] = orig[i] - 2; fill[i] = 0; setH(i); touch(ix, iz); } } cut -= vol(); v0 -= cut;
  inp.s = 1; for (let i = 0; i < 500; i++) { tick(); tiltMax = Math.max(tiltMax, tilt(pose(EX.x, EX.z, EX.yaw))); } inp.s = 0;
  ok(tiltMax <= MAXT + 0.02 && EX.blocked && EX.x > -9.5 && EX.x < -6.5, 'backed at a wide cut, the machine stops at the rim: x ' + EX.x.toFixed(1) + ', cut from -9, worst tilt ' + tiltMax.toFixed(2) + ' rad');
  while (balls.length) packBall(0); for (let i = 0; i < 400 && (queue.length || i < 5); i++) tick();
  let steep = 0; for (let ix = 0; ix < N; ix++) for (let iz = 0; iz < N; iz++) { const i = vi(ix, iz); steep = Math.max(steep, Math.abs(hgt[i] - hgt[i + NV]), Math.abs(hgt[i] - hgt[i + 1])); }
  ok(queue.length === 0 && steep / CS <= STAND + 0.02, 'no bank stands steeper than ' + STAND + ' in 1: ' + (steep / CS).toFixed(2));
  ok(Math.abs(vol() - v0) < 0.01, 'volume is kept when every ball is packed: ' + (vol() - v0).toExponential(1));
  testing = false; inp.C = null;
  const pass = out.every(l => l[0] === 'o');
  document.title = 'selftest ' + (pass ? 'PASS' : 'FAIL'); document.getElementById('test').textContent = 'SELFTEST ' + (pass ? 'PASS' : 'FAIL') + '   ' + ((performance.now() - t0) / ticks).toFixed(2) + ' ms a tick over ' + ticks + ' ticks, physics step at its worst ' + peak.toFixed(1) + ' ms\n' + out.join('\n');
}

// ---------- main loop
let last = 0, acc = 0;
function frame(ts) {
  acc += Math.min(0.1, (ts - last) / 1000); last = ts;
  for (let n = 0; acc >= DT && n < 3; n++) { tick(); acc -= DT; }
  if (acc > DT) acc = 0;
  render(); requestAnimationFrame(frame);
}
// ---------- demo map: iso/index.html?demo. A cut 11 m by 10 m and 3.5 m deep, through the gravel into the hardpan, with a ramp down into it. The machine starts at the top of the ramp.
function demoMap() {
  const D = 3.5, K = 1.7; // banks a little under STAND, so they stand as cut
  for (let ix = 0; ix <= N; ix++) for (let iz = 0; iz <= N; iz++) {
    const x = ix * CS - HALF, z = Math.abs(iz * CS - HALF), i = vi(ix, iz);
    const pit = Math.min(x - 2, 13 - x, 5 - z) * K, ramp = Math.min((x + 7) / 3, (13 - x) * K, (3.6 - z) * K); // the ramp falls 1 in 3 from x = -7
    base[i] = orig[i] - clamp(Math.max(pit, ramp), 0, D); setH(i);
  }
  EX.x = -10;
}
R.init().then(() => {
  if (new URLSearchParams(location.search).has('demo')) demoMap();
  EX.y = pose(EX.x, EX.z, EX.yaw).y; EX.ty = EX.y + 1.5; cam.t = [EX.x, EX.y + 1, EX.z]; initWorld(); initGL();
  if (new URLSearchParams(location.search).has('selftest')) selfTest();
  requestAnimationFrame(ts => { last = ts; frame(ts); });
});
