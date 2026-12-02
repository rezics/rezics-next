import * as v from 'valibot';
import { hostedId } from '../books/reader/native-api';
import type { Locale } from '../paraglide/runtime';

export const narrataDigest = v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/));
export const narrataArtifact = v.pipe(v.string(), v.regex(/^artifact:[0-9a-f]{64}$/));
export const narrataExecution = v.pipe(v.string(), v.regex(/^execution:[0-9a-f]{32}$/));
export const narrataKey = v.pipe(v.string(), v.regex(/^[a-zA-Z0-9._:-]{1,256}$/));
export const narrataLanguage = v.picklist(['en', 'zh-Hans']);
export type NarrataLanguage = v.InferOutput<typeof narrataLanguage>;

const text = v.pipe(v.string(), v.minLength(1), v.maxLength(512));
const edition = v.strictObject({
  catalogueId: hostedId,
  release: hostedId,
  workId: narrataKey,
  publicationId: narrataDigest,
  artifactId: narrataArtifact,
  fullGraph: v.boolean(),
  chapters: v.pipe(
    v.record(narrataKey, hostedId),
    v.check((rows) => Object.keys(rows).length <= 20),
  ),
  labels: v.pipe(
    v.record(narrataKey, v.strictObject({ en: text, 'zh-Hans': text })),
    v.check((rows) => Object.keys(rows).length <= 256),
  ),
});
export type NarrataEdition = v.InferOutput<typeof edition>;
const editions = v.pipe(
  v.array(edition),
  v.maxLength(16),
  v.check((rows) => new Set(rows.map(({ catalogueId, release }) => `${catalogueId}/${release}`)).size === rows.length),
);

export type NarrataBookBinding = {
  NARRATA_BOOKS?: string;
  NARRATA_READER_ORIGIN?: string;
  NARRATA_READER_TOKEN?: string;
  NARRATA_GRAPH_ORIGIN?: string;
  NARRATA_GRAPH_KEY?: string;
  NARRATA_GRAPH_ISSUER?: string;
  NARRATA_GRAPH_AUDIENCE?: string;
};

export function narrataEditions(raw: string | undefined): NarrataEdition[] {
  if (!raw || raw.length > 256 * 1024) return [];
  try {
    const result = v.safeParse(editions, JSON.parse(raw));
    return result.success ? result.output : [];
  } catch {
    return [];
  }
}

export function narrataPlayHref(catalogueId: string, release: string, locale: Locale) {
  return `/${locale}/books/${encodeURIComponent(catalogueId)}/play?${new URLSearchParams({ release })}`;
}

export function narrataPlayLabel(locale: Locale) {
  return locale === 'zh-Hans' ? '互动阅读' : locale === 'zh-Hant' ? '互動閱讀' : 'Interactive reading';
}
