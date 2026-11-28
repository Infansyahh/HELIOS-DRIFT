import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import { SoundFX } from './audio.js';
import { SolarWorld, PLANET_DEFS } from './world.js';
import { Spaceship, MAX_PITCH_RAD, applyShipDamage } from './ship.js';

const STORAGE_KEY = 'helios_drift_best_score_v1';

// Assert-based self-check verifying physics, damage order, and planetary radii
export function runSelfCheck(world, ship) {
  const checks = [];
  const assert = (cond, msg) => {
    if (!cond) throw new Error(`SelfCheck gagal: ${msg}`);
    checks.push(msg);
  };

  assert(world.planets.length === 5, '5 planet prosedural terdaftar');
  world.planets.forEach((p) => {
    assert(
      p.collisionDist < p.dangerDist &&
        p.dangerDist < p.scanMinDist &&
        p.scanMinDist < p.scanMaxDist &&
        p.scanMaxDist < p.gravityRadius,
      `Urutan radius orbit valid untuk ${p.id}`
    );
  });

  // Verify pitch clamping (±75 deg)
  ship.steer(0, 999);
  assert(Math.abs(ship.pitch - -MAX_PITCH_RAD) < 1e-4, 'Pitch atas terkunci pada -75 derajat');
  ship.steer(0, -999);
  assert(Math.abs(ship.pitch - MAX_PITCH_RAD) < 1e-4, 'Pitch bawah terkunci pada +75 derajat');
  ship.reset();

  // Verify shield absorbs damage before hull
  const dummyState = { shield: 30, hull: 100 };
  applyShipDamage(dummyState, 45);
  assert(dummyState.shield === 0 && dummyState.hull === 85, 'Shield menyerap damage sebelum Hull');

  return { ok: true, count: checks.length, checks };
}

class HeliosGame {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.state = 'MENU'; // MENU | PLAYING | PAUSED | VICTORY | GAMEOVER
    this.useBloom = true;
    this.mouseSens = 1.0;

    this.score = 0;
    this.bestScore = Number(localStorage.getItem(STORAGE_KEY) || 0);
    this.elapsedTime = 0;
    this.asteroidsMined = 0;
    this.bannerTimeout = 0;

    this.input = {
      forward: false,
      backward: false,
      left: false,
      right: false,
      boost: false,
      brake: false,
      scan: false,
      firing: false
    };

    this.sfx = new SoundFX();
    this.initThree();
    this.world = new SolarWorld(this.scene);
    this.ship = new Spaceship(this.scene, this.camera);

    this.initWaypoints();
    this.bindEvents();

    const checkResult = runSelfCheck(this.world, this.ship);
    window.__heliosSelfCheck = checkResult;
    const badge = document.getElementById('selfcheck-badge');
    if (badge) badge.textContent = `SELF-CHECK: OK (${checkResult.count} UJI)`;

