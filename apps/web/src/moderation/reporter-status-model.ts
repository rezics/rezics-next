import type { Kernel } from '@rezics/client';
import { isCanonicalPublicHandle } from '../accounts/public-profile/handle';
import { sameManuscriptRoute } from './reporter-history/manuscript';
import { reportRuleFields, type ReportRule } from './report-rule';

type NativeReport = Kernel['~Routes']['v1']['reports'][':id']['get']['response'][200]['report'];
/** Narrow the installed reporter branch; inspection is a different native response. */
type NativeReporterStatus = Extract<NativeReport, { targetAvailability: 'available' | 'unavailable' }>;
export type ReporterStatus = NativeReporterStatus &
  ReportRule & {
    reporterId: string;
    reason: 'off_topic' | 'inappropriate' | 'spam' | 'illegal' | 'other' | 'realm_rule';
  };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const isReporterStatusId = (value: unknown): value is string => typeof value === 'string' && uuid.test(value);

/** Project only the reporter response. A moderator response cannot stand in for it. */
export function reporterStatusResponse(input: unknown): ReporterStatus {
  if (
    !input ||
    typeof input !== 'object' ||
    'inspection' in input ||
    !('report' in input) ||
    !input.report ||
    typeof input.report !== 'object'
  )
    throw new Error('Invalid report status response');
  const record = input.report;
  if (
    'partition' in record ||
    'transactionId' in record ||
    !('id' in record) ||
    !isReporterStatusId(record.id) ||
    !('target' in record) ||
    !record.target ||
    typeof record.target !== 'object' ||
    !('kind' in record.target) ||
    (record.target.kind !== 'board' &&
      record.target.kind !== 'thread' &&
      record.target.kind !== 'post' &&
      record.target.kind !== 'subject' &&
      record.target.kind !== 'realm' &&
      record.target.kind !== 'manuscript' &&
      record.target.kind !== 'account') ||
    !('id' in record.target) ||
    !isReporterStatusId(record.target.id) ||
    !('revisionId' in record) ||
    (record.revisionId !== null && (record.target.kind === 'account' || !isReporterStatusId(record.revisionId))) ||
    (record.target.kind === 'manuscript' && !sameManuscriptRoute(record.target.id, record.revisionId)) ||
    !('reason' in record) ||
    (record.reason !== 'off_topic' &&
      record.reason !== 'inappropriate' &&
      record.reason !== 'spam' &&
      record.reason !== 'illegal' &&
      record.reason !== 'realm_rule' &&
      record.reason !== 'other') ||
    !('evidence' in record) ||
    (record.evidence !== null && (typeof record.evidence !== 'string' || record.evidence.length > 4096)) ||
    !('reporterId' in record) ||
    !isReporterStatusId(record.reporterId) ||
    !('createdAt' in record) ||
    typeof record.createdAt !== 'string' ||
    !Number.isFinite(Date.parse(record.createdAt)) ||
    !('resolvedAt' in record) ||
    (record.resolvedAt !== null &&
      (typeof record.resolvedAt !== 'string' || !Number.isFinite(Date.parse(record.resolvedAt)))) ||
    !('outcome' in record) ||
    (record.outcome !== null &&
      record.outcome !== 'actioned' &&
      record.outcome !== 'dismissed' &&
      record.outcome !== 'withdrawn') ||
    (record.outcome === 'withdrawn' && record.resolvedAt === null) ||
    !('targetAvailability' in record) ||
    (record.targetAvailability !== 'available' && record.targetAvailability !== 'unavailable')
  )
    throw new Error('Invalid report status response');
  const handle =
    record.target.kind === 'account' &&
    record.targetAvailability === 'available' &&
    'currentAccountHandle' in record &&
    isCanonicalPublicHandle(record.currentAccountHandle)
      ? record.currentAccountHandle
      : undefined;
  return {
    id: record.id,
    target: { kind: record.target.kind, id: record.target.id },
    revisionId: record.revisionId,
    reason: record.reason,
    ...reportRuleFields(record, record.target.kind, record.reason),
    evidence: record.evidence,
    reporterId: record.reporterId,
    createdAt: record.createdAt,
    resolvedAt: record.resolvedAt,
    outcome: record.outcome,
    targetAvailability: record.targetAvailability,
    ...(handle ? { currentAccountHandle: handle } : {}),
  };
}
