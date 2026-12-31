import { open } from 'node:fs/promises';
import {
  bangumiGameEnvironment,
  bangumiGameEnvironmentForeignHost,
  bangumiGameEnvironmentReferenceKey,
  bangumiGameEnvironmentSourceHost,
  type BangumiGameEnvironmentProperty,
  isBangumiVideoGame,
} from '@rezics/conversion/bangumi';

export { bangumiGameEnvironmentReferenceKey };
import type { ImportIdentifierLookup, ImportIdentifierResolution } from '../../../runtime/importer.ts';
import type { ReviewedSubjectRead } from '../../../api/import-client.ts';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const BINDING_CAP = 24;
const READ_CAP = 24;

export type BangumiGameEnvironmentBinding = Readonly<{
  kind: 'platform' | 'engine';
  item: string;
  conceptId: string;
  sourceUri: string;
}>;

/** External lookup hints. Current native Concepts, provenance and disclosure are checked separately. */
export function parseBangumiGameEnvironmentBindings(value: unknown): readonly BangumiGameEnvironmentBinding[] {
  if (!Array.isArray(value) || value.length > BINDING_CAP)
    throw new TypeError('Bangumi Game environment bindings require at most 24 entries');
  const bindings: BangumiGameEnvironmentBinding[] = [];
  const seen = new Set<string>();
  for (const row of value) {
    if (row === null || typeof row !== 'object' || Array.isArray(row))
      throw new TypeError('Invalid Bangumi Game environment binding');
    const { kind, item, conceptId, sourceUri } = row as Record<string, unknown>;
    if (
      (kind !== 'platform' && kind !== 'engine') ||
      typeof item !== 'string' ||
      !item.isWellFormed() ||
      !item.trim() ||
      new TextEncoder().encode(item).byteLength > 512 ||
      typeof conceptId !== 'string' ||
      !uuid.test(conceptId) ||
      typeof sourceUri !== 'string' ||
      sourceUri.length > 2048
    )
      throw new TypeError('Invalid Bangumi Game environment binding');
    const host = hostnameOf(sourceUri);
    if (!host || !bangumiGameEnvironmentSourceHost(host))
      throw new TypeError('Bangumi Game environment binding requires a Bangumi HTTPS source URI');
    const key = bangumiGameEnvironmentReferenceKey(propertyOf(kind), item);
    if (seen.has(key)) throw new TypeError('Duplicate Bangumi Game environment binding');
    seen.add(key);
    bindings.push({ kind, item, conceptId, sourceUri });
  }
  return bindings;
}

/** Read one bounded external profile without allocating from an untrusted file size. */
export async function readBangumiGameEnvironmentBindingsFile(
  path: string,
): Promise<readonly BangumiGameEnvironmentBinding[]> {
  const file = await open(path, 'r');
  try {
    if (!(await file.stat()).isFile()) throw new TypeError('Bangumi Game environment bindings require a regular file');
    const limit = 64 * 1024;
    const bytes = Buffer.alloc(limit + 1);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, null);
      if (bytesRead === 0) break;
      offset += bytesRead;
    }
    if (offset > limit) throw new TypeError('Bangumi Game environment bindings exceed the configuration limit');
    return parseBangumiGameEnvironmentBindings(
      JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, offset))) as unknown,
    );
  } finally {
    await file.close();
  }
}

export type BangumiGameEnvironmentDiagnostic = Readonly<{
  sourceKey: string;
  pointer: string;
  code:
    | 'reviewed-binding-unavailable'
    | 'reviewed-binding-concealed'
    | 'reviewed-binding-wrong-source'
    | 'source-claim-unavailable';
}>;

function adoptedUrls(read: unknown): string[] {
  const statements = (
    read as {
      subject?: {
        statements?: Record<string, { rank?: string; value?: { type?: string; content?: unknown } }[]>;
      };
    }
  ).subject?.statements?.['schema:url'];
  return (Array.isArray(statements) ? statements : []).flatMap((statement) => {
    if (
      (statement.rank !== 'normal' && statement.rank !== 'preferred') ||
      statement.value?.type !== 'value' ||
      typeof statement.value.content !== 'string'
    )
      return [];
    return [statement.value.content];
  });
}

function hostnameOf(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' ? parsed.hostname : undefined;
  } catch {
    return undefined;
  }
}

function propertyOf(kind: BangumiGameEnvironmentBinding['kind']): BangumiGameEnvironmentProperty {
  return kind === 'platform' ? 'schema:gamePlatform' : 'wdt:P408';
}

