import type { Pool } from 'pg';
import type { CommandTransaction } from '../command/command.ts';
export type RecordPurgeReference = Readonly<{
  subjectId: string;
  candidateId: string;
  revision: number;
  documentId: string | null;
  deletionGeneration: string;
}>;
export type ResourceRecordPurgeReference =
  | Readonly<{ kind: 'context'; contextId: string; deletionGeneration: string }>
  | Readonly<{ kind: 'zone'; zoneId: string; deletionGeneration: string }>;
export type NativeRecordPurgeReference = RecordPurgeReference | ResourceRecordPurgeReference;
declare const recordPurgeAuthority: unique symbol;
export type RecordPurgeAuthority = { readonly [recordPurgeAuthority]: true };
export type RecordPurgeSource = Readonly<{
  reference: NativeRecordPurgeReference;
  disposition: 'ordinary-deletion';
  sourceVersion: string;
  deletionTransactionId: string;
  deletionCommittedAt: string;
  purgeAfter: string;
}>;


/** Historical record locators confer no disposal authority. Fail closed both on initial
 * admission and on every locked retry, including a job saved before this policy changed.
 * Terminal account erasure uses its own identity, fences and statutory holds. */
export async function prepareRecordPurgeAuthority(
  deps: Readonly<{ pool: Pool; clock?: () => Date }>,
  ref: NativeRecordPurgeReference,
  context: Readonly<{ deadline: number }>,
): Promise<RecordPurgeAuthority | null> {
  return null;
}
export async function readRecordPurgeAuthoritySource(
  deps: Readonly<{ pool: Pool; clock?: () => Date }>,
  authority: RecordPurgeAuthority,
  context: Readonly<{ deadline: number }>,
): Promise<RecordPurgeSource | null> {
  return null;
}
export async function lockRecordPurgeAuthoritySource(
  tx: CommandTransaction,
  authority: RecordPurgeAuthority,
): Promise<RecordPurgeSource | null> {
  return null;
}
