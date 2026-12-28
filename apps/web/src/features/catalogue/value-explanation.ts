import type { KernelClient, SubjectRead } from '@rezics/client';
import { candidateContext, candidateHasPayload, type CandidateSlot } from '../../subject/candidates';
import { relationHasTargetSlot } from '@rezics/definitions/contract';
import { candidateSlotForStatement } from '../../subject/relation-candidates';
import { originalLanguage } from '../../subject/language';
import { defaultReader, editionCorrectionFacts, type Reader } from '../../subject/reader';
import { subjectHref } from '../../subject/subject-href';
import { bestRank, pageText, spoilerLevel } from '../pages/shared';
import { fetchGuideRelease, type GuideRelease } from './definition-guide';
import { readSubjectRevisionDetail, type RevisionDetailPort } from './subject-changes-detail';
import type { ChangeDetail, DetailRead } from './subject-changes';
import { referenceId as uuid } from '../../subject/pasted-reference';
import { valueRequest, type ValueAddress, type ValueRequest } from './value-address';
import { valueLink } from './value-link';
import { readClassificationSource } from '../pages/subject-classification-window';
export { valueRequest, type ValueAddress, type ValueRequest } from './value-address';

type Statement = SubjectRead['subject']['statements'][string][number];
type Label = ReturnType<typeof pageText>;
type Failure = { kind: 'denied' | 'missing' | 'invalid' | 'unavailable' };
export type ValueCompetition =
  | Failure
  | { kind: 'not-returned'; next: string | null }
  | {
      kind: 'returned';
      decision: 'accepted' | 'rejected' | 'abstained' | null;
      revision: number;
      release: string;
      adoption: 'inherit' | 'replace' | 'suppress' | null;
    };
export type ValuePage = {
  id: string;
  title: Label;
  typeLabel: Label;
  propertyLabel: Label;
  href: string;
  publicFactHref?: string;
  edition?: string;
  realm?: string;
  realmTitle?: string;
  context: string;
  statement?: Statement;
  absence?: 'unresolved' | 'suppressed' | 'not-selected' | 'withheld';
  related: SubjectRead['related'];
  documents?: unknown;
  labels: Record<string, Label>;
  competition?: ValueCompetition;
  change?: DetailRead;
  reviewHref?: string;
};
export type ValueRead = Failure | { kind: 'ready'; page: ValuePage; session?: string };
export type ValueTransport = (cursor?: string, session?: string) => Promise<ValueRead>;
export function valueExplanationHref(
  address: ValueAddress & { title: string },
  locale: string,
  realm = address.realm,
): string {
  const overview = subjectHref({ id: address.id, label: address.title }, locale).href;
  return valueLink(overview, address, realm && uuid.test(realm) ? realm : undefined);
}

export function selectedStatement(subject: SubjectRead['subject'], address: ValueAddress): Statement | undefined {
  const statements = subject.statements[address.property] ?? [];
  const selected = statements.find(
    (statement) => statement.id === address.statement && statement.property.id === address.property,
  );
  // A preferred assertion for a different classification target cannot displace this target's selected value.
  if (subject.relationCounts && relationHasTargetSlot(address.property, { group: 'classification' }))
    return selected?.rank === 'deprecated' ? undefined : selected;
  return selected && bestRank(statements).includes(selected) ? selected : undefined;
}

/** A limited record can describe the requested revision, but cannot identify its statement. */
export function matchesValueRevision(
  subject: Pick<ValuePage, 'id' | 'context'>,
  statement: Statement,
  detail: ChangeDetail,
): boolean {
  if (detail.id !== subject.id || detail.revision !== statement.rezics.revision) return false;
  if (detail.metadata && detail.metadata.revision !== detail.revision) return false;
  const { summary } = detail;
  if (summary.kind === 'limited') return true;
  if (summary.kind === 'terms' || summary.property !== statement.property.id) return false;
  if (summary.kind === 'adoption')
    return (
      summary.context === subject.context && !!summary.selection?.some((entry) => entry.candidate === statement.id)
    );
  return (
    (summary.kind === 'candidate' || summary.kind === 'decision') &&
    summary.candidate === statement.id &&
    (summary.context === undefined || summary.context === subject.context)
  );
}

