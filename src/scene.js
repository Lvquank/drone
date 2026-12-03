import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { getSceneryObstacles, getTerrainHeight } from './courses.js';

const TAU = Math.PI * 2;
const Y = new THREE.Vector3(0, 1, 0);
const CAMERA_FOV = { follow: 50, fpv: 61, ground: 50 };
const horizonColor = new THREE.Color('#b8d4e8');
const unitBox = new THREE.BoxGeometry(1, 1, 1);
const unitCylinder = new THREE.CylinderGeometry(1, 1, 1, 14);

function randomGenerator(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

const surface = (color, options) => new THREE.MeshStandardMaterial({ color, roughness: 0.82, ...options });
const paint = (color, options) => new THREE.MeshBasicMaterial({ color, ...options });

function mesh(parent, geometry, material, position, scale) {
  const piece = new THREE.Mesh(geometry, material);
  piece.position.set(...position);
  if (scale) piece.scale.set(...scale);
  parent.add(piece);
  return piece;
}

function box(parent, material, position, scale) {
  return mesh(parent, unitBox, material, position, scale);
}

function cylinder(parent, material, position, radius, height) {
  return mesh(parent, unitCylinder, material, position, [radius, height, radius]);
}

function beam(parent, material, from, to, radius) {
  const start = new THREE.Vector3(...from);
  const vector = new THREE.Vector3(...to).sub(start);
  const part = cylinder(parent, material, start.addScaledVector(vector, 0.5).toArray(), radius, vector.length());
  part.quaternion.setFromUnitVectors(Y, vector.normalize());
  return part;
}

function texture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d', { alpha: true }));
  const result = new THREE.CanvasTexture(canvas);
  result.colorSpace = THREE.SRGBColorSpace;
  result.anisotropy = 4;
  return result;
}

function grassTexture() {
  const random = randomGenerator(52);
  const result = texture(256, 256, (ctx) => {
    ctx.fillStyle = '#aebf96';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 9500; i += 1) {
      const shade = 132 + Math.floor(random() * 76);
      ctx.fillStyle = `rgba(${shade},${shade + 10},${shade - 14},.30)`;
      ctx.fillRect(random() * 256, random() * 256, 1 + random() * 2, 1 + random() * 5);
    }
  });
  result.wrapS = result.wrapT = THREE.RepeatWrapping;
  result.repeat.set(64, 64);
  return result;
}

function cloudTexture() {
  const random = randomGenerator(133);
  const grids = [5, 10, 20, 40, 80].map((size) => ({
    size,
    values: Float32Array.from({ length: size * size }, random),
  }));
  const size = 192;
  const result = texture(size, size, (ctx) => {
    const pixels = ctx.createImageData(size, size);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        let noise = 0;
        let strength = 0.56;
        for (const grid of grids) {
          const gx = x * grid.size / size;
          const gy = y * grid.size / size;
          const ix = Math.floor(gx);
          const iy = Math.floor(gy);
          const nx = (ix + 1) % grid.size;
          const ny = (iy + 1) % grid.size;
          const mixX = THREE.MathUtils.smoothstep(gx - ix, 0, 1);
          const mixY = THREE.MathUtils.smoothstep(gy - iy, 0, 1);
          const rowA = THREE.MathUtils.lerp(grid.values[iy * grid.size + ix], grid.values[iy * grid.size + nx], mixX);
          const rowB = THREE.MathUtils.lerp(grid.values[ny * grid.size + ix], grid.values[ny * grid.size + nx], mixX);
          noise += THREE.MathUtils.lerp(rowA, rowB, mixY) * strength;
          strength *= 0.49;
        }
        const brightness = Math.round(THREE.MathUtils.smoothstep(noise, 0.5, 0.8) * 255);
        const pixel = (y * size + x) * 4;
        pixels.data.set([brightness, brightness, brightness, 255], pixel);
      }
    }
    ctx.putImageData(pixels, 0, 0);
  });
  result.colorSpace = THREE.NoColorSpace;
  result.wrapS = result.wrapT = THREE.RepeatWrapping;
  return result;
}

const ENVIRONMENT_PRESETS = {
  day: {
    horizon: '#b8d4e8',
    overhead: '#2a75c7',
    lightCloud: '#f1f5f9',
    darkCloud: '#adc8de',
    sunTint: [0.13, 0.103, 0.07],
    hemiSky: '#dceefa',
    hemiGround: '#7da068',
    hemiInt: 1.85,
    sunColor: '#ffefd4',
    sunInt: 2.35,
    sunPos: [-34, 33, 24],
    rimColor: '#b8dbf5',
    rimInt: 0.45,
    exposure: 1.02,
    stars: false,
    headlight: false,
    trailColor: '#fbbf24',
  },
  sunset: {
    horizon: '#eba87d',
    overhead: '#3b4f7d',
    lightCloud: '#ffe2c6',
    darkCloud: '#8e6b7c',
    sunTint: [0.34, 0.16, 0.06],
    hemiSky: '#ffd3b6',
    hemiGround: '#59634b',
    hemiInt: 1.45,
    sunColor: '#ff9d5c',
    sunInt: 2.6,
    sunPos: [-54, 12, 36],
    rimColor: '#98a6d9',
    rimInt: 0.62,
    exposure: 1.05,
    stars: false,
    headlight: false,
    trailColor: '#38bdf8',
  },
  night: {
    horizon: '#182b44',
    overhead: '#08111f',
    lightCloud: '#2d4766',
    darkCloud: '#152438',
    sunTint: [0.02, 0.04, 0.09],
    hemiSky: '#43648c',
    hemiGround: '#1a2822',
    hemiInt: 0.85,
    sunColor: '#9ec5ff',
    sunInt: 0.95,
    sunPos: [28, 36, -24],
    rimColor: '#38bdf8',
    rimInt: 0.42,
    exposure: 1.15,
    stars: true,
    headlight: true,
    trailColor: '#38bdf8',
  },
};

