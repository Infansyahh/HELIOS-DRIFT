import * as THREE from 'three';

export const PLANET_DEFS = [
  {
    id: 'ares',
    name: 'Ares-IV (Berbatu)',
    type: 'rocky',
    radius: 36,
    pos: new THREE.Vector3(-230, -14, 150),
    colors: ['#5c2418', '#a84424', '#d96f3c', '#e89b6c'],
    atmoColor: new THREE.Color(0xff7b47),
    roughness: 0.82
  },
  {
    id: 'gaia',
    name: 'Gaia-Prime (Samudra)',
    type: 'ocean',
    radius: 46,
    pos: new THREE.Vector3(270, 22, -90),
    colors: ['#0a3161', '#15659c', '#269b68', '#d6c496'],
    atmoColor: new THREE.Color(0x38bdf8),
    hasClouds: true,
    roughness: 0.45
  },
  {
    id: 'cryos',
    name: 'Cryos-9 (Es Kriogenik)',
    type: 'ice',
    radius: 40,
    pos: new THREE.Vector3(-490, 46, -340),
    colors: ['#1e4f78', '#4593bd', '#9ae8fc', '#f2fdff'],
    atmoColor: new THREE.Color(0x7ee8fa),
    roughness: 0.25
  },
  {
    id: 'kronos',
    name: 'Kronos-X (Raksasa Gas)',
    type: 'gas',
    radius: 78,
    pos: new THREE.Vector3(520, -32, -620),
    colors: ['#634324', '#ad7a46', '#e6be82', '#f5deb3'],
    atmoColor: new THREE.Color(0xf6c973),
    hasRing: true,
    roughness: 0.58
  },
  {
    id: 'pyros',
    name: 'Pyros-V (Vulkanik)',
    type: 'volcanic',
    radius: 44,
    pos: new THREE.Vector3(-90, 28, -900),
    colors: ['#2b2224', '#473638', '#6e473b', '#ff5500'],
    atmoColor: new THREE.Color(0xff4214),
    isVolcanic: true,
    roughness: 0.72
  }
];

function hash2D(x, y, seed) {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise(x, y, seed) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x, y, seed, octaves = 5) {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * valueNoise(x * freq, y * freq, seed + i * 19);
    freq *= 2.04;
    amp *= 0.5;
  }
  return val;
}

