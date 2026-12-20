// main.js — game loop, layar (judul/terbang/jeda/hasil/crash), autopilot judul,
// burung, awan abu, cargo drop, staging screenshot (?shot=title|ring|cargo|final).
import { ROUTES, clamp, fmtInt, fmtTime, mulberry } from "./config.js";
import { RINGS, PADS, RUNWAY, buildClouds, terrainHeight } from "./world.js";
import { Input } from "./input.js";
import { GameAudio } from "./audio.js";
import { newPlaneState, stepPlane, checkGroundContact, predictCargoLanding, stepCargo } from "./physics.js";
import { Mission } from "./missions.js";
import { Renderer } from "./render.js";
import { drawHud } from "./hud.js";

const canvas = document.getElementById("game");
const $ = (id) => document.getElementById(id);

class Game {
  constructor() {
    this.renderer = new Renderer(canvas);
    this.input = new Input(canvas);
    this.audio = new GameAudio();
    this.input.onInteraction = () => this.audio.ensure();
    this.screen = "title"; // title | flying | paused | result | crash | howto
    this.howtoReturn = "title";
    this.routeIndex = 0;
    this.route = ROUTES[0];
    this.cameraMode = "chase";
    this.time = 0;
    this.elapsed = 0;
    this.plane = newPlaneState(this.route);
    this.mission = new Mission(this.route);
    this.cargos = [];
    this.contrail = [];
    this.clouds = buildClouds(this.route.ash);
    this.birdFlocks = [];
    this.birdTimer = 14;
    this.ashFactor = 0;
    this.prediction = null;
    this.camera = { x: 0, y: 500, z: 1600, heading: 0, pitch: -0.1 };
    this.camInit = false;
    this.frozen = false;
    this.radioCooldowns = {};
    this.best = Number(localStorage.getItem("sulfur-post-best") || 0);
    this.titleAngle = 0.55;
    this.lastTs = performance.now();
    this.wireUi();
    this.updateRouteButtons();
    this.updateBestLine();
    this.applyShotParam();
    requestAnimationFrame((ts) => this.frame(ts));
  }

  // ---------- UI ----------
  wireUi() {
    document.querySelectorAll(".route-btn").forEach((btn) => {
      btn.addEventListener("click", () => { this.audio.ensure(); this.audio.click(); this.selectRoute(Number(btn.dataset.route)); });
    });
    $("start-btn").addEventListener("click", () => this.startRun());
    $("howto-btn").addEventListener("click", () => this.openHowto());
    $("howto-close").addEventListener("click", () => this.closeHowto());
    $("resume-btn").addEventListener("click", () => this.resume());
    $("restart-btn").addEventListener("click", () => this.startRun());
    $("camera-btn").addEventListener("click", () => this.toggleCamera());
    $("menu-btn-pause").addEventListener("click", () => this.toTitle());
    $("again-btn").addEventListener("click", () => this.startRun());
    $("retry-btn").addEventListener("click", () => this.startRun());
    $("menu-btn-result").addEventListener("click", () => this.toTitle());
    $("menu-btn-crash").addEventListener("click", () => this.toTitle());
    $("hud-pause").addEventListener("click", () => this.pause());
    $("hud-camera").addEventListener("click", () => this.toggleCamera());
    $("hud-howto").addEventListener("click", () => this.openHowto());
    $("hud-cargo").addEventListener("click", () => this.dropCargo());
    for (const id of ["mute-btn-title", "mute-btn-pause", "hud-mute"]) {
      $(id).addEventListener("click", () => this.toggleMute());
    }
    canvas.addEventListener("pointerdown", () => this.audio.ensure());
  }

