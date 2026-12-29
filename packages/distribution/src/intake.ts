import { classifyArtifactSource } from './artifacts.ts';
import { inspectGltf, type IntakeIssue } from './intake-gltf.ts';
import { inspectMedia, type TechnicalFacts, type ParticleReader } from './intake-media.ts';

export type { IntakeIssue };
export const intakeLimits = { files: 64, perFile: 64 * 1024 ** 2, total: 128 * 1024 ** 2, records: 1536 } as const;
export type IntakeFile = { path: string; bytes: Uint8Array };
export type IntakeOptions = {
  version: string;
  pack?: string;
  publicBase?: string;
  imageKind?: 'texture' | 'art' | 'sprite' | 'ui' | 'icon';
  particles?: ParticleReader;
};
type Part = { property: { id: string }; value: { type: 'value'; content: string | { amount: string; unit: string } } };
type Claim = Part & { qualifiers?: Part[] };
// Reserve 8 KiB of the 64 KiB creation receipt for label, measurements and metadata.
// With four-digit indices the projected row and location cost at most 344 and 111 bytes.
const materialBudget = { bytes: 56 * 1024, link: 352, location: 112, qualifiers: 16 } as const;
export type IntakeRecord = {
  id: string;
  source: { path: string; pointer?: string } | null;
  item: { type: string; labels: { en: string }; statements: Record<string, Claim[]> };
};
export type IntakePin = {
  path: string;
  size: number;
  sha256: string;
  fileId: string;
  versionId?: string;
  format?: string;
};
export type AssetIntake = {
  files: IntakePin[];
  duplicates: Array<{ sha256: string; size: number; paths: string[] }>;
  issues: IntakeIssue[];
  records: IntakeRecord[];
};

