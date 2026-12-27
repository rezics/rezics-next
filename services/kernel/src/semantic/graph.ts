import type { Pool, PoolClient } from 'pg';
import { releaseDigest, type Release } from '@rezics/definitions';
import { linkPageBinding } from './link-page-binding.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { linkCursor } from './link-cursor.ts';
import { statementAudience } from './statement-disclosure.ts';
import type { LinkKey } from './link-window.ts';
import { routeOf, partitionOf } from '../route/route.ts';
import { readPartition } from '../partition/partition.ts';
import { withReadTransaction } from './read.ts';
import { SubjectNotFoundError } from './contract/subject-errors.ts';
import { SubjectRedirectError } from './contract/subject-errors.ts';
import { redirectOf } from './subject-redirect.ts';
import readVisibility from './read-visibility.sql';
import readGraphExpansions from './read-graph-expansions.sql';
import readGraphVisibility from './read-graph-visibility.sql';
import { readSubjectSummaries, type SubjectSummary, type SummaryDependencies } from './summaries.ts';
import { currentRelationFacts, currentRelationKey } from './current-relations.ts';

const NIL_UUID = '00000000-0000-0000-0000-000000000000';
const EDGE_LIMIT = 500;
const SUMMARY_CHUNK_SIZE = 256;
// The anchor and at most one new node per emitted edge: ceil(501 / 256) = 2 chunks for the whole graph.
const MAX_SUMMARY_CHUNKS = Math.ceil((EDGE_LIMIT + 1) / SUMMARY_CHUNK_SIZE);

export type GraphDirection = 'out' | 'in' | 'both';
type EdgeDirection = Exclude<GraphDirection, 'both'>;

type FrontierNode = { id: string; route: number; home: number; epoch: number };
type GraphNode = { id: string; type: string; label: string; summary: SubjectSummary };
type GraphEdge = { from: string; property: string; to: string; statement: string };
type TruncatedExpansion = {
  node: string;
  property: string;
  direction: EdgeDirection;
  count?: number;
  cursor: string;
};

export type SubjectGraph = {
  nodes: GraphNode[];
  edges: GraphEdge[];
  truncated: TruncatedExpansion[];
  component: { partition: number; epoch: number; position: bigint };
};

type ExpansionRow = {
  ordinal: number;
  page_rows: { other: string | null; statement: string; orderKey: string }[];
};

async function visibleNeighbours(client: PoolClient, discovered: ReadonlySet<string>, expand: boolean) {
  const groups = new Map<number, { id: string; route: number; home: number }[]>();
  for (const id of discovered) {
    const route = routeOf(id);
    if (route === null) continue;
    const home = partitionOf(route);
    const group = groups.get(home) ?? [];
    group.push({ id, route, home });
    groups.set(home, group);
  }
  if (!groups.size) return [];
  // Keep the first-seen home order for summaries. The next expansion has its own numeric home order.
  const keys = [...groups.values()].flat().map((key, ordinal) => ({ ...key, ordinal }));
  return readGraphVisibility.run(client, { keys, expand });
}

function directionsOf(direction: GraphDirection): EdgeDirection[] {
  return direction === 'both' ? ['out', 'in'] : [direction];
}

