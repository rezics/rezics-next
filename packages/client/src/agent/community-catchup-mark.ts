import { documentTextOutsideSpoilers } from '@rezics/document';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { edge, readStored, stored, type Stored } from './community-catchup-state.ts';
import { invalid, requireNoContent, requireOperations } from './community-common.ts';
import { locatePost, readThread, textWindow } from './community-reading.ts';
import { confirmed, readBack } from './library-requests.ts';
import { AgentError, closed, command, id, tool, type AgentContext } from './runtime.ts';
import { requireReview, reviewHash, reviewSha256 } from './subject-review.ts';

const target = { postId: id, revisionId: id };
const save = t.Object({ kind: t.Literal('saved'), ...target }, closed);
const track = t.Object({ kind: t.Literal('tracked'), ...target, edge }, closed);
const clear = t.Object({ kind: t.Union([t.Literal('saved'), t.Literal('tracked')]), clear: t.Literal(true) }, closed);
const proposal = t.Object({ threadId: id, change: t.Union([save, track, clear]) }, closed);
const basis = { threadId: id, previous: stored, reviewSha256 };
const replaceInput = t.Object(
  { review: t.Object({ ...basis, change: t.Union([save, track]) }, closed), ...confirmed },
  closed,
);
const clearInput = t.Object({ review: t.Object({ ...basis, change: clear }, closed), ...confirmed }, closed);
type Proposal = Static<typeof proposal>;
type Change = Proposal['change'];
type Input = Static<typeof replaceInput> | Static<typeof clearInput>;

function matches(value: Stored, change: Change) {
  if ('clear' in change) return value.state === 'none';
  if (change.kind === 'saved') return value.state === 'saved' && value.postId === change.postId;
  return value.state === 'marked' && value.mark.postId === change.postId && value.mark.edge === change.edge;
}

const writes = { saved: 'thread.set_reading_position', tracked: 'thread.set_read_frontier' };
const reads = ['thread.reading_page', 'thread.reading_position', 'thread.read_frontier'];
const security = t.String({ pattern: '^[1-9][0-9]*$', maxLength: 20 });

// A location and a prior shelf entry grant no access. Reopen the target in the selected account
// and bind the discussion, current opening and exact Post revision to the review.
async function source(context: AgentContext, { threadId, change }: Proposal) {
  const account = context.account();
  const location =
    'clear' in change
      ? { page: await readThread(context, account, threadId), post: null }
      : await locatePost(context, account, threadId, change.postId, change.revisionId);
  const { page, post } = location;
  const { thread } = page;
  if (
    thread.firstPost.availability !== 'available' ||
    !Value.Check(id, thread.firstPost.revisionId) ||
    !Value.Check(id, thread.placeId) ||
    !Value.Check(id, thread.boardId) ||
    !Value.Check(security, page.target.boardSecurityRevision) ||
    !Value.Check(security, thread.securityRevision) ||
    (post && !Value.Check(security, post.securityRevision))
  )
    throw invalid();
  return {
    title: thread.title ?? null,
    placeId: thread.placeId,
    boardId: thread.boardId,
    openingRevisionId: thread.firstPost.revisionId,
    boardSecurityRevision: page.target.boardSecurityRevision,
    threadSecurityRevision: thread.securityRevision,
    visibility: thread.visibility,
    selected: post
      ? {
          postId: post.id,
          revisionId: post.revisionId,
          securityRevision: post.securityRevision,
          visibility: post.visibility,
          ...textWindow(documentTextOutsideSpoilers(post.body).join('\n'), 320),
        }
      : null,
  };
}

async function preview(context: AgentContext, input: Proposal) {
  const { threadId, change } = structuredClone(input);
  const discussion = await source(context, { threadId, change });
  const previous = await readStored(context, threadId, change.kind);
  if (matches(previous, change)) return { threadId, state: 'already_current', previous };
  const selection = { threadId, change, previous };
  return {
    state: 'ready',
    discussion,
    tool: 'clear' in change ? 'discussion_clear_mark' : 'discussion_mark',
    review: { ...selection, reviewSha256: reviewHash(context, writes[change.kind], { ...selection, discussion }) },
  };
}

async function apply(context: AgentContext, input: Input) {
  const { review, key } = structuredClone(input);
  const { threadId, change, previous, reviewSha256 } = review;
  const operation = writes[change.kind];
  requireOperations(context, operation);
  const discussion = await source(context, review);
  requireReview(context, operation, { threadId, change, previous, discussion }, reviewSha256);
  const read = () => readStored(context, threadId, change.kind);
  const current = await read();
  // Resolve a lost reply without claiming credit or writing the same state over a newer observation.
  if (matches(current, change)) return { threadId, state: 'already_current', current };
  if (!Value.Equal(previous, current))
    throw new AgentError('This reading mark moved. Review the current position before changing it.', {
      code: 'review_changed',
      next: 'review_state',
    });

  const route = context.kernel().threads({ id: threadId });
  if (change.kind === 'saved') {
    // This native slot has no version guard. Check immediately before the PUT and verify the result.
    const postId = 'clear' in change ? null : change.postId;
    requireNoContent(await route['reading-position'].put({ postId }, command(key)));
  } else {
    const expectedVersion = 'version' in current ? current.version : null;
    const mark = 'clear' in change ? null : { postId: change.postId, edge: change.edge };
    requireNoContent(await route['read-frontier'].put({ expectedVersion, mark }, command(key)));
  }
  return readBack({ threadId, change, acknowledged: true }, read, (value) => matches(value, change));
}

export function forumMarkTools(context: AgentContext) {
  return [
    tool(
      'discussion_mark_preview',
      'Review one private saved position or tracked boundary. Give a Post and revision. From starts unread there, through starts after it. Use clear:true alone with kind to review removal to Trash. Makes no change.',
      proposal,
      (input) => preview(context, input),
      { access: 'private', operations: [...reads, 'post.locate'] },
    ),
    tool(
      'discussion_mark',
      'Apply one person-approved review to save a position or set the unread boundary. A saved position replaces that slot without a server version guard. Reuse the exact review and key after a lost response.',
      replaceInput,
      (input) => apply(context, input),
      { access: 'draft', operations: [...reads, 'post.locate', ...Object.values(writes)] },
      'replace',
    ),
    tool(
      'discussion_clear_mark',
      'Move only the reviewed saved position or unread boundary to Trash after explicit approval. A saved position has no server version guard. Other marks and notices stay unchanged.',
      clearInput,
      (input) => apply(context, input),
      { access: 'discard', operations: [...reads, ...Object.values(writes)] },
      'replace',
    ),
  ];
}
