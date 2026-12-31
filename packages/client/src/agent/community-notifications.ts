import { Type as t } from 'typebox';
import { Value } from 'typebox/value';
import type { NoticeInboxItem } from '../index.ts';
import { cursor, invalid, nextCursor, requireNoContent } from './community-common.ts';
import { AgentError, closed, command, id, result, tool, type AgentContext } from './runtime.ts';

const kinds = [
  t.Literal('reply'),
  t.Literal('mention'),
  t.Literal('thread_watch'),
  t.Literal('answer_change'),
  t.Literal('status_change'),
  t.Literal('discussion_view'),
] as const;
const filter = t.Union([...kinds, t.Literal('moderation_decision')]);
const optional = t.Union([...kinds, t.Literal('publication_activity')]);

// A moderation receipt can still carry original IDs after the live target is withheld.
// Only the admitted action can supply a destination. Never expose the command path.
function notice(accountId: string, item: NoticeInboxItem) {
  const { id: noticeId, kind, actor, target, summary, createdAt, unread, actions } = item;
  if (
    !Value.Check(id, noticeId) ||
    actions.markSeen.method !== 'POST' ||
    actions.markSeen.path !== '/v1/accounts/' + accountId + '/notifications/' + noticeId + ':markSeen' ||
    (actor.state === 'available' && actor.accountId !== item.actorId)
  )
    throw invalid();
  const open = actions.open;
  let destination;
  if (open?.kind === 'moderation_decision' || open?.kind === 'report_outcome') {
    if (kind !== 'moderation_decision') throw invalid();
    if (open.kind === 'moderation_decision' && open.decisionId === item.decisionId)
      destination = { kind: open.kind, decisionId: open.decisionId };
    else if (open.kind === 'report_outcome' && open.reportId === item.reportId)
      destination = { kind: open.kind, reportId: open.reportId };
    else throw invalid();
  } else if (open) {
    if (
      open.kind === 'subject' ||
      target.state !== 'available' ||
      open.threadId !== target.threadId ||
      (open.kind === 'thread_post' && open.postId !== target.postId)
    )
      throw invalid();
    destination = {
      kind: open.kind,
      threadId: open.threadId,
      ...(open.kind === 'thread_post' && { postId: open.postId }),
    };
  }
  return {
    noticeId,
    kind,
    createdAt,
    unread,
    summary,
    actor:
      actor.state === 'available'
        ? {
            accountId: actor.accountId,
            displayName: actor.displayName,
            handle: actor.handle,
            automated: actor.automated,
          }
        : { state: actor.state },
    target:
      target.state === 'available'
        ? {
            state: target.state,
            title: target.threadTitle,
            place: target.place,
            status: target.status,
            publishedByDelegate: target.publishedByDelegate,
          }
        : { state: 'withheld' },
    destination: destination ?? null,
  };
}

function supported(kind: string) {
  return Value.Check(filter, kind) || kind === 'publication_activity';
}

async function readNotice(context: AgentContext, noticeId: string) {
  const accountId = context.account();
  const { viewer, notice: item } = result(
    await context.kernel().accounts({ accountId }).notifications({ noticeId }).get(),
  );
  if (viewer.state !== 'current' || item.id !== noticeId || !supported(item.kind)) throw invalid();
  return notice(accountId, item);
}

async function preferences(context: AgentContext) {
  const { page, version, viewerState, allowedActions } = result(
    await context.kernel().accounts({ accountId: context.account() }).preferences.get(),
  );
  if (viewerState !== 'current' || !allowedActions.read.allowed || page.version !== version || page.kinds.length > 32)
    throw invalid();
  return {
    version,
    // The paired preference write is restricted to the feed sidebar, even for an editable account.
    editable: !context.paired && allowedActions.update.allowed,
    kinds: page.kinds
      .filter((entry) => supported(entry.kind))
      .map(({ kind, enabled, optional, default: fallback }) => ({ kind, enabled, optional, default: fallback })),
  };
}

