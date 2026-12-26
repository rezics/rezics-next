import { randomInt } from 'node:crypto';
import type { BenchmarkCommand } from '@rezics/document/benchmarks';
import { canRunBenchmarks, listBenchmarkProviders } from '../../benchmarks/provider.ts';
import {
  preflightCommandReceipt,
  principalCommandIdentity,
  runCommand,
  type CommandAuthorization,
  type CommandTransaction,
} from '../../command/command.ts';
import { requestDigest } from '../../command/request.ts';
import { jsonParameter } from '../../database/json.ts';
import type { AccountActor } from '../../request/access.ts';
import { partitionOf, routeOf } from '../../route/route.ts';
import { withReadTransaction } from '../../semantic/read.ts';
import { lockKnowledgeRevisionAccounts, readAccount } from '../access-port.ts';
import { ContentForbiddenError, RevisionPreconditionError } from '../commands.ts';
import { accountUpdateAuthorization } from '../knowledge-commands.ts';
import {
  KnowledgeNotFoundError,
  type KnowledgeCommandContext,
  type KnowledgeDependencies,
} from '../knowledge-model.ts';
import { verify, visibleSet } from './disclosure.ts';
import {
  choices,
  compact,
  evaluate,
  https,
  invalid,
  pair,
  query,
  reversed,
  supplied,
  swap,
  validateVersion,
  verifyPair,
  type Result,
  type Run,
  type Version,
} from './model.ts';
import version from './version.sql';
import publish from './publish.sql';
import report from './report.sql';
import withdrawReport from './withdraw-report.sql';
import lock from './lock.sql';
import withdraw from './withdraw.sql';
import retract from './retract.sql';
import battle from './battle.sql';
import respond from './respond.sql';
import capacity from './capacity.sql';
import addEntry from './add-entry.sql';

type Change = Exclude<BenchmarkCommand, { kind: 'publish' | 'match' | 'report' | 'withdrawReport' }>;
function missing(): never {
  throw new KnowledgeNotFoundError();
}
function requireChange(result: { rowCount: number | null }) {
  if (result.rowCount !== 1) throw new RevisionPreconditionError();
}

async function amend(tx: CommandTransaction, v: Version, author: string, c: Change) {
  const { id, route, info } = v;
  const db = query<Record<string, unknown>>(tx);
  if (!(await db(lock, { route, id })).rowCount) missing();
  if (c.kind === 'withdraw') {
    requireChange(await db(withdraw, { id, route, owner: author }));
    return;
  }
  if (c.kind === 'retract') {
    requireChange(await db(retract, { version: id, id: c.entryId, author }));
    return;
  }
  if (c.kind === 'vote') {
    if (info.mode !== 'arena') invalid();
    const row = (
      await query<{ task: number; payload: Result }>(tx)(battle, { version: id, id: c.battleId, voter: author })
    ).rows[0];
    if (!row?.payload.seed) missing();
    const choice = reversed(row.payload.seed, author) ? swap(c.choice) : c.choice;
    requireChange(
      await db(respond, {
        version: id,
        target: c.battleId,
        account: author,
        task: row.task,
        value: choices.indexOf(choice) + 1,
      }),
    );
    return;
  }
  const task = v.tasks[c.task];
  if (!task) invalid();
  if (c.kind === 'rate') {
    if (info.mode !== 'judgment' || info.visibility !== 'public') invalid();
    requireChange(await db(respond, { version: id, target: id, account: author, task: c.task, value: c.rating }));
    return;
  }
  const usage = await query<{ used: number }>(tx)(capacity, { id });
  if (usage.rows[0]!.used >= 1024) throw new RevisionPreconditionError();
  const fields = { version: id, id: Bun.randomUUIDv7(), author, task: c.task };
  if (c.kind === 'run') {
    if (!canRunBenchmarks(author)) throw new ContentForbiddenError();
    if (info.mode === 'reported' || (info.mode === 'arena') !== !!c.opponent) invalid();
    if (c.opponent) verifyPair(c.target, c.opponent);
    const providers = listBenchmarkProviders();
    for (const model of [c.target, c.opponent, info.judge]) {
      if (
        model &&
        !providers.some(
          (p) =>
            p.releaseId === model.releaseId &&
            p.provider === model.provider &&
            p.outputType === (model === info.judge ? 'text' : info.outputType),
        )
      )
        invalid();
    }
    await db(addEntry, {
      ...fields,
      state: 'pending',
      release: c.target.releaseId,
      opponent: c.opponent?.releaseId ?? null,
      payload: jsonParameter(c),
      summary: {},
    });
    return;
  }
  if (c.kind === 'pair' && info.mode !== 'arena') invalid();
  const result =
    c.kind === 'pair'
      ? pair(supplied(c.left, info), supplied(c.right, info))
      : evaluate(info, task, supplied(c.answer, info), c.score);
  await db(addEntry, {
    ...fields,
    state: 'ready',
    release: result.left.releaseId,
    opponent: result.right?.releaseId ?? null,
    payload: jsonParameter(result),
    summary: jsonParameter(compact(result)),
  });
}

