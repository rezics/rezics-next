import { normalizeReplyText, visibleTextExcerpt } from '@rezics/document';
import type { DiscoveryReadContext, DiscoverySearch, DiscoveryUnionHit } from './discovery-api.ts';
import type { SearchContentSourcePort } from './content-source-port.ts';
import { SearchOperationError } from './operation-outcomes.ts';

export const ABOUT_SEARCH_LIMIT = 12;
export const ABOUT_SEARCH_TEXT_LIMIT = 512;
const TERM_LIMIT = 24;
// Documents can be large. Finish every owner batch separately and keep only excerpts between rounds.
const BODY_BATCH = 8;

type AboutSearchInput = {
  text?: string;
  includeNames?: boolean;
  filter?: unknown;
  alternativeFilter?: unknown;
  language?: string;
  limit?: number;
  cursor?: string;
};
type AboutSearchHit = {
  subjectId: string;
  type: string;
  title: string;
  excerpt: string;
  postId?: string;
  revisionId?: string;
  language: string;
  matchedBy: 'about' | 'name' | 'alternativeFilter' | 'filter';
};
type NativePrepare = SearchContentSourcePort['prepareAboutText'];
type Prepare = (input: Parameters<NativePrepare>[1]) => ReturnType<NativePrepare>;
type Selection = NonNullable<Awaited<ReturnType<Prepare>>>;
type Matches = Awaited<ReturnType<Selection['finish']>>;
type SubjectHit = Extract<DiscoveryUnionHit, { summary: { kind: 'subject' } }>;

function invalid(pointer: string): never {
  throw new SearchOperationError('invalid_request', { errors: [{ pointer, code: 'invalid_format' }] });
}

function matcher(terms: readonly string[]) {
  return (run: string) => {
    const normalized = normalizeReplyText(run).toLowerCase();
    const found = terms.length ? terms.find((term) => normalized.includes(term)) : '';
    return found === undefined || !normalized ? undefined : visibleTextExcerpt(run, found);
  };
}

function catalogueEvidence(
  hit: SubjectHit,
  match: ReturnType<typeof matcher>,
  by: 'name' | 'filter' | 'alternativeFilter',
) {
  const { label, description } = hit.summary.value;
  const names = [
    ...Object.entries(hit.descriptions ?? {}),
    ...(description ? [[description.language, description.value] as const] : []),
    ...Object.entries(hit.labels ?? {}),
    ...(label ? [[label.language, label.value] as const] : []),
    ...Object.entries(hit.aliases ?? {}).flatMap(([language, values]) =>
      values.map((name) => [language, name] as const),
    ),
  ];
  for (const [language, name] of names) {
    const excerpt = match(name);
    if (excerpt) return { matchedBy: by, language, excerpt };
  }
}

/**
 * The native cursor advances through the indexed Subject predicate. Match before Search consumes
 * each raw position, then close the selected exact pins alongside the current Subject disclosure.
 */
export async function searchSubjectAbout(
  discovery: DiscoverySearch,
  prepare: Prepare,
  context: DiscoveryReadContext,
  principal: Parameters<DiscoverySearch>[0],
  input: AboutSearchInput,
) {
  const { text = '', language = 'en', includeNames = false, limit = ABOUT_SEARCH_LIMIT } = input;
  if (!text.isWellFormed() || text.length > ABOUT_SEARCH_TEXT_LIMIT) invalid('/text');
  if (!Number.isInteger(limit) || limit < 1 || limit > ABOUT_SEARCH_LIMIT) invalid('/limit');
  const terms = [...new Set(normalizeReplyText(text).toLowerCase().split(' ').filter(Boolean))];
  if (terms.length > TERM_LIMIT || terms.some((term) => term.length > ABOUT_SEARCH_TEXT_LIMIT)) invalid('/text');
  if (!terms.length && input.filter === undefined) invalid('/filter');
  if (!terms.length && input.alternativeFilter !== undefined) invalid('/alternativeFilter');
  const scope = !terms.length || includeNames || input.alternativeFilter !== undefined ? 'all-subjects' : 'subjects';
  const languages = [language];
  const match = matcher(terms);
  const preview = matcher([]);
  const pending = new Set<Selection>();
  const published = new Map<string, AboutSearchHit>();
  const page = await discovery(
    principal,
    {
      representation: 'discovery-v1',
      sort: 'id',
      limit,
      languages,
      descriptions: true,
      ...(input.filter === undefined ? {} : { filter: input.filter }),
      ...(input.cursor === undefined ? {} : { cursor: input.cursor }),
    },
    {
      ...context,
      languages,
      descriptions: true,
      aboutSearch: {
        scope,
        terms,
        includeNames,
        ...(input.alternativeFilter === undefined
          ? {}
          : { alternativeFilter: structuredClone(input.alternativeFilter) }),
        async select(current, alternatives, stage) {
          const subjects = current.filter(
            (hit): hit is SubjectHit => hit.key.owner === 'semantic' && hit.summary.kind === 'subject',
          );
          const ids = new Set(subjects.map(({ key }) => key.id));
          if (stage === 'candidates' && !terms.length) return ids;
          const matching = new Set<string>();
          const excerpts: Matches = new Map();
          if (stage === 'candidates' || !terms.length) {
            const keys = [...ids];
            for (let offset = 0; offset < keys.length; offset += BODY_BATCH) {
              const selection = await prepare({
                ids: keys.slice(offset, offset + BODY_BATCH),
                actor: context.actor,
                languages,
                deadline: context.deadline,
                match,
              });
              if (!selection) continue;
              pending.add(selection);
              for (const id of selection.ids) matching.add(id);
            }
          }
          if (stage === 'publish') {
            for (const selection of pending) {
              if (![...selection.ids].some((id) => ids.has(id))) continue;
              for (const [id, result] of await selection.finish()) excerpts.set(id, result);
            }
            matching.clear();
          }
          for (const hit of subjects) {
            const { id, kind } = hit.key;
            const about = excerpts.get(id);
            let evidence: Omit<AboutSearchHit, 'subjectId' | 'type' | 'title'> | undefined;
            if (about) evidence = { ...about, matchedBy: terms.length ? 'about' : 'filter' };
            else if (terms.length && includeNames) evidence = catalogueEvidence(hit, match, 'name');
            if (!evidence && (!terms.length || alternatives.has(id))) {
              const matchedBy = terms.length ? 'alternativeFilter' : 'filter';
              evidence = catalogueEvidence(hit, preview, matchedBy) ?? { matchedBy, language: 'und', excerpt: '' };
            }
            if (!evidence) continue;
            matching.add(id);
            if (stage === 'publish') {
              const title = hit.summary.value.label?.value ?? id;
              published.set(id, { subjectId: id, type: kind, title, ...evidence });
            }
          }
          return matching;
        },
      },
    },
  );
  const hits = page.hits.flatMap(({ key }) => {
    const row = published.get(key.id);
    return key.owner === 'semantic' && row?.type === key.kind ? [row] : [];
  });
  return { hits, nextCursor: page.next };
}