// High-detail procedural textures: Diffuse, Bump, Roughness, and Emissive (Lava)
function buildPlanetTextures(def, seed) {
  const w = 512;
  const h = 256;

  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = w;
  diffCanvas.height = h;
  const dCtx = diffCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bCtx = bumpCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rCtx = roughCanvas.getContext('2d');

  const emisCanvas = document.createElement('canvas');
  emisCanvas.width = w;
  emisCanvas.height = h;
  const eCtx = emisCanvas.getContext('2d');

  const imgDiff = dCtx.createImageData(w, h);
  const imgBump = bCtx.createImageData(w, h);
  const imgRough = rCtx.createImageData(w, h);
  const imgEmis = eCtx.createImageData(w, h);

  const palette = def.colors.map((c) => new THREE.Color(c));

  // Pre-generate deterministic craters for rocky/ice/volcanic planets
  const craters = [];
  if (def.type !== 'gas' && def.type !== 'ocean') {
    for (let i = 0; i < 28; i++) {
      craters.push({
        cx: hash2D(i, 1, seed) * 0.84 + 0.08,
        cy: hash2D(i, 2, seed) * 0.72 + 0.14,
        r: 0.018 + hash2D(i, 3, seed) * 0.045
      });
    }
  }

  for (let y = 0; y < h; y++) {
    const v = y / h;
    const pole = Math.abs(v - 0.5) * 2;

    for (let x = 0; x < w; x++) {
      // Seamless horizontal tiling via Periodic wrap mixing
      const u = x / w;
      const angle = u * Math.PI * 2;
      const nx = Math.cos(angle) * 1.4 + 2.0;
      const nz = Math.sin(angle) * 1.4 + 2.0;
      const ny = v * 3.2;

      // Domain warp for realistic organic geological swirls
      const warpX = fbm(nx * 2.2, ny * 2.2 + nz, seed + 5, 3) * 0.55;
      const warpY = fbm(nz * 2.2, ny * 2.2 + nx, seed + 17, 3) * 0.55;
      let n = fbm((nx + warpX) * 2.6, (ny + warpY) * 2.6, seed, 5);
      let detail = fbm(nx * 9.5, ny * 9.5, seed + 41, 3);

      let col = new THREE.Color();
      let bumpH = n;
      let roughVal = def.roughness;
      let emisR = 0;
      let emisG = 0;
      let emisB = 0;

      if (def.type === 'gas') {
        // Banded zonal gas giant streams + Great Oval Storm
        const bands = Math.sin((v * 18.0) + warpX * 5.2 + detail * 0.9);
        const fineBands = Math.cos((v * 42.0) + warpY * 6.0) * 0.25;
        n = Math.max(0, Math.min(0.999, 0.5 + 0.38 * bands + fineBands));

        // Great Storm Vortex at (u=0.62, v=0.64)
        const sdx = (u - 0.62) * 3.8;
        const sdy = (v - 0.64) * 7.2;
        const stormDist = Math.sqrt(sdx * sdx + sdy * sdy);
        if (stormDist < 0.45) {
          const swirl = (1 - stormDist / 0.45);
          n = Math.min(0.999, n + swirl * 0.35);
        }

        const scaled = n * (palette.length - 1);
        const idx = Math.floor(scaled);
        col.copy(palette[idx]).lerp(palette[Math.min(idx + 1, palette.length - 1)], scaled - idx);
        bumpH = 0.45 + 0.25 * n;
      } else if (def.type === 'ocean') {
        // Sharp coastline threshold between ocean (< 0.49) and continents (>= 0.49)
        if (n < 0.47) {
          const depth = n / 0.47;
          col.copy(palette[0]).lerp(palette[1], Math.pow(depth, 1.3));
          // Turquoise coastal shelf
          if (depth > 0.86) {
            col.lerp(new THREE.Color(0x28b5b5), (depth - 0.86) * 5.0);
          }
          bumpH = 0.2;
          roughVal = 0.16; // Shiny specular ocean water
        } else {
          const landH = Math.min(1, (n - 0.47) / 0.45);
          if (landH < 0.12) {
            // Coastal sandy beach
            col.setHex(0xdcc99e).lerp(palette[2], landH / 0.12);
          } else if (landH < 0.62) {
            // Forest & plains
            col.copy(palette[2]).lerp(palette[3], (landH - 0.12) / 0.5);
          } else {
            // High mountain ridges & snow peaks
            col.copy(palette[3]).lerp(new THREE.Color(0xf4f9fc), (landH - 0.62) / 0.38);
          }
          bumpH = 0.35 + landH * 0.65;
          roughVal = 0.78;
        }
        // Polar ice caps
        if (pole > 0.8 + (detail - 0.5) * 0.08) {
          col.lerp(new THREE.Color(0xf2faff), Math.min(1, (pole - 0.78) * 5));
          roughVal = 0.35;
          bumpH = 0.55;
        }
      } else if (def.type === 'ice') {
        // Cryogenic ice sheets + deep tectonic ridge cracks
        const crackSignal = Math.abs(fbm(nx * 5.5 + warpX, ny * 5.5 + warpY, seed + 77, 4) - 0.5);
        const isCrack = crackSignal < 0.032;
        const scaled = Math.max(0, Math.min(0.999, n)) * (palette.length - 1);
        const idx = Math.floor(scaled);
        col.copy(palette[idx]).lerp(palette[Math.min(idx + 1, palette.length - 1)], scaled - idx);

        if (isCrack) {
          const depth = 1 - crackSignal / 0.032;
          col.lerp(new THREE.Color(0x0b2847), depth * 0.85);
          bumpH = Math.max(0, bumpH - depth * 0.4);
          roughVal = 0.55;
        } else {
          roughVal = 0.2 + detail * 0.15;
        }
      } else if (def.type === 'volcanic') {
        // Dark basalt plates with glowing magma fissures
        const ridge = Math.abs(fbm(nx * 4.8 + warpX, ny * 4.8 + warpY, seed + 93, 4) - 0.5);
        const rockTone = 0.14 + detail * 0.18 + n * 0.15;
        col.setRGB(rockTone * 1.15, rockTone * 0.92, rockTone * 0.88);
        bumpH = 0.3 + n * 0.5 + detail * 0.2;
        roughVal = 0.82;

        if (ridge < 0.042) {
          const heat = 1 - ridge / 0.042;
          const lavaCol = new THREE.Color(0xff2a00).lerp(new THREE.Color(0xffe066), Math.pow(heat, 1.7));
          col.copy(lavaCol);
          emisR = Math.round(lavaCol.r * 255 * heat);
          emisG = Math.round(lavaCol.g * 255 * heat);
          emisB = Math.round(lavaCol.b * 255 * heat);
          bumpH = 0.1;
          roughVal = 0.25;
        }
      } else {
        // Rocky Mars-like terrain with canyons and dust highlands
        const canyon = Math.pow(Math.max(0, Math.min(0.999, n * 0.78 + detail * 0.22)), 1.1);
        const scaled = canyon * (palette.length - 1);
        const idx = Math.floor(scaled);
        col.copy(palette[idx]).lerp(palette[Math.min(idx + 1, palette.length - 1)], scaled - idx);
        bumpH = canyon;
        if (pole > 0.86 + (detail - 0.5) * 0.06) {
          col.lerp(new THREE.Color(0xf0e6dc), Math.min(1, (pole - 0.85) * 6));
        }
      }

      // Stamp circular craters on rocky / ice / volcanic worlds
      for (let c = 0; c < craters.length; c++) {
        const cr = craters[c];
        const dx = (u - cr.cx) * 2.0;
        const dy = v - cr.cy;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < cr.r * 1.35) {
          const normD = d / cr.r;
          if (normD < 0.82) {
            // Depressed crater bowl
            const bowl = 1 - (normD / 0.82) * (normD / 0.82);
            bumpH = Math.max(0, bumpH - bowl * 0.28);
            col.multiplyScalar(1 - bowl * 0.22);
          } else if (normD <= 1.25) {
            // Elevated bright crater rim
            const rim = 1 - Math.abs(normD - 1.0) / 0.25;
            bumpH = Math.min(1, bumpH + rim * 0.22);
            col.multiplyScalar(1 + rim * 0.18);
          }
        }
      }

      const pIdx = (y * w + x) * 4;
      imgDiff.data[pIdx] = Math.max(0, Math.min(255, Math.round(col.r * 255)));
      imgDiff.data[pIdx + 1] = Math.max(0, Math.min(255, Math.round(col.g * 255)));
      imgDiff.data[pIdx + 2] = Math.max(0, Math.min(255, Math.round(col.b * 255)));
      imgDiff.data[pIdx + 3] = 255;

      const bVal = Math.max(0, Math.min(255, Math.round(bumpH * 255)));
      imgBump.data[pIdx] = bVal;
      imgBump.data[pIdx + 1] = bVal;
      imgBump.data[pIdx + 2] = bVal;
      imgBump.data[pIdx + 3] = 255;

      const rVal = Math.max(0, Math.min(255, Math.round(roughVal * 255)));
      imgRough.data[pIdx] = rVal;
      imgRough.data[pIdx + 1] = rVal;
      imgRough.data[pIdx + 2] = rVal;
      imgRough.data[pIdx + 3] = 255;

      imgEmis.data[pIdx] = emisR;
      imgEmis.data[pIdx + 1] = emisG;
      imgEmis.data[pIdx + 2] = emisB;
      imgEmis.data[pIdx + 3] = 255;
    }
  }

  dCtx.putImageData(imgDiff, 0, 0);
  bCtx.putImageData(imgBump, 0, 0);
  rCtx.putImageData(imgRough, 0, 0);
  eCtx.putImageData(imgEmis, 0, 0);

  const map = new THREE.CanvasTexture(diffCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.needsUpdate = true;

  const emissiveMap = new THREE.CanvasTexture(emisCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.needsUpdate = true;

  return { map, bumpMap, roughnessMap, emissiveMap };
}

function buildCloudTexture(seed) {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const angle = u * Math.PI * 2;
      const nx = Math.cos(angle) * 1.6 + 3.0;
      const nz = Math.sin(angle) * 1.6 + 3.0;
      const ny = v * 3.5;

      const swirl = fbm(nx * 2.5, ny * 2.5 + nz, seed + 101, 3) * 0.6;
      const n = fbm((nx + swirl) * 3.2, (ny + swirl) * 3.2, seed + 202, 4);
      const alpha = Math.max(0, Math.min(1, (n - 0.46) * 3.1));

      const pIdx = (y * w + x) * 4;
      img.data[pIdx] = 248;
      img.data[pIdx + 1] = 252;
      img.data[pIdx + 2] = 255;
      img.data[pIdx + 3] = Math.round(alpha * 235);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function buildSaturnRingTexture() {
  const w = 256;
  const h = 32;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  for (let x = 0; x < w; x++) {
    const t = x / w; // 0 = inner edge, 1 = outer edge
    const env = Math.sin(t * Math.PI);
    // Cassini gap around t = 0.62..0.68
    const cassiniGap = (t > 0.61 && t < 0.68) ? 0.12 : 1.0;
    const innerGap = (t > 0.28 && t < 0.31) ? 0.25 : 1.0;
    const fineWaves = 0.65 + 0.35 * Math.sin(t * 95) * Math.cos(t * 43);
    const alpha = Math.max(0, Math.min(0.88, env * fineWaves * cassiniGap * innerGap));

    const r = Math.round(215 + 30 * Math.sin(t * 25));
    const g = Math.round(182 + 25 * Math.sin(t * 25));
    const b = Math.round(135 + 20 * Math.cos(t * 18));

    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
    ctx.fillRect(x, 0, 1, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createFresnelMaterial(color) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: color }
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float rim = 1.0 - max(0.0, dot(vNormal, vViewDir));
        float fresnel = pow(rim, 3.2);
        gl_FragColor = vec4(uColor * fresnel * 1.35, fresnel * 0.68);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    depthWrite: false
  });
}

export class SolarWorld {
  constructor(scene) {
    this.scene = scene;
    this.planets = [];
    this.asteroids = [];
    this.orbs = [];
    this.dummy = new THREE.Object3D();

    this.createLightsAndSun();
    this.createStarfield();
    this.createPlanets();
    this.createAsteroidBelt();
  }

  createLightsAndSun() {
    // Rich hemisphere fill light so planet night-sides and ship shadows show full surface texture
    const hemiLight = new THREE.HemisphereLight(0xb8dcff, 0x2a3b5c, 1.35);
    this.scene.add(hemiLight);

    const ambient = new THREE.AmbientLight(0x3a4f7a, 0.9);
    this.scene.add(ambient);

    // Position the Sun behind-right-above the player's starting view (+Z, +X, +Y)
    // so camera-facing sides of all 5 planets and the spaceship are brightly illuminated!
    this.sunPos = new THREE.Vector3(640, 340, 520);
    const sunLight = new THREE.DirectionalLight(0xfff6e5, 3.4);
    sunLight.position.copy(this.sunPos);
    this.scene.add(sunLight);

    // Subtle secondary rim directional light from opposite galactic nebula
    const rimLight = new THREE.DirectionalLight(0x5b9bd5, 1.1);
    rimLight.position.set(-500, -180, -600);
    this.scene.add(rimLight);

    const sunGeo = new THREE.SphereGeometry(92, 36, 36);
    const sunMat = new THREE.MeshBasicMaterial({ color: 0xffe299 });
    this.sunMesh = new THREE.Mesh(sunGeo, sunMat);
    this.sunMesh.position.copy(this.sunPos);
    this.scene.add(this.sunMesh);

    const coronaMat = createFresnelMaterial(new THREE.Color(0xff9429));
    const coronaMesh = new THREE.Mesh(new THREE.SphereGeometry(118, 36, 36), coronaMat);
    this.sunMesh.add(coronaMesh);
  }

  createStarfield() {
    const count = 3400;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const starTints = [
      new THREE.Color(0xffffff),
      new THREE.Color(0xbad8ff),
      new THREE.Color(0xffe7ba),
      new THREE.Color(0x9be2ff)
    ];

    for (let i = 0; i < count; i++) {
      const r = 1350 + Math.random() * 1400;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = r * Math.cos(phi);

      const c = starTints[i % starTints.length];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 2.6,
      vertexColors: true,
      transparent: true,
      opacity: 0.92
    });
    this.starfield = new THREE.Points(geo, mat);
    this.scene.add(this.starfield);
  }

  createPlanets() {
    PLANET_DEFS.forEach((def, idx) => {
      const { map, bumpMap, roughnessMap, emissiveMap } = buildPlanetTextures(def, idx + 11);
      const geo = new THREE.SphereGeometry(def.radius, 64, 48);
      const matOpts = {
        map,
        bumpMap,
        bumpScale: 0.45,
        roughnessMap,
        roughness: 1.0,
        metalness: def.type === 'ice' ? 0.12 : 0.04
      };
      if (def.isVolcanic) {
        matOpts.emissive = new THREE.Color(0xffffff);
        matOpts.emissiveMap = emissiveMap;
        matOpts.emissiveIntensity = 1.65;
      }

      const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial(matOpts));
      mesh.position.copy(def.pos);
      this.scene.add(mesh);

      // FrontSide Fresnel atmosphere halo around planet limb
      const atmoGeo = new THREE.SphereGeometry(def.radius * 1.055, 48, 36);
      const atmoMesh = new THREE.Mesh(atmoGeo, createFresnelMaterial(def.atmoColor));
      mesh.add(atmoMesh);

      // Dedicated transparent swirling cloud layer for Gaia-Prime
      let clouds = null;
      if (def.hasClouds) {
        const cloudTex = buildCloudTexture(idx + 55);
        const cloudGeo = new THREE.SphereGeometry(def.radius * 1.02, 48, 36);
        const cloudMat = new THREE.MeshStandardMaterial({
          map: cloudTex,
          transparent: true,
          opacity: 0.88,
          roughness: 0.9,
          metalness: 0.0,
          depthWrite: false
        });
        clouds = new THREE.Mesh(cloudGeo, cloudMat);
        mesh.add(clouds);
      }

      // Radial UV-mapped concentric rings for Kronos-X
      if (def.hasRing) {
        const innerR = def.radius * 1.32;
        const outerR = def.radius * 2.25;
        const ringGeo = new THREE.RingGeometry(innerR, outerR, 96, 1);
        const pos = ringGeo.attributes.position;
        const uv = ringGeo.attributes.uv;
        const v3 = new THREE.Vector3();
        for (let i = 0; i < pos.count; i++) {
          v3.fromBufferAttribute(pos, i);
          const radiusNorm = (v3.length() - innerR) / (outerR - innerR);
          uv.setXY(i, Math.max(0, Math.min(1, radiusNorm)), 0.5);
        }
        const ringTex = buildSaturnRingTexture();
        const ringMat = new THREE.MeshStandardMaterial({
          map: ringTex,
          side: THREE.DoubleSide,
          transparent: true,
          roughness: 0.65,
          metalness: 0.05,
          depthWrite: false
        });
        const ringMesh = new THREE.Mesh(ringGeo, ringMat);
        ringMesh.rotation.x = Math.PI * 0.42;
        ringMesh.rotation.y = 0.22;
        mesh.add(ringMesh);
      }

      // Safe orbital scan zone indicator ring
      const scanRadius = def.radius * 1.85;
      const orbitGeo = new THREE.TorusGeometry(scanRadius, 0.55, 10, 72);
      const orbitMat = new THREE.MeshBasicMaterial({
        color: 0x48dbfb,
        transparent: true,
        opacity: 0.5
      });
      const orbitRing = new THREE.Mesh(orbitGeo, orbitMat);
      orbitRing.rotation.x = Math.PI * 0.5;
      mesh.add(orbitRing);

      this.planets.push({
        id: def.id,
        name: def.name,
        type: def.type,
        radius: def.radius,
        pos: def.pos.clone(),
        mesh,
        clouds,
        orbitRing,
        orbitMat,
        collisionDist: def.radius * 1.05,
        dangerDist: def.radius * 1.32,
        scanMinDist: def.radius * 1.35,
        scanMaxDist: def.radius * 2.65,
        gravityRadius: def.radius * 5.0,
        scanProgress: 0,
        scanned: false
      });
    });
  }

  createAsteroidBelt() {
    const count = 220;
    const baseGeo = new THREE.IcosahedronGeometry(1, 2);
    const posAttr = baseGeo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vy = posAttr.getY(i);
      const vz = posAttr.getZ(i);
      const jitter = 0.8 + 0.34 * Math.sin(vx * 6 + vy * 9 + vz * 11);
      posAttr.setXYZ(i, vx * jitter, vy * jitter, vz * jitter);
    }
    baseGeo.computeVertexNormals();

    // Procedural rocky asteroid texture so asteroids also have cratered detail
    const astTex = buildPlanetTextures(
      { type: 'rocky', colors: ['#3d444d', '#636d7a', '#8c96a3', '#adb7c4'], roughness: 0.9 },
      99
    );

    const mat = new THREE.MeshStandardMaterial({
      map: astTex.map,
      bumpMap: astTex.bumpMap,
      bumpScale: 0.35,
      roughness: 0.88,
      metalness: 0.12
    });

    this.asteroidMesh = new THREE.InstancedMesh(baseGeo, mat, count);
    this.asteroidMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.asteroidMesh);

    for (let i = 0; i < count; i++) {
      const pRef = PLANET_DEFS[i % PLANET_DEFS.length].pos;
      const angle = (i / count) * Math.PI * 10 + Math.random();
      const spread = 95 + Math.random() * 210;
      const pos = new THREE.Vector3(
        pRef.x + Math.cos(angle) * spread,
        pRef.y + (Math.random() - 0.5) * 140,
        pRef.z + Math.sin(angle) * spread
      );

      if (pos.distanceTo(new THREE.Vector3(0, 20, 340)) < 90) {
        pos.z -= 160;
      }

      const scale = 2.6 + Math.random() * 5.4;
      this.asteroids.push({
        index: i,
        pos,
        rot: new THREE.Euler(Math.random() * 3, Math.random() * 3, 0),
        rotSpeed: new THREE.Vector3(
          (Math.random() - 0.5) * 1.2,
          (Math.random() - 0.5) * 1.2,
          0
        ),
        scale,
        hp: 2,
        active: true,
        respawnTimer: 0
      });
    }
    this.syncAsteroids(0);
  }

  syncAsteroids(dt) {
    for (let i = 0; i < this.asteroids.length; i++) {
      const a = this.asteroids[i];
      if (!a.active) {
        a.respawnTimer -= dt;
        if (a.respawnTimer <= 0) {
          a.active = true;
          a.hp = 2;
        }
      }
      if (a.active) {
        a.rot.x += a.rotSpeed.x * dt;
        a.rot.y += a.rotSpeed.y * dt;
        this.dummy.position.copy(a.pos);
        this.dummy.rotation.copy(a.rot);
        this.dummy.scale.setScalar(a.scale);
      } else {
        this.dummy.position.set(0, -99999, 0);
        this.dummy.scale.setScalar(0.0001);
      }
      this.dummy.updateMatrix();
      this.asteroidMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.asteroidMesh.instanceMatrix.needsUpdate = true;
  }

  damageAsteroid(index, amount, onDestroyed) {
    const a = this.asteroids[index];
    if (!a || !a.active) return false;
    a.hp -= amount;
    if (a.hp <= 0) {
      a.active = false;
      a.respawnTimer = 20;
      this.spawnOrb(a.pos.clone());
      if (onDestroyed) onDestroyed(a.pos);
      return true;
    }
    return false;
  }

  spawnOrb(position) {
    const geo = new THREE.OctahedronGeometry(2.6, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0x1dd1a1 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(position);
    this.scene.add(mesh);
    this.orbs.push({ mesh, pos: position.clone(), life: 28 });
  }

  reset() {
    this.planets.forEach((p) => {
      p.scanProgress = 0;
      p.scanned = false;
      p.orbitMat.color.setHex(0x48dbfb);
      p.orbitMat.opacity = 0.5;
    });
    this.asteroids.forEach((a) => {
      a.active = true;
      a.hp = 2;
      a.respawnTimer = 0;
    });
    this.orbs.forEach((o) => this.scene.remove(o.mesh));
    this.orbs.length = 0;
    this.syncAsteroids(0);
  }

  update(dt, shipPos, onOrbCollected) {
    this.planets.forEach((p, idx) => {
      p.mesh.rotation.y += (0.045 + idx * 0.01) * dt;
      if (p.clouds) p.clouds.rotation.y += 0.062 * dt;
      p.orbitRing.rotation.z += 0.35 * dt;
    });

    this.syncAsteroids(dt);

    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const orb = this.orbs[i];
      orb.life -= dt;
      orb.mesh.rotation.y += 2.6 * dt;
      orb.mesh.rotation.x += 1.4 * dt;

      const dist = orb.pos.distanceTo(shipPos);
      if (dist < 68) {
        const pullDir = shipPos.clone().sub(orb.pos).normalize();
        orb.pos.addScaledVector(pullDir, 68 * dt);
        orb.mesh.position.copy(orb.pos);
      }

      if (dist < 9.5) {
        this.scene.remove(orb.mesh);
        this.orbs.splice(i, 1);
        if (onOrbCollected) onOrbCollected();
        continue;
      }

      if (orb.life <= 0) {
        this.scene.remove(orb.mesh);
        this.orbs.splice(i, 1);
      }
    }
  }
}
