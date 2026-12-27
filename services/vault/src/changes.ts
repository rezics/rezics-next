import type { Commit, Page } from '@rezics/vault/protocol';
import { lockVault, requireThat, type Session } from './store.ts';

const pageBytes = 2 * 1024 * 1024;

type Change = Omit<Commit, 'revisions'> & {
  next: number;
  revision: string;
  item: string;
  parents: string[];
  restoredFrom: string | null;
  ciphertext: string | null;
  fileVersion: string | null;
  chunks: string[] | null;
  box: string | null;
};

export async function changes(s: Session, id: string, after: number, epoch: number): Promise<Page> {
  const v = await lockVault(s, id, 'read');
  requireThat(epoch === v.epoch && after <= v.head, 409);
  // Each grant can contribute at most the first 64 distinct commits plus one lookahead.
  // Merge those positions before loading envelopes. A gap can extend to the vault head.
  // Measure stored base64 without fetching the payload. Reserve space for the page header,
  // each commit and revision's JSON fields, and each parent UUID. Always fit one visible commit.
  const rows = await s.tx.rows<Change>(
    `WITH candidates AS MATERIALIZED (
       SELECT g.id AS access_id, hit.seq FROM vault_access g
       CROSS JOIN LATERAL (
         SELECT DISTINCT b.seq FROM vault_boxes b
         WHERE b.vault=$1 AND b.access_id=g.id AND b.seq>$3
         ORDER BY b.seq LIMIT 65
       ) hit
       WHERE g.vault=$1 AND g.recipient=$2
     ), horizon AS (
       SELECT COALESCE((SELECT DISTINCT seq FROM candidates ORDER BY seq OFFSET 64 LIMIT 1) - 1, $4::bigint) AS last_seq
     ), visible AS MATERIALIZED (
       SELECT DISTINCT ON (r.seq,r.ordinal) r.id, r.seq, b.box,
              384 + 40::bigint * cardinality(r.parents) + 48::bigint * COALESCE(cardinality(r.chunks),0)
                + COALESCE(octet_length(r.ciphertext),0) + COALESCE(octet_length(b.box),0) AS bytes
       FROM candidates k
       JOIN vault_boxes b ON b.vault=$1 AND b.access_id=k.access_id AND b.seq=k.seq
       JOIN vault_revisions r ON r.vault=b.vault AND r.seq=b.seq AND r.ordinal=b.ordinal
       WHERE k.seq<=(SELECT last_seq FROM horizon)
       ORDER BY r.seq,r.ordinal,k.access_id DESC
     ), sizes AS (
       SELECT seq, row_number() OVER (ORDER BY seq) AS visible_index,
              sum(sum(bytes) + 320) OVER (ORDER BY seq) AS total
       FROM visible GROUP BY seq
     ), boundary AS (
       SELECT COALESCE(min(seq) - 1, (SELECT last_seq FROM horizon)) AS last_seq
       FROM sizes WHERE visible_index>1 AND total>$5
     )
     SELECT boundary.last_seq::float8 AS next, c.seq::float8, c.id, c.actor, c.device, c.created,
            c.recorded, c.review, r.id AS revision, r.item, r.parents, r.restored_from AS "restoredFrom",
            r.ciphertext, r.file_version AS "fileVersion", r.chunks, visible.box
     FROM boundary JOIN visible ON visible.seq<=boundary.last_seq
     JOIN vault_commits c ON c.vault=$1 AND c.seq=visible.seq
     JOIN vault_revisions r ON r.vault=$1 AND r.id=visible.id
     ORDER BY c.seq,r.ordinal`,
    id,
    s.actor,
    after,
    v.head,
    pageBytes - 128,
  );
  const commits: Commit[] = [];
  for (const row of rows) {
    let current = commits.at(-1);
    if (current?.seq !== row.seq) {
      const { id, seq, recorded, created, actor, device } = row;
      current = { id, seq, recorded, created, actor, device, revisions: [], ...(row.review && { review: row.review }) };
      commits.push(current);
    }
    current.revisions.push({
      id: row.revision,
      item: row.item,
      parents: row.parents,
      ...(row.restoredFrom ? { restoredFrom: row.restoredFrom } : {}),
      ciphertext: row.ciphertext ?? '',
      ...(row.chunks && row.fileVersion ? { chunks: row.chunks, fileVersion: row.fileVersion } : {}),
      keys: row.box ? [{ recipient: s.actor, box: row.box }] : [],
    });
  }
  return { commits, next: rows[0]?.next ?? v.head, head: v.head, epoch };
}
