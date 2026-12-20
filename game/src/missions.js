// missions.js — urutan objektif: takeoff → 10 ring → 3 cargo drop → landing + skor.
import { SCORE, clamp, RADIO_LINES } from "./config.js";
import { RINGS, PADS, RUNWAY, runwayCenterlineError } from "./world.js";

export class Mission {
  constructor(route) {
    this.route = route;
    this.phase = "takeoff"; // takeoff | rings | cargo | landing | done
    this.ringIndex = 0;
    this.padIndex = 0;
    this.combo = 0;
    this.lastRingAt = -99;
    this.score = 0;
    this.breakdown = { takeoff: 0, rings: 0, cargo: 0, landing: 0, time: 0, fuel: 0, penalty: 0 };
    this.ringsCleared = 0;
    this.cargoDelivered = 0;
    this.cargoResults = [];
    this.landingGrade = null;
    this.radio = []; // {text, at}
    this.bannerFlash = "";
    this.bannerFlashUntil = 0;
  }

  say(kind, now) {
    const lines = RADIO_LINES[kind];
    if (!lines) return;
    const text = lines[Math.floor(Math.random() * lines.length)];
    this.radio.push({ text, at: now });
    if (this.radio.length > 5) this.radio.shift();
  }
  flash(text, now, dur = 2.6) { this.bannerFlash = text; this.bannerFlashUntil = now + dur; }

  addScore(bucket, pts) {
    const v = Math.round(pts * this.route.mult);
    this.breakdown[bucket] += v;
    this.score += v;
    return v;
  }

  onLiftoff(now) {
    if (this.phase !== "takeoff") return;
    this.phase = "rings";
    const v = this.addScore("takeoff", SCORE.takeoff);
    this.flash(`LEPAS LANDAS! +${v}`, now);
    this.say("takeoff", now);
  }

  // Cek pesawat menembus ring aktif (jarak 3D ke pusat < r).
  checkRing(p, now) {
    if (this.phase !== "rings") return false;
    const ring = RINGS[this.ringIndex];
    const d = Math.hypot(p.x - ring.x, p.y - ring.y, p.z - ring.z);
    if (d > ring.r) return false;
    const fast = now - this.lastRingAt < 26;
    this.combo = fast ? this.combo + 1 : 1;
    this.lastRingAt = now;
    const pts = SCORE.ring + (this.combo - 1) * SCORE.ringComboStep;
    const v = this.addScore("rings", pts);
    this.ringsCleared++;
    this.ringIndex++;
    this.flash(this.combo > 1 ? `RING ${this.ringsCleared}/10 · KOMBO x${this.combo} +${v}` : `RING ${this.ringsCleared}/10 +${v}`, now);
    this.say(this.combo >= 3 ? "combo" : "ring", now);
    if (this.ringIndex >= RINGS.length) {
      this.phase = "cargo";
      this.flash("SEMUA RING BERSIH — ANTAR 3 PAKET POS!", now, 3.4);
    }
    return true;
  }

  activeRing() { return this.phase === "rings" ? RINGS[this.ringIndex] : null; }
  nextRing() { return this.phase === "rings" && this.ringIndex + 1 < RINGS.length ? RINGS[this.ringIndex + 1] : null; }
  activePad() { return this.phase === "cargo" ? PADS[this.padIndex] : null; }

