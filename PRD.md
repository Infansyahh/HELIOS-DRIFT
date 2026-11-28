# Product Requirements Document (PRD) — HELIOS DRIFT

## 1. Ringkasan Produk
- **Judul Game**: HELIOS DRIFT
- **Genre**: 3D Space Exploration & Survival (Single-Player)
- **Platform**: Browser Desktop (HTML, CSS, JavaScript ES Modules)
- **Engine & Dependensi**: Three.js `0.187.0` melalui jsDelivr CDN (`<script type="importmap">`), tanpa build tool atau bundler.
- **Visi Utama**: Menghadirkan pengalaman eksplorasi luar angkasa 3D yang realistis secara visual (pencahayaan tata surya, atmosfer planet Fresnel, efek bloom HDR) tanpa unduhan aset berat, dipadukan dengan gameplay survival yang menegangkan namun adil serta kontrol penerbangan pesawat yang ramah pemula.

---

## 2. Core Gameplay Loop & Aturan Main

### 2.1 Misi Utama (Win Condition)
Pemain menjelajahi satu sistem bintang yang berisi **5 planet unik** dan harus melakukan **Orbital Scan** hingga 100% pada kelima planet tersebut untuk menyelesaikan misi ekspedisi:
1. **Planet Berbatu (Tipe Mars)** — Kawah dan dataran oksida besi merah.
2. **Planet Samudra-Awan (Tipe Bumi)** — Lautan gelap, benua, dan lapisan awan berotasi terpisah.
3. **Planet Es** — Permukaan kriogenik biru-putih dengan reflektivitas tinggi.
4. **Raksasa Gas Bercincin (Tipe Saturnus)** — Pita atmosfer berlapis dan cincin transparan.
5. **Planet Vulkanik** — Kerak gelap dengan retakan lava pijar (emissive).

### 2.2 Mekanik Inti
1. **Penerbangan & Gravitasi**:
   - Pesawat terbang bebas dalam ruang 3D.
   - Mendekati planet menghasilkan tarikan gravitasi lembut yang menarik pesawat ke arah pusat planet.
   - Memasuki atmosfer terlalu dalam atau terlalu dekat ke permukaan memicu peringatan panas (*Thermal Warning*) dan menguras **Shield**, lalu **Hull**.
2. **Orbital Scan**:
   - Setiap planet memiliki zona orbit aman yang ditandai cincin indikator 3D.
   - Masuk ke zona aman dan tahan posisi (atau tekan `E`) selama sekitar **4 detik** untuk mengisi progres scan hingga 100%.
   - Scan selesai memberikan bonus skor serta isi ulang sebagian **Fuel** dan **Shield**.
3. **Sabuk Asteroid & Penambangan**:
   - Asteroid melayang dan berotasi sebagai rintangan fisik di sekitar jalur antarplanet.
   - Tembak asteroid dengan **Pulse Laser** (`Klik Kiri`) untuk menghancurkan asteroid kecil dan menjatuhkan **Energy/Fuel Orb**.
   - Energy Orb tertarik otomatis ke pesawat saat berada dalam radius magnetik dekat.
4. **Manajemen Resource**:
   - **Fuel**: Berkurang perlahan saat thrust normal dan lebih cepat saat **Boost** (`Shift`). Diisi ulang melalui Energy Orb atau bonus scan planet.
   - **Shield**: Menyerap damage tabrakan asteroid dan panas atmosfer. Beregenerasi otomatis setelah **4 detik** tanpa menerima damage.
   - **Hull (HP)**: Berkurang jika Shield habis.

### 2.3 Lose Condition (Game Over)
- **Hull** mencapai `0`.
- **Fuel** mencapai `0` dan pesawat tetap berada di luar zona orbit atau tidak mendapatkan Energy Orb setelah masa *drift* selama **5 detik**.

### 2.4 Skor & Persistensi
- Skor dihitung berdasarkan jumlah planet ter-scan, bonus waktu penyelesaian, sisa Hull/Fuel, dan jumlah asteroid yang ditambang.
- Nilai *High Score* disimpan secara lokal menggunakan `localStorage`.

---

## 3. Desain Kontrol User-Friendly (Desktop MVP)

Game menggunakan model **Arcade-Assisted Flight** agar mudah dikendalikan oleh pemain kasual: *auto-damping* (pengereman inersia halus) dan *auto-leveling roll* aktif secara default sehingga pesawat tetap stabil dan langsung berhenti berputar ketika input dilepas.