export async function changeBenchmark(
  deps: KnowledgeDependencies,
  actor: AccountActor,
  account: string,
  command: BenchmarkCommand,
  context: KnowledgeCommandContext,
) {
  const base = await accountUpdateAuthorization(deps, actor, account, context);
  if ((command.kind === 'run' || command.kind === 'match') && actor.requestedBy !== null)
    throw new ContentForbiddenError();
  const { deadline } = context;
  const kind = 'content.benchmark.' + command.kind;
  const identity = {
    ...principalCommandIdentity(actor),
    deadline,
    receipt: { kind, key: context.idempotencyKey, digest: requestDigest(kind, actor, { account, command }) },
  };
  if (command.kind === 'withdraw') {
    const replay = await preflightCommandReceipt<{ id: string }>(deps.pool, {
      ...identity,
      partition: partitionOf(routeOf(account)!),
      authorization: base,
    });
    if (replay) return replay;
  }
  const independent = command.kind === 'publish' || command.kind === 'report' || command.kind === 'withdrawReport';
  const selected = independent
    ? null
    : await withReadTransaction(
        deps.pool,
        async (client) => (await query<Version>(client)(version, { id: command.id, viewer: account })).rows[0],
        deadline,
      );
  if (!independent && !selected) missing();
  const owner = selected?.owner_id ?? account;
  const route = routeOf(owner) ?? missing();
  const id = command.kind === 'withdrawReport' ? command.id : (selected?.id ?? Bun.randomUUIDv7());
  if (command.kind === 'report') {
    if (command.source) https(command.source);
    if (new Set(command.results.map((row) => row.releaseId)).size !== command.results.length) invalid();
  }
  if (command.kind === 'publish') validateVersion(command);
  let match: Run | undefined;
  if (command.kind === 'match') {
    if (!canRunBenchmarks(account)) throw new ContentForbiddenError();
    if (selected?.info.mode !== 'arena') invalid();
    const candidates = listBenchmarkProviders().filter((p) => p.outputType === selected.info.outputType);
    const available = await visibleSet(
      deps,
      candidates.map((p) => p.releaseId),
      deadline,
    );
    const models = candidates
      .filter((p) => available.has(p.releaseId))
      .map(({ provider, releaseId }) => ({ provider, releaseId }));
    if (models.length < 2) invalid();
    const target = models.splice(randomInt(models.length), 1)[0]!;
    match = { kind: 'run', blind: true, id, task: command.task, target, opponent: models[randomInt(models.length)]! };
  }
  const releases = match
    ? [match.target.releaseId, match.opponent!.releaseId]
    : command.kind === 'submit'
      ? [command.answer.releaseId]
      : command.kind === 'pair'
        ? [command.left.releaseId, command.right.releaseId]
        : command.kind === 'run'
          ? [command.target.releaseId, ...(command.opponent ? [command.opponent.releaseId] : [])]
          : [];
  if (command.kind === 'vote') {
    const row = await withReadTransaction(
      deps.pool,
      async (client) =>
        (
          await query<{ release_id: string; opponent_id: string }>(client)(battle, {
            version: id,
            id: command.battleId,
            voter: account,
          })
        ).rows[0],
      deadline,
    );
    if (!row) missing();
    releases.push(row.release_id, row.opponent_id);
  }
  const authorization: CommandAuthorization = {
    ...base,
    async prepare(attempt) {
      if (command.kind === 'publish') await verify(deps, command, command.tasks, [], deadline);
      else if (command.kind === 'report')
        await verify(
          deps,
          command,
          [],
          command.results.map((row) => row.releaseId),
          deadline,
        );
      else if (command.kind !== 'withdraw' && command.kind !== 'withdrawReport' && command.kind !== 'retract')
        await verify(deps, selected!.info, selected!.tasks, releases, deadline);
      return base.prepare!(attempt);
    },
    async authorize(tx, attempt, evidence) {
      if ((await lockKnowledgeRevisionAccounts(tx, account, owner, route)) !== 'active') missing();
      if (command.kind === 'rate' || command.kind === 'vote') {
        const reader = await readAccount(tx, routeOf(account)!, account);
        if (actor.requestedBy !== null || !reader || reader.operatorAccountId !== null || reader.kind !== 'actor')
          throw new ContentForbiddenError();
      }
      return base.authorize(tx, attempt, evidence);
    },
  };
  return runCommand<{ id: string }>(
    deps.pool,
    { ...identity, partition: partitionOf(route), authorization },
    async (tx) => {
      if (command.kind === 'publish') {
        const { kind, permissionConfirmed, tasks, ...info } = command;
        requireChange(
          await query<{ id: string }>(tx)(publish, {
            id,
            owner,
            route,
            subject: info.subjectId,
            version: info.version,
            public: info.visibility === 'public',
            info: jsonParameter(info),
            tasks: jsonParameter(tasks),
          }),
        );
      } else if (command.kind === 'report') {
        const { kind, subjectId, visibility, ...evidence } = command;
        requireChange(
          await query<{ id: string }>(tx)(report, {
            id,
            owner,
            route,
            subject: subjectId,
            public: visibility === 'public',
            evidence: jsonParameter(evidence),
          }),
        );
      } else if (command.kind === 'withdrawReport') {
        if (!(await query<{ id: string }>(tx)(withdrawReport, { id, owner, route })).rowCount) missing();
      } else await amend(tx, selected!, account, command.kind === 'match' ? match! : command);
      return { events: [{ type: 'com.rezics.content.benchmark.changed.v1', subject: id, data: {} }], value: { id } };
    },
  );
}
