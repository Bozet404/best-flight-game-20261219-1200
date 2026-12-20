// hud.js — instrumen terbang lengkap: attitude, speed, alt, compass tape, vario,
// throttle, fuel, minimap rute, skor/timer, banner objektif, radio feed.
import { clamp, fmtInt, fmtTime, PALETTE, wrapAngle } from "./config.js";
import { RINGS, PADS, RUNWAY, VOLCANO } from "./world.js";

const KT = 1.94384;      // m/s -> knots
const FT = 3.28084;      // m -> feet

function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PALETTE.panel; ctx.fill();
  ctx.strokeStyle = "rgba(255,215,106,0.85)"; ctx.lineWidth = 2; ctx.stroke();
}
function label(ctx, text, x, y, size = 12, col = "#bfe6f5", align = "left", weight = 700) {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = "alphabetic";
  ctx.fillStyle = col; ctx.fillText(text, x, y);
}

export function drawHud(ctx, W, H, game) {
  const p = game.plane, m = game.mission;
  ctx.save();
  drawCompass(ctx, W, p);
  drawObjectiveBanner(ctx, W, game);
  drawScoreBox(ctx, W, game);
  drawLeftInstruments(ctx, H, game);
  drawRightStack(ctx, W, H, game);
  drawRadioFeed(ctx, W, game);
  drawWarnings(ctx, W, H, game);
  drawTargetArrow(ctx, W, H, game);
  ctx.restore();
  void m;
}

function drawCompass(ctx, W, p) {
  const w = 460, x = W / 2 - w / 2, y = 14, h = 44;
  panel(ctx, x, y, w, h, 10);
  const headingDeg = ((p.heading * 180 / Math.PI) + 360) % 360;
  const pxPerDeg = 3.4;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 4, y + 4, w - 8, h - 8, 8); ctx.clip();
  for (let d = -80; d <= 80; d += 5) {
    const deg = Math.round((headingDeg + d) / 5) * 5;
    const off = (deg - headingDeg + 540) % 360 - 180;
    const sx = W / 2 + off * pxPerDeg;
    if (sx < x + 8 || sx > x + w - 8) continue;
    const norm = ((deg % 360) + 360) % 360;
    const major = norm % 30 === 0;
    ctx.strokeStyle = major ? "#ffd76a" : "rgba(191,230,245,0.7)";
    ctx.lineWidth = major ? 2.4 : 1.4;
    ctx.beginPath(); ctx.moveTo(sx, y + h - 8); ctx.lineTo(sx, y + h - (major ? 22 : 15)); ctx.stroke();
    if (major) {
      const names = { 0: "N", 30: "03", 60: "06", 90: "E", 120: "12", 150: "15", 180: "S", 210: "21", 240: "24", 270: "W", 300: "30", 330: "33" };
      label(ctx, names[norm] || "", sx, y + 20, 15, norm % 90 === 0 ? "#ffffff" : "#bfe6f5", "center", 800);
    }
  }
  ctx.restore();
  // Penunjuk tengah + angka heading.
  ctx.fillStyle = "#ffc21f";
  ctx.beginPath();
  ctx.moveTo(W / 2, y + h + 2); ctx.lineTo(W / 2 - 9, y + h - 12); ctx.lineTo(W / 2 + 9, y + h - 12);
  ctx.closePath(); ctx.fill();
  label(ctx, `${String(Math.round(headingDeg)).padStart(3, "0")}°`, W / 2, y + h + 26, 17, "#ffffff", "center", 800);
}

