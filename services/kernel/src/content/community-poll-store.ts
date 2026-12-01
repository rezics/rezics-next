import type { CommandTransaction } from '../command/command.ts';
import { uuidBytes } from '../route/contract.ts';
import { newId, routeOf } from '../route/route.ts';
import deleteBallot from './community-poll-store-ballot-delete.sql';
import lockBallot from './community-poll-store-ballot-lock.sql';
import writeBallot from './community-poll-store-ballot-write.sql';
import closePoll from './community-poll-store-close.sql';
import addCount from './community-poll-store-count-add.sql';
import subtractCount from './community-poll-store-count-subtract.sql';
import insertPoll from './community-poll-store-insert.sql';
import lockAccountSlot from './community-poll-store-lock-account-slot.sql';
import lockPoll from './community-poll-store-lock.sql';
import readPoll from './community-poll-store-read.sql';
import { InvalidDocumentError } from './document.ts';

type CommunityPollChoice = Readonly<{ kind: 'text'; label: string } | { kind: 'subject'; subjectId: string }>;
export type CommunityPollInput = Readonly<{
  question: string;
  options: readonly CommunityPollChoice[];
  closesAt?: string | null;
}>;
export type CommunityPollBallot = Readonly<{ optionId: string | null; revision: number }>;
export type CommunityPollOption = CommunityPollChoice & Readonly<{ id: string; count: number }>;
export type CommunityPoll = Readonly<{
  question: string;
  closesAt: string | null;
  closedAt: string | null;
  options: readonly CommunityPollOption[];
  ballot: CommunityPollBallot | null;
}>;
export type CommunityPollBallotMutation =
  | (CommunityPollBallot & Readonly<{ state: 'changed' | 'unchanged' }>)
  | Readonly<{ state: 'missing' | 'closed' | 'stale' | 'invalid-option' }>;

type PollPoint = { route: number; thread_id: string };
type BallotPoint = PollPoint & { account_id: string };

function storedTimestamp(value: string | null): string | null {
  return value === null ? null : new Date(value).toISOString();
}

function nativeTime(at: string | Date): string {
  return typeof at === 'string' ? at : at.toISOString();
}

function cleanText(text: string, maximum: number): string {
  const trimmed = text.trim();
  if (!trimmed || [...trimmed].length > maximum || trimmed.includes('\0'))
    throw new InvalidDocumentError('Invalid poll text');
  return trimmed;
}

export async function insertCommunityPoll(
  client: CommandTransaction,
  route: number,
  threadId: string,
  input: CommunityPollInput,
): Promise<void> {
  if (input.options.length < 2 || input.options.length > 16) throw new InvalidDocumentError('Invalid poll options');
  const question = cleanText(input.question, 500);
  const closesAt = input.closesAt ?? null;
  if (closesAt !== null && !Number.isFinite(new Date(closesAt).getTime()))
    throw new InvalidDocumentError('Invalid poll closing time');
  const seenLabels = new Set<string>();
  const seenSubjects = new Set<string>();
  const choices = input.options.map((option) => {
    const id = newId(route);
    if (option.kind === 'subject') {
      if (routeOf(option.subjectId) === null || seenSubjects.has(option.subjectId))
        throw new InvalidDocumentError('Invalid or repeated poll subject');
      seenSubjects.add(option.subjectId);
      return { id, subjectId: option.subjectId };
    }
    const label = cleanText(option.label, 200);
    if (seenLabels.has(label)) throw new InvalidDocumentError('Repeated poll label');
    seenLabels.add(label);
    return { id, label };
  });
  const inserted = await insertPoll.run(client, { route, thread_id: threadId, question, closes_at: closesAt, choices });
  if (inserted.length !== choices.length)
    throw new InvalidDocumentError('A poll needs a published or protected discussion');
}

export async function readCommunityPoll(
  client: CommandTransaction,
  route: number,
  threadId: string,
  accountId: string | null,
): Promise<CommunityPoll | null> {
  const rows = await readPoll.run(client, { route, thread_id: threadId, account_id: accountId });
  const first = rows[0];
  if (!first || first.question === null) return null;
  return {
    question: first.question,
    closesAt: storedTimestamp(first.closes_at),
    closedAt: storedTimestamp(first.closed_at),
    options: rows.map((row) => {
      const count = Number(row.count);
      if (!Number.isSafeInteger(count) || count < 0) throw new RangeError('Poll tally is out of range');
      if (row.subject_id !== null) return { id: row.option_id, kind: 'subject', subjectId: row.subject_id, count };
      if (row.label === null) throw new TypeError('Poll option has no value');
      return { id: row.option_id, kind: 'text', label: row.label, count };
    }),
    ballot: accountId === null ? null : { optionId: first.ballot_option_id, revision: first.ballot_revision ?? 0 },
  };
}

export async function closeCommunityPoll(
  client: CommandTransaction,
  route: number,
  threadId: string,
  at: string | Date,
): Promise<'changed' | 'unchanged' | 'missing'> {
  const result = await closePoll.run(client, { route, thread_id: threadId, at: nativeTime(at) });
  if (!result?.found) return 'missing';
  return result.changed ? 'changed' : 'unchanged';
}

async function changeCounts(
  client: CommandTransaction,
  point: BallotPoint,
  oldOption: string | null,
  newOption: string | null,
): Promise<void> {
  const shard = uuidBytes(point.account_id)[15]! % 32;
  const parameters = { route: point.route, thread_id: point.thread_id, shard };
  const options = [oldOption, newOption].filter((option): option is string => option !== null).sort();
  // A and B can be swapped concurrently by different voters on the same shard.
  for (const option of options) {
    if (option === oldOption) {
      const reduced = await subtractCount.run(client, { ...parameters, option_id: option });
      if (!reduced) throw new Error('Missing poll tally for an existing ballot');
    } else await addCount.run(client, { ...parameters, option_id: option });
  }
}

export async function setCommunityPollBallot(
  client: CommandTransaction,
  route: number,
  threadId: string,
  accountId: string,
  expectedRevision: number,
  optionId: string | null,
  at: string | Date,
): Promise<CommunityPollBallotMutation> {
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0 || expectedRevision > 2_147_483_647)
    return { state: 'stale' };
  await lockAccountSlot.run(client, { thread_id: threadId, account_id: accountId });
  const target: PollPoint = { route, thread_id: threadId };
  const poll = await lockPoll.run(client, { ...target, option_id: optionId, at: nativeTime(at) });
  if (!poll) return { state: 'missing' };
  if (poll.closed) return { state: 'closed' };
  if (!poll.valid_option) return { state: 'invalid-option' };

  const point: BallotPoint = { ...target, account_id: accountId };
  const current = await lockBallot.run(client, point);
  const revision = current?.revision ?? 0;
  if (revision !== expectedRevision) return { state: 'stale' };
  const previous = current?.option_id ?? null;
  if (previous === optionId) return { state: 'unchanged', revision, optionId };

  const written = await writeBallot.run(client, { ...point, expected_revision: revision, option_id: optionId });
  if (!written) return { state: 'stale' };
  await changeCounts(client, point, previous, optionId);
  return { state: 'changed', revision: written.revision, optionId };
}

export async function eraseCommunityPollBallot(
  client: CommandTransaction,
  route: number,
  threadId: string,
  accountId: string,
): Promise<boolean> {
  await lockAccountSlot.run(client, { thread_id: threadId, account_id: accountId });
  const point: BallotPoint = { route, thread_id: threadId, account_id: accountId };
  const removed = await deleteBallot.run(client, point);
  if (!removed) return false;
  await changeCounts(client, point, removed.option_id, null);
  return true;
}
