import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { AccountChoiceLabel, AccountPicker } from '../accounts/account-picker';
import type { SessionEnv } from '../session/client';
import { handoffRequest, type HandoffReply, type HandoffTransport } from '../studio/manuscript-handoff-contract';
import { handleManuscriptHandoff } from '../studio/manuscript-handoff-handler';
import { ManuscriptHandoff, type HandoffVisit } from '../studio/manuscript-handoff-view';

const handoffAction = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(handoffRequest, input))
  .handler(async ({ data }): Promise<HandoffReply> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    return handleManuscriptHandoff(request, env as Partial<SessionEnv>, data);
  });

export const handoffTransport: HandoffTransport = {
  async send(data, signal, csrfToken) {
    try {
      return await handoffAction({ data, signal, headers: { 'X-CSRF-Token': csrfToken } });
    } catch {
      return { state: data.op === 'open' || data.op === 'lookup' ? 'unavailable' : 'uncertain' };
    }
  },
};

export default function StudioHandoffVisit(props: HandoffVisit) {
  return (
    <ManuscriptHandoff
      {...props}
      transport={handoffTransport}
      people={{ Picker: AccountPicker, Label: AccountChoiceLabel }}
    />
  );
}
