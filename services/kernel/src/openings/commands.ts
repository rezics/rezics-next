import {
  hasOpeningTime,
  isOpeningCommand,
  isOpeningIntent,
  type OpeningCommand,
  type OpeningIntent,
  type OpeningReceipt,
} from '@rezics/openings';
import {
  authoritativeTimeValue,
  principalCommandIdentity,
  runCommand,
  type CommandAuthorization,
  type CommandOutcome,
} from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { partitionReadClient, withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccessClient, AccountActor } from '../request/access.ts';
import { newId, routeOf } from '../route/route.ts';
import { organize } from './lifecycle.ts';
import { declareOpening } from './history.ts';
import { scheduleChange } from './schedule.ts';
import { planning, standbyChoices } from './planning.ts';
import { duplicateStandingId, DuplicateStandingTarget, writeStanding, convertStanding, indexStandingVenue } from './standing/index.ts';
import { clearPrompt, notifyPrompt, notifyReady, seeNotice } from './notices/index.ts';
import {
  cohort,
  conflict,
  full,
  invalid,
  missing,
  own,
  publicIds,
  publish,
  requireReader,
  save,
  subjectIds,
  venue,
  type OpeningConfig,
  type Participant,
  type Venue,
} from './store.ts';
import withdrawSql from './withdraw.sql';

type Response = Extract<OpeningCommand, { kind: 'respond' | 'standby' | 'confirm' }>;
type Request = Extract<OpeningCommand, { kind: 'request' | 'convertStanding' }>;

async function request(db: AccessClient, head: Venue, accountId: string, input: Request, now: number) {
  const previous = await own(db, head.id, accountId);
  const expected = input.kind === 'request' ? input.intentId : null;
  if ((previous?.intent_id ?? null) !== expected || previous?.booking) conflict('Refresh the current request.');
  if (!previous && (await full(db, head.id, now, true))) conflict('The participant pool is full.');
  let preferences: OpeningIntent;
  if (input.kind === 'convertStanding') {
    if (!head.listed) conflict();
    const available = await planning(db, head, [], now, accountId);
    preferences = await convertStanding(db, accountId, input, head, available.definition, now);
  } else preferences = input.intent;
  if (!isOpeningIntent(preferences, head.definition) || !hasOpeningTime(preferences, now)) invalid();
  const row: Participant = {
    account_id: accountId,
    intent_id: newId(0),
    preferences,
    submitted_at: now,
    excluded: [],
    available: null,
    invited: null,
    accepted: null,
    booking: null,
  };
  await save(db, head, [row]);
  await clearPrompt(db, head.id, accountId);
  const round = head.current_round;
  if (round && !round.windowId && now < round.deadline) {
    const state = await planning(db, head, [row], now);
    if (state.candidates[0]?.eligible.length) await notifyPrompt(db, head, [accountId], now);
  }
}

async function reply(db: AccessClient, head: Venue, accountId: string, input: Response, now: number) {
  const round = head.current_round;
  if (!round || round.roundId !== input.roundId) conflict('That round has ended.');
  const revoke = input.kind === 'confirm' && !input.accept;
  if (!revoke && now >= round.deadline) conflict('The response deadline has passed.');
  const row = await own(db, head.id, accountId);
  if (!row || row.intent_id !== input.intentId || row.booking) conflict('Refresh the current request.');
  if (input.kind === 'respond') {
    if (round.windowId || row.available !== null) conflict();
    const state = await planning(db, head, [row], now);
    const eligible = state.candidates[0]?.eligible ?? [];
    if (!input.windowIds.every((id) => eligible.includes(id))) conflict('Check the available times.');
    row.available = input.windowIds;
    const chosenStarts = new Set(
      head.definition.windows.filter((w) => input.windowIds.includes(w.id)).map((w) => w.start),
    );
    const refused = head.definition.windows.filter((w) => eligible.includes(w.id) && !chosenStarts.has(w.start));
    row.excluded = [...new Set([...row.excluded, ...refused.map((w) => w.start)])];
  } else {
    const window = head.definition.windows.find((w) => w.id === round.windowId);
    if (!window || !round.activityIds?.includes(input.activityId)) conflict('Check the current invitation.');
    if (input.kind === 'standby') {
      const state = await planning(db, head, await cohort(db, head.id), now);
      if (!standbyChoices(head, state, row).includes(input.activityId))
        conflict('The standby place is no longer available.');
      row.invited = input.activityId;
      row.accepted = true;
    } else {
      if (row.invited !== input.activityId || row.accepted === false || (row.accepted && input.accept)) conflict();
      if (input.accept) {
        const state = await planning(db, head, [row], now);
        if (
          !state.candidates[0]?.eligible.includes(window.id) ||
          !state.definition.windows.find((w) => w.id === window.id)?.activityIds.includes(input.activityId)
        )
          conflict();
      } else row.excluded = [...new Set([...row.excluded, window.start])];
      row.accepted = input.accept;
    }
  }
  await save(db, head, [row]);
  await clearPrompt(db, head.id, accountId);
  if (row.accepted) await notifyReady(db, head, now);
}