function publicFactHref(subject: SubjectRead['subject'], selected: Statement, input: ValueRequest): string | undefined {
  if (subject.id !== input.id || subject.context !== candidateContext) return;
  const statement = selectedStatement(subject, input);
  if (
    !statement ||
    statement.rezics.release !== selected.rezics.release ||
    statement.rezics.revision !== selected.rezics.revision
  )
    return;
  const title = pageText(subject.labels, input.locale, originalLanguage(subject));
  return valueExplanationHref(
    {
      id: subject.id,
      property: statement.property.id,
      statement: statement.id,
      context: subject.context,
      title: title.text,
    },
    input.locale,
  );
}

/** The caller supplies a fresh credential-stripped client for this single native point read. */
export async function readAnonymousValueSubject(client: KernelClient, id: string): Promise<SubjectRead | undefined> {
  const response = await client.subjects({ id }).get({
    fetch: { credentials: 'omit', cache: 'no-store', redirect: 'manual' },
  });
  return response.status === 200 ? (response.data ?? undefined) : undefined;
}

export function valueFailure(status: number): Failure {
  return {
    kind:
      status === 401 || status === 403
        ? 'denied'
        : status === 404
          ? 'missing'
          : status === 400 || status === 422
            ? 'invalid'
            : 'unavailable',
  };
}

/** Derive the exact native slot only from emitted metadata and this disclosed statement. */
function selectedSlot(statement: Statement, definitions: GuideRelease): CandidateSlot | undefined {
  const property = definitions.properties[statement.property.id];
  if (!property) return;
  const relation = property.relation;
  if (!relationHasTargetSlot(statement.property.id, relation)) return {};
  return candidateSlotForStatement(statement, definitions);
}