| Input | Fungsi | Catatan Kenyamanan |
|---|---|---|
| `W` / `S` atau `Arrow Up` / `Arrow Down` | Thrust maju / Rem & mundur pelan | Akselerasi halus agar mudah mengontrol jarak orbit |
| `A` / `D` atau `Arrow Left` / `Arrow Right` | Strafe kiri / kanan | Disertai efek *banking* (kemiringan visual) |
| `Gerakan Mouse` (Pointer Lock) | Pitch & Yaw pesawat | Aktif saat klik kanvas; batas pitch ±75° untuk mencegah disorientasi (*gimbal flip*) |
| `Shift` | Boost kecepatan | Melebarkan FOV kamera dan mengintensifkan efek thruster |
| `Klik Kiri` | Tembak Pulse Laser | Cooldown cepat untuk menghancurkan asteroid |
| `E` (atau otomatis saat stabil di zona orbit) | Orbital Scan | Memindai planet saat berada di cincin orbit aman |
| `R` | Full Brake / Auto-Stabilize darurat | Menghentikan laju pesawat secara cepat di ruang hampa |
| `P` / `Esc` | Pause & Pengaturan | Akses slider sensitivitas mouse, toggle Bloom, dan mute audio |

---

## 4. Desain Visual Realistis & Audio

### 4.1 Setup Three.js `0.187.0`
Memuat Three.js dan addons langsung via `<script type="importmap">` tanpa bundler:

```html
<script type="importmap">
{
  "imports": {
    "three": "https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js",
    "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/"
  }
}
</script>
```

### 4.2 Pipeline Render & Pencahayaan
- **Renderer**: `THREE.WebGLRenderer({ antialias: true })` dengan `renderer.toneMapping = THREE.ACESFilmicToneMapping` dan `pixelRatio` dibatasi maksimal `2` demi menjaga performa.
- **Post-Processing**: Single-pass `EffectComposer` -> `RenderPass` -> `UnrealBloomPass` (threshold tinggi `~0.85` agar hanya matahari, thruster, laser, lava vulkanik, dan beacon orbit yang berpendar) -> `OutputPass`.
- **Pencahayaan Tata Surya**: `PointLight` berintensitas tinggi pada posisi matahari untuk menghasilkan batas siang-malam (*terminator*) yang tajam pada permukaan planet, dikombinasikan dengan `AmbientLight` redup agar sisi gelap tetap terbaca siluetnya.

### 4.3 Planet Prosedural & Lingkungan
- **Tekstur Prosedural**: Peta warna (*diffuse*), kekasaran (*roughness*), dan ketinggian (*bump map*) dibuat saat inisialisasi menggunakan offscreen `<canvas>` dan noise prosedural—nol unduhan gambar eksternal dan bebas masalah CORS.
- **Atmosfer Realistis**: Custom Fresnel `ShaderMaterial` dengan `THREE.AdditiveBlending` untuk pendaran tepi atmosfer planet.
- **Detail Khusus**: Planet tipe Bumi memiliki mesh awan semi-transparan yang berotasi terpisah; planet gas memiliki cincin transparan.
- **Starfield & Asteroid**: Starfield berlapis memakai `THREE.Points` dengan variasi warna suhu bintang. Sabuk asteroid memakai `THREE.InstancedMesh` untuk meminimalkan *draw call* agar frame rate stabil di 60 FPS.

### 4.4 Pesawat, Kamera & Audio
- **Model Pesawat**: Rakitan `THREE.Group` berdetail tinggi (fuselage, kokpit kaca reflektif `MeshPhysicalMaterial`, sayap, dan dual thruster dengan partikel).
- **Kamera**: Third-person *chase camera* dengan *spring-damping* halus yang merespons akselerasi dan boost.
- **Audio Prosedural**: Web Audio API synthesizer ringan tanpa file audio eksternal (dengung mesin dinamis sesuai kecepatan, tembakan laser, bunyi progres scan, efek benturan, dan alarm bahaya).

---

## 5. UI / HUD & Alur Layar

### 5.1 State Machine
`MENU` → `PLAYING` ⇄ `PAUSED` → `VICTORY` / `GAMEOVER`

### 5.2 Komponen Layar
1. **Main Menu**: Latar belakang 3D kamera mengorbit planet secara live, tombol `Mulai Misi`, ringkasan kontrol, dan tampilan *High Score*.
2. **In-Game HUD** (Overlay CSS tipis agar visibilitas ruang angkasa maksimal):
   - **Kiri Bawah**: Bar indikator **Hull**, **Shield**, dan **Fuel**.
   - **Kanan Bawah**: Speedometer dan status progres misi (`Planet Ter-scan: X/5`).
   - **Tengah**: Reticle bidik, ring progres **Orbital Scan**, dan banner peringatan bahaya (panas atmosfer / fuel kritis / shield habis).
   - **Waypoint Markers**: Proyeksi posisi 3D planet ke layar 2D yang selalu menunjukkan arah serta jarak (km) menuju planet target, terutama planet yang belum di-scan.