  onCargoLanded(cargo, now) {
    const pad = PADS[this.padIndex];
    if (!pad) return;
    const dist = Math.hypot(cargo.x - pad.x, cargo.z - pad.z);
    let pts = 0, label = "";
    if (dist <= pad.r * 0.55) { pts = SCORE.cargoBullseye; label = "BULLSEYE"; }
    else if (dist <= pad.r) { pts = SCORE.cargoNear; label = "TEPAT DI BANTALAN"; }
    else if (dist <= pad.r * 2.6) { pts = SCORE.cargoFar; label = "DEKAT BANTALAN"; }
    else { pts = 60; label = "MELESET JAUH"; }
    const v = this.addScore("cargo", pts);
    this.cargoResults.push({ pad: pad.name, dist: Math.round(dist), pts: v, label });
    if (dist <= pad.r * 2.6) this.cargoDelivered++;
    this.flash(`${label} — ${pad.name} (${Math.round(dist)} m) +${v}`, now, 3.2);
    this.say(dist <= pad.r ? "cargoHit" : "cargoMiss", now);
    this.padIndex++;
    if (this.padIndex >= PADS.length) {
      this.phase = "landing";
      this.flash("SEMUA PAKET TERANTAR — PULANG & MENDARAT!", now, 3.4);
      this.say("final", now);
    }
  }

  birdPenalty(now) {
    const v = Math.round(SCORE.birdPenalty * this.route.mult);
    this.breakdown.penalty += v;
    this.score = Math.max(0, this.score - v);
    this.flash(`Kawanan burung! -${v}`, now, 2.0);
    this.say("bird", now);
  }

  // Nilai pendaratan: kelembutan, kecepatan sentuh, centerline, sink rate.
  gradeLanding(p, touch, elapsed) {
    const sinkScore = clamp(1 - Math.max(0, touch.sink - 0.6) / 5.4, 0, 1);
    const speedScore = clamp(1 - Math.max(0, touch.speed - 30) / 30, 0, 1);
    const centerErr = runwayCenterlineError(p.x);
    const centerScore = clamp(1 - centerErr / 24, 0, 1);
    const rollScore = clamp(1 - Math.abs(p.roll) / 0.5, 0, 1);
    const quality = sinkScore * 0.38 + speedScore * 0.24 + centerScore * 0.24 + rollScore * 0.14;
    const landingPts = this.addScore("landing", SCORE.landingMax * quality);
    const timePts = this.addScore("time", SCORE.timeBonusMax * clamp(1 - elapsed / 720, 0, 1));
    const fuelPts = this.addScore("fuel", Math.max(0, p.fuel) * SCORE.fuelBonusPerUnit);
    const grade = quality > 0.88 ? "S" : quality > 0.72 ? "A" : quality > 0.52 ? "B" : "C";
    this.landingGrade = {
      grade, quality, sink: touch.sink, speed: touch.speed, centerErr,
      landingPts, timePts, fuelPts,
    };
    this.phase = "done";
    return this.landingGrade;
  }

  objective(p) {
    switch (this.phase) {
      case "takeoff": return { title: "LEPAS LANDAS DARI LANDASAN 36", sub: "Shift = throttle naik · W/↑ angkat hidung di 60 kt", target: null };
      case "rings": {
        const r = RINGS[this.ringIndex];
        const d = Math.round(Math.hypot(p.x - r.x, p.y - r.y, p.z - r.z));
        return { title: `RING TERMAL ${this.ringIndex + 1}/10`, sub: `${d} m — tembus cincin emas`, target: r };
      }
      case "cargo": {
        const pad = PADS[this.padIndex];
        const d = Math.round(Math.hypot(p.x - pad.x, p.z - pad.z));
        return { title: `ANTAR PAKET KE ${pad.name.toUpperCase()}`, sub: `${d} m — Space untuk menjatuhkan, bidik penanda jatuh`, target: { x: pad.x, y: 40, z: pad.z } };
      }
      case "landing": {
        const d = Math.round(Math.hypot(p.x - RUNWAY.x, p.z - (RUNWAY.zNorth + 420)));
        return { title: "FINAL APPROACH — MENDARAT DI LANDASAN 36", sub: `${d} m — sentuh lembut, di tengah garis`, target: { x: RUNWAY.x, y: RUNWAY.y, z: RUNWAY.zNorth + 420 } };
      }
      default: return { title: "MISI SELESAI", sub: "", target: null };
    }
  }
}