/** One current read establishes the fact. One bounded slot page can add metadata, never replace it. */
export async function readValueExplanation(
  client: KernelClient,
  input: ValueRequest,
  options: {
    authorization?: string;
    readAnonymousSubject?: (id: string) => Promise<SubjectRead | undefined>;
    reader?: Reader | Promise<Reader>;
    definitions?: (digest: string) => Promise<GuideRelease>;
    detail?: RevisionDetailPort;
  } = {},
): Promise<ValueRead> {
  try {
    valueRequest(input);
    if (input.realm !== undefined) return { kind: 'invalid' };
    const headers = {
      ...(options.authorization ? { authorization: options.authorization } : {}),
      ...(input.session ? { 'rezics-session-token': input.session } : {}),
    };
    const endpoint = client.subjects({ id: input.id });
    const current = await endpoint.get({ headers, fetch: { cache: 'no-store', redirect: 'manual' } });
    if (current.status !== 200 || !current.data) return valueFailure(current.status);
    const { subject, related } = current.data;
    if (subject.id !== input.id) return { kind: 'unavailable' };
    // Realm visits use the selected page reader. A Context alone cannot override this Subject read.
    if (input.context && input.context !== subject.context) return { kind: 'unavailable' };
    const title = pageText(subject.labels, input.locale, originalLanguage(subject));
    const page: ValuePage = {
      id: subject.id,
      title,
      typeLabel: pageText(undefined, input.locale),
      propertyLabel: pageText(related[input.property]?.labels, input.locale),
      href: subjectHref({ id: subject.id, label: title.text }, input.locale).href,
      context: subject.context,
      related,
      labels: {},
    };
    const session = new Headers(current.headers).get('rezics-session-token') ?? input.session;
    const boundHeaders = { ...headers, ...(session ? { 'rezics-session-token': session } : {}) };
    const source = input.relationCursor ? await readClassificationSource(client, input, boundHeaders) : undefined;
    if (input.relationCursor && !source) return { kind: 'unavailable' };
    const selected = source?.selected ?? selectedStatement(subject, input);
    if (!selected) {
      page.absence = subject.resolution[input.property] ?? 'not-selected';
      return { kind: 'ready', page };
    }
    // A link is not permission to reveal a spoiler that the current reader has not opened.
    const reader = await Promise.resolve(options.reader ?? defaultReader).catch(() => defaultReader);
    if (spoilerLevel(selected) > reader.spoilerLevel) {
      page.absence = 'withheld';
      return { kind: 'ready', page };
    }
    page.statement = selected;
    if (source) page.related = { ...related, ...source.related };
    // No document point reads or parser: only the current response's authorized representation is eligible.
    page.documents = Reflect.get(current.data, 'documents');
    // Keep the printing and share link on the same independently confirmed public statement.
    async function lookUpPublicFact(selected: Statement) {
      if (subject.context !== candidateContext) return;
      const anonymous =
        !options.authorization && (!input.session || input.expectedReader === null)
          ? current.data
          : await options.readAnonymousSubject?.(input.id);
      if (!anonymous) return;
      const href = publicFactHref(anonymous.subject, selected, input);
      if (href) return { href, edition: editionCorrectionFacts(anonymous, input.locale) };
    }
    const [definitions, detail, fact] = await Promise.all([
      (options.definitions
        ? options.definitions(selected.rezics.release)
        : fetchGuideRelease(client, selected.rezics.release, boundHeaders)
      ).catch(() => undefined),
      (options.detail ?? readSubjectRevisionDetail)(client, {
        id: subject.id,
        revision: selected.rezics.revision,
        locale: input.locale,
        ...(options.authorization ? { authorization: options.authorization } : {}),
        ...(session ? { session } : {}),
      }).catch((): DetailRead => ({ kind: 'unavailable' })),
      lookUpPublicFact(selected).catch(() => undefined),
    ]);
    if (detail.kind !== 'ready' && detail.scope === 'subject')
      return {
        kind:
          detail.kind === 'denied' || detail.kind === 'missing' || detail.kind === 'invalid'
            ? detail.kind
            : 'unavailable',
      };
    let continuationSession = detail.kind === 'ready' ? (detail.session ?? session) : session;
    if (fact) {
      page.publicFactHref = fact.href;
      if (fact.edition) page.edition = fact.edition;
    }
    page.typeLabel = pageText(definitions?.types[subject.type]?.labels, input.locale);
    page.propertyLabel = pageText(
      related[input.property]?.labels ?? definitions?.properties[input.property]?.labels,
      input.locale,
    );
    for (const part of [...selected.qualifiers, ...selected.references.flatMap((reference) => reference.parts)])
      page.labels[part.property.id] = pageText(
        related[part.property.id]?.labels ?? definitions?.properties[part.property.id]?.labels,
        input.locale,
      );
    page.change =
      detail.kind !== 'ready'
        ? detail
        : matchesValueRevision(subject, selected, detail.detail)
          ? { ...detail, detail: { ...detail.detail, propertyLabel: page.propertyLabel } }
          : { kind: 'unavailable' };
    const slot = definitions && selectedSlot(selected, definitions);
    if (!slot) page.competition = { kind: 'unavailable' };
    else {
      const query = new URLSearchParams({ candidateField: input.property });
      if (subject.context === candidateContext) {
        if (Object.keys(slot).length) {
          const relationQuery = new URLSearchParams({ property: input.property, ...slot });
          page.reviewHref = `${page.href}/relation-edit?${relationQuery}`;
        } else page.reviewHref = `${page.href}/details?${query}#candidate-review`;
      }
      const candidates = await endpoint.candidates
        .get({
          headers: boundHeaders,
          fetch: { cache: 'no-store', redirect: 'manual' },
          query: {
            property: input.property,
            context: subject.context,
            ...slot,
            limit: 20,
            ...(input.cursor !== undefined ? { cursor: input.cursor } : {}),
          },
        })
        .catch(() => null);
      if (!candidates) page.competition = { kind: 'unavailable' };
      else if (candidates.status !== 200 || !candidates.data) page.competition = valueFailure(candidates.status);
      else {
        continuationSession = new Headers(candidates.headers).get('rezics-session-token') ?? continuationSession;
        const candidate = candidates.data.candidates.find((row) => row.id === selected.id);
        // Never serialize unrelated candidates, actors, Source tuples or write heads into this view.
        page.competition =
          candidate && candidateHasPayload(candidate)
            ? {
                kind: 'returned',
                decision: candidate.decision,
                revision: candidate.revision,
                release: candidate.release,
                adoption: candidates.data.adoption?.mode ?? null,
              }
            : { kind: 'not-returned', next: candidates.data.next };
      }
    }
    return { kind: 'ready', page, ...(continuationSession ? { session: continuationSession } : {}) };
  } catch {
    return { kind: 'unavailable' };
  }
}
