// config.js — konstanta global SULFUR POST: rute kesulitan, palet terang, tuning pesawat.
export const ROUTES = [
  {
    id: "dawn", key: "1", name: "DAWN CALM", tag: "Angin sepoi, langit bersih",
    desc: "Pagi tenang di atas kaldera. Cocok buat kurir pertama.",
    windBase: 2.2, windDir: 0.6, gust: 0.6, ash: 0, birds: 1, mult: 1.0, fuel: 100,
  },
  {
    id: "trade", key: "2", name: "TRADE WIND", tag: "Angin pasat + gust berkala",
    desc: "Angin pasat mendorong dari timur. Skor x1.5.",
    windBase: 6.5, windDir: 1.35, gust: 2.6, ash: 2, birds: 2, mult: 1.5, fuel: 92,
  },
  {
    id: "ash", key: "3", name: "ASH SEASON", tag: "Awan abu + turbulensi",
    desc: "Musim abu vulkanik. Visibilitas turun, skor x2.2.",
    windBase: 9.0, windDir: 2.1, gust: 4.4, ash: 7, birds: 3, mult: 2.2, fuel: 85,
  },
];

export const PLANE = {
  stallSpeed: 25,        // m/s — di bawah ini sayap kehilangan lift
  rotateSpeed: 30,       // m/s — kecepatan lepas landas
  maxSpeed: 88,          // m/s
  cruiseThrottle: 0.62,
  maxPitch: 0.62,        // rad
  maxRoll: 1.15,         // rad
  pitchRate: 0.85,       // rad/s
  rollRate: 1.7,         // rad/s
  yawRate: 0.42,         // rad/s
  gravity: 9.81,
  cargoMass: 0.16,       // fraksi bobot ekstra per paket yang masih dibawa
};

export const PALETTE = {
  skyTop: "#2f7fd6", skyMid: "#7ec3ee", skyLow: "#ffe3ae", sun: "#fff3c4",
  seaDeep: "#0e7fa8", seaMid: "#17a7c4", seaFoam: "#bdf3ee",
  sand: "#f4dc9e", grass: "#58b04c", grassDark: "#3d8f3a", terraceA: "#79c95e",
  terraceB: "#a8dd7a", paddyWater: "#9fe0d8", forest: "#2e7d46",
  volcano: "#9a5a3c", volcanoDark: "#7c4430", sulfur: "#f2d13c", sulfurPale: "#f7e27a",
  rock: "#8d7d6b", roofRed: "#d64533", wallCream: "#fff2d8", runway: "#5a6068",
  gold: "#ffc21f", ink: "#12303f", panel: "rgba(10,38,54,0.82)", panelEdge: "#ffd76a",
};

export const SCORE = {
  takeoff: 400, ring: 600, ringComboStep: 150, cargoBullseye: 1500,
  cargoNear: 900, cargoFar: 350, landingMax: 2500, timeBonusMax: 1200,
  fuelBonusPerUnit: 6, birdPenalty: 120,
};

export const RADIO_LINES = {
  start: ["Tower Kaldera: Sulfur Post, landasan 36 bebas. Selamat terbang!",
          "Tower: angin permukaan sepoi dari timur laut. Lepas landas diizinkan."],
  takeoff: ["Tower: roda terangkat, bagus! Ring termal pertama di depan.",
            "Kantor pos: paket aman di lambung. Jaga ketinggian, kurir!"],
  ring: ["Ring bersih! Arus termal mengangkatmu.",
         "Tower: cincin termal tercatat. Lanjut ke berikutnya.",
         "Kantor pos: jalur pos makin cepat, pertahankan!"],
  combo: ["Kombo termal! Kantor pos bersorak di radio."],
  cargoAway: ["Paket meluncur! Desa menunggu di bawah."],
  cargoHit: ["Tepat di bantalan! Warga desa melambai."],
  cargoMiss: ["Paket meleset dari bantalan — masih ada cadangan."],
  wind: ["Tower: angin bergeser, perhatikan drift."],
  thermal: ["Vario naik — kamu di dalam termal belerang!"],
  stall: ["Peringatan stall! Turunkan hidung, tambah tenaga!"],
  final: ["Tower: final approach, landasan 36 di depan. Angin tenang."],
  landed: ["Tower: pendaratan tercatat. Pos kaldera terkirim semua!"],
  bird: ["Kawanan burung! Goyangan terasa di sayap."],
  ash: ["Awan abu! Turbulensi, jaga sayap tetap rata."],
};

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const wrapAngle = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
// RNG deterministik supaya dunia sama setiap run (dan screenshot stabil).
export function mulberry(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const fmtInt = (n) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
export const fmtTime = (s) => {
  const m = Math.floor(s / 60), ss = Math.floor(s % 60);
  return `${m}:${ss.toString().padStart(2, "0")}`;
};
