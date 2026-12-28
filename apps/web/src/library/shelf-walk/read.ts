import { getLocale } from '../../paraglide/runtime.js';
import { readCopiesCurrent } from '../copies-actions';
import { matchesCopiesRead } from '../copies-current-match';
import type { CopiesOrigin } from '../copies-page';
import type { CopiesPageData } from '../copies-read';
import { copiesAddress } from '../copies-query';
import { LIBRARY_PAGE_LIMIT } from '../read-query';

export async function readPhysicalPage(
  origin: Pick<CopiesOrigin, 'viewer' | 'isCurrent'>,
  signal: AbortSignal,
  cursor: string | undefined,
  location?: string,
): Promise<CopiesPageData | 'failed' | 'forbidden'> {
  const { viewer, isCurrent } = origin;
  const data = { ...(location === undefined ? {} : { location }), kind: 'physical', status: 'owned', cursor };
  const address = copiesAddress(data, getLocale());
  if (!viewer || signal.aborted || !isCurrent('copy.list')) return 'forbidden';
  if (address.issue) return 'failed';
  const value = await readCopiesCurrent({ data, signal });
  if (
    signal.aborted ||
    !isCurrent('copy.list') ||
    value.sessionSubject !== viewer ||
    !value.page.signedIn ||
    value.page.inventoryState === 'forbidden'
  )
    return 'forbidden';
  const { copies } = value.page;
  if (
    !matchesCopiesRead(value, viewer, address) ||
    value.page.inventoryState ||
    copies.length > LIBRARY_PAGE_LIMIT ||
    new Set(copies.map((copy) => copy.id)).size !== copies.length
  )
    return 'failed';
  return value.page;
}