function drawObjectiveBanner(ctx, W, game) {
  const m = game.mission;
  if (!m) return;
  const obj = m.objective(game.plane);
  const w = 560, x = W / 2 - w / 2, y = 92;
  panel(ctx, x, y, w, 58, 12);
  ctx.fillStyle = "#ffc21f";
  ctx.beginPath(); ctx.roundRect(x, y, 10, 58, 5); ctx.fill();
  label(ctx, obj.title, W / 2, y + 27, 21, "#ffffff", "center", 900);
  label(ctx, obj.sub, W / 2, y + 49, 14.5, "#ffe9a8", "center", 700);
  // Flash skor di bawah banner.
  if (m.bannerFlash && game.time < m.bannerFlashUntil) {
    const a = clamp(m.bannerFlashUntil - game.time, 0, 1);
    ctx.globalAlpha = a;
    ctx.font = "900 27px system-ui, sans-serif"; ctx.textAlign = "center";
    ctx.strokeStyle = "rgba(10,38,54,0.92)"; ctx.lineWidth = 7;
    ctx.strokeText(m.bannerFlash, W / 2, y + 92);
    label(ctx, m.bannerFlash, W / 2, y + 92, 27, "#ffe27a", "center", 900);
    ctx.globalAlpha = 1;
  }
}

function drawScoreBox(ctx, W, game) {
  const m = game.mission;
  const x = 16, y = 14, w = 252, h = 96;
  panel(ctx, x, y, w, h);
  label(ctx, "SKOR", x + 16, y + 26, 13, "#bfe6f5");
  label(ctx, fmtInt(m ? m.score : 0), x + 16, y + 58, 34, "#ffffff", "left", 900);
  label(ctx, `⏱ ${fmtTime(game.elapsed)}`, x + w - 16, y + 30, 19, "#ffe9a8", "right", 800);
  const route = game.route;
  label(ctx, `${route.name} · skor x${route.mult}`, x + 16, y + 82, 14, "#ffd76a");
  if (m && m.combo > 1 && m.phase === "rings") {
    label(ctx, `KOMBO x${m.combo}`, x + w - 16, y + 58, 17, "#2ee66b", "right", 900);
  }
  void W;
}

function drawLeftInstruments(ctx, H, game) {
  const p = game.plane;
  const x = 16, y = H - 252, w = 268, h = 236;
  panel(ctx, x, y, w, h, 14);
  // Attitude indicator.
  const cx = x + 74, cy = y + 82, r = 58;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-p.roll);
  const pitchPx = clamp(p.pitch, -0.7, 0.7) * 74;
  ctx.fillStyle = "#57b6e8"; ctx.fillRect(-r - 30, -r - 40 + pitchPx, (r + 30) * 2, r + 40);
  ctx.fillStyle = "#8a6a42"; ctx.fillRect(-r - 30, pitchPx, (r + 30) * 2, r + 40);
  ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-r - 30, pitchPx); ctx.lineTo(r + 30, pitchPx); ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,0.75)"; ctx.lineWidth = 1.6;
  for (const off of [-36, -18, 18, 36]) {
    ctx.beginPath(); ctx.moveTo(-20, pitchPx + off); ctx.lineTo(20, pitchPx + off); ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = "#ffd76a"; ctx.lineWidth = 3; ctx.stroke();
  // Simbol pesawat tetap.
  ctx.strokeStyle = "#ffc21f"; ctx.lineWidth = 4; ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx - 34, cy); ctx.lineTo(cx - 10, cy); ctx.lineTo(cx, cy + 7); ctx.lineTo(cx + 10, cy); ctx.lineTo(cx + 34, cy);
  ctx.stroke();
  ctx.fillStyle = "#ffc21f"; ctx.beginPath(); ctx.arc(cx, cy, 3.4, 0, Math.PI * 2); ctx.fill();
  label(ctx, "ATTITUDE", cx, y + 152, 11.5, "#bfe6f5", "center");

  // Speed + altitude besar di kanan attitude.
  const knots = p.speed * KT;
  const feet = Math.max(0, p.y * FT);
  label(ctx, "SPEED", x + 152, y + 40, 12, "#bfe6f5");
  label(ctx, `${Math.round(knots)}`, x + 152, y + 78, 38, knots < 58 && !p.onGround ? "#ff6a5e" : "#ffffff", "left", 900);
  label(ctx, "kt", x + 226, y + 78, 16, "#bfe6f5");
  label(ctx, "ALTITUDE", x + 152, y + 108, 12, "#bfe6f5");
  label(ctx, fmtInt(feet), x + 152, y + 144, 32, "#ffffff", "left", 900);
  label(ctx, "ft", x + 238, y + 144, 15, "#bfe6f5");

  // Variometer: batang vertikal -10..+10 m/s.
  const vx = x + 24, vy0 = y + 186, vw = 164, vh = 16;
  label(ctx, "VARIO", vx, vy0 - 6, 11.5, "#bfe6f5");
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.beginPath(); ctx.roundRect(vx, vy0, vw, vh, 7); ctx.fill();
  const mid = vx + vw / 2;
  const frac = clamp(p.vy / 11, -1, 1);
  ctx.fillStyle = p.vy >= 0 ? "#2ee66b" : "#ffb03a";
  ctx.beginPath();
  ctx.roundRect(Math.min(mid, mid + frac * vw / 2), vy0 + 2, Math.abs(frac) * vw / 2, vh - 4, 5);
  ctx.fill();
  ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(mid, vy0 - 2); ctx.lineTo(mid, vy0 + vh + 2); ctx.stroke();
  label(ctx, `${p.vy >= 0 ? "+" : ""}${p.vy.toFixed(1)} m/s`, vx + vw + 8, vy0 + 14, 14, "#ffffff", "left", 800);
  if (p.thermal > 0.6) label(ctx, `♨ TERMAL +${p.thermal.toFixed(1)}`, vx, vy0 + 38, 14.5, "#ffe27a", "left", 900);
  else label(ctx, p.onGround ? "DI LANDASAN" : "UDARA BEBAS", vx, vy0 + 38, 13, "#bfe6f5");
}

