import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { checkDocument, documentTextOutsideSpoilers, fromPlainText } from '@rezics/document';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import type { ReadingPageResponse } from '../index.ts';
import { realmHome } from './community-club.ts';
import { alternatives, invalid, requireOperations, resourceId, revision } from './community-common.ts';
import { locatePost, textWindow } from './community-reading.ts';
import { AgentError, closed, command, id, result, tool, type AgentContext } from './runtime.ts';

const licence = 'LicenseRef-rezics-terms';
const classification = t.Object(
  { policyRevision: revision, choices: t.Array(id, { maxItems: 32, uniqueItems: true }) },
  closed,
);
const draft = t.Object(
  {
    placeId: resourceId,
    text: t.String({ minLength: 1, maxLength: 16_384, pattern: '\\S' }),
    destination: t.Union([
      t.Object(
        {
          kind: t.Literal('thread'),
          title: t.String({ minLength: 1, maxLength: 1024, pattern: '\\S' }),
          subjectId: t.Optional(resourceId),
          subjectIds: t.Optional(t.Array(resourceId, { maxItems: 128, uniqueItems: true })),
          question: t.Optional(t.Literal(true)),
          classification: t.Optional(classification),
        },
        closed,
      ),
      t.Object({ kind: t.Literal('reply'), threadId: resourceId, parentId: resourceId, parentRevisionId: id }, closed),
    ]),
  },
  closed,
);
const audience = t.Object(
  {
    visibility: t.Union([t.Literal('public'), t.Literal('protected')]),
    headRevisionId: t.Union([id, t.Null()]),
  },
  closed,
);

const securityRevision = t.String({ pattern: '^[1-9][0-9]*$', maxLength: 20 });
const replyTarget = t.Object(
  {
    boardId: id,
    openingRevisionId: id,
    boardSecurityRevision: securityRevision,
    threadSecurityRevision: securityRevision,
    parentSecurityRevision: securityRevision,
  },
  closed,
);

export const publicationChange = t.Object(
  {
    kind: t.Literal('publish'),
    authorId: id,
    licence: t.Literal(licence),
    draft,
    audience,
    visibility: t.Union([t.Literal('published'), t.Literal('protected')]),
    thread: t.Optional(replyTarget),
  },
  closed,
);
type Publication = Static<typeof publicationChange>;

const rulesPosition = t.Object({ headRevisionId: id, revisionId: id, offset: t.Integer({ minimum: 0 }) }, closed);

async function place(context: AgentContext, placeId: string, position?: Static<typeof rulesPosition>) {
  if (placeId === PAGE_GLOBAL_CONTEXT) {
    if (position) throw new AgentError('A Realm rules position requires the same Realm.');
    return { title: 'Global', audience: { visibility: 'public' as const, headRevisionId: null }, rules: null };
  }
  const { realm, viewer, presentation } = await realmHome(context, placeId);
  if (viewer.participation !== 'allowed') throw new AgentError('Participation is unavailable in this Realm.');
  const { visibility, headRevisionId, title } = realm;
  const rules = presentation.rules;
  if (
    rules.state === 'unavailable' ||
    (position &&
      (position.headRevisionId !== headRevisionId ||
        rules.state !== 'available' ||
        position.revisionId !== rules.value.revisionId))
  )
    throw new AgentError('Refresh the current Realm rules before posting.');
  if (rules.state === 'available') {
    const { postId, revisionId, body } = rules.value;
    if (
      postId !== realm.presentation.rules?.postId ||
      revisionId !== realm.presentation.rules?.revisionId ||
      !checkDocument(body)
    )
      throw invalid();
    return {
      title,
      audience: { visibility, headRevisionId },
      rules: {
        postId,
        revisionId,
        ...textWindow(documentTextOutsideSpoilers(body).join('\n'), 4096, position?.offset),
      },
    };
  }
  return { title, audience: { visibility, headRevisionId }, rules: null };
}

async function postingForm(context: AgentContext, realmId: string) {
  if (realmId === PAGE_GLOBAL_CONTEXT) return null;
  const page = result(await context.kernel().realms({ realmId }).discussionForm.get());
  if (
    page.realmId !== realmId ||
    page.coverage !== 'current' ||
    page.thread !== null ||
    page.nextCursor !== null ||
    page.discussions.length ||
    page.fields.length > 8 ||
    page.fields.reduce((n, field) => n + field.options.length, 0) > 64 ||
    page.subjects.length > 64 ||
    !Value.Check(revision, page.policyRevision)
  )
    throw invalid();
  const { policyRevision, canManage, fields, subjects } = page;
  return { policyRevision, canManage, fields, subjects };
}

