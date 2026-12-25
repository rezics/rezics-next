import { SESSION_HEADER, type KernelClient } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, viewerCredential } from '../session/request';
import { moderationCommandHeaders, validateModerationKey } from './command-intent';
import { reportActionResult, type ReportActionResult } from './report-actions';
import { isReporterStatusId } from './reporter-status-model';

export type ModerationCommand = (path: string, body: unknown) => Promise<unknown>;
type TakeDownTarget = { targetKind: 'thread' | 'post'; expectedRevisionId: string };
type TakeDownInput = { reportId: string; targetId: string; reason: string } & TakeDownTarget;
type DismissInput = { reportId: string };
type ResolveAppealInput = { id: string; outcome: 'uphold' | 'reverse'; statement: string; nativeSession?: string };
export type AppealResolutionResult =
  | { state: 'resolved'; outcome: 'uphold' | 'reverse'; statement: string }
  | { state: 'forbidden' }
  | { state: 'conflict' };

export function reportDecisionReason(reason: string): string {
  const value = reason.trim();
  if (!value || Array.from(value).length > 1024) throw new Error('A reason of 1 to 1024 characters is required');
  return value;
}

export async function takeDownReport(command: ModerationCommand, input: TakeDownInput): Promise<unknown> {
  const path = `${input.targetKind}s`;
  return command(`/v1/${path}/${input.targetId}:takeDown`, takeDownBody(input));
}

function takeDownBody(input: TakeDownInput) {
  return {
    reason: reportDecisionReason(input.reason),
    expectedRevisionId: input.expectedRevisionId,
  };
}

export async function dismissReport(command: ModerationCommand, input: DismissInput): Promise<unknown> {
  return command(`/v1/reports/${input.reportId}:dismiss`, {});
}

export async function resolveModerationAppeal(
  command: ModerationCommand,
  input: ResolveAppealInput,
): Promise<{ outcome: 'uphold' | 'reverse'; statement: string }> {
  await command(`/v1/moderation-appeals/${input.id}:resolve`, {
    outcome: input.outcome,
    statement: input.statement.trim(),
  });
  return { outcome: input.outcome, statement: input.statement.trim() };
}

/** Keeps native authorization and conflict results serializable across the server-function boundary. */
export async function submitModerationAppealResolution(
  command: ModerationCommand,
  input: ResolveAppealInput,
): Promise<AppealResolutionResult> {
  try {
    return { state: 'resolved', ...(await resolveModerationAppeal(command, input)) };
  } catch (error) {
    if (error && typeof error === 'object' && 'status' in error) {
      const status = Number(error.status);
      if (status === 403) return { state: 'forbidden' };
      if (status === 409 || (status === 422 && 'code' in error && error.code === 'idempotency_conflict'))
        return { state: 'conflict' };
    }
    throw error;
  }
}

export type ReportActionInput = { reportId: string; idempotencyKey: string } & (
  | { action: 'dismiss' }
  | { action: 'restrict-revision'; targetId: string; revisionId: string; mode: 'public' | 'hard'; reason: string }
  | ({ action: 'take-down' } & TakeDownInput)
);

export async function sendModerationReportAction(
  client: KernelClient,
  data: ReportActionInput,
  authorization: string,
): Promise<ReportActionResult> {
  const headers = moderationCommandHeaders(authorization, data.idempotencyKey);
  if (data.action === 'dismiss') {
    const result = await client.reports({ id: data.reportId }).$dismiss.post({}, { headers });
    return reportActionResult(result.status, result.error?.value, result.response);
  }
  if (data.action === 'restrict-revision') {
    const result = await client
      .posts({ id: data.targetId })
      .$restrictRevision.post(
        { revisionId: data.revisionId, mode: data.mode, reason: reportDecisionReason(data.reason) },
        { headers },
      );
    if (!result.error && !result.data?.securityRevision) return { ok: false, state: 'uncertain' };
    return reportActionResult(result.status, result.error?.value, result.response);
  }
  const command = data.targetKind === 'thread' ? client.threads : client.posts;
  const result = await command({ id: data.targetId }).$takeDown.post(takeDownBody(data), { headers });
  return reportActionResult(result.status, result.error?.value, result.response);
}

