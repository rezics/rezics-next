import { intakePath } from './intake.ts';
import { inspectGltf } from './intake-gltf.ts';
import { inspectMedia, type ParticleReader, type TechnicalFacts } from './intake-media.ts';
import { auditProject, type ProjectManifest } from './project.ts';
import { list, pin, record, text } from './project-source.ts';

export const libraryLimits = {
  sources: 64,
  projects: 256,
  pins: 4096,
  files: 50_000,
  entries: 100_000,
  depth: 16,
  file: 2 * 1024 ** 3,
  source: 128 * 1024 ** 3,
  document: 64 * 1024 ** 2,
  inspect: 16 * 1024 ** 2,
} as const;

// Extension groups are discovery hints. Only an intake review can propose Catalogue records.
const extensions = {
  model: 'glb gltf fbx obj blend dae stl ply usdz usd usda usdc abc max ma mb vox',
  image: 'png jpg jpeg gif webp svg tga psd psb bmp tif tiff kra ase aseprite avif',
  texture: 'ktx ktx2 dds hdr exr basis',
  animation: 'anim bvh vrma skel',
  vfx: 'vfx pfx niagara',
  audio: 'wav ogg mp3 flac opus aac m4a aif aiff mid midi',
  video: 'mp4 webm mov mkv',
  scene: 'tscn scn prefab unity umap uasset tres res',
  shader: 'shader shadergraph glsl hlsl wgsl gdshader frag vert comp mat mtl',
  font: 'ttf otf woff woff2',
  ui: 'uxml uss fig sketch',
  script: 'gd lua cs js ts py',
  package: 'zip unitypackage pak pck jar 7z tar gz rar',
  data: 'bin json atlas txt md',
};
export type LibraryKind = keyof typeof extensions;
const suffixes = new Map(
  Object.entries(extensions).flatMap(([kind, list]) =>
    list.split(' ').map((ext) => [ext, kind as LibraryKind] as const),
  ),
);
export const libraryKind = (path: string) => suffixes.get(/\.([A-Za-z0-9]+)$/.exec(path)?.[1]?.toLowerCase() ?? '');
export type LibraryDetails = {
  kind: LibraryKind;
  inspection: 'measured' | 'extension' | 'unreadable';
  format?: string;
  facts?: TechnicalFacts;
};

export function describeLibraryFile(path: string, bytes?: Uint8Array, particles?: ParticleReader): LibraryDetails {
  const kind = libraryKind(path);
  if (!kind) throw new Error('Unsupported library file.');
  if (bytes && bytes.length <= libraryLimits.inspect) {
    try {
      if (/\.(glb|gltf)$/i.test(path)) {
        const { format, facts } = inspectGltf(path, bytes, new Map());
        return { kind: 'model', inspection: 'measured', format, facts };
      }
      const media = inspectMedia(path, bytes, particles);
      if (media)
        return {
          kind: media.kind === 'art' ? 'image' : media.kind,
          inspection: 'measured',
          format: media.format,
          facts: media.facts,
        };
    } catch {
      return { kind, inspection: 'unreadable' };
    }
  }
  return { kind, inspection: 'extension' };
}

type FilePin = { sha256: string; size: number };
export type LibraryFile = FilePin & LibraryDetails & { path: string; stamp: string };
export type LibrarySource = { name: string; anchor: string; files: LibraryFile[] };
export type LibraryProject = { name: string; revision: string; files: FilePin[] };
export type AssetLibrary = { version: 1; sources: LibrarySource[]; projects: LibraryProject[] };
export function emptyLibrary(): AssetLibrary {
  return { version: 1, sources: [], projects: [] };
}

