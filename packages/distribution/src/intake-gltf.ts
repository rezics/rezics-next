import { requireHeader as check, type TechnicalFacts } from './intake-media.ts';

type Row = Record<string, unknown>;
type Image = { index: number; path?: string; format?: string; channels: Set<string> };
type Material = { index: number; facts: TechnicalFacts; images: Set<Image> };
type Assignments = Map<number, string[]>;
type Sidecar = { size: number; format?: string };
const variantKey = 'KHR_materials_variants';
export type IntakeIssue = {
  path: string;
  pointer: string;
  reason: 'missing' | 'outside' | 'unsupported' | 'extension';
  extension?: string;
};

function row(x: unknown): Row {
  check(x !== null && typeof x === 'object' && !Array.isArray(x));
  return x as Row;
}
function list(x: unknown, limit: number) {
  if (x === undefined) return [];
  check(Array.isArray(x) && x.length <= limit);
  return x.map(row);
}
function integer(value: unknown, min = 0, max = 0xffffffff) {
  check(typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max);
  return value;
}
function at<T>(rows: T[], index: unknown) {
  return rows[integer(index, 0, rows.length - 1)]!;
}
function materialVariants(source: Row) {
  if (source.extensions === undefined) return;
  const extension = row(source.extensions)[variantKey];
  if (extension !== undefined) return row(extension);
}
function assign(target: Assignments, material: number, primitive: string) {
  const locations = target.get(material);
  if (locations) locations.push(primitive);
  else target.set(material, [primitive]);
}
function document(bytes: Uint8Array, binary: boolean) {
  let json = bytes,
    bin = 0;
  if (binary) {
    const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    check(
      bytes.length >= 20 &&
        data.getUint32(0) === 0x676c5446 &&
        data.getUint32(4, true) === 2 &&
        data.getUint32(8, true) === bytes.length,
    );
    const size = data.getUint32(12, true);
    check(size > 0 && size % 4 === 0 && size + 20 <= bytes.length && data.getUint32(16) === 0x4a534f4e);
    json = bytes.subarray(20, size + 20);
    if (size + 20 < bytes.length) {
      check(size + 28 <= bytes.length && data.getUint32(size + 24, true) === 0x004e4942);
      bin = data.getUint32(size + 20, true);
      check(bin % 4 === 0 && bin + size + 28 === bytes.length);
    }
  }
  check(json.length <= 8 * 1024 * 1024);
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(json));
  } catch {
    throw new Error('Unreadable glTF document.');
  }
  const doc = row(value);
  check(row(doc.asset).version === '2.0');
  return { doc, bin };
}

