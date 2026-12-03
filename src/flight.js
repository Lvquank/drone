import { getSceneryObstacles, getTerrainHeight } from './courses.js';

const droneRadius = 0.45;
const floorHeight = 0.07;
const worldLimit = 160;
const sceneryCache = new WeakMap();

const OBSTACLE_WARNINGS = {
  bridge: 'Cảnh báo va chạm: Đâm vào cầu! Hãy hạ thấp để luồn qua gầm cầu.',
  pier: 'Cảnh báo va chạm: Đâm vào trụ cầu! Hãy đi giữa hai trụ.',
  pole: 'Cảnh báo va chạm: Đâm vào cột điện! Hãy lách ngang để tránh.',
  landslide: 'Cảnh báo va chạm: Đâm vào điểm sạt lở! Hãy bay vòng tránh.',
  house: 'Cảnh báo va chạm: Đâm vào nhà bị cô lập! Hãy nâng độ cao lên trên mái.',
};

function getCachedScenery(course) {
  let cached = sceneryCache.get(course);
  if (!cached) {
    cached = getSceneryObstacles(course);
    sceneryCache.set(course, cached);
  }
  return cached;
}

export function createFlight(course) {
  const { x, z, yaw = 0 } = course.start;
  const supplies = course.route.some((target) => target.kind === 'drop' && target.payload === 'supplies');
  return {
    x, y: 0, z, yaw, pitch: 0, roll: 0,
    vx: 0, vy: 0, vz: 0,
    windX: 0, windZ: 0,
    phase: 'ready', index: 0, elapsed: 0, speed: 0,
    carrying: supplies, payload: supplies ? 'supplies' : null, buoy: false, supplies,
    penalties: 0, hazard: '', hazardKey: '', hazardUntil: 0,
    warning: '', warningKind: '', warningCode: '', warningUntil: 0, impactAt: -1,
    message: '', messageCode: '', messageIndex: 0, messageUntil: 0,
    trail: [{ x, y: 0, z }],
    trackErrorSum: 0, trackSamples: 0,
    altErrorSum: 0, altSamples: 0,
    summary: null,
  };
}

