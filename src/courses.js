export function getTerrainHeight(x, z, course) {
  const outside = Math.max(Math.abs(x) - course.width / 2, Math.abs(z) - course.depth / 2);
  if (outside <= 28) return 0;
  const t = Math.min(1, (outside - 28) / 52);
  const fade = t * t * (3 - 2 * t);
  const hills = 2.6 + Math.sin(x * 0.044 + z * 0.035) * 1.1 + Math.cos(z * 0.075) * 1.0 + Math.sin(x * 0.074 - z * 0.014) * 0.65;
  return fade * Math.max(0, hills);
}

function createRng(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function getSceneryObstacles(course) {
  const random = createRng(901);
  const trees = [];
  for (let i = 0; i < 620; i += 1) {
    const x = (random() - 0.5) * 280;
    const z = (random() - 0.5) * 270;
    if (Math.abs(x) < course.width / 2 + 14 && Math.abs(z) < course.depth / 2 + 14) continue;
    if (Math.sin(x * 0.19 + 1) + Math.cos(z * 0.12) < -0.57 && random() < 0.88) continue;
    const y = getTerrainHeight(x, z, course);
    const height = 1.9 + random() * 5.8;
    const width = height * (0.11 + random() * 0.12);
    const yaw = random() * Math.PI * 2;
    const mix = random() * 0.9;
    trees.push({ x, y, z, width, height, yaw, mix });
  }
  const stones = [];
  for (let i = 0; i < 140; i += 1) {
    const x = (random() - 0.5) * 180;
    const z = (random() - 0.5) * 150;
    if (Math.abs(x) < course.width / 2 + 6 && Math.abs(z) < course.depth / 2 + 6) continue;
    const size = 0.16 + random() * 0.63;
    const y = getTerrainHeight(x, z, course);
    stones.push({ x, y, z, size, yaw: random() * Math.PI * 2 });
  }
  return { trees, stones };
}

const point = (x, z) => ({ x, z });

function arc(x, z, radius, from, to, segments) {
  return Array.from({ length: segments + 1 }, (_, index) => {
    const angle = from + ((to - from) * index) / segments;
    return point(x + radius * Math.cos(angle), z + radius * Math.sin(angle));
  });
}

function withHeadings(route) {
  return route.map((target, index) => {
    const previous = route[index - 1];
    const next = route[index + 1];
    const dx = previous ? target.x - previous.x : next.x - target.x;
    const dz = previous ? target.z - previous.z : next.z - target.z;
    return { ...target, heading: Math.atan2(-dx, -dz) };
  });
}

const gate = (x, z, y, label, radius, instruction, verticalTolerance = 0.9) => ({
  x, z, y, label, radius, instruction, verticalTolerance, kind: 'gate',
});

const figureStart = { x: -20, z: 0, yaw: -Math.PI / 2 };
const figureRadius = 5.5;
const tangent = Math.acos(figureRadius / 8);
const leftLoop = -7.5;
const rightLoop = 8.5;
const figurePath = [
  ...arc(leftLoop, 0, figureRadius, Math.PI, 2 * Math.PI - tangent, 28),
  ...arc(rightLoop, 0, figureRadius, Math.PI - tangent, tangent - Math.PI, 48),
  ...arc(leftLoop, 0, figureRadius, tangent, Math.PI, 28),
];

const figureRoute = [
  { x: -20, z: 0, y: 5, label: 'Cất cánh từ bãi H', kind: 'takeoff', radius: 1.25, verticalTolerance: 0.7, instruction: 'Nâng drone lên độ cao 5 m ngay trên bãi H.' },
  gate(-17, 0, 5, 'M1 · Vào hành lang', 1.65, 'Tiến tới tim hành lang ngoài.'),
  gate(-17, -9, 5, 'M2 · Góc tây bắc', 1.65, 'Giữ độ cao 5 m và rẽ theo hành lang ngoài.'),
  gate(18, -9, 5, 'M3 · Góc đông bắc', 1.65, 'Bay thẳng dọc cạnh dài đến góc tiếp theo.'),
  gate(18, 9, 5, 'M4 · Góc đông nam', 1.65, 'Rẽ phải và đi hết cạnh ngắn.'),
  gate(-17, 9, 5, 'M5 · Góc tây nam', 1.65, 'Rẽ phải, tăng tốc trên đoạn thẳng và giảm tốc trước góc.'),
  gate(-17, 0, 5, 'M1 · Kết thúc vòng ngoài', 1.55, 'Về giữa cạnh tây rồi rẽ vào đường số 8.'),
  gate(-13, 0, 5, 'Vào đường số 8', 1.25, 'Bắt đầu ở mép trái của vòng thứ nhất.'),
  gate(-7.5, -5.5, 5, 'Vòng trái · Nửa trên', 1.45, 'Đi theo đường cong phía trên và hướng về giao điểm.'),
  gate(0.5, 0, 5, 'M7 · Giao điểm lượt đi', 1.4, 'Cắt đường chéo về nửa dưới của vòng phải.'),
  gate(8.5, 5.5, 5, 'Vòng phải · Nửa dưới', 1.45, 'Bám đường cong để đi quanh vòng phải.'),
  gate(14, 0, 5, 'Vòng phải · Mép ngoài', 1.45, 'Tiếp tục vòng qua mép ngoài.'),
  gate(8.5, -5.5, 5, 'Vòng phải · Nửa trên', 1.45, 'Hướng về giao điểm lần thứ hai.'),
  gate(0.5, 0, 5, 'M7 · Giao điểm lượt về', 1.4, 'Cắt đường chéo về nửa dưới của vòng trái.'),
  gate(-7.5, 5.5, 5, 'Vòng trái · Nửa dưới', 1.45, 'Hoàn thành vòng trái theo đường cong.'),
  gate(-13, 0, 5, 'Ra khỏi đường số 8', 1.45, 'Quay về bãi cất cánh H.'),
  { x: -20, z: 0, y: 0, label: 'Hạ cánh tại bãi H', kind: 'land', radius: 1.45, verticalTolerance: 0.5, instruction: 'Đưa drone về bãi H và hạ xuống từ từ.' },
];

const rescueStart = { x: -14.4, z: 5.1, yaw: -Math.PI / 2 };
const landslide = { x: 14.7, z: 0.6 };
const surveyRadius = 2.65;
const rescueRoute = [
  { x: -14.4, z: 5.1, y: 1.1, label: 'Cất cánh từ sở chỉ huy', kind: 'takeoff', radius: 1.05, verticalTolerance: 0.45, instruction: 'Cất cánh thấp để chuẩn bị luồn qua cầu.' },
  gate(-9.05, 5.1, 1.1, 'Gầm cầu bị ngập', 1.05, 'Giữ độ cao thấp và bay qua giữa hai trụ cầu.', 0.45),
  gate(-3.6, 3.1, 2.75, 'Vượt cột thứ nhất', 1.15, 'Lách về phía trên cột thứ nhất trên sơ đồ.', 1.1),
  gate(2.4, 7.05, 2.75, 'Vượt cột thứ hai', 1.15, 'Đổi hướng, lách về phía dưới cột thứ hai trên sơ đồ.', 1.1),
  gate(8.5, 2.6, 2.75, 'Vượt cột thứ ba', 1.25, 'Lách qua cột cuối rồi hướng đến điểm sạt lở.', 1.1),
  gate(12.05, 0.6, 3.1, 'Vào vòng khảo sát', 1.2, 'Tiếp cận điểm sạt lở từ phía tây.'),
  gate(14.7, -2.05, 3.1, 'Khảo sát · Cạnh bắc', 1.2, 'Bay vòng theo chiều kim đồng hồ.'),
  gate(17.35, 0.6, 3.1, 'Khảo sát · Cạnh đông', 1.25, 'Đi qua cạnh đông, giữ khoảng cách với điểm sạt lở.'),
  gate(14.7, 3.25, 3.1, 'Khảo sát · Cạnh nam', 1.2, 'Vòng qua cạnh nam để hoàn tất khảo sát.'),
  gate(12.05, 0.6, 3.1, 'Rời vòng khảo sát', 1.2, 'Bay về điểm lấy phao trong vùng ngập.'),
  gate(11.1, -5.25, 2.4, 'Tiếp cận vùng ngập', 1.2, 'Tiếp cận phao từ phía đông.'),
  { x: 9.3, z: -4.5, y: 1.45, label: 'Nhặt phao cứu hộ', kind: 'pickup', payload: 'buoy', radius: 1.2, verticalTolerance: 0.65, instruction: 'Hạ độ cao trên phao rồi dùng nút tương tác để nhặt.' },
  { x: 4.5, z: -4.5, y: 1.45, label: 'Thả phao vào vùng an toàn', kind: 'drop', payload: 'buoy', radius: 1.3, verticalTolerance: 0.65, instruction: 'Giữ vị trí trên vòng xanh rồi dùng nút tương tác để thả phao.' },
  gate(-0.55, -2.2, 2.75, 'Vòng qua vùng cấm bay', 1.0, 'Giữ đường bay phía nam của ô đỏ, kể cả khi tăng độ cao.'),
  gate(-5.35, -2.1, 2.75, 'Ra khỏi đoạn tránh', 1.0, 'Qua khỏi góc tây nam của vùng cấm rồi rẽ về nhà.'),
  { x: -13.8, z: -4.5, y: 2.7, label: 'Tiếp tế nhà bị cô lập', kind: 'drop', payload: 'supplies', radius: 1.35, verticalTolerance: 0.65, instruction: 'Đưa drone lên trên mái nhà rồi dùng nút tương tác để thả gói tiếp tế.' },
];

const rescuePath = [
  point(-14.4, 5.1), point(-9.05, 5.1), point(-6.4, 4.46), point(-3.6, 3.1),
  point(-1, 4.5), point(2.4, 7.05), point(5.05, 5.6), point(8.5, 2.6),
  ...arc(landslide.x, landslide.z, surveyRadius, Math.PI, 3 * Math.PI, 44),
  point(11.75, -2.95), point(11.1, -5.25), point(9.3, -4.5), point(4.5, -4.5),
  point(1.2, -4.5), point(-0.55, -2.2), point(-5.35, -2.1), point(-8.4, -4.5), point(-13.8, -4.5),
];

export const COURSES = [
  {
    id: 'figure8',
    kind: 'figure8',
    title: 'Bay hình số 8',
    description: 'Cất cánh, bay vòng ngoài, giữ độ cao khi qua hai vòng số 8 và hạ cánh về bãi H.',
    map: new URL('../sa_hinh/so8.jpg', import.meta.url).href,
    mapRotation: -90,
    planDimensions: '45 × 27 m',
    width: 45,
    depth: 27,
    maxAltitude: 12,
    worldScale: 1,
    parTime: 65,
    start: figureStart,
    route: withHeadings(figureRoute),
    obstacles: [],
    zones: [],
    pads: [
      { x: -20, z: 0, radius: 1.5, label: 'H', kind: 'start' },
      { x: -20, z: -9, radius: 1.5, label: 'Hₐ', kind: 'auxiliary' },
      { x: -20, z: 9, radius: 1.5, label: 'Hᵦ', kind: 'auxiliary' },
    ],
    paths: [
      { kind: 'perimeter', width: 3, points: [point(-17, 0), point(-17, -9), point(18, -9), point(18, 9), point(-17, 9), point(-17, 0)] },
      { kind: 'figure8', width: 3, points: figurePath },
      { kind: 'connector', points: [point(-20, 0), point(-13, 0)] },
    ],
  },
  {
    id: 'rescue',
    kind: 'rescue',
    title: 'Phi công cứu hộ',
    description: 'Luồn gầm cầu, lách chướng ngại, khảo sát điểm sạt lở và tiếp tế qua vùng ngập.',
    map: new URL('../sa_hinh/cuuho.jpg', import.meta.url).href,
    mapRotation: 0,
    planDimensions: '6 × 3 × 3 m',
    // Uniformly enlarge the tabletop in the 3D world. The HUD converts measurements back to the plan scale.
    width: 36,
    depth: 18,
    maxAltitude: 18,
    worldScale: 6,
    parTime: 55,
    start: rescueStart,
    route: withHeadings(rescueRoute),
    obstacles: [
      { x: -9.05, z: 5.1, width: 0.95, depth: 4.85, bottom: 2.2, height: 2.85, kind: 'bridge' },
      { x: -9.05, z: 2.98, width: 0.64, depth: 0.58, height: 2.2, kind: 'pier' },
      { x: -9.05, z: 7.22, width: 0.64, depth: 0.58, height: 2.2, kind: 'pier' },
      { x: -3.6, z: 5.1, width: 0.55, depth: 0.55, height: 4.45, kind: 'pole' },
      { x: 2.4, z: 5.1, width: 0.55, depth: 0.55, height: 4.45, kind: 'pole' },
      { x: 8.4, z: 5.1, width: 0.55, depth: 0.55, height: 4.45, kind: 'pole' },
      { ...landslide, width: 2.5, depth: 2.15, height: 2.2, kind: 'landslide' },
      { x: -13.8, z: -4.5, width: 3.5, depth: 3.5, height: 1.85, kind: 'house' },
    ],
    zones: [
      { x: -2.25, z: -4.65, width: 29.7, depth: 6.85, kind: 'flood' },
      { x: -3.0, z: -4.50, width: 3.00, depth: 3.00, kind: 'no-fly' },
    ],
    pads: [
      { x: -14.4, z: 5.1, radius: 1.5, label: 'H', kind: 'start' },
      { x: 4.5, z: -4.5, radius: 1.5, label: 'Phao', kind: 'safe' },
      { x: -13.8, z: -4.5, y: 1.86, radius: 1.45, label: 'Tiếp tế', kind: 'drop' },
    ],
    paths: [{ kind: 'rescue', points: rescuePath }],
  },
];
