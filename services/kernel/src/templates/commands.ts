import type {
  TemplateCommand,
  TemplateDraft,
  TemplateResult,
  TemplateVisibility,
} from '@rezics/document/template-library';
import { templateKind } from '@rezics/document/templates';
import { authoritativeTimeValue, runCommand, type CommandAuthorization } from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import { jsonObjectParameter } from '../database/json.ts';
import { nativeQueryValues, nativeSourceQuery } from '../database/native-source-query.ts';
import type { AccessClient, AccountActor } from '../request/access.ts';
import { newId, partitionOf } from '../route/route.ts';
import { getHead, getRevision, home, readTemplate } from './reads.ts';
import {
  accessFor,
  activeOwners,
  conflict,
  denied,
  forbidden,
  instantiate,
  invalid,
  prepareRealm,
  requireMode,
  requireRoute,
  validateDefinition,
  validatedDraft,
  type Config,
  type Head,
} from './policy.ts';
import create from './create.sql';
import append from './append.sql';
import advance from './advance.sql';
import participation from './participation.sql';

async function appendRevision(
  db: AccessClient,
  id: string,
  revision: number,
  author: string,
  draft: TemplateDraft,
  at: string,
) {
  const { title, description, tags, subjectIds, language, definition } = draft;
  await nativeSourceQuery(db, append, {
    route: requireRoute(id),
    id,
    revision,
    author_id: author,
    title,
    description,
    tags,
    subject_ids: subjectIds,
    language,
    kind: templateKind(definition),
    format_version: definition.format,
    definition: jsonObjectParameter(definition),
    at,
  });
}

type Advance = Pick<Head, 'latest' | 'published' | 'visibility' | 'retired'>;
export function nextHead(head: Head, command: Extract<TemplateCommand, { version: number }>): Advance {
  if (command.version !== head.version || head.retired !== (command.action === 'restore')) throw conflict();
  const next = { latest: head.latest, published: head.published, visibility: head.visibility, retired: head.retired };
  switch (command.action) {
    case 'edit':
      next.latest++;
      break;
    case 'publish':
      if (
        command.revision > head.latest ||
        (command.visibility !== 'private' && !!head.realm_id !== (command.visibility === 'realm'))
      )
        throw invalid();
      next.published = command.revision;
      next.visibility = command.visibility;
      break;
    case 'retire':
      next.retired = true;
      break;
    case 'restore':
      // Restoration is private. Only a separate publication can put it back into discovery.
      next.retired = false;
      next.visibility = 'private';
      break;
  }
  return next;
}

export function forkAllowed(visibility: TemplateVisibility, home: string | null, target: string | null) {
  return visibility === 'public' || home === target;
}
const event = (id: string, personal = false) => ({
  type: personal ? 'com.rezics.template.participated.v1' : 'com.rezics.template.changed.v1',
  subject: id,
  data: { templateId: id },
});

export async function writeTemplate(
  config: Config,
  actor: AccountActor,
  authorization: CommandAuthorization,
  deadline: number,
  key: string,
  input: TemplateCommand,
) {
  requireMode(true);
  if (
    !actor.scopes.includes('template:read') ||
    authorization.resource.id !== actor.accountId ||
    authorization.action !== 'template:write'
  )
    throw forbidden();
  const realm = input.action === 'create' ? (input.realmId ?? null) : await home(config, input.id, deadline);
  const route = requireRoute(input.action === 'create' ? (realm ?? actor.accountId) : input.id);
  const draft = 'draft' in input ? validatedDraft(input.draft) : null;
  if (draft?.subjectIds.length) await config.requireSubjects(actor, draft.subjectIds, deadline);
  if (input.action === 'create' && input.source) {
    const source = await readTemplate(config, actor, input.source, deadline);
    if (source.retired || !forkAllowed(source.visibility, source.realmId, realm)) throw denied();
    validateDefinition(source.definition);
  }
  if (input.action === 'publish') {
    const source = await readTemplate(config, actor, { id: input.id, revision: input.revision }, deadline);
    if (!source.editable) throw denied();
    if (source.subjectIds.length)
      await config.requireSubjects(
        input.visibility === 'public' ? { kind: 'anonymous' } : actor,
        source.subjectIds,
        deadline,
      );
  }
  const authorize = await prepareRealm(config, actor, realm, deadline);
  const operation = 'template.' + input.action;
  let body: TemplateResult['body'];
  const result = await runCommand<TemplateResult>(
    config.pool,
    {
      partition: partitionOf(route),
      clock: config.clock,
      deadline,
      authorization,
      basis: { actorAccountId: actor.accountId, clientId: actor.clientId, requestedBy: actor.requestedBy },
      receipt: {
        actorAccountId: actor.accountId,
        kind: operation,
        key,
        digest: requestDigest(operation, actor, input),
      },
    },
    async (db, { time, transactionId }) => {
      requireMode(true);
      const at = authoritativeTimeValue(time);
      const permission = await authorize(db, time);
      if (input.action === 'create') {
        if (realm && !permission.manage) throw forbidden();
        const id = newId(route);
        await nativeSourceQuery(db, create, {
          route,
          id,
          owner_id: actor.accountId,
          realm_id: realm,
          source_id: input.source?.id ?? null,
          source_revision: input.source?.revision ?? null,
          at,
        });
        await appendRevision(db, id, 1, actor.accountId, draft!, at);
        return { value: { id, revision: 1, version: 1 }, events: [event(id)] };
      }
      const { id } = input;
      const head = await getHead(db, id, true);
      if (head.realm_id !== realm || !(await activeOwners(db, [head])).has(head.owner_id)) throw denied();
      const { visible, editable } = accessFor(head, actor.accountId, permission);
      if (input.action === 'use' || input.action === 'save') {
        if (!visible || head.retired) throw denied();
        const revision = input.action === 'use' ? input.revision : head.published;
        if (!revision || (!editable && revision !== head.published)) throw denied();
        const selected = await getRevision(db, head, revision, actor.accountId);
        validateDefinition(selected.definition);
        if (input.action === 'use') body = instantiate(selected.definition, input.inputs, { id, transactionId });
        await nativeSourceQuery(db, participation, {
          route,
          id,
          actor: actor.accountId,
          save: input.action === 'save' ? input.saved : null,
          apply: input.action === 'use',
        });
        return { value: { id, revision, version: editable ? head.version : revision }, events: [event(id, true)] };
      }
      if (!editable) throw denied();
      const next = nextHead(head, input);
      if (input.action === 'edit') await appendRevision(db, id, next.latest, actor.accountId, draft!, at);
      if (input.action === 'publish')
        validateDefinition((await getRevision(db, head, input.revision, actor.accountId)).definition);
      const changed = await db.query(
        advance.sql,
        nativeQueryValues(advance, {
          route,
          id,
          version: head.version,
          ...next,
          at,
          publish: input.action === 'publish',
        }),
      );
      if (changed.rowCount !== 1) throw conflict();
      return {
        value: { id, revision: input.action === 'publish' ? input.revision : next.latest, version: head.version + 1 },
        events: [event(id)],
      };
    },
  );
  if (input.action !== 'use') return result;
  // On replay, reauthorize the exact revision and reproduce its IDs from the original transaction.
  // Keep the filled body and all personal answers out of receipts, events and the template store.
  if (result.replayed || !body) {
    const source = await readTemplate(config, actor, { id: input.id, revision: input.revision }, deadline);
    if (source.retired) throw denied();
    validateDefinition(source.definition);
    body = instantiate(source.definition, input.inputs, { id: source.id, transactionId: result.transactionId });
  }
  return { ...result, value: { ...result.value, body } };
}
