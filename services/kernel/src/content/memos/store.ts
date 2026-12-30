import { nativeQueryValues } from '../../database/native-source-query.ts';
import type { AccessClient } from '../../request/access.ts';
import read from './read.sql';

type Revision = {
  version_id: string;
  pinned: boolean;
  tags: string[];
  revision_id: string;
  created_at: Date;
  original_captured_at: Date | null;
  saved_at: Date;
  canonical_bytes: Buffer;
  body_sha256: Buffer;
  excerpt: string;
  subject_ids: string[];
};

export async function memoRevision(
  client: AccessClient,
  route: number,
  owner: string,
  memo: string,
  revision: string | null = null,
) {
  return (await client.query<Revision>(read.sql, nativeQueryValues(read, { route, owner, memo, revision }))).rows[0];
}

export type MemoSummaryRow = {
  task_total: number;
  task_open: number;
  memo_id: string;
  revision_id: string;
  version_id: string;
  created_at: Date;
  original_captured_at: Date | null;
  saved_at: Date;
  deleted_at: Date | null;
  restore_until?: Date;
  pinned: boolean;
  tags: string[];
  excerpt: string;
};
