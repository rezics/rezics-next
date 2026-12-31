import { fromPlainText } from '@rezics/document';
import type { PublishingAs } from '@rezics/access';
import { Type as t } from 'typebox';
import { AgentError, closed, command, id, result, tool, type AgentContext } from './runtime.ts';

const routed = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Only the trusted host chooses the invitation. The model can echo the
 * reviewed author and place, never provision authority or switch accounts. */
export function publishingTools(context: AgentContext, selected: PublishingAs) {
  const { accountId, grantId } = selected;
  if (!routed.test(accountId) || !routed.test(grantId)) throw new AgentError('Invalid publishing reference.');
  const publishingAs = { accountId, grantId };
  async function scope() {
    const executor = context.account();
    const { grant } = result(await context.kernel().accounts({ accountId })['publishing-grants']({ grantId }).get());
    if (
      grant.grantId !== grantId ||
      grant.accountId !== accountId ||
      executor === accountId ||
      (grant.recipient.kind === 'account' && grant.recipient.id !== executor) ||
      grant.status !== 'active' ||
      !(Date.parse(grant.expiresAt) > Date.now())
    )
      throw new AgentError('The selected publishing grant is unavailable. Ask the operator to review it.');
    const { placeId, actions, threadId, expiresAt } = grant;
    return { authorId: accountId, placeId, actions, ...(threadId ? { threadId } : {}), expiresAt };
  }
  return [
    tool(
      'publishing_scope',
      'Read the active author, place, actions, optional Thread restriction and expiry selected by this host.',
      t.Object({}, closed),
      scope,
      { access: 'private', operations: ['publishing_grant.get'] },
    ),
    tool(
      'discussion_publish',
      'Publish approved plain text publicly for the author shown by publishing_scope. Confirm the exact place, destination and text. Reuse the same key and payload after an uncertain result.',
      t.Object(
        {
          authorId: id,
          placeId: id,
          permissionConfirmed: t.Literal(true),
          destination: t.Union([
            t.Object({ kind: t.Literal('thread'), title: t.String({ minLength: 1, maxLength: 1024 }) }, closed),
            t.Object({ kind: t.Literal('reply'), threadId: id, parentId: id }, closed),
          ]),
          text: t.String({ minLength: 1, maxLength: 16_384 }),
          key: t.String({ pattern: '^[A-Za-z0-9_-]{16,128}$' }),
        },
        closed,
      ),
      async ({ authorId, placeId, destination, text, key }) => {
        if (authorId !== accountId || !text.trim() || (destination.kind === 'thread' && !destination.title.trim()))
          throw new AgentError('Review the author and text before publishing.');
        const current = await scope();
        if (
          placeId !== current.placeId ||
          !current.actions.includes(destination.kind === 'thread' ? 'thread:create' : 'post:create') ||
          (current.threadId && (destination.kind !== 'reply' || current.threadId !== destination.threadId))
        )
          throw new AgentError('The selected grant does not cover this publication.');
        // A new command process must reproduce the exact document for receipt replay.
        let index = 0;
        const body = fromPlainText(text, 'text', () => 'paragraph-' + ++index);
        const fields = { publishingAs, body, visibility: 'published' as const, licence: 'LicenseRef-rezics-terms' };
        const client = context.kernel();
        const post =
          destination.kind === 'thread'
            ? result(await client.threads.post({ ...fields, placeId, title: destination.title }, command(key))).thread
                .firstPost
            : result(
                await client
                  .threads({ id: destination.threadId })
                  .posts.post({ ...fields, parentId: destination.parentId }, command(key)),
              ).post;
        if (
          !('authorId' in post) ||
          post.authorId !== accountId ||
          !('publishedByDelegate' in post) ||
          post.publishedByDelegate !== true ||
          (destination.kind === 'reply' &&
            (post.threadId !== destination.threadId || post.parentId !== destination.parentId))
        )
          throw new AgentError('Could not confirm the published author or destination. Check REZICS before retrying.');
        return { authorId, threadId: post.threadId, postId: post.id, publishedByDelegate: true };
      },
      { access: 'publish', operations: ['publishing_grant.get', 'thread.create', 'post.create'] },
    ),
  ];
}
