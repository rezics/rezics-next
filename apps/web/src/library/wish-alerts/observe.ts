import { wishRows } from '@rezics/client';
import { operationIsAdmitted } from '../../kernel/exposure';
import { readViewerExposure } from '../../kernel/viewer-exposure';
import { commit, dueAlerts } from './device';
import { checkOffer, type Observation, type Rule } from './rules';

export type Reader = { viewer: string; csrf: string; locale: string };

export async function currentOffers({ viewer, csrf, locale }: Reader, signal: AbortSignal) {
  const { readEconomyMenu, accessAssetShop } = await import('../../economy/server');
  async function admitted() {
    signal.throwIfAborted();
    const entries = await readEconomyMenu({ data: { subject: viewer, locale, shopOnly: true }, signal });
    if (!entries?.some((item) => item.kind === 'wallet')) throw new Error('Shop unavailable');
  }
  await admitted();
  signal.throwIfAborted();
  const result = await accessAssetShop({
    data: { subject: viewer, locale, request: { kind: 'page', seller: false } },
    headers: { 'X-CSRF-Token': csrf },
    signal,
  });
  if (result.kind !== 'page') throw new Error('Shop unavailable');
  // Access to the wallet or asset shop may have changed while its page was being prepared.
  await admitted();
  return result.page;
}

export async function checkDue(reader: Reader, signal: AbortSignal, advanced: boolean, current: () => boolean) {
  const due = await dueAlerts(reader.viewer, signal);
  async function check({ condition, target, cursor }: Rule, request: AbortSignal): Promise<Observation> {
    if (condition.kind === 'price') {
      const page = await currentOffers(reader, request);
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
    if (!current()) return;
    const search =
      rule.condition.kind === 'language' ||
      (rule.condition.kind !== 'price' && rule.target.type === 'schema:VideoGame');
    const request = AbortSignal.any([signal, AbortSignal.timeout(12_000)]);
    let result: Observation = { status: 'unavailable' };
    try {
      if (!search || advanced) {
        const observed = await check(rule, request);
        request.throwIfAborted();
        if (observed.status === 'matched') {
          // A cached exposure can be older than the lookup. Verify the current account again before delivery.
          const owner = await readViewerExposure({ data: reader.viewer, signal: request });
          request.throwIfAborted();
          if (owner.subject !== reader.viewer || !current()) return;
          if (
            operationIsAdmitted('library_label.list', owner.admitted) &&
            (!search ||
              (operationIsAdmitted('subject.search', owner.admitted) &&
                operationIsAdmitted('subject.facets', owner.admitted)))
          )
            result = observed;
        } else result = observed;
      }
    } catch {
      // A timeout or unavailable authority cannot provide evidence for delivery.
    }
    signal.throwIfAborted();
    if (!current()) return;
    await commit(rule, result, signal, current);
  }
}