function bar(ctx, x, y, w, h, frac, col, warnCol, warnBelow) {
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.fill();
  ctx.fillStyle = frac < warnBelow ? warnCol : col;
  ctx.beginPath(); ctx.roundRect(x, y, Math.max(h, w * clamp(frac, 0, 1)), h, h / 2); ctx.fill();
}

function drawRightStack(ctx, W, H, game) {
  const p = game.plane, m = game.mission;
  const w = 252, x = W - w - 16;
  // Minimap.
  const mapY = 14, mapH = 238;
  panel(ctx, x, mapY, w, mapH, 14);
  label(ctx, "PETA KALDERA", x + 16, mapY + 26, 13, "#bfe6f5");
  label(ctx, "N ↑", x + w - 16, mapY + 26, 14, "#ffd76a", "right", 800);
  const mx = x + w / 2, my = mapY + 134, scale = 0.0295;
  const toMap = (wx, wz) => [mx + wx * scale, my + wz * scale];
  // Laut + pulau.
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 10, mapY + 36, w - 20, mapH - 48, 10); ctx.clip();
  ctx.fillStyle = "#17a7c4"; ctx.fillRect(x + 10, mapY + 36, w - 20, mapH - 48);
  ctx.beginPath(); ctx.ellipse(mx, my, 2950 * scale, 2350 * scale, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#58b04c"; ctx.fill();
  ctx.strokeStyle = "#f4dc9e"; ctx.lineWidth = 3; ctx.stroke();
  // Kerucut + kawah belerang.
  const [vx, vy] = toMap(VOLCANO.x, VOLCANO.z);
  ctx.beginPath(); ctx.arc(vx, vy, 1750 * scale * 0.62, 0, Math.PI * 2);
  ctx.fillStyle = "#9a5a3c"; ctx.fill();
  ctx.beginPath(); ctx.arc(vx, vy, 300 * scale, 0, Math.PI * 2);
  ctx.fillStyle = "#f2d13c"; ctx.fill();
  // Sawah.
  ctx.fillStyle = "rgba(168,221,122,0.85)";
  ctx.beginPath(); ctx.ellipse(...toMap(1150, 900), 52, 34, 0.4, 0, Math.PI * 2); ctx.fill();
  // Rute ring: garis putus-putus.
  ctx.strokeStyle = "rgba(255,255,255,0.85)"; ctx.lineWidth = 2; ctx.setLineDash([5, 5]);
  ctx.beginPath();
  const [rx0, ry0] = toMap(RUNWAY.x, RUNWAY.zSouth - 140);
  ctx.moveTo(rx0, ry0);
  for (const r of RINGS) { const [a, b] = toMap(r.x, r.z); ctx.lineTo(a, b); }
  for (const pad of PADS) { const [a, b] = toMap(pad.x, pad.z); ctx.lineTo(a, b); }
  ctx.lineTo(rx0, ry0);
  ctx.stroke(); ctx.setLineDash([]);
  // Landasan.
  const [l1x, l1y] = toMap(RUNWAY.x, RUNWAY.zNorth);
  const [l2x, l2y] = toMap(RUNWAY.x, RUNWAY.zSouth);
  ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 5; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(l1x, l1y); ctx.lineTo(l2x, l2y); ctx.stroke();
  label(ctx, "36", l2x + 8, l2y + 4, 12, "#ffffff", "left", 900);
  // Ring.
  RINGS.forEach((r, i) => {
    const [a, b] = toMap(r.x, r.z);
    const state = !m ? "next" : i < m.ringsCleared ? "done" : m.phase === "rings" && i === m.ringIndex ? "active" : "idle";
    ctx.beginPath(); ctx.arc(a, b, state === "active" ? 8 : 5.5, 0, Math.PI * 2);
    ctx.fillStyle = state === "active" ? "#ffc21f" : state === "done" ? "#2ee66b" : "rgba(255,255,255,0.85)";
    ctx.fill();
    ctx.strokeStyle = "#12303f"; ctx.lineWidth = 1.6; ctx.stroke();
    if (state === "active") label(ctx, String(i + 1), a, b + 4, 10.5, "#12303f", "center", 900);
  });
  // Bantalan desa.
  PADS.forEach((pad, i) => {
    const [a, b] = toMap(pad.x, pad.z);
    const active = m && m.phase === "cargo" && m.padIndex === i;
    ctx.beginPath(); ctx.arc(a, b, active ? 8 : 6, 0, Math.PI * 2);
    ctx.fillStyle = active ? "#ff5a3c" : "#ffffff"; ctx.fill();
    ctx.strokeStyle = "#d64533"; ctx.lineWidth = 2.4; ctx.stroke();
    label(ctx, "P", a, b + 4, 10, active ? "#ffffff" : "#d64533", "center", 900);
  });
  // Pesawat: panah heading.
  const [px, py] = toMap(p.x, p.z);
  ctx.save();
  ctx.translate(px, py); ctx.rotate(p.heading);
  ctx.fillStyle = "#ffffff"; ctx.strokeStyle = "#12303f"; ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(0, -11); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.restore();

  // Throttle + fuel + angin + status.
  const y = H - 252, h = 236;
  panel(ctx, x, y, w, h, 14);
  label(ctx, "THROTTLE", x + 16, y + 30, 12.5, "#bfe6f5");
  label(ctx, `${Math.round(p.throttle * 100)}%`, x + w - 16, y + 30, 17, "#ffffff", "right", 900);
  bar(ctx, x + 16, y + 40, w - 32, 17, p.throttle, "#ffc21f", "#ffc21f", -1);
  label(ctx, "FUEL", x + 16, y + 86, 12.5, "#bfe6f5");
  label(ctx, `${Math.round(p.fuel)}`, x + w - 16, y + 86, 17, p.fuel < 22 ? "#ff6a5e" : "#ffffff", "right", 900);
  bar(ctx, x + 16, y + 96, w - 32, 17, p.fuel / 100, "#2ee66b", "#ff5a3c", 0.22);
  label(ctx, `ANGIN ${Math.round(p.windDirDeg)}° · ${(p.windSpeed * KT).toFixed(0)} kt`, x + 16, y + 140, 14.5, "#ffe9a8", "left", 800);
  label(ctx, `PAKET DI LAMBUNG: ${p.cargoAboard} / 5`, x + 16, y + 166, 14.5, "#ffffff", "left", 800);
  const status = [
    game.cameraMode === "chase" ? "CHASE" : "KOKPIT",
    game.input.mouseSteer ? "STEER ON" : "STEER OFF",
    game.audio.muted ? "SND OFF" : "SND ON",
  ].join(" · ");
  label(ctx, status, x + 16, y + 194, 13.5, "#bfe6f5", "left", 800);
  label(ctx, "H = bantuan · P = jeda", x + 16, y + 218, 12.5, "#8fc7dd");
}