export async function sendModerationAppealResolution(
  client: KernelClient,
  data: ResolveAppealInput & { idempotencyKey: string },
  authorization: string,
): Promise<AppealResolutionResult> {
  return submitModerationAppealResolution(async () => {
    const result = await client['moderation-appeals']({ id: data.id }).$resolve.post(
      { outcome: data.outcome, statement: data.statement },
      {
        headers: {
          ...moderationCommandHeaders(authorization, data.idempotencyKey),
          ...(data.nativeSession ? { [SESSION_HEADER]: data.nativeSession } : {}),
        },
      },
    );
    if (result.error) {
      const problem: unknown = result.error.value;
      throw Object.assign(new Error('Appeal resolution failed'), {
        status: result.status,
        code: problem !== null && typeof problem === 'object' && 'code' in problem ? problem.code : undefined,
      });
    }
    // A receipt for a different appeal cannot acknowledge this retained command.
    if (result.data.id !== data.id) throw new Error('Appeal resolution acknowledgement does not match');
    return result.data;
  }, data);
}

export const actionOnReport = createServerFn({ method: 'POST' })
  .validator((input: unknown): ReportActionInput => {
    if (!input || typeof input !== 'object') throw new Error('Invalid moderation action');
    const value = input as Record<string, unknown>;
    if (typeof value.reportId !== 'string' || value.reportId.length > 128) throw new Error('Invalid moderation action');
    if (value.action === 'restrict-revision') {
      if (
        !isReporterStatusId(value.reportId) ||
        !isReporterStatusId(value.targetId) ||
        !isReporterStatusId(value.revisionId) ||
        (value.mode !== 'public' && value.mode !== 'hard') ||
        typeof value.reason !== 'string'
      )
        throw new Error('Invalid revision restriction');
      return {
        action: value.action,
        reportId: value.reportId,
        targetId: value.targetId,
        revisionId: value.revisionId,
        mode: value.mode,
        reason: reportDecisionReason(value.reason),
        idempotencyKey: validateModerationKey(value.idempotencyKey),
      };
    }
    if (value.action !== 'dismiss' && value.action !== 'take-down') throw new Error('Invalid moderation action');
    if (
      value.action === 'take-down' &&
      (typeof value.targetKind !== 'string' ||
        !['thread', 'post'].includes(value.targetKind) ||
        typeof value.targetId !== 'string' ||
        value.targetId.length > 128)
    )
      throw new Error('Invalid moderation target');
    if (value.action === 'take-down' && typeof value.reason !== 'string') throw new Error('A reason is required');
    const idempotencyKey = validateModerationKey(value.idempotencyKey);
    if (value.action === 'dismiss') return { action: 'dismiss', reportId: value.reportId, idempotencyKey };
    if (
      (value.targetKind !== 'thread' && value.targetKind !== 'post') ||
      typeof value.targetId !== 'string' ||
      typeof value.reason !== 'string'
    )
      throw new Error('Invalid moderation action');
    const action = {
      action: 'take-down' as const,
      reportId: value.reportId,
      idempotencyKey,
      targetId: value.targetId,
      reason: reportDecisionReason(value.reason),
    };
    if (isReporterStatusId(value.expectedRevisionId))
      return { ...action, targetKind: value.targetKind, expectedRevisionId: value.expectedRevisionId };
    throw new Error('Invalid moderation revision');
  })
  .handler(async ({ data }): Promise<ReportActionResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>);
    const authorization = viewerCredential(request);
    if (!authorization) return { ok: false, state: 'sign-in' };
    return sendModerationReportAction(kernelClient(), data, authorization);
  });

export const actionOnAppeal = createServerFn({ method: 'POST' })
  .validator((input: unknown): ResolveAppealInput & { idempotencyKey: string } => {
    if (!input || typeof input !== 'object') throw new Error('Invalid appeal resolution');
    const value = input as Record<string, unknown>;
    if (
      typeof value.id !== 'string' ||
      value.id.length > 128 ||
      (value.outcome !== 'uphold' && value.outcome !== 'reverse') ||
      typeof value.statement !== 'string' ||
      value.statement.trim().length === 0 ||
      Array.from(value.statement.trim()).length > 2000
    )
      throw new Error('Invalid appeal resolution');
    if (
      value.nativeSession !== undefined &&
      (typeof value.nativeSession !== 'string' ||
        !value.nativeSession ||
        value.nativeSession.length > 65536 ||
        /[\r\n]/.test(value.nativeSession))
    )
      throw new Error('Invalid native appeal session');
    return {
      ...(typeof value.nativeSession === 'string' ? { nativeSession: value.nativeSession } : {}),
      id: value.id,
      outcome: value.outcome,
      statement: value.statement.trim(),
      idempotencyKey: validateModerationKey(value.idempotencyKey),
    };
  })
  .handler(async ({ data }): Promise<AppealResolutionResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>);
    const authorization = viewerCredential(request);
    if (!authorization) throw new Error('Sign in required');
    return sendModerationAppealResolution(kernelClient(), data, authorization);
  });