  updateRouteButtons() {
    document.querySelectorAll(".route-btn").forEach((btn) => {
      btn.classList.toggle("selected", Number(btn.dataset.route) === this.routeIndex);
    });
  }
  updateBestLine() {
    $("best-line").textContent = this.best > 0 ? `🏆 Skor terbaik: ${fmtInt(this.best)}` : "Belum ada skor — jadilah kurir pertama di papan pos!";
  }
  selectRoute(i) {
    this.routeIndex = clamp(i, 0, ROUTES.length - 1);
    this.route = ROUTES[this.routeIndex];
    this.clouds = buildClouds(this.route.ash);
    this.updateRouteButtons();
  }

  show(id) {
    for (const s of ["title-screen", "howto-screen", "pause-screen", "result-screen", "crash-screen"]) {
      $(s).classList.toggle("hidden", s !== id);
    }
    $("hud-buttons").classList.toggle("hidden", this.screen !== "flying");
  }

  startRun(fromUi = true) {
    if (fromUi) { this.audio.ensure(); this.audio.click(); }
    this.plane = newPlaneState(this.route);
    this.mission = new Mission(this.route);
    this.cargos = []; this.contrail = []; this.birdFlocks = [];
    this.birdTimer = 16; this.elapsed = 0; this.ashFactor = 0;
    this.clouds = buildClouds(this.route.ash);
    this.screen = "flying";
    this.camInit = false;
    this.input.mouseActive = false; // steering mouse mulai setelah mouse bergerak
    this.mission.say("start", this.time);
    this.mission.flash("THROTTLE PENUH — SHIFT / R", this.time, 3);
    this.show(null);
  }

  toTitle() {
    this.screen = "title";
    this.plane = newPlaneState(this.route);
    this.mission = new Mission(this.route);
    this.cargos = []; this.contrail = [];
    this.updateBestLine();
    this.show("title-screen");
  }

  pause() {
    if (this.screen !== "flying") return;
    this.screen = "paused";
    $("pause-summary").textContent =
      `Skor ${fmtInt(this.mission.score)} · ${this.mission.objective(this.plane).title} · waktu ${fmtTime(this.elapsed)}`;
    this.show("pause-screen");
  }
  resume() {
    if (this.screen !== "paused") return;
    this.audio.ensure(); this.audio.click();
    this.screen = "flying";
    this.show(null);
  }
  openHowto() {
    if (this.screen === "howto") return;
    this.howtoReturn = this.screen;
    this.screen = "howto";
    this.show("howto-screen");
  }
  closeHowto() {
    this.screen = this.howtoReturn === "howto" ? "title" : this.howtoReturn;
    this.show(this.screen === "title" ? "title-screen" : this.screen === "paused" ? "pause-screen" : null);
  }
  toggleCamera() {
    this.audio.ensure(); this.audio.click();
    this.cameraMode = this.cameraMode === "chase" ? "cockpit" : "chase";
    if (this.mission) this.mission.flash(this.cameraMode === "chase" ? "KAMERA CHASE" : "KAMERA KOKPIT", this.time, 1.4);
  }
  toggleMute() {
    this.audio.ensure();
    const muted = this.audio.toggleMute();
    for (const id of ["mute-btn-title", "mute-btn-pause"]) $(id).textContent = muted ? "Suara: OFF (M)" : "Suara: ON (M)";
    $("hud-mute").textContent = muted ? "OFF" : "SND";
  }

  dropCargo() {
    const p = this.plane;
    if (this.screen !== "flying" || p.onGround) return false;
    if (this.mission.phase !== "cargo") {
      this.mission.flash("PAKET DISIMPAN UNTUK DESA — SELESAIKAN RING DULU", this.time, 2);
      return false;
    }
    if (p.cargoAboard <= 0) {
      this.mission.flash("LAMBUNG KOSONG — TIDAK ADA PAKET LAGI", this.time, 2);
      return false;
    }
    const fx = Math.sin(p.heading), fz = -Math.cos(p.heading);
    this.cargos.push({
      x: p.x, y: p.y - 3, z: p.z,
      vx: fx * p.speed * 0.92, vy: p.vy, vz: fz * p.speed * 0.92,
      spin: 0, landed: false, scored: false,
    });
    p.cargoAboard--;
    this.audio.cargoAway();
    this.mission.say("cargoAway", this.time);
    this.mission.flash("PAKET MELUNCUR! ✉", this.time, 1.6);
    return true;
  }

