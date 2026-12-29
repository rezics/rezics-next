import { createServerFn } from '@tanstack/react-start';
import type { KernelClient } from '@rezics/client';
import * as v from 'valibot';
import { createPenName, listAgentClaims, type AgentClaim } from '../account-verification/claims';
import { kernelClient } from '../kernel/client';
import { locales } from '../paraglide/runtime.js';
import { hostedKey, hostedOwnerViewer } from './hosted-contract';
import { admitManuscriptRequest, parseManuscriptInput } from './manuscript-actions';
import { manuscriptByline, type ManuscriptByline } from './manuscript-document';

const visit = { expectedViewer: hostedOwnerViewer, locale: v.picklist(locales) };
const request = v.union([
  v.strictObject({ ...visit, cursor: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(4096))) }),
  v.strictObject({
    ...visit,
    idempotencyKey: hostedKey,
    name: v.pipe(
      v.string(),
      v.trim(),
      v.minLength(1),
      v.check((s) => s.isWellFormed() && [...s].length <= 80),
    ),
  }),
]);
type BylineRequest = v.InferOutput<typeof request>;
export type BylinePage = { names: ManuscriptByline[]; next: string | null };

function choice({ id, subjectId, label, usable, relationship }: AgentClaim) {
  if (!usable || relationship !== 'pen_name') throw new Error('Byline unavailable');
  return v.parse(manuscriptByline, { claimId: id, subjectId, label });
}

export async function bylinePage(
  client: KernelClient,
  authorization: string,
  data: BylineRequest,
  signal: AbortSignal,
): Promise<BylinePage> {
  const { accountId } = data.expectedViewer;
  if ('idempotencyKey' in data) {
    const created = await createPenName(client, authorization, accountId, data.name, data.idempotencyKey, signal);
    return { names: [choice(created)], next: null };
  }
  const page = await listAgentClaims(client, authorization, accountId, 'byline', data.cursor ?? undefined, signal);
  return { names: page.claims.map(choice), next: page.next };
}

const send = createServerFn({ method: 'POST' })
  .validator((input: unknown) => parseManuscriptInput(request, input))
  .handler(({ data }) =>
    admitManuscriptRequest<BylineRequest, BylinePage>(data, async (_native, input, signal, credential) => {
      const value = await bylinePage(kernelClient(input.locale, credential), credential, input, signal);
      return { ok: true, value };
    }),
  );

export const bylineRequests = {
  async send(data: BylineRequest, signal: AbortSignal, csrf: string): Promise<BylinePage | null> {
    const result = await send({ data, signal, headers: { 'X-CSRF-Token': csrf } });
    return result.ok ? result.value : null;
  },
};
