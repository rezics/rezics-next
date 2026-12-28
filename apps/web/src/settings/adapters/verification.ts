import type { KernelClient } from '@rezics/client';
import { isPlatformClosedError, isPlatformClosedProblem } from '../ports/vocabulary';
import { m } from '../../paraglide/messages.js';
import { createServerSettingsAmbient, serverSettingsTimer } from './ambient';
import { createVerificationApplication, withVerificationDeadline } from '../application/verification';
import type { VerificationAmbient } from '../contract/verification';
import {
  VERIFICATION_SUGGESTION_LIMIT,
  type VerificationCommandResult,
  type VerificationEligibleSearchCopy,
  type VerificationFailure,
  type VerificationInput,
  type VerificationOperations,
  type VerificationRelease,
  type VerificationSearchFailure,
  type VerificationSuggestionHit,
} from '../contract/verification';
import {
  nativeFailure,
  readVerification as readVerificationStatus,
  requestVerification as request,
  verificationFailureFromException as classifyFailure,
  withdrawVerification as withdraw,
} from '../verification-core';

// Exact account readers outside Settings have no Content fault binding.
export { readVerificationStatus };

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function mediaTransportFault(
  error: unknown,
): { status: number; problem: Record<string, unknown>; headers?: HeadersInit } | undefined {
  if (!record(error) || !record(error.problem)) return;
  const status = error.problem.status;
  if (typeof status !== 'number' || !Number.isInteger(status) || status < 100 || status > 599) return;
  return {
    status,
    problem: error.problem,
    ...(error.headers === undefined ? {} : { headers: error.headers as HeadersInit }),
  };
}

/** Classified native/setup failures only; ordinary Errors and framework control flow stay undefined. */
export function verificationFailureFromException(
  error: unknown,
  fallbackMessage = m.settings_verification_request_failed(),
): VerificationFailure | undefined {
  return classifyFailure(error, fallbackMessage, mediaTransportFault);
}

/** Private current-read/command envelope used by the server functions; never leaks stacks or credentials. */
export function verificationSafeFailure(
  error: unknown,
  fallbackMessage = m.settings_verification_request_failed(),
): VerificationFailure {
  return verificationFailureFromException(error, fallbackMessage) ?? { status: 0, message: fallbackMessage };
}

function safeSearchCode(value: unknown): string | undefined {
  return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(value) ? value : undefined;
}

export function verificationSubjectSearchFailure(error: unknown): VerificationSearchFailure {
  const media = mediaTransportFault(error);
  let statusValue: unknown = media?.status;
  let problem: Record<string, unknown> | undefined = media?.problem;
  let retryAfter: string | undefined;
  if (media?.headers) {
    try {
      const header = new Headers(media.headers).get('retry-after');
      if (header !== null && header.length <= 128) retryAfter = header;
    } catch {
      // Malformed headers are not part of the private response contract.
    }
  } else if (isPlatformClosedError(error)) {
    statusValue = error.status;
    if (record(error.problem)) problem = error.problem;
  }
  const status =
    typeof statusValue === 'number' && Number.isInteger(statusValue) && statusValue >= 100 && statusValue <= 599
      ? statusValue
      : 0;
  const code = safeSearchCode(problem?.code);
  const closed = isPlatformClosedError(error) || isPlatformClosedProblem(status, problem);
  const kind = closed ? 'closed' : status >= 400 && status < 500 ? 'refused' : 'unavailable';
  const message =
    kind === 'closed'
      ? m.settings_verification_search_closed()
      : kind === 'refused'
        ? m.settings_verification_search_refused()
        : m.settings_verification_search_unavailable();
  return {
    kind,
    status,
    message,
    ...(code === undefined ? {} : { code }),
    ...(typeof problem?.retryable === 'boolean' ? { retryable: problem.retryable } : {}),
    ...(retryAfter === undefined ? {} : { retryAfter }),
  };
}

export function readVerification(client: KernelClient, accountId: string, authorization: string, caller?: AbortSignal) {
  return readVerificationStatus(client, accountId, authorization, caller, mediaTransportFault);
}

export function requestVerification(
  client: KernelClient,
  accountId: string,
  authorization: string,
  input: VerificationInput,
  caller?: AbortSignal,
): Promise<VerificationCommandResult> {
  return request(client, accountId, authorization, input, caller, mediaTransportFault);
}

export function withdrawVerification(
  client: KernelClient,
  accountId: string,
  authorization: string,
  idempotencyKey: string,
  caller?: AbortSignal,
): Promise<VerificationCommandResult> {
  return withdraw(client, accountId, authorization, idempotencyKey, caller, mediaTransportFault);
}

