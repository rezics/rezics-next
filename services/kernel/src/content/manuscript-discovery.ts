import { createHmac } from 'node:crypto';
import { principalCommandIdentity, runCommand, type CommandAuthorization } from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import type { AccessClient, AccountActor } from '../request/access.ts';
import { derivedId, newId, partitionOf, routeOf } from '../route/route.ts';
import { decodeListCursor, encodeListCursor } from '../tokens/list-cursor.ts';
import { isManuscriptEditorOwner } from './access-port.ts';
import { RevisionPreconditionError } from './commands.ts';
import { hostedViewerKey } from './hosted-catalogue-subject-cursor.ts';
import type { HostedCommandDependencies } from './hosted-chapters-commands.ts';
import {
  InvalidHostedCursorError,
  InvalidHostedStructureError,
  type HostedCommandContext,
} from './hosted-chapters-model.ts';
import { manuscriptAuthorization, prepareManuscriptOwner, prepareManuscriptPublic } from './manuscript-authority.ts';
import { prepareManuscriptOpening } from './manuscript-disclosure.ts';
import { discoveryEvent } from './manuscript-discovery-events.ts';
import lock from './manuscript-discovery-lock.sql';
import page from './manuscript-discovery-page.sql';
import read from './manuscript-discovery-read.sql';
import save from './manuscript-discovery-set.sql';
import type { ReadContext } from './model.ts';
import { ContentNotFoundError, snapshot } from './reads.ts';

type Deps = HostedCommandDependencies;
type Choice = Readonly<{ revisionId: string; enabled: boolean }>;
const kind = 'content.manuscript.set_discovery';
const empty = '00000000-0000-0000-0000-000000000000';

function exact(title: string) {
  if (!title.trim() || !title.isWellFormed() || title.includes('\0') || [...title].length > 256)
    throw new InvalidHostedStructureError();
  return title.trim().normalize('NFC');
}

function titleKey(deps: Deps, normalized: string) {
  const key = createHmac('sha256', deps.routeKey).update('manuscript.discovery.title/v1\n').update(normalized).digest();
  return { key, route: key.readUInt16BE(0) };
}

function book(catalogueId: string) {
  const route = routeOf(catalogueId);
  if (route === null) throw new ContentNotFoundError();
  return { route, catalogue_id: catalogueId };
}

function validator(deps: Deps, catalogueId: string, revision: string, decision: string | null) {
  const tag = createHmac('sha256', deps.routeKey)
    .update(JSON.stringify([kind, catalogueId, revision, decision]))
    .digest('base64url');
  return '"' + tag + '"';
}

function guest(deadline: number): ReadContext {
  return { actor: { kind: 'anonymous' }, deadline };
}

export async function readDiscovery(deps: Deps, actor: AccountActor, catalogueId: string, deadline: number) {
  const target = book(catalogueId);
  const owner = await prepareManuscriptOwner(deps, catalogueId, { actor, deadline });
  const allowed = await prepareManuscriptPublic(deps, catalogueId, guest(deadline));
  return snapshot(deps, catalogueId, { deadline }, async (client) => {
    if (!(await owner(client)) || !(await isManuscriptEditorOwner(client, actor))) throw new ContentNotFoundError();
    const row = await read.run(client, target);
    if (!row) throw new ContentNotFoundError();
    let title: string | null = null;
    try {
      if (await allowed(client)) title = row.title || null;
    } catch (error) {
      // A public restriction must not prevent the author from revoking consent.
      if (!(error instanceof ContentNotFoundError)) throw error;
    }
    return {
      etag: validator(deps, catalogueId, row.revision_id, row.decision_id),
      data: {
        catalogueId,
        revisionId: row.revision_id,
        title,
        enabled: row.enabled === true,
        independent: row.independent === true,
      },
    };
  });
}

/** Lock the same opening as publication before consulting the separate consent
 * version. A receipt acknowledges the original action, never today's state. */