// Prepare Subject visibility outside the resource transaction. The revision
// check under lock binds that evidence to exactly the supply we examined.
async function prepare(config: OpeningConfig, input: OpeningCommand, deadline: number) {
  let ids: string[] = [];
  let version: number | undefined;
  if (input.kind === 'create' || input.kind === 'revise') {
    ids = subjectIds(input.definition);
  } else if (input.kind === 'saveStanding') ids = [input.preferences.subjectId];
  else if (
    input.kind === 'request' ||
    input.kind === 'convertStanding' ||
    input.kind === 'poll' ||
    input.kind === 'invite' ||
    input.kind === 'book' ||
    input.kind === 'standby' ||
    (input.kind === 'respond' && input.windowIds.length) ||
    (input.kind === 'confirm' && input.accept)
  ) {
    const source = await withBoundedReadOnlyTransaction(config.pool, deadline, async (db) => {
      await partitionReadClient(db, 0);
      return venue(db, input.id);
    });
    ids = subjectIds(source.definition);
    version = source.version;
  }
  const allowed = await publicIds(config, ids, deadline);
  if (ids.some((id) => !allowed.has(id))) missing();
  return version;
}

async function apply(
  db: AccessClient,
  accountId: string,
  input: OpeningCommand,
  now: number,
  preparedVersion: number | undefined,
): Promise<OpeningReceipt> {
  if (input.kind === 'saveStanding' || input.kind === 'removeStanding') {
    await declareOpening(db, `opening.${input.kind}`, accountId);
    return writeStanding(db, accountId, input, now);
  }
  if (input.kind === 'create') {
    await declareOpening(db, 'opening.create', accountId);
    const head: Venue = {
      id: newId(0),
      owner_id: accountId,
      version: 1,
      listed: input.visibility === 'listed',
      retired: false,
      definition: input.definition,
      current_round: null,
    };
    await publish(db, head, true, true);
    await indexStandingVenue(db, head);
    return { id: head.id, version: 1 };
  }
  const head = await venue(db, input.id, true);
  await declareOpening(db, `opening.${input.kind}`, head.owner_id);
  if (input.kind === 'seen') return seeNotice(db, head, accountId, input.noticeId);
  if (head.retired && input.kind !== 'withdraw') missing();
  const participant =
    input.kind === 'request' ||
    input.kind === 'convertStanding' ||
    input.kind === 'withdraw' ||
    input.kind === 'respond' ||
    input.kind === 'confirm' ||
    input.kind === 'standby';
  if (!participant && accountId !== head.owner_id) missing();
  if (
    ('version' in input && head.version !== input.version) ||
    (preparedVersion !== undefined && head.version !== preparedVersion)
  )
    conflict('Refresh this opening.');
  switch (input.kind) {
    case 'withdraw': {
      const row = await own(db, head.id, accountId);
      if (!row || row.booking || row.intent_id !== input.intentId) conflict();
      await nativeSourceQuery(db, withdrawSql, { id: head.id, account_id: accountId, intent_id: input.intentId });
      await clearPrompt(db, head.id, accountId);
      break;
    }
    case 'request':
    case 'convertStanding':
      await request(db, head, accountId, input, now);
      break;
    case 'respond':
    case 'standby':
    case 'confirm':
      await reply(db, head, accountId, input, now);
      break;
    default:
      await organize(db, head, input, now);
      if (input.kind === 'revise' || input.kind === 'retire') await indexStandingVenue(db, head);
  }
  await scheduleChange(db, head, input.kind, now);
  return { id: head.id, version: head.version };
}

export async function writeOpening(
  config: OpeningConfig,
  actor: AccountActor,
  authorization: CommandAuthorization,
  deadline: number,
  key: string,
  input: OpeningCommand,
): Promise<CommandOutcome<OpeningReceipt>> {
  requireReader(actor);
  if (
    authorization.action !== 'opening:write' ||
    authorization.resource.id !== actor.accountId ||
    authorization.resource.route !== routeOf(actor.accountId) ||
    !actor.scopes.includes('opening:write')
  )
    throw new ProblemError('forbidden');
  if (!isOpeningCommand(input)) invalid();
  const version = await prepare(config, input, deadline);
  const kind = 'opening.' + input.kind;
  try {
    return await runCommand<OpeningReceipt>(
      config.pool,
      {
        partition: 0,
        clock: config.clock,
        deadline,
        authorization,
        ...principalCommandIdentity(actor),
        receipt: { kind, key, digest: requestDigest(kind, actor, input) },
      },
      async (db, { time }) => {
        const value = await apply(db, actor.accountId, input, Date.parse(authoritativeTimeValue(time)), version);
        return { value, events: [{ type: 'com.rezics.opening.changed.v1', subject: value.id, data: {} }] };
      },
    );
  } catch (error) {
    if (error instanceof DuplicateStandingTarget && input.kind === 'saveStanding') {
      const existingId = await duplicateStandingId(config, actor.accountId, input.preferences, deadline);
      if (existingId && existingId !== input.standingId)
        throw new ProblemError('conflict', { extensions: { duplicateStandingId: existingId } });
      conflict();
    }
    if (error instanceof Error && 'code' in error && error.code === '23P01')
      conflict('A participant or resource is already booked for this time.');
    throw error;
  }
}