const reserved = /[\\\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/u;
function label(value: string, max: number) {
  if (typeof value !== 'string' || !value || value.length > max || reserved.test(value) || value.trim() !== value)
    throw new Error('Choose a short, single-line name or version.');
  return value;
}
export function intakePath(value: string) {
  label(value, 768);
  if (
    /[:?#]/.test(value) ||
    value.split('/').some((part) => !part || part === '.' || part === '..' || part.trim() !== part || part.length > 160)
  )
    throw new Error('Choose a relative file name with ordinary path components.');
  return value;
}
function urlFor(path: string, base: string) {
  if (!base.endsWith('/') || base.includes('?') || !classifyArtifactSource(base) || new URL(base).href !== base)
    throw new Error('Choose a canonical public HTTPS folder with a trailing slash.');
  const url = base + path.split('/').map(encodeURIComponent).join('/');
  if (!classifyArtifactSource(url)) throw new Error('Invalid published file address.');
  return url;
}

async function digest(bytes: Uint8Array<ArrayBuffer>) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
const second = 'http://www.wikidata.org/entity/Q11574';
const units: Record<string, string> = {
  clipDuration: second,
  particleLifetime: second,
  emissionRate: 'https://rezics.com/vocab/particlesPerSecond',
  sampleRate: 'https://rezics.com/vocab/hertz',
  bitDepth: 'https://rezics.com/vocab/bit',
  pixelWidth: 'https://rezics.com/vocab/pixel',
  pixelHeight: 'https://rezics.com/vocab/pixel',
};
function part(id: string, content: Part['value']['content']): Part {
  return { property: { id }, value: { type: 'value', content } };
}
function claim(entry: IntakeRecord, id: string, content: Part['value']['content'], qualifiers?: Part[]) {
  const rows = (entry.item.statements[id] ??= []);
  rows.push({ ...part(id, content), ...(qualifiers ? { qualifiers } : {}) });
}
function measurements(entry: IntakeRecord, facts: TechnicalFacts) {
  for (const [property, value] of Object.entries(facts)) {
    const number = typeof value === 'number' ? value.toFixed(9).replace(/\.?0+$/, '') : undefined;
    if (typeof value === 'number' && value > 0 && number === '0') continue;
    claim(
      entry,
      'rezics:' + property,
      typeof value === 'string' ? value : { amount: '+' + number, unit: units[property] ?? '1' },
    );
  }
}
function group(pins: IntakePin[]) {
  const byHash = new Map<string, AssetIntake['duplicates'][number]>();
  for (const { path, size, sha256 } of pins) {
    const match = byHash.get(sha256);
    if (!match) byHash.set(sha256, { sha256, size, paths: [path] });
    else if (match.size === size) match.paths.push(path);
    else throw new Error('Conflicting file sizes for a single SHA-256 digest.');
  }
  return [...byHash.values()].filter((match) => match.paths.length > 1);
}

/** Produce a private review graph. Only caller-provided bytes can satisfy a file reference.
 * IDs are local placeholders for this exact review, including when two files have identical content. */
export async function draftAssetIntake(inputs: readonly IntakeFile[], options: IntakeOptions): Promise<AssetIntake> {
  const version = label(options.version, 40);
  if (options.pack !== undefined) label(options.pack, 160);
  const imageKind = options.imageKind ?? 'art';
  if (!['texture', 'art', 'sprite', 'ui', 'icon'].includes(imageKind))
    throw new Error('Choose a supported image kind.');
  if (!inputs.length || inputs.length > intakeLimits.files) throw new Error('Choose between 1 and 64 files.');
  const names = new Set<string>();
  let total = 0;
  const files = inputs
    .map(({ path, bytes }) => {
      intakePath(path);
      if (
        names.has(path) ||
        !(bytes instanceof Uint8Array) ||
        !bytes.length ||
        bytes.length > intakeLimits.perFile ||
        (total += bytes.length) > intakeLimits.total
      )
        throw new Error('Duplicate path or invalid intake size.');
      names.add(path);
      return { path, bytes: new Uint8Array(bytes), name: path.split('/').at(-1)! };
    })
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

  const sources = new Map<string, { size: number; format?: string }>();
  const media = new Map(
    files.map(({ path, bytes }) => {
      const info = inspectMedia(path, bytes, options.particles);
      sources.set(path, { size: bytes.length, format: info?.format });
      return [path, info] as const;
    }),
  );
  const gltf = new Map<string, ReturnType<typeof inspectGltf>>();
  const issues: IntakeIssue[] = [];
  const textures = new Set<string>();
  const hashes = new Map<string, string>();
  for (const { path, bytes } of files) {
    if (/\.(?:glb|gltf)$/i.test(path)) {
      const model = inspectGltf(path, bytes, sources);
      gltf.set(path, model);
      for (const image of model.images.values()) if (image.path) textures.add(image.path);
      issues.push(...model.issues);
    }
    hashes.set(path, await digest(bytes));
  }

  const seed = await digest(
    new TextEncoder().encode(JSON.stringify([version, options.pack, options.publicBase, imageKind, [...hashes]])),
  );
  const records: IntakeRecord[] = [];
  function record(type: string, name: string, source: IntakeRecord['source']) {
    if (records.length >= intakeLimits.records) throw new Error('Split the submission into smaller batches.');
    const id =
      seed.slice(0, 8) +
      '-' +
      seed.slice(8, 12) +
      '-8' +
      seed.slice(12, 15) +
      '-8' +
      seed.slice(15, 18) +
      '-' +
      (records.length + 1).toString(16).padStart(12, '0');
    const entry: IntakeRecord = { id, source, item: { type, labels: { en: label(name, 250) }, statements: {} } };
    records.push(entry);
    return entry;
  }
  function asset(
    name: string,
    kind: string,
    facts: TechnicalFacts,
    origin: NonNullable<IntakeRecord['source']>,
    format?: string,
  ) {
    const parent = record('rezics:CreativeAsset', name, origin);
    const revision = record('rezics:AssetVersion', name + ' ' + version, origin);
    claim(parent, 'rezics:assetKind', kind);
    claim(revision, 'rezics:assetKind', kind);
    claim(revision, 'rezics:versionOfAsset', parent.id);
    claim(revision, 'rezics:versionLabel', version);
    if (format) claim(revision, 'schema:encodingFormat', format);
    measurements(revision, facts);
    return revision;
  }
  const pins = new Map<string, IntakePin>(),
    assets = new Map<string, IntakeRecord>();
  for (const { path, name, bytes } of files) {
    const format = gltf.get(path)?.format ?? media.get(path)?.format;
    const file = record('schema:MediaObject', name, { path });
    const pin: IntakePin = {
      path,
      size: bytes.length,
      sha256: hashes.get(path)!,
      fileId: file.id,
      ...(format ? { format } : {}),
    };
    claim(file, 'wdt:P3575', { amount: '+' + pin.size, unit: 'http://www.wikidata.org/entity/Q8799' });
    claim(file, 'wdt:P4092', pin.sha256, [part('rezics:hashAlgorithm', 'SHA-256')]);
    if (format) claim(file, 'schema:encodingFormat', format);
    if (options.publicBase !== undefined) claim(file, 'schema:contentUrl', urlFor(path, options.publicBase));
    pins.set(path, pin);
    const info = media.get(path);
    if (!info) continue;
    const kind = info.kind === 'art' ? (textures.has(path) ? 'texture' : imageKind) : info.kind;
    const revision = asset(name, kind, info.facts, { path }, format);
    pin.versionId = revision.id;
    claim(revision, 'rezics:hasFile', file.id);
    assets.set(path, revision);
  }

  for (const [path, model] of gltf) {
    const name = path.split('/').at(-1)!;
    function component(kind: string, key: string, index: number, facts: TechnicalFacts, format?: string) {
      return asset(
        name + ' · ' + kind + ' ' + (index + 1),
        kind,
        facts,
        { path, pointer: '/' + key + '/' + index },
        format,
      );
    }
    const materials = new Map<number, IntakeRecord>(),
      texturesByIndex = new Map<number, IntakeRecord>();
    for (const image of model.images.values()) {
      if (!image.format) continue;
      const texture = image.path
        ? assets.get(image.path)!
        : component('texture', 'images', image.index, {}, image.format);
      for (const channel of image.channels) {
        if (!texture.item.statements['rezics:textureChannel']?.some((row) => row.value.content === channel))
          claim(texture, 'rezics:textureChannel', channel);
      }
      texturesByIndex.set(image.index, texture);
    }
    for (const item of model.materials.values()) {
      const material = component('material', 'materials', item.index, item.facts);
      const targets = new Set([...item.images].map((i) => texturesByIndex.get(i.index)?.id));
      for (const id of targets) if (id) claim(material, 'rezics:usesTexture', id);
      materials.set(item.index, material);
    }
    function bindMaterials(holder: IntakeRecord, assignments: Map<number, string[]>, otherLinks: number) {
      const { bytes, link, location, qualifiers } = materialBudget;
      let cost = otherLinks * link;
      for (const locations of assignments.values())
        cost += Math.ceil(locations.length / qualifiers) * link + locations.length * location;
      if (cost > bytes) throw new Error('Too many material assignments on one model or variant.');
      for (const [index, locations] of assignments) {
        // Keep each mesh and primitive together even when a material covers several locations.
        for (let start = 0; start < locations.length; start += qualifiers) {
          const group = locations.slice(start, start + qualifiers);
          claim(
            holder,
            'rezics:usesMaterial',
            materials.get(index)!.id,
            group.map((address) => part('rezics:meshPrimitive', address)),
          );
        }
      }
    }
    const rigs = [...model.rigs].map(([i, boneCount]) => component('rig', 'skins', i, { boneCount }));
    const clips = Array.from({ length: model.animations }, (_, i) => component('animation', 'animations', i, {}));
    const revision = asset(name, 'model', model.facts, { path }, model.format);
    const pin = pins.get(path)!;
    pin.versionId = revision.id;
    claim(revision, 'rezics:hasFile', pin.fileId);
    for (const file of model.buffers) claim(revision, 'rezics:hasFile', pins.get(file)!.fileId);
    if (model.variants.length) {
      bindMaterials(revision, model.defaults, 1 + model.buffers.size + rigs.length + clips.length);
      for (const [index, variant] of model.variants.entries()) {
        const position = String(index + 1);
        const choice = record('rezics:CreativeAsset', variant.name + ' · ' + name + ' · variant ' + position, {
          path,
          pointer: variant.pointer,
        });
        claim(choice, 'rezics:assetKind', 'model');
        claim(choice, 'rezics:variantOf', revision.id, [part('schema:position', position)]);
        bindMaterials(choice, variant.materials, 0);
      }
    } else {
      for (const material of materials.values()) claim(revision, 'rezics:usesMaterial', material.id);
    }
    for (const rig of rigs) claim(revision, 'rezics:usesRig', rig.id);
    for (const animation of clips) claim(revision, 'rezics:animatedBy', animation.id);
    assets.set(path, revision);
  }

  if (options.pack) {
    const pack = record('rezics:Package', options.pack, null);
    const release = record('rezics:PackageRelease', options.pack + ' ' + version, null);
    claim(pack, 'rezics:packageKind', 'asset-pack');
    claim(release, 'rezics:packageKind', 'asset-pack');
    claim(release, 'rezics:releaseOfPackage', pack.id);
    claim(release, 'rezics:versionLabel', version);
    for (const item of assets.values()) claim(release, 'rezics:includesAsset', item.id);
    for (const file of pins.values()) claim(release, 'rezics:hasFile', file.fileId);
  }
  const review = [...pins.values()];
  return { files: review, duplicates: group(review), issues, records };
}
