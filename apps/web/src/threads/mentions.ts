import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { kernelClient } from '../kernel/client';
import { lookupAccountMention } from '../kernel/mentions';
import { m } from '../paraglide/messages.js';

const readMention = createServerFn({ method: 'GET' })
  .validator((input: unknown) =>
    typeof input === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(input) ? input : '',
  )
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return lookupAccountMention(kernelClient(), data, getRequest().signal);
  });

export async function lookupPostMention(handle: string, signal: AbortSignal) {
  const match = await readMention({ data: handle, signal });
  if (!match || signal.aborted) return null;

  // Keep public identity cues in the picker's secondary text, separate from the canonical handle.
  const name = [
    match.organization && m.home_card_organization(),
    match.automated && m.home_card_automated(),
    match.name,
  ]
    .filter(Boolean)
    .join(' · ');
  return { accountId: match.accountId, handle: match.handle, ...(name ? { name } : {}) };
}
