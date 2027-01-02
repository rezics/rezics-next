import { PlayInvitationSchema, type PlayInvitationView } from '@rezics/operations/presence';
import { Value } from 'typebox/value';
import { createServerFn, createServerOnlyFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { messagingId } from './address';
import { messagingBodyLimit, type MessagingCommand, type MessagingPort, type Result } from './model';
import type { SessionEnv } from '../session/client';
import { csrfTokenMatches } from '../session/csrf';

export type MessagingRead =
  | { kind: 'list'; cursor: string | null }
  | { kind: 'conversation'; conversationId: string }
  | { kind: 'direct'; accountId: string }
  | { kind: 'history'; conversationId: string; before: string | null }
  | { kind: 'recipient'; target: { accountId: string } | { handle: string } };

function fields(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid messaging input');
  return value as Record<string, unknown>;
}

function text(value: unknown, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new Error('Invalid messaging input');
  return value;
}

function id(value: unknown): string {
  const valueId = messagingId(value);
  if (!valueId) throw new Error('Invalid messaging ID');
  return valueId;
}

function readInput(value: unknown): { subject: string; operation: MessagingRead } {
  const envelope = fields(value);
  const subject = text(envelope.subject, 256);
  const op = fields(envelope.operation);
  switch (op.kind) {
    case 'list':
      return { subject, operation: { kind: 'list', cursor: op.cursor === null ? null : text(op.cursor, 4096) } };
    case 'conversation':
      return { subject, operation: { kind: 'conversation', conversationId: id(op.conversationId) } };
    case 'direct':
      return { subject, operation: { kind: 'direct', accountId: id(op.accountId) } };
    case 'history':
      return {
        subject,
        operation: {
          kind: 'history',
          conversationId: id(op.conversationId),
          before: op.before === null ? null : id(op.before),
        },
      };
    case 'recipient': {
      const target = fields(op.target);
      return {
        subject,
        operation: {
          kind: 'recipient',
          target: 'accountId' in target ? { accountId: id(target.accountId) } : { handle: text(target.handle, 128) },
        },
      };
    }
    default:
      throw new Error('Invalid messaging read');
  }
}

function commandInput(value: unknown): { subject: string; command: MessagingCommand } {
  const envelope = fields(value);
  const subject = text(envelope.subject, 256);
  const op = fields(envelope.command);
  const { kind } = op;
  switch (kind) {
    case 'start-direct':
      return {
        subject,
        command: {
          kind,
          accountId: id(op.accountId),
          body: text(op.body, messagingBodyLimit),
          clientMessageId: id(op.clientMessageId),
        },
      };
    case 'create-group':
      if (!Array.isArray(op.accountIds) || op.accountIds.length > 31) throw new Error('Invalid messaging group');
      return {
        subject,
        command: {
          kind,
          title: text(op.title, 120),
          accountIds: op.accountIds.map(id),
          clientMessageId: id(op.clientMessageId),
        },
      };
    case 'accept':
    case 'reject':
    case 'leave':
      return { subject, command: { kind, conversationId: id(op.conversationId), membershipId: id(op.membershipId) } };
    case 'invite':
    case 'remove':
    case 'transfer':
      return { subject, command: { kind, conversationId: id(op.conversationId), accountId: id(op.accountId) } };
    case 'send':
      return {
        subject,
        command: {
          kind,
          conversationId: id(op.conversationId),
          membershipId: id(op.membershipId),
          clientMessageId: id(op.clientMessageId),
          body: text(op.body, messagingBodyLimit),
        },
      };
    case 'read':
      return { subject, command: { kind, conversationId: id(op.conversationId), messageId: id(op.messageId) } };
    default:
      throw new Error('Invalid messaging command');
  }
}

const useNative = createServerOnlyFn(
  async <T>(
    expected: string,
    execute: (port: MessagingPort, signal: AbortSignal) => Promise<Result<T>>,
    timeout: number,
  ): Promise<Result<T>> => {
    setResponseHeader('cache-control', 'private, no-store');
    setResponseHeader('x-robots-tag', 'noindex, nofollow');
    const request = getRequest();
    const { env } = await import('cloudflare:workers');
    const { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } = await import('../session/request');
    const { kernelClient } = await import('../kernel/client');
    const { nativeMessagingPort, messagingFailure } = await import('./native');
    const { readWithin } = await import('../kernel/read-deadline');
    const { MediaProblem } = await import('../media/kernel');
    try {
      if (await prepareSession(request, env as Partial<SessionEnv>)) return { kind: 'closed' };
      const authorization = viewerCredential(request);
      if (
        sessionSubject(request) !== expected ||
        !authorization ||
        !csrfTokenMatches(requestCsrfToken(request) ?? undefined, request.headers.get('X-CSRF-Token'))
      )
        return { kind: 'closed' };
      const port = nativeMessagingPort(kernelClient(undefined, authorization));
      return await readWithin((signal) => execute(port, signal), request.signal, timeout);
    } catch (error) {
      if (error instanceof MediaProblem && error.problem.status === 403) return { kind: 'closed' };
      return messagingFailure(error);
    }
  },
);

export const readMessaging = createServerFn({ method: 'GET' })
  .validator(readInput)
  .handler(async ({ data: { subject, operation } }) => {
    switch (operation.kind) {
      case 'list':
        return {
          kind: operation.kind,
          result: await useNative(subject, (port, signal) => port.list(operation.cursor, signal), 5_000),
        };
      case 'conversation':
        return {
          kind: operation.kind,
          result: await useNative(
            subject,
            (port, signal) => port.conversation(operation.conversationId, signal),
            5_000,
          ),
        };
      case 'direct':
        return {
          kind: operation.kind,
          result: await useNative(subject, (port, signal) => port.direct(operation.accountId, signal), 5_000),
        };
      case 'history':
        return {
          kind: operation.kind,
          result: await useNative(
            subject,
            (port, signal) => port.history(operation.conversationId, operation.before, signal),
            5_000,
          ),
        };
      case 'recipient':
        return {
          kind: operation.kind,
          result: await useNative(subject, (port, signal) => port.recipient(operation.target, signal), 5_000),
        };
    }
  });

export const writeMessaging = createServerFn({ method: 'POST' })
  .validator(commandInput)
  .handler(({ data }) => useNative(data.subject, (port, signal) => port.command(data.command, signal), 10_000));

export const playTogether = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    const envelope = fields(value);
    if (!Value.Check(PlayInvitationSchema, envelope.input)) throw new Error('Invalid invitation');
    return { subject: text(envelope.subject, 256), input: envelope.input };
  })
  .handler(({ data }) =>
    useNative<PlayInvitationView>(data.subject, (port, signal) => port.invitation!(data.input, signal), 5000),
  );
