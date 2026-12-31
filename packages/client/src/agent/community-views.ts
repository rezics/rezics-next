import { Type as t } from 'typebox';
import { Value } from 'typebox/value';
import { alternatives, cursor, invalid, nextCursor, requireOperations, revision } from './community-common.ts';
import { filters, searchFields, searchResult } from './community-reading.ts';
import { AgentError, closed, command, id, result, tool, type AgentContext } from './runtime.ts';

// The saved selection contains only durable list predicates. Reply search terms and positions stay private to a visit.
const selection = t.Object(
  {
    ...filters,
    subjectId: t.Optional(id),
    filters: t.Optional(
      t.String({ minLength: 36, maxLength: 1183, description: 'Up to 32 comma-separated option IDs.' }),
    ),
    match: t.Optional(t.Literal('any')),
    descendants: t.Optional(t.Literal('yes')),
    emptyFieldId: t.Optional(id),
    answerStatus: t.Optional(t.Union([t.Literal('accepted'), t.Literal('no-accepted-answer')])),
    sort: t.Optional(t.Union([t.Literal('newest'), t.Literal('oldest'), t.Literal('active')])),
  },
  closed,
);
const record = { realmId: id, selection, name: t.String({ pattern: '\\S', maxLength: 80 }) };
const view = t.Object({ ...record, viewId: id, revision, subscribed: t.Boolean() }, closed);
const change = t.Union([
  t.Object(
    {
      action: t.Literal('save'),
      ...record,
      viewId: t.Optional(id),
      policyRevision: revision,
      expectedRevision: revision,
    },
    closed,
  ),
  t.Object(
    { action: t.Union([t.Literal('subscribe'), t.Literal('unsubscribe')]), viewId: id, expectedRevision: revision },
    closed,
  ),
]);

export function viewTools(context: AgentContext, personal: boolean) {
  const access = personal ? 'private' : 'read';
  const privateDirectory = personal && !context.paired;
  const directory = {
    realmId: id,
    directory: privateDirectory ? t.Union([t.Literal('public'), t.Literal('private')]) : t.Literal('public'),
    selection: t.Optional(selection),
  };
  const views = () => context.kernel().accounts({ accountId: context.account() })['discussion-views'];
  return [
    tool(
      'realm_discussions',
      'Read a Realm directory by classification, opening Subject, question and answer status. Keep the selection with nextCursor. Incomplete means partial.' +
        (privateDirectory ? ' Private directories require separate authorization.' : ' Select the public directory.'),
      t.Object({ ...directory, cursor }, closed),
      async ({ realmId, directory, selection, cursor }) => {
        requireOperations(
          context,
          directory === 'private' ? 'realm.discussion_classifications' : 'realm.public_discussion_classifications',
        );
        const realm = context.kernel().realms({ realmId });
        const query = { ...selection, ...(cursor && { cursor }) };
        const page =
          directory === 'private'
            ? result(await realm.discussionClassifications.get({ query }))
            : result(await realm.publicDiscussionClassifications.get({ query }));
        if (
          page.realmId !== realmId ||
          page.discussions.length > 12 ||
          page.fields.length > 8 ||
          page.subjects.length > 65 ||
          (page.coverage !== 'current' && page.coverage !== 'incomplete')
        )
          throw invalid();
        return {
          realmId,
          directory,
          coverage: page.coverage,
          supportsAnswerStatus: page.supportsAnswerStatus,
          ...('policyRevision' in page && { policyRevision: page.policyRevision }),
          fields: page.fields,
          subjects: page.subjects,
          items: page.discussions.map(
            ({
              id,
              title,
              choices,
              authorId,
              publishedByDelegate,
              publishedAt,
              question,
              activity,
              acceptedAnswer,
            }) => ({
              threadId: id,
              title,
              choices,
              authorId,
              publishedByDelegate,
              publishedAt,
              question,
              activity,
              acceptedAnswer,
            }),
          ),
          nextCursor: nextCursor(page.nextCursor, cursor),
        };
      },
      alternatives(access, [
        'realm.public_discussion_classifications',
        ...(privateDirectory ? ['realm.discussion_classifications'] : []),
      ]),
    ),
    tool(
      'realm_discussion_search',
      'Search replies privately in the same Realm directory and selection. Start a new search cursor even when the list is on a later page. Include openings only when requested.',
      t.Object({ ...directory, ...searchFields }, closed),
      async ({ realmId, directory, selection = {}, ...query }) => {
        requireOperations(
          context,
          directory === 'private' ? 'realm.discussion_search' : 'realm.public_discussion_search',
        );
        const route = context.kernel().realms({ realmId });
        const body = { selection, ...query };
        const page =
          directory === 'private'
            ? result(await route.discussionSearch.post(body))
            : result(await route.publicDiscussionSearch.post(body));
        return { realmId, directory, ...searchResult(page, query) };
      },
      alternatives(access, [
        'realm.public_discussion_search',
        ...(privateDirectory ? ['realm.discussion_search'] : []),
      ]),
    ),
    tool(
      'discussion_views',
      'Read your saved Realm discussion selections and subscriptions. A saved selection grants no access. Reopen it through the current private directory.',
      t.Object({}, closed),
      async () => {
        const page = result(await views().get());
        if (
          !Value.Check(t.Array(view, { maxItems: 20 }), page.views) ||
          new Set(page.views.map((item) => item.viewId)).size !== page.views.length
        )
          throw invalid();
        return { views: page.views };
      },
      { access: 'private', operations: ['discussion_view.list'] },
    ),
    tool(
      'discussion_view_change',
      'Save a private Realm selection at expectedRevision zero, replace it by ID and revision, or subscribe or unsubscribe the current revision. Saving always clears subscription. Confirm the returned viewId and revision in discussion_views.',
      t.Object({ change, key: id }, closed),
      async ({ change, key }) => {
        if (change.action === 'save' && (change.viewId !== undefined) !== change.expectedRevision > 0)
          throw new AgentError('Use revision zero for a new view or the existing ID and revision to replace it.');
        const receipt = result(await views().put(change, command(key)));
        const unchanged =
          change.action !== 'save' && change.expectedRevision > 0 && receipt.revision === change.expectedRevision;
        if (
          !Value.Check(id, receipt.viewId) ||
          (change.viewId && receipt.viewId !== change.viewId) ||
          (!unchanged && receipt.revision !== change.expectedRevision + 1)
        )
          throw new AgentError('Unexpected receipt. Check your saved discussion views before retrying.');
        return { action: change.action, viewId: receipt.viewId, revision: receipt.revision };
      },
      { access: 'draft', operations: ['discussion_view.change'] },
      'replace',
    ),
  ];
}