    this.updateBestScoreUI();
    this.clock = new THREE.Clock();
    this.renderer.setAnimationLoop(() => this.loop());
  }

  initThree() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x02050d);
    this.scene.fog = new THREE.FogExp2(0x02050d, 0.00028);

    this.camera = new THREE.PerspectiveCamera(
      62,
      window.innerWidth / window.innerHeight,
      0.2,
      3400
    );

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.22;

    // Precomputed IBL environment map so metallic ship armor, glass, oceans, and ice reflect light properly
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.85,
      0.35,
      0.82
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  initWaypoints() {
    this.waypointWrap = document.getElementById('waypoints');
    this.waypointWrap.innerHTML = '';
    this.waypointEls = this.world.planets.map((p) => {
      const el = document.createElement('div');
      el.className = 'waypoint';
      el.innerHTML = `<div class="wp-diamond"></div><div class="wp-label">${p.name}</div>`;
      this.waypointWrap.appendChild(el);
      return { planet: p, el, labelEl: el.querySelector('.wp-label') };
    });
  }

  bindEvents() {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.composer.setSize(window.innerWidth, window.innerHeight);
    });

    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));

    this.canvas.addEventListener('mousedown', (e) => {
      if (this.state !== 'PLAYING') return;
      if (document.pointerLockElement !== this.canvas) {
        this.canvas.requestPointerLock?.();
      }
      if (e.button === 0) {
        this.input.firing = true;
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.input.firing = false;
    });

    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === this.canvas;
      const hint = document.getElementById('pointer-hint');
      if (hint) hint.classList.toggle('hidden', locked);
    });

    window.addEventListener('mousemove', (e) => {
      if (this.state !== 'PLAYING') return;
      if (document.pointerLockElement === this.canvas) {
        const factor = 0.0022 * this.mouseSens;
        this.ship.steer(e.movementX * factor, e.movementY * factor);
      }
    });

    document.getElementById('btn-start').addEventListener('click', () => this.startGame());
    document.getElementById('btn-restart').addEventListener('click', () => this.startGame());
    document.getElementById('btn-restart-pause').addEventListener('click', () => this.startGame());
    document.getElementById('btn-resume').addEventListener('click', () => this.resumeGame());
    document.getElementById('btn-pause-hud').addEventListener('click', () => this.togglePause());

    const sensInput = document.getElementById('opt-sens');
    const sensVal = document.getElementById('val-sens');
    sensInput.addEventListener('input', () => {
      this.mouseSens = Number(sensInput.value);
      sensVal.textContent = `${this.mouseSens.toFixed(1)}x`;
    });

    const bloomInput = document.getElementById('opt-bloom');
    bloomInput.addEventListener('change', () => {
      this.useBloom = bloomInput.checked;
    });

    const muteInput = document.getElementById('opt-mute');
    muteInput.addEventListener('change', () => {
      this.sfx.setMuted(muteInput.checked);
    });
  }

  onKey(e, isDown) {
    if (isDown && (e.code === 'KeyP' || e.code === 'Escape')) {
      if (this.state === 'PLAYING' || this.state === 'PAUSED') {
        this.togglePause();
        return;
      }
    }

    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.input.forward = isDown;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.input.backward = isDown;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.input.left = isDown;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.input.right = isDown;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.input.boost = isDown;
        break;
      case 'KeyR':
        this.input.brake = isDown;
        break;
      case 'KeyE':
        this.input.scan = isDown;
        break;
      case 'Space':
        this.input.firing = isDown;
        break;
    }
  }

  startGame() {
    this.sfx.init();
    this.world.reset();
    this.ship.reset();
    this.score = 0;
    this.elapsedTime = 0;
    this.asteroidsMined = 0;
    this.state = 'PLAYING';

    document.getElementById('menu-modal').classList.add('hidden');
    document.getElementById('pause-modal').classList.add('hidden');
    document.getElementById('end-modal').classList.add('hidden');
    document.getElementById('hud').classList.remove('hidden');

    this.showBanner('MISI DIMULAI: PINDAI 5 PLANET DI ZONA ORBIT BIRU', 'success', 3.5);
    this.canvas.requestPointerLock?.();
  }

  togglePause() {
    if (this.state === 'PLAYING') {
      this.state = 'PAUSED';
      document.exitPointerLock?.();
      document.getElementById('pause-modal').classList.remove('hidden');
      this.sfx.updateEngine(0, false, false);
    } else if (this.state === 'PAUSED') {
      this.resumeGame();
    }
  }

  resumeGame() {
    if (this.state !== 'PAUSED') return;
    this.state = 'PLAYING';
    document.getElementById('pause-modal').classList.add('hidden');
    this.canvas.requestPointerLock?.();
  }

  endGame(victory, reason) {
    this.state = victory ? 'VICTORY' : 'GAMEOVER';
    document.exitPointerLock?.();
    this.sfx.updateEngine(0, false, false);

    if (victory) {
      const timeBonus = Math.max(0, Math.round(600 - this.elapsedTime * 2));
      const survivalBonus = Math.round(this.ship.hull * 4 + this.ship.fuel * 2);
      this.score += timeBonus + survivalBonus;
    }

    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      localStorage.setItem(STORAGE_KEY, String(this.bestScore));
    }
    this.updateBestScoreUI();

    const scannedCount = this.world.planets.filter((p) => p.scanned).length;
    document.getElementById('end-title').textContent = victory ? 'MISI EKSPEDISI BERHASIL' : 'MISI GAGAL';
    document.getElementById('end-reason').textContent = reason;
    document.getElementById('end-scanned').textContent = `${scannedCount} / ${PLANET_DEFS.length}`;
    document.getElementById('end-time').textContent = this.formatTime(this.elapsedTime);
    document.getElementById('end-score').textContent = String(this.score);
    document.getElementById('end-best').textContent = String(this.bestScore);
    document.getElementById('end-modal').classList.remove('hidden');
  }

  formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  updateBestScoreUI() {
    document.getElementById('hud-best').textContent = String(this.bestScore);
    document.getElementById('menu-best').textContent = String(this.bestScore);
  }

  showBanner(text, type = '', duration = 2.0) {
    const banner = document.getElementById('alert-banner');
    banner.textContent = text;
    banner.className = type ? type : '';
    banner.classList.remove('hidden');
    this.bannerTimeout = duration;
  }

  updateScanAndHazards(dt) {
    let activeScanPlanet = null;
    let nearestPlanet = null;
    let nearestDist = Infinity;

    for (let i = 0; i < this.world.planets.length; i++) {
      const p = this.world.planets[i];
      const dist = this.ship.pos.distanceTo(p.pos);
      if (dist < nearestDist && !p.scanned) {
        nearestDist = dist;
        nearestPlanet = p;
      }

      if (!p.scanned && dist >= p.scanMinDist && dist <= p.scanMaxDist) {
        activeScanPlanet = p;
        const rate = this.input.scan ? 34 : 23;
        p.scanProgress = Math.min(100, p.scanProgress + rate * dt);
        this.sfx.playScanTick(p.scanProgress);

        if (p.scanProgress >= 100) {
          p.scanned = true;
          p.orbitMat.color.setHex(0x1dd1a1);
          p.orbitMat.opacity = 0.78;
          this.score += 500;
          this.ship.fuel = Math.min(100, this.ship.fuel + 30);
          this.ship.shield = Math.min(100, this.ship.shield + 35);
          this.sfx.playScanComplete();
          this.showBanner(`${p.name.toUpperCase()} SELESAI DI-SCAN (+30% FUEL & SHIELD)`, 'success', 3.0);
        }
      }
    }

    const scanWidget = document.getElementById('scan-widget');
    if (activeScanPlanet) {
      scanWidget.classList.remove('hidden');
      const pct = Math.floor(activeScanPlanet.scanProgress);
      document.getElementById('scan-planet-name').textContent = `SCAN: ${activeScanPlanet.name.split(' ')[0].toUpperCase()}`;
      document.getElementById('scan-pct').textContent = `${pct}%`;
      const circle = document.getElementById('scan-progress-circle');
      const circumference = 314.16;
      circle.style.strokeDashoffset = String(circumference * (1 - pct / 100));
    } else {
      scanWidget.classList.add('hidden');
    }

    const targetEl = document.getElementById('hud-target');
    if (nearestPlanet) {
      const surfaceKm = Math.max(0, Math.round(nearestDist - nearestPlanet.radius));
      targetEl.textContent = `${nearestPlanet.name} (${surfaceKm} km)`;
    } else {
      targetEl.textContent = 'SEMUA PLANET SELESAI';
    }
  }

  updateWaypoints() {
    const halfW = window.innerWidth * 0.5;
    const halfH = window.innerHeight * 0.5;
    const margin = 48;

    this.waypointEls.forEach(({ planet, el, labelEl }) => {
      const proj = planet.pos.clone().project(this.camera);
      let sx = (proj.x * halfW) + halfW;
      let sy = -(proj.y * halfH) + halfH;

      if (proj.z > 1) {
        sx = window.innerWidth - sx;
        sy = window.innerHeight - sy;
      }

      sx = Math.max(margin, Math.min(window.innerWidth - margin, sx));
      sy = Math.max(margin + 35, Math.min(window.innerHeight - margin - 45, sy));

      const distKm = Math.max(0, Math.round(this.ship.pos.distanceTo(planet.pos) - planet.radius));
      el.classList.toggle('scanned', planet.scanned);
      labelEl.textContent = planet.scanned
        ? `${planet.name.split(' ')[0]} [SCAN ✓]`
        : `${planet.name.split(' ')[0]} · ${distKm} km`;
      el.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy)}px, 0) translate(-50%, -50%)`;
    });
  }

  updateHUD(dt) {
    const scannedCount = this.world.planets.filter((p) => p.scanned).length;
    document.getElementById('hud-scanned').textContent = `${scannedCount} / ${PLANET_DEFS.length}`;
    document.getElementById('hud-score').textContent = String(this.score);

    const hullPct = Math.round(this.ship.hull);
    const shieldPct = Math.round(this.ship.shield);
    const fuelPct = Math.round(this.ship.fuel);

    const barHull = document.getElementById('bar-hull');
    const barShield = document.getElementById('bar-shield');
    const barFuel = document.getElementById('bar-fuel');

    barHull.style.width = `${hullPct}%`;
    barShield.style.width = `${shieldPct}%`;
    barFuel.style.width = `${fuelPct}%`;

    barHull.classList.toggle('critical', hullPct <= 25);
    barFuel.classList.toggle('critical', fuelPct <= 20);

    document.getElementById('val-hull').textContent = `${hullPct}%`;
    document.getElementById('val-shield').textContent = `${shieldPct}%`;
    document.getElementById('val-fuel').textContent = `${fuelPct}%`;

    const speed = Math.round(this.ship.vel.length());
    document.getElementById('hud-speed').textContent = String(speed);

    const boosting = Boolean(this.input.boost && this.input.forward && this.ship.fuel > 0);
    document.getElementById('ind-boost').classList.toggle('active', boosting);
    document.getElementById('ind-brake').classList.toggle('active', this.input.brake);
    document.getElementById('ind-gravity').classList.toggle('warn', this.ship.inGravityField);

    if (this.ship.thermalHazard) {
      this.showBanner('PERINGATAN PANAS ATMOSFER: JAUHI PERMUKAAN PLANET!', 'danger', 0.4);
      this.sfx.playAlarm();
    } else if (fuelPct <= 18 || hullPct <= 25) {
      this.sfx.playAlarm();
    }

    if (this.bannerTimeout > 0) {
      this.bannerTimeout -= dt;
      if (this.bannerTimeout <= 0) {
        document.getElementById('alert-banner').classList.add('hidden');
      }
    }

    this.updateWaypoints();
  }

  loop() {
    const dt = Math.min(0.05, this.clock.getDelta());

    if (this.state === 'MENU') {
      const t = performance.now() * 0.00022;
      const focus = this.world.planets[1].pos;
      this.camera.position.set(
        focus.x + Math.cos(t) * 145,
        focus.y + 38,
        focus.z + Math.sin(t) * 145
      );
      this.camera.lookAt(focus);
      this.world.update(dt, this.ship.pos);
    } else if (this.state === 'PLAYING') {
      this.elapsedTime += dt;

      if (this.input.firing) {
        const fired = this.ship.fireLaser();
        if (fired) this.sfx.playLaser();
      }
      document.getElementById('crosshair').classList.toggle('firing', this.input.firing);

      this.ship.update(dt, this.input, this.world, {
        onAsteroidDestroyed: () => {
          this.asteroidsMined += 1;
          this.score += 60;
          this.sfx.playExplosion();
        },
        onCollision: () => {
          this.sfx.playHit();
          this.showBanner('BENTURAN TERDETEKSI!', 'danger', 1.2);
        }
      });

      this.world.update(dt, this.ship.pos, () => {
        this.ship.fuel = Math.min(100, this.ship.fuel + 22);
        this.ship.shield = Math.min(100, this.ship.shield + 16);
        this.score += 80;
        this.sfx.playPickup();
        this.showBanner('ENERGY ORB DIAMBIL (+22% FUEL, +16% SHIELD)', 'success', 1.8);
      });

      this.updateScanAndHazards(dt);
      this.updateHUD(dt);

      const speedRatio = Math.min(1, this.ship.vel.length() / 120);
      const boosting = Boolean(this.input.boost && this.input.forward && this.ship.fuel > 0);
      this.sfx.updateEngine(speedRatio, boosting, true);

      // Win / Lose checks
      const allScanned = this.world.planets.every((p) => p.scanned);
      if (allScanned) {
        this.endGame(true, 'Kelima planet berhasil dipindai 100%! Data telemetri tata surya lengkap.');
      } else if (this.ship.hull <= 0) {
        this.endGame(false, 'Hull pesawat hancur akibat benturan atau panas atmosfer.');
      } else if (this.ship.zeroFuelTimer >= 5.0) {
        this.endGame(false, 'Bahan bakar habis total di ruang hampa selama lebih dari 5 detik.');
      }
    }

    if (this.useBloom) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__heliosGame = new HeliosGame();
});