3. **Pause Modal**: Slider sensitivitas mouse, toggle kualitas grafik (Bloom On/Off), tombol mute audio, dan tombol `Lanjut` / `Ulangi`.
4. **End Screen (`VICTORY` / `GAMEOVER`)**: Ringkasan skor akhir, waktu tempuh, rekor *High Score*, dan tombol `Main Lagi` instan.

---

## 6. Arsitektur File Minimalis

```text
GameProject/
├── index.html      # Importmap Three.js 0.187.0, kanvas WebGL, markup HUD & modal
├── style.css       # Gaya HUD sci-fi minimalis, animasi warning, waypoint, modal
└── src/
    ├── main.js     # Entry point, state machine, game loop, renderer + EffectComposer, HUD sync
    ├── world.js    # Generator tekstur prosedural, shader Fresnel, matahari, starfield, 5 planet, asteroid InstancedMesh, orb
    ├── ship.js     # Model 3D pesawat, fisika arcade-assisted + gravitasi, chase camera, pulse laser
    └── audio.js    # Synthesizer Web Audio API & kontrol mute
```

> **Catatan Eksekusi**: Karena menggunakan ES Modules (`<script type="module">`) dan `importmap`, game wajib dijalankan melalui local HTTP server (misalnya `python -m http.server` atau ekstensi Live Server), bukan langsung lewat protokol `file://`.

---

## 7. Batasan Scope (MVP vs Ditunda)

### Masuk Scope MVP v1
- 1 sistem tata surya berisi 5 planet prosedural + shader atmosfer Fresnel.
- Sabuk asteroid berbasis `InstancedMesh`, Pulse Laser, dan Energy/Fuel Orb.
- Mekanik Orbital Scan, gravitasi planet, serta manajemen Fuel/Shield/Hull.
- Kontrol desktop ramah pemula (`WASD`/Arrow + Mouse Pointer Lock + `Shift` Boost + `R` Brake).
- HUD minimalis + waypoint marker 3D-ke-2D, post-processing Bloom toggleable, audio Web Audio API, dan *High Score* di `localStorage`.

### Ditunda (Out-of-Scope v1)
- Pendaratan bebas ke permukaan planet (*planetary landing*).
- Musuh AI dan pertempuran antar pesawat.
- Mode multiplayer.
- Kontrol mobile / virtual joystick touch.
- Toko upgrade pesawat dan sistem mata uang kompleks.
- Aset model `.glb` atau tekstur gambar eksternal.

---

## 8. Milestone Implementasi & Kriteria Sukses (DoD)

### Milestone 1 — Core 3D & Flight
- Setup `index.html` dengan importmap Three.js `0.187.0` dan `style.css`.
- Render starfield, matahari (`PointLight`), dan 1 planet prosedural + shader atmosfer Fresnel.
- Implementasi pesawat 3D, kontrol arcade-assisted (`WASD` + Mouse Pointer Lock), dan third-person chase camera.

### Milestone 2 — World & Gameplay
- Lengkapi 5 planet unik (termasuk cincin gas & awan berotasi).
- Implementasi sabuk asteroid `InstancedMesh`, tarikan gravitasi & batas panas atmosfer, mekanik Orbital Scan, Pulse Laser, drop/pickup Energy Orb, serta logika Fuel/Shield/Hull + Win/Lose condition.

### Milestone 3 — HUD, Bloom, Audio & Polish
- Lengkapi HUD (bar resource, speedometer, reticle, scan progress, waypoint 3D→2D).
- Pasang `EffectComposer` (`RenderPass` → `UnrealBloomPass` → `OutputPass`) dengan toggle kualitas di menu Pause.
- Implementasi audio synthesizer Web Audio API dan layar `MENU` / `PAUSED` / `VICTORY` / `GAMEOVER`.
- Tambahkan self-check otomatis untuk memverifikasi transisi state dan kalkulasi fisika/resource dasar.

### Kriteria Sukses (Definition of Done)
1. Game berjalan stabil pada **55–60 FPS** di browser desktop modern tanpa error di console.
2. Pemain baru dapat memahami kontrol dan menyelesaikan scan planet pertama dalam waktu **< 60 detik**.
3. Siklus penuh `MENU → PLAYING → VICTORY/GAMEOVER → RESTART` berjalan bersih tanpa bug state atau kebocoran memori (*memory leak*).
