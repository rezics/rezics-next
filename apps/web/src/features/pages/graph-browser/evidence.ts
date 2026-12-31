import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import type { SubjectRead } from '@rezics/client';
import { readNativeSpoilerLevel } from '@rezics/filter';
import type { AgentHandoffContext, AgentHandoffProposal } from '@rezics/operations/agent-handoff';
import { hasUuidShape, SPOILER_PROPERTY } from '../reading-values';
import { candidateContext } from '../visit-host-port';
import {
  GRAPH_DETAIL_BYTE_CAP,
  GRAPH_EDGE_BUDGET,
  GRAPH_LIMIT,
  graphContainsEdge,
  jsonBytes,
  matchesEdgeDetail,
  type ExploreFailure,
  type GraphEdge,
  type GraphRead,
  type GraphTruncation,
} from './index';

export type GraphReading = Extract<GraphRead, { ok: true }>;
export type Context = Extract<AgentHandoffContext, { kind: 'graph' }>;
export type Proposal = Extract<AgentHandoffProposal, { kind: 'graph' }>;
export type EdgeFact = Context['edges'][number];
export type Choice = GraphEdge & { fromLabel: string; relation: string; toLabel: string; number: number };
type Assertion = { fact: EdgeFact; proof: string };
export type Pin = Assertion & { anchor: Verified['anchor'] };
export type Verified = {
  ok: true;
  context: Context;
  proofs: string[];
  anchor: { id: string; revision: number; release: string };
};
export type EvidenceRead = Verified | ExploreFailure;
export type EvidenceRequest = GraphReading['query'] & {
  edges: GraphEdge[];
  expansion?: GraphTruncation | undefined;
};
export type GraphReview = {
  current: () => boolean;
  verify: (request: EvidenceRequest, signal: AbortSignal) => Promise<EvidenceRead>;
};

export const edgeLimit = 8;
const propertyId = /^[a-zA-Z][a-zA-Z0-9_-]*:[a-zA-Z0-9_.-]+$/;
export function validProperty(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 128 && propertyId.test(value);
}

export function coordinates({ from, property, to, statement }: GraphEdge): GraphEdge {
  return { from, property, to, statement };
}

export function validEdges(value: unknown): value is GraphEdge[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= edgeLimit &&
    value.every(
      (edge) =>
        edge &&
        typeof edge === 'object' &&
        Object.keys(edge).length === 4 &&
        validProperty(edge.property) &&
        [edge.from, edge.to, edge.statement].every((id) => typeof id === 'string' && hasUuidShape(id)),
    ) &&
    new Set(value.map(({ statement }) => statement)).size === value.length
  );
}

function usable(text: string | undefined, limit: number): text is string {
  return (
    !!text?.trim() &&
    text.length <= limit &&
    text.isWellFormed() &&
    !/[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]|\/\/|\b(?:www\.|(?:https?|ftps?|mailto|file|javascript|data):)/iu.test(text)
  );
}

/** Keep native positions, including gaps. Ambiguous identities cannot supply either label. */
export function graphChoices(read: GraphReading): Choice[] {
  const { graph, query, relations } = read;
  if (
    read.public.subject.context !== candidateContext ||
    read.public.account ||
    graph.edges.length > GRAPH_EDGE_BUDGET + GRAPH_LIMIT
  )
    return [];
  const labels = new Map<string, string | undefined>();
  for (const node of graph.nodes)
    labels.set(node.id, labels.has(node.id) || node.summary.id !== node.id ? undefined : node.label);
  const names = new Map<string, string | undefined>();
  for (const relation of relations) names.set(relation.id, names.has(relation.id) ? undefined : relation.label.text);
  const repeated = new Set<string>();
  const seen = new Set<string>();
  for (const { statement } of graph.edges) {
    if (seen.has(statement)) repeated.add(statement);
    seen.add(statement);
  }
  return graph.edges.flatMap((edge, index) => {
    const fromLabel = labels.get(edge.from);
    const toLabel = labels.get(edge.to);
    const relation = names.get(edge.property);
    if (
      repeated.has(edge.statement) ||
      !query.property.includes(edge.property) ||
      !usable(fromLabel, 512) ||
      !usable(toLabel, 512) ||
      !usable(relation, 256) ||
      !validEdges([edge])
    )
      return [];
    return [{ ...coordinates(edge), fromLabel, toLabel, relation, number: index + 1 }];
  });
}

function version(revision: number, release: string) {
  return Number.isInteger(revision) && revision > 0 && revision <= 2147483647 && /^sha256:[a-f0-9]{64}$/.test(release);
}

function proof(source: SubjectRead, statement: NonNullable<GraphReading['detail']>['statement']) {
  const { id, revision, release } = source.subject;
  return bytesToHex(sha256(utf8ToBytes(JSON.stringify([id, revision, release, statement]))));
}