function addSky(scene) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      horizon: { value: new THREE.Color(ENVIRONMENT_PRESETS.day.horizon) },
      overhead: { value: new THREE.Color(ENVIRONMENT_PRESETS.day.overhead) },
      lightCloud: { value: new THREE.Color(ENVIRONMENT_PRESETS.day.lightCloud) },
      darkCloud: { value: new THREE.Color(ENVIRONMENT_PRESETS.day.darkCloud) },
      sunTint: { value: new THREE.Vector3(...ENVIRONMENT_PRESETS.day.sunTint) },
      clouds: { value: cloudTexture() },
    },
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vWorld;
      uniform vec3 horizon;
      uniform vec3 overhead;
      uniform vec3 lightCloud;
      uniform vec3 darkCloud;
      uniform vec3 sunTint;
      uniform sampler2D clouds;
      void main() {
        vec3 direction = normalize(vWorld - cameraPosition);
        float elevation = max(direction.y, 0.0);
        vec3 sky = mix(horizon, overhead, smoothstep(-0.08, 0.48, elevation));
        vec2 uv = direction.xz / (0.22 + elevation) * 0.29 + vec2(0.34, 0.18);
        float density = texture2D(clouds, uv).r;
        float lit = texture2D(clouds, uv + vec2(-0.015, 0.015)).r;
        float amount = smoothstep(0.08, 0.66, density) * smoothstep(0.006, 0.19, elevation);
        float sunlight = pow(max(dot(direction, normalize(vec3(-0.74, 0.32, 0.58))), 0.0), 6.0);
        vec3 cloud = mix(darkCloud, lightCloud, clamp(0.58 + (density - lit) * 2.5 + sunlight * 0.35, 0.0, 1.0));
        gl_FragColor = vec4(mix(sky, cloud, amount * 0.91) + sunlight * sunTint, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const sky = mesh(scene, new THREE.SphereGeometry(560, 32, 16), material, [0, 0, 0]);
  sky.renderOrder = -100;

  // Starfield dome visible in night environment
  const starRng = randomGenerator(777);
  const starPositions = [];
  for (let i = 0; i < 420; i += 1) {
    const theta = starRng() * TAU;
    const phi = Math.acos(0.15 + starRng() * 0.85);
    const r = 510;
    starPositions.push(r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: '#e2f1ff', size: 2.2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.9 }));
  stars.visible = false;
  stars.renderOrder = -99;
  scene.add(stars);
  return { skyUniforms: material.uniforms, stars };
}

