import { PlatformClosedError } from '../access/contract/index.ts';
import { routeOf } from '../route/route.ts';
import { classificationWatchAdmission } from './access-port.ts';
import { allowsAnswer, readAnswerPolicy } from './answer-policy.ts';
import {
  classificationGate,
  classificationPolicy,
  classificationRealm,
  READ_CLASSIFICATIONS_ACTION,
} from './classification-evidence.ts';
import { ContentNotFoundError as CommandNotFoundError } from './command-errors.ts';
import type { ContentCommandDependencies } from './commands.ts';
import type { NoticeDisclosureDependencies } from './notice-disclosure.ts';
import {
  ContentNotFoundError as ReadNotFoundError,
  postReadableByAccount,
  readPostMetadata,
  snapshot,
} from './reads.ts';
import source from './discussion-notice-source.sql';

// A policy or a Post can disappear between observations. Leave dependency failures retryable.
function withdrawn(error: unknown) {
  return (
    error instanceof CommandNotFoundError || error instanceof ReadNotFoundError || error instanceof PlatformClosedError
  );
}

export type ChangeSource = {
  kind: 'answer_change' | 'status_change';
  threadId: string;
  sourceId: string;
};

export async function changeSource(deps: ContentCommandDependencies, change: ChangeSource, deadline: number) {
  const { kind, threadId, sourceId } = change;
  const route = routeOf(threadId);
  if (route === null || routeOf(sourceId) !== route) return null;
  const answer = kind === 'answer_change';
  const { value: row } = await snapshot(deps, threadId, { deadline }, (client) =>
    source.run(client, {
      route,
      thread_id: threadId,
      answer,
      selection_id: sourceId,
    }),
  );
  if (!row) return null;
  return {
    placeId: row.publication_place_id,
    boardId: row.board_id,
    question: row.question,
    openingId: row.opening_id,
    postId: answer && row.accepted_answer_post_id ? row.accepted_answer_post_id : row.opening_id,
    revisionId: answer ? row.accepted_answer_revision_id : null,
    authorId: answer ? row.answer_author : null,
    statusSinceRevision: row.status_since_revision,
    choiceId: row.status_choice_id,
    choices: row.classification_choices,
  };
}

type CurrentChange = NonNullable<Awaited<ReturnType<typeof changeSource>>>;

async function presentation(
  deps: ContentCommandDependencies,
  kind: ChangeSource['kind'],
  current: CurrentChange,
  deadline: number,
) {
  if (kind === 'answer_change') {
    const policy = await readAnswerPolicy(deps, current, deadline);
    if (!allowsAnswer(policy.mode, current.question)) return null;
    return { summary: current.revisionId ? 'accepted an answer' : 'cleared the accepted answer', status: null };
  }
  const realm = classificationRealm(current.placeId);
  const { value } = await snapshot(deps, realm.id, { deadline }, (client) => classificationPolicy(client, realm));
  if (
    value.boardId !== current.boardId ||
    value.statusSinceRevision === null ||
    value.statusSinceRevision !== current.statusSinceRevision
  )
    return null;
  const field = value.fields.find((item) => item.status);
  if (!field) return null;
  const assigned = field.options.filter((option) => current.choices.includes(option.id));
  if (current.choiceId === null)
    return assigned.length ? null : { summary: 'cleared the discussion status', status: null };
  const option = assigned[0];
  if (assigned.length !== 1 || !option?.label || option.id !== current.choiceId) return null;
  return { summary: 'changed the discussion status', status: option.label };
}

/** Check the opening as well as the exact selected revision, even when the reply has no parent. */
export async function changeReadable(
  deps: ContentCommandDependencies,
  change: ChangeSource,
  initial: CurrentChange,
  recipientId: string,
  deadline: number,
) {
  const { threadId, kind } = change;
  try {
    if (!(await postReadableByAccount(deps, recipientId, threadId, initial.openingId, { deadline }))) return false;
    if (initial.revisionId) {
      if (!(await postReadableByAccount(deps, recipientId, threadId, initial.postId, { deadline }))) return false;
      if (!(await postReadableByAccount(deps, recipientId, threadId, initial.postId, { deadline }, initial.revisionId)))
        return false;
    }
    if (
      kind === 'status_change' &&
      !(await classificationWatchAdmission(recipientId, deps.pool, deps.clock(), deadline))
    )
      return false;
    const current = await changeSource(deps, change, deadline);
    if (
      !current ||
      current.postId !== initial.postId ||
      current.revisionId !== initial.revisionId ||
      current.authorId !== initial.authorId ||
      current.openingId !== initial.openingId
    )
      return false;
    return !!(await presentation(deps, kind, current, deadline));
  } catch (error) {
    if (withdrawn(error)) return false;
    throw error;
  }
}

/** Inbox still applies current head and ancestry disclosure to the target in both rounds. */
export async function discloseChange(deps: NoticeDisclosureDependencies, change: ChangeSource, postId: string) {
  const { actor, deadline } = deps;
  const { threadId, kind } = change;
  try {
    const current = await changeSource(deps, change, deadline);
    if (!current || current.postId !== postId) return null;
    if (kind === 'status_change') await classificationGate(deps, actor, deadline, READ_CLASSIFICATIONS_ACTION);
    if (current.revisionId) {
      const opening = await readPostMetadata(deps, threadId, current.openingId, { actor, deadline });
      if (opening.value?.documentKind !== 'opening') return null;
      const reply = await readPostMetadata(deps, threadId, postId, { actor, deadline }, current.revisionId);
      if (reply.value?.documentKind !== 'reply') return null;
    }
    const result = await presentation(deps, kind, current, deadline);
    return result && { ...result, revisionId: current.revisionId };
  } catch (error) {
    if (withdrawn(error)) return null;
    throw error;
  }
}