/** Current disclosed/adopted Concept reads; UUID and identical label are lookup hints only. */
export async function readBangumiGameEnvironmentBindings(
  bindings: readonly BangumiGameEnvironmentBinding[],
  read: (id: string) => Promise<ReviewedSubjectRead | null>,
  cache: Map<string, Promise<ReviewedSubjectRead | null>> = new Map(),
): Promise<{
  references: Record<string, string>;
  diagnostics: BangumiGameEnvironmentDiagnostic[];
  unavailableProperties: BangumiGameEnvironmentProperty[];
}> {
  const references: Record<string, string> = {};
  const diagnostics: BangumiGameEnvironmentDiagnostic[] = [];
  const unavailableProperties = new Set<BangumiGameEnvironmentProperty>();
  const current = (id: string) => {
    let pending = cache.get(id);
    if (!pending) {
      pending =
        cache.size >= READ_CAP
          ? Promise.resolve(null)
          : Promise.resolve()
              .then(() => read(id))
              .catch(() => null);
      cache.set(id, pending);
    }
    return pending;
  };
  const selected = bindings.slice(0, BINDING_CAP);
  for (const binding of selected) {
    const pointer = `/infobox/${binding.kind === 'platform' ? '平台' : '游戏引擎'}`;
    const host = hostnameOf(binding.sourceUri);
    if (
      typeof binding.item !== 'string' ||
      !binding.item.isWellFormed() ||
      !uuid.test(binding.conceptId) ||
      typeof binding.sourceUri !== 'string' ||
      !host ||
      !bangumiGameEnvironmentSourceHost(host)
    ) {
      diagnostics.push({ sourceKey: binding.item, pointer, code: 'reviewed-binding-wrong-source' });
      continue;
    }
    const page = await current(binding.conceptId);
    if (!page) {
      unavailableProperties.add(propertyOf(binding.kind));
      diagnostics.push({ sourceKey: binding.item, pointer, code: 'reviewed-binding-concealed' });
      continue;
    }
    const subject = (page as { subject?: { id?: string; type?: string } }).subject;
    if (!subject || subject.id !== binding.conceptId || subject.type !== 'skos:Concept') {
      unavailableProperties.add(propertyOf(binding.kind));
      diagnostics.push({ sourceKey: binding.item, pointer, code: 'reviewed-binding-concealed' });
      continue;
    }
    const urls = adoptedUrls(page);
    if (
      urls.some((url) => {
        const name = hostnameOf(url);
        return !!name && bangumiGameEnvironmentForeignHost(name);
      })
    ) {
      diagnostics.push({ sourceKey: binding.item, pointer, code: 'reviewed-binding-wrong-source' });
      continue;
    }
    if (!urls.includes(binding.sourceUri)) {
      diagnostics.push({ sourceKey: binding.item, pointer, code: 'reviewed-binding-wrong-source' });
      continue;
    }
    try {
      references[bangumiGameEnvironmentReferenceKey(propertyOf(binding.kind), binding.item)] = binding.conceptId;
    } catch {
      diagnostics.push({ sourceKey: binding.item, pointer, code: 'source-claim-unavailable' });
    }
  }
  return { references, diagnostics, unavailableProperties: [...unavailableProperties] };
}

export function mergeIdentifierResolutions(parts: readonly ImportIdentifierResolution[]): ImportIdentifierResolution {
  const refs: Record<string, string> = {};
  const preserved = new Set<string>();
  let unavailable = false;
  for (const part of parts) {
    if ('status' in part && part.status === 'unavailable') {
      unavailable = true;
      for (const property of part.preserveProperties) preserved.add(property);
      Object.assign(refs, part.resolvedReferences ?? {});
    } else Object.assign(refs, part);
  }
  if (unavailable)
    return {
      status: 'unavailable',
      preserveProperties: [...preserved],
      ...(Object.keys(refs).length ? { resolvedReferences: refs } : {}),
    };
  return refs;
}

/** Ordinary importer lookup: current reviewed bindings only, no catalogue label scan. */
export function createShowcaseBangumiGameEnvironmentLookup(input: {
  sourceAlias: string;
  bindings: readonly BangumiGameEnvironmentBinding[];
  read: (id: string) => Promise<ReviewedSubjectRead | null>;
}): ImportIdentifierLookup & { diagnostics: () => BangumiGameEnvironmentDiagnostic[] } {
  // Importer supplies a distinct signal for each run (including resume). Keep
  // bounded sharing within that run, while rereading current adoption next run.
  const caches = new WeakMap<AbortSignal, Map<string, Promise<ReviewedSubjectRead | null>>>();
  const diagnostics = new Map<string, BangumiGameEnvironmentDiagnostic>();
  const lookup: ImportIdentifierLookup = {
    async resolve({ owner, conversion, signal }) {
      if (owner.source !== input.sourceAlias || conversion.source !== 'bangumi') return {};
      const record = conversion.normalized as { type?: unknown; infobox?: unknown };
      if (!isBangumiVideoGame(record)) return {};
      const projection = bangumiGameEnvironment({
        type: 4,
        ...(typeof record.infobox === 'string' ? { infobox: record.infobox } : {}),
      });
      if (!projection.items.length) return {};
      const needed = input.bindings.filter((binding) =>
        projection.items.some((item) => item.kind === binding.kind && item.item === binding.item),
      );
      let cache = caches.get(signal);
      if (!cache) {
        cache = new Map();
        caches.set(signal, cache);
      }
      const current = await readBangumiGameEnvironmentBindings(needed, input.read, cache);
      for (const item of projection.items) {
        const key = `${owner.external_id}\0${item.pointer}`;
        const matched = current.diagnostics.find(
          (row) => row.sourceKey === item.item && row.pointer.startsWith('/infobox/'),
        );
        if (matched) diagnostics.set(key, { ...matched, sourceKey: owner.external_id, pointer: item.pointer });
        else diagnostics.delete(key);
      }
      if (current.unavailableProperties.length)
        return {
          status: 'unavailable',
          preserveProperties: current.unavailableProperties,
          ...(Object.keys(current.references).length ? { resolvedReferences: current.references } : {}),
        };
      return current.references;
    },
  };
  return {
    ...lookup,
    diagnostics: () =>
      [...diagnostics.values()].sort(
        (left, right) => left.sourceKey.localeCompare(right.sourceKey) || left.pointer.localeCompare(right.pointer),
      ),
  };
}
