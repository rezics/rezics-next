import * as v from 'valibot';
import type { HostedBookSearch } from '../books/reader/address';
import { stringifySearch } from '../router-search';
import { hostedId } from '../books/reader/native-api';
import type { Locale } from '../paraglide/runtime';

export const narrataDigest = v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/));
export const narrataArtifact = v.pipe(v.string(), v.regex(/^artifact:[0-9a-f]{64}$/));
export const narrataExecution = v.pipe(v.string(), v.regex(/^execution:[0-9a-f]{32}$/));
export const narrataKey = v.pipe(v.string(), v.regex(/^[a-zA-Z0-9._:-]{1,256}$/));
export const narrataLanguage = v.picklist(['en', 'zh-Hans']);
export type NarrataLanguage = v.InferOutput<typeof narrataLanguage>;

const text = v.pipe(v.string(), v.minLength(1), v.maxLength(512));
export const narrataChoiceRefs = v.pipe(
  v.record(
    v.pipe(v.string(), v.regex(/^node:[0-9a-f]{32}$/)),
    v.pipe(
      v.array(
        v.strictObject({
          optionId: v.pipe(v.string(), v.regex(/^option:[0-9a-f]{32}$/)),
          labelKey: narrataKey,
        }),
      ),
      v.maxLength(64),
    ),
  ),
  v.check((nodes) => Object.values(nodes).reduce((count, options) => count + options.length, 0) <= 256),
);
const edition = v.strictObject({
  catalogueId: hostedId,
  release: hostedId,
  workId: narrataKey,
  publicationId: narrataDigest,
  artifactId: narrataArtifact,
  fullGraph: v.boolean(),
  choicesByNode: v.optional(narrataChoiceRefs),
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
  v.check((rows) => new Set(rows.map(({ workId, artifactId }) => `${workId}/${artifactId}`)).size === rows.length),
  v.check((rows) => {
    const catalogues = new Map(rows.map(({ workId, catalogueId }) => [workId, catalogueId]));
    return rows.every(({ workId, catalogueId }) => catalogues.get(workId) === catalogueId);
  }),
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

export function narrataPlayHref(catalogueId: string, release: string, locale: Locale, reading: HostedBookSearch = {}) {
  return `/${locale}/books/${encodeURIComponent(catalogueId)}/play${stringifySearch({ ...reading, release })}`;
}

export function narrataPlayLabel(locale: Locale) {
  return locale === 'zh-Hans' ? '互动阅读' : locale === 'zh-Hant' ? '互動閱讀' : 'Interactive reading';
}
