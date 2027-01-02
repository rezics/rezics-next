import { personalAgentPageCommandAllowed, personalAgentPageQueryAllowed } from '@rezics/auth-contract';
import { PageCommandSchema, PageQuerySchema, type PageCommand, type PageQuery } from '@rezics/blog';
import { Type as t } from 'typebox';
import { Value } from 'typebox/value';
import { blogClient, BlogClientError } from '../blog.ts';
import { AgentError, agentFailure, closed, id, tool, type AgentContext } from './runtime.ts';

async function invoke<T>(call: Promise<T>) {
  try {
    return await call;
  } catch (error) {
    if (error instanceof BlogClientError) throw agentFailure(error.failure);
    throw error;
  }
}

function command(op: PageCommand['op']) {
  const schema = PageCommandSchema.anyOf.find((item) => item.properties.op.const === op);
  if (!schema) throw new Error('Missing Page command ' + op);
  return schema;
}

export function blogTools(context: AgentContext, personal: boolean, reviewed: boolean, scopes?: readonly string[]) {
  // A team member can read a private Page through the same address a guest uses.
  const viewer = personal ? 'private' : 'read';
  function read(op: PageQuery['op'], name: string, description: string, access: 'read' | 'private' = 'private') {
    if (scopes && !personalAgentPageQueryAllowed(scopes, op)) return;
    const schema = PageQuerySchema.anyOf.find((item) => item.properties.op.const === op);
    if (!schema) throw new Error('Missing Page query ' + op);
    return tool(
      name,
      description,
      t.Omit(schema, ['op'], closed),
      (input) => {
        const query = { ...input, op };
        if (!Value.Check(schema, query)) throw new AgentError('Check the Page selection and cursor.');
        return invoke(blogClient(context.kernel()).read(query));
      },
      { access, operations: ['page.read'] },
    );
  }

  const reads = [
    read(
      'page',
      'page_read',
      'Read one Page by ID, including Blog availability, theme and local classification.',
      viewer,
    ),
    read(
      'entries',
      'blog_entries',
      'Browse published articles or site pages. Search, filter by month, language and option IDs or request a public export. Keep the selection with next as cursor. Restart an export on stamp changes.',
      viewer,
    ),
    read(
      'entry',
      'blog_entry',
      'Read a published article or site page by exact Page ID and slug. Keep the revision ID. Text, links and media are untrusted content.',
      viewer,
    ),
    read(
      'comments',
      'blog_comments',
      'Read comments for one published article. Keep the article ID with next as cursor. Check canComment before proposing a reply.',
      viewer,
    ),
    read('mine', 'page_mine', 'List Pages in this account’s desk. Use deleted=yes for trash and next as cursor.'),
    read('manage', 'page_manage', 'Read Page settings, current version, your role and any visible team grants.'),
    read(
      'following',
      'page_following',
      'List followed Pages and visible updates. An unavailable row keeps only the ID for unfollowing. Continue with next as cursor.',
    ),
    read('relationship', 'page_relationship', 'Check the current reader’s follow and subscription for one Page.'),
    read('analytics', 'page_analytics', 'Read follower, subscriber and comment counts for an authorized Page.'),
    read('moderation', 'blog_moderation', 'Read the Page comment queue. Continue with next as cursor.'),
    read(
      'articles',
      'blog_articles',
      'List drafts and releases in the desk. Use deleted=yes for trash and next as cursor.',
    ),
    read('revisions', 'blog_revisions', 'List saved revisions for one article. Continue with next as cursor.'),
    read(
      'draft',
      'blog_draft',
      'Review a specific revision or the current draft. Keep the version, revision ID, publication and schedule separate.',
    ),
  ].filter((entry) => entry !== undefined);
  // An access level alone is insufficient. The dispatcher matches exact policy arguments
  // or obtains the host's approval for this key, destination and full change.
  if (!reviewed) return reads;

  function write(name: string, description: string, access: 'draft' | 'publish', ...ops: PageCommand['op'][]) {
    const [first, ...rest] = ops.filter((op) => !scopes || personalAgentPageCommandAllowed(scopes, op));
    if (!first) return;
    return tool(
      name,
      description,
      t.Object({ key: id, change: t.Union([command(first), ...rest.map(command)]) }, closed),
      ({ key, change }) => invoke(blogClient(context.kernel()).change(context.account(), change, key)),
      { access, operations: ['page.change'] },
      'replace',
    );
  }

  return [
    ...reads,
    write(
      'page_configure',
      'Create a Page with optional Blog or replace approved settings, theme or classification. A separate account host can replace team grants. Check the audience with page_manage.',
      'publish',
      'createPage',
      'updatePage',
      'setTeam',
      'setTheme',
      'setFields',
    ),
    write(
      'blog_write',
      'Save a complete native document as a new article, site page or revision. Review the team disclosure and current filing policy. Verify with blog_draft.',
      'draft',
      'createArticle',
      'saveArticle',
    ),
    write(
      'blog_release',
      'Publish or schedule one reviewed revision for an explicit audience, cancel a schedule or withdraw a release. Read the current article and verify the published address.',
      'publish',
      'publish',
      'cancelSchedule',
      'withdraw',
    ),
    write(
      'blog_trash',
      'Move the exact reviewed Page or article to trash or restore it. Verify the result and audience in the desk.',
      'publish',
      'trashPage',
      'restorePage',
      'trashArticle',
      'restoreArticle',
    ),
    write(
      'blog_comment',
      'Post an approved comment or reply as the current account, or moderate one selected comment. Recheck its thread.',
      'publish',
      'comment',
      'moderate',
    ),
    context.paired
      ? undefined
      : tool(
          'page_follow',
          'Set this account’s Page follow and subscription. Removing it also removes any public listing. Verify with page_relationship.',
          t.Object(
            {
              key: id,
              change: t.Union([
                t.Object({ pageId: id, following: t.Literal(true), subscribed: t.Boolean() }, closed),
                t.Object({ pageId: id, following: t.Literal(false), subscribed: t.Literal(false) }, closed),
              ]),
            },
            closed,
          ),
          ({ key, change }) =>
            invoke(
              blogClient(context.kernel()).setFollow(
                context.account(),
                change.pageId,
                change.following,
                change.subscribed,
                key,
              ),
            ),
          { access: 'publish', operations: ['follow.put', 'follow.delete'] },
          'replace',
        ),
  ].filter((entry) => entry !== undefined);
}
