import { PAGE_GLOBAL_CONTEXT, type SelectedContext } from '@rezics/composition';
import { createContext, useContext } from 'react';
import type { WorkPublicationReading } from './work-publication';
import type { Subject } from '../../subject/read-contract';
import type { OverviewValue } from './overview';
import { subjectViewHref } from '../../subject/load-subject';

/** Page-section context lives in this leaf so data components can read it without joining the overview cycle. */
export const OverviewContext = createContext<OverviewValue | null>(null);

export const WorkPublicationContext = createContext<WorkPublicationReading>(undefined);

/** A refreshed or standalone reader still owns its complete projection. */
export function useWorkPublicationStatements(subject: Subject | null | undefined) {
  const current = useContext(WorkPublicationContext);
  if (!current || !subject) return;
  const lead = current.subject;
  if (
    lead.id === subject.id &&
    lead.context === subject.context &&
    lead.release === subject.release &&
    lead.revision === subject.revision
  )
    return current.statements;
}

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

/** The page representation a continuation must retain while extending one native stream. */
export type PageRepresentation = {
  context: string;
  population: 'global' | 'realm';
  populationId?: string;
};

export function pageRepresentation(context?: SelectedContext): PageRepresentation {
  if (context?.population.kind === 'realm')
    return { context: context.id, population: 'realm', populationId: context.population.id };
  return { context: context?.id ?? PAGE_GLOBAL_CONTEXT, population: 'global' };
}
