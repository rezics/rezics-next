import type { Pool } from 'pg';
import {
  authoritativeTimeValue,
  runCommand,
  type CommandAuthorization,
  type CommandTransaction,
} from '../command/command.ts';
import { declareCommandHistory } from '../history/application/index.ts';
import { readPartition } from '../partition/partition.ts';
import type { AccessCheck, AccountActor } from '../request/access.ts';
import { partitionOf } from '../route/route.ts';
import { SubjectNotFoundError } from './contract/subject-errors.ts';
import { readWriteItemDetails } from './public-subject-facts.ts';
import { withReadTransaction } from './read.ts';
import { redirectOf } from './subject-redirect.ts';
import { AccountAgentWriteDeniedError } from './agents.ts';
import readVisibility from './read-visibility.sql';
import insertReport from './source-update-report-insert.sql';
import recentReports from './source-update-report-recent.sql';

export const REPORT_SOURCE_UPDATE = 'subject.report_source_update';

export type SourceUpdateReportInput = { evidenceUrl: string; sourceModifiedOn: string };
type SubjectAddress = { route: number; id: string };

export function validSourceUpdateReport({ evidenceUrl, sourceModifiedOn }: SourceUpdateReportInput): boolean {
  if (
    !evidenceUrl.isWellFormed() ||
    /[\s\u0000-\u001f\u007f-\u009f\\]/u.test(evidenceUrl) ||
    !/^https?:\/\//i.test(evidenceUrl) ||
    sourceModifiedOn.startsWith('0000')
  )
    return false;
  const date = new Date(sourceModifiedOn + 'T00:00:00.000Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== sourceModifiedOn) return false;
  try {
    const parsed = new URL(evidenceUrl);
    return Boolean(parsed.hostname && !parsed.username && !parsed.password);
  } catch {
    return false;
  }
}

async function requireReportSubject(tx: CommandTransaction, subject: SubjectAddress) {
  const row = await readVisibility.run(tx, { route: subject.route, subject_id: subject.id });
  if (row?.visibility !== 'visible' || (await redirectOf(tx, subject.id))) throw new SubjectNotFoundError();
}

export async function reportSourceUpdate(
  pool: Pool,
  options: {
    subject: SubjectAddress;
    input: SourceUpdateReportInput;
    actor: AccountActor;
    authority: CommandAuthorization;
    prepareRead: () => Promise<AccessCheck>;
    idempotencyKey: string;
    digest: Uint8Array;
    deadline: number;
    clock: () => Date;
  },
) {
  const { actor, authority, subject } = options;
  const result = await runCommand(
    pool,
    {
      partition: partitionOf(subject.route),
      deadline: options.deadline,
      clock: options.clock,
      basis: { actorAccountId: actor.accountId, clientId: actor.clientId, requestedBy: actor.requestedBy },
      receipt: {
        actorAccountId: actor.accountId,
        kind: REPORT_SOURCE_UPDATE,
        key: options.idempotencyKey,
        digest: options.digest,
      },
      authorization: {
        ...authority,
        async prepare(attempt) {
          return { grant: await authority.prepare?.(attempt), read: await options.prepareRead() };
        },
        async authorize(tx, attempt, evidence) {
          const prepared = evidence as { grant: unknown; read: AccessCheck };
          const mode = await authority.authorize(tx, attempt, prepared.grant);
          await requireReportSubject(tx, subject);
          if (!(await prepared.read(tx, attempt.time))) throw new SubjectNotFoundError();
          const detail = (await readWriteItemDetails(tx, [subject.id])).get(subject.id);
          if (!detail) throw new SubjectNotFoundError();
          if (detail.agentAccountId && !detail.agentVerified && detail.agentAccountId !== actor.accountId)
            throw new AccountAgentWriteDeniedError(subject.id);
          return mode;
        },
      },
    },
    async (tx, { transactionId, time }) => {
      await declareCommandHistory(tx, REPORT_SOURCE_UPDATE, {
        response: { artifactType: 'command-receipt/v1', accounts: [] },
        events: [{ artifactType: 'outbox-event/v1', accounts: [] }],
      });
      const at = authoritativeTimeValue(time);
      await insertReport.run(tx, {
        route: subject.route,
        subject_id: subject.id,
        id: transactionId,
        evidence_url: options.input.evidenceUrl,
        source_modified_on: options.input.sourceModifiedOn,
        recorded_at: at,
      });
      return {
        value: { id: transactionId, recordedAt: new Date(at).toISOString() },
        events: [{ type: 'com.rezics.source-update.reported.v1', data: {} }],
      };
    },
  );
  return {
    acknowledgement: result.value,
    component: { partition: result.partition, epoch: result.epoch, position: result.position },
  };
}

export function readSourceUpdateReports(pool: Pool, subject: SubjectAddress, authorize: AccessCheck, deadline: number) {
  return withReadTransaction(
    pool,
    async (client) => {
      const partition = await readPartition(client, partitionOf(subject.route));
      if (!partition || partition.writeState === 'moved') throw new SubjectNotFoundError();
      await requireReportSubject(client, subject);
      if (!(await authorize(client))) throw new SubjectNotFoundError();
      const rows = await recentReports.run(client, { route: subject.route, subject_id: subject.id });
      const reports = rows.map(({ id, evidenceUrl, sourceModifiedOn, recordedAt }) => {
        if (sourceModifiedOn === null || recordedAt === null)
          throw new TypeError('Stored source update report is missing a date');
        return { id, evidenceUrl, sourceModifiedOn, recordedAt };
      });
      return {
        reports,
        component: { partition: partition.partitionNo, epoch: partition.epoch, position: partition.position },
      };
    },
    deadline,
  );
}