function mountainBand(parent, radius, high, lowColor, highColor, seed) {
  const random = randomGenerator(seed);
  const base = new THREE.Color(lowColor);
  const ridge = new THREE.Color(highColor);
  const positions = [];
  const colors = [];
  const triangles = [];
  const segments = 190;
  const layers = 6;
  for (let i = 0; i < segments; i += 1) {
    const angle = i / segments * TAU;
    const profile = .48 + Math.sin(angle * 5 + seed) * .19 + Math.sin(angle * 11 + 3) * .09
      + Math.sin(angle * 17 + seed) * .075 + Math.cos(angle * 31) * .024;
    const peak = high * (profile + random() * .07);
    const distance = radius + Math.sin(angle * 7 + seed) * 12 + Math.sin(angle * 17) * 3;
    for (let j = 0; j < layers; j += 1) {
      const level = j / (layers - 1);
      const r = radius * .65 + (distance - radius * .65) * level;
      const details = Math.sin(angle * 34 + j * .43) * .08 + (random() - .5) * .09;
      const altitude = -3 + peak * (level ** .89 + details * Math.sin(level * Math.PI));
      positions.push(Math.cos(angle) * r, altitude, Math.sin(angle) * r);
      const color = base.clone().lerp(ridge, (level ** 1.1) * (.77 + random() * .23));
      colors.push(color.r, color.g, color.b);
      if (j < layers - 1) {
        const next = (i + 1) % segments * layers + j;
        const k = i * layers + j;
        triangles.push(k, next, k + 1, next, next + 1, k + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  mesh(parent, geometry, surface('#ffffff', { vertexColors: true, flatShading: true, side: THREE.DoubleSide }), [0, 0, 0]);
}

function instances(parent, geometry, material, points) {
  if (!points.length) return;
  const field = new THREE.InstancedMesh(geometry, material, points.length);
  const transform = new THREE.Object3D();
  points.forEach(({ x, y, z, sx, sy, sz, yaw = 0, color }, index) => {
    transform.position.set(x, y, z);
    transform.scale.set(sx, sy, sz);
    transform.rotation.y = yaw;
    transform.updateMatrix();
    field.setMatrixAt(index, transform.matrix);
    if (color) field.setColorAt(index, color);
  });
  parent.add(field);
}

function landscape(parent, course, grass, shadowTexture) {
  const random = randomGenerator(276);
  const terrain = new THREE.PlaneGeometry(440, 440, 160, 160).rotateX(-Math.PI / 2);
  const positions = terrain.attributes.position;
  const colors = [];
  const dark = new THREE.Color('#3e7841');
  const bright = new THREE.Color('#78ad58');
  const tint = new THREE.Color();
  for (let i = 0; i < positions.count; i += 1) {
    const x = positions.getX(i);
    const z = positions.getZ(i);
    positions.setY(i, getTerrainHeight(x, z, course));
    const waves = Math.sin(x * 0.17 + Math.sin(z * 0.12)) * Math.cos(z * 0.16);
    const band = Math.sin(x * 1.45 + z * 0.12) * 0.06;
    tint.copy(dark).lerp(bright, 0.58 + waves * 0.19 + band + random() * .07);
    colors.push(tint.r, tint.g, tint.b);
  }
  terrain.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  terrain.computeVertexNormals();
  mesh(parent, terrain, surface('#ffffff', { vertexColors: true, map: grass }), [0, -0.018, 0]);
  mountainBand(parent, 305, 72, '#8cb1cc', '#bed8ea', 87);
  mountainBand(parent, 220, 44, '#66929f', '#9bbbc2', 3);
  mountainBand(parent, 152, 22, '#477b59', '#77a473', 12);

  const { trees, stones } = getSceneryObstacles(course);
  const trunks = [];
  const lowBranches = [];
  const midBranches = [];
  const highBranches = [];
  const shadows = [];
  const canopyA = new THREE.Color('#27633e');
  const canopyB = new THREE.Color('#4f934f');
  for (const { x, y, z, width, height, yaw, mix } of trees) {
    const color = canopyA.clone().lerp(canopyB, mix);
    trunks.push({ x, y: y + height * 0.31, z, sx: width * 0.16, sy: height * 0.64, sz: width * 0.16 });
    lowBranches.push({ x, y: y + height * 0.42, z, sx: width, sy: height * 0.6, sz: width, yaw, color });
    midBranches.push({ x: x + width * 0.07, y: y + height * 0.62, z, sx: width * 0.78, sy: height * 0.57, sz: width * 0.78, yaw, color });
    highBranches.push({ x, y: y + height * 0.78, z, sx: width * 0.56, sy: height * 0.48, sz: width * 0.56, yaw, color });
    if (Math.abs(x) < 75 && Math.abs(z) < 75) {
      shadows.push({ x: x + width, y: y + 0.11, z: z - width * 0.45, sx: width * 4.7, sy: 1, sz: width * 1.6, yaw: .41 });
    }
  }
  instances(parent, unitCylinder, surface('#5a4937'), trunks);
  const conifer = new THREE.ConeGeometry(1, 1, 8, 1);
  instances(parent, conifer, surface('#f2f6e8', { flatShading: true }), lowBranches.concat(midBranches, highBranches));
  const shadePlane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  instances(parent, shadePlane, paint('#274030', { map: shadowTexture, transparent: true, opacity: .22, depthWrite: false }), shadows);

  const stoneInstances = stones.map(({ x, y, z, size, yaw }) => ({
    x, y: y + size * .23, z, sx: size * 1.6, sy: size * .55, sz: size, yaw,
  }));
  instances(parent, new THREE.DodecahedronGeometry(1), surface('#959b8e', { flatShading: true }), stoneInstances);

  const grassBlades = [];
  const grassClump = new THREE.BufferGeometry();
  grassClump.setAttribute('position', new THREE.Float32BufferAttribute([
    -.22, 0, -.10, -.09, 0, -.10, -.34, 1, -.13,
    -.09, 0, -.04, .05, 0, -.04, .07, .78, .12,
    .06, 0, -.08, .19, 0, -.08, .31, .65, -.12,
    -.12, 0, .04, .01, 0, .04, -.03, .70, .26,
  ], 3));
  grassClump.computeVertexNormals();
  for (let i = 0; i < 650; i += 1) {
    const x = (random() - .5) * 160;
    const z = (random() - .5) * 120;
    if (Math.abs(x) < course.width / 2 + 1.5 && Math.abs(z) < course.depth / 2 + 1.5) continue;
    const height = .12 + random() * .3;
    grassBlades.push({ x, y: getTerrainHeight(x, z, course), z, sx: height * 1.45, sy: height, sz: height, yaw: random() * TAU });
  }
  instances(parent, grassClump, surface('#6aa154', { side: THREE.DoubleSide }), grassBlades);
}

function makeDrone(parent) {
  const drone = new THREE.Group();
  const body = new THREE.Group();
  drone.add(body);
  parent.add(drone);
  const dark = surface('#181e22', { metalness: .47, roughness: .33 });
  const shell = surface('#394348', { metalness: .32, roughness: .38 });
  const rim = surface('#717d7b', { metalness: .48, roughness: .38 });
  const orange = surface('#ec791f', { metalness: .17, roughness: .38 });
  const rubber = surface('#161b1e');
  const glass = surface('#203b48', { metalness: .78, roughness: .2 });
  const warmLight = new THREE.MeshBasicMaterial({ color: '#ffae50', toneMapped: false });
  const statusLight = new THREE.MeshBasicMaterial({ color: '#bfff8b', toneMapped: false });
  const badge = texture(256, 96, (ctx) => {
    ctx.fillStyle = '#95a6a1';
    ctx.font = '700 51px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HERA', 128, 61);
    ctx.fillStyle = '#ea8b3a';
    ctx.fillRect(63, 74, 130, 5);
  });
  mesh(body, new RoundedBoxGeometry(.53, .23, 1.13, 3, .1), dark, [0, .39, 0]);
  mesh(body, new RoundedBoxGeometry(.61, .18, .95, 3, .08), shell, [0, .52, -.07]);
  mesh(body, new RoundedBoxGeometry(.42, .15, .54, 2, .06), dark, [0, .63, .05]);
  box(body, rim, [0, .435, .58], [.26, .11, .11]);
  const topBadge = mesh(body, new THREE.PlaneGeometry(.36, .14), paint('#ffffff', { map: badge, transparent: true }), [0, .707, .02]);
  topBadge.rotation.x = -Math.PI / 2;
  for (const side of [-1, 1]) {
    box(body, orange, [side * .273, .54, -.27], [.078, .035, .25]);
    box(body, rim, [side * .205, .59, .16], [.04, .027, .28]);
    box(body, statusLight, [side * .17, .45, .64], [.07, .024, .024]);
    for (let i = 0; i < 4; i += 1) {
      box(body, rubber, [side * .285, .49, -.14 + i * .085], [.048, .055, .036]);
    }
  }

  const gimbal = mesh(body, new RoundedBoxGeometry(.33, .23, .29, 2, .054), dark, [0, .23, -.51]);
  const lens = cylinder(gimbal, glass, [0, 0, -.16], .081, .052);
  lens.rotation.x = Math.PI / 2;
  const lensRim = mesh(gimbal, new THREE.TorusGeometry(.082, .013, 8, 20), rim, [0, 0, -.182]);
  lensRim.rotation.z = Math.PI / 4;
  const rotors = [];
  const blade = new THREE.Shape();
  blade.moveTo(0, -.038);
  blade.quadraticCurveTo(.38, -.09, .53, -.016);
  blade.quadraticCurveTo(.55, .037, .4, .05);
  blade.lineTo(0, .041);
  blade.closePath();
  const bladeGeometry = new THREE.ExtrudeGeometry(blade, { depth: .011, bevelEnabled: false, curveSegments: 6 }).rotateX(Math.PI / 2);
  const blurredRotor = paint('#b0b7b0', { transparent: true, opacity: .12, side: THREE.DoubleSide, depthWrite: false });
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      const x = side * (end < 0 ? .88 : .83);
      const z = end * .64;
      beam(body, dark, [side * .14, .465, end * .21], [x, .48, z], .069);
      beam(body, rim, [side * .29, .47, end * .29], [x * .91, .485, z * .92], .055);
      cylinder(body, dark, [x, .523, z], .143, .137);
      cylinder(body, orange, [x, .59, z], .125, .062);
      cylinder(body, rubber, [x, .647, z], .101, .055);
      cylinder(body, end < 0 ? warmLight : statusLight, [x, .447, z], .093, .037);
      const rotor = new THREE.Group();
      rotor.position.set(x, .702, z);
      body.add(rotor);
      mesh(rotor, bladeGeometry, shell, [0, 0, 0]);
      mesh(rotor, bladeGeometry, shell, [0, 0, 0]).rotation.y = Math.PI;
      const blur = mesh(rotor, new THREE.RingGeometry(.17, .55, 28), blurredRotor, [0, 0, 0]);
      blur.rotation.x = -Math.PI / 2;
      rotor.rotation.y = side * .65 + end * .43;
      rotors.push({ rotor, blur, direction: side * end });
    }
    const x = side * .36;
    beam(body, dark, [side * .22, .43, -.29], [x, .045, -.28], .038);
    beam(body, dark, [side * .23, .42, .30], [x, .045, .32], .038);
    beam(body, rubber, [x, .039, -.46], [x, .039, .47], .038);
    box(body, orange, [x, .04, .446], [.085, .07, .13]);
  }
  const buoyRig = new THREE.Group();
  const supplies = new THREE.Group();
  drone.add(buoyRig, supplies);
  beam(buoyRig, rim, [0, .37, 0], [0, -.43, 0], .022);
  const buoy = mesh(buoyRig, new THREE.TorusGeometry(.24, .076, 9, 20), orange, [0, -.57, 0]);
  buoy.rotation.y = .45;
  box(supplies, orange, [0, .20, .13], [.34, .21, .35]);
  for (const side of [-1, 1]) box(supplies, rubber, [side * .115, .20, .13], [.037, .22, .36]);

  // Forward searchlight for night flights
  const headlight = new THREE.SpotLight('#fff6de', 0, 52, 0.58, 0.65, 1.15);
  headlight.position.set(0, .38, -.58);
  const headlightTarget = new THREE.Object3D();
  headlightTarget.position.set(0, -1.8, -11);
  body.add(headlight, headlightTarget);
  headlight.target = headlightTarget;
  const searchLens = mesh(body, new THREE.CircleGeometry(.048, 12), new THREE.MeshBasicMaterial({ color: '#fff7e0', toneMapped: false }), [0, .385, -.57]);
  searchLens.rotation.y = Math.PI;
  searchLens.visible = false;

  return { drone, body, buoyRig, supplies, rotors, statusLight, headlight, searchLens };
}

function routeStrip(parent, points, width, material, y, dash) {
  if (points.length < 2) return;
  const positions = [];
  const append = (a, tx, tz, sx, sz, start, end) => {
    const x1 = a.x + tx * start;
    const z1 = a.z + tz * start;
    const x2 = a.x + tx * end;
    const z2 = a.z + tz * end;
    positions.push(x1 + sx, y, z1 + sz, x2 + sx, y, z2 + sz, x1 - sx, y, z1 - sz,
      x1 - sx, y, z1 - sz, x2 + sx, y, z2 + sz, x2 - sx, y, z2 - sz);
  };
  let travelled = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (length < 0.00001) continue;
    const tx = (b.x - a.x) / length;
    const tz = (b.z - a.z) / length;
    const sx = -tz * width / 2;
    const sz = tx * width / 2;
    if (!dash) {
      append(a, tx, tz, sx, sz, 0, length);
      continue;
    }
    for (let step = Math.floor(travelled / dash[0]); step * dash[0] < travelled + length; step += 1) {
      const offset = step * dash[0] - travelled;
      const start = Math.max(offset, 0);
      const end = Math.min(offset + dash[1], length);
      if (start < end) append(a, tx, tz, sx, sz, start, end);
    }
    travelled += length;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  mesh(parent, geometry, material, [0, 0, 0]);
}

function offsetLane(points, distance) {
  const first = points[0];
  const last = points.at(-1);
  const closed = Math.hypot(first.x - last.x, first.z - last.z) < .002;
  const normal = (a, b) => {
    const x = b.x - a.x;
    const z = b.z - a.z;
    const span = Math.hypot(x, z) || 1;
    return { x: -z / span, z: x / span };
  };
  return points.map((point, i) => {
    const before = points[i - 1] ?? (closed ? points.at(-2) : point);
    const after = points[i + 1] ?? (closed ? points[1] : point);
    const from = normal(before, point);
    const to = normal(point, after);
    const miter = 1 + from.x * to.x + from.z * to.z;
    return { x: point.x + (from.x + to.x) * distance / miter, z: point.z + (from.z + to.z) * distance / miter };
  });
}

function circleOnGround(parent, material, x, z, y, radius, lineWidth) {
  const geometry = lineWidth
    ? new THREE.RingGeometry(radius - lineWidth, radius, 52)
    : new THREE.CircleGeometry(radius, 52);
  return mesh(parent, geometry, material, [x, y, z]).rotateX(-Math.PI / 2);
}

function padTextures() {
  const style = {
    start: ['#155e75', '#67e8f9', 'H'],
    auxiliary: ['#335c67', '#e0f2fe', 'H'],
    safe: ['#0f766e', '#5eead4', '+'],
    drop: ['#92400e', '#fcd34d', '⊕'],
  };
  return Object.fromEntries(Object.entries(style).map(([kind, [background, ink, label]]) => [
    kind, texture(128, 128, (ctx) => {
      ctx.fillStyle = background;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(64, 64, 62, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([4, 6]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(64, 64, 49, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 61px sans-serif';
      ctx.fillText(label, 64, 66);
    }),
  ]));
}

function drawFence(parent, course) {
  const w = course.width / 2 + 2.9;
  const d = course.depth / 2 + 2.9;
  const posts = [];
  const rails = [];
  for (const side of [-1, 1]) {
    for (let x = -w; x <= w + .01; x += w / 7) posts.push({ x, y: .57, z: side * d, sx: .11, sy: 1.14, sz: .11 });
    for (let i = 1; i < 8; i += 1) posts.push({ x: side * w, y: .57, z: -d + i * d / 4, sx: .11, sy: 1.14, sz: .11 });
    for (const y of [.34, .82]) {
      rails.push({ x: 0, y, z: side * d, sx: 2 * w, sy: .035, sz: .055 });
      rails.push({ x: side * w, y, z: 0, sx: .055, sy: .035, sz: 2 * d });
    }
  }
  instances(parent, unitBox, surface('#5a6b5e'), posts);
  instances(parent, unitBox, surface('#94a89b'), rails);
}

function drawObstacle(parent, obstacle) {
  const group = new THREE.Group();
  const { x, z, width, depth, height, kind, bottom = 0, rotation = 0 } = obstacle;
  group.position.set(x, 0, z);
  group.rotation.y = rotation;
  parent.add(group);
  const concrete = surface('#949486');
  const amber = surface('#e28331');
  const burnt = surface('#865539');
  if (kind === 'pole') {
    const pole = cylinder(group, burnt, [0, height / 2, 0], width * .39, height);
    pole.rotation.z = .11;
    for (const y of [height * .56, height * .85]) cylinder(group, amber, [0, y, 0], width * .415, .18).rotation.z = .11;
  } else if (kind === 'landslide') {
    const rockMaterial = surface('#807762', { flatShading: true });
    mesh(group, new THREE.DodecahedronGeometry(1), rockMaterial, [0, height * .38, 0], [width * .5, height * .62, depth * .5]);
    mesh(group, new THREE.DodecahedronGeometry(1), rockMaterial, [-width * .32, height * .21, depth * .19], [width * .2, height * .29, depth * .22]);
    mesh(group, new THREE.DodecahedronGeometry(1), rockMaterial, [width * .28, height * .25, -depth * .24], [width * .28, height * .43, depth * .24]);
  } else if (kind === 'house') {
    box(group, surface('#a89f82'), [0, height * .445, 0], [width, height * .89, depth]);
    box(group, surface('#805344'), [0, height * .945, 0], [width * 1.07, height * .11, depth * 1.07]);
    box(group, surface('#46504b'), [0, height * .35, depth * .504], [width * .21, height * .68, .04]);
    for (const side of [-1, 1]) {
      box(group, surface('#526f76'), [width * .31 * side, height * .55, depth * .507], [width * .17, height * .29, .048]);
    }
  } else {
    box(group, concrete, [0, (height + bottom) / 2, 0], [width, height - bottom, depth]);
    if (kind === 'bridge') {
      const steel = surface('#495553');
      for (const side of [-1, 1]) {
        box(group, steel, [width * .48 * side, height + .34, 0], [.055, .062, depth]);
        box(group, amber, [width * .49 * side, height - .06, 0], [.075, .085, depth * .99]);
        for (let i = -2; i <= 2; i += 1) {
          box(group, steel, [width * .48 * side, height + .17, i * depth / 5], [.061, .34, .061]);
        }
      }
    }
  }
}

function drawZone(parent, zone) {
  const { x, z, depth, width, kind } = zone;
  const flood = kind === 'flood';
  const zoneMaterial = flood
    ? surface('#3b90c2', { roughness: .28, metalness: .16 })
    : paint('#dc4a38', { transparent: true, opacity: .45, depthWrite: false });
  const area = mesh(parent, new THREE.PlaneGeometry(width, depth), zoneMaterial, [x, flood ? .006 : .023, z]);
  area.rotation.x = -Math.PI / 2;
  const lineMaterial = paint(flood ? '#8fd3f4' : '#f87171', { side: THREE.DoubleSide, transparent: true, opacity: flood ? .65 : .84, depthWrite: false });
  if (flood) {
    const random = randomGenerator(437);
    const ripples = [];
    for (let i = 0; i < 42; i += 1) {
      const widthOfRipple = .16 + random() * 1.65;
      const rx = x - width / 2 + .28 + widthOfRipple / 2 + random() * (width - .56 - widthOfRipple);
      const rz = z - depth / 2 + .14 + random() * (depth - .28);
      ripples.push({ x: rx, y: .011, z: rz, sx: widthOfRipple, sy: 1, sz: .029 });
    }
    instances(parent, new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), lineMaterial, ripples);
  } else {
    const left = x - width / 2;
    const right = x + width / 2;
    const top = z - depth / 2;
    const bottom = z + depth / 2;
    const corners = [{ x: left, z: top }, { x: right, z: top }, { x: right, z: bottom }, { x: left, z: bottom }];
    routeStrip(parent, [...corners, corners[0]], .16, lineMaterial, .029);
    for (let b = left - depth; b < right; b += .56) {
      const offset = Math.max(left - b, 0);
      const span = Math.min(right - b, depth);
      routeStrip(parent, [{ x: b + offset, z: bottom - offset }, { x: b + span, z: bottom - span }], .068, lineMaterial, .03);
    }
  }
}

function drawCourse(parent, course, padMaps) {
  drawFence(parent, course);
  for (const zone of course.zones ?? []) drawZone(parent, zone);
  const lineColors = {
    figure8: ['#e0f2fe', '#fbbf24'],
    perimeter: ['#e2e8f0', '#ffffff'],
    connector: ['#bbf7d0', '#ecfdf5'],
    rescue: ['#bae6fd', '#38bdf8'],
  };
  for (const path of course.paths ?? []) {
    const [background, foreground] = lineColors[path.kind] ?? lineColors.figure8;
    routeStrip(parent, path.points, path.kind === 'figure8' ? .34 : .24,
      paint(background, { side: THREE.DoubleSide, transparent: true, opacity: .39 }), .033);
    routeStrip(parent, path.points, path.kind === 'figure8' ? .17 : .125,
      paint(foreground, { side: THREE.DoubleSide }), .041, [.87, .47]);
    if (path.width) {
      const edge = paint('#f1f5f9', { side: THREE.DoubleSide, transparent: true, opacity: .68 });
      for (const side of [-1, 1]) {
        routeStrip(parent, offsetLane(path.points, side * path.width / 2), .073, edge, .033);
      }
    }
  }
  for (const obstacle of course.obstacles) drawObstacle(parent, obstacle);
  const pads = course.pads ?? [{ ...course.start, radius: 1.5, kind: 'start' }];
  for (const pad of pads) {
    const y = pad.y ?? 0;
    const material = paint('#ffffff', { map: padMaps[pad.kind] ?? padMaps.auxiliary, transparent: true });
    const marker = mesh(parent, new THREE.PlaneGeometry(2 * pad.radius, 2 * pad.radius), material, [pad.x, y + .057, pad.z]);
    marker.rotation.x = -Math.PI / 2;
    marker.rotation.z = pad.kind === 'start' ? -course.start.yaw : 0;
    if (pad.kind === 'start') {
      circleOnGround(parent, paint('#38bdf8', { transparent: true, opacity: .62 }), pad.x, pad.z, y + .052, pad.radius + .34, .053);
    }
  }
  const targets = new THREE.Group();
  parent.add(targets);
  const targetColor = paint('#bae6fd', { transparent: true, opacity: .72 });
  const pickupColor = surface('#f6913d');
  return course.route.map((point) => {
    if (point.kind === 'pickup') {
      const buoy = mesh(targets, new THREE.TorusGeometry(.34, .089, 10, 24), pickupColor, [point.x, .27, point.z]);
      buoy.rotation.set(-Math.PI / 2, .14, 0);
      return { mesh: buoy, isGuide: false };
    }
    if (point.kind === 'land' || point.kind === 'drop') return null;
    return { mesh: circleOnGround(targets, targetColor, point.x, point.z, .05, .315, .06), isGuide: true };
  });
}

function removeWorld(scene, root, sharedTextures) {
  if (!root) return;
  scene.remove(root);
  const geometries = new Set();
  const materials = new Set();
  root.traverse((object) => {
    if (object.isInstancedMesh) object.dispose();
    if (object.geometry && object.geometry !== unitBox && object.geometry !== unitCylinder) geometries.add(object.geometry);
    if (object.material) materials.add(object.material);
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) {
    if (material.map && !sharedTextures.has(material.map)) material.map.dispose();
    material.dispose();
  }
}

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(horizonColor, 55, 340);
  scene.background = horizonColor;
  const { skyUniforms, stars } = addSky(scene);
  const hemiLight = new THREE.HemisphereLight('#dceefa', '#7da068', 1.85);
  scene.add(hemiLight);
  const sun = new THREE.DirectionalLight('#ffefd4', 2.35);
  sun.position.set(-34, 33, 24);
  scene.add(sun);
  const rimLight = new THREE.DirectionalLight('#b8dbf5', 0.45);
  rimLight.position.set(20, 13, -22);
  scene.add(rimLight);
  const camera = new THREE.PerspectiveCamera(CAMERA_FOV.follow, 1, .12, 760);
  const { drone, body, buoyRig, supplies, rotors, statusLight, headlight, searchLens } = makeDrone(scene);
  const grass = grassTexture();
  const padMaps = padTextures();
  const shadowTexture = texture(64, 64, (ctx) => {
    const gradient = ctx.createRadialGradient(32, 32, 9, 32, 32, 31);
    gradient.addColorStop(0, 'rgba(255,255,255,.9)');
    gradient.addColorStop(.48, 'rgba(255,255,255,.54)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
  });
  const shadowMaterial = paint('#243832', { map: shadowTexture, transparent: true, opacity: .48, depthWrite: false });
  const shadow = mesh(scene, new THREE.PlaneGeometry(1, 1), shadowMaterial, [0, .062, 0]);
  shadow.rotation.x = -Math.PI / 2;
  const pointer = new THREE.Group();
  const activeColor = paint('#38bdf8', { transparent: true, opacity: .92, toneMapped: false });
  const activeGold = paint('#fbbf24', { transparent: true, opacity: .88, toneMapped: false });
  mesh(pointer, new THREE.TorusGeometry(.82, .036, 8, 42), activeColor, [0, 0, 0]);
  mesh(pointer, new THREE.TorusGeometry(.95, .021, 6, 36), activeGold, [0, 0, 0]);
  mesh(pointer, new THREE.ConeGeometry(.13, .23, 5), activeColor, [0, -1.16, 0]).rotation.z = Math.PI;
  scene.add(pointer);
  const activeGround = circleOnGround(scene, activeColor, 0, 0, .06, 1.06, .084);
  const maxTrailPoints = 1400;
  const trailArray = new Float32Array(maxTrailPoints * 3);
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailArray, 3));
  trailGeo.setDrawRange(0, 0);
  const trailMaterial = new THREE.LineBasicMaterial({ color: ENVIRONMENT_PRESETS.day.trailColor, transparent: true, opacity: 0.85, toneMapped: false });
  const trailLine = new THREE.Line(trailGeo, trailMaterial);
  trailLine.frustumCulled = false;
  scene.add(trailLine);

  let root;
  let markers = [];
  let course;
  let mode = 'follow';
  let envMode = 'day';
  let display = { showTrail: true, showGuides: true };
  let snap = true;
  let lastPhase;
  let lastTrailLen = -1;
  let viewWidth = 0;
  let viewHeight = 0;
  let elapsed = 0;
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const groundPosition = new THREE.Vector3();
  const noseCameraOffset = new THREE.Vector3(0, .54, -.74);
  const desiredCamera = new THREE.Vector3();
  const desiredTarget = new THREE.Vector3();
  const lookAt = new THREE.Vector3();
  const sharedTextures = new Set([grass, shadowTexture, ...Object.values(padMaps)]);

  function setCourse(nextCourse) {
    removeWorld(scene, root, sharedTextures);
    course = nextCourse;
    root = new THREE.Group();
    scene.add(root);
    landscape(root, course, grass, shadowTexture);
    markers = drawCourse(root, course, padMaps);
    const { x, z, yaw } = course.start;
    const sine = Math.sin(yaw);
    const cosine = Math.cos(yaw);
    groundPosition.set(x + 6.2 * sine + 5.6 * cosine, 1.68, z + 6.2 * cosine - 5.6 * sine);
    snap = true;
  }

  function setCamera(nextMode) {
    if (nextMode === mode || !Object.hasOwn(CAMERA_FOV, nextMode)) return;
    mode = nextMode;
    camera.fov = CAMERA_FOV[mode];
    camera.updateProjectionMatrix();
    snap = true;
  }

  function setEnvironment(nextEnv) {
    if (!Object.hasOwn(ENVIRONMENT_PRESETS, nextEnv)) return;
    envMode = nextEnv;
    const preset = ENVIRONMENT_PRESETS[nextEnv];
    horizonColor.set(preset.horizon);
    scene.fog.color.copy(horizonColor);
    scene.background = horizonColor;
    skyUniforms.horizon.value.copy(horizonColor);
    skyUniforms.overhead.value.set(preset.overhead);
    skyUniforms.lightCloud.value.set(preset.lightCloud);
    skyUniforms.darkCloud.value.set(preset.darkCloud);
    skyUniforms.sunTint.value.set(...preset.sunTint);
    stars.visible = preset.stars;
    hemiLight.color.set(preset.hemiSky);
    hemiLight.groundColor.set(preset.hemiGround);
    hemiLight.intensity = preset.hemiInt;
    sun.color.set(preset.sunColor);
    sun.intensity = preset.sunInt;
    sun.position.set(...preset.sunPos);
    rimLight.color.set(preset.rimColor);
    rimLight.intensity = preset.rimInt;
    renderer.toneMappingExposure = preset.exposure;
    headlight.intensity = preset.headlight ? 22 : 0;
    searchLens.visible = preset.headlight;
    trailMaterial.color.set(preset.trailColor);
    snap = true;
  }

  function setDisplayOptions(next = {}) {
    display = { ...display, ...next };
    snap = true;
  }

  function render(flight, dt = 0) {
    if (!course) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    if (width !== viewWidth || height !== viewHeight) {
      viewWidth = width;
      viewHeight = height;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      snap = true;
    }
    const advancing = flight.phase === 'flying';
    if (!advancing && !snap && flight.phase === lastPhase) return;
    lastPhase = flight.phase;
    if (advancing) elapsed += dt;
    drone.position.set(flight.x, flight.y, flight.z);
    drone.rotation.y = flight.yaw;
    body.rotation.set(flight.pitch ?? 0, 0, flight.roll ?? 0);
    drone.visible = mode !== 'fpv';
    buoyRig.visible = Boolean(flight.buoy || flight.payload === 'buoy');
    supplies.visible = Boolean(flight.supplies || flight.payload === 'supplies');
    const alerting = Boolean(flight.warningKind) || (flight.impactAt >= 0 && flight.elapsed - flight.impactAt < 0.55);
    statusLight.color.set(alerting && Math.floor(elapsed * 10) % 2 === 0 ? '#ff3b30' : alerting ? '#ff8a65' : '#bfff8b');
    const trail = flight.trail ?? [];
    if (trail.length !== lastTrailLen || snap) {
      const count = Math.min(trail.length, maxTrailPoints);
      for (let i = 0; i < count; i += 1) {
        const pt = trail[i];
        trailArray[i * 3] = pt.x;
        trailArray[i * 3 + 1] = pt.y + 0.09;
        trailArray[i * 3 + 2] = pt.z;
      }
      trailGeo.attributes.position.needsUpdate = true;
      trailGeo.setDrawRange(0, count);
      lastTrailLen = trail.length;
    }
    trailLine.visible = display.showTrail && trail.length > 1;
    for (const { rotor, blur, direction } of rotors) {
      if (advancing) rotor.rotation.y += direction * dt * 46;
      blur.visible = advancing || flight.phase === 'paused';
    }
    const shadowX = flight.x + flight.y * .42;
    const shadowZ = flight.z - flight.y * .37;
    const groundY = getTerrainHeight(shadowX, shadowZ, course);
    shadow.position.set(shadowX, groundY + .067, shadowZ);
    shadow.scale.set(3.1 + flight.y * .14, 2.4 + flight.y * .1, 1);
    shadow.material.opacity = .50 / (1 + Math.max(0, flight.y - groundY) * .135);
    const index = flight.index ?? 0;
    const target = course.route[index];
    activeGround.visible = display.showGuides && Boolean(target) && flight.phase !== 'done';
    pointer.visible = activeGround.visible;
    markers.forEach((entry, i) => {
      if (!entry) return;
      const pending = i >= index && (course.route[i].kind !== 'pickup' || flight.payload !== 'buoy');
      entry.mesh.visible = pending && (!entry.isGuide || display.showGuides);
    });
    if (target) {
      pointer.position.set(target.x, Math.max(1.15, target.y), target.z);
      pointer.scale.setScalar(.96 + Math.sin(elapsed * 3) * .035);
      activeGround.position.set(target.x, .066, target.z);
    }

    if (mode === 'fpv') {
      camera.quaternion.copy(drone.quaternion).multiply(body.quaternion);
      camera.position.copy(noseCameraOffset).applyQuaternion(camera.quaternion).add(drone.position);
    } else {
      const blend = snap ? 1 : 1 - Math.exp(-dt * 7);
      if (mode === 'ground') {
        camera.position.copy(groundPosition);
        desiredTarget.copy(drone.position);
        desiredTarget.y = Math.max(.92, flight.y + .42);
        if (target?.kind === 'takeoff') {
          desiredTarget.y = Math.max(desiredTarget.y, THREE.MathUtils.lerp(flight.y, target.y, .46));
        }
      } else {
        const sine = Math.sin(flight.yaw);
        const cosine = Math.cos(flight.yaw);
        forward.set(-sine, 0, -cosine);
        right.set(cosine, 0, -sine);
        const portrait = camera.aspect < .95;
        const distance = portrait ? Math.max(8.8, 5.5 / camera.aspect) : 8.8;
        const side = THREE.MathUtils.clamp(camera.aspect, .58, 1.62);
        desiredCamera.copy(drone.position).addScaledVector(forward, -distance).addScaledVector(right, side);
        desiredCamera.y += portrait ? 3.8 : 4.35;
        desiredTarget.copy(drone.position).addScaledVector(forward, portrait ? 3.6 : 5.4);
        desiredTarget.y += portrait ? 1.38 : 1.86;
        camera.position.lerp(desiredCamera, blend);
      }
      lookAt.lerp(desiredTarget, blend);
      camera.lookAt(lookAt);
    }
    const gateHeading = target?.kind === 'gate' ? target.heading : undefined;
    const billboardAngle = Math.atan2(camera.position.x - pointer.position.x, camera.position.z - pointer.position.z);
    pointer.rotation.y = gateHeading ?? billboardAngle;
    renderer.render(scene, camera);
    snap = false;
  }

  canvas.addEventListener('webglcontextrestored', () => { snap = true; });
  return { setCourse, setCamera, setEnvironment, setDisplayOptions, render };
}