  finishLanding(touch) {
    const grade = this.mission.gradeLanding(this.plane, touch, this.elapsed);
    this.mission.say("landed", this.time);
    this.audio.fanfare();
    if (this.mission.score > this.best) {
      this.best = this.mission.score;
      localStorage.setItem("sulfur-post-best", String(this.best));
    }
    this.screen = "result";
    $("grade-badge").textContent = grade.grade;
    $("result-title").textContent =
      grade.grade === "S" ? "Pendaratan Sempurna, Kurir Legenda!" :
      grade.grade === "A" ? "Pendaratan Mulus!" :
      grade.grade === "B" ? "Mendarat dengan Selamat" : "Mendarat — Agak Kasar, Tapi Utuh";
    $("result-score").textContent = `Skor akhir ${fmtInt(this.mission.score)}`;
    $("result-detail").textContent =
      `Sentuh ${Math.round(touch.speed * 1.944)} kt · sink ${touch.sink.toFixed(1)} m/s · ` +
      `dari garis tengah ${grade.centerErr.toFixed(0)} m · ring ${this.mission.ringsCleared}/10 · ` +
      `paket terkirim ${this.mission.cargoDelivered}/3 · waktu ${fmtTime(this.elapsed)} · rute ${this.route.name}`;
    const b = this.mission.breakdown;
    const rows = [
      ["Lepas landas", b.takeoff], ["10 ring termal + kombo", b.rings],
      ["Cargo drop ke desa", b.cargo], ["Kualitas pendaratan", b.landing],
      ["Bonus waktu", b.time], ["Bonus fuel tersisa", b.fuel],
      ["Penalti burung", -b.penalty],
    ];
    $("breakdown-table").innerHTML =
      rows.map(([k, v]) => `<tr><td>${k}</td><td>${v >= 0 ? "+" : ""}${fmtInt(v)}</td></tr>`).join("") +
      `<tr class="total"><td>TOTAL</td><td>${fmtInt(this.mission.score)}</td></tr>`;
    this.show("result-screen");
  }

  crash(cause) {
    this.screen = "crash";
    this.audio.crash();
    $("crash-cause").textContent = cause;
    $("crash-score").textContent =
      `Skor terkumpul ${fmtInt(this.mission.score)} · ring ${this.mission.ringsCleared}/10 · paket ${this.mission.cargoDelivered}/3 · ${fmtTime(this.elapsed)}`;
    this.show("crash-screen");
  }

