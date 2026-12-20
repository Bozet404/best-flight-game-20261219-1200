// physics.js — flight model: lift/stall/drag/ground-effect/angin/termal/bobot kargo.
import { PLANE, clamp, wrapAngle } from "./config.js";
import { terrainHeight, thermalLift, RUNWAY, onRunway } from "./world.js";

export function newPlaneState(route) {
  return {
    x: RUNWAY.x, y: RUNWAY.y + 2.2, z: RUNWAY.zSouth - 140,
    heading: 0, pitch: 0, roll: 0,
    speed: 0, vy: 0, throttle: 0,
    fuel: route ? route.fuel : 100,
    onGround: true, airborne: false, stalling: false,
    thermal: 0, gustPhase: Math.random() * 100, buffet: 0,
    cargoAboard: 5, windX: 0, windZ: 0, windSpeed: 0, windDirDeg: 0,
    lastTouch: null, ashShake: 0,
  };
}

// Maju satu langkah. env: {route, time, ashFactor}. Mengembalikan event string[].
export function stepPlane(p, axes, throttleDelta, dt, env) {
  const events = [];
  const route = env.route;
  if (p.liftoffGrace > 0) p.liftoffGrace -= dt;
  p.throttle = clamp(p.throttle + throttleDelta, 0, 1);
  if (p.fuel <= 0) p.throttle = Math.min(p.throttle, 0.04);

  // Angin + gust yang berubah terhadap waktu.
  p.gustPhase += dt;
  const gust = Math.sin(p.gustPhase * 0.7) * 0.6 + Math.sin(p.gustPhase * 1.9 + 2.0) * 0.4;
  const windSpeed = Math.max(0, route.windBase + gust * route.gust + (env.ashFactor || 0) * 2.5);
  const windDir = route.windDir + Math.sin(p.gustPhase * 0.11) * 0.35;
  p.windSpeed = windSpeed;
  p.windX = Math.sin(windDir) * windSpeed;
  p.windZ = -Math.cos(windDir) * windSpeed;
  p.windDirDeg = ((windDir * 180 / Math.PI) + 360) % 360;

  const cargoFactor = 1 + p.cargoAboard * PLANE.cargoMass * 0.35;
  const stallSpeed = PLANE.stallSpeed * cargoFactor;

  if (p.onGround) {
    // Gulir di landasan: throttle mendorong, drag roda menahan.
    const thrust = p.throttle * 15.5;
    const drag = 0.0045 * p.speed * p.speed + (p.throttle < 0.05 ? 2.4 : 0.5);
    p.speed = Math.max(0, p.speed + (thrust - drag) * dt);
    p.roll += (0 - p.roll) * Math.min(1, dt * 6);
    p.pitch += (0 - p.pitch) * Math.min(1, dt * 6);
    p.heading = wrapAngle(p.heading + axes.yaw * 0.22 * dt * clamp(p.speed / 18, 0, 1));
    const fx = Math.sin(p.heading), fz = -Math.cos(p.heading);
    p.x += (fx * p.speed + p.windX * 0.15) * dt;
    p.z += (fz * p.speed + p.windZ * 0.15) * dt;
    const groundY = Math.max(terrainHeight(p.x, p.z), 0) + 2.2;
    p.y = groundY;
    p.vy = 0;
    // Rotasi lepas landas: cukup cepat + hidung diangkat.
    if (p.speed > PLANE.rotateSpeed && axes.pitch > 0.25 && onRunway(p.x, p.z)) {
      p.onGround = false; p.airborne = true;
      p.pitch = 0.16; p.vy = 3.6; p.y += 2.4; p.liftoffGrace = 0.8;
      events.push("liftoff");
    } else if (p.speed > PLANE.rotateSpeed + 14 && onRunway(p.x, p.z)) {
      p.onGround = false; p.airborne = true; p.pitch = 0.1; p.vy = 2.6; p.y += 2.4; p.liftoffGrace = 0.8;
      events.push("liftoff");
    }
    p.stalling = false; p.thermal = 0;
    burnFuel(p, dt, 0.55);
    return events;
  }

  // --- Di udara ---
  const authority = clamp(p.speed / 42, 0.35, 1.15) / cargoFactor;
  p.pitch = clamp(p.pitch + axes.pitch * PLANE.pitchRate * authority * dt, -PLANE.maxPitch, PLANE.maxPitch);
  p.roll = clamp(p.roll + axes.roll * PLANE.rollRate * authority * dt, -PLANE.maxRoll, PLANE.maxRoll);
  if (Math.abs(axes.roll) < 0.05) p.roll += (0 - p.roll) * Math.min(1, dt * 1.1); // stabilitas lateral
  if (Math.abs(axes.pitch) < 0.05) p.pitch += (0.02 - p.pitch) * Math.min(1, dt * 0.38);

  // Belok terkoordinasi dari bank + rudder.
  const turnRate = (Math.tan(clamp(p.roll, -1.0, 1.0)) * PLANE.gravity) / Math.max(p.speed, 24);
  p.heading = wrapAngle(p.heading + (turnRate + axes.yaw * PLANE.yawRate * authority) * dt);

  // Kecepatan: thrust - drag (belok tajam & pitch tinggi menambah drag) - komponen gravitasi.
  const bankDrag = Math.abs(Math.sin(p.roll)) * 3.4;
  const pitchDrag = Math.max(0, p.pitch) * 4.2;
  const thrust = p.throttle * 21;
  const drag = 0.0038 * p.speed * p.speed + bankDrag + pitchDrag;
  const gravityAlong = Math.sin(p.pitch) * PLANE.gravity * 0.92;
  p.speed = clamp(p.speed + (thrust - drag - gravityAlong) * dt, 6, PLANE.maxSpeed);

  // Lift bergantung kecepatan; stall bila lambat + hidung tinggi.
  const liftRatio = clamp((p.speed / stallSpeed) ** 2, 0, 1.6);
  const wasStalling = p.stalling;
  p.stalling = p.speed < stallSpeed && p.pitch > 0.10;
  if (p.stalling && !wasStalling) events.push("stall-start");
  p.buffet = p.stalling ? Math.min(1, p.buffet + dt * 3) : Math.max(0, p.buffet - dt * 2.2);
  if (p.stalling) p.pitch = clamp(p.pitch - dt * 0.55, -PLANE.maxPitch, PLANE.maxPitch); // hidung jatuh

  // Ground effect: bantalan udara dekat permukaan menambah lift.
  const groundY = Math.max(terrainHeight(p.x, p.z), 0);
  const agl = p.y - groundY;
  const groundEffect = agl < 26 ? (1 - agl / 26) * 1.9 : 0;

  p.thermal = thermalLift(p.x, p.y, p.z);
  const idleSink = p.throttle < 0.25 ? (0.25 - p.throttle) * 10 : 0; // throttle idle = turun, bantu final approach
  const sink = (1 - clamp(liftRatio, 0, 1)) * 13 + Math.abs(Math.sin(p.roll)) * 2.6 + idleSink;
  const targetVy = Math.sin(p.pitch) * p.speed * clamp(liftRatio, 0.25, 1)
    - sink + p.thermal + groundEffect + (env.ashFactor || 0) * Math.sin(p.gustPhase * 7.3) * 3.4;
  p.vy += (targetVy - p.vy) * Math.min(1, dt * 2.6);

  const fx = Math.sin(p.heading), fz = -Math.cos(p.heading);
  const horiz = p.speed * Math.cos(p.pitch * 0.8);
  p.x += (fx * horiz + p.windX) * dt;
  p.z += (fz * horiz + p.windZ) * dt;
  p.y += p.vy * dt;
  if (p.y > 1500) { p.y = 1500; p.vy = Math.min(p.vy, 0); }

  burnFuel(p, dt, p.thermal > 2.2 && p.throttle < 0.25 ? 0.22 : 1);
  return events;
}

