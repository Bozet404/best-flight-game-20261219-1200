// input.js — keyboard + mouse. Semua kontrol terdokumentasi di README & panel H.
export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.mouseSteer = true;       // toggle T
    this.mouseActive = false;     // baru aktif setelah mouse benar-benar bergerak
    this.mouseX = 0; this.mouseY = 0;   // -1..1 relatif tengah layar
    this.wheelDelta = 0;
    this.wheelEnabled = false;    // dinyalakan game saat terbang
    this.pressed = new Set();     // edge-triggered, dibersihkan tiap frame oleh main
    this.anyInteraction = false;
    this.onInteraction = null;    // callback gesture asli (untuk unlock audio)

    window.addEventListener("keydown", (e) => {
      this.anyInteraction = true;
      if (this.onInteraction) this.onInteraction();
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " ", "Backspace"].includes(e.key)) e.preventDefault();
      if (!e.repeat) this.pressed.add(k);
      this.keys.add(k);
      if (k === "t") { this.mouseSteer = !this.mouseSteer; this.pressed.add("toggled-steer"); }
    });
    window.addEventListener("keyup", (e) => {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      this.keys.delete(k);
    });
    window.addEventListener("blur", () => this.keys.clear());

    canvas.addEventListener("mousemove", (e) => {
      this.mouseActive = true;
      const r = canvas.getBoundingClientRect();
      this.mouseX = ((e.clientX - r.left) / r.width) * 2 - 1;
      this.mouseY = ((e.clientY - r.top) / r.height) * 2 - 1;
    });
    window.addEventListener("wheel", (e) => {
      if (!this.wheelEnabled) return;
      e.preventDefault();
      this.anyInteraction = true;
      this.wheelDelta += e.deltaY < 0 ? 1 : -1;
    }, { passive: false });
    canvas.addEventListener("pointerdown", () => { this.anyInteraction = true; if (this.onInteraction) this.onInteraction(); });
    window.addEventListener("pointerdown", () => { if (this.onInteraction) this.onInteraction(); });
  }

  down(...ks) { return ks.some((k) => this.keys.has(k)); }
  hit(...ks) { return ks.some((k) => this.pressed.has(k)); }
  endFrame() { this.pressed.clear(); this.wheelDelta = 0; }

  // Sumbu kontrol ternormalisasi -1..1.
  axes() {
    let pitch = 0, roll = 0, yaw = 0;
    if (this.down("ArrowUp", "w")) pitch += 1;    // hidung naik
    if (this.down("ArrowDown", "s")) pitch -= 1;  // hidung turun
    if (this.down("ArrowLeft", "a")) roll -= 1;
    if (this.down("ArrowRight", "d")) roll += 1;
    if (this.down("q")) yaw -= 1;
    if (this.down("e")) yaw += 1;
    if (this.mouseSteer && this.mouseActive) {
      const dz = 0.16;
      if (Math.abs(this.mouseX) > dz) roll += (this.mouseX - Math.sign(this.mouseX) * dz) * 1.15;
      if (Math.abs(this.mouseY) > dz) pitch += -(this.mouseY - Math.sign(this.mouseY) * dz) * 0.95;
    }
    const c = (v) => Math.max(-1, Math.min(1, v));
    return { pitch: c(pitch), roll: c(roll), yaw: c(yaw) };
  }

  throttleDelta(dt) {
    let d = 0;
    if (this.down("Shift")) d += 0.55 * dt;
    if (this.down("Control") || this.down("f")) d -= 0.55 * dt;
    if (this.down("r")) d += 0.55 * dt;
    d += this.wheelDelta * 0.06;
    this.wheelDelta = 0; // konsumsi sekali, bukan per sub-langkah fisika
    return d;
  }
}