/** Optional display data has its own request, never part of authoritative review/readback. */
export async function readVerificationTitle(
  client: KernelClient,
  subjectId: string,
  authorization: string,
  languages: string[],
  caller?: AbortSignal,
): Promise<string | null> {
  try {
    return await withVerificationDeadline(
      async (signal) => {
        const subject = await client.subjects({ id: subjectId }).get({ headers: { authorization }, fetch: { signal } });
        if (subject.status !== 200 || subject.error || subject.data?.subject?.id !== subjectId) return null;
        const labels = subject.data.subject.labels;
        return labels
          ? (languages.map((language) => labels[language]).find((label) => label !== undefined) ??
              Object.values(labels)[0] ??
              null)
          : null;
      },
      caller,
      serverSettingsTimer(),
    );
  } catch {
    return null;
  }
}

/** A fresh, caller-bound release read cannot inherit a stalled shared display-cache promise. */
export async function readVerificationEligibility(
  client: KernelClient,
  authorization: string,
  caller?: AbortSignal,
): Promise<VerificationRelease> {
  return withVerificationDeadline(
    async (signal) => {
      const options = { headers: { authorization }, fetch: { signal } };
      const active = await client.definitions.active.get(options);
      const digest = active.data?.digest;
      if (active.error || !digest) throw new Error('Eligibility unavailable');
      signal.throwIfAborted();
      const released = await client.definitions.releases({ digest }).get(options);
      const release = released.data?.release;
      if (released.error || released.data?.digest !== digest || !record(release) || !record(release.types))
        throw new Error('Eligibility unavailable');
      return { types: release.types as VerificationRelease['types'] };
    },
    caller,
    serverSettingsTimer(),
  );
}

function admittedSuggestionHits(value: unknown): VerificationSuggestionHit[] {
  if (!record(value) || !Array.isArray(value.subjects)) throw new TypeError('Malformed suggestion page');
  return value.subjects.map((subject) => {
    if (
      !record(subject) ||
      typeof subject.id !== 'string' ||
      typeof subject.type !== 'string' ||
      !record(subject.labels)
    )
      throw new TypeError('Malformed suggestion page');
    const labels: Record<string, string> = {};
    for (const [language, label] of Object.entries(subject.labels)) {
      if (typeof label !== 'string') throw new TypeError('Malformed suggestion page');
      labels[language] = label;
    }
    const summary = subject.summary;
    if (summary !== null && summary !== undefined && !record(summary)) throw new TypeError('Malformed suggestion page');
    const rawLabel = summary && record(summary.label) ? summary.label : null;
    const label =
      rawLabel && typeof rawLabel.value === 'string'
        ? {
            value: rawLabel.value,
            ...(typeof rawLabel.language === 'string' ? { language: rawLabel.language } : {}),
          }
        : null;
    return {
      id: subject.id,
      type: subject.type,
      labels,
      summary: summary === null || summary === undefined ? null : { label },
    };
  });
}

export async function suggestVerificationSubjects(
  client: KernelClient,
  query: string,
  languages: string[],
  authorization: string,
  caller?: AbortSignal,
): Promise<VerificationSuggestionHit[]> {
  const result = await client.subjects.$suggest.get({
    query: { q: query, limit: VERIFICATION_SUGGESTION_LIMIT, languages },
    headers: { authorization },
    ...(caller ? { fetch: { signal: caller } } : {}),
  });
  if (result.error) {
    const failure = nativeFailure(result);
    const error = new Error(failure.message) as Error & {
      status?: number;
      problem?: Record<string, unknown>;
      headers?: HeadersInit;
    };
    error.status = failure.status;
    if (failure.code) error.problem = { status: failure.status, code: failure.code };
    if (failure.retryAfter) error.headers = { 'retry-after': failure.retryAfter };
    throw error;
  }
  return admittedSuggestionHits(result.data).slice(0, VERIFICATION_SUGGESTION_LIMIT);
}

export function nativeVerificationCopy(): VerificationEligibleSearchCopy {
  return {
    person: m.settings_verification_person(),
    organization: m.settings_verification_organization(),
  };
}

export function nativeVerificationOperations(
  client: KernelClient,
  authorization: string,
  languages: string[],
): VerificationOperations {
  return {
    status: (accountId, signal) => readVerification(client, accountId, authorization, signal),
    request: (accountId, input, signal) => requestVerification(client, accountId, authorization, input, signal),
    withdraw: (accountId, idempotencyKey, signal) =>
      withdrawVerification(client, accountId, authorization, idempotencyKey, signal),
    eligibility: (signal) => readVerificationEligibility(client, authorization, signal),
    title: (subjectId, requestedLanguages, signal) =>
      readVerificationTitle(client, subjectId, authorization, requestedLanguages, signal),
    suggest: (query, requestedLanguages, signal) =>
      suggestVerificationSubjects(client, query, requestedLanguages ?? languages, authorization, signal),
  };
}

export function bindVerificationApplication(
  client: KernelClient,
  authorization: string,
  languages: string[],
  ambient: VerificationAmbient = createServerSettingsAmbient(),
) {
  return createVerificationApplication(
    nativeVerificationOperations(client, authorization, languages),
    nativeVerificationCopy(),
    ambient,
  );
}

export { unwrapVerificationRead, VerificationReadError } from '../contract/verification';
