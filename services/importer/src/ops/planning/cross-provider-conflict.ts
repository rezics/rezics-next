import { BindingInspectionStore } from '../inspection/binding-inspection-store.ts';
import type { ReviewedCandidatePage, ReviewedSubjectRead } from '../../api/import-client.ts';
import { createBoundedPublicSubjectGet } from '../../api/import-fetch.ts';
import { InspectionStore } from '../inspection/inspection-store.ts';
import { createPublicBulkClient, GLOBAL_CONTEXT } from '../../api/public-bulk-client.ts';
import {
  observePersonIdentity,
  personIdentityForSource,
} from '../../dev-fixtures/showcase/showcase-person-identity.ts';

const property = 'schema:name';
const pageSize = 100;

type Provider = 'bangumi' | 'vndb';

type PersonCapture<Source extends Provider = Provider> = Readonly<{
  provider: Source;
  source: string;
  generation: string;
  record: string;
}>;

export type PersonConflictRequest = Readonly<{
  state: string;
  api: string;
  captures: readonly [PersonCapture<'bangumi'>, PersonCapture<'vndb'>];
}>;

type CapturedPerson = PersonCapture & {
  subject: string;
  revision: string;
  digest: string;
  converter: string;
};

export function parsePersonCapture<Source extends Provider>(
  provider: Source,
  address: string,
): PersonCapture<Source> | undefined {
  const [source, generation, record, ...extra] = address.split('/');
  if (
    extra.length ||
    (source !== provider && source !== `${provider}_cross_media`) ||
    !generation ||
    !/^[1-9][0-9]*$/u.test(generation) ||
    !Number.isSafeInteger(Number(generation)) ||
    !record ||
    record.length > 255 ||
    !personIdentityForSource(provider, record, 'schema:Person')
  )
    return;
  return { provider, source, generation, record };
}

async function readCaptures(input: PersonConflictRequest, signal?: AbortSignal) {
  const journal = await InspectionStore.open(input.state);
  try {
    const bindings = await BindingInspectionStore.open(input.state);
    try {
      return input.captures.map((capture): CapturedPerson | null => {
        const { source, generation, record } = capture;
        const observed = journal.inspect({ source, generation, record }, signal);
        const row = observed.record;
        if (
          observed.generation?.status !== 'complete' ||
          observed.destination.origin !== input.api ||
          row?.state !== 'present' ||
          !row.resolved ||
          row.omittedFieldGroups?.includes('facts') ||
          !row.recordRevision ||
          !row.digest ||
          !row.converterRevision
        )
          return null;
        const subject = bindings.boundSubjectAt(source, record, input.api, signal);
        return subject === null
          ? null
          : { ...capture, subject, revision: row.recordRevision, digest: row.digest, converter: row.converterRevision };
      });
    } finally {
      await bindings.close();
    }
  } finally {
    await journal.close();
  }
}

type Candidate = Exclude<ReviewedCandidatePage['candidates'][number], { deleted: true }>;
type NameStatement = ReviewedSubjectRead['subject']['statements'][string][number];

function projectName(statement: NameStatement | Candidate['statement']) {
  if (statement.property.id !== property || statement.value.type !== 'value') return;
  const value: unknown = statement.value.content;
  if (!value || typeof value !== 'object' || !('language' in value) || !('text' in value)) return;
  if (typeof value.language !== 'string' || typeof value.text !== 'string') return;
  return { language: value.language, text: value.text };
}

function providerNames(capture: CapturedPerson, candidates: readonly Candidate[]) {
  const names = candidates.flatMap((candidate) => {
    const source = candidate.source;
    if (
      !source ||
      !('source' in source) ||
      source.source !== capture.source ||
      source.external_id !== capture.record ||
      source.record_revision !== capture.revision ||
      source.digest !== capture.digest ||
      source.converter_revision !== capture.converter ||
      source.field_group !== 'facts'
    )
      return [];
    const name = projectName(candidate.statement);
    if (!name) return [];
    const citations = candidate.statement.references.flatMap(({ parts }) =>
      parts.flatMap(({ property, value }) =>
        property.id === 'schema:url' && value.type === 'value' && typeof value.content === 'string'
          ? [value.content]
          : [],
      ),
    );
    return [{ candidate: candidate.id, ...name, citations: [...new Set(citations)] }];
  });
  return { capture, names };
}

