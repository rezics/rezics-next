import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

type Diagnostic = { error?: unknown; warning?: string };
type Docgen = Diagnostic & {
  id: string;
  reactComponentMeta?: { filePath: string; exportName: string; props: Record<string, unknown> };
  argTypes?: Record<string, unknown>;
  subcomponents?: Record<string, Docgen>;
};
type ManifestEntry = { docgen?: { $ref: string } };
type Snapshot = { components: Record<string, Docgen> };
type StoryDocs = {
  components: Record<string, Diagnostic & { stories: Record<string, Diagnostic> }>;
  nonManifestStories?: Record<string, Record<string, Diagnostic>>;
};
type Item = { file: string; snapshot: Snapshot; data: Docgen; entry: ManifestEntry; owner: boolean };

function write(file: string, data: unknown) {
  writeFileSync(file, JSON.stringify(data) + '\n');
}

// Keep the warning useful to a reader without copying unresolved expressions out of the source file.
const incomplete = 'Incomplete snippet. Some values could not be resolved statically.';

function clean(record: Diagnostic, verify?: string) {
  if (verify) {
    if ('error' in record || ('warning' in record && record.warning !== incomplete)) {
      throw new Error(`Storybook diagnostics in public file: ${verify}`);
    }
    return;
  }
  delete record.error;
  if ('warning' in record) record.warning = incomplete;
}

function cleanDocgen(data: Docgen, verify?: string) {
  clean(data, verify);
  for (const part of Object.values(data.subcomponents ?? {})) cleanDocgen(part, verify);
}

/** Controls and Docs address a service by story group ID even when its API belongs to another group. */
function controlsOnly(data: Docgen) {
  delete data.reactComponentMeta;
  for (const part of Object.values(data.subcomponents ?? {})) controlsOnly(part);
}

function apiKey(data: Docgen) {
  const meta = data.reactComponentMeta;
  if (!meta?.filePath || !meta.exportName) throw new Error(`Missing React API identity for ${data.id}`);
  return JSON.stringify([meta.filePath, meta.exportName]);
}

function ownersAt(root: string) {
  const index: { entries: Record<string, { id: string; tags: string[] }> } = JSON.parse(
    readFileSync(join(root, 'index.json'), 'utf8'),
  );
  return new Set(
    Object.values(index.entries)
      .filter((entry) => entry.tags.includes('api-owner'))
      .map((entry) => entry.id.split('--')[0]!),
  );
}

function visitStories(root: string, publish: boolean) {
  const folder = join(root, 'services/core/story-docs');
  for (const name of readdirSync(folder)) {
    const file = join(folder, name);
    const snapshot: StoryDocs = JSON.parse(readFileSync(file, 'utf8'));
    const verify = publish ? undefined : file;
    for (const component of Object.values(snapshot.components)) {
      clean(component, verify);
      for (const story of Object.values(component.stories)) clean(story, verify);
    }
    for (const group of Object.values(snapshot.nonManifestStories ?? {})) {
      for (const story of Object.values(group)) clean(story, verify);
    }
    if (publish) write(file, snapshot);
  }
}

function catalogue(root: string) {
  const file = join(root, 'manifests/components.json');
  const manifest: { v: number; components: Record<string, ManifestEntry> } = JSON.parse(readFileSync(file, 'utf8'));
  if (manifest.v !== 1) throw new Error(`Expected Storybook manifest v1 in ${file}`);
  const owners = ownersAt(root);
  const folder = join(root, 'services/core/docgen');
  const items: Item[] = [];
  for (const name of readdirSync(folder)) {
    const path = join(folder, name);
    const snapshot: Snapshot = JSON.parse(readFileSync(path, 'utf8'));
    const entries = Object.values(snapshot.components);
    const data = entries[0];
    if (entries.length !== 1 || !data) throw new Error(`Expected one Storybook docgen entry in ${path}`);
    if (/^[A-Za-z0-9._-]{1,200}$/.test(data.id) && name !== data.id + '.json') {
      throw new Error(`Unexpected Storybook Controls path for ${data.id}: ${path}`);
    }
    const entry = manifest.components[data.id];
    if (!entry) throw new Error(`Unindexed Storybook API in ${path}`);
    items.push({ file: path, snapshot, data, entry, owner: owners.has(data.id) });
  }
  const ids = new Set(items.map((item) => item.data.id));
  if (ids.size !== items.length) throw new Error(`Duplicate Storybook Controls snapshot in ${root}`);
  for (const id of owners) if (!ids.has(id)) throw new Error(`Missing Storybook api-owner: ${id}`);
  for (const id of Object.keys(manifest.components)) {
    if (!ids.has(id)) throw new Error(`Missing Storybook Controls snapshot: ${id}`);
  }
  return { file, manifest, items };
}

