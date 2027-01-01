import type { PoolClient } from 'pg';
import { nativeQueryValues } from '../database/native-source-query.ts';
import revision from './asset-revision.sql';
import { ProblemError } from '../http/problem-error.ts';
import {
  shopChunkBytes,
  type Approval,
  type Inventory,
  type SubmissionCommand,
  type SubmissionPage,
  type SubmissionView,
} from './asset-shop-contract.ts';
import { fingerprint, validateOffer } from './asset-shop-model.ts';

type Entry = {
  submission_id: string;
  owner_id: string;
  proposal: Approval;
  stamp: string;
  accepted: string[];
  withdrawn: boolean;
  replaces_id: string | null;
  reviewed_at: Date | null;
  review_note: string | null;
};
const missing = (): never => {
  throw new ProblemError('not_found');
};
const conflict = (detail: string): never => {
  throw new ProblemError('conflict', { detail });
};
const invalid = (): never => {
  throw new ProblemError('invalid_request');
};

export function submissionStamp(bookId: string, inventory: Inventory, proposal: Approval) {
  const { assetId, feeBps, escrowAccountId, feeAccountId } = inventory;
  return fingerprint({ bookId, assetId, feeBps, escrowAccountId, feeAccountId, proposal });
}

async function progress(tx: PoolClient, bookId: string, inventory: Inventory, row: Entry): Promise<SubmissionView> {
  const { submission_id: submissionId, proposal, stamp, accepted, withdrawn } = row;
  if (stamp !== submissionStamp(bookId, inventory, proposal))
    return conflict('Restore the original test shop bindings.');
  const result = await tx.query<{ sha256: string; received: string }>(
    `SELECT requested.sha256,COALESCE((
      SELECT byte_offset+octet_length(body) FROM commerce.test_asset_upload
      WHERE book_id=$1 AND submission_id=$2 AND sha256=requested.sha256
      ORDER BY byte_offset DESC LIMIT 1
    ),0)::text AS received FROM unnest($3::text[]) requested(sha256)`,
    [bookId, submissionId, proposal.files.map((file) => file.sha256)],
  );
  const files = result.rows;
  const ready =
    !withdrawn &&
    !row.reviewed_at &&
    proposal.creators.every((c) => accepted.includes(c.accountId)) &&
    proposal.files.every((file) =>
      files.some((part) => part.sha256 === file.sha256 && Number(part.received) === file.size),
    );
  return {
    submissionId,
    assetId: inventory.assetId,
    feeBps: inventory.feeBps,
    proposal,
    stamp,
    accepted,
    withdrawn,
    files,
    ready,
    ...(row.replaces_id ? { replaces: row.replaces_id } : {}),
    ...(row.reviewed_at ? { review: { at: row.reviewed_at.toISOString(), changes: row.review_note } } : {}),
  };
}

export async function listSubmissions(
  tx: PoolClient,
  bookId: string,
  inventory: Inventory,
  actor: string,
  before?: string,
): Promise<SubmissionPage> {
  const result = await tx.query<Entry>(
    `SELECT submission_id,owner_id,proposal,stamp,accepted,withdrawn,replaces_id,reviewed_at,review_note
    FROM commerce.test_asset_submission WHERE book_id=$1 AND creators @> ARRAY[$2::uuid]
    AND ($3::uuid IS NULL OR submission_id<$3) AND NOT withdrawn ORDER BY submission_id DESC LIMIT 13`,
    [bookId, actor, before ?? null],
  );
  const submissions: SubmissionView[] = [];
  for (const row of result.rows.slice(0, 12)) submissions.push(await progress(tx, bookId, inventory, row));
  return { submissions, next: result.rows.length > 12 ? submissions[11]!.submissionId : null };
}

/** Serialized by the shop book's transaction lock. Proposals never change in place.
 * The owner signs the proposal at creation, partners confirm its exact stamp separately. */