  // ---------- Staging screenshot (render asli, pose deterministik) ----------
  applyShotParam() {
    const shot = new URLSearchParams(location.search).get("shot");
    if (!shot) return;
    this.frozen = true;
    this.time = 120;
    if (shot === "title") {
      this.screen = "title";
      this.titleAngle = 0.55;
      this.poseTitlePlane(0);
      this.show("title-screen");
      return;
    }
    this.selectRoute(shot === "final" ? 1 : 0);
    this.startRun(false);
    this.frozen = true;
    const p = this.plane, m = this.mission;
    if (shot === "ring") {
      m.phase = "rings"; m.ringIndex = 3; m.ringsCleared = 3; m.combo = 3;
      m.score = 2840; m.breakdown.takeoff = 400; m.breakdown.rings = 2440;
      this.elapsed = 154;
      Object.assign(p, { x: -315, y: 652, z: -255, heading: -0.80, pitch: 0.05, roll: -0.42, speed: 59, vy: 4.5, throttle: 0.68, fuel: 81, onGround: false, airborne: true, cargoAboard: 5, thermal: 5.6 });
      m.radio = [
        { text: "Tower: cincin termal tercatat. Lanjut ke berikutnya.", at: this.time - 2 },
        { text: "Vario naik — kamu di dalam termal belerang!", at: this.time - 0.5 },
      ];
      m.flash("RING 3/10 · KOMBO x3 +900", this.time, 99);
      this.seedContrail();
    } else if (shot === "cargo") {
      m.phase = "cargo"; m.ringIndex = 10; m.ringsCleared = 10; m.padIndex = 1; m.cargoDelivered = 1;
      m.score = 8120; m.breakdown.takeoff = 400; m.breakdown.rings = 6220; m.breakdown.cargo = 1500;
      this.elapsed = 318;
      Object.assign(p, { x: 760, y: 345, z: 2180, heading: -0.75, pitch: -0.02, roll: 0.30, speed: 52, vy: -1.2, throttle: 0.55, fuel: 63, onGround: false, airborne: true, cargoAboard: 4 });
      this.cargos.push({ x: 430, y: 248, z: 1825, vx: -18, vy: -16, vz: -24, spin: 1.2, landed: false, scored: true });
      m.radio = [
        { text: "Paket meluncur! Desa menunggu di bawah.", at: this.time - 1.5 },
        { text: "Tower: angin bergeser, perhatikan drift.", at: this.time - 0.4 },
      ];
      m.flash("PAKET MELUNCUR KE DESA SAWAH!", this.time, 99);
      this.prediction = predictCargoLanding(p);
      this.seedContrail();
    } else if (shot === "final") {
      m.phase = "landing"; m.ringIndex = 10; m.ringsCleared = 10; m.padIndex = 3; m.cargoDelivered = 3;
      m.score = 11460; m.breakdown.takeoff = 600; m.breakdown.rings = 9330; m.breakdown.cargo = 1530;
      this.elapsed = 402;
      Object.assign(p, { x: RUNWAY.x + 14, y: 148, z: 2380, heading: 0.01, pitch: -0.045, roll: 0.10, speed: 39, vy: -3.4, throttle: 0.28, fuel: 47, onGround: false, airborne: true, cargoAboard: 2 });
      m.radio = [
        { text: "Tower: final approach, landasan 36 di depan. Angin tenang.", at: this.time - 1 },
      ];
      m.flash("FINAL — SENTUH LEMBUT DI TENGAH GARIS", this.time, 99);
      this.seedContrail();
    }
    this.camInit = false;
    this.updateCamera(1);
  }

  seedContrail() {
    const p = this.plane;
    const fx = Math.sin(p.heading), fz = -Math.cos(p.heading);
    this.contrail = [];
    for (let i = 40; i >= 0; i--) {
      this.contrail.push({
        x: p.x - fx * i * 4.2 + Math.sin(i * 0.5) * 1.2,
        y: p.y - p.vy * i * 0.07 + Math.cos(i * 0.4) * 0.8,
        z: p.z - fz * i * 4.2,
        at: this.time - i * 0.05,
      });
    }
  }

  poseTitlePlane(dt) {
    // Autopilot demo: melingkari kawah belerang di latar layar judul.
    this.titleAngle += dt * 0.055;
    const a = this.titleAngle;
    const cx = -650, cz = -550, r = 1400;
    const p = this.plane;
    p.x = cx + Math.cos(a) * r;
    p.z = cz + Math.sin(a) * r;
    p.y = 760 + Math.sin(a * 2.3) * 70;
    // Heading tangensial searah gerak (turunan posisi lingkaran).
    const vx = -Math.sin(a), vz = Math.cos(a);
    p.heading = Math.atan2(vx, -vz);
    p.roll = -0.46; p.pitch = 0.04; p.speed = 58; p.throttle = 0.66;
    p.onGround = false; p.airborne = true; p.vy = 2;
    if (Math.random() < 0.6) {
      this.contrail.push({ x: p.x, y: p.y - 1, z: p.z, at: this.time });
      if (this.contrail.length > 46) this.contrail.shift();
    }
  }

