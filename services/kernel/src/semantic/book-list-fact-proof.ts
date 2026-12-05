import { createHash } from 'node:crypto';
import { partitionOf, routeOf } from '../route/contract.ts';
import type { ListInputHeader } from './list-input-page.ts';
import type { ListHome } from './list-presentation-identity.ts';

type ProvenanceKey = { route: number; id: string; candidate: string; revision: number };
type OriginRow = { id: string; candidate: string; principal_kind: string | null };
export type PublishedFactProof = {
  home: number;
  epoch: number;
  revision: string;
  subject: string;
  inputs: string;
  selected: { candidate: string; revision: number }[];
  origins: string;
};

export const publicationFingerprint = (value: unknown) =>
  createHash('sha256')
    .update(JSON.stringify(value ?? null, (_key, entry) => (typeof entry === 'bigint' ? entry.toString() : entry)))
    .digest('hex');

export function publishedFactHomeMatches(proof: PublishedFactProof, home: ListHome | undefined): boolean {
  return (
    home !== undefined &&
    proof.home === home.partitionNo &&
    proof.epoch === home.epoch &&
    home.revision != null &&
    proof.revision === home.revision
  );
}

/** Only entered after current admission, relation checkpoint coverage and ordered locator selection. */
export async function confirmPublishedFactProofs(
  proofs: ReadonlyMap<string, PublishedFactProof>,
  partitions: ReadonlyMap<number, ListHome>,
  holders: [string, { header: ListInputHeader; slotInputs: unknown[] }][],
  readOrigins: (keys: ProvenanceKey[]) => Promise<OriginRow[]>,
): Promise<boolean> {
  if (!holders.length || holders.length !== proofs.size) return false;
  const requested: ProvenanceKey[] = [];
  for (const [id, subject] of holders) {
    const proof = proofs.get(id);
    const route = routeOf(id)!;
    const home = partitions.get(partitionOf(route));
    if (
      !proof ||
      !publishedFactHomeMatches(proof, home) ||
      proof.inputs !== publicationFingerprint([subject.header, subject.slotInputs]) ||
      !Array.isArray(proof.selected) ||
      requested.length + proof.selected.length > 256
    )
      return false;
    for (const key of proof.selected) {
      if (
        !key ||
        routeOf(key.candidate) === null ||
        !Number.isSafeInteger(key.revision) ||
        key.revision < 1 ||
        key.revision > 2147483647
      )
        return false;
      requested.push({ route, id, candidate: key.candidate, revision: key.revision });
    }
  }
  // Historical editorial receipts are reclaimable independently of the semantic home revision.
  const origins = requested.length ? await readOrigins(requested) : [];
  if (origins.length !== requested.length) return false;
  const byKey = new Map(origins.map((row) => [`${row.id}/${row.candidate}`, row]));
  if (byKey.size !== origins.length) return false;
  for (const [id, proof] of proofs) {
    const selected = proof.selected.map(({ candidate }) => byKey.get(`${id}/${candidate}`));
    if (selected.some((row) => row?.principal_kind == null) || publicationFingerprint(selected) !== proof.origins)
      return false;
  }
  return true;
}