function currentNames(subject: ReviewedSubjectRead['subject'], candidates: readonly Candidate[]) {
  const byId = new Map(candidates.map((candidate) => [candidate.id, candidate]));
  return (subject.statements[property] ?? []).flatMap((statement) => {
    if (statement.property.id !== property || (statement.rank !== 'preferred' && statement.rank !== 'normal'))
      return [];
    const name = projectName(statement);
    const kind = statement.value.type;
    const value = name ? { kind: 'value' as const, ...name } : kind === 'value' ? null : { kind };
    if (!value) return [];
    const candidate = byId.get(statement.id);
    const source = candidate?.source;
    const origin = source === null ? 'editorial' : source && 'source' in source ? 'provider' : 'unknown';
    return [{ statement: statement.id, rank: statement.rank, value, origin }];
  });
}

/** Compare one released Person property. Native publication and review remain separate commands. */
export async function reviewCrossProviderNames(
  input: PersonConflictRequest,
  options: { fetch?: typeof fetch; signal?: AbortSignal } = {},
) {
  const { signal, fetch } = options;
  const unavailable = (reason: string) => ({ status: 'unavailable' as const, property, reason });
  try {
    signal?.throwIfAborted();
    const [bangumi, vndb] = await readCaptures(input, signal);
    if (!bangumi || !vndb)
      return unavailable('Both exact completed captures and their destination bindings are required.');
    const captures = [bangumi, vndb];
    const network = { origin: input.api, ...(fetch ? { fetch } : {}) };
    const publicClient = createPublicBulkClient(network);
    const reads = await Promise.all(captures.map(({ subject }) => publicClient.readSubject(subject, signal)));
    const subject = reads[0]!.subject;
    const coherent = reads.every((read, index) => {
      const capture = captures[index]!;
      const identity = personIdentityForSource(capture.provider, capture.record, 'schema:Person');
      return (
        identity !== undefined &&
        read.subject.id === subject.id &&
        read.subject.release === subject.release &&
        read.subject.revision === subject.revision &&
        read.subject.context === GLOBAL_CONTEXT &&
        observePersonIdentity(identity, read).state === 'current'
      );
    });
    if (!coherent)
      return unavailable('The original bindings do not confirm one current Person with both provider keys.');

    const get = createBoundedPublicSubjectGet(network);
    const url = new URL(`/v1/subjects/${subject.id}/candidates`, input.api);
    url.searchParams.set('context', GLOBAL_CONTEXT);
    url.searchParams.set('property', property);
    url.searchParams.set('limit', String(pageSize));
    const response = await get(url.href, signal);
    if (!response.ok) return unavailable('The current name candidate page is unavailable.');
    const page = (await response.json()) as ReviewedCandidatePage;
    signal?.throwIfAborted();
    if (!Array.isArray(page.candidates) || page.candidates.length > pageSize || page.next !== null)
      return unavailable('The name candidates do not fit one complete review page.');
    const candidates = page.candidates.filter(
      (candidate): candidate is Candidate => !('deleted' in candidate) && candidate.retracted === null,
    );
    const left = providerNames(bangumi, candidates);
    const right = providerNames(vndb, candidates);
    if (!left.names.length || !right.names.length)
      return unavailable('Both captures must have separately readable name candidates with exact provenance.');
    const shared = new Set(right.names.map(({ language }) => language));
    const languages = [...new Set(left.names.map(({ language }) => language))].filter((language) =>
      shared.has(language),
    );
    const fields = languages.map((language) => {
      const leftNames = new Set(left.names.filter((name) => name.language === language).map(({ text }) => text));
      const rightNames = new Set(right.names.filter((name) => name.language === language).map(({ text }) => text));
      return {
        language,
        differs: leftNames.size !== rightNames.size || [...leftNames].some((text) => !rightNames.has(text)),
      };
    });
    return {
      status: 'observed' as const,
      property,
      subject: subject.id,
      release: subject.release,
      revision: subject.revision,
      fields,
      providers: [left, right],
      current: currentNames(subject, candidates),
    };
  } catch {
    signal?.throwIfAborted();
    return unavailable('The retained captures or current catalogue evidence could not be read.');
  }
}
