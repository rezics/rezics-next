import { registerTrash } from '../../command/trash.ts';
import { createHmac } from 'node:crypto';
import { fileLimit, readTable, validTableName, type ResearchTable } from '@rezics/definitions/research-table';
import {
  authoritativeTimeValue,
  principalCommandIdentity,
  runCommand,
  type CommandAuthorization,
} from '../../command/command.ts';
import { requestDigest } from '../../command/request.ts';
import { nativeQueryValues } from '../../database/native-source-query.ts';
import type { Actor } from '../../request/access.ts';
import { newId, partitionOf, routeOf } from '../../route/route.ts';
import { lockKnowledgeRevisionAccounts, resourceAuthorization } from '../access-port.ts';
import { ContentForbiddenError, RevisionPreconditionError } from '../command-errors.ts';
import { DocumentTooLargeError } from '../document.ts';
import {
  KnowledgeInvalidInputError,
  KnowledgeNotFoundError,
  type KnowledgeCommandContext,
  type KnowledgeDependencies,
} from '../knowledge-model.ts';
import { currentPersonalAccount, personalOwner } from '../knowledge-personal.ts';
import { declarePersonalHistory } from '../knowledge-personal-history.ts';
import insert from './create.sql';
import remove from './delete.sql';
import lock from './lock.sql';
import rename from './rename.sql';
import revise from './revise.sql';

type Basis = { tableId: string; expectedVersionId: string };
type Change =
  | { kind: 'create'; name: string; table: ResearchTable }
  | (Basis & { kind: 'revise'; table: ResearchTable })
  | (Basis & { kind: 'rename'; name: string })
  | (Basis & { kind: 'delete' });

function checkedTable(table: ResearchTable) {
  const body = Buffer.from(JSON.stringify(table), 'utf8');
  if (body.length > fileLimit) throw new DocumentTooLargeError();
  try {
    const checked = readTable(body);
    return { body, count: checked.rows.length };
  } catch {
    throw new KnowledgeInvalidInputError();
  }
}

export async function changeResearchTable(
  deps: KnowledgeDependencies,
  actor: Actor,
  owner: string,
  input: Change,
  { deadline, idempotencyKey }: KnowledgeCommandContext,
) {
  const viewer = personalOwner(actor, owner);
  const { route } = viewer;
  const partition = partitionOf(route);
  const change = structuredClone(input);
  const id = change.kind === 'create' ? newId(route) : change.tableId;
  if (routeOf(id) !== route) throw new KnowledgeNotFoundError();
  if ('name' in change && !validTableName(change.name)) throw new KnowledgeInvalidInputError();
  const content = 'table' in change ? checkedTable(change.table) : undefined;
  const kind = `content.knowledge.table.${change.kind}` as const;
  const base = resourceAuthorization({
    access: deps.access,
    actor: viewer.actor,
    action: 'account:update',
    anchor: { resource: { id: owner, route }, validate: (client) => currentPersonalAccount(client, viewer) },
    context: { pool: deps.pool, deadline, partition },
  });
  const authorization: CommandAuthorization = {
    ...base,
    async authorize(tx, attempt, evidence) {
      if (
        (await lockKnowledgeRevisionAccounts(tx, owner, owner, route)) !== 'active' ||
        !(await currentPersonalAccount(tx, viewer))
      )
        throw new KnowledgeNotFoundError();
      return base.authorize(tx, attempt, evidence);
    },
  };
  const options = {
    ...principalCommandIdentity(viewer.actor),
    partition,
    deadline,
    authorization,
    receipt: {
      kind,
      key: idempotencyKey,
      digest: createHmac('sha256', deps.routeKey)
        .update('rezics.content.knowledge.table.receipt.v1\0')
        .update(requestDigest(kind, viewer.actor, { owner, change }))
        .digest(),
    },
  };

  return runCommand<{ tableId: string; versionId: string }>(deps.pool, options, async (tx, { time }) => {
    // Only a new command requires an existing row. A successful deletion can be retried.
    const address = { route, owner, id };
    if (change.kind !== 'create') {
      const { rows } = await tx.query<{ version_id: string; legal_hold: boolean }>(
        lock.sql,
        nativeQueryValues(lock, address),
      );
      const row = rows[0];
      if (!row) throw new KnowledgeNotFoundError();
      if (row.legal_hold) throw new ContentForbiddenError();
      if (row.version_id !== change.expectedVersionId) throw new RevisionPreconditionError();
    }
    const version = newId(route);
    const values = { ...address, version, at: authoritativeTimeValue(time) };
    await declarePersonalHistory(tx, kind, owner, route);
    if (change.kind === 'create') {
      await tx.query(insert.sql, nativeQueryValues(insert, { ...values, name: change.name, ...content! }));
    } else {
      const expected = change.expectedVersionId;
      if (change.kind === 'delete') await registerTrash(tx, { route, ownerId: owner, kind: 'knowledge_table', id });
      const result =
        change.kind === 'rename'
          ? await tx.query(rename.sql, nativeQueryValues(rename, { ...values, expected, name: change.name }))
          : change.kind === 'revise'
            ? await tx.query(revise.sql, nativeQueryValues(revise, { ...values, expected, ...content! }))
            : await tx.query(remove.sql, nativeQueryValues(remove, { ...values, expected }));
      if (result.rowCount !== 1) throw new RevisionPreconditionError();
    }
    return {
      value: { tableId: id, versionId: version },
      events: [{ type: 'com.rezics.content.knowledge.table.changed.v1', subject: id, data: {} }],
    };
  });
}
