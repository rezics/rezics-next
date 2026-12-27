/** One rigidly skinned survey robot. Only the second clip turns a joint. */
export function localRobot(): File {
  const teal = [0.015, 0.48, 0.45];
  const copper = [0.96, 0.32, 0.065];
  const ink = [0.008, 0.027, 0.05];
  const mint = [0.57, 1, 0.92];
  const positions: number[] = [];
  const colors: number[] = [];
  const joints: number[] = [];
  const weights: number[] = [];
  const indices: number[] = [];

  // Join two octagonal rims and a bevel around the front face.
  function part(rgb: number[], x: number, y: number, z: number, w: number, h: number, d: number, tilt = 0, joint = 0) {
    const start = positions.length / 3;
    const bevel = Math.min(w, h, d) * 0.12;
    const c = Math.cos(tilt);
    const s = Math.sin(tilt);
    for (const layer of [0, 1, 2]) {
      const inset = layer === 2 ? bevel : 0;
      const a = w / 2 - inset;
      const b = h / 2 - inset;
      const cut = Math.min(a, b) * 0.52;
      const depth = layer === 0 ? -d / 2 : layer === 1 ? d / 2 - bevel : d / 2;
      for (const [u, v] of [
        [-a + cut, -b],
        [a - cut, -b],
        [a, -b + cut],
        [a, b - cut],
        [a - cut, b],
        [-a + cut, b],
        [-a, b - cut],
        [-a, -b + cut],
      ] as const) {
        positions.push(x + c * u - s * v, y + s * u + c * v, z + depth);
        colors.push(...rgb);
        joints.push(joint, 0, 0, 0);
        weights.push(1, 0, 0, 0);
      }
    }
    for (let i = 0; i < 8; i++) {
      for (const base of [start, start + 8]) {
        const a = base + i;
        const b = base + ((i + 1) % 8);
        indices.push(a, b, b + 8, a, b + 8, a + 8);
      }
      if (i > 0 && i < 7) indices.push(start, start + i + 1, start + i, start + 16, start + 16 + i, start + 17 + i);
    }
  }

  // Compass, battery pack, helmet and beacon.
  part(ink, 0, 0.72, 0, 0.93, 0.32, 0.68);
  part(teal, 0, 1.25, 0, 1.15, 0.98, 0.8);
  part(copper, 0, 1.26, 0.42, 0.54, 0.54, 0.1);
  part(ink, 0, 1.26, 0.48, 0.41, 0.41, 0.06);
  part(mint, 0, 1.26, 0.52, 0.075, 0.3, 0.04, -0.55);
  part(ink, 0, 1.31, -0.46, 0.84, 0.74, 0.33);
  for (const y of [1.16, 1.31, 1.46]) part(copper, 0, y, -0.63, 0.55, 0.07, 0.04);
  part(ink, 0, 1.8, 0, 0.57, 0.28, 0.5);
  part(teal, 0, 2.32, 0, 1.57, 0.99, 0.98);
  part(ink, 0, 2.32, 0.49, 1.37, 0.73, 0.21);
  part(mint, 0, 2.19, 0.6, 0.19, 0.055, 0.04);
  part(ink, -0.38, 2.93, 0, 0.06, 0.38, 0.06, 0.24);
  part(copper, -0.42, 3.11, 0, 0.21, 0.21, 0.21);

  const reach = 0.6;
  const bend = Math.PI / 6;
  for (const side of [-1, 1]) {
    part(mint, side * 0.31, 2.37, 0.61, 0.2, 0.32, 0.06);
    part(mint, side * 0.116, 2.214, 0.6, 0.095, 0.051, 0.04, side * 0.66);
    part(copper, side * 0.79, 2.32, 0, 0.21, 0.51, 0.47);
    part(ink, side * 0.32, 0.44, 0, 0.27, 0.48, 0.33);
    part(copper, side * 0.32, 0.46, 0.17, 0.24, 0.22, 0.09);
    part(ink, side * 0.32, 0.08, 0.1, 0.55, 0.16, 0.75);
    part(teal, side * 0.32, 0.22, 0.1, 0.51, 0.24, 0.71);
    part(copper, side * 0.67, 1.55, 0, 0.35, 0.41, 0.48);
    part(ink, side * 0.87, 1.275, 0, 0.2, 0.68, 0.24, side * 0.63);
    part(copper, side * 1.07, 1, 0, 0.33, 0.33, 0.39);
    // Only the raised arm has moving armour and a wrist-mounted gripper.
    const angle = side > 0 ? bend : 0;
    const arm = (rgb: number[], u: number, down: number, w: number, h: number, d: number) => {
      const x = side * 1.07 + u * Math.cos(angle) + down * Math.sin(angle);
      const y = 1 + u * Math.sin(angle) - down * Math.cos(angle);
      part(rgb, x, y, 0, w, h, d, angle, side < 0 ? 0 : down < reach ? 1 : 2);
    };
    arm(teal, 0, 0.34, 0.3, 0.48, 0.32);
    arm(ink, 0, reach, 0.35, 0.16, 0.28);
    for (const u of [-0.12, 0.12]) arm(copper, u, 0.75, 0.1, 0.22, 0.2);
  }

  const buffers: { uri: string; byteLength: number }[] = [];
  function field(data: Float32Array | Uint8Array | Uint16Array, type: string, count = positions.length / 3) {
    const uri = 'data:application/octet-stream;base64,' + btoa(String.fromCharCode(...new Uint8Array(data.buffer)));
    const bufferView = buffers.push({ uri, byteLength: data.byteLength }) - 1;
    const componentType = data instanceof Float32Array ? 5126 : data instanceof Uint16Array ? 5123 : 5121;
    return { bufferView, type, count, componentType };
  }
  const points = new Float32Array(positions);
  const axes = [0, 1, 2].map((axis) => points.filter((_, i) => i % 3 === axis));
  const wrist = [reach * Math.sin(bend), -reach * Math.cos(bend), 0] as const;
  const inverse = (x: number, y: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, 0, 1];
  const bind = [...inverse(0.67, 1.55), ...inverse(1.07, 1), ...inverse(1.07 + wrist[0], 1 + wrist[1])];
  const times = Array.from({ length: 9 }, (_, i) => i / 4);
  const turn = times.flatMap((t) => [0, Math.sin((Math.PI * t) / 2), 0, Math.cos((Math.PI * t) / 2)]);
  const wave = times.flatMap((t) => {
    const half = 0.59 * (1 - Math.cos(Math.PI * t));
    return [0, 0, Math.sin(half), Math.cos(half)];
  });
  const clip = (name: string, node: number, output: number) => ({
    name,
    samplers: [{ input: 6, output }],
    channels: [{ sampler: 0, target: { node, path: 'rotation' } }],
  });
  const attributes = { POSITION: 0, COLOR_0: 1, JOINTS_0: 2, WEIGHTS_0: 3 };
  const model = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0, 1] }],
    nodes: [
      { name: 'Turntable', children: [2] },
      { name: 'Surveyor', mesh: 0, skin: 0 },
      { name: 'Shoulder', translation: [0.67, 1.55, 0], children: [3] },
      { name: 'Elbow', translation: [0.4, -0.55, 0], children: [4] },
      { name: 'Wrist', translation: wrist },
    ],
    skins: [{ skeleton: 2, joints: [2, 3, 4], inverseBindMatrices: 5 }],
    meshes: [{ primitives: [{ attributes, indices: 4, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { metallicFactor: 0.22, roughnessFactor: 0.38 } }],
    animations: [clip('Turn', 0, 7), clip('Bend', 3, 8)],
    accessors: [
      { ...field(points, 'VEC3'), min: axes.map((a) => Math.min(...a)), max: axes.map((a) => Math.max(...a)) },
      field(new Float32Array(colors), 'VEC3'),
      field(new Uint8Array(joints), 'VEC4'),
      field(new Float32Array(weights), 'VEC4'),
      field(new Uint16Array(indices), 'SCALAR', indices.length),
      field(new Float32Array(bind), 'MAT4', 3),
      { ...field(new Float32Array(times), 'SCALAR', times.length), min: [0], max: [2] },
      field(new Float32Array(turn), 'VEC4', times.length),
      field(new Float32Array(wave), 'VEC4', times.length),
    ],
    buffers,
    bufferViews: buffers.map(({ byteLength }, buffer) => ({ buffer, byteLength })),
  };
  return new File([JSON.stringify(model)], 'survey-robot.gltf', { type: 'model/gltf+json' });
}
