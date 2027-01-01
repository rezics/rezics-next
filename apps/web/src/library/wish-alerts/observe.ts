import { wishRows } from '@rezics/client';
import { commit, dueAlerts } from './device';
import { checkOffer, type Observation, type Rule } from './rules';

export type Reader = { viewer: string; csrf: string; locale: string };

export async function currentOffers({ viewer, csrf, locale }: Reader, signal: AbortSignal) {
  const { readEconomyMenu, accessAssetShop } = await import('../../economy/server');
  signal.throwIfAborted();
  const entries = await readEconomyMenu({ data: { subject: viewer, locale, shopOnly: true }, signal });
  if (!entries?.some((item) => item.kind === 'wallet')) throw new Error('Shop unavailable');
  const result = await accessAssetShop({
    data: { subject: viewer, locale, request: { kind: 'page', seller: false } },
    headers: { 'X-CSRF-Token': csrf },
    signal,
  });
  if (result.kind !== 'page') throw new Error('Shop unavailable');
  return result.page;
}

export async function checkDue(reader: Reader, signal: AbortSignal) {
  const due = await dueAlerts(reader.viewer, signal);
  let shop: ReturnType<typeof currentOffers> | undefined;
  async function check({ condition, target, cursor }: Rule): Promise<Observation> {
    const request = AbortSignal.any([signal, AbortSignal.timeout(12_000)]);
    if (condition.kind === 'price') {
      const page = await (shop ??= currentOffers(reader, request));
      return checkOffer(target, condition, wishRows(page, [target.id], new Date().toISOString()), page.scale);
    }
    const { readReleaseAlert } = await import('./read-release');
    request.throwIfAborted();
    if (target.type !== 'schema:VideoGame' && target.type !== 'wd:Q20631656') return { status: 'unavailable' };
    return readReleaseAlert({
      data: {
        expectedReader: reader.viewer,
        expectedCredential: reader.csrf,
        target: { id: target.id, type: target.type },
        condition,
        ...(cursor && { cursor }),
      },
      headers: { 'X-CSRF-Token': reader.csrf },
      signal: request,
    });
  }
  for (const rule of due) {
    signal.throwIfAborted();
    const result = await check(rule).catch(() => ({ status: 'unavailable' }) as const);
    signal.throwIfAborted();
    await commit(rule, result, signal);
  }
}