function reviewChoices(form: Awaited<ReturnType<typeof postingForm>>, selection?: Static<typeof classification>) {
  if (!form && !selection) return;
  if (!form || !selection || form.policyRevision !== selection.policyRevision)
    throw new AgentError('Use the current Realm policy and exact choices from discussion_destination.');
  const chosen = new Set(selection.choices);
  const paths = new Set<string>();
  const selected = [];
  for (const field of form.fields) {
    const direct = field.options.filter((item) => chosen.has(item.id));
    if (
      (field.required && !direct.length) ||
      direct.length > field.maximum ||
      (direct.length && field.source !== 'assignment')
    )
      throw new AgentError('Check required fields and the allowed direct selections.');
    const options = new Map(field.options.map((option) => [option.id, option]));
    for (const choice of direct) {
      const labels: string[] = [];
      let item = options.get(choice.id);
      while (item) {
        const name = item.label ?? form.subjects.find((subject) => subject.id === item?.subjectId)?.name;
        if (!name || labels.length >= options.size || (item.managerOnly && !form.canManage))
          throw new AgentError('Review the selected Realm options and permissions.');
        labels.unshift(name);
        paths.add(item.id);
        if (!item.parentId) break;
        item = options.get(item.parentId);
        if (!item) throw invalid();
      }
      selected.push({ field: field.name, choiceId: choice.id, labels });
    }
  }
  if (
    selected.length !== chosen.size ||
    (!form.canManage &&
      form.fields.some((field) =>
        field.options.some((option) => paths.has(option.id) && option.restrictedWith?.every((key) => paths.has(key))),
      ))
  )
    throw new AgentError('These choices are unavailable for the current author.');
  return selected;
}

function plainBody(text: string) {
  if (!text.isWellFormed() || text.includes('\0')) throw new AgentError('Check the proposed plain text.');
  let index = 0;
  return fromPlainText(text, 'text', () => 'paragraph-' + ++index);
}

async function prepare(context: AgentContext, draft: Publication['draft']) {
  const { placeId, destination, text } = draft;
  const authorId = context.account();
  plainBody(text);
  if (placeId !== PAGE_GLOBAL_CONTEXT) {
    requireOperations(context, 'realm.home');
    if (destination.kind === 'thread') requireOperations(context, 'realm.discussion_form');
  }
  if (destination.kind === 'reply') requireOperations(context, ...replyReads);
  const { audience, title, rules } = await place(context, placeId);
  const change: Publication = { kind: 'publish', authorId, licence, draft, audience, visibility: 'published' };
  if (destination.kind === 'thread') {
    const { question, subjectId, subjectIds = [] } = destination;
    if (
      (question && !subjectId) ||
      (subjectId && !subjectIds.includes(subjectId) && subjectIds.length === 128) ||
      !destination.title.isWellFormed() ||
      destination.title.includes('\0')
    )
      throw new AgentError('Check the title and linked Subjects. A question requires one primary Subject.');
    const choices = reviewChoices(await postingForm(context, placeId), destination.classification);
    return { change, title, rules, choices };
  }
  const { threadId, parentId, parentRevisionId } = destination;
  const { page, post } = await locatePost(context, authorId, threadId, parentId, parentRevisionId);
  const { thread, actions, currentness } = page;
  if (
    thread.kind !== 'discussion' ||
    thread.placeId !== placeId ||
    thread.firstPost.availability !== 'available' ||
    currentness.actions !== 'current' ||
    actions.state !== 'current' ||
    actions.reply.state !== 'available'
  )
    throw new AgentError('Check the selected discussion, parent and current reply permission.');
  change.thread = {
    boardId: thread.boardId,
    openingRevisionId: thread.firstPost.revisionId,
    boardSecurityRevision: page.target.boardSecurityRevision,
    threadSecurityRevision: thread.securityRevision,
    parentSecurityRevision: post.securityRevision,
  };
  if (!Value.Check(replyTarget, change.thread)) throw invalid();
  if (
    thread.visibility === 'protected' ||
    thread.firstPost.visibility === 'protected' ||
    post.visibility === 'protected'
  )
    change.visibility = 'protected';
  return {
    change,
    title,
    rules,
    threadTitle: thread.title,
    slowMode: page.slowMode,
    parent: { authorId: post.authorId, ...textWindow(documentTextOutsideSpoilers(post.body).join('\n'), 480) },
  };
}

const replyReads = ['post.locate', 'thread.reading_page'];

