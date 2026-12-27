// Original Storybook examples, unrelated to any catalogue version.
function lighthouse() {
  const red = [0.85, 0.045, 0.025];
  const white = [0.96, 0.93, 0.8];
  const slate = [0.045, 0.12, 0.2];
  const vertices: number[] = [];

  // Revolve the profile in eight facets, interleaving position and linear RGB.
  let radius = 0;
  let height = 0;
  function band(nextRadius: number, nextHeight: number, color: number[]) {
    for (let i = 0; i < 8; i++) {
      const point = (r: number, y: number, step: number) => {
        const angle = (step * Math.PI) / 4;
        return [r * Math.sin(angle), y, r * Math.cos(angle), ...color];
      };
      const a = point(radius, height, i);
      const b = point(radius, height, i + 1);
      const c = point(nextRadius, nextHeight, i + 1);
      const d = point(nextRadius, nextHeight, i);
      if (radius) vertices.push(...a, ...b, ...c);
      if (nextRadius) vertices.push(...a, ...c, ...d);
    }
    radius = nextRadius;
    height = nextHeight;
  }
  band(1, 0, slate);
  band(0.9, 0.35, slate);
  band(0.8, 0.35, slate);
  band(0.72, 1, white);
  band(0.64, 1.65, red);
  band(0.56, 2.3, white);
  band(0.48, 2.95, red);
  band(0.76, 3.1, slate);
  band(0.76, 3.25, slate);
  band(0.45, 3.25, slate);
  band(0.45, 3.95, [1, 0.52, 0.03]);
  band(0.7, 3.95, slate);
  band(0, 4.5, red);

  const bytes = new Uint8Array(new Float32Array(vertices).buffer);
  const uri = 'data:application/octet-stream;base64,' + btoa(String.fromCharCode(...bytes));
  const attribute = { bufferView: 0, componentType: 5126, count: vertices.length / 6, type: 'VEC3' };
  const model = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, COLOR_0: 1 }, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { metallicFactor: 0 } }],
    buffers: [{ uri, byteLength: bytes.byteLength }],
    bufferViews: [{ buffer: 0, byteLength: bytes.byteLength, byteStride: 24 }],
    accessors: [
      { ...attribute, min: [-1, 0, -1], max: [1, 4.5, 1] },
      { ...attribute, byteOffset: 12 },
    ],
  };
  return new File([JSON.stringify(model)], 'striped-lighthouse.gltf', { type: 'model/gltf+json' });
}

function sailboat() {
  const lines = ['o Sailboat'];
  // Extrude counterclockwise outlines. Negative OBJ indices refer to the most recent vertices.
  function prism(depth: number, rgb: string, outline: [number, number][]) {
    const n = outline.length;
    for (const z of [-depth, depth]) {
      for (const [x, y] of outline) lines.push(`v ${x} ${y} ${z} ${rgb}`);
    }
    const front = outline.map((_, i) => i - n);
    const back = front.map((i) => i - n);
    lines.push(`f ${front.join(' ')}`, `f ${back.reverse().join(' ')}`);
    for (const i of front) {
      const next = i === -1 ? -n : i + 1;
      lines.push(`f ${i} ${i - n} ${next - n} ${next}`);
    }
  }
  prism(0.48, '0.04 0.68 0.75', [
    [-1.65, 0],
    [1.25, 0],
    [2.2, 0.65],
    [-2, 0.65],
  ]);
  prism(0.05, '0.9 0.68 0.35', [
    [-0.15, 0.65],
    [-0.05, 0.65],
    [-0.05, 3.95],
    [-0.15, 3.95],
  ]);
  prism(0.035, '1 0.73 0.1', [
    [-1.85, 0.85],
    [-0.25, 0.85],
    [-0.25, 3.5],
  ]);
  prism(0.035, '1 0.96 0.78', [
    [0.05, 0.85],
    [1.95, 0.85],
    [0.05, 3.15],
  ]);
  prism(0.025, '1 0.24 0.12', [
    [-0.95, 3.76],
    [-0.15, 3.57],
    [-0.15, 3.95],
  ]);
  return new File([lines.join('\n')], 'golden-sailboat.obj', { type: 'model/obj' });
}

export function localModels(): [File, File] {
  return [lighthouse(), sailboat()];
}

export function incompleteModel() {
  return new File(['{}'], 'incomplete.gltf', { type: 'model/gltf+json' });
}

// One striped life ring, repeated in four rows of five.
export function repeatedModel(): File {
  const vertices: number[] = [];
  for (let i = 0; i < 60; i++) {
    const color = i % 15 < 4 ? [1, 0.96, 0.86] : [1, 0.09, 0.01];
    function point(segment: number, step: number) {
      const angle = (segment * 2 * Math.PI) / 60;
      const tube = (step * 2 * Math.PI) / 25;
      const radius = 0.75 + 0.25 * Math.cos(tube);
      return [radius * Math.cos(angle), radius * Math.sin(angle), 0.25 * Math.sin(tube), ...color];
    }
    for (let j = 0; j < 25; j++) {
      const a = point(i, j);
      const b = point(i + 1, j);
      const c = point(i + 1, j + 1);
      const d = point(i, j + 1);
      vertices.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  }

  const bin = new Float32Array(vertices);
  const depth = Math.fround(0.25 * Math.sin((12 * Math.PI) / 25));
  const attribute = { bufferView: 0, componentType: 5126, count: vertices.length / 6, type: 'VEC3' };
  const nodes = Array.from({ length: 20 }, (_, i) => ({
    mesh: 0,
    translation: [(i % 5) * 2.4, Math.floor(i / 5) * 2.4, 0],
  }));
  const json = JSON.stringify({
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes: [{ primitives: [{ attributes: { POSITION: 0, COLOR_0: 1 }, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { metallicFactor: 0 } }],
    buffers: [{ byteLength: bin.byteLength }],
    bufferViews: [{ buffer: 0, byteLength: bin.byteLength, byteStride: 24 }],
    accessors: [
      { ...attribute, min: [-1, -1, -depth], max: [1, 1, depth] },
      { ...attribute, byteOffset: 12 },
    ],
  });

  // GLB 2.0 with a space-padded ASCII JSON chunk and a single embedded BIN chunk.
  const padded = json.padEnd(Math.ceil(json.length / 4) * 4);
  const header = new Uint32Array([0x46546c67, 2, 28 + padded.length + bin.byteLength, padded.length, 0x4e4f534a]);
  const chunk = new Uint32Array([bin.byteLength, 0x004e4942]);
  return new File([header, padded, chunk, bin], 'life-rings.glb', { type: 'model/gltf-binary' });
}
