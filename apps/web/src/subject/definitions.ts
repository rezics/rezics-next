import { createIsomorphicFn } from '@tanstack/react-start';
import type { LibraryProfile, LibraryProfileReference, TypeDefinition } from '@rezics/definitions';
import type { TypeDirectoryFrame } from '@rezics/composition';
import type { FilterRelease } from '@rezics/filter';
import { parseCoverRatio, type CoverRatio } from '@rezics/ui/cover';
import { configuredKernelOrigin, kernelClient, requestLocale } from '../kernel/client.ts';
import { relationDefinitions, type RelationDefinition } from './relations.ts';
import type { KernelClient } from '@rezics/client';
import { fetchGuideRelease, type GuideRelease } from '../features/catalogue/definition-guide';
import { readDirectoryFrame } from '../features/catalogue/type-frame';
import { createDisplayDefinitionCache } from './display-definition-cache/index.ts';

export type Release = FilterRelease & {
  digest?: string;
  libraryProfiles?: Record<string, LibraryProfile>;
  types: Record<
    string,
    {
      labels?: Record<string, string>;
      descriptions?: Record<string, string>;
      bases?: readonly string[];
      properties?: readonly string[];
      facets?: readonly string[];
      schemaOrgType?: string;
      coverRatio?: string;
      listPresentation?: TypeDefinition['listPresentation'];
      library?: LibraryProfileReference;
    }
  >;
  properties: Record<
    string,
    {
      labels?: Record<string, string>;
      datatype: string;
      multivalued?: boolean;
      targets?: readonly string[];
      units?: readonly string[];
      value?: { pattern?: string };
      relation?: { group?: string; inverse?: string; symmetric?: boolean; inverseLabels?: Record<string, string> };
    }
  >;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** A type's display name: uppercase its first Unicode character in its language, leaving the rest as released. */
export function displayTypeLabel(label: string, locale: string): string {
  const codePoint = label.codePointAt(0);
  if (codePoint === undefined) return label;
  const first = String.fromCodePoint(codePoint);
  return `${first.toLocaleUpperCase(locale)}${label.slice(first.length)}`;
}

const retainImmutableWrite = createIsomorphicFn()
  .server(async (write: Promise<void>) => {
    const worker = await import('cloudflare:workers');
    worker.waitUntil(write);
  })
  .client((write: Promise<void>) => write);

const displayDefinitionCache = createDisplayDefinitionCache({
  fetch: (request) => fetch(request),
  cache: () => (typeof caches === 'undefined' ? undefined : (caches as unknown as { default?: Cache }).default),
  now: () => Date.now(),
  retainImmutableWrite,
});

function kernelOrigin(): string {
  const origin = configuredKernelOrigin();
  if (origin) return origin;
  if (import.meta.env.DEV) return 'http://kernel.local';
  throw new Error('KERNEL_ORIGIN is required to read definitions');
}

/** Caller-aware release reads retain native failures and bypass the anonymous display cache. */
export async function readReleaseForCaller(options: {
  client: KernelClient;
  digest?: string;
  headers?: Record<string, string>;
}): Promise<GuideRelease> {
  return fetchGuideRelease(options.client, options.digest, options.headers);
}

export function readRelease(): Promise<Release> {
  return loadDisplayRelease(false);
}

async function loadDisplayRelease(revalidate: boolean): Promise<Release> {
  const origin = kernelOrigin();
  const activeUrl = new URL('/v1/definitions/active', origin).href;
  const digest = await displayDefinitionCache.read(
    activeUrl,
    60_000,
    (active) => {
      if (
        !isRecord(active) ||
        typeof active.digest !== 'string' ||
        active.digest.length === 0 ||
        active.digest.length > 256
      )
        throw new Error('Active definitions release is invalid');
      return active.digest;
    },
    revalidate,
  );
  return displayDefinitionCache.readRelease(origin, digest, async () => {
    const releaseUrl = new URL(`/v1/definitions/releases/${encodeURIComponent(digest)}`, origin).href;
    const envelope = await displayDefinitionCache.read(releaseUrl, undefined, (response) => {
      const value = isRecord(response) ? response.release : undefined;
      if (
        !isRecord(response) ||
        response.digest !== digest ||
        !isRecord(value) ||
        !isRecord(value.types) ||
        !isRecord(value.properties)
      )
        throw new Error('Definitions release is invalid');
      return { digest, release: { ...value, types: value.types, properties: value.properties } };
    });
    const value = envelope.release;
    const types = Object.fromEntries(
      Object.entries(value.types).map(([type, definition]) => {
        if (!isRecord(definition) || !isRecord(definition.labels)) return [type, definition];
        const labels = Object.fromEntries(
          Object.entries(definition.labels).map(([locale, label]) => [
            locale,
            typeof label === 'string' ? displayTypeLabel(label, locale) : label,
          ]),
        );
        return [type, { ...definition, labels }];
      }),
    );
    return { ...value, digest, types } as unknown as Release;
  });
}

/** Revalidate the active pointer after a command rejects values; immutable releases retain their normal cache. */
export function refreshRelease(): Promise<Release> {
  return loadDisplayRelease(true);
}

/** Current released names for only the requested Types, including Types from other active Releases. */
export async function typeNames(types: Iterable<string>, locale: string): Promise<Map<string, string>> {
  const wanted = [...new Set(types)];
  const names = new Map<string, string>();
  if (!wanted.length) return names;
  // Each frame still checks the active directory and all required property IDs.
  // A name never needs the definition or the property bodies used by editors.
  const client = kernelClient(locale);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(4, wanted.length) }, async () => {
      while (next < wanted.length) {
        const type = wanted[next++]!;
        const read = await readDirectoryFrame(client, type, locale);
        if (read.ok && read.frame.label)
          names.set(type, displayTypeLabel(read.frame.label, read.frame.language ?? locale));
      }
    }),
  );
  return names;
}