/** The raw catalogue remains intact for local debugging. Only rewrite the staged copy. */
export function publishStorybookMetadata(root: string) {
  const { file, manifest, items } = catalogue(root);
  const groups = new Map<string, Item[]>();
  for (const item of items) {
    const { data, entry, owner } = item;
    cleanDocgen(data);
    const meta = data.reactComponentMeta;
    if (owner && !meta) throw new Error(`API owner ${data.id} has no React metadata`);
    // A story fixture such as PageStory is an implementation detail unless explicitly documented.
    if (!meta || (!owner && /(^|\/)stories\//.test(meta.filePath))) {
      delete entry.docgen;
      controlsOnly(data);
      continue;
    }
    const key = apiKey(data);
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }
  let shared = 0;
  for (const [key, group] of groups) {
    const candidates = group.length === 1 ? group : group.filter((item) => item.owner);
    const owner = candidates[0];
    if (candidates.length !== 1) {
      const ids = (candidates.length ? candidates : group).map((item) => item.data.id).sort().join(', ');
      const action = candidates.length ? `Keep the tag on just one of ${ids}.` : `Add the tag to one of ${ids}.`;
      throw new Error(`Expected one api-owner for ${key}. ${action}`);
    }
    if (!owner?.entry.docgen) throw new Error(`Missing Storybook docgen reference for ${owner?.data.id}`);
    for (const item of group) {
      if (item === owner) continue;
      const { data, entry } = item;
      for (const field of ['reactComponentMeta', 'argTypes', 'subcomponents'] as const) {
        if (!isDeepStrictEqual(data[field], owner.data[field]))
          throw new Error(`Conflicting ${field} for ${data.id} and ${owner.data.id}`);
      }
      entry.docgen = owner.entry.docgen;
      controlsOnly(data);
      shared++;
    }
  }
  for (const item of items) write(item.file, item.snapshot);
  write(file, manifest);
  visitStories(root, true);
  return { apis: groups.size, shared, scenarios: items.length - groups.size - shared };
}

/** Validate the actual public tree, including per-ID Controls files not linked from a manifest. */
export function checkStorybookMetadata(root: string) {
  const { items } = catalogue(root);
  const sources = new Map<string, string>();
  const targets = new Map<string, Item>();
  for (const item of items) {
    const { file, snapshot, entry, data, owner } = item;
    cleanDocgen(data, file);
    if (!data.reactComponentMeta) {
      if (owner) throw new Error(`Missing React metadata for api-owner ${data.id}`);
      continue;
    }
    const key = apiKey(data);
    const other = sources.get(key);
    if (other) throw new Error(`Duplicate Storybook API: ${other} and ${data.id}`);
    sources.set(key, data.id);
    const ref = `../services/core/docgen/${basename(file)}#/components/${Object.keys(snapshot.components)[0]}`;
    if (entry.docgen?.$ref !== ref) throw new Error(`Invalid Storybook API owner reference for ${data.id}`);
    targets.set(ref, item);
  }
  for (const { data, entry } of items) {
    if (!entry.docgen || data.reactComponentMeta) continue;
    const source = targets.get(entry.docgen.$ref);
    if (!source?.owner || !isDeepStrictEqual(data.argTypes, source.data.argTypes)) {
      throw new Error(`Unresolved Storybook API owner or mismatched Controls for ${data.id}`);
    }
  }
  visitStories(root, false);
}
