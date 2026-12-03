const COLORS = {
  figure8: { route: '#38bdf8', muted: '#5a86a8' },
  rescue: { route: '#2dd4bf', muted: '#4f8f89' },
};

function polyline(ctx, points) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].z);
  for (const point of points.slice(1)) ctx.lineTo(point.x, point.z);
  ctx.stroke();
}

function dot(ctx, x, z, radius, fill, stroke) {
  ctx.beginPath();
  ctx.arc(x, z, radius, 0, Math.PI * 2);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function drawGrid(ctx, width, height, unit) {
  const step = 12 * unit;
  ctx.beginPath();
  for (let x = width / 2 % step; x < width; x += step) {
    ctx.moveTo(Math.round(x) + 0.5, 0);
    ctx.lineTo(Math.round(x) + 0.5, height);
  }
  for (let z = height / 2 % step; z < height; z += step) {
    ctx.moveTo(0, Math.round(z) + 0.5);
    ctx.lineTo(width, Math.round(z) + 0.5);
  }
  ctx.strokeStyle = 'rgba(148, 184, 218, 0.11)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawZones(ctx, zones, projectBox, unit) {
  for (const zone of zones) {
    const { left, top, width, height } = projectBox(zone);
    const restricted = zone.kind === 'no-fly';
    ctx.fillStyle = restricted ? 'rgba(248, 113, 113, 0.28)' : 'rgba(56, 189, 248, 0.20)';
    ctx.strokeStyle = restricted ? '#f87171' : '#38bdf8';
    ctx.lineWidth = 0.75 * unit;
    ctx.fillRect(left, top, width, height);
    ctx.strokeRect(left, top, width, height);
    if (restricted) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, top, width, height);
      ctx.clip();
      for (let x = left - height; x < left + width; x += 4 * unit) {
        polyline(ctx, [{ x, z: top + height }, { x: x + height, z: top }]);
      }
      ctx.restore();
    }
  }
}

function drawObstacles(ctx, obstacles, project, projectBox, unit) {
  for (const obstacle of obstacles) {
    const { left, top, width, height } = projectBox(obstacle);
    if (obstacle.kind === 'pole') {
      const { x, z } = project(obstacle);
      dot(ctx, x, z, Math.max(width / 2, unit * 1.75), '#fb923c');
    } else if (obstacle.kind === 'landslide') {
      ctx.beginPath();
      ctx.moveTo(left + width / 2, top);
      ctx.lineTo(left + width, top + height);
      ctx.lineTo(left, top + height);
      ctx.closePath();
      ctx.fillStyle = '#c4a484';
      ctx.fill();
    } else {
      ctx.fillStyle = obstacle.kind === 'house' ? '#d49a62' : '#94a3b8';
      ctx.fillRect(left, top, Math.max(width, unit), Math.max(height, unit));
    }
  }
}

function drawDrone(ctx, position, yaw, unit) {
  ctx.save();
  ctx.translate(position.x, position.z);
  ctx.rotate(-yaw);
  ctx.scale(unit, unit);
  ctx.beginPath();
  ctx.moveTo(0, -6.4);
  ctx.lineTo(5.1, 4.4);
  ctx.lineTo(0, 2.25);
  ctx.lineTo(-5.1, 4.4);
  ctx.closePath();
  ctx.fillStyle = '#fbbf24';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.4;
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function drawRadar(canvas, course, flight = null, options = {}) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const showTrail = options.showTrail ?? true;
  const showGuides = options.showGuides ?? true;

  const { width, height } = canvas;
  const unit = Math.max(0.7, Math.min(width, height) / 110);
  const padding = 10 * unit;
  const outsideCourse = flight && (Math.abs(flight.x) > course.width / 2 || Math.abs(flight.z) > course.depth / 2);
  const spanX = outsideCourse ? Math.max(course.width, Math.abs(flight.x) * 2 + 8) : course.width;
  const spanZ = outsideCourse ? Math.max(course.depth, Math.abs(flight.z) * 2 + 8) : course.depth;
  const scale = Math.min((width - 2 * padding) / spanX, (height - 2 * padding) / spanZ);
  const project = ({ x, z }) => ({ x: width / 2 + x * scale, z: height / 2 + z * scale });
  const projectBox = (box) => {
    const { x, z } = project(box);
    const boxWidth = box.width * scale;
    const boxHeight = box.depth * scale;
    return { left: x - boxWidth / 2, top: z - boxHeight / 2, width: boxWidth, height: boxHeight };
  };
  const arena = projectBox({ x: 0, z: 0, width: course.width, depth: course.depth });
  const palette = COLORS[course.kind];

  ctx.fillStyle = flight ? '#162332' : '#1b2939';
  ctx.fillRect(0, 0, width, height);
  drawGrid(ctx, width, height, unit);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.strokeStyle = '#5c7896';
  ctx.fillRect(arena.left, arena.top, arena.width, arena.height);
  ctx.strokeRect(arena.left, arena.top, arena.width, arena.height);

  drawZones(ctx, course.zones, projectBox, unit);
  drawObstacles(ctx, course.obstacles, project, projectBox, unit);

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const path of course.paths) {
    const faint = path.kind === 'perimeter' || path.kind === 'connector';
    ctx.strokeStyle = faint ? palette.muted : palette.route;
    ctx.lineWidth = (faint ? 1.2 : 1.7) * unit;
    ctx.setLineDash(faint ? [3 * unit, 3 * unit] : []);
    polyline(ctx, path.points.map(project));
  }
  ctx.setLineDash([]);
  ctx.lineWidth = unit;

  for (const pad of course.pads) {
    const { x, z } = project(pad);
    const radius = pad.radius * scale;
    const outline = pad.kind === 'auxiliary' ? '#94a3b8' : palette.route;
    dot(ctx, x, z, radius, '#162332', outline);
    if (pad.kind === 'start') {
      ctx.fillStyle = outline;
      ctx.font = `bold ${Math.max(6 * unit, radius * 1.25)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('H', x, z);
    }
  }

  const buoy = course.route.find(target => target.kind === 'pickup');
  if (buoy && (!flight || flight.index <= course.route.indexOf(buoy))) {
    const { x, z } = project(buoy);
    dot(ctx, x, z, 2.25 * unit, '#fb923c');
  }

  if (flight) {
    if (showTrail && flight.trail?.length > 1) {
      ctx.save();
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.58)';
      ctx.lineWidth = 1.4 * unit;
      ctx.setLineDash([]);
      polyline(ctx, flight.trail.map(project));
      ctx.restore();
    }
    if (showGuides) {
      for (const [index, waypoint] of course.route.entries()) {
        const { x, z } = project(waypoint);
        const fill = index < flight.index ? '#34d399' : '#7f96ad';
        dot(ctx, x, z, 1.55 * unit, fill);
      }
      const current = course.route[flight.index];
      if (current) {
        const { x, z } = project(current);
        dot(ctx, x, z, 4.4 * unit, 'rgba(22, 35, 50, 0.72)', palette.route);
        dot(ctx, x, z, 1.45 * unit, palette.route);
      }
    }
    drawDrone(ctx, project(flight), flight.yaw, unit);
  }
}
