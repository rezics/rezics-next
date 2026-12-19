import {
  AUTH_READING_PREVIEW_CLIENT_ID,
  AUTH_READING_PREVIEW_SCOPES,
  isConnectBookId,
  isInteractiveAuthenticationMethods,
  validConnectReadingPreview,
  type AuthSessionPort,
  type TrustedAccessPorts,
} from '@rezics/auth-contract';
import { requireAccessDeadline } from './unavailable.ts';

export type ConnectLibrary = { handle(request: Request): Promise<Response> | Response };

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** One in-process request through the mounted Library route. Neither caller input
 * nor the requesting application's callback can select a host, path or headers. */
export function connectReadingPreview(
  kernel: ConnectLibrary,
  accessTokenForProof: AuthSessionPort['internal']['accessTokenForProof'],
): NonNullable<TrustedAccessPorts['readConnectReadingPreview']> {
  return async ({ human, subjectId, deadline }) => {
    if (
      !isConnectBookId(subjectId) ||
      human.client_id !== AUTH_READING_PREVIEW_CLIENT_ID ||
      !isInteractiveAuthenticationMethods(human.amr) ||
      human.scope.length !== AUTH_READING_PREVIEW_SCOPES.length ||
      !AUTH_READING_PREVIEW_SCOPES.every((scope) => human.scope.includes(scope))
    )
      return null;
    requireAccessDeadline(deadline);
    const bearer = await accessTokenForProof(human);
    requireAccessDeadline(deadline);
    const response = await kernel.handle(
      new Request('https://kernel.internal/v1/libraryEntries/' + subjectId + '?view=FULL', {
        headers: { authorization: 'Bearer ' + bearer },
        signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())),
        redirect: 'error',
      }),
    );
    if (response.status !== 200) {
      await response.body?.cancel();
      return null;
    }
    const data: unknown = await response.json();
    requireAccessDeadline(deadline);
    if (!object(data) || !object(data.libraryEntry)) return null;
    const { subject, state, subjectId: entrySubject } = data.libraryEntry;
    if (entrySubject !== subjectId || !object(subject) || subject.id !== subjectId) return null;
    const preview = {
      subject_id: subjectId,
      subject_type: subject.type,
      title: object(subject.label) ? subject.label.value : subject.label,
      state,
    };
    return validConnectReadingPreview(preview) ? preview : null;
  };
}
