export type ModelError = 'limit' | 'external' | 'invalid' | 'graphics' | 'encoding';
export class ModelIssue extends Error {
  constructor(readonly reason: ModelError) {
    super(reason);
  }
}

export const maxBytes = 32 * 1024 * 1024;
const texture = /^data:image\/(?:png|jpeg|webp);base64,/i;
const binary = /^data:application\/(?:octet-stream|gltf-buffer);base64,/i;
const decoder = new TextDecoder();

type View = { buffer: number; byteOffset?: number; byteLength: number };
type Document = {
  buffers?: { byteLength: number; uri?: string }[];
  bufferViews?: View[];
  accessors?: { count: number }[];
  images?: { uri?: string; bufferView?: number; mimeType?: string }[];
  nodes?: {
    children?: number[];
    mesh?: number;
    extensions?: { EXT_mesh_gpu_instancing?: { attributes: Record<string, number> } };
  }[];
  skins?: { joints: number[] }[];
  animations?: { channels: unknown[] }[];
  meshes?: { primitives: unknown[] }[];
  extensionsUsed?: string[];
  extensionsRequired?: string[];
};

function bounded(count: number, max: number) {
  if (!Number.isSafeInteger(count) || count < 0 || count > max) throw new ModelIssue('limit');
}

/** The glTF loader may allocate from declared counts even with no backing buffer. */
export function embeddedViews(doc: Document) {
  const { buffers = [], bufferViews = [], nodes = [], images = [] } = doc;
  bounded(nodes.length, 8192);
  bounded(images.length, 64);
  bounded(doc.animations?.length ?? 0, 256);
  bounded(doc.animations?.reduce((total, item) => total + item.channels.length, 0) ?? 0, 16384);
  bounded(doc.meshes?.reduce((total, item) => total + item.primitives.length, 0) ?? 0, 4096);
  bounded(doc.skins?.reduce((total, item) => total + item.joints.length, 0) ?? 0, 8192);
  let entries = 0;
  for (const accessor of doc.accessors ?? []) {
    bounded(accessor.count, 4_000_000);
    entries += accessor.count;
  }
  bounded(entries, 8_000_000);
  bounded(
    buffers.reduce((total, item) => total + item.byteLength, 0),
    maxBytes,
  );
  bounded(
    bufferViews.reduce((total, item) => total + item.byteLength, 0),
    maxBytes * 2,
  );
  bounded(bufferViews.length, 16384);
  if (
    doc.extensionsUsed?.includes('KHR_draco_mesh_compression') ||
    doc.extensionsRequired?.some((name) =>
      ['EXT_meshopt_compression', 'KHR_meshopt_compression', 'KHR_texture_basisu', 'EXT_texture_avif'].includes(name),
    )
  ) {
    throw new ModelIssue('encoding');
  }

  // Reject cycles, shared children and pathologically deep scene trees before resolving dependencies.
  const parents = new Map<number, number>();
  let instances = 0;
  let draws = 0;
  for (const [index, node] of nodes.entries()) {
    if (node.mesh !== undefined) {
      const mesh = doc.meshes?.[node.mesh];
      if (!mesh) throw new ModelIssue('invalid');
      draws += mesh.primitives.length;
      const instance = node.extensions?.EXT_mesh_gpu_instancing;
      if (instance) {
        const attributes = Object.values(instance.attributes);
        const first = attributes[0];
        const count = first === undefined ? undefined : doc.accessors?.[first]?.count;
        if (!count || attributes.some((attribute) => doc.accessors?.[attribute]?.count !== count))
          throw new ModelIssue('invalid');
        instances += count * mesh.primitives.length;
      }
    }
    for (const child of node.children ?? []) {
      if (!Number.isSafeInteger(child) || !nodes[child] || parents.has(child)) throw new ModelIssue('invalid');
      parents.set(child, index);
    }
  }
  bounded(draws, 4096);
  bounded(instances, 65536);
  for (const child of parents.keys()) {
    let parent: number | undefined = child;
    for (let depth = 0; parent !== undefined; depth++) {
      bounded(depth, 256);
      parent = parents.get(parent);
    }
  }
  for (const image of images) {
    if (image.uri !== undefined) {
      if (typeof image.uri !== 'string' || !texture.test(image.uri)) throw new ModelIssue('external');
    } else if (
      image.bufferView === undefined ||
      !bufferViews[image.bufferView] ||
      !/^image\/(?:png|jpeg|webp)$/i.test(image.mimeType ?? '')
    ) {
      throw new ModelIssue('encoding');
    }
  }
  const local = buffers.map(({ byteLength, uri }) => {
    bounded(byteLength, maxBytes);
    if (uri === undefined) return;
    if (typeof uri !== 'string' || !binary.test(uri)) throw new ModelIssue('external');
    const raw = atob(uri.slice(uri.indexOf(',') + 1));
    if (raw.length !== byteLength) throw new ModelIssue('invalid');
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return bytes.buffer;
  });
  for (const { buffer, byteLength, byteOffset = 0 } of bufferViews) {
    const source = buffers[buffer];
    if (!source) throw new ModelIssue('invalid');
    bounded(byteOffset, source.byteLength);
    bounded(byteLength, source.byteLength - byteOffset);
  }
  // Native GLB binary chunks use the normal parser. No fetch is needed for data URIs.
  return (index: number) => {
    const { buffer, byteLength, byteOffset = 0 } = bufferViews[index]!;
    const bytes = local[buffer];
    return bytes ? Promise.resolve(bytes.slice(byteOffset, byteOffset + byteLength)) : null;
  };
}