function drawRadioFeed(ctx, W, game) {
  const m = game.mission;
  if (!m || m.radio.length === 0) return;
  const items = m.radio.slice(-3);
  const w = 430, x = W - w - 16;
  let y = 266;
  for (const item of items) {
    const age = game.time - item.at;
    if (age > 9) continue;
    ctx.globalAlpha = clamp(1 - Math.max(0, age - 7) / 2, 0, 1);
    panel(ctx, x, y, w, 40, 9);
    ctx.fillStyle = "#2ee66b";
    ctx.beginPath(); ctx.arc(x + 20, y + 20, 6, 0, Math.PI * 2); ctx.fill();
    label(ctx, "RADIO", x + 34, y + 17, 10.5, "#2ee66b", "left", 900);
    // Potong teks panjang supaya tetap di panel.
    let text = item.text;
    ctx.font = "700 14px system-ui, sans-serif";
    while (ctx.measureText(text).width > w - 56 && text.length > 8) text = text.slice(0, -2);
    if (text !== item.text) text = text.trimEnd() + "…";
    label(ctx, text, x + 34, y + 34, 14, "#ffffff", "left", 700);
    ctx.globalAlpha = 1;
    y += 48;
  }
}

function drawWarnings(ctx, W, H, game) {
  const p = game.plane;
  const warnings = [];
  if (p.stalling) warnings.push({ text: "⚠ STALL — TURUNKAN HIDUNG!", col: "#ff5a3c" });
  if (p.fuel < 18 && p.fuel > 0) warnings.push({ text: "⛽ FUEL MENIPIS — MANFAATKAN TERMAL", col: "#ffb03a" });
  if (p.fuel <= 0) warnings.push({ text: "⛽ FUEL HABIS — MELUNCUR KE LANDASAN!", col: "#ff5a3c" });
  if (game.ashFactor > 0.45) warnings.push({ text: "🌋 AWAN ABU — TURBULENSI", col: "#ffb03a" });
  warnings.forEach((wn, i) => {
    const y = H * 0.30 + i * 46;
    if (Math.floor(game.time * 2.6) % 2 === 0 || i > 0) {
      ctx.font = "900 26px system-ui, sans-serif";
      const tw = ctx.measureText(wn.text).width + 44;
      panel(ctx, W / 2 - tw / 2, y - 32, tw, 44, 10);
      label(ctx, wn.text, W / 2, y, 26, wn.col, "center", 900);
    }
  });
}

function drawTargetArrow(ctx, W, H, game) {
  const m = game.mission;
  if (!m || game.screen !== "flying") return;
  const obj = m.objective(game.plane);
  if (!obj.target) return;
  const p = game.plane;
  const bearing = Math.atan2(obj.target.x - p.x, -(obj.target.z - p.z));
  const rel = wrapAngle(bearing - p.heading);
  const cx = W / 2, cy = H * 0.62;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rel);
  ctx.fillStyle = "rgba(255,194,31,0.92)";
  ctx.strokeStyle = "rgba(90,50,0,0.9)"; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -30); ctx.lineTo(13, -6); ctx.lineTo(4, -6); ctx.lineTo(4, 16); ctx.lineTo(-4, 16); ctx.lineTo(-4, -6); ctx.lineTo(-13, -6);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  const d = Math.round(Math.hypot(obj.target.x - p.x, obj.target.z - p.z));
  label(ctx, `${d} m`, cx, cy + 44, 16, "#ffffff", "center", 900);
}