  // ---------- Simulasi ----------
  handleKeys() {
    const inp = this.input;
    if (inp.hit("m")) this.toggleMute();
    if (inp.hit("h")) { if (this.screen === "howto") this.closeHowto(); else this.openHowto(); }
    if (this.screen === "title") {
      if (inp.hit("1")) this.selectRoute(0);
      if (inp.hit("2")) this.selectRoute(1);
      if (inp.hit("3")) this.selectRoute(2);
      if (inp.hit("Enter")) this.startRun();
    } else if (this.screen === "flying") {
      if (inp.hit("p", "Escape")) this.pause();
      if (inp.hit("c")) this.toggleCamera();
      if (inp.hit(" ")) this.dropCargo();
      if (inp.hit("Backspace")) this.toTitle();
      if (inp.hit("toggled-steer")) this.mission.flash(inp.mouseSteer ? "MOUSE STEER ON" : "MOUSE STEER OFF", this.time, 1.4);
    } else if (this.screen === "paused") {
      if (inp.hit("p", "Escape", "Enter")) this.resume();
      if (inp.hit("c")) this.toggleCamera();
      if (inp.hit("Backspace")) this.toTitle();
    } else if (this.screen === "result" || this.screen === "crash") {
      if (inp.hit("Enter")) this.startRun();
      if (inp.hit("Backspace")) this.toTitle();
    } else if (this.screen === "howto") {
      if (inp.hit("Escape", "Enter")) this.closeHowto();
    }
  }

