import { nativeQueryValues } from '../database/native-source-query.ts';
import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import { Value } from 'typebox/value';
import { GrantDeniedError } from '../access/contract/index.ts';
import {
  noEffect,
  principalCommandIdentity,
  runCommand,
  type CommandAttempt,
  type CommandAuthorization,
} from '../command/command.ts';
import { realmGovernanceAuthorization } from '../community/realm-governance.ts';
import { realmParticipationAnchor } from '../community/participation.ts';
import { jsonArrayParameter } from '../database/json.ts';
import { partitionReadClient } from '../database/read-snapshot.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccountActor, Actor } from '../request/access.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import { accessCommandAuthorization } from './access-port.ts';
import { ContentNotFoundError } from './command-errors.ts';
import type { RequestContext } from './model.ts';
import {
  CLASSIFY_THREAD_ACTION,
  classificationGate,
  classificationPolicy,
  classificationRealm,
  prepareClassificationRealm,
  prepareClassificationTargets,
  type ClassificationDependencies,
} from './classification-evidence.ts';
import { classificationEvent } from './classification-publication.ts';
import { currentOpening } from './classification-reader.ts';
import { snapshot } from './reads.ts';
import {
  bindFields,
  checkClassificationChange,
  classificationLineage,
  currentChoices,
  selectedSubjects,
  subjectTargets,
  validateFields,
} from './discussion-classification.ts';
import { classificationSchemas, type AssignmentInput, type FieldsInput } from './classification-schemas.ts';
import configure from './classification-configure.sql';
import source from './classification-source.sql';
import assign from './classification-update.sql';

function options(
  deps: ClassificationDependencies,
  actor: AccountActor,
  route: number,
  kind: string,
  body: unknown,
  context: RequestContext,
) {
  const principal = principalCommandIdentity(actor);
  return {
    ...principal,
    partition: partitionOf(route),
    deadline: context.deadline,
    clock: deps.clock,
    receipt: {
      kind,
      key: context.idempotencyKey,
      digest: createHash('sha256')
        .update(canonicalize([principal, kind, body])!)
        .digest(),
    },
  };
}

function conflict(): never {
  throw new ProblemError('conflict');
}

export async function setDiscussionFields(
  deps: ClassificationDependencies,
  actor: Actor,
  realmId: string,
  input: FieldsInput,
  context: RequestContext,
) {
  if (actor.kind !== 'account') throw new GrantDeniedError();
  const realm = classificationRealm(realmId);
  const body = structuredClone(input);
  const fields = validateFields(body.fields);
  const { deadline } = context;
  const authority = realmGovernanceAuthorization(
    await accessCommandAuthorization(
      deps.access,
      actor,
      'realm:manage',
      realm,
      { pool: deps.pool, deadline },
      () => new GrantDeniedError(),
    ),
    realm,
  );
  const prepare = async (attempt: CommandAttempt) => {
    await classificationGate(deps, actor, deadline, 'realm:manage');
    const proof = await authority.prepare!(attempt);
    const access = await prepareClassificationRealm(deps, realm, { actor, deadline }, attempt);
    const verify = await prepareClassificationTargets(deps, actor, subjectTargets(fields), deadline, attempt);
    return { proof, access, verify };
  };
  const authorization: CommandAuthorization = {
    ...authority,
    prepare,
    async authorize(tx, attempt, evidence) {
      const { proof, access, verify } = evidence as Awaited<ReturnType<typeof prepare>>;
      const mode = await authority.authorize(tx, attempt, proof);
      if (!(await access(tx)).canManage) throw new GrantDeniedError();
      await verify(tx);
      return mode;
    },
  };
  return runCommand(
    deps.pool,
    {
      ...options(deps, actor, realm.route, 'content.discussion.fields', { realmId, ...body }, context),
      authorization,
    },
    async (tx) => {
      const previous = await classificationPolicy(tx, realm);
      if (previous.revision !== body.policyRevision) conflict();
      const next = bindFields(previous.fields, fields);
      if (canonicalize(previous.fields) === canonicalize(next)) return noEffect({ revision: previous.revision });
      // A retained field ID can be designated more than once. Only uninterrupted designation
      // keeps the same start revision, including through renames and unrelated policy edits.
      const revision = previous.revision + 1;
      const status = next.find((field) => field.status);
      const statusSinceRevision = !status
        ? null
        : status.id === previous.fields.find((field) => field.status)?.id
          ? previous.statusSinceRevision
          : revision;
      const updated = await tx.query(
        configure.sql,
        nativeQueryValues(configure, {
          route: realm.route,
          realm_id: realmId,
          expected: body.policyRevision,
          fields: jsonArrayParameter(next),
          status_since_revision: statusSinceRevision,
        }),
      );
      if (updated.rowCount !== 1) conflict();
      return {
        value: { revision },
        events: [
          {
            type: 'com.rezics.content.discussion.fields.changed.v1',
            subject: realmId,
            data: { realmId, actorId: actor.accountId, revision },
          },
        ],
      };
    },
  );
}