function pointToSegmentDistance(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

function distanceToCoursePaths(course, x, z) {
  let minDist = Infinity;
  for (const path of course.paths ?? []) {
    const pts = path.points;
    for (let i = 1; i < pts.length; i += 1) {
      const d = pointToSegmentDistance(x, z, pts[i - 1].x, pts[i - 1].z, pts[i].x, pts[i].z);
      if (d < minDist) minDist = d;
    }
  }
  return Number.isFinite(minDist) ? minDist : 0;
}

export function computeFlightScore(flight, course) {
  const scale = course.worldScale ?? 1;
  const avgTrackError = flight.trackSamples ? (flight.trackErrorSum / flight.trackSamples) / scale : 0;
  const avgAltError = flight.altSamples ? (flight.altErrorSum / flight.altSamples) / scale : 0;
  const corridorLimit = course.kind === 'figure8' ? 1.5 : 0.35;
  const altLimit = course.kind === 'figure8' ? 1.0 : 0.25;
  const accuracy = Math.round(Math.max(0, Math.min(100, 100 - (avgTrackError / corridorLimit) * 32 - (avgAltError / altLimit) * 22)));
  const overtime = Math.max(0, flight.elapsed - (course.parTime ?? 60));
  const overtimePenalty = Math.min(15, Math.floor(overtime * 0.4));
  const score = Math.round(Math.max(0, Math.min(100, 100 - flight.penalties * 10 - (100 - accuracy) * 0.45 - overtimePenalty)));
  const grade = score >= 92 && flight.penalties === 0 ? 'S' : score >= 82 ? 'A' : score >= 68 ? 'B' : 'C';
  return { score, grade, accuracy, avgTrackError, avgAltError, penalties: flight.penalties, elapsed: flight.elapsed };
}

export function startFlight(flight) {
  if (flight.phase === 'ready') flight.phase = 'flying';
}

function showMessage(flight, message, code = '', index = 0) {
  flight.message = message;
  flight.messageCode = code;
  flight.messageIndex = index;
  flight.messageUntil = flight.elapsed + 2.4;
}

function completeTarget(flight, course) {
  flight.index += 1;
  if (flight.index === course.route.length) {
    flight.phase = 'done';
    flight.speed = flight.vx = flight.vy = flight.vz = 0;
    flight.warning = '';
    flight.warningKind = '';
    flight.warningCode = '';
    flight.trail.push({ x: flight.x, y: flight.y, z: flight.z });
    flight.summary = computeFlightScore(flight, course);
    flight.message = 'Hoàn thành bài bay';
    flight.messageCode = 'mission_complete';
    return;
  }
  showMessage(flight, `Đã hoàn thành chặng ${flight.index}`, 'stage_complete', flight.index);
}

function nearTarget(flight, target) {
  return Math.hypot(flight.x - target.x, flight.z - target.z) <= (target.radius ?? 1)
    && Math.abs(flight.y - target.y) <= (target.verticalTolerance ?? 0.65);
}

function insideGate(flight, target) {
  const heading = target.heading ?? 0;
  const distanceToPlane = (flight.x - target.x) * Math.sin(heading) + (flight.z - target.z) * Math.cos(heading);
  return Math.abs(distanceToPlane) <= 0.3;
}

export function canInteract(flight, course) {
  const target = course.route[flight.index];
  if (flight.phase !== 'flying' || !target || !nearTarget(flight, target)) return false;
  if (target.kind === 'pickup') return target.payload === 'buoy' && !flight.buoy;
  return target.kind === 'drop' && Boolean(flight[target.payload]);
}

export function interactFlight(flight, course) {
  if (flight.phase !== 'flying') return false;
  const target = course.route[flight.index];
  if (!canInteract(flight, course)) {
    const actionAvailable = target?.kind === 'pickup' || target?.kind === 'drop';
    showMessage(
      flight,
      actionAvailable ? 'Đưa drone vào vùng mục tiêu và giữ đúng độ cao.' : 'Chặng này tự ghi nhận khi bạn bay đúng mục tiêu.',
      actionAvailable ? 'interact_move_closer' : 'interact_auto_stage',
    );
    return false;
  }
  flight[target.payload] = target.kind === 'pickup';
  flight.payload = flight.buoy ? 'buoy' : flight.supplies ? 'supplies' : null;
  flight.carrying = Boolean(flight.payload);
  completeTarget(flight, course);
  return true;
}

function withinFootprint(x, z, obstacle) {
  const dx = x - obstacle.x;
  const dz = z - obstacle.z;
  const angle = obstacle.rotation ?? 0;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const localX = dx * cosine - dz * sine;
  const localZ = dx * sine + dz * cosine;
  const outsideX = Math.max(0, Math.abs(localX) - obstacle.width / 2);
  const outsideZ = Math.max(0, Math.abs(localZ) - obstacle.depth / 2);
  return Math.hypot(outsideX, outsideZ) < droneRadius;
}

function getHazard(course, x, y, z) {
  for (const [index, zone] of course.zones.entries()) {
    if (zone.kind === 'no-fly' && withinFootprint(x, z, zone)) {
      return {
        key: `zone:${index}`,
        kind: 'no-fly',
        code: 'zone:no-fly',
        message: 'Cảnh báo: Bay vào vùng cấm bay! Hãy bay vòng qua.',
      };
    }
  }
  for (const [index, obstacle] of course.obstacles.entries()) {
    const withinHeight = y + 0.65 > (obstacle.bottom ?? 0) && y - 0.12 < obstacle.height;
    if (withinHeight && withinFootprint(x, z, obstacle)) {
      return {
        key: `obstacle:${obstacle.kind}:${index}`,
        kind: 'obstacle',
        code: OBSTACLE_WARNINGS[obstacle.kind] ? `obstacle:${obstacle.kind}` : 'obstacle:generic',
        message: OBSTACLE_WARNINGS[obstacle.kind] ?? 'Cảnh báo va chạm chướng ngại! Hãy đổi hướng hoặc độ cao.',
      };
    }
  }
  const { trees, stones } = getCachedScenery(course);
  for (const [index, tree] of trees.entries()) {
    const relY = y - tree.y;
    if (relY < -0.12 || relY > tree.height + 0.35) continue;
    const progress = Math.max(0, Math.min(1, relY / tree.height));
    const canopyRadius = progress < 0.12 ? tree.width * 0.2 : tree.width * (1.02 - progress * 0.88);
    if (Math.hypot(x - tree.x, z - tree.z) < canopyRadius + droneRadius) {
      return {
        key: `tree:${index}`,
        kind: 'obstacle',
        code: 'obstacle:tree',
        message: 'Cảnh báo va chạm: Đâm vào cây! Hãy đổi hướng hoặc nâng độ cao.',
      };
    }
  }
  for (const [index, stone] of stones.entries()) {
    const topY = stone.y + stone.size * 0.78;
    if (y - 0.12 < topY && y + 0.5 > stone.y) {
      const rockRadius = stone.size * 1.15;
      if (Math.hypot(x - stone.x, z - stone.z) < rockRadius + droneRadius) {
        return {
          key: `stone:${index}`,
          kind: 'obstacle',
          code: 'obstacle:stone',
          message: 'Cảnh báo va chạm: Đâm vào tảng đá! Hãy đổi hướng hoặc nâng độ cao.',
        };
      }
    }
  }
  return null;
}

function advancePosition(flight, course, dt) {
  const nextX = Math.max(-worldLimit, Math.min(worldLimit, flight.x + flight.vx * dt));
  const nextZ = Math.max(-worldLimit, Math.min(worldLimit, flight.z + flight.vz * dt));
  const groundY = getTerrainHeight(nextX, nextZ, course);
  const nextY = Math.max(groundY, Math.min(course.maxAltitude, flight.y + flight.vy * dt));
  const hazard = getHazard(course, nextX, nextY, nextZ);

  if (hazard) {
    const isNewImpact = hazard.key !== flight.hazardKey || flight.elapsed >= flight.hazardUntil;
    if (isNewImpact) {
      flight.penalties += 1;
      flight.impactAt = flight.elapsed;
    }
    flight.hazardKey = hazard.key;
    flight.hazard = hazard.message;
    flight.hazardUntil = flight.elapsed + 0.45;
    flight.warning = hazard.message;
    flight.warningKind = hazard.kind;
    flight.warningCode = hazard.code;
    flight.warningUntil = flight.elapsed + 1.8;

    if (!getHazard(course, flight.x, nextY, flight.z)) {
      flight.y = Math.max(getTerrainHeight(flight.x, flight.z, course), nextY);
    } else {
      flight.vy = 0;
    }
    if (!getHazard(course, nextX, flight.y, flight.z)) flight.x = nextX;
    else flight.vx = 0;
    if (!getHazard(course, flight.x, flight.y, nextZ)) flight.z = nextZ;
    else flight.vz = 0;
  } else {
    flight.x = nextX;
    flight.y = nextY;
    flight.z = nextZ;
    if (flight.elapsed >= flight.hazardUntil) {
      flight.hazard = '';
      flight.hazardKey = '';
    }
  }
  if (flight.warning && flight.elapsed >= flight.warningUntil) {
    flight.warning = '';
    flight.warningKind = '';
    flight.warningCode = '';
  }
  const finalGround = getTerrainHeight(flight.x, flight.z, course);
  if (flight.y <= finalGround || flight.y >= course.maxAltitude) {
    flight.y = Math.max(finalGround, Math.min(course.maxAltitude, flight.y));
    flight.vy = 0;
  }
}

export function updateFlight(flight, course, input, dt) {
  if (flight.phase !== 'flying' || dt <= 0) return;
  dt = Math.min(dt, 0.05);
  flight.elapsed += dt;
  if (flight.message && flight.elapsed >= flight.messageUntil) {
    flight.message = '';
    flight.messageCode = '';
    flight.messageIndex = 0;
  }

  const { forward = 0, strafe = 0, throttle = 0, yaw = 0, boost, wind, inertia } = input;
  flight.yaw += yaw * 1.8 * dt;
  const groundY = getTerrainHeight(flight.x, flight.z, course);
  const flyingOverSlope = groundY > 0.02 && (Math.hypot(flight.vx, flight.vz) > 0.25 || Math.hypot(forward, strafe) > 0.05);
  const grounded = flight.y <= groundY + floorHeight && throttle <= 0 && !flyingOverSlope;
  const tiltLimit = 0.38;
  if (inertia && !grounded) {
    flight.pitch = Math.max(-tiltLimit, Math.min(tiltLimit, flight.pitch - forward * dt * 0.92));
    flight.roll = Math.max(-tiltLimit, Math.min(tiltLimit, flight.roll - strafe * dt * 0.92));
  } else {
    const level = 1 - Math.exp(-11 * dt);
    flight.pitch += ((grounded ? 0 : -tiltLimit * forward) - flight.pitch) * level;
    flight.roll += ((grounded ? 0 : -tiltLimit * strafe) - flight.roll) * level;
  }

  const localForward = inertia ? -flight.pitch / tiltLimit : forward;
  const localStrafe = inertia ? -flight.roll / tiltLimit : strafe;
  const magnitude = Math.max(1, Math.hypot(localForward, localStrafe));
  const maxSpeed = !grounded ? (boost ? 8.8 : 5.5) / magnitude : 0;
  const sine = Math.sin(flight.yaw);
  const cosine = Math.cos(flight.yaw);
  const driftX = wind && !grounded ? Math.sin(flight.elapsed * 1.15) * 0.68 : 0;
  const driftZ = wind && !grounded ? Math.cos(flight.elapsed * 0.85) * 0.43 : 0;
  flight.windX = driftX;
  flight.windZ = driftZ;
  const smoothing = 1 - Math.exp(-(inertia ? 4 : 9) * dt);
  const liftSmoothing = 1 - Math.exp(-13 * dt);
  flight.vx += ((localStrafe * cosine - localForward * sine) * maxSpeed + driftX - flight.vx) * smoothing;
  flight.vz += ((-localStrafe * sine - localForward * cosine) * maxSpeed + driftZ - flight.vz) * smoothing;
  flight.vy += (throttle * (boost ? 3.0 : 1.9) - flight.vy) * liftSmoothing;

  advancePosition(flight, course, dt);
  flight.speed = Math.hypot(flight.vx, flight.vy, flight.vz);
  const lastTrail = flight.trail.at(-1);
  if (!lastTrail || Math.hypot(flight.x - lastTrail.x, flight.y - lastTrail.y, flight.z - lastTrail.z) >= 0.45) {
    flight.trail.push({ x: flight.x, y: flight.y, z: flight.z });
    if (flight.trail.length > 1400) flight.trail.shift();
  }
  const target = course.route[flight.index];
  if (target && flight.index > 0 && target.kind !== 'land') {
    flight.trackErrorSum += distanceToCoursePaths(course, flight.x, flight.z);
    flight.trackSamples += 1;
    flight.altErrorSum += Math.abs(flight.y - target.y);
    flight.altSamples += 1;
  }
  if (!target || !nearTarget(flight, target)) return;
  if (target.kind === 'takeoff' || (target.kind === 'gate' && insideGate(flight, target))) completeTarget(flight, course);
  if (target.kind === 'land' && flight.y <= floorHeight && Math.hypot(flight.vx, flight.vz) < 0.8) {
    flight.y = 0;
    completeTarget(flight, course);
  }
}
