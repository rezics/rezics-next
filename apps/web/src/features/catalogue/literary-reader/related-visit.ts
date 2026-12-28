import type { MouseEvent } from 'react';
import { useRouter } from '@tanstack/react-router';
import type { Item, OverviewValue } from '../../pages/overview-context';
import { rememberHistoryReturnFocus } from '../../../shell/history-return-focus';
import { captureSeriesVolume } from '../../../search/search-window/result-return';
import { literaryFocusId } from '../literary-visit/navigation';
import { literaryAddress, literaryDestination } from './navigation';

export function useRelatedBookOpen(
  reader: string | null | undefined,
  scope: 'book-relations' | 'book-directory' | 'series-overview' = 'book-relations',
) {
  const router = useRouter({ warn: false });
  return (event: MouseEvent<HTMLElement>) => {
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
    const key = link?.closest('[role="listitem"],li,[data-slot="book-related-works"] h2')?.id;
    if (!router || !link || !key) return;
    const remembered = rememberHistoryReturnFocus(router, scope, event, reader ?? undefined, { link, key });
    if (remembered && scope === 'series-overview') captureSeriesVolume(router, link);
  };
}

/** A title may be shared by several works. Restore the disclosed statement and target together. */
export function relatedBookVisit(
  value: OverviewValue,
  item: Pick<Item, 'statement' | 'gated' | 'label' | 'id'>,
  directory?: { node: string; cursor?: string | undefined },
) {
  if (!value.subject || !item.statement || item.gated || !item.label.text) return;
  const realm = value.realm ?? (value.context?.population.kind === 'realm' ? value.context.population.id : undefined);
  const focus = `related:${item.statement}:${item.id}`;
  const back = literaryAddress({
    id: value.subject,
    label: value.subjectLabel ?? '',
    locale: value.locale,
    view: directory ? 'relations' : 'overview',
    ...(directory?.cursor ? { continuation: { node: directory.node, cursor: directory.cursor } } : {}),
    realm,
    context: value.context,
    focus,
  });
  return {
    href: literaryDestination(item.id, item.label.text, value.locale, back, realm, value.context),
    rowId: literaryFocusId(focus),
  };
}
