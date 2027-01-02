import { randomUUID } from 'node:crypto';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { nativeQueryValues } from '../../../src/database/native-source-query.ts';
import versions from '../../../src/semantic/selected-follows-versions.sql';
import {
  cancelIdentityEpochAdmission,
  stepIdentityEpochAdmission,
} from '../../../src/semantic/identity-epoch-admission.ts';
import { contextRelationRepair, linkProjection } from '../../../src/semantic/links.ts';
import { withReadTransaction } from '../../../src/semantic/read.ts';
import { checkRelationIdentityQuotient } from '../../../src/semantic/relation-graph-constraint.ts';
import { observeFollowsReservation } from '../../../src/semantic/selected-follows-adoption-reservation.ts';
import {
  discoverSelectedFollowsInSnapshot,
  SELECTED_FOLLOWS_GRAPH_BUDGET,
} from '../../../src/semantic/selected-follows-observation.ts';
import { subjectTarget } from '../../../src/semantic/subject.ts';
import { partitionOf, routeOf } from '../../../src/route/route.ts';
import { deadlineFor, withRequestDeadline } from '../../../src/request/deadline.ts';
import { admitted, awaitPublished, merge, quotedKey, withIdentityHttp } from './identity-operations-http.ts';
import type { HttpResponse } from '../../../../../specs/semantic-driver.ts';

const FOLLOWS = 'wdt:P155';
const FOLLOWED_BY = 'wdt:P156';
const RELEASE_TYPE = 'wd:Q20631656';

type RelationCandidate = {
  holder: string;
  target: string;
  candidate: string;
  context: string;
  source: string;
  proposal: OperationEvidence;
  acceptance: OperationEvidence;
};

type OperationEvidence = {
  operation: string;
  status: number;
  location: string | null;
  body: Record<string, unknown>;
};

type RelationEdge = { from: string; to: string; statements: string[] };

type EvidenceRecord = {
  holder: string;
  candidate: string;
  source: string;
  retainedSources: string[];
  release: string | null;
  statement: unknown;
};

export type SelectedFollowsObservation = {
  name: string;
  context: string;
  operations: unknown[];
  cleanup: OperationEvidence[];
  endpoints: Record<string, { status: number; body: Record<string, unknown>; canonical: string }>;
  forward: RelationEdge[];
  inverse: RelationEdge[];
  nativeSelection: Awaited<ReturnType<typeof discoverSelectedFollowsInSnapshot>>;
  evidence: EvidenceRecord[];
  history: Record<string, unknown>;
  violations: string[];
};

function evidence(answer: HttpResponse, operation: string): OperationEvidence {
  return {
    operation,
    status: answer.status,
    location: answer.headers.get('location'),
    body: answer.body,
  };
}

function requireStatus(answer: HttpResponse, status: number, operation: string): HttpResponse {
  if (answer.status !== status)
    throw new Error(`${operation}: expected ${status}; received ${answer.status} ${JSON.stringify(answer.body)}`);
  return answer;
}

function idempotencyHeaders(): Record<string, string> {
  return { 'Idempotency-Key': quotedKey() };
}

function canonicalEdge(property: string, from: string, to: string): [string, string] {
  if (property === FOLLOWS) return [from, to];
  if (property === FOLLOWED_BY) return [to, from];
  throw new Error(`Unexpected property in selected follows read: ${property}`);
}

function edgeKey(edge: Pick<RelationEdge, 'from' | 'to'>): string {
  return `${edge.from}\u0000${edge.to}`;
}

function canonicalizeEdge(
  property: string,
  from: string,
  to: string,
  canonical: ReadonlyMap<string, string>,
  statement: string,
): RelationEdge {
  const [orientedFrom, orientedTo] = canonicalEdge(property, from, to);
  return {
    from: canonical.get(orientedFrom) ?? orientedFrom,
    to: canonical.get(orientedTo) ?? orientedTo,
    statements: [statement],
  };
}

function mergedEdges(rows: RelationEdge[]): RelationEdge[] {
  const edges = new Map<string, RelationEdge>();
  for (const row of rows) {
    const key = edgeKey(row);
    const existing = edges.get(key);
    if (existing) existing.statements.push(...row.statements);
    else edges.set(key, { ...row, statements: [...row.statements] });
  }
  return [...edges.values()].sort((left, right) =>
    `${left.from}\u0000${left.to}`.localeCompare(`${right.from}\u0000${right.to}`),
  );
}

function sourceUrls(statement: unknown): string[] {
  if (!statement || typeof statement !== 'object') return [];
  const candidate = statement as {
    references?: { parts?: { property?: { id?: string }; value?: { content?: unknown } }[] }[];
  };
  return (candidate.references ?? []).flatMap((reference) =>
    (reference.parts ?? [])
      .filter((part) => part.property?.id === 'schema:url' && typeof part.value?.content === 'string')
      .map((part) => part.value!.content as string),
  );
}

function pairPresent(edges: readonly RelationEdge[], from: string, to: string): boolean {
  return edges.some((edge) => edge.from === from && edge.to === to);
}

function operationSucceeded(operation: OperationEvidence): boolean {
  return operation.status === 200 || operation.status === 201;
}

