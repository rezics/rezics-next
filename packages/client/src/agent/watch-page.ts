import { checkChanges } from './changes.ts';
import { fingerprint } from './rule-contract.ts';
import { previewRule } from './rules.ts';
import { AgentError } from './runtime.ts';
import { changed, unavailable, type Bookmark, type Watch, type WatchSource } from './watch-checkpoint.ts';

type Reader = Parameters<typeof checkChanges>[0];

export async function readPage(reader: Reader, source: WatchSource, bookmark: Bookmark) {
  if ('scope' in source) {
    if (bookmark && typeof bookmark !== 'string') unavailable();
    const { scope, checkpoint, replay, items, ...details } = await checkChanges(reader, {
      scope: source.scope,
      ...(bookmark && { checkpoint: bookmark }),
    });
    return {
      details: { ...details, scope },
      items: items.map((item) =>
        item.kind === 'subject' ? { kind: item.kind, operation: item.operation, revision: item.revision } : item,
      ),
      checkpoint,
      replay,
    };
  }
  if (typeof bookmark === 'string') unavailable();
  const page = await previewRule(reader, { rule: source.rule, ...(bookmark && { checkpoint: bookmark }) });
  const { rule } = source;
  if (page.kind === 'following') {
    // The monitor discarded an expired cursor. The host still has the exact completed visit.
    // Never offer the recovery checkpoint as an empty page the user can acknowledge.
    if (page.state === 'restart')
      throw new AgentError('The Following visit expired. Restart from the last completed position.', {
        code: page.reason,
        next: 'restart_selection',
      });
    return {
      details: {
        rule,
        state: page.state,
        coverage: 'visible_inbox' as const,
        end: page.end,
        ...('reason' in page && { reason: page.reason }),
        ...('filtered' in page && { filtered: page.filtered }),
      },
      // A saved filter can contain private phrases. Never copy its resolved contents into a digest.
      items: page.items.map(({ id, kind, occurredAt, destination, title, excerpt, createdAt, post }) => ({
        id,
        kind,
        occurredAt,
        destination,
        title,
        excerpt,
        createdAt,
        post,
      })),
      checkpoint: page.checkpoint,
    };
  }
  if (page.kind !== 'collection_additions') unavailable();
  return {
    details: {
      rule,
      state: page.state,
      coverage: page.coverage,
      end: page.end,
      filtered: page.filtered,
      ...(page.state === 'review' && { reason: 'history_gap' }),
    },
    items: page.items,
    checkpoint: page.checkpoint,
  };
}

type Page = Awaited<ReturnType<typeof readPage>>;

function action({ checkpoint, details }: Page) {
  if (!checkpoint) return 'rebaseline' as const;
  if (details.state !== 'review') return 'acknowledge' as const;
  if (details.reason === 'head_changed' || details.reason === 'reference_changed') return 'review' as const;
  return 'gap' as const;
}

// A fresh read can mint a new native cursor for the same page. Compare the displayed evidence,
// original position, and durable end or Following head. Only save the freshly authorized cursor.
function boundary({ checkpoint, details }: Page) {
  if (details.end) return checkpoint;
  if (checkpoint && typeof checkpoint !== 'string' && checkpoint.position.kind === 'following') {
    const { head, previous, criteria } = checkpoint.position;
    return { head, previous, criteria };
  }
  return null;
}

export async function present(watch: Watch, version: number, page: Page, checkedAt: number) {
  const { details, items } = page;
  const replay = 'replay' in page ? page.replay : undefined;
  if (items.length > 20 || new TextEncoder().encode(JSON.stringify({ details, items })).length > 256 * 1024)
    throw new AgentError('This page exceeds the private digest limit. Review the source directly.');
  const key = await fingerprint({
    from: watch.pending ?? watch.complete,
    details,
    items,
    through: replay ? page.checkpoint : boundary(page),
    ...(replay && { replay }),
  });
  const accepted = watch.accepted?.positions ?? [];
  if (
    watch.accepted &&
    (key !== watch.accepted.page || accepted.length >= items.length || accepted.some((n) => n > items.length))
  )
    throw new AgentError('The partially acknowledged page changed. Restart this visit in the owner terminal.', {
      code: 'watch_stale',
      next: 'restart_selection',
    });
  const digest = await fingerprint({ watchId: watch.watchId, version, checkedAt, key, accepted });
  return {
    key,
    view: {
      name: watch.name,
      ...details,
      next: action(page),
      completedAt: watch.completedAt,
      gapAt: watch.gapAt,
      receipt: { watchId: watch.watchId, version, checkedAt, digest, ...(replay && { replay }) },
      acknowledged: [...accepted],
      items: items.flatMap((item, i) => (accepted.includes(i + 1) ? [] : [{ position: i + 1, evidence: item }])),
    },
  };
}

export type WatchPage = Awaited<ReturnType<typeof present>>['view'];

export function currentReceipt(checkedAt: number) {
  const age = Date.now() - checkedAt;
  if (age < 0 || age >= 600_000) changed();
}
