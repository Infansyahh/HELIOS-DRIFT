import * as THREE from 'three';

export const MAX_PITCH_RAD = THREE.MathUtils.degToRad(75);

export function applyShipDamage(state, amount) {
  let remaining = Math.max(0, amount);
  const absorbed = Math.min(state.shield, remaining);
  state.shield = Math.max(0, Math.min(100, state.shield - absorbed));
  remaining -= absorbed;
  if (remaining > 0) {
    state.hull = Math.max(0, Math.min(100, state.hull - remaining));
  }
  return state;
}

// Procedural sci-fi hull armor plating texture + bump map + emissive strips
function buildShipArmorTextures() {
  const size = 512;
  const diff = document.createElement('canvas');
  diff.width = size;
  diff.height = size;
  const ctx = diff.getContext('2d');

  const bump = document.createElement('canvas');
  bump.width = size;
  bump.height = size;
  const bCtx = bump.getContext('2d');

  const emis = document.createElement('canvas');
  emis.width = size;
  emis.height = size;
  const eCtx = emis.getContext('2d');

  // Brushed titanium base gradient
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#eef5fc');
  grad.addColorStop(0.5, '#cbd9e8');
  grad.addColorStop(1, '#9fb4ca');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  // Armor panel blocks with tonal variation
  const panels = [
    [16, 16, 220, 140, '#dce8f5'],
    [252, 16, 244, 140, '#c0d2e4'],
    [16, 172, 150, 160, '#b5c8dc'],
    [180, 172, 152, 160, '#e3eef8'],
    [346, 172, 150, 160, '#b5c8dc'],
    [16, 348, 230, 148, '#d0dfee'],
    [262, 348, 234, 148, '#c5d6e8']
  ];

  panels.forEach(([x, y, w, h, color]) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#4c627a';
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, w, h);

    // Recessed seam line in bump map
    bCtx.fillStyle = '#a8a8a8';
    bCtx.fillRect(x + 3, y + 3, w - 6, h - 6);
    bCtx.strokeStyle = '#222222';
    bCtx.lineWidth = 4;
    bCtx.strokeRect(x, y, w, h);

    // Corner rivets
    ctx.fillStyle = '#607890';
    bCtx.fillStyle = '#ffffff';
    [
      [x + 10, y + 10],
      [x + w - 14, y + 10],
      [x + 10, y + h - 14],
      [x + w - 14, y + h - 14]
    ].forEach(([rx, ry]) => {
      ctx.fillRect(rx, ry, 4, 4);
      bCtx.fillRect(rx, ry, 4, 4);
    });
  });

  // Cyan squadron livery racing stripes + amber hazard markings
  ctx.fillStyle = '#0abde3';
  ctx.fillRect(0, 235, size, 26);
  ctx.fillStyle = '#feca57';
  ctx.fillRect(0, 265, size, 8);

  // Glowing cyan energy telemetry vents in emissive map
  eCtx.fillStyle = '#38bdf8';
  for (let i = 32; i < size - 32; i += 48) {
    eCtx.fillRect(i, 243, 24, 10);
    ctx.fillStyle = '#48dbfb';
    ctx.fillRect(i, 243, 24, 10);
  }

  // Dark carbon thermal tiles texture
  const darkCanvas = document.createElement('canvas');
  darkCanvas.width = 256;
  darkCanvas.height = 256;
  const dCtx = darkCanvas.getContext('2d');
  dCtx.fillStyle = '#2b384b';
  dCtx.fillRect(0, 0, 256, 256);
  dCtx.strokeStyle = '#18212e';
  dCtx.lineWidth = 2;
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 32) {
      dCtx.fillStyle = (x + y) % 64 === 0 ? '#324157' : '#263345';
      dCtx.fillRect(x + 2, y + 2, 28, 28);
      dCtx.strokeRect(x, y, 32, 32);
    }
  }

  const hullMap = new THREE.CanvasTexture(diff);
  hullMap.colorSpace = THREE.SRGBColorSpace;
  hullMap.wrapS = THREE.RepeatWrapping;
  hullMap.wrapT = THREE.RepeatWrapping;

  const hullBump = new THREE.CanvasTexture(bump);
  hullBump.wrapS = THREE.RepeatWrapping;
  hullBump.wrapT = THREE.RepeatWrapping;

  const hullEmissive = new THREE.CanvasTexture(emis);
  hullEmissive.colorSpace = THREE.SRGBColorSpace;

  const darkMap = new THREE.CanvasTexture(darkCanvas);
  darkMap.colorSpace = THREE.SRGBColorSpace;
  darkMap.wrapS = THREE.RepeatWrapping;
  darkMap.wrapT = THREE.RepeatWrapping;

  return { hullMap, hullBump, hullEmissive, darkMap };
}