export function libraryName(value: unknown) {
  if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(value))
    throw new Error('Choose a lowercase alias of up to 64 letters, numbers, hyphens or underscores.');
  return value;
}
function hash(value: unknown) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)) throw new Error('Expected a SHA-256 digest.');
  return value;
}
export function libraryPath(value: string) {
  intakePath(value);
  const parts = value.split('/');
  if (
    parts.length > libraryLimits.depth + 1 ||
    parts.some((segment) => segment.startsWith('.') || segment.toLowerCase() === 'node_modules')
  )
    throw new Error('Choose a visible path inside the source.');
  return value;
}
function unique(keys: string[]) {
  if (new Set(keys).size !== keys.length) throw new Error('Ambiguous library entries.');
}
function fileRow(input: unknown): LibraryFile {
  const data = record(input);
  const path = libraryPath(text(data.path, 768));
  const { sha256, size } = pin(data);
  const stamp = hash(data.stamp);
  const kind = text(data.kind) as LibraryKind;
  const { inspection } = data;
  if (size > libraryLimits.file || !libraryKind(path) || !Object.hasOwn(extensions, kind))
    throw new Error('Invalid library file.');
  if (inspection === 'extension' || inspection === 'unreadable') return { path, sha256, size, stamp, kind, inspection };
  if (inspection !== 'measured') throw new Error('Invalid inspection.');
  const format = text(data.format, 128);
  const fields = Object.entries(record(data.facts));
  if (fields.length > 32) throw new Error('Too many technical fields.');
  const facts: TechnicalFacts = {};
  for (const [key, value] of fields) {
    if (!/^[a-zA-Z][a-zA-Z0-9]{0,63}$/.test(key)) throw new Error('Invalid field.');
    facts[key] = typeof value === 'number' && Number.isFinite(value) ? value : text(value, 128);
  }
  return { path, sha256, size, stamp, kind, inspection, format, facts };
}

/** Restore a local index from explicit, bounded fields. No persisted value selects a source folder. */
export function readAssetLibrary(input: unknown): AssetLibrary {
  const data = record(input);
  if (data.version !== 1) throw new Error('Unknown library version.');
  let fileCount = 0;
  const sizes = new Map<string, number>();
  const checkSize = ({ sha256, size }: FilePin) => {
    if (sizes.has(sha256) && sizes.get(sha256) !== size) throw new Error('Conflicting lengths for one digest.');
    sizes.set(sha256, size);
  };
  const sources = list(data.sources, libraryLimits.sources).map((value) => {
    const source = record(value);
    const files = list(source.files, libraryLimits.files - fileCount).map(fileRow);
    unique(files.map((row) => row.path));
    for (const file of files) checkSize(file);
    if (files.reduce((n, row) => n + row.size, 0) > libraryLimits.source) throw new Error('Source too large.');
    fileCount += files.length;
    return { name: libraryName(source.name), anchor: hash(source.anchor), files };
  });
  const projects = list(data.projects, libraryLimits.projects).map((value) => {
    const project = record(value);
    const files = list(project.files, libraryLimits.pins).map(pin);
    unique(files.map((row) => row.sha256));
    for (const file of files) checkSize(file);
    return { name: libraryName(project.name), revision: hash(project.revision), files };
  });
  unique(sources.map((source) => source.name));
  unique(sources.map((source) => source.anchor));
  unique(projects.map((project) => project.name));
  return { version: 1, sources, projects };
}

function key(pin: FilePin) {
  return pin.sha256 + '-' + pin.size;
}
function byPin<T extends FilePin>(files: readonly T[]) {
  const index = new Map<string, T[]>();
  for (const file of files) {
    const items = index.get(key(file));
    if (items) items.push(file);
    else index.set(key(file), [file]);
  }
  return index;
}
function references(library: AssetLibrary) {
  const used = new Map<string, string[]>();
  for (const { name, files } of library.projects)
    for (const file of files) {
      const matches = used.get(key(file));
      if (matches) matches.push(name);
      else used.set(key(file), [name]);
    }
  return used;
}
function allFiles(library: AssetLibrary) {
  return library.sources.flatMap(({ name, files }) => files.map((file) => ({ ...file, source: name })));
}

export function summarizeLibrary(library: AssetLibrary) {
  const files = allFiles(library);
  const groups = byPin(files);
  const projects = library.projects.map(({ name, revision, files }) => ({
    name,
    revision,
    pins: files.length,
    missing: files.filter((file) => !groups.has(key(file))).length,
  }));
  const sources = library.sources.map(({ name, files }) => ({
    name,
    files: files.length,
    bytes: files.reduce((sum, file) => sum + file.size, 0),
  }));
  return {
    sources,
    projects,
    files: files.length,
    uniqueFiles: groups.size,
    duplicateBytes: [...groups.values()].reduce((sum, group) => sum + (group.length - 1) * group[0]!.size, 0),
  };
}