export async function listSubjectGraph(
  pool: Pool,
  ring: KeyRing,
  options: {
    routeKey: Uint8Array;
    subject: string;
    properties: readonly string[];
    direction: GraphDirection;
    depth: 1 | 2;
    limit: number;
    languages: readonly string[];
    release: Release;
    releasePin?: string;
    authorizeSummary: SummaryDependencies['authorize'];
    authorize: (client: PoolClient) => Promise<boolean>;
  },
): Promise<SubjectGraph> {
  const route = routeOf(options.subject);
  if (route === null) throw new SubjectNotFoundError();
  if (!Number.isInteger(options.limit) || options.limit < 1 || options.limit > 25)
    throw new RangeError('Invalid graph page size');
  const partitionNo = partitionOf(route);

  const graph = await withReadTransaction(pool, async (client) => {
    const partition = await readPartition(client, partitionNo);
    const state = (await readVisibility.run(client, { route, subject_id: options.subject })) as {
      visibility: string;
    } | null;
    if (!partition || state?.visibility !== 'visible' || !(await options.authorize(client)))
      throw new SubjectNotFoundError();
    const redirect = await redirectOf(client, options.subject);
    if (redirect) throw new SubjectRedirectError(options.subject, redirect);

    const visibleNodes = new Set([options.subject]);
    let frontier: FrontierNode[] = [{ id: options.subject, route, home: partitionNo, epoch: partition.epoch }];
    const branches = options.properties.flatMap((property) =>
      directionsOf(options.direction).map((direction) => ({ property, direction })),
    );
    const edges: GraphEdge[] = [];
    const edgeKeys = new Set<string>();
    const truncated: TruncatedExpansion[] = [];
    let cursorRelease = options.releasePin;
    let cursorAudience: Awaited<ReturnType<typeof statementAudience>> | undefined;
    let remaining = EDGE_LIMIT;

    for (let currentDepth = 1; currentDepth <= options.depth; currentDepth++) {
      if (!frontier.length || !branches.length || !remaining) break;
      // One repeatable-read snapshot for all homes. Visit nodes in the original budget order.
      frontier.sort((a, b) => a.home - b.home);
      const pages = (await readGraphExpansions.run(client, {
        frontier,
        branches,
        limit: options.limit,
        edge_budget: remaining,
      })) as ExpansionRow[];
      const discovered = new Set<string>();
      for (const { ordinal, page_rows } of pages) {
        const { id: node, epoch } = frontier[Math.floor(ordinal / branches.length)]!;
        const { property, direction } = branches[ordinal % branches.length]!;
        const selected = page_rows.slice(0, Math.min(options.limit, remaining));
        remaining -= selected.length;
        if (page_rows.length > selected.length) {
          const last = selected.at(-1);
          const after: LinkKey = last
            ? [last.orderKey, last.other ?? NIL_UUID, last.statement]
            : ['', NIL_UUID, NIL_UUID];
          truncated.push({
            node,
            property,
            direction,
            cursor: await linkCursor(
              ring,
              linkPageBinding(
                direction,
                { subject: node, property },
                options.languages,
                (cursorRelease ??= releaseDigest(options.release)),
              ),
              (cursorAudience ??= await statementAudience(client)),
              epoch,
            ).write(after),
          });
        }
        for (const entry of selected) {
          if (entry.other === null) continue;
          const from = direction === 'out' ? node : entry.other;
          const to = direction === 'out' ? entry.other : node;
          if (!visibleNodes.has(entry.other)) discovered.add(entry.other);
          const edge = { from, property, to, statement: entry.statement };
          const key = JSON.stringify([edge.from, edge.property, edge.to, edge.statement]);
          if (!edgeKeys.has(key)) {
            edgeKeys.add(key);
            edges.push(edge);
          }
        }
      }

      const expand = currentDepth < options.depth && remaining > 0;
      const visible = await visibleNeighbours(client, discovered, expand);
      frontier = [];
      for (const { id, epoch } of visible) {
        visibleNodes.add(id);
        if (expand && epoch !== null) {
          const key = routeOf(id)!;
          frontier.push({ id, route: key, home: partitionOf(key), epoch });
        }
      }
    }

    const currentRelations = await currentRelationFacts(
      client,
      options.routeKey,
      edges.map((edge) => ({
        subject: edge.from,
        property: edge.property,
        candidate: edge.statement,
        target: edge.to,
        value: 'value' as const,
        requireRelation: true,
      })),
    );
    const currentEdges = edges.filter((edge) =>
      currentRelations.has(
        currentRelationKey({ subject: edge.from, property: edge.property, candidate: edge.statement }),
      ),
    );
    return {
      ids: [...visibleNodes],
      edges: currentEdges,
      truncated,
      component: { partition: partition.partitionNo, epoch: partition.epoch, position: partition.position },
    };
  });
  // Access evidence preparation uses the pool before its checks run; release the traversal connection first.
  const summaries = new Map<string, SubjectSummary | null>();
  for (let chunk = 0; chunk < MAX_SUMMARY_CHUNKS; chunk++) {
    const batch = graph.ids.slice(chunk * SUMMARY_CHUNK_SIZE, (chunk + 1) * SUMMARY_CHUNK_SIZE);
    if (!batch.length) break;
    const filled = await readSubjectSummaries(
      {
        client: pool,
        pool,
        routeKey: options.routeKey,
        release: options.release,
        authorize: options.authorizeSummary,
      },
      batch,
      { languages: options.languages },
    );
    for (const [id, summary] of filled) summaries.set(id, summary);
  }
  const disclosedEdges = graph.edges.filter((edge) => Boolean(summaries.get(edge.from) && summaries.get(edge.to)));
  const neighbours = new Map<string, string[]>();
  for (const edge of disclosedEdges) {
    for (const [from, to] of [
      [edge.from, edge.to],
      [edge.to, edge.from],
    ] as const) {
      const group = neighbours.get(from) ?? [];
      group.push(to);
      neighbours.set(from, group);
    }
  }
  // Removing an unreadable bridge must also remove nodes that no longer connect to the anchor.
  const connected = new Set<string>(summaries.get(options.subject) ? [options.subject] : []);
  for (const id of connected) for (const neighbour of neighbours.get(id) ?? []) connected.add(neighbour);
  const nodes = graph.ids.flatMap((id) => {
    const summary = summaries.get(id);
    return summary && connected.has(id) ? [{ id, type: summary.type, label: summary.label?.value ?? '', summary }] : [];
  });
  return {
    nodes,
    edges: disclosedEdges.filter((edge) => connected.has(edge.from) && connected.has(edge.to)).slice(0, EDGE_LIMIT),
    truncated: graph.truncated.filter((entry) => connected.has(entry.node)),
    component: graph.component,
  };
}
