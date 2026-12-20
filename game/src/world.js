// world.js — kepulauan kaldera: heightfield, landasan, ring termal, desa, vent belerang.
// Koordinat: x = timur, z = selatan, y = atas (meter). Heading 0 = utara (-z).
import { clamp, lerp, mulberry, PALETTE } from "./config.js";

export const VOLCANO = { x: -650, z: -550, peak: 640, craterR: 300, craterY: 545 };
export const RUNWAY = { x: 1150, zNorth: 780, zSouth: 2050, width: 46, y: 20, heading: 0 };
export const ISLAND = { rx: 2950, rz: 2350 };

// 10 ring termal berurutan: lepas landas ke utara, memutari kawah, turun ke pantai.
export const RINGS = [
  { x: 1150, y: 190, z: 320, r: 62 },
  { x: 760, y: 300, z: -260, r: 60 },
  { x: 90, y: 430, z: -620, r: 60 },
  { x: -650, y: 660, z: -560, r: 66 },   // tepat di atas danau kawah belerang
  { x: -1330, y: 520, z: -240, r: 60 },
  { x: -1620, y: 380, z: 460, r: 60 },
  { x: -1080, y: 300, z: 1080, r: 60 },
  { x: -260, y: 330, z: 1420, r: 60 },
  { x: 560, y: 360, z: 1180, r: 60 },
  { x: 1150, y: 330, z: 620, r: 64 },    // gerbang pulang menuju final
];

// 3 bantalan target desa untuk cargo drop (setelah ring selesai).
export const PADS = [
  { x: -1480, z: 760, name: "Desa Lereng Barat", r: 46 },
  { x: 240, z: 1620, name: "Desa Sawah Selatan", r: 46 },
  { x: 1720, z: -120, name: "Desa Pantai Timur", r: 46 },
];

// Vent belerang: kolom termal pengangkat di atasnya.
export const VENTS = [
  { x: -650, z: -550, r: 340, lift: 7.5 },
  { x: -980, z: -180, r: 200, lift: 5.0 },
  { x: -330, z: -880, r: 200, lift: 5.0 },
  { x: 90, z: -620, r: 170, lift: 4.2 },
  { x: -1330, z: -240, r: 170, lift: 4.2 },
];

function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// Tinggi terrain (meter). Laut = 0.
export function terrainHeight(x, z) {
  const ex = x / ISLAND.rx, ez = z / ISLAND.rz;
  const dIsland = Math.sqrt(ex * ex + ez * ez);
  // Kubah pulau dasar + pantai landai.
  let h = 150 * Math.pow(clamp(1 - dIsland, 0, 1), 1.35);
  h += 26 * Math.sin(x * 0.0016 + 1.7) * Math.cos(z * 0.0013 - 0.6) * clamp(1 - dIsland, 0, 1);
  h += 14 * Math.sin(x * 0.004 + z * 0.0027) * clamp(1 - dIsland * 1.15, 0, 1);

  // Kerucut vulkanik dengan kawah cekung.
  const dx = x - VOLCANO.x, dz = z - VOLCANO.z;
  const dv = Math.sqrt(dx * dx + dz * dz);
  const cone = VOLCANO.peak * Math.pow(clamp(1 - dv / 1750, 0, 1), 1.55);
  h = Math.max(h, cone);
  if (dv < VOLCANO.craterR + 130) {
    const t = smoothstep(VOLCANO.craterR + 130, VOLCANO.craterR - 60, dv);
    h = lerp(h, VOLCANO.craterY, t);
  }
  // Alur lava kering di lereng selatan kerucut (tekstur ketinggian halus).
  h += 7 * Math.sin(Math.atan2(dz, dx) * 9 + dv * 0.004) * clamp(1 - dv / 1600, 0, 1) * (dv > VOLCANO.craterR ? 1 : 0);

  // Sawah terasering di lereng timur-selatan: anak tangga ketinggian.
  const terraceZone = smoothstep(500, 900, x) * smoothstep(1900, 1300, z) * smoothstep(-200, 300, z);
  if (terraceZone > 0.01 && h > 24 && h < 300) {
    const step = 17;
    const terraced = Math.floor(h / step) * step + step * 0.5;
    h = lerp(h, terraced, terraceZone * 0.82);
  }

  // Ratakan bantalan desa.
  for (const p of PADS) {
    const dp = Math.hypot(x - p.x, z - p.z);
    if (dp < 230) h = lerp(h, 34, smoothstep(230, 90, dp) * 0.92);
  }
  // Ratakan koridor landasan (plateau pantai).
  const rx = Math.abs(x - RUNWAY.x);
  const rzIn = smoothstep(RUNWAY.zSouth + 320, RUNWAY.zSouth - 60, z) * smoothstep(RUNWAY.zNorth - 420, RUNWAY.zNorth + 80, z);
  if (rx < 420 && rzIn > 0) h = lerp(h, RUNWAY.y, smoothstep(420, 90, rx) * rzIn);
  // Di luar pulau: dasar laut dangkal lalu dalam.
  if (dIsland > 1) h = Math.min(h, -6 - (dIsland - 1) * 260);
  return h;
}

