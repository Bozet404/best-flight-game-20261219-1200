# SULFUR POST — Caldera Mail Run
[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/Bozet404/best-flight-game-20261219-1200/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/Bozet404/best-flight-game-20261219-1200/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

Kamu kurir pos udara fiktif di kepulauan kaldera saat matahari terbit. Lepas landas dari
landasan pantai 36, tembus **10 ring termal** di atas danau kawah belerang, jatuhkan
**3 paket pos** ke bantalan target desa, lalu mendarat kembali dengan penilaian
pendaratan (grade S/A/B/C + breakdown skor). Palet terang sunrise: langit biru-emas,
laut turquoise, sawah terasering hijau, kerucut vulkanik cokelat-merah, danau kawah
kuning belerang, desa beratap merah.

## Cara main

1. Di layar judul pilih rute (klik atau tombol **1/2/3**), lalu **Enter** / tombol Terbang.
   Pesawat autopilot terbang mengelilingi kawah di latar judul.
2. **Takeoff** — throttle penuh (Shift/R), angkat hidung (W/↑) di sekitar 60 kt.
3. **10 ring termal** berurutan — ring aktif menyala emas bernomor, berikutnya pudar.
   Ring beruntun cepat memberi kombo multiplier; ring yang meleset bisa diputar ulang.
4. **3 cargo drop** — bidik bantalan desa; penanda prediksi titik jatuh berubah
   **hijau** saat akurat. Tekan **Space** untuk menjatuhkan (5 paket di lambung).
5. **Final approach + landing** di landasan 36 — dinilai dari kecepatan sentuh,
   sink rate, jarak dari garis tengah, dan kerataan sayap. Skor akhir dirinci per
   komponen (takeoff, ring+kombo, cargo, pendaratan, bonus waktu, bonus fuel,
   penalti burung) dan skor terbaik tersimpan lokal.

### Rute kesulitan

| Rute | Kondisi | Skor |
|---|---|---|
| 1 · Dawn Calm | angin sepoi, langit bersih | x1.0 |
| 2 · Trade Wind | angin pasat + gust berkala, sedikit awan abu | x1.5 |
| 3 · Ash Season | awan abu vulkanik, turbulensi, fuel lebih sedikit | x2.2 |

## Mekanik

- **Flight model nyata**: throttle, pitch, roll, yaw; lift bergantung kecepatan;
  **stall** bila terlalu lambat + hidung tinggi (buffet, hidung jatuh, alarm);
  drag ekstra saat bank tajam dan pitch tinggi; **ground effect** dekat permukaan.
- **Angin + gust** berubah terhadap waktu (ditampilkan di HUD, memengaruhi drift).
- **Termal belerang**: kolom uap di atas vent kawah memberi lift (variometer naik,
  indikator ♨ TERMAL) — throttle idle di termal menghemat fuel.
- **Bobot kargo**: paket di lambung menaikkan kecepatan stall dan mengurangi
  otoritas kontrol sampai dijatuhkan.
- **Fuel terbatas** — habis berarti meluncur; termal adalah insentif mekaniknya.
- **Hazard**: tabrakan terrain/laut = crash screen dengan sebab; awan abu =
  turbulensi + visibilitas turun; kawanan burung = goyangan + penalti skor.
- **Radio feed** fiktif sesuai kejadian (ring cleared, cargo away, wind shift,
  final approach, stall, termal) tampil seperti kill feed di HUD.
- **HUD lengkap**: attitude indicator, speed (kt), altitude (ft), compass tape,
  variometer, throttle, fuel, minimap kaldera dengan rute/ring/bantalan/landasan,
  skor + timer, banner objektif + jarak, panah penunjuk target.
- **Audio prosedural WebAudio**: mesin mengikuti throttle, angin mengikuti
  kecepatan, chime ring (naik bersama kombo), thud cargo, alarm stall, fanfare.
- **Kamera**: chase view default, kokpit view (dasbor + hidung + baling-baling).

## Kontrol

| Input | Fungsi |
|---|---|
| Enter / klik tombol | Mulai dari judul; terbang lagi di layar hasil/crash |
| 1 / 2 / 3 atau klik | Pilih rute di layar judul |
| W S / ↑ ↓ | Pitch (hidung naik / turun) |
| A D / ← → | Roll (bank kiri / kanan) |
| Q / E | Yaw / rudder |
| Shift atau R | Throttle naik |
| Ctrl atau F | Throttle turun |
| Roda mouse | Throttle |
| Gerak mouse | Steering halus (toggle **T**, status tampil di HUD) |
| Space | Jatuhkan paket pos |
| C | Kamera chase / kokpit |
| P atau Esc | Jeda / lanjut |
| M | Bisu / suara |
| H | Panel cara main |
| Backspace | Kembali ke judul (dari jeda/hasil/crash/terbang) |

Semua tombol UI yang terlihat (start, rute, cara main, jeda, lanjut, ulang, menu,
suara, kamera, jatuhkan paket) bisa diklik dan berfungsi.

## Arsitektur modul

Game statis tanpa network request apa pun; renderer 3D software di Canvas2D
(proyeksi perspektif + painter's algorithm), jalan di desktop Chrome.

```
game/
  index.html        struktur layar judul/bantuan/jeda/hasil/crash + tombol HUD
  style.css         gaya UI terang, panel kaca kontras tinggi
  src/
    config.js       rute kesulitan, tuning pesawat, palet, skor, radio lines, RNG
    world.js        heightfield kaldera, warna terrain, landasan, ring, bantalan,
                    vent termal, desa, pohon, awan
    input.js        keyboard + mouse (steering, roda throttle, edge-trigger)
    audio.js        WebAudio prosedural (mesin/angin/chime/thud/alarm)
    physics.js      flight model: lift/stall/drag/ground effect/angin/termal/
                    bobot kargo, prediksi titik jatuh, kontak permukaan
    missions.js     urutan objektif, kombo ring, penilaian cargo & pendaratan, skor
    render.js       scene 3D: langit/matahari, laut, terrain, desa, ring, pesawat,
                    contrail, burung, awan, kokpit
    hud.js          instrumen: attitude, compass tape, minimap, radio feed, banner
    main.js         game loop, layar, autopilot judul, burung/abu, cargo, kamera
main.ts             salin game/ + screenshots/ ke output, tulis dossier.json
serve.ts            static server lokal untuk folder game/ (tes)
```

Staging screenshot: `?shot=title|ring|cargo|final` mempose game secara deterministik
(render asli kode game) untuk mengambil screenshot representatif.