/** The graph admits a coordinate. Only a fresh anonymous source can supply the corresponding public fact. */
function pinned(row: Choice, source: SubjectRead): Assertion | undefined {
  const { subject, related } = source;
  const target = related[row.to];
  if (
    source.account ||
    subject.context !== candidateContext ||
    subject.id !== row.from ||
    !version(subject.revision, subject.release) ||
    !Object.values(subject.labels).includes(row.fromLabel) ||
    !target ||
    target.redirect ||
    !Object.values(target.labels).includes(row.toLabel)
  )
    return;
  const candidates = subject.statements[row.property]?.filter((item) => item.id === row.statement);
  if (candidates?.length !== 1) return;
  const statement = candidates[0]!;
  if (
    !matchesEdgeDetail(source, { subject: source, statement, labels: {} }, row) ||
    (statement.rank !== 'normal' && statement.rank !== 'preferred') ||
    !statement.rezics ||
    !version(statement.rezics.revision, statement.rezics.release) ||
    statement.qualifiers.some(
      (part) =>
        part.property.id === SPOILER_PROPERTY &&
        (part.property.data_type !== 'quantity' ||
          part.value.type !== 'value' ||
          readNativeSpoilerLevel(part.value.content) !== '0'),
    )
  )
    return;
  const { from, fromLabel, property, relation, to, toLabel } = row;
  const { revision, release } = statement.rezics;
  return {
    fact: {
      from,
      fromLabel,
      property,
      relation,
      to,
      toLabel,
      statementId: statement.id,
      revision,
      release,
      rank: statement.rank,
      qualifiers: statement.qualifiers.length,
      citations: statement.references.length,
    },
    proof: proof(source, statement),
  };
}

const stale = { ok: false, reason: 'stale' } as const;

/** Recheck one graph page and group the explicit selection by source. Never chase another branch. */
export async function verifySelection(
  read: GraphReading,
  request: EvidenceRequest,
  anonymous: (id: string, signal: AbortSignal) => Promise<SubjectRead | ExploreFailure>,
  signal: AbortSignal,
): Promise<EvidenceRead> {
  signal.throwIfAborted();
  if (
    !validEdges(request.edges) ||
    read.query.direction !== request.direction ||
    read.query.depth !== request.depth ||
    read.query.property.join(',') !== request.property.join(',')
  )
    return stale;
  const rows = new Map(graphChoices(read).map((row) => [row.statement, row]));
  const groups = new Map<string, Choice[]>();
  for (const edge of request.edges) {
    const row = rows.get(edge.statement);
    if (!row || row.from !== edge.from || row.to !== edge.to || row.property !== edge.property) return stale;
    const group = groups.get(row.from) ?? [];
    group.push(row);
    groups.set(row.from, group);
  }
  const pins = new Map<string, Assertion>();
  for (const [id, group] of groups) {
    signal.throwIfAborted();
    const source = await anonymous(id, signal);
    signal.throwIfAborted();
    if ('reason' in source) return source;
    if (jsonBytes(source) > GRAPH_DETAIL_BYTE_CAP) return stale;
    if (id === read.public.subject.id && !sameAnchor(read, source.subject)) return stale;
    for (const row of group) {
      const pin = pinned(row, source);
      if (!pin) return stale;
      pins.set(row.statement, pin);
    }
  }
  const ordered = request.edges.map((edge) => pins.get(edge.statement)!);
  const { id, revision, release } = read.public.subject;
  return {
    ok: true,
    anchor: { id, revision, release },
    context: { kind: 'graph', edges: ordered.map(({ fact }) => fact) },
    proofs: ordered.map(({ proof }) => proof),
  };
}

export function sameChoice(row: Choice, fact: EdgeFact) {
  return (
    row.statement === fact.statementId &&
    row.from === fact.from &&
    row.to === fact.to &&
    row.property === fact.property &&
    row.fromLabel === fact.fromLabel &&
    row.toLabel === fact.toLabel &&
    row.relation === fact.relation
  );
}

export function sameAnchor(read: GraphReading, anchor: Verified['anchor']) {
  const { subject } = read.public;
  return subject.id === anchor.id && subject.revision === anchor.revision && subject.release === anchor.release;
}

/** Reject another revision at the same address before the inspector can offer correction. */
export function matchesInspection(read: GraphReading, pin: Pin) {
  if (!sameAnchor(read, pin.anchor)) return false;
  const row = graphChoices(read).find((item) => item.statement === pin.fact.statementId);
  return (
    !!row &&
    sameChoice(row, pin.fact) &&
    graphContainsEdge(read.graph, row) &&
    matchesEdgeDetail(read.public, read.detail, row) &&
    !!read.detail?.statement &&
    !read.detail.subject.account &&
    !read.detail.subject.related[row.to]?.redirect &&
    Object.values(read.detail.subject.subject.labels).includes(row.fromLabel) &&
    proof(read.detail.subject, read.detail.statement) === pin.proof
  );
}
