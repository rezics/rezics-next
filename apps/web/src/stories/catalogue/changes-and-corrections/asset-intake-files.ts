// A rippled surface with two triangles per cell, unrelated to the published lantern.
export function modelFile(linked = false): File {
  const columns = 313;
  const rows = 48;
  const stride = columns + 1;
  const positions = new Float32Array(stride * (rows + 1) * 3);
  const indices = new Uint16Array(columns * rows * 6);
  for (let y = 0; y <= rows; y++) {
    const z = 3 * Math.sin((Math.PI * y) / 12);
    for (let x = 0; x <= columns; x++) {
      const a = y * stride + x;
      const b = a + stride;
      positions.set([x, y, z], a * 3);
      if (x < columns && y < rows) indices.set([a, a + 1, b, b, a + 1, b + 1], (y * columns + x) * 6);
    }
  }
  const byteLength = positions.byteLength + indices.byteLength;
  const json = JSON.stringify({
    asset: { version: '2.0' },
    scene: 0,
    // Two placements share the same 30,048-triangle definition.
    scenes: [{ nodes: [0, 1] }],
    nodes: [{ mesh: 0 }, { mesh: 0, translation: [313, 0, 0] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: linked ? 0 : undefined }] }],
    ...(linked
      ? {
          textures: [{ source: 0 }],
          images: [{ uri: 'https://example.invalid/private-link.png' }],
          materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
          extensionsUsed: ['KHR_materials_unlit'],
        }
      : {}),
    buffers: [{ byteLength }],
    bufferViews: [
      { buffer: 0, byteLength: positions.byteLength, target: 34962 },
      { buffer: 0, byteOffset: positions.byteLength, byteLength: indices.byteLength, target: 34963 },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: positions.length / 3,
        type: 'VEC3',
        min: [0, 0, -3],
        max: [columns, rows, 3],
      },
      { bufferView: 1, componentType: 5123, count: indices.length, type: 'SCALAR' },
    ],
  });
  const padded = json.padEnd(Math.ceil(json.length / 4) * 4, ' ');
  const header = new Uint32Array([2, 28 + padded.length + byteLength, padded.length]);
  return new File(
    ['glTF', header, 'JSON', padded, new Uint32Array([byteLength]), 'BIN\0', positions, indices],
    'private-tide.glb',
    { type: 'model/gltf-binary' },
  );
}

export function imageFile(sprite: boolean): File {
  const sheet = document.createElement('canvas');
  sheet.width = 128;
  sheet.height = 64;
  const ctx = sheet.getContext('2d')!;
  ctx.fillStyle = '#112c4d';
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  // The same dimensions also fit a single illustration of the beacon at sea.
  if (!sprite) {
    ctx.fillStyle = '#3c738e';
    ctx.fillRect(0, 50, 128, 14);
    ctx.fillStyle = '#ffe8bb';
    ctx.fillRect(60, 23, 8, 27);
  }
  for (let i = 0; i < (sprite ? 8 : 1); i++) {
    const x = sprite ? 16 + (i % 4) * 32 : 64;
    const y = sprite ? 16 + Math.floor(i / 4) * 32 : 19;
    ctx.beginPath();
    ctx.arc(x, y, 8 + 5 * Math.sin((i * Math.PI) / 4), 0, Math.PI * 2);
    ctx.fillStyle = '#ffd574';
    ctx.fill();
  }
  const bytes = Uint8Array.from(atob(sheet.toDataURL().split(',')[1]!), (c) => c.charCodeAt(0));
  return new File([bytes], 'private-beacon.png', { type: 'image/png' });
}