export function imageSource(url: string) {
  if (url.startsWith('blob:') || texture.test(url)) return url;
  throw new ModelIssue('external');
}

export function checkStl(bytes: ArrayBuffer) {
  if (bytes.byteLength < 84) throw new ModelIssue('invalid');
  const faces = new DataView(bytes).getUint32(80, true);
  // Match the binary/ASCII decision before the loader allocates its vertex and normal buffers.
  if (84 + 50 * faces !== bytes.byteLength) {
    const head = new Uint8Array(bytes, 0, 9);
    const solid = [115, 111, 108, 105, 100];
    if (![0, 1, 2, 3, 4].some((offset) => solid.every((value, i) => head[i + offset] === value)))
      throw new ModelIssue('invalid');
  }
}

export function checkPly(bytes: ArrayBuffer) {
  const header = decoder.decode(bytes.slice(0, 65536)).split(/(?:\r\n|\r|\n)end_header(?:\r\n|\r|\n)/);
  if (header.length < 2 || !header[0]?.startsWith('ply')) throw new ModelIssue('invalid');
  // ASCII list lengths are consumed as unrestricted numbers. Admit the common vertex + face layout.
  const lines = header[0].split(/[\r\n]+/).map((line) => line.trim());
  let vertices = 0;
  let faces = 0;
  let list = false;
  for (const line of lines) {
    const [key, name, count, , property] = line.split(/\s+/);
    if (key === 'element') {
      bounded(Number(count), 2_000_000);
      if (name === 'vertex' && !vertices && !faces) vertices = Number(count);
      else if (name === 'face' && vertices && !faces) faces = Number(count);
      else throw new ModelIssue('encoding');
    }
    if (key === 'property' && faces && !list && name !== 'list') throw new ModelIssue('encoding');
    if (key === 'property' && name === 'list') {
      if (
        !faces ||
        list ||
        !['uint8', 'uchar'].includes(count ?? '') ||
        !/^vertex_ind(?:ices|ex)$/.test(property ?? '')
      )
        throw new ModelIssue('encoding');
      list = true;
    }
  }
  if (!vertices || (faces && !list)) throw new ModelIssue('invalid');
  if (list && lines.some((line) => /^format\s+ascii\b/.test(line))) {
    const body = decoder
      .decode(bytes)
      .slice(header[0].length)
      .replace(/^\s*end_header\s*/, '');
    let row = 0;
    for (const [line] of body.matchAll(/[^\r\n]+/g)) {
      if (!line.trim()) continue;
      if (++row > vertices && !/^\s*[34]\s+/.test(line)) throw new ModelIssue('encoding');
    }
    if (row !== vertices + faces) throw new ModelIssue('invalid');
  }
  return faces;
}