const numericFacts = new Set([
  'triangleCount',
  'vertexCount',
  'meshCount',
  'materialCount',
  'uvSetCount',
  'pixelWidth',
  'pixelHeight',
  'bitDepth',
  'sampleRate',
  'audioChannels',
  'clipDuration',
  'maxParticles',
  'particleLifetime',
  'emissionRate',
]);

export type LibraryFilter = {
  minFacts?: Readonly<Record<string, number>>;
  maxFacts?: Readonly<Record<string, number>>;
  inspection?: string;
  query?: string;
  source?: string;
  kind?: string;
  extension?: string;
  folder?: string;
  sha256?: string;
  duplicates?: boolean;
  unused?: boolean;
  project?: string;
  minSize?: number;
  maxSize?: number;
  offset?: number;
  limit?: number;
};

/** A file can satisfy several project pins. Never infer a purchase or a right from those matches. */
export function findLibraryFiles(library: AssetLibrary, filter: LibraryFilter = {}) {
  const rows = allFiles(library);
  const groups = byPin(rows);
  const used = references(library);
  const offset = filter.offset ?? 0,
    limit = filter.limit ?? 50;
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 500)
    throw new Error('Choose a nonnegative offset and a page size of 1 to 500.');
  for (const size of [filter.minSize, filter.maxSize])
    if (size !== undefined && (!Number.isSafeInteger(size) || size < 0))
      throw new Error('Use byte counts for file size filters.');
  if (filter.kind !== undefined && !Object.hasOwn(extensions, filter.kind)) throw new Error('Unknown file group.');
  if (filter.sha256 !== undefined) hash(filter.sha256);
  if (filter.folder !== undefined) libraryPath(filter.folder);
  if (filter.source !== undefined && !library.sources.some((row) => row.name === filter.source))
    throw new Error('Unknown source.');
  if (filter.project !== undefined && !library.projects.some((row) => row.name === filter.project))
    throw new Error('Unknown project.');
  if (filter.inspection !== undefined && !['extension', 'measured', 'unreadable'].includes(filter.inspection))
    throw new Error('Choose extension, measured or unreadable.');
  const minimum = Object.entries(filter.minFacts ?? {}),
    maximum = Object.entries(filter.maxFacts ?? {});
  for (const [key, limit] of [...minimum, ...maximum]) {
    if (!numericFacts.has(key) || !Number.isFinite(limit) || limit < 0)
      throw new Error('Choose a numeric technical fact and a nonnegative limit.');
  }
  const query = filter.query?.toLowerCase();
  const results = [];
  let total = 0;
  for (const { stamp: _, ...row } of rows) {
    const projects = used.get(key(row)) ?? [];
    const copies = groups.get(key(row))!.length;
    if (
      (filter.source !== undefined && row.source !== filter.source) ||
      (filter.kind !== undefined && row.kind !== filter.kind) ||
      (filter.inspection !== undefined && row.inspection !== filter.inspection) ||
      minimum.some(([key, min]) => {
        const value = row.facts?.[key];
        return typeof value !== 'number' || value < min;
      }) ||
      maximum.some(([key, max]) => {
        const value = row.facts?.[key];
        return typeof value !== 'number' || value > max;
      }) ||
      (filter.extension !== undefined && !row.path.toLowerCase().endsWith('.' + filter.extension.toLowerCase())) ||
      (query &&
        ![row.path, row.source, row.format ?? '', row.kind].some((value) => value.toLowerCase().includes(query))) ||
      (filter.sha256 !== undefined && row.sha256 !== filter.sha256) ||
      (filter.folder !== undefined && !row.path.startsWith(filter.folder + '/')) ||
      (filter.duplicates && copies < 2) ||
      (filter.unused && projects.length) ||
      (filter.project !== undefined && !projects.includes(filter.project)) ||
      (filter.minSize !== undefined && row.size < filter.minSize) ||
      (filter.maxSize !== undefined && row.size > filter.maxSize)
    )
      continue;
    if (total++ >= offset && results.length < limit) results.push({ ...row, copies, projects });
  }
  return { total, results, next: offset + results.length < total ? offset + results.length : null };
}

