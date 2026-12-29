import type { SubjectStreams } from '@rezics/composition';
import { useEffect, useRef, type MouseEvent } from 'react';
import { useRouter } from '@tanstack/react-router';
import type { Item, OverviewValue } from '../../pages/overview-context';
import { withSubjectVisitReturn } from '../../pages/subject-visit-navigation';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../../shell/history-return-focus';
import { captureSeriesVolume } from '../../../search/search-window/result-return';
import { useLiteraryVisitLocation } from '../literary-visit/location';
import { literaryFocusId } from '../literary-visit/navigation';
import { literaryAddress, literaryDestination } from './navigation';

export function useRelatedBookOpen(
  reader: string | null | undefined,
  scope: 'book-relations' | 'book-directory' | 'series-overview' = 'book-relations',
) {
  const router = useRouter({ warn: false });
  return (event: MouseEvent<HTMLElement>, seriesReturn?: string) => {
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
    const key = link?.closest('[role="listitem"],li,[data-slot="book-related-works"] h2')?.id;
    if (!router || !link || !key) return;
    const remembered = rememberHistoryReturnFocus(router, scope, event, reader ?? undefined, { link, key });
    if (!remembered || scope !== 'series-overview' || !seriesReturn) return;
    const href = captureSeriesVolume(router, link, seriesReturn);
    if (!href) return;
    // The query-bearing Work anchor otherwise leaves the router that owns both openers.
    event.preventDefault();
    void router.navigate({ href });
  };
}

function relatedRealm(value: OverviewValue) {
  return value.realm ?? (value.context?.population.kind === 'realm' ? value.context.population.id : undefined);
}

/** The directory link returns to its heading on the originating overview. */
export function relatedBookDirectory(value: OverviewValue, href?: string) {
  const focus = 'related:directory';
  return {
    headingId: literaryFocusId(focus),
    href:
      href && value.subject
        ? withSubjectVisitReturn(
            href,
            literaryAddress({
              id: value.subject,
              label: value.subjectLabel ?? '',
              view: 'overview',
              locale: value.locale,
              realm: relatedRealm(value),
              context: value.context,
              focus,
            }),
            value.locale,
          )
        : undefined,
  };
}

/** Only the primary directory owns the address. Overview and local panels have their own focus handling. */
export function useRelatedDirectoryReturn({
  directory,
  node,
  reader,
  context,
  ready,
}: {
  directory: SubjectStreams | undefined;
  node: string;
  reader: string | undefined;
  context: string | undefined;
  ready: boolean | undefined;
}) {
  const list = useRef<HTMLUListElement>(null);
  const { focus, hasContext, context: requestedContext, invalid } = useLiteraryVisitLocation(!!directory) ?? {};
  const router = useRouter({ warn: false });
  useEffect(() => {
    if (!directory || !list.current) return;
    const find = (key: string) => {
      const item = document.getElementById(key);
      return item && list.current?.contains(item)
        ? (item.querySelector<HTMLAnchorElement>('a[href]') ?? undefined)
        : undefined;
    };
    if (router && restoreHistoryReturnFocus(router, 'book-directory', list.current, reader, find)) return;
    if (!invalid && focus?.startsWith('related:') && (!hasContext || requestedContext === context))
      find(literaryFocusId(focus))?.focus();
  }, [directory, node, reader, context, focus, hasContext, requestedContext, invalid, router, ready]);
  return list;
}

/** A title may be shared by several works. Restore the disclosed statement and target together. */
export function relatedBookVisit(
  value: OverviewValue,
  item: Pick<Item, 'statement' | 'gated' | 'label' | 'id'>,
  directory?: { node: string; cursor?: string | undefined },
) {
  if (!value.subject || !item.statement || item.gated || !item.label.text) return;
  const realm = relatedRealm(value);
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