function burnFuel(p, dt, factor) {
  p.fuel = Math.max(0, p.fuel - (0.16 + p.throttle * 0.85) * factor * dt);
}

// Cek kontak permukaan. Mengembalikan null | {kind:'landing'|'crash', cause, sink, speed}
export function checkGroundContact(p, phase) {
  const groundY = Math.max(terrainHeight(p.x, p.z), 0);
  if (p.onGround) return null;
  if (p.liftoffGrace > 0 && p.vy > 0) return null; // baru lepas landas, jangan langsung "mendarat"
  if (p.y > groundY + 2.2) return null;
  const sink = -p.vy;
  const overWater = terrainHeight(p.x, p.z) < 1.5;
  if (overWater) return { kind: "crash", cause: "Mendarat di laut turquoise — pesawat pos tenggelam.", sink, speed: p.speed };
  if (onRunway(p.x, p.z)) {
    if (sink > 7.5) return { kind: "crash", cause: `Sentuhan terlalu keras di landasan (sink ${sink.toFixed(1)} m/s).`, sink, speed: p.speed };
    if (Math.abs(p.roll) > 0.55) return { kind: "crash", cause: "Sayap menyentuh landasan — bank terlalu miring.", sink, speed: p.speed };
    if (p.speed > 62) return { kind: "crash", cause: "Terlalu cepat menyentuh landasan, roda patah.", sink, speed: p.speed };
    return { kind: "landing", cause: "", sink, speed: p.speed };
  }
  if (phase === "landing" || phase === "cargo") {
    return { kind: "crash", cause: "Menyentuh terrain di luar landasan.", sink, speed: p.speed };
  }
  return { kind: "crash", cause: "Menabrak lereng kaldera.", sink, speed: p.speed };
}

// Prediksi titik jatuh paket (untuk indikator drop).
export function predictCargoLanding(p) {
  let x = p.x, y = p.y - 2, z = p.z;
  const fx = Math.sin(p.heading), fz = -Math.cos(p.heading);
  let vx = fx * p.speed * 0.92 + p.windX * 0.6;
  let vz = fz * p.speed * 0.92 + p.windZ * 0.6;
  let vy = p.vy;
  const dt = 0.12;
  for (let i = 0; i < 260; i++) {
    vy -= PLANE.gravity * dt;
    vx += (p.windX * 0.55 - vx) * dt * 0.08;
    vz += (p.windZ * 0.55 - vz) * dt * 0.08;
    x += vx * dt; z += vz * dt; y += vy * dt;
    if (y <= Math.max(terrainHeight(x, z), 0)) break;
  }
  return { x, z, y: Math.max(terrainHeight(x, z), 0) };
}

export function stepCargo(c, dt, windX, windZ) {
  if (c.landed) return;
  c.vy -= PLANE.gravity * dt;
  c.vx += (windX * 0.55 - c.vx) * dt * 0.08;
  c.vz += (windZ * 0.55 - c.vz) * dt * 0.08;
  c.x += c.vx * dt; c.z += c.vz * dt; c.y += c.vy * dt;
  c.spin += dt * 2.4;
  const gy = Math.max(terrainHeight(c.x, c.z), 0);
  if (c.y <= gy + 1.2) { c.y = gy + 1.2; c.landed = true; }
}