export function publicationTools(context: AgentContext) {
  return [
    tool(
      'discussion_destination',
      'Inspect the place, rules and opening form as yourself. Use Global by default or choose a Realm. Set reply for rules only. Continue longer rules with the same headRevisionId, revisionId and nextOffset as offset.',
      t.Object(
        { placeId: t.Optional(id), reply: t.Optional(t.Literal(true)), rulesPosition: t.Optional(rulesPosition) },
        closed,
      ),
      async ({ placeId = PAGE_GLOBAL_CONTEXT, reply, rulesPosition }) => {
        const opening = !reply && !rulesPosition;
        if (placeId !== PAGE_GLOBAL_CONTEXT) {
          requireOperations(context, 'realm.home');
          if (opening) requireOperations(context, 'realm.discussion_form');
        }
        return {
          placeId,
          authorId: context.account(),
          ...(await place(context, placeId, rulesPosition)),
          ...(opening && { form: await postingForm(context, placeId) }),
        };
      },
      alternatives('private', ['realm.home', 'realm.discussion_form']),
    ),
    tool(
      'discussion_prepare',
      'Preview your own plain-text discussion or reply without publishing. Review the exact author, audience, parent revision, text, terms and classifications with the person. Supply the returned change to the trusted host for approval.',
      t.Object({ draft }, closed),
      ({ draft }) => prepare(context, draft),
      alternatives('private', ['realm.home', 'realm.discussion_form', ...replyReads]),
    ),
  ];
}

const unexpected = () =>
  new AgentError('Could not confirm this publication. Check REZICS before retrying.', {
    code: 'unexpected_receipt',
    next: 'reconcile',
  });

export function publishOwn(context: AgentContext, approved: Publication, key: string, checkApproval: () => void) {
  if (approved.authorId !== context.account()) throw new AgentError('Check the selected author.');
  const { draft, authorId, visibility } = approved;
  const { destination, placeId } = draft;
  const operations = placeId === PAGE_GLOBAL_CONTEXT ? [] : ['realm.home'];
  if (destination.kind === 'reply') operations.push(...replyReads, 'post.create');
  else {
    if (placeId !== PAGE_GLOBAL_CONTEXT) operations.push('realm.discussion_form');
    operations.push('thread.create');
  }
  return tool(
    'discussion_publish_own',
    'Publish only the exact discussion or reply selected in the trusted host. Changed audience, rules, permission or parent requires a new review. Keep the original selection for uncertain results.',
    t.Object({ change: publicationChange }, closed),
    async ({ change }) => {
      if (!Value.Equal(change, approved)) throw new AgentError('Use the exact publication selected by the host.');
      checkApproval();
      const current = await prepare(context, draft);
      if (!Value.Equal(current.change, approved)) throw new AgentError('The destination changed. Review it again.');
      checkApproval();
      const fields = { body: plainBody(draft.text), visibility, licence };
      // Keep the approved versions in the command across the gap after the final read.
      const precondition = { authorId, realmHeadRevisionId: approved.audience.headRevisionId };
      const client = context.kernel();
      let post: ReadingPageResponse['thread']['firstPost'];
      if (destination.kind === 'thread') {
        const { kind, ...opening } = destination;
        const { thread } = result(
          await client.threads.post({ ...fields, placeId, ...opening, precondition }, command(key)),
        );
        if (
          thread.kind !== 'discussion' ||
          thread.placeId !== placeId ||
          thread.title !== destination.title ||
          thread.question !== destination.question ||
          thread.visibility !== visibility ||
          thread.authorId !== authorId ||
          thread.publishedByDelegate ||
          thread.id !== thread.firstPost.threadId ||
          thread.firstPost.parentId !== null
        )
          throw unexpected();
        post = thread.firstPost;
      } else {
        const { boardId, ...versions } = approved.thread!;
        const { threadId, parentId, parentRevisionId } = destination;
        post = result(
          await client.threads({ id: threadId }).posts.post(
            {
              ...fields,
              boardId,
              parentId,
              precondition: { ...precondition, placeId, parentRevisionId, ...versions },
            },
            command(key),
          ),
        ).post;
        if (
          post.threadId !== threadId ||
          post.parentId !== parentId ||
          !('boardId' in post) ||
          post.boardId !== boardId
        )
          throw unexpected();
      }
      if (
        post.availability !== 'available' ||
        post.authorId !== authorId ||
        post.publishedByDelegate ||
        post.licence !== licence ||
        post.visibility !== visibility ||
        !post.id ||
        !post.revisionId ||
        !Value.Equal(post.body, fields.body)
      )
        throw unexpected();
      return { authorId, placeId, visibility, threadId: post.threadId, postId: post.id, revisionId: post.revisionId };
    },
    { access: 'publish', operations },
  );
}
