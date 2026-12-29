import { MAX_SLOT_SELECTION } from '@rezics/definitions/contract';
import type { PoolClient } from 'pg';
import { routeOf } from '../route/route.ts';
import readCandidateDisclosureStatement from './disclosure-read-candidate.sql';

type Candidate = { subject: string; candidate: string };

/** One bounded Subject selection uses the same disclosure rules as an individual proposal. */
async function candidatePoints(client: Pick<PoolClient, 'query'>, subject: string, ids: readonly string[]) {
  if (ids.length > MAX_SLOT_SELECTION) throw new RangeError('Too many candidate disclosures');
  const route = routeOf(subject);
  if (route === null) return [];
  const candidates = [...new Set(ids)].filter((candidate) => routeOf(candidate) === route);
  if (!candidates.length) return [];
  const rows = await readCandidateDisclosureStatement.run(client, {
    route,
    subject_id: subject,
    candidate_ids: candidates,
  });
  return rows
    .filter((row) => row.known)
    .map((row) => ({ row, disclosed: row.visibility === 'visible' && !row.hidden }));
}

async function readCandidatePoint(client: Pick<PoolClient, 'query'>, ref: Candidate) {
  return (await candidatePoints(client, ref.subject, [ref.candidate]))[0] ?? null;
}

export async function readDisclosedSlotIds(client: Pick<PoolClient, 'query'>, subject: string, ids: readonly string[]) {
  const points = await candidatePoints(client, subject, ids);
  return new Set(points.flatMap(({ row, disclosed }) => (disclosed ? [row.candidate_id] : [])));
}

/** Point read for content. It reports disclosure and never authorizes. */
export async function readCandidateDisclosure(
  client: Pick<PoolClient, 'query'>,
  ref: Candidate,
): Promise<{ disclosed: boolean; security_revision: number } | null> {
  const point = await readCandidatePoint(client, ref);
  if (!point) return null;
  return { disclosed: point.disclosed, security_revision: Number(point.row.security_revision) };
}

/** Retain a disclosed proposal or a sole compact assertion's exact slot for this snapshot only. */
export async function readDisclosedCandidatePoint(client: Pick<PoolClient, 'query'>, ref: Candidate) {
  const point = await readCandidatePoint(client, ref);
  if (!point?.disclosed) return null;
  const { property, slot_id, relation } = point.row;
  return {
    address: property && slot_id && relation !== null ? { property, slot_id, relation } : undefined,
  };
}
