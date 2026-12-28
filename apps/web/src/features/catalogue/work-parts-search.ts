import { notFound } from '@tanstack/react-router';
import { validatePageRealm } from '../pages/view-cursor';
import { screenSeriesId } from './screen-episode-membership.ts';

export function workPartsSearch(search: Record<string, unknown>) {
  const context = search.context;
  if (
    context !== undefined &&
    (typeof context !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(context))
  )
    throw notFound();
  const stream =
    typeof search.stream === 'string' && /^forward:[a-z]+:[A-Za-z0-9]{1,128}$/u.test(search.stream)
      ? search.stream
      : undefined;
  return { stream, context, realm: validatePageRealm(search.realm), child: screenSeriesId(search.child) };
}