export async function classifyDiscussion(
  deps: ClassificationDependencies,
  actor: Actor,
  realmId: string,
  threadId: string,
  input: AssignmentInput,
  context: RequestContext,
) {
  if (actor.kind !== 'account') throw new GrantDeniedError();
  const { deadline } = context;
  const realm = classificationRealm(realmId);
  const route = routeOf(threadId);
  if (route === null) throw new ContentNotFoundError();
  if (!Value.Check(classificationSchemas().DiscussionAssignmentInput, input)) throw new ProblemError('invalid_request');
  const body = structuredClone(input);
  // Bind the acting capacity into the receipt. Losing a grant cannot turn an earlier
  // management or delegated write into an author replay.
  const asManager = body.filingAs === 'manager';
  const authority = await accessCommandAuthorization(
    deps.access,
    actor,
    asManager ? 'realm:manage' : 'realm:participate',
    asManager ? realm : realmParticipationAnchor(realm).resource,
    { pool: deps.pool, deadline },
    () => new GrantDeniedError(),
  );
  const prepare = async (attempt: CommandAttempt) => {
    await classificationGate(deps, actor, deadline, CLASSIFY_THREAD_ACTION);
    const proof = await authority.prepare!(attempt);
    const access = await prepareClassificationRealm(
      deps,
      realm,
      { actor, deadline, checkDelegation: body.filingAs === 'delegate' },
      attempt,
    );
    const readContext = { actor, deadline };
    const { value: policy } = await snapshot(deps, realmId, readContext, (client) =>
      classificationPolicy(client, realm),
    );
    const observed = await currentOpening(deps, readContext, realmId, policy.boardId, threadId);
    if (!observed) throw new ContentNotFoundError();
    // A full replacement also removes every omitted choice. A partial read cannot authorize
    // dropping an undisclosed choice or a child of an undisclosed Subject.
    const before = currentChoices(
      policy.fields,
      observed.assignment.classification_choices.filter((id): id is string => id !== null),
      observed.assignment.classification_opening,
      observed.opening.revisionId,
      observed.opening.subjectIds,
    );
    const verify = await prepareClassificationTargets(
      deps,
      actor,
      selectedSubjects(policy.fields, [...before, ...body.choices]),
      deadline,
      attempt,
    );
    return {
      proof,
      access,
      verify,
      opening: observed.opening,
      revision: observed.assignment.classification_revision,
      policy,
    };
  };
  const authorization: CommandAuthorization = {
    ...authority,
    prepare,
    async authorize(tx, attempt, evidence) {
      const { proof, access, verify, opening, revision, policy } = evidence as Awaited<ReturnType<typeof prepare>>;
      const home = await partitionReadClient(tx, partitionOf(realm.route));
      const mode = await authority.authorize(home, attempt, proof);
      const { canManage, canFileForOthers } = await access(home);
      if ((asManager && !canManage) || (body.filingAs === 'delegate' && !canFileForOthers))
        throw new GrantDeniedError();
      const current = await classificationPolicy(home, realm);
      if (current.boardId !== policy.boardId || current.revision !== policy.revision) conflict();
      const row = await source.run(tx, { route, thread_id: threadId, term: '', headline: '' });
      if (
        !row ||
        row.board_id !== policy.boardId ||
        row.publication_place_id !== realmId ||
        row.first_post_id !== opening.id
      )
        throw new ContentNotFoundError();
      if (body.filingAs === 'author' && row.author_account_id !== actor.accountId) throw new GrantDeniedError();
      if (row.classification_revision !== revision || row.head_revision_id !== opening.revisionId) conflict();
      await verify(tx);
      return mode;
    },
  };
  return runCommand(
    deps.pool,
    {
      ...options(deps, actor, route, 'content.discussion.classify', { realmId, threadId, ...body }, context),
      authorization,
    },
    async (tx) => {
      const { fields, boardId, revision: policyRevision, statusSinceRevision } = await classificationPolicy(tx, realm);
      const row = await source.run(tx, { route, thread_id: threadId, term: '', headline: '' });
      if (!row || !row.first_post_id || !row.head_revision_id || !row.created_at) throw new ContentNotFoundError();
      if (
        policyRevision !== body.policyRevision ||
        row.classification_revision !== body.revision ||
        row.head_revision_id !== body.openingRevisionId
      )
        conflict();
      const references = row.subject_ids.filter((id): id is string => id !== null);
      const before = currentChoices(
        fields,
        row.classification_choices.filter((id): id is string => id !== null),
        row.classification_opening,
        row.head_revision_id,
        references,
      );
      checkClassificationChange(fields, before, body.choices, asManager, references);
      const choices = fields.flatMap((field) =>
        field.options.flatMap((option) => (body.choices.includes(option.id) ? [option.id] : [])),
      );
      const value = { boardId, threadId, createdAt: row.created_at, choices };
      if (choices.length === before.length && choices.every((id) => before.includes(id)))
        return noEffect({ ...value, revision: body.revision, changed: false });
      const approvalFields = fields.filter((field) => field.source === 'approval');
      const approvals = approvalFields.flatMap((field) =>
        field.options.filter((option) => choices.includes(option.id)).map((option) => option.id),
      );
      const status = fields.find((field) => field.status);
      const statusChanged = status?.options.some(({ id }) => before.includes(id) !== choices.includes(id));
      const selectionId = statusChanged ? newId(route) : null;
      const updated = await tx.query(
        assign.sql,
        nativeQueryValues(assign, {
          route,
          thread_id: threadId,
          board_id: boardId,
          realm_id: realmId,
          opening_id: row.first_post_id,
          opening_revision: body.openingRevisionId,
          choices,
          expected: body.revision,
          status_selection: selectionId,
          status_since_revision: statusSinceRevision,
          status_choice: status?.options.find(({ id }) => choices.includes(id))?.id ?? null,
          approval_lineage: classificationLineage(approvalFields, approvals),
          approval_choices: approvals,
          approved_revision: approvals.length ? body.openingRevisionId : null,
        }),
      );
      if (updated.rowCount !== 1) conflict();
      const revision = body.revision + 1;
      return {
        value: { ...value, revision, changed: true },
        events: [
          classificationEvent(
            { threadId, itemId: row.first_post_id, revisionId: row.head_revision_id },
            realmId,
            actor.accountId,
            policyRevision,
            revision,
            before,
            choices,
          ),
          ...(selectionId
            ? [
                {
                  type: 'com.rezics.content.thread.status.changed.v1',
                  subject: threadId,
                  data: { actorId: actor.accountId, selectionId },
                },
              ]
            : []),
        ],
      };
    },
  );
}