export class Spaceship {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;

    this.group = new THREE.Group();
    this.thrusterGlows = [];
    this.lasers = [];
    this.buildMesh();
    this.scene.add(this.group);

    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;

    this.hull = 100;
    this.shield = 100;
    this.fuel = 100;
    this.timeSinceDamage = 10;
    this.zeroFuelTimer = 0;
    this.fireCooldown = 0;
    this.hitCooldown = 0;
    this.inGravityField = false;
    this.thermalHazard = false;

    this.reset();
  }

  buildMesh() {
    const { hullMap, hullBump, hullEmissive, darkMap } = buildShipArmorTextures();

    const hullMat = new THREE.MeshStandardMaterial({
      map: hullMap,
      bumpMap: hullBump,
      bumpScale: 0.14,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: hullEmissive,
      emissiveIntensity: 0.85,
      metalness: 0.32,
      roughness: 0.34
    });

    const darkMat = new THREE.MeshStandardMaterial({
      map: darkMap,
      bumpMap: hullBump,
      bumpScale: 0.08,
      metalness: 0.38,
      roughness: 0.45
    });

    const accentMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0abde3,
      emissiveIntensity: 0.45,
      metalness: 0.25,
      roughness: 0.25
    });

    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x1e4e79,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.35,
      metalness: 0.75,
      roughness: 0.12,
      transparent: true,
      opacity: 0.9
    });

    // Dedicated local key light & engine glow light so the ship is always well-lit from any angle
    const shipKeyLight = new THREE.PointLight(0xdbeafe, 2.2, 32);
    shipKeyLight.position.set(0, 5.5, 1.5);
    this.group.add(shipKeyLight);

    this.engineLight = new THREE.PointLight(0x48dbfb, 2.8, 22);
    this.engineLight.position.set(0, 0.5, 4.8);
    this.group.add(this.engineLight);

    // Sculpted Nose Cone & Main Fuselage Spine oriented along -Z
    const noseGeo = new THREE.ConeGeometry(1.18, 4.8, 16);
    noseGeo.rotateX(-Math.PI * 0.5);
    const nose = new THREE.Mesh(noseGeo, hullMat);
    nose.position.z = -1.7;
    this.group.add(nose);

    const coreGeo = new THREE.CylinderGeometry(1.18, 1.48, 3.8, 16);
    coreGeo.rotateX(Math.PI * 0.5);
    const core = new THREE.Mesh(coreGeo, hullMat);
    core.position.z = 1.6;
    this.group.add(core);

    // Dorsal armor spine
    const spineGeo = new THREE.BoxGeometry(0.85, 0.5, 4.4);
    const spine = new THREE.Mesh(spineGeo, darkMat);
    spine.position.set(0, 0.65, 1.2);
    this.group.add(spine);

    // Cockpit canopy + glowing interior HUD console
    const canopyGeo = new THREE.SphereGeometry(0.84, 20, 14);
    canopyGeo.scale(0.86, 0.66, 1.85);
    const canopy = new THREE.Mesh(canopyGeo, glassMat);
    canopy.position.set(0, 0.64, -0.45);
    this.group.add(canopy);

    // Main swept delta wings + forward canards
    const wingGeo = new THREE.BoxGeometry(7.8, 0.22, 2.35);
    const wings = new THREE.Mesh(wingGeo, hullMat);
    wings.position.set(0, -0.08, 1.45);
    this.group.add(wings);

    const canardGeo = new THREE.BoxGeometry(3.4, 0.14, 0.85);
    const canards = new THREE.Mesh(canardGeo, darkMat);
    canards.position.set(0, -0.05, -1.35);
    this.group.add(canards);

    // Twin angled vertical tail stabilizers
    [-2.2, 2.2].forEach((xSide, idx) => {
      const finGeo = new THREE.BoxGeometry(0.18, 1.35, 1.75);
      const fin = new THREE.Mesh(finGeo, hullMat);
      fin.position.set(xSide, 0.55, 2.05);
      fin.rotation.z = idx === 0 ? 0.24 : -0.24;
      this.group.add(fin);

      // Under-wing laser cannon barrels
      const barrelGeo = new THREE.CylinderGeometry(0.1, 0.12, 2.1, 8);
      barrelGeo.rotateX(Math.PI * 0.5);
      const barrel = new THREE.Mesh(barrelGeo, darkMat);
      barrel.position.set(xSide * 1.27, -0.25, 0.4);
      this.group.add(barrel);
    });

    // Wingtip glowing accent strips + navigation strobes
    const wingTipGeo = new THREE.BoxGeometry(8.05, 0.26, 0.42);
    const wingAccent = new THREE.Mesh(wingTipGeo, accentMat);
    wingAccent.position.set(0, -0.08, 2.25);
    this.group.add(wingAccent);

    const portStrobe = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xff3b30 })
    );
    portStrobe.position.set(-4.02, -0.05, 1.4);
    this.group.add(portStrobe);

    const starStrobe = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0x2ecc71 })
    );
    starStrobe.position.set(4.02, -0.05, 1.4);
    this.group.add(starStrobe);

    // Twin engine nacelles, intake rings & glowing thruster plumes
    [-1.45, 1.45].forEach((xOffset) => {
      const nacelleGeo = new THREE.CylinderGeometry(0.48, 0.58, 2.8, 14);
      nacelleGeo.rotateX(Math.PI * 0.5);
      const nacelle = new THREE.Mesh(nacelleGeo, darkMat);
      nacelle.position.set(xOffset, -0.05, 2.25);
      this.group.add(nacelle);

      const ringGeo = new THREE.TorusGeometry(0.5, 0.07, 8, 20);
      const ring = new THREE.Mesh(ringGeo, accentMat);
      ring.position.set(xOffset, -0.05, 3.62);
      this.group.add(ring);

      const plumeGeo = new THREE.ConeGeometry(0.42, 1.9, 12);
      plumeGeo.rotateX(Math.PI * 0.5);
      const plumeMat = new THREE.MeshBasicMaterial({ color: 0x48dbfb });
      const plume = new THREE.Mesh(plumeGeo, plumeMat);
      plume.position.set(xOffset, -0.05, 4.15);
      this.group.add(plume);
      this.thrusterGlows.push(plume);
    });
  }

  reset() {
    this.pos.set(0, 22, 340);
    this.vel.set(0, 0, 0);
    this.yaw = 0;
    this.pitch = -0.04;
    this.roll = 0;

    this.hull = 100;
    this.shield = 100;
    this.fuel = 100;
    this.timeSinceDamage = 10;
    this.zeroFuelTimer = 0;
    this.fireCooldown = 0;
    this.hitCooldown = 0;
    this.inGravityField = false;
    this.thermalHazard = false;

    this.lasers.forEach((l) => this.scene.remove(l.mesh));
    this.lasers.length = 0;

    this.syncTransform(1, false);
    this.camera.position.set(0, 28, 358);
    this.camera.lookAt(this.pos);
  }

  applyDamage(amount) {
    applyShipDamage(this, amount);
    this.timeSinceDamage = 0;
  }

  steer(deltaYaw, deltaPitch) {
    this.yaw -= deltaYaw;
    this.pitch = Math.max(-MAX_PITCH_RAD, Math.min(MAX_PITCH_RAD, this.pitch - deltaPitch));
  }

  getForwardVector() {
    const euler = new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ');
    return new THREE.Vector3(0, 0, -1).applyEuler(euler).normalize();
  }

  getRightVector() {
    const euler = new THREE.Euler(0, this.yaw, 0, 'YXZ');
    return new THREE.Vector3(1, 0, 0).applyEuler(euler).normalize();
  }

  fireLaser() {
    if (this.fireCooldown > 0) return false;
    this.fireCooldown = 0.16;

    const forward = this.getForwardVector();
    const right = this.getRightVector();
    const boltGeo = new THREE.CylinderGeometry(0.14, 0.14, 4.5, 6);
    boltGeo.rotateX(Math.PI * 0.5);
    const boltMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });

    [-2.8, 2.8].forEach((side) => {
      const spawnPos = this.pos
        .clone()
        .addScaledVector(forward, 3.2)
        .addScaledVector(right, side);
      const mesh = new THREE.Mesh(boltGeo, boltMat);
      mesh.position.copy(spawnPos);
      mesh.quaternion.copy(this.group.quaternion);
      this.scene.add(mesh);
      this.lasers.push({
        mesh,
        pos: spawnPos,
        dir: forward.clone(),
        life: 1.35
      });
    });
    return true;
  }

  syncTransform(dt, boosting) {
    const euler = new THREE.Euler(this.pitch, this.yaw, this.roll, 'YXZ');
    this.group.position.copy(this.pos);
    this.group.quaternion.setFromEuler(euler);

    const speed = this.vel.length();
    const scaleZ = 0.6 + Math.min(1.8, speed / 55) + (boosting ? 0.9 : 0);
    const plumeColor = boosting ? 0xff9f43 : 0x48dbfb;
    this.thrusterGlows.forEach((plume) => {
      plume.scale.set(1, 1, scaleZ);
      plume.material.color.setHex(plumeColor);
    });
    if (this.engineLight) {
      this.engineLight.color.setHex(plumeColor);
      this.engineLight.intensity = 2.2 + scaleZ * 0.9;
    }
  }

  update(dt, input, world, callbacks = {}) {
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.hitCooldown = Math.max(0, this.hitCooldown - dt);
    this.timeSinceDamage += dt;

    if (this.timeSinceDamage >= 4.0 && this.shield < 100 && this.hull > 0) {
      this.shield = Math.min(100, this.shield + 7.5 * dt);
    }

    const forward = this.getForwardVector();
    const right = this.getRightVector();

    const thrustInput = (input.forward ? 1 : 0) - (input.backward ? 0.65 : 0);
    const strafeInput = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const canThrust = this.fuel > 0;
    const boosting = Boolean(input.boost && input.forward && this.fuel > 0);

    if (canThrust && (thrustInput !== 0 || strafeInput !== 0)) {
      const accel = boosting ? 145 : 78;
      this.vel.addScaledVector(forward, thrustInput * accel * dt);
      this.vel.addScaledVector(right, strafeInput * 56 * dt);

      const burnRate = boosting ? 2.15 : 0.52;
      this.fuel = Math.max(0, this.fuel - burnRate * dt);
    }

    const damping = input.brake ? 5.2 : 1.15;
    this.vel.multiplyScalar(Math.exp(-damping * dt));

    const maxSpeed = boosting ? 168 : 95;
    if (this.vel.length() > maxSpeed) {
      this.vel.setLength(maxSpeed);
    }

    const targetRoll = -strafeInput * 0.42;
    this.roll = THREE.MathUtils.lerp(this.roll, targetRoll, Math.min(1, dt * 8));

    this.inGravityField = false;
    this.thermalHazard = false;

    for (let i = 0; i < world.planets.length; i++) {
      const p = world.planets[i];
      const toPlanet = p.pos.clone().sub(this.pos);
      const dist = toPlanet.length();

      if (dist < p.gravityRadius && dist > 0.001) {
        this.inGravityField = true;
        const pullStrength = (1 - dist / p.gravityRadius) * 26;
        this.vel.addScaledVector(toPlanet.normalize(), pullStrength * dt);
      }

      if (dist < p.dangerDist) {
        this.thermalHazard = true;
        this.applyDamage(14 * dt);
        if (callbacks.onThermalDamage) callbacks.onThermalDamage(p);
      }

      if (dist < p.collisionDist) {
        const pushOut = this.pos.clone().sub(p.pos).normalize();
        this.pos.copy(p.pos).addScaledVector(pushOut, p.collisionDist + 1.2);
        this.vel.reflect(pushOut).multiplyScalar(0.45);
        if (this.hitCooldown <= 0) {
          this.hitCooldown = 0.45;
          this.applyDamage(24);
          if (callbacks.onCollision) callbacks.onCollision();
        }
      }
    }

    this.pos.addScaledVector(this.vel, dt);

    for (let i = 0; i < world.asteroids.length; i++) {
      const a = world.asteroids[i];
      if (!a.active) continue;
      const hitDist = a.scale + 3.4;
      if (this.pos.distanceToSquared(a.pos) < hitDist * hitDist) {
        const push = this.pos.clone().sub(a.pos).normalize();
        this.pos.addScaledVector(push, 2.5);
        this.vel.addScaledVector(push, 32);
        if (this.hitCooldown <= 0) {
          this.hitCooldown = 0.4;
          this.applyDamage(16);
          world.damageAsteroid(i, 2, callbacks.onAsteroidDestroyed);
          if (callbacks.onCollision) callbacks.onCollision();
        }
      }
    }

    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const l = this.lasers[i];
      l.life -= dt;
      l.pos.addScaledVector(l.dir, 260 * dt);
      l.mesh.position.copy(l.pos);

      let hit = false;
      for (let j = 0; j < world.asteroids.length; j++) {
        const a = world.asteroids[j];
        if (!a.active) continue;
        const r = a.scale + 2.2;
        if (l.pos.distanceToSquared(a.pos) <= r * r) {
          hit = true;
          world.damageAsteroid(j, 1, callbacks.onAsteroidDestroyed);
          break;
        }
      }

      if (hit || l.life <= 0) {
        this.scene.remove(l.mesh);
        this.lasers.splice(i, 1);
      }
    }

    if (this.fuel <= 0.01) {
      this.zeroFuelTimer += dt;
    } else {
      this.zeroFuelTimer = 0;
    }

    this.syncTransform(dt, boosting);

    const upOffset = new THREE.Vector3(0, 4.6, 0);
    const desiredCamPos = this.pos
      .clone()
      .addScaledVector(forward, -16.5)
      .add(upOffset);
    this.camera.position.lerp(desiredCamPos, Math.min(1, dt * 11));

    const lookTarget = this.pos.clone().addScaledVector(forward, 26);
    this.camera.lookAt(lookTarget);

    const targetFov = boosting ? 73 : 62;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 7));
      this.camera.updateProjectionMatrix();
    }
  }
}
