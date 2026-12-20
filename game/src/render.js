// render.js — renderer 3D software (Canvas2D): terrain kaldera, laut, pesawat, ring, desa.
// Palet TERANG sunrise: langit biru-emas, laut turquoise, sawah hijau, kawah belerang kuning.
import { clamp, lerp, PALETTE, mulberry } from "./config.js";
import { terrainHeight, terrainColor, RUNWAY, RINGS, PADS, VENTS, VOLCANO, buildVillages, buildTrees } from "./world.js";

function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const FOG = hexRgb("#cfe8f2");

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.W = canvas.width; this.H = canvas.height;
    this.houses = buildVillages();
    this.trees = buildTrees();
    this.buildTerrainMesh();
    this.sparkles = [];
    const rng = mulberry(9917);
    for (let i = 0; i < 260; i++) this.sparkles.push({ x: (rng() * 2 - 1) * 5200, z: (rng() * 2 - 1) * 4200, s: 14 + rng() * 42 });
  }

  buildTerrainMesh() {
    const step = 92, x0 = -3400, x1 = 3400, z0 = -2850, z1 = 2850;
    this.grid = { step, x0, z0, nx: Math.floor((x1 - x0) / step) + 1, nz: Math.floor((z1 - z0) / step) + 1 };
    const { nx, nz } = this.grid;
    this.verts = new Float32Array(nx * nz * 3);
    this.vertRgb = new Uint8Array(nx * nz * 3);
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const x = x0 + i * step, z = z0 + j * step;
        const h = terrainHeight(x, z);
        const idx = j * nx + i;
        this.verts[idx * 3] = x; this.verts[idx * 3 + 1] = Math.max(h, -4); this.verts[idx * 3 + 2] = z;
        const c = hexRgb(terrainColor(x, z, h));
        // Naungan lereng sederhana dari beda tinggi ke timur.
        const shade = clamp(1 + (terrainHeight(x + step, z) - h) * -0.004, 0.72, 1.14);
        this.vertRgb[idx * 3] = clamp(c[0] * shade, 0, 255);
        this.vertRgb[idx * 3 + 1] = clamp(c[1] * shade, 0, 255);
        this.vertRgb[idx * 3 + 2] = clamp(c[2] * shade, 0, 255);
      }
    }
    this.proj = new Float32Array(nx * nz * 3); // sx, sy, depth
  }

  setCamera(cam) {
    this.cam = cam;
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    this.fwd = [Math.sin(cam.heading) * cp, sp, -Math.cos(cam.heading) * cp];
    this.right = [Math.cos(cam.heading), 0, Math.sin(cam.heading)];
    // up = right x fwd
    const r = this.right, f = this.fwd;
    this.up = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    this.focal = this.H * 0.86;
  }

  project(x, y, z) {
    const dx = x - this.cam.x, dy = y - this.cam.y, dz = z - this.cam.z;
    const cz = dx * this.fwd[0] + dy * this.fwd[1] + dz * this.fwd[2];
    if (cz < 1.2) return null;
    const cx = dx * this.right[0] + dy * this.right[1] + dz * this.right[2];
    const cy = dx * this.up[0] + dy * this.up[1] + dz * this.up[2];
    return { x: this.W / 2 + (cx / cz) * this.focal, y: this.H / 2 - (cy / cz) * this.focal, d: cz, s: this.focal / cz };
  }

  poly(points, fill, stroke = null, lineWidth = 1) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
  }

  draw(game) {
    const ctx = this.ctx, W = this.W, H = this.H;
    this.setCamera(game.camera);
    this.drawSky(game);
    this.drawSea(game);
    this.drawTerrain(game);
    this.drawGroundMarkings(game);
    // Objek 3D terurut jauh -> dekat.
    const items = [];
    this.collectHouses(items);
    this.collectTrees(items);
    this.collectVents(game, items);
    this.collectPads(game, items);
    this.collectRings(game, items);
    this.collectCargo(game, items);
    this.collectBirds(game, items);
    this.collectClouds(game, items);
    items.sort((a, b) => b.d - a.d);
    for (const it of items) it.draw();
    this.drawPrediction(game);
    this.drawContrail(game);
    if (game.cameraMode === "chase" || game.screen === "title") this.drawPlane(game);
    else this.drawCockpit(game);
    if (game.ashFactor > 0.03) {
      ctx.fillStyle = `rgba(122,96,74,${(game.ashFactor * 0.34).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }
    // Vignette hangat sangat tipis supaya frame terasa sunrise, bukan gelap.
    const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.55, W / 2, H / 2, H * 1.05);
    vg.addColorStop(0, "rgba(255,190,90,0)");
    vg.addColorStop(1, "rgba(255,150,60,0.13)");
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  }

  drawSky(game) {
    const ctx = this.ctx, W = this.W, H = this.H;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, PALETTE.skyTop);
    g.addColorStop(0.42, PALETTE.skyMid);
    g.addColorStop(0.68, "#cdeffb");
    g.addColorStop(0.82, PALETTE.skyLow);
    g.addColorStop(1, "#ffd9a0");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // Matahari terbit di timur laut.
    const sunDir = { x: 0.72, y: 0.30, z: -0.62 };
    const sp = this.project(this.cam.x + sunDir.x * 6000, this.cam.y + sunDir.y * 6000, this.cam.z + sunDir.z * 6000);
    if (sp) {
      const glow = ctx.createRadialGradient(sp.x, sp.y, 4, sp.x, sp.y, 340);
      glow.addColorStop(0, "rgba(255,246,200,0.95)");
      glow.addColorStop(0.18, "rgba(255,214,120,0.55)");
      glow.addColorStop(1, "rgba(255,190,90,0)");
      ctx.fillStyle = glow; ctx.fillRect(sp.x - 340, sp.y - 340, 680, 680);
      ctx.beginPath(); ctx.arc(sp.x, sp.y, 34, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.sun; ctx.fill();
    }
    // Pulau jauh siluet biru muda.
    ctx.fillStyle = "rgba(96,150,190,0.5)";
    for (const isl of [{ x: -6200, z: -3800, w: 2600, h: 330 }, { x: 5800, z: -4600, w: 3200, h: 420 }, { x: 6800, z: 2400, w: 2400, h: 280 }]) {
      const a = this.project(isl.x - isl.w / 2, 0, isl.z);
      const b = this.project(isl.x, isl.h, isl.z);
      const c = this.project(isl.x + isl.w / 2, 0, isl.z);
      if (a && b && c) this.poly([a, b, c], "rgba(96,150,190,0.45)");
    }
    void game;
  }

  drawSea(game) {
    const ctx = this.ctx;
    const R = 9500, cx = this.cam.x, cz = this.cam.z;
    const corners = [
      this.project(cx - R, 0, cz - R), this.project(cx + R, 0, cz - R),
      this.project(cx + R, 0, cz + R), this.project(cx - R, 0, cz + R),
    ];
    // Horizon: isi separuh bawah dengan gradien laut bila sudut belakang kamera.
    const horizon = this.project(cx + this.fwd[0] * 9000, 0, cz + this.fwd[2] * 9000);
    const hy = horizon ? clamp(horizon.y, 0, this.H) : this.H * 0.55;
    const g = ctx.createLinearGradient(0, hy, 0, this.H);
    g.addColorStop(0, "#7fd4e8"); g.addColorStop(0.25, PALETTE.seaMid); g.addColorStop(1, PALETTE.seaDeep);
    ctx.fillStyle = g;
    ctx.fillRect(0, hy, this.W, this.H - hy);
    if (corners.every(Boolean)) this.poly(corners, "rgba(23,167,196,0.35)");
    // Kilau matahari di air.
    ctx.strokeStyle = "rgba(255,255,255,0.5)"; ctx.lineWidth = 2;
    const t = game.time;
    for (const s of this.sparkles) {
      const p = this.project(s.x + Math.sin(t * 0.7 + s.z) * 8, 0.6, s.z);
      if (!p || p.d > 5200 || p.x < -60 || p.x > this.W + 60 || p.y < hy) continue;
      if (terrainHeight(s.x, s.z) > 2) continue;
      const w = clamp(s.s * p.s, 2, 46);
      ctx.beginPath(); ctx.moveTo(p.x - w / 2, p.y); ctx.lineTo(p.x + w / 2, p.y); ctx.stroke();
    }
    // Busa pantai mengelilingi pulau.
    ctx.strokeStyle = "rgba(189,243,238,0.85)"; ctx.lineWidth = 3;
    ctx.beginPath();
    let started = false;
    for (let i = 0; i <= 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      const x = Math.cos(a) * 2980, z = Math.sin(a) * 2380;
      const p = this.project(x, 1.2, z);
      if (!p) { started = false; continue; }
      if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }

  drawTerrain(game) {
    const ctx = this.ctx;
    const { nx, nz } = this.grid;
    const proj = this.proj;
    for (let idx = 0; idx < nx * nz; idx++) {
      const x = this.verts[idx * 3], y = this.verts[idx * 3 + 1], z = this.verts[idx * 3 + 2];
      const dx = x - this.cam.x, dy = y - this.cam.y, dz = z - this.cam.z;
      const cz = dx * this.fwd[0] + dy * this.fwd[1] + dz * this.fwd[2];
      if (cz < 2) { proj[idx * 3 + 2] = -1; continue; }
      const cx = dx * this.right[0] + dy * this.right[1] + dz * this.right[2];
      const cy = dx * this.up[0] + dy * this.up[1] + dz * this.up[2];
      proj[idx * 3] = this.W / 2 + (cx / cz) * this.focal;
      proj[idx * 3 + 1] = this.H / 2 - (cy / cz) * this.focal;
      proj[idx * 3 + 2] = cz;
    }
    const quads = [];
    for (let j = 0; j < nz - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
        const da = proj[a * 3 + 2], db = proj[b * 3 + 2], dc = proj[c * 3 + 2], dd = proj[d * 3 + 2];
        if (da < 0 || db < 0 || dc < 0 || dd < 0) continue;
        const depth = (da + db + dc + dd) / 4;
        if (depth > 8200) continue;
        const sx = proj[a * 3];
        if (sx < -420 || sx > this.W + 420) continue;
        quads.push({ a, b, c, d, depth });
      }
    }
    quads.sort((p, q) => q.depth - p.depth);
    for (const q of quads) {
      const fogF = clamp((q.depth - 2400) / 5200, 0, 0.62);
      const grain = 0.94 + ((q.a * 2654435761) % 100) / 100 * 0.12;
      const r = lerp(this.vertRgb[q.a * 3] * grain, FOG[0], fogF);
      const gg = lerp(this.vertRgb[q.a * 3 + 1] * grain, FOG[1], fogF);
      const bb = lerp(this.vertRgb[q.a * 3 + 2] * grain, FOG[2], fogF);
      ctx.fillStyle = `rgb(${r | 0},${gg | 0},${bb | 0})`;
      ctx.beginPath();
      ctx.moveTo(proj[q.a * 3], proj[q.a * 3 + 1]);
      ctx.lineTo(proj[q.b * 3], proj[q.b * 3 + 1]);
      ctx.lineTo(proj[q.d * 3], proj[q.d * 3 + 1]);
      ctx.lineTo(proj[q.c * 3], proj[q.c * 3 + 1]);
      ctx.closePath(); ctx.fill();
    }
    void game;
  }

  groundQuad(x1, z1, x2, z2, y, fill) {
    const pts = [
      this.project(x1, y, z1), this.project(x2, y, z1),
      this.project(x2, y, z2), this.project(x1, y, z2),
    ];
    if (pts.every(Boolean)) this.poly(pts, fill);
    return pts;
  }

  drawGroundMarkings(game) {
    const ctx = this.ctx;
    // Landasan: aspal, garis tengah putus-putus, ambang piano, nomor 36.
    const x = RUNWAY.x, hw = RUNWAY.width / 2;
    this.groundQuad(x - hw, RUNWAY.zNorth, x + hw, RUNWAY.zSouth, RUNWAY.y + 0.6, PALETTE.runway);
    this.groundQuad(x - hw - 7, RUNWAY.zNorth, x - hw, RUNWAY.zSouth, RUNWAY.y + 0.55, "#ffffff");
    this.groundQuad(x + hw, RUNWAY.zNorth, x + hw + 7, RUNWAY.zSouth, RUNWAY.y + 0.55, "#ffffff");
    for (let z = RUNWAY.zNorth + 90; z < RUNWAY.zSouth - 60; z += 110) {
      this.groundQuad(x - 2.4, z, x + 2.4, z + 58, RUNWAY.y + 0.8, "#ffffff");
    }
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      this.groundQuad(x + i * 6.4 - 1.8, RUNWAY.zSouth - 96, x + i * 6.4 + 1.8, RUNWAY.zSouth - 26, RUNWAY.y + 0.8, "#ffffff");
      this.groundQuad(x + i * 6.4 - 1.8, RUNWAY.zNorth + 26, x + i * 6.4 + 1.8, RUNWAY.zNorth + 96, RUNWAY.y + 0.8, "#ffffff");
    }
    // Lampu tepi landasan berkedip lembut.
    const blink = 0.55 + 0.45 * Math.sin(game.time * 3.2);
    ctx.fillStyle = `rgba(255,214,90,${blink})`;
    for (let z = RUNWAY.zNorth + 40; z < RUNWAY.zSouth; z += 130) {
      for (const sx of [x - hw - 12, x + hw + 12]) {
        const p = this.project(sx, RUNWAY.y + 3, z);
        if (p) { ctx.beginPath(); ctx.arc(p.x, p.y, clamp(3.4 * p.s, 1.6, 7), 0, Math.PI * 2); ctx.fill(); }
      }
    }
    // Menara + hanggar kecil di sisi landasan.
    this.drawBox(1335, RUNWAY.y, 1830, 34, 30, 58, "#fff2d8", PALETTE.roofRed);
    this.drawBox(905, RUNWAY.y, 1980, 96, 58, 28, "#ffe9c4", "#2e7d9f");
    // Danau kawah: kilau kuning ekstra di atas terrain.
    const crater = this.project(VOLCANO.x, VOLCANO.craterY + 4, VOLCANO.z);
    if (crater && crater.d < 6000) {
      ctx.beginPath();
      ctx.ellipse(crater.x, crater.y, clamp(270 * crater.s, 4, 420), clamp(120 * crater.s, 2, 190), 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(247,226,122,0.5)"; ctx.fill();
    }
  }

  drawBox(cx, baseY, cz, w, d, h, wall, roof) {
    const x1 = cx - w / 2, x2 = cx + w / 2, z1 = cz - d / 2, z2 = cz + d / 2;
    const faces = [
      { pts: [[x1, baseY, z2], [x2, baseY, z2], [x2, baseY + h, z2], [x1, baseY + h, z2]], c: wall },
      { pts: [[x2, baseY, z1], [x2, baseY, z2], [x2, baseY + h, z2], [x2, baseY + h, z1]], c: shade(wall, 0.82) },
      { pts: [[x1, baseY, z1], [x1, baseY, z2], [x1, baseY + h, z2], [x1, baseY + h, z1]], c: shade(wall, 0.92) },
      { pts: [[x1, baseY + h, z1], [x2, baseY + h, z1], [x2, baseY + h, z2], [x1, baseY + h, z2]], c: roof },
    ];
    const drawn = faces.map((f) => {
      const pts = f.pts.map(([x, y, z]) => this.project(x, y, z));
      return pts.every(Boolean) ? { pts, c: f.c, d: pts.reduce((s, p) => s + p.d, 0) / 4 } : null;
    }).filter(Boolean).sort((a, b) => b.d - a.d);
    for (const f of drawn) this.poly(f.pts, f.c, "rgba(18,48,63,0.18)", 1);
  }

  collectHouses(items) {
    for (const h of this.houses) {
      const p = this.project(h.x, h.y, h.z);
      if (!p || p.d > 4200) continue;
      items.push({ d: p.d, draw: () => {
        this.drawBox(h.x, h.y, h.z, h.w, h.d, h.hgt, PALETTE.wallCream, PALETTE.roofRed);
        // Atap prisma sederhana di atas kotak.
        const top = this.project(h.x, h.y + h.hgt + h.w * 0.34, h.z);
        const l = this.project(h.x - h.w * 0.62, h.y + h.hgt, h.z);
        const r = this.project(h.x + h.w * 0.62, h.y + h.hgt, h.z);
        if (top && l && r) this.poly([l, top, r], "#b93727");
      } });
    }
  }

  collectTrees(items) {
    const ctx = this.ctx;
    for (const t of this.trees) {
      const p = this.project(t.x, t.y, t.z);
      if (!p || p.d > 3400) continue;
      items.push({ d: p.d, draw: () => {
        const top = this.project(t.x, t.y + 26 * t.s, t.z);
        if (!top) return;
        ctx.strokeStyle = "#7a5230"; ctx.lineWidth = clamp(2.4 * p.s, 1, 5);
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(top.x, top.y); ctx.stroke();
        const r = clamp(17 * t.s * p.s, 2, 44);
        ctx.fillStyle = t.palm ? "#3fae5a" : "#2e7d46";
        ctx.beginPath(); ctx.arc(top.x, top.y, r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.20)";
        ctx.beginPath(); ctx.arc(top.x - r * 0.3, top.y - r * 0.35, r * 0.55, 0, Math.PI * 2); ctx.fill();
      } });
    }
  }

  collectVents(game, items) {
    const ctx = this.ctx;
    for (const v of VENTS) {
      const baseY = Math.max(terrainHeight(v.x, v.z), 0);
      const p = this.project(v.x, baseY, v.z);
      if (!p || p.d > 4600) continue;
      items.push({ d: p.d, draw: () => {
        // Kolom uap belerang naik berputar — penanda visual termal.
        for (let i = 0; i < 7; i++) {
          const ph = (game.time * 0.16 + i / 7) % 1;
          const y = baseY + 20 + ph * 330;
          const sway = Math.sin(game.time * 0.9 + i * 1.7) * 26 * ph;
          const q = this.project(v.x + sway, y, v.z + Math.cos(game.time * 0.7 + i) * 16 * ph);
          if (!q) continue;
          const r = clamp((34 + ph * 96) * q.s, 3, 130);
          ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255,250,220,${(0.34 * (1 - ph)).toFixed(3)})`;
          ctx.fill();
        }
      } });
    }
  }

  collectPads(game, items) {
    const ctx = this.ctx;
    PADS.forEach((pad, i) => {
      const y = Math.max(terrainHeight(pad.x, pad.z), 0);
      const p = this.project(pad.x, y, pad.z);
      if (!p || p.d > 5200) return;
      const active = game.mission && game.mission.phase === "cargo" && game.mission.padIndex === i;
      const done = game.mission && game.mission.padIndex > i && (game.mission.phase === "cargo" || game.mission.phase === "landing" || game.mission.phase === "done");
      items.push({ d: p.d, draw: () => {
        // Bantalan lingkaran merah-putih di tanah.
        for (const [rr, col] of [[pad.r, "#d64533"], [pad.r * 0.72, "#ffffff"], [pad.r * 0.44, "#d64533"], [pad.r * 0.2, "#ffd76a"]]) {
          ctx.beginPath();
          let started = false;
          for (let k = 0; k <= 36; k++) {
            const a = (k / 36) * Math.PI * 2;
            const q = this.project(pad.x + Math.cos(a) * rr, y + 1.4, pad.z + Math.sin(a) * rr);
            if (!q) { started = false; continue; }
            if (!started) { ctx.moveTo(q.x, q.y); started = true; } else ctx.lineTo(q.x, q.y);
          }
          ctx.closePath(); ctx.fillStyle = col; ctx.fill();
        }
        if (active) {
          // Pilar cahaya + panah penanda bantalan aktif.
          const top = this.project(pad.x, y + 190 + Math.sin(game.time * 2.6) * 14, pad.z);
          if (top) {
            const grad = ctx.createLinearGradient(p.x, p.y, top.x, top.y);
            grad.addColorStop(0, "rgba(255,194,31,0.55)"); grad.addColorStop(1, "rgba(255,194,31,0)");
            ctx.strokeStyle = grad; ctx.lineWidth = clamp(30 * p.s, 3, 42);
            ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(top.x, top.y); ctx.stroke();
            ctx.fillStyle = PALETTE.gold;
            const s = clamp(26 * p.s, 8, 40);
            ctx.beginPath();
            ctx.moveTo(top.x, top.y + s); ctx.lineTo(top.x - s * 0.7, top.y - s * 0.4); ctx.lineTo(top.x + s * 0.7, top.y - s * 0.4);
            ctx.closePath(); ctx.fill();
            ctx.strokeStyle = "#8a5a00"; ctx.lineWidth = 2; ctx.stroke();
          }
        }
        if (p.d < 2600) {
          ctx.font = `700 ${clamp(15 * p.s, 10, 20)}px system-ui, sans-serif`;
          ctx.textAlign = "center";
          ctx.fillStyle = done ? "#1d7a3a" : "#12303f";
          ctx.strokeStyle = "rgba(255,255,255,0.85)"; ctx.lineWidth = 3;
          const label = `${done ? "✓ " : ""}${pad.name}`;
          ctx.strokeText(label, p.x, p.y - clamp(56 * p.s, 14, 60));
          ctx.fillText(label, p.x, p.y - clamp(56 * p.s, 14, 60));
        }
      } });
    });
  }

  ringBasis(i) {
    const ring = RINGS[i];
    const prev = i > 0 ? RINGS[i - 1] : { x: RUNWAY.x, y: 120, z: RUNWAY.zSouth - 200 };
    const next = i < RINGS.length - 1 ? RINGS[i + 1] : { x: RUNWAY.x, y: 160, z: RUNWAY.zNorth + 300 };
    let nx = next.x - prev.x, ny = next.y - prev.y, nz = next.z - prev.z;
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    // u = normalize(cross(up, n)), v = cross(n, u)
    let ux = nz, uy = 0, uz = -nx;
    const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uz /= ul;
    const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
    return { n: [nx, ny, nz], u: [ux, uy, uz], v: [vx, vy, vz], ring };
  }

  collectRings(game, items) {
    const ctx = this.ctx;
    const mission = game.mission;
    RINGS.forEach((ring, i) => {
      const p = this.project(ring.x, ring.y, ring.z);
      if (!p || p.d > 6500) return;
      const state = !mission ? "next"
        : mission.phase !== "rings" ? (i < mission.ringsCleared ? "done" : "idle")
        : i < mission.ringIndex ? "done" : i === mission.ringIndex ? "active" : i === mission.ringIndex + 1 ? "next" : "idle";
      items.push({ d: p.d, draw: () => {
        const { u, v } = this.ringBasis(i);
        const pulse = state === "active" ? 1 + Math.sin(game.time * 4.2) * 0.045 : 1;
        const R = ring.r * pulse;
        const pts = [];
        for (let k = 0; k <= 44; k++) {
          const a = (k / 44) * Math.PI * 2;
          const x = ring.x + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * R;
          const y = ring.y + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * R;
          const z = ring.z + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * R;
          pts.push(this.project(x, y, z));
        }
        if (pts.some((q) => !q)) return;
        const path = () => {
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y);
          ctx.closePath();
        };
        if (state === "active") {
          path(); ctx.fillStyle = "rgba(255,194,31,0.16)"; ctx.fill();
          path(); ctx.strokeStyle = "rgba(255,160,20,0.55)"; ctx.lineWidth = clamp(17 * p.s, 4, 30); ctx.stroke();
          path(); ctx.strokeStyle = PALETTE.gold; ctx.lineWidth = clamp(8.5 * p.s, 3, 17); ctx.stroke();
          path(); ctx.strokeStyle = "#fff6d8"; ctx.lineWidth = clamp(3 * p.s, 1.4, 6); ctx.stroke();
          // Chevron berputar menunjukkan arah tembus.
          for (let k = 0; k < 4; k++) {
            const a = game.time * 1.6 + k * Math.PI / 2;
            const q = this.project(
              ring.x + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * R,
              ring.y + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * R,
              ring.z + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * R);
            if (q) {
              ctx.beginPath(); ctx.arc(q.x, q.y, clamp(7 * p.s, 3, 13), 0, Math.PI * 2);
              ctx.fillStyle = "#ffffff"; ctx.fill();
              ctx.strokeStyle = "#c47b00"; ctx.lineWidth = 2; ctx.stroke();
            }
          }
          // Nomor ring besar di tengah atas.
          ctx.font = `800 ${clamp(30 * p.s, 15, 44)}px system-ui, sans-serif`;
          ctx.textAlign = "center"; ctx.textBaseline = "middle";
          ctx.strokeStyle = "rgba(90,50,0,0.9)"; ctx.lineWidth = 5;
          ctx.strokeText(String(i + 1), p.x, p.y);
          ctx.fillStyle = "#ffe27a"; ctx.fillText(String(i + 1), p.x, p.y);
        } else if (state === "next") {
          path(); ctx.strokeStyle = "rgba(255,226,140,0.75)"; ctx.lineWidth = clamp(5 * p.s, 2, 10); ctx.stroke();
        } else if (state === "done") {
          path(); ctx.strokeStyle = "rgba(70,200,110,0.4)"; ctx.lineWidth = clamp(4 * p.s, 1.6, 8); ctx.stroke();
        } else {
          path(); ctx.strokeStyle = "rgba(255,255,255,0.34)"; ctx.lineWidth = clamp(3.4 * p.s, 1.4, 7); ctx.stroke();
        }
      } });
    });
  }

  collectCargo(game, items) {
    const ctx = this.ctx;
    for (const c of game.cargos) {
      const p = this.project(c.x, c.y, c.z);
      if (!p) continue;
      items.push({ d: p.d, draw: () => {
        const s = clamp(9 * p.s, 3, 26);
        ctx.save();
        ctx.translate(p.x, p.y); ctx.rotate(c.landed ? 0.2 : c.spin * 0.4);
        ctx.fillStyle = "#c98d4b"; ctx.strokeStyle = "#7a4d1c"; ctx.lineWidth = 2;
        ctx.fillRect(-s / 2, -s / 2, s, s); ctx.strokeRect(-s / 2, -s / 2, s, s);
        ctx.strokeStyle = "#fff2d8";
        ctx.beginPath(); ctx.moveTo(-s / 2, 0); ctx.lineTo(s / 2, 0); ctx.moveTo(0, -s / 2); ctx.lineTo(0, s / 2); ctx.stroke();
        ctx.restore();
        if (!c.landed) { // parasut kecil
          ctx.beginPath(); ctx.arc(p.x, p.y - s * 1.15, s * 0.95, Math.PI, 0);
          ctx.fillStyle = "#ff7a59"; ctx.fill();
          ctx.strokeStyle = "rgba(18,48,63,0.5)"; ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.moveTo(p.x - s * 0.95, p.y - s * 1.15); ctx.lineTo(p.x, p.y - s * 0.4);
          ctx.moveTo(p.x + s * 0.95, p.y - s * 1.15); ctx.lineTo(p.x, p.y - s * 0.4); ctx.stroke();
        }
      } });
    }
  }

  collectBirds(game, items) {
    const ctx = this.ctx;
    for (const flock of game.birdFlocks) {
      for (const b of flock.birds) {
        const p = this.project(b.x, b.y, b.z);
        if (!p || p.d > 2600) continue;
        items.push({ d: p.d, draw: () => {
          const s = clamp(7.5 * p.s, 2.5, 20);
          const flap = Math.sin(game.time * 11 + b.phase) * s * 0.75;
          ctx.strokeStyle = "#274b5e"; ctx.lineWidth = clamp(2.6 * p.s, 1.2, 4);
          ctx.beginPath();
          ctx.moveTo(p.x - s, p.y - flap); ctx.quadraticCurveTo(p.x - s * 0.3, p.y + s * 0.25, p.x, p.y);
          ctx.quadraticCurveTo(p.x + s * 0.3, p.y + s * 0.25, p.x + s, p.y - flap);
          ctx.stroke();
          ctx.fillStyle = "#ffffff";
          ctx.beginPath(); ctx.ellipse(p.x, p.y, s * 0.42, s * 0.2, 0, 0, Math.PI * 2); ctx.fill();
        } });
      }
    }
  }

  collectClouds(game, items) {
    const ctx = this.ctx;
    for (const c of game.clouds) {
      const p = this.project(c.x, c.y, c.z);
      if (!p || p.d > 9000 || p.d < 620) continue;
      items.push({ d: p.d, draw: () => {
        const s = c.s * p.s;
        if (s < 4) return;
        const puffs = [[0, 0, 1], [-0.62, 0.12, 0.68], [0.62, 0.1, 0.72], [-0.3, -0.22, 0.6], [0.34, -0.2, 0.64]];
        for (const [ox, oy, os] of puffs) {
          ctx.beginPath();
          ctx.ellipse(p.x + ox * s, p.y + oy * s * 0.42, s * 0.52 * os, s * 0.24 * os, 0, 0, Math.PI * 2);
          ctx.fillStyle = c.ash ? "rgba(128,110,94,0.62)" : "rgba(255,255,255,0.82)";
          ctx.fill();
        }
        if (!c.ash) {
          ctx.beginPath();
          ctx.ellipse(p.x, p.y + s * 0.1, s * 0.78, s * 0.2, 0, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(214,236,250,0.55)"; ctx.fill();
        }
      } });
    }
  }

  drawPrediction(game) {
    if (!game.prediction || game.screen !== "flying" || !game.mission || game.mission.phase !== "cargo") return;
    const ctx = this.ctx;
    const pred = game.prediction;
    const pad = PADS[game.mission.padIndex];
    const dist = Math.hypot(pred.x - pad.x, pred.z - pad.z);
    const col = dist <= pad.r ? "#2ee66b" : dist <= pad.r * 2.2 ? "#ffc21f" : "#ffffff";
    const p = this.project(pred.x, pred.y + 1.6, pred.z);
    const plane = this.project(game.plane.x, game.plane.y - 3, game.plane.z);
    if (!p) return;
    if (plane) {
      ctx.strokeStyle = col; ctx.lineWidth = 2.4; ctx.setLineDash([8, 8]);
      ctx.beginPath(); ctx.moveTo(plane.x, plane.y); ctx.lineTo(p.x, p.y); ctx.stroke();
      ctx.setLineDash([]);
    }
    const r = clamp(30 * p.s, 10, 54);
    ctx.strokeStyle = col; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * 0.42, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(p.x - r * 0.55, p.y); ctx.lineTo(p.x + r * 0.55, p.y);
    ctx.moveTo(p.x, p.y - r * 0.4); ctx.lineTo(p.x, p.y + r * 0.4);
    ctx.stroke();
    ctx.font = "800 15px system-ui, sans-serif"; ctx.textAlign = "center";
    ctx.strokeStyle = "rgba(10,38,54,0.9)"; ctx.lineWidth = 4;
    const label = dist <= pad.r ? "JATUHKAN SEKARANG!" : `${Math.round(dist)} m dari bantalan`;
    ctx.strokeText(label, p.x, p.y - r * 0.62);
    ctx.fillStyle = col; ctx.fillText(label, p.x, p.y - r * 0.62);
  }

  drawContrail(game) {
    const ctx = this.ctx;
    const pts = game.contrail;
    for (let i = 1; i < pts.length; i++) {
      const a = this.project(pts[i - 1].x, pts[i - 1].y, pts[i - 1].z);
      const b = this.project(pts[i].x, pts[i].y, pts[i].z);
      if (!a || !b) continue;
      const f = i / pts.length;
      ctx.strokeStyle = `rgba(255,255,255,${(f * 0.65).toFixed(3)})`;
      ctx.lineWidth = clamp((1.5 + f * 5) * b.s * 2.2, 1, 13);
      ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }

  // Transform titik lokal pesawat -> dunia. Lokal: x kanan, y atas, z ke ekor (hidung -z).
  planePoint(p, lx, ly, lz) {
    const cr = Math.cos(p.roll), sr = Math.sin(p.roll);
    const x1 = lx * cr + ly * sr;
    const y1 = -lx * sr + ly * cr;
    const cp = Math.cos(p.pitch), sp = Math.sin(p.pitch);
    const y2 = y1 * cp - lz * sp;
    const z2 = y1 * sp + lz * cp;
    const fx = Math.sin(p.heading), fz = -Math.cos(p.heading);
    const rx = Math.cos(p.heading), rz = Math.sin(p.heading);
    return {
      x: p.x + rx * x1 - fx * z2,
      y: p.y + y2,
      z: p.z + rz * x1 - fz * z2,
    };
  }

  drawPlane(game) {
    const ctx = this.ctx;
    const p = game.plane;
    const buffetShake = p.buffet * 0.35;
    const shake = (Math.random() - 0.5) * buffetShake + (game.ashFactor || 0) * (Math.random() - 0.5) * 0.22;
    const pp = { ...p, pitch: p.pitch + shake * 0.4, roll: p.roll + shake };
    const P = (lx, ly, lz) => {
      const w = this.planePoint(pp, lx, ly, lz);
      return this.project(w.x, w.y, w.z);
    };
    const faces = [];
    const quad = (a, b, c, d, col) => {
      const pts = [P(...a), P(...b), P(...c), P(...d)];
      if (pts.every(Boolean)) faces.push({ pts, col, d: pts.reduce((s, q) => s + q.d, 0) / 4 });
    };
    const tri = (a, b, c, col) => {
      const pts = [P(...a), P(...b), P(...c)];
      if (pts.every(Boolean)) faces.push({ pts, col, d: pts.reduce((s, q) => s + q.d, 0) / 3 });
    };
    // Badan: hidung runcing, kabin, ekor.
    quad([-1.5, -1.1, -7.5], [1.5, -1.1, -7.5], [1.9, 0.9, -2.5], [-1.9, 0.9, -2.5], "#e8492f");
    quad([-1.9, 0.9, -2.5], [1.9, 0.9, -2.5], [1.5, 0.7, 4.5], [-1.5, 0.7, 4.5], "#ff6a3d");
    quad([-1.5, 0.7, 4.5], [1.5, 0.7, 4.5], [0.55, 0.45, 9.5], [-0.55, 0.45, 9.5], "#e8492f");
    quad([-1.9, -1.2, -2.5], [1.9, -1.2, -2.5], [1.5, -0.9, 4.5], [-1.5, -0.9, 4.5], "#fff2d8");
    quad([-1.5, -0.9, 4.5], [1.5, -0.9, 4.5], [0.55, -0.4, 9.5], [-0.55, -0.4, 9.5], "#ffe3ae");
    quad([-1.9, -1.2, -2.5], [-1.9, 0.9, -2.5], [-1.5, 0.7, 4.5], [-1.5, -0.9, 4.5], "#f4f7f5");
    quad([1.9, -1.2, -2.5], [1.5, -0.9, 4.5], [1.5, 0.7, 4.5], [1.9, 0.9, -2.5], "#f4f7f5");
    // Sayap utama lebar dengan ujung kuning.
    quad([-13.5, 0.15, -1.2], [13.5, 0.15, -1.2], [12.2, 0.15, 2.1], [-12.2, 0.15, 2.1], "#fff6e8");
    quad([-13.5, 0.15, -1.2], [-10.6, 0.15, -1.2], [-10.2, 0.15, 2.1], [-12.2, 0.15, 2.1], "#ffc21f");
    quad([10.6, 0.15, -1.2], [13.5, 0.15, -1.2], [12.2, 0.15, 2.1], [10.2, 0.15, 2.1], "#ffc21f");
    quad([-13.5, -0.25, -1.2], [13.5, -0.25, -1.2], [12.2, -0.25, 2.1], [-12.2, -0.25, 2.1], "#d9e6ea");
    // Kanopi kaca biru.
    quad([-1.25, 0.9, -3.4], [1.25, 0.9, -3.4], [1.05, 2.0, -0.6], [-1.05, 2.0, -0.6], "#8fdcff");
    quad([-1.05, 2.0, -0.6], [1.05, 2.0, -0.6], [0.9, 1.15, 1.8], [-0.9, 1.15, 1.8], "#bdefff");
    // Sirip ekor + stabilizer.
    tri([0, 0.6, 6.2], [0, 4.4, 9.2], [0, 0.5, 9.6], "#e8492f");
    quad([-5.4, 0.55, 8.0], [5.4, 0.55, 8.0], [4.7, 0.55, 10.0], [-4.7, 0.55, 10.0], "#fff6e8");
    // Pod kargo pos di perut.
    quad([-1.3, -2.5, -1.5], [1.3, -2.5, -1.5], [1.3, -1.2, 3.2], [-1.3, -1.2, 3.2], "#2e7d9f");
    // Roda.
    for (const sx of [-2.6, 2.6]) {
      const w = P(sx, -2.9, -0.6);
      if (w) faces.push({ circle: w, r: clamp(1.05 * w.s, 2, 22), col: "#26313a", d: w.d });
    }
    faces.sort((a, b) => b.d - a.d);
    for (const f of faces) {
      if (f.circle) {
        ctx.beginPath(); ctx.arc(f.circle.x, f.circle.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = f.col; ctx.fill();
        ctx.beginPath(); ctx.arc(f.circle.x, f.circle.y, f.r * 0.45, 0, Math.PI * 2);
        ctx.fillStyle = "#cfd8dc"; ctx.fill();
      } else {
        this.poly(f.pts, f.col, "rgba(90,40,20,0.35)", 1.2);
      }
    }
    // Baling-baling berputar + cakram transparan.
    const nose = P(0, 0, -8.1);
    const hub = P(0, 0, -7.6);
    if (nose && hub) {
      const r = clamp(2.35 * nose.s, 5, 64);
      ctx.beginPath(); ctx.ellipse(nose.x, nose.y, r, r * 0.96, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(240,248,255,0.13)"; ctx.fill();
      ctx.strokeStyle = "rgba(38,49,58,0.55)"; ctx.lineWidth = 2; ctx.stroke();
      const a0 = game.time * (14 + p.throttle * 46);
      ctx.strokeStyle = "rgba(38,49,58,0.85)"; ctx.lineWidth = clamp(0.55 * nose.s, 2, 9); ctx.lineCap = "round";
      for (let k = 0; k < 3; k++) {
        const a = a0 + k * Math.PI * 2 / 3;
        ctx.beginPath();
        ctx.moveTo(nose.x, nose.y);
        ctx.lineTo(nose.x + Math.cos(a) * r, nose.y + Math.sin(a) * r * 0.96);
        ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(nose.x, nose.y, clamp(0.8 * nose.s, 2.5, 16), 0, Math.PI * 2);
      ctx.fillStyle = "#ffc21f"; ctx.fill();
    }
    // Lampu navigasi berkedip di ujung sayap.
    if (Math.floor(game.time * 2.2) % 2 === 0) {
      for (const [lx, col] of [[-13.5, "#ff3b30"], [13.5, "#2ee66b"]]) {
        const q = P(lx, 0.3, 0.4);
        if (q) { ctx.beginPath(); ctx.arc(q.x, q.y, clamp(0.55 * q.s, 2, 10), 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill(); }
      }
    }
  }

  drawCockpit(game) {
    const ctx = this.ctx, W = this.W, H = this.H;
    const p = game.plane;
    // Hidung pesawat + baling-baling samar di tengah bawah.
    ctx.beginPath();
    ctx.moveTo(W * 0.36, H);
    ctx.quadraticCurveTo(W * 0.44, H * 0.72, W * 0.5, H * 0.70);
    ctx.quadraticCurveTo(W * 0.56, H * 0.72, W * 0.64, H);
    ctx.closePath();
    ctx.fillStyle = "#e8492f"; ctx.fill();
    ctx.strokeStyle = "rgba(90,40,20,0.5)"; ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(W / 2, H * 0.70, 96, 92, 0, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(240,248,255,0.13)"; ctx.fill();
    ctx.strokeStyle = "rgba(38,49,58,0.4)"; ctx.stroke();
    const a0 = game.time * (14 + p.throttle * 46);
    ctx.strokeStyle = "rgba(38,49,58,0.6)"; ctx.lineWidth = 7; ctx.lineCap = "round";
    for (let k = 0; k < 3; k++) {
      const a = a0 + k * Math.PI * 2 / 3;
      ctx.beginPath(); ctx.moveTo(W / 2, H * 0.70);
      ctx.lineTo(W / 2 + Math.cos(a) * 96, H * 0.70 + Math.sin(a) * 92); ctx.stroke();
    }
    // Bingkai kanopi + dasbor.
    ctx.strokeStyle = "rgba(18,48,63,0.85)"; ctx.lineWidth = 14;
    ctx.beginPath(); ctx.moveTo(6, H); ctx.quadraticCurveTo(W * 0.06, H * 0.3, W * 0.30, 6); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(W - 6, H); ctx.quadraticCurveTo(W * 0.94, H * 0.3, W * 0.70, 6); ctx.stroke();
    ctx.fillStyle = "rgba(14,36,50,0.92)";
    ctx.beginPath();
    ctx.moveTo(0, H); ctx.lineTo(0, H * 0.90);
    ctx.quadraticCurveTo(W / 2, H * 0.80, W, H * 0.90);
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#ffd76a";
    ctx.font = "800 17px system-ui, sans-serif"; ctx.textAlign = "center";
    ctx.fillText("SULFUR POST · KOKPIT", W / 2, H * 0.945);
  }
}

function shade(hex, f) {
  const [r, g, b] = hexRgb(hex);
  return `rgb(${clamp(r * f, 0, 255) | 0},${clamp(g * f, 0, 255) | 0},${clamp(b * f, 0, 255) | 0})`;
}
