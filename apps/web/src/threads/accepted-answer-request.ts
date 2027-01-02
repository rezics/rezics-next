import type { KernelClient } from '@rezics/client';
import { MediaProblem } from '../media/kernel';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';

type AcceptedAnswerResource = ReturnType<KernelClient['threads']>['accepted-answer'];
type NativeChange = Parameters<AcceptedAnswerResource['put']>[0];
export type AcceptedAnswerCommand = NativeChange & { threadId: string; viewerId: string; idempotencyKey: string };
export type AcceptedAnswerChange = { state: 'changed' | 'stale' | 'denied' | 'unavailable'; responseLost?: true };

export async function changeAcceptedAnswerRequest(
  { threadId, viewerId, idempotencyKey, expectedSelectionId, answer }: AcceptedAnswerCommand,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  client: () => KernelClient,
): Promise<AcceptedAnswerChange> {
  let sent = false;
  try {
    await prepareSession(request, sessionEnv);
    const authorization = viewerCredential(request);
    if (!authorization || sessionSubject(request) !== viewerId) return { state: 'denied' };
    request.signal.throwIfAborted();
    const headers = { authorization, 'idempotency-key': JSON.stringify(idempotencyKey) };
    const resource = client().threads({ id: threadId })['accepted-answer'];
    sent = true;
    const result = await resource.put(
      { expectedSelectionId, answer },
      { headers, fetch: { cache: 'no-store', redirect: 'manual', signal: request.signal } },
    );
    if (!result.response) return { state: 'unavailable', responseLost: true };
    if (result.status === 204) return { state: 'changed' };
    if (result.status === 401 || result.status === 403) return { state: 'denied' };
    if (result.status === 404 || result.status === 412) return { state: 'stale' };
  } catch (error) {
    if (error instanceof MediaProblem && error.problem.status === 403) return { state: 'denied' };
    if (sent && !request.signal.aborted && !(error instanceof MediaProblem))
      return { state: 'unavailable', responseLost: true };
  }
  return { state: 'unavailable' };
}
