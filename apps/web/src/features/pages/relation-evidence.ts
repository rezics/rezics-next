import type { KernelClient } from '@rezics/client';
import { createContext } from 'react';
import { candidateHasPayload, type Candidate } from '../../subject/candidates';

export type RelationEvidenceSlot = { property: string; target: string; key?: string };
export type RelationEvidenceAddress = RelationEvidenceSlot & { subject: string; cursor?: string };

type EvidenceCandidate = Pick<Candidate, 'id' | 'revision' | 'decision' | 'rank' | 'statement'> & {
  retracted: boolean;
};
export type RelationEvidenceRead =
  | { kind: 'ready'; candidates: EvidenceCandidate[]; next: string | null }
  | { kind: 'denied' | 'stale' | 'unavailable' };

export const RelationEvidenceLink = createContext<typeof relationEvidenceHref | undefined>(undefined);

export const relationEvidenceUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const propertyPattern = /^[A-Za-z][A-Za-z0-9_-]*:[A-Za-z0-9_.-]+$/;

/** Undefined denotes an absent slot. Null denotes an invalid or incomplete address. */
export function relationEvidenceSlot(
  property: unknown,
  target: unknown,
  key: unknown,
): RelationEvidenceSlot | null | undefined {
  if (property === undefined && target === undefined && key === undefined) return;
  if (
    typeof property !== 'string' ||
    property.length > 128 ||
    !propertyPattern.test(property) ||
    typeof target !== 'string' ||
    !relationEvidenceUuid.test(target) ||
    (key !== undefined && (typeof key !== 'string' || !relationEvidenceUuid.test(key)))
  )
    return null;
  return { property, target, ...(typeof key === 'string' ? { key } : {}) };
}

export function selectedRelationEvidence(
  property: string | undefined,
  target: string,
  qualifier: string | undefined,
  statement: unknown,
): RelationEvidenceSlot | undefined {
  if (!property || !statement || typeof statement !== 'object') return;
  const projected = statement as {
    property?: { id?: unknown };
    value?: { type?: unknown; content?: unknown };
    qualifiers?: unknown;
  };
  if (projected.property?.id !== property || projected.value?.type !== 'value' || projected.value.content !== target)
    return;
  if (!qualifier) return relationEvidenceSlot(property, target, undefined) ?? undefined;
  if (!Array.isArray(projected.qualifiers)) return;
  const keys = projected.qualifiers.filter((value) => value?.property?.id === qualifier);
  if (keys.length > 1) return;
  const key = keys[0]?.value;
  if (keys.length === 1 && (key?.type !== 'value' || typeof key.content !== 'string')) return;
  return relationEvidenceSlot(property, target, key?.content) ?? undefined;
}

/** Only the evidence address changes. The owning relation window keeps its original navigation. */
export function relationEvidenceHref(current: string, slot?: RelationEvidenceSlot): string | undefined {
  if (slot && !relationEvidenceSlot(slot.property, slot.target, slot.key)) return;
  const url = new URL(current, 'https://rezics.invalid');
  for (const name of ['evidence', 'evidenceProperty', 'evidenceKey']) url.searchParams.delete(name);
  if (slot) {
    url.searchParams.set('evidence', slot.target);
    url.searchParams.set('evidenceProperty', slot.property);
    if (slot.key) url.searchParams.set('evidenceKey', slot.key);
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

export async function readRelationEvidence(
  client: KernelClient,
  input: RelationEvidenceAddress,
  authorization: string | undefined,
  signal: AbortSignal,
): Promise<RelationEvidenceRead> {
  try {
    const response = await client.subjects({ id: input.subject }).candidates.get({
      query: {
        property: input.property,
        target: input.target,
        ...(input.key === undefined ? {} : { key: input.key }),
        ...(input.cursor === undefined ? {} : { cursor: input.cursor }),
        limit: 20,
      },
      ...(authorization === undefined ? {} : { headers: { authorization } }),
      fetch: { cache: 'no-store', redirect: 'manual', signal },
    });
    if (response.status === 401 || response.status === 403 || response.status === 404) return { kind: 'denied' };
    const status: number = response.status;
    if (status === 409 || status === 308) return { kind: 'stale' };
    if (response.status !== 200 || !response.data) return { kind: 'unavailable' };
    return {
      kind: 'ready',
      candidates: response.data.candidates.filter(candidateHasPayload).map((row) => ({
        id: row.id,
        revision: row.revision,
        decision: row.decision,
        rank: row.rank,
        retracted: row.retracted !== null,
        statement: row.statement,
      })),
      next: response.data.next,
    };
  } catch (error) {
    if (signal.aborted) throw error;
    return { kind: 'unavailable' };
  }
}