/** Effective cover inheritance is compiled into the directory; schema metadata is explicit only. */
export async function typeFrame(
  type: string,
  locale: string,
  signal?: AbortSignal,
): Promise<{ label?: string; ratio?: CoverRatio; schemaOrgType?: string }> {
  const read = await readDirectoryFrame(kernelClient(locale), type, locale, signal);
  return read.ok ? displayTypeFrame(read.frame, locale) : {};
}

export function displayTypeFrame(
  frame: TypeDirectoryFrame | null | undefined,
  locale: string,
): { label?: string; ratio?: CoverRatio; schemaOrgType?: string } {
  if (!frame) return {};
  const { label, language, coverRatio } = frame;
  const ratio = typeof coverRatio === 'string' ? parseCoverRatio(coverRatio) : undefined;
  const schemaOrgType =
    typeof frame.schemaOrgType === 'string' &&
    /^https:\/\/schema\.org\/[A-Za-z0-9_-]+$(?![\s\S])/u.test(frame.schemaOrgType)
      ? frame.schemaOrgType
      : undefined;
  return {
    ...(label ? { label: displayTypeLabel(label, language ?? locale) } : {}),
    ...(ratio === undefined ? {} : { ratio }),
    ...(schemaOrgType === undefined ? {} : { schemaOrgType }),
  };
}

/** Names each subject's type in the reader's language, in place; a type with no name keeps none and is not shown. */
export async function nameSubjectTypes(
  subjects: Iterable<{ type: string; typeLabel?: string } | null | undefined>,
  locale = requestLocale() ?? 'en',
): Promise<void> {
  const present = [...subjects].filter((subject) => subject != null);
  const names = await typeNames(
    present.map((subject) => subject.type),
    locale,
  );
  for (const subject of present) {
    const name = names.get(subject.type);
    if (name !== undefined) subject.typeLabel = name;
    else delete subject.typeLabel;
  }
}

/** How each relation property reads on a page, from the active release; with no release every property is unknown. */
export async function relationLabels(
  properties: Iterable<string>,
  locale: string,
): Promise<Record<string, RelationDefinition>> {
  const wanted = [...new Set(properties)];
  if (wanted.length === 0) return {};
  try {
    return relationDefinitions(await readRelease(), wanted, locale);
  } catch {
    return {};
  }
}