export async function runSelectedFollowsWitness(
  options: { reserveAdoptions?: boolean; reserveIdentityAdmission?: boolean } = {},
): Promise<SelectedFollowsObservation[]> {
  const observations: SelectedFollowsObservation[] = [];

  await withIdentityHttp(async (driver) => {
    let waitForCompetingReservation: ((candidate: string) => Promise<void>) | undefined;
    if (options.reserveAdoptions || options.reserveIdentityAdmission)
      observeFollowsReservation(driver.fixtures.pool, async (candidates) => {
        if (candidates.length === 1) await waitForCompetingReservation?.(candidates[0]!);
      });
    const follows = bundledRelease.properties[FOLLOWS] as
      | { relation?: { inverse?: string; acyclic?: boolean } }
      | undefined;
    if (follows?.relation?.inverse !== FOLLOWED_BY || follows.relation.acyclic !== true)
      throw new Error(`Bundled ${FOLLOWS} must declare inverse ${FOLLOWED_BY} and acyclic: true`);

    await driver.grant('editor', ['context:accept', 'context:adopt'], driver.globalContext);

    const editor = await driver.fixtures.person('editor');
    const acceptor = await driver.fixtures.person('acceptor');
    const routeKey = Buffer.from(driver.fixtures.runtime.routeKey, 'base64url');
    const usedPartitions = new Set([editor.accountId, acceptor.accountId].map((id) => partitionOf(routeOf(id)!)));
    async function createFollowsSubject(label: string) {
      let key = '';
      let ownerPartition = -1;
      for (let attempt = 0; attempt < 10_000; attempt++) {
        const candidate = randomUUID();
        const target = subjectTarget(routeKey, editor.accountId, candidate);
        const candidatePartition = partitionOf(target.route);
        if (usedPartitions.has(candidatePartition)) continue;
        key = candidate;
        ownerPartition = candidatePartition;
        usedPartitions.add(candidatePartition);
        break;
      }
      if (!key) throw new Error('Could not assign the Subject to a distinct native partition');

      const answer = requireStatus(
        await driver.request(
          'editor',
          'POST',
          '/v1/subjects',
          { type: RELEASE_TYPE, labels: { en: label } },
          { 'Idempotency-Key': JSON.stringify(key) },
        ),
        201,
        `create ${label}`,
      );
      const subject = answer.body.subject as { id?: unknown } | undefined;
      if (typeof subject?.id !== 'string')
        throw new Error(`create ${label}: subject id missing from ${JSON.stringify(answer.body)}`);
      const actualRoute = routeOf(subject.id);
      if (actualRoute === null || partitionOf(actualRoute) !== ownerPartition)
        throw new Error(`create ${label}: assigned partition ${ownerPartition}, got ${String(actualRoute)}`);
      return subject.id;
    }
    const first = await createFollowsSubject('Selected follows first endpoint');
    const b = await createFollowsSubject('Selected follows B');
    const last = await createFollowsSubject('Selected follows last endpoint');
    const [c, a] = [first, last].sort() as [string, string];
    const subjects = [a, b, c];

    const contextAnswer = requireStatus(
      await driver.request(
        'editor',
        'POST',
        '/v1/contexts',
        { labels: { en: 'Selected follows community' } },
        idempotencyHeaders(),
      ),
      201,
      'create community Context',
    );
    const contextBody = contextAnswer.body.context as { id?: unknown } | undefined;
    if (typeof contextBody?.id !== 'string')
      throw new Error(`create community Context: id missing from ${JSON.stringify(contextAnswer.body)}`);
    const community = contextBody.id;
    await driver.grant('acceptor', ['context:read', 'context:accept', 'context:adopt'], community);
    const partitions = new Set(subjects.map((id) => partitionOf(routeOf(id)!)));
    const projection = linkProjection(driver.fixtures.pool, contextRelationRepair(driver.fixtures.pool, routeKey));
    const selectionHeads = new Map<string, number>();

    function selectionKey(holder: string, target: string, context: string): string {
      return `${holder}\u0000${FOLLOWS}\u0000${target}\u0000${context}`;
    }

    function recordSelectionHead(holder: string, target: string, context: string, operation: OperationEvidence): void {
      const adoption = operation.body.adoption as { head?: unknown } | undefined;
      if (!operationSucceeded(operation) || typeof adoption?.head !== 'number')
        throw new Error(
          `${operation.operation}: successful adoption head missing from ${JSON.stringify(operation.body)}`,
        );
      selectionHeads.set(selectionKey(holder, target, context), adoption.head);
    }

    async function drain(): Promise<void> {
      await driver.projection('paused');
      try {
        for (let step = 0; step < 100; step++) {
          let pending = false;
          for (const partition of partitions) {
            const result = await projection.run(partition);
            if (result.status === 'stopped')
              throw new Error(`Selected follows projection stopped in partition ${partition}: ${result.reason}`);
            if (result.status === 'busy') await Bun.sleep(15);
            pending ||= result.status === 'busy' || result.envelopes > 0;
          }
          if (!pending) return;
        }
        throw new Error('Selected follows link projection did not drain');
      } finally {
        await driver.projection('running');
      }
    }

    async function proposeAndAccept(holder: string, target: string, context: string): Promise<RelationCandidate> {
      const source = `https://example.test/selected-follows/${randomUUID()}`;
      const proposed = requireStatus(
        await driver.request(
          'editor',
          'POST',
          `/v1/subjects/${holder}/candidates`,
          {
            statement: {
              property: { id: FOLLOWS },
              value: { type: 'value', content: target },
              references: [
                {
                  parts: [{ property: { id: 'schema:url' }, value: { type: 'value', content: source } }],
                },
              ],
            },
          },
          idempotencyHeaders(),
        ),
        201,
        `propose ${holder} ${FOLLOWS} ${target}`,
      );
      const candidate = proposed.body.candidate;
      if (typeof candidate !== 'string')
        throw new Error(`proposal candidate id missing from ${JSON.stringify(proposed.body)}`);
      const accepted = requireStatus(
        await driver.request(
          'acceptor',
          'POST',
          `/v1/subjects/${holder}/candidates/${candidate}:accept`,
          { context, expected_head: null },
          idempotencyHeaders(),
        ),
        200,
        `accept candidate ${candidate} in ${context}`,
      );
      return {
        holder,
        target,
        candidate,
        context,
        source,
        proposal: evidence(proposed, `propose ${holder} ${FOLLOWS} ${target}`),
        acceptance: evidence(accepted, `accept ${candidate} in ${context}`),
      };
    }

    async function adopt(edge: RelationCandidate, persona: 'editor' | 'acceptor'): Promise<OperationEvidence> {
      const answer = await driver.request(
        persona,
        'POST',
        `/v1/subjects/${edge.holder}:adopt`,
        {
          context: edge.context,
          property: FOLLOWS,
          target: edge.target,
          mode: 'replace',
          expected_head: selectionHeads.get(selectionKey(edge.holder, edge.target, edge.context)) ?? null,
          selection: [{ candidate: edge.candidate, rank: 'normal' }],
        },
        idempotencyHeaders(),
      );
      const result = evidence(answer, `adopt ${edge.holder} ${FOLLOWS} ${edge.target} in ${edge.context}`);
      if (operationSucceeded(result)) recordSelectionHead(edge.holder, edge.target, edge.context, result);
      return result;
    }

    async function unselect(edge: RelationCandidate, selection: OperationEvidence): Promise<OperationEvidence | null> {
      if (!operationSucceeded(selection)) return null;
      const currentHead = selectionHeads.get(selectionKey(edge.holder, edge.target, edge.context));
      if (currentHead === undefined) throw new Error(`${selection.operation}: current selection head is missing`);
      const answer = await driver.request(
        'acceptor',
        'POST',
        `/v1/subjects/${edge.holder}:adopt`,
        {
          context: edge.context,
          property: FOLLOWS,
          target: edge.target,
          mode: edge.context === driver.globalContext ? 'replace' : 'inherit',
          expected_head: currentHead,
          selection: [],
        },
        idempotencyHeaders(),
      );
      const result = evidence(answer, `clear ${edge.holder} ${FOLLOWS} ${edge.target} in ${edge.context}`);
      if (operationSucceeded(result)) recordSelectionHead(edge.holder, edge.target, edge.context, result);
      return result;
    }

    async function suppressGlobalEdge(holder: string, target: string): Promise<OperationEvidence> {
      const answer = await driver.request(
        'acceptor',
        'POST',
        `/v1/subjects/${holder}:adopt`,
        {
          context: community,
          property: FOLLOWS,
          target,
          mode: 'suppress',
          expected_head: selectionHeads.get(selectionKey(holder, target, community)) ?? null,
          selection: [],
        },
        idempotencyHeaders(),
      );
      const result = evidence(answer, `suppress inherited ${holder} ${FOLLOWS} ${target} in ${community}`);
      if (operationSucceeded(result)) recordSelectionHead(holder, target, community, result);
      return result;
    }

    async function readCanonical(
      id: string,
    ): Promise<{ status: number; body: Record<string, unknown>; canonical: string }> {
      const answer = await driver.request('editor', 'GET', `/v1/subjects/${id}`);
      if (answer.status === 200) {
        const subject = answer.body.subject as { id?: unknown } | undefined;
        if (typeof subject?.id !== 'string')
          throw new Error(`read canonical ${id}: subject id missing from ${JSON.stringify(answer.body)}`);
        return { status: answer.status, body: answer.body, canonical: subject.id };
      }
      if (answer.status === 308) {
        const redirect = answer.body.redirect as { from?: unknown; to?: unknown } | undefined;
        if (redirect?.from !== id || typeof redirect.to !== 'string')
          throw new Error(`read canonical ${id}: invalid redirect ${JSON.stringify(answer.body)}`);
        return { status: answer.status, body: answer.body, canonical: redirect.to };
      }
      throw new Error(`read canonical ${id}: ${answer.status} ${JSON.stringify(answer.body)}`);
    }

    async function readEvidence(candidates: RelationCandidate[]): Promise<EvidenceRecord[]> {
      const records: EvidenceRecord[] = [];
      for (const candidate of candidates) {
        const route = routeOf(candidate.holder);
        if (route === null) throw new Error(`Candidate holder is not routable: ${candidate.holder}`);
        const result = await driver.fixtures.pool.query<{
          candidate_id: string;
          statement: unknown;
          release: string;
        }>(
          `SELECT candidate_id::text, statement, release
             FROM semantic.candidate
            WHERE route=$1 AND subject_id=$2 AND candidate_id=$3`,
          [route, candidate.holder, candidate.candidate],
        );
        const row = result.rows[0];
        records.push({
          holder: candidate.holder,
          candidate: candidate.candidate,
          source: candidate.source,
          retainedSources: row ? sourceUrls(row.statement) : [],
          release: row?.release ?? null,
          statement: row?.statement ?? null,
        });
      }
      return records;
    }

    async function capture(
      name: string,
      context: string,
      operations: unknown[],
      candidates: RelationCandidate[],
      options: {
        cyclePair?: readonly [string, string];
        canonicalTogether?: readonly [string, string];
        requiredEdges?: readonly (readonly [string, string])[];
        forbiddenEdges?: readonly (readonly [string, string])[];
        eitherEdges?: readonly [readonly [string, string], readonly [string, string]];
      } = {},
    ): Promise<SelectedFollowsObservation> {
      const endpointRows = await Promise.all(subjects.map(async (id) => [id, await readCanonical(id)] as const));
      const endpoints = Object.fromEntries(endpointRows);
      const canonical = new Map(endpointRows.map(([id, read]) => [id, read.canonical]));
      const visibleSubjects = [...new Set(endpointRows.map(([, read]) => read.canonical))];
      const forwardRows: RelationEdge[] = [];
      const inverseRows: RelationEdge[] = [];

      for (const holder of visibleSubjects) {
        const forward = requireStatus(
          await driver.request(
            'acceptor',
            'GET',
            `/v1/subjects/${holder}/relations?property=${FOLLOWS}&context=${context}&limit=100`,
          ),
          200,
          `read forward ${FOLLOWS} for ${holder} in ${context}`,
        );
        const relations = forward.body.relations as {
          target?: unknown;
          statement?: { id?: unknown; property?: { id?: unknown } };
        }[];
        for (const relation of relations) {
          if (typeof relation.target !== 'string' || typeof relation.statement?.id !== 'string')
            throw new Error(`forward relation has no resolved target or statement: ${JSON.stringify(relation)}`);
          const property =
            typeof relation.statement.property?.id === 'string' ? relation.statement.property.id : FOLLOWS;
          forwardRows.push(canonicalizeEdge(property, holder, relation.target, canonical, relation.statement.id));
        }

        const inverse = requireStatus(
          await driver.request(
            'acceptor',
            'GET',
            `/v1/subjects/${holder}/links?property=${FOLLOWS}&context=${context}&limit=100`,
          ),
          200,
          `read inverse ${FOLLOWED_BY} for ${holder} in ${context}`,
        );
        const links = inverse.body.links as {
          subject?: unknown;
          statement?: unknown;
        }[];
        for (const link of links) {
          if (typeof link.subject !== 'string' || typeof link.statement !== 'string')
            throw new Error(`inverse link has no holder or statement: ${JSON.stringify(link)}`);
          // The inverse page is read as P156 (anchor -> holder); normalize it once to P155.
          inverseRows.push(canonicalizeEdge(FOLLOWED_BY, holder, link.subject, canonical, link.statement));
        }
      }

      const forward = mergedEdges(forwardRows);
      const inverse = mergedEdges(inverseRows);
      const forwardKeys = new Set(forward.map(edgeKey));
      const inverseKeys = new Set(inverse.map(edgeKey));
      const nativeSelection = await withReadTransaction(driver.fixtures.pool, (tx) =>
        discoverSelectedFollowsInSnapshot(tx, context),
      );
      const evidenceRows = await readEvidence(candidates);
      const histories = await Promise.all(
        subjects.map(async (id) => [id, await driver.inspect.revisions(id)] as const),
      );
      const violations: string[] = [];
      if (forwardKeys.size !== inverseKeys.size || [...forwardKeys].some((key) => !inverseKeys.has(key)))
        violations.push('forward and inverse selected-edge reads disagree after P156 normalization');

      if (nativeSelection.status === 'indeterminate') {
        violations.push(`native Follows graph is indeterminate: ${nativeSelection.reason}`);
      } else {
        const graph = checkRelationIdentityQuotient({
          ...nativeSelection,
          budget: SELECTED_FOLLOWS_GRAPH_BUDGET,
        });
        if (graph.status !== 'clear')
          violations.push(`native Follows graph is ${graph.status}: ${JSON.stringify(graph)}`);
        const known = new Set(candidates.map(({ candidate }) => candidate));
        const statementKey = (from: string, to: string, statement: string) =>
          `${edgeKey({ from, to })}\u0000${statement}`;
        const selected = new Set(
          nativeSelection.edges
            .filter(({ statement }) => known.has(statement))
            .map(({ subject, target, statement }) =>
              statementKey(canonical.get(subject) ?? subject, canonical.get(target) ?? target, statement),
            ),
        );
        for (const [direction, rows] of [
          ['forward', forward],
          ['inverse', inverse],
        ] as const) {
          const projected = new Set(
            rows.flatMap(({ from, to, statements }) =>
              statements
                .filter((statement) => known.has(statement))
                .map((statement) => statementKey(from, to, statement)),
            ),
          );
          if (projected.size !== selected.size || [...selected].some((key) => !projected.has(key)))
            violations.push(`${direction} selected statements disagree with the addressed native slots`);
        }
      }

      if (options.canonicalTogether) {
        const [left, right] = options.canonicalTogether;
        if ((canonical.get(left) ?? left) !== (canonical.get(right) ?? right))
          violations.push(`expected merged canonical identity for ${left} and ${right}`);
      }

      const selfLoops = forward.filter((edge) => edge.from === edge.to);
      if (selfLoops.length) violations.push(`canonical self-loop: ${JSON.stringify(selfLoops)}`);

      if (options.cyclePair) {
        const left = canonical.get(options.cyclePair[0]) ?? options.cyclePair[0];
        const right = canonical.get(options.cyclePair[1]) ?? options.cyclePair[1];
        if (pairPresent(forward, left, right) && pairPresent(forward, right, left))
          violations.push(`directed two-edge cycle: ${left} -> ${right} -> ${left}`);
      }

      for (const [from, to] of options.requiredEdges ?? []) {
        const canonicalFrom = canonical.get(from) ?? from;
        const canonicalTo = canonical.get(to) ?? to;
        if (!pairPresent(forward, canonicalFrom, canonicalTo))
          violations.push(`expected selected edge missing: ${canonicalFrom} -> ${canonicalTo}`);
      }
      for (const [from, to] of options.forbiddenEdges ?? []) {
        const canonicalFrom = canonical.get(from) ?? from;
        const canonicalTo = canonical.get(to) ?? to;
        if (pairPresent(forward, canonicalFrom, canonicalTo))
          violations.push(`suppressed edge remains selected: ${canonicalFrom} -> ${canonicalTo}`);
      }
      if (options.eitherEdges) {
        const [[firstFrom, firstTo], [secondFrom, secondTo]] = options.eitherEdges;
        if (
          !pairPresent(forward, canonical.get(firstFrom) ?? firstFrom, canonical.get(firstTo) ?? firstTo) &&
          !pairPresent(forward, canonical.get(secondFrom) ?? secondFrom, canonical.get(secondTo) ?? secondTo)
        )
          violations.push('neither concurrent opposite edge was selected');
      }

      for (const item of evidenceRows) {
        if (item.release !== bundledDigest || !item.retainedSources.includes(item.source))
          violations.push(`original candidate evidence changed or disappeared: ${item.candidate}`);
      }

      return {
        name,
        context,
        operations,
        cleanup: [],
        endpoints,
        forward,
        inverse,
        nativeSelection,
        evidence: evidenceRows,
        history: Object.fromEntries(histories),
        violations,
      };
    }

    async function clearSuccessful(
      edges: readonly RelationCandidate[],
      selections: readonly OperationEvidence[],
    ): Promise<OperationEvidence[]> {
      const cleanup: OperationEvidence[] = [];
      for (let index = 0; index < edges.length; index++) {
        const result = await unselect(edges[index]!, selections[index]!);
        if (!result) continue;
        cleanup.push(result);
        if (!operationSucceeded(result))
          throw new Error(`${result.operation}: ${result.status} ${JSON.stringify(result.body)}`);
      }
      await drain();
      return cleanup;
    }

    const sequentialForward = await proposeAndAccept(a, b, driver.globalContext);
    const sequentialReverse = await proposeAndAccept(b, a, driver.globalContext);
    const firstSelection = await adopt(sequentialForward, 'acceptor');
    await drain();
    const sequentialFirst = await capture(
      'sequential edge before attempted closure',
      driver.globalContext,
      [sequentialForward.proposal, sequentialForward.acceptance, firstSelection],
      [sequentialForward],
      { requiredEdges: [[a, b]] },
    );
    sequentialFirst.cleanup = await clearSuccessful([sequentialForward], [firstSelection]);

    const reopenFirst = await adopt(sequentialForward, 'acceptor');
    const closeSequential = await adopt(sequentialReverse, 'acceptor');
    await drain();
    const sequential = await capture(
      'sequential closing-edge selection',
      driver.globalContext,
      [
        sequentialForward.proposal,
        sequentialForward.acceptance,
        sequentialReverse.proposal,
        sequentialReverse.acceptance,
        reopenFirst,
        closeSequential,
      ],
      [sequentialForward, sequentialReverse],
      { cyclePair: [a, b], requiredEdges: [[a, b]] },
    );
    sequential.cleanup = await clearSuccessful([sequentialForward, sequentialReverse], [reopenFirst, closeSequential]);
    observations.push(sequentialFirst, sequential);

    const concurrentForward = await proposeAndAccept(a, b, driver.globalContext);
    const concurrentReverse = await proposeAndAccept(b, a, driver.globalContext);
    const reserved = new Set<string>();
    if (options.reserveAdoptions) {
      const competing = new Set([concurrentForward.candidate, concurrentReverse.candidate]);
      const bothReserved = Promise.withResolvers<void>();
      waitForCompetingReservation = async (candidate) => {
        if (!competing.has(candidate)) return;
        reserved.add(candidate);
        if (reserved.size === competing.size) bothReserved.resolve();
        else await withRequestDeadline(deadlineFor(2_000), () => bothReserved.promise);
      };
    }
    const [concurrentOne, concurrentTwo] = await Promise.all([
      adopt(concurrentForward, 'editor'),
      adopt(concurrentReverse, 'acceptor'),
    ]);
    waitForCompetingReservation = undefined;
    await drain();
    const concurrent = await capture(
      'concurrently adopted opposite edges on distinct native partitions',
      driver.globalContext,
      [
        concurrentForward.proposal,
        concurrentForward.acceptance,
        concurrentReverse.proposal,
        concurrentReverse.acceptance,
        concurrentOne,
        concurrentTwo,
        { partitions: [...partitions].sort((left, right) => left - right), reserved: [...reserved] },
      ],
      [concurrentForward, concurrentReverse],
      {
        cyclePair: [a, b],
        eitherEdges: [
          [a, b],
          [b, a],
        ],
      },
    );
    concurrent.cleanup = await clearSuccessful([concurrentForward, concurrentReverse], [concurrentOne, concurrentTwo]);
    observations.push(concurrent);

    const inherited = await proposeAndAccept(a, b, driver.globalContext);
    const communityReverse = await proposeAndAccept(b, a, community);
    const globalSelection = await adopt(inherited, 'acceptor');
    await drain();
    const globalBase = await capture(
      'Global base before community reverse selection',
      driver.globalContext,
      [inherited.proposal, inherited.acceptance, globalSelection],
      [inherited],
      { requiredEdges: [[a, b]] },
    );
    const communitySelection = await adopt(communityReverse, 'acceptor');
    await drain();
    const communityOverlay = await capture(
      'inherited Global edge plus community Context reverse edge',
      community,
      [communityReverse.proposal, communityReverse.acceptance, communitySelection],
      [inherited, communityReverse],
      { cyclePair: [a, b], requiredEdges: [[a, b]] },
    );
    const suppression = await suppressGlobalEdge(a, b);
    if (!operationSucceeded(suppression))
      throw new Error(`${suppression.operation}: ${suppression.status} ${JSON.stringify(suppression.body)}`);
    const localSelection = operationSucceeded(communitySelection)
      ? communitySelection
      : await adopt(communityReverse, 'acceptor');
    await drain();
    const suppressedView = await capture(
      'community suppression removes the inherited Global edge',
      community,
      [suppression, localSelection],
      [inherited, communityReverse],
      { requiredEdges: [[b, a]], forbiddenEdges: [[a, b]] },
    );
    communityOverlay.cleanup = await clearSuccessful([communityReverse], [localSelection]);
    const suppressionHead = suppression.body.adoption as { head?: unknown } | undefined;
    if (typeof suppressionHead?.head !== 'number')
      throw new Error(`${suppression.operation}: adoption head missing from ${JSON.stringify(suppression.body)}`);
    const restore = await driver.request(
      'acceptor',
      'POST',
      `/v1/subjects/${a}:adopt`,
      {
        context: community,
        property: FOLLOWS,
        target: b,
        mode: 'inherit',
        expected_head: suppressionHead.head,
        selection: [],
      },
      idempotencyHeaders(),
    );
    const restoreEvidence = evidence(restore, `restore inherited ${a} ${FOLLOWS} ${b} in ${community}`);
    if (!operationSucceeded(restoreEvidence))
      throw new Error(`${restoreEvidence.operation}: ${restore.status} ${JSON.stringify(restore.body)}`);
    recordSelectionHead(a, b, community, restoreEvidence);
    communityOverlay.cleanup.push(restoreEvidence, ...(await clearSuccessful([inherited], [globalSelection])));
    suppressedView.cleanup = [...communityOverlay.cleanup];
    observations.push(globalBase, communityOverlay, suppressedView);

    const firstOverlay = await proposeAndAccept(c, b, community);
    const proposedGlobal = await proposeAndAccept(b, c, driver.globalContext);
    const firstOverlaySelection = await adopt(firstOverlay, 'acceptor');
    const closingGlobal = await adopt(proposedGlobal, 'acceptor');
    await drain();
    const globalAfterOverlay = await capture(
      'Global selection after an overlay on a different holder',
      community,
      [firstOverlaySelection, closingGlobal],
      [firstOverlay, proposedGlobal],
      { cyclePair: [b, c], requiredEdges: [[c, b]] },
    );
    globalAfterOverlay.cleanup = await clearSuccessful(
      [firstOverlay, proposedGlobal],
      [firstOverlaySelection, closingGlobal],
    );
    observations.push(globalAfterOverlay);

    if (options.reserveAdoptions) {
      const inheritedDecision = await proposeAndAccept(a, b, driver.globalContext);
      const opposite = await proposeAndAccept(b, a, community);
      const chosen = await adopt(inheritedDecision, 'acceptor');
      const decisionPath = `/v1/subjects/${a}/candidates/${inheritedDecision.candidate}`;
      const reject = requireStatus(
        await driver.request(
          'acceptor',
          'POST',
          `${decisionPath}:reject`,
          { context: community, expected_head: null },
          idempotencyHeaders(),
        ),
        200,
        'reject the inherited Follows candidate in the Context',
      );
      const rejectedHead = (reject.body.acceptance as { head?: unknown } | undefined)?.head;
      if (typeof rejectedHead !== 'number') throw new Error('Context rejection did not return its native head');
      const local = await adopt(opposite, 'acceptor');
      const restoreHeaders = idempotencyHeaders();
      const restoreDecision = () =>
        driver.request(
          'acceptor',
          'POST',
          `${decisionPath}:accept`,
          { context: community, expected_head: rejectedHead },
          restoreHeaders,
        );
      const refused = requireStatus(await restoreDecision(), 409, 'refuse to restore a cycle-closing inherited edge');
      await drain();
      const blocked = await capture(
        'Context reaccept is refused while the opposite edge is selected',
        community,
        [
          chosen,
          evidence(reject, 'reject inherited candidate'),
          local,
          evidence(refused, 'reaccept inherited candidate'),
        ],
        [inheritedDecision, opposite],
        { requiredEdges: [[b, a]], forbiddenEdges: [[a, b]] },
      );
      blocked.cleanup = await clearSuccessful([opposite], [local]);
      observations.push(blocked);

      const restored = requireStatus(
        await restoreDecision(),
        200,
        'retry the same reaccept after removing the opposite edge',
      );
      const restoredHead = (restored.body.acceptance as { head?: unknown } | undefined)?.head;
      if (restoredHead !== rejectedHead + 1) throw new Error('Refused Context reaccept advanced the native head');
      await drain();
      const reopened = await capture(
        'The same Context reaccept restores the inherited edge after removal',
        community,
        [evidence(restored, 'retry reaccept of inherited candidate')],
        [inheritedDecision, opposite],
        { requiredEdges: [[a, b]], forbiddenEdges: [[b, a]] },
      );
      reopened.cleanup = await clearSuccessful([inheritedDecision], [chosen]);
      observations.push(reopened);

      await driver.grant('steward', ['moderation:hide', 'moderation:takedown'], driver.globalContext);
      const localRestore = await proposeAndAccept(a, b, community);
      const globalReverse = await proposeAndAccept(b, a, driver.globalContext);
      const selectedLocal = await adopt(localRestore, 'acceptor');
      const moderationPath = `/v1/subjects/${a}/candidates/${localRestore.candidate}`;
      const hidden = requireStatus(
        await driver.request(
          'steward',
          'POST',
          `${moderationPath}:hide`,
          { reason: 'Hide selected edge' },
          idempotencyHeaders(),
        ),
        200,
        'hide the locally selected Follows candidate',
      );
      const selectedReverse = await adopt(globalReverse, 'acceptor');
      const moderationHeaders = idempotencyHeaders();
      const restoreHidden = () =>
        driver.request(
          'steward',
          'POST',
          `${moderationPath}:restore`,
          { reason: 'Restore selected edge' },
          moderationHeaders,
        );
      const refusedRestore = requireStatus(await restoreHidden(), 409, 'refuse to restore a cycle-closing candidate');
      await drain();
      const blockedRestore = await capture(
        'Candidate restore is refused while its Context would be cyclic',
        community,
        [
          selectedLocal,
          evidence(hidden, 'hide local Follows'),
          selectedReverse,
          evidence(refusedRestore, 'restore local Follows'),
        ],
        [localRestore, globalReverse],
        { requiredEdges: [[b, a]], forbiddenEdges: [[a, b]] },
      );
      blockedRestore.cleanup = await clearSuccessful([globalReverse], [selectedReverse]);
      observations.push(blockedRestore);

      const restoredCandidate = requireStatus(await restoreHidden(), 200, 'retry the same candidate restoration');
      if (restoredCandidate.body.security_revision !== Number(hidden.body.security_revision) + 1)
        throw new Error('Refused candidate restoration advanced the native security revision');
      await drain();
      const candidateRestored = await capture(
        'The same candidate restore succeeds after removal of the opposite edge',
        community,
        [evidence(restoredCandidate, 'retry local Follows restoration')],
        [localRestore, globalReverse],
        { requiredEdges: [[a, b]], forbiddenEdges: [[b, a]] },
      );
      candidateRestored.cleanup = await clearSuccessful([localRestore], [selectedLocal]);
      observations.push(candidateRestored);

      const compactReservations = new Set<string>();
      waitForCompetingReservation = async (statement) => {
        compactReservations.add(statement);
      };
      const created = requireStatus(
        await driver.request(
          'editor',
          'POST',
          '/v1/subjects',
          {
            type: RELEASE_TYPE,
            labels: { en: 'Selected follows compact creation' },
            statements: {
              [FOLLOWS]: [
                {
                  property: { id: FOLLOWS },
                  value: { type: 'value', content: c },
                  references: [
                    {
                      parts: [
                        {
                          property: { id: 'schema:url' },
                          value: { type: 'value', content: 'https://example.test/selected-follows/compact-creation' },
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          },
          idempotencyHeaders(),
        ),
        201,
        'create a Subject with selected compact Follows',
      );
      waitForCompetingReservation = undefined;
      const birth = (created.body.subject as { id?: unknown } | undefined)?.id;
      if (typeof birth !== 'string' || routeOf(birth) === null)
        throw new Error('Compact creation has no routed Subject');
      subjects.push(birth);
      partitions.add(partitionOf(routeOf(birth)!));
      await drain();
      const birthObservation = await capture(
        'Compact creation reserves its original selected edge',
        driver.globalContext,
        [evidence(created, 'create compact Follows'), { reserved: [...compactReservations] }],
        [],
        { requiredEdges: [[birth, c]] },
      );
      const nativeBirth =
        birthObservation.nativeSelection.status === 'observed' &&
        birthObservation.nativeSelection.edges.find(({ subject, target }) => subject === birth && target === c);
      if (!nativeBirth || nativeBirth.revision !== 1 || !compactReservations.has(nativeBirth.statement))
        birthObservation.violations.push('The published compact statement did not pass the native birth reservation');
      observations.push(birthObservation);
    }

    const pathAB = await proposeAndAccept(a, b, driver.globalContext);
    const pathBC = await proposeAndAccept(b, c, driver.globalContext);
    const pathSelectionAB = await adopt(pathAB, 'acceptor');
    const pathSelectionBC = await adopt(pathBC, 'acceptor');
    const selected = [pathSelectionAB, pathSelectionBC];
    const path = [pathAB, pathBC];
    const required: [string, string][] = [
      [a, b],
      [b, c],
    ];
    if (!options.reserveIdentityAdmission) {
      const shortcut = await proposeAndAccept(a, c, driver.globalContext);
      selected.push(await adopt(shortcut, 'acceptor'));
      path.push(shortcut);
      required.push([a, c]);
    }
    await drain();
    const beforeMerge = await capture('A to B to C path before endpoint merge', driver.globalContext, selected, path, {
      requiredEdges: required,
    });
    observations.push(beforeMerge);

    await driver.grant('acceptor', ['gate:subject_identity'], driver.globalContext);
    const mergeKey = quotedKey();
    const mergeAdmission = await merge(driver, [a, c], mergeKey);
    const mergeOperations: unknown[] = [evidence(mergeAdmission, 'admit native Subject merge')];
    if (options.reserveIdentityAdmission) {
      requireStatus(mergeAdmission, 409, 'refuse quotient of the two-edge path');
      const [survivor, redirected] = [a, c].sort();
      const {
        rows: [custody],
      } = await driver.fixtures.pool.query<{ binding: boolean; job: boolean }>(
        `WITH target AS (SELECT $1::text AS survivor, $2::text AS redirected)
         SELECT
           EXISTS (SELECT 1 FROM semantic.identity_epoch_receipt_claim c
             WHERE c.intent->>'survivor' = target.survivor AND c.intent->>'redirected' = target.redirected) AS binding,
           EXISTS (SELECT 1 FROM semantic.identity_epoch_job j
             WHERE j.intent->>'survivor' = target.survivor AND j.intent->>'redirected' = target.redirected) AS job
         FROM target`,
        [survivor, redirected],
      );
      mergeOperations.push(custody);
    }
    const mergeAccepted = mergeAdmission.status === 202;
    if (mergeAccepted) {
      const { id } = admitted(mergeAdmission);
      mergeOperations.push(evidence(await awaitPublished(driver, id), 'read published native Subject merge'));
    } else {
      requireStatus(mergeAdmission, 409, 'decline the conflicting Subject merge');
    }
    await drain();
    const afterMerge = await capture(
      options.reserveIdentityAdmission
        ? 'A to B to C after attempting to merge A and C'
        : 'A to B to C plus shortcut after attempting to merge A and C',
      driver.globalContext,
      mergeOperations,
      path,
      mergeAccepted ? { cyclePair: [a, b], canonicalTogether: [a, c] } : { requiredEdges: required },
    );
    if (!mergeAccepted && afterMerge.endpoints[a]!.canonical === afterMerge.endpoints[c]!.canonical)
      afterMerge.violations.push('the declined merge changed the canonical identities');
    observations.push(afterMerge);
    if (options.reserveIdentityAdmission) {
      afterMerge.cleanup = await clearSuccessful([pathBC], [pathSelectionBC]);
      const readHold = async (id: string) =>
        (
          await driver.fixtures.pool.query<{ state: string; epoch: string; vertices: string[] | null }>(
            `SELECT state, epoch::text, follows_hold::text[] AS vertices
             FROM semantic.identity_epoch_job WHERE (partition_no,job_id)=($1,$2)`,
            [partitionOf(routeOf(id)!), id],
          )
        ).rows[0];
      async function finishCancellation(job: { jobId: string; epoch: bigint }) {
        for (let step = 0; step < 100; step++) {
          if ((await stepIdentityEpochAdmission(driver.fixtures.pool, job)).state === 'cancelled') break;
        }
        return readHold(job.jobId);
      }

      // Pause the writer after its snapshot sees no hold, then commit the merge.
      const predicatesRead = Promise.withResolvers<void>();
      const resumeAdoption = Promise.withResolvers<void>();
      waitForCompetingReservation = async (candidate) => {
        if (candidate !== pathBC.candidate) return;
        predicatesRead.resolve();
        await resumeAdoption.promise;
      };
      const racing = adopt(pathBC, 'editor');
      let retry: HttpResponse;
      let racingAdoption: OperationEvidence;
      try {
        const reachedPredicates = await Promise.race([
          predicatesRead.promise.then(() => true),
          racing.then(() => false),
        ]);
        if (!reachedPredicates)
          throw new Error(`Competing adoption returned before reading the hold: ${JSON.stringify(await racing)}`);
        retry = await merge(driver, [a, c], mergeKey);
      } finally {
        waitForCompetingReservation = undefined;
        resumeAdoption.resolve();
        racingAdoption = await racing;
      }
      const { id: cancelledId } = admitted(retry);
      if (partitionOf(routeOf(cancelledId)!) === partitionOf(routeOf(b)!))
        throw new Error('The adoption and identity admission must use distinct native homes');
      const preparing = await readHold(cancelledId);
      if (preparing?.state !== 'preparing' || ![a, b, c].every((vertex) => preparing.vertices?.includes(vertex)))
        throw new Error(
          `Native identity admission did not retain the affected Follows component: ${JSON.stringify(preparing)}`,
        );
      if (racingAdoption.status !== 503 || racingAdoption.body.code !== 'transaction_retry_exhausted')
        throw new Error(
          `A stale Follows writer did not return retryable contention: ${JSON.stringify(racingAdoption)}`,
        );

      const job = { jobId: cancelledId, epoch: BigInt(preparing.epoch) };
      await cancelIdentityEpochAdmission(driver.fixtures.pool, job);
      const cancelling = await readHold(cancelledId);
      if (
        cancelling?.state !== 'cancelling' ||
        JSON.stringify(cancelling.vertices) !== JSON.stringify(preparing.vertices)
      )
        throw new Error(`Starting cancellation did not preserve the Follows hold: ${JSON.stringify(cancelling)}`);
      const duringCancellation = await adopt(pathBC, 'acceptor');
      if (duringCancellation.status !== 503 || duringCancellation.body.code !== 'transaction_retry_exhausted')
        throw new Error(
          `Cancelling identity job allowed an overlapping Follows write: ${JSON.stringify(duringCancellation)}`,
        );
      const cancelled = await finishCancellation(job);
      if (cancelled?.state !== 'cancelled' || JSON.stringify(cancelled.vertices) !== JSON.stringify(preparing.vertices))
        throw new Error(`Native cancellation did not settle the retained Follows scope: ${JSON.stringify(cancelled)}`);
      const reopened = await adopt(pathBC, 'acceptor');
      if (reopened.status !== 200)
        throw new Error(`Terminal cancellation did not reopen the original edge: ${JSON.stringify(reopened)}`);
      await drain();
      const afterCancellation = await capture(
        'A stale Follows write loses to native admission and reopens after terminal cancellation',
        driver.globalContext,
        [
          evidence(retry, 'retry native Subject merge'),
          preparing,
          racingAdoption,
          cancelling,
          duringCancellation,
          cancelled,
          reopened,
        ],
        path,
        { requiredEdges: required },
      );
      if (afterCancellation.endpoints[a]!.canonical === afterCancellation.endpoints[c]!.canonical)
        afterCancellation.violations.push('terminal cancellation changed the original canonical identities');
      afterCancellation.cleanup = await clearSuccessful([pathBC], [reopened]);
      observations.push(afterCancellation);

      const next = await merge(driver, [a, c]);
      const { id } = admitted(next);
      const held = await readHold(id);
      if (held?.state !== 'preparing' || ![a, b, c].every((vertex) => held.vertices?.includes(vertex)))
        throw new Error(
          `Native identity admission did not retain the affected Follows component: ${JSON.stringify(held)}`,
        );
      const duringPreparation = await adopt(pathBC, 'acceptor');
      if (duringPreparation.status !== 503)
        throw new Error(`Held Follows scope admitted an overlapping edge: ${JSON.stringify(duringPreparation)}`);
      const published = await awaitPublished(driver, id);
      const settled = await readHold(id);
      if (settled?.state !== 'published' || JSON.stringify(settled.vertices) !== JSON.stringify(held.vertices))
        throw new Error(`Native publication did not settle the retained Follows scope: ${JSON.stringify(settled)}`);
      const afterPublication = await adopt(pathBC, 'acceptor');
      if (afterPublication.status !== 409)
        throw new Error(`Published quotient did not replace the pending hold: ${JSON.stringify(afterPublication)}`);
      await drain();
      observations.push(
        await capture(
          'The same endpoint merge publishes after removal of the opposite path edge',
          driver.globalContext,
          [
            evidence(next, 'admit a fresh native Subject merge'),
            held,
            duringPreparation,
            evidence(published, 'read published native Subject merge'),
            settled,
            afterPublication,
          ],
          path,
          { requiredEdges: [[a, b]], forbiddenEdges: [[b, c]], canonicalTogether: [a, c] },
        ),
      );

      if (options.reserveAdoptions) {
        // A now redirects to C. Moderation still addresses the original candidate.
        const moderate = async (action: 'hide' | 'restore') =>
          requireStatus(
            await driver.request(
              'steward',
              'POST',
              `/v1/subjects/${a}/candidates/${pathAB.candidate}:${action}`,
              { reason: 'Review original Follows after merge' },
              idempotencyHeaders(),
            ),
            200,
            action + ' the original selection',
          );
        const terminalRevision = async () => {
          const result = await driver.fixtures.pool.query<{ revision: string }>(
            versions.sql,
            nativeQueryValues(versions, { vertices: [c] }),
          );
          return BigInt(result.rows[0]!.revision);
        };
        await moderate('hide');
        const previous = await terminalRevision();
        await moderate('restore');
        if ((await terminalRevision()) <= previous)
          throw new Error('Restoring an original alias left the canonical Follows proof current');
        const closing = await adopt(pathBC, 'acceptor');
        if (closing.status !== 409)
          throw new Error('The restored original did not block the reverse edge at its terminal');
        await drain();
      }

      await driver.fixtures.stopIdentityWorker();
      const d = await createFollowsSubject('Selected follows independent merge endpoint');
      partitions.add(partitionOf(routeOf(d)!));
      const overlap = await merge(driver, [b, d]);
      const overlapId = admitted(overlap).id;
      if (partitionOf(routeOf(overlapId)!) === partitionOf(routeOf(id)!))
        throw new Error('The next Follows hold must use a distinct native identity home');
      const aliasHold = await readHold(overlapId);
      if (aliasHold?.state !== 'preparing' || ![a, b, c, d].every((vertex) => aliasHold.vertices?.includes(vertex)))
        throw new Error(`Overlapping hold did not retain the selected original alias: ${JSON.stringify(aliasHold)}`);
      const overlappingJob = { jobId: overlapId, epoch: BigInt(aliasHold.epoch) };
      await cancelIdentityEpochAdmission(driver.fixtures.pool, overlappingJob);
      const overlapSettled = await finishCancellation(overlappingJob);
      if (
        overlapSettled?.state !== 'cancelled' ||
        JSON.stringify(overlapSettled.vertices) !== JSON.stringify(aliasHold.vertices)
      )
        throw new Error(`Overlapping hold changed before terminal cancellation: ${JSON.stringify(overlapSettled)}`);
      await drain();
      observations.push(
        await capture(
          'An independent identity job retains a selected original alias until settlement',
          driver.globalContext,
          [evidence(overlap, 'admit merge at a distinct identity home'), aliasHold, overlapSettled],
          path,
          { requiredEdges: [[a, b]], canonicalTogether: [a, c] },
        ),
      );
    }
  });

  return observations;
}