// Warna terrain per titik — palet terang sunrise.
export function terrainColor(x, z, h) {
  const dx = x - VOLCANO.x, dz = z - VOLCANO.z;
  const dv = Math.hypot(dx, dz);
  if (h < 2.5) return PALETTE.sand;
  if (dv < VOLCANO.craterR - 30 && h > 480) {
    // Danau kawah belerang kuning menyala dengan bercak pucat.
    const n = Math.sin(x * 0.021 + 1.3) * Math.cos(z * 0.019 - 0.7) + Math.sin((x + z) * 0.008) * 0.5;
    return n > 0.45 ? PALETTE.sulfurPale : n < -0.45 ? "#e0aa1e" : PALETTE.sulfur;
  }
  if (dv < VOLCANO.craterR + 90 && h > 430) return "#c96f3b"; // bibir kawah kemerahan
  if (dv < 900 && h > 240) {
    const band = Math.floor(h / 46) % 2;
    return band ? PALETTE.volcano : PALETTE.volcanoDark;
  }
  if (h > 330) return PALETTE.rock;
  // Sawah terasering: pita hijau bergantian + petak air.
  const terraceZone = x > 480 && z > 240 && z < 1500 && h > 26 && h < 300;
  if (terraceZone) {
    const band = Math.floor(h / 17) % 3;
    if (band === 0) return PALETTE.paddyWater;
    return band === 1 ? PALETTE.terraceA : PALETTE.terraceB;
  }
  if (h < 16) return "#cfe08a";
  const patch = Math.sin(x * 0.0021 + 3.1) * Math.cos(z * 0.0018 - 1.2);
  if (patch > 0.42) return PALETTE.forest;
  return patch > -0.2 ? PALETTE.grass : PALETTE.grassDark;
}

// Desa: rumah beratap merah di sekitar tiap bantalan + kampung kecil dekat landasan.
export function buildVillages() {
  const rng = mulberry(20261219);
  const houses = [];
  const clusters = [
    ...PADS.map((p) => ({ x: p.x, z: p.z, n: 26, spread: 210 })),
    { x: 1420, z: 1960, n: 18, spread: 170 },
    { x: -420, z: 1080, n: 14, spread: 150 },
    { x: 880, z: -980, n: 12, spread: 140 },
  ];
  for (const c of clusters) {
    for (let i = 0; i < c.n; i++) {
      const a = rng() * Math.PI * 2, d = 60 + rng() * c.spread;
      const x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
      const h = terrainHeight(x, z);
      if (h < 4) continue;
      houses.push({ x, z, y: h, w: 16 + rng() * 14, d: 14 + rng() * 12, hgt: 11 + rng() * 8, rot: rng() * Math.PI });
    }
  }
  return houses;
}

// Pohon kelapa/pinus tersebar deterministik di dataran hijau.
export function buildTrees() {
  const rng = mulberry(77123);
  const trees = [];
  for (let i = 0; i < 900 && trees.length < 520; i++) {
    const x = (rng() * 2 - 1) * 2700, z = (rng() * 2 - 1) * 2150;
    const h = terrainHeight(x, z);
    if (h < 8 || h > 300) continue;
    if (Math.abs(x - RUNWAY.x) < 300 && z > RUNWAY.zNorth - 260 && z < RUNWAY.zSouth + 260) continue;
    if (Math.hypot(x - VOLCANO.x, z - VOLCANO.z) < 1050) continue;
    if (PADS.some((p) => Math.hypot(x - p.x, z - p.z) < 90)) continue;
    trees.push({ x, z, y: h, s: 0.8 + rng() * 0.9, palm: h < 60 });
  }
  return trees;
}

// Awan cumulus terang + (rute abu) awan abu turbulensi.
export function buildClouds(ashCount) {
  const rng = mulberry(4451);
  const clouds = [];
  for (let i = 0; i < 46; i++) {
    clouds.push({
      x: (rng() * 2 - 1) * 4200, y: 900 + rng() * 460, z: (rng() * 2 - 1) * 3600,
      s: 130 + rng() * 230, ash: false, drift: 2 + rng() * 3,
    });
  }
  const ashSpots = [
    { x: -650, y: 760, z: -550 }, { x: -1150, y: 640, z: 120 }, { x: 200, y: 700, z: -300 },
    { x: 900, y: 620, z: 700 }, { x: -300, y: 660, z: 1100 }, { x: 1500, y: 680, z: -600 },
    { x: -1700, y: 600, z: 800 },
  ];
  for (let i = 0; i < Math.min(ashCount, ashSpots.length); i++) {
    clouds.push({ ...ashSpots[i], s: 300 + rng() * 160, ash: true, drift: 5 });
  }
  return clouds;
}

export function thermalLift(x, y, z) {
  let lift = 0;
  for (const v of VENTS) {
    const d = Math.hypot(x - v.x, z - v.z);
    if (d < v.r && y < 1050) {
      const core = 1 - d / v.r;
      lift = Math.max(lift, v.lift * core * core * (1 - clamp((y - 700) / 350, 0, 0.7)));
    }
  }
  return lift;
}

export function onRunway(x, z) {
  return Math.abs(x - RUNWAY.x) < RUNWAY.width / 2 + 6 && z > RUNWAY.zNorth - 30 && z < RUNWAY.zSouth + 30;
}
export function runwayCenterlineError(x) { return Math.abs(x - RUNWAY.x); }
