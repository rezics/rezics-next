import { manualAgentToken, rezicsAgent } from '@rezics/client/agent';

type Host = Pick<ReturnType<typeof rezicsAgent>, 'call'>;
type Memo = { memoId: string; versionId: string; revisionId: string };
type Destination = { kind: 'post'; threadId: string; postId: string };
type Page = {
  sources: { following: string };
  items: { createdAt?: string; destination: Destination }[];
  next: string | null;
};
type Claim = { id: string; referenceCount: number; property: { id: string }; value?: unknown };

// Emit exact private addresses only. No excerpts, authors or inferred dates for the parent thread.
export async function roundup(host: Host, start: string) {
  const first = Date.parse(start + 'T00:00:00Z');
  if (!Number.isFinite(first) || new Date(first).toISOString().slice(0, 10) !== start)
    throw Error('Expected YYYY-MM-DD');
  const end = first + 7 * 86400000;
  const seen = new Set<string>();
  const choices: { createdAt: string; threadId: string; postId: string }[] = [];
  const sources: string[] = [];
  let cursor: string | null = null;
  let undated = 0;
  for (let i = 0; i < 2; i++) {
    const page = (await host.call('feed_read', {
      stream: 'following',
      kind: 'post',
      limit: 20,
      ...(cursor ? { cursor } : {}),
    })) as Page;
    sources.push(page.sources.following);
    for (const { destination, createdAt } of page.items) {
      if (destination.kind !== 'post') continue;
      if (!createdAt || !Number.isFinite(Date.parse(createdAt))) {
        undated++;
        continue;
      }
      const date = Date.parse(createdAt);
      if (date < first || date >= end || seen.has(destination.postId)) continue;
      seen.add(destination.postId);
      choices.push({ createdAt, threadId: destination.threadId, postId: destination.postId });
    }
    cursor = page.next;
    if (cursor === null) break;
  }
  return {
    start,
    sources,
    undated,
    more: cursor !== null,
    choices: choices.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
  };
}

export async function* corrections(host: Host, memoId: string) {
  const base = (await host.call('knowledge_memo_read', { memoId })) as Memo;
  let cursor: string | null = null;
  do {
    const page = (await host.call('knowledge_memo_search', {
      relations: { memoId, direction: 'incoming' },
      limit: 20,
      ...(cursor ? { cursor } : {}),
    })) as {
      relations: { versionId: string; items: { relationId: string; memo: Memo | null }[] };
      next: string | null;
    };
    if (page.relations.versionId !== base.versionId) throw Error('Memo changed. Restart review.');
    const links = page.relations.items.map(({ relationId, memo }) => ({
      relationId,
      source: memo ? { memoId: memo.memoId, versionId: memo.versionId, revisionId: memo.revisionId } : null,
    }));
    if (page.next === cursor && cursor !== null) throw Error('Repeated cursor');
    cursor = page.next;
    yield { memoId, versionId: base.versionId, links, end: cursor === null };
  } while (cursor !== null);
}

export async function* claims(host: Host, subjectId: string, relation?: string) {
  let after: number | string | null = null;
  let revision: number | undefined;
  let release: unknown;
  let current = true;
  do {
    const page = (await host.call('subject_inspect', {
      subjectId,
      ...(revision ? { revision } : {}),
      ...(relation ? { relation } : {}),
      ...(typeof after === 'number' ? { offset: after } : typeof after === 'string' ? { cursor: after } : {}),
    })) as {
      revision: number;
      release: unknown;
      statements: Claim[];
      nextCursor: string | null;
      nextOffset: number | null;
      freshness?: { caught_up: boolean };
    };
    if (revision !== undefined && (page.revision !== revision || page.release !== release))
      throw Error('Catalogue changed. Restart review.');
    revision = page.revision;
    release = page.release;
    if (relation && !page.freshness?.caught_up) current = false;
    const next = relation ? page.nextCursor : page.nextOffset;
    if (next !== null && next === after) throw Error('Repeated cursor');
    after = next;
    const rows = relation ? page.statements : page.statements.filter((s) => s.referenceCount === 0);
    yield { subjectId, revision, release, scope: relation ?? 'preview', current, rows, end: after === null };
  } while (after !== null);
}

if (import.meta.main) {
  try {
    const { REZICS_ORIGIN: origin, REZICS_ACCOUNT_ID: accountId, REZICS_ACCESS_TOKEN: token } = process.env;
    const [job, id, relation, ...extra] = process.argv.slice(2);
    if (
      !origin ||
      !id ||
      extra.length ||
      (relation !== undefined && job !== 'claims') ||
      (job !== 'claims' && (!accountId || !token)) ||
      Boolean(accountId) !== Boolean(token)
    )
      throw Error();
    const host = rezicsAgent({
      origin,
      topics: ['feeds', 'knowledge', 'subjects'],
      access: 'read',
      ...(accountId && token ? { accountId, token: manualAgentToken(accountId, token) } : {}),
    });
    if (job === 'roundup') console.log(JSON.stringify(await roundup(host, id)));
    else if (job === 'claims' || job === 'corrections') {
      for await (const page of job === 'claims' ? claims(host, id, relation) : corrections(host, id))
        console.log(JSON.stringify(page));
    } else throw Error();
  } catch {
    console.error('Review incomplete. Discard partial results. Check the selection and access, then restart.');
    process.exitCode = 1;
  }
}