  update(dt) {
    this.time += dt;
    // Awan melayang.
    for (const c of this.clouds) {
      c.x += c.drift * dt;
      if (c.x > 4800) c.x = -4800;
    }
    if (this.screen === "title") { this.poseTitlePlane(dt); this.updateCamera(dt); return; }
    if (this.screen !== "flying") return;

    this.elapsed += dt;
    const p = this.plane;

    // Faktor abu: di dalam awan abu = turbulensi + visibilitas turun.
    let ashTarget = 0;
    for (const c of this.clouds) {
      if (!c.ash) continue;
      const d = Math.hypot(p.x - c.x, p.z - c.z);
      if (d < c.s * 0.85 && Math.abs(p.y - c.y) < 190) ashTarget = 1;
    }
    const wasAsh = this.ashFactor > 0.5;
    this.ashFactor += (ashTarget - this.ashFactor) * Math.min(1, dt * 1.6);
    if (this.ashFactor > 0.5 && !wasAsh) this.mission.say("ash", this.time);

    const axes = this.input.axes();
    const events = stepPlane(p, axes, this.input.throttleDelta(dt), dt, { route: this.route, ashFactor: this.ashFactor });
    for (const ev of events) {
      if (ev === "liftoff") this.mission.onLiftoff(this.time);
      if (ev === "stall-start") this.mission.say("stall", this.time);
    }

    // Radio berkala kontekstual.
    if (p.thermal > 3.4 && this.time - (this.radioCooldowns.thermal || -99) > 26) {
      this.radioCooldowns.thermal = this.time; this.mission.say("thermal", this.time);
    }
    if (this.time - (this.radioCooldowns.wind || 0) > 75 && this.elapsed > 40) {
      this.radioCooldowns.wind = this.time; this.mission.say("wind", this.time);
    }
    if (p.fuel < 20 && !this.radioCooldowns.fuelWarn) {
      this.radioCooldowns.fuelWarn = true;
      this.mission.radio.push({ text: "Tower: fuel menipis — naik termal, throttle idle!", at: this.time });
    }

    if (this.mission.checkRing(p, this.time)) this.audio.chime(this.mission.combo);

    // Cargo jatuh.
    for (const c of this.cargos) {
      const wasLanded = c.landed;
      stepCargo(c, dt, p.windX, p.windZ);
      if (c.landed && !wasLanded && !c.scored) {
        c.scored = true;
        const pad = this.mission.activePad();
        const good = pad && Math.hypot(c.x - pad.x, c.z - pad.z) <= pad.r;
        this.audio.thud(!!good);
        if (this.mission.phase === "cargo") this.mission.onCargoLanded(c, this.time);
      }
    }
    this.prediction = this.mission.phase === "cargo" && !p.onGround ? predictCargoLanding(p) : null;

    // Burung melintas.
    this.birdTimer -= dt;
    if (this.birdTimer <= 0 && !p.onGround) {
      this.birdTimer = 20 + Math.random() * 16;
      this.spawnBirds();
    }
    for (const flock of this.birdFlocks) {
      for (const b of flock.birds) {
        b.x += flock.vx * dt; b.z += flock.vz * dt;
        b.y += Math.sin(this.time * 2 + b.phase) * dt * 3;
        if (!flock.hit && Math.hypot(b.x - p.x, b.y - p.y, b.z - p.z) < 16 && !p.onGround) {
          flock.hit = true;
          this.mission.birdPenalty(this.time);
          this.audio.birdSquawk();
          p.roll = clamp(p.roll + (Math.random() > 0.5 ? 0.34 : -0.34), -1.1, 1.1);
          p.speed = Math.max(20, p.speed - 3);
        }
      }
    }
    this.birdFlocks = this.birdFlocks.filter((f) => Math.hypot(f.birds[0].x - p.x, f.birds[0].z - p.z) < 4200);

    // Contrail.
    if (!p.onGround && p.speed > 30) {
      this.contrail.push({ x: p.x, y: p.y - 1, z: p.z, at: this.time });
      if (this.contrail.length > 46) this.contrail.shift();
    } else if (this.contrail.length) this.contrail.shift();

    // Kontak permukaan.
    const contact = checkGroundContact(p, this.mission.phase);
    if (contact) {
      if (contact.kind === "landing" && this.mission.phase === "landing") {
        p.y = RUNWAY.y + 2.2;
        this.finishLanding(contact);
      } else if (contact.kind === "landing") {
        // Menyentuh landasan lebih awal: gulir lagi, boleh lepas landas ulang.
        p.onGround = true; p.airborne = false; p.vy = 0; p.y = RUNWAY.y + 2.2;
        p.roll = 0; p.pitch = 0;
        this.mission.flash("MENYENTUH LANDASAN — THROTTLE UNTUK TERBANG LAGI", this.time, 2.6);
      } else {
        this.crash(contact.cause);
      }
    }
    // Keluar area jauh: putar balik lembut lewat peringatan.
    if (Math.hypot(p.x, p.z) > 5600 && this.time - (this.radioCooldowns.far || -99) > 12) {
      this.radioCooldowns.far = this.time;
      this.mission.radio.push({ text: "Tower: kamu jauh dari kaldera — putar balik!", at: this.time });
    }
    this.updateCamera(dt);
  }

  spawnBirds() {
    const p = this.plane;
    const rng = mulberry((Math.random() * 1e9) | 0);
    const side = rng() > 0.5 ? 1 : -1;
    const fx = Math.sin(p.heading), fz = -Math.cos(p.heading);
    const rx = Math.cos(p.heading), rz = Math.sin(p.heading);
    const cx = p.x + fx * 620 + rx * side * 520;
    const cz = p.z + fz * 620 + rz * side * 520;
    const birds = [];
    for (let i = 0; i < 9; i++) {
      const row = Math.floor(i / 2), col = i % 2 === 0 ? -1 : 1;
      birds.push({
        x: cx + rx * col * row * 17 - fx * row * 15,
        y: p.y + (rng() - 0.5) * 26,
        z: cz + rz * col * row * 17 - fz * row * 15,
        phase: rng() * 6.28,
      });
    }
    this.birdFlocks.push({ birds, vx: -rx * side * 21 + fx * 4, vz: -rz * side * 21 + fz * 4, hit: false });
  }

