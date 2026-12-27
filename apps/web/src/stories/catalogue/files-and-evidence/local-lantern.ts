function lanternFile(scene: object) {
  const json = JSON.stringify({ asset: { version: '2.0' }, ...scene });
  return new File([json], 'signal-lantern.gltf', { type: 'model/gltf+json' });
}

export function linkedLantern(): File {
  return lanternFile({ buffers: [{ uri: 'signal-lantern.bin', byteLength: 36 }] });
}

// A tilted cross-section lets the same lathe follow the bend of the handle.
function ring(radius: number, y: number, x = 0, z = 0, tilt = 0) {
  return {
    radius,
    point(angle: number) {
      const u = radius * Math.sin(angle);
      return [x + u * Math.cos(tilt), y - u * Math.sin(tilt), z + radius * Math.cos(angle)];
    },
  };
}

function sweep(out: number[], path: ReturnType<typeof ring>[], sides = 20) {
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    for (let j = 0; j < sides; j++) {
      const start = (2 * Math.PI * j) / sides;
      const end = (2 * Math.PI * (j + 1)) / sides;
      if (a.radius) out.push(...a.point(start), ...a.point(end), ...b.point(end));
      if (b.radius) out.push(...a.point(start), ...b.point(end), ...b.point(start));
    }
  }
}

/** A brass signal lantern with a fluted amber lens and an articulated carrying handle. */
export function localLantern(): File {
  const brass: number[] = [];
  const navy: number[] = [];
  const lens: number[] = [];
  const lamp: number[] = [];
  const handle: number[] = [];
  const shell = (out: number[], ...profile: [number, number][]) =>
    sweep(
      out,
      profile.map(([radius, y]) => ring(radius, y)),
    );

  shell(navy, [0, 0], [0.61, 0], [0.66, 0.06], [0.66, 0.24], [0.5, 0.41]);
  shell(brass, [0.66, 0.06], [0.68, 0.07], [0.68, 0.12], [0.66, 0.13]);
  shell(brass, [0.66, 0.22], [0.67, 0.24], [0.62, 0.28]);
  shell(brass, [0.5, 0.41], [0.61, 0.46], [0.61, 0.54], [0, 0.54]);
  shell(lamp, [0.19, 0.54], [0.29, 0.79], [0.29, 1.32], [0.13, 1.52], [0, 1.54]);
  const ribs: [number, number][] = Array.from({ length: 15 }, (_, i) => [i % 2 ? 0.51 : 0.48, 0.54 + i * 0.08]);
  shell(lens, ...ribs);
  shell(brass, [0.53, 1.07], [0.57, 1.07], [0.57, 1.1], [0.53, 1.1], [0.53, 1.07]);
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2 - Math.PI / 12;
    const post = (r: number, y: number) => ring(r, y, 0.55 * Math.sin(angle), 0.55 * Math.cos(angle));
    sweep(brass, [post(0.055, 0.54), post(0.035, 0.67), post(0.035, 1.53), post(0.055, 1.66)], 8);
  }
  shell(brass, [0, 1.66], [0.62, 1.66], [0.68, 1.76], [0.68, 1.8]);
  shell(navy, [0.68, 1.8], [0.31, 2.08], [0.25, 2.12], [0.25, 2.31]);
  shell(brass, [0.31, 2.08], [0.32, 2.09], [0.32, 2.14], [0.25, 2.14]);
  shell(brass, [0.25, 2.31], [0.32, 2.31], [0.32, 2.35], [0.22, 2.41], [0, 2.41]);

  const pivot = 1.71;
  const pin = (x: number, r: number) => ring(r, pivot, x, 0, Math.PI / 2);
  sweep(brass, [pin(-0.76, 0), pin(-0.76, 0.075), pin(0.76, 0.075), pin(0.76, 0)], 12);
  const arch = Array.from({ length: 21 }, (_, i) => {
    const a = (Math.PI * i) / 20;
    return ring(0.037, 0.56 + 0.71 * Math.sin(a), -0.71 * Math.cos(a), 0, a);
  });
  sweep(handle, [ring(0.037, 0, -0.71), ...arch, ring(0.037, 0, 0.71, 0, Math.PI)], 8);
  const times = Array.from({ length: 17 }, (_, i) => i / 4);
  const turns = times.flatMap((t) => {
    const halfAngle = 0.24 * Math.sin((t * Math.PI) / 2);
    return [Math.sin(halfAngle), 0, 0, Math.cos(halfAngle)];
  });

  const buffers: { byteLength: number; uri: string }[] = [];
  function floats(values: number[], type: 'VEC3' | 'SCALAR' | 'VEC4') {
    const data = new Float32Array(values);
    const size = { VEC3: 3, SCALAR: 1, VEC4: 4 }[type];
    const axes = Array.from({ length: size }, (_, axis) => data.filter((_, i) => i % size === axis));
    const bufferView = buffers.length;
    const uri = 'data:application/octet-stream;base64,' + btoa(String.fromCharCode(...new Uint8Array(data.buffer)));
    buffers.push({ byteLength: data.byteLength, uri });
    return {
      bufferView,
      componentType: 5126,
      count: data.length / size,
      type,
      min: axes.map((axis) => Math.min(...axis)),
      max: axes.map((axis) => Math.max(...axis)),
    };
  }
  const accessors = [brass, navy, lens, lamp, handle].map((points) => floats(points, 'VEC3'));
  accessors.push(floats(times, 'SCALAR'), floats(turns, 'VEC4'));
  const paint = (baseColorFactor: number[], metallicFactor: number, roughnessFactor: number) => ({
    pbrMetallicRoughness: { baseColorFactor, metallicFactor, roughnessFactor },
  });
  const primitive = (position: number, material: number) => ({ attributes: { POSITION: position }, material });
  return lanternFile({
    scene: 0,
    scenes: [{ nodes: [0, 1] }],
    nodes: [{ mesh: 0 }, { mesh: 1, name: 'Handle', translation: [0, pivot, 0] }],
    meshes: [{ primitives: [0, 1, 2, 3].map((i) => primitive(i, i)) }, { primitives: [primitive(4, 0)] }],
    materials: [
      paint([0.91, 0.44, 0.09, 1], 0.72, 0.28),
      paint([0.01, 0.036, 0.082, 1], 0.34, 0.32),
      { ...paint([1, 0.34, 0.025, 0.52], 0.08, 0.16), alphaMode: 'BLEND' },
      { ...paint([1, 0.76, 0.3, 1], 0, 0.44), emissiveFactor: [1, 0.51, 0.09] },
    ],
    buffers,
    bufferViews: buffers.map(({ byteLength }, buffer) => ({ buffer, byteLength })),
    accessors,
    animations: [
      {
        name: 'Swing',
        samplers: [{ input: 5, output: 6 }],
        channels: [{ sampler: 0, target: { node: 1, path: 'rotation' } }],
      },
    ],
  });
}