export function projectEvidence(library: AssetLibrary, project: ProjectManifest) {
  const wanted = new Set(auditProject(project).files.map(key));
  const files = allFiles(library)
    .filter((file) => wanted.has(key(file)))
    .map(({ source, path, sha256, size }) => ({ path: source + '/' + path, sha256, size }));
  // Project audits already bound local evidence to 2,048 paths. Extra mirrors must not crowd out other pins.
  const groups = byPin(files);
  if (groups.size > 2048) throw new Error('Split the project selection into smaller reviews.');
  const result = [...groups.values()].map((matches) => matches[0]!);
  for (const matches of groups.values()) {
    if (result.length >= 2048) break;
    result.push(...matches.slice(1, 2049 - result.length));
  }
  return { files: result, omittedMirrors: files.length - result.length };
}

export function trackLibraryProject(library: AssetLibrary, name: string, project: ProjectManifest, replace?: string) {
  const current = library.projects.find((entry) => entry.name === name);
  if (current?.revision === project.sha256) return library;
  if (current?.revision !== replace) throw new Error('Review the tracked project revision before replacing it.');
  const files = auditProject(project).files.map(({ sha256, size }) => ({ sha256, size }));
  const projects = [
    ...library.projects.filter((row) => row.name !== name),
    { name: libraryName(name), revision: project.sha256, files },
  ];
  return readAssetLibrary({ ...library, projects });
}

export function trackedFiles(library: AssetLibrary, name: string) {
  const project = library.projects.find((row) => row.name === name);
  if (!project) throw new Error('Unknown project.');
  const locations = byPin(allFiles(library));
  return {
    ...project,
    files: project.files.map((file) => ({
      ...file,
      locations: (locations.get(key(file)) ?? []).map(({ source, path }) => ({ source, path })),
    })),
  };
}

export function replaceSource(library: AssetLibrary, source: LibrarySource) {
  const previous = library.sources.find((row) => row.name === source.name);
  if (previous && previous.anchor !== source.anchor) throw new Error('Source alias is bound to a different folder.');
  const sources = [...library.sources.filter((entry) => entry.name !== source.name), source].sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  );
  const next = readAssetLibrary({ ...library, sources });
  const before = new Map<string, LibraryFile>(previous?.files.map((file) => [file.path, file]));
  const after = new Map(source.files.map((file) => [file.path, file]));
  const used = references(library);
  function change(file: LibraryFile) {
    return { path: file.path, size: file.size, sha256: file.sha256, projects: used.get(key(file)) ?? [] };
  }
  const removed = byPin((previous?.files ?? []).filter((file) => !after.has(file.path)));
  const added = byPin(source.files.filter((file) => !before.has(file.path)));
  // Report possible moves only for one missing and one new path with identical bytes. Keep all mirrors distinct.
  const relocated = [];
  for (const [digest, missing] of removed) {
    const found = added.get(digest);
    if (missing.length !== 1 || found?.length !== 1) continue;
    relocated.push({ ...change(found[0]!), from: missing[0]!.path });
    removed.delete(digest);
    added.delete(digest);
  }
  const changed = [];
  for (const file of source.files) {
    const old = before.get(file.path);
    if (old && key(old) !== key(file)) changed.push({ before: change(old), after: change(file) });
  }
  const changes = {
    added: [...added.values()].flat().map(change),
    removed: [...removed.values()].flat().map(change),
    relocated,
    changed,
  };
  // Include every affected project before a caller limits its displayed change examples.
  const affected = new Set<string>();
  for (const { before } of changes.changed) for (const project of before.projects) affected.add(project);
  for (const row of changes.removed) for (const project of row.projects) affected.add(project);
  return { library: next, changes, affectedProjects: [...affected].sort() };
}
