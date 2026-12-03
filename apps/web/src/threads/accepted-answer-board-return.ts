import type { QueryClient } from '@tanstack/react-query';
import type { ReadCredentialMode } from '../reader/lifetime/contract';
import { admittedBoardReturn, boardReturnAnchor, boardReturnMatches } from './board-navigation';
import type { ExactRevisionIdentity } from './exact-revision';
import { historicalReaderSource, historicalSessionReaderReady } from './historical-reader-provenance';

type RecoveryEntry = { token: string; key: string };
type RecoveryReceipt = ExactRevisionIdentity & {
  token: string;
  locale: string;
  boardId: string;
  href: string;
  sourceId: string;
  sourceGeneration: number;
  credentialMode: ReadCredentialMode;
  entryKey?: string;
};

const receipts = new WeakMap<QueryClient, RecoveryReceipt>();

export function acceptedAnswerRecoveryEntry(state: unknown): RecoveryEntry | undefined {
  if (
    !state ||
    typeof state !== 'object' ||
    !('acceptedAnswerOrigin' in state) ||
    typeof state.acceptedAnswerOrigin !== 'string' ||
    !('__TSR_key' in state) ||
    typeof state.__TSR_key !== 'string'
  )
    return;
  return { token: state.acceptedAnswerOrigin, key: state.__TSR_key };
}

export function recordAcceptedAnswerBoardReturn(
  client: QueryClient,
  identity: ExactRevisionIdentity,
  origin: { href: string; boardId: string; threadId: string; locale: string; viewerId: string | null },
): string | undefined {
  const href = admittedBoardReturn(origin.href);
  if (!href || !boardReturnMatches(href, origin.boardId, origin.locale)) return;
  const row = boardReturnAnchor(new URL(href, 'https://rezics.invalid').hash);
  const threadRow = `board-thread-${origin.threadId}`;
  if (row !== threadRow && !row?.startsWith(`${threadRow}--`)) return;

  const source = historicalReaderSource(client);
  const observation = source.read();
  if (
    !observation.healthy ||
    observation.subject !== origin.viewerId ||
    (observation.credentialMode === 'session'
      ? !historicalSessionReaderReady(observation)
      : observation.state !== 'signed-out')
  )
    return;
  const token = crypto.randomUUID();
  receipts.set(client, {
    postId: identity.postId,
    revisionId: identity.revisionId,
    token,
    href,
    boardId: origin.boardId,
    locale: origin.locale,
    sourceId: source.id,
    sourceGeneration: source.revision(),
    credentialMode: observation.credentialMode,
  });
  return token;
}

export function acceptedAnswerBoardReturn(
  client: QueryClient,
  entry: RecoveryEntry | undefined,
  identity: ExactRevisionIdentity,
  locale: string,
  credentialMode: ReadCredentialMode,
  href: unknown,
): { boardId: string; href: string } | undefined {
  const receipt = receipts.get(client);
  if (
    !entry ||
    !receipt ||
    entry.token !== receipt.token ||
    (receipt.entryKey !== undefined && entry.key !== receipt.entryKey) ||
    receipt.postId !== identity.postId ||
    receipt.revisionId !== identity.revisionId ||
    receipt.locale !== locale ||
    receipt.credentialMode !== credentialMode ||
    receipt.href !== admittedBoardReturn(href)
  )
    return;
  const source = historicalReaderSource(client);
  if (receipt.sourceId !== source.id || receipt.sourceGeneration !== source.revision()) return;
  receipt.entryKey = entry.key;
  return { boardId: receipt.boardId, href: receipt.href };
}

export function retireAcceptedAnswerBoardReturn(client: QueryClient, entry: RecoveryEntry | undefined): void {
  const receipt = receipts.get(client);
  if (receipt && entry?.token === receipt.token && entry.key === receipt.entryKey) receipts.delete(client);
}