// Resolve only within the caller's virtual namespace. No URL resolution or native path access.
function relative(path: string, uri: string) {
  if (uri.length > 2048 || /[:?#\\]/.test(uri) || uri.startsWith('/')) return;
  const parts = path.split('/').slice(0, -1);
  for (const component of uri.split('/')) {
    let value: string;
    try {
      value = decodeURIComponent(component);
    } catch {
      return;
    }
    if (!value || /[\\/:?#\x00-\x1f]/.test(value)) return;
    if (value === '..') {
      if (!parts.pop()) return;
    } else if (value !== '.') parts.push(value);
  }
  return parts.join('/');
}

export function inspectGltf(path: string, bytes: Uint8Array, sidecars: ReadonlyMap<string, Sidecar>) {
  const binary = /\.glb$/i.test(path);
  const { doc, bin } = document(bytes, binary);
  const issues: IntakeIssue[] = [];
  const issue = (pointer: string, reason: IntakeIssue['reason']) => issues.push({ path, pointer, reason });
  const variantRoot = materialVariants(doc);
  for (const key of ['extensionsUsed', 'extensionsRequired']) {
    const names = doc[key] === undefined ? [] : doc[key];
    check(Array.isArray(names) && names.length <= 128);
    let declared = false;
    names.forEach((name, index) => {
      if (name === variantKey) {
        check(variantRoot && !declared);
        declared = true;
        return;
      }
      const pointer = '/' + key + '/' + index;
      if (typeof name === 'string' && /^[A-Za-z0-9_]{1,96}$/.test(name))
        issues.push({ path, pointer, reason: 'extension', extension: name });
      else issue(pointer, 'extension');
    });
    if (key === 'extensionsUsed' && variantRoot) check(declared);
  }
  const variants = list(variantRoot?.variants, 96).map(({ name }, index) => {
    check(
      typeof name === 'string' && name.length > 0 && name.length <= 64 && name.trim() === name && name.isWellFormed(),
    );
    return {
      name,
      pointer: '/extensions/' + variantKey + '/variants/' + index,
      materials: new Map<number, string[]>(),
    };
  });
  if (variantRoot) check(variants.length);
  function local(uri: string, pointer: string) {
    const name = relative(path, uri);
    if (!name || name === path) issue(pointer, 'outside');
    else if (!sidecars.has(name)) issue(pointer, 'missing');
    else return name;
  }

  const buffers = new Set<string>();
  const sizes = list(doc.buffers, 64).map(({ uri, byteLength }, i) => {
    const size = integer(byteLength, 1);
    if (uri === undefined) check(i === 0 && bin >= size && bin - size <= 3);
    else {
      check(typeof uri === 'string');
      if (!uri.startsWith('data:')) {
        const name = local(uri, '/buffers/' + i + '/uri');
        if (name) {
          check(sidecars.get(name)!.size === size);
          buffers.add(name);
        }
      }
    }
    return size;
  });
  const views = list(doc.bufferViews, 16384);
  for (const view of views) {
    check(integer(view.byteOffset ?? 0) + integer(view.byteLength, 1) <= at(sizes, view.buffer));
  }
  const accessors = list(doc.accessors, 16384);
  function count(index: unknown, type: string) {
    const entry = at(accessors, index);
    check(entry.type === type);
    if (entry.bufferView !== undefined) at(views, entry.bufferView);
    return integer(entry.count, 1);
  }
  const imageRows = list(doc.images, 96),
    textureRows = list(doc.textures, 256),
    images = new Map<number, Image>();
  function textured(slot: unknown, role: string, material: Material) {
    if (slot === undefined) return;
    const textureIndex = integer(row(slot).index);
    const texture = at(textureRows, textureIndex);
    if (texture.source === undefined) {
      issue('/textures/' + textureIndex + '/source', 'unsupported');
      return;
    }
    const index = integer(texture.source);
    const source = at(imageRows, index);
    let image = images.get(index);
    if (!image) {
      image = { index, channels: new Set() };
      const pointer = '/images/' + index;
      if (source.uri !== undefined) {
        check(typeof source.uri === 'string' && source.bufferView === undefined);
        if (source.uri.startsWith('data:')) {
          const format = /^data:(image\/(?:jpeg|png|webp));base64,/.exec(source.uri)?.[1];
          if (format) image.format = format;
          else issue(pointer + '/uri', 'unsupported');
        } else {
          const target = local(source.uri, pointer + '/uri');
          if (target) {
            const format = sidecars.get(target)!.format;
            if (format === 'image/png' || format === 'image/jpeg' || format === 'image/webp') {
              image.path = target;
              image.format = format;
            } else issue(pointer, 'unsupported');
          }
        }
      } else {
        at(views, source.bufferView);
        if (typeof source.mimeType === 'string' && /^image\/(jpeg|png|webp)$/.test(source.mimeType))
          image.format = source.mimeType;
        else issue(pointer + '/mimeType', 'unsupported');
      }
      images.set(index, image);
    }
    image.channels.add(role);
    material.images.add(image);
  }
  const materialRows = list(doc.materials, 96),
    materials = new Map<number, Material>();
  function includeMaterial(index: number) {
    if (materials.has(index)) return;
    const source = at(materialRows, index);
    const material: Material = { index, facts: {}, images: new Set() };
    if (source.alphaMode !== undefined) {
      check(source.alphaMode === 'MASK' || source.alphaMode === 'BLEND' || source.alphaMode === 'OPAQUE');
      material.facts.alphaMode = source.alphaMode;
    }
    if (source.pbrMetallicRoughness !== undefined) {
      const pbr = row(source.pbrMetallicRoughness);
      material.facts.shadingModel = 'PBR metallic-roughness';
      textured(pbr.baseColorTexture, 'base color', material);
      textured(pbr.metallicRoughnessTexture, 'metallic-roughness', material);
    }
    textured(source.normalTexture, 'normal', material);
    textured(source.emissiveTexture, 'emissive', material);
    textured(source.occlusionTexture, 'occlusion', material);
    materials.set(index, material);
  }

  const meshes = list(doc.meshes, 4096);
  const positions = new Set<number>(),
    uvs = new Set<string>();
  const defaults: Assignments = new Map();
  let triangleCount = 0,
    vertexCount = 0,
    assignments = 0,
    primitives = 0;
  for (const [meshIndex, mesh] of meshes.entries()) {
    const parts = list(mesh.primitives, 4096);
    check(parts.length > 0 && (primitives += parts.length) <= 4096);
    for (const [primitiveIndex, primitive] of parts.entries()) {
      const attributes = row(primitive.attributes);
      const position = integer(attributes.POSITION);
      const vertices = count(position, 'VEC3');
      if (!positions.has(position)) vertexCount += vertices;
      positions.add(position);
      for (const [key, index] of Object.entries(attributes))
        if (/^TEXCOORD_[0-9]+$/.test(key)) {
          check(count(index, 'VEC2') === vertices);
          uvs.add(key);
        }
      const elements = primitive.indices === undefined ? vertices : count(primitive.indices, 'SCALAR');
      const mode = integer(primitive.mode ?? 4, 0, 6);
      if (mode === 4) {
        check(elements % 3 === 0);
        triangleCount += elements / 3;
      } else if (mode === 5 || mode === 6) {
        check(elements >= 3);
        triangleCount += elements - 2;
      }
      const address = meshIndex + '/' + primitiveIndex;
      if (primitive.material !== undefined) {
        const material = integer(primitive.material);
        includeMaterial(material);
        if (variantRoot) assign(defaults, material, address);
      }
      const extension = materialVariants(primitive);
      if (!extension) continue;
      const mappings = list(extension.mappings, variants.length);
      check(mappings.length);
      // Keep sparse overrides. A variant can choose at most one material on this primitive.
      const seen = new Set<number>();
      for (const mapping of mappings) {
        const material = integer(mapping.material);
        const indices = mapping.variants;
        check(mapping.name === undefined || typeof mapping.name === 'string');
        check(Array.isArray(indices) && indices.length && indices.length <= variants.length);
        check((assignments += indices.length) <= 4096);
        includeMaterial(material);
        for (const index of indices) {
          const variant = at(variants, index);
          check(!seen.has(index));
          seen.add(index);
          assign(variant.materials, material, address);
        }
      }
    }
  }
  const nodes = list(doc.nodes, 8192),
    skins = list(doc.skins, 64),
    rigs = new Map<number, number>();
  for (const node of nodes) {
    if (node.mesh !== undefined) at(meshes, node.mesh);
    if (node.skin === undefined) continue;
    const index = integer(node.skin);
    check(node.mesh !== undefined);
    if (rigs.has(index)) continue;
    const joints = at(skins, index).joints;
    check(
      Array.isArray(joints) && joints.length > 0 && joints.length <= 8192 && new Set(joints).size === joints.length,
    );
    for (const joint of joints) at(nodes, joint);
    rigs.set(index, joints.length);
  }
  const animations = list(doc.animations, 96);
  for (const clip of animations) {
    const samplers = list(clip.samplers, 4096),
      channels = list(clip.channels, 4096);
    check(channels.length);
    for (const channel of channels) {
      const sampler = at(samplers, channel.sampler);
      count(sampler.input, 'SCALAR');
      at(accessors, sampler.output);
      const target = row(channel.target);
      if (target.node !== undefined) at(nodes, target.node);
    }
  }
  return {
    format: binary ? 'model/gltf-binary' : 'model/gltf+json',
    facts: {
      triangleCount,
      vertexCount,
      meshCount: meshes.length,
      materialCount: materials.size,
      uvSetCount: uvs.size,
    },
    images,
    materials,
    defaults,
    variants,
    rigs,
    animations: animations.length,
    buffers,
    issues,
  };
}
