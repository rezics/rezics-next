import { useContext, useLayoutEffect } from 'react';
import type { Item, OverviewValue } from '../../../pages/overview-context';
import { relationTargetHref } from '../../../pages/edition-work';
import { GameAddonCursor, gameReturnAt, gameVisit } from './navigation';

export function useGameArcVisit(
  items: Item[] | undefined,
  anchor: string,
  value: OverviewValue,
  origin: string | undefined,
) {
  const cursor = useContext(GameAddonCursor);
  const returning = items && gameReturnAt(value.currentHref);
  const restored =
    returning?.group === 'arc' &&
    items?.find((item) => item.id === returning.holder && item.statement === returning.statement);
  const restoreId = restored ? anchor + '-' + restored.statement : undefined;
  useLayoutEffect(() => {
    if (!restoreId) return;
    const link = document.getElementById(restoreId)?.querySelector<HTMLAnchorElement>('a[href]');
    link?.focus({ preventScroll: true });
    link?.scrollIntoView?.({ block: 'start' });
  }, [restoreId]);

  if (!items || !origin) return;
  return (item: Item) => {
    if (!item.statement || item.gated) return;
    const destination =
      item.href ?? relationTargetHref({ id: item.id, label: item.label.text }, value.locale, value.context);
    return {
      rowId: anchor + '-' + item.statement,
      href: gameVisit(destination, origin, value.locale, value.realm, {
        group: 'arc',
        holder: item.id,
        statement: item.statement,
        ...(cursor && { cursor }),
      }),
    };
  };
}
