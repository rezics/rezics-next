import { PAGE_GLOBAL_CONTEXT, publicRelatedWorkStatement, type SelectedFact } from '@rezics/composition';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import type { KernelClient, SubjectLinksResponse, SubjectRead } from '../index.ts';
import { retryAfterSeconds } from '../problem.ts';
import { BookShelfError, workOfEdition } from '../reading-book-identity.ts';
import { revisionNumber } from '../subject-revisions.ts';
import { invalidCheckpoint, previous, type ChangeScope } from './changes-checkpoint.ts';
import { AgentError, closed, id, result } from './runtime.ts';
import { observeSubject, relationLimit, validRelationPage } from './subject-inspection.ts';
import { reviewDigest, type Statement } from './subject-preview.ts';
import { matchesLink } from './subject-readers.ts';

type Scope = Extract<ChangeScope, { kind: 'related_books' }>;
type Link = SubjectLinksResponse['links'][number];
type Holder = Awaited<ReturnType<typeof observeSubject>>;
const language = 'en';
const resource = 'schema:inLanguage';
const translator = 'schema:translator';
const request = { cache: 'no-store', redirect: 'manual' } as const;
const receiver = t.String({ pattern: '^[ap]_[A-Za-z0-9_-]+$', maxLength: 1024 });
const creditVisit = t.Object(
  {
    observation: t.String({ pattern: '^[0-9a-f]{64}$' }),
    cursor: t.String({ pattern: '^[A-Za-z0-9_-]+$', maxLength: 4864 }),
  },
  closed,
);
const position = t.Object({ receiver, credit: t.Optional(creditVisit) }, closed);
type CreditVisit = Static<typeof creditVisit>;

function incomplete(): never {
  throw new AgentError('Recheck the selected link and holder. Retry from the same checkpoint.', {
    code: 'arrival_evidence_incomplete',
    next: 'retry_same_request',
  });
}

function restart(baselineLost = false): never {
  if (baselineLost)
    throw new AgentError('Review the selected Subject and the gap before approving a fresh baseline.', {
      code: 'arrival_baseline_lost',
      next: 'rebaseline',
    });
  throw new AgentError('Restart this visit from its last completed receiver position.', {
    code: 'arrival_visit_lost',
    next: 'restart_selection',
  });
}

function fact(subject: SubjectRead['subject'], statement: Statement): SelectedFact {
  const { rezics } = statement;
  if (
    !Value.Check(id, statement.id) ||
    !rezics ||
    !Value.Check(revisionNumber, rezics.revision) ||
    rezics.revision > subject.revision ||
    !/^sha256:[0-9a-f]{64}$/.test(rezics.release)
  )
    incomplete();
  return {
    kind: 'fact',
    subjectId: subject.id,
    property: statement.property.id,
    statementId: statement.id,
    revision: rezics.revision,
    release: rezics.release,
  };
}

function languageEvidence(subject: SubjectRead['subject'], code: string) {
  if (subject.resolution[resource] !== undefined) return;
  const statement = subject.statements[resource]?.find(
    (row) =>
      row.property.id === resource &&
      row.property.data_type === 'string' &&
      row.value.type === 'value' &&
      row.value.content === code &&
      publicRelatedWorkStatement(row),
  );
  return statement && { code, fact: fact(subject, statement) };
}

async function confirmEdition(client: KernelClient, holder: Holder, row: Link, work: string) {
  try {
    const selected = await workOfEdition(client, holder.first.subject, {
      language,
      onBusy(status, after) {
        const wait = retryAfterSeconds(after);
        throw new AgentError('Wait before retrying the Edition proof at the same position.', {
          code: 'arrival_evidence_incomplete',
          next: 'retry_same_request',
          status,
          ...(wait !== undefined && { retryAfterSeconds: wait }),
        });
      },
    });
    if (selected?.id !== work || selected.statement !== row.statement) incomplete();
  } catch (error) {
    if (error instanceof BookShelfError)
      throw new AgentError('Check the current Subject read grant.', { code: 'tool_unavailable', next: 'check_access' });
    throw error;
  }
}

// A positive witness is sufficient. A sparse page with a continuation cannot rule out a later credit.
async function readCredit(holder: Holder, row: Link, visit?: CreditVisit) {
  const { subject } = holder.first;
  const observation = await reviewDigest([subject.id, subject.revision, subject.release, row.statement]);
  if (visit && visit.observation !== observation) restart();
  const response = await holder.endpoint.relations.get({
    query: { property: translator, language, limit: relationLimit, ...(visit && { cursor: visit.cursor }) },
    fetch: request,
  });
  if (visit && response.status === 400) restart();
  const page = result(response);
  if (
    response.status !== 200 ||
    !('relations' in page) ||
    !validRelationPage(page.relations, page, visit?.cursor) ||
    !page.freshness.caught_up
  )
    incomplete();
  for (const { statement, target, summary } of page.relations) {
    if (statement.property.id !== translator || statement.property.data_type !== 'wikibase-item') incomplete();
    if (!publicRelatedWorkStatement(statement) || statement.value.type !== 'value') continue;
    if (!target || !Value.Check(id, target) || !summary || summary.id !== target) incomplete();
    if (
      statement.value.content !== target ||
      !['schema:Person', 'schema:Organization'].some((type) => summary.type === type || summary.types.includes(type))
    )
      continue;
    return { credit: { target, fact: fact(subject, statement) } };
  }
  if (page.next !== null) {
    const pending = { cursor: page.next, observation };
    if (!Value.Check(creditVisit, pending)) incomplete();
    return { pending };
  }
  return {};
}

