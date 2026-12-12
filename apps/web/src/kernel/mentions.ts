import type { KernelClient } from '@rezics/client';
import type { DocumentNode, DocumentSnapshot } from '@rezics/document';
import type { DocumentMentions } from '@rezics/editor/reader';
import type { MentionAccount } from '@rezics/editor';
import { firstIdentityRows, isMentionHandle } from './mention-handles';

type MentionMatch = MentionAccount & { organization?: boolean; automated?: boolean };

/** One exact public handle read. The source's caller owns debounce and cancellation. */
export async function lookupAccountMention(
  client: KernelClient,
  handle: string,
  signal: AbortSignal,
): Promise<MentionMatch | null> {
  if (!isMentionHandle(handle) || signal.aborted) return null;
  const result = await client.accounts.get({ query: { handle }, fetch: { signal } });
  if (signal.aborted || result.error || !result.data) return null;
  return selectExactAccount(result.data.accounts, handle);
}

type PublicAccounts = NonNullable<Awaited<ReturnType<KernelClient['accounts']['get']>>['data']>['accounts'];

export function selectExactAccount(accounts: PublicAccounts, handle: string): MentionMatch | null {
  const account = accounts.find(
    (account) =>
      'handle' in account &&
      account.state === 'active' &&
      account.handle !== null &&
      account.handle.toLowerCase() === handle.toLowerCase(),
  );
  if (!account || !('handle' in account) || !account.handle) return null;
  return {
    accountId: account.id,
    handle: account.handle,
    ...(account.displayName ? { name: account.displayName } : {}),
    ...(account.kind === 'organization' ? { organization: true } : {}),
    ...(account.automated === true ? { automated: true } : {}),
  };
}

/** Collect the first 100 distinct account ids in document order and resolve them in one optional public read. */
export async function readDocumentMentions(
  client: KernelClient,
  documents: readonly (DocumentSnapshot | null)[],
): Promise<DocumentMentions> {
  const ids = new Set<string>();
  function visit(node: DocumentNode) {
    if (ids.size >= 100) return;
    if (node.type === 'mention' && typeof node.attrs?.accountId === 'string') ids.add(node.attrs.accountId);
    for (const child of node.content ?? []) visit(child);
  }
  for (const document of documents) if (document) visit(document.doc);
  if (!ids.size) return {};
  try {
    const result = await client.accounts.get({ query: { ids: [...ids].join(',') } });
    if (result.error || !result.data) return {};
    const mentions: Record<string, { handle: string }> = {};
    for (const account of firstIdentityRows(result.data.accounts).values()) {
      if (ids.has(account.id) && account.state === 'active' && isMentionHandle(account.handle))
        mentions[account.id] = { handle: account.handle };
    }
    return mentions;
  } catch {
    return {};
  }
}
