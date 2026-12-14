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

/** Plan exact selected origins after admission. Only confirm after covering
 * the checkpoint and proving every ordered relation input on this snapshot. */
export function publishedFactInputs(
  proofs: ReadonlyMap<string, PublishedFactProof>,
  partitions: ReadonlyMap<number, ListHome>,
  holders: [string, { header: ListInputHeader; slotInputs: unknown[] }][],
) {
  const eligible = new Map<string, PublishedFactProof>();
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
      requested.length + proof.selected.length > 256 ||
      proof.selected.some(
        (key) =>
          !key ||
          routeOf(key.candidate) === null ||
          !Number.isSafeInteger(key.revision) ||
          key.revision < 1 ||
          key.revision > 2147483647,
      )
    )
      continue;
    eligible.set(id, proof);
    for (const key of proof.selected) requested.push({ route, id, candidate: key.candidate, revision: key.revision });
  }
  return {
    keys: requested,
    eligible: eligible.size,
    confirm(origins: OriginRow[]) {
      const byHolder = Map.groupBy(origins, (row) => row.id);
      const confirmed = new Set<string>();
      for (const [id, proof] of eligible) {
        const rows = byHolder.get(id) ?? [];
        const byCandidate = new Map(rows.map((row) => [row.candidate, row]));
        if (rows.length !== proof.selected.length || byCandidate.size !== rows.length) continue;
        const selected = proof.selected.map(({ candidate }) => byCandidate.get(candidate));
        if (selected.every((row) => row?.principal_kind != null) && publicationFingerprint(selected) === proof.origins)
          confirmed.add(id);
      }
      return confirmed;
    },
  };
}

/** Historical editorial receipts can expire without a semantic home revision. */
export async function confirmPublishedFactProofs(
  proofs: ReadonlyMap<string, PublishedFactProof>,
  partitions: ReadonlyMap<number, ListHome>,
  holders: [string, { header: ListInputHeader; slotInputs: unknown[] }][],
  readOrigins: (keys: ProvenanceKey[]) => Promise<OriginRow[]>,
): Promise<Set<string>> {
  const { keys, confirm } = publishedFactInputs(proofs, partitions, holders);
  return confirm(keys.length ? await readOrigins(keys) : []);
}