async function inspectArrival(client: KernelClient, scope: Scope, row: Link, visit?: CreditVisit) {
  const { subjectId, relation, resourceLanguage } = scope;
  const { assertion, summary } = row;
  const authored = relation === 'authored';
  const propertyId = authored ? 'schema:author' : 'schema:exampleOfWork';
  const type = authored ? 'schema:Book' : 'bf:Instance';
  if (
    !Value.Check(id, row.subject) ||
    subjectId === row.subject ||
    !assertion ||
    !matchesLink(row, { subjectId, propertyId }) ||
    summary.type !== type ||
    assertion.value.type !== 'value' ||
    assertion.value.content !== subjectId
  )
    incomplete();
  if (!publicRelatedWorkStatement(assertion)) {
    if (visit) restart();
    return {};
  }
  const holder = await observeSubject(client, { subjectId: row.subject, context: PAGE_GLOBAL_CONTEXT });
  const { subject } = holder.first;
  if (holder.first.account || subject.type !== type) incomplete();
  const link = fact(subject, assertion);
  const tag = resourceLanguage ? languageEvidence(subject, resourceLanguage) : undefined;
  if (resourceLanguage && !tag) {
    if (visit) restart();
    return {};
  }
  if (!authored) await confirmEdition(client, holder, row, subjectId);
  const proof = relation === 'translations' ? await readCredit(holder, row, visit) : undefined;
  const current = await holder.recheck();
  if (resourceLanguage && languageEvidence(current.subject, resourceLanguage)?.fact.statementId !== tag?.fact.statementId)
    incomplete();
  if (proof?.pending) return { pending: proof.pending };
  if (proof && !proof.credit) return {};
  return {
    item: {
      kind: 'related_book' as const,
      subjectId: row.subject,
      statementId: row.statement,
      relation,
      type,
      label: summary.label?.value.slice(0, 256) ?? null,
      revision: subject.revision,
      evidence: {
        link,
        target: subjectId,
        ...(tag && { resourceLanguage: tag }),
        ...(proof?.credit && { translator: proof.credit }),
        citations: 'unverified' as const,
      },
      next: { tool: 'subject_revision' as const, input: { subjectId: row.subject, revision: link.revision } },
    },
  };
}

/** A visit follows installations, independent of publication date or the target's own editorial head. */
export async function relatedBookChanges(client: KernelClient, scope: Scope, saved: unknown) {
  const mark = previous(position, saved);
  if (mark?.credit && scope.relation !== 'translations') invalidCheckpoint();
  const { subjectId, relation } = scope;
  const anchor = await observeSubject(client, { subjectId, context: PAGE_GLOBAL_CONTEXT });
  const { type } = anchor.first.subject;
  if (
    anchor.first.account ||
    (relation === 'authored' ? type !== 'schema:Person' && type !== 'schema:Organization' : type !== 'schema:Book')
  )
    throw new AgentError('Select the exact Work or credited Person or Organization.');
  // One incoming Edition may need several credit windows. Keep its original receiver position until decided.
  const limit = relation === 'translations' ? 1 : 4;
  const property = relation === 'authored' ? 'schema:author' : 'schema:exampleOfWork';
  const response = await anchor.endpoint.links.get({
    query: { property, language, limit, arrivals: mark?.receiver ?? 'start' },
    fetch: request,
  });
  if (mark && (response.status === 400 || response.status === 409)) restart(mark.receiver.startsWith('a_'));
  const page = result(response);
  if (!('links' in page)) incomplete();
  const point = page.arrivalCheckpoint;
  const end = page.next === null;
  if (
    response.status !== 200 ||
    !page.freshness?.caught_up ||
    page.partial ||
    !Array.isArray(page.links) ||
    page.links.length > limit ||
    !point ||
    !Value.Check(receiver, point) ||
    (end ? !point.startsWith('a_') : !point.startsWith('p_') || page.next !== point) ||
    (!mark && (!end || page.links.length)) ||
    (mark?.receiver === point && (!end || page.links.length))
  )
    incomplete();
  if (mark?.credit && !page.links.length) restart();
  const items = [];
  let credit: CreditVisit | undefined;
  for (const row of page.links) {
    const evidence = await inspectArrival(client, scope, row, mark?.credit);
    if (evidence.item) items.push(evidence.item);
    credit = evidence.pending;
  }
  await anchor.recheck();
  const state = !mark ? 'baseline' : credit || point !== mark.receiver ? 'changed' : 'unchanged';
  return {
    position: credit && mark ? { receiver: mark.receiver, credit } : { receiver: point },
    state,
    coverage: 'arrivals' as const,
    end: end && !credit,
    items,
  } as const;
}