export function notificationTools(context: AgentContext) {
  const tools = [
    tool(
      'notification_list',
      'Read one private in-app notice page without marking anything. Keep selection and kind with nextCursor, including after empty pages. Destinations require current access.',
      t.Object(
        { selection: t.Optional(t.Union([t.Literal('all'), t.Literal('unread')])), kind: t.Optional(filter), cursor },
        closed,
      ),
      async ({ selection = 'all', ...query }) => {
        const accountId = context.account();
        const page = result(
          await context
            .kernel()
            .accounts({ accountId })
            .notifications.get({ query: { limit: 20, selection, ...query } }),
        );
        if (
          page.viewer.accountId !== accountId ||
          page.items.length > 20 ||
          page.selection !== selection ||
          page.kind !== query.kind
        )
          throw invalid();
        const items = page.items.flatMap((item) => {
          if ((query.kind && item.kind !== query.kind) || (selection === 'unread' && !item.unread)) throw invalid();
          return supported(item.kind) ? [notice(accountId, item)] : [];
        });
        return { selection, kind: page.kind, items, nextCursor: nextCursor(page.next, query.cursor) };
      },
      { access: 'private', operations: ['notifications.list'] },
    ),
    tool(
      'notification_read',
      'Recheck one private notice and its currently admitted destination. Reading it leaves the unread state unchanged.',
      t.Object({ noticeId: id }, closed),
      ({ noticeId }) => readNotice(context, noticeId),
      { access: 'private', operations: ['notifications.read_notice'] },
    ),
    tool(
      'notification_count',
      'Read the current visible unread count for the entire in-app inbox. Keep capped counts and lower bounds distinct from exact totals.',
      t.Object({}, closed),
      async () => {
        const { count, capped, basis, witness } = result(
          await context.kernel().accounts({ accountId: context.account() }).notifications.count.get(),
        );
        if (
          !Number.isInteger(count) ||
          count < 0 ||
          count > 100 ||
          typeof capped !== 'boolean' ||
          (basis !== 'current-visible-unread' && basis !== 'current-visible-lower-bound') ||
          (basis === 'current-visible-lower-bound' && !capped) ||
          (basis === 'current-visible-unread' && capped && count !== 100) ||
          witness.kind !== 'current-disclosure' ||
          !Number.isFinite(Date.parse(witness.at))
        )
          throw invalid();
        return { count, capped, basis, asOf: witness.at };
      },
      { access: 'private', operations: ['notifications.count'] },
    ),
    tool(
      'notification_mark_seen',
      'Acknowledge exactly one chosen in-app notice. No bulk read marker. Keep the same noticeId and key after an uncertain result.',
      t.Object({ noticeId: id, key: id }, closed),
      async ({ noticeId, key }) => {
        await readNotice(context, noticeId);
        const inbox = context.kernel().accounts({ accountId: context.account() }).notifications;
        requireNoContent(await inbox({ noticeId }).$markSeen.post(undefined, command(key)));
        return { noticeId, acknowledged: true };
      },
      { access: 'draft', operations: ['notifications.read_notice', 'notifications.mark_one_seen'] },
      'replace',
    ),
    tool(
      'notification_preferences',
      'Read only current community delivery choices, defaults and edit permission. Moderation outcomes are mandatory.',
      t.Object({}, closed),
      () => preferences(context),
      { access: 'private', operations: ['account.read_preferences'] },
    ),
  ];
  if (context.paired) return tools;
  return [
    ...tools,
    tool(
      'notification_preference_set',
      'Change one reviewed optional in-app delivery setting at its current version. Leave watches and other settings untouched. Read preferences again to confirm.',
      t.Object({ kind: optional, enabled: t.Boolean(), expectedVersion: t.Integer({ minimum: 0 }), key: id }, closed),
      async ({ kind, enabled, expectedVersion, key }) => {
        const current = await preferences(context);
        const entry = current.kinds.find((row) => row.kind === kind);
        if (!current.editable || !entry?.optional) throw new AgentError('This delivery choice is unavailable.');
        if (entry.enabled === enabled) return { kind, enabled, version: current.version };
        if (current.version !== expectedVersion) throw new AgentError('Read and review the current preferences again.');
        const route = context.kernel().accounts({ accountId: context.account() }).preferences;
        const headers = { ...command(key).headers, 'content-type': 'application/merge-patch+json' };
        result(await route.patch({ expectedVersion, notifications: { [kind]: enabled } }, { headers }));
        const confirmed = await preferences(context);
        if (!confirmed.kinds.some((row) => row.kind === kind && row.enabled === enabled))
          throw new AgentError('Delivery changed. Read current preferences before retrying.');
        return { kind, enabled, version: confirmed.version };
      },
      { access: 'draft', operations: ['account.read_preferences', 'account.set_preferences'] },
      'replace',
    ),
  ];
}