export async function setDiscovery(
  deps: Deps,
  actor: AccountActor,
  catalogueId: string,
  expected: string,
  { revisionId, enabled }: Choice,
  context: HostedCommandContext,
) {
  const target = book(catalogueId);
  if (routeOf(revisionId) !== target.route || typeof enabled !== 'boolean') throw new InvalidHostedStructureError();
  const base = manuscriptAuthorization(deps, actor, catalogueId, context);
  const authorization: CommandAuthorization = {
    ...base,
    async prepare(attempt) {
      const proof = await base.prepare!(attempt);
      const allowed = enabled
        ? await prepareManuscriptPublic(deps, catalogueId, guest(context.deadline), attempt)
        : null;
      return { proof, allowed };
    },
    async authorize(tx, attempt, evidence) {
      const { proof, allowed } = evidence as {
        proof: unknown;
        allowed: ((client: AccessClient) => Promise<boolean>) | null;
      };
      const mode = await base.authorize(tx, attempt, proof);
      if (
        !(await isManuscriptEditorOwner(tx, actor)) ||
        !(await lock.run(tx, { ...target, author_id: actor.accountId }))
      )
        throw new ContentNotFoundError();
      if (allowed && !(await allowed(tx))) throw new ContentNotFoundError();
      return mode;
    },
  };
  const digest = requestDigest(kind, actor, { catalogueId, expected, revisionId, enabled });
  return runCommand(
    deps.pool,
    {
      ...principalCommandIdentity(actor),
      authorization,
      partition: partitionOf(target.route),
      receipt: { kind, key: context.idempotencyKey, digest },
      deadline: context.deadline,
      clock: deps.clock,
    },
    async (tx) => {
      const row = await read.run(tx, target);
      if (
        !row ||
        row.revision_id !== revisionId ||
        validator(deps, catalogueId, revisionId, row.decision_id) !== expected
      )
        throw new RevisionPreconditionError();
      if (enabled && (row.enabled || !row.independent || !row.title)) throw new RevisionPreconditionError();
      const address = enabled ? titleKey(deps, exact(row.title!)) : null;
      // Even an explicit off while already off invalidates an in-flight opt-in.
      const decisionId = newId(address?.route ?? target.route);
      await save.run(tx, {
        ...target,
        revision_id: revisionId,
        decision_id: decisionId,
        title_key: address?.key ?? null,
      });
      return {
        value: { catalogueId },
        events: [discoveryEvent(catalogueId, enabled ? decisionId : row.enabled ? row.decision_id : null)],
      };
    },
  );
}

async function currentCandidate(
  deps: Deps,
  context: ReadContext,
  title: string,
  catalogueId: string,
  decisionId: string,
) {
  try {
    const opening = await prepareManuscriptOpening(deps, catalogueId, context);
    if (exact(opening.value.title) !== title) return null;
    const anonymous =
      context.actor.kind === 'account'
        ? await prepareManuscriptPublic(deps, catalogueId, guest(context.deadline))
        : null;
    const { value, anchor } = await opening.current(async (client) => {
      if (anonymous && !(await anonymous(client))) throw new ContentNotFoundError();
      const row = await read.run(client, book(catalogueId));
      if (
        !row?.enabled ||
        !row.independent ||
        row.decision_id !== decisionId ||
        row.revision_id !== opening.value.revisionId
      )
        throw new ContentNotFoundError();
    });
    return { anchor, item: { catalogueId, revisionId: value.revisionId, title: value.title } };
  } catch (error) {
    if (error instanceof ContentNotFoundError) return null;
    throw error;
  }
}

export async function findOpenings(deps: Deps, query: { title: string; cursor?: string }, context: ReadContext) {
  const title = exact(query.title);
  const { key, route } = titleKey(deps, title);
  const binding = {
    route: 'content.manuscript.discovery',
    viewer: context.actor.kind === 'account' ? context.actor.accountId : null,
    query: { key: key.toString('hex'), viewer: hostedViewerKey(context) },
  };
  const now = deps.clock();
  let after = empty;
  let issuedAt = now.getTime();
  let epoch: number | undefined;
  if (query.cursor !== undefined) {
    const token = await decodeListCursor(deps.tokens, binding, query.cursor, now);
    if (!token.ok || token.after.length !== 2) throw new InvalidHostedCursorError();
    const [id, at] = token.after;
    if (
      typeof id !== 'string' ||
      routeOf(id) !== route ||
      typeof at !== 'number' ||
      !Number.isSafeInteger(at) ||
      at > issuedAt + 60_000 ||
      issuedAt - at > 900_000
    )
      throw new InvalidHostedCursorError();
    after = id;
    issuedAt = at;
    epoch = token.epoch;
  }
  const selected = await snapshot(deps, derivedId(empty, key.toString('hex'), route), context, (client) =>
    page.run(client, { route, title_key: key, after_id: after }),
  );
  if (epoch !== undefined && selected.anchor.epoch !== epoch) throw new InvalidHostedCursorError();
  const anchors = [selected.anchor];
  const items: { catalogueId: string; revisionId: string; title: string }[] = [];
  for (const row of selected.value.slice(0, 4)) {
    if (!row.catalogue_id) throw new Error('Missing discovery source');
    const result = await currentCandidate(deps, context, title, row.catalogue_id, row.decision_id);
    if (!result) continue;
    items.push(result.item);
    anchors.push(result.anchor);
  }
  const nextCursor =
    selected.value.length > 4
      ? await encodeListCursor(
          deps.tokens,
          binding,
          {
            epoch: selected.anchor.epoch,
            after: [selected.value[3]!.decision_id, issuedAt],
          },
          new Date(issuedAt),
        )
      : null;
  return { anchors, value: { items, nextCursor } };
}