  updateCamera(dt) {
    const p = this.plane;
    let target;
    if (this.screen === "title") {
      // Kamera sinematik lebar: kawah + laut + pesawat autopilot.
      target = { x: 695, y: 880, z: 795, heading: Math.atan2(-650 - 695, -(-550 - 795)) - 0.34, pitch: -0.13 };
      this.camera = target;
      this.camInit = true;
      return;
    }
    if (this.cameraMode === "cockpit") {
      target = { x: p.x, y: p.y + 2.4, z: p.z, heading: p.heading, pitch: p.pitch * 0.92 };
      this.camera = target;
      this.camInit = true;
      return;
    }
    const fx = Math.sin(p.heading), fz = -Math.cos(p.heading);
    const dist = 54 + p.speed * 0.24;
    const desired = {
      x: p.x - fx * dist,
      y: Math.max(p.y + 10.5, terrainHeight(p.x - fx * dist, p.z - fz * dist) + 7),
      z: p.z - fz * dist,
    };
    if (!this.camInit) {
      this.camera = { ...desired, heading: p.heading, pitch: -0.08 };
      this.camInit = true;
    } else {
      const k = Math.min(1, dt * 5.2);
      this.camera.x += (desired.x - this.camera.x) * k;
      this.camera.y += (desired.y - this.camera.y) * k;
      this.camera.z += (desired.z - this.camera.z) * k;
    }
    // Pandang ke titik di depan pesawat.
    const lookX = p.x + fx * 85, lookY = p.y + 3.5 + p.pitch * 40, lookZ = p.z + fz * 85;
    const dx = lookX - this.camera.x, dy = lookY - this.camera.y, dz = lookZ - this.camera.z;
    this.camera.heading = Math.atan2(dx, -dz);
    this.camera.pitch = Math.atan2(dy, Math.hypot(dx, dz));
  }

  frame(ts) {
    requestAnimationFrame((t) => this.frame(t));
    let dt = Math.min(0.05, (ts - this.lastTs) / 1000);
    this.lastTs = ts;
    this.input.wheelEnabled = this.screen === "flying";
    this.handleKeys();
    if (!this.frozen) {
      // Sub-langkah fisika supaya stabil di frame lambat.
      const steps = Math.max(1, Math.ceil(dt / (1 / 90)));
      for (let i = 0; i < steps; i++) this.update(dt / steps);
    } else {
      this.updateCamera(1);
    }
    this.input.endFrame();
    const ctx = canvas.getContext("2d");
    this.renderer.draw(this);
    if (this.screen !== "title") drawHud(ctx, canvas.width, canvas.height, this);
    const running = this.screen === "flying";
    this.audio.update(this.plane.throttle, this.plane.speed, this.plane.stalling, running);
  }

  // Snapshot untuk tes otomatis.
  snapshot() {
    const p = this.plane, m = this.mission;
    return {
      screen: this.screen, route: this.route.id, cameraMode: this.cameraMode,
      muted: this.audio.muted, mouseSteer: this.input.mouseSteer,
      phase: m.phase, ringIndex: m.ringIndex, ringsCleared: m.ringsCleared,
      padIndex: m.padIndex, cargoDelivered: m.cargoDelivered, combo: m.combo,
      score: m.score, elapsed: Math.round(this.elapsed * 10) / 10,
      plane: {
        x: Math.round(p.x), y: Math.round(p.y), z: Math.round(p.z),
        heading: Math.round(p.heading * 1000) / 1000, pitch: Math.round(p.pitch * 1000) / 1000,
        roll: Math.round(p.roll * 1000) / 1000, speed: Math.round(p.speed * 10) / 10,
        vy: Math.round(p.vy * 10) / 10, throttle: Math.round(p.throttle * 100) / 100,
        fuel: Math.round(p.fuel * 10) / 10, onGround: p.onGround, stalling: p.stalling,
        cargoAboard: p.cargoAboard, thermal: Math.round(p.thermal * 10) / 10,
      },
      cargos: this.cargos.map((c) => ({ x: Math.round(c.x), y: Math.round(c.y), z: Math.round(c.z), landed: c.landed })),
      objective: m.objective(p).title,
    };
  }
}

const game = new Game();
window.__sulfur = game;
