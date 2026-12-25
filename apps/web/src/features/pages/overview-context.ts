import { createContext, useContext } from 'react';
import type { OverviewValue } from './overview';
import { subjectViewHref } from '../../subject/load-subject';

/** Page-section context lives in this leaf so data components can read it without joining the overview cycle. */
export const OverviewContext = createContext<OverviewValue | null>(null);

// Local secondary panels share a document with the overview and its public fragment targets.
export const LocalPanelPrefix = createContext('');

export function usePanelAnchor(node: string) {
  return useContext(LocalPanelPrefix) + node;
}

export function viewHref(value: OverviewValue, view: string, property?: string): string | null {
  if (
    value.agentBase !== undefined &&
    property === undefined &&
    (view === 'discussion' || view === 'posts' || view === 'reviews' || view === 'collections')
  )
    return `${value.agentBase}/${view}`;
  const href = value.subject
    ? subjectViewHref(
        { id: value.subject, label: value.subjectLabel || value.unlabelled },
        value.locale,
        view,
        property === undefined ? '' : `?property=${encodeURIComponent(property)}`,
      )
    : null;
  // The review link follows the response's place. Other Subject views keep the requested selector.
  if (view === 'reviews' && value.context?.population.kind === 'global') return href;
  const realm = value.realm ?? (value.context?.population.kind === 'realm' ? value.context.population.id : undefined);
  if (!href || !realm) return href;
  return `${href}${href.includes('?') ? '&' : '?'}realm=${encodeURIComponent(realm)}`;
}