export async function updateSubmission(
  tx: PoolClient,
  bookId: string,
  inventory: Inventory,
  actor: string,
  command: SubmissionCommand,
): Promise<SubmissionView> {
  const { submissionId } = command;
  const key = [bookId, submissionId];
  const result = await tx.query<Entry>(
    `SELECT submission_id,owner_id,proposal,stamp,accepted,withdrawn,replaces_id,reviewed_at,review_note
    FROM commerce.test_asset_submission WHERE book_id=$1 AND submission_id=$2 FOR UPDATE`,
    key,
  );
  const row = result.rows[0];
  if (command.kind === 'submit') {
    if (command.expectedAssetId !== inventory.assetId || command.expectedFeeBps !== inventory.feeBps)
      return conflict('Review the test unit and platform fee.');
    const { proposal } = command;
    if (proposal.creators[0]!.accountId !== actor || proposal.active) return invalid();
    try {
      validateOffer(proposal);
    } catch {
      return invalid();
    }
    const stamp = submissionStamp(bookId, inventory, proposal);
    if (row) {
      if (row.withdrawn) return missing();
      if (row.owner_id !== actor || stamp !== row.stamp || row.replaces_id !== (command.replaces ?? null))
        return conflict('Choose a new submission ID.');
      return progress(tx, bookId, inventory, row);
    }
    if (inventory.offers.some((offer) => offer.id === proposal.id))
      return conflict('Publish a new version with a new offer ID.');
    if (command.replaces) {
      const prior = await tx.query(
        revision.sql,
        nativeQueryValues(revision, {
          book: bookId,
          owner: actor,
          previous: command.replaces,
        }),
      );
      if (!prior.rowCount) return conflict('Choose an open change request with no current revision.');
    }
    const capacity = proposal.files.reduce((sum, file) => sum + file.size, 0);
    const reserved = (
      await tx.query<{ total: string; items: number }>(
        'SELECT COALESCE(sum(capacity),0)::text AS total,count(*)::integer AS items FROM commerce.test_asset_submission WHERE book_id=$1 AND owner_id=$2 AND NOT withdrawn',
        [bookId, actor],
      )
    ).rows[0]!;
    if (reserved.items >= 16 || capacity + Number(reserved.total) > 4 * 1024 ** 3)
      return conflict('Withdraw a draft to free upload capacity.');
    const accepted = [actor];
    await tx.query(
      `INSERT INTO commerce.test_asset_submission
     (book_id,submission_id,owner_id,proposal,stamp,creators,accepted,capacity,replaces_id)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        ...key,
        actor,
        JSON.stringify(proposal),
        stamp,
        proposal.creators.map((c) => c.accountId),
        accepted,
        capacity,
        command.replaces ?? null,
      ],
    );
    return progress(tx, bookId, inventory, {
      submission_id: submissionId,
      owner_id: actor,
      proposal,
      stamp,
      accepted,
      withdrawn: false,
      replaces_id: command.replaces ?? null,
      reviewed_at: null,
      review_note: null,
    });
  }
  if (!row || !row.proposal.creators.some((c) => c.accountId === actor)) return missing();
  if (command.stamp !== row.stamp) return conflict('Review the proposed terms again.');
  if (row.withdrawn) return conflict('Draft withdrawn.');
  if (command.kind === 'withdraw') {
    if (row.owner_id !== actor) return missing();
    // The test shop retains every submitted byte. A withdrawn proposal cannot be reviewed or resumed.
    await tx.query(
      'UPDATE commerce.test_asset_submission SET withdrawn=true WHERE book_id=$1 AND submission_id=$2',
      key,
    );
    row.withdrawn = true;
    return progress(tx, bookId, inventory, row);
  }
  if (row.reviewed_at) return conflict('Submit changes under a new ID.');
  if (command.kind === 'consent') {
    if (!row.accepted.includes(actor)) {
      await tx.query(
        'UPDATE commerce.test_asset_submission SET accepted=array_append(accepted,$3) WHERE book_id=$1 AND submission_id=$2',
        [...key, actor],
      );
      row.accepted.push(actor);
    }
    return progress(tx, bookId, inventory, row);
  }
  if (row.owner_id !== actor) return missing();
  const { sha256, offset, data } = command;
  const target = row.proposal.files.find((file) => file.sha256 === sha256);
  if (!target || offset % shopChunkBytes !== 0 || offset < 0 || offset >= target.size) return invalid();
  const body = Buffer.from(data, 'base64');
  if (body.length !== Math.min(target.size - offset, shopChunkBytes) || body.toString('base64') !== data)
    return invalid();
  const current = await progress(tx, bookId, inventory, row);
  const file = current.files.find((f) => f.sha256 === sha256)!;
  const expected = Number(file.received);
  const params = [...key, sha256, offset, body];
  if (offset < expected) {
    const previous = await tx.query(
      'SELECT 1 FROM commerce.test_asset_upload WHERE book_id=$1 AND submission_id=$2 AND sha256=$3 AND byte_offset=$4 AND body=$5',
      params,
    );
    if (!previous.rowCount) return conflict('Uploaded bytes changed.');
    return current;
  }
  if (offset !== expected) return conflict('Resume at the next contiguous offset.');
  await tx.query(
    'INSERT INTO commerce.test_asset_upload (book_id,submission_id,sha256,byte_offset,body) VALUES($1,$2,$3,$4,$5)',
    params,
  );
  await tx.query(
    'UPDATE commerce.test_asset_submission SET received=received+$3 WHERE book_id=$1 AND submission_id=$2',
    [...key, body.length],
  );
  return progress(tx, bookId, inventory, row);
}
